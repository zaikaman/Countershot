# Discovery foundations • 31 December 2026 UTC

## T001 — Starting point at 05:44 UTC

Clean `main` at `80a83a331c9e0f65efdd1cd3384b181cbe0ea286` (tree `f6323a11ca92c5318b1cc44575370ac21ddb22d2`). Local tracking ref `origin/main` matched, 0 ahead and 0 behind. No staged, modified or untracked nonignored files. The plan's earlier snapshot at c5c7d03 has 21 subsequent commits here. Preserve them in order.

| Existing commits, oldest first | Dependency group |
| --- | --- |
| f180c21 b13656f bbaee96 d20ec86 d72a358 | Packaging, provider checks, retries and save lease |
| 242ccd1 f640699 1634a82 bb75b93 b56d76c 576c704 | Workers, playback, test media, planner, library and events |
| b92f7c0 be9c7d8 3d6cf7e 046417a 32199a2 8d1c52e | Manifest, visitor service, benchmarks, consumer and visitor UI, regressions |
| 9c552fb c787ec4 f8e2b25 80a83a3 | Fly packaging, verification, evidence and 002 specification |

Node 24.11.1, npm 11.6.2, FFmpeg 8, Windows PowerShell environment. Root private npm package and lock pin Express, React, FFT, QR and mail dependencies. Server build compiles server/shared/scripts/tests and copies SQL and media thresholds. Vite builds account, sample and visitor separately. Standalone sample needs its bundle and eleven tracked fixture files. Hosted owner inference additionally needs the Python worker and pinned model setup. No new runtime inputs planned.

| Local production output | Baseline identity |
| --- | --- |
| Account HTML (no web version file) | SHA-256 `2513258f3175efdd08f1ef1d46da18e7094348add4e3032092047226da693bb0` |
| Sample listener / web | `local-8fb167257a6e8204` / `local-e93009342b07` |
| Visitor web | `local-11b615ae9f7b` |

Ignored inputs include .env, agent metadata and instructions. Ignored outputs include node_modules, dist (compiled code, bundles, models, caches, prior verification, trial data and captures), Playwright reports, test-results and Taste artifacts. Keep private material out of Git. Verified Git, Docker including per-image allowlists, and flat ESLint exclusions. No publish, Prettier, Terraform or Helm setup needed.

[CI](../../.github/workflows/ci-cd.yml) tests all pushes, PRs targeting main and manual dispatches. Successful non-PR main runs on zaikaman/Countershot package the workspace, build and probe the image and can publish to Fly production if still at the tip. This excludes the separate visitor and legacy deployments. No workflow, push or deploy requested here.

Proposed review groups are the audit and operational boundaries (T001–T005), then the fixture, browser and persistence tests with restore guidance (T006–T008). Keep their shared evidence, task status and handoff together in one local foundations commit. Future story work belongs in later increments.

## T002–T005 — Audit results

- [Desktop and phone baseline](baseline.md) records signed-out Chrome controls, emulation, role and consent behavior, screenshot paths, missing entry and recovery. Public accounts and the isolated sample answered HTTP 200 at their documented entry points. No public Try link was present. The configured local visitor answered through Try. Local sign-up and the sample roles were independent. No public signup or provider transfer made.
- [Footage audit](../../docs/footage-research.md#002-t003--verified-meeting-excerpts-31-december-2026-utc) records five complete decodes, 10/10 digest matches, 37 timed English cues, sources and restrictions. The approval pin is unchanged. New external uses require separate review.
- [Operations check](../../docs/operations.md#002-t004--read-only-reconciliation-31-december-2026-05460559-utc) records release 15 and sample release 1, four private grants, deployed configuration, planning limits, budgets and cleanup. T004 covers reconciliation and reporting of blockers. **No clearance to spend or open admissions.** Demo capacity 0. Current provider invoices, ledger balances, connector validity, delivery and two live visits remain unverified.
- [Product boundaries](../../docs/contracts.md#002-t005--which-service-handles-the-action) record which service handles each action. Keep the old exercise independent. No UI, service, membership, matching threshold, fixture or provider behavior changed.

## T006 — Fixture decisions

31 December, 05:51–05:53 UTC, frame recheck 05:58 UTC, local FFmpeg and production indexVideo/findAngle with pinned fixtures. Inspected source frames at the selected instants and both camera angles. For the reference offset subtract the target camera's source start in [release.md](../../docs/release.md) from the query camera's start. Add the measured offset to the query clock. Milliseconds throughout.

| Use | Query window / mark | Target / measured mark | Reference / measured offset | Error | Anchors |
| --- | --- | --- | --- | ---: | ---: |
| Personal feature | seat-02 2000–10000 / 7100 | room-02 / 5100 | −2000 / −2000 | 0 | 14 |
| Waiting wish after correct arrival | room-01 1200–9200 / 5200 | seat-01 / 7190 | +2000 / +1990 | 10 | 8 |
| Private pending review | seat-02 10400–18400 / 14400 | room-02 / 12400 | −2000 / −2000 | 0 | 13 |

Use the earlier laugh about intelligence for the feature. The board camera misses the table. The room view shows the group. The later exchange concerns the drawing looking smart. The two windows on this pair have a 400 ms gap. Keep the earlier drawing wish about the first guess separate. Across the table shows someone leaning forward. These frames establish camera coverage, without identifying a speaker or proving who laughed. The two matched periods reuse one pair of files. Keep prepared roles and actual jobs separate in later work.

The empty arrival inventory produced a miss. The wrong arrival seat-02 against the waiting window was ambiguous in the matcher. Do not promote that to a match or count uncertainty as a completed negative. The independent service case checks that the wish remains waiting until seat-01 arrives. Room-03 at 5000 had no supported counterpart. Identical content with new recording and version IDs was excluded, including when competing with a valid target. Expected pairings and reference offsets stay in tests. The focused run passed 6/6 including the parent.

## T007–T008 — Verification and restore

Initial quick run passed 33/33 in 1.47 s. The 05:44 UTC full baseline at 80a83a3 failed in 241.77 s. Five build cache hits. Web typecheck, lint, unit 69/69 and infrastructure 18/18 passed. Contract 63/64 (legacy T153), integration 98/101 (legacy T154 and both T165) and browser 60/62 (legacy T155 on both projects) failed only on sample cases. No skipped or flaky browser cases. See ignored `dist/restore-002/baseline.log`. The profile in docs/test-performance.md predates these counts.

The sample server rejected mismatched descriptors. Repackaging together restored loopback. Reproduced by running `npm run build:web:sample` then `node dist/scripts/test-runner.js --mode affected --files infra/sample.Dockerfile`. Before the change a false cache hit failed two integration tests. The runner now hashes the final pair of descriptors and compiled server/shared modules, including indirect bundle dependencies. Repair, warm reuse and another client-only rebuild all passed 18 infrastructure and 4 integration tests each. Both descriptors now say `local-8fb167257a6e8204`. See cache-red.log, repair.log, warm.log and restamp.log in the same directory.

At 05:53 UTC a local Chrome smoke check used three independent contexts, visible signup, phone sign-in, Try and Jo → Alex. All five authorized upload buffers loaded and an invalid alias failed. The helper uses neither injected sessions nor live credentials. Affected JSON selected both tests for server/events.ts and server/demo/inputs.ts, and all ten browser files for tests/support/discovery.ts. Individual file overrides selected the intended contract and integration files. A temporary new unit file importing the helper was selected directly and transitively via demo inputs, compiled and passed alone (probe.log), then removed. No change needed in scripts/affected.ts.

At 05:56 UTC the [upgrade contracts](../../tests/contract/workspace-upgrade.test.ts) passed 2/2. Failed legacy credential import left the original directory intact. The populated case used two owners, one verified local-mail guest, a controlled planner, room-01, seat-01 and real rendered bytes. After import and again after an offline restore and re-upgrade, both owners signed in, the same guest returned, two wishes and private reviews survived and only the named viewer could start the approved six-second playback. Its bytes matched the preview. Guest playback and the requester's pending preview were denied. Integrity and foreign keys passed. [Restore procedure](../../docs/deployment.md#workspace-upgrade-and-offline-restore-002-t008). No live volume or previous binary tested.

## T008 local verification

`npm run verify:affected` expanded to the full suite because scripts/test-runner.ts changed. December 31, 05:56:20–06:00:25 UTC, 244.07 s, five build cache hits. Lint and web typecheck passed. Unit 69/69, infrastructure 18/18, contract 65/65, integration 107/107 and browser 62/62 passed (**321/321**). Chrome laptop and phone projects ran in balanced 3+3 groups with zero flaky or skipped cases. This includes all six initial failures. The stage data remains in ignored dist/restore-002/affected-profile.json. The first US1 run reused affected.log, which no longer contains T008 output. The final quick check after removing the temporary probe rebuilt the server and passed lint, web typecheck and 33/33 in 2.94 s.

Scope review found only tests, test tooling and documentation. No constitution exception, production changes, new dependencies, schema change or live rollout. The full baseline and the expanded affected run were workspace checks. No clean-room release certification. The numbered tasks from T009 onward match the starting revision.

## US1 • T009–T017 • local V1 • 31 December 2026 UTC

Started on main at d7011fd. Used production bundles on separate loopback origins, Chrome 159.0.8154.113 on Windows, 1440 × 900 desktop and emulated Pixel 7 at 390 × 844. Rechecked the sample at 320 × 700. Account bundle index-Dk71KAue.js and visitor local-5ef6a613a3c9 on the final walk. The local harness uses disposable Box and Pinecone doubles and a controlled timing planner. It runs the product index, audio matcher, event jobs, clip renderer and players on approved AMI ES2011a media. There was no live provider traffic. Questions label the moment and the time selection drives the search. The match establishes shared sound. It cannot identify a person or establish who laughed.

### What changed and how it was checked

- **T009–T010** Before implementation the single board view was missing and Slots lacked availability. See ignored `dist/restore-002/t009-red.log` and `t010-red.log`. The focused host, slots and service run passed 16/16 (`slots.log`), including opposite decisions, reset, stale requests, foreign media, expiry, hourly intake, cleanup failure and quarantine.
- **T011** Alex starts at seat-02 with a suggested 7.1 s mark. The personal search found room-02 at −2000 ms. A second job at 14.4 s produced a private workshop review at 12.4 s. The room-01 drawing wish at 5.2 s was still waiting. Jo's personal library includes room-02 and room-03. The seat-01 contribution stays out of the arrival inventory until added. Neither a target ID nor an offset is supplied to the matcher.
- **T012–T014** Chrome exercised the cold homepage, a failed status request, retry, a full visitor host and a resumed visit. A new visitor saw capacity guidance and could still sign in. Following the return link and creating a real local account produced an empty library with separate cookies. At 06:40:35–06:40:42, repeated the status failure, Check again and new signup on both layouts. Both showed an empty library. Local visitor readiness remains HTTP 503 for live probes. The local UI reads availability separately.
- **T015–T017** Interactive Chrome sessions through Playwright controls, 06:11–06:14 and final walk 06:32:06–06:33:26. No injected sessions. Desktop entered through Try Countershot with Enter. Phone used the direct visitor root. Both opened on Alex with one board camera. Played Listen to the room, paused, edited the questions to “Who is laughing with them?” and “What happened after sleek?”, moved the mark to 7.2 s with ArrowRight, consented and searched. Each fresh result reported eight seconds of matching sound. Show both sides opened at the current moment, revealing the table. Used Camera 2, Both, Replay and Escape. Visited Home, Discoveries, Library, Events, Wishes and Inbox in each profile. The drawing miss remained distinct from the workshop request.
- **Isolation** Switched both sessions to Jo. Watched the exact 8.4–16.4 s preview on desktop and approved it for Alex only. Declined on phone. Phone showed an empty review queue. Reset restored Alex and a fresh pending review for Jo there. Desktop still showed Manage shared clip after reload and after reentry from the full homepage. A delayed phone screenshot succeeded on retry.
- **Motion and sound** Inspected successive playback frames and captions in both layouts. The first camera carried sound and the follower was muted. Across 29 clock pairs per replay at about 220 ms intervals, the largest residual against the two-second offset was 13 ms desktop and 9 ms phone. Captured Chrome's playing audio track for 6.60 s and 6.66 s. Four one-second comparisons per capture against seat-02 yielded correlations 0.987–0.999 and a stable source offset within each capture. The excerpt is quiet. The source interval and both captures measured −39.1 LUFS with peaks near −21 dBFS. No half-second silence below −55 dB was detected. Preserved the approved source level. FFmpeg warned about an Opus packet header while decoding both captures. This is a signal check. Speaker output and subjective listening were not verified.
- **Repairs and retest** The initial board looked inert, the phone result sat below consent and the light reveal reduced contrast. Added a visible listen action and waveform from the source, separated the playhead and mark, focused the reveal action in place of the submitted form, and checked the dark player with full frames side by side or stacked. The revised phone opening fit 320 px without horizontal scrolling. The focused entry and review suites passed 10/10, including keyboard return, reduced motion, seeking, replay and revocation (`v1/target.log`).

### Local captures

Kept outside version control in ignored `dist/restore-002/`. See `thumb-visitor*` for the earlier sample, `v1/` for the first interaction pass and `v1/final/` for the retest. Prefix d is desktop and m is emulated phone.

| View | Files under v1/final/ |
| --- | --- |
| Signed out and first angle | dfront.jpg, mfront.jpg, dopen.jpg, mopen.jpg, mnarrow.jpg |
| Outage, retry and empty account | doutage.jpg, moutage.jpg, drecovered.jpg, mrecovered.jpg, dempty.jpg, mempty.jpg |
| Listening and search | dlisten.jpg, mlisten.jpg, dsearch.jpg, msearch.jpg |
| Reveal, focus and replay | dpair.jpg, mpair.jpg, dfocus.jpg, mfocus.jpg, dmotion0–4.jpg, mmotion0–4.jpg |
| Waiting and private decision | dwaiting.jpg, mwaiting.jpg, dreview.jpg, mreview.jpg, dpreview.jpg, dconfirm.jpg |
| Isolation and recovery | dapproved.jpg, mdeclined.jpg, mreset.jpg, mfreshreview.jpg, dfull.jpg, dstillapproved.jpg |
| Playback measurements | dclocks.json, mclocks.json, daudio.webm, maudio.webm, audio-check.log |

Live visitor admission remains stopped. Physical devices, real connectors, model quality, unattended operation, a public V1 repeat at T062 and release certification are unverified. No new footage, publication, deployment or remote Git operation.

### Local verification history

- The first affected browser stage stalled amid sustained host disk queues. Interrupted those runners and let the host recover. See `v1/contention.log`. An early focused test selected more than one status message. Scoped it to the cover, then ran both focused Chrome projects successfully.
- The next `npm run verify:affected` passed 44 non-browser checks and 61/62 browser cases. Phone T109 reached its 30-second timeout (`v1/affected-final.log`, `v1/affected-chrome.json`). No timeout or worker limit was raised.
- `npm run verify:browser` passed 62/62 with zero flaky or skipped cases in 183.49 s. T109 took 6.27 s on phone. The full run included an additional assertion that the initial reveal respects reduced motion, before switching cameras.
- `npm run verify:full` finished at 06:44:48 UTC in 257.33 s. Dependencies, lint and web typecheck passed. Unit 69/69, infrastructure 18/18, contract 66/66, integration 109/109 and browser 62/62 passed (**324/324**). Both Chrome projects ran in 3+3 groups with no flaky or skipped cases. See `v1/browser-final.log`, `v1/full-final.log` and the corresponding JSON profiles.
- A six-worker affected rerun passed 44 non-browser and 60/62 browser tests. Phone T109 reopening and stalled media hit the 30 s and 48 s test limits. The reports contained no failed assertion or page snapshot. Both cases then passed twice with two workers and tracing, reopening in 7.3 and 6.8 s and stalled media in 22.1 and 21.9 s. The successful traces reached page closure and teardown. The intermittent timeouts remain unexplained. See `v1/affected-recheck.log`, `v1/recheck-chrome.json`, `v1/t109.log` and `v1/t109/`.
- Four browser workers (2+2) passed 44 non-browser cases and 61/62 Chrome cases. Phone T109 reopening timed out again. With local HTTP connection diagnostics and Playwright API logging, the reopening case passed nine consecutive repeats and all five phone owner tests then passed together. See `v1/affected-4.log`, `v1/check.log` and `v1/groupcheck.log`. Diagnostic code and traces are local only.
- Final `npm run verify:affected` passed **106/106** at 06:59:45 UTC in 219.91 s. Lint and web typecheck passed, with 2 unit, 8 contract, 34 integration and 62 Chrome cases at the standard 3+3 setting. Zero flaky or skipped cases in that run. The local diagnostic preload produced no worker log during this run, so it did not identify the cause of the earlier timeouts. See `v1/affected-observed.log` and `v1/affected-observed.json`.

## US2 — T018–T025 — Local V2

31 December 2026 UTC, local `main` from `0839792`. Windows, Node, SQLite, FFmpeg and Playwright Chrome with desktop and emulated phone layouts. All times here are UTC, including the converted readings from local logs. The UI formats dates in the browser time zone. Artifacts are ignored under `dist/restore-002/v2/` on the original workstation. The committed record omits raw identifiers, secrets, database copies and media.

**Evidence boundary.** The application, controls, HTTP, scheduler processes, SQLite writes, sound alignment, review and decision logic are real. The account folder and OAuth responder use `exportBox`. The visitor uses `testFolder`, a simulated index and the controlled `testPlanner`. No file went to Box. There was no live Pinecone retrieval, Sprite inference, deployed Fly wake, physical phone run or provider cleanup. Only the account run below waited the full interval. No public services were changed. Local tests used the credited AMI ES2011a excerpts described in [the footage record](../../docs/footage-research.md).

### T022 and T025 — Unaccelerated cold start

Alice registered from the signed-out UI, added room-01, created Drawing workshop and invited Jon. Jon joined, authorized sound search and selected an initially empty simulated Box scope. Alice marked 10.0 s, entered “Who caught the drawing?”, searched and chose Keep looking after the miss. The first search and save checks were immediate.

| UTC time | Observation |
| --- | --- |
| 07:36:41.515 | Both browser contexts closed. The account child exited. A separate Node process began a 901-second timer. A loopback proxy remained available to start the child on demand. |
| 07:37:41.537 | The test copied seat-01 into the outside folder, 60.022 s after shutdown. No account request or upload endpoint caused this arrival. |
| 07:51:43.036 | Scheduled work started in a fresh account process. Its first incoming path was `/internal/reconcile`. No login, refresh, health poll or startup queue initiated the scan. |
| 07:51:44.429 | Scheduled receipt finished with 2 completed, 0 deferred, 0 retired, 0 recovered. Next due 08:00:00.000. The independent client measured 1,871 ms including cold start, one attempt. |
| 07:51:44.453 | Before opening a return page the read-only database check saw exactly one pending review. Its wish ID equaled the ID captured before close, the original instant remained 10,000 ms, and the last history trigger was scheduled. |

Alice signed in again and saw the unchanged question, mark and scheduled history. Jon signed in separately and saw exactly one private review, without Alice’s private note. See `natural.log` and `natural/*/{waiting,scheduled}.png`. This local run spanned development edits. It opened on the earlier UI and cold-started from the rebuilt server on the same volume. The accelerated runs exercise the final code. Local latency does not measure Fly billing or hosted autostart. There were zero billed provider requests in the experiment.

To repeat locally after the normal build, set `$env:COUNTERSHOT_REAL_IDLE='1'` for `npx playwright test tests/browser/follow-up.spec.ts -g "independent account" --project=laptop-chrome --workers=1 --reporter=list`. Clear that variable afterward. The local harness uses a disposable credential and folder. Do not point it at live services.

### T018–T021 — Failure, recovery and isolation

- Before implementation `red.log` captured the missing reconciliation module and failing schedule assertion. The early visitor run in `visitor-red.log` expected a plain wait but the wrong take had competing alignments. A completed ambiguous comparison now shows “No clear match. Several timings fit.” The wish remains unresolved. Failed inventory and interrupted comparisons retain separate retry states. The first decline selector matched two status elements, so the test now targets the decision status.
- `challenges.log` caught an expired browser session after two accelerated intervals, a stale history panel during role switching and a test comparing the recovered run’s start to its later retry time. Fresh sign-in, a fresh page after role change and separate start and finish checks resolve those test errors. `retest.log` and later `preflight.log` passed all eight focused cases. The final exercise also opens personal history and calls the real visitor worker command.
- On the desktop the controlled folder returned HTTP 503 for listing. Two work items deferred. The original wish became interrupted with zero clips. After another simulated quarter-hour and a fresh process, two checks completed and one original-wish review existed before return. No incomplete inventory became a miss.
- On the emulated phone the account child actually exited at content retrieval after listing. The harness advanced its service clock by 125 seconds to pass the 120-second lease. The external client retried the same run. The second attempt recovered one lease and finished three items, none deferred. The pre-return check saw one review for the same event wish. Alice’s personal wish independently showed a scheduled check with no new recordings. She had no private playback of Jon’s contribution and could cancel the personal wish.
- Two database clients exercised lease loss, a stale writer, duplicate and conflicting IDs, redaction, cancellation and expired permission. The scheduler contract refused missing or wrong credentials, browser metadata, extra fields including a URL, malformed run IDs and oversize batches. The populated upgrade and offline restore test recreated the wake tables twice. An overdue pre-upgrade event wish produced one scheduled entry on each installation. Replaying the identical wake preserved the pending review, previous audience and exact approved clip bytes.
- The actual account entry point booted with a simulated 503 readiness response and answered health and an authenticated local wake. The planner contract observed zero plan calls during the outage and one following successful identity verification. See `entry.log` and `upgrade.log`. The infra tests cover a missing service credential, a cutoff too close to start and zero required idle Machines.

### T019, T023–T025 — Visitor V2

Alex’s original room-01 question was “Who was watching before the first guess?” at 5.2 s. Jo used the visible Add to Box controls. The test held each delivery until the last tab closed, lost the simulated upload acknowledgement, and restarted the service between arrivals. It checked the database before returning each time. These are **immediate arrival jobs**.

| Order and browser | Redacted completion times on 31 December UTC | Outcome |
| --- | --- | --- |
| Beside the board, then Across the table, desktop | 07:55:41.480 and 07:55:44.808 | seat-02 left zero reviews and an uncertain result. seat-01 created one review tied to the original ID. Jo previewed 4–10 s, confirmed and shared six seconds, then revoked. |
| Across the table, then Beside the board, emulated phone | 07:55:45.993 and 07:55:47.874 | First arrival made one original-wish review. The later arrival found no open wish and made no duplicate. Jo declined. A stale decision from another tab failed. |
| Delivery blocked, then cancel on desktop or expire on phone | Before releasing the delayed response | Zero reviews and zero search effects after release. After retirement the simulated folder and index both held zero items, and the slot became available. |

The **scheduled visitor run** closed the page, stopped the service and staged seat-01 through the private fixture helper. No browser add, queue row or review existed. After a simulated 901 s advance, the restarted service accepted `infra/demo-schedule.mjs --visitors` from a separate Node process over a private Windows pipe. The hosted implementation uses a Unix socket. This tests an independent invocation against the running listener. It does not demonstrate a Sprite cold start.

On the desktop the page closed at 07:55:40.156. In the advanced clock, the scheduled scan ran 08:10:41.792–08:10:42.811, the aggregate finished at 08:10:42.818 and pre-return inspection finished at 08:10:43.310. Both browser projects recorded one scheduled scan, zero queued, zero deferred and one original-wish review. A second invocation recorded zero new scheduled scans. The contract rejected simulated version 22 in place of 21, counted one plan, and located the second camera’s instant within 100 ms of 7.2 s. Retirement removed the simulated vectors and file. No raw provider response or file ID appears in a shared history.

The UI walk used fresh profiles for account return, visible role switching and Enter on the history control. Reviewed desktop and narrow captures for the mark, question, source, timing, trigger, retry, expiry, cancellation and private review boundary. See `preflight.log`, `preflight/*/{return,scheduled-visitor,private-history,scheduled,waiting}.png`, `socket.log` and `natural.log`.

### Hosted V2 — Live Fly, Box, Pinecone and Sprite checks (31 December 2026 UTC)

Authorized live scope: production rollout of `f5d9fbc` (release 19) with dedicated wake credential, plus a private Sprite trial capped at $2 additional spend within the $10 overall ceiling and 20 new planner attempts, stopping within 3 hours.

#### T022 — Production Fly release 19 cold wakes

- Pre-rollout stopped-volume snapshot `vs_90O2gez6GDvXU0L8l0pN1` (137 MiB) created for `vol_vzgkm7kj738nep9r` (`countershot_data`). Dedicated `COUNTERSHOT_WAKE_TOKEN` staged on Fly app `countershot`. Release 19 deployed via push of `f5d9fbc` to `main`.
- Initial authenticated wake completed 12 items with 0 deferred. Two independent cold wakes ran from the local workstation via `infra/workspace-schedule.mjs` (`quarter.log`, `hour.log`):
  - `08:45 UTC`: Machine `stopped` at `08:44:44Z` (idle since `08:34:46Z`) -> woke `08:45:01Z`, completed `12` items (`0` deferred, `0` retired, `0` recovered, `nextDue: 0`) in `7,704 ms` (1 attempt) -> returned to `stopped` at `08:50:46Z` (~5m45s stop tail).
  - `09:00 UTC`: Machine `stopped` at `08:59:44Z` -> woke `09:00:02Z`, completed `12` items (`0` deferred, `0` retired, `0` recovered, `nextDue: 1798705800000`) in `9,447 ms` (1 attempt) -> returned to `stopped` at `09:06:29Z` (~6m27s stop tail).
- No permanent external cron host was installed. Live failed-planner startup was not forced on production (covered by local entry-point test in `entry.log`). Fly billing/invoice figures may lag.

#### T023 — Private Sprite `countershot-demo` with Box, Pinecone, planner and Fly automation

- Verified package fingerprint `d722c896d410a501d083abf7f4b6ff7913108dc9d1e6b752d0e07ea8f835e21a`, connector bindings, empty private visitor Box folders, and disposable marker active and Trash removal via temporary Box cleanup OAuth (`auth2.log`).
- **Scheduled cold-wake run (`scheduled-ui.log`, `stage.log`, `audit.mjs`, `receipts.jsonl`)**: Two live planner calls (`208/11` and `210/11` tokens; ledger 30 -> 32). Saved original room-01 wish (`b2b867531589`, 5.2 s) and closed Chrome (`08:36:27Z`). Stopped listener, staged `seat-01` directly to Box (`staged: 1, queued: 0, reviews: 0`), suspended Sprite. Fly Sprite automation `us2-check-0845` woke `countershot-demo` at `08:45:00Z`, ran `infra/demo-schedule.mjs --visitors`, finished `08:45:22Z` (`exit 0`), returned to `cold`, and was then deleted (`0` automations remaining). Pre-return inspection verified Box version ref `3894334a89c0`, `4` searchable Pinecone windows in private namespace `ff2c8cba9854`, `1` scheduled scan (`08:45:13.220Z–08:45:22.468Z`), aggregate receipt `{"started":1798706712583,"queued":0,"scheduled":1,"deferred":0,"finished":1798706722504}`, and `1` pending review on the same wish at `7,190 ms` (`shift_ms: 3190`, `support_count: 8` vs 7.2 s cue). Repeat wake (`1798706782587–1798706782590`) did zero extra work (`scheduled: 0, queued: 0, deferred: 0`). Chrome return confirmed Alex's `Scheduled check` history, Jo's private review, 4–10 s preview with sound, 6 s share, and revocation (`passed scheduled`). Slot retired cleanly (`remaining slots 0, holds 0`).
- **Immediate arrival wrong-then-right (`forward-ui.log`, `orders.log`)**: Two live planner calls (`208/11` and `210/11` tokens; ledger 32 -> 34) on wish `ac02fb1a137f`. Wrong take (`seat-02`) added via UI and browser closed (`08:47:57Z`) -> `4` Pinecone windows, wish `incomplete`, `0` reviews. Right take (`seat-01`) added via UI and browser closed (`08:48:31Z`) -> Box version refs `4536e53d81a0` and `05b5aef5b04c`, `8` Pinecone windows in `ca99286d5a42`, `1` pending review on the same wish at `7,190 ms`. Jo declined in Chrome (wish `closed`, `0` pending reviews); Alex saw `This view isn't available` with decline reason hidden (test script stopped on `View history` locator assertion after `401 api/events`).
- **Unresolved planner attempt #35 and halt (`reverse-ui.log`)**: A concurrent phone-viewport session hit `500 api/demo` during preparation, leaving `ai-trial.sqlite` at `35` attempts, `1` unknown (`input IS NULL`, no usage receipt), `0` holds. Per `docs/operations.md`, new visitor planner calls were halted immediately and all slots retired (`0` remaining). Checking V98Router usage logs returned `No Logs Found` for both day and week windows.
- **Teardown and final state (31 December 2026, ~09:13–09:14 UTC)**:
  - Local `fly sprites proxy -s countershot-demo 4397` tunnel stopped.
  - Both private visitor Box folders (`5cd735c17144`, `01603be963f8`) verified empty (`0` items). Box root verified at exactly the `6` expected folders; the 2 non-visitor retained folders (`2aa63c4c6cb8`, `cee30730cb7a`) still hold their 1 prior file each, untouched. Account Trash verified at `0` items total (`0` in visitor folders).
  - Pinecone `describe_index_stats` confirmed `totalRecordCount=0` across all `15` namespaces (including `ff2c8cba9854` and `ca99286d5a42`, both `0`).
  - Temporary Box cleanup OAuth (`cleanup-oauth.json`) passed identity check, `POST /oauth2/revoke` returned HTTP `200`, read-back `GET /2.0/users/me?fields=id` returned HTTP `401`, and `cleanup-oauth.json` was unlinked.
  - Removed temporary US2 staging files (`countershot-us2-d722c896`, `us2`, `us2-visitors.json`, `us2-inventory.mjs`, `us2-oauth-marker.json`, `us2-box-auth.mjs`, `us2-d722c896.tar.gz`) while preserving `ai-trial.sqlite` (`35` attempts, `1` unknown, `0` holds), `visitors/STOP`, `providers.json`, and `retained-folders.json`.
  - Restored `countershot-demo` outbound network policy from `dist/demo-policy.json` (`allow countershot.invalid` only; `api.box.com` removed). Confirmed `0` automations. Suspended `countershot-demo`; all 5 Sprites (`countershot-a/b/c/demo/planner`) confirmed `suspended`. Production Machine `8ed5244a76e678` is on release `19` (`stopped` at `09:06:29Z`; auto-started `09:10:47Z` during the `09:14Z` check, likely from external traffic).
  - Final Sprite monthly spend-limit estimates (before credits, subject to lag): `countershot-a` `$0.16 / $1.00`, `countershot-b` `$0.17 / $1.00`, `countershot-c` `$0.15 / $1.00`, `countershot-demo` `$0.13 / $0.65`, `countershot-planner` `$0.02 / $0.10`. `fly sprites usage countershot-demo` (partial 24 h window `2026-12-30 09:14` to `2026-12-31 09:14 UTC`): `359.4 cpu-s`, `1.212 GiB-h` memory, `1.094 GiB-h` hot storage, `20.669 GiB-h` storage, `2.1 GiB` ingress, `2.8 GiB` egress.

### Live evidence still required

T025 stays open for two narrow hosted gaps:

- Reconcile unreceipted planner attempt `#35` in `ai-trial.sqlite` (with invoice/provider confirmation) before running hosted visitor reverse-order, cancel, and expire flows on a fresh temporary cleanup grant.
- Run a hosted account UI arrival-and-return walkthrough on release 19 using a disposable or operator-signed-in Box-linked account (cold wakes themselves passed in T022). Keep `STOP` in place and no permanent scheduler installed until those checks are authorized.

### US2 verification history

- The first `npm run verify:affected` passed 335/335 in 269.32 s, before the additional outage, expiry and scheduler cases. The quick suite passed 33/33 during iteration. See `affected.log` and `quick3.log`.
- `npm run verify:full` passed 339/339 in 279.30 s with 69 unit, 19 infrastructure, 70 contract, 111 integration and 70 Chrome cases. This preceded the final entry-point test and expanded restore and personal history assertions. The updated focused runs passed 8/8 Chrome in 32.4 s, 2/2 upgrade and 7/7 planner contracts. See `full.log`, `preflight.log`, `upgrade.log` and `entry.log`.
- `npm run verify:browser` passed 69/70 in its standalone run. The existing laptop T109 stalled-media case reached its 48-second timeout. Both waiting and retry captures existed. The error report did not identify a failed assertion or root cause. See `browser.log`, `standalone-browser.json` and `standalone-t109/`. No timeout, concurrency limit or acceptance threshold was relaxed.
- The first clean-room snapshot under `dist/verification/fe742b089d45463a996481accea9286f/` passed build, types, lint, 69 unit, 19 infra, 71 contract and 111 integration cases. Chrome passed 67/70. Three T109 playback cases timed out (desktop delayed decoder, phone stalled and phone reopen). See `release.log`. The prior desktop stalled case passed with tracing in 22.1 s in `t109.log` and `trace/`.
- A separate saved-wish test reproduced shutdown waiting beyond three seconds on a preconnected TCP socket with no HTTP request. This can hold a retiring worker’s store open. The local listener now tracks connections until their first request and destroys only unused ones on shutdown. The new test passed in about one second including fixture setup. The recovery tests passed 3/3 and quick verification passed 33/33. See `idle-red.log`, `idle-green.log` and `quick-final.log`. The earlier timeouts lacked enough diagnostics to attribute them all to this issue.
- `npm run verify:affected` passed **340/340** in 285.60 s with 69 unit, 19 infrastructure, 71 contract, 111 integration and 70 Chrome cases. Zero flaky or skipped browser cases. This run started before the idle-connection fix. See `affected-final.log`.
- **Final clean-room check passed 341/341** for implementation `1c43d2e` on local main. `npm run verify:release` ran 08:10:46–08:16:03 UTC. All 379 input hashes matched the workspace. Snapshot `8D233C2273DCE84D35574F4FD4CB3EB14A3AF8B961C7BF28C6BF014383349E62` passed dependencies, builds, typecheck, lint, 69 unit, 19 infrastructure, 71 contract, 112 integration and 70 Chrome cases at 3+3. Browser time was 220.1 s with zero skipped or flaky cases. See `release-final.log` and `dist/verification/dc2a76df77884779bdcfd4f532901bbc/results.json`. This command verified a local snapshot only.
- The final standalone `npm run verify:browser` rerun also passed **70/70** in 210.40 s, with zero failures, flaky cases or skips. See `browser-final.log`.
