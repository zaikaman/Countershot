<!-- SPECKIT START -->
Read the [current implementation plan](specs/002-restore-discovery/plan.md) for architecture, project structure, commands and verification.
<!-- SPECKIT END -->


## Git workflow

- Work only on the main branch. Never create, switch to, or use feature branches.
- Before making changes, confirm the current branch is main; if main does not exist, rename the existing default branch to main.
- Speckit feature work stays on main; spec directory numbering is independent of Git branches.

## Hackathon mode for feature 002

Use PowerShell and full command names. Do not use rg. Use `design-taste-frontend` (Taste) for UI design, implementation and review. Respect the project design system and accessibility.

Follow the **Hackathon mode** section of [tasks.md](specs/002-restore-discovery/tasks.md) in order. One writer on main at a time. The four passes replace the older agent prompts, full feature order and broad test schedule for this competition. Keep the existing plan for architecture and the quickstart for individual UI scenarios. The numbered backlog is for later. The tasks file repeats the essential rules for agents working from a fresh checkout.

- Read the active pass, the latest [handoff](specs/002-restore-discovery/handoff.md) and only relevant [evidence](specs/002-restore-discovery/evidence.md). Reuse verified results when inputs, behavior and environment are unchanged. Do not restart setup, audit the whole repository or repeat a successful live trial for a new session.
- Fix defects in the judge journey, regressions, privacy or consent failures and release blockers. Keep other work in the backlog. Preserve existing work and record only new results, limits and the next step. A local commit never authorizes a push or deployment.
- Keep real media provenance, per-owner approval, session isolation, revocation, spending limits and provider restrictions intact. Never fake a match or treat local evidence as live proof. Do not contact others, publish, spend, push, deploy or open visitor access without applicable authorization.

### Pass order on main

1. Agent 5, T072–T075, owns essential event discovery and mobile guest return.
2. Agent 5.5, T084–T088, owns [opt-in Deepgram and optional WorkOS](specs/002-restore-discovery/contracts/partners.md). Keep both providers off in the visitor and legacy sample. Preserve local speech, existing sign-in, explicit invitations and owner control. Never send transcripts into camera alignment or private content into audit logs.
3. Agent 6, T076–T079, owns footage and visual polish. Keep Try Countershot signup-free. Check only changed partner screens against V8.
4. Agent 7, T080–T083, owns final QA, evidence for all four services and authorized release. Reuse current proofs and close remaining live checks on the actual account and visitor paths separately.

Use these ranges even when an earlier handoff names a different next task. T089–T093 are post-competition work. A blocked provider does not prevent independent work. Keep its proof open and never silently switch a failed cloud operation to another provider.

## Testing and verification

During hackathon mode, use this schedule instead of running every verification command at each handoff.

1. Add or update relevant automated regressions. Include integration or contract tests for changed boundaries and exercise denials as well as success. Iterate with focused tests or `npm run verify:quick`.
2. Run affected verification once for the actual pass changes, including committed files. For example, use `npm run verify:affected -- --files server/events.ts,web/src/Events.tsx`. The runner takes one comma-separated list. If it selects a full run during development, run the relevant suites directly and record what was covered. Do not omit affected behavior.
3. For changed UI, auth or playback, run the relevant Playwright cases and use the actual rendered controls for the changed journey. Inspect desktop and phone layouts. Reuse equivalent coverage from the affected run. Distinguish emulation from a physical device. A docs-only pass needs only the affected check and a link or task consistency check.
4. Agent 7 runs `npm run verify:release` once on the final clean candidate. It covers build, lint, automated suites and browser checks. Skip redundant full and browser runs. Fix failures, retest narrowly and repeat release verification if the run failed or release inputs changed. After authorized deployment, check build identity and the live judge path. A local pass does not validate hosted integrations.

See [test performance](docs/test-performance.md) for timing and cache limits. On Windows cap integration at 6, contract at 8 and browser at 6 workers in total. Use `npm run test:profile` only to investigate slow or stale runs.

## After the competition

Resume the retained full tasks using their dependencies and existing evidence. Restore the normal workflow from [test performance](docs/test-performance.md). Use `npm run verify:affected` before handoff, `npm run verify:browser` for UI, playback or auth, `npm run verify:full` for cross-cutting changes and `npm run verify:release` for release candidates or schema, configuration and dependency changes.
