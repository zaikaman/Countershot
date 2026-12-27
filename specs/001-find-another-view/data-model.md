# Countershot data model

See the [plan](plan.md), [HTTP contract](contracts/http.md) and [agent and media rules](contracts/agent-media.md). A is Alex's requester, B is Jo's contributor and C compares sound patterns. Each role owns a separate SQLite database and private file root. References across roles are random, scoped to the pair and carry no authority. No shared filesystem or cross-database transaction is assumed.

## Records and ownership

| Record | Authority and relationships | Required facts and validation |
| --- | --- | --- |
| Owner and session | A or B, one owner per private installation | Local user ID, display label, password hash, session digest, issued, idle and absolute expiry, CSRF state. Never infer identity from a URL or role field. |
| Pair | Both owners explicitly accept the same invitation | Pair ID, peer reference, two consents, scope revision, allowed purposes, start, expiry, withdrawal. Both sides must be current. A new scope requires fresh consent. |
| Collection | One owner, one active selection per pair side | Local source or dedicated Box folder reference, owner, opt-in time, access disclosure revision, status, last complete scan. Provider references stay on B. |
| Recording version | Belongs to a collection | Local recording ID, immutable version ID, byte count, duration, track starts, dimensions, rotation, input status, private path, approved label, optional owner captions. Unique by collection, source item and version. A replacement supersedes every earlier approval for that item. |
| Wish | A owns one per request. B stores a limited review instruction | Wish ID, pair revision, A version, selected instant, permitted interval, approved question, recipient, deadline, keep-looking choice, state, next run, revision. B sees only the approved text, recipient label, alias, scope and timing needed for review. |
| Sound features | A and B extract locally. C holds a bounded A query and processes B batches transiently | Pair alias, wish alias, attempt, expiry, extractor version, timed landmark keys. B maps opaque candidate aliases to versions locally. No raw audio, filenames, identity, question or provider identifiers on C. |
| Search generation | B owns one active generation per pair and collection scope | Consents, projection and schema versions, random namespace, corpus revision, expected ID count, verified visibility, last complete observation and retirement reason. |
| Search window | B owns mapping, Pinecone holds the permitted projection | Opaque ID, source version, bounds, feature revision, generation, preparation state and write/delete acknowledgment. Only the opaque ID, two vector fields and approved filters leave B. Unique by generation, version, bounds and extractor. |
| Retrieval attempt | B owns a revision-bound result | Wish, attempt, corpus revision, verified completeness, ranking version, expansion count, contender evidence and safe outcome. Never persist the lookup vector on B. |
| Candidate | B owns zero or more per wish | Source version, query attempt, offset, overlap, support counts, competing score, status, dismissal category. Only one active review per wish. Dismissal is unique by wish and candidate version across retries. |
| Review revision | B owns the exact preview for a candidate | Recipient, version, requested purpose, approved label, B interval, request-relative start, duration, audio included, rights, expiry, preview digest, previewed time, decision and time. One current revision. Trimming supersedes and deletes the prior cut. |
| Grant and excerpt | B owns at most one active grant per wish | Review revision, recipient, pair and wish revisions, exact media digest and private file, purpose, playback right, effective expiry, revoked time, first delivery receipt. A stores a grant alias and approved placement only, with short-lived playback permissions bound to the session, action sequence and grant revision. |
| Scan and work item | B owns imports. Each service owns its local jobs | Operation key, trigger, scan marker, version, status, attempt, lease end, next eligible time, last safe error, completion time. A model request also records a unique decision key and whether completion is known. |
| History | Local to each owner | Time, request alias, actor class, trigger, transition, safe reason and outcome. No provider URLs, prompts, tokens, visual rejection details or media. |
| Save intent | B owns lifecycle. A owns consent to send a composite | Save ID and revision, linked release revision, format, private destination revision, recipe, expiry, render grant, exact digest and length, review acknowledgments, decision IDs and state. A sees an opaque destination binding and Jo as owner. |
| Output receipt | B only, unique per save and reserved name | Dispatch state, output item/version, size, checked digest, interval, source references, verified time, reason for uncertainty. Keep private. Retain only redacted status after the demo retention period. |
| Sample session | Isolated Fly App Machine | Opaque visitor session digest, role, generation, per-visitor records, files and expiry. No private pair, connector or model access. Reset invalidates previous generation. |

## Invariants

- Use integer milliseconds for media and UTC timestamps for deadlines. Display wall time in the viewer's local zone. Accept only `0 ≤ start ≤ instant < end ≤ duration` and positive intervals. The [timing example](contracts/agent-media.md#timing-and-media) is a regression test.
- Inputs must be readable, normal-speed H.264/AAC MP4 with sound and fewer than 31,457,280 bytes. Reject an invalid track before matching. Distinguish a valid but quiet interval. Never enlarge the selected range to solve weak evidence.
- A one-time search has a review deadline of seven days by default and no periodic search. Saving a completed miss sets a user-confirmed future deadline, initially seven days from saving. Clamp to pairing expiry and show the resulting time. Cancel pending work at the earliest relevant deadline. A deadline change after review starts requires fresh review.
- Approval requires the current final preview, visual confirmation, unchanged versions, identical recipient and active consent on both sides. Expiry is the earliest pairing, wish and grant deadline. Recheck source status on B, including current Box version and folder membership, before approval and every authorized delivery. If status cannot be checked, deny the read until verified.
- Short transactions update state, unique work keys and outgoing events together. Apply messages once by event ID plus revision. Discard stale transitions. A terminal decision wins over an older pending operation. Recheck at each external effect.

## Lifecycle

| From | Event | Result |
| --- | --- | --- |
| Draft | Both consents and valid selection | Searching within authorized bounds |
| Searching | Quiet, unclear or insufficient scope | Try up to two better authorized windows, then request input |
| Searching | Complete scan without a credible result | Miss. Offer to keep looking. No polling for new clips until accepted |
| Miss | Alex saves the wish | Waiting until the displayed deadline |
| Waiting | Manual or scheduled check | Search changed material against the saved query, include prior eligible alternatives in ranking |
| Searching | One supported candidate | Private review on B. Only a waiting status on A |
| Private review | Wrong moment or missing subject | Dismiss that version. Try remaining candidates, then wait if saved or return a miss |
| Private review | Trim | New revision pending preview. Earlier revision cannot be approved |
| Private review | Confirm and approve | Ready after validating final cut and grant. Subsequent playback never reopens review |
| Any active state | Transient failure | Retain resume state. Retry after 1 then 5 minutes at the earliest available worker run. Pause for help after two retries |
| Any active state | Lost access or invalid input | Needs input, no silent success |
| Searching | Unknown model billing outcome | Continue using policy. Block further paid attempts for this wish pending reconciliation |
| Review or ready | Version or rights change | Invalidate cut and grant. Require fresh review of any replacement, subject to current scope |
| Any active state | Decline, cancellation, expiry, withdrawal or revocation | Terminal. Deny reads, cancel work, propagate closure and purge affected material |

Declining the wish closes it. Declining a keepsake ends only that save. Revoking one release cannot be undone by a retry. A future request needs a new wish and valid consent. The owner's private explanation stays on B.

## Search and save transitions

The [connector contract](contracts/discovery-export.md) defines the provider payload and consent sequence. All records use existing revision checks, transaction boundaries and leases.

- A window moves from planned to writing to visibility pending to searchable. A retirement overtakes every state. Reconcile in-flight writes, delete each exact ID and verify absence before dropping the mapping. A late reply cannot reactivate it. Correlate deletion work to the original retirement time. Do not drop cleanup obligations when normal history expires.
- One search snapshot covers all current eligible versions. A revised inventory invalidates the result, even if the winning version still exists. A failed verification remains incomplete. Store dismissal separately from retrieval rank.
- A save starts with a distinct ID and immutable terms. An excerpt proceeds directly to Jo's separate review. A combined save progresses through render permitted, awaiting Alex, approved to transfer, received and awaiting Jo. A transfer retry revalidates both parties and the exact digest. Duplicate bodies cannot create a second review.
- Jo's exact confirmation permits one dispatch. Persist dispatching before the network call. The only success state is verified. A lost response enters checking and permits read-only reconciliation. Keep conflicting, incomplete or unverifiable outcomes visible to Jo. Never turn an old upload into permission for another.
- Expiry, cancel, decline or changed authority denies future use, invalidates temporary renders and queues removal on both sides. Preserve a minimal unresolved dispatch receipt where needed. A verified file remains under Jo's Box ownership. Never put that file in the temporary deletion queue. A save failure alone leaves the playback grant unchanged.

## Revision and recovery protocol

Use one durable writer per decision. A owns the wish and its versioned search scope, B owns collection membership, review and release, C owns transient comparison work and expiring queries. Both owners must accept the same invitation, purpose and pair revision. A proposes a new monotonic pair revision. B accepts that exact proposal independently. Only mutual confirmation activates it. Either party can close the pair immediately in its own store. A new consent after withdrawal needs a new pair ID.

Distinguish scope revisions from status counters. Progress, polling, acknowledgment and retries never change the approved scope. Bind the immutable grant to pair ID and revision, wish alias and scope revision, both source version references (A verifies its own opaque reference), review revision, preview digest, actual bounds, label, recipient, purpose, playback right and expiry. B increments the grant revision on invalidation. A failed or uncertain check never grants access.

- Commit each local change, deduplication key and outgoing record together. Peer envelope fields are eventId, operationId, sender, audience, pairAlias, pairRevision, wishAlias and wishRevision when applicable, resourceRevision, sequence, kind, expiry and typed payload. Use a stable random event ID per destination and operation. Redact payloads from logs. Each sender numbers messages per resource and destination.
- In one transaction the receiver validates scope and expected revision, stores a unique sender/event receipt, applies the transition and queues any response. Same key and same content returns current safe status. Changed content conflicts. Ignore stale progress. On a sequence gap defer positive transitions, ask for the missing receipt and redeliver the original event. Apply an authenticated closure immediately even over a gap. A terminal record blocks all subsequent positive effects for that scope.
- Never hold a transaction across a peer call. Fetch current facts, then conditionally commit against unchanged local revisions. Compare-and-set fails on a lost race. Trim first invalidates old approval attempts. Approval first freezes that revision. A later edit must invalidate the grant before creating another review. Decline, cancellation, withdrawal, expiry and grant revocation dominate ready events. Even after a concurrent approval, no bytes move until a separate current read check succeeds.
- Retry ownership belongs to the originating service. On missing acknowledgment query the destination's event receipt, replay the identical operation only if unknown and still active, and pause ordinary work after the shared retry budget. A delayed success cannot undo a rollback. Reconcile outboxes on wake, startup, manual recovery and scheduled maintenance. Keep minimal terminal receipts for seven days. Reject expired or unknown scope thereafter. Deletion does not depend on an unexpired read grant.

| Operation | Commit and confirmation | Failure and recovery |
| --- | --- | --- |
| Pair | A records its choice and sends the invitation reference to B. B records local acceptance and sends a versioned event back | Keep either early consent pending. Expire unused invitations. No comparison until A and B agree |
| Search or new window | A sends the bounded query to C, then the instruction to B. B checks live status on A, obtains the query projection from C, retrieves through Pinecone and sends scoped timing batches to C | On incomplete batch or missing query keep the check incomplete. Restore the same current query from A before retry. B keeps one proposal per wish |
| Save a wish | A stages the new revision, updates C then B, receives both receipts and activates it. B verifies activation via A before work | During enrollment C can store but cannot compare on the pending revision. After two failed retries or the wish deadline, whichever comes first, close that revision on B and C and return to a visible unsaved miss. A subsequent wish enrollment uses a higher revision |
| Scan or manual check | B persists page, observations and jobs before cursor advance. Claim one job per version. Send separately dated trigger and completion events to A | Resume incomplete pages and reconcile leases before reading new pages. A failed delivery of status retries only the event |
| Decision and release | B commits one decision and ready event together. A validates scope before displaying it. B records only one initial delivery effect | Lost acknowledgment resends the event only. Lost media response requires new authorization. Unique keys prevent a second grant or duplicate first-delivery receipt |
| Close or invalidate | A or B denies locally first, sends closure to the peer and both may ask C to purge. Cancel affected workers and playback | Keep denial and purge obligations durable until verified. Retrying a closure cannot reopen work. A source replacement blocks the old version without granting the replacement |
| Paid decision | A reserves a unique decision before sending. Store completion separately from the wish state | Unknown result blocks paid calls for this wish. Continue locally. Reconcile from provider evidence or leave disabled. Never replay that attempt |

## Box observations

An observation is a committed account, folder, item and version tuple. A page and its jobs commit atomically with the next marker. Re-read uncommitted pages after interruption. A new scan starts from the beginning. A version wholly between observations may be invisible. Show that limit at opt-in. Log each observed version as indexed, superseded, removed, unsupported with explanation, pending or failed. No successful completion while required work is unresolved. A superseded item does not inherit its predecessor's approval.

Check the connected account, parent folder, current file version, active collection consent and live wish before using any item, including a cached candidate, in a comparison. Repeat before enqueueing a review, at approval and on playback. If a version changed, atomically retire it, invalidate affected previews and grants, queue the new observed version and re-rank only eligible records. On a move or withdrawal remove it from comparisons and purge obsolete data. If membership is uncertain stop the check and deny reads. A missing item on a partial page is never proof of removal. Reconcile the completed listing and verify individual membership. Recheck the selected candidate after comparison and discard results if the corpus revision changed.

Apply the same checks before retrieving from Pinecone, using a returned hit, sending a composite or dispatching a save. Only B holds account and folder IDs. Keep the output folder separate. Refuse shared or unverifiable destinations and skip reserved outputs on all input scans.

## Recovery and deletion

- Unique work keys cover collection/item/version/extractor, wish/attempt/corpus revision, wish/candidate version, review revision/decision and grant/recipient/first delivery. Range reads are separate authorizations of one release. Reconcile completed effects before retrying a lease. Keep a full scan's marker only until the last page, then start future scans from the beginning.
- Start deletion of failed partial downloads, superseded previews and declined cuts immediately. Delete request-specific patterns on closure or expiry. Keep collection patterns only while that collection's comparison consent remains active. Remove imported working copies when no valid scope needs them. Never delete owner originals or Box files.
- Each service enforces expiry on read and uses the same cleanup module on closure, startup and maintenance. Deny access during outages. Record overdue removal permanently as a failed timing check even after cleanup succeeds. Never claim recall of buffered or saved media.
- Demo defaults are 30 minutes idle and eight hours maximum for owner sessions, 30 minutes idle for sample state and seven days for redacted terminal history. Remove identifiers and temporary files on sample reset. Disclose these defaults and actual cleanup behavior before consent. Keep only separately cleared, anonymous evaluation results beyond the demo.

### Removal evidence

The sole deletion executor is `server/store/cleanup.ts`. Commit a scoped work item with cause, trigger time, due time (trigger plus 15 minutes), affected service, attempt and verification state. Deny on closure immediately. Attempt deletion inline, on restart, and during five-minute maintenance on each private role. The visitor process runs the same cleanup on reset, idle expiry and local sweeps. Remove app-managed files, temporary streams, queued payloads, cached features and sensitive rows without deleting unrelated owners' records. Preserve a collection index only under separate active consent. Verify absence by file and database inspection. Keep only content-free receipts. Remote closure deadlines use the original event time. Include retired remote documents, both sides' save previews, interrupted transfers and unapproved renders. Use the [remote removal protocol](contracts/discovery-export.md#invalidation-and-removal) alongside local file and row checks. Never delete the Box original or a delivered file.

Retry a failed ordinary attempt through `server/store/jobs.ts`. Exhaustion pauses ordinary work. Cleanup remains an outstanding obligation, rechecked on maintenance and recovery until confirmed. Mark pending immediately and overdue at the deadline. A 16-minute outage must produce a recorded breach, denial throughout and verified eventual removal. The claim covers application-controlled copies. Document any provider backups, operator access and independent user copies separately.
