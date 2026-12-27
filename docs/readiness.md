# Countershot Phase 1 Readiness & Workstation Inventory

Last updated: **2026-12-27 UTC** (`T001`, `T014`).
Branch: `main` (base commit `38849e7`; Phase 1 changes uncommitted).
Selected specification: [specs/001-find-another-view/spec.md](../specs/001-find-another-view/spec.md).

## 1. Repository inventory (`T001`)

Clean starting paths before Phase 1 changes:
- `.agents/`, `.specify/`, `AGENTS.md` (local agent/spec-kit metadata; ignored)
- `.gitignore` (updated in `T002`)
- `DESIGN_REFERENCE.md`, `IDEA.md` (preserved unchanged)
- `specs/001-find-another-view/` (`spec.md`, `plan.md`, `research.md`, `data-model.md`, `quickstart.md`, `tasks.md`, `checklists/requirements.md`, `contracts/http.md`, `contracts/agent-media.md`, `contracts/discovery-export.md`)

Phase 1 added/modified files:
- `.gitignore`, `.dockerignore`, `.env.example` (`.vercelignore` was removed after consolidating sample hosting onto Fly.io)
- `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.server.json`, `tsconfig.web.json`, `eslint.config.js`, `playwright.config.ts`
- `scripts/run-tests.ts`
- `web/vite.config.ts`, `web/index.html`, `web/src/main.tsx`
- `docs/readiness.md`, `docs/event.md`, `docs/deployment.md`, `docs/recording-guide.md`, `docs/results.md`, `docs/contracts.md`
- Reconciled contracts: `specs/001-find-another-view/contracts/http.md`, `agent-media.md`, `discovery-export.md`
- Updated checklist progress: `specs/001-find-another-view/tasks.md`

## 2. Workstation probes (`T001`)

| Component | Observed version / status | Notes & gaps |
| --- | --- | --- |
| OS & shells | Windows `10.0.26300.0`, Windows PowerShell `5.1.26100.10248`, PowerShell `7.7.1` | Pester `3.4.0` available on Windows PowerShell 5.1; `scripts/run-tests.ts` handles both Pester v3 (`-Script`) and v5+ (`-Path`) |
| Node.js | `v24.11.1` | Matches `package.json` `engines.node: "24.11.1"`; Linux Sprite version still to verify at `T025`/`T147` |
| npm | `11.6.2` | Clean `npm ci` verified |
| Built-in SQLite (`node:sqlite`) | `3.50.4` | Prints `ExperimentalWarning: SQLite is an experimental feature and might change at any time` |
| FFmpeg / FFprobe | `8.0-essentials_build-www.gyan.dev` | Encoders verified: `libx264`, `libx264rgb`, `aac`, `aac_mf` |
| Fly CLI (`flyctl`) | `v0.4.40` (windows/amd64, BuildDate `2026-04-23`) | **Gap (`BLK-001`)**: below `0.5.34` minimum required for documented Sprites 2 commands; not signed in (`auth whoami` exit `1`) |
| Fly App Machine (`countershot-sample`) | Via `flyctl` (`fly.sample.toml`, `T164`) | Consolidates public sample onto Fly.io (Vercel/Heroku removed on 2026-12-27 UTC); quota & budget unverified (`docs/deployment.md`) |
| Docker Desktop | Installed; daemon responding (`docker info` exit `0`) | Ready for `T163`/`T165` container builds |
| Chrome (Playwright channel `chrome`) | `HeadlessChrome/159.0.0.0` | `avc1.42E01E`: `probably`, `avc1.640028`: `probably`, `mp4a.40.2`: `probably`, combined MP4: `probably`, `requestVideoFrameCallback`: `true` |
| Edge (Playwright channel `msedge`) | `Edg/159.0.0.0` | `avc1.42E01E`: `probably`, `avc1.640028`: `probably`, `mp4a.40.2`: `probably`, combined MP4: `probably`, `requestVideoFrameCallback`: `true` |
| Test devices | Windows laptop workstation only | **Gap**: physical phone device trial pending (`T118`, `T181`) |

## 3. Pinned runtime & tooling dependencies (`T007`)

Runtime dependencies (all pure JS, Windows & Linux compatible, `MIT` license):
- `express@5.3.0` (`MIT`)
- `fft.js@4.0.4` (`MIT`, bundles `lib/fft.d.ts` — no `@types/fft.js` needed)
- `react@19.3.1` (`MIT`)
- `react-dom@19.3.1` (`MIT`)

Dev dependencies locked in `package-lock.json`: `typescript@5.9.3` (chosen to satisfy `typescript-eslint@8.77.0` peer range `>=4.8.4 <6.1.0`), `vite@8.4.6`, `@vitejs/plugin-react@6.4.0`, `@types/node@24.19.5` (matches Node 24 LTS), `@types/express@5.0.6`, `@types/react@19.3.4`, `@types/react-dom@19.3.0`, `@playwright/test@1.66.1`, `eslint@10.17.0`, `@eslint/js@10.0.1`, `typescript-eslint@8.77.0`, `eslint-plugin-react-hooks@7.1.1`, `eslint-plugin-react-refresh@0.5.8`.

## 4. Phase 1 verification checkpoint (`T014`)

All checks below ran on Windows 11 (`Node v24.11.1`, `npm 11.6.2`, `main` base `38849e7`):

| Check | Result |
| --- | --- |
| `npm ci --no-audit --no-fund` | Pass (`236` packages, `3s`) |
| `npm run typecheck` | Pass (`tsc -p tsconfig.server.json --noEmit` & `tsc -p tsconfig.web.json --noEmit`, 0 errors) |
| `npm run lint` | Pass (`eslint .`, 0 errors, 0 warnings) |
| `npm run build` | Pass (`dist/scripts/run-tests.js`, `dist/web/index.html` → `/assets/...`, `dist/web-sample/index.html` → `/sample/assets/...`; `copy-assets` copied 0 optional assets as expected before `T032`/`T063`) |
| `git check-ignore` sentinel check (`T002`) | Pass (21 ignored sentinel paths ignored; 5 allowed paths including `.env.example` and `fixtures/cleared/manifest.json` preserved) |
| Sentinel secret scan on `dist/web` and `dist/web-sample` | Pass (0 static matches; building with injected `AI_API_KEY` and `COUNTERSHOT_SVC_A_TO_B_SECRET` produced 0 leaks) |
| Chrome browser launch + owner/sample shell load | Pass (owner h1: `Owner workspace shell ready`, sample h1: `Public sample shell ready`, `errorCount: 0` on both) |
| `npm test` / `npm run fixtures:prepare` / `npm run verify` / `npm run test:infra` fail-closed checks | Pass (all exit `1` with actionable messages citing delivering tasks or empty suite) |
| `git diff --check` | Pass (0 whitespace/conflict issues) |

## 5. Future commands waiting on later tasks (NOT run)

- `npm run fixtures:prepare` — waits on `T018` (`scripts/fixtures.ts`)
- `npm run proof -- --manifest "$env:COUNTERSHOT_TEST_MANIFEST"` — waits on `T024` (`scripts/proof.ts`) and real proof recordings (`T005`)
- `npm run bootstrap` — script registration deferred to `T038` (`scripts/bootstrap.ts`)
- `npm run dev` — waits on `T043` (`scripts/dev.ts`)
- `npm run calibrate -- --manifest "$tuningManifest"` — waits on `T063` (`scripts/calibrate.ts`) and tuning recordings (`T005`)
- `npm run evaluate -- --manifest "$evaluationManifest"` — waits on `T174` (`scripts/evaluate.ts`) and held-out recordings (`T171`)
- `npm run verify` — waits on `T179` (`scripts/verify.ps1`)
- `npm test`, `test:contract`, `test:integration`, `test:foundation`, `test:infra`, `test:browser`, `test:us1`–`test:us7` — wait on their corresponding test files starting in Phase 2 (`T015`+)
- `infra/preflight.ps1` (`-DryRun` / `-Live`) — waits on `T025`
- Sample runtime (`server/sample-main.ts`), `fly.sample.toml`, `infra/sample.Dockerfile` — wait on Phase 7 (`T158`–`T164`)

## 6. Open Phase 1 items & handoff

- **`T004` (open)**: `docs/deployment.md` records redacted CLI/access status. Still required before live work: upgrade `flyctl` from `v0.4.40` to `>= 0.5.34`, sign into the authorized Fly org, verify 3 Sprites 2 slots, 1 isolated Fly App Machine slot (`countershot-sample`), dedicated Box & Pinecone accounts, and cost budgets.
- **`T005` (open)**: `docs/recording-guide.md` defines capture rules and private ledger fields. Still required before `T025`: consenting/staged independent recordings (3 proof pairs + 3 negatives, plus separate tuning, held-out and cleared sample sets) with private permission ledger outside Git.
- **Next unchecked buildable task**: `T015` (`tests/unit/timing.test.ts` — Phase 2 can start locally without cloud access; `T025` requires real proof recordings for the timing gate).
