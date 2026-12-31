# Countershot Results Ledger

All outcomes start as **unmeasured**. Record only verified commands, environments, exact outputs and redacted evidence. Never paste credentials, signed URLs, account IDs, raw filenames or unapproved participant details into this file. Distinguish **live**, **staged**, **simulated** and **unmeasured** results on every entry.

## Latest private evidence

See the [combined run](release-audit.md#two-live-visitors-on-30-december) for the two live visitor sessions, actual Box and Pinecone intake, mandatory model decisions, timing, refusal, withdrawal and cleanup. The [release assessment](release-audit.md#functional-and-measured-gates) lists unverified checks. The [architecture](architecture.md) separates the verified installations. Newer local checks are in the [implementation ledger](implementation-checklist.md).

## Success Criteria Status

The table records historical builds. Older sample checks and the three-role Sprite trials do not certify the current visitor service or hosted account build. For newer private evidence, including the separate live planning and Box arrival runs, see the [December 29 and 30 records](implementation-checklist.md#december-29-hosted-account-and-connector-checks-utc). Public entry, current-build latency and independent held-out accuracy remain unverified.

| Outcome | Target | Status | Evidence link / task |
| --- | --- | --- | --- |
| SC-001 | 3 independent pairs within 100 ms + 3 clear negatives refused (both start orders, one without clap) | **Pass (AMI `CC BY 4.0`)** | Verified at `T025` (`0 ms` median/worst at 10 ms frame resolution on 3 dual-camera/dual-array-mic sessions; handheld phone check open for `T118`/`T181`) |
| SC-002 | ≥ 18/20 correct held-out first choices; 0/20 false accepts | **Unmeasured** | Pending `T176` |
| SC-003 | Every accepted supported error < 100 ms; median, worst, nearest-date and simple baseline reported | **Unmeasured** | Pending `T176` |
| SC-004 | ≥ 95/100 sequential warm searches under 3000 ms (10 prepared clips, live Pinecone + rival check) | **Unmeasured live** | [T177 runner and local checks](benchmark.md) |
| SC-005 | Zero unauthorized media / outside frames; immediate denial; verified cleanup ≤ 15 min | **Staged checks passed, simulated outage missed deadline as expected** | [T105](#t105-review-and-release), [T135](#t146-saved-search-recovery). Live checks pending `T170`, `T178` |
| SC-006 | One scheduled late review after wake; 0 duplicates; 0 closed-wish work | **Passed with assisted recovery** | [Live scheduled wake and repeat](#10-private-live-run-2026-12-29-utc) |
| SC-007 | Phone and laptop selection, trim, approval, sync playback, seek, switch, replay, keyboard | **Staged pass on laptop and emulated phone** | [T119](#t119-synchronized-playback) and [device checks](device-checks.md). Physical phone pending `T118`, `T181` |
| SC-008 | Captioned opening shows the recordings and sharing decision | **Reviewed** | [Creator feedback and second edit](device-checks.md#creator-feedback-and-second-edit). Audience test `T190` retired by request. |
| SC-009 | Two isolated opposite visitor runs and all 3 outcomes reproduced from guide | **Passed on the public sample** | [Two visitor profiles and independent AI repeat](#11-public-sample-verification) |
| SC-010 | ≥ 18/20 first-pass fused window hits @20 before expansion; sparse/dense/fused + outage separation | **Unmeasured on held-out data** | [T206 controlled checks](#t206-scoped-sound-search). Live and frozen evaluation pending `T215`, `T176` |
| SC-011 | 1 verified new Box file per format, 0 unauthorized or duplicate writes, no re-import, clean inspection | **Passed with synthetic media** | [Live Box verification](#10-private-live-run-2026-12-29-utc) |
| SC-012 | Trace 1 scheduled discovery through real Box + Pinecone to verified save + 1 denial per service | **Live chain verified** | [T148 and T215–T216](#10-private-live-run-2026-12-29-utc). Independent reproduction pending `T187`, `T191` |

## 1. Workstation checks

Entries record Phase 1 (`T001`, `T014`) and subsequent local tooling checks.

| Date (UTC) | Task | Revision | Environment | Command / check | Expected | Observed | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-27 | `T001` | `main` (`38849e7` + Phase 1) | Windows 11, PS 5.1 / 7.7.1 | Quickstart tool probes (`node`, `npm`, `node:sqlite`, `ffmpeg`, `ffprobe`, `flyctl`, browsers) | Versions & gaps recorded | Node `v24.11.1`, npm `11.6.2`, SQLite `3.50.4` (experimental warning), FFmpeg/FFprobe `8.0` w/ `libx264` & `aac`, `flyctl v0.4.40` (`< 0.5.34`), Chrome & Edge `159.0.0.0` | Pass (gap `BLK-001` logged) |
| 2026-12-27 | `T002` | `main` (`38849e7` + Phase 1) | Windows 11, Git | `git check-ignore -q --no-index` across 21 ignore sentinels & 5 allow sentinels | Private/build paths ignored; `.env.example` & `fixtures/cleared/*` allowed | All 21 ignored, all 5 allowed | Pass |
| 2026-12-27 | `T014` | `main` (`38849e7` + Phase 1) | Windows 11, Node `v24.11.1`, Chrome/Edge `159.0.0.0` | `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, Vite secret-env scan, Playwright codec & shell load, fail-closed runner checks | Clean build, 0 lint/type errors, 0 secret leaks, H.264/AAC supported, empty suites exit `1` | All passed; owner & sample shells loaded with `errorCount: 0`; Chrome & Edge report `mp4Both: "probably"` and `requestVideoFrameCallback: true`; `npm test`, `fixtures:prepare`, `verify`, `test:infra` all exited `1` clearly | Pass |
| 2026-12-27 | `T018` | `main` (`38849e7` + Phase 2) | Windows 11, Node `v24.11.1` | `npm run fixtures:prepare -- --root <temp>` + overwrite & repo-nested refusal probes | Creates `a,b,c,sample,private` + public-safe manifest; refuses overwrite & nested repo path | Created all 5 dirs + template; overwrite exit `1`; nested repo path exit `1` | Pass |
| 2026-12-27 | `T049` | `main` (`38849e7` + Phase 2) | Windows 11, Node `v24.11.1`, FFmpeg `8.0`, Pester `3.4.0`, Chrome `159` | `npm run build`, `npm run typecheck`, `npm run lint`, `npm run test:foundation`, `npm run test:infra`, `npm run test:browser`, `.\infra\preflight.ps1 -DryRun`, `.\infra\sprites.ps1 -DryRun` | All delivered local suites green, 0 lint/type errors, dry-run reports `connectorEvidence: false` and `flyCliVersionOk: false` | `test:foundation` 26/26 pass (9 suites), `test:infra` 8/8 pass, `test:browser` 2/2 pass (laptop + phone Chrome), `typecheck` 0 errors, `lint` 0 errors/warnings; `preflight.ps1 -DryRun` & `sprites.ps1 -DryRun` pass (note: `node --test` exit waited ~60s on Windows handle drain in `probe.test.js`; test runtime itself was 2.0s) | Pass (local only; `T025` real proof & live preflight pending) |
| 2026-12-27 | `T063` | `main` (`38849e7` + Phase 3) | Windows 11, Node `v24.11.1`, FFmpeg `8.0` | `npm run calibrate -- --manifest tuning.json` (6 disjoint AMI `CC BY 4.0` sessions `ES2005a`–`ES2010a`, 6 pos + 6 hard neg) | Frozen thresholds with `0` false accepts, `< 100 ms` error, both start orders | `spec-v3` + `cal-a4-s1500-r2` selected: **5/6** tuning positives matched, **0/6** false accepts, **10 ms** worst error; held-out 4-session check (`ES2002a`–`ES2004a`, `IS1000a`): 2/3 matched (`0 ms` & `5 ms` error), 1/3 safe abstain (`5 ms` off), **0/3** false accepts. Details in [docs/evaluation.md](evaluation.md) | Pass |
| 2026-12-27 | `T082` | `main` (`38849e7` + Phase 3) | Windows 11, Node `v24.11.1`, FFmpeg `8.0`, Pester `3.4.0`, Chrome `159` | `npm run build`, `npm run typecheck`, `npm run lint`, `npm run test:us1`, `npm run test:browser`, `npm run test:infra`, `roles.test.js` | All US1 + browser + infra suites pass, 0 lint/type errors, zero B media/candidate leaks to A, zero `S`/`durationA`/media/transcripts to C | `BUILD=0` (server + assets + web + web-sample), `TYPECHECK=0`, `LINT=0`, `test:us1` **9/9 pass** (7 suites, `3.0s`), `test:browser` **4/4 pass** (laptop + phone Chrome, `request.spec.ts` + `session.spec.ts`, `12.9s`), `test:infra` **8/8 pass**, `roles.test.js` **2/2 pass** (updated `/api/wishes` unauth `401`, `/api/reviews` on A `404`, unmounted route `404`) | Pass (US1 discovery & refusal; release disabled until Phase 4) |
| 2026-12-28 | `T062` | `main` (`38849e7` + Phase 3) | Windows 11, Node `v24.11.1`, Chrome `159` | `npm run build`, `npm run typecheck`, `npm run lint`, `npm run test:us1`, `npm run test:browser` | Bounded `AnalysisWorkerPool` wired into extraction (A/B) & comparison (C); parity, backpressure, cancellation, timeout, crash/restart & HTTP responsiveness verified | Verified after `ArrayBuffer` narrowing fix (`BUILD=0`, `TYPECHECK=0`, `LINT=0`, `test:us1` **11/11 pass**, `test:browser` **4/4 pass**; worker tests run in `797 ms`) | Pass |

### Phase 6 and Phase 1–5 regression checks on 2026-12-28 UTC

**Staged locally** on Windows with Node 24.11.1 and Chrome, `main` at `62b512f` plus Phase 6 changes. Expected a clean build, no lint or type errors, and all local suites passing.

- `npm run build`, `npm run lint` and `npm run typecheck` exited 0. `npm test` passed 28/28, `npm run test:contract` 36/36, `npm run test:integration` 41/41 and `npm run test:infra` 8/8. The overlapping `npm run test:us4` selection passed 30/30.
- `npm run test:browser` passed 18/18 in 3.3 minutes with retries disabled. Playwright used laptop Chrome at 1280 × 800 and touch emulation at 390 × 844. Each layout covered sign-in, pairing, upload, immediate search, private review, trimming, approval, synchronized playback, seek, replay, angle switching, offline denial, revocation and logout.
- The saved-search flow exercised both exits after a miss, the same deadline displayed at 16:45 in New York and 13:45 in Los Angeles, a manual check, pause and account recovery, cancellation, then a separate scheduled match with both profiles closed. Jo shared a six-second cut after private preview. Alex played it and lost access on revocation. After the final storage and startup fixes, `npm run test:browser -- follow-up.spec.ts` passed 4/4 in 49.8 seconds. See [controlled faults](#t146-saved-search-recovery).
- **Unmeasured here** are physical phone behavior, independent held-out recordings, hosted scheduling and live provider access for this implementation. The account inventory was completed later in section 9. The physical phone check remains open at T118.

### Phase 1–5 regression audit on 2026-12-28 UTC

**Staged pass.** Tested `main` at `80c7118` plus audit fixes on the [Windows workstation](device-checks.md). `npm run build`, `npm run typecheck`, `npm run lint` and `git diff --check` exited 0. `npm test` passed 28/28, `npm run test:contract` 19/19, `npm run test:integration` 28/28 and `npm run test:infra` 8/8 offline. `npm run test:browser -- --reporter=list` passed 14/14 for each of `COUNTERSHOT_BROWSER_CHANNEL=chrome` and `msedge`, covering laptop and emulated touch profiles. Active revocation took 1,030–1,113 ms, buffered revocation 46–134 ms, simulated offline removal 4–13 ms and missing renewal removal 973–1,081 ms.

- **T039 and T109.** An automatic playback renewal initially moved both session activity timestamps forward by one second. With the fix, the simulated clock advances without moving the idle deadline. An explicit seek extends it. At idle expiry, renewal and media HEAD return 401 and the browser removes both videos and returns to sign-in.
- **T057 and T073.** A blank caption start was accepted as zero. The form now requires both times and retains millisecond precision. Two tabs edited one track. The stale editor had to reload the latest captions, kept its draft and saved 5.125–7.125 s alongside the first edit.
- **T078 and T109.** Returning from an older approval initially left the second recording selected. The browser tests now verify return to the approved original at 4.1 s. In a separate native Chrome check, moving to 2.1 s of the shared clip returned to 6.1 s on the original. Reopening preserved both 2.1 s and mute.

Live account and budget checks, the remaining footage and physical handset testing are outside these local results. See section 9 for the subsequent T004 inventory. T005 is complete with the accepted online pack. T118 remains open.

### Phase 1–3 local recheck on 2026-12-28 UTC

Tested `main` at `aee8f02` plus working tree changes on Windows 11 with Node `v24.11.1`, npm `11.6.2` and FFmpeg `8.0`.

- **Local build** passed in a separate directory with `npm ci --prefer-offline --no-audit --no-fund`, `npm run build`, `npm run typecheck` and `npm run lint`. Both owner and sample bundles built. The workspace build also passed.
- **Local tests** passed with `npm run test:foundation` (30/30), `npm run test:us1` (13/13) and `npm run test:infra` (8/8 offline Pester checks). The same 43 Node tests also passed by suite with `npm test` (20), `npm run test:contract` (10) and `npm run test:integration` (13).
- **Browser checks** passed with `npm run test:browser` in Chrome (4/4) and with `COUNTERSHOT_BROWSER_CHANNEL=msedge` in Edge (4/4). Tested laptop and emulated phone layouts, separate profiles, keyboard interaction, Unicode upload labels, captions, selected playback time, private inspection, withdrawal during preview and sign-out retry.
- **Setup and dry runs** passed with `npm run fixtures:prepare -- --root <temp>/data --manifest-out <temp>/cleared.json` then two runs of `npm run bootstrap -- --root <temp>/data --include-matcher`. The first created the stores and the second preserved them. Both `infra/preflight.ps1 -DryRun` and `infra/sprites.ps1 -DryRun` passed with Fly CLI `0.5.42`. No live connector or deployment checks were performed during this recheck.

### Phase 1–4 follow-up on 2026-12-28 UTC

**Staged and simulated locally** on `main` at `da03138` plus working changes. The environment and suite commands match [T105](#t105-review-and-release). Both `infra/preflight.ps1 -DryRun` and `infra/sprites.ps1 -DryRun` succeeded. No changes were made to live services.

- **T051** reproduced a sign-out during a streaming upload. Before the fix the server returned 201 and registered the file. It now rechecks the session inside the transaction and returns 401. The test found zero files and zero recording versions after rejection.
- **T085 and T088** reproduced cumulative rounding at 30000/1001 fps. A label-only revision changed the end from 9.964 to 9.924 seconds. Rebuilding the preview now preserves [4.004, 9.964) seconds and the same media digest. Acknowledgment still resets. Browser tests check the displayed times, 5.96-second action, disabled confirmation and removal of the player on sign-out.
- **T084 and T086** reproduced an older start overtaking a newer one. The newer play had returned 404 on its next HEAD. With per-session start ordering it now returns 200 and renews. The older action is rejected. Both sides discard the ordering records on closure.
- **T044, T057 and T088** now use the configured dimensions and touch settings for both owner contexts. T088 delays the grant response for 1.75 seconds, beyond the old polling interval, and withholds the first playback authorization for four seconds. The owner can still find the revoke button. The first playback attempt times out with no attached media, and a new start succeeds. Grant listing no longer waits for a failed peer delivery.
- The account and budget inventory is recorded in section 9. The physical phone check remains open under T118.

### Redacted US1 Wire-Inspection Trace (`T082`)

- **`A → C` (`PUT /queries/:alias`)**: Strict `assertExactKeys` allowlist accepts only `pairAlias`, `pairRevision`, `wishAlias`, `wishRevision`, `saved`, `attempt`, `lengthMs`, `instantMs`, `extractorVersion`, `expiry`, and `landmarks` (`{hash, tMs}` clipped to `[0, lengthMs)`). Verified `400` rejection on forbidden `startMs` (`S`) or out-of-window `tMs`. Response returns `{ acknowledged: true, queryAlias, attempt }` only (no landmarks echoed).
- **`B → C` (`POST /compare`)**: Accepts only `b` bearer secret (`403` for `a`), bounded candidate batches (`MAX_LANDMARKS: 4096`), transient in-memory scoring only.
- **`A → B` (`POST /requests`) & reply**: Sends `lengthMs` and request-relative `instantMs` only (zero `S`/`durationA`/A media/A captions). Reply returns coarse `{ state, reasonCode? }` only (zero `candidateId`, `shiftMs`, `durationB`, perspective label or thumbnails).
- **`A` owner (`GET /api/wishes/:id`)**: Strict safe allowlist omits `candidateId`, `candidates`, `candidateCount`, `thumbnail`, `rejectionReason`, `shiftMs` and `durationB`. `GET /api/reviews` on A returns `404`.
- **Withdrawal & closure**: `DELETE /api/pairs/:pair` (`If-Match`) and `DELETE /api/wishes/:id` purge local/matcher features (`local_queries` + `matcher_queries`), cancel scoped jobs, expire pending reviews on B and enqueue durable cleanup obligations (`server/store/cleanup.ts`).

## 2. Synthetic cases

### T119 synchronized playback

**Staged pass, 2026-12-28 UTC.** Tested `main` at `4c19b08` with the Phase 5 working tree on Windows 11 Pro build 26300, Node 24.11.1, npm 11.6.2 and FFmpeg 8.0. The [device log](device-checks.md) records exact versions, viewport sizes, media orientation and steps. SC-007 actions passed on laptop and emulated touch profiles. Physical handset behavior remains unmeasured.

| Command or check | Expected | Observed |
| --- | --- | --- |
| `npm run build`, `npm run typecheck`, `npm run lint` | Both web builds, server and test runner compile cleanly | All exited 0. Repeated typecheck, lint and `npm run build:web` after tightening evidence panel spacing |
| `npm test`, `npm run test:contract`, `npm run test:integration`, `npm run test:infra` | Existing and new local checks pass | 28/28 unit, 18/18 contract, 28/28 integration and 8/8 offline Pester |
| `npm run test:foundation`, `npm run test:us1`, `npm run test:us2`, `npm run test:us3` | Earlier phases and synchronized playback pass together | 30/30, 14/14, 20/20 and 10/10. These suites overlap the checks above |
| `npm run test:browser -- --output=test-results/<channel> --reporter=list` with `COUNTERSHOT_BROWSER_CHANNEL` set to `chrome` and `msedge` | Both profiles complete sign-in, consent, request, review, approval, refusal, playback and revocation | Chrome 12/12 and Edge 12/12, 2.3 min each. After the spacing fix, `npm run test:browser -- owners.spec.ts --reporter=list` passed 4/4 per browser, including full visibility of the focused Close button at 320 px |

**Generated approved fixture.** The selected 7 s was retained after trimming to [4, 10) s. Every run opened paused at 7,000 / 3,000 ms, sought to 4,100 / 100 ms while paused and held the final in-range frame at 9,999 / 5,999 ms. Opening at the exclusive end started at shared 0. The last frame remained inside the blue test interval. Replay started over. Alex · Front and Jo · Side stayed labelled with full images and a single soundtrack. No echo was audible during native Chrome playback. The front cue at [3.5, 7.5) s clipped to [0, 3.5) shared seconds. It appeared at 0 and 3, including muted Jo-only playback, and disappeared after 3.5. Captions could be switched off and on.

The full runs sampled Alex’s source clock and Jo’s zero-based cut in milliseconds. Signed difference equals Alex minus 4,000 minus Jo. All sampled absolute differences were within 80 ms. These are point samples.

| Browser and profile | Playing A / B | Difference | Paused seek difference | After seek and angle switch A / B | Difference |
| --- | --- | ---: | ---: | --- | ---: |
| Chrome laptop | 7847 / 3839 | +8 | 0 | 4940 / 961 | −21 |
| Chrome emulated phone | 7848 / 3840 | +8 | 0 | 4951 / 965 | −14 |
| Edge laptop | 7845 / 3842 | +3 | 0 | 4957 / 970 | −13 |
| Edge emulated phone | 7811 / 3805 | +6 | 0 | 4960 / 991 | −31 |

**Staged denial and simulated connection faults.** Measured elapsed milliseconds to removal of Jo’s source, including UI polling. Revocation measurements start just before Jo activates Revoke. The offline timer starts at the browser network change. The missing-renewal timer starts when the unanswered renewal goes out, about one second into the previous authorization. All observed removals were below 2,000 ms.

| Browser and profile | Active revoke | Buffered pause, revoke and replay attempt | Offline | Missing renewal |
| --- | ---: | ---: | ---: | ---: |
| Chrome laptop | 1103 | 90 | 10 | 982 |
| Chrome emulated phone | 1032 | 41 | 8 | 1067 |
| Edge laptop | 1000 | 100 | 9 | 989 |
| Edge emulated phone | 1101 | 48 | 13 | 1078 |

With over 5.95 s of the 6 s cut buffered, seek and replay issued permission checks without another media GET. The test delayed status polling and revoked in Jo’s profile. Alex lost the shared source and replay control and retained the original recording. Simulated page suspension cleared the source and restoration required a new check. A revoked view stayed unavailable on return. Fake-clock checks enforced expiry 2,000 ms from request start, ignored stale replies and exercised drift recovery only after three consecutive samples over 80 ms, limited to two corrections in five seconds.

### T105 review and release

**Staged locally on 2026-12-28 UTC** on `main` at `da03138` plus Phase 4 working changes. Windows 11, PowerShell 7, Node `24.11.1`, npm `11.6.2`, FFmpeg and ffprobe `8.0`. The tests ran local A, B and C listeners with separate owner sessions and generated recordings. Temporary storage was on the system volume. No production data or live connectors were involved.

| Check | Expected | Observed |
| --- | --- | --- |
| `npm run build`, `npm run typecheck`, `npm run lint` | Build both bundles and server with no errors | All exited 0 |
| `npm test`, `npm run test:contract`, `npm run test:integration` | All cases pass | 20/20 unit, 16/16 contract, 28/28 integration |
| `npm run test:foundation`, `npm run test:us1`, `npm run test:us2`, `npm run test:infra` | Earlier phases work with US2 | 30/30 foundation, 14/14 US1, 20/20 US2, 8/8 offline Pester checks. The Node groups overlap the preceding row. |
| `npm run test:browser` | Two owners can complete the workflow using the UI | Chrome 8/8 and Edge 8/8 with `COUNTERSHOT_BROWSER_CHANNEL=msedge`. All four scenarios exercised 1280×800 and emulated touch at 390×844. |
| T085 independent decode of Alex's response | Only the six seconds Jo approved | 67,845 bytes, preview and received SHA-256 both `bf27deb4000cd0314c6ff4046f1b29a03f3f70a125443f184eae20015c2f3e64` |

**Staged media inspection.** The source had variable frame timing, rotation, a delayed audio track, a long keyframe interval, extra sound, captions, tags and a chapter. The eight-second proposal covered [3, 11) seconds. Jo chose [4, 10). The test fed the HTTP body directly to separate ffprobe and FFmpeg processes. The file contained one 120×160 H.264 track and one 48 kHz AAC track, duration 6.000 seconds. All 150 frames were blue. Zero white outside frames appeared. Both 100 ms edge windows stayed below 500 in absolute signed 16-bit amplitude, with no outside tone or spoken marker detected. The decoded stream had 288,768 mono samples including 768 AAC padding samples. No source title, location, filename, rotation tag, extra track, subtitle or chapter appeared. An off-frame selection of [4001, 9999) ms produced a fresh unacknowledged [4040, 9960) ms preview. An empty or uncertain interval yielded no playable preview.

**Staged UI.** T088 signed in both owners, paired, opted in, uploaded, searched and opened Jo's private proposal. Changing the label cleared both confirmations. Sharing required a complete preview with sound, acknowledgment and visual confirmation. After the test discarded a successful approval reply, the share appeared and survived reload. Alex received a 206 response and renewed playback. Revocation removed the player and play action. Decline closed another request. A private dismissal offered a different eligible angle without sending the reason to Alex. A separate interactive browser walkthrough also exercised trimming, playback, reload and revocation. The subsequent [T119 run](#t119-synchronized-playback) covers synchronized playback and buffered replay. The physical phone check remains open.

- **Phase 2 foundation (`T015`–`T017`, `T026`–`T030`, `T037`, `T044`, `T045`)**: **26/26 Node foundation tests**, **8/8 Pester offline infra tests**, and **2/2 Playwright Chrome session tests** passed on `2026-12-27 UTC` (Windows 11, Node `v24.11.1`, FFmpeg `8.0`). Covered synthetic negative/zero/positive lags, worked media-contract oracle, FFmpeg-muxed Display Matrix `rotation=90` MP4, corrupt/deceptive/missing-audio/exact-30 MiB/quiet/chunked-PCM checks, cancellation/timeout/stderr/memory process limits, baseline correlation & date baseline, truth stripping, role config validation & secret redaction, 4-store SQLite migrations & atomic outbox/receipt/gap/closure semantics, job 1m→5m backoff & cleanup persistence, session rotation/CSRF/origin/rate-limit/peer-listener isolation, and bootstrap/rotation. Note: synthetic fixtures do **not** satisfy `SC-001` or replace a real phone export check.

## 3. Independent recordings

### T119 independent camera playback

**Staged pass, 2026-12-28 UTC.** Same working tree and workstation as [T119](#t119-synchronized-playback), Chrome at 1366 × 768. Reused the T025 [AMI Meeting Corpus](https://groups.inf.ed.ac.uk/ami/corpus/) ES2003a pair (CC BY 4.0, two fixed cameras and separate microphones, 30 s, 352 × 288, 25 fps). This is a regression case, outside held-out scoring.

In separate signed-in profiles, opt in and upload the two recordings. Request 11–19 s around 15 s. This returned `needs_input`. A new request at 6–14 s around 10 s reached private review. Trim Jo to 10.2–16.2 s, play the preview, confirm both checks and share. The measured offset was +3,195 ms against a known +3,200 ms. The approved interval on Alex was [7,005, 13,005) ms.

| Action | Alex ms | Jo cut ms | Alex − 7,005 − Jo ms |
| --- | ---: | ---: | ---: |
| Open both sides | 10000 | 2995 | 0 |
| Play | 10590 | 3603 | −18 |
| Pause and seek Home | 7005 | 0 | 0 |
| Play with Jo visible | 7892 | 907 | −20 |
| Return to Both and finish | 13004 | 5999 | 0 |
| Replay | 7166 | 175 | −14 |

Jo was muted in every sample. Revocation removed the paired player within the two-second test limit.

**Local recheck on 2026-12-28 UTC** used the same fixed-camera AMI proof set described below. The timing baseline (`npm run proof -- --manifest <private-proof-manifest>`) returned `passed: true`, 3/3 within 100 ms and 3/3 negatives refused. Median and worst errors were both 0 ms at 10 ms resolution.

A separate local HTTP run used a fresh three-role test cluster per case. B then A signed in and consented. A uploaded the source, B uploaded all candidate clips, A submitted the selected interval and B fetched the review queue. Only the local evaluation harness used the answer key. The frozen Phase 3 matcher proposed the correct recording in 2/3 positive cases with absolute errors of 5 ms and 0 ms. It returned `needs_input` for the ambiguous positive and all three negatives. No negative produced a review. This six-case check does not measure the larger held-out evaluation in `T176`.

- **`T025` / `SC-001` real acoustic proof (`2026-12-27 UTC`, `PROOF_EXIT=0`, `passed: true`)**:
  - **Source**: **AMI Meeting Corpus** (`CC BY 4.0`, `https://groups.inf.ed.ac.uk/ami/corpus/`) — **fixed conference-room** dual cameras (`Corner.avi` vs `Closeup1.avi`) and **separate physical far-field microphone arrays** (`Array1-01.wav` vs `Array2-01.wav`), muxed to 30 s H.264/AAC MP4s under `%LOCALAPPDATA%\Countershot\inputs\proof-clips\` (outside Git). Attribution ledger stored privately outside Git.
  - **Caveat**: These are fixed conference-room cameras/array mics, **not** handheld consumer phones; a handheld portrait phone check remains open for `T118`/`T181`.
  - **Command**: `npm run proof -- --manifest "$env:COUNTERSHOT_TEST_MANIFEST"` (with misleading `recordedAt` dates; no claps; truth stripped via `stripTruthForSearch`).
  - **Positives (`3/3` matched within `< 100 ms`, `medianAbsErrorMs: 0`, `worstAbsErrorMs: 0` at 10 ms envelope frame resolution; `dualViewCheck: "ok"` on all 3; `nearestDate` failed `3/3`)**:
    - `ami-es2002a-pos-a-first` (`a_first`, clap-free): expected `-3500 ms`, measured **`-3500 ms`** (`error: 0 ms`, runner-up `is1000a-a`, nearest-date wrongly picked `es2003a-b`)
    - `ami-es2003a-pos-b-first` (`b_first`, clap-free): expected `+3200 ms`, measured **`+3200 ms`** (`error: 0 ms`, runner-up `es2004a-b`, nearest-date wrongly picked `es2002a-b`)
    - `ami-es2004a-pos-a-first` (`a_first`, clap-free): expected `-2700 ms`, measured **`-2700 ms`** (`error: 0 ms`, runner-up `es2002a-b`, nearest-date wrongly picked `es2002a-b`)
  - **Negatives (`3/3` refused)**:
    - `ami-neg-wrong-meeting`: `ambiguous` (refused; nearest-date wrongly picked `es2003a-b`)
    - `ami-neg-same-meeting-no-overlap` (same meeting/room/voices, 4.5 min apart): `abstained` (correlation `0.42 < 0.45`)
    - `ami-neg-unrelated-site` (`IS1000a` Idiap vs Edinburgh): `abstained` (correlation `0.26 < 0.45`)
- **2026-12-29 update** — The sample is packaged and the separate reserve is collected and unscored. T005 is complete with the owner-approved online pack. T118 still needs a physical phone. The public sample later received [approval](release.md).

## 4. Controlled faults

### T214 keeping an approved moment

**Staged on 2026-12-28 UTC.** Windows, Node 24.11.1, FFmpeg and FFprobe 8.0, SQLite and three local services on `main` at `5deed3c` plus the Phase 6A and 6B changes. Box and Pinecone were gateway doubles. These results cover application behavior. The live connector sequence, actual provider permissions and persistence in Jo’s account remain open at `T215` and `T216`.

**Fixture and inspection.** The local generator in `tests/support/release.ts` created two 12-second recordings with different camera colors and sound levels. White frames and a high tone marked the excluded regions. The Windows offline voice added the word “outside”. Inputs included a variable frame rate, 90-degree rotation, a 120 ms audio delay, chapters and private metadata. Jo approved [4, 10) seconds. The integration suite ran separate FFprobe and FFmpeg processes on the bytes recovered from the multipart files.

| Output | Bytes | Decoded result |
| --- | ---: | --- |
| Jo’s clip | 66,652 | Identical to the approved cut. All 150 frames showed Jo’s cyan picture. |
| Both sides | 69,846 | Identical at Alex’s preview, Jo’s preview and the destination. All 150 frames showed blue on the left and cyan on the right. Sound energy matched Alex’s louder input. |

Both files presented six seconds at 25 fps with one H.264 stream and one AAC stream. Each decoded to 288,768 mono samples at 48 kHz, including 768 samples of codec padding. The first and last 4,800 samples stayed below the marker threshold. No outside picture, audible marker, extra track, chapter, location or private title appeared. The independent check converts to RGB before reducing the image to two pixels so the decoder keeps each side’s color separate.

**Authority and recovery.** Ordinary playback created no save. A lease or a partial read alone could not authorize delivery. Refusal by either owner preserved playback. The wrong actor, wrong purpose, expired or stale terms, modified preview, changed original, changed folder, missing privacy fields, shared ancestor and revoked release all blocked saving. A lost transfer acknowledgment resolved through the existing receipt after one stream. Duplicate confirmation produced one upload. A simulated timeout after commit survived restart and verified by read-back without a second POST. Name conflict and corrupted read-back stayed unresolved. The gateway double rejected any sharing, overwrite or deletion operation. A reserved name copied to input produced zero downloads and zero observations.

Cancellation during inspection initially exposed a race between the issuing service and the receiver’s cleanup. Each transfer controller now belongs to its local store. Tests wait for the inspector to release the file and check both the deletion records and actual paths. All tested temporary copies disappeared within the 15-minute deadline on the controlled clock. Revoking playback and withdrawing consent left the verified output in simulated Box.

**Browser checks.** Playwright ran 20 passing Chrome scenarios across 1280 × 800 and an emulated 390 × 844 touch phone. Separate runs on both layouts took a single wish through consent, initial miss, scheduled discovery with both browsers closed, release, both film approvals, one verified upload, playback, revocation and withdrawal. The final keepsake reruns covered missing and shared destinations, keyboard and touch controls, reduced motion, focus restoration, refusal followed by ordinary playback, both formats and read-only recovery from Checking Box. The built public shell contained no save controls or save client URL. The [hosted run](#11-public-sample-verification) is separate from these controlled tests. A physical phone remains outstanding.

**Local commands.** Build, lint and type checking passed. The unit, contract, integration and infrastructure suites passed 30, 47, 56 and 8 tests respectively. The nine tests in `npm run test:us7` overlap those counts. The live setup requires B's `COUNTERSHOT_BOX_OUTPUT_FOLDER` ID and `COUNTERSHOT_BOX_OUTPUT_ALIAS` in addition to its existing input folder and gateway configuration. The combined film uses two aspect-preserving 480 × 480 panels and a maximum duration of 30 seconds.

### T206 scoped sound search

**Verification.** Build, lint and type checking passed. The local suites passed 30 unit, 40 contract, 52 integration and 8 infrastructure tests. The contract checks included a stronger exact match in a different scope. That document never appeared in the results. The overlapping foundation and story suites passed as well.

Chrome passed all 18 scenarios on a single build, nine on a laptop viewport and nine on an emulated touch phone. The runs covered sign-in, consent, upload, immediate and saved searches, a later match with the browsers closed, private review, trim, approval, synchronized playback, loss of provider access, keyboard recovery, revocation, withdrawal and cleanup. One earlier laptop run failed the fractional-rate preview during a concurrent worker rebuild. Four isolated repeats and both final browser runs passed.

**Staged locally on 2026-12-28 UTC** using Windows, Node 24.11.1, npm 11.6.2, FFmpeg, SQLite and three local services on `main` at `5deed3c` plus Phase 6A changes. The tests used synthetic media, simulated Box and Pinecone gateways and a simulated model. No hosted operation or provider charge was required.

| Check | Observed result |
| --- | --- |
| Consent and isolation | Neither unchecked form made a Pinecone request. The previous disclosure retired the pairing. Switching a provider generation to fixture mode paused processing. A visitor credential and A's credential could not retrieve a query on B's listener at C. A received 404 for Jo’s preparation status. |
| Projection | The 13-second case produced starts at 0, 4 and 5 seconds. A partner peak at the exclusive end contributed nothing. Sparse collisions, both unit norms, short and silent inputs, and parity with C passed. Projection `spec-v3-pair20-h16x8-8000x4000-v1` retains the calibrated timing thresholds. |
| Gateway | Verified the pinned `2026-10` header, approved destination, schema, scope and feature filters, sparse and dense requests and equal-weight fusion. The request contained no media, question, Box reference, time coordinate or provider credential. A forced foreign hit blocked the search. |
| Completeness | A partial upsert retried only the missing document. A stale search and a missing second inventory page stayed incomplete. Once visibility recovered the same IDs produced one review without repeating the complete write. An unchanged scan made no extra upsert. Replacement retired the old IDs. |
| Rival check | The first 20 results omitted a supported winner. The worker expanded once to 80 on the same attempt. Continued omission blocked review. A returned winner could proceed only after all timing checks. Two recordings with the same marker produced four windows. A hidden rival forced a tie and zero proposals. A missing timing page blocked ranking, and a dismissed rival stayed excluded. |
| Retirement | Withdrew while the gateway held a write. No review appeared. Deletion remained overdue at 901 seconds during a simulated outage. Restoring access cleared the scoped documents and retained the breach record. Verification covers reachable documents. Backup retention remains unknown. |

**Evaluation boundary.** B stores initial ranks before expansion and rejects edits to attempt rows. The local `retrieval_evaluation` view joins returned IDs to their version and bounds for scoring. No Alex lookup vector is stored there. Search visibility checks use [Pinecone's write and query sequence headers](https://docs.pinecone.io/guides/data/check-data-freshness). The hosted gateway must still demonstrate header forwarding, inventory response shape, schema, limits and deletion at `T215`. The [rank fusion](https://docs.pinecone.io/guides/search/reciprocal-rank-fusion) tests exercise the protocol and safety checks. Held-out recall, ranking quality, cost and latency remain unmeasured.

### T146 saved search recovery

**Staged locally on 2026-12-28 UTC** on Windows, Node 24.11.1, `main` at `62b512f` plus Phase 6 changes. These runs used three local services, SQLite, FFmpeg, synthetic media, a simulated Box gateway and a simulated optional model. The scheduled trigger was invoked locally with both browser profiles closed. No live connector traffic, hosted wake or paid request was part of this proof.

| Controlled test | Observed result |
| --- | --- |
| Enrollment | Dropped all four replies after commit. Each peer retained two receipts and the same wish reached waiting. Blocking activation exhausted two retries, rolled both peers back and restored the unsaved miss. A fresh save succeeded at revision 3. |
| Worker termination | Stopped child workers after listing, at 512 bytes, after download before indexing, after indexing and after review commit before acknowledgment. Simulated lease expiry in SQLite. Each interrupted lease remained at attempt 0 with two retries available. A concurrent manual check joined the scheduled work. Maintenance preserved the active partial file and cleared it after lease expiry. |
| Recovery | Two transfer starts included one interrupted transfer and one complete download. One event was pending before recovery. Maintenance and another scan restored the original wish ID with one scheduled history entry, one search effect and one review. No outstanding marker, unresolved observation or duplicate download remained. |
| Pagination and access | A missing page kept its marker and pending observation. A 120-second throttle prevented download at 61 seconds and allowed one at 121. A metadata outage remained incomplete, then paused after two retries. A different account could not resume. Restoring the original identity and scope resumed the same check. Low working space stopped the import before downloading. |
| Replacements and withdrawal | The move and replacement run observed v1 and v3 only. The old proposal became unavailable on moving the file. The test counted one HTTP comparison at C for v1 and two total after v3, then zero retained matcher queries after withdrawal. Replacing a version during transfer sent no comparison. Replacing it during comparison discarded the result before review. |
| Closure and replay | Cancellation during the first comparison produced zero reviews and zero retained matcher queries. A stale check returned HTTP 409 with the comparison count still one. Expiry, withdrawal and decline prevented later proposals. Dismissing the wrong moment allowed a different eligible version. |
| Optional model | Timeouts, dropped replies and an interrupted reservation left billing unresolved while local checks continued. An operator evidence digest resolved the charge without replay. The browser run counted one simulated request through reconnect, review and withdrawal, and zero for the unchecked choice. |

**Defects reproduced and fixed.** A stopped transfer left a partial file until another scan, and expired queries survived matcher startup until maintenance. Both regression assertions failed before correction and passed afterward. A direct CLI check also confirmed that C reports maintenance results and rejects `scan`.

**Operator commands after building.** Run `node dist/server/worker.js maintain` under each private role and `node dist/server/worker.js scan` under B. For an ambiguous charge, `node dist/scripts/reconcile-model.js` on A lists unresolved decision IDs. After checking provider records, run `node dist/scripts/reconcile-model.js <id> charged <local-evidence-file>` or use `not_charged`. Reconciliation stores the evidence digest and leaves the original decision locked.

### T105 permission and deletion checks

**Simulated locally on 2026-12-28 UTC** using the staged build above and `npm run test:us2`.

- **Authorization.** Before approval, after revocation and for an invalid owner, recipient, purpose, version, play session, sequence or deadline, the denial cases returned zero media bytes and no media headers. A denied HEAD reported zero length. Failed peer verification blocked access. A second approved read produced the same digest without another durable MP4 on A. Under artificial backpressure the first 512 authorized bytes arrived before revocation. The next read failed, no completed delivery was recorded and a new request was denied.
- **Deletion.** Replacement, dismissal, decline, expiration, withdrawal and cancellation removed their cuts. Failure and orphan recovery produced two verified removal receipts. Expiring one of two grants preserved the other cut. After withdrawal, A and C had zero scoped query rows, B had zero review revision and feature rows, both owners had zero unverified obligations and original hashes were unchanged.
- **Outage.** The test revoked a real staged grant before notifying A or removing the file. A read and replay were denied while the cut still existed. A reopened database retained the cleanup obligation. A failing executor left it pending at minutes 0 and 5, overdue at 15 and 16. The fifth attempt removed the file, verified absence and retained the breach record. This proves recovery and records a missed deadline. Scheduled execution remains unmeasured until T152.
- **Failures found during implementation.** An outbox sequence collision caused HTTP 500 on approval and cancellation. A dropped ready event followed by cancellation could strand a later wish in review. The fixes preserve pair-level sequencing, replace pending releases with content-free closures and keep unrelated gaps recoverable. Both regression paths passed. Early runs also encountered temporary storage delays and a stalled playback check. The repeated browser runs used local system temporary storage with unchanged application timeouts. Four interrupted setup runs left disposable fixture directories outside the checkout. Local policy blocked their removal. Those directories belong to the test harness and are separate from the application deletion checks.

**Simulated locally on 2026-12-28 UTC** using the foundation, US1 and browser suites.

- Dropping the first query and search acknowledgments produced one pending review after retry. A forced review insert failure returned `incomplete` and left no candidate row.
- A missing original for a cached rival returned `incomplete`. Two simultaneous replacements of the same version returned one `201` and one `409`. The winning retry succeeded and a stale retry was rejected.
- Expired requests hid review details. Withdrawal closed the request, removed the open preview and cleared the scoped features on A, B and C. Reconnecting required renewed invitations and both owners' consent.
- A dropped sign-out request displayed a retry message. The next sign-out cleared the workspace and returned keyboard focus to the username field.

## 5. Live infrastructure

- **Dry-run only (`2026-12-27 UTC`)**: `.\infra\preflight.ps1 -DryRun` returned `status: "dry_run_only"`, `connectorEvidence: false`, `flyCliVersionOk: false` (prior to CLI upgrade). `.\infra\sprites.ps1 -DryRun` returned 3 private roles, 4 grants, B-only Box/Pinecone, and `schedules: []`.
- **Live Fly.io Sprites 2 provisioning (`2026-12-27 UTC`, `flyctl v0.5.42`)**: Created `countershot-a` (`role:a`), `countershot-b` (`role:b`), and `countershot-c` (`role:c`) with `auth: "sprite"` and `private_access: "admins"`, plus directed service grants `a-to-b-exchange`, `a-to-c-query`, `b-to-a-status`, and `b-to-c-compare`. Runtime observation on `countershot-b`: Node `v26.10.0`, no `ffmpeg`/`ffprobe` yet (install at `T147`).
- **Live Pinecone gateway `T025` probe (`2026-12-27 UTC`, redacted — zero keys on Sprites)**:
  - Index `countershot-windows` (`aws`/`us-east-1`, `OnDemand`, `dense`: 128-dim cosine, `sparse`: `sparse_vector`, `X-Pinecone-Api-Version: 2026-10`) reached `Ready`.
  - Connector restricted strictly to `access_policy: { sprite_labels: ["role:b"] }`.
  - Visibility & gateway denials: `countershot-a` `restricted` / `HTTP 403`; `countershot-c` `restricted` / `HTTP 403`; `countershot-b` `connected` / `HTTP 200`.
  - Documents API round-trip via B gateway: `upsert` `202`, sparse `search` `200` (`win-1` score `1.0`), dense `search` `200` (`win-1` `0.954`, `win-2` `0.301`), RRF fused `search` (`fusion: { type: "rrf", rank_constant: 60 }`) `200` (`win-1` `0.032786883`, `win-2` `0.016129032`), cross-namespace/filter decoy check `200` (`matches: []`), `POST documents/fetch` `200`, `POST documents/list` `200`, `POST documents/delete` `202`, verified post-delete absence (`matches: []`, `documents: {}`, both test namespaces empty).
  - Note: `GET documents/fetch` is rejected (`403 endpoint is not supported by the Pinecone connector`); `POST documents/fetch` and `POST documents/list` are the supported `2026-10` routes.
- **Live Box gateway `T025` probe (`2026-12-27 UTC`, redacted — zero tokens on Sprites)**:
  - Connector restricted to `access_policy: { sprite_labels: ["role:b"] }` (`root_readwrite` scope; clean empty root `entryCount: 0`).
  - Visibility & gateway denials: `countershot-a` `restricted` / `HTTP 403`; `countershot-c` `restricted` / `HTTP 403`; `countershot-b` `connected` / `HTTP 200`.
  - Folders created separately under root: `countershot-input` and `countershot-output-private`.
  - Privacy check on `countershot-output-private`: `GET /2.0/folders/{id}?fields=id,name,shared_link,has_collaborations,is_externally_owned,is_accessible_via_shared_link,...` returned `200` with `has_collaborations: false`, `is_externally_owned: false`, `is_accessible_via_shared_link: false`, `shared_link: null`, `owned_by` present. Note: `GET /2.0/folders/{id}/collaborations` returned `403 request is not supported by this connector`.
  - Upload & read-back: multipart `POST /upload/files/content` (attributes before file, `t025-probe-disposable.mp4`, `22452` bytes) succeeded (`201`); metadata before/after confirmed `parentMatchesOutput: true`, `sharedLinkNull: true`, `versionUnchanged: true`; pinned-version `GET /2.0/files/{id}/content?version=...` returned `200`, `redirected: false`, `byteCountMatch: true`, `sha256Match: true`. Temporary `/tmp` probe files removed from `countershot-b`.
- **Pending live items** include the authorized private installation and scheduled provider run and isolated sample deployment. SC-001 used fixed cameras. Phone checks remain separate.

## 6. User observations

See [device checks](device-checks.md) for the staged keyboard, Narrator, muted, zoom and simulated touch passes. The [iPhone check](device-checks.md#physical-iphone-playback-on-december-30) covers isolated playback. Broader device and usability work remains open (`T118`, `T181`, `T187`).

## 7. Unresolved failures and blockers

| ID | Opened (UTC) | Scope | Description | Retry / resolution condition | Status |
| --- | --- | --- | --- | --- | --- |
| BLK-001 | 2026-12-27 | `T004`, `T025`, `T147` | Installed `flyctl` was `v0.4.40`, below `0.5.34` minimum | Upgraded to `flyctl v0.5.42` (`2026-12-27 UTC`) and verified Sprites 2 commands | **Closed** |
| BLK-002 | 2026-12-29 | T118 | Sample review and public release approved | Verify a physical phone | Open |
| BLK-003 | 2026-12-29 | T147–T152, T215–T216, T167–T168 | Private provider and public sample checks completed | [Private run](#10-private-live-run-2026-12-29-utc) and [hosted tests](#11-public-sample-verification) | **Closed** |

## 8. Phase 7 local rehearsal

**2026-12-28 UTC · main at f8f2137 plus working changes · T153–T165.** The [sample release ledger](release.md) identifies the inputs. The browser version and server health responses both reported `local-846f2f91065f6203`. The static artifact was `2bf91409ada8de7bea2c3cc378048434fd040715f22b99f9a84fa7abfb328e3f`. Local Docker image ID was `sha256:eee8860454e7c6cf7948459664fa6956c0705d1b47458e3237b8cd82782ef39e`.

| Run | Observations |
| --- | --- |
| Build and static checks | `npm run build`, `npm run typecheck`, `npm run lint` and strict Fly configuration validation passed. Built the Linux image with the [sample procedure](deployment.md#isolated-sample-app). |
| Automated regression | `npm test` 30 passed, `npm run test:contract` 48 passed, `npm run test:integration` 62 passed with Docker, `npm run test:infra` 8 passed. The focused `npm run test:us5` passed 7 checks with the image enabled. These suites overlap. |
| Local owner and visitor UI | `npm run test:browser` passed 22 tests in Chrome at 1280 × 800 and emulated Pixel 7 at 390 × 844. Covered two identities, sign-in, pairing, upload, search, inspect, trim, approval, refusal, playback, withdrawal, stale approvals, logout, scheduled discovery with fixture adapters, both save formats and uncertain write recovery. |
| Linux UI | Repeated the sample browser spec against the read-only container on loopback. Both layouts passed with independent visitor contexts, deep links, keyboard navigation, preview and shared caption assertions, lost cookie, browser back and cross-tab reset during playback. Successful search responses in the final run took 790–2913 ms. |
| Boundary and recovery | A foreign origin or absent CSRF token returned 403. Unapproved, foreign and retired media returned 404. Authorized ranges returned 206. After restart the old cookie returned 401 and the UI offered a new session. No non-loopback Undici requests were observed during the isolation test. The cleanup executor removed interrupted work and orphan generations. The fixture hashes were unchanged. |
| Container | Linux, Node 24.11.1, FFmpeg 8.0.1, non-root, one CPU, 1 GiB memory, disposable work directory. The dynamic-port test used an empty tmpfs. The UI run observed 118,509,568 bytes peak cgroup memory and 4.3 MiB under `/work` after both layouts. These are observations for this run only. |
| Capacity | The Linux process accepted ten sessions and rejected the eleventh. Thirty role writes succeeded and the next returned 429 with Retry-After. Restart restored capacity. In the standalone test the injected clock restored writes at 60 seconds and expired idle sessions at 30 minutes. One active search and one queued for the same visitor succeeded. The third was rejected. |
| Resource boundaries | Sparse-file pressure left exactly 1 MiB for a write at the 128 MiB visitor and 512 MiB process limits. The request reached route validation in both cases. Consuming one more byte triggered 429. Removing pressure restored search. FFmpeg hit a 100 ms timeout and the next run completed within 5 s. |
| Publication review | Inspected image layers and runtime files, manifest and caption digests, media streams, response scope and browser assets. The image includes only the sample runtime and dependencies, compiled web assets and five captioned excerpts. No private input roots, operator credentials, private service addresses, upload, sign-in, connector or save controls were found in the sample client. |

### Decisions and fixes

- The default eight-second trial gave ambiguous sound evidence. A centered ten-second selection at the drawing gave 10 versus 4 votes, placing the start at 6990 ms in Jo’s source. The existing calibrated thresholds stayed fixed. Another laugh led to a plausible sound match with the subject outside the frame. Jo dismissed it. The question produced insufficient evidence (`needs_input`) and no proposal. This last outcome is an abstention, so it cannot certify an exhaustive negative search.
- Approval in one profile did not unlock a copied URL in the other. Decline persisted after reload. Reset during rendering previously risked closing SQLite while the request was active. Cleanup now invalidates the generation, cancels work and waits for pending handlers. Cross-tab reset drops the old player. Keyboard focus restoration no longer steals the next action.
- The original browser assertion could time out while audio analysis was still running. The test now waits for the actual search response with a deadline, checks the status, then verifies the resulting UI. The standalone client has its own entry and relative API prefix. Shared owner routes retain the operation lookup used for recovery.

### Outstanding evidence

The later [private live run](#10-private-live-run-2026-12-29-utc) and [public verification](#11-public-sample-verification) supersede the local rehearsal for hosting, scheduled work and provider receipts. Physical handset behavior remains open under T118.

## 9. Phases 1 through 7 local verification

**2026-12-29 UTC** · Windows, PowerShell, Node 24.11.1, FFmpeg 8, Chrome desktop and emulated phone, Docker Linux x86-64. Local changes on `main` at `c5c7d03`. Input ID `cs-e1fcc6a56b4c6283`, schema 7. This candidate has uncommitted inputs and no live release receipt.

| Task and method | Expected and observed |
| --- | --- |
| T003–T004 · [Event check](event.md) and Fly inventory | CLI 0.5.42. Three suspended roles, four matching grants, default authenticated endpoints and no schedules or sample app. Subsequently set and read back USD 1 monthly limits on all three roles and a USD 4 monthly organization alert. Verified Pinecone Starter. See [budget controls](deployment.md#cost-and-budget-limits). |
| T005 · Private AMI preparation and FFprobe | 20 additional meetings, 60 checked clips and 40 reserved cases disjoint from proof, tuning and sample. [Capture ledger](recording-guide.md#5-next-actions). No matcher run against the reserve. |
| Build and regression · `npm run build`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:contract`, `npm run test:integration` | Build and static checks passed. 33/33 unit, 50/50 contract, 65/65 integration. The first contract run passed 43/50. Seven cases failed during long concurrent waits. Rerunning with process-local TEMP and TMP under the user's local app data passed the full contract suite. |
| T025, T148–T150 · `npm run test:infra` | 18/18 Pester cases passed. Discovery alone cannot prove access. The earlier array-shaped service mock missed the CLI's keyed service response. The updated test first failed and now verifies existing listener protection and temporary listener cleanup. Four-target comparison rejects missing, cached and mismatched releases, including a nonzero child process exit. Fake schedules exercise repeated operations, invalid arguments, duplicates, read-only observation and failed completion. |
| T147, T150 · [Build commands](deployment.md#build-without-accessing-any-private-account) and `./infra/rehearse.ps1` | All three role archives passed in separate network-disabled Linux containers. Checked installed runtime hashes, role content and configuration, database schema, readiness, Node 24.11.1 and FFmpeg/FFprobe 8. Maintenance completed on each role, plus an empty B scan. No Fly wake or scheduler invocation. |
| T118, T125, T213 · `npm run test:browser` | 32/34 passed together. Laptop save/recovery hit 60 seconds and the keepsake dialog was still checking permissions at the assertion deadline. Both passed with local TEMP and TMP using `npm run test:browser -- --project laptop-chrome -g "T125 save\|T213"` in 9.0 s and 33.7 s. Limits unchanged. See [device checks](device-checks.md). |
| T149, T151–T152, T215–T216 · integration cases and `npm run test:browser -- follow-up.spec.ts -g "T125 opt in"` | Controlled pinned read, scope and version refusal, index isolation and cleanup passed. The same simulated scheduled wish was followed through review, release, verified combined output and withdrawal on both layouts. Trace checks reject manual-only evidence and missing decisions. Prior [fault results](#t146-saved-search-recovery) remain separate from live evidence. |
| T155, T162, T165–T168 · `flyctl config validate -c fly.sample.toml --strict`, `./infra/sample.ps1 -Check` | Valid configuration, 7/7 sample checks including the Linux image, 2/2 browser layouts on a read-only container with ephemeral work storage. The initial Docker rehearsal split the tmpfs argument and then used mismatched host and container ports. Quoting the argument and mapping the same dynamic port fixed both. |

The final sample image ID was `sha256:65cbdbaf798b754f51ef3c838bd3a1dcd7e4020d7800f7c007a5cdd29eeef4f4`. The sample artifact digest was `03c12eb9e8895582f280fe20e8c8f1fb7bd92830db91999fbaa1a93a43e6b7f6`. Docker history and the file inventory showed the sample server, static client, fonts, dependencies and five captioned excerpts. The loopback browser checks covered opposite decisions, cross-profile and reset denials, cookie scope, cache policy, captions and absence of private controls. Reviewers still need to confirm their understanding of the simulated roles.

The sample distinguishes insufficient evidence from a completed miss. A timestamp tie could restore the older request after dismissal. Ordering by insertion within equal timestamps now restores the newest request. The two-profile test checks both the API state and what Alex sees.

### Follow-up on December 29 at 07:06 UTC

- **T004 complete.** Checked the signed-in Box account settings and both personal folders. Developer showed 21.9 KB used of 10.0 GB and a 2.0 GB maximum per file. The input contained zero files. The single private output matched the prior T025 disposable file. No media was opened, modified or deleted. Fly’s [placement check](deployment.md#cost-and-budget-limits) returned one available 1 GB shared Machine in Ashburn. No resources were reserved. Read-back confirmed all three monthly caps and the organization warning. Usage was USD 0.18 before credits and USD 0 after credits.
- **T025 and T149.** Two new checks first failed against the original operator probe. A pin beyond the first Box page was missed, and the index probe tested only one window in each scope. The corrected probe follows all markers, rejects duplicate pins, repeated or missing markers and failed later pages before transfer. Two permitted windows must rank in order in sparse, dense and fused searches even with an exact match outside the namespace. Reversed results, incomplete writes and a cross-scope result failed as expected. Cleanup left no test documents with the simulated provider.
- **T147 and T165–T168.** Rebuilt the server and regenerated descriptors for `cs-12c170e0a82bafb4` on the same working tree. All three isolated Linux roles passed `./infra/rehearse.ps1`. The sample artifact digest above was unchanged. The new local image ID was `sha256:d9d235c9811f51efd03c900f2d53f71a2e2cdbe1f439f2d9a7d520ce0c2ac5b0`. The image descriptor matched the new build. `./infra/sample.ps1 -Check` passed 7/7 sample tests and both loopback visitor layouts. `npm run test:integration` passed 66/66, `npm run test:infra` passed 18/18 and `node --test dist/tests/integration/operator.test.js` passed all five focused checks. `npm run test:contract` passed 50/50. `npm run typecheck` and `npm run lint` both passed.
- **T149 transport inputs.** Generated two different silent H.264/AAC test clips outside Git. FFprobe confirmed 20 seconds and 48 kHz audio on each. They have equal sizes and distinct digests. Neither is a sound-matching or consent fixture.

### T005 online development examples

On 2026-12-29 UTC, Windows, `main` at `c5c7d03` plus local changes, prepared the [private recording pack](recording-guide.md#online-examples-for-local-testing). The source events are two staged Toulouse scenarios and excerpts from two AMI proof meetings. FFprobe checked duration, streams and sample rate. All 12 MP4s decoded successfully and matched their ledger hashes. Inspected the corresponding frames in both views. No uploads or held-out trials.

From the checkout set `$p = "$env:LOCALAPPDATA\Countershot\inputs\online-pairs"`. Run `npm run proof -- --manifest "$p\cases.json"` for the mobile-heavy set and `npm run proof -- --manifest "$p\demo.json"` for the working examples. The private `verify.mjs` and `demo.mjs` scripts also checked the compiled landmark comparator and candidate merger with unchanged `cal-a4-s1500-r2` thresholds. Reference lags use source synchronization and the clip start times. They are nominal, with no independent physical clock measurement.

| Check | Observed |
| --- | --- |
| First mobile departure attempt | One source camera had a documented missing start. The baseline measured −4300 ms against −2000 ms expected. The landmark matcher withheld a result. Preserved the failed attempt separately. |
| Replacement departure view 01 | Envelope lag −1950 ms, 50 ms error. Spectral result ambiguous. Additional angle checks also lacked support. |
| Mobile arrival 02 and meetings 03, 04 | Both methods selected the right views. Spectral lags were +3040, +20 and −2000 ms against +3000, 0 and −2000 ms. Worst absolute error was 40 ms. |
| Negatives | Both methods withheld matches on the repeated phrase, different time and unrelated recording. The separate simultaneous wrong view showed the road instead of the passenger. Its spectral result was ambiguous. A second visual check on 04 confirmed that a matching close-up excludes the person at the board. |

These selected examples exercise local matching and refusal. They do not establish blind accuracy or physical phone behavior.

**T005 complete by owner acceptance on 2026-12-29.** The online examples replace the staged capture requirement for local testing. No new participant consent, live processing permission or publication approval is implied.

**Next unchecked task is T118.** The [operator procedure](deployment.md#private-installation-and-verification) lists the authorizations and live checks. The private run is recorded below. The [public sample](#11-public-sample-verification) is separate from the private deployment.

## 10. Private live run, 2026-12-29 UTC

**T147–T149.** [Deployed revision and receipts](deployment.md#private-release-ledger-2026-12-29-utc). The deployed source passed 51 contract and 67 integration cases. The final grant check passed the 11 focused provider and operator cases, including the new rejection test. The repository infrastructure command passed all 18 cases under Windows PowerShell. Direct invocation with the legacy Pester module in PowerShell 7 produced eight failures and is not the repository test command. All three packaged roles passed the Linux rehearsal.

**T150.** Fly registered three UTC five-minute maintenance jobs and a UTC 15-minute B scan. The jobs use the verified Node and worker paths, a ten-minute timeout and `sleep_if_woken`. Repeated ensure, pause, resume and removal made zero changes on their second invocation. Removing all four and registering again restored exactly four. All three maintenance jobs ran at 08:10 UTC with exit 0 before pairing. No scan was due. Login, logout and two test profiles worked afterward. At 08:20 UTC maintenance exited 0 on every role and all three were suspended by 08:20:02. Jobs remain enabled under the existing per-Sprite ceilings.

**T151–T152 setup.** Both private test identities opted into the scoped comparison. The request labelled M1 used a 12-second generated test signal with a selected instant of 7 seconds. It missed, was saved and was due at 08:15 UTC. A separate miss C1 was saved, checked manually and cancelled with HTTP 204. The harness initially used an incorrect cancellation URL and received 404. The successful call used DELETE on the wish resource. Both sessions ended. B was suspended at 08:11:38 UTC. The signed-in Box browser uploaded the 210,244-byte signal into the input folder. Fly still showed all three suspended at 08:13:31 UTC. The observer read only scheduler metadata.

**First unattended run, failed.** Fly triggered the 08:15 UTC slot on time. B started the durable scan at 08:15:02.325. All three maintenance jobs exited 0. The scan exited 1 at 08:15:19 and B was suspended at 08:15:20. B had one indexed Box observation, two pending windows, zero reviews and a queued retry with a transient error. The first upsert had no recorded acknowledgment. A read-only fetch found neither ID. The precise cause was not recorded.

**Operator recovery, separate from scheduling.** B rechecked active scope, schema, both IDs and empty namespace inventory. An operator process on B retried only the preallocated IDs with their original projected vectors. Pinecone accepted the upsert. Scoped search, vector fetch and listing verified the two IDs. This first retry only wrote to Pinecone. The first restart command met a Fly operation already in progress. A subsequent service restart succeeded and the release verifier passed. A still showed an incomplete wish and B still had zero reviews. No manual scan ran during recovery.

**08:30 retry, failed.** The scheduled scan exited 1 at 08:30:15. The two windows still showed pending with the first job queued. A diagnostic call on B confirmed both IDs present and verified their data. After checking the live grant and the cached Box version, the operator called the deployed `prepareWindows` routine on the pending generation. It repeated the idempotent upsert and verified scoped visibility, fetched data and namespace inventory. The two local windows became visible. The scheduled job remained unfinished. No operator action invoked a match or produced a review at this step.

**Further failures and correction.** The 08:45 check paused the job. A manual resume left it incomplete. Diagnostic cron runs at 08:47 and 08:53 exposed a two-second requester timeout and a ten-second Box timeout. Normal scheduling was restored. The gateway later reported `oauth_unreachable` despite connected discovery. A fresh identity check eventually verified the expected account. Manual recovery again reported incomplete. Build `cs-b66ecdfc885a3dca` adds bounded read retries and reconciliation for unacknowledged windows. The update retained all existing data. It passed three isolated Linux runs, 51 contract tests and 68 integration tests. An initial parallel run failed at sample isolation. That case and the whole integration suite subsequently passed separately.

**T151 successful retry.** The original M1 scan retained its due time of 08:15 UTC and first start at 08:15:02.325. B was suspended at 11:14:09. The Fly observer recorded due and trigger at 11:15:00, finish at 11:15:15 and exit 0. The original scan closed at 11:15:15.375. This is recovery across releases with operator help. The final matching step ran unattended. The `Trace` verifier tied one 210,244-byte Box observation, two visible windows, scoped Pinecone fusion at 11:15:12.907 and exact verification at 11:15:14.770 to one pending review. C1 produced none. M1 selected 7 seconds in a 3–11 second request. The other view mapped to 7 seconds with a 3-second offset relative to the request. The private session and deadline were checked before releasing the 4–10 second cut. The two test profiles and the fixture are synthetic. No personal archive or participant approval is represented.

**Controlled fault evidence.** The T123/T146 integration case kills a local worker after observation, during transfer, after download, after indexing and after review. Recovery produces one review. The T124 tests exercise closure, expiry and stale comparisons. The access-loss and lost-response cases use controlled providers. These are independent of the live failure above.

**T215 live replacement.** The access probe on build `cs-3aa1eea19b310a21` checked both connectors from A and C. Both returned 403 on each role. On B the manual scan at 11:23:04.595 indexed a separate 114,491-byte generated input. The first tracking command failed before recording proof because the local diagnostic used the wrong constructor syntax. After correcting the command, `Track` verified an ID against the stored generation and Pinecone at 11:24:36.848. Box returned 201 for a new version of that same auxiliary file. Its parent, changed version and content checksum were verified. At 11:24:53.060–11:25:01.715 a manual scan superseded the old version and indexed its 112,507-byte successor. Four current windows remained. At 11:25:15.302 `Retired` confirmed the tracked ID absent in both SQLite and Pinecone. M1 was unchanged.

**T216 live saves.** A preview failed before the preview update. On the new build, logging out before the other decision cancelled the first M1 offer without dispatch. With a fresh offer both test identities received the same 65,410 bytes. A allowed the transfer, B authorized the upload and the save reached verified. A distinct grant produced B's 63,482-byte excerpt, byte-identical to the approved cut. Repeating each confirmation returned 409. On a third grant the first authorization exceeded the two-second window and returned 409. A fresh offer passed preview and acknowledgment and A declined it. Neither the timed-out offer nor the refusal dispatched. The five B save records contained two verified dispatches, two cancellations and one refusal.

After rescanning, `Combined` at 11:25:24 and `Excerpt` at 11:25:37 confirmed the pinned Box versions, digests, private sharing and no re-import. Neither file had a shared link, external owner or collaborators. Independent decoding found 150 frames in each six-second output and 288,768 samples in each mono decode at 48 kHz. The combined frame measured 960 × 480 and the excerpt 160 × 120. No outside white frames, edge audio markers, private tags or chapters were detected. These are generated test signals. Lost-response tests used controlled providers and did not drop a live Box response.

**T152 closure and recovery.** The cancelled C1, an expiring saved miss and a separate declined review exercised distinct terminal paths. The refusal of a combined save above concerns export permission only. After replacement, two additional synthetic comparisons could not separate competing evidence. A third input first returned incomplete and a new request needed a different interval. These exploratory requests were cancelled. They did not contribute to the successful M1 result. By 11:28 UTC A had seven closed requests with zero local query rows and three ready releases. B had six closed instructions with no remaining candidates or reviews, no later retrieval and no duplicate review for any request. One incomplete request had no corresponding B instruction. C retained only three active query records.

**Controlled access loss.** In the local T120 test the Box double changes to restricted. The paused check rejects a different folder, stale revision and mismatched account. Restoring the original account and revision returns 200 and waiting. T121 separately checks incomplete input and continuation across a missing page. T123 exercises simultaneous checks and the process interruptions described above. No live provider grant was revoked for this test.

**T152 scheduled repeat and cleanup.** At 11:29:34 all three roles were suspended. Fly recorded the 11:30 UTC scan due and triggered at 11:30:00, ending at 11:30:02 with exit 0. The observer did not invoke it. Maintenance on A and B ended at 11:30:02 and C at 11:30:01, all exit 0. With no eligible saved wish the scan worker correctly returned without queuing another inventory. The last durable scan was still 11:27:39.839. Read-only inspection after the wake found zero new retrievals, one review each on the three approved requests, zero duplicates and unchanged closed counts. Both current Box versions had been indexed and the superseded version remained accounted for. This completes SC-006 with the earlier operator-assisted recovery and the separate controlled interruptions disclosed above.

A's expiry deadline was 11:21:55.620. The closure was recorded at 11:22:00.700. Measured from the cleanup triggers, the slowest expiry removal was 5,084 ms on A and 1,327 ms on B. All 28 A and 24 B obligations were verified. The longest B removal was 6,861 ms for supersession. No closed query remained on A. B had zero candidates or reviews for the six closed instructions. The file audit found only four original inputs on A, two current imports (322,751 bytes) and three approved cuts (190,446 bytes) on B and no media on C. The superseded import and transient save files were absent. The original private Box files and verified outputs were preserved.

## 11. Public sample verification

**2026-12-29 UTC · T166–T168.** The [owner-approved release](release.md) is live at [Countershot Sample](https://countershot-sample.fly.dev/sample/). The independent AI review identified a stale build reference, corrected before publication. All inputs and the image matched. `./infra/sample.ps1 -Check` passed seven tests and both local Chromium layouts. The checks used one CPU and 1 GiB of RAM. See [deployment, isolation and cost controls](deployment.md#isolated-sample-app).

**Release and network.** The four-target verifier returned `cs-3aa1eea19b310a21` for A, B, C and sample at 11:38:59 UTC. Both public descriptors were uncached. While the Machine had no public IP, the sample network exposed only its own app. Resolution returned `ENOTFOUND` for all four directed service addresses, the Box gateway and the Pinecone gateway. The app had no private environment bindings or secrets. The ten fixture digests passed again inside the deployed Machine. Independent checks observed HTTP 301 to HTTPS, 200 on the sample and its deep link, host-only Secure HttpOnly SameSite Strict cookies scoped to `/sample/`, and 206 for bytes 0–63 of an authorized source. Media and descriptors used `private, no-store`. Foreign-origin session creation returned 403. Fixture paths, owner endpoints, connectors and saves returned 404. Reset returned 200 and replay with the old cookie returned 401.

**SC-009 hosted run.** `./infra/sample.ps1 -Hosted` passed both Chromium projects. Laptop took 52.0 s and phone emulation took 50.2 s. Each run used two separate visitor profiles, the same initial moment and opposite decisions. After role switching, only the approving visitor could play the paired cut and captions. Reusing the link in the declined profile gave 404. The refusal survived reload. Reset from another tab removed playback in the first tab and the stale grant returned 404. The ambiguous question asked for another moment. Dismissing the wrong view as subject absent led to a miss. The test also verified the simulation and local ranking labels, keyboard actions and lack of upload or provider controls. The sample has no scheduled discovery. The separate [private evidence](#10-private-live-run-2026-12-29-utc) distinguishes Fly triggers from manual checks. Phone emulation leaves T118 open.

**Independent AI repeat.** A separate agent ran the public test against the same release and independently interpreted the private scheduler record. The 1280 × 800 laptop run passed in 51.9 s. The first 390 × 844 emulation met the ten-session limit at session creation after the earlier tests. It showed the busy message. A sample-only restart restored health at 11:42:50 UTC. The phone emulation passed in 51.9 s at 11:43:52 with four HTTP 201 searches. The agent reproduced approval, ambiguity and dismissal to a miss on each layout and confirmed refusal persisted, cross-visitor playback failed and cross-tab reset worked. It distinguished the 11:15 M1 scheduled recovery from the 11:23 and 11:24 operator scans and the idle 11:30 repeat.

**Final restart probe at 11:44 UTC.** An authorized source range returned 206 before a controlled restart of the identified sample Machine. The same cookie and range returned 401 after restart. A new session returned 200 and could not reuse the former visitor’s source URL (404). The health response still reported `cs-3aa1eea19b310a21`.
