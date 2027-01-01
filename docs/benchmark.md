# SC-004 · Time to a verified answer

This check measures a search as the requester experiences it. It requires a deployed private release, a real planning service and live Box and Pinecone access. No scored run has been made on this revision.

## Eligibility

Use a disposable pair with both owners' consent and one active requester. Confirm release fingerprints for A, B and C, source rights, planned deletion and the approved budget. Keep the evaluation answers sealed. This workload is independent of held-out retrieval scoring. Keep all inputs and credentials outside Git.

On B prepare exactly ten different authorized Box recordings, each 20–40 seconds long. Wait for every import and index update to finish. On A upload separate recordings with unique perspective labels. Prepare known matches from independent visual cues and verify negatives against the entire collection. Do not change the collection or thresholds between requests. Start without any open requests. Do not schedule new imports during the run.

One warm-up and 100 measured searches require 101 new model decisions. At the current reservation of USD 0.01 per attempt that requires at least USD 1.01 of unused inference allowance, plus separate provider and infrastructure headroom. The current USD 1 production allowance cannot cover this. Do not run on that allowance, reuse decisions, reset a meter, change the workload or use a fixture to get a score. The current private test authorization is also insufficient.

## Freeze the private workload

Use a UTF-8 JSON file without a BOM. Preserve its SHA-256 independently before testing.

| Field | Value |
| --- | --- |
| `buildId`, `origin`, `org` | The exact verified release ID, private requester Sprite HTTPS origin without a trailing slash and authorized Fly organization |
| `provider` | The configured planning provider identifier for the benchmarked release |
| `collection` | Ten distinct lowercase SHA-256 digests for B's current recordings |
| `warmup` | A single trial with a known answer, excluded from scoring |
| `trials` | 100 trials in fixed order, starting with a match and alternating with a true miss |

A trial contains `source` (A's lowercase recording digest), `startMs`, `selectedMs`, `endMs` (integer milliseconds spanning eight seconds, including the selected instant and excluding the end) and `expected`. A known match has an expected object with `sha256` for the correct B recording and `instantMs` for its independently measured cue. Use JSON null for a true miss.

Run the offline check from the repository root with the private absolute path in `$file` and the independently frozen lowercase digest in `$freeze`.

```powershell
npm run build:server
npm run benchmark -- --check $file $freeze
```

## Authorized execution

After funding and clearance, use a fresh Chrome profile on the operator workstation with authenticated Fly CLI access. Supply the following process-only variables via the private operator environment. Never paste values into a terminal transcript or the workload.

- `COUNTERSHOT_BENCHMARK_APPROVAL` holds the approved workload digest. `COUNTERSHOT_BENCHMARK_ORIGIN` must independently match the exact requester URL.
- `COUNTERSHOT_BENCHMARK_REMAINING_CENTS` is an operator attestation of the verified unused allocation. It cannot increase the service meter or replace provider billing checks.
- `COUNTERSHOT_BENCHMARK_OWNER_PROXY` is a time-limited service proxy grant for A only. Use a separate disposable login through `COUNTERSHOT_BENCHMARK_USERNAME` and `COUNTERSHOT_BENCHMARK_PASSWORD`. The operator process adds the grant only on requests to A. It refuses redirects to other origins.

Only after those checks run `npm run benchmark -- --run $file $freeze`. The runner uses visible controls. It sends one request at a time with a new operation ID, measures through the rendered answer, inspects the private B receipt over authenticated CLI stdin, then closes the request in A and verifies there is no active request or review in B. The check aborts if independent state cannot be established. Reconcile any unfinished operation before further testing. Never replay a request with an unknown charge. Revoke temporary grants after use.

## Reading the evidence

Keep the generated `dist/benchmark/<run>/results.json` private. It contains the build ID, frozen digest, timings and hashed operation IDs. The initial health, login and scope inspection durations are separate from the excluded warm-up. Record actual suspension status, cold wake, ingest, indexing, human review and costs separately. Initial access timings alone cannot establish a cold wake.

Elapsed milliseconds run from a trusted click on **Find another view** through a frame with a visible matching status and the next animation frame. This conservative measurement includes the operator proxy, permission checks, model planning, matching and UI refresh. Planning measures the requester server's planning call. Retrieval covers ranking and its permission checks. Comparison covers the remaining interval between starting retrieval and recording the complete result. Review measures the time from that result to creation of the pending review on B. Rendering measures the final wish response through the frame observation. Stage times are diagnostic and do not replace elapsed time.

A match requires exactly one pending review, the right recording and absolute cue error strictly below 100 ms. A miss must be complete with no pending review. Every attempt must record live Pinecone ranking and all ten competing recordings. The audit rejects missing evidence or changed scope. Incorrect outcomes, failures, timeouts and absent results count as infinite latency. Sort all 100 values and take element 95 for p95. A pass needs a complete run and at least 95 correct results strictly below 3000 ms. Any failed run exits nonzero.

The known-answer unit tests cover the cutoff, invalid evidence and wrong cameras. The Chrome fixture tests use local services, synthetic provider responses and a small corpus to check the rendered miss, pending review and retirement. Neither test produces an eligible latency result.
