# Operating Countershot

**30 December 2026 UTC.** The [account app](https://countershot.fly.dev/) is public. Follow the [release record](release-audit.md#public-account-release) for current limits. Keep the visitor trial stopped. A push to main may deploy the workspace.

## Production integrations

[Service health](https://countershot.fly.dev/health) reports `guestAccess`, `boxDiscovery` and `boxFilms`. Each flag confirms configuration only. See [delivery evidence](release-audit.md#guest-access-and-box--30-december-2026-utc) for the live checks. The [guest mail procedure](private-search-and-guests.md#guest-delivery) covers sender rotation. Preserve the current Box encryption key and both [app bindings](deployment.md#account-library) through any future release.

A guest starts with an event invitation. Returning guests use [email sign-in](https://countershot.fly.dev/guest). A regular account connects Box in [Library](https://countershot.fly.dev/app#recordings). Select only the folders intended for processing. To verify a file import, add a cleared H.264 MP4 below 30 MiB with AAC sound to a selected folder and use the library check. Look for **From Box** and play the file. A permanent [event copy](event-copies.md) uses a separate grant and a private top-level folder named **Countershot exports**. Do not infer export success from the discovery scan.

## Start with the correct installation

| Installation | Start and confirm | Stop and retain |
| --- | --- | --- |
| Local account service | Follow [account setup](deployment.md#account-library) and [planning setup](deployment.md#private-planning-service). Use one process per private workspaces directory. Start with `npm start`. Open the sign-in page on 127.0.0.1 port 4100 and check a disposable account. | Ctrl+C, confirm the port is free, retain the complete store including reverse directions, media, database sidecars, memberships and permission history. Keep encryption material separate. |
| Local owner pair | Use the [quickstart](../specs/001-find-another-view/quickstart.md). The combined launcher needs the authenticated planner and free ports 4100, 4101, 4102 and 4104. Do not reinitialize a used root. | Ctrl+C. Wait for the worker and child sample to stop. Preserve all owner and comparison stores and private bootstrap material. |
| Standalone sample | `npm run sample` after build. Check the [exercise](release.md#reproduce-on-loopback) on 4104. This is the earlier isolated experience. | Stop the process. Test invalidation of the former session, including range reads. Never reuse an owner directory. |
| Visitor Sprite | Leave closed until the [visitor checks](private-demo-setup.md#state-after-the-combined-check) are met. Compare the package digest before start. Health describes the process. Readiness also needs a slot, a cleanup path and four available planning attempts. | Place STOP in the visitors directory, let retirement finish, verify each store, stop the listener, retire temporary grants, restore the outbound policy, close the tunnel and verify suspension. |
| Private owners | Follow [private installation](deployment.md#private-installation-and-verification). Confirm the four directed peer grants, role isolation, served build identities, health and schedule state. | Close intake before interrupting work. Keep necessary removal jobs running until verified cleanup. Pause unused jobs and confirm sleep. Preserve receipts and revocations. |

## If something fails

* **Planner failed or receipt missing.** Leave the request uncompleted. Check the authenticated planning origin, proxy grant expiry, connector policy, model, available reservations and upstream billing. Replace a provider credential in its authorized Fly connector only. Test the binding and revoke superseded grants with authorization. A missing receipt needs reconciliation before dispatch. Never reset a ledger to restore allowance.
* **A scan was missed.** Check the schedule’s due time and execution record separately from manual checks. Confirm the original wish still permits the search. Reconcile inventory, retire stale versions and run one manual check if still authorized. A second check must leave one proposal. Record the interruption and wait for a real scheduled wake before claiming recovery of the schedule.
* **Box denied a download.** Stop the affected import. Recheck the owner, selected parent chain, version, app identity and scope. Renew access through the correct account only. Changing read scope requires fresh disclosure and consent. Keep the writer separate. A lost delivery reply requires a version and digest check before another send. See [event copies](event-copies.md).
* **Pinecone unavailable or stale.** Keep the search incomplete. Verify index host, schema, generation, credential scope and the checked inventory before retrying. Reconcile missing writes, deletions and late arrivals. Quarantine a generation while any controlled record is unresolved. Never point a demo at the owner index.
* **Playback stopped.** Check authorization first. Do not extend the two-second deadline. A denial ends the view. Record first permission, media readiness and renewal latency separately. The [combined trial](release-audit.md#two-live-visitors-on-30-december) measured an issue on cold connections. A warm retry is insufficient for sign-off.
* **Unintended access or overdue deletion.** Close affected intake and reads. Preserve redacted status, times, version and scope, revoke affected grants and reconcile all destinations. Never delete an original or an owner’s approved export as part of withdrawal. Check controlled media, index documents, stale jobs and any specifically authorized trash removal independently. Record any missed 15-minute deadline even after successful cleanup.

## Upgrade and rollback

Record the deployed image digest, schema, service grants, schedules, active requests and usage ledger before changing service. Stop concurrent writers. Make a consistent protected backup. Test a copy with disposable users first. Verify an existing login and original survive, withdrawn and expired grants remain unavailable, and stale sessions and cancelled jobs cannot return.

Restore prior code only if it understands the current schema and enforces the current grants. An earlier single-pair binary cannot safely read multi-member stores. If compatibility is unknown keep access closed and repair forward. Reconcile revocations, expiry, consent, delivery receipts and the spending ledger before any recovery. Recheck all served identities after restarting. The local restart and account recovery check passed. A full rollback across deployed roles remains unverified.

### Account import receipts

The Box-enabled account service adds `box_duplicates` to the private account database in a transaction. This table connects a skipped file to the local version it matched. For older records the upgrade uses the existing completed catalog only when both pinned file versions still match their receipts and the same owner has one unambiguous existing Box copy with matching size and checksum. Legacy receipts without this evidence remain skipped. Check the original and explicitly exclude and reselect the desired file in Library if a fresh import is needed. Keep the owner's current exclusions intact.

The link authorizes no read or playback by itself. When the primary source leaves scope, any remaining eligible file must pass the ordinary source, version, download and media checks before receiving a fresh recording ID. Direct deletion from Library suppresses repeat import of the same selected versions. A prior service can read the unchanged receipt columns but lacks the new stale-edit guard. Keep writes closed during any rollback. Upgrade the account client and service together and reload older windows before allowing changes.

### Disposable rollback on 30 December

On Windows loopback, two independent Chrome profiles used an earlier account package and then the updated package with the same disposable store. No database backup was rolled back. The workspace module SHA-256 prefixes were `35812d1dd5472161` and `745714d52ff00ad7`. The web entry point prefixes were `c2ba045f30bc6a13` and `4f9219b40174bc37`. The test used a simulated planner and the two cleared AMI originals.

Both friends connected and permitted requests. The contributor approved a five-second cut after preview. A 16-byte authorized read returned 206. The upgrade preserved sessions, the two original recordings, friend permissions and synchronized playback. After withdrawal the same request returned 404 with JSON. Returning to the earlier code left both originals and both permission lists intact. The revoked media remained unavailable.

In a second cycle the contributor chose a short expiry. A new playback session on the updated service read 16 bytes successfully. The paused player closed on expiry. After rolling back code and then upgrading again, the two old range requests both returned 404 with JSON and neither inbox offered playback or withdrawal. The temporary store was removed. This verifies these two local packages only.

## Diagnose a playback interruption

On the local build from December 30, attach an observer in the test tab before opening playback. Use a disposable account and keep the console private.

```js
const playbackStops = new PerformanceObserver(list => {
  for (const entry of list.getEntriesByName('countershot-playback-stop')) {
    console.info(entry.detail)
  }
})
playbackStops.observe({ type: 'mark' })
```

Run `playbackStops.disconnect()` when finished. The player clears each mark immediately. There is no upload or historical record. Record only the four fields below. Do not export a network log, account identifier, invitation, media address or screenshot of the console.

| Field | Interpretation |
| --- | --- |
| `phase` | Player state immediately before the stop. |
| `action` | Most recent playback permission command. |
| `sinceRequestMs` | Milliseconds since the command started. A previous grant can expire before the current command finishes. Measure HTTP duration separately. |
| `cause` | `deadline` means the permission window closed. `refused` covers HTTP 401, 403, 404, 409 and 410. `permission` covers other request failures. `invalid` means the player rejected the permission. `offline` records a local denial. `buffering` means the views took too long to align. `media` and `sync` identify media failure and exhausted timing repairs. |

Each continuous alignment wait has a 12-second limit, even when permission renewals keep succeeding. Permission still expires first if the two-second window closes. After a stop, check that playback detached and that the recovery message matches the cause. If access is still valid, reopen from the visible control. Never extend permission to compensate for a slow connection. The older private Sprite package has no such diagnostic.

## Capacity and spend

The regular workspace limits a recording to 30 MiB and an account to 128 MiB. The visitor trial admitted two sessions for up to 45 minutes each. Its active process polled every 15 seconds. This is separate from the 15-minute B automation. There is no verified public visitor capacity.

The USD 10 event ceiling covers both months before credits. [The ledger](release-audit.md#retirement-and-budget) distinguishes AI reservations from reported Fly usage. Check both months, provider charges and delayed usage before more work. To stop further activity, close admission, drain retirement, disable unneeded triggers and automatic starts, stop the approved resources and check usage again. A sleeping service can wake. Existing Machine-specific guards depend on a signed-in online operator and may lag. See [deployment](deployment.md#cost-and-budget-limits) for the individual limits. Never stop a personal service as part of demo cleanup.
