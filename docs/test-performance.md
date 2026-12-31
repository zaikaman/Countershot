# Test and Verification Performance

This document records the measured baseline, root-cause bottlenecks, implemented optimizations, concurrency tuning, cache invalidation rules, and recommended verification workflow for Countershot.

## Host Environment

- CPU: `Intel(R) Core(TM) i5-14400F` (10 cores: 6 P-cores + 4 E-cores; 16 logical CPUs)
- Memory: 31.8 GiB RAM
- Storage: `XPG GAMMIX S50 Lite` NVMe SSD (`D:` ~487 GB free during audit; `C:` ~18 GB free)
- Runtime: Node `v24.11.1`, FFmpeg / FFprobe `8.0-essentials_build-www.gyan.dev`
- OS: Windows (PowerShell 5.1 / PowerShell 7)

## Original Baseline

From the last complete passing clean-room run (`dist/verification/e311391b3ee44625957fdbdda3bd6d06`, 298 tests total, `2026-12-30T16:44:08Z` to `17:01:11Z`) and the pre-optimization working-tree run (`dist/scope-clean.log`, 302 tests total):

| Stage | Baseline (`e311391b`) | Working Tree Before (`scope-clean.log`) |
| --- | ---: | ---: |
| `dependencies` (`npm ci`) | 4.25s | — |
| `build` | 7.87s | — |
| `typecheck` (redundant server check after `build`) | 0.35s | — |
| `lint` | 6.65s | — |
| `unit` (60/60) | 10.25s | — |
| `contract` (64/64) | 21.46s | — |
| `integration` | 65.08s (98/98) | passed 100/100 |
| `infrastructure` (18/18) | 5.03s | passed 18/18 |
| `browser` (`--workers=1`) | 900.67s (58/58) | 17.2m (59 passed, 1 timeout: `T109 stalled media`) |
| **Total clean verification** | **1,022.6s (17m 02.6s)** | **> 17.2m (failed)** |

Slowest browser files in `e311391b`: `workspaces.spec.ts` (402.97s, 24 cases), `owners.spec.ts` (122.49s, 10 cases), `keepsake.spec.ts` (87.63s, 2 cases), `follow-up.spec.ts` (84.72s, 4 cases), `review.spec.ts` (74.25s, 4 cases), `demo-entry.spec.ts` (58.07s, 6 cases), `sample.spec.ts` (45.9s, 2 cases), `request.spec.ts` (10.58s), `benchmark.spec.ts` (6.2s), `session.spec.ts` (2.34s).

## Bottlenecks Discovered

1. **Serial browser execution (`playwright.config.ts`)**: All Playwright cases ran with `fullyParallel: false` and `workers: 1` despite every spec using isolated `os.tmpdir()` roots and ephemeral port `0`.
2. **Playwright tail scheduling (`workspaces.spec.ts`)**: Playwright sorts files alphabetically across projects, placing `workspaces.spec.ts` (513s summed across 26 cases at 8 workers, including `public members` ~69s at line 928) last in both projects and creating a 40–69s single-worker tail.
3. **Windows RSS probe spawn storm (`server/media/process.ts`)**: On `win32`, `readProcessRssBytes()` cold-spawned a fresh `powershell.exe` (~195ms) every 150ms during media commands, starving CPU and increasing `T109 stalled media` latency past its 48s timeout under load.
4. **Uncached synthetic media generation (`tests/support/release.ts` and test helpers)**: `markers()` regenerated synthetic MP4s (and spawned `powershell.exe` `System.Speech` + two `ffmpeg` commands when `complex = true`) on every call across contract, integration, and browser tests. Static FFmpeg test clips in `request.spec.ts`, `owners.spec.ts`, `contract/recordings.test.ts`, `contract/wishes.test.ts`, and `integration/search.test.ts` were similarly regenerated on every run.
5. **Cold Node worker threads (`server/media/analysis-worker.ts`)**: `AnalysisWorkerPool.executeOne()` spawned and terminated a new `Worker` for every single extraction or comparison batch.
6. **Repeated fixture probing (`server/store/fixtures.ts`)**: `readFixtures()` re-ran `ffprobe` on all five `fixtures/cleared/*.mp4` files on every call even after confirming exact SHA-256 hashes against `manifest.json`.
7. **Sequential builds, redundant compilation, and tool shims**: `scripts/verify.ps1` copied/hashed sequentially using PowerShell cmdlets, ran `build` + redundant `tsc -p tsconfig.server.json --noEmit` + `lint` + all suites sequentially, and lacked incremental TS/ESLint/build caches. `npx.cmd`/`npm.cmd` shims added launch overhead and `[DEP0190]` warnings on Windows.
8. **FFmpeg thread oversubscription**: Running concurrent test suites without capping FFmpeg threads let multiple `ffmpeg` processes contend across all logical cores.
9. **Unhandled Playwright route race (`scripts/benchmark.ts`)**: `drainOwnerProxy()` and `useOwnerProxy()` called `route.abort()` without handling already-handled/cancelled routes during teardown, failing `benchmark.spec.ts` intermittently (`route.abort: Route is already handled!`) under parallel load.
10. **Excessive concurrency convoy (`concurrency=10` / Defender scanning)**: At `--test-concurrency=10`, concurrent `scrypt` (`N=131072`) + FFmpeg + NTFS SQLite WAL temp writes triggered severe latency spikes (single-transaction WAL commits briefly jumped to 660–4,100ms while `MsMpEng.exe` cleared the queue, vs `5.1ms` normally for 10 inserts).

## Changes Implemented

- **`server/media/process.ts`**: Replaced the per-150ms `powershell.exe` cold spawn on Windows with a single lazily-created persistent `.unref()`ed PowerShell stdin/stdout reader (`[System.Diagnostics.Process]::GetProcessById($id).WorkingSet64`, ~4.4ms warm after ~146ms first init, 5s idle auto-exit, FIFO request matching, timeout reset). Added opt-in `COUNTERSHOT_FFMPEG_THREADS` support (used only by parallel test runs; production behavior unchanged).
- **`server/media/analysis-worker.ts`**: Converted `AnalysisWorkerPool` to reuse healthy warm `.unref()`ed workers across successful (`ok: true`) calls, while still terminating and replacing workers on `abort`, `timeout`, `error`, unexpected `exit`, or `{ ok: false }`. Added `close()` and preserved zero-copy `Float32Array` slice isolation.
- **`server/store/fixtures.ts`**: Added an in-process verified probe cache keyed by verified file SHA-256 and media limit parameters. Full `lstatSync` + SHA-256 tampering verification still executes on every call.
- **`tests/support/release.ts`**: Added `cachedSyntheticMp4()` under `os.tmpdir()/countershot-test-media-cache` keyed by SHA-256 of platform, `ffmpeg -version`, implementation hash, and parameters, verified with `.sha256` sidecars and bypassed when `COUNTERSHOT_NO_TEST_CACHE=1`. Routed `markers()` plus static synthetic clip builders in `tests/browser/request.spec.ts`, `tests/browser/owners.spec.ts`, `tests/contract/recordings.test.ts`, `tests/contract/wishes.test.ts`, and `tests/integration/search.test.ts` through it.
- **`playwright.config.ts` & `tests/browser/workspaces.spec.ts`**: Enabled `fullyParallel: true`, parameterized `workers` via `COUNTERSHOT_PLAYWRIGHT_WORKERS` (default `2` in CI, `min(6, floor(cpus/2))` locally), and reordered the 13 independent `test()` blocks inside `workspaces.spec.ts` longest-first (preserving exact block contents).
- **`scripts/benchmark.ts`**: Hardened `useOwnerProxy()` and `drainOwnerProxy()` against teardown `route.abort()` / `route.fulfill()` / `response.dispose()` races while keeping fresh requests blocked during disposal.
- **`tsconfig.server.json` & `tsconfig.web.json`**: Enabled `"incremental": true` with `tsBuildInfoFile` under `dist/` (`dist/.tsbuildinfo.server`, `dist/.tsbuildinfo.web`), keeping `scripts/` and `tests/` clean for `scripts/verify.ps1`'s strict allowlist.
- **`scripts/run-tests.ts`**: Added longest-first file ordering, measured suite concurrency (`integration=6`, `contract=8`, `unit=6`, overridable via `COUNTERSHOT_TEST_CONCURRENCY`), and automatic `COUNTERSHOT_FFMPEG_THREADS=1` for concurrent runs.
- **`scripts/affected.ts`**: Added dependency-aware impact analysis over staged, unstaged, deleted, renamed, and untracked git files using transitive reverse imports, asset references (`schema.sql`, `thresholds.json`, `opening.html`, `opening.css`), shared/core/UI rules, and safe auto-expansion for global config or unclassified files.
- **`scripts/test-runner.ts` & `package.json`**: Added `verify:quick`, `verify:affected`, `verify:browser`, `verify:full`, `verify:release`, and `test:profile` (keeping `verify` and all existing scripts intact). Implements SHA-256 build input caching (`dist/.build-cache/manifest.json`), ESLint caching (`dist/.eslintcache`), direct Node execution of `tsc`/`eslint`/`vite`/`playwright` binaries (avoiding Windows shell shims), lockfile-checked `npm ci` skipping, parallel build/lint/typecheck waves, balanced 2-group browser execution (`workspaces.spec.ts` at `workers=3` alongside the remaining 9 specs at `workers=3`, merged into `dist/browser-profile.json`), and concise bottleneck/failure/rerun reporting.
- **`scripts/verify.ps1`**: Replaced per-file `Get-FileHash`/`Copy-Item` with in-process .NET SHA-256 + `IO.File::Copy`, preserved branch/allowlist/symlink/manifest/env-sanitization/post-run-tamper checks, skipped redundant server `tsc`, set `COUNTERSHOT_FFMPEG_THREADS=1` and `COUNTERSHOT_NO_TEST_CACHE=1` for clean-room reproducibility, parallelized `build-*` + `typecheck-web` + `lint` and `unit` + `infrastructure`, and ran the balanced `3 + 3 = 6` browser regression merged into `browser.json`.
- **`.github/workflows/ci-cd.yml`**: Used `npm ci --prefer-offline --no-audit --no-fund`, replaced redundant `npm run typecheck` with `npx tsc -p tsconfig.web.json --noEmit` (since `npm run build` checks `tsconfig.server.json`), set `COUNTERSHOT_FFMPEG_THREADS=1`, and raised browser job concurrency from `--workers=1` to `--workers=2`.

## Before-and-After Performance

All times below are measured directly on this host after implementation (every passing run shows zero failures, zero retries, zero flaky tests, and zero skipped tests).

| Workflow / Stage | Target | Before | After | Reduction | Speedup |
| --- | ---: | ---: | ---: | ---: | ---: |
| `npm run verify:quick` (cold cache) | < 10s | — | **9.12s** | — | — |
| `npm run verify:quick` (warm cache) | < 10s | — | **2.30s** | — | — |
| `verify:affected` (`tests/unit/timing.test.ts`) | < 30s | — | **1.89s** | — | — |
| `verify:affected` (`tests/contract/http.test.ts`) | < 30s | — | **2.12s** | — | — |
| `build` (5 targets, cold parallel) | — | 7.87s | **1.69s** | 78.5% | 4.66x |
| `build:web*` (warm cache in `verify:full`) | — | 7.87s | **0.00s** | 100% | cached |
| `lint` (warm ESLint cache in `verify:full`) | — | 6.65s | **1.55s** (1.10s quick) | 76.7% | 4.29x |
| `unit` (60/60) | — | 10.25s | **1.31s** (1.62s release) | 87.2% | 7.82x |
| `contract` (64/64) | — | 21.46s | **14.72s** (22.16s release) | 31.4% | 1.46x |
| `integration` (98 → 100 tests) | — | 65.08s | **35.05s** (42.04s release) | 46.1% | 1.86x |
| `infrastructure` (18/18, overlapped with `unit`) | — | 5.03s | **5.05s** (3.73s release) | — | overlapped |
| `browser` (58 → 60 tests) | < 180s | 900.67s | **178.81s** (`verify:browser`: **177.65s**) | 80.1% | 5.04x |
| **`npm run verify:browser`** (incl. builds) | < 180s | 900.67s+ | **179.48s (2m 59.5s)** | 80.1% | 5.02x |
| **`npm run verify:full`** (302/302, cached) | < 300s | 1,022.6s | **239.17s (3m 59.2s)** | 76.6% | 4.28x |
| **`npm run verify:release`** (302/302, clean-room) | < 480s | 1,022.6s | **269.93s (4m 29.9s)** | 73.6% | 3.79x |

Latest clean-room record: `dist/verification/27b4ae75f2ec44b8865816c1da8fec1d/results.json` (`264.45s` between `started` and `ended`; `269.93s` end-to-end wall clock). Balanced browser group timings in release verification: `browser-workspaces` **178.1s** vs `browser-other` **183.1s** (5.0s skew).

### Concurrency Sweep & Stability

Measured on this host (10 cores / 16 logical CPUs, `COUNTERSHOT_FFMPEG_THREADS=1`, longest-first):

| Suite | Setting | Result | Notes |
| --- | --- | --- | --- |
| `contract` | `concurrency=5` | 18.45s | under-utilized |
| `contract` | `concurrency=6` | 17.31s | clean |
| `contract` | `concurrency=8` | **15.04s** | **chosen optimum** |
| `integration` | `concurrency=4` (baseline cache) | 50.86s | sequential tail |
| `integration` | `concurrency=5` | 42.24s | clean |
| `integration` | `concurrency=6` | **35.33s** | **chosen optimum** |
| `integration` | `concurrency=8` | 40.51s | L3 / `scrypt` contention |
| `integration` | `concurrency=10` | >90s (stalled) | severe CPU / Defender I-O convoy |
| `browser` | `workers=1` | 900.67s–1,032s | baseline serial (`T109` flaked at 48s) |
| `browser` | `workers=6` (single run) | 188.03s (60/60) | solitary `workspaces` tail |
| `browser` | `workers=6` (`3 + 3` balanced) | **177.65s–183.07s (60/60)** | **chosen optimum** |
| `browser` | `workers=8` | 163.15s (59/60) | `T109` timed out at 48s under contention |

Stress validation after the `drainOwnerProxy()` fix: `benchmark.spec.ts` and `owners.spec.ts` with `--repeat-each=3 --workers=6` passed **36/36 in 82.44s** (`T109 stalled media`: 21.5s–23.7s across all 6 runs; `revocation stop ms`: 43ms–98ms, well inside the 2,000ms lease guarantee).

## Cache Behavior and Invalidation

| Cache | Location | Key / Invalidation | Bypass |
| --- | --- | --- | --- |
| Build outputs | `dist/.build-cache/manifest.json` | SHA-256 of all target source/config/asset inputs + checks required output files exist | `COUNTERSHOT_NO_BUILD_CACHE=1` or `--no-cache` |
| TypeScript incremental | `dist/.tsbuildinfo.{server,web}` | Managed by `tsc --incremental` | Clean `dist/` (always clean in `verify:release`) |
| ESLint cache | `dist/.eslintcache` | Managed by ESLint content/mtime checks | `--no-cache` (never used in `verify:release`) |
| Synthetic test media | `%TEMP%/countershot-test-media-cache` (2.84 MiB, 32 files) | SHA-256 of platform, `ffmpeg -version`, `markers.toString()`, and params; `.sha256` sidecar verified on every hit; corrupt entries auto-rebuild | `COUNTERSHOT_NO_TEST_CACHE=1` (always set in `verify:release`) |
| Verified cleared fixture probes | In-process `Map` in `server/store/fixtures.ts` | Verified file SHA-256 + `MediaLimits` keys; full `lstatSync` + SHA-256 check still runs every call | Restart process |
| Dependency install skip | `node_modules/.package-lock.json` | Matches package keys and mtime >= `package-lock.json` | `npm run verify:release` always runs `npm ci` |

No credentials, private footage, or user data are ever cached.

Validation checks performed:
- **Tamper / invalidation**: Corrupting a cached synthetic entry caused automatic regeneration (`media cache hit + tamper invalidation OK`).
- **Regression detection**: Adding a temporary failing unit test (`tests/unit/_tmp_regression_probe.test.ts`) made `verify:affected` exit `1` in `1.75s` and report the exact failing case (temp file deleted immediately after).
- **Affected selection**: Doc-only edits selected 0 tests; `server/media/features.ts` expanded transitively; `server/store/schema.sql` expanded to all tests; `web/src/Keepsake.tsx` selected its 2 browser specs; `tsconfig.json` and unclassified files (`random-unknown.xyz`) expanded to `full`.

## Verification Commands

```powershell
npm run verify:quick      # Fast everyday check (2.3s warm / 9.1s cold)
npm run verify:affected   # Dependency-aware check over working-tree + untracked files
npm run verify:browser    # Balanced 2-group browser regression (~2m 59s, 60/60)
npm run verify:full       # Complete cached parallel local suite (~3m 59s, 302/302)
npm run verify:release    # Clean-room snapshot verification (~4m 30s, 302/302; alias: npm run verify)
npm run test:profile      # Print host info, cache size, slowest tests, and latest verification summary
```

Targeted overrides:
- `node dist/scripts/test-runner.js --mode affected --files path/to/file.ts`
- `node dist/scripts/affected.js --files path/to/file.ts`
- `COUNTERSHOT_PLAYWRIGHT_WORKERS=4` / `COUNTERSHOT_TEST_CONCURRENCY=4` / `COUNTERSHOT_NO_TEST_CACHE=1` / `COUNTERSHOT_NO_BUILD_CACHE=1`

## Remaining Limitations

- Individual browser journeys (`public members` ~69s, `Box selections` ~48–53s, `keepsake` ~44s, `signup` ~43–44s) are dominated by genuine end-to-end flows, multiple `scrypt` (`N=131072`) account creations, real FFmpeg encodes, and real playback/buffering deadlines (`T109` 2s revocation guarantee).
- On Windows hosts with active real-time antivirus (`MsMpEng.exe`), pushing concurrency past 6–8 can stall SQLite WAL file commits; keep `integration=6`, `contract=8`, and `browser=6` (`3+3`).
- `scripts/verify.ps1` intentionally excludes live providers, physical devices, held-out scoring, publication, and optional container checks (see `dist/verification/*/results.json`).

## Recommended Workflow for Future Agents

1. During tight iteration, run `npm run verify:quick` (and `node dist/scripts/test-runner.js --mode affected --files <edited-files>` when working inside a dirty tree).
2. Before handing off a focused change, run `npm run verify:affected`.
3. For browser/UI/playback/auth regressions, run `npm run verify:browser` (or `npx playwright test tests/browser/<spec>.spec.ts`).
4. Reserve `npm run verify:full` for cross-cutting changes and `npm run verify:release` (`npm run verify`) for release candidates, schema/config/dependency changes, or explicit requests.
5. Check `npm run test:profile` when diagnosing slow tests or verifying cache health.
