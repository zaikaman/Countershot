# Feature 003 · two-agent run

> **Superseded by [004 · Personal Sprites](../004-personal-sprites/tasks.md).** Historical proposal only. Do not execute this migration or merge its implementation branches.

Start both assignments at once on the prepared branches. One writer per worktree. Main is reserved for integration. Verify the branch and path before editing. Use PowerShell and full command names. No rg. Use Taste for UI work. Read [tasks](tasks.md) and only relevant contracts. Implement the local tasks, test them and commit only your own files locally. No branch changes, merges, deployment, spending, push, external contact, credentials, live trials or public access. Never run both servers on the same port, share build output or use another tree's data. Use disposable local fixtures.

Leave shared specs, task checkboxes, lockfiles and configuration outside your assignment untouched. Report completed and partial task IDs, file list, test results, commit SHA and integration needs in chat. No waiting for hosted authorization while local work remains. Limit each agent to three integration, four contract and three browser workers. No full release run on either branch.

## Astra

Work in `D:\Countershot-Astra` on `003-astra-runtime`. Own T001–T003 offline assessment, T005–T009, T012–T013, T015–T016 and T020–T022. Prioritize storage exclusivity and fail-closed access, original Box authenticated binding across refresh and rollback, exact origin, session retirement, WorkOS idle behavior, scheduler and runtime. Own server and scripts, workspace Dockerfile, scheduler, relevant unit/contract/integration tests and browser partners/session tests. Do not edit workflow, other infra or web. For new test registration use directory discovery where possible. Test synthetic allowed and denied paths. Verify existing local mode. No unsafe guesses for hosted credentials or proxy identity. Report any integration boundary that still needs a decision.

## Helium

Work in `D:\Countershot-Helium` on `003-helium-entry`. Own T004, T014, T017–T018, T024–T025 and the offline portions of T026–T027. Start with workflow denial guard, legacy navigation, existing visitor return, probe and pin. Own web, legacy bridge, visitor tooling, infra/account-release.mjs, CI workflow, browser legacy-entry/demo-entry and infra release/visitor tests. No edits to server, scripts, workspace Dockerfile or scheduler. Test fixed allowlisted paths and fragments, no replay or disclosure, protected promotion, inactive staging and failure handling. Preserve visitor state. No live activation or new production credential scheme. Leave target-specific activation pending Astra review.

## Interface and integration

Keep COUNTERSHOT_ORIGIN as the canonical address, independently validated against the approved deployment. Never infer it from a request. Preserve COUNTERSHOT_DEMO_URL and COUNTERSHOT_DEMO_SHA256. Keep /health and /demo-status compatible. Proposed account /ready is no-store, 200 with ready true and release identity or 503. No secret in client builds. Use mocked transports and exact fixture origins. Do not guess the production Sprite URL.

After both local commits, use Astra in `D:\Countershot` on main. Check clean worktrees and tips. Fast-forward Astra first, then merge Helium with a reviewed merge commit. Review security, test discovery, release identity and denial gates. Use [quickstart](quickstart.md) on the combined diff including both commits. Consolidate evidence and task status only on main. A hosted check remains open until proven. Stop before any live activity.
