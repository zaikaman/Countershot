# Implementation Plan · Personal Sprites

**004 · main · 2027-01-02** · [Spec](spec.md) · [Tasks](tasks.md) · [Parallel prompts](handoff.md)

## Dedicated extension

Keep the single managed writer. The [operator installer](../../infra/personal-sprites.mjs) prepares clean Sprites separately because labelled creation and spend administration exceed the authority of the public app. [Dedicated enrollment](../../server/personal-agent/dedicated.ts) assigns a prepared resource once, including across restart. Its scheduled wake checks its own due queue. Immediate arrivals and saved checks use the same authenticated worker and existing solo checkpoints. See [operating instructions](../../server/personal-agent/README.md#dedicated-library-workers). The event pilot below stays closed.

## Summary

Keep the account Machine as coordinator and sole managed writer. Move the decision to advance a saved event wish and the CPU work of comparing sound into separate owner Sprites. Make the existing visitor Sprite the public competition entry. Prove two consenting owners first. Automate enrollment later.

```mermaid
flowchart LR
  Judge -->|public URL| Demo["Visitor Sprite · landing and shared sample"]
  Demo -->|explicit account navigation| App["Account Machine · identities, permissions, delivery"]
  Demo --> V["Visitor Box, Pinecone and planning connectors"]
  A["Alex · private requester Sprite"] -->|claim wish and select window| App
  B["Jo · private contributor Sprite"] -->|claim comparison and return evidence| App
  App --> P["Private planner Sprite and connector"]
  App --> S["Private speech Sprite"]
  App --> DB["Managed Postgres and private Tigris"]
  App --> Auth["WorkOS and owner Box OAuth"]
```

## Technical context

Keep Node 24, strict TypeScript, Express, React/Vite, current SQLite projection, Python/FFmpeg extraction, worker isolation, package lock, 15-minute schedule and existing CI. No additional database writer. Use PowerShell and full command names. No rg. Use Taste for any UI design, implementation and review. One writer per approved worktree. Use [quickstart](quickstart.md) for focused verification.

## Constitution check

**Before research.** Preserve [current architecture](../002-restore-discovery/plan.md) and behavior outside the pilot. Proof needs integration tests for new identity, signal, provider and scheduling boundaries. Require cleared media and each owner's processing authority. Never infer identity or permission from a score.

## Project structure and delivery

1. [Research](research.md) identifies the safe boundary. Freeze the [wire and consent contract](contracts/owner.md) and [state rules](data-model.md). Existing `scripts/workspace.ts` and `server/workspaces.ts` compose the account service. Proposed `server/personal-agent/` owns bindings and work dispatch. Additive tables use the existing managed transaction path. Keep worker program separate from both account and visitor packages.
2. **Astra.** Implement US1 and US2 behind a disabled-by-default, exact two-owner allowlist. Reuse `server/events.ts` for current authority and publication, `server/personal-match.ts` for evidence and `server/agent/candidates.ts` for decisions. Restrict initial delegation to newly opted-in explicit event wishes. Keep ordinary solo, pairs, automatic event discovery, guests, mail, exports and existing wishes in their current paths. A delegated wish must never also run locally.
3. **Helium, concurrent.** Implement US3 per [entry contract](contracts/entry.md) in the visitor build only plus its account Try link if needed. Keep account service deployment, provider grants and the existing visitor package/pin procedure. Preserve the user's current visual system. A clean landing and remaining visitor proof can ship separately.
4. **Integration on main.** Start both implementations from the shared 004 baseline, preserving 003 branches separately. Review scoped commits. Run the [matrix and recovery steps](quickstart.md) against the combined change. If only the demo is ready, integrate just its reviewed changes and leave the pilot disabled. US4 stays outside the competition path.

**After design.** Pass for planning. Account checks still own publication, withdrawal and deletion. Comparison code is shared, provider routing stays intact and new storage requires upgrade and rollback tests. No exceptions. No hosted proof implied.

## Complexity tracking

Two private workers are necessary to prove independent agents. A small durable work queue separates sleeps without holding a database lease across them. Do not introduce a general fleet controller, new account host or new payment path for the pilot.
