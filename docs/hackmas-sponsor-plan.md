# Countershot · Fly.io and sponsor code changes

**Feature 002 · Engineering plan for main · 1 January 2027**

**Ship each phase to production before handing off.** One agent owns implementation, verification, the push to `main`, rollout and production checks for its phase. Phase 7 verifies the combined result and ships any necessary fixes.

## Implementation order

These numbers refer to this follow-up. The original [competition passes](../specs/002-restore-discovery/tasks.md#hackathon-mode) are complete. The user has requested these six changes and final QA as the next scope. Keep T089–T093 and larger benchmarks deferred.

| Order | Change | Main boundary | Dependency |
| --- | --- | --- | --- |
| 1 | Use a spoken phrase to mark a camera search | React state and existing account API | Existing timed draft, no new provider access |
| 2 | Add native Deepgram routing through an isolated account Sprite | Account configuration, private service and connector | Local contract tests first. Live switch requires a verified private route |
| 3 | Resume the correct background check after the browser closes | Visitor queue, role-specific API and React state | Existing persistence and role revision |
| 4 | Summarize Pinecone retrieval and timing decisions | Search attempt evidence and authorized check details | Step 3 for the role-filtered API |
| 5 | Explain Box import exclusions and avoid reprocessing saved exports | Owner inventory, receipts and library | Independent of speech and visitor work |
| 6 | Make WorkOS audit retries safe across worker restarts | Account outbox, delivery and event history | Existing approval and withdrawal transactions |
| 7 | Verify the combined release and ship fixes | Clean candidate, release suite and production checks | Check the actual releases from phases 1–6 |

**Starting point.** At the plan update, phase 1 was committed locally as `ef8124d` on top of remote `cefeb6b`. [Local evidence](../specs/002-restore-discovery/evidence.md#selected-phrase-to-camera-mark) covers 18 integration and 104 browser cases with controlled speech and planning. Check the current branch, remote and deployed revision first. Reuse this work if unchanged. The first agent should release it and include the reviewed plan update in the same push. If already deployed, verify the serving build and close any missing checks.

## Production workflow for every phase

When assigned a phase with the production prompt, proceed through commit, push, deployment and verification of that phase without another routine approval request. This supersedes earlier local-only instructions for the assigned work. Preserve existing authorizations for media, provider access, account use, spending and visitor admission. Keep README, demo video and contest submission out of scope.

1. **Establish the baseline.** Follow [AGENTS.md](../AGENTS.md). Use PowerShell, full command names and one writer on `main`. Check `git branch --show-current`, `git status --short --branch`, `git fetch origin main` and `git log --oneline origin/main..HEAD`. Review all outgoing commits, working changes and untracked inputs. Preserve unrelated work. Read the latest [handoff](../specs/002-restore-discovery/handoff.md), [architecture](../specs/002-restore-discovery/plan.md), relevant [partner contract](../specs/002-restore-discovery/contracts/partners.md) and [scenarios](../specs/002-restore-discovery/quickstart.md). Capture the current Fly image, serving visitor manifest and matching account pin, active speech route and compatible rollback targets.
2. **Implement and verify.** Use Taste and the [UI guide](../web/DESIGN.md) for UI work. Apply section 7 to the actual phase diff. Include successful and denied paths, verify changed boundaries and fix phase regressions. Reuse equivalent evidence for unchanged inputs. Preserve explicit consent, isolation, revocation and cleanup. Keep Try signup-free and both samples free of WorkOS and Deepgram.
3. **Prepare the release.** Check [operations](operations.md) and the [release audit](release-audit.md#public-visitor-service). Verify applicable provider permissions, available capacity, the USD 10 event ceiling before credits, existing reservations and cleanup. Include new local results and scope in the existing evidence and handoff. Stage explicit files or hunks, review `git diff --cached` and `git diff --cached --check`, then commit the phase on `main`. Check the entire outgoing diff against current remote main. Do not push unrelated commits, private captures or credentials. If remote main advanced, reconcile and recheck changed inputs before a normal fast-forward push.
4. **Push and follow CI.** Record `git rev-parse HEAD` and run `git push origin main`. Follow the [GitHub Actions workflow](../.github/workflows/ci-cd.yml) for that exact SHA through checks, contract, integration and browser jobs and **Fly production**. Verify the rollout step actually ran. The workflow skips rollout if main moves. Inspect failures, fix and retest narrowly, then push the corrective commit and follow its run. Never force-push or bypass failed checks.
5. **Verify every affected service.** The workflow deploys the account Machine. Check its running image against the intended SHA, public health and served frontend against the tested artifact. Apply the service-specific steps below. Exercise the changed behavior on the actual hosted route with approved test data. Reuse prior proofs for unchanged services. A green CI run alone cannot verify a separate Sprite or a provider operation.
6. **Recover and hand off.** If production breaks, stop further rollouts, restore the last compatible application and matching pin or repair forward when rollback would invalidate data or grants. Follow [rollback guidance](operations.md#production-and-rollback). Recheck health and the broken path. Preserve all sessions, revocations, ledgers and approved data. Never reset a volume or force-push history to recover.

### Production checks by phase

| Phase | Required rollout and observable result |
| --- | --- |
| 1 · Speech selection | Verify the account app serves the new control. On an approved account draft, choose a later hit, play past it and transfer. The correct recording and selected time open with fresh consent required. Transfer alone issues no camera search or new transcription. |
| 2 · Speech transport | Ship the compatible account build. Package and deploy the private adapter separately where authorized. Confirm the exact grant, private authentication, opt-out, bounds and denials before switching. Check the active route with an approved end-to-end request. If activation is blocked, keep the existing direct setting and report **account code deployed, connector pending**. Never silently retry a failed operation through another route. |
| 3 · Visitor recovery | Roll out the visitor package and matching account pin. Verify return through Try, correct role, a real pending or completed result, isolation across two sessions and loss of access on withdrawal. |
| 4 · Pinecone evidence | Roll out the visitor package and pin again for this revision. Verify the contributor sees measured counts only for a uniquely linked attempt. Inspect requester and stale-session responses for leaks. Check approved test data is retired. |
| 5 · Box imports | Verify the hosted owner library shows reconciled counts and handles denied downloads. Check approved existing records first. Use controlled coverage for any write or export without a current grant and identify the unverified live case. |
| 6 · WorkOS delivery | Ship the regression and any justified fix. Verify the serving account build and owner history. Test retry races with controlled clocks locally. Verify authorized delivery and withdrawal without intentionally disrupting production. |
| 7 · Combined QA | Verify the final clean revision and the actual account image, visitor manifest and speech route together. Ship and verify any fixes under this same workflow. If nothing changed, verify the existing deployment without an empty commit. |

**Visitor rollout.** For phases 3 and 4 and any other change affecting the deployed visitor, use the [packer](../infra/pack-demo.mjs), [rehearsal](../infra/rehearse-demo.ps1) and [previous rollout](../specs/002-restore-discovery/evidence.md#candidate-and-rollout). Build from the tested revision and verify the manifest and archive. Retain the previous package and pin. Coordinate the account pin with the Fly rollout, drain active work before swapping, and preserve the ledger, grants, visitor state and cleanup jobs. Verify Sprite health, readiness, account admission and served assets agree. Restore the compatible pair on failure. Keep existing access restrictions in effect.

**Handoff rule.** Give the next session the commit, CI run URL, actual Fly image or release, relevant Sprite manifest, active route, verified behavior, cleanup and any gaps. Record post-deploy results in the chat handoff and carry them into the next phase’s existing evidence update. A documentation-only push also triggers deployment. Avoid a second release solely to record the first. If the rollout fails or is skipped, resolve it before moving on. An independent provider check can remain pending when the deployed route is safe and accurately identified.

## 1. Deepgram · Carry a selected phrase into camera matching

**User story.** An owner remembers what was said just before a reaction. They search a private draft, choose one occurrence, correct the instant if needed and ask Countershot to find the other view. The only information carried into the editor is the original recording selection and time.

The current [speech controls](../web/src/MemoryFinder.tsx) can find a phrase and open a muted [draft preview](../web/src/Captions.tsx). [Solo.tsx](../web/src/Solo.tsx) already opens ordinary memory hits with an `open(item, ms)` callback. Reuse this callback. This change can be tested locally with a controlled speech response while connector access is pending.

1. Add a separate `selectedHitMs` state to `DraftPreview`. The existing `at` value follows `onTimeUpdate` and must continue driving captions. Initialize selection from the first phrase hit, update it only when the owner picks another occurrence, and reset it when a new query starts. Treat zero milliseconds as valid. Thread an optional callback through `SpeechFinder`, `SpeechRecording` and `DraftPreview`. Offer **Use this instant** beside the selected timestamp on account recordings. Keep ordinary playback, selecting a different occurrence and **Back to camera matching** independent. Leave the action absent in both samples.
2. Bind the selected occurrence to the active version, draft revision and integer hit time in milliseconds. Use the selected hit, even if playback has advanced. Reject a missing hit, changed revision, excluded Box source, stale response or out-of-range time. Use the current `/api/solo` response to check version and speech revision before transfer. Discard the result if the recording or selection changes during that request. Keep server-side search authorization authoritative. Clear the pending action on recording change, withdrawal or logout.
3. Pause the preview, return to the existing editor and use its selection and seek path. Reset old results and planning permission. Wait for the correct recording to load before seeking. Give keyboard focus to the marked instant, announce the time and let the owner adjust it. Never copy the spoken phrase into the question, a URL, browser storage, audit event or planning request.
4. Require a separate search action and the usual planning consent. Match using original acoustic evidence and the existing rival checks. Leave automatic discovery unchanged. Preserve the existing **Keep looking** choice after a completed miss. A speech hit cannot authorize event comparisons, a new wish, a share or an export.
5. Test with two independently captured, cleared recordings of one spoken moment and one unrelated take. Establish timing with an independent visible cue before running the search. The previous Spanish synthetic clip proves phrase timing only. Do not upload visitor footage for transcription based on its visitor license.

**Acceptance tests**

- [ ] Extend [partners.spec.ts](../tests/browser/partners.spec.ts) with two occurrences and a different initially selected recording. Select the second occurrence, advance playback, transfer the hit and verify the editor time, correct video, paused draft, reset consent and zero automatic searches.
- [ ] Extend [solo.test.ts](../tests/integration/solo.test.ts) and [memory.test.ts](../tests/integration/memory.test.ts) for stale revisions, lost ownership, withdrawal mid-request and unchanged authored captions. Inspect outbound test payloads for transcript leakage. Verify manual selection and local speech remain available as configured.
- [ ] Confirm the intended pair plays with one soundtrack and under 100 ms error against the independent cue. The wrong take must remain unavailable. If only a controlled transport was used, record that distinction. Assert that the search request uses the selected or manually adjusted millisecond and contains no draft text. No database migration or new route is needed.

## 2. Deepgram · Route account speech through a private connector

**Decision gate.** First confirm a suitable private account Sprite and a restricted authenticated route from the account Machine. Check Fly discovery, approved audio processing, provider retention, allowed destination, request and response limits, funding, and rollback. If any condition fails, retain the documented direct configuration and record the missing condition. Do not repurpose the demo or planner Sprite.

### Proposed request path

```text
Owner selects one version and consents
    → Account Machine validates ownership, scope and speech revision
    → FFmpeg extracts bounded mono PCM and the account reserves seconds
    → Private speech adapter authenticates the account request
    → Native Fly connector calls Deepgram /v1/listen
    → Account validates complete timed words and rechecks permission
    → Private draft becomes searchable by that owner
```

1. **Separate configuration from transport.** In [partners.ts](../server/integrations/partners.ts), make speech a typed choice between direct API and private adapter. Proposed setting `DEEPGRAM_TRANSPORT=direct|sprite`. Preserve existing direct deployments during migration. Require a pinned private endpoint and dedicated service credential in Sprite mode. Keep enablement, verified retention, approved seconds and production WorkOS startup checks. Reject ambiguous or incomplete configuration. Keep local no-provider mode and test injection. In [workspace.ts](../scripts/workspace.ts), remove adapter secrets from child-process environments.
2. **Extract a narrow operation.** In [deepgram.ts](../server/integrations/deepgram.ts), keep source validation, revision handling, quota accounting, cancellation and parsing on the account host. Pass only PCM, validated language, abort signal and an opaque single-use operation ID to the transport. Preserve the current two-job cap, 90-second total deadline, 19,200,000-byte PCM limit, 3,000,000-byte response limit and word validation. Reserve rounded-up seconds before transmission, including failed attempts.
3. **Implement the private adapter.** Proposed files `server/integrations/speech-transport.ts` and `scripts/speech-adapter.ts`. Expose one authenticated POST operation on private ingress. Validate identity, expiry, replay, language, content type and actual byte count before upstream dispatch. Restrict concurrency and refuse redirects, arbitrary URLs, caller-selected headers and unrelated gateway operations. Discover the exact connector grant for this Sprite. Deny the visitor and every ungranted role.
4. **Pin request semantics.** Use the existing Nova-3 model, supported explicit language, linear16 mono at 16 kHz, punctuation, utterances and `mip_opt_out=true`. Verify that the gateway preserves those parameters. Keep the Deepgram key in Fly’s connector vault for this route. Exclude filenames, video, questions, owner IDs, other captions and source URLs. Avoid persistence of audio and response bodies on the adapter. Log only redacted outcome, timing and metering information.
5. **Handle uncertainty.** Bound the adapter deadline inside the account deadline. Cancel upstream on disconnect where possible. Reject duplicate operation IDs before another send and retain only the minimal replay record through expiry. On an uncertain upstream outcome, preserve the reservation and reconcile before retry. Surface a failed draft as unavailable. Never silently retry via another transport or provider. Recheck scope and consent immediately before dispatch and before commit. Withdrawal must invalidate late responses.
6. **Integrate deployment and proof.** Package the adapter as a separate entry point, with no visitor or account volume mounted. Keep service authentication distinct from the upstream credential. Update the relevant build allowlist and verification inputs. If storing route provenance, add an additive migration with an explicit unknown value for historical rows and a populated upgrade test. Preserve the usage ledger across rollback.

**Test before switching.** Add a transport contract suite and register it with the repository test runner. Extend [memory integration](../tests/integration/memory.test.ts) and [workspace configuration tests](../tests/contract/workspaces.test.ts). Cover disabled, direct and connector modes, malformed configuration, forged or expired requests, replay, 403, 429, timeout, oversized input, invalid word times, withdrawal during processing and quota exhaustion. Confirm one upstream dispatch and no secret or payload logging.

**Hosted acceptance.** Within the approved audio and spending scope, use a short synthetic non-English clip through the account controls. Verify the adapter receipt and actual native connector route, timestamp jump, muted preview, erasure and cost reconciliation. Confirm denial of unrelated endpoints and visitor access. A standalone gateway probe cannot close this step. Retire temporary grants and inputs. Roll back by pausing new transcription requests, resolving outstanding attempts and explicitly restoring the last approved configuration. If that route is unavailable, leave cloud speech unavailable.

## 3. Fly.io · Resume a background check safely

The visitor Sprite already persists jobs after tab closure. The [hosted trial](../specs/002-restore-discovery/evidence.md#production-visitor-follow-up) verified arrival-triggered completion. The code change is to give a returning visitor one current, actionable state across initial load, polling, role rotation and retries.

### Server changes

1. In [queue.ts](../server/demo/queue.ts), keep `arrivalQueue.statuses()` read-only. Preserve the pair and scope revision filter. Add a deterministic secondary sort on ties in `created_at` using a stable internal insertion order. Join the linked scan when available. A scheduled recovery of an arrival must retain the original trigger. Do not synthesize a new arrival for an independent scheduled scan.
2. In [scan.ts](../server/agent/scan.ts), preserve the distinction between a completed tie, recorded as `search_effects.outcome = 'incomplete'`, and an interrupted job. When deriving an explanation, require the relevant finished scan and matching wish, corpus, revision and attempt. The existing `scan_results` row contains scan, wish and corpus only. If those fields cannot identify a unique attempt, leave the explanation absent. Never borrow a prior attempt’s result.
3. Extract the existing `visibleChecks()` in [service.ts](../server/demo/service.ts) into one typed serializer shared by `/demo/start` and `/demo/status`. Replace the requester’s object-rest projection with an explicit allowlist. Keep private choice, Box verification, trace fields and recording metadata exclusively in the contributor response. Check all other responses that include `checks` before adding a field.
4. Define a shared check type in proposed `shared/demo-checks.ts`. Preserve current wire fields. Add an optional, derived reason such as `ambiguous`, `no_match` or `interrupted` only when supported by the stored result. Treat an absent reason as unknown. Keep the job, scan and wish stores authoritative. No additional timer, table or service is required for this increment.

### Client changes

In [Demo.tsx](../web/src/Demo.tsx), derive a single current action from the scoped checks, current wish and permitted review or playback state. Discard stale polling responses after reset or role change. A historic review result cannot restore a revoked grant. Reuse **How the search is going** and the existing review and player routes. Announce a changed outcome once, preserve focus across refreshes and show the selected instant on narrow screens. Use **Latest check** unless absence is independently established.

| Current condition | Behavior |
| --- | --- |
| Expired visit, rotated role or revoked grant | Clear stale actions before rendering. Require fresh authorized state. |
| Current approved share | Offer playback to the permitted viewer. Check the lease again on open. |
| Current private proposal | Offer review only to Jo. Suppress any stale suggestion to add another take. |
| Queued, leased or retry due | Show the last confirmed stage. Poll without another upload or planning request. |
| Paused or interrupted | Show recovery only to the permitted role. Never present a miss. |
| Completed tie or miss | Keep the wish open. Distinguish ambiguous timing from a completed search with no match. |
| No open wish | Keep the arrival receipt without creating a review or reopening the wish. |

**Acceptance.** Extend [demo service](../tests/integration/demo-service.test.ts), [arrivals](../tests/integration/arrivals.test.ts) and [browser entry](../tests/browser/demo-entry.spec.ts) only for uncovered changes. Exercise opposite arrival orders, tab closure before completion, restart, duplicate delivery, late cancellation, stale role, independent sessions and cleanup. Assert one review per eligible wish. Verify the local simulation label and zero visitor calls to WorkOS or Deepgram.

## 4. Pinecone · Connect retrieval results to a specific check

The [private native connector](contracts.md) and [index-restricted visitor gateway](../server/demo/gateway.ts) must keep separate grants. Preserve per-generation namespaces, dense and sparse retrieval, reciprocal rank fusion and independent acoustic checks. The new feature is an explanation of what the search actually examined.

1. Extend `record()` in [retrieve.ts](../server/agent/retrieve.ts) with an optional versioned summary in the existing `retrieval_attempts.evidence` JSON. Compute counts when the current generation and the row-to-version mapping are available. Keep the append-only first pass and terminal record distinct. Read older rows without assuming zero counts.
2. Store counts for eligible windows, unique eligible versions, returned first-pass hits after filtering, unique shortlisted versions, expansion hits if attempted and versions actually compared. Preserve `retrievalMs`, `comparisonMs`, `complete` and the terminal outcome. Use actual returned IDs and deduplicate the union of first and expanded hits. The limits of 20 and 80 cannot serve as measured results.
3. In the Step 3 serializer, select the final authorized attempt only. Return a small optional summary to the contributor in that visit. Show only comparable quantities, such as “Checked 2 recordings” when the recorded comparison count is two. Keep vectors, IDs, rival details, raw scores and timings private. Suppress the summary on ambiguous joins, withdrawn scope and legacy rows without evidence.
4. Preserve the expansion guard when the first pass omits a plausible rival or winner. If expanded retrieval still omits one, return an incomplete result and withhold review. Never label a ranked-only attempt as a finished comparison. Do not add an extra provider call to populate the explanation.
5. Add tests in [Pinecone contracts](../tests/contract/pinecone.test.ts), [discovery integration](../tests/integration/discovery.test.ts) and [demo service](../tests/integration/demo-service.test.ts). Cover duplicate windows per version, overlap between passes, zero eligible windows, interrupted expansion, stale generation, cross-visit denial and verified deletion. Assert that enabling summaries leaves the winner, review count and provider call count unchanged.

## 5. Box · Make skipped imports actionable

[Owner sync](../server/owner-box.ts) already records `format`, `export`, `duplicate` and `imported` receipts. [BoxCollection.tsx](../web/src/BoxCollection.tsx) currently groups some unrelated cases together as skipped. Surface the cause so owners can tell when a recording needs conversion and when Countershot intentionally avoided a duplicate.

1. Add a pure receipt classifier alongside `status(user)`. Classify each current receipt once. Count a receipt with a local reference as imported. For the remaining rows, separate duplicate, removed local import, unsupported format, recognized exported film and unknown reason. Retain `skipped` as the aggregate for existing clients. Require the breakdown to sum to it.
2. Return the new counts only through the signed-in owner’s existing status response. Keep access failures, partial inventory and `download_denied` as sync states. A denied download cannot be counted as an unsupported file. Never widen OAuth grants or change folder selection automatically.
3. In `BoxCollection.tsx`, render the supported breakdown with singular and plural labels, preserving the generic fallback for older responses. Include new values in the change signature when announcing sync updates. Give a useful action for format and permission failures without triggering another sync on each render.
4. Preserve the existing digest guard against importing [event films](../server/event-films.ts) in checking or verified state. Test it alongside [owner export](../server/integrations/owner-export.ts) with a delayed upload response, repeated inventory and a changed source version. Require independent export approval, exact bytes and destination, a single dispatch and reconciliation of uncertain outcomes. Keep the visitor’s two allowed Box inputs unchanged.
5. Add an integration scenario spanning import, scheduled discovery and the approved export. Start with a saved wish and no matching local recording. Complete a controlled Box sync while the session is idle, run reconciliation with the injected clock, then reopen and require exactly one private proposal. Verify that the approved export appearing in the input folder produces an export receipt and zero new proposals. A denied export must leave the existing in-app grant unchanged.
6. Extend [owner Box tests](../tests/integration/owner-box.test.ts) and [film export tests](../tests/integration/event-films.test.ts) with a mixed receipt set, unknown older outcome, nested exclusion, disconnect during sync, 403 and duplicate delivery. Verify the owner counts after restart and absence of those counts in other sessions. Preserve the existing receipt schema and cleanup rules.

## 6. WorkOS · Prevent a late audit failure from overwriting success

The [audit outbox](../server/reconciliation.ts) already stores local approval and withdrawal decisions, retries delivery and feeds [owner history](../web/src/Events.tsx). The proposed hardening addresses a potential race. The current update after delivery is keyed only by row ID. The provider request normally times out after eight seconds, well inside the 30-second claim. Simulate a stalled worker resuming after a second worker acquires the row. Production impact is unconfirmed. If overlapping delivery cannot occur in the supported runtime, retain the regression and skip speculative changes.

1. Add a regression in [events.test.ts](../tests/integration/events.test.ts). Use two database connections, a controlled clock and a delayed [WorkOS transport](../server/integrations/workos.ts). Have worker A claim a pending decision. Advance past its 30-second claim, have worker B deliver the same decision, then release A with a failure. Assert that the row stays delivered with no retry due. Test the reverse completion order as well.
2. In `auditHistory.drain()`, guard failed completion writes by the claimed attempt number and pending state. Never downgrade a delivered row. Allow a confirmed success for the same immutable decision and payload to supersede a pending or unconfirmed state. Check the affected row count and treat a stale failure as a no-op. Reuse the existing attempt counter unless the regression exposes a need for a stronger claim token.
3. Retain the same immutable payload and idempotency key across retries. Preserve the four-attempt cap, 23-hour window, organization check and bounded drain. Keep the existing `history.tick()` on authenticated reconciliation in [workspaces.ts](../server/workspaces.ts). Verify that a restart resumes due work without browser traffic. Never send a local-only record merely because remote audit becomes available later.
4. Keep approval and withdrawal in the local transaction. No request should wait for remote audit delivery to end access. Verify playback stops within two seconds, a stale viewer cannot reopen it, and only the owner can see the decision. Assert that audit bodies exclude names, emails, filenames, transcript text, questions, tokens and media.
5. Exercise [guest access](../tests/integration/guest-access.test.ts) and [partner browser cases](../tests/browser/partners.spec.ts) for affected boundaries. Preserve AuthKit return, explicit invitation acceptance and distinct identities. Keep the two samples free of WorkOS calls. No new audit actions, schema migration or authentication provider are needed.

## 7. Verify each code change

For every changed UI, run the focused Playwright cases and use the actual controls on desktop and emulated phone. Verify keyboard navigation, focus restoration, long captions, 320 px layout and reduced motion. Add a negative network assertion for visitor and legacy sample sessions whenever routing changes. Keep synthetic responses and hosted results separate.

Use PowerShell from the repository root. Example for a speech handoff change, replacing the file list with the full actual diff including committed files.

```powershell
git branch --show-current
git status --short
npm run verify:quick
npm run verify:affected -- --files web/src/Captions.tsx,web/src/MemoryFinder.tsx,web/src/Solo.tsx,tests/browser/partners.spec.ts
```

During development, if affected verification expands to the full suite, run the relevant suites directly and record coverage. Reuse equivalent browser coverage. Identify emulation explicitly. Windows limits are six integration, eight contract and six browser workers in total. Follow [test performance](test-performance.md).

Phases 1–6 use affected verification followed by the normal CI deployment and production checks above. Agent 7 runs `npm run verify:release` once on the final clean candidate. Repeat it only after failure or changed release inputs. Commit any necessary fixes before verifying the final candidate and deploy that tested SHA. Report each phase’s production status with unresolved provider checks listed separately.
