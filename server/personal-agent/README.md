# Private two-owner trial

This is an operator procedure for T024 after explicit approval. The account Machine remains the only writer. The public sample has no dependency on this package. Leave `COUNTERSHOT_OWNER_PILOT` unset outside the trial. The owner routes are absent in that mode.

## Prepare offline

1. Use Node 24.11.1 with the locked dependencies in a reviewed checkout. Run `node infra/owner-sprites.mjs` twice on the release host and compare the SHA-256 manifest digest with the reviewed build. The package has only `owner.mjs` and `thresholds.json`. The installer verifies the manifest and both files at install and every scheduled invocation.
2. Obtain two distinct registered adult test accounts and a fresh private event with exactly these two members and no prior wishes. Finish invitation changes first. Keep the cleared clips out of the libraries until the event fence is installed. A change to the event revision invalidates the trial. Record separate signed approvals for this event, each role, peer processing of derived landmarks, source and eligible contributor file digests, one automatic wish, revision and expiry. Keep approvals private. The operator verifies the evidence out of band. The account stores references, not signatures. Planning still requires the existing user consent.
3. Generate independent 32-byte random bearer credentials encoded as unpadded base64url in the private operator vault. Put only SHA-256 hex verifiers of the encoded values in the manifest. Keep the two clear values in `OWNER_REQUESTER_TOKEN` and `OWNER_CONTRIBUTOR_TOKEN` respectively, supplying only the selected one during installation. Use separate opaque random names and operation IDs. No owner shell access, fork, checkpoint, service, customer storage key or Fly token on either worker.
4. Protect a private JSON manifest and its two sibling state files outside source control. Use a single operator. Construct the following fields. Replace all examples, including amounts, with independently verified values. The sample below intentionally fails validation.

```json
{
  "digest": "<artifact digest>",
  "checkedAt": 0, "quota": 0, "capCents": 0, "cleanupCents": 0,
  "pilot": {
    "purpose": "adult-event-landmarks-v1",
    "event": "<event UUID>", "eventRevision": 0, "expires": 0,
    "reservedCents": 0, "otherCents": 0,
    "installations": [
      {
        "role": "requester", "owner": "<registered username>",
        "sprite": "cs-owner-<16 lowercase hex>", "operation": "<UUID v4>",
        "verifier": "<credential verifier>", "generation": 1,
        "consent": "<approval digest>", "revision": 1,
        "recordings": ["<source SHA-256>"], "state": "reserved", "sequence": 1
      },
      {
        "role": "contributor", "owner": "<other registered username>",
        "sprite": "cs-owner-<different 16 lowercase hex>", "operation": "<different UUID v4>",
        "verifier": "<other verifier>", "generation": 1,
        "consent": "<other approval digest>", "revision": 1,
        "recordings": ["<wrong SHA-256>", "<correct SHA-256>"], "state": "reserved", "sequence": 1
      }
    ]
  }
}
```

Use epoch milliseconds. `checkedAt` covers a fresh operator check within 15 minutes of install or resume. Confirm two slots, the actual deadline, backup, remaining budget across both competition months and a named shutdown operator. End within 24 hours and the current UTC month. `otherCents` covers all existing spend and outstanding reservations before credits. `reservedCents` must cover twice the per-Sprite cap plus `cleanupCents`, which includes setup, delayed meter overshoot, storage, egress, one planner operation and cleanup. The total cannot exceed 1,000 cents or any narrower external grant. Stop for any unknown. [Fly spend limits](https://docs.fly.io/sprites/sprites-2/spend-limits) are monthly, approximate and exclude some costs. Expiry blocks authorization but does not remove cloud resources or automations.

## Authorized operations

Use the same private manifest path throughout. `$manifest` below is that path. Keep the pilot JSON byte ordering stable. Configure the existing account service with only the manifest's compact `pilot` object as `COUNTERSHOT_OWNER_PILOT`. Apply each transition through an authorized account restart and verify the writer committed it before touching the Sprite. Advance only the changed installation's `sequence` by one per transition. A restart with the same state is idempotent. Keep `generation` in the manifest at the enrolled value, since retirement invalidates it in storage.

The CLI defaults to offline planning. Each live operation requires `OWNER_CONFIRMED_SCOPE`, the lowercase SHA-256 hex digest of UTF-8 `JSON.stringify(manifest.pilot)` for the confirmed coordinator state. This is an operator acknowledgement. It cannot independently inspect the account database. Keep `OWNER_PROVISION_TOKEN` short-lived and [scoped](https://docs.fly.io/sprites/sprites-2/scoped-tokens) to the approved names or dedicated prefix, creation count and required operations. The separate `OWNER_SPEND_ADMIN_TOKEN` is required for installation only to set the Fly spend limit. Restrict delete permission to the separately approved retirement window.

1. Run `node infra/owner-sprites.mjs $manifest` and inspect both plans. Reserve both identities as shown, then transition each to `provisioning`. Confirm the account has pinned the event before uploading. Repeat the remaining commands separately for `$role = 'requester'` and `$role = 'contributor'`.
2. Run `node infra/owner-sprites.mjs $manifest install $role --apply`. Inspect with `node infra/owner-sprites.mjs $manifest inspect $role --apply`. Require two distinct Sprite IDs and two ready, disabled automations. Check the default image has Node 24 and fits 10 GiB. Each Sprite uses 1 vCPU, 1 GiB RAM, a durable root, private admin-only URL settings, no service and a 10-second idle timeout. Verify denied non-coordinator traffic. [Egress policies](https://docs.fly.io/sprites/sprites-2/egress-policies) inspect HTTPS inside Fly. Confirm that boundary is approved.
3. After both installs are verified, transition both to `active`. Run `node infra/owner-sprites.mjs $manifest resume $role --apply`. [Exec automations](https://docs.fly.io/sprites/sprites-2/automations) run at UTC minutes 0/15/30/45 and 5/20/35/50, with a 115-second timeout. Inspect actual automation outcomes plus coordinator work receipts. A trigger alone proves no work. Stage the wrong and correct recordings separately. Require one real connector receipt, owner-only review, approval, playback and withdrawal before claiming hosted proof.
4. To stop work transition the affected binding to `paused` first and run `node infra/owner-sprites.mjs $manifest pause $role --apply`. Resume by returning to `active` and repeating step 3. For a lost create response retain the original state file and reconcile against the operation label, name and ID. Repeating install cannot issue another create on an ambiguous record. If identity or cleanup is uncertain, quarantine the binding. Never reuse an uncertain installation.
5. For permanent revocation transition to `retiring` first. Run `node infra/owner-sprites.mjs $manifest revoke $role --apply`, wait at least 120 seconds for outstanding commands to drain, then `node infra/owner-sprites.mjs $manifest erase $role --apply`. Confirm no snapshots or additional services. Only with separate deletion authority run `node infra/owner-sprites.mjs $manifest retire $role --apply $confirmedSpriteId` using the independently verified ID from the private receipt. Require absence before recording `removed`. Reconcile costs and unresolved planner reservations. Rotate or revoke operator credentials.

The pilot allows one planned wish, one immutable pair and one event per installation. It does not recycle the reservation on cancellation or retirement. A paused or removed pilot never falls back to a local scan. Keep the compatible build disabled during rollback. The additive triggers fence older queue writes, but older binaries cannot enforce the new review checks. Drain and withdraw any shared cuts before reverting. Do not restore account data from a checkpoint.

The HTTP adapter targets the [Sprites 2 API schema](https://api.sprites.dev/openapi.json?version=2026-12-01). Offline transport tests cannot verify the organization's available features, actual image, egress proxy, bill, provider grants or scheduled wakes.
