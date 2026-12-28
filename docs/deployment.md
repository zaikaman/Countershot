# Deployment Inventory and Access Status

## Hosted workspace

The [public service](https://countershot.fly.dev/) runs on one Fly Machine in Virginia with 1 GB RAM and one encrypted 3 GB volume mounted at `/data`. The process runs as the unprivileged Node user. The public listener serves the web app and authenticated API behind Fly HTTPS. The comparison and exchange listeners bind to loopback. No Box, Pinecone or model credentials are required. The isolated public sample and operator-managed Sprites described below have separate release procedures.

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
docker build -f infra/workspace.Dockerfile -t registry.fly.io/countershot:workspace-next .
fly auth docker
docker push registry.fly.io/countershot:workspace-next
fly deploy -c fly.workspace.toml --image registry.fly.io/countershot:workspace-next --ha=false --no-public-ips
fly checks list -a countershot
fly volumes list -a countershot
Invoke-RestMethod https://countershot.fly.dev/health
```

Check each exit code before continuing. Use a new image tag for each release. To roll back a compatible release, deploy the previous image digest with the same volume and secrets. A single machine can be unavailable during restarts or host failures. Keep one writer. Monitor free space and Fly checks. Uploads pause below 512 MiB free. Scheduled volume snapshots retain seven days. Check them with `fly volumes snapshots list <volume-id> -a countershot`. See [Fly's snapshot restoration procedure](https://fly.io/docs/volumes/snapshots/) for restoring to a separate volume. Verify accounts, media and consent state before switching. A restore may bring back revoked permissions or deleted files. Keep independent copies of originals.

### Release verification

The `group-01` release passed both live browser tests. The requester and two contributors approved separate previews. Group media was unavailable before the last approval. Both contributors played three synchronized angles with less than 100 ms difference between their local video clocks. Withdrawing consent closed the other contributor’s open player and denied further playback. The requester’s private views remained available. Local tests covered decline, revoking a backing grant, a server restart during approval and an unrelated fourth account. Five live test users remain registered. Uploads were deleted and sessions signed out. Mobile coverage used phone-sized browser sessions on one computer.

The `angles-01` release passed both live browser tests. The three-account flow grouped two approved replies with the original across reload. Both friends used the same cleared footage with different trim points. The measured starting offset matched the approved frame boundaries. All three clocks advanced within 100 ms of each other after switching camera focus. Jump to the chosen instant, seek, replay, keyboard return and live revocation passed. After one friend revoked access, the other cut remained playable. The tests deleted the uploads and signed out of five test accounts. Mobile coverage used phone-sized browser sessions on one computer.

The `inbox-01` release passed both live browser tests. One person requested the same moment from two friends in one submission and used a single inbox for both incoming reviews and both sent requests. Each friend saw only their own copy. Search, filters, reload, independent decline and cancellation, approval, playback and revocation passed. The two-account test covered synchronized playback in both directions. The local phone-sized test also simulated a lost confirmation and verified that retrying produced no duplicate. The live tests deleted their uploads and signed out of five test accounts.

The `library-02` release passed both live browser tests. Chrome and a phone-sized Edge session verified both directions of playback and removal of video access. A separate owner used one upload with two friends. Only the selected friend received a match. Adding the second friend enabled their request. Removing and re-adding the first revoked the old request, kept the second friend’s request open and allowed a fresh match. Both friends were denied the original media URL. Import of old recordings and captions was tested on disposable local databases.

The `mutual-01` release passed both live browser tests. Chrome and a phone-sized Edge session on one computer used one invitation and one upload per friend. Both users requested, reviewed, approved and played synchronized clips. Revoking one grant left the other in place. The test also disconnected and reconnected the same friends. A separate three-account test checked friend switching and library isolation. The one-time upgrade of older permissions was tested against disposable local workspaces.

The public registration release passed the live invitation and playback test and the three-account test. Existing users accepted links both while signed in and after signing back in. A contributor invited another friend. Switching connections hid the other library and denied the original media URL. The test browsers deleted their uploads and signed out.

On 2026-12-28 the deployed workspace passed a two-browser test with Chrome and a phone-sized Edge session on one computer. The test used the deployed HTTPS origin and a separate verification directory on the same volume. It covered registration, a private invite, independent consent, real media uploads, sound matching, preview, approval, dual playback, revocation and reconnection. After a machine restart both users signed in and could read their own original byte ranges. Cross-library reads failed. Both video clocks advanced and revocation closed an active player. The verification directory was removed. This was the earlier private release.

To run live browser verification set `$env:COUNTERSHOT_VERIFY_ORIGIN = 'https://countershot.fly.dev'` for the current PowerShell process and run `npm run test:browser -- workspaces.spec.ts --project=laptop-chrome --grep "private invite|public members" --workers=1` with Chrome and Edge installed. This creates real test accounts with randomized usernames and tests only cleared footage. Successful runs delete test uploads and sign out. The registered test accounts persist. Remove the variable afterwards to return to disposable local tests.

## Operator-managed deployment and isolated sample

The live preflight below covers private resources only. The public sample has not been deployed. Never record org IDs, emails, account IDs, tokens, signed URLs or connector secrets in this file.

> Architecture update (**2026-12-27 UTC**): Hosting is consolidated onto **Fly.io only** (three Sprites 2 for private A/B/C plus one separate isolated Fly App Machine `countershot-sample` for the public sample). Vercel and Heroku are no longer used.

## Local CLI and access inventory (redacted)

| Platform | Local CLI | Auth status on workstation | Required for | Confirmed / missing |
| --- | --- | --- | --- | --- |
| Fly.io (`flyctl`) | `v0.5.42` (windows/amd64, BuildDate `2026-12-24`) | Signed in (personal org; redacted) | Three Sprites 2 (`countershot-a`, `countershot-b`, `countershot-c`), four service grants, future isolated Fly App (`countershot-sample`) | **Provisioned (private Sprites 2)**: A, B, C created with labels `role:a`/`role:b`/`role:c`, `auth: sprite`, `private_access: admins`, plus grants `a-to-b-exchange`, `a-to-c-query`, `b-to-a-status`, `b-to-c-compare`. Runtime note: default Node on B is `v26.10.0` and `ffmpeg`/`ffprobe` are not yet installed (align at `T147`). Budget & `countershot-sample` slot still unconfirmed |
| Box (via Sprites connector) | Connected on B (`match: connected`, `access_policy: { sprite_labels: ["role:b"] }`, `scopes: root_readwrite`) | OAuth stored off-Sprite in Fly connector vault | Separate `countershot-input` and `countershot-output-private` folders (`T025`, `T132`–`T135`, `T211`, `T215`–`T216`) | **Live `T025` verified**: B-only gateway round-trip passed; A & C returned `HTTP 403`. Privacy enforced via folder fields (`has_collaborations: false`, `is_externally_owned: false`, `is_accessible_via_shared_link: false`, `shared_link: null`); `/collaborations` endpoint is unsupported (`403`) on connector |
| Pinecone (via Sprites connector) | Connected on B (`match: connected`, `access_policy: { sprite_labels: ["role:b"] }`) | Key stored off-Sprite in Fly connector vault | Scoped window discovery on document index `countershot-windows` (`X-Pinecone-Api-Version: 2026-10`) | **Live `T025` verified**: index `Ready` (`aws`/`us-east-1`, `OnDemand`, `dense` 128-dim cosine + `sparse`). B-only gateway round-trip passed; A & C returned `HTTP 403`. **Action**: rotate the Pinecone key pasted in chat after setup |
| Docker Desktop | Installed; daemon responding (`docker info` exit `0`) | Local only | Building and inspecting `infra/sample.Dockerfile` (`T163`, `T165`) | Available locally |

## Planned three-role private architecture (authorization required)

| Role label | Sprite slot | Permitted outbound grants | Connectors |
| --- | --- | --- | --- |
| `countershot-a` | Slot 1 (owner A web + internal status listener) | `A → B` exchange, `A → C` query, optional authorized `AI_BASE_URL` | **None** (must deny Box and Pinecone) |
| `countershot-b` | Slot 2 (owner B web + internal exchange listener + 15-min UTC scan automation) | `B → A` status, `B → C` compare, Box & Pinecone Sprites gateways | **Box + Pinecone** (dedicated cleared accounts only) |
| `countershot-c` | Slot 3 (internal query + compare listeners only; no web UI) | **None** | **None** (must deny Box and Pinecone) |
| `countershot-sample` | Separate Fly App Machine (public sample UI + `/sample/api/*` same-origin; ephemeral disk) | **None** (no private network grants to A/B/C) | **None** (cleared fixtures only) |

## Cost and budget limits

- Fly.io Sprites 2 usage & Free-plan eligibility: **Unconfirmed** — verify against authorized org before `T025 -Live`.
- Box developer / free account capacity & file limits: **Unconfirmed** — confirm 30 MiB input / 50 MiB multipart / 64 MiB response compatibility during `T025`.
- Pinecone index capacity & query/write billing: **Unconfirmed** — set explicit cap before provisioning the single document index.
- Fly.io public sample Machine (`countershot-sample`) tier/budget: **Unconfirmed** — confirm single small Machine fits operator quota/budget before `T167`.

## Preflight & provisioning dry-run status (`2026-12-27 UTC`)

- `infra/preflight.ps1 -DryRun`: **Passed (dry-run only; `connectorEvidence: false`)** — confirmed `flyCliVersionOk: false` (`v0.4.40 < 0.5.34`), `flyOrgConfigured: false`, B-only Box/Pinecone grant checks, pinned `X-Pinecone-Api-Version: 2026-10`, and A/C denial plan.
- `infra/sprites.ps1 -DryRun`: **Passed (dry-run only)** — 3 private roles (`countershot-a`, `countershot-b`, `countershot-c`), 4 exact directed grants, zero schedules in Phase 2, zero inherited labels, zero outbound grants on C.
- `tests/infra/preflight.Tests.ps1` + `tests/infra/provision.Tests.ps1`: **8/8 passed** under Pester `3.4.0`.
- **Live preflight (`T025 -Live`)**: **Pending** — blocked on `BLK-001` (`flyctl >= 0.5.34`) and `BLK-003` (Fly org auth, 3 Sprites 2 slots, dedicated Box/Pinecone accounts and operator authorization).

## Active blockers and preflight reservation

1. **Fly CLI gap (`BLK-001`) — RESOLVED (`2026-12-27 UTC`)**: Upgraded to `flyctl v0.5.42`. Three private Sprites 2 (`countershot-a`, `countershot-b`, `countershot-c`) and 4 directed service grants (`a-to-b-exchange`, `a-to-c-query`, `b-to-a-status`, `b-to-c-compare`) are provisioned.
2. **Pinecone live `T025` — COMPLETE (`2026-12-27 UTC`)**: Index `countershot-windows` is `Ready`; connector is restricted to `sprite_labels: ["role:b"]`; live sparse, dense, RRF fused search, decoy isolation, `POST documents/fetch`, `POST documents/list`, `POST documents/delete`, verified absence, and `HTTP 403` denials on A and C all passed. **Follow-up**: rotate the Pinecone API key that was pasted in chat.
3. **Box live `T025` — COMPLETE (`2026-12-27 UTC`)**: Dedicated clean Box account connected and tightened from prefix to exact `access_policy: { sprite_labels: ["role:b"] }`. Created separate `countershot-input` and `countershot-output-private` folders; verified `HTTP 403` denials on A and C; verified folder privacy fields (`has_collaborations`, `is_externally_owned`, `is_accessible_via_shared_link`, `shared_link`); uploaded disposable `t025-probe-disposable.mp4` (`22452` bytes) via multipart `POST /upload/files/content` (attributes before file) and verified pinned-version read-back (`redirected: false`, byte count & SHA-256 match, version unchanged). Note: `GET /2.0/folders/{id}/collaborations` returns `403` on the connector, so privacy checks must use the folder fields above. Account owner may remove `t025-probe-disposable.mp4` from `countershot-output-private`.
4. **AI credentials check**: `D:\StemProof\.env` contains no `AI_MODEL`, `AI_API_KEY`, or `AI_BASE_URL` keys (only unrelated database/OIDC/SMTP/R2 keys). Countershot remains in safe deterministic `policy` mode unless separate AI credentials are supplied privately to role A.
5. **Runtime alignment for `T147`**: Default Node on `countershot-b` is `v26.10.0` (not `24.11.1`) and `ffmpeg`/`ffprobe` are not preinstalled; install pinned Node `24.x` (via `mise`) and `ffmpeg` during `T147` deployment.
6. **Local work unaffected**: Phases 3–6 local implementation proceed independently of Box setup and phone recordings.

## Isolated sample app

**Local verification only · 2026-12-28 UTC.** The [release review](release.md) remains open. No Fly app was created or updated in this rehearsal. The steps below separate local preparation from the approved release.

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
3. From the tested inputs run `fly deploy --config fly.sample.toml --ha=false --local-only` and compare the deployed image digest to the reviewed artifact. Keep the previous approved registry digest for rollback. Check `fly status -a countershot-sample` and the Machine count, network, runtime settings and health. No public release is complete while any of these differ.
4. Check HTTPS enforcement, `/sample/`, deep links and the two uncached descriptors. Compare `/sample/api/health` and `/sample/version.json` against the approved release ID and client digest. Inspect session cookies for host-only scope, path `/sample/`, Secure, HttpOnly and SameSite Strict. Verify uncached authorized byte ranges (206), a forbidden foreign origin (403), no direct fixture path and denial of stale and foreign media.
5. Set `$env:COUNTERSHOT_SAMPLE_TEST_ORIGIN = 'https://countershot-sample.fly.dev'` for the two-profile Playwright command above. Repeat the [manual review](release.md#reproduce-on-loopback). Check provider, save and owner routes are absent. Record redacted positive and denied results, network checks and the matching release identity for SC-009. Clear the variable after testing.

### Operations

Rebuild, retest and reapprove changed inputs before each update. Restart only the identified sample Machine with `fly machine restart <machine-id> -a countershot-sample`. Verify that old cookies require a fresh start, stale media fails and a new visitor can complete the flow. For rollback deploy the previously approved digest with `fly deploy --config fly.sample.toml --ha=false --image <registry-reference-at-digest>` and repeat the checks. Withdraw the app if no approved fallback exists.

The machine may stop when idle and start on demand with zero warm instances. Any restart can end all sessions. Monitor compute, bandwidth and address charges against the approved ceiling. Stopping a Machine with automatic start enabled is temporary. At the agreed end or spending limit, disable incoming traffic and automatic starts, stop the Machine and confirm billing and resource removal with the authorized operator.
