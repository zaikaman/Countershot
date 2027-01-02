# Deployment Inventory and Access Status

## January 2027 deployment

Use the [public Sprite](https://countershot-demo-2qpm.sprites.app/) for judging and the [existing account Machine](https://countershot.fly.dev/) for registration and private workspaces. The visitor rollout and restricted owner trial have separate gates. See [production evidence](../specs/004-personal-sprites/evidence.md) and [installer notes](../specs/004-personal-sprites/quickstart.md). The single managed writer, private media store and independent visitor and account automations remain in place. Keep the legacy volume frozen. Never run the one-time importer on this installation.

The default Fly endpoint on an owner worker has no application behind it. Each private agent has its own bearer, journal, schedule and USD 0.25 monthly cap. Only the shared coordinator can authorize access and publish a cut. Keep administrator tokens on the operator host only. Never add worker installation credentials to CI. Recheck the combined ledger across months before further use. The costs and shutdown decisions below are dated snapshots. The January 2 allowance covers up to USD 30 in existing Fly credits. Preserve per-service controls and separate provider budgets.

## Account library

The new account service requires an authenticated planning service on startup. Media subprocesses use a restricted environment. The public service has Box and [guest mail](private-search-and-guests.md#guest-delivery) enabled. Both remain opt-in for other installations.

On December 30, the Countershot Fly app received two dedicated user-authentication clients through Fly secrets. **Countershot Library** has only `https://countershot.fly.dev/api/box/callback` as its callback. **Countershot Exports** has only `https://countershot.fly.dev/api/box/films/callback`. Both use the Box file scopes. Neither needs Box AI or signature management. Production downloads use the explicitly approved read/write grant. The end user authorizes each client separately. The discovery code only reads Box content.

Keep the existing encryption key across deployments. Replacing the key or client ID invalidates existing encrypted grants. This deployment generated the key in memory and sent it to Fly. There is no separate operator recovery copy from this setup. A lost key requires user reconnection and reconciliation of prior grants.

1. Use a dedicated Box discovery application. Start with the read-only scope. Its exact redirect is the account HTTPS origin followed by `/api/box/callback`. Configure `COUNTERSHOT_BOX_DISCOVERY=enabled` with `COUNTERSHOT_BOX_CLIENT_ID`, `COUNTERSHOT_BOX_CLIENT_SECRET` and `COUNTERSHOT_BOX_ENCRYPTION_KEY` in private account-service settings. The key is 32 random bytes encoded as 64 lowercase hex digits. Back it up separately from the database. The binding includes the service origin and Box client ID.
2. Check the startup health response for `boxDiscovery`. A signed-in owner can connect Box in Library. The requested grant applies across that Box account. The demo account permitted listing but returned 403 for file content under `root_readonly`. Only after explicit approval, configure read and write on the discovery app and set `COUNTERSHOT_BOX_DOWNLOAD_GRANT=readwrite` on the matching service. Disconnect existing grants first. The updated dialog discloses the full scope and the server rejects stale consent. Discovery only issues GET for content. This mode is off by default. The owner selects a narrower import scope inside Countershot. The service excludes other people's files, reserved output names and output folders, and checks the parent chain and version. The signed download host receives no access token. Removing the client configuration alone cannot revoke an existing grant. Disconnect in Library before disabling the integration.
3. The [event copy procedure](event-copies.md) requires a separate export app and two more settings. Its read/write grant never replaces the discovery grant. Do not enable it on the sample or the demo. One private regular-account check used an empty Box account and two temporary grants. All test grants were revoked. Direct uploads remain available independently of Box. The production apps use separate credentials from the private tests.

## Private planning service

The account app serves profiles, private media, matching, reviews and playback. A separate authenticated Sprite runs the agent's LLM planning step. For the private competition trial the entire account backend also ran directly on a Sprite. The [production release](release-audit.md#public-account-release) uses the account Machine and a private planning Sprite.

1. Use the dedicated `countershot-planner` Sprite with authenticated URL access, no public service grants, and outbound access restricted to the internal gateway. Require both `role:planning` and `planner:countershot-planner` on the production connector in addition to the matching name prefix. Keep the demo, owner and production policies separate.
2. Fly holds the upstream API key for the `countershot-production-planning` custom API connector. The pinned origin is `https://cheapkeyai.shop` with Bearer header injection. Never put that key in the Sprite filesystem or the web process. The planner discovers the binding at boot and before every inference, rejects extra connections and refuses redirects. Only the model choice, fixed instructions and categorical timing and sound variation go to the provider.
3. The authenticated Sprite HTTP service runs `node infra/production-planner.mjs` on port 8080. Its release contains package.json, that entry point, and the compiled hosted, planner, budget, discovery, database and decisions modules. Preserve the private usage database outside the release directory. Never fork or roll back that database to restore capacity. A missing receipt blocks further dispatch until the operator reconciles provider billing. The application reserves one cent for each of 100 lifetime production attempts. The separate Sprite compute stop resets monthly. Check actual provider charges and Fly usage before extending either allowance.
4. Use a time-limited Sprites token restricted to `countershot-planner=proxy` and privilege `service.proxy`. Set the app's `COUNTERSHOT_PLANNER_URL` to the exact HTTPS Sprite origin and `COUNTERSHOT_PLANNER_TOKEN` to this proxy credential through Fly's secret store. The 816-hour proxy grant issued on December 30 expires February 2, 2027 UTC. Rotate before expiry. Verify HTTP 401 without authorization and HTTP 200 on authenticated GET `/ready` before any rollout. Readiness verifies the binding without a paid request. A separate one-time anonymous test must return a permitted action before treating inference as proven. Keep any diagnostic output free of headers and tokens.
5. New personal, friend and event angle searches require named provider permission. Refusing it leaves the library available. The owner can still browse recordings and local suggestions. The LLM chooses a permitted starting interval. Timing, rival checks, match decisions, access control, releases and deletion stay in application code. A failed plan cannot create a confirmed miss. Scheduled checks reuse the original plan. Legacy personal wishes lacking a plan require a new permission decision.
6. To stop service, suspend the planner and revoke the proxy grant if retiring it. Remove the connector only after confirming no authorized requests remain. A suspension alone can wake on an authorized request. This release requires a working planner at startup. Keep the previous image available for an authorized rollback and preserve the latest account, permission and usage data.

## Hosted workspace

The [public service](https://countershot.fly.dev/) runs on one Fly Machine in Virginia with 1 GB RAM and one encrypted 3 GB volume mounted at `/data`. The process runs as the unprivileged Node user. The public listener serves the web app and authenticated API behind Fly HTTPS. The comparison and exchange listeners bind to loopback. The service requires the planner URL and a scoped proxy token. Provider keys stay out of the app. Auto-stop pauses checks until traffic wakes the Machine. The isolated public sample and operator-managed Sprites described below have separate release procedures.

The hosted app sets `COUNTERSHOT_REGISTRATION=public` in fly.workspace.toml. New accounts can sign up without a setup code. A signed-in person can start additional connections or join a friend's via a seven-day single-use link. Every connection has independent request, review and search stores. A single membership now supports both directions. The original stores control consent and expiry. A private `reverse` directory holds the second set of search, review and grant records and references the same media files. Preserve it on backup and restore. Both people must approve searches in both directions before that directory is used. Existing connections keep their original permissions until upgraded in Partners. The directory stores account credentials, session digests, memberships and the connection used for login. A password reset invalidates all sessions. The first upgrade imports credentials from legacy role databases. Keep the entire volume together when restoring. An older single-pair image cannot interpret the new memberships.

The unified inbox reads the signed-in member's side of each active connection through `GET /api/inbox`. Each action under `/api/friends/<connection>/` uses the account's membership and the existing permission checks for that exchange. These actions preserve the login session. Sending to multiple friends uses separate requests with per-recipient retry keys. A failed recipient can be retried independently. No schema migration is required for the inbox.

The multi-angle player groups replies on the client, including older requests. It opens a separate authorized media stream for each approved reply. Playback commands have their own per-member, per-connection budget for the frequent renewals. The earliest lease expiry applies to the whole group. Revocation stops the player and clears all buffered shared sources. The owner can reopen the moment with the remaining valid replies. The requester’s private player uses the existing clips.

Group sharing adds three tables to `accounts.sqlite` for invitations, participants and preview digests. Preserve the private `shared-moments` directory alongside the database when backing up. Each person previews a separately rendered excerpt of the common interval. The group uses these same verified files after unanimous approval. Budget additional media storage for these excerpts. Unsent drafts expire after one hour. Pending and approved shares expire with the earliest contributing grant. Ending a share removes its files and leaves the one-to-one grants alone. Maintenance retries cleanup and a restart clears unfinished renders. Session playback leases are in memory and last at most two seconds. Do not restore earlier consent state without reconciling revocations.

The personal library release stores the catalog, private captions and video permissions in `accounts.sqlite`. New uploads reside under `library/<account digest>`. On first start it imports existing personal recordings from primary role stores in a transaction. The original files stay in their existing media directories. Previously eligible videos keep the original friendship as their only allowed audience. Connection consent and expiry still apply. Prior duplicate uploads remain separate to preserve captions, approvals and history. Never restore only the catalog or run an older release against this volume, since older code treats projected search records as uploads and does not enforce video permissions.

This is a small public beta. The process limits account creation, sign-in attempts, concurrent password hashing and uploads. Each account has 128 MiB for original recordings. The pool closes idle stores and admits up to 32 active connections. One machine and its 3 GB volume are shared by everyone. Monitor memory, storage, egress and rejected requests before increasing traffic. Reassess abuse controls, off-host backups and availability before expanding beyond this capacity.

### Automated releases

[GitHub Actions](https://github.com/zaikaman/Countershot/actions/workflows/ci-cd.yml) runs on branch pushes and pull requests targeting `main`. The server job installs from the lockfile, lints, type-checks, builds and runs unit, contract and integration tests. Two other jobs run Playwright in Chrome at desktop and phone sizes using temporary local accounts. Production credentials and live test origins are absent from those jobs.

After all three jobs pass on `main`, the production job builds the workspace image from the tested server artifact. It boots that image with disposable storage, checks health and compares the frontend against the build. Only the latest main commit proceeds to Fly. Deployments run one at a time. The job uses the existing app and volume, checks production health and compares the public app HTML with the tested build. The run summary records the image tag.

Use **Run workflow** on `main` to retest and redeploy the current commit. A test failure blocks deployment. If a post-release check fails, inspect Fly status and logs before retrying. A failed public check does not automatically revert the image. Use the rollback procedure below for a compatible earlier image.

The GitHub `production` environment allows only the `main` branch. Its `FLY_API_TOKEN` is an app-scoped deploy token. Rotate it before 2027-12-28. From an authenticated PowerShell session, pipe a replacement directly to GitHub, then run the workflow and revoke the previous token after a successful deployment.

```powershell
fly tokens create deploy -a countershot --expiry 8760h --name 'Countershot production rotation' | gh secret set FLY_API_TOKEN --env production --repo zaikaman/Countershot
```

### Operations

Use the existing app and volume. From main, after testing the build, run the following in PowerShell with Docker Desktop and an authenticated Fly CLI. Keep the app name, origin and health check Host in [fly.workspace.toml](../fly.workspace.toml) aligned.

```powershell
npm ci
npm run build:server
npm run build:web
npm run typecheck
npm run lint
pwsh -NoProfile -File scripts/memory-setup.ps1 -Directory dist/models
docker build -f infra/workspace.Dockerfile -t registry.fly.io/countershot:workspace-next .
docker run --rm --network none --read-only --user node --cpus 1 --memory 1g --memory-swap 1g --tmpfs /tmp:size=96m --mount "type=bind,source=$PWD/infra/check-owner-search.mjs,target=/app/check.mjs,readonly" registry.fly.io/countershot:workspace-next node check.mjs
```

Stop on any failure. The [account worker](private-search-and-guests.md#linux-account-image) check requires Linux x86-64, cgroup v2 and the stated limits. The check verifies Node 24.11.1 and FFmpeg and FFprobe 8.0.1. It rotates a synthetic recording, checks excerpt boundaries, renders both angles, verifies the saved bytes and exercises local inference, timed retrieval and cancellation. The media-export stage supplies the same media tools to Linux CI. Keep the loader and libraries together under /opt/countershot/media. Older FFmpeg builds may reject the reset_sar option used by the renderer. Verify planner readiness and sustained service memory separately. Review model licenses, spend, release authorization and rollback before publishing any image. The following steps change the hosted service.

```powershell
fly auth docker
docker push registry.fly.io/countershot:workspace-next
fly deploy -c fly.workspace.toml --image registry.fly.io/countershot:workspace-next --ha=false --no-public-ips
fly checks list -a countershot
fly volumes list -a countershot
Invoke-RestMethod https://countershot.fly.dev/health
```

Check each exit code before continuing. Use a new image tag for each release. To roll back a compatible release, deploy the previous image digest with the same volume and secrets. A single machine can be unavailable during restarts or host failures. Keep one writer. Monitor free space and Fly checks. Uploads pause below 512 MiB free. Scheduled volume snapshots retain seven days. Check them with `fly volumes snapshots list <volume-id> -a countershot`. See [Fly's snapshot restoration procedure](https://fly.io/docs/volumes/snapshots/) for restoring to a separate volume. Verify accounts, media and consent state before switching. A restore may bring back revoked permissions or deleted files. Keep independent copies of originals.

### Workspace upgrade and offline restore (002 T008)

Use one writer. Rehearse on disposable data before any authorized change. The [contract test](../tests/contract/workspace-upgrade.test.ts) covers a failed first-seat credential import, retry, a populated event and a whole-directory restore. Run `npm run build:server` then `node --test dist/tests/contract/workspace-upgrade.test.js`. Extend the pre-upgrade fixture and post-restore assertions whenever a migration changes persisted state.

1. Record the prior image digest, mount path, schema versions, credential bindings and last accepted write. Close admission, block outside traffic and wakes, drain jobs and stop the writer. Verify it stays stopped. Preserve pending erasures, delivery receipts, revocations and any changes after the recovery point separately.
2. Snapshot the complete stopped workspace volume. Include accounts.sqlite, every workspace and role database, reverse stores, SQLite journals and WAL sidecars, originals, derived data and event-cuts. Preserve permissions and the original absolute mount path. Pin the corresponding encryption keys and client bindings separately. Protect the backup like the source. Do not copy it into Git or a web root.
3. Restore to a **separate** isolated volume. Retain both the untouched snapshot and the failed candidate. Check the copy against the snapshot inventory. Check SQLite integrity and foreign keys on each restored database. Use the matching prior image for rollback. Never run an older incompatible image on a migrated volume or mix old databases with new media. If compatibility is uncertain, keep access closed and repair forward.
4. Before enabling traffic, reconcile subsequent withdrawals, deletions, expired sessions and links, audience changes, revoked provider access, pending work and completed exports against current authority. Invalidate stale access and suppress uncertain retries. Never restore planner capacity from a backup. Keep a disputed grant or unconfirmed deletion inaccessible. A restored snapshot alone cannot prove that consent is still valid.
5. On isolated data verify owner sign-in, guest re-verification and membership, private pending reviews, original wish IDs and deadlines, exact approved bytes and bounds, and denial of unapproved previews and playback. Compare the audience and revisions. If any check fails, keep the candidate offline. Only after reconciliation and operator approval switch one writer to the verified volume, restore scheduled work gradually and monitor duplicates, access failures and cleanup. Record the cutover and dispose of temporary copies under the retention policy.

The automated rehearsal uses an offline copy at the original path with no intervening external writes. It exercises current startup twice from the same restored layout. A previous deployed binary, real volume switch and provider reconciliation still need a separate authorized rehearsal.

### Release verification

**2026-12-29 12:53 UTC · Mobile playback fix.** The workspace release `player-dvc3b8s3-1229` layers the client entry page and `index-Dvc3B8s3.js` onto the existing workspace image. Its Linux amd64 digest is `sha256:a8117929671d8118b74d3abcf9033820cb6ad203661494ee6ecb884a1ad1efd5`. The initial multi-platform push failed. A single-platform push matched the local build manifest. Deployment by digest retained the same Machine and mounted volume. The public entry page loaded the new client, its SHA-256 matched the tested bundle and health returned HTTP 200. The server, account stores, private Sprites and separate public exercise were unchanged. See the [handset regression record](device-checks.md#phone-playback-report-and-regression-test).

The `group-01` release passed both live browser tests. The requester and two contributors approved separate previews. Group media was unavailable before the last approval. Both contributors played three synchronized angles with less than 100 ms difference between their local video clocks. Withdrawing consent closed the other contributor’s open player and denied further playback. The requester’s private views remained available. Local tests covered decline, revoking a backing grant, a server restart during approval and an unrelated fourth account. Five live test users remain registered. Uploads were deleted and sessions signed out. Mobile coverage used phone-sized browser sessions on one computer.

The `angles-01` release passed both live browser tests. The three-account flow grouped two approved replies with the original across reload. Both friends used the same cleared footage with different trim points. The measured starting offset matched the approved frame boundaries. All three clocks advanced within 100 ms of each other after switching camera focus. Jump to the chosen instant, seek, replay, keyboard return and live revocation passed. After one friend revoked access, the other cut remained playable. The tests deleted the uploads and signed out of five test accounts. Mobile coverage used phone-sized browser sessions on one computer.

The `inbox-01` release passed both live browser tests. One person requested the same moment from two friends in one submission and used a single inbox for both incoming reviews and both sent requests. Each friend saw only their own copy. Search, filters, reload, independent decline and cancellation, approval, playback and revocation passed. The two-account test covered synchronized playback in both directions. The local phone-sized test also simulated a lost confirmation and verified that retrying produced no duplicate. The live tests deleted their uploads and signed out of five test accounts.

The `library-02` release passed both live browser tests. Chrome and a phone-sized Edge session verified both directions of playback and removal of video access. A separate owner used one upload with two friends. Only the selected friend received a match. Adding the second friend enabled their request. Removing and re-adding the first revoked the old request, kept the second friend’s request open and allowed a fresh match. Both friends were denied the original media URL. Import of old recordings and captions was tested on disposable local databases.

The `mutual-01` release passed both live browser tests. Chrome and a phone-sized Edge session on one computer used one invitation and one upload per friend. Both users requested, reviewed, approved and played synchronized clips. Revoking one grant left the other in place. The test also disconnected and reconnected the same friends. A separate three-account test checked friend switching and library isolation. The one-time upgrade of older permissions was tested against disposable local workspaces.

The public registration release passed the live invitation and playback test and the three-account test. Existing users accepted links both while signed in and after signing back in. A contributor invited another friend. Switching connections hid the other library and denied the original media URL. The test browsers deleted their uploads and signed out.

On 2026-12-28 the deployed workspace passed a two-browser test with Chrome and a phone-sized Edge session on one computer. The test used the deployed HTTPS origin and a separate verification directory on the same volume. It covered registration, a private invite, independent consent, real media uploads, sound matching, preview, approval, dual playback, revocation and reconnection. After a machine restart both users signed in and could read their own original byte ranges. Cross-library reads failed. Both video clocks advanced and revocation closed an active player. The verification directory was removed. This was the earlier private release.

To run live browser verification set `$env:COUNTERSHOT_VERIFY_ORIGIN = 'https://countershot.fly.dev'` for the current PowerShell process and run `npm run test:browser -- workspaces.spec.ts --project=laptop-chrome --grep "private invite|public members" --workers=1` with Chrome and Edge installed. This creates real test accounts with randomized usernames and tests only cleared footage. Successful runs delete test uploads and sign out. The registered test accounts persist. Remove the variable afterwards to return to disposable local tests.

## Operator-managed deployment and isolated sample

The live preflight below covers private resources only. The [isolated sample](#isolated-sample-app) has its own deployment record. Never record org IDs, emails, account IDs, tokens, signed URLs or connector secrets in this file.

> Architecture update (**2026-12-27 UTC**): Hosting is consolidated onto **Fly.io only** (three Sprites 2 for private A/B/C plus one separate isolated Fly App Machine `countershot-sample` for the public sample). Vercel and Heroku are no longer used.

## Local CLI and access inventory (redacted)

| Platform | Local CLI | Auth status on workstation | Required for | Confirmed / missing |
| --- | --- | --- | --- | --- |
| Fly.io (`flyctl`) | `v0.5.42` (windows/amd64, BuildDate `2026-12-24`) | Signed in (personal org; redacted) | Three Sprites 2 (`countershot-a`, `countershot-b`, `countershot-c`), four service grants, future isolated Fly App (`countershot-sample`) | **Provisioned (private Sprites 2)**: A, B, C created with labels `role:a`/`role:b`/`role:c`, `auth: sprite`, `private_access: admins`, plus grants `a-to-b-exchange`, `a-to-c-query`, `b-to-a-status`, `b-to-c-compare`. The private application uses its own verified Node and FFmpeg bundle on each Sprite. The budget and sample placement check are recorded below. Recheck capacity before deployment. |
| Box (via Sprites connector) | Connected on B (`match: connected`, `access_policy: { sprite_labels: ["role:b"] }`, `scopes: root_readwrite`) | OAuth stored off-Sprite in Fly connector vault | Separate `countershot-input` and `countershot-output-private` folders (`T025`, `T132`–`T135`, `T211`, `T215`–`T216`) | **Live `T025` verified**: B-only gateway round-trip passed; A & C returned `HTTP 403`. Privacy enforced via folder fields (`has_collaborations: false`, `is_externally_owned: false`, `is_accessible_via_shared_link: false`, `shared_link: null`); `/collaborations` endpoint is unsupported (`403`) on connector |
| Pinecone (via Sprites connector) | Connected on B (`match: connected`, `access_policy: { sprite_labels: ["role:b"] }`) | Key stored off-Sprite in Fly connector vault | Scoped window discovery on document index `countershot-windows` (`X-Pinecone-Api-Version: 2026-10`) | **Live `T025` verified**: index `Ready` (`aws`/`us-east-1`, `OnDemand`, `dense` 128-dim cosine + `sparse`). B-only gateway round-trip passed; A & C returned `HTTP 403`. |
| Docker Desktop | Installed; daemon responding (`docker info` exit `0`) | Local only | Building and inspecting `infra/sample.Dockerfile` (`T163`, `T165`) | Available locally |

## Deployed three-role private architecture

| Role label | Sprite slot | Permitted outbound grants | Connectors |
| --- | --- | --- | --- |
| `countershot-a` | Slot 1 (owner A web + internal status listener) | `A → B` exchange, `A → C` query, authenticated planning Sprite over HTTPS | Must deny direct access to Box, Pinecone and model credentials |
| `countershot-b` | Slot 2 (owner B web + internal exchange listener + 15-min UTC scan automation) | `B → A` status, `B → C` compare, Box & Pinecone Sprites gateways | **Box + Pinecone** (dedicated cleared accounts only) |
| `countershot-c` | Slot 3 (internal query + compare listeners only; no web UI) | **None** | **None** (must deny Box and Pinecone) |
| `countershot-sample` | Separate Fly App Machine (public sample UI + `/sample/api/*` same-origin; ephemeral disk) | **None** (no private network grants to A/B/C) | **None** (cleared fixtures only) |

## Cost and budget limits

**December 30 at 19:02 UTC.** Six new demo receipts added 1,258 input and 66 output tokens. The demo ledger has 30 completed attempts, no holds and no further authorized capacity. Eight earlier local calls and four production probes bring the private reserve to USD 0.42 of USD 1. The same four probes count against the separate USD 1 production budget. Before the run, Fly reported USD 0.69 monthly usage before credits. The detailed breakdown timed out. The demo Sprite estimate was USD 0.09 against its USD 0.15 limit before and after the run. These figures may lag. Keep the earlier conservative reconciliation and add the six cents reserved, accounting for any later infrastructure usage separately. Actual provider invoices and final event spend are unverified. No further trial or release is authorized.

**December 30 at 12:46 UTC.** The latest private trial added five completed receipts, 1,046 input tokens and 55 output tokens. All 24 demo attempts have receipts. No holds remain. Together with eight earlier local calls and four production probes, reserve USD 0.36 of the private USD 1 ceiling. The same four probes count against USD 1 production. No balance is authorized for a new trial by this calculation.

Fly reported USD 0.62 before credits for December 26–30, comprising USD 0.45 Apps and USD 0.17 Sprites. Individual Sprite estimates at 12:45 UTC were higher. A, B, C, demo and planner showed 11, 12, 10, 8 and 1 cents respectively. All five were suspended. Using 42 cents once in place of the lagging subtotal gives 45 + 42 + 36 = **USD 1.23 for reconciliation against USD 10**. Provider invoices, continuing storage and later usage may differ. The demo limit remains 15 cents for December.

**December 30 at 09:59 UTC.** The Fly report for December 26–30 still showed USD 0.57 before credits, including Apps USD 0.40 and Sprites USD 0.17. All five project Sprites were suspended. The individual spend estimates timestamped 09:55:01 UTC were higher than the organization’s Sprite subtotal. Use the larger figure once when reserving for lag. The sample budget task last ran successfully at 09:57 UTC. It covers only the earlier sample machine.

| Sprite | Estimated so far | December limit | Nominal headroom this month |
| --- | ---: | ---: | ---: |
| A | 0.10 | 1.00 | 0.90 |
| B | 0.11 | 1.00 | 0.89 |
| C | 0.09 | 1.00 | 0.91 |
| Demo | 0.07 | 0.15 | 0.08 |
| Planner | 0.01 | 0.10 | 0.09 |
| Total in USD | 0.38 | 3.25 | 2.87 |

Apps 0.40 plus the higher Sprite estimate 0.38 plus 0.31 reserved for planning totals **USD 1.09 for reconciliation**. Do not treat that figure as a settled bill or assume the rest is available for a launch. Four of the 31 planning receipts count toward both private and production ceilings and incur only one charge each. Inspect provider invoices, both UTC months, storage, export and network charges before provisioning.

The five monthly limits together allow nominal usage of USD 6.50 over December and January. If both AI ceilings were fully used with only the four shared probes overlapping, planning would reserve USD 1.96. That scenario leaves USD 1.54 for all app and other costs, including existing charges and any overshoot. It does not fit a ten-day continuously running 1 GB sample at the earlier estimate below. Keep automatic sleep, enforce the overall USD 10 cap across both months and reserve the full judging window before opening intake. The operator must confirm the total independently. The three-Sprite calculation below is historical.

A fresh demo visit holds four attempts. With all 31 private attempts preserved, the most the remaining 69 could support is 17 additional fully used visits, assuming the entire remainder were authorized for that purpose. The available connections support two concurrent visits. **Current authorized new visits are zero.** The single supervised repeat ended. See [visitor state](private-demo-setup.md#state-after-the-combined-check) for the stopped deployment and [benchmark](benchmark.md) for separate prerequisites.

**T004 · 2026-12-29 UTC.** The owner set one **USD 10 maximum for the entire hackathon**. Count usage before credits across both UTC months. Do not buy credits, upgrade plans or treat a monthly reset as a new event budget.

- Fly reported USD 0.18 month to date before credits, including USD 0.15 for the workspace and USD 0.03 for the Sprites. A later reading at 11:28 UTC showed USD 0.23 before credits, USD 0 billed, the USD 4 alert in place and all three USD 1 monthly limits still unreached. Figures can lag.
- Set and read back a [monthly limit](https://docs.fly.io/flyctl/cmd/fly_sprites_spend-limit) of USD 1 per Sprite on A, B and C. Use `maxSpriteCents` of 100 for installation. Three limits across December and January allow USD 6 nominal combined usage. Leave USD 4 for the workspace, storage, traffic, delayed metering and any separately approved sample. Limits reset January 1 UTC and persist monthly. Metering can overshoot.
- Set and verified the [Fly organization alert](https://docs.fly.io/flyctl/cmd/fly_billing_alert) at USD 4 per month. It emails at USD 3.60 and USD 4 and cannot stop Machines. The existing workspace stays online. Check `flyctl billing usage` for both months before more work and at each warning. Pause discretionary work at the first warning and reconcile usage. There is no combined automatic cutoff.
- Verified the organization containing the Countershot index is on [Pinecone Starter](https://docs.pinecone.io/guides/cost/understand-cost), USD 0. Use only included quotas. Keep paid inference disabled.
- Box has a USD 0 allocation. The signed-in [Developer account](https://developer.box.com/guides/applications/platform-apps/index) showed 21.9 KB used of 10.0 GB and a 2.0 GB per-file maximum. The input folder was empty. The private output folder contained only the prior disposable probe. This verifies account capacity. Gateway request and response limits still need separate checks. No trial or upgrade was started.
- The sample is live on one isolated Machine. On December 29, `flyctl machine place --org $org --region iad --count 1 --vm-cpu-kind shared --vm-cpus 1 --vm-memory 1024 --json` returned one placement in `iad`. The command creates no resources. Placement and pricing were rechecked before T167.

## Preflight & provisioning dry-run status (`2026-12-27 UTC`)

- `infra/preflight.ps1 -DryRun`: **Passed (dry-run only; `connectorEvidence: false`)** — confirmed `flyCliVersionOk: false` (`v0.4.40 < 0.5.34`), `flyOrgConfigured: false`, B-only Box/Pinecone grant checks, pinned `X-Pinecone-Api-Version: 2026-10`, and A/C denial plan.
- `infra/sprites.ps1 -DryRun`: **Passed (dry-run only)** — 3 private roles (`countershot-a`, `countershot-b`, `countershot-c`), 4 exact directed grants, zero schedules in Phase 2, zero inherited labels, zero outbound grants on C.
- `tests/infra/preflight.Tests.ps1` + `tests/infra/provision.Tests.ps1`: **8/8 passed** under Pester `3.4.0`.
- The CLI gap was resolved later that day. The separate manual provider checks below passed. The new automated preflight still needs to run against the staged application.

## Active blockers and preflight reservation

1. **Fly CLI gap (`BLK-001`) — RESOLVED (`2026-12-27 UTC`)**: Upgraded to `flyctl v0.5.42`. Three private Sprites 2 (`countershot-a`, `countershot-b`, `countershot-c`) and 4 directed service grants (`a-to-b-exchange`, `a-to-c-query`, `b-to-a-status`, `b-to-c-compare`) are provisioned.
2. **Pinecone live `T025` — COMPLETE (`2026-12-27 UTC`)**: Index `countershot-windows` is `Ready`; connector is restricted to `sprite_labels: ["role:b"]`; live sparse, dense, RRF fused search, decoy isolation, `POST documents/fetch`, `POST documents/list`, `POST documents/delete`, verified absence, and `HTTP 403` denials on A and C all passed.
3. **Box live `T025` — COMPLETE (`2026-12-27 UTC`)**: Dedicated clean Box account connected and tightened from prefix to exact `access_policy: { sprite_labels: ["role:b"] }`. Created separate `countershot-input` and `countershot-output-private` folders; verified `HTTP 403` denials on A and C; verified folder privacy fields (`has_collaborations`, `is_externally_owned`, `is_accessible_via_shared_link`, `shared_link`); uploaded disposable `t025-probe-disposable.mp4` (`22452` bytes) via multipart `POST /upload/files/content` (attributes before file) and verified pinned-version read-back (`redirected: false`, byte count & SHA-256 match, version unchanged). Note: `GET /2.0/folders/{id}/collaborations` returns `403` on the connector, so privacy checks must use the folder fields above. Account owner may remove `t025-probe-disposable.mp4` from `countershot-output-private`.
4. **Planning access**. New searches in deployed requester accounts require the private planning service. The isolated offline test harness still supports deterministic policy fixtures. Keep model credentials out of all three roles.
5. **Runtime alignment for T147** uses the tested Linux bundle below. Keep system Node and packages unchanged.

## Private installation and verification

### Private release ledger, 2026-12-29 UTC

The operator approved a private installation, scheduled checks and synthetic provider tests under the existing USD 10 maximum. The sample received separate [approval](release.md) later that day. The initial revision was `bbaee96f5e854556751fc356ee7c6082d7a4af7e` on main, build `cs-1d573e060ff344e5`, schema 7. All roles passed an isolated Linux rehearsal with Node 24.11.1 and FFmpeg and FFprobe 8.0.1. The runtime archive SHA-256 is `26ab9d40c445e61d910ca573180ec76f1d944a12b113d86fff4306196498fd37`.

| Role | Artifact SHA-256 | Nonsecret configuration fingerprint |
|---|---|---|
| A | `ca4195b2d42d3bc240e9e0158bed3507dfd1e49d0a18595bafbc2845971fee25` | `2426eb9297da41034560e277fdaf03bc0fb8ce29a35a8f2f54a14a0dd304baea` |
| B | `a8525f0c8d0c1fbd5bf4f66abb80241bbd7251e5f0db49a0e69a1a20d6e8d105` | `ec8e896ac34e92a06fd942a38d359fd55118c5ff311026a50b0d341859c2f314` |
| C | `4830b038fb9baffa0985b0e3a6ec2f24ac9b2c9ca2511105524373024f0d0b08` | `e551c9135f8e4bff428570bf130f13908d58075d65996903f65cdb590c997964` |

**Recovery update at 11:14 UTC.** Build `cs-b66ecdfc885a3dca`, revision `d20ec86e75d1885aa08799c5f35f6ed7f9ce0fe5`, uses the same binaries, schema, principals, service keys and storage. A, B and C passed the installed descriptor comparison. Recover to `bbaee96` using its archived role packages and environment files while preserving the current databases and revocations. The bootstrap material for the update is unused. Use the initial owner profiles.

| Role | Updated artifact SHA-256 | Updated configuration fingerprint |
|---|---|---|
| A | `41447dc807789c359952b88c3b6ee8ed30d40aa61753d648129b4503eff221cc` | `17b6664fa1322ea4f85114fc168dcd7d3d1d92d23e1d8c696435da8fbd29e9fb` |
| B | `8c06989502b569d026cb17c193d1ef6acc1cb259bc47b45796cacedb2b5523ad` | `88ec29d31ba0d044f741748473b6c0102a2fa08f59516f71003266a5d2f72361` |
| C | `0e54ea2ec13fad346a39b2c72bd120daefd7bd88628b1bb1b8f46fb50d71f8ea` | `07b1bce9472c17fd3a2cb3e7e1697e64fa0e734b74d77b7766854716f07589e3` |

**Save preview update.** Build `cs-3aa1eea19b310a21`, revision `d72a358809f71957824b17787b92b3eaac8418c5`, checks release and destination concurrently, with a final recheck. The two-second limit is unchanged. Rollback target is `d20ec86` with its matching per-role configuration. The original profile files remain authoritative.

| Role | Artifact SHA-256 | Configuration fingerprint |
|---|---|---|
| A | `f71d236364cd230c83a4ad06366fe26c2cfe35bdbac95aef80de36bfa81dd5ed` | `370e7c07aa92f10c25744d2135157d25b586b6d22a5139dedbbab89245925530` |
| B | `e00e553087977671ea079669caa93f0e5c1b2de5448274be9965f26e9dae4326` | `db923518961fea2f24f3a357172a104e576d184e20c3da77b0999c9a60ba2e1e` |
| C | `78b38e8cb561ccfae71ae34c6cff6d3de106b4741764f735feb74401a6ba71a8` | `5540a994954e1ba961f55230fd7fc282573bd4aff3aa244d7d97a0903b469e42` |

First installation. There was no previous private application revision. The baseline was three admin-only Sprites with authenticated HTTP on 8080, no processes or schedules, no outbound policy and the four listed grants. For recovery use the procedure below and keep outbound restrictions in place. Do not seed over deployed stores.

**Gateway findings.** Fly file push created root-owned files. The installer now sets ownership and mode before startup. The private network reset forbidden connections before HTTP, so the probe also checks the complete effective grant inventory. Box omitted the terminal marker on a marker page with the requested limit. A pin outside the selected folder was rejected without reading bytes. During a second test the operator harness uploaded a second synthetic version after the pinned download began. The final metadata check rejected the changed version. A new pin passed.

The Pinecone gateway omitted sequence headers even on successful requests. The approved alternative checks every opaque window ID through a scoped dense search, compares fetched vectors and reconciles the full inventory before matching. Deletion requires absence from filtered search, fetch and list. A supplied sequence still requires a current index watermark. One initial combined preflight failed without diagnostic detail. A separate instrumented probe confirmed both Box read-back and scoped sparse, dense and fused rankings, with zero hits after deletion. These tests use synthetic material only. The complete preflight subsequently passed, including temporary listener removal. The installed build passed release verification on all three roles and B repeated its pinned download. Each owner logged in through a separate private Fly proxy. Both received 200 on their own sessions, 401 with the other owner’s cookie on the archive route and 204 on logout. All four granted service routes returned the expected receipts and rejected archive paths. C had no effective peer grants and no owner data directories. Both A and C received 403 from both provider gateways. A public HTTPS check failed on each Sprite under the outbound allow list.

**2026-12-29 UTC · T004 inventory complete.** Read-only Fly inventory found three suspended Sprites, their exact role labels, private admin access and four matching service grants. Each had only the default authenticated HTTP endpoint, no custom egress rules and no automations. Monthly limits were subsequently set as recorded above. The existing workspace is a separate app. No isolated sample app appeared. The ledger above records the subsequent installation. After the initial file ownership failure the operator resumed verified steps against the staged files. The revised installer has not been run from scratch over a second clean fleet.

### Build without accessing any private account

Use PowerShell 7 on `main`, Linux x86-64 Docker, Node 24.11.1 and the lockfile. Start with a clean build directory and stop on any failure. Run the local tests in [results](results.md#9-phases-1-through-7-local-verification). Rebuild from committed inputs before deployment. Preserve the tested artifacts and descriptors together.

```powershell
npm ci
npm run build
docker build -f infra/runtime.Dockerfile --output type=local,dest=dist/linux .
tar -xzf dist/linux/runtime.tar.gz -C dist/linux runtime.sha256
node dist/scripts/release.js build
./infra/rehearse.ps1
./infra/sample.ps1 -Check
```

The shared ID covers source inputs and the runtime file inventory. Each target has its own artifact digest and configuration fingerprint. Keep the runtime archive, input inventory and private expected descriptors for comparison. The rehearsal uses disposable credentials with networking disabled. Sample tests bind only to loopback.

### First private installation only

The current installer targets fresh private roles. It must never be run against the existing owner Sprites. Before an authorized first install, include the planning Sprite's exact HTTPS origin as `plannerOrigin` in the operator file below. Provide a separate expiring `service.proxy` grant restricted to that Sprite in `$root/planner.token` with owner-only access. Keep the app's own grant separate. The operator must verify scope, expiry, remaining shared inference allowance and authorization to store the grant on A before using `-PlannerAuthorized`. No grant has been issued for this new installation.

The installer checks the planner name, URL, authentication and labels. A can reach only that external hostname and its existing internal services. The installer transfers the proxy token separately to A with mode 0600 and tests the authenticated planning service without buying inference. Keep the token out of the archive, role environment, worker environment and logs. Rotate the file and restart the owner service before expiry. To withdraw, revoke the scoped grant, remove the file, remove the planner URL from a verified replacement configuration and restore the external network restriction. New searches refuse to run without a planner. Keep revocation and cleanup services available.

1. Confirm organization ownership, cleared accounts, both owners' search consent and Jo's folder and disposable write permissions. Verify B-only [connector policies](https://docs.fly.io/sprites/sprites-2/connectors), quota, costs, retention and removal obligations. Disable allow-all. Set an approved monthly ceiling on each Sprite. Check the [private service routes](https://docs.fly.io/sprites/sprites-2/internal-network) and preserve the existing grants.
2. Choose an access-controlled, empty directory outside Git as `$root` and the authorized organization as `$org`. Put UTF-8 JSON without a BOM in `$root/operator.json`. Use the exact distinct HTTPS origins `aOrigin` and `bOrigin`, positive integer `maxSpriteCents`, numeric strings `BOX_ACCOUNT`, `BOX_FOLDER` and `BOX_OUTPUT_FOLDER` for separate input and output, and the internal `BOX_GATEWAY` and `PINECONE_GATEWAY` bases. Include a `pin` object with numeric strings `item` and `version` and a lowercase `sha256` for a cleared disposable input anywhere in the selected folder. The preflight follows all pages before downloading. Keep provider keys out of this file.
3. Use the commands below only for approved, clean targets. Preparation creates private role databases, credentials, environment files, archives and expected descriptors and refuses to overwrite a run. Deliver each identity and invitation privately to its owner. The installer checks available space, labels, grants, caps and service inventory, applies an outbound allowlist, checks transfers, then runs T025 against a temporary listener. It creates one disposable Box output and tests two temporary Pinecone namespaces. Reconcile any uncertain write before retrying. The temporary listener must be gone before starting roles C, B and A.

```powershell
node dist/scripts/release.js prepare $root
$id = (Get-Content dist/release-inputs.json -Raw | ConvertFrom-Json).buildId
$expected = Join-Path $root "$id/expected.json"
./infra/sprites.ps1 -Apply -FlyOrg $org -PrivateRoot $root -Authorized -BoxReadAuthorized -BoxWriteAuthorized -PineconeAuthorized -PlannerAuthorized
./infra/verify.ps1 -Release -Targets a,b,c -Expected $expected -FlyOrg $org
./infra/verify.ps1 -Probe Access -Expected $expected -FlyOrg $org
./infra/verify.ps1 -Probe Read -Expected $expected -FlyOrg $org
```

A local pair of silent, solid-color MP4s and `hashes.json` is available in `%LOCALAPPDATA%\Countershot\inputs\gateway-check`. With explicit permission, use the blue file as the pinned input and the orange replacement for the changed-version drill. They test transport only. Use separate authorized footage for sound matching. Neither file has been uploaded.

Record build, schema and per-role digests separately from private settings. Confirm a wake, all permitted receipts, genuine cross-owner denials, C's lack of raw files, both provider denials on A and C, and separate owner sign-ins. Repeat the pinned read with controlled out-of-folder and changed-version files and expect refusal. Keep the positive case separate. Remove disposable outputs only with the account owner's permission.

### Scheduling and live evidence

**Private verification on 2026-12-29 UTC.** The current build passed release identity, peer access and connector denial checks. The live M1 combined save and the separate excerpt passed pinned Box read-back again after a manual scan. The replacement test used a separate generated input and verified retirement in Pinecone. [The live record](results.md#10-private-live-run-2026-12-29-utc) separates unattended checks, operator recovery, refusal and controlled faults. Both owner profiles are synthetic. Keep the initial credentials private. The [sample review](release.md) covers only the five cleared clips.

Use `./infra/sprites.ps1 -Schedule Inspect -FlyOrg $org` first. After authorization run `./infra/sprites.ps1 -Schedule Ensure -Authorized -PrivateRoot $root -FlyOrg $org` twice. Verify one UTC scan every 15 minutes on B and one maintenance job every five minutes per role. Check the next run, worker path, ten-minute timeout and `sleep_if_woken` against [Fly automations](https://docs.fly.io/sprites/sprites-2/automations). Use the same arguments with `Pause`, `Resume` or `Remove`. Ensure preserves paused jobs. Check maintenance and authentication with no open wishes.

For T151, save a miss, close both browsers, allow B to sleep and add one authorized match. Run `./infra/sprites.ps1 -Schedule Observe -FlyOrg $org` before the next due time. This reads scheduler metadata only. Preserve the Fly wake and execution logs and rule out manual invocations. After completion, compare due, trigger, start, finish and exit status to the application trace.

Use `./infra/verify.ps1 -Probe Trace -ProbeFile $case -Expected $expected -FlyOrg $org`. Supply a private JSON file with B's `wish` alias. Keep that wish for both owners' approvals and the `Combined` probe. Add the distinct excerpt save ID as `excerpt` for `Excerpt`. Check refusals, retries, original sharing settings, no re-import after another scan and final playable bytes. For T215 use another window ID as `retired` with `Track`, then `Retired` after removal. For T152 use separate wishes for restart, interrupted import, simultaneous checks, loss of access, recovery, cancellation, decline and expiry. Run `Cleanup` without a case file and independently verify deleted records, files and elapsed time. Preserve redacted failures as well as successful repeats.

**Recovery.** Record the previous revision, policies, grants and schedules before starting. A first installation has no earlier application release. On failure pause jobs, disable the new owner endpoints, stop new services and preserve private data and receipts. Reconcile writes and current revocations before recovery. Restore only compatible verified code and approved network settings. Repair forward if the schema changed. Never restore old consent from a snapshot or rerun initial installation over live data.

## Isolated sample app

**Public release · 2026-12-29 UTC.** [Open the sample](https://countershot-sample.fly.dev/sample/) or [review its cleared inputs](release.md). Release `cs-3aa1eea19b310a21` came from local main revision `d72a358809f71957824b17787b92b3eaac8418c5`. The input comparison found zero changes. The registry index digest is `sha256:152cb93f35b4cb947709ad0515065215e05c7fe9d55a4f44ca1c4510c8780ee3`. Its Linux amd64 manifest is `sha256:b3cf0faf232dcba4b8a9e6871aa180f6d8a636de89202bce90bae234e9aaf829`, matching the single running Machine in iad. The public origin is `https://countershot-sample.fly.dev`.

For this first deployment the operator staged a private copy of the deployment script with `--primary-region iad --no-public-ips --yes` and stopped before the public probes. Fly confirmed the new custom network contained only this app. The Machine reported one shared CPU, 1,024 MiB, zero minimum running Machines, automatic start and idle stop, no mounts or files and no app secrets. The private addresses of the four peer services and both provider gateways all failed to resolve from inside the Machine. The runtime manifest, media hashes and caption hashes matched. Only then were shared IPv4 and public IPv6 allocated and `-Hosted` and the four-target release check run. The first release has no previous public rollback. Use the withdrawal procedure below if necessary.

**Cost and end date.** [Fly's listed prices](https://fly.io/docs/about/pricing/) put ten days of uninterrupted 1 GB shared CPU service at about USD 2.20 before traffic. North American internet egress is listed at USD 0.02/GB. Stopped root filesystems can still incur storage charges. The event total stays USD 10. Fly reported USD 0.23 before credits and USD 0 billed at 11:40 UTC.

Windows task `Countershot-Sample-Budget-20261229` checks Fly every 15 minutes for 12 days and has an end-of-judging trigger on January 8, 2027 at 08:00 UTC. The first scheduled read succeeded. It disables automatic starts and stops only this Machine and digest if monthly organization usage reaches USD 3.60 before credits or the deadline passes. The owner can withdraw earlier with `flyctl machine update <machine-id> -a countershot-sample --autostart=false --yes` then `flyctl machine stop <machine-id> -a countershot-sample`. Verify the stopped state, public unavailability and subsequent billing. The task requires this computer online, the Windows user signed in and Fly authentication. Readings can lag and reset monthly. This safeguard cannot enforce a combined hard cap. Recheck the guard after replacing the Machine or digest.

### Local preparation (T163–T165)

Run from the checkout root with Docker Desktop in Linux mode. Use a clean environment, Node 24.11.1 and npm 11. Set `COUNTERSHOT_BUILD_ID` to the approved input ID before building a release. Leaving it unset generates a local candidate ID. Stop on any command failure.

```powershell
npm ci
npm run build
docker build -f infra/sample.Dockerfile -t countershot-sample:check .
fly config validate -c fly.sample.toml --strict
$env:COUNTERSHOT_SAMPLE_IMAGE = 'countershot-sample:check'
npm run test:us5
docker history countershot-sample:check
docker run --detach --name cs-sample-local --read-only --memory 1g --cpus 1 --tmpfs /work:size=512m,uid=1000 -e PORT=4104 -p 127.0.0.1:4104:4104 countershot-sample:check
$env:COUNTERSHOT_SAMPLE_TEST_ORIGIN = 'http://127.0.0.1:4104'
Invoke-RestMethod "$env:COUNTERSHOT_SAMPLE_TEST_ORIGIN/sample/api/health"
npx playwright test tests/browser/sample.spec.ts
docker exec cs-sample-local cat /sys/fs/cgroup/memory.peak
docker exec cs-sample-local du -sh /work
docker stop cs-sample-local
docker rm cs-sample-local
Remove-Item Env:COUNTERSHOT_SAMPLE_TEST_ORIGIN, Env:COUNTERSHOT_SAMPLE_IMAGE
```

Wait for health before the browser test. The Dockerfile-specific ignore file restricts build inputs to the package metadata, compiled sample graph, static client and the files in the release ledger. Inspect the final layers and compare the hashes to the approved set. Check that no operator file, source recording outside the five excerpts, test key, owner bundle or private client has entered the image. The sample requires no credentials.

### Authorized deployment and checks (T167–T168)

1. Complete T166 and confirm quota, price, spending limit and removal date. Use an approved isolated Fly network with no route or grants to A, B or C, no peer secrets, connector access, schedules or mounts. Check effective network policy and actual denials separately. TOML validation alone cannot establish isolation. Stop if these conditions cannot be verified.
2. Verify ownership of the reserved name `countershot-sample` and the exact origin `https://countershot-sample.fly.dev`. Provision the app only in the authorized isolated environment. Use one shared CPU, 1024 MiB and one Machine. The disposable work root is `/work`. All visitors use one process. Additional replicas would split the session store.
3. Use the shared build and `-Check` above for a release. In a private JSON approval file record the tested `buildId` and `image` from `dist/sample-tested.json`, `org`, a unique unused `network` beginning with `countershot-sample-`, `shutdownOwner`, UTC `expires`, positive `maxUsd` and explicit booleans `reviewed`, `publish` and `isolationApproved`. Confirm isolation independently. For first creation run `./infra/sample.ps1 -Deploy -ApprovalFile $approval`. It creates the app, pushes the reviewed image and deploys by registry digest. Verify the registry digest, network, runtime and health. Retain the previous approved digest for later rollback. The approval file does not enforce a billing cap or automatic shutdown.
4. Check HTTPS enforcement, `/sample/`, deep links and the two uncached descriptors. Compare `/sample/api/health` and `/sample/version.json` against the approved release ID and client digest. Inspect session cookies for host-only scope, path `/sample/`, Secure, HttpOnly and SameSite Strict. Verify uncached authorized byte ranges (206), a forbidden foreign origin (403), no direct fixture path and denial of stale and foreign media.
5. Rerun `./infra/sample.ps1 -Hosted` for the Machine, release and two-profile checks. Repeat the [manual review](release.md#reproduce-on-loopback). Check provider, save and owner routes are absent. Record redacted positive and denied results, network checks and the matching release identity for SC-009. Once all four targets are live, compare them with `./infra/verify.ps1 -Release -Expected $expected -FlyOrg $org`.

### Operations

Rebuild, retest and reapprove changed inputs before each update. Restart only the identified sample Machine with `fly machine restart <machine-id> -a countershot-sample`. Verify that old cookies require a fresh start, stale media fails and a new visitor can complete the flow. For rollback deploy the previously approved digest with `fly deploy --config fly.sample.toml --ha=false --image <registry-reference-at-digest>` and repeat the checks. Withdraw the app if no approved fallback exists.

The sample permits ten active visitor sessions and one active render. Sessions expire after 30 idle minutes. A reset replaces that visitor’s session. Closing a browser or clearing its cookies can leave its session occupying a slot until expiry. Repeated browser test suites can therefore fill the sample. Allow expiry between successive test batches. A maintenance restart clears all sessions, including real visitors. Avoid it during a demonstration.

The machine may stop when idle and start on demand with zero warm instances. Any restart can end all sessions. Monitor compute, bandwidth and address charges against the approved ceiling. Stopping a Machine with automatic start enabled is temporary. At the agreed end or spending limit, disable incoming traffic and automatic starts, stop the Machine and confirm billing and resource removal with the authorized operator.
