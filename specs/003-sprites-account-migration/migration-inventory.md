# Migration inventory

Paths from repository root. Proposed files are marked new. V numbers refer to the [matrix](verification-matrix.md).

| Component and files | Current → target | Risk and check |
|---|---|---|
| `fly.workspace.toml`, `infra/workspace.Dockerfile`, `scripts/workspace.ts`, `scripts/owner-worker.py` | Machine command and mounted recovery volume → same tested runtime with explicit non-root launch, no import | High V1, V2 |
| `server/store/cloud.ts`, `server/store/cloud-worker.ts`, `server/store/projection.ts` | Optional managed store → mandatory in hosted account mode, current lock and verified rebuild | Critical V2 |
| `server/workspaces.ts`, `server/http/session.ts`, `server/workspace-accounts.ts` | Machine identity, directory and home sessions → exact approved host, verified rate-limit identity, session retirement and readiness | Critical V2, V3 |
| `server/integrations/partners.ts`, `server/integrations/workos.ts`, `server/guest-access.ts`, `server/guest-mail.ts` | Old origin pins and pending in-memory authentication → approved callbacks, bounded idle and safe restart | High V3, V4 |
| `server/integrations/owner-box-auth.ts`, `server/integrations/owner-export.ts`, `server/owner-box.ts` | Shared grant and URL origin → fixed installation binding, new public callbacks | Critical V5 |
| `web/src/main.tsx`, `web/src/Account.tsx`, `web/src/GuestAccess.tsx`, `web/src/Events.tsx`, `infra/legacy-entry.mjs` (new) | Old URLs → safe fixed navigation, validated fragment resume after authentication | High V4 |
| `web/src/Entry.tsx`, `web/src/Demo.tsx`, `server/demo/host.ts`, `infra/pack-demo.mjs`, `infra/sync-visitor.mjs`, `infra/visitor-install.mjs` | Hardcoded return and probe → approved origin, same visitor and independent pin | High V6 |
| `server/media/limits.ts`, `server/personal-library.ts`, `server/events.ts`, `server/event-films.ts` | Same upload, streaming and permissions through new ingress | High V7 |
| `infra/workspace-schedule.mjs`, `infra/workspace-schedule.cron.txt`, `server/reconciliation.ts` | External cron → local wake calling the sole service | High V8 |
| `server/agent/hosted.ts`, `infra/production-planner.mjs`, `server/integrations/speech-transport.ts`, `scripts/speech-adapter.ts`, `server/demo/gateway.ts` | Preserve existing private routes and connector scopes | High V9 |
| `.github/workflows/ci-cd.yml`, `infra/account-release.mjs` (new) | Image deploy, old Host smoke, staged pin → protected Sprite release, compatibility and rollback | Critical V10, V11 |
| `README.md`, `docs/deployment.md`, `docs/operations.md`, `docs/release-audit.md` | Replace active instructions after proof, date retained historical records | Medium V11 |

Review only matched live references, including provider consoles, email templates, QR, metadata, monitoring and workflow summaries. Preserve 001/002 evidence and fixture sample addresses.
