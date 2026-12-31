# Tasks: Restore discovery in Countershot

**Work on `main` · Feature 002** · [Spec](spec.md) · [Plan](plan.md) · [Research](research.md) · [State](data-model.md) · [Contracts](contracts/discovery.md) · [UI verification](quickstart.md)

## Hackathon mode

**Run only the assigned pass.** Agent 5 (T072–T075) → Agent 5.5 (T084–T088) → Agent 6 (T076–T079) → Agent 7 (T080–T083). Follow this order even though the IDs are not consecutive. The target is a stranger opening **Try Countershot**, asking about a missed reaction, seeing real work done while away, reviewing the exact seconds and watching both sides with one soundtrack.

This order supersedes earlier prompts, phase prerequisites and repeated verification instructions in the plan, handoff and quickstart for the hackathon. Use the [plan](plan.md) for architecture and [V1–V8](quickstart.md) for the relevant UI steps. T001–T031 are completed history. T032 and the remaining original checklists below are preserved for full acceptance later. They do not block starting a pass. Check an original task only if its entire scope is independently satisfied. Keep partial work open and cite reusable evidence so it is not repeated.

**Working agreement**

- Work sequentially on `main` with PowerShell, no rg. Use Taste for all UI work. Read [handoff](handoff.md) and the relevant [evidence](evidence.md). Preserve other changes. Record only new evidence and the next action. Stop at the assigned boundary.
- Add focused automated regressions for changed behavior, including integration or contract tests for changed boundaries. Use `npm run verify:quick` or focused tests during edits. Run `npm run verify:affected -- --files <comma-separated-paths>` once for the actual pass diff. If it expands to full verification, run the relevant suites directly during development. For changed UI use focused Playwright coverage and try the changed path through visible controls on desktop and phone layouts. No duplicate runs for unchanged inputs. Only Agent 7 runs the clean release suite.
- Preserve consent, privacy, permissions, revocation, attribution, cleanup and budget. No unapproved transfers, spending, outreach, push, deployment or publication. Separate live, local and emulated results. If blocked, keep that box open, record why, and continue independent work. Never hide an outage behind simulated success.

### Agent 5 — Event discovery and mobile essentials

**Acceptance** Two independent profiles discover another camera inside a private event without making a wish. A phone guest can contribute supported recordings and return to review.

- [X] T072 [US4] In `tests/integration/events.test.ts` and `tests/browser/event-discovery.spec.ts` cover join and later arrival with zero requests, duplicate suppression, owner-only previews, late joiner denial and revocation. Reuse existing cases. (FR-009, FR-010)
- [X] T073 [US4] Close gaps in `server/events.ts`, `shared/events.ts`, `server/workspaces.ts` and `web/src/Events.tsx`. Reuse scheduled work. Explain scope, keep automatic discoveries distinct from wishes and preserve explicit approval of exact seconds and current viewers. Verify decline, stale access and loss of playback within two seconds. Test upgrades if storage changes. (FR-009, FR-010, FR-011)
- [X] T074 [US5] Fix only blockers in `web/src/GuestAccess.tsx` and `web/src/Library.tsx` for link or QR entry, verified email return, multi-select supported MP4s and clear per-file errors. Keep unsupported formats explicit. Cover a good and rejected file, expired or reused link and selected-only intake in `tests/browser/guest-return.spec.ts` or existing equivalent. (FR-012, FR-013)
- [X] T075 [US4] Run focused V4/V5 through visible controls. Observe the owner trim and approve, the recipient play, and the effect of withdrawal. Check a phone guest can return through a controlled inbox. Record build, outcomes, real versus simulated dependencies and open limits in `specs/002-restore-discovery/evidence.md`. Hand off the working guest return and review paths to Agent 5.5. Keep authentication separate from joining. (SC-003, SC-004, SC-006)

### Agent 5.5 — Find spoken moments and verify returning owners

**Acceptance** V8 on the account service. An owner opts in, finds a phrase in a supported non-English recording and reviews timed captions. A returning member signs in passwordlessly, explicitly joins, approves a cut and sees a private history of approval and withdrawal. Try Countershot and the legacy sample stay isolated and signup-free.

**Order** After T075, run T084 → T085 and T086 → T087 → T088, then hand off to T076. Speech and sign-in have independent tests. Use one writer for shared routes. See [integration contract](contracts/partners.md). Complete local work with deterministic doubles if live access is unavailable. Leave unmet live proof open for Agent 7.

- [X] T084 [US7] Check the [provider notes](research.md) and document available grants, AuthKit callback, audit organization, model/language support, retention, actual costs, switches and rollback in `docs/operations.md`. Add default-off, server-only configuration in `scripts/workspace.ts` and `server/workspaces.ts`. Test disabled startup, required planner behavior and visitor isolation in `tests/contract/workspaces.test.ts`. (FR-017, FR-018, FR-019)
- [X] T085 [US7] Cover opt-in, multilingual phrase search, timing, validation, outage and withdrawal in `tests/integration/memory.test.ts`. Add `server/integrations/deepgram.ts` and connect `server/memory.ts`, `server/memory-rank.ts`, `server/media/captions.ts`, `web/src/MemoryFinder.tsx` and `web/src/Captions.tsx`. Send only consented stripped mono audio. Preserve local inference, authored captions and deterministic alignment. Remove withdrawn derivatives and reject stale work. (FR-017, SC-008)
- [X] T086 [US7] Test AuthKit return, replay, invite separation and account isolation in `tests/integration/guest-access.test.ts`. Add optional WorkOS Magic Auth in `server/integrations/workos.ts`, `server/workspace-accounts.ts`, `server/guest-access.ts`, `web/src/Account.tsx` and `web/src/GuestAccess.tsx`. Bind verified subjects to existing app sessions. Preserve local and legacy sign-in, notices and recovery. No silent linking by email. (FR-018, SC-008)
- [X] T087 [US7] Test redaction, outage, duplicate delivery and viewer denial in `tests/integration/events.test.ts`. Record owner approval and revocation in `server/events.ts` and deliver sanitized WorkOS Audit Logs through `server/reconciliation.ts`. Show owner-only history in `web/src/Events.tsx`. Keep access decisions local, including the two-second playback lease. Verify additive upgrades in `tests/contract/workspace-upgrade.test.ts`. (FR-019, SC-008)
- [X] T088 [US7] Add focused desktop and phone cases in `tests/browser/partners.spec.ts`. Exercise V8 through visible controls, including no-provider mode, and verify real authorized transcription, sign-in and audit delivery separately. Update `docs/privacy.md` and `docs/private-search-and-guests.md`. Record mode, proof and precise live blockers in `specs/002-restore-discovery/evidence.md` and `specs/002-restore-discovery/handoff.md`. Never mark a double as hosted proof. (FR-017, FR-018, FR-019, SC-008)

[V8 evidence](evidence.md#v8-account-partners) covers the local account UI and separate live provider checks. The [production follow-up](evidence.md#production-visitor-and-connector-checks) covers hosted V8, the AMI journey, five simultaneous sessions and connector checks. The [judge pass](evidence.md#judge-and-release-pass) adds hosted V7 and the competition release.

### Agent 6 — New footage and judge-facing polish

**Acceptance** One additional verified pair makes the missing reaction obvious. The five AMI excerpts and existing late-arrival challenge still work. Polish the highest-impact screens after choosing the footage.

- [X] T076 [US6] Use `docs/footage-research.md` to find the first strong eligible pair outside AMI. Check primary sources, exact use rights, credits, privacy, music, captions and shared audio. Measure under 100 ms error against an independent visual cue and reject a plausible wrong take. Prioritize a visible reaction. Stop searching once one pair passes. (FR-015, SC-007)
- [X] T077 [US6] Cover the new pair, isolation and a wrong take in `tests/integration/demo-service.test.ts` and `tests/browser/demo-entry.spec.ts`. Add authorized assets via `fixtures/visitor/manifest.json`, `server/demo/inputs.ts`, `server/demo/library.ts` and visitor packaging in `infra/pack-demo.mjs` and `scripts/verify.ps1`. Preserve AMI pins, roles and withheld arrival. Never hardcode a match. (FR-002, FR-016)
- [X] T078 [US1] Use Taste on `web/src/Entry.tsx`, `web/src/Demo.tsx` and `web/src/BothSides.tsx` plus the related wish and review screens. Prioritize one-click entry, one original angle, an editable question, honest search history, clear consent and a synchronized reveal. Check mobile fit, keyboard access, captions, audio, replay and outage recovery. Polish the account-only speech, AuthKit and audit states from Agent 5.5 without adding provider calls or sign-in to either sample. (FR-001, FR-011, FR-013)
- [X] T079 [US6] Run V7 and the changed V1/V2 and V8 steps on desktop and phone layouts. Watch with sound and muted. Record the new discovery, wrong take, retained AMI activities and distribution limits in `specs/002-restore-discovery/evidence.md`. If clearance or matching fails, keep the AMI experience functional, leave unmet footage tasks open and hand off the exact blocker. No AMI-only pass for V7. (SC-001, SC-007)

[Local V7 and changed V1, V2 and V8 checks](evidence.md#v7-the-christmas-clue) cover the new pair, AMI activities and partner screens. Hosted V7 and submission rights stay with the release pass.

### Agent 7 — Final QA, submission materials and authorized release

**Acceptance** The tested release serves the real no-signup journey. A judge can cause a discovery, inspect the work and control the reveal. Prepare submission materials privately even if live access is blocked.

- [X] T080 Check `docs/operations.md` and `docs/private-demo-setup.md` first. Review T088 and resolve remaining live integration gates early. Confirm visitor STOP status, actual ledger and budget, cleanup and provider access, expiry, scheduler, capacity and rollback. Keep admission closed until authorized and safe. Request any missing release permissions early and continue local QA. Test the candidate signed out in two isolated sessions. Fix only material blockers and retest changed paths. (FR-003, FR-014)
- [X] T081 Review the release diff, media rights, build inputs and `.github/workflows/ci-cd.yml`. Run `npm run verify:release` once on the clean final candidate using `scripts/verify.ps1`. Record revision, input digest, failures and tested scope in `specs/002-restore-discovery/evidence.md`. Rerun only after a failure or changed release inputs. No redundant full suite. (FR-014, SC-006)
- [X] T082 Verify competition requirements and prepare `docs/entry-draft.md`, credits, accessible links and the private captioned walkthrough using authorized footage. Show the real discovery and label any time cuts. Update `README.md` with the four services’ actual roles. Distinguish the signed-out experience from authorized account evidence. Claim only verified integrations. Verify signed-out links before use. Public posting and contest submission require separate approval. (FR-014)
- [X] T083 With authorization, push and follow CI, confirm deployment and build identity, then check the public homepage on desktop and phone. Verify Try and V7 on the featured pair. Separately use the AMI challenge for real search → wrong and correct arrivals → return to one owner review → approval → synchronized reveal → withdrawal. Reuse valid scheduled-wake evidence for unchanged infrastructure. Reprove any changed live boundary. Run V8 separately on a hosted test account. Reuse valid evidence and record redacted allowed and denied outcomes for Box, Pinecone, Deepgram and WorkOS, identifying actual connector versus direct routes. Record results, remaining limits and teardown owner in `docs/release-audit.md` and `specs/002-restore-discovery/handoff.md`. Keep this open if public access or required partner verification is missing. (SC-001, SC-002, SC-004, SC-006, SC-007, SC-008)

[Initial judge evidence](evidence.md#judge-and-release-pass) covers the AMI challenge. The operator then replaced it with the [family and wedding release](evidence.md#family-and-wedding-release) for both public roles and Box.

**Stop here during the hackathon.** A release decision is separate from full product acceptance.

## Original feature record and post-hackathon backlog

Keep T001–T031 as evidence. After the event, reconcile each remaining task with the four passes above. Resume only missing checks or work. Preserve the original IDs, dependencies, acceptance scope and evidence.

| Deferred work | Original tasks |
|---|---|
| Natural Box renewal and the outstanding two-owner proof | T032 |
| Extended event permutations, multi-angle export and recovery checks | T033–T041 |
| Full MOV/HEVC intake, interrupted batch recovery and physical-device coverage | T042–T048 |
| Wider footage search, additional pairs and full distribution review for later uses | T064–T071 |
| Whole-product polish, device and accessibility matrix, reliability drills, documentation and broader release checks | T049–T063 |

Only the remaining scope is deferred. Access control, use rights, applicable safety checks and the live judge journey stay in the competition passes. The following original instructions apply when resuming the full backlog.

### Partner expansion after the competition

After T084–T088, reuse the tests and receipts already obtained. These tasks are excluded from every hackathon pass.

- [ ] T089 [US7] Extend `server/memory.ts`, `server/owner-inference.ts`, `scripts/memory-models.py` and `web/src/MemoryFinder.tsx` for anonymous speaker labels, speaker-aware queries, broader language evaluation, long-form caption pagination, embedding upgrades and sustained queue performance. Test cue boundaries, full transcript tails, retry and erasure in `tests/integration/memory.test.ts`. (FR-017)
- [ ] T090 [US7] Design and rehearse full hosted AuthKit migration, recovery, passkeys and OAuth in `server/workspace-accounts.ts`, `server/guest-access.ts` and `tests/contract/workspace-upgrade.test.ts`. Preserve account and guest identity, invitations, existing grants, revocations, notice delivery, local mode and rollback. (FR-018)
- [ ] T091 [US7] Expand the audit queue in `server/reconciliation.ts` to wishes, candidate reviews, trims, declines, grant decisions, group sharing, Box import/export, speech consent and deletion, and organization changes. Cover reconciliation, retention, role visibility and prolonged failures in `tests/integration/events.test.ts`. (FR-019)
- [ ] T092 [US7] After T090, design optional WorkOS organization events, SSO/domain policy and Directory Sync in `server/events.ts` and `web/src/Events.tsx`. Verify webhook signatures, replay protection, idempotent removal, derived-clip erasure and two-second playback cutoff in `tests/integration/events.test.ts`. Preserve personal events without SSO. (FR-018, FR-019)
- [ ] T093 [US7] After T089–T092, complete the broader provider failure, migration, deprovisioning, accessibility, 15-minute cleanup and cost checks in `tests/browser/partners.spec.ts` and `docs/operations.md`. Update `docs/contracts.md` and `docs/deployment.md` with measured results, retention and rollback. (FR-017, FR-018, FR-019)

## Phase 1: Setup and baseline

[Evidence](evidence.md) · [UI baseline](baseline.md) · [Handoff and live blockers](handoff.md)

- [X] T001 Inventory local commits, modified and untracked files, source dependencies, generated artifacts and deployment triggers in `.github/workflows/ci-cd.yml`. Create `specs/002-restore-discovery/evidence.md` with the baseline build ID and proposed reviewable commit groups. Preserve all work. (FR-014)
- [X] T002 [P] Use the public entry, older isolated sample and current local product through visible controls. Capture desktop and phone baselines, missing routes, consent states and recovery gaps against `web/DESIGN.md` in `specs/002-restore-discovery/baseline.md`. (FR-001, FR-013)
- [X] T003 [P] Audit the five excerpts in `fixtures/cleared/manifest.json` against `docs/release.md`. Verify exact rights for hosted, provider, repository and video use, credits, captions and source hashes per context. Record allowed uses and any remaining clearance in `docs/footage-research.md`. (FR-002, FR-014)
- [X] T004 [P] Reconcile currently active grants, deployment IDs, remaining planner and total spend, expiry, cleanup scope, mail and two-visitor capacity in `docs/operations.md`. Record live blockers early and preserve independent local work. (FR-003, FR-008, FR-014)

## Phase 2: Foundations

- [X] T005 Record which product handles each action and which approved fixtures, identities and secrets it may use in `docs/contracts.md`. Explicitly separate legacy sample, visitor Sprite, account Machine and private operator services. (FR-003, FR-008)
- [X] T006 [P] Add deterministic positive, absent, wrong-take and duplicate-copy cases to `tests/integration/demo-service.test.ts`. Measure actual offsets and select distinct verified windows for feature, waiting wish and pending review. No answer key in the application. (FR-002, SC-001)
- [X] T007 [P] Add independent browser-context, role, visible sign-in and cleared media helpers to `tests/support/discovery.ts`. Verify new test files and dependencies are picked up by `scripts/test-runner.ts` and `scripts/affected.ts`. (FR-013, SC-006)
- [X] T008 [P] Add upgrade and rollback coverage in `tests/contract/workspace-upgrade.test.ts` for existing accounts, guest membership, wishes, approved grants and visibility. Document the restore procedure in `docs/deployment.md`. Extend these tests with each migration. (FR-010, FR-014)

**Checkpoint** Record baseline failures and usable footage. Gate only operations that actually depend on missing external permissions.

## Phase 3: US1 — Try a discovery alone (P1, first usable increment)

**Goal** Reach a real, populated personal experience from the main homepage and reveal an unseen angle.
**Independent test** V1 in two fresh browsers, without an account, external setup or a guided tour.

- [X] T009 [P] [US1] Extend `tests/browser/demo-entry.spec.ts` for cold signed-out home, direct sample link, all six sections, role labels, single opening view, a fresh query, playable result, empty real signup and honest unavailable state. (FR-001, FR-002)
- [X] T010 [P] [US1] Extend `tests/integration/demo-slots.test.ts` and `tests/contract/demo-host.test.ts` for two visitors making opposite decisions, stale generations, foreign data denial, rate limits, reset, expiry and failed cleanup. (FR-003)
- [X] T011 [US1] Fix role-specific preparation in `server/demo/library.ts`, `server/demo/owner.ts` and `server/demo/service.ts`. Produce discovery, real miss and separate pending review via actual jobs using T006. Keep `seat-01` absent from arrival search until contributed. Suppress duplicate self-matches and label prepared history. (FR-002)
- [X] T012 [US1] Enforce visitor generation, bounded admission, cleanup retries, slot quarantine and truthful capacity status in `server/demo/slots.ts`, `server/demo/host.ts` and `server/demo/watchdog.ts`. Ensure other visits survive reset. (FR-003)
- [X] T013 [US1] Wire validated visitor origin and readiness through `scripts/workspace.ts`, `server/workspaces.ts` and `web/src/main.tsx`. Expose a working direct link. Preserve account signup and sign-in and an actionable recovery path during outages. (FR-001, FR-003)
- [X] T014 [US1] Make Try Countershot the primary homepage action in `web/src/Entry.tsx` and `web/src/entry.css`. Explain finding a missed reaction and searching while away. Keep the first view unspoiled and the optional paired example secondary. (FR-001, FR-013)
- [X] T015 [US1] Reuse the consumer shell and navigation in `web/src/DemoEntry.tsx`, `web/src/Demo.tsx`, `web/src/Dashboard.tsx` and `web/src/WorkspaceNav.tsx`. Expose Home, Discoveries, Library, Events, Wishes and Inbox, editable questions, role switching, reset and return. (FR-002)
- [X] T016 [US1] Refine Show both sides in `web/src/BothSides.tsx` and `web/src/usePlayback.ts`. Preserve playhead, original framing, one soundtrack, captions, seek, focus, replay, portrait layout and reduced motion. Add regression cases in `tests/browser/review.spec.ts`. (FR-011, FR-013)
- [X] T017 [US1] Run V1 manually, inspect real motion and audio on desktop and narrow screens, compare two sessions and repair defects. Record screenshots and outcomes in `specs/002-restore-discovery/evidence.md`. Repeat publicly at T062. (SC-001, SC-006)

## Phase 4: US2 — Recover a moment while away (P1)

**Goal** Prove that the original wish progresses without a browser and that the visitor can inspect the real agent's actions.
**Independent test** V2 with all windows closed, including a scheduled idle run distinct from a queued run.

- [X] T018 [P] [US2] Add red tests for durable leases, duplicate wake IDs, process loss, expired permission, cancellation and failed inventory in `tests/integration/resume.test.ts` and `tests/infra/schedules.Tests.ps1`. (FR-005)
- [X] T019 [P] [US2] Cover wrong/right in both orders, interruption, stale decisions and time-stamped return in `tests/browser/follow-up.spec.ts` and `tests/contract/demo-gateway.test.ts`. (FR-004)
- [X] T020 [US2] Implement durable due times, bounded batches, lease recovery, cursors, idempotent publication and redacted receipts in `server/reconciliation.ts`. Migrate existing pending work and extend `tests/contract/workspace-upgrade.test.ts`. (FR-005)
- [X] T021 [US2] Bind authenticated scheduled reconciliation in `server/workspaces.ts` to existing queues in `server/owner-box.ts`, `server/solo.ts` and `server/events.ts`. Reject unauthorized or replayed work and recheck ownership, revisions, deadlines and consent before publication. Test `tests/contract/workspaces.test.ts`. (FR-005)
- [X] T022 [US2] Configure and rehearse a real independent cold wake in `infra/workspace-schedule.mjs` and `fly.workspace.toml`. Measure cost, enforce bounded runtime, test failed planner startup and document retries, monitoring and shutdown in `docs/operations.md`. Start the authorized idle experiment early. (FR-005, FR-008)
- [X] T023 [US2] Complete the live visitor path in `server/demo/inputs.ts`, `server/demo/gateway.ts`, `server/demo/queue.ts` and `infra/demo-schedule.mjs`. Verify actual Box version, isolated Pinecone retrieval, Sprite planning, sound alignment and one review. Retire stale writes and clean up verified inputs. (FR-003, FR-004)
- [X] T024 [US2] Expose actual trigger, timing, status, retry, expiry and next action for owner and visitor in `web/src/WishStatus.tsx`, `web/src/Demo.tsx`, `web/src/Solo.tsx` and `web/src/Events.tsx`. Preserve the original question and instant. Show private technical evidence only to authorized roles. (FR-004)
- [X] T025 [US2] Run V2 on account and visitor services. Retain pre-return receipts, matching wish ID, one review, wrong-take rejection and zero late results after cancel or expiry in `specs/002-restore-discovery/evidence.md`. Distinguish immediate and scheduled jobs. (SC-002)

**US2 evidence and status** · [Local V2 results](evidence.md#us2--t018t025--local-v2) · [Hosted V2 results](evidence.md#hosted-v2--live-fly-box-pinecone-and-sprite-checks-31-december-2026-utc) · [Operating procedure](../../docs/operations.md#002-t022t023--independent-checks)

- T022 passed live on Fly release 19 (`COUNTERSHOT_WAKE_TOKEN` staged, stopped snapshot `vs_90O2gez6GDvXU0L8l0pN1`). Independent cold wakes via `infra/workspace-schedule.mjs` woke the stopped Machine and completed 12 items (`0` deferred) in `7,704 ms` (`08:45 UTC`) and `9,447 ms` (`09:00 UTC`), returning to `stopped` after ~6 minutes. No permanent external cron is installed; live failed-planner startup was covered locally (`entry.log`).
- T023 passed live on private Sprite `countershot-demo` (`d722c896`) with real Box, Pinecone, CheapKeyAI planner and Fly Sprite automation `us2-check-0845`: verified Box version `3894334a89c0`, `4` Pinecone windows in `ff2c8cba9854`, scheduled scan and `1` pending review at `7,190 ms` (`shift_ms: 3190`, `support_count: 8`), idempotent repeat wake, preview/share/revoke, and wrong-then-right immediate arrival flow (`ac02fb1a137f`).
- T025 passed live after reconciling attempt `#35` against V98Router Common Logs (`2026-12-31 08:48:13Z`, `14.0 s`, `208/11` tokens, `$0.000006`; ledger `(35, 0, 0)` -> `(41, 0, 0)`): visitor `reverse` (`seat-01` -> `1` review `2222669837dd`, `seat-02` -> `no_open_wish`, decline hidden), `cancel` (post-cancel Box upload `4f0dab7e94df` -> `scheduled: 0`, `0` reviews), `expire` (`end: 10:01:18Z` -> `scheduled: 0`, `slots: []`), and release `19` account cold-wake UI walkthrough (`seat-01` `10ac2e1ab777` uploaded while `stopped`, cold wake imported `From Box` and ran scheduled wish re-check with `1` deduplicated review -> `9–15 s` share -> Alice playback -> withdraw -> restored `zaikaman`). Full teardown verified empty visitor Box folders & Trash, `0` Pinecone records across all `16` namespaces, cleanup OAuth revoked (`401` read-back) and deleted, `demo-policy.json` restored, `STOP` intact, and all `5` Sprites `suspended`.

## Phase 5: US3 — Find my own other camera (P1)

**Goal** Deliver independent personal matching over authorized libraries and honest multimodal search.
**Independent test** V3 from an empty account with no invite, then verify a second owner's independence.

- [X] T026 [P] [US3] Extend `tests/integration/owner-box.test.ts` for nested folders, multiple roots, exclusions, all owned, shared-but-unowned, new versions, token renewal, disconnection and incomplete inventory. (FR-006)
- [X] T027 [P] [US3] Extend `tests/integration/solo.test.ts` and `tests/integration/memory.test.ts` for zero-wish discovery, edited copies, silent media, paraphrases, absence, consent withdrawal mid-job and unavailable providers. (FR-007, FR-008)
- [X] T028 [US3] Complete selection and revocation in `server/integrations/owner-box-catalog.ts`, `server/owner-box.ts` and `web/src/BoxCollection.tsx`. Explain actual Box grant versus app scope. Invalidate stale work and affected derived data without touching independent copies. (FR-006)
- [X] T029 [US3] Verify and repair initial and incremental zero-wish discovery in `server/solo.ts`, `server/owner-edits.ts` and `server/personal-match.ts`. Use reliable capture time and sound, tolerate absent dates, reject duplicates and avoid turning ambiguous or partial checks into misses. (FR-007)
- [X] T030 [US3] Exercise real speech, sound and picture inference in `server/memory.ts`, `server/memory-rank.ts` and `server/owner-inference.ts`. Pin evidence to consent and version. Clear withdrawn features, disclose mandatory planning, and preserve existing playback when analysis fails. Cover failure in `tests/integration/required-planner.test.ts`. (FR-008)
- [X] T031 [US3] Connect empty setup, automatic discoveries, fresh questions, evidence, instant correction and personal playback in `web/src/Solo.tsx`, `web/src/Evidence.tsx` and `web/src/RequestMoment.tsx`. Add a no-invite browser flow in `tests/browser/owners.spec.ts`. (FR-007)
- [ ] T032 [US3] Run V3 with two controlled Box owners. Check scheduled renewal at natural expiry separately from forced refresh, reconnect, scope narrowing and disconnection. Record actual cue results and residual limits in `specs/002-restore-discovery/evidence.md`. (SC-003, FR-006)

## Phase 6: US4 — Discover and share inside an event (P1)

**Goal** Joining enables private searches without creating a wish. Each owner controls the seconds and audience.
**Independent test** V4 with two matching members, a declining third, a late viewer and an outsider.

- [ ] T033 [P] [US4] Extend `tests/integration/events.test.ts` for zero requests on join, uploads, scheduled imports, repeated wakes, incomplete scopes, overlapping events, suppressed declines, departure and stale completions. (FR-009)
- [ ] T034 [P] [US4] Add browser audience and lease cases to the new `tests/browser/event-discovery.spec.ts` including mixed grants, back navigation, changed membership during review, withdrawal while playing and hidden metadata. (FR-010, FR-011)
- [ ] T035 [US4] Evolve `shared/events.ts` and `server/events.ts` for automatic discovery parents with private owner reviews and stable aligned-pair identity. Preserve manual wishes and erasure cascades. Exercise upgrade and rollback in `tests/contract/workspace-upgrade.test.ts`. (FR-009)
- [ ] T036 [US4] Trigger scoped discovery on join, finalization, completed Box changes and scheduled reconciliation in `server/events.ts` and `server/workspaces.ts`. Check permission on both sides, deduplicate equivalent intervals, suppress declined candidates and reject stale work. (FR-009)
- [ ] T037 [US4] Distinguish automatic discoveries from personal requests in `web/src/Events.tsx`, `web/src/Dashboard.tsx` and `web/src/ReviewInbox.tsx`. Explain comparison scope before joining. Let each owner privately check who is visible and adjust precise seconds. (FR-009, FR-010)
- [ ] T038 [US4] Enforce named or current audience snapshots, revision conflicts, trim bounds and withdrawal in `server/events.ts` and `web/src/EventReviewEditor.tsx`. Test direct range, thumbnail, caption and stale-link denial in `tests/contract/workspaces.test.ts`. (FR-010)
- [ ] T039 [US4] Verify two surviving angles after a third declines, playback lease loss and remaining valid replays in `web/src/SharedViews.tsx` and `web/src/Events.tsx`. Preserve legacy group and reciprocal behavior in `tests/browser/workspaces.spec.ts`. (FR-011)
- [ ] T040 [US4] Check exact film preview, separate consent, read-back receipts, interrupted retries and permanent-copy disclosure in `server/event-films.ts` and `web/src/EventFilm.tsx`. Extend `tests/integration/event-films.test.ts`. (FR-011)
- [ ] T041 [US4] Run V4 through independent profiles. Inspect cut boundaries, compare measured offset against an independent cue and test revocation within two seconds. Verify authorized single and two-angle Box exports. Record outcomes in `specs/002-restore-discovery/evidence.md`. (SC-003, SC-004)

## Phase 7: US5 — Contribute from a phone and return (P2)

**Goal** Let guests use their own camera rolls without Box and come back privately.
**Independent test** V5 on a physical phone including a failing file in a mixed batch.

- [ ] T042 [P] [US5] Extend `tests/integration/guest-access.test.ts` for verified event identity, fresh private links, reuse, expiry, opt-in notices, link replacement, rate limits and removal. (FR-012)
- [ ] T043 [P] [US5] Add `tests/integration/phone-import.test.ts` for real-format cleared or synthetic portrait MOV/HEVC and MP4, rotation, timestamps, silent input, invalid content, size, quota, timeout, cancellation, duplicates and cleanup. (FR-012)
- [ ] T044 [US5] Implement bounded phone intake before canonical import in `server/media/phone-import.ts`, `server/personal-library.ts` and `server/workspaces.ts`. Verify decoder support in `infra/workspace.Dockerfile`. Reserve quota, strip unnecessary metadata, preserve orientation and timing, revalidate output and erase scratch data. Keep Box and legacy bounds intact. (FR-012)
- [ ] T045 [US5] Preserve actual file type in `web/src/client.ts`. Update `web/src/Library.tsx` for multiple selections, upfront measured limits, per-file progress, retry, cancel, failure reasons and resume after interruption. Verify only chosen files arrive. (FR-012, FR-013)
- [ ] T046 [US5] Complete QR/link onboarding, name and email verification, notice preference, privacy-safe delivery and returning-owner authorization in `web/src/GuestAccess.tsx`, `server/guest-access.ts` and `server/guest-mail.ts`. Avoid linking an existing account without proof. (FR-012)
- [ ] T047 [US5] Exercise invite → batch → leave → fresh link → review → withdrawal in `tests/browser/guest-return.spec.ts`. Verify keyboard, repeat taps, expired link, opt-out and partial recovery. Use controlled mail for automated tests. (FR-012, FR-013)
- [ ] T048 [US5] Run V5 with a real phone, a separate laptop profile and approved inbox. Inspect playback, audio and rotation and confirm no unselected footage. Record observed device and email results in `specs/002-restore-discovery/evidence.md`. (SC-005)

## Phase 8: US6 — Discover a reaction in new footage (P1, before UI polish)

**Goal** Feature the strongest verified new reaction in Try Countershot. Keep the five AMI excerpts, existing event activities and older isolated sample working.
**Independent test** V7 from a fresh visitor session on desktop and phone. One angle creates a question. The other visibly answers it after a real search.

- [ ] T064 [P] [US6] Revisit [the Gemini shortlist](../../docs/footage-research.md) in `docs/footage-research.md`. Record primary sources and a use-by-use decision for Balance Corpus `108_208_38_birthday_board`, NASA Artemis II VAB Roof / Banana Creek, the Vazquez family reveal and the Scott Vista proposal. Check exact excerpts, edits, voices, identifiable people and minors, music, attribution, redistribution, hosting, provider processing and walkthrough rights. Keep unresolved uses blocked. (FR-015)
- [ ] T065 [P] [US6] Write failing catalog and UI cases in `tests/integration/demo-service.test.ts` and `tests/browser/demo-entry.spec.ts` using authorized fixtures. Cover a second collection, unknown or altered assets, no pre-reveal hints, role isolation, original AMI activities and safe behavior when the new collection is unavailable. (FR-002, FR-016)
- [ ] T066 [US6] For permitted candidates, inspect both recordings with sound and muted. Test the exact proposed opening and reveal windows in the mixed library with the existing matcher. Use separate frame-by-frame timing evidence for new sources. Keep the AMI-only pins in `scripts/check-picture-timing.ts` intact. Log independent visual cue times, verified offsets, A/V sync, unique action and wrong-take rejection in `specs/002-restore-discovery/evidence.md`. Check Balance audio mapping and NASA shared broadcast sound. Never present shared audio as independent capture. Choose the clearest new reaction with a genuine match. (FR-015, SC-007)
- [ ] T067 [US6] Prepare the eligible new pairs, including at least one from outside AMI, with truthful labels, captions, source times, audio provenance, credits, edit notes and pinned hashes in a separate `fixtures/visitor/manifest.json`. Document reproducible preparation, permitted packaging and rollback in `docs/release.md`. Keep raw, restricted or unverified material outside Git, builds and providers. (FR-015)
- [ ] T068 [US6] Extend `server/demo/inputs.ts`, `server/demo/library.ts` and `server/demo/service.ts` to load only approved, verified visitor assets for the appropriate role, index actual evidence and run fresh searches. Update `infra/pack-demo.mjs` and `scripts/verify.ps1` for clean builds and integrity checks. Preserve the original AMI manifest pin, legacy build, Box choice allowlist, waiting wish and pending review. (FR-016)
- [ ] T069 [US6] Use Taste to feature the strongest new pair in `web/src/Demo.tsx` and `web/src/DemoEntry.tsx`. Show one playable angle, a scene-specific editable question and accessible credits. Reveal the synchronized response through Show both sides. Keep other permitted recordings browsable and authorized library discovery intact. Never invent people, family relationships, matches or permissions. (FR-016)
- [ ] T070 [US6] Run positive, wrong-take, wrong-perspective and ambiguity checks in `tests/integration/demo-service.test.ts` and `tests/browser/demo-entry.spec.ts`. Verify duplicate copies cannot win, a sound match cannot identify a subject, and no angle leaks across sessions. Run affected, browser and clean release verification per `docs/test-performance.md`. Record results in `specs/002-restore-discovery/evidence.md`. (SC-007)
- [ ] T071 [US6] Perform V7 and repeat V1 and V2 on the integrated build. Watch and listen, inspect mobile and desktop captures, fix defects and retest. Record exact sources, evidence, limits and outstanding distribution approvals in `specs/002-restore-discovery/evidence.md` and `specs/002-restore-discovery/handoff.md`. A research report, synthetic test or AMI-only fallback cannot close US6. (SC-006, SC-007)

**If blocked** Keep the existing meeting experience working. Document the exact blocker for each candidate and look for another real, eligible multi-camera reaction. Finish independent work and leave unmet tasks open. Do not publish, send outreach, incur new charges or transfer footage externally without applicable authorization.

## Phase 9: Polish, release and proof

- [ ] T049 [P] Audit the whole product using Taste and V6 against `DESIGN_REFERENCE.md` and `web/DESIGN.md`. Include the opening, navigation, account setup, search, waiting, sharing, permissions, inbox, playback, settings, destructive actions and error states. Log actual defects in `specs/002-restore-discovery/evidence.md`. (FR-013)
- [ ] T050 [P] Rehearse admission saturation, failed cleanup, provider outage, grant expiry, cold restart, migration rollback and interruption on a disposable environment. Verify the kill switch and monitoring window in `infra/preflight.ps1` and `docs/operations.md`. Record measured costs. (FR-003, FR-014)
- [ ] T051 Fix T049 findings in the responsible `web/src/main.tsx`, `web/src/styles.css` and affected feature components. Preserve Fraunces, Instrument Sans, cobalt, the red marker and dark player. Repair drafts, focus, motion, crowded layouts and recovery. Add targeted regressions in `tests/browser/workspaces.spec.ts` and repeat V6. (FR-013)
- [ ] T052 Link the active `specs/002-restore-discovery/plan.md` from `README.md`. Reconcile `README.md`, `docs/privacy.md`, `docs/contracts.md` and `docs/deployment.md` with actual permissions, processor roles, new endpoints, retention, limits, notices, access recovery and shutdown. Keep visitor and account links distinct from the old sample. (FR-008, FR-014)
- [ ] T053 Audit the candidate file inventory against `scripts/release.ts`, `scripts/verify.ps1`, `infra/pack-demo.mjs` and `.github/workflows/ci-cd.yml`. Include all required new files and tests. Exclude secrets, private captures, personal data, restricted assets and generated caches. Review the diff against the constitution. (FR-014)
- [ ] T054 Verify reviewable dependency groups from T001 against `package.json`. Where authorized, commit coherent code, tests and docs together on main with truthful current dates. Preserve existing history. Record candidate identity and any uncommitted dependencies in `specs/002-restore-discovery/evidence.md`. No automatic push. (FR-014)
- [ ] T055 Run `npm run verify:affected`, `npm run verify:browser` and `npm run verify:full` with `docs/test-performance.md` limits. Inspect suite discovery, failures and flaky cases. Repair and rerun before recording the final outcomes in `specs/002-restore-discovery/evidence.md`. (SC-006)
- [ ] T056 Run `npm run verify:release` from a clean candidate snapshot via `scripts/verify.ps1`. Reproduce from the intended tracked inputs without ambient untracked files, confirm release IDs and configuration parity and record results in `specs/002-restore-discovery/evidence.md`. (FR-014, SC-006)
- [ ] T057 Repeat V1–V7 through the candidate UI after final fixes. Inspect desktop and phone captures and playback with sound. Record real provider versus double, device versus emulation, build ID, failures and retests in `specs/002-restore-discovery/evidence.md`. Keep unobserved checks open. (SC-006)
- [ ] T058 Verify current competition rules and allowed assets. Record a captioned 90-second walkthrough where rights permit and store the render privately. Prepare the accurate description, source credits, signed-out links, video reference and submission copy in `docs/entry-draft.md`. Use the actual reveal, show real waiting evidence and label edits. Keep drafts private until authorized. (FR-014)
- [ ] T059 Verify the current release authorization, remaining cost and active service grants. Prepare dedicated visitor cleanup, isolated test inputs, capacity and an explicit shutdown date following `docs/private-demo-setup.md`. Confirm safe teardown before opening admissions. (FR-003, FR-014)
- [ ] T060 When authorized, publish the verified source revisions on main and follow `.github/workflows/ci-cd.yml` through completion. Account for push-triggered deploys. Confirm the remote source can reproduce the candidate or document any failure in `docs/release-audit.md`. (FR-014)
- [ ] T061 Deploy or confirm the authorized visitor and consumer builds per `docs/deployment.md`. Check actual configured origin, build IDs, scheduler, cleanup and capacity. Restore the previous working release if safety checks fail. (FR-014)
- [ ] T062 Test the deployed homepage signed out on desktop and phone. Repeat V1–V5 and V7 with controlled identities and approved media, especially two independent visitor decisions, the sleeping service, role review, revocation and real consumer signup. Record live evidence in `docs/release-audit.md`. A health check cannot close this task. (SC-001, SC-002, SC-003, SC-004, SC-005, SC-006, SC-007)
- [ ] T063 Reconcile every requirement, proof link, limitation, grant renewal and cleanup owner in `specs/002-restore-discovery/evidence.md` and `docs/implementation-checklist.md`. Verify signed-out submission links and prepare the handoff. Report incomplete items individually. Publication of posts and contest entry require separate authorization. (FR-014, SC-006)

## Post-hackathon dependencies and execution order

1. T001 → T002–T004 → T005–T008. Use existing data and code to unblock local work. Record provider restrictions where they apply.
2. US1 first. US2 account work and US3 can start after foundations. Integrate visitor arrivals after T011–T013. Coordinate edits to `server/workspaces.ts`, `server/events.ts` and `web/src/Solo.tsx`. Start the long-running checks at T022 and T032 as soon as feasible.
3. US4 integrates T021 reconciliation and T028 scope rules. Its tests and parent migration can start independently. US5 can use existing events while US4 is in progress. Run combined guest acceptance against the final event implementation.
4. US6 follows US5 and precedes T049. T064 and T065 can begin independently after T003 and T017. T066 depends on permitted source access. T067–T071 require verified footage and tested integration. Carry unresolved clearance forward explicitly.
5. Run phase 9 on all stories. T049 and T050 precede fixes, T053–T057 establish the candidate, T059 precedes any public exposure and T062 confirms the actual deployment. If a push triggers production, stage and verify visitor readiness first. Any further product changes invalidate affected evidence and require a new candidate check.

## Parallel examples

| Story | Independent initial tasks |
|---|---|
| US1 | T009 entry behavior and T010 visitor isolation |
| US2 | T018 recovery and T019 arrival UI |
| US3 | T026 Box scope and T027 personal evidence |
| US4 | T033 event jobs and T034 audience playback |
| US5 | T042 guest identity and T043 phone ingestion |
| US6 | T064 candidate rights and T065 catalog tests |
| US7 | T085 speech cases and T086 identity cases after T084 |

## Full product implementation strategy

Start with the smallest useful release slice, V1 from public entry to personal reveal in a controlled environment. Then complete V2 through V5, V8 for partner features, V7 for new footage and V6 for product polish. This first slice is a checkpoint. Completion requires all seven stories and the final release evidence. When an external action is blocked, name its owner and the exact step required. Resume from the first unchecked actionable task, without repeating completed setup or substituting a percentage for evidence.
