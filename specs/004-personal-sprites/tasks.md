# Tasks · 004 Personal Sprites

**Active work** · [Spec](spec.md) · [Plan](plan.md) · [Deployment handoff](handoff.md) · [Verification](quickstart.md)

**The public demo is deployed.** The historical event pair stays paused. Two new dedicated workers passed restricted enrollment. [Hosted proof and limits](evidence.md) separate scheduled checks from manual wakes. The account service stays where it is. Do not merge 003 as a shortcut.

| Owner | Order | Stop point |
|---|---|---|
| Integrator | T001, then T020–T022 once each dependency is ready | One writer on main. Keep the demo independently releasable |
| Helium xHigh | T002 → T004–T008 | Public Sprite entry, visitor proof and approved historical walkthrough |
| GPT-6.3 Astra High | T003 → T009–T019 | Owner enrollment, autonomous work, scoped matching and denial tests |
| Historical release | T023–T024, T026 | Public entry and single-use event proof. T025 superseded |
| Local implementation | T027–T030 | Self-service opt-in and one dedicated Sprite per owner |
| Operator with explicit approval | T031–T037 | Restricted deployment verified. Remaining live checks tracked individually |

**Rules.** PowerShell, full names, no rg. Apply Taste for UI implementation and review. [P] means independent after the prerequisites below. No shared edits, unapproved cloud calls, outreach, spending, push, deployment, public access or resource deletion. Production main can deploy. Use permission-cleared inputs and correct provenance. Never mark a hosted task complete with simulated evidence.

## Phase 1 — Setup

- [x] T001 Confirm clean 004 baseline including `specs/004-personal-sprites/plan.md`. Preserve both 003 worktrees and identify current deployment pair from available redacted evidence. Assign clean workspaces via `specs/004-personal-sprites/handoff.md`. Record remaining time, caps, unresolved grants and separate release decisions in `specs/004-personal-sprites/evidence.md`. (FR-001, FR-009)

## Phase 2 — Independent foundations

- [x] T002 [P] Helium · Trace `web/src/DemoEntry.tsx`, `web/src/Demo.tsx`, `server/demo/service.ts` and `infra/sync-visitor.mjs`. Identify initial POST, old entry handoff, returning cookie and hash routes. Capture a failing no-allocation test in `tests/browser/demo-entry.spec.ts`. (FR-007)
- [x] T003 [P] Astra · Freeze the disabled pilot boundary in `server/personal-agent/protocol.ts` with strict tests in `tests/contract/owner-agent.test.ts`. Define role-specific payload limits, verified consent reference, generation, lease and receipt checks per [owner contract](contracts/owner.md). Confirm default mode needs no new configuration. (FR-001, FR-002, FR-004, FR-005)

## Phase 3 — US3 · A judge can try it immediately (P1)

**Helium, after T002.** V1 passes from a bare Sprite URL, the existing account site and a returning sample. No dependency on the private fleet.

- [x] T004 [P] [US3] Add visitor boundary regressions in `tests/integration/demo-service.test.ts` for no side effects on entry, full pool with valid return, stopped service, expiry, reset, role isolation and duplicate clicks. (FR-007, FR-009)
- [x] T005 [US3] In `web/src/DemoEntry.tsx`, `web/src/Demo.tsx` and `web/src/demo.css` reuse existing imagery and controls for explicit Try, safe return and account navigation. Preserve empty-hash opening and valid deep links. Keep `web/src/Entry.tsx` admission pin checks. Add a read-only resume probe to `server/demo/service.ts` only if required. (FR-001, FR-007)
- [x] T006 [US3] Verify wrong and correct arrivals, each role's visible evidence and withdrawal in `tests/browser/demo-entry.spec.ts`. Preserve `server/demo/checks.ts` filters. Label the shared sample accurately. No unearned schedule or private-agent claims. (FR-005, FR-007, FR-008)
- [x] T007 [P] [US3] Review the short historical walkthrough in `specs/004-personal-sprites/judge-run.md` using already-cleared evidence per [entry contract](contracts/entry.md). Check every claim against the cited trial and prepare an accessible link from the demo only if approved. No invented timeline or public customer history. (FR-008)
- [x] T008 [US3] Check root HTML and packaged assets, unchanged account return and release pairing in `tests/infra/visitor-update.test.mjs`. Run V1 locally via actual desktop and phone controls. Report timing, failures and required pin update. (FR-007, FR-009)

## Phase 4 — US1 · Two owners, two independent agents (P1)

**Astra, after T003.** V2 requires one-to-one identities and independent recovery. First prove locally with two separate worker processes. Real isolation remains open until T024.

- [x] T009 [P] [US1] Add tests in `tests/integration/owner-bindings.test.ts` for an existing installation, additive upgrade, concurrency, duplicate creation, guest rejection, retired generation, interrupted provisioning and rollback. (FR-001, FR-002, FR-006)
- [x] T010 [P] [US1] Add dry-run provisioning checks in `tests/infra/owner-sprites.test.mjs` for approved owner count, private access, no inherited secrets, independent schedule, spend refusal and cleanup of partial setup. (FR-002, FR-009)
- [x] T011 [US1] Implement owner uniqueness, consent revision, expiry, budget reservation, quarantine and revocation in `server/personal-agent/bindings.ts` via existing managed transactions. Verify integration with `server/store/projection.ts`. No new writer. (FR-002, FR-006, FR-009)
- [x] T012 [US1] Add offline-first `infra/owner-sprites.mjs` to package and plan two allowlisted private installations. Pin a clean artifact and independent revocable identity per worker. Default to dry-run. Include inspect, pause, revoke, erase and confirmed retirement. Keep provisioning authority off workers. (FR-002, FR-009)
- [x] T013 [US1] Implement scoped claim and receipt routes in `server/personal-agent/dispatch.ts` and compose in `server/workspaces.ts` only for the enabled pilot. Test browser denial, switched identities, stale leases, paused access and throttling in `tests/contract/owner-agent.test.ts`. (FR-002, FR-003, FR-006)

## Phase 5 — US2 · A real discovery with both browsers closed (P1)

**Astra after US1.** V3 requires independent requester and contributor decisions, one planned search, a wrong recording, a real match, private review and controlled withdrawal.

- [x] T014 [P] [US2] Add two-worker tests in `tests/integration/owner-event.test.ts` for focused search, full retry, wrong take, alternate copy, ambiguity, partial pages, repeated results, independent event scans and one correct proposal. Compare against existing authorized fixtures. (FR-003, FR-004, FR-005)
- [x] T015 [P] [US2] Extend `tests/integration/resume.test.ts` and `tests/integration/events.test.ts` for sleep, lost receipts, expiry, changed membership, deletion during dispatch, interrupted approval, withdrawal, zero duplicate effects and default-path compatibility. (FR-001, FR-005, FR-006)
- [x] T016 [US2] Implement owner-local journal and fixed exec entry in `scripts/owner-agent.ts` and `server/personal-agent/worker.ts`. Requester advances a due wish through consented planning and persisted selection. Contributor executes authorized comparison batches. Persist no peer landmarks. Verify journal recovery and erasure. (FR-003, FR-004, FR-006)
- [x] T017 [US2] Extract the shared page comparison seam in `server/personal-match.ts`. Use existing thresholds, complete page accounting, merge, trusted verification, copy veto and exact bounds. Reject forged aliases and incomplete outcomes. Preserve all nonpilot results. (FR-001, FR-004, FR-005)
- [x] T018 [US2] Route opted-in explicit wishes through `server/events.ts` and `server/personal-agent/dispatch.ts`. Cover immediate drain, scheduled reconciliation and independent automatic scans. Preserve durable planning decisions, scope guards and transactional private proposals. No competing local execution or silent fallback. (FR-003, FR-004, FR-005, FR-006)
- [x] T019 [US2] Run V2–V4 locally with `tests/browser/event-discovery.spec.ts` and focused integration tests. Demonstrate unattended work, owner-only review, exact approval, playback, withdrawal and unaffected nonpilot behavior. Report which operations used fakes. (FR-001, FR-003, FR-005, FR-008)

## Phase 6 — Integration and release decisions

T020–T024 and T026 describe the [verified historical releases](evidence.md). T023 covers the paired public release. T024 covers a single private event. Neither verifies the new personal library release. The disabled pilot and both old worker pairs stay separate.

- [x] T020 Integrate the reviewed Helium diff after T008. Validate the [entry contract](contracts/entry.md) against `infra/pack-demo.mjs`, `infra/visitor-install.mjs` and `infra/sync-visitor.mjs`. Keep the current Machine workflow and credential checks. Do not merge either 003 branch. (FR-001, FR-007)
- [x] T021 After T019, integrate the scoped Astra diff only if ready. Register missing test selection in `scripts/affected.ts` and `scripts/run-tests.ts` where required. Run default-off and opt-in checks separately. If blocked, keep the demo candidate separate. (FR-001, FR-009)
- [x] T022 Apply `specs/004-personal-sprites/quickstart.md` to the actual candidate. Run affected verification, reuse equivalent browser results and run clean release verification once per final candidate. Review main deployment triggers and scope rollback. Record precisely which paths are included in `specs/004-personal-sprites/evidence.md`. (FR-001, FR-009)
- [x] T023 With separate release approval after T020 and T022, coordinate the existing visitor package and account admission pin per `docs/operations.md`. Verify V1 on the public Sprite, account entry, existing visit and login. Record build and recovery pair in `specs/004-personal-sprites/evidence.md`. (FR-001, FR-007, FR-009)
- [x] T024 With isolated live authority after T021 and T022, verify remaining spend, organizational quota and two owners' explicit permissions. Provision two private test Sprites using `infra/owner-sprites.mjs`. Prove V2–V4 with actual automation receipts, one real connector, withdrawal and rollback. Record redacted outcomes and cleanup in `specs/004-personal-sprites/evidence.md`. (FR-002, FR-003, FR-004, FR-005, FR-006, FR-009)
  - Verified a controlled pause and return to disabled dispatch. Fault injection and lost acknowledgements were exercised only in isolation. Physical device coverage and destructive retirement remain unverified.
- **T025 superseded, never executed.** The contemplated promotion of the tested pair is retired. Withdrawal, event closure and the consumed one-wish reservation rule out reactivation. Keep both bindings paused at sequence four, schedules disabled, the event fence intact and `COUNTERSHOT_OWNER_PILOT` unset. Dedicated personal libraries supersede that rollout path without expanding peer permissions. Use T031–T037 for the new release. (FR-005, FR-009)
- [x] T026 After T023 prepare verified public links, actual demo scope and approved run evidence in `README.md` and current operational limits in `docs/operations.md`. Record any missing private proof honestly. Never advertise general enrollment early. Publication requires separate approval. (FR-007, FR-008, FR-009)

## Phase 7 — US4 · Open enrollment for private discovery

**Historical shared release.** The operator requested open signup during judging. Two preinstalled services take exclusive comparison requests. The app has no permission to create resources. An account keeps its own consent, history and revocation controls. The dedicated extension below replaces sharing for explicit personal activation. Account creation alone assigns nothing. General peer event provisioning stays out of scope.

- [x] T027 [P] [US4] Add concurrency, quota exhaustion, guest denial, billing hold and deletion race cases in `tests/integration/owner-enrollment.test.ts` and `tests/integration/dedicated.test.ts`. (FR-002, FR-010)
- [x] T028 [P] [US4] Specify accessible opt-in, waiting, pause, revoke and failure paths in `tests/browser/owner-enrollment.spec.ts` and `tests/browser/dedicated.spec.ts`. (FR-008, FR-010)
- [x] T029 [US4] Implement verified-owner enrollment with reservations, idempotent creation and cleanup in `server/personal-agent/dedicated.ts` and `server/workspaces.ts`. Reuse pilot packaging in a separate operator tool. (FR-002, FR-009, FR-010)
- [x] T030 [US4] Apply Taste in `web/src/Account.tsx` for explicit self-service controls and true status. Check the local opt-in and recovery controls on desktop and phone. (FR-008, FR-010)

**Local V5 implementation.** The browser cases cover registration, unchecked permission, activation, corrupt second clip, repair, duplicate prevention, automatic match, pause, resume and removal. Waiting behind two simultaneous checks and a worker billing hold are covered in integration. The new browser test covers unavailable capacity. [Dedicated enrollment](../../server/personal-agent/dedicated.ts) and [Account](../../web/src/Account.tsx) implement account opt-in without issuing any infrastructure credentials to users. The dedicated option binds clean inventory once per owner. See the UTC receipts below for deployment and the open hosted checks. See [evidence](evidence.md).

**T022 rerun for Phase 7.** [The local candidate](evidence.md#dedicated-library-extension--local-only) passed affected verification and the clean release check on January 2, 2027. T027–T030 cover local work. Their hosted acceptance criteria remain below.

### Dedicated release gates

The local V5 checks exercise concurrent activation, capacity, account removal in SQLite, projection restore, disabled dispatch, credential verifier changes, service restart and resume. The operator transport tests simulate Fly. Keep each hosted step open until its own redacted evidence is in [evidence.md](evidence.md) and the [audit](../../docs/release-audit.md). No step authorizes spending or deployment.

- [x] T031 Confirm live authority, head, backup, compatible disabled image, visitor fingerprints, existing reservations, quota, headroom, expiry and named shutdown operator. Pin a bounded inventory and verify the [offline plan](../../server/personal-agent/README.md#dedicated-library-workers).
- [x] T032 With approval prepare fresh private Sprites. Reconcile labels and IDs, verify caps, release hashes, empty journals, denied egress, anonymous and swapped credential denial, and disabled staggered automations. Retain private receipts.
- [x] T033 Drain old pool dispatch, stage the compatible disabled build, verify managed upgrade, login, existing histories, visitor and provider boundaries, then enable only approved capacity. Verify simultaneous opt-in and denial over capacity. No automatic assignment of legacy users.
- [ ] T034 Prove V5 live with two registered test owners. Check different durable identities, browser-closed scheduled completions on new arrivals, real AMI evidence, a wrong recording, interrupted recovery, no duplicate receipt or fallback, pause and resume. Recheck existing approval, withdrawal and two-second playback.
- [ ] T035 With explicit credential authority rotate one worker key and proxy grant, verify old and swapped credentials fail and the same agent resumes while the other is unaffected.
- [ ] T036 Rehearse disabled-build rollback and recovery on the authorized target. Demonstrate no local takeover or lost history, continuing access denials, healthy visitor and one managed writer.
- [ ] T037 With separate deletion approval verify removal and test account deletion, disable and drain schedules, erase journals and credentials, revoke grants, confirm exact resource retirement independently and reconcile lagged costs. Never destroy or reactivate historical pilot resources.

## Dependencies and delivery strategy

- T001 → T002 → (T004 and T007) → T005–T006 → T008 → T020. The demo can pass T022 → T023 → T026 without waiting for private agents.
- T001 → T003 → (T009 and T010) → T011–T013 → (T014 and T015) → T016–T019 → T021. The controlled pilot ended at T024. T025 has no remaining execution path.
- T027 and T028 → T029 → T030 → fresh local T022 verification → T031–T037. Keep creation privileges off the public service.
- Run independent checks within the total worker limits. Serialize main integration and production changes. Reuse verified results and stop at missing authorization. Never rush cutover to meet the submission deadline.
