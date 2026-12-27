# Countershot research decisions

Revised 2026-12-27 against the [specification](spec.md) and [brief](../../IDEA.md). This record separates documented capabilities from checks that still require a deployment or recordings.

## 1. What has to run on Fly?

**Decision** — A, B and C run on three Sprites 2. B uses the Box connector for input and approved output, and the Pinecone connector for discovery. Keep the owner apps private. A separate isolated Fly App Machine (`countershot-sample`) hosts the public walkthrough with fixture-only ranking.

**Rationale** — The [event rules](https://fly.io/hackmas/) require a personal agent on Sprites using at least one connector. The [submission form](https://docs.google.com/forms/d/e/1FAIpQLSfyfa0GMCBakU0rt54H54aFKYaVroS7R0yL96fNtbItREuRxg/viewform) accepts multiple connector names. Show one journey with both providers. Neither receipt of a prize nor combined eligibility is assumed. Recheck announcements before entering. Verify [Fly capacity and costs](https://fly.io/pricing?view=full) against the actual account.

**Alternatives considered** — Running the whole agent on an ordinary container app and calling provider APIs directly fails the Hack-mas runtime requirements. A single shared archive weakens the ownership demonstration. Two Sprites with B comparing locally would change the privacy claims and need a design review.

## 2. Which services can communicate?

**Decision** — Use [named internal services](https://docs.fly.io/sprites/sprites-2/internal-network). Give A access to B's narrow exchange and C's query service. Give B access to A's wish-status service and C's comparison service. C initiates no connections. Serve the reviewed cut on demand through A, with B authorizing each read. Leave the owner UIs private for the operator demonstration with separate app sessions. Limit any later public exposure to authenticated web services.

**Rationale** — A connection can wake a sleeping destination. [Per-service URLs](https://docs.fly.io/sprites/concepts/services) allow separate listeners. Grants restrict a whole service, so object checks still belong in Express. Streaming the approved cut avoids an extra durable copy at A and lets B stop future reads immediately. It adds a dependency on B being reachable. Disclose operator access and sleep latency.

**Alternatives considered** — A durable inbox would add cleanup and revocation work on A. Restrict A's temporary composite render to a separate short-lived permission. Never fork a private Sprite into a public sample.

## 3. How does a late recording resume a wish?

**Decision** — B uses [connector discovery](https://docs.fly.io/sprites/sprites-2/connectors) and the selected Box gateway with no caller-supplied provider credential. Restrict access to B by label. Use a dedicated cleared account, read inputs only in the opted-in folder, follow [Box folder markers](https://developer.box.com/reference/get-folders-id-items) and fetch a [specific file version](https://developer.box.com/reference/get-files-id-content). Verify gateway handling of download redirects with a cleared file. Never forward a signed URL to a browser or accept an arbitrary redirect destination.

**Rationale** — [Fly's Box entry](https://fly.io/sprites/ecosystem/) describes broad read/write scope even for reads and a 64 MiB response limit. App-level folder selection does not narrow that provider grant. A 30 MiB exclusive input limit fits comfortably. A [Sprites 2 exec automation](https://docs.fly.io/sprites/sprites-2/automations) runs B's scan every 15 minutes UTC. Missed triggers and interrupted downloads require durable item records, reconciliation and retry limits. Record the scheduled time and completion separately.

**Version coverage** — Use the current files in the opted-in folder. [Box version history](https://developer.box.com/reference/get-files-id-versions) depends on premium account support. Superseded versions cannot satisfy the current-version release rule. Reconcile every observed version, recheck eligibility before comparing even a cached entry and expose incomplete checks. Do not promise capture of versions replaced wholly between observations.

**Alternatives considered** — In-process timers stop during sleep. A manual refresh cannot prove a scheduled discovery. A direct Box key would defeat the connector demonstration. If Box is unavailable, preserve the wish, report a blocked deployment test and continue independent fixture tests.

## 4. Can one JavaScript stack do this?

**Decision** — Use TypeScript, React, Vite, Express 5 and the Node 24 LTS line. Lock dependencies at implementation. Serve only the built web directory via [Express static middleware](https://expressjs.com/en/starter/static-files/). Keep one [SQLite](https://nodejs.org/download/release/v24.11.1/docs/api/sqlite.html) database per role on local persistent storage. Use short transactions, a busy timeout and [worker threads](https://nodejs.org/docs/latest-v24.x/api/worker_threads.html) for intensive matching.

**Rationale** — The local Node 24.11.1 in-memory smoke check returned SQLite 3.50.4 with an experimental warning. The synchronous interface suits small records if transactions never wait for network, model or video processing. Verify the pinned runtime on Linux and Windows. Use the [Express security guidance](https://expressjs.com/en/security/) for transport, session cookies and untrusted input.

**Alternatives considered** — The brief's Python service would add another runtime and duplicate contracts. A managed database and queue add operational cost at one pair. Reconsider SQLite if lock contention or unsupported runtime behavior appears during restart tests.

## 5. Where do the AI settings belong?

**Decision** — Support an OpenAI-compatible chat endpoint as a server-only adapter on A. Treat `AI_BASE_URL` as the API root including any version path, `AI_MODEL` as the provider model ID and `AI_API_KEY` as the direct bearer secret. Use Node fetch with a strict response schema, a short timeout and no automatic paid retries. For an explicitly configured model connector, use its discovered gateway and omit the key. Never mix modes.

**Rationale** — The goal, memory, window choices, follow-up and stop conditions belong to the Sprite agent. With consent the model can choose among eligible next actions using a redacted summary. A deterministic policy runs the workflow without a model and takes over on error. A separate billing status blocks additional paid work on an uncertain call. No authorization or ranking evidence depends on a paid response. The two required connectors remain independent of model mode. [Vite environment variables](https://vite.dev/guide/env-and-mode) prefixed with `VITE_` enter client code. Keep credentials entirely out of the web build, browser, test recordings and logs.

**Alternatives considered** — A general autonomous shell or model approval would let untrusted input change authority. A mandatory provider would block local tests and require a purchase decision. A direct model call alone gives no evidence of Sprites connector use.

## 6. Can the two phones agree on an instant?

**Decision** — On cleared local fixtures, compare normalized short sound envelopes as a baseline. For the deployed path, produce timed spectral landmarks locally with [fft.js](https://github.com/indutny/fft.js). Use offset agreement across multiple non-silent regions, compare runners-up and require coverage of the chosen instant. Calibrate thresholds only on tuning takes, freeze them before evaluation and abstain on ties.

**Rationale** — Dates and repeated words cannot distinguish simultaneous recordings reliably. Only a real two-device trial can establish feasibility. Keep test answers outside the search inputs. Verify both signs and partial overlap before promising timing accuracy.

**Alternatives considered** — Uploading both soundtracks for comparison violates the scope. A single loud clap is useful for measurement but weak evidence on its own. Face recognition and synthetic views are excluded.

## 7. What exactly gets played?

**Decision** — Use FFprobe timing and orientation, [FFmpeg trim and atrim](https://ffmpeg.org/ffmpeg-filters.html#trim), explicit stream selection and [metadata and chapter exclusions](https://ffmpeg.org/ffmpeg.html#Advanced-options). Re-encode and verify the final bytes before review. Use a shared origin for both tracks. A controls playback with one soundtrack, captions and B muted. Observe [presented frame timing](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback) with a current-time fallback.

**Rationale** — A seek bar cannot enforce release limits. Offsets can have either sign and mobile video may be rotated or variable-rate. Check decoded frames and audio around both boundaries. Use [Playwright with a branded browser](https://playwright.dev/docs/browsers#media-codecs) for codec coverage and a physical phone for playback behavior.

**Alternatives considered** — Stream copying at keyframes risks leaking surrounding content. Independent audio produces echo. If synchronization fails, stop and explain the failure. A combined preview from approved inputs is a possible later improvement.

## 8. How can visitors try it safely?

**Decision** — Deploy a separate isolated [Fly App Machine](https://fly.io/docs/machines/) (`countershot-sample`, configured via `fly.sample.toml` and `infra/sample.Dockerfile`) running the fixture-only Express role and FFmpeg while serving the built `dist/web-sample` static UI on the **same HTTPS origin** (updated from Vercel + Heroku on 2026-12-27 UTC to simplify to one platform and avoid cross-origin rewrite quirks). Disable response caching for all session and media paths. Use cleared samples only. Validate cookies, range responses, isolation and reset through the deployed URL.

**Rationale** — Hosting everything on Fly.io avoids managing three cloud accounts, removes the external Vercel→Heroku proxy rewrite (simplifying cookies, `no-store` caching and `206` byte ranges), and reconciles four targets instead of five. An ordinary Fly App container avoids consuming a fourth Sprite slot while keeping ephemeral disk for disposable visitor sessions and zero private network grants, connectors or operator secrets. On restart offer a fresh session with an explanation. Confirm hosting availability and cost before deployment.

**Alternatives considered** — A fourth Sprite consumes additional capacity. A static video cannot exercise consent. Running the sample locally is useful during development but does not verify the public link.

## 9. Which guarantees require a live check?

**Decision** — Recheck authorization before every controlled playback action, including buffered replay. Enforce access loss at the authority immediately, expire the player's short permission locally and separately measure removal of controlled copies within 15 minutes. Use one removal service and one retry policy. See [lifecycle](data-model.md) and [playback checks](contracts/http.md#playback-authorization).

**Rationale** — Local media can replay without another file request. Sleep or network loss can delay removal, so a missed cleanup target must remain visible. The player cannot recall an independent recording or download.

**Alternatives considered** — A download URL alone would leave replay unchecked. Waiting for a scheduled scan to enforce access would allow stale sessions. Checking both services and invalidating on a lost response prioritizes consent over offline playback.

## 10. Can sound search earn its place?

**Decision** — Test overlapping window retrieval using custom sparse landmarks and a coarse dense histogram in one Pinecone document index. Use [hybrid search](https://docs.pinecone.io/guides/search/hybrid-search) and server-side [reciprocal rank fusion](https://docs.pinecone.io/guides/search/reciprocal-rank-fusion). The two rankings use different scales. Fusion combines rank positions. Neither can supply the offset. Keep C's timed verification, including rival checks across the small collection. A missed winner blocks a proposal.

**Reason to test** — An exact peak combination might disappear on the far microphone. The broader description may help, or may overvalue room noise. Measure each path, then publish all failures. For a tiny collection a full local scan may be cheaper. Do not claim a speed gain without evidence. The [partner video](https://youtu.be/Uo7tIQUFHnk) supplies inspiration, not an acceptance test.

**Compatibility risk** — [Fly's catalog](https://fly.io/sprites/ecosystem/) documents a legacy default for the Pinecone gateway. Pin the document version header, verify schema, fused search, freshness and cleanup on a real Sprite at T025. Confirm payload limits and charges before scaling. [Probe and search contract](contracts/discovery-export.md).

## 11. Why return the film to Jo?

Jo already authorized the Box account. A second account or a public link adds access that this story does not need. A renders only after Jo permits that use. Alex's separate approval permits the first transfer of A's picture and sound. Jo verifies those same bytes before saving. [Fly's upload guidance](https://community.fly.io/t/box-connector-enable-file-upload-and-version-endpoints/29168) supports a small multipart upload. Verify a new file by read-back. Confirm the gateway exposes enough folder access information to enforce private destinations. If that cannot be established, block saving. Never promise to take back a delivered copy.

## Remaining evidence

The architecture decisions are complete. Provider compatibility, available accounts, partner terms, real input permissions, service denials, cross-device timing, hosting costs and scheduled execution remain verification items. No private account was inspected and no application result is claimed.
