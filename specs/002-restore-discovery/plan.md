# Implementation Plan: Restore discovery

**Branch** `main` · 2026-12-31 · [Specification](spec.md) · [Tasks](tasks.md)

## Summary

Close the gap between the working account product and the discovery promised in [IDEA.md](../../IDEA.md). Ship a populated, isolated visitor workspace through the public homepage alongside real signup. Give the account service durable checks during inactivity and proactive event discovery. Prove these behaviors from the UI, including failures and revocation.

Read [001 architecture](../001-find-another-view/plan.md), [current contracts](../../docs/contracts.md), [competition plan](../../docs/competition-implementation-plan.md), [release audit](../../docs/release-audit.md) and [test performance](../../docs/test-performance.md). This feature supersedes the earlier decision to leave visitor access stopped as an end state. Keep the service closed until safe release. Preserve the established mandatory planning contract for new hosted searches, account isolation and the older public sample. The earlier independent benchmarks and extra outside viewer remain deferred. Verification of actual flows remains mandatory.

## Hackathon sequence

The [active task ranges](tasks.md) govern this competition. Agent 5 handles event and guest essentials. Agent 5.5 adds optional hosted Deepgram and WorkOS in T084–T088. Agent 6 handles new footage and polish. Agent 7 owns release verification. Original phase dependencies below apply to the full backlog. T089–T093 retain the expanded integration scope.

Use the [partner contract](contracts/partners.md) and [V8](quickstart.md) for US7. The account Machine owns sign-in, permissions, transcript provenance and audit delivery state. Verify provider routing before enabling it. Protect the no-signup path. Time-aligned captions assist replay while original acoustic evidence drives matching. Test failure, erasure and authorization alongside each changed boundary.

## Technical Context

- **Runtime and structure** Strict TypeScript, Node 24, React 19, Vite, Express 5, SQLite, FFmpeg/FFprobe 8, existing Python evidence jobs. Windows development in PowerShell, Fly Linux deployment. Use existing npm lockfile and tests.
- **Account workspace** Keep the Fly Machine and persistent volume, owner Box OAuth and separate export client. Run due work through a bounded authenticated wake independent of browser traffic, using persisted per-work leases and idempotent publication. Keep startup, UI refresh, immediate jobs and scheduled reconciliation distinguishable. No always-on machine assumption.
- **Visitor workspace** Reuse the product UI and domain logic with a separate origin, sessions and restricted Sprite gateway. Use dedicated Box inputs, Pinecone namespaces and live planner in the visitor challenge. Retain the fixture-only sample as a separate regression target. Never give visitor actions customer credentials.
- **Privacy** Keep owner media and derived evidence private. Send only consented planning signals. Maintain version and permission checks through queueing, review, playback and export. Erase superseded data and quarantine failed cleanup per [data model](data-model.md).
- **Scale and performance** Verify two simultaneous visits and three contributors plus a late viewer. Preserve the two-second playback lease and less than 100 ms fixture alignment error. Start with a 15-minute reconciliation interval, measure actual wake latency and bound runtime to fit capacity. Disclose delays accurately. Preserve the USD 10 total event ceiling before credits and current planner reservation until changed with authorization. Recheck remaining budget and expiring grants before live operations.

## Constitution Check

**Before research — pass.** Extend current domain owners and keep the public sample, account and visitor trust boundaries distinct. Integration tests must cover connector, storage, permission and media changes. Contract tests plus browser tests must cover denial, interruption, stale sessions and recovery. Use only synthetic or cleared test media. Require specific owner, cut and recipient approval. Keep documentation and diffs focused.

**After design — pass for planning.** Scope and version checks, erasure and explicit review are specified in [state rules](data-model.md), [discovery](contracts/discovery.md) and [partner contracts](contracts/partners.md). Storage changes need migration and rollback tests. [Verification](quickstart.md) distinguishes automated, hands-on, physical and deployed evidence. No test pass or publication is implied by this assessment. No exceptions.

## Project Structure

### Documentation

- [Research](research.md) records alternatives, known blockers and actual integration points.
- [Data model](data-model.md) and [interfaces](contracts/discovery.md) extend 001. [Quickstart](quickstart.md) defines how to prove the result.
- [Tasks](tasks.md) owns work status. During implementation create `specs/002-restore-discovery/evidence.md` as the redacted test record. Preserve historical evidence in 001.

### Source code and ownership

| Component | Existing entry points | Change |
|---|---|---|
| Public and visitor | `web/src/Entry.tsx`, `web/src/Demo.tsx`, `server/demo/service.ts`, `scripts/workspace.ts` | Shared product navigation, verified admission and role-aware sample |
| Work and history | `server/workspaces.ts`, `server/owner-box.ts`, `server/solo.ts`, `server/events.ts` | Add `server/reconciliation.ts` and scheduling integration in `infra/workspace-schedule.mjs`. Retain one owner per work type |
| Owner evidence | `server/memory.ts`, `server/personal-match.ts`, `web/src/Solo.tsx` | Scope-safe searches and new cues |
| Event permissions | `shared/events.ts`, `server/events.ts`, `web/src/Events.tsx` | Automatic candidates, approvals and playback |
| Visitor footage | `server/demo/inputs.ts`, `server/demo/library.ts`, `infra/pack-demo.mjs`, `web/src/Demo.tsx` | Add a separate `fixtures/visitor/manifest.json` with per-use permissions, provenance, edits, captions and pinned hashes. Keep the five-file AMI manifest, earlier sample and Box choices unchanged. Reject unapproved or mismatched assets before indexing or packaging. |
| Guest media | `server/personal-library.ts`, `server/media/probe.ts`, `web/src/Library.tsx` | Bounded phone conversion and recovery |
| Verification | `tests/contract`, `tests/integration`, `tests/browser`, `tests/infra`, `scripts/verify.ps1` | Preserve existing checks and register added suites |

### Delivery sequence

Capture a baseline, confirm media rights, then prove signed-out entry through a personal reveal first. Begin scheduled wake and budget verification early. Follow with unattended and personal work, event discovery, guest ingestion, the new footage phase, UI polish and release. Permit independent work while provider or device evidence is pending. Use Taste with [visual reference](../../DESIGN_REFERENCE.md) and [UI guide](../../web/DESIGN.md) on all UI changes. Keep the photograph, question and selected instant visible across the experience.

### Phase 8 — New footage before polish

Execute T064–T071 after T048 and before T049. Retain existing task IDs. Revisit [the shortlist](../../docs/footage-research.md) using primary sources and exact excerpts. Select by visible surprise, alignment, independent audio evidence and permitted uses. Shared broadcast sound alone cannot establish that a crowd reacted to a particular instant. Use independent visual timing and a wrong-take control. Keep unapproved candidates outside the product and external services. Apply the existing expiry and cleanup rules to derived evidence. Verify V7 alongside the AMI regressions, then repeat on the release candidate and authorized deployment.

## Git handoff for the accumulated changes

At planning time `main` was five commits ahead of remote `c5c7d03`. Keep those commits and their dates intact. Review tracked diffs **and** untracked dependencies. Save a private recoverable copy before reorganizing local work. The following are proposed groupings, subject to the actual import graph.

| Candidate commit | Check together |
|---|---|
| Test runner and verification workflow | `scripts/affected.ts`, `scripts/test-runner.ts`, `scripts/verify.ps1`, related package and CI changes |
| Private discovery and planner | `server/agent/planner.ts`, `server/memory.ts`, `server/solo.ts`, Box integrations, related UI, model setup and tests |
| Event sharing and guest access | `server/events.ts`, `server/event-films.ts`, guest mail, event UI and tests |
| Visitor workspace and deployment | `server/demo/service.ts`, `web/src/Demo.tsx`, admission, build and cleanup scripts, related tests |
| Discovery acceptance and follow-up | `specs/002-restore-discovery/tasks.md` with its design documents and supporting source references. Follow with one working increment per story when implemented |

Review hunks in shared entry points and manifests. Include required tests, release inputs and documentation with the behavior they cover. Test each proposed snapshot without depending on unstaged files. Combine coupled changes if splitting would break a build. No blanket staging, date manipulation, forced push or history rewrite. A single authorized push can publish multiple verified local commits. Check the actual workflow first because `main` can deploy. The local `.specify/feature.json` selects the feature in this workspace. Keep the numbered spec self-contained and document the active directory in the tracked README at handoff.

## Complexity Tracking

No constitution exception. A persisted work lease is justified by scale-to-zero and interrupted delivery. A dedicated visitor boundary is justified by exposure to strangers. Prefer reusing existing schedulers and processors where they satisfy these contracts. Remove superseded timer-only or duplicate code once migration tests pass.
