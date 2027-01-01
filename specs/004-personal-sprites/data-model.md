# State and recovery

Add only pilot state to the account store through `server/store/database.ts` and the managed projection. Test old installation → additive upgrade → compatible rollback → reopen. Keep pre-pilot data and active sessions intact. Never copy a customer store into a Sprite.

| Record | Minimum data and constraints | Lifecycle |
|---|---|---|
| Owner binding | Internal registered owner key, opaque Sprite identity, generation, credential reference or verifier, consent revision, status, expiry. Enforce uniqueness in both directions | Reserved → provisioning → active → paused → retiring → removed. Failure with uncertain external state stays quarantined. Reconcile by operation ID before any retry |
| Delegated wish | Existing wish, event, source version, revision, deadline, explicit routing mode and scope digest. Pin mode before enqueue | Waiting → planning → contributor checks → private review or waiting. Cancellation, expiry, changed membership or grant invalidates work. Persist interrupted state on inconclusive results |
| Work item and receipt | Opaque ID, binding generation, role, wish revision, corpus and policy digest, attempt lease, expiry and result digest. Unique per logical stage and eligible corpus | Queued → claimed → committed or deferred. Reject stale results. An identical replay returns the original receipt. Different result for a completed item conflicts. Check prior paid effects before retry |
| Agent journal | Opaque job ID, generation, approved phase, next check, bounded decision and delivery status | Recover after sleep. Keep raw inputs and landmarks in memory for one leased check only. Purge progress on receipt, cancellation or expiry. Reconcile offline revocation before next claim |

The coordinator holds all mappings. No personal identifiers, original file names, raw question, media, tokens or transcripts in logs or public receipts. Existing domain records and retention remain authoritative. Revoke access immediately, invalidate generation, stop triggers, verify local purge and provider cleanup, then retire resources with approval. Track any unconfirmed purge until resolved. Never reuse an uncertain binding.
