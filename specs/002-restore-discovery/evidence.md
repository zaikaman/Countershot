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

## Final local verification

`npm run verify:affected` expanded to the full suite because scripts/test-runner.ts changed. December 31, 05:56:20–06:00:25 UTC, 244.07 s, five build cache hits. Lint and web typecheck passed. Unit 69/69, infrastructure 18/18, contract 65/65, integration 107/107 and browser 62/62 passed (**321/321**). Chrome laptop and phone projects ran in balanced 3+3 groups with zero flaky or skipped cases. This includes all six initial failures. Logs and stage data are in ignored dist/restore-002/affected.log and affected-profile.json. The final quick check after removing the temporary probe rebuilt the server and passed lint, web typecheck and 33/33 in 2.94 s.

Scope review found only tests, test tooling and documentation. No constitution exception, production changes, new dependencies, schema change or live rollout. The full baseline and the expanded affected run were workspace checks. No clean-room release certification. The numbered tasks from T009 onward match the starting revision.
