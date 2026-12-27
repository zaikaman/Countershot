# Deployment Inventory and Access Status

Last updated: **2026-12-27 UTC** (Phase 1 / `T004`).

No live Fly.io, Box or Pinecone resources have been provisioned or mutated by this project yet. Never record org IDs, emails, account IDs, tokens, signed URLs or connector secrets in this file.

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
