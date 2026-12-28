# Countershot Evaluation & Calibration Record

All evaluations below use real **AMI Meeting Corpus** (`CC BY 4.0`, https://groups.inf.ed.ac.uk/ami/corpus/) sessions stored strictly outside Git under `%LOCALAPPDATA%\Countershot\inputs\`. Raw video/audio files, truth manifests and attribution records are never committed to the repository.

> **Source caveat**: AMI recordings use **fixed conference-room cameras** (`Corner.avi`, `Closeup1.avi`) paired with **separate physical far-field microphone arrays** (`Array1-01.wav`, `Array2-01.wav`), not handheld consumer phones. A handheld portrait phone validation remains open for `T118`/`T181`.

## 1. Frozen Calibration (`T063` — Disjoint Tuning Set)

- **Extractor version**: `spec-v3` (`server/media/features.ts`) — deterministic 2D time-frequency constellation peak-pairing over `16 kHz` mono PCM (`windowSize: 1024`, `hopSize: 160` = `10 ms`, 4 speech sub-bands `250–4500 Hz`, log-magnitude peak salience, `±30 ms / ±31 Hz` 2D non-maximum suppression, `peaksPerSecondPerBand: 6`, `peakFanOut: 5`, `dt ∈ [60 ms, 1200 ms]` quantized to `20 ms` buckets, frequency quantized to `~31 Hz`, even per-second capping so full candidate durations are indexed without tail truncation).
- **Tuning manifest**: 12 trials across **6 disjoint AMI sessions** (`ES2005a`–`ES2010a`), completely disjoint from `{ES2002a, ES2003a, ES2004a, IS1000a}`:
  - 6 true overlaps (3 `a_first`, 3 `b_first`, lags `-3400` to `+3600 ms`, each paired with 2 wrong-session decoys).
  - 6 hard negatives (same session/room/speakers 4–5 min later with zero overlap + 2 wrong-session decoys).
  - `tuningManifestDigest`: `6afaba1040e002dab31ab1a6353c2a397813b704eb0ec1085774ea822f437734`.
- **Command**: `npm run calibrate -- --manifest "$env:LOCALAPPDATA\Countershot\inputs\tuning.json"`
- **Frozen thresholds** (`server/media/thresholds.json`, bundled into `dist/server/media/thresholds.json`):
  - `version`: `cal-a4-s1500-r2`
  - `extractorVersion`: `spec-v3`
  - `lagBinMs`: `10`
  - `minAnchors`: `4`
  - `minSpreadMs`: `1500`
  - `minBins`: `2`
  - `minWinnerRunnerRatio`: `2`
  - `competingSeparationMs`: `100`
- **Tuning set result**:
  - True positives matched: **5 / 6**
  - False accepts: **0 / 6**
  - Worst lag error among accepted positives: **10 ms** (`< 100 ms` target)
  - Both start orders (`a_first` and `b_first`) represented among accepted positives.

### Extractor Iteration Summary (Tuning Set Only)

| Extractor | Change | Positives Matched | False Accepts | Worst Error | Root Finding |
| --- | --- | --- | --- | --- | --- |
| `spec-v1` | Initial 64-band peak pairing, global 4096 cap | 0 / 6 | 0 / 6 | — | Global cap truncated 24 s candidates at ~4 s, missing the true overlap entirely; coarse bands amplified HVAC hum collisions. |
| `spec-v2` | 2D NMS, 4 speech sub-bands, per-second cap, 10 ms `dt` | 2 / 6 | 0 / 6 | 10 ms | Full duration indexed and zero false accepts; exact 10 ms `dt` bins rejected matches with small far-field mic arrival/reverb jitter. |
| **`spec-v3`** | `20 ms` `dt` quantization, `fanOut: 5`, `±30 ms` NMS | **5 / 6** | **0 / 6** | **10 ms** | Strong recall across wall-separated arrays while keeping zero false accepts and ≤ 10 ms accuracy. |

## 2. Preliminary Held-Out Check (Disjoint 4-Session Proof Set)

Evaluated frozen `spec-v3` + `cal-a4-s1500-r2` without retuning on the completely disjoint `T025` sessions (`ES2002a`, `ES2003a`, `ES2004a`, `IS1000a`):

| Trial | Kind | Expected Lag | Decision | Winner | Measured Lag | Error | Support |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ami-es2002a-pos-a-first` | positive | `-3500 ms` | `ambiguous` (safe abstain) | `es2002a-b` | `-3495 ms` | 5 ms | 4 |
| `ami-es2003a-pos-b-first` | positive | `+3200 ms` | **`matched`** | `es2003a-b` | `+3195 ms` | **5 ms** | 8 |
| `ami-es2004a-pos-a-first` | positive | `-2700 ms` | **`matched`** | `es2004a-b` | `-2700 ms` | **0 ms** | 9 |
| `ami-neg-wrong-meeting` | negative | — | `ambiguous` (refused) | — | — | — | 3 |
| `ami-neg-same-meeting-no-overlap` | negative | — | `ambiguous` (refused) | — | — | — | 3 |
| `ami-neg-unrelated-site` | negative | — | `ambiguous` (refused) | — | — | — | 2 |

- **Accepted accuracy**: `0 ms` and `5 ms` error (`< 100 ms`).
- **False accepts**: **0 / 3**.
- **Full `SC-002` / `SC-003` / `SC-010` held-out evaluation** (`20` true overlaps + `20` hard negatives with sparse/dense/fused retrieval ablation) remains open at `T171`/`T176`.
