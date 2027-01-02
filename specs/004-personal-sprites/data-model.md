# State and recovery

## Dedicated library records

The managed projection includes `personal_sprites` and `personal_keys`. A unique resource, operation, endpoint hash, agent and key verifier plus a partial unique owner index prevent duplicate live ownership. The writer retains old key verifiers and consumed resources through rotation, removal and account deletion. Deletion nulls the owner and queues retirement. Setup, pause and removal reconcile signed journal transitions by generation. A failed setup is retried on the same reservation. Authorization checks effective expiry even while asleep. Only verified replies advance the receipt, verified count and timestamp. The solo job still owns its cursor, wishes and matches. Existing shared records stay in place with active leases paused and detached on upgrade.

## Event pilot

Add only pilot state to the account store through `server/store/database.ts` and the managed projection. Test old installation → additive upgrade → compatible rollback → reopen. Keep pre-pilot data and active sessions intact. Never copy a customer store into a Sprite.

| Record | Minimum data and constraints | Lifecycle |
|---|---|---|
| Owner binding | Internal registered owner key, opaque Sprite identity, generation, credential reference or verifier, consent revision, status, expiry. Enforce uniqueness in both directions | Reserved → provisioning → active → paused → retiring → removed. Failure with uncertain external state stays quarantined. Reconcile by operation ID before any retry |
| Delegated wish | Existing wish, event, source version, revision, deadline, explicit routing mode and scope digest. Pin mode before enqueue | Waiting → planning → contributor checks → private review or waiting. Cancellation, expiry, changed membership or grant invalidates work. Persist interrupted state on inconclusive results |
| Work item and receipt | Opaque ID, binding generation, role, wish revision, corpus and policy digest, attempt lease, expiry and result digest. Unique per logical stage and eligible corpus | Queued → claimed → committed or deferred. Reject stale results. An identical replay returns the original receipt. Different result for a completed item conflicts. Check prior paid effects before retry |
| Agent journal | Opaque job ID, generation, approved phase, next check, bounded decision and delivery status | Recover after sleep. Keep raw inputs and landmarks in memory for one leased check only. Purge progress on receipt, cancellation or expiry. Reconcile offline revocation before next claim |

The coordinator holds all mappings. No personal identifiers, original file names, raw question, media, tokens or transcripts in logs or public receipts. Existing domain records and retention remain authoritative. Revoke access immediately, invalidate generation, stop triggers, verify local purge and provider cleanup, then retire resources with approval. Track any unconfirmed purge until resolved. Never reuse an uncertain binding.
## Integrated persistence

The pilot creates `owner_scope`, `owner_binding`, `owner_delegation`, `owner_work` and `owner_proposal` through [bindings](../../server/personal-agent/bindings.ts) within the existing projected store. An event stays reserved even if the environment setting is later removed. Triggers prevent automatic scans, local queue insertion and due-time retries. One proposal marker per delegated wish prevents renewed peer comparisons after review, withdrawal or candidate deletion and re-upload. It follows the delegated wish on deletion. Existing work receipts remain subject to authorization. Preserve this state through rollback.

The worker stores the credential separately in `identity.json`. Its bounded `pending.json` and latest `wake.json` hold only opaque progress and scheduling data. Expiry is enforced server-side even if the process never wakes again. Verify actual erasure separately.
