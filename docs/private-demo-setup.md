# Connecting the private Countershot demo

**Current installation, 31 December 2026.** See [live visitor operations and manual shutdown](operations.md#visitor-service-and-manual-shutdown). The setup steps and two-folder trial reports below are historical. Do not run them against the active five-folder service.

The demo runs on a small private computer called `countershot-demo`. Fly calls these computers Sprites. Box holds the arriving videos. Pinecone stores sound patterns used to find candidate moments. Fly keeps the service credentials and passes requests to the right account. The demo needs no access to existing family recordings or provider connections.

**Stop if you see an upgrade, payment form, trial, existing family data or a request to replace a connection.** Do not share passwords, API keys or sign-in codes in chat. Tell me which step you reached and the exact wording of any error. Hide personal details and keys in screenshots.

## 1. Connect Box

1. Open the [Fly dashboard](https://fly.io/dashboard), sign in and select the organization containing `countershot-demo`. Open **Sprites → Connectors**.
2. Select **Add connector → Box**. Leave existing Box and Pinecone entries alone.
3. Choose **Continue with Box**. Check which Box account appears before granting file access. Use a separate empty account for this demo. A folder inside a personal account would still give the connector access to other content. If the wrong account appears, close the consent screen. Use a separate browser profile to sign into Fly and the empty Box account.
4. Approve the requested file access for the empty account only. If Fly asks for a name, use `countershot-demo-box`.
5. On the new connector, look for **Access Configuration**. Keep **Allow all sprites** unchecked. Enter `countershot-demo` under **Name prefix**. In **Labels**, enter just `role:demo`. The gray text is an example. **Matching Sprites** should show one entry named `countershot-demo`. Click the purple **Save** and wait for **Unsaved** to disappear. Leave the existing `role:b` entry alone. [Fly’s connector guide](https://fly.io/sprites/ecosystem/) describes how these settings work.
6. Say **Box connected**. No need to make folders or upload anything. I’ll check access from the Sprite, check whether Fly allows the cleanup operations and handle the two private input folders if supported. A denied cleanup test prevents us from reusing that folder.

## 2. Keep Pinecone inside the free plan

The [Starter plan](https://www.pinecone.io/pricing/) allows one project and up to five indexes. The demo uses a new document index named `countershot-demo-windows` inside Default. Leave the older index, the original connector and its role unchanged. A [Pinecone key](https://docs.pinecone.io/reference/api/authentication) can access the entire project. The demo must never receive that key or a general Pinecone connector.

The operator checks the index name, purpose tag, readiness, managed AWS us-east-1 placement and schema (dense 128 cosine and sparse). Fly holds the credential in a [custom connector](https://docs.fly.io/sprites/api/connectors/create-a-custom-api-connector) named `countershot-demo-sound`. Its HTTPS base is the **exact new index host** with no path. Use custom header `Api-Key`, prefix `countershot-demo`, label `role:demo` and leave **Allow all sprites** unchecked. The app checks both gateways against the saved addresses and refuses any extra connection. The app can reach the data plane at that one host. The provider key itself still has broader access. The project’s quota remains shared.

Rotate any exposed key. In Default, open **API keys**. Create a replacement for the demo, update only the demo connector with the new value, and run the sound probe before revoking the old key. If another application uses the exposed key, give that application its own replacement before retiring the exposed one. Keep new keys out of chat and screenshots.

The private test runs through an authenticated tunnel only. The operator bundles `infra/demo-sound-probe.mjs` with the compiled application adapter. This checks dense, sparse and combined retrieval, rejects unrelated scopes and verifies deletion before saving the binding. A failed removal leaves a recovery journal. Resolve it before repeating. Keep the first Box folder isolated until its cleanup and slot history have been independently reconciled. Denied deletion requires holding the affected folder out of service.

## Private trial result

The December 29 test returned the same wish after the tab closed. The unrelated video left the wish waiting. The matching video led to a private review, approval, synchronized playback and revocation. Fly denied Box deletion. With separate authorization, the operator removed the three test files and their individual Trash entries in Box. Both folder listings were empty afterward. The demo-only Pinecone credential has since been rotated and tested. A temporary cleanup grant removed a later marker and one scheduled trial upload, then was revoked. The restricted network policy was restored. There is no active deletion grant. Leave live additions off until a separately authorized trial can verify cleanup. See the [test record](implementation-checklist.md).

## Packaging and admission

Build the server and all three web bundles. The visitor package also requires the [private search environment](private-search-and-guests.md#local-word-search) with the pinned weights, and Docker with Linux x86-64 support. Keep all generated files private. The first query build downloads the pinned base, CPython and six wheels. Add `-Offline` to the build script on subsequent runs with a complete cache.

```powershell
npm run build
node dist/scripts/evaluate-memory.js --prepare
pwsh -NoProfile -NonInteractive -File infra/build-demo-query.ps1 -Models $env:COUNTERSHOT_MEMORY_MODELS
node infra/pack-demo.mjs
```

Stop at the first failure. Keep the emitted manifest SHA-256 outside the extracted archive. It covers the role entry points, server modules, web assets, cleared inputs and captions, seven version-bound search files (six for Alex, two for Jo, with room-02 shared and seat-01 withheld), the Python entry point and the Linux search installation receipt. Verify the Node and media runtime separately. Use a fresh directory and extract `dist/linux/runtime.tar.gz`, `dist/demo-trial.tar.gz` and `dist/linux/query.tar.gz` into that same directory. The query process needs glibc. No credentials or user libraries belong in those archives. Startup checks files and links and runs a real model query before connector discovery. A missing model or a changed installation blocks admission.

Set COUNTERSHOT_DEMO_SHA256 to that saved fingerprint on the dedicated demo service. The operator entry point is infra/demo-agent.mjs with --session for the supervised sample trial. Its loopback-only listener stops after nine minutes. The account trial uses --accounts and separate disposable storage. These commands can incur charges. Confirm the budget and provider permissions first. The supervised listener cannot be used as a public URL.

- GET /health returns the release fingerprint. Check it from a trusted monitor against the independent record. A changed package latches a fault. A worker without a completed pass for two minutes, the stop marker, or the stop time makes health fail. The process checks packaged files each minute while awake. An independent probe is still needed for a suspended machine.
- GET /ready additionally requires a live installation, available folder, verified cleanup support and room in the model ledger. It does not make a paid inference. A full installation may remain healthy for existing visits. A supervised search-only trial can open with uploads disabled while this gate stays closed.
- The demo reserves four attempts before each new visit, including the two requests that prepare the sample. Return visits use the original reservation. A failed call without a receipt halts further dispatch. Cleanup releases unused attempts only. Never remove, duplicate or rewind the inference database to gain capacity. All sources of test spend still share the private cap.
- Put STOP in the active visit root to deny admission and access. Let the worker finish retirement. If a release changed unexpectedly, isolate it first and use a verified release for recovery. Retain receipt records and quarantine affected folders until file, Trash, vector and local deletion all pass.

After approval and live verification only, set COUNTERSHOT_DEMO_URL on the account workspace to the separately deployed HTTPS origin of the named demo Sprite. Omit a trailing slash. The front door offers **Try Countershot** only when that destination is configured. It navigates directly without sending a referrer. The workspace does not forward credentials. Removing the setting hides the entry while preserving the old standalone sample and normal registration. The local test uses 127.0.0.1 for accounts and localhost for the sample so their cookies stay separate.

## Operator rehearsal and release gates

Public intake remains disabled. To rehearse without touching a provider, prepare the Linux runtime as described in [deployment](deployment.md), build and package as above, then run `pwsh -NoProfile -NonInteractive -File infra/rehearse-demo.ps1`. The pinned Debian container has networking disabled. The rehearsal copies three simulated providers separately from the release archive. It checks the real package, listener, secure session cookie, populated account, five fresh searches, per-visit process reuse and retirement, reset and cleanup. Admission readiness must be unavailable in this simulation.

The visitor listener in `infra/demo-agent.mjs --serve` ran on the private Sprite during the [combined test](release-audit.md#two-live-visitors-on-30-december). It requires the exact HTTPS demo origin in COUNTERSHOT_DEMO_URL, the independent fingerprint and a private visitors.json in the operator directory with two distinct reconciled folders, pinned gateway bindings, account and end time. Keep the old quarantined folder out. The listener binds port 8080. Visits end 30 minutes before provider authorization expires. Put STOP under the visitors directory to close access. Preserve the directory for cleanup and recovery.

Run `node scripts/watch-demo.mjs` from an independent environment with the same origin and fingerprint for one credential-free check. Exit 0 indicates intake, 2 indicates a healthy build with intake paused and 1 indicates a failed check. Readiness does not prove that an upstream provider will accept the next operation. No schedule has been installed.

The current source requires at least 30 demo receipts and four production attempts. The demo cap is 30. There are no unused demo attempts. Preserve all receipts and reconcile against the latest totals before restarting. Eight earlier local calls, 30 demo calls and four production probes reserve USD 0.42 of the private USD 1 ceiling. Those probes count against the separate USD 1 production ceiling. Check upstream charges and the overall USD 10 limit before any new trial.

## State after the combined check

The 31 December 2026 US2/T025 private trial on `countershot-demo` (`d722c896`) completed scheduled cold-wake (`us2-check-0845`, deleted after exit `0`), immediate wrong-then-right, reverse-order, post-cancel arrival, and 6-minute expiry flows. Attempt `#35` (which hit the `12 s` client timeout during preparation) was reconciled against V98Router Common Logs (`2026-12-31 08:48:13 UTC`, `14.0 s`, `208` input / `11` output tokens, `$0.000006`). Final teardown verified `0` active slots, `0` visit directories, both visitor Box folders empty (`0` items), the `2` non-visitor retained folders untouched (`1` prior file each), Box Trash empty (`0` items), and `0` Pinecone records across all `16` namespaces. Temporary cleanup OAuth was revoked (`HTTP 200`), confirmed rejected on read-back (`HTTP 401`), and `cleanup-oauth.json` plus temporary `us2*` files were removed. Network policy is restored to `allow countershot.invalid`, `STOP` remains in place, `countershot-demo` is `suspended`, and `ai-trial.sqlite` holds `41` attempts (`0` unknown, `0` holds). Obtain fresh authorization and a temporary cleanup grant before any future visitor trial.

The [latest two-visitor check](release-audit.md#interrupted-replay-on-december-30) ended at 19:02 UTC on December 30. The listener drained with STOP present. Three receipt-verified files and their trash entries were absent. All six existing folders and both search scopes were empty. All 30 planner receipts remain and no holds or active visits remain. The temporary grant was revoked and rejected on read-back, its file removed, the expired settings and network policy restored and the admin-only Sprite suspended. The temporary package has been removed. Rebuild from current source for any future authorized trial.

The [previous word search trial](release-audit.md#live-word-search-and-two-visitors) ended on 30 December at 12:41 UTC. Both inventories and all six retained folders were empty. Three files and their trash entries were gone. Identity read-back rejected the revoked grant. No visits or holds remain. STOP, the original closed installer and expired visitor settings are in place. The outbound restriction is restored. Fly confirmed the demo Sprite is suspended.

Access is closed. The [single supervised repeat](release-audit.md#repeat-with-cold-playback-and-reset) ended with all four new uploads gone from Box and Trash, three empty search scopes, six empty retained folders, no visit directories, slots or holds. The listener stopped. The temporary grant was revoked, confirmed invalid and removed. The outbound restriction was restored and the admin-only Sprite suspended. Keep STOP in place. The installed private package still contains the older trial configuration. Do not restart it under the expired authorization.

Before any new authorized check, reconcile the original pair, the empty export pair and the latest visitor pair from their private receipts. The last verified retained-folders.json covered the export and visitor pairs. The new operator helper accepts two or four additional IDs under the same account. For this inventory, pin all four additional IDs, verify there are no duplicates and check the root contains exactly the six expected folders. Each must still be empty. Stop for unexpected content, a changed account or a missing receipt. A known folder is not permission to delete its contents.

Any future live check needs fresh cleanup approval, a short-lived grant, enough reconciled planner capacity and a verified private package. Cold playback and fresh entry succeeded during the repeat. Investigate the later interruption over a new tunnel. Check automatic re-entry, load and independent monitoring before requesting release. No public visitor service has been enabled.
