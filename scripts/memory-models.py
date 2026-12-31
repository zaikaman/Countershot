"""Offline. No media, questions or results in argv or logs.

Personal requests run once. A sample visitor may reuse loaded query models
through a private pipe, with no media decoding or shared question cache.
"""
import os
import sys
import json
import base64
import csv
import re
from pathlib import Path

os.environ.update(HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1", OMP_NUM_THREADS="2",
                  TOKENIZERS_PARALLELISM="false", OPENBLAS_NUM_THREADS="1")
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

root = Path(sys.argv[1])
models = {}
tokenizers = {}


def model(name):
    if name not in models:
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        options.inter_op_num_threads = 1
        options.log_severity_level = 3
        models[name] = ort.InferenceSession(str(root / (name + ".onnx")), options,
                                            providers=["CPUExecutionProvider"])
    return models[name]


def vector(x):
    unit = x / max(np.linalg.norm(x), 1e-9)
    return base64.b64encode(np.rint(unit * 500).clip(-127, 127).astype('int8')).decode('ascii')


def embed(phrases, clip=False):
    kind = "clip" if clip else "sentence"
    if kind not in tokenizers:
        tok = Tokenizer.from_file(str(root / (kind + "-tokenizer.json")))
        tok.enable_truncation(max_length=77 if clip else 128)
        tok.enable_padding(pad_id=49407 if clip else 0)
        tokenizers[kind] = tok
    out = []
    for start in range(0, len(phrases), 12):
        batch = tokenizers[kind].encode_batch(phrases[start:start+12])
        ids = np.array([t.ids for t in batch], dtype=np.int64)
        mask = np.array([t.attention_mask for t in batch], dtype=np.int64)
        if clip:
            hidden = model("clip-text_model_fp16").run(None, {"input_ids": ids})[0]
        else:
            layers = model("sentence-model_quantized").run(None, {
                "input_ids": ids, "attention_mask": mask, "token_type_ids": np.zeros_like(ids)})[0]
            hidden = (layers * mask[:, :, None]).sum(1) / mask.sum(1, keepdims=True)
        out.extend(vector(v) for v in hidden)
    return out


def pictures(filename, duration):
    import av
    mean = np.array([0.48145466, 0.4578275, 0.40821073], dtype='float32')
    std = np.array([0.26862954, 0.26130258, 0.27577711], dtype='float32')
    start, due = None, 0
    step = max(500, (duration + 239) // 240)
    batch, out = [], []

    def flush():
        if batch:
            pixels = np.stack(batch).transpose(0, 3, 1, 2)
            values = model("clip-vision_model_fp16").run(None, {"pixel_values": pixels})[0]
            for rec, v in zip(out[-len(batch):], values):
                rec["embedding"] = vector(v)
            batch.clear()

    with av.open(filename, format="mp4", options={"protocol_whitelist": "file"}) as container:
        stream = container.streams.video[0]
        stream.thread_count = 2
        for frame in container.decode(stream):
            if frame.time is None:
                continue
            if start is None:
                start = frame.time
            ms = round((frame.time - start) * 1000)
            if ms < due:
                continue
            if ms >= duration or len(out) >= 240:
                break
            due += step
            # Retain edges of wide and portrait shots, including objects away from centre.
            rgb = frame.reformat(width=224, height=224, format="rgb24").to_ndarray()
            batch.append((rgb.astype("float32") / 255 - mean) / std)
            out.append({"at": ms, "kind": "visual", "text": ""})
            if len(batch) == 4:
                flush()
    flush()
    return out


def wave(filename):
    import av
    with av.open(filename, format="mp4", options={"protocol_whitelist": "file"}) as container:
        if not container.streams.audio:
            return np.array([], dtype="float32")
        convert = av.AudioResampler(format='flt', layout='mono', rate=16000)
        chunks, size = [], 0
        for frame in container.decode(audio=0):
            for chunk in convert.resample(frame):
                samples = chunk.to_ndarray().flatten()
                size += len(samples)
                if size > 16000 * 601:
                    raise ValueError("Audio too long")
                chunks.append(samples)
        return np.concatenate(chunks) if chunks else np.array([], dtype="float32")


# These human reactions can be masked by steady room noise. Spectral
# subtraction also produces artificial tones, so never use its guesses at
# face value, or apply this pass to arbitrary ambient sounds.
REACTIONS = frozenset({
    "Laughter", "Giggle", "Belly laugh", "Chuckle, chortle", "Snicker",
    "Baby laughter", "Cheering", "Whoop", "Clapping", "Applause",
})


def reduce_room_noise(chunk):
    # 40 ms Hann windows with 10 ms hops at 16 kHz. Pad both edges before
    # overlap-add so the enhanced copy has the same sample clock as the input.
    hop = 160
    edge = 3 * hop
    window = np.hanning(4 * hop).astype("float32")
    padded = np.pad(chunk, (edge, edge + (-len(chunk)) % hop))
    frames = np.lib.stride_tricks.sliding_window_view(padded, len(window))[::hop]
    spectrum = np.fft.rfft(frames * window)
    magnitude = np.abs(spectrum)
    floor = np.percentile(magnitude, 20, axis=0).astype("float32")
    spectrum *= np.maximum(.05, 1 - 2 * floor / (magnitude + 1e-5))
    restored = np.fft.irfft(spectrum) * window
    mixed = np.zeros_like(padded)
    for offset in range(4):
        samples = restored[offset::4].ravel()
        start = offset * hop
        mixed[start:start + len(samples)] += samples
    signal = mixed[edge:edge + len(chunk)]
    signal *= min(32, .95 / max(float(np.max(np.abs(signal))), 1e-6))
    return signal


def supported_reactions(raw, enhanced, classes):
    # Require the same class among the top two enhanced predictions in
    # adjacent native YAMNet windows. Both original windows must also rank
    # it in their top eight, with at least one above the raw evidence floor.
    if raw.shape != enhanced.shape:
        raise ValueError("Inconsistent audio windows")
    previous = set()
    accepted = set()
    for n, row in enumerate(enhanced):
        current = {i for i in row.argsort()[-2:]
                   if row[i] >= .25 and classes[i] in REACTIONS
                   and raw[n, i] > 0 and i in raw[n].argsort()[-8:]}
        for i in current & previous:
            if max(raw[n - 1, i], raw[n, i]) >= .01:
                accepted.update(((n - 1, i), (n, i)))
        previous = current
    return accepted


def sounds(audio, duration):
    with (root / "sound-yamnet_class_map.csv").open(encoding="utf8") as f:
        classes = [r["display_name"] for r in csv.DictReader(f)]
    original, supplemental = {}, {}
    detector = model("sound-yamnet")

    def classify(signal):
        return detector.run(["output_0"], {"waveform": signal})[0]

    for start in range(0, len(audio), 16000 * 24):
        chunk = audio[start:start+16000*24]
        scores = classify(chunk)
        for index, row in enumerate(scores):
            at = start // 16 + 480 * (index+1)
            if at >= duration:
                continue
            for i in row.argsort()[-2:][::-1]:
                if row[i] < 0.18 or i < 6 or classes[i] == "Silence":
                    continue
                original[at, i] = row[i]
        if len(chunk) < 16000 or np.max(np.abs(chunk)) < .001:
            continue
        cleaned = reduce_room_noise(chunk)
        # A short reaction can straddle the model's 480 ms step. Try four
        # alignments. A pair must qualify within a single alignment, never
        # by comparing a window with a slightly shifted copy of itself.
        for shift in range(0, 480, 120):
            offset = shift * 16
            full = min((len(chunk) - offset) // (480 * 16),
                       (duration - 1 - start // 16 - shift) // 480)
            if full < 2:
                break
            raw = scores if shift == 0 else classify(chunk[offset:])
            enhanced = classify(cleaned[offset:])
            for n, i in sorted(supported_reactions(raw[:full], enhanced[:full], classes)):
                at = start // 16 + shift + 480 * (n+1)
                if at >= duration:
                    continue
                # Keep the original clock and at most one detection per
                # class per native step, even when several alignments agree.
                if any((t, i) in original or (t, i) in supplemental
                       for t in range(at - 360, at + 480, 120) if t != at):
                    continue
                if (at, i) in original:
                    original[at, i] = max(original[at, i], enhanced[n, i])
                else:
                    supplemental[at, i] = enhanced[n, i]
    # Additional evidence must not crowd out a later original detection.
    selected = list(original.items())[:500]
    selected.extend(list(supplemental.items())[:500 - len(selected)])
    return [{"at": at, "kind": "sound", "text": classes[i], "confidence": round(float(score), 3)}
            for (at, i), score in sorted(selected, key=lambda item: item[0][0])]


def speech(audio, duration):
    from faster_whisper import WhisperModel
    if "speech" not in models:
        models["speech"] = WhisperModel(str(root / "whisper"), device="cpu", compute_type="int8",
                                         cpu_threads=2, local_files_only=True)
    parts, _ = models["speech"].transcribe(audio, language="en", beam_size=2, condition_on_previous_text=False,
                                          word_timestamps=True, vad_filter=True)
    out = []
    for part in parts:
        if part.no_speech_prob > .6 or part.avg_logprob < -1:
            continue
        for i in range(0, len(part.words), 7):
            words = part.words[i:i+7]
            at = round(500*(words[0].start+words[-1].end))
            phrase = "".join(w.word for w in words).strip()
            if phrase and 0 <= at < duration:
                out.append({"at": at, "text": phrase[:240], "kind": "speech"})
    return out[:500]


def evidence(req):
    cues = req.get("captions", [])
    modes = req["modes"]
    duration = req["duration"]
    path = req["file"]
    rows = []
    if "captions" in modes:
        for c in cues:
            for part in re.split(r"(\[[^\]]+\])", c["text"]):
                if part.strip():
                    rows.append({"at": (c["startMs"]+c["endMs"])//2, "kind": "caption",
                                 "text": part.strip()})
                    if len(rows) >= 600:
                        raise ValueError("Too many caption fragments")
    if "sound" in modes or ("speech" in modes and not ("captions" in modes and cues)):
        audio = wave(path)
        if audio.size and "sound" in modes:
            rows.extend(sounds(audio, duration))
        if audio.size and "speech" in modes and not ("captions" in modes and cues):
            rows.extend(speech(audio, duration))
    phrases = list(dict.fromkeys(row["text"] for row in rows))
    by_text = dict(zip(phrases, embed(phrases)))
    for row in rows:
        row["embedding"] = by_text[row["text"]]
    if "visual" in modes:
        rows.extend(pictures(path, duration))
    return rows


def execute(req):
    if "question" in req:
        q = req["question"]
        parts = re.split(r"\s+(after|before)\s+", q, maxsplit=1, flags=re.I)
        # The temporal anchor cannot supply evidence for the requested event.
        relative = len(parts) == 3 and parts[0].strip() and parts[2].strip()
        target = parts[0].strip() if relative else q
        vectors = embed([target, parts[2].strip()] if relative else [target])
        query = {"words": vectors[0], "visual": embed([target], True)[0] if req["visual"] else None}
        if relative:
            query["reference"] = {"direction": parts[1].lower(), "words": vectors[1]}
        return query
    return evidence(req)


def answer(line):
    request = json.loads(line.decode("utf-8"))
    if (not isinstance(request, dict) or set(request) != {"question", "visual"} or
            not isinstance(request["visual"], bool) or not isinstance(request["question"], str) or
            not 0 < len(request["question"]) <= 200):
        raise ValueError("Invalid query")
    return json.dumps(execute(request), allow_nan=False, separators=(",", ":"))


def serve_queries():
    while True:
        line = sys.stdin.buffer.readline(2049)
        if not line:
            return
        if len(line) > 2048 or not line.endswith(b"\n"):
            raise ValueError("Invalid line")
        print(answer(line), flush=True)
        del line


if __name__ == "__main__":
    try:
        if sys.argv[2:] == ["--queries"]:
            serve_queries()
        else:
            payload = json.loads(sys.stdin.buffer.read().decode("utf-8"))
            print(json.dumps(execute(payload), allow_nan=False, separators=(",", ":")))
    except Exception:
        sys.exit(1)
