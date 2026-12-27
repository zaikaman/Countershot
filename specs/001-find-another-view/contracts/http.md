# Owner, peer and visitor HTTP contracts

All routes are planned. Names in braces are opaque identifiers. See [records](../data-model.md) and [matching rules](agent-media.md). Each service exposes only the routes assigned to it. Use JSON except for explicit media bodies. Reject unknown fields. Use UTC ISO dates, elapsed integer milliseconds and half-open intervals.

## Browser rules

- Each private web origin serves its own React build and `/api` routes over HTTPS. Bootstrap two distinct demo logins offline, store salted password hashes and rotate opaque server sessions on login. Use host-only Secure, HttpOnly, SameSite cookies, exact origin checks and CSRF tokens on authenticated changes. Rate-limit login, import and sample work. No cross-owner browser calls.
- Return 200 for reads and completed actions, 201 for new resources, 202 with an operation reference for unfinished work and 204 for successful deletion. For retriable writes require `Idempotency-Key` scoped to principal and operation. Identical repeats return the existing outcome subject to current authorization. Reject different content under the same key. Return an ETag on versioned reads and writes. Require `If-Match` with that revision for edits and decisions. Resolve an identical completed operation by key before checking an obsolete precondition, always rechecking current access. Never return a stale media reference.
- Errors have `{code, message, action, retryAt?}`. Use 400 for invalid shape, 401 for no session, 403 for forbidden actions, 404 for inaccessible objects, 409 for changed state, 410 for a known closed request, 413 for the size limit, 422 for unusable media or intervals, 429 for throttling and 503 for an incomplete dependency check. Never send media on denial. Redact paths, provider errors and private decisions.
- All session, review and media responses use `Cache-Control: private, no-store`. Authorized media supports GET and HEAD, with a single valid byte range returning 206 and an invalid range returning 416 after authorization. Check authorization before disclosing length, headers or bytes. Revalidate on each request including seeks.

## Private owner services

Prefix all rows with `/api`. “Both” means the current owner's own resources only.

| Owner | Method and path | Request and outcome |
| --- | --- | --- |
| Both | POST /session, GET /session, DELETE /session | Sign in with local credentials, read own role and CSRF token, or invalidate the session |
| Both | GET /consent | Return actual account scope, owner-local choices, outside processing and retention before opt-in |
| Both | GET /pairs/current | Own status, peer label, disclosure version, approved collection alias, scope revision and expiry or an unpaired state |
| Both | POST /pairs, DELETE /pairs/{pair} | Accept a pre-issued single-use invitation with local collection, scope revision, consent and deadline, or withdraw. Pending until both confirm |
| Both | GET /recordings | Only this owner's items with alias, current version, label, orientation, durationMs, status and caption availability |
| Both | GET /recordings/{id}/captions, PUT /recordings/{id}/captions | Exact owner and version. Read or replace the complete ordered list of plain text cues with startMs, endMs and text. Return new cue revision. Reject stale source, invalid times, markup and mismatched owners |
| Both | POST /recordings, GET /recordings/{id}/media | Stream a bounded MP4 to the local selected collection and return version/status, or read only one's own original |
| A | GET /wishes | Current user's own wish IDs, labels, state, revision, deadline and next check. Closed entries respect history retention |
| A | POST /wishes | Pair, version, selectedMs, startMs, endMs, confirmedQuestion and optional model consent. Start one search. Return wish ID, revision and state |
| A | GET /wishes/{id} | Return safe state, localizable times, permitted history, next action and approved placement only when ready |
| A | POST /wishes/{id}/save, POST /wishes/{id}/check | Confirm deadline after a miss or run the same worker manually. Return next check or operation state |
| A | DELETE /wishes/{id} | Cancel, invalidate future reads and send closure to B and C |
| A | POST /wishes/{id}/playback | Fresh permission for a named action and current grant revision under the playback rules below |
| A | GET /wishes/{id}/media | Recheck A identity, pair, wish and version. Relay B's freshly authorized approved bytes without a persistent A copy |
| B | GET /reviews, GET /reviews/{id} | List own pending reviews or return question, recipient, timing, rights, expiry, approved label, revision and preview readiness |
| B | POST /reviews/{id}/preview, GET /reviews/{id}/media | Supply trimmed B bounds, expiry and label. Produce a new verified cut and let only B preview its exact bytes |
| B | POST /reviews/{id}/acknowledge | Current revision and digest after Jo plays and confirms the exact picture and sound. Record previewedAt and return the current review ETag. A new cut clears acknowledgment |
| B | POST /reviews/{id}/decision | Current preview revision and decision from approve, wrong_moment, subject_absent or decline. Approval additionally requires preview confirmation, visible subject, recipient and playback right matching the review |
| B | GET /grants | Owner's shared cut aliases, recipients, status, approved labels, revision, effective expiry and cleanup status. Include revocable shares even after their reviews leave the queue |
| B | DELETE /grants/{id} | Revoke immediately, invalidate links, stop pending delivery, purge B's excerpt and signal A |
| B | GET /collection/status, POST /collection/check | Own selected collection, effective account scope, scan revision, last completed and next run, pause reason and recovery action. Manual check returns the existing or newly queued operation |
| B | POST /collection/resume | Active collection revision and paused check ID. After operator reconnection verify account, membership, consent and saved scope. Return the resumed operation or require fresh opt-in on scope change |
| Both | GET /operations/{id} | Poll only the initiating principal's operation as specified below |

A sees only “Waiting for a reply” during private review and “This view isn't available” after a private refusal. Never serialize B's recording, rejection reason or preview into A's response. Only after approval include the two perspective labels, measured lag, permitted timing adjustment, human confirmation, shared start on A, duration and effective expiry.

### Asynchronous operations

For a 202 return `{operationId, resourceId, revision, state, retryAfterMs}` and an owner-relative Location under `/api/operations/`. Poll at the advised delay, starting at 250 ms and backing off to two seconds. A 200 status body carries the same identifiers, current state and safe result or error. Stop on completion, pause, closure, logout or view disposal. Return 404 to a different owner. On reload, recover via the owned list and corresponding detail revision. Never initiate a new job by polling. Each private role has one owner. Session-specific operations bind to the initiating session until expiration. After a fresh login use the owned resource list and detail routes to recover permitted state.

All media durations and bounds are integer milliseconds. Upload to the selected collection. A replacement must name the owned item and current version and use its ETag. An original and its replacements remain one logical item. Choose a Box folder by an owner-local alias from the consent response. Reconnect through the operator-controlled gateway, with no token passed to the app. Use UTF-8 JSON for control requests. For upload use a raw video/mp4 body with the selected collection alias and optional item alias in validated request headers. Check the current source version via If-Match on replacement. A caption write carries version and cues. Successful writes return resource ID, revision and status, plus the endpoint-specific fields in the table. A selection never accepts an arbitrary provider path. The public sample excludes owner registration, collections, imports, caption editing and private operations. It can poll only its own generation's fixture operations.

## Internal services

Separate named listeners and grants from both web services. Authenticate the calling service with a distinct provisioned service credential for each direction in addition to the Fly grant. Verify receiver, expected peer, current pair revision, purpose and expiry. No service accepts a filesystem path, provider URL or unchecked principal from a caller. Do not expose these services publicly. Pair creation uses the expected invitation and proposed revision before mutual consent exists. All other positive effects require accepted scope or the explicitly pending enrollment stage. Closure and purge remain possible after expiry.

| Caller → listener | Operation | Allowed data and result |
| --- | --- | --- |
| A → B exchange | POST /pair, POST /requests | Reconcile the invitation and two consents. Submit scoped wish alias, revision, opaque A version reference, purpose, attempt, approved recipient and question, relative selection (lengthMs and instantMs), saved flag, deadline and query alias. Full source origin stays with A. B verifies local consent before any search |
| A → C query | PUT /queries/{alias}, DELETE /queries/{alias} | Store or purge a bounded query with pair alias, scope and wish revisions, saved flag, attempt, lengthMs, instantMs, extractor version, expiry and timed keys. Return acknowledgment only |
| B → A status | POST /events, GET /active/{alias} | Send safe progress, approved placement or closure. Read current active flag, scope revisions, version-reference confirmation and deadline for this pair and request only. No source or archive reads |
| B → C compare | POST /compare, DELETE /queries/{alias} | Submit matching aliases, candidate batches and timing features. Return per-attempt evidence and competing offsets only to B. B may purge on refusal or withdrawal |
| A → B exchange | POST /check, POST /close | Trigger a manual check or invalidate paired work. Deduplicate events by caller, revision and operation ID |
| A → B exchange | POST /releases/{alias}/authorize | Active grant, recipient, scoped revisions, action, client play ID and sequence number. Verify with both owners and return an expiring permission or denial |
| A → B exchange | GET or HEAD /releases/{alias} | Bind to expected A recipient, wish and grant. Revalidate B version, rights, consent and expiry. Return only the approved cut or deny. No original-file endpoint |

On initial pairing, A submits the invitation reference to B. B records its own acceptance and reports the shared revision to A through the event listener. On each search, A sends C the query before notifying B. If B reports weak evidence, A can issue the next bounded attempt without learning candidate details. On save, A refreshes the deadline and saved flag on both peers using the same alias and a new revision. B acknowledges enrollment before A reports that follow-up is active. On a lost response retry the same operation after checking state. B checks A's live status before comparing, preparing a review and releasing a cut. C drops candidate batches after evaluation. B passes A only safe outcomes. In a ready event use the request-relative placement defined in [media timing](agent-media.md#timing-and-media). Closure invalidates the relevant scope locally first. On peer failure queue a retry, withhold media and stop new comparisons until the current scope is verified.

Apply the [revision and recovery rules](../data-model.md#revision-and-recovery-protocol) to all peer writes. For each existing write direction add `GET /receipts/{eventId}` on that same listener. Authenticate the same caller and scope. Return applied revision, status and time or unknown, with no question or media. Use scoped references and the revision envelope only for applicable fields. C receives neither owner identities nor recipient fields. Restrict terminal receipts to reconciliation. No new outbound permission for C.

## Playback authorization

1. Before start, resume, replay, seek, reentry or restoring a suspended tab, pause both players. Create a fresh action ID and POST `{action, grantAlias, grantRevision, playId, sequence}` with the current wish ETag. Bind to the signed-in session. Repeat this check even with a fully buffered cut. The visitor endpoint enforces the same checks against its own session and generation.
2. A verifies the local owner, active pair, wish, source and audience. B verifies those revisions via A's active status, the approval tuple, current source and Box scope where applicable. No lock spans the call. A and B each recheck local revisions before responding. A denial, offline state or timeout keeps both views stopped. Discard stale replies without affecting an already authorized newer action. A new user action supersedes all earlier responses. Serialize automatic renewals so a slow renewal cannot overwrite a later user action. Keep only one active play ID per owner session and grant. Replace the prior ID on a new start.
3. Return `{playId, sequence, grantRevision, validForMs, expiresAt}` with no-store. Limit validity to two seconds or the remaining grant lifetime, whichever is shorter. Count from client request start using monotonic elapsed time. Ignore late replies. Bind permission on the server to this session and grant. No bearer token in a URL. Use a fresh sequence for each one-second renewal during playback. Stop and clear B on denial, closure notification, missed renewal or local expiry. Reauthorize after a suspended clock. Any browser-buffered exposure before detection is bounded by the remaining permission while the app runs.
4. Require current authorization on every GET, HEAD and range in addition to this action check. Freshly validate at B before sending bytes. Abort open controlled streams on invalidation, lease expiry or lost liveness. Never count a HEAD, rejected range or permission check as delivery. Record the first successful media transfer once per recipient and grant. Retries of playback commands always revalidate and never extend an old lease by replaying a receipt.
5. An owner's own original and Jo's current private preview use owner access checks, never a recipient grant. Existing controls cannot erase a copy captured outside the application. Explain this before release.

## Visitor session

Vercel proxies only `/sample/api/*` to the fixed Heroku sample origin. The sample API supports `POST /session` for a new anonymous visitor, `POST /role` for labelled simulation, `GET /fixtures` for cleared choices and `POST /reset` to discard the current generation. Under that prefix reuse the wish, review and media operations with fixture-only storage and the same policy. Exclude real login, imports, account connections, external calls and scheduled work. Deny access across visitors even if a reference is copied. On session loss return a fresh-start action. Verify origin, cookies, cache behavior and byte ranges through Vercel and test the Heroku origin independently.
