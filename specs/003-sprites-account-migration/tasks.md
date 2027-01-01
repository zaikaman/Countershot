# Tasks: Move Countershot accounts to Sprites 2

> **Superseded by [004 · Personal Sprites](../004-personal-sprites/tasks.md).** Historical proposal only. Do not execute this migration or merge its implementation branches.

**003 · [parallel assignments](parallel.md) · integrate on main** · [Spec](spec.md) · [Plan](plan.md) · [Checks](verification-matrix.md) · [Cutover](cutover.md) · [Rollback](rollback.md)

## Fast path

**Read this section and T001–T003 first.** Target ten minutes for the initial decision. Stop early on a known blocker. The [submission form](https://docs.google.com/forms/d/e/1FAIpQLSfyfa0GMCBakU0rt54H54aFKYaVroS7R0yL96fNtbItREuRxg/viewform) lists January 1 at 11:59 PM Pacific. Protect time for submission and a complete reversal. Never trade away the withdrawal window, original Box grants, private storage or the single-writer check.

- **Go** only with a credible route to credentials, private networking, staging, compatible rollback, budget and time. Use one stable Sprite, one existing managed store pair, one existing app build and one isolated rehearsal. No redesign, per-user forks, new provider, storage import or new deployment platform.
- **Hold** if time or authority runs out. Keep the working account service and original Try journey. The existing visitor already runs on a Sprite. Its root starts a visit, so avoid replacing the homepage link blindly. This fallback leaves the migration open. Do not publish or submit anything automatically.
- **Work locally first.** Use PowerShell, full command names, no rg, one writer per assigned worktree. Apply Taste for UI work. Paths below start at repository root. [P] means independent checks may overlap within worker caps. No overlapping file edits. A checked box requires proof. Keep results in [evidence](evidence.md). No repeated unchanged trials.
- **Authorization.** Hosted tasks require scoped permission for their resources, data, cost, provider calls, mail and access. Production promotion, push, public access and retirement are separate decisions. Leave blocked items open and continue independent work. A local commit does not authorize release.

## Phase 1 — Fast decision

- [ ] T001 Confirm main and clean candidate inputs. Compare current private release receipts with `docs/operations.md` and the last relevant 002 evidence. Record only baseline versions, active scheduler, visitor pin status, rollback availability and open limits in `specs/003-sprites-account-migration/evidence.md`. (FR-009, FR-011)
- [ ] T002 Check the [risk register](risk-register.md) against existing evidence for original keys, approved secret delivery, isolated MPG and bucket, same-org private policy, callbacks, stable Sprite, budget and operator authority. Calculate remaining headroom and available time using `specs/003-sprites-account-migration/research.md`. Record go or hold and unresolved gates. (FR-008, FR-011)
- [ ] T003 Identify critical live references against `specs/003-sprites-account-migration/migration-inventory.md`. Confirm exact affected paths, old host duties and matched performance baseline. Freeze scope to the changed boundaries. (FR-001, FR-012)

## Phase 2 — Foundations

- [ ] T004 Add deployment denial tests in `tests/infra/account-release.test.mjs` and guard `.github/workflows/ci-cd.yml` so validation cannot deploy either runtime, stage secrets or switch visitors without explicit protected promotion. Preserve the current production recovery path. (FR-009)
- [ ] T005 Add failing production configuration cases in `tests/contract/workspaces.test.ts`. In `scripts/workspace.ts` and `server/integrations/partners.ts` accept one independently approved exact origin per deployment, retain rollback configuration and reject aliases, wrong callbacks or missing partner switches. Keep loopback fixtures working. (FR-001, FR-004, FR-008)

## Phase 3 — US1 · Private library continuity (P1, first increment)

**Test independently.** V1, V2 and V7 with two isolated owners, an approved excerpt and a withdrawal across a restart. No production data.

- [ ] T006 [P] [US1] Add runtime tests in `tests/infra/account-runtime.test.mjs` for user identity, model hashes, FFmpeg 8, worker network denial, canary secrecy and failed starts. Register new suites in `scripts/affected.ts` and `scripts/run-tests.ts` where discovery requires it. (FR-001, FR-008)
- [ ] T007 [P] [US1] Extend `tests/integration/cloud-storage.test.ts` and `tests/unit/projection.test.ts` for absent managed settings, duplicate writer, network loss, ambiguous commit, interrupted restore, disk pressure and deletion. Keep hosted cases explicitly opt-in. (FR-002, FR-003)
- [ ] T008 [US1] Adapt `infra/workspace.Dockerfile` and `scripts/workspace.ts` per [runtime](contracts/runtime.md). Reuse the pinned image with one non-root launcher, automation user, restricted workers and no import. Demonstrate startup fails closed with missing secrets. (FR-001, FR-008)
- [ ] T009 [US1] Enforce [storage](contracts/storage.md) in `server/store/cloud.ts`, `server/store/cloud-worker.ts` and `server/workspaces.ts`. Check same-session lock health before protected use, close on uncertainty and implement safe readiness, sweep and rebuild behavior. (FR-002, FR-003)
- [ ] T010 [US1] With staging authority, rehearse V1/V2 on a private Sprite with isolated stores and credentials. Prove cold secret recovery and rotation, destination restrictions, signed storage access, warm stop, lock exclusion, model execution and resource bounds. Record working redacted commands in `specs/003-sprites-account-migration/quickstart.md`. Stop live progression if any gate fails. (FR-001, FR-002, FR-008, FR-011)
- [ ] T011 [US1] Exercise V7 in `tests/browser/owners.spec.ts` and `tests/integration/events.test.ts` across the real staging edge. Cover slow upload, cancellation, seek, two viewers, restart and revocation. Fix only proven ingress regressions in `server/personal-library.ts` or `server/workspaces.ts`. (FR-003)

## Phase 4 — US2 · Canonical entry and accounts (P1)

**Test independently.** V3–V6. Enter from both addresses, authenticate the same owner, open a guest link, check the demo and return. Use clean and returning profiles.

- [ ] T012 [P] [US2] Add original-origin encrypted grant → new origin refresh → previous build read tests in `tests/integration/owner-box.test.ts`. Reject altered owner, account, generation, client and key. Cover separate export consent in `tests/integration/event-films.test.ts`. (FR-002, FR-004, FR-010)
- [ ] T013 [P] [US2] Extend `tests/browser/partners.spec.ts`, `tests/browser/session.spec.ts` and `tests/contract/workspaces.test.ts` for idle during both WorkOS phases, linking, expiry, spoofed ingress, host alias, CSRF and cookie replay after reversal. (FR-004, FR-008)
- [ ] T014 [P] [US2] Add `tests/browser/legacy-entry.spec.ts` for valid old QR, guest, invitation and moment fragments, post-login resume, invalid and replayed codes, callback rejection, unsafe writes, query leakage and loops. (FR-005)
- [ ] T015 [US2] In `server/integrations/owner-box-auth.ts` and `server/integrations/owner-export.ts` separate immutable grant binding from both public redirect URIs per [identity](contracts/identity.md). Preserve key, client IDs and generation checks. (FR-002, FR-004)
- [ ] T016 [US2] Implement transition session retirement and validated proxy identity in `server/workspaces.ts` and `server/http/session.ts`. Verify bounded idle and restart behavior in `server/integrations/workos.ts`. Block release if unfinished login cannot survive normal idle safely. (FR-004, FR-008)
- [ ] T017 [US2] Implement the fixed navigation bridge in `infra/legacy-entry.mjs` and validated return handling in `web/src/main.tsx` and `web/src/GuestAccess.tsx`. Verify links generated by `server/guest-access.ts` and `web/src/Events.tsx`. No account secrets or OAuth forwarding on the bridge. (FR-005)
- [ ] T018 [US2] Test no homepage admission, active visit return, denial and mismatch in `tests/browser/demo-entry.spec.ts` and `tests/infra/visitor-update.test.mjs`. Update `web/src/Demo.tsx`, `infra/pack-demo.mjs` and `infra/sync-visitor.mjs` for the exact approved account target. Preserve `web/src/Entry.tsx` readiness semantics. (FR-006, FR-009)
- [ ] T019 [US2] With staging approval, register exact callback pairs, test both directions including existing grants and separate export, and run V3–V6 through desktop and phone controls. Record redacted provider and session results in `specs/003-sprites-account-migration/evidence.md`. (FR-004, FR-005, FR-006, FR-008)

## Phase 5 — US3 · Unattended discovery (P1)

**Test independently.** V7–V9. Close browsers through a scheduled wake, interrupt work in staging, then verify recovery, private review, exact playback and withdrawal.

- [ ] T020 [P] [US3] Extend `tests/contract/workspace-upgrade.test.ts` and `tests/integration/resume.test.ts` for authenticated local wake, browser denial, duplicate runs, missed schedule, expiry, deferred work and interrupted receipts. (FR-007)
- [ ] T021 [P] [US3] Verify scoped provider failures and audit retry coverage in `tests/contract/hosted-planner.test.ts`, `tests/contract/speech-transport.test.ts` and `tests/browser/partners.spec.ts`. Cover opt-in, local-only speech and no fallback. (FR-008)
- [ ] T022 [US3] Adapt `infra/workspace-schedule.mjs` and `server/workspaces.ts` to the [scheduling contract](contracts/scheduling.md). Preserve `server/reconciliation.ts` leases, receipt validation and the old cron path for reversal. (FR-007)
- [ ] T023 [US3] In isolated staging verify actual completion after sleep, both arrivals, automatic event discovery, late viewer denial, review and withdrawal in `tests/browser/follow-up.spec.ts` and `tests/browser/event-discovery.spec.ts`. Record V7–V9 provider routes, recovery and charge counts in `specs/003-sprites-account-migration/evidence.md`. (FR-003, FR-007, FR-008)

## Phase 6 — US4 · Safe releases (P1)

**Test independently.** V10. Change release twice at one URL, interrupt activation and revert after new confirmed work. Preserve the visitor.

- [ ] T024 [P] [US4] Add stale tip, overlapping promotion, incompatible bootstrap, bad archive, partial upload, stop timeout and failed readiness cases in `tests/infra/account-release.test.mjs`. (FR-009, FR-010)
- [ ] T025 [P] [US4] Extend `tests/infra/visitor-update.test.mjs` for matching rollback pair, active visitor, STOP, holds, quarantine, pending receipts and unchanged bundle behavior. (FR-006, FR-009)
- [ ] T026 [US4] Implement staged activation, drain, verified directory selection, persistent maintenance and reverse selection in `infra/account-release.mjs` per [deployment](contracts/deployment.md). Prove no second writer or new hostname. (FR-001, FR-009, FR-010)
- [ ] T027 [US4] Wire protected promotion in `.github/workflows/ci-cd.yml`. Replace Machine-only checks with target-specific readiness, image and asset proof, current main checks, coordinated visitor pin and previous release receipts. Keep secrets separate. (FR-006, FR-009)
- [ ] T028 [US4] Rehearse the complete forward and reverse sequence on isolated equivalents. Test a new upload, refreshed grant and withdrawal before reversal. Time each operation, test restoration of callbacks and one scheduler, and capture exact safe steps in `specs/003-sprites-account-migration/cutover.md` and `specs/003-sprites-account-migration/rollback.md`. (FR-009, FR-010, FR-011)

## Phase 7 — US5 · Authorized public switch (P1)

**Test independently.** V11. Prove the external address, serving version, private work and scheduled completion with old compute disabled.

- [ ] T029 [US5] Review the complete diff and V1–V10 receipts. Apply `specs/003-sprites-account-migration/quickstart.md` to the clean final candidate. Run release verification once. Fix failures narrowly and repeat for changed release inputs. (FR-009, FR-011)
- [ ] T030 [US5] Obtain explicit promotion, provider, budget, interruption and rollback authority. Reconfirm exact SHA, backups, previous compatible release, original keys, visitor pair, callback changes and remaining time. Record go or hold in `specs/003-sprites-account-migration/evidence.md`. (FR-010, FR-011)
- [ ] T031 [US5] Execute steps 1–4 of `specs/003-sprites-account-migration/cutover.md`. Drain and fence old traffic, scheduler and autostart. Verify zero writers before activating one. Compare authoritative inventories under maintenance. Reverse immediately on failure. (FR-001, FR-002, FR-010)
- [ ] T032 [US5] Execute steps 5–6 of `specs/003-sprites-account-migration/cutover.md`. Verify new canonical entry, old bridge, callbacks, pin, public assets, account and visitor journeys separately and exactly one scheduled receipt. Invoke `specs/003-sprites-account-migration/rollback.md` at the first unsafe result or time reserve. (FR-001, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, FR-010)
- [ ] T033 [US5] Record V11, matched cold timings, usage and billing, release identity, allowed and denied cases, outstanding limits and rollback owner in `docs/release-audit.md`. No production fault injection. (FR-011, FR-012)

## Phase 8 — Operations and handoff

- [ ] T034 Update current public links and instructions in `README.md`, `docs/deployment.md` and `docs/operations.md` after proof. Include safe monitoring, pause and recovery. Keep dated history. Verify docs links and affected selection without triggering release. (FR-012)
- [ ] T035 Record final status in `specs/003-sprites-account-migration/handoff.md`. Confirm no old account compute dependency, reconcile costs and cleanup, retain the old-link bridge, frozen volume and rollback resources pending explicit retention decisions. Retire only independently approved resources. (FR-011, FR-012)

## Dependencies and implementation strategy

T001–T005 → US1 → US2 and US3 → US4 rehearsal → US5 → operations. First useful result is an isolated account service through T011. Never promote that increment as complete. US2 and US3 local tests can proceed independently after foundations. US4 test design can start while staging waits. All live proofs require approved equivalent inputs. A failed or missing gate blocks dependent promotion.

**Parallel examples.** Run T006 with T007, T012–T014 together, T020 with T021 and T024 with T025 only as independent checks. US5 permits simultaneous read-only build and cost checks before transfer. Serialize releases, writes and scheduler changes. Reuse identical evidence. Use [quickstart](quickstart.md) for worker caps and commands.
