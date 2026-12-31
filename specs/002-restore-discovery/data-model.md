# State, ownership and lifecycle

Evolve existing SQLite records with versioned migrations. The following are logical fields. Reuse existing names and constraints where equivalent. Rehearse upgrade on disposable data with personal, guest, pending and already shared records. Take a restorable consistent snapshot and test rollback before changing live data.

| Entity | Fields and relationships | Invariants and lifecycle |
|---|---|---|
| Visit | slot, generation, current role, expiry, prepared activity IDs, cleanup status | Reserved → active → expired or reset → cleaning → reusable. Quarantine on incomplete deletion. A stale generation never resolves a new visit's objects. |
| Scope and recording | owner, connection revision, roots or all owned, exclusions, file version, digest, capture time and confidence, evidence permissions | Check ownership and scope before import and publication. Exclusions win. Timestamps can be absent. Reject copies, exports and self-matches. Keep last complete inventory distinct from interrupted scans. |
| Work | scope, trigger, input revisions, cursor, due time, lease deadline, attempt, outcome, deduplication key | Due → leased → complete, deferred, canceled or expired. Reclaim an expired lease. Save result, next cursor and receipt atomically. Recheck source and consent before finalization. Retry transient failures with bounds. |
| Wish and history | requester, instant, question, permitted scope, deadline, revision, check time, trigger, visible outcome | Searching → genuine miss → waiting → review or resolved. Uncertain, interrupted and denied remain distinct. Existing deadline applies. Cancellation, expiry and withdrawal suppress late writes. |
| Discovery | personal owner or event, origin, canonical version pair, verified interval and offset, evidence references | Preserve existing explicit wish parents as manual. Automatic parents have no fabricated requester. Merge equivalent aligned intervals deterministically. Retried work must respect previous declines. |
| Review and grant | source owner and version, discovery, precise bounds, membership revision, recipient IDs, permission type, revision | Proposed → trimmed → approved or declined. Approved → revoked or invalidated. Current group membership is snapshotted on confirmation. Delivery of a permanent copy requires a separate decision. |
| Guest and upload | verified guest, event, expiring one-time link digest, notice preference, upload ID, byte reservation, per-file state | Pending → verified → returned or removed. Upload selected → validating → normalizing → revalidated → ready, canceled or failed. Release scratch space and quota on every terminal outcome. |

## US7 additions

Use additive records and stable existing account keys. Test upgrade and rollback on populated disposable data.

| Record | Keys and state | Invariant |
|---|---|---|
| Speech consent and job | Owner, recording version, revision, provider, language, format, status | Recheck on dispatch and publication. Revoked or stale work cannot publish. |
| Speech evidence and draft | Job, source, timed words, cues, embedding version, provenance | Keep local and hosted sources distinct. Never replace authored cues. Purge withdrawn hosted derivatives, including indexes and cached previews. |
| Identity binding | Issuer, verified subject, existing local identity, linked time | Unique issuer and subject. Require verified proof to link. Callback state expires and is consumed once. Membership remains app-owned. |
| Audit delivery | Opaque decision ID, action, revision, time, role, key, attempts and delivery status | Persist with local approval or withdrawal. Reuse one idempotency key across bounded retries of the same minimized event. No media or personal details. |

## Erasure

Scope removal, disconnection, membership loss and deletion stop dependent work and reads immediately. Invalidate leases and discard stale results. Delete affected previews, cuts, derived evidence, indexes, imported copies and temporary files using the existing erasure queues with bounded retries. Preserve independent uploads, unrelated grants and legitimate delivery receipts. A visitor reset invalidates access before removing its Box versions, Pinecone data and local records. Keep only minimal redacted operational outcomes under the documented retention policy. Never claim to recall a delivered copy.
