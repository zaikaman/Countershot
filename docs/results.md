# Countershot Results Ledger

All outcomes start as **unmeasured**. Record only verified commands, environments, exact outputs and redacted evidence. Never paste credentials, signed URLs, account IDs, raw filenames or unapproved participant details into this file. Distinguish **live**, **staged**, **simulated** and **unmeasured** results on every entry.

## Success Criteria Status

| Outcome | Target | Status | Evidence link / task |
| --- | --- | --- | --- |
| SC-001 | 3 independent pairs within 100 ms + 3 clear negatives refused (both start orders, one without clap) | **Unmeasured** | Pending `T025` |
| SC-002 | ≥ 18/20 correct held-out first choices; 0/20 false accepts | **Unmeasured** | Pending `T176` |
| SC-003 | Every accepted supported error < 100 ms; median, worst, nearest-date and simple baseline reported | **Unmeasured** | Pending `T176` |
| SC-004 | ≥ 95/100 sequential warm searches under 3000 ms (10 prepared clips, live Pinecone + rival check) | **Unmeasured** | Pending `T177` |
| SC-005 | Zero unauthorized media / outside frames; immediate denial; verified cleanup ≤ 15 min | **Unmeasured** | Pending `T105`, `T135`, `T170`, `T178` |
| SC-006 | One scheduled late review after wake; 0 duplicates; 0 closed-wish work | **Unmeasured** | Pending `T146`, `T151`–`T152` |
| SC-007 | Phone and laptop selection, trim, approval, sync playback, seek, switch, replay, keyboard | **Unmeasured** | Pending `T118`–`T119`, `T181` |
| SC-008 | ≥ 2 first-time viewers understand muted first 30 s (who filmed, why, consent, not generated) | **Unmeasured** | Pending `T190` |
| SC-009 | Two isolated opposite visitor runs; all 3 outcomes reproduced from guide | **Unmeasured** | Pending `T168`, `T186`–`T187` |
| SC-010 | ≥ 18/20 first-pass fused window hits @20 before expansion; sparse/dense/fused + outage separation | **Unmeasured** | Pending `T176`, `T206`, `T215` |
| SC-011 | 1 verified new Box file per format; 0 unauthorized/duplicate writes; no re-import; clean inspection | **Unmeasured** | Pending `T208`, `T214`, `T216` |
| SC-012 | Trace 1 scheduled discovery through real Box + Pinecone to verified save + 1 denial per service | **Unmeasured** | Pending `T148`, `T215`–`T216`, `T187`, `T191` |

## 1. Workstation checks

Entries record Phase 1 (`T001`, `T014`) and subsequent local tooling checks.

| Date (UTC) | Task | Revision | Environment | Command / check | Expected | Observed | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-27 | `T001` | `main` (`38849e7` + Phase 1) | Windows 11, PS 5.1 / 7.7.1 | Quickstart tool probes (`node`, `npm`, `node:sqlite`, `ffmpeg`, `ffprobe`, `flyctl`, browsers) | Versions & gaps recorded | Node `v24.11.1`, npm `11.6.2`, SQLite `3.50.4` (experimental warning), FFmpeg/FFprobe `8.0` w/ `libx264` & `aac`, `flyctl v0.4.40` (`< 0.5.34`), Chrome & Edge `159.0.0.0` | Pass (gap `BLK-001` logged) |
| 2026-12-27 | `T002` | `main` (`38849e7` + Phase 1) | Windows 11, Git | `git check-ignore -q --no-index` across 21 ignore sentinels & 5 allow sentinels | Private/build paths ignored; `.env.example` & `fixtures/cleared/*` allowed | All 21 ignored, all 5 allowed | Pass |
| 2026-12-27 | `T014` | `main` (`38849e7` + Phase 1) | Windows 11, Node `v24.11.1`, Chrome/Edge `159.0.0.0` | `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, Vite secret-env scan, Playwright codec & shell load, fail-closed runner checks | Clean build, 0 lint/type errors, 0 secret leaks, H.264/AAC supported, empty suites exit `1` | All passed; owner & sample shells loaded with `errorCount: 0`; Chrome & Edge report `mp4Both: "probably"` and `requestVideoFrameCallback: true`; `npm test`, `fixtures:prepare`, `verify`, `test:infra` all exited `1` clearly | Pass |

## 2. Synthetic cases

_No synthetic test suites run yet (begin at Phase 2 `T015`–`T017`)._

## 3. Independent recordings

_No independent recordings captured or measured yet (prerequisites tracked in `docs/recording-guide.md`; first proof gate is `T025`)._

## 4. Controlled faults

_No fault-injection runs yet._

## 5. Live infrastructure

_No live Fly Sprites 2, Box, Pinecone, Vercel or Heroku operations executed yet. Early preflight is `T025` (dry run and separately authorized live probe)._

## 6. User observations

_No phone/laptop usability or muted-viewer comprehension trials executed yet (`T118`, `T181`, `T187`, `T190`)._

## 7. Unresolved failures and blockers

| ID | Opened (UTC) | Scope | Description | Retry / resolution condition | Status |
| --- | --- | --- | --- | --- | --- |
| BLK-001 | 2026-12-27 | `T004`, `T025`, `T147` | Installed `flyctl` is `v0.4.40`, below the `0.5.34` minimum required for documented Sprites 2 connector/automation commands | Upgrade Fly CLI to `>= 0.5.34` and re-verify `flyctl version` | Open |
| BLK-002 | 2026-12-27 | `T005`, `T025`, `T063`, `T171` | Independent cleared phone recordings (proof, tuning, held-out and sample sets) are not yet captured or licensed | Capture disjoint takes and record permissions in private ledger outside Git | Open |
| BLK-003 | 2026-12-27 | `T004`, `T025`, `T147`, `T167` | Account ownership, capacity, budget limits and connector grants for Fly Sprites 2, Box, Pinecone, Vercel and Heroku are not yet verified | Complete operator inventory and authorize scoped `T025` preflight | Open |
