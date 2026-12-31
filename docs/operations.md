# Operating Countershot

**31 December 2026 UTC.** See the [current capacity and grant audit](#002-t004--read-only-reconciliation-31-december-2026-05460559-utc). The [account app](https://countershot.fly.dev/) is public. Follow the [release record](release-audit.md#public-account-release) for current limits. Keep the visitor trial stopped. A push to main may deploy the workspace.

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

## 002 T004 — Read-only reconciliation, 31 December 2026, 05:46–05:59 UTC

**Keep visitor admission closed.** Fly status, deployed secret names, Sprite inventory, service grants, per-Sprite limits, billing usage and the local sample guard were inspected. No secrets copied, service settings changed, mail sent, planner dispatch requested or new visitor grant tested. Public UI navigation can auto-start the two public Machines. The states below precede those visits.

| Boundary | Current evidence and decision |
| --- | --- |
| Account | Fly release 15, one stopped Machine, image `sha256:7989b45cc8749a051eb70a4bb7f454b595f9c403c4a9d8402e22e5068d9b8faf`. Deployed planner settings, guest SMTP, Library OAuth, encryption and separate export settings. No visitor URL in deployed secrets or [manifest](../fly.workspace.toml). Treat the private planner proxy as expiring February 2, 2027 UTC per [deployment](deployment.md). Operator must verify/renew before then. Owner grants remain per account. Export revocation and accelerated Library renewal are historical checks. |
| Mail | Public sign-in offers guest email. At 05:59 UTC the account health check returned ok with public registration, guestAccess, boxDiscovery and boxFilms enabled and privateSetup false. Prior invitation and return were confirmed by one operator. Configuration does not verify current sender delivery or permission to use another recipient. Confirm an approved inbox and a fresh one-use link before relying on delivery. Use controlled local mail in tests. |
| Older sample | Release 1, one stopped Machine. Linux digest `sha256:b3cf0faf232dcba4b8a9e6871aa180f6d8a636de89202bce90bae234e9aaf829` matches the approved image platform manifest. Sample-only Windows guard ready, last run 05:42 UTC returned 0. Check shutdown January 8, 2027 at 08:00 UTC and verify no automatic restart. |
| Private services | All five Sprites suspended at inventory. Exactly four service grants listed, A→B exchange, A→C query, B→C compare and B→A status. These exclude the demo and planner. Connector permissions and OAuth validity require separate checks. No private Sprite was started to inspect them. |
| Visitor | Latest [retirement](private-demo-setup.md) at December 30 19:02 UTC left STOP, expired settings, revoked temporary cleanup grant, empty scopes, no holds and no installed trial package to reuse. Live capacity **zero**. Two slots of up to 45 minutes require at least eight free attempts, two separate folders, isolated namespaces, successful cleanup and a fresh stop time 30 minutes before provider expiry. Last trial success does not confer capacity. |

### Cost and open evidence

Fly usage for December 26–31 reported USD 1.02 before credits (Apps 0.59, Sprites 0.43). Individual December estimates / limits in cents were A 15/100, B 16/100, C 14/100, demo 11/15 and planner 2/10. Use the higher 58-cent sum once for lag. Four cents of nominal demo compute margin cannot enable admission.

[Private receipts](private-demo-setup.md) account for 8 local + 30 demo + 4 production probes = 42 cents reserved of USD 1. Demo is **30/30**. The separate [production ledger](release-audit.md#public-account-release) last reported 7/100, leaving at most 93 then. Its later event export search may have consumed more. The four probes overlap. Counting known attempts once gives 45 cents, hence USD 0.59 + 0.58 + 0.45 = **1.62 provisional**, leaving **8.38 provisional** under the single USD 10 ceiling before credits across both months. This calculation gives no spending authority.

**Blocked for live work.** The operator needs current private and production ledger counts, holds, unresolved attempts, provider invoices and lagged Fly charges to certify actual remaining spend. Check connector policies and expiry separately from service grants. Reconcile exactly six retained folders against private receipts and the dedicated account before choosing two. Keep quarantine intact. Validate least-privilege deletion of only pinned uploads, versions and Trash plus generation-specific index and local cleanup, then revoke and verify denial. No deletion of unrelated contents. Obtain fresh scope, spend and shutdown authorization before any trial. Local evidence work can proceed.

## 002 T022–T023 — Independent checks

**Hosted T022–T025 verified, 31 December 2026 UTC; visitor closed.** No permanent external scheduler is installed, `STOP` remains in place, and the visitor cleanup grant has been revoked. See [hosted V2 evidence](../specs/002-restore-discovery/evidence.md#hosted-v2--live-fly-box-pinecone-and-sprite-checks-31-december-2026-utc).

### Account service

- On a future authorized rollout, take a stopped whole-volume snapshot first. The account migration installs version 1 of the wake tables in `accounts.sqlite`. Existing Box inventory markers, personal scan cursors, event due times, pair jobs, consent and decisions stay in their original stores. Roll back the whole stopped tree and matching code together. Never roll the planner accounting ledger back.
- Provide a new high-entropy `COUNTERSHOT_WAKE_TOKEN` (32 random bytes encoded as unpadded base64url or hex) to the account Machine and the scheduler only. No reuse of owner, connector or planner credentials. The Fly configuration requires this key with `COUNTERSHOT_WAKE_INTERVAL=900`. It keeps HTTP autostart, idle stop and a minimum of zero Machines. The variable enables scheduling mode. It cannot create an external timer. A missing required credential prevents boot. A failed planner readiness probe leaves existing playback and already planned checks available. New signals require a successful provider and model check. Check planner logs separately from web health.
- Install [the crontab](../infra/workspace-schedule.cron.txt) on an independent UTC host with Node 24 and GNU timeout. Its service user needs the [worker](../infra/workspace-schedule.mjs) and a private mode 0600 environment file with the token and `COUNTERSHOT_WAKE_STOP` (approved UTC cutoff in epoch milliseconds). Do not place credentials in the command, repository or logs. The CLI takes no arguments and targets the fixed HTTPS origin. A quarter-hourly POST can start the idle Machine. An in-process interval alone cannot do so. Local loopback is available only through the test import.
- Up to 12 items per run. One active batch, a 120 s lease, no new claim in the last 5 s, and a 165 s client budget under a 175 s process limit. The worker declines to start an attempt with 125 s or less remaining. Leave shutdown margin for a slow connection and drain work before the authorized cutoff. The worker retries transient transport errors or 429/502/503/504 up to twice after 2 and 4 s, keeping the UUID and limit. A longer interruption waits for another scheduled invocation. Abandoned work becomes eligible after lease expiry. Item failures back off from 30 s to 15 minutes, subject to the domain queue's own retry and consent rules. A paused or uncertain charge requires review.
- Keep only [aggregate receipts](contracts.md#002-t021--scheduled-account-and-visitor-checks) in private monitoring. Exit 0 confirms a receipt with no deferrals, 2 means deferred work and 1 means unconfirmed. Alert on a missing interval plus timeout, two successive deferrals, expired credentials or sustained overdue work. Inspect the authorized account history before diagnosing a miss. A completed batch can be empty. Reconcile the same saved wish against a private review and recording version before claiming a successful match.
- Disable the timer first for shutdown. Confirm no running invocation or live lease, rotate the shared key on both sides to invalidate the scheduler copy, then remove the retired worker's credentials. Do not leave an enabled timer past its authorization. A hard stop can leave a lease for recovery. Inspect the next receipt and verify replay leaves review counts unchanged.

The unaccelerated [local run](../specs/002-restore-discovery/evidence.md#us2--t018t025--local-v2) measured 1.871 s from worker request through cold start and receipt, including 1.393 s of server work. On Fly release 19 (`COUNTERSHOT_WAKE_TOKEN` staged, stopped snapshot `vs_90O2gez6GDvXU0L8l0pN1`), cold wakes via `infra/workspace-schedule.mjs` completed 12 items (`0` deferred) in `7,704 ms` (`08:45 UTC`) and `9,447 ms` (`09:00 UTC`), returning to `stopped` after ~5m45s and ~6m27s respectively; during T025, a cold wake at `10:10 UTC` (`14,190 ms`) imported `seat-01.mp4` (`10ac2e1ab777`) into `zaikaman`'s library and a follow-up wake (`2,375 ms`, `completed: 7, deferred: 0`) re-checked Alice's event wish with `1` deduplicated review. Machine `8ed5244a76e678` is on release `19` (autostops on idle). No permanent external crontab is installed. A continuous schedule allows 96 invocations per day and up to 288 HTTP attempts with retries. Final Sprite spend-limit estimates on 31 December 2026 (before credits, subject to billing lag): `countershot-a` `$0.16 / $1.00`, `countershot-b` `$0.17 / $1.00`, `countershot-c` `$0.15 / $1.00`, `countershot-demo` `$0.15 / $0.65`, `countershot-planner` `$0.02 / $0.10`. `countershot-demo` partial 24 h usage reported `366.7 cpu-s`, `1.550 GiB-h` memory, `1.740 GiB-h` hot storage, `21.663 GiB-h` storage, `9,565` reads, `8,262` writes, `98` deletes, `2.3 GiB` ingress, and `3.3 GiB` egress. Reconcile invoices including lag before enabling continuous scheduling.

### Visitor service

On the authorized private Sprite only, the existing metered service must own the listener and verify the release, bindings, slots and cleanup grant. A separate UTC quarter-hourly exec of `node infra/demo-schedule.mjs --visitors` contacts its mode 0600 local socket. No public worker endpoint or user-controlled file selection. The client waits at most 110 s, retrying only a missing or refused socket during startup. A missing service is a failed wake. The client cannot provision the Sprite or install the automation. Monitor service health, worker heartbeat, scheduled scan completion and review count separately. A timed-out client does not prove a stopped server. A visitor's Add to Box request queues immediate work and can finish after all pages close. Only a scheduled scan of a verified staged input with no arrival job counts for the separate scheduled case.

Keep the historical isolated trial separate. After the 31 December 2026 US2/T025 verification on `countershot-demo` (`d722c896`), attempt `#35` was reconciled against V98Router Common Logs (`08:48:13Z`, `14.0 s`, `208/11` tokens, `$0.000006`), `reverse`/`cancel`/`expire` all passed, Fly automation `us2-check-0845` was deleted (`0` remaining), visitor Box folders and Trash verified empty (`0` items), all `16` Pinecone namespaces verified at `0` records, temporary cleanup OAuth revoked (`HTTP 200`, read-back `HTTP 401`) and unlinked, temporary `us2*` files removed, network policy restored to `allow countershot.invalid`, `STOP` kept in place, and all `5` Sprites `suspended`. `ai-trial.sqlite` holds `41` attempts (`30` prior + `11` new, `0` unknown, `0` holds). Do not reset reservations, borrow visitor capacity, or resume visitor planner calls without fresh authorization and cleanup permission.
