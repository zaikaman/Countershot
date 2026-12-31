# Agent, media and interaction contract

## Agent decisions

A owns the goal and its history. B owns the selected archive, private review and final permission. C sees only paired, time-limited sound features. The [HTTP contract](http.md) names each boundary.

1. Validate both opt-ins, the source version and the chosen instant. Store only the question Alex confirmed for Jo. Analyze the permitted selection and rank usable sound windows by distinctiveness. Try one window, then at most two unused alternatives on weak evidence. Never extend the scope silently.
2. Persist the chosen action, attempt key, authorized bounds and safe explanation before running work. A saved miss waits for changed material. A one-time miss stops. On a new version use the same wish and permitted windows. Dismissed versions remain excluded. At most one private review is pending.
3. On B, run a complete marker-based listing of the configured folder through the discovered gateway. Persist new version work and the next marker together. Download to bounded temporary storage, confirm membership, version and actual size, then index. Apply the [current-version rules](../data-model.md#box-observations) before every comparison, including cached alternatives. Never treat an interrupted list, permission failure, throttle or download error as no match. Pause after bounded retries. Discard partial bytes and reconcile interrupted jobs on wake.
4. Run scheduled and manual checks through the same work queue. Record actual trigger, due time, started time, finish and outcome separately. Run cleanup even if there is nothing to search. Stop work on a newer revision or closure. Only B can approve a release.
5. Use the [retrieval contract](discovery-export.md#search-and-verify) in the live private search. Query Pinecone with the active projection, verify contenders with C and check remaining versions as a veto. Reject an omitted winner after bounded expansion. A retrieval error cannot be converted to a miss by the local verifier.
6. Jo's playback decision never starts a save. Follow the [keepsake sequence](discovery-export.md#save-a-keepsake). Preserve orientation, framing and original presentation offsets. Render only the approved overlap at normal speed, zero-based, with one Alex soundtrack for the composite. Decode and inspect first and last picture and sound, including encoder padding. Check both final previews against the uploaded digest. An excerpt reuses the approved B cut unchanged.

### Required planning for new account and visitor searches

The December 30 [account and visitor contract](../../../docs/contracts.md#which-contract-applies) supersedes the optional policy below for explicit angle searches in those services. After consent, the application derives the allowed windows locally. The LLM receives only a relative direction and a small map of sound variation categories. It must choose an offered action. The service checks the current authorization again and stores the plan for later authorized retries of that same search. Failure or a missing plan stops the new comparison. The word index, proactive scans and existing playback permissions remain independent. Include the required model round trip in end-to-end latency.

### Optional model on A

This earlier design describes the legacy operator path only. It does not permit bypassing the required first decision above.

| Mode | Configuration | Behavior |
| --- | --- | --- |
| Policy | Default when no AI settings are supplied | Use deterministic window ranking, follow-up and status explanations |
| Direct | `AI_MODEL`, `AI_API_KEY` and `AI_BASE_URL` on A only | POST to the configured API root plus `/chat/completions` with server-side bearer authentication |
| Gateway | `AI_MODEL` and an explicitly selected model connector | Resolve the connected gateway, validate the provider's advertised compatible path and omit Authorization. Reject mixed credentials |

Require an operator-approved HTTPS destination for direct mode and validate configuration before use. A partial configuration reports a setup problem and uses policy. An owner must opt in after seeing the provider and the exact data categories. Never take a destination from a wish.

Input is a small summary such as `{"signal":"weak","eligible":["try_window_2","try_window_3"],"attemptsLeft":1}`. No names, questions, file contents, text from media, timing fingerprints, credentials or private labels. Output must contain only `{"action":"try_window_2"}` or another offered action. When a better window exists, offer only valid next windows. Never let the model authorize a recipient, extend consent, decide identity, approve or run arbitrary commands. Record at most one paid attempt per decision key. The model may rank future eligible windows in advance. At decision time use an already validated suggestion or the deterministic policy immediately. Never wait for a model response on the search path. Discard late responses for a past decision. Use a five-second timeout, no automatic replay and policy recovery on error or malformed output. Persist unknown billing separately and suspend further paid requests on this wish until reconciled. Do not pause local search, review or delivery because of billing. Only a missing permission, unusable input or exhausted operational retry requires intervention on the search itself.

## Timing and media

- Probe track timestamps, orientation, duration and streams. Preserve the relationship between audio and video on a common media clock. Spawn fixed FFmpeg argument arrays without a shell. Restrict inputs to validated local files, cap wall time, memory, decoded samples and output, and clean up on cancellation. Expose a specific recoverable error for exceeded limits.
- Extract 16 kHz mono working audio locally. Reject near-constant regions. Use normalized envelope correlation only for the local cleared comparison baseline. On the deployed path pair nearby spectral peaks into timed landmarks. Use only anchors and partner peaks inside the permitted window. Send relative times with opaque aliases. Keep bounds on batch size and combine runner-up evidence across batches before selecting a winner.
- Vote on B time minus request-relative A time. Require agreement across multiple separated regions, adequate distinct anchors, a clear lead over the next offset and clip, and coverage at the selected instant. Downweight common sounds. Freeze and record decision thresholds before held-out trials. A shared broadcast may still match acoustically. Only Jo can confirm the view.
### Wire coordinates

Use integer elapsed milliseconds and half-open intervals. A alone retains the request origin S and duration A. It verifies 0 ≤ S ≤ selectedA < E ≤ durationA and sends lengthMs L = E − S and instantMs q = selectedA − S. All A landmarks use x = timeA − S, even on later analysis windows. Every peak must lie inside the authorized selection. B landmarks use y from B's media origin after preserving original track offsets.

C reports shiftMs k = y − x to B. B alone knows durationB. Intersect [k,k+L) with [0,durationB) to obtain the maximum proposal, then intersect that with the inward trim and verified encoder bounds to obtain [u,v). Reject unless u ≤ k+q < v. B stores and returns only after approval the relative placement `{startRelMs, durationMs, shiftMs, label, confirmedAt, adjustmentMs, expiry}` where `startRelMs = u - k`, `durationMs = v - u` and `shiftMs = k`. B never needs A's absolute source origin or file length. Before approval return only safe progress to A.

Wire request fields for `PUT /queries/{alias}` include `{pairAlias, pairRevision, wishAlias, wishRevision, saved, attempt, lengthMs, instantMs, extractorVersion, expiry, landmarks}` (no `S` or `durationA`). Wire batch fields for `POST /compare` include `{pairAlias, pairRevision, wishAlias, wishRevision, attempt, extractorVersion, batchIndex, batchTotal, candidates}`, returning per-batch `{shiftMs, supportCount, weightedScore, spreadMs, binCount, competingLagSupport}` to B only so B merges across the entire corpus.

A validates 0 ≤ startRelMs ≤ q < startRelMs + durationMs ≤ L. It computes startA = S + startRelMs and signed source lag d = k − S exactly once. Any later inward adjustment must preserve the instant and use a separate excerpt offset if playback begins after u. Use the original approved start for mapping the excerpt's zero. This equivalent full-clock formula is the independent test oracle.

```text
d = timeB - timeA
startA = max(requestStartA, 0, -d, approvedStartB - d)
endA   = min(requestEndA, durationA, durationB - d, approvedEndB - d)
accept only if startA <= selectedA < endA
excerptTime = currentA - (approvedStartB - d)
```

For a serialized example, S = 5000, L = 8000, q = 3200, k = 10400, [u,v) = [11400,17400), startRelMs = 1000 and durationMs = 6000. A restores startA = 6000 and d = 5400. Test this exchange over real serialized messages for both signs, a nonzero subwindow, exact ends and a narrowed playback start. Jo's final trim must already lie within that preview. For a laugh at 8200 and 13600, d is +5400. A request [5000,13000) and B approval [11400,17400) yield [6000,12000) on A and a laugh at 2200 in the cut. Test negative and zero offsets, an exclusive end and a trim that removes the instant.

- Re-encode the permitted interval with only selected video and audio. Normalize rotation without cropping, remove chapters, location, titles, source metadata and extra streams. Use a shared cut origin for timestamps. Inspect decoded endpoints and encoder padding. If an endpoint needs inward rounding, show the actual resulting bounds for fresh review. Reject any uncertain or empty cut. A timing adjustment can only narrow playback within the reviewed bytes.
- B previews this final file with its audio, recipient, duration, rights and expiry. On approval store its digest and deliver those same bytes. Reject digest or grant mismatch. Never fall back to the original.

## Interaction acceptance

Use Taste for design, implementation and review. Start with the film, elapsed time, captions and **Find another view** beside the playhead. Use a near-black viewing surface, restrained typography, high-contrast controls and a warm accent sampled from cleared footage. Keep evidence behind **How we found this**.

Jo can trim either end by keyboard, touch or labelled time controls. Rebuild the preview and update **Share 6 seconds with Alex** to the actual duration and recipient. Keep decline visible. Distinguish a private rejection of one candidate from closing the whole request. Default to playback only. Offer Jo a distinct save action after release. Test both people's previews, refusal, upload uncertainty and keyboard focus against the [design reference](../../../DESIGN_REFERENCE.md).

Apply the [live action check](http.md#playback-authorization) before reusing buffered media. On **Show both sides**, retain an in-range time or seek to the shared start. Use side-by-side views on laptop and stacked views or a labelled switch on phones. Keep A audible, B muted and captions aligned to A. Wait for both to be ready. Pause both on stall or seek, synchronize before resuming and stop at the exclusive end. Measure presented times, correct persistent drift and stop with an explanation if alignment remains unreliable. Never reveal extra frames to repair drift.

Test portrait and landscape framing, a narrow phone and laptop, user-initiated play, muted comprehension, labelled controls, visible keyboard focus and focus return, live status announcements, reduced motion and an alternative to dragging. No decision depends on sound, color or animation alone.

## Calibration and measurement

Use `server/media/compare.ts` as the sole timing scorer. Store a versioned configuration in `server/media/thresholds.json`. Begin with 16 kHz mono, 1024-sample Hann windows, 160-sample hops and 10 ms lag bins. Pair local spectral maxima from distinct times inside scope. Cap each anchor's fan-out at five. Deduplicate anchor votes per lag and attenuate widely shared keys by the reciprocal of their candidate frequency in a frozen tuning reference, with a minimum denominator of one. Keep the reference version fixed across batches. Combine evidence for the whole eligible pool before comparing runners-up. Use the same feature version and timing scorer everywhere. Label local and visitor retrieval substitutes.

On separate tuning material with at least six true overlaps and six hard negatives, record unique supporting query anchors, spread between first and last, distinct one-second query bins, and support for the best competing lag outside ±100 ms and the next clip. A score is the sum of weighted distinct anchor votes. Require positive score, at least two supported time bins, coverage of the instant, and a unique lead over both competitors. Sweep minimum anchors {4, 8, 12}, minimum spread {500, 1000, 1500} ms and minimum winner/runner ratio {1.25, 1.5, 2}. A zero runner with positive winner gives an infinite ratio. Ties abstain. Refine accepted lag by the median inlier time difference. Reject timings inconsistent across regions.

Discard configurations with a false acceptance or accepted error ≥100 ms. Choose highest correct retrieval, then smallest worst timing error, then stricter thresholds in the order listed. Require at least one correct result and both start orders represented among successes. If no configuration qualifies, record failure and revisit extraction before evaluating. Freeze thresholds, ranking version, tuning manifest digest and code revision. Never tune using the initial proof or held-out labels. Changes after unblinding require a new evaluation set for new claims.

For SC-004 use a deployed warm collection of ten authorized, indexed 20–40 second recordings, one active requester and concurrency one. Warm once without scoring, then run 100 distinct operation IDs in fixed alternating order, 50 known matches and 50 true misses. Restore independent test state between runs without caching outcomes. Measure from the user action to the first rendered correct pending-review or completed-miss state including polling and required scope checks. Use a monotonic clock. Include failures, wrong results and timeouts as infinite latency. Report count strictly below 3000 ms, nearest-rank p95 (sorted element 95), raw redacted times and separately measured cold operations. Require at least 95 successes. Do not substitute microbenchmarks or the time of the first HTTP acknowledgment. Include live Pinecone retrieval, each membership check and the complete rival check. For SC-010 use the [frozen retrieval protocol](discovery-export.md#evidence-and-fallback-boundaries). Report duration by stage and separate end-to-end outcomes from first-pass recall.

## Initial resource limits

Set defaults in `server/config.ts` and record effective values with each run. Keep the strict 30 MiB input cutoff. Treat these as initial engineering budgets to test on the approved devices. If a supported fixture cannot run, record and correct the budget or report a blocker. Do not silently truncate input or relabel a failure as a miss.

| Component | Limit and behavior at the boundary |
| --- | --- |
| Probe and decode | Probe 10 seconds. Decode or render 60 seconds per job. One media process and one analysis worker per private role. Start with a 256 MiB worker heap and 512 MiB media-process memory ceiling per job, monitored independently of the heap. Terminate and clean up on overrun |
| Media work | Stream PCM in blocks of at most 160,000 samples, with a rolling maximum of 960,000 samples in memory. Split longer analysis into bounded blocks with overlapping analysis context inside scope. Cap stderr at 64 KiB and a rendered file at 32 MiB. Check output and disk space while writing |
| Comparison | At most 4,096 landmarks and 512 KiB per message. Page by stable batch index and total, deduplicate repeated pages and refuse to rank on missing pages. Limit each queued scan to 100 items per worker run, checkpoint excess and continue without reporting a completed miss |
| Search and save | Eight-second windows, four-second stride, initial 20 hits per scope, one expansion to 80. Keep each feature message under the comparison cap. Bound provider batches to tested limits. Maximum final film 32 MiB, maximum Box multipart request 50 MiB. Ten-minute save deadline clipped to earlier expiry. Abort on overrun and remove partials |
| Private storage | Reserve up to 2 GiB working storage per owner, 256 MiB for C. Reserve space before work. Stop new writes with cleanup and recovery guidance if the budget is exhausted. Preserve originals and denial records |
| Visitor process | One active render per process, one pending render per visitor, 128 MiB writable space per visitor, 512 MiB total working files. Limit to ten active visitor sessions and 30 state-changing requests per minute per session. Reject excess work with a retry time. Use a smaller tested worker profile if the hosting limit requires it |
| Controlled playback | Keep B muted. Re-align after three consecutive samples more than 80 ms apart from target. Pause and explain failure after two unsuccessful corrections within five seconds. Stop immediately on expiry or denial. Never play out-of-bounds footage to compensate |

Test exactly at and just over each maximum, timeout, cancellation, saturation and recovery. Apply bounded backpressure for stream chunks. Preserve end-to-end ordering and all eligible data across pages. Keep review and denial endpoints responsive under load.
