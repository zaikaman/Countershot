# Implementation Plan: Countershot — Find another view

**Branch**: `main` | **Date**: 2026-12-27 | **Spec**: [Find another view](spec.md)

**Input**: [Feature requirements](spec.md), [Countershot brief](../../IDEA.md) and the builder's React, Vite, Node.js, Express, Fly.io and AI configuration preferences (consolidated from Vercel/Heroku to Fly.io on 2026-12-27 UTC).

## Summary

The deployment table below describes the original three-service pair and isolated exercise. See the [current deployment boundaries](../../docs/release-audit.md#which-service-makes-each-decision) and [contract precedence](../../docs/contracts.md#which-contract-applies) for the account workspace, required planning service and separate visitor Sprite. New account and visitor searches require a valid model plan. The old optional planning behavior is confined to the original exercise and explicitly configured legacy or test paths.

Let Alex select the moment Dad laughs, find the same instant in Jo's separately owned recording and watch only the seconds Jo approves. A saved wish can succeed after sleep when Jo adds a recording to Box. With separate approval Jo can save an excerpt or a synchronized film in Box.

Keep one TypeScript application and two deployment contexts on Fly.io. Private discovery runs on three Fly.io Sprites with both the Box and Pinecone connectors. A separate isolated Fly App Machine (`countershot-sample`) hosts the public exercise on one origin. Follow the [event brief](../../IDEA.md#2-what-we-are-trying-to-win) and [discovery and export contract](contracts/discovery-export.md). No footage, benchmark, provider compatibility, deployment or award eligibility is assumed.

## Technical Context

| Area | Decision |
| --- | --- |
| Language and runtime | TypeScript in strict mode, Node.js 24 LTS, npm lockfile. Use a supported patched 24.x release and verify the same version on Windows and Linux |
| Primary dependencies | React 19, Vite, Express 5, FFmpeg and FFprobe 8, fft.js for spectral analysis. Use Node fetch, worker threads and built-in SQLite. Verify versions and licenses before locking |
| Storage | SQLite and private files per Sprite. A holds wishes and sources, B holds imports, mappings, cuts and save receipts, C holds scoped queries. Pinecone holds scoped B window descriptions. Box holds Jo's originals and separately authorized outputs. One disposable sample store per visitor on an isolated Fly App Machine |
| Testing | Node test runner for compiled TypeScript, real SQLite and FFmpeg integration tests, HTTP contract suites, Playwright Chrome or Edge, physical phone and independent device trials |
| Target platform | PowerShell development on Windows. Sprites 2 on Linux. Same-origin owner apps. Separate isolated Fly App Machine serving the static sample UI and `/sample/api/*` on one HTTPS origin |
| Project type | Web application with two persistent personal agents, one comparison service and an isolated visitor mode |
| Performance | At least 18/20 first-pass fused window hits at 20 and 18/20 correct final proposals. Zero false acceptances of 20. Accepted supported errors below 100 ms. At least 95 of 100 fixed prepared searches under three seconds including both provider and rival checks. Report cold and human latency separately |
| Scope | One linked pair, small opted-in collection, normal-speed H.264/AAC MP4 under 30 MiB per clip. Eight-second initial selection, seven-day default, 15-minute scheduled scans. One current review per wish |
| Constraints | Human confirmation, live grants, separate save permissions and verified deletion. No generated media, automatic identity claims, global archive access or arbitrary public uploads. Defer transcript search, extra partners and notifications |

### Deployment and data flow

| Runtime | Responsibilities | Permitted reach |
| --- | --- | --- |
| A · countershot-a | Express serves Alex's Vite build, source player, goal, window selection, optional AI, playback relay and temporary authorized composite | C query API, B exchange for scoped reads, decisions and authorized film transfer, optional authorized model |
| B · countershot-b | Express serves Jo's Vite build, scheduled and manual scans, scoped retrieval, preview, trim, release and verified saves | Box and Pinecone gateways, C comparison API, A status service |
| C · countershot-c | Match relative sound landmarks, check competing lags and expire queries | Respond to scoped callers. No provider access, raw clips or owner services |
| Fly App · countershot-sample | Interactive visitor exercise with the same analysis, consent and rendering code, serving `dist/web-sample` and `/sample/api/*` same-origin | Only cleared fixtures and disposable visitor state. No Sprite connectors, private network grants, credentials or connections to A, B or C |

A sends C bounded timed features and B a separately approved request and alias. B indexes its eligible windows through Pinecone. B requests an untimed query from C, retrieves likely windows, then verifies timing through C with a full rival check. A scheduled Box scan can revive a saved wish while browsers are closed. Only Jo can confirm a view. A relays the exact approved cut with live checks on each action and read. Loss of permission stops playback within the two-second lease. No durable second copy at A.

Jo separately chooses whether to keep anything. For a composite Jo permits a temporary render on A. Alex explicitly approves sending the exact film to Jo, who reviews and confirms those bytes before B writes to a separate private Box folder. An excerpt alone needs Jo's separate save decision. Verify both formats through read-back. Delivered files survive grant revocation.

The owner agents choose their next permitted action from evidence and durable state. Preserve `AI_MODEL`, `AI_API_KEY` and `AI_BASE_URL` for optional server-side planning on A using an OpenAI-compatible endpoint. Get opt-in before any external summary. Keep direct model keys separate from the two connector gateways, which supply their own authorization. The model cannot identify subjects, select recipients or release footage. See [agent rules](contracts/agent-media.md) and [research decisions](research.md).

## Constitution Check

### Before research — pass

- **Code quality** — Reuse one typed Node application with role-specific entry points. Justify the media tools and each external dependency against the brief. Reject invalid inputs explicitly.
- **Testing** — Plan deterministic unit checks for timing, permission and retry limits, integration tests across owner, storage, matcher, Pinecone and Box boundaries, plus browser tests with cleared fixtures. Real deployment and independent recordings require separate evidence.
- **Maintainability** — One feature on main. Assign paths and dependencies to every stage. Separate media, human decisions and agent policy. Keep the public sample isolated.
- **Privacy and consent** — C receives only scoped timed features. B may use the approved projection for retrieval. Separately bind the reviewed cut, playback grant and single-use save decisions. Disclose provider access and permanent files. Fail closed on change. No exception requested.

### After Phase 1 design — pass

| Gate | Evidence and remaining implementation check |
| --- | --- |
| Code quality | [Research](research.md) bounds each dependency. [HTTP errors](contracts/http.md) distinguish unavailable access, input errors, ambiguity and empty results. Smoke-test runtime compatibility before release |
| Testing | The verification matrix below covers unit, integration, browser and deployment risks. Test only with synthetic or cleared inputs. Never count a simulated wake, local file or target as live proof |
| Maintainability | The [data model](data-model.md) assigns a single authority per record. The [HTTP contract](contracts/http.md) and [media rules](contracts/agent-media.md) define the boundaries. Stages below name concrete paths and dependencies |
| Privacy and consent | [Lifecycle and deletion](data-model.md#recovery-and-deletion) cover expiry, preview removal, stale approvals and original preservation. Restrict both connectors to B, disclose operator access and broad account scope, and isolate visitors. Verify actual deletion and each denial |

The post-design review includes the complete task-to-file manifest, bounded live playback permissions, scoped comparison checks, controlled cleanup and measured recovery tests. Both gates assess the design. Implementation tests remain pending. No constitutional exception is needed.

## Project Structure

### Documentation (this feature)

```text
specs/001-find-another-view/
  spec.md
  checklists/requirements.md
  plan.md
  research.md
  data-model.md
  contracts/
    http.md
    agent-media.md
    discovery-export.md
  quickstart.md
  tasks.md
```

### Source Code (repository root)

The plan uses the following owners to avoid implementing a policy twice. The runtime data model, HTTP contract and media contract are normative inputs. Use the build and test order in the [quickstart](quickstart.md).

| Owner | Responsibilities and dependencies |
| --- | --- |
| `server/main.ts`, `server/worker.ts`, `server/sample-main.ts` | Compose role-specific routes, the B scan and all-role maintenance, or a separate fixture runtime. Owner HTTP and workers share local persistence. Never import operator clients into the visitor bundle |
| `shared/timing.ts` and `shared/placement.ts` | Timing owns interval math. Placement uses it on A only to restore absolute time. B works on request-relative offsets. See [wire coordinates](contracts/agent-media.md#wire-coordinates) |
| `server/store/events.ts` | Own the event envelope, acknowledgment and receipt protocol. State changes and outgoing events commit in one local transaction. Follow [revision ownership](data-model.md#revision-and-recovery-protocol) |
| `server/store/jobs.ts` | Sole retry budget, lease and scheduling policy. `server/agent/recovery.ts` classifies provider failures. Paid decision uncertainty stays in `server/store/decisions.ts` and suspends paid work only |
| `server/store/cleanup.ts` | Sole deletion executor. Close, revoke, sample reset and worker maintenance enqueue or invoke it. Deny immediately. Verify removal within 15 minutes using [removal evidence](data-model.md#removal-evidence) |
| `server/consent/authorize.ts` | Shared live version, consent and grant checks for decisions, protected media and [buffered playback](contracts/http.md#playback-authorization). B verifies even cached Box membership before comparison through the same eligibility checks |
| `server/media/compare.ts` | Own spectral scoring under [calibration rules](contracts/agent-media.md#calibration-and-measurement). B merges contenders across batches. Raw waveform comparison stays in `scripts/baselines.ts` outside deployed services |
| `server/config.ts` | Validate operator settings and the [initial budgets](contracts/agent-media.md#initial-resource-limits), importing proof-compatible defaults from `server/media/limits.ts`. Only A accepts direct AI credentials |
| `shared/contracts.ts` | Type and validate browser-safe payloads. Route modules execute the [HTTP contract](contracts/http.md). The web client handles credentials, polling and errors, while the player owns only local playback state |
| `server/media/projection.ts`, `server/agent/retrieve.ts` | One deterministic projection on B and C. B orchestrates the Pinecone shortlist, expansion and all-version rival check. Fixture-only substitution is explicit |
| `server/integrations/pinecone.ts`, `server/integrations/box-upload.ts` | B-only document operations and new-file upload with read-back. Use operator-selected gateways, never provider keys in the app |
| `server/consent/saves.ts`, `server/store/saves.ts` | Separate exact approvals, dispatch state and uncertain write reconciliation. No inference from playback |

### Authoritative path manifest

These 201 distinct repository paths are the ordered task targets in [tasks.md](tasks.md). The first task owns the initial change and later tasks extend that file. Phase dependencies follow the [dependency graph](tasks.md#dependencies-and-execution-order). Serialize writers to the same path. Before changing work assignment, update both lists and compare the path and task pairs in both directions. Generated build output and private operator data never belong in this manifest.

#### Build settings and entry points

| Repository path | Owning tasks in delivery order |
| --- | --- |
| `.dockerignore` | T002 |
| `.env.example` | T011, T200 |
| `.gitignore` | T002 |
| `README.md` | T185, T193 |
| `eslint.config.js` | T010 |
| `package-lock.json` | T007 |
| `package.json` | T007, T012, T038, T063 |
| `playwright.config.ts` | T010 |
| `server/config.ts` | T031, T200 |
| `server/main.ts` | T042, T081, T104, T145, T205, T212, T147 |
| `server/sample-main.ts` | T158 |
| `server/worker.ts` | T139, T205, T212, T147 |
| `tsconfig.json` | T008 |
| `tsconfig.server.json` | T008 |
| `tsconfig.web.json` | T008 |
| `fly.sample.toml` | T164 |
| `web/index.html` | T009 |
| `web/vite.config.ts` | T009, T162 |

#### Shared types and time mapping

| Repository path | Owning tasks in delivery order |
| --- | --- |
| `shared/contracts.ts` | T036, T089, T200, T209 |
| `shared/placement.ts` | T110 |
| `shared/timing.ts` | T019 |

#### Store and durable work

| Repository path | Owning tasks in delivery order |
| --- | --- |
| `server/store/cleanup.ts` | T069, T097, T139, T203, T209 |
| `server/store/database.ts` | T032 |
| `server/store/decisions.ts` | T129 |
| `server/store/events.ts` | T034 |
| `server/store/features.ts` | T060 |
| `server/store/grants.ts` | T090 |
| `server/store/history.ts` | T035 |
| `server/store/jobs.ts` | T033 |
| `server/store/pairs.ts` | T058 |
| `server/store/reviews.ts` | T089 |
| `server/store/sample.ts` | T157 |
| `server/store/scans.ts` | T126 |
| `server/store/schema.sql` | T032, T058, T059, T060, T089, T090, T126, T129, T203, T209 |
| `server/store/wishes.ts` | T059, T155 |

#### Audio, video and analysis

| Repository path | Owning tasks in delivery order |
| --- | --- |
| `server/media/analysis-worker.ts` | T062 |
| `server/media/audio.ts` | T022 |
| `server/media/captions.ts` | T073 |
| `server/media/compare.ts` | T063 |
| `server/media/cut.ts` | T091 |
| `server/media/features.ts` | T061 |
| `server/media/import.ts` | T072 |
| `server/media/limits.ts` | T020 |
| `server/media/probe.ts` | T021 |
| `server/media/process.ts` | T020 |
| `server/media/thresholds.json` | T063, T201 |
| `server/media/verify-cut.ts` | T092, T210 |

#### Consent and release

| Repository path | Owning tasks in delivery order |
| --- | --- |
| `server/consent/authorize.ts` | T096, T135 |
| `server/consent/decisions.ts` | T094 |
| `server/consent/grants.ts` | T095 |
| `server/consent/reviews.ts` | T075, T093 |
| `server/consent/revoke.ts` | T097 |

#### HTTP and session handling

| Repository path | Owning tasks in delivery order |
| --- | --- |
| `server/http/captions.ts` | T073 |
| `server/http/collection.ts` | T141, T205 |
| `server/http/comparison.ts` | T064, T201 |
| `server/http/consent.ts` | T071, T200 |
| `server/http/errors.ts` | T036 |
| `server/http/grants.ts` | T099 |
| `server/http/middleware.ts` | T040 |
| `server/http/owners.ts` | T042, T074, T081, T104, T141, T145 |
| `server/http/peers.ts` | T041, T070, T100, T128, T140, T212 |
| `server/http/recordings.ts` | T072 |
| `server/http/reviews.ts` | T075, T098 |
| `server/http/sample.ts` | T159, T160 |
| `server/http/session.ts` | T039 |
| `server/http/wishes.ts` | T074, T100, T110, T140 |

#### Agent and integrations

| Repository path | Owning tasks in delivery order |
| --- | --- |
| `server/agent/candidates.ts` | T065, T204 |
| `server/agent/close.ts` | T069 |
| `server/agent/enroll.ts` | T128 |
| `server/agent/index.ts` | T136, T203 |
| `server/agent/model.ts` | T130, T131 |
| `server/agent/policy.ts` | T066, T131 |
| `server/agent/recovery.ts` | T138 |
| `server/agent/scan.ts` | T137, T204, T211 |
| `server/agent/search.ts` | T068, T204 |
| `server/agent/wishes.ts` | T067, T127 |
| `server/integrations/box-download.ts` | T134 |
| `server/integrations/box.ts` | T132, T133, T135, T211 |

#### Owner and visitor UI

| Repository path | Owning tasks in delivery order |
| --- | --- |
| `web/src/BothSides.tsx` | T114 |
| `web/src/Captions.tsx` | T073, T115 |
| `web/src/Collection.tsx` | T143, T205 |
| `web/src/Evidence.tsx` | T116 |
| `web/src/FollowUp.tsx` | T142 |
| `web/src/Library.tsx` | T077 |
| `web/src/Pairing.tsx` | T076, T143, T205 |
| `web/src/PlayerControls.tsx` | T115 |
| `web/src/RequestMoment.tsx` | T078, T144 |
| `web/src/ReviewActions.tsx` | T102 |
| `web/src/ReviewCut.tsx` | T101 |
| `web/src/ReviewInbox.tsx` | T080, T103 |
| `web/src/Sample.tsx` | T161, T166 |
| `web/src/SharedViews.tsx` | T103, T114 |
| `web/src/WishStatus.tsx` | T079, T142 |
| `web/src/client.ts` | T046, T213, T161 |
| `web/src/main.tsx` | T009, T046, T080, T081, T104, T145, T213, T162 |
| `web/src/playback.ts` | T111, T112 |
| `web/src/styles.css` | T046, T117, T213 |
| `web/src/usePlayback.ts` | T113 |

#### Build, proof, fixtures and operations

| Repository path | Owning tasks in delivery order |
| --- | --- |
| `fixtures/cleared/manifest.json` | T018, T156 |
| `infra/preflight.ps1` | T025 |
| `infra/runtime.Dockerfile` | T147 |
| `infra/runtime.Dockerfile.dockerignore` | T147 |
| `infra/rehearse.ps1` | T147 |
| `infra/sample.ps1` | T167, T168 |
| `scripts/inspect.ts` | T025, T147, T149, T151, T152, T215, T216 |
| `tests/integration/operator.test.ts` | T025, T147, T149, T151, T215 |
| `infra/sample.Dockerfile` | T163 |
| `infra/sprites.ps1` | T047, T147, T150 |
| `infra/verify.ps1` | T048, T148, T215 |
| `scripts/baselines.ts` | T023 |
| `scripts/benchmark.ts` | T177 |
| `scripts/bootstrap.ts` | T038 |
| `scripts/calibrate.ts` | T063 |
| `scripts/dev.ts` | T043 |
| `scripts/evaluate.ts` | T174 |
| `scripts/fixtures.ts` | T018, T156 |
| `scripts/proof.ts` | T024 |
| `scripts/reconcile-model.ts` | T145 |
| `scripts/release.ts` | T147 |
| `scripts/run-tests.ts` | T012 |
| `scripts/verify.ps1` | T179 |

#### Unit and contract checks

| Repository path | Owning tasks in delivery order |
| --- | --- |
| `tests/contract/box.test.ts` | T121, T208 |
| `tests/contract/comparison.test.ts` | T053, T199 |
| `tests/contract/follow-up.test.ts` | T120 |
| `tests/contract/grants.test.ts` | T084 |
| `tests/contract/http.test.ts` | T029 |
| `tests/contract/model.test.ts` | T122 |
| `tests/contract/pairs.test.ts` | T050 |
| `tests/contract/placement.test.ts` | T107 |
| `tests/contract/recordings.test.ts` | T051 |
| `tests/contract/reviews.test.ts` | T083 |
| `tests/contract/roles.test.ts` | T028 |
| `tests/contract/sample.test.ts` | T153 |
| `tests/contract/wishes.test.ts` | T052 |
| `tests/unit/benchmark.test.ts` | T177 |
| `tests/unit/config.test.ts` | T026 |
| `tests/unit/evaluate.test.ts` | T169 |
| `tests/unit/features.test.ts` | T055 |
| `tests/unit/jobs.test.ts` | T030 |
| `tests/unit/placement.test.ts` | T106 |
| `tests/unit/playback.test.ts` | T108 |
| `tests/unit/policy.test.ts` | T054 |
| `tests/unit/proof.test.ts` | T017 |
| `tests/unit/timing.test.ts` | T015 |

#### Integration, browser and infrastructure checks

| Repository path | Owning tasks in delivery order |
| --- | --- |
| `tests/browser/follow-up.spec.ts` | T125, T205, T216 |
| `tests/browser/owners.spec.ts` | T109 |
| `tests/browser/request.spec.ts` | T057 |
| `tests/browser/review.spec.ts` | T088 |
| `tests/browser/sample.spec.ts` | T155, T168 |
| `tests/browser/session.spec.ts` | T044 |
| `tests/infra/preflight.Tests.ps1` | T025 |
| `tests/infra/provision.Tests.ps1` | T045 |
| `tests/infra/release.Tests.ps1` | T148 |
| `tests/infra/schedules.Tests.ps1` | T150 |
| `tests/integration/bootstrap.test.ts` | T037 |
| `tests/integration/boundaries.test.ts` | T170 |
| `tests/integration/cleanup.test.ts` | T087 |
| `tests/integration/closure.test.ts` | T124 |
| `tests/integration/cut.test.ts` | T085 |
| `tests/integration/probe.test.ts` | T016 |
| `tests/integration/release.test.ts` | T086 |
| `tests/integration/resume.test.ts` | T123 |
| `tests/integration/sample-deploy.test.ts` | T165 |
| `tests/integration/sample-isolation.test.ts` | T154 |
| `tests/integration/search.test.ts` | T056 |
| `tests/integration/store.test.ts` | T027 |
| `tests/support/cluster.ts` | T043 |

#### Documentation and evidence

| Repository path | Owning tasks in delivery order |
| --- | --- |
| `docs/architecture.md` | T172 |
| `docs/contracts.md` | T013 |
| `docs/demo.md` | T188, T189 |
| `docs/deployment.md` | T004, T025, T147, T148, T149, T216, T167 |
| `docs/device-checks.md` | T118, T181 |
| `docs/evaluation.md` | T063, T171, T173, T175 |
| `docs/event.md` | T003 |
| `docs/operations.md` | T183, T196 |
| `docs/privacy.md` | T180 |
| `docs/readiness.md` | T001, T014 |
| `docs/recording-guide.md` | T005 |
| `docs/release.md` | T166, T175, T182, T186, T191, T196 |
| `docs/results.md` | T006, T025, T049, T082, T105, T119, T146, T206, T214, T151, T152, T215, T216, T168, T176, T177, T178, T187 |
| `docs/submission.md` | T192, T193, T194, T195 |
| `specs/001-find-another-view/contracts/agent-media.md` | T013 |
| `specs/001-find-another-view/contracts/http.md` | T013 |
| `specs/001-find-another-view/quickstart.md` | T184 |

#### Discovery and export additions

| Repository path | Owning tasks in delivery order |
| --- | --- |
| `server/agent/retrieve.ts` | T204 |
| `server/consent/saves.ts` | T209 |
| `server/http/saves.ts` | T212 |
| `server/integrations/box-upload.ts` | T025, T211 |
| `server/integrations/pinecone.ts` | T202 |
| `server/media/keepsake.ts` | T210 |
| `server/media/projection.ts` | T201 |
| `server/store/saves.ts` | T209 |
| `server/store/windows.ts` | T203 |
| `specs/001-find-another-view/contracts/discovery-export.md` | T013 |
| `tests/browser/keepsake.spec.ts` | T213 |
| `tests/contract/pinecone.test.ts` | T198 |
| `tests/contract/saves.test.ts` | T207 |
| `tests/integration/discovery.test.ts` | T199 |
| `tests/integration/keepsake.test.ts` | T208 |
| `tests/unit/projection.test.ts` | T197 |
| `web/src/Keepsake.tsx` | T213 |

**Structure decision** — A single root build compiles shared contracts and role-specific server entry points. The Vite build imports browser-safe types only. Each listener mounts an explicit route set. Restrict static serving to web assets. Use separate storage roots outside version control. The sample image contains only the fixture entry point, its required modules and cleared media.

## Delivery sequence and verification

| Stage and dependency | Proposed work and exit evidence | Coverage |
| --- | --- | --- |
| 1. Prove alignment first | Set ignore rules and runtime scripts. Build `scripts/proof.ts`, `server/media/probe.ts` and `scripts/baselines.ts`. At T025 run the early service, Box and Pinecone preflight documented in the [quickstart](quickstart.md). Verify both offset signs, zero, partial overlap, silence, repeated speech and exclusive ends in `tests/unit/timing.test.ts`. Three real pairs within 100 ms and three negatives refused before expanding | FR-003–005, SC-001 |
| 2. Establish ownership after the timing proof | Add `server/http/session.ts`, `server/agent/wishes.ts`, `server/agent/policy.ts`, `server/http/peers.ts`, `server/store/schema.sql`, `server/media/features.ts` and `infra/sprites.ps1`. Test separate sign-ins, opt-ins, no raw media at C and denial of owner routes in `tests/contract/roles.test.ts`. Use T025 receipts to check the deployment plan and rerun after provisioning | FR-001–006, SC-005 |
| 3. Deliver the immediate story after role separation | Implement `web/src/RequestMoment.tsx`, `web/src/ReviewCut.tsx`, `server/media/cut.ts`, `server/consent/grants.ts` and `web/src/BothSides.tsx`. Verify final bytes, dismissal, decline, stale revision, expiry, revocation and cleanup in `tests/integration/release.test.ts`. Exercise seek, stall, focus, captions and rotation in `tests/browser/owners.spec.ts` | FR-007–015, SC-005, SC-007–008 |
| 4. Local follow-up | Through T146 integrate the Box scanner and job recovery with explicit gateway doubles. Verify interrupted downloads, deduplication and model failure before hosted work | FR-016–018, SC-006 |
| 5. Retrieval before live deployment | T197–T206 integrate `server/agent/retrieve.ts` with the scoped connector, preparation, rival checks and retirement. Test filters, omitted winners and late writes | FR-021–023, SC-005, SC-010 |
| 6. Saving before live deployment | T207–T214 implement `server/http/saves.ts` and `web/src/Keepsake.tsx`. Inspect both output formats, refusals, destination changes and lost acknowledgments | FR-024–026, SC-005, SC-011 |
| 7. Private proof | T147–T152 then T215–T216 deploy the verified private build. Record an actual scheduled Box arrival, Pinecone selection and veto checks, real access denials and verified Box receipt on the same wish | FR-016–018, FR-021–026, SC-006, SC-012 |
| 8. Reproduce and freeze | Exercise the isolated sample and blocked save routes, compare live rankings and both baselines on blinded data, then verify guide, device checks and the final build before authorized publication | FR-019–020, SC-002–004, SC-008–012 |

Follow the [quickstart](quickstart.md) for the local proof and live evidence. If timing fails twice or cleared footage is unavailable, report the failure before changing product scope. If a connector is blocked, keep work pending and report the actual blockage. Use the [task list](tasks.md) after the read-only consistency check.

## Release reconciliation

1. Before the first application deployment, create a reproducible release-input manifest from application code, lockfile, runtime build settings, schema, projection version, fusion and expansion settings, threshold version, deployment configuration templates and cleared fixture digests. Record the Git revision and an input digest. Omit secrets, machine paths, score labels and mutable evidence. A documentation-only commit can refer to the same executable input digest. A deployment target must never infer success from a local checkout alone.
2. T147 and T167 embed the then-current input ID in each target and register separate per-target build digests. Record expected schemas, visible configuration fingerprints, access policies, automation definitions and fixture checksums privately. Read the actual values from A, B, C and `countershot-sample`'s readiness endpoint and static build descriptor using operator credentials where necessary. Publish only a nonsecret build ID. Detect absent, cached, mixed and incompatible releases. T148 tests this with fake descriptors.
3. After the visitor build lands, rebuild the earlier private targets from the same final inputs. At T175 freeze one candidate and run `infra/verify.ps1 -Release` before revealing held-out answers. Require a match on every target and its corresponding expected inputs. Rerun the live allow and deny probes, one scheduled discovery, live search and retirement, both approved Box formats, cleanup, two-owner approval and refusal, two-visitor isolation, media boundary and device checks on the final deployed candidate. Attach dated evidence to its identity. At T191 repeat comparison against the public URLs before signing off. T193 repeats after publication.
4. If comparison fails, block sign-off, identify the changed target, redeploy only the verified compatible candidate and rerun affected evidence. On a failed rollout, close reads and roll back code only if the current schema, consent revisions and revocation records remain safe. Never restore an older grant from a backup. Otherwise keep reads disabled and repair forward. A changed evaluation path or tuning setting after unblinding requires a new evaluation set and a new freeze. Preserve all prior failures.

The four-target comparison, receipts and rollback verification are implementation gates. No live operation or measured outcome is claimed in this plan.

## Complexity Tracking

No violations. Three private roles separate original media from comparison. The public sample has a separate lifetime and no private privileges.
