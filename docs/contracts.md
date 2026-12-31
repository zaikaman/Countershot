# Reconciled Contract Inventory

## 002 T005 — Which service handles the action

The same path on two origins does not confer the same authority. Keep [the five verified inputs](footage-research.md#002-t003--verified-meeting-excerpts-31-december-2026-utc) separate from user libraries. The [002 interfaces](../specs/002-restore-discovery/contracts/discovery.md) describe planned work. No scheduled account endpoint or new public visitor admission is asserted here.

| Product and actions | Identity, allowed inputs and credentials |
| --- | --- |
| Older isolated sample Machine · /sample/ and /sample/api | A disposable session simulates Alex (room-01/02/03) and Jo (seat-01/02). Local sound search, private review, trim, decline, playback and reset use only those five pinned files and captions. Same-profile tabs share the session. No signup, uploads, scheduled work, provider, account, export or peer credentials. |
| Visitor Sprite · demoApplication on its own origin | POST /api/demo/start admits or resumes a generation via its own hosted __Host-countershot_demo cookie. GET /api/demo/status reports progress. POST /api/demo/role accepts role a or b. Reset and role changes invalidate old authority. Check origin and current CSRF on mutations after admission. Library, event, wish and review actions are confined to the active role and visit. Jo alone can preview an opaque choice and POST /api/demo/add with choice seat-01 or seat-02. Reject arbitrary uploads, folders and private IDs. Live intake requires the isolated Box connector and temporary cleanup grant, scoped Pinecone data and metered planning through Fly connectors. No customer credentials, mail or account cookie forwarding. Admission is closed. |
| Consumer Machine · public entry, /api/register, /api/session, /api/guest, /api/recordings, /api/solo and /api/events | Real owners sign in separately. Verified guests need event membership and cannot switch roles. The public paired example uses room-01 and seat-01. Signup starts empty. Test accounts use only controlled identities and authorized uploads. The Machine owns the account volume, private evidence, guest SMTP, distinct Box Library and Export OAuth clients, encrypted per-owner tokens and planner proxy grant. Scope, version and explicit consent govern each use. The private planner Sprite receives bounded categorical signals. No media, free text or account secrets go to the model. |
| Private operator A, B and C · peer and scheduled work below | A requests, B controls its selected Box inputs, index and releases, C compares. Use only separately authorized operator recordings, directed service grants and peer secrets, and role-bound connectors. Keep operator sessions, scheduler, proof materials and credentials out of all public clients and visitor stores. Neither simulated role can become a real owner. |

**002 T011–T013, local candidate.** The visitor origin itself is the direct sample link. A signed-out account page reads the validated destination from /health and checks GET /demo-status separately. Only the server probes that origin’s /health and /ready, with no credentials, redirects or visit creation. Both hosted replies must agree on a release and match COUNTERSHOT_DEMO_SHA256 when supplied. The account response contains only availability (available, full, cleaning, limited or unavailable). Full, cleaning and limited permit a return with an existing visitor cookie. A local HTTP test installation reports availability separately while /ready remains 503. Only live admission can claim readiness. A failed probe leaves registration and sign-in available.

Alex’s prepared personal library holds seat-02, room-02 and room-01. Jo has separate versions of room-02 and room-03. The two roles simulate owners with independent copies of the table recording. A digest cannot match itself. The personal scan uses the supplied board interval and searches eligible recordings. The visitor can change the question, mark and interval. The workshop request uses the later exchange. The separate visitor arrival path starts from Alex's room recordings. Keep seat-01 out of searchable arrival inventory until Jo contributes it. Do not infer permission from matching bytes. A new hosted search requires its own planning authorization. Provider failure cannot authorize a match. Scope release to the reviewed cut, current recipients and revision. Permanent export needs separate approval. See [operations](operations.md) for open provider checks.

The original inventory covers the operator service as of **2026-12-27 UTC** (`T013`). The regular account service uses different routes and authorization. See the [release audit](release-audit.md), [discovery setup](deployment.md#account-library) and [export protocol](event-copies.md).

For regular accounts the Box status response includes `grant`. POST `/api/box/connect` requires that exact scope (`root_readonly` by default, `root_readwrite` only when configured) in the `grant` field and rejects an outdated or absent value. Reading may follow one HTTPS redirect to a permitted Box delivery host without forwarding credentials. File writes use a distinct client, a separate callback and one approval per file.

### Account Box settings

Read `GET /api/box` for the current settings. The opaque `revision` binds the connection and the folder selection. A connected account has a revision even before its first selection. Pin the value when opening a draft or a confirmation. Send that exact revision on `POST /api/box/scope`, `/check` and `/disconnect`. A 409 requires reviewing the new settings. Never retry an old change with a newer revision. Background inventory checks and token refreshes do not change a folder draft. Replacing the connection does.

The status counts `duplicates` and `removed` are subsets of `skipped`. A removed entry represents a local copy deleted by the owner. The recording list marks a Box import with `fromBox: true` for that owner. It does not include the storage account, folder or remote file identifier.

### Owner discoveries and interrupted checks

The [private edit check](../server/owner-edits.ts) compares only the owner's enabled sound and picture index. Before ranking independent angles, prefer the longer recording for an edit with a single verified placement. Require at least eight half-second samples, close agreement across the entire picture sequence, motion in both versions, and exact timed sound evidence in every block. The current check uses half-second placements only. If placement is uncertain the original rivalry rules apply. The weaker resemblance check can refuse a result but cannot promote a different candidate.

Edits stay in Library. A search from a shorter version retains its chosen clock and excludes its own parent. With no separate matching camera, a direct search at a known edit reports a likely copy. An already saved miss can continue waiting. These grouping rules apply only to private discovery. Event and cross-owner comparisons retain their own scope and refusal rules. Index format stays unchanged. Automatic scan revision `scan-4` invalidates the previous result and cursor on upgrade.

On `GET /api/solo`, automatic discoveries use the first camera’s clock. A frame at `t` on that clock occurs at `t + offsetMs` on the other. The scanner can join windows for the same two versions in either direction if they touch or overlap on **both** clocks and their full range of offsets is at most 40 ms. The strongest window supplies the mark, timing and scores. The playable interval stays within both covered ranges. `joined: true` means that verified coverage extended beyond the strongest section. Explicit searches, wishes and shared cuts retain their own bounds.

An incomplete Box inventory pauses new comparisons. An interrupted page alone does not invalidate a previous listing under the same authorization. After Box rejects authorization, affected wishes retain `status: "found"` with `match: null` while paused. The server omits affected discoveries and returns 503 on start or renewal of affected personal playback. Reconnection needs the same account and a completed listing under the new authorization. Removal of a source follows the existing withdrawal path. This playback rule concerns synchronized results in the private library. It does not recall media already delivered or delete an owner’s independent uploads.

See [owner Box integration tests](../tests/integration/owner-box.test.ts), [automatic timing cases](../tests/unit/discoveries.test.ts) and [the browser check](device-checks.md#one-continuous-moment).

Normative sources:
- [HTTP contracts](../specs/001-find-another-view/contracts/http.md)
- [Agent, media and timing contract](../specs/001-find-another-view/contracts/agent-media.md)
- [Discovery and Box export contract](../specs/001-find-another-view/contracts/discovery-export.md)
- [Data model](../specs/001-find-another-view/data-model.md)

## Which contract applies

The [implementation brief](implementation-goal.md) extends the original pair specification. The tables below this section record the original routes and test plan. Actual request checks live in [shared contracts](../shared/contracts.ts) and each service's handlers. The [acceptance audit](release-audit.md#acceptance-scenarios) distinguishes local evidence from verified provider operations.

| Earlier limit | Account and visitor behavior | Boundary that remains |
| --- | --- | --- |
| One pair and one folder | [Personal collections](../server/owner-box.ts) allow one, multiple or all owned roots, exclusions and future versions. [Solo discovery](../server/solo.ts) works without a partner. | A personal match only grants access to one's own recordings. A provider listing never grants ownership. |
| No transcripts or word search | [Private evidence](../server/memory.ts) can use captions, speech, sounds and pictures with the owner's selected modes. The demo searches a prepared library. | Text retrieval suggests a time. Sound alignment still verifies timing. A silent recording stays private. No outside processing of questions, images or transcripts is authorized. |
| Optional planning | The [account service](../server/workspaces.ts) requires a relay. The [live demo](../server/demo/service.ts) requires metered planning. [Explicit searches](../server/agent/planner.ts) require the named provider consent and one valid choice of whole, lead or follow. | The model cannot set boundaries outside the selection, decide a match or authorize release. No silent policy fallback. Earlier plans may serve the same authorized wish. |
| One contributor and no notifications | [Events](../server/events.ts) permit independent owner approvals and named viewers. [Guest access](../server/guest-access.ts) uses verified email and optional private notices. | Event membership allows search only. Late members need new approvals. [Legacy group sharing](../server/group-sharing.ts) still requires unanimous contributors. Permanent copies require a separate decision. |
| Fixture-only visitor | The isolated public exercise keeps its fixture-only routes. The dedicated visitor Sprite limits each generation to approved inputs and separate provider state. | No personal uploads, arbitrary provider references or cross-visit playback. A test provider cannot establish live admission readiness. |

## Deviations reconciled in T013

1. **`POST /api/saves/{id}/authorize` added to the owner table** in `contracts/http.md` (previously mentioned only in prose) with locked request `{action, grantAlias, grantRevision, saveRevision, playId, sequence}` and response `{playId, sequence, saveRevision, grantRevision, validForMs, expiresAt}`.
2. **Role-specific save decision enum locked**: `POST /api/saves/{id}/decision` accepts `'allow_transfer' | 'decline'` on A and `'authorize_upload' | 'decline'` on B; `POST /api/saves/{id}/acknowledge` accepts `{saveRevision, digest}` and returns `{saveId, saveRevision, digest, acknowledgedAt, state}`.
3. **Explicit pair, review acknowledgment and collection resume fields locked**: `POST /api/pairs` requires `searchDisclosureVersion` and `featureProcessingConsent: true`; `POST /api/reviews/{id}/acknowledge` accepts `{reviewRevision, previewDigest}` and returns `{reviewId, reviewRevision, previewDigest, previewedAt}`; `POST /api/collection/resume` accepts `{collectionRevision, pausedCheckId}`.
4. **`GET /receipts/{eventId}` added explicitly to the Internal Services table** for all four directed listeners (`A→B`, `A→C`, `B→A`, `B→C`), returning `{eventId, appliedRevision, status, appliedAt}` or `unknown`.
5. **Health and readiness endpoints added**: `GET /health` and `GET /ready` on A, B, C, and `GET /sample/api/health` on the sample service return uncached nonsecret `{status, role, buildId}` for release reconciliation (`plan.md`, `T042`, `T148`, `T158`, `T165`).
6. **`DELETE /queries/{alias}` status and `POST /saves/{alias}/render` media stream locked**: `DELETE` returns `204`; `POST /saves/{alias}/render` carries `{saveRevision, grantAlias, grantRevision, pairRevision, wishRevision, renderGrantId}` in JSON and returns bounded `video/mp4` with `Cache-Control: private, no-store`.
7. **Wire timing and projection payloads locked**: `PUT /queries/{alias}` uses `{lengthMs, instantMs, extractorVersion, expiry, landmarks}` (omitting `S` and `durationA`); `POST /compare` uses `{batchIndex, batchTotal, candidates}` returning per-batch evidence to B only; ready events carry `{startRelMs, durationMs, shiftMs, label, confirmedAt, adjustmentMs, expiry}`; `POST /queries/{alias}/features` returns `{sparse: {indices, values}, dense, featureVersion, projectionVersion}` (Pinecone gateway wire fields remain subject to the `T025` live probe).
8. **Visitor allowlist locked**: `/sample/api` explicitly lists every permitted fixture route and excludes login, uploads, caption edits, pairs, consent writes, collections, saves, connectors, peer endpoints and scheduling.

## Common error, header and polling rules

- **Error envelope**: `{code, message, action, retryAt?}`. Never include paths, provider payloads, private reasons or media bytes.
- **Status codes**: `200` read/complete, `201` created, `202` async accepted (`Location: /api/operations/{operationId}` + `{operationId, resourceId, revision, state, retryAfterMs}`), `204` deleted, `206` valid single byte range, `400` invalid shape/unknown field, `401` unauthenticated, `403` forbidden, `404` inaccessible/hidden, `409` conflict/stale/changed idempotency body, `410` known closed request, `413` oversized, `416` invalid range (post-auth only), `422` unusable media or interval, `429` throttled, `503` incomplete dependency check.
- **Headers**: `Cache-Control: private, no-store` on all session, review, save, media and readiness responses; `Idempotency-Key` required on retriable writes; `ETag` on versioned reads/writes; `If-Match` required on edits and decisions; CSRF token + exact origin on authenticated browser writes; `X-Pinecone-Api-Version: 2026-10` on B's Pinecone gateway calls.
- **Operation polling**: Start at `250 ms`, back off to `2000 ms`, stop on terminal/paused/closed/logout/unmount. Never replay a write to check progress.

## Wire coordinate contract

- Request origin `S` and `durationA` remain solely on A.
- A sends `L = E - S`, `q = selectedA - S`, and landmarks `x = timeA - S` (`0 <= x < L`).
- C computes `shiftMs: k = y - x`.
- B intersects `[k, k+L)` with `[0, durationB)` and inward trim/encoder bounds to `[u, v)`, requires `u <= k + q < v`, and sends `{startRelMs: u - k, durationMs: v - u, shiftMs: k}` only after approval.
- A validates `0 <= startRelMs <= q < startRelMs + durationMs <= L` and restores `startA = S + startRelMs`, `d = k - S`.
- Regression oracle: `S = 5000`, `E = 13000`, `L = 8000`, `selectedA = 8200` (`q = 3200`), `laughB = 13600` (`d = +5400`, `k = 10400`), `[u, v) = [11400, 17400)` → `startRelMs = 1000`, `durationMs = 6000` → `startA = 6000`, `endA = 12000`, `excerptTime = 2200`.

## Endpoint, caller and test matrix

### Private owner web APIs (prefix `/api`, same-origin)

| Surface | Method & path | Caller | Owning task | Primary tests |
| --- | --- | --- | --- | --- |
| Both | `POST /session`, `GET /session`, `DELETE /session` | Owner UI (`web/src/client.ts`) | `T039` | `tests/contract/roles.test.ts`, `tests/browser/session.spec.ts` |
| Both | `GET /consent` | Owner UI (`web/src/Pairing.tsx`) | `T071` | `tests/contract/pairs.test.ts` |
| Both | `GET /pairs/current`, `POST /pairs`, `DELETE /pairs/{pair}` | Owner UI (`web/src/Pairing.tsx`) | `T070`, `T071` | `tests/contract/pairs.test.ts`, `tests/browser/request.spec.ts` |
| Both | `GET /recordings`, `POST /recordings`, `GET /recordings/{id}/media` (`GET`/`HEAD` + range) | Owner UI (`web/src/Library.tsx`) | `T072` | `tests/contract/recordings.test.ts`, `tests/integration/probe.test.ts` |
| Both | `GET /recordings/{id}/captions`, `PUT /recordings/{id}/captions` | Owner UI (`web/src/Captions.tsx`) | `T073` | `tests/contract/recordings.test.ts`, `tests/browser/owners.spec.ts` |
| Both | `GET /operations/{id}` | Owner UI (`web/src/client.ts`) | `T042` | `tests/contract/wishes.test.ts`, `tests/browser/session.spec.ts` |
| A | `GET /wishes`, `POST /wishes`, `GET /wishes/{id}`, `DELETE /wishes/{id}` | Alex UI (`web/src/RequestMoment.tsx`, `WishStatus.tsx`) | `T074` | `tests/contract/wishes.test.ts`, `tests/browser/request.spec.ts` |
| A | `POST /wishes/{id}/save`, `POST /wishes/{id}/check` | Alex UI (`web/src/FollowUp.tsx`) | `T140` | `tests/contract/follow-up.test.ts`, `tests/browser/follow-up.spec.ts` |
| A | `POST /wishes/{id}/playback` | Alex player (`web/src/usePlayback.ts`) | `T110` | `tests/contract/placement.test.ts`, `tests/unit/playback.test.ts`, `tests/browser/owners.spec.ts` |
| A | `GET /wishes/{id}/media` (`GET`/`HEAD` + range) | Alex player (`web/src/BothSides.tsx`) | `T110` | `tests/contract/grants.test.ts`, `tests/integration/release.test.ts`, `tests/browser/owners.spec.ts` |
| B | `GET /reviews`, `GET /reviews/{id}` | Jo UI (`web/src/ReviewInbox.tsx`) | `T075` | `tests/contract/reviews.test.ts`, `tests/browser/review.spec.ts` |
| B | `POST /reviews/{id}/preview`, `GET /reviews/{id}/media` (`GET`/`HEAD` + range) | Jo UI (`web/src/ReviewCut.tsx`) | `T098` | `tests/contract/reviews.test.ts`, `tests/integration/cut.test.ts`, `tests/browser/review.spec.ts` |
| B | `POST /reviews/{id}/acknowledge`, `POST /reviews/{id}/decision` | Jo UI (`web/src/ReviewActions.tsx`) | `T098` | `tests/contract/reviews.test.ts`, `tests/integration/release.test.ts`, `tests/browser/review.spec.ts` |
| B | `GET /grants`, `DELETE /grants/{id}` | Jo UI (`web/src/SharedViews.tsx`) | `T099` | `tests/contract/grants.test.ts`, `tests/integration/cleanup.test.ts` |
| B | `GET /collection/status`, `POST /collection/check`, `POST /collection/resume` | Jo UI (`web/src/Collection.tsx`) | `T141` | `tests/contract/box.test.ts`, `tests/integration/resume.test.ts`, `tests/browser/follow-up.spec.ts` |
| B | `GET /collection/search` | Jo UI (`web/src/Collection.tsx`) | `T205` | `tests/contract/pinecone.test.ts`, `tests/integration/discovery.test.ts`, `tests/browser/follow-up.spec.ts` |
| B | `POST /grants/{id}/saves` | Jo UI (`web/src/Keepsake.tsx`) | `T212` | `tests/contract/saves.test.ts`, `tests/integration/keepsake.test.ts`, `tests/browser/keepsake.spec.ts` |
| Both | `GET /saves`, `GET /saves/{id}`, `GET`/`HEAD /saves/{id}/preview` | Owner UI (`web/src/Keepsake.tsx`) | `T212` | `tests/contract/saves.test.ts`, `tests/integration/keepsake.test.ts`, `tests/browser/keepsake.spec.ts` |
| Both | `POST /saves/{id}/authorize` | Owner UI (`web/src/Keepsake.tsx`) | `T212` | `tests/contract/saves.test.ts`, `tests/browser/keepsake.spec.ts` |
| Both | `POST /saves/{id}/acknowledge`, `POST /saves/{id}/decision`, `DELETE /saves/{id}` | Owner UI (`web/src/Keepsake.tsx`) | `T212` | `tests/contract/saves.test.ts`, `tests/integration/keepsake.test.ts`, `tests/browser/keepsake.spec.ts` |

### Health & readiness (A, B, C, Sample)

| Listener | Method & path | Caller | Owning task | Primary tests |
| --- | --- | --- | --- | --- |
| A, B, C | `GET /health`, `GET /ready` | Platform & `infra/verify.ps1` | `T042`, `T148` | `tests/contract/roles.test.ts`, `tests/infra/release.Tests.ps1` |
| Sample | `GET /sample/api/health` | Platform & `infra/verify.ps1` | `T158` | `tests/integration/sample-deploy.test.ts`, `tests/infra/release.Tests.ps1` |

### Internal peer listeners (separate named Fly services + per-direction secret)

| Direction | Method & path | Caller | Owning task | Primary tests |
| --- | --- | --- | --- | --- |
| A → B exchange | `POST /pair`, `POST /requests`, `POST /check`, `POST /close` | A (`server/agent/wishes.ts`, `close.ts`) | `T070`, `T140` | `tests/contract/comparison.test.ts`, `tests/contract/pairs.test.ts`, `tests/integration/search.test.ts`, `tests/integration/closure.test.ts` |
| A → B exchange | `POST /releases/{alias}/authorize`, `GET`/`HEAD /releases/{alias}` | A (`server/http/wishes.ts`) | `T100` | `tests/contract/grants.test.ts`, `tests/integration/release.test.ts` |
| A → B exchange | `POST /saves/{alias}/render`, `POST /saves/{alias}/film`, `POST /saves/{alias}/close` | A (`server/consent/saves.ts`, `http/saves.ts`) | `T212` | `tests/contract/saves.test.ts`, `tests/integration/keepsake.test.ts` |
| A → C query | `PUT /queries/{alias}`, `DELETE /queries/{alias}` | A (`server/agent/wishes.ts`, `close.ts`) | `T064` | `tests/contract/comparison.test.ts`, `tests/integration/search.test.ts` |
| B → A status | `POST /events`, `GET /active/{alias}` | B (`server/agent/search.ts`, `scan.ts`, `consent/grants.ts`, `saves.ts`) | `T070`, `T100`, `T140`, `T212` | `tests/contract/comparison.test.ts`, `tests/contract/follow-up.test.ts`, `tests/contract/saves.test.ts` |
| B → A status | `GET /saves/{alias}/active` | B (`server/consent/saves.ts`, `integrations/box-upload.ts`) | `T212` | `tests/contract/saves.test.ts`, `tests/integration/keepsake.test.ts` |
| B → C compare | `POST /compare`, `DELETE /queries/{alias}` | B (`server/agent/search.ts`, `close.ts`) | `T064` | `tests/contract/comparison.test.ts`, `tests/integration/search.test.ts` |
| B → C compare | `POST /queries/{alias}/features` | B (`server/agent/retrieve.ts`) | `T201` | `tests/contract/comparison.test.ts`, `tests/integration/discovery.test.ts` |
| All 4 directions | `GET /receipts/{eventId}` | Originating peer outbox reconciler (`server/store/events.ts`) | `T041` | `tests/contract/roles.test.ts`, `tests/contract/comparison.test.ts`, `tests/integration/store.test.ts` |

### Public visitor sample API (prefix `/sample/api`, same-origin Fly App `countershot-sample`)

| Method & path | Caller | Owning task | Primary tests |
| --- | --- | --- | --- |
| `POST /session`, `POST /role`, `GET /fixtures`, `POST /reset` | Sample UI (`web/src/Sample.tsx`) | `T159` | `tests/contract/sample.test.ts`, `tests/integration/sample-isolation.test.ts`, `tests/browser/sample.spec.ts` |
| `GET /recordings/{id}/captions`, `GET /recordings/{id}/media` | Sample UI (`web/src/Sample.tsx`) | `T160` | `tests/contract/sample.test.ts`, `tests/integration/sample-deploy.test.ts` |
| `POST /wishes`, `GET /wishes/{id}`, `DELETE /wishes/{id}`, `POST /wishes/{id}/playback`, `GET /wishes/{id}/media` | Sample UI (`web/src/Sample.tsx`) | `T160` | `tests/contract/sample.test.ts`, `tests/browser/sample.spec.ts` |
| `GET /reviews`, `GET /reviews/{id}`, `POST /reviews/{id}/preview`, `GET /reviews/{id}/media`, `POST /reviews/{id}/acknowledge`, `POST /reviews/{id}/decision` | Sample UI (`web/src/Sample.tsx`) | `T160` | `tests/contract/sample.test.ts`, `tests/browser/sample.spec.ts` |
| `GET /grants`, `DELETE /grants/{id}`, `GET /operations/{id}` | Sample UI (`web/src/Sample.tsx`) | `T160` | `tests/contract/sample.test.ts`, `tests/integration/sample-isolation.test.ts` |

Explicitly denied in visitor mode: real login (`/api/session`), `POST /recordings`, `PUT /recordings/{id}/captions`, `/pairs`, `/consent`, `/collection/*`, `/saves/*`, `/grants/{id}/saves`, connectors, schedulers and all peer routes.

## Pending external verification

- **Pinecone (`2026-10`) — Verified live `2026-12-27 UTC`**: index `countershot-windows` (`dense` 128-dim cosine, `sparse` `sparse_vector`), B-only `role:b` gateway (`HTTP 403` on A & C), `POST .../documents/upsert`, `POST .../documents/search` (`values` / `sparse_values`, `include_fields`, `fusion: { type: "rrf", rank_constant: 60 }`), `POST .../documents/fetch`, `POST .../documents/list`, `POST .../documents/delete`, and post-delete absence verified. `GET .../documents/fetch` returns `403` on the gateway.
- **Box gateway (`T025`) — Verified live `2026-12-27 UTC`**: B-only `role:b` gateway (`HTTP 403` on A & C), marker pagination (`usemarker=true`), separate `countershot-input` / `countershot-output-private` folders, `POST /upload/files/content` (attributes before file), pinned-version `GET /2.0/files/{id}/content?version=...` (`200`, `redirected: false`, SHA-256 verified), and folder privacy check via `has_collaborations`, `is_externally_owned`, `is_accessible_via_shared_link`, and `shared_link` (`GET /2.0/folders/{id}/collaborations` returns `403` unsupported on the connector).
- Optional AI planner (`AI_BASE_URL` + `/chat/completions`) response schema verification (`T122`, `T130`–`T131`; no AI keys were present in `D:\StemProof\.env`).

## 002 T021 — Scheduled account and visitor checks

The account service accepts `POST /internal/reconcile` on its configured host only. Enable it with a dedicated random URL-safe bearer secret of 43–128 characters. Send JSON with exactly `runId` (lowercase UUID v4) and `limit` (integer 1–12), at most 256 bytes. No query string, cookie, Origin, Referer or Sec-Fetch-Site. This identity cannot choose a user, wish, provider address, recording, due time or trigger. An absent or incorrect identity returns 403. Invalid input returns 400. A conflicting batch size or superseded abandoned run returns 409. Overlapping work returns 503. The same ID and size return the committed aggregate on replay.

The 200 body contains `trigger` (scheduled), `started`, `finished`, `completed`, `deferred`, `retired`, `recovered` and nullable `nextDue`. Times are UTC epoch milliseconds. An overdue value, including zero for immediately eligible work, indicates backlog. Counts refer to work items. They do not certify a match. Only the authorized owner can see a private review. The event requester sees their question, instant and check status until a contribution is shared.

The visitor automation sends an empty POST to `/wake` on the service's private worker socket. There is no public visitor worker route. It returns start and finish times with separate counts for queued arrival attempts, completed scheduled scans and deferred visits. A queued attempt needs its own finished scan and review evidence. The same visit cannot run a second scheduled scan for a completed quarter-hour. The operator must compare the scan and review against the original wish before claiming success. See [the rehearsal and stop procedure](operations.md#002-t022t023--independent-checks).
