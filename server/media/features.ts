import FFT from 'fft.js';
import type { StoredLandmark } from '../store/features.js';

export const EXTRACTOR_VERSION = 'spec-v3';

export const FEATURE_PARAMS = Object.freeze({
  sampleRateHz: 16_000,
  windowSize: 1024,
  hopSize: 160, // 10 ms at 16 kHz
  lagBinMs: 10,
  peakFanOut: 5,
  maxLandmarksPerWindow: 4_096,
  minFreqBin: 16, // ~250 Hz (drops low HVAC rumble)
  maxFreqBin: 288, // ~4500 Hz
  targetDeltaMinFrames: 6, // 60 ms
  targetDeltaMaxFrames: 120, // 1200 ms
  timeNmsFrames: 3, // ±30 ms local time maximum
  freqNmsBins: 2, // ±31 Hz local frequency maximum
  peaksPerSecondPerBand: 6,
});

// Four speech-bearing sub-bands (FFT bin ranges at 16 kHz / 1024 = 15.625 Hz/bin).
const SUB_BANDS: ReadonlyArray<readonly [number, number]> = [
  [16, 44],   // 250 – 688 Hz
  [45, 92],   // 703 – 1438 Hz
  [93, 170],  // 1453 – 2656 Hz
  [171, 288], // 2672 – 4500 Hz
];

export interface ExtractedLandmarks {
  extractorVersion: string;
  startMs: number;
  endMs: number;
  landmarks: StoredLandmark[];
}

const HANN_WINDOW = (() => {
  const w = new Float32Array(FEATURE_PARAMS.windowSize);
  for (let i = 0; i < FEATURE_PARAMS.windowSize; i += 1) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FEATURE_PARAMS.windowSize - 1)));
  }
  return w;
})();

function packLandmarkHash(bin1: number, bin2: number, dtFrames: number): number {
  // Quantize to ~31 Hz frequency spacing and 20 ms dt buckets for room-acoustic/reverb tolerance.
  const q1 = Math.max(0, Math.min(255, Math.round(bin1 / 2)));
  const q2 = Math.max(0, Math.min(255, Math.round(bin2 / 2)));
  const qDt = Math.max(0, Math.min(255, Math.round(dtFrames / 2)));
  return (q1 << 16) | (q2 << 8) | qDt;
}

/**
 * Deterministic 2D time-frequency constellation peak-pairing using fft.js.
 * Strictly slices ONLY samples inside [windowStartMs, windowEndMs) so outside audio can never influence output.
 */
export function extractSpectralLandmarks(
  fullSamples: Float32Array,
  sampleRateHz: number,
  windowStartMs: number,
  windowEndMs: number,
  options?: { maxLandmarks?: number },
): ExtractedLandmarks {
  if (sampleRateHz !== FEATURE_PARAMS.sampleRateHz) {
    throw new Error(`Expected ${FEATURE_PARAMS.sampleRateHz} Hz mono PCM, got ${sampleRateHz} Hz.`);
  }
  const sIdx = Math.max(0, Math.floor((windowStartMs / 1000) * sampleRateHz));
  const eIdx = Math.min(fullSamples.length, Math.floor((windowEndMs / 1000) * sampleRateHz));
  if (eIdx - sIdx < FEATURE_PARAMS.windowSize) {
    return { extractorVersion: EXTRACTOR_VERSION, startMs: windowStartMs, endMs: windowEndMs, landmarks: [] };
  }

  // Strictly view ONLY inside the authorized interval.
  const slice = fullSamples.subarray(sIdx, eIdx);
  const lengthMs = Math.max(0, windowEndMs - windowStartMs);
  const maxLandmarks = Math.min(
    options?.maxLandmarks ?? FEATURE_PARAMS.maxLandmarksPerWindow,
    FEATURE_PARAMS.maxLandmarksPerWindow,
  );

  const fft = new FFT(FEATURE_PARAMS.windowSize);
  const frameBuf = new Array<number>(FEATURE_PARAMS.windowSize).fill(0);
  const spectrum = fft.createComplexArray() as number[];

  interface RawPeak {
    frame: number;
    tMs: number;
    bin: number;
    bandIdx: number;
    score: number;
  }

  const candidates: RawPeak[] = [];
  const frameCount = Math.floor((slice.length - FEATURE_PARAMS.windowSize) / FEATURE_PARAMS.hopSize) + 1;

  for (let f = 0; f < frameCount; f += 1) {
    const base = f * FEATURE_PARAMS.hopSize;
    let energy = 0;
    for (let i = 0; i < FEATURE_PARAMS.windowSize; i += 1) {
      const v = (slice[base + i] ?? 0) * (HANN_WINDOW[i] ?? 0);
      frameBuf[i] = v;
      energy += v * v;
    }
    if (energy < 1e-6) continue;

    fft.realTransform(spectrum, frameBuf);

    // Log-compressed magnitudes across speech range so quiet formants survive beside loud vowels.
    const mags = new Float32Array(FEATURE_PARAMS.maxFreqBin + 2);
    let sumMag = 0;
    let binCount = 0;
    for (let bin = FEATURE_PARAMS.minFreqBin - 1; bin <= FEATURE_PARAMS.maxFreqBin + 1; bin += 1) {
      const re = spectrum[bin * 2] ?? 0;
      const im = spectrum[bin * 2 + 1] ?? 0;
      const logMag = Math.log1p(Math.hypot(re, im) * 10);
      mags[bin] = logMag;
      if (bin >= FEATURE_PARAMS.minFreqBin && bin <= FEATURE_PARAMS.maxFreqBin) {
        sumMag += logMag;
        binCount += 1;
      }
    }
    const meanMag = binCount > 0 ? sumMag / binCount : 0;
    if (meanMag < 0.02) continue;

    const tMs = Math.round((base / sampleRateHz) * 1000);
    if (tMs < 0 || tMs >= lengthMs) continue;

    for (let bandIdx = 0; bandIdx < SUB_BANDS.length; bandIdx += 1) {
      const [lo, hi] = SUB_BANDS[bandIdx]!;
      let bestBin = -1;
      let bestVal = 0;
      for (let bin = lo; bin <= hi; bin += 1) {
        const val = mags[bin] ?? 0;
        const prev = mags[bin - 1] ?? 0;
        const next = mags[bin + 1] ?? 0;
        if (val > prev && val >= next && val > meanMag * 1.45 && val > bestVal) {
          bestVal = val;
          bestBin = bin;
        }
      }
      if (bestBin >= 0) {
        // Store salience relative to frame mean to suppress broadband hum.
        candidates.push({ frame: f, tMs, bin: bestBin, bandIdx, score: bestVal - meanMag });
      }
    }
  }

  // 2D local time-frequency non-maximum suppression.
  const nmsPeaks: RawPeak[] = [];
  for (let i = 0; i < candidates.length; i += 1) {
    const p = candidates[i]!;
    let isMax = true;
    for (let j = i - 1; j >= 0; j -= 1) {
      const other = candidates[j]!;
      if (p.frame - other.frame > FEATURE_PARAMS.timeNmsFrames) break;
      if (Math.abs(p.bin - other.bin) <= FEATURE_PARAMS.freqNmsBins) {
        // Break exact ties deterministically by preferring the earlier frame.
        if (other.score >= p.score) {
          isMax = false;
          break;
        }
      }
    }
    if (!isMax) continue;
    for (let j = i + 1; j < candidates.length; j += 1) {
      const other = candidates[j]!;
      if (other.frame - p.frame > FEATURE_PARAMS.timeNmsFrames) break;
      if (Math.abs(p.bin - other.bin) <= FEATURE_PARAMS.freqNmsBins) {
        if (other.score > p.score) {
          isMax = false;
          break;
        }
      }
    }
    if (isMax) nmsPeaks.push(p);
  }

  // Even temporal capping per (1s bucket, sub-band) so long clips never truncate their tail.
  const buckets = new Map<string, RawPeak[]>();
  for (const p of nmsPeaks) {
    const sec = Math.floor(p.tMs / 1000);
    const key = `${sec}:${p.bandIdx}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(p);
  }
  const peaks: RawPeak[] = [];
  for (const list of buckets.values()) {
    list.sort((a, b) => b.score - a.score || a.frame - b.frame);
    peaks.push(...list.slice(0, FEATURE_PARAMS.peaksPerSecondPerBand));
  }
  peaks.sort((a, b) => a.frame - b.frame || a.bin - b.bin);

  // Deterministic pairing of anchor peak with up to peakFanOut subsequent peaks in target delta range.
  const landmarks: StoredLandmark[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < peaks.length && landmarks.length < maxLandmarks; i += 1) {
    const anchor = peaks[i]!;
    let paired = 0;
    for (let j = i + 1; j < peaks.length && paired < FEATURE_PARAMS.peakFanOut && landmarks.length < maxLandmarks; j += 1) {
      const target = peaks[j]!;
      const dt = target.frame - anchor.frame;
      if (dt < FEATURE_PARAMS.targetDeltaMinFrames) continue;
      if (dt > FEATURE_PARAMS.targetDeltaMaxFrames) break;
      const hash = packLandmarkHash(anchor.bin, target.bin, dt);
      const dedupKey = `${hash}:${anchor.tMs}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      landmarks.push({ hash, tMs: anchor.tMs });
      paired += 1;
    }
  }

  landmarks.sort((a, b) => a.tMs - b.tMs || a.hash - b.hash);
  return { extractorVersion: EXTRACTOR_VERSION, startMs: windowStartMs, endMs: windowEndMs, landmarks };
}
