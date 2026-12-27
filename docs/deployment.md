# Deployment Inventory and Access Status

Last updated: **2026-12-27 UTC** (Phase 1 / `T004`).

No live Fly.io, Box, Pinecone, Vercel or Heroku resources have been provisioned or mutated by this project yet. Never record org IDs, emails, account IDs, tokens, signed URLs or connector secrets in this file.

## Local CLI and access inventory (redacted)

| Platform | Local CLI | Auth status on workstation | Required for | Confirmed / missing |
| --- | --- | --- | --- | --- |
| Fly.io (`flyctl`) | `v0.4.40` (windows/amd64) | Not signed in (`auth whoami` exit `1`) | Three Sprites 2 (`countershot-a`, `countershot-b`, `countershot-c`), internal services, automations, connectors (`T025`, `T147`–`T152`, `T215`–`T216`) | **Blocked**: CLI below required minimum **`0.5.34`**; org, 3 Sprites 2 slots and usage budget unverified |
| Box (via Sprites connector) | Discovered on B via `sprite-env connectors find box` | N/A locally | Jo's opted-in input folder and separate private output folder (`T025`, `T132`–`T135`, `T211`, `T215`–`T216`) | **Unverified**: dedicated cleared Box account, connector enablement (B-only), input/output folder privacy check and write authorization pending |
| Pinecone (via Sprites connector) | Discovered on B via `sprite-env connectors find pinecone` | N/A locally | Scoped window discovery with pinned header `X-Pinecone-Api-Version: 2026-10` (`T025`, `T202`, `T215`) | **Unverified**: dedicated Pinecone account, document index provisioning authorization, connector enablement (B-only) and usage/cost limit pending |
| Vercel | `66.6.0` (native) | Signed in (`whoami` exit `0`) | Public sample Vite build with fixed `/sample/api/*` rewrite (`T164`, `T167`–`T168`) | **Unverified**: target Vercel project selection, deployment approval and cost limit pending |
| Heroku | `11.14.0` (win32-x64) | Signed in (`auth:whoami` exit `0`) | Single isolated sample web container dyno (`T163`, `T167`–`T168`) | **Unverified**: app slot, container stack capacity, runtime memory ceiling and usage budget pending |
| Docker Desktop | Installed; daemon responding (`docker info` exit `0`) | Local only | Building and inspecting `infra/sample.Dockerfile` (`T163`, `T165`) | Available locally |

## Planned three-role private architecture (authorization required)

| Role label | Sprite slot | Permitted outbound grants | Connectors |
| --- | --- | --- | --- |
| `countershot-a` | Slot 1 (owner A web + internal status listener) | `A → B` exchange, `A → C` query, optional authorized `AI_BASE_URL` | **None** (must deny Box and Pinecone) |
| `countershot-b` | Slot 2 (owner B web + internal exchange listener + 15-min UTC scan automation) | `B → A` status, `B → C` compare, Box & Pinecone Sprites gateways | **Box + Pinecone** (dedicated cleared accounts only) |
| `countershot-c` | Slot 3 (internal query + compare listeners only; no web UI) | **None** | **None** (must deny Box and Pinecone) |

## Cost and budget limits

- Fly.io Sprites 2 usage & Free-plan eligibility: **Unconfirmed** — verify against authorized org before `T025 -Live`.
- Box developer / free account capacity & file limits: **Unconfirmed** — confirm 30 MiB input / 50 MiB multipart / 64 MiB response compatibility during `T025`.
- Pinecone index capacity & query/write billing: **Unconfirmed** — set explicit cap before provisioning the single document index.
- Vercel & Heroku public sample tier/budget: **Unconfirmed** — confirm single dyno and static rewrite fit operator budget before `T167`.

## Active blockers and preflight reservation

1. **CLI version gap (`BLK-001`)**: Installed `flyctl` is `v0.4.40`, below the `0.5.34` minimum needed for documented Sprites 2 connector and automation commands. Upgrade to `>= 0.5.34` (with operator approval) and re-run `flyctl version`.
2. **Fly auth & three-role test authorization (`BLK-003`)**: Sign into the authorized Fly org (outside logs/Git), verify capacity for three Sprites 2 instances, and reserve a scoped operator session for `T025` (`infra/preflight.ps1 -Live`).
3. **Dedicated cleared Box & Pinecone accounts**: Create or assign dedicated cleared accounts with no personal archives, enable connectors strictly on `countershot-b`, confirm Box folder privacy semantics and Pinecone `2026-10` document routes, and verify denials from A and C.
4. **Local work unaffected**: Phases 1–2 local build, synthetic tests, timing proof (`T015`–`T024`), and local fixture-based development (`T026`–`T146`, `T197`–`T214`) proceed without live cloud access. Only `T025 -Live`, `T147`–`T152`, `T215`–`T216`, `T167`–`T168` and release sign-off require live cloud authorization.
