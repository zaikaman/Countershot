# Implementation Plan: Countershot accounts on Sprites 2

> **Superseded by [004 · Personal Sprites](../004-personal-sprites/tasks.md).** Historical proposal only. Do not execute this migration or merge its implementation branches.

**Feature 003** · `main` · 2027-01-02 · [Specification](spec.md) · [Execution checklist](tasks.md) · [Start here](handoff.md)

## Summary

Move the complete account process to one dedicated, stable Sprite. Retain the direct Managed Postgres (MPG) writer, private Tigris objects and three independent visitor, planner and speech boundaries. Operate the old address only for safe navigation and interrupted-flow recovery after cutover. No production action is authorized by this plan.

The move is feasible in principle. **Keep production on its current runtime until the isolated rehearsal passes.** Principal blockers are unattended credential delivery, a narrowly scoped private route, stable upgrades, cold recovery within the edge deadline, old Box grant compatibility and budget. A blocked trial leaves the corresponding task open. Continue independent local work.

## Technical Context

- Node 24, strict TypeScript, Express 5, React 19, Vite, Python 3.12, FFmpeg/FFprobe 8, pinned models and Linux amd64. Retain the lockfile, native worker restrictions and authenticated adapter interfaces.
- The repository uses one account process and synchronous SQLite projections backed by MPG transactions. Start from the compatible managed build in [operations](../../docs/operations.md#managed-account-storage). A frozen volume is a historical recovery asset. Keep import disabled.
- Preserve exact approval scope and the two-second playback lease. Test three contributors plus a late viewer and at least two independent visitors. Maintain existing sample capacity and provider caps. Measure startup plus response under the 100 s public first-byte limit. Measure peak disk, CPU, memory and timing relative to matched baseline runs.
- Use [feature 002](../002-restore-discovery/plan.md) for unchanged domain architecture and [V1–V8](../002-restore-discovery/quickstart.md) for UI behavior. This follow-up neither reopens the numbered backlog nor changes existing evidence.
- Windows PowerShell, [one writer per worktree](parallel.md). See [verification](quickstart.md) and [test timing](../../docs/test-performance.md). No UI redesign. Apply Taste and existing accessibility guidance for any later interface work.

## Constitution Check

**Before research.** Pass for planning under principles I–III. Moving runtime and origin changes trust, storage, delivery and permission boundaries. Require automated denial and integration tests before switching. Preserve synthetic or permission-cleared inputs, provenance, explicit grants, deletion and provider limits. Reject duplicate domain implementations and speculative infrastructure changes.

## Project Structure

- [Research](research.md) compares options, limits and costs. [Architecture](architecture.md) maps trust and control flow. [Inventory](migration-inventory.md) names affected files and proposed additions.
- [Data model](data-model.md) defines recovery invariants. Contracts govern [runtime and credentials](contracts/runtime.md), [networking and storage](contracts/storage.md), [origins and authentication](contracts/identity.md), [scheduled work](contracts/scheduling.md) and [deployment](contracts/deployment.md).
- Application entry remains in `scripts/workspace.ts` and `server/workspaces.ts`. Keep managed storage in `server/store/`, domain behavior in current owners, integrations in `server/integrations/`, and client navigation in `web/src/`. Keep packaging, activation, compatibility and scheduling under `infra/`. Change the existing production workflow in place.
- [Acceptance matrix](verification-matrix.md), [risks](risk-register.md), [cutover](cutover.md), [rollback](rollback.md) and [handoff](handoff.md) separate design from release proof. Keep only redacted summaries in [evidence](evidence.md).

## Delivery sequence

| Work | Complexity | Exit condition |
|---|---|---|
| Baseline and foundations | Medium | Release pair, bounds, trusted origins and rollback-compatible configuration defined. No unintended production deployment on main |
| US1, private runtime | High | Packaged service recovers an isolated installation under failure and refuses stale access. First useful increment |
| US2, public entry | High | Credentials, both Box clients, visitor round trip and historical links work across host change |
| US3, unattended work | High | Sleeping account service recovers real scheduled work with no duplicate effects |
| US4, releases | High | Same-URL upgrade and reversal with writes proven against isolated infrastructure, including the legacy bridge |
| US5, switch | High | Exact candidate passes clean verification and authorized single-writer transfer, then public and private journeys |
| Operations | Medium | Monitoring, running cost, links, recovery and retained resources have explicit owners |

Local tests can precede infrastructure approval. Rehearse with separate test credentials and stores. Run the release suite once per final clean candidate. Prior tests of unchanged domain logic remain valid. Never infer hosted success from a local test.

**After design.** Pass for design. The [matrix](verification-matrix.md) requires success and denial tests for changed boundaries, single ownership of work and no unapproved external data. Deployment, live proof and teardown remain pending. No constitutional exception.

## Complexity Tracking

The compatibility service exists only while issued legacy URLs require it. Remove under an approved link-retirement decision. The stable launcher addresses fixed base images. Prefer current HTTP handlers and storage contracts to new coordination services. A credential broker or additional persistent login state requires a demonstrated need and review before implementation.
