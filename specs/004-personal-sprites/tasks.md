# Tasks · 004 Personal Sprites

**Active work** · [Spec](spec.md) · [Plan](plan.md) · [Deployment handoff](handoff.md) · [Verification](quickstart.md)

**The public demo is deployed.** The two private workers completed one controlled event and are paused. [Hosted proof and limits](evidence.md) separate scheduled checks from manual wakes. The account service stays where it is. Do not merge 003 as a shortcut.

| Owner | Order | Stop point |
|---|---|---|
| Integrator | T001, then T020–T022 once each dependency is ready | One writer on main. Keep the demo independently releasable |
| Helium xHigh | T002 → T004–T008 | Public Sprite entry, visitor proof and approved historical walkthrough |
| GPT-6.3 Astra High | T003 → T009–T019 | Owner enrollment, autonomous work, scoped matching and denial tests |
| Operator with explicit approval | T023–T026 | Separate live decisions for public entry and private pilot |
| After the competition | T027–T030 | Self-service owner provisioning |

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

- [x] T020 Integrate the reviewed Helium diff after T008. Validate the [entry contract](contracts/entry.md) against `infra/pack-demo.mjs`, `infra/visitor-install.mjs` and `infra/sync-visitor.mjs`. Keep the current Machine workflow and credential checks. Do not merge either 003 branch. (FR-001, FR-007)
- [x] T021 After T019, integrate the scoped Astra diff only if ready. Register missing test selection in `scripts/affected.ts` and `scripts/run-tests.ts` where required. Run default-off and opt-in checks separately. If blocked, keep the demo candidate separate. (FR-001, FR-009)
- [x] T022 Apply `specs/004-personal-sprites/quickstart.md` to the actual candidate. Run affected verification, reuse equivalent browser results and run clean release verification once per final candidate. Review main deployment triggers and scope rollback. Record precisely which paths are included in `specs/004-personal-sprites/evidence.md`. (FR-001, FR-009)
- [x] T023 With separate release approval after T020 and T022, coordinate the existing visitor package and account admission pin per `docs/operations.md`. Verify V1 on the public Sprite, account entry, existing visit and login. Record build and recovery pair in `specs/004-personal-sprites/evidence.md`. (FR-001, FR-007, FR-009)
- [x] T024 With isolated live authority after T021 and T022, verify remaining spend, organizational quota and two owners' explicit permissions. Provision two private test Sprites using `infra/owner-sprites.mjs`. Prove V2–V4 with actual automation receipts, one real connector, withdrawal and rollback. Record redacted outcomes and cleanup in `specs/004-personal-sprites/evidence.md`. (FR-002, FR-003, FR-004, FR-005, FR-006, FR-009)
  - Verified a controlled pause and return to disabled dispatch. Fault injection and lost acknowledgements were exercised only in isolation. Physical device coverage and destructive retirement remain unverified.
- [ ] T025 After T024 only with additional authorization, enable the exact tested owner pair in the approved target. Follow `specs/004-personal-sprites/quickstart.md` for staged recovery and smoke. Reconcile spend, approvals and retirement owner in `docs/release-audit.md`. A private trial can remain private. (FR-005, FR-009)
- [x] T026 After T023 prepare verified public links, actual demo scope and approved run evidence in `README.md` and current operational limits in `docs/operations.md`. Record any missing private proof honestly. Never advertise general enrollment early. Publication requires separate approval. (FR-007, FR-008, FR-009)

## Phase 7 — US4 · Open enrollment for private discovery

**January 2 change in scope.** The operator requested open signup during judging. Two preinstalled services take exclusive comparison requests. The app has no permission to create resources. An account keeps its own consent, history and revocation controls. A permanently dedicated installation per signup and open two-owner event provisioning remain deferred.

- [x] T027 [P] [US4] Add concurrency, quota exhaustion, guest denial, billing hold and deletion race cases in `tests/integration/owner-enrollment.test.ts`. (FR-002, FR-010)
- [ ] T028 [P] [US4] Specify accessible opt-in, waiting, pause, revoke and failure paths in `tests/browser/owner-enrollment.spec.ts`. (FR-008, FR-010)
- [ ] T029 [US4] Implement verified-owner enrollment with reservations, idempotent creation and cleanup in `server/personal-agent/bindings.ts` and `server/workspaces.ts`. Reuse pilot provisioning through a separately authorized limited operator service. (FR-002, FR-009, FR-010)
- [ ] T030 [US4] Apply Taste in `web/src/Account.tsx` for explicit self-service controls and true status. Verify V5, deletion and rollback before any broader enablement. (FR-008, FR-010)

**Bounded implementation.** The browser cases cover registration, unchecked permission, activation, corrupt second clip, repair, duplicate prevention, automatic match, pause, resume and removal. Waiting behind two simultaneous checks and a worker billing hold are covered in integration. A waiting-state browser test remains open. [Enrollment](../../server/personal-agent/enrollment.ts) and [Account](../../web/src/Account.tsx) implement account opt-in without issuing any infrastructure credentials to users. The original per-account creation, retirement and wider rollout work in T029–T030 remains open.

## Dependencies and delivery strategy

- T001 → T002 → (T004 and T007) → T005–T006 → T008 → T020. The demo can pass T022 → T023 → T026 without waiting for private agents.
- T001 → T003 → (T009 and T010) → T011–T013 → (T014 and T015) → T016–T019 → T021. A candidate including personal agents needs T022 → T024 before any T025. Use one combined candidate when both are ready.
- T027 and T028 can run independently after pilot proof, then T029 → T030. No public fleet creation during the hackathon.
- Run independent checks within the total worker limits. Serialize main integration and production changes. Reuse verified results and stop at missing authorization. Never rush cutover to meet the submission deadline.
