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

## 3. Blinded scoring protocol for the current candidate

**Status on 30 December 2026.** The [reserve](recording-guide.md) is sealed. A reserve of clips is insufficient to establish independent timing or processing clearance. No final predictions or scores were produced. The local reference implementation ran synthetic audio tests with a delayed positive, a negative and silence. The scorer also rejects exactly 100 ms error. The earlier AMI proof and open development search tests are separate.

### What counts

Score the first proposed acoustic alignment before anyone previews or declines a cut. The same permitted selection, mark, candidates and dependencies apply to each method. A person rejecting a wrong proposal does not erase a false acceptance. A supported alignment that catches the wrong visual subject remains an acoustic result. Report subject visibility and the owner’s actual decision separately. Missing evidence, ambiguity, quiet input and incomplete work must remain visible.

* A proposal must cover the selected instant and identify the correct recording. Compute absolute lag error in milliseconds on supported same-source proposals. The error must be strictly below 100 ms. A runner-up never rescues the first choice. A proposal outside coverage is incomplete and counts against the method.
* Keep all negative trials. Count any proposed match on a negative as a false acceptance. A timeout or invalid prediction is incomplete and cannot establish a safe refusal.
* Before expansion record the first 1, 5 and 20 hits for each ranking. Source recall needs the correct recording. Window recall also needs the true contributor instant in the half-open window, including its start and excluding its end. Track omissions after expansion separately. Freeze all source group dependencies so reused recordings remain visible.
* Require at least 18 correct first choices among 20 positives, zero false accepts among 20 negatives, every supported error below 100 ms and at least 18 first-pass fused window hits in the top 20. Report raw counts, all failures, runner-up confusion, median and worst error for each method. Do not claim population accuracy.

### Order of operations

1. An independent curator validates rights, physical cues, selected times, subject labels, negatives against every candidate, and separation from proof, calibration and development events. Keep aliases opaque. Store a separate answers.json with the agreed SHA-256 in the private manifest. No independent answer file has been supplied for this release.
2. Freeze revision and clean input digest, fixture and configuration hashes, actual durations, model and runtime versions, thresholds, projection, schema, scope, ranking, expansion, limits and this scoring rule. Freeze [SC-004](benchmark.md) separately. Compare the served identifiers for A, B, C and the sample using the [deployment procedure](deployment.md). Resolve discrepancies and repeat live checks **before** unsealing labels. This gate is open.
3. Collect all blinded live predictions before scoring. Record scope, ranking, provider errors, elapsed stages, cost and decisions on the private service. Never send a manifest, path or answers to the service. Keep the sponsored route separate from the local reference. Its fresh matching release and provider processing rights are pending.
4. Only after the preceding gates, run `npm run evaluate -- --manifest "$manifest" --freeze "$digest"` locally with a previously approved lowercase SHA-256. Use a private working directory outside Git for the inputs. The runner requires 40 held-out rows and verifies media digests. It writes predictions exclusively before reading and checking answers. It then requires 20 positives and 20 negatives. Preserve both outputs. If interrupted, retain the first evidence and reconcile it before attempting recovery.
5. [The local runner](../scripts/evaluate.ts) compares nearest available capture time, envelope correlation, exhaustive landmark verification, sparse, dense and fused rankings. It preserves missing dates and records preparation and method timing. Its local ranking uses exhaustive rivals to decide when expansion is needed. It makes zero provider calls. This cannot establish Pinecone recall, paid cost or deployed latency. Inspect the [per-trial decisions](../scripts/evaluation-score.ts) and score live evidence separately. A successful process exit alone does not certify any threshold.

Use new held-out events for any change made after seeing answers. Retain the original score and explain the change.
