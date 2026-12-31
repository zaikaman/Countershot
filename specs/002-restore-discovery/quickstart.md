# Verify the experience

Work on `main` in PowerShell. Read [001 setup](../001-find-another-view/quickstart.md), [test workflow](../../docs/test-performance.md), [deployment](../../docs/deployment.md) and [visitor operations](../../docs/private-demo-setup.md). Use disposable accounts, an isolated volume, controlled inboxes and eligible media. Confirm remaining cost and permissions before real integrations. Never expose the private workspace or weaken live admission for testing.

## Hackathon verification

Use the [four active passes](tasks.md) and the hackathon schedule in `AGENTS.md`. Run only changed scenarios. The full progression below is for later. V8 is a separate account journey, never a prerequisite for trying the visitor sample.

## Test progression

1. Run `npm run verify:quick` while iterating. To target files in a dirty tree use `node dist/scripts/test-runner.js --mode affected --files web/src/Entry.tsx` after building the runner. Use `npm run test:profile` for slow or stale tests.
2. Run `npm run verify:affected` before handoff, `npm run verify:browser` for UI, playback or auth and `npm run verify:full` for this cross-cutting change. For schema, config, dependencies and final candidate run `npm run verify:release`. Verify the resulting snapshot actually includes new files and suites. Do not exceed Windows concurrency of 6 integration, 8 contract and 6 browser workers.
3. Use the production build in separate browser profiles. Start with visible signed-out entry every time identity is under test. No direct route, API, database edit, cookie injection or prepared session can substitute for a UI step. Use controlled setup separately. Real providers, physical devices and deployed builds need separate proof.

## Hands-on scripts

| ID | Actions through visible controls | Required observation |
|---|---|---|
| V1 | Cold home → Try → play one angle → edit question → select or correct instant → reveal → focus → replay → browse all sections. Repeat from direct link. Open another session. Reset one. | Populated, unrestricted navigation, distinct prepared items, live response, no spoilers. Other session unaffected. Real signup starts empty. |
| V2 | Save or revisit a miss. Try wrong then right and reverse order separately. Close all Countershot tabs. For the scheduled test add the correct file externally in an authorized Box test folder after idle. Inspect redacted receipt before returning. | Distinguish immediate versus scheduled work. Original wish has one review with pre-return completion time. Repeat with restart, cancel and expiry. Switch roles to trim, approve, decline and withdraw on separate runs. |
| V3 | Empty owner → connect Box → choose scopes and exclusions → observe zero-wish discovery → ask novel speech, sound and picture questions → scrub → save miss → reload → disconnect. Repeat with independent owner. | No invite needed. No false positive on absence. Scope changes take effect. Confirm scheduled renewals separately from accelerated expiry. |
| V4 | Create event → join from other profiles → wait with zero wishes → contribute later → name viewers → test everyone → late join → decline third → play two → revoke while playing → reopen → preview separate save. | No exposure before approval, no inherited access, no leaked preview, correct remaining access. Verify single and dual export in authorized test Box. |
| V5 | Physical phone → QR/link → verify email → batch selection including portrait MOV/HEVC, MP4 and invalid item → interrupt/retry → close → opt-in notice → return → decide. | Correct orientation, timing, isolation and file-level recovery. Check expired and reused links, withdrawal and declined notices. |
| V6 | Test Back, Escape, keyboard focus, text at 200%, reduced motion, contrast, screen reader, offline, capacity, stale tabs, stalled playback, sign-out and reconnect. | Inspect rendered states at 320, 390, 768, 1024 and 1440 px plus landscape. Watch and listen for sync, echo, caption clipping and audio after revocation. Repair and replay failures. |
| V7 | From signed-out home, enter Try Countershot on desktop and phone. Play the new original, edit the question, move the mark, search and reveal. Replay muted and audible. Inspect captions and credits. Try a wrong take separately and revisit AMI as both roles. | A meaningful new reaction is visible only in the second view. Measure less than 100 ms error against an independently marked cue. No invented match or unauthorized preview. Confirm the personal discovery, waiting wish and separate review still work. |
| V8 | On desktop and a phone layout, sign in through optional AuthKit, return to a private invitation and join explicitly. As an owner opt in for a permitted non-English clip, search a phrase and preview timed captions muted. Approve, replay, revoke and withdraw speech consent. | No access before approval. Reject stale callbacks. Preserve authored captions. Revoke within two seconds. Confirm two redacted audit decisions despite retries. Verify transcript cleanup, unavailable provider recovery, existing login and no new calls from either sample. |

For V8 use deterministic doubles for denial, replay, withdrawal during processing and outages. Separately record authorized live transcription, passwordless return and confirmed WorkOS audit delivery. Label any missing live proof. Reuse verified evidence for unchanged paths at release.

## Evidence format

Record task and scenario, build ID, environment, UTC time, account roles, browser and actual device or emulation, fixture IDs, expected and observed outcomes, provider mode, redacted evidence location and retest result in `specs/002-restore-discovery/evidence.md`. Keep sensitive captures outside Git. Inspect before/after desktop and phone screenshots of home, search, waiting, review, reveal and errors. Keep local, staged, deployed, blocked and untested separate. Attach failure evidence before fixes. Recheck signed-out production after authorized deployment.
