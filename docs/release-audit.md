# Countershot release audit

## Dedicated library deployment · January 2, 2027 UTC

[UTC receipts](../specs/004-personal-sprites/evidence.md) cover the restricted two-owner release on `ba741b6`. The operator approved metered personal capacity beyond the earlier USD 30 aggregate, with an initial USD 1 per new Sprite. Existing limits, no purchases, provider restrictions, cleanup and monitoring remain in force. The operator later requested preserving the first two workers and a separate handoff for 13 more. A read-only check at 04:59 UTC confirmed 15 configured resources on v73 with 3 assignments and 12 remaining. The incoming operator handled expansion.

| Task | Verified boundary |
|---|---|
| T031 | 04:12:09. Backup, existing cohort and reservations checked. 481 clean checks and 15 CI jobs. Recovery image `122a07316e38` tested disabled. |
| T032 | 04:14:56. Two labelled clean disks, approved caps, verified worker, private service, empty journals, off-policy and swapped access denied. |
| T033 | 04:21:16. [Paired deployment](https://github.com/zaikaman/Countershot/actions/runs/53247065715) on the original Machine. v70 image `78435fc5c424`, pin `40eceeb41517`. v72 enabled two restricted bindings after 200/503 for one contested slot. Eight historical decisions confirmed at 04:33:58. |
| T034 | Open. Wrong AMI arrival yielded no match. Scheduled recovery completed at 04:47 and 04:54 with one 1,990 ms match per agent. Desktop and emulated phone playback passed. Pause, resume and peer withdrawal remain open. |
| T035 | Open. By 04:59 all 15 live proxies were single-target and expire January 15 at 23:59:56 UTC. No old-key rejection proof. |
| T036 | Open. Disabled staging passed. No post-enrollment rollback. |
| T037 | Open. No retirement or account deletion. Costs provisional at 04:33 UTC. |

## Release 004 · January 2027

[Public Sprite](https://countershot-demo-2qpm.sprites.app/) · [Account service](https://countershot.fly.dev/) · [Live checks and limitations](../specs/004-personal-sprites/evidence.md)

The January 1 [integrated deployment](https://github.com/zaikaman/Countershot/actions/runs/53203412220) preserved the existing Machine and updated the visitor package with its matching admission pin. One adult operator controlled both previously registered test accounts. The separate owner trial used one event, three cleared files, one plan and an expiry of 07:45 UTC January 2. The project operator owns shutdown and any eventual retirement. Retain the private release receipts, approval references and independent identity records.

Use [current operations](operations.md) and the [004 rollback instructions](../specs/004-personal-sprites/quickstart.md). Earlier authorizations, amounts and deployment decisions below describe their original dates.

**January 2 update.** The visitor limit was increased to USD 8. Two fresh private comparison workers each have a USD 1.50 monthly limit. Both earlier event workers retain their USD 0.25 limits and disabled schedules. The operator approved up to USD 30 of existing Fly credit across the competition. Each worker has its own limit. There is no aggregate billing stop at USD 30. See [operating controls](operations.md) for monitoring, expiry and rollback.

**Earlier operating window.** At 01:26 UTC on January 2 the visitor meter reported USD 0.35 of USD 5. Across the nine Sprites the January estimates totaled USD 0.63, ahead of detailed billing. The remaining USD 4.65 for the public Sprite averages about USD 0.33 per day through January 15 UTC. That is close to the rate observed during verification. The account wake runs at minutes 11, 26, 41 and 56 through January 16 UTC. Visitor checks run every 15 minutes. A readiness probe briefly returned 503 after idle. Two later clean browser loads and separate readiness checks passed. No continuous availability guarantee. See [Fly spend limits](https://docs.fly.io/sprites/sprites-2/spend-limits) for metering lag and exclusions.

## December 31 archive

## Public visitor service

[Try Countershot](https://countershot.fly.dev/) is open. **GO for the judge journey.** [408e7b9](https://github.com/zaikaman/Countershot/actions/runs/53022790187) passed 371 clean checks and all four CI jobs. The production walkthrough used Fly v31 and visitor manifest `789d331e64fab986083f2c2857e28f920fc77328bb0a4f976008b1cae06dd737`. The served HTML, JavaScript and CSS matched the CI account artifact and separately verified Sprite package. Documentation pushes also rebuild the account app. See [main deployments](https://github.com/zaikaman/Countershot/actions/workflows/ci-cd.yml?query=branch%3Amain) and [production evidence](../specs/002-restore-discovery/evidence.md#production-visitor-follow-up).

Two isolated Chrome sessions completed the entire journey on desktop and an emulated phone. Both found the family reaction and opened the existing wedding wish. Both saw an inconclusive first Box arrival, then closed the tab after Garden camera was accepted. The Sprite finished both searches through Box and Pinecone before either visitor returned. Each Jo reviewed and approved seconds 4–10. Each Alex watched the pair with one soundtrack. Withdrawal removed playback and preserved history. The separate phone approval remained usable after desktop withdrawal. No physical handset was available.

At 19:24 UTC on 31 December the two test visits were retired. Five free slots, two starts in the last hour, 75/460 attempts used, no holds or missing receipts, five empty Box folders, empty Trash and zero records in 22 Pinecone namespaces. Keep monitoring [planner receipts, grant refresh, namespace count, spending and shutdown](operations.md#visitor-service-and-manual-shutdown). The previous compatible release is Fly v30 with the retained visitor installation and manifest `e37e0066…`. Restore the matching admission pin with that pair. Preserve current data, withdrawals and usage.

## Historical v29 visitor checks

[Try Countershot](https://countershot.fly.dev/) serves the Vazquez reveal and Xuanami wedding first look. [Main 40eed2d](https://github.com/zaikaman/Countershot/commit/40eed2debe5da303c547b0a1edb41dc81a45c6c0) passed 371 clean checks and [all four CI jobs](https://github.com/zaikaman/Countershot/actions/runs/53002271339). Verified the deployed Fly v29 HTML and JavaScript against the CI artifact. The separate visitor Sprite serves the expected script and manifest `e37e00663249be0d2c90f9c54f81df00f1bd25329a04ecb0dca7059ec60d5c82`. See [release evidence](../specs/002-restore-discovery/evidence.md#family-and-wedding-release).

Desktop Chrome and emulated phone used the signed-out homepage and example. The family reaction is visible only on camera two. The matched offset differs from the independent balloon cue by 8 ms. In one visitor session Jo sent two recordings, closing the tab after each. The first produced ambiguous timing. The second produced one private review. Jo approved seconds 4–10. Alex could watch both sides with one soundtrack. Jo revoked in 697 ms and Alex returned to history without playback. No physical phone tested.

**Operational risk.** One planner call took 32 seconds upstream. The 12-second client timeout left a pending receipt and temporarily stopped new admissions. Reconciled the one charge against four key-scoped provider records, keeping all attempts counted. Admission recovered. A further missing receipt would require the [same operator check](operations.md#visitor-service-and-manual-shutdown).

| Partner | What the judge can verify | Boundary and reused checks |
| --- | --- | --- |
| Box | The Fly connector delivered both named uploads for verification while the tab was closed. | Only these two files can enter Box. Gateway deletion denied. A separate restricted grant handles cleanup. |
| Pinecone | The custom connector retrieved candidate sound windows for the wedding search. Ambiguity kept the wish open. | Scoped to one index. Earlier live dense, sparse and fused queries, rejection of cross-scope results and deletion verified. Countershot decides timing locally. |
| Deepgram | Direct opt-in on v28 found the Spanish phrase at 1.04 s. Muted jump, withdrawal and test upload deletion passed. | Unchanged account boundary. Earlier isolated gateway allowed listen, denied projects and rejected visitor access. |
| WorkOS | Signed in to a linked owner on v29. Prior direct AuthKit return, explicit join, two delivered audit decisions and active revocation within 863 ms. | Sign-in alone grants no access. Earlier isolated connector rejected organization and visitor requests and deduplicated replay. |

[Hosted partner evidence](../specs/002-restore-discovery/evidence.md#production-visitor-and-connector-checks) distinguishes the direct account calls from the connector probes. No new WorkOS email or paid speech trial. Neither service runs in the samples. The [entry draft](entry-draft.md) and 114-second captioned film remain private. No social post or contest submission.

The operator owns manual shutdown. Five one-hour slots, 12 starts per rolling hour and four planning reservations per visit. At 17:10 UTC there were 69/460 attempts used, zero pending, no holds, no active sessions, five empty Box folders, empty Trash and no records in 20 Pinecone namespaces. The 17:00 scheduled check exited 0. Monitor the monthly Sprite limit, planner receipts, namespace count and grant renewal. Keep Fly v28 and visitor pin `1c27919e…` together for rollback.

## Historical v28 visitor checks

[Try Countershot](https://countershot.fly.dev/) is open. [Main 5a084d4](https://github.com/zaikaman/Countershot/commit/5a084d467083f8f004cda1e1c2194cf914139e6f) passed 371 local checks and [all four workflow jobs](https://github.com/zaikaman/Countershot/actions/runs/52993493965). The account runs Fly v28. Its HTML and script matched the tested CI artifact. The separate public Sprite and account admission use visitor manifest `1c27919e388c6c4c348eb02633420ffb27fc6422b5b22eea437c7bf2711a2fe3`. The served script matched the visitor package. See [checks, fixes and rollback](../specs/002-restore-discovery/evidence.md#judge-and-release-pass).

A signed-out visitor on desktop and an independent emulated phone each entered with one click, changed the Christmas question and mark, consented and revealed the second camera. Balloon gave no new match. Resetting the phone left the desktop wish intact. During two separate absences the Sprite checked Jo’s Box uploads. The first had ambiguous timing. The second produced one private proposal. Jo listened and approved seconds 5–11 for Alex. Both views advanced with one soundtrack. Revoke returned 204 in 301 ms. On return Alex had history and no playback button. That time measures the request. The separate two-account trial measures active playback loss.

### What each service proved

| Service | Verified use | Denial or limit |
| --- | --- | --- |
| Box | Dedicated Sprite connector for the offered AMI takes. The worker verifies each arrival. A separate cleanup grant removes only receipted inputs. | The [earlier gateway test](private-demo-setup.md) denied deletion. A read-only account grant separately returned 403 for content. No permission expansion. |
| Pinecone | Custom Sprite connector scoped to one index. [Live probe](../specs/002-restore-discovery/evidence.md#production-visitor-and-connector-checks) covered dense, sparse and fused retrieval and deletion. | The probe rejected cross-scope results. Only deterministic checks on recordings establish timing. |
| Deepgram | Direct account speech request after opt-in on v28. Spanish phrase found at 1.04 s. Muted preview, withdrawal and test upload deletion verified. | Prior isolated native gateway permitted listen, denied projects and denied the visitor with 403. No transcripts in alignment. |
| WorkOS | Direct AuthKit and Audit Logs. Checked linked status after password login on v28. [Earlier hosted verification](../specs/002-restore-discovery/evidence.md#production-visitor-and-connector-checks) covered email return, explicit invitation, both delivered decisions and withdrawal within 863 ms. | The temporary custom staging connector deduplicated a replay. Organization and visitor requests returned 403. The connector was removed. Sign-in alone grants no invitation or playback. |

The WorkOS exchange and gateway probes are reused for unchanged boundaries. Neither account integration runs in the visitor or legacy sample. Account identities and audit history remain under operator control. No new invitations, email codes or public media were sent.

### Operating limits and decision

Keep the [operator-managed window](operations.md#visitor-service-and-manual-shutdown) open within the approved caps. Five slots, one hour per visit, 12 starts per rolling hour and at most 99 more full four-attempt reservations at the 15:59 reading. No scheduled shutdown. The operator owns provider monitoring, renewal, rollback and retirement. The 16:00 UTC automation exited 0. Both test visits ended. No holds, pending costs, Box inputs, Trash entries or Pinecone records remained. Watch the 19 empty namespaces and monthly spend. Roll back the visitor directory and account manifest pin together. The previous visitor code and image are retained.

Both UI trials used desktop Chrome with phone emulation where indicated. The unattended Box checks were immediate queued jobs. Independent scheduled-wake and full-capacity evidence is reused. No physical phone or fresh WorkOS code exchange claimed. The private film uses only the staged AMI workshop for the visitor story. Keep the Christmas pair in-app. No film publication, contest submission or social post authorized.

## Public account release

[Countershot](https://countershot.fly.dev/) is open for signup. Direct uploads, invitations and private search work without a Box account. The web service and library run on a Fly Machine. A private Sprite runs the mandatory LLM planning step through the production CheapKeyAI connector. It receives categorical signals. The application checks sound alignment and enforces sharing decisions. Visitor access was closed at the time of this earlier account release. The combined visitor trials below are historical.

On December 30 UTC I tested the public site in two independent Chrome contexts with the cleared room-01 and seat-01 recordings. One person operated both accounts. The narrow viewport simulated a phone.

- On the first release I registered the two users, sent an invitation, accepted both permissions and uploaded a recording per account. A 10 s mark matched at 12.01 s. The recipient watched the 7.96 s preview and approved it. Both angles played to the end with one soundtrack. Revoking during replay closed playback.
- After disconnection the next upload opened an obsolete partner prompt. In Discoveries I enabled private matching with two recordings, found the overlap and ran a separate consented search. It reported 11 sound cues with a 1.99 s difference and played 8 s. No partner received the private result.
- The fix reads the current selection handler after upload and offers a private path directly from Moment. The final image is `sha256:7989b45cc8749a051eb70a4bb7f454b595f9c403c4a9d8402e22e5068d9b8faf`. Live HTML matched the local file at SHA-256 `2513258F3175EFDD08F1EF1D46DA18E7094348ADD4E3032092047226DA693BB0`. The disconnected account switched to private search with its 11 s mark intact. Both users reconnected and the other user requested an angle. I approved the preview, watched both streams on the phone layout and verified withdrawal. I disconnected, deleted the three uploaded copies, reloaded both empty libraries and signed out. The two disposable accounts remain.
- The production ledger showed seven receipts in seven attempts, including three live searches here. 93 attempts remained under the USD 1 lifetime reservation cap. This is a ledger count, not a provider invoice. Auto-stop pauses background jobs when the Machine is idle. The scoped proxy grant needs renewal before February 2, 2027 UTC. Loss of planner readiness prevents a cold start.
- Before the UI fix the unit, contract, integration and infrastructure suites passed 69, 64, 101 and 18 checks respectively. The parallel browser run had timeouts. The two-worker rerun passed 60/60 in 487 seconds. After the fix, web typecheck, lint on the three edited files and all six focused Chrome cases passed. This was a targeted rerun. Independent benchmarks are deferred. The initial release used direct uploads.

### Guest access and Box · 30 December 2026 UTC

Fly release 15 uses the same tested account image. Health reported registration, guest access, Box discovery and Box film exports enabled. Two separate OAuth clients have distinct HTTPS callbacks. The public Library consent described account-wide download permission. Continuing opened the Box sign-in page for Countershot Library. The operator granted access on the empty Box account and confirmed the folder picker appeared after the redirect. The first scan returned zero videos.

With permission, I uploaded the cleared `seat-01.mp4` to the selected Box folder. Box confirmed the upload. In the hosted library, **Manage → Check now** found one video. The recording showed **From Box**, **Only you**, 352×288 and 20.0 seconds. I played it from zero and observed the clock at 1.5, 9.5, 16.1 and 20.0 seconds. The imported recording and the direct upload `room-01` remained after reload. I left both in place and changed no sharing permissions. This checks the production Library download and playback.

**Production export.** An empty disposable host and the connected owner joined a private event. The host disabled its invitation. The owner ran one search on the cleared recording and offered only seconds 8–12 of `seat-01` to the host. I watched the cut and the final four-second export preview. The operator granted Countershot Exports access in Box. One dispatch reached **Saved and verified in Box**. Box accepted the export client's revocation request. The receipt recorded no warning. I closed the event and signed the disposable host out. Its account remains. The delivery receipt survived in **Library → Box save history**, and the retained private MP4 played for four seconds in Box. This production check covered **My clip only**. The two-angle export was previously exercised with private trial clients.

**Production Library refresh.** A one-off check on the Fly Machine ran the deployed Library code against the existing grant. Only its first expiry comparison used a clock advanced one hour. The server clock and the replacement token's expiry calculation used real time. One Box folder read triggered one live token exchange and one account check. The encrypted credential changed, the account binding stayed the same and the request succeeded. A fresh process using the normal clock reused the saved grant with zero additional exchanges. It checked the private folder and downloaded the same file version, matching the approved SHA-256 and 80,920 bytes. The running website then completed **Manage → Check now** with one imported video and no sign-in prompt. This verified automatic renewal on demand with an accelerated expiry check. Natural expiry during an unattended scheduled scan remains unobserved. All nine focused Box and film integration tests also passed.

The operator confirmed sign-in from the invitation email and a second link requested at [guest sign-in](https://countershot.fly.dev/guest). The test host disabled the invitation, confirmed it was inactive after reloading and signed out. The temporary event, host and guest identity remain. No other recipient was used. The local helper used to stage Box credentials was closed. No client secrets are in this report.

Four desktop and mobile browser checks and 14 integration tests passed. These included rejected-mail retry, guest return, independent refresh and revocation, event membership and export permissions. The automated mail tests use loopback TLS and the automated Box tests use controlled responses.

**Private film update.** The [creator review](device-checks.md#creator-feedback-and-second-edit) revealed uncertainty about who approved sharing. A second 90-second cut and a matching silent viewer package address this in the opening. The original survives in the review archive. The creator removed the separate audience requirement.

## Interrupted replay on December 30

**Private live run, 18:55–19:02 UTC.** One operator, two independent Chrome profiles, desktop 1280 × 850 and emulated touch 390 × 844. Installer `5b998a542e706c322ee726714843dd596344ec8e5c4e8c52ce3f7575e6032a67` differed from `db77a8e8` only by the temporary cap of 36 with 24 prior receipts required. All 155 manifest entries and the archive matched. Only the five cleared AMI clips were available. Probes during startup returned 502. Health and readiness then returned 200 with the expected fingerprint.

| Step | What happened |
| --- | --- |
| Concurrent arrival | From navigation to first heading took 10,329 ms on desktop and 12,604 ms on the phone layout. The listener was running. |
| Live planning | Four preparation calls and two consented searches. Both selected the full 7–15 s interval and returned a miss. Box, Pinecone and CheapKeyAI ran through Fly connectors. Only anonymous planning inputs reached the LLM. |
| Desktop | Keeping the search open and adding Across the table created a private review with the mark at 12.985 s. Played and listened to the 10–16 s preview and approved only that cut. |
| Phone | Beside the board reported no clear match. Across the table produced a review for the prepared earlier guess. Switching rapidly after **Keep looking** left the new question unsaved. Confirming again and choosing **Check now** produced one review for the laugh. Decline left Alex with no player. Desktop approval remained intact. |
| Interruption | The first opening lost permission. Both streams completed after reopening. A renewal after the end was aborted at 1,005 ms. Over a fresh tunnel, replay started then closed after a 1,000 ms aborted renewal. A further cold opening had a 795 ms start, a 1,167 ms range response and an aborted renewal at 1,000 ms. A recovery notice replaced both views. This reproduces one failure mode. Earlier interruptions may have other causes. |
| Recovery | With the phone tab closed, reopening and replay finished at 14.014 s and 5.999 s. Seven renewals during that replay took 657–731 ms. The moving sample had times 10.276 and 2.278 s and only the original was unmuted. After Jo revoked the cut Alex had no player or replay action. |
| Retirement | STOP at 19:01:05 UTC. Listener drained normally. Independent read-back returned 404 for all three exact new files and their three trash entries. Six retained folders and both search namespaces were empty. No visits, holds or directories remained. Box rejected the revoked temporary grant with 401. Its file and the temporary installer were removed. Closed both tunnels, restored the expired settings and restored the sole countershot.invalid rule. Verified suspended and admins only. |

**Local repair.** The UI prevents role changes during a pending edit. Both browser projects reproduced the race with a held save before the change, then passed. The delayed mobile save disabled switching and updated the count to two before changing roles. The wish received its own proposal. The playback controller initiates renewal at 700 ms if the previous permission took at least 450 ms. Quick connections keep the one-second cadence. The earliest permission expiry still applies from request start with a hard two-second limit.

On local Chrome at 390 × 844, the same six-second preview, approval and two-stream player ran with delayed permission responses. Initial play and replay both finished. The replay included 1,163 and 1,170 ms renewals. On the next replay a 2,732 ms delayed reply arrived after the player closed. It stayed closed. The deterministic test also rejects a successful reply at expiry. These tests used simulated providers. The latest repairs still need verification under live load.

## Account and visitor isolation

The [Box folder check](device-checks.md#two-tabs-editing-box-folders) reproduced two problems. A stale form could reverse another tab’s removal, and removing the first of two identical recordings left the remaining source skipped. The account now checks the connection and selection revision at save time, and ties skipped copies to the imported version. Removing a folder allows a fresh private import from the retained source. A deliberate local deletion keeps both copies out. The upgrade, rescan, stale save, stale disconnect and two-tab checks used a simulated Box account.

The shared analysis pool previously started queued work after shutdown, and a job deadline could mask a visitor’s cancellation. Shutdown now rejects active, queued and later work. A visit ending cancels its own extraction and comparison tasks. Five worker tests cover isolation, source buffer ownership, environment inheritance, cancellation and recovery. A removed visitor no longer blocks an unrelated owner’s queued task. Only the process entry points close the entire pool.

An offline account rehearsal failed the 800 MiB working-set check. The failing measurement was not logged. A repeat sampled 657 MiB. Disabling model prepacking and the memory arena changed the output and was discarded. Letting glibc return large temporary allocations in the isolated visual process reduced the sampled peak from 650 to 562 MiB with identical evidence and query digests on this test. The error now includes the measurement. The limit is unchanged.

Linux account image `b74129c876b5f5e641b0d049bdbc1079fc74221f60194937b51696e7f533dd04` passed offline at one CPU, 1 GiB, 96 MiB temporary storage and a read-only root. It took 9,969 ms and sampled 557 MiB. The excerpt had 137,752 bytes, the film 317,868 bytes, and eight image samples and a caption at 1.1 s passed. The [two-profile check](device-checks.md#a-saved-search-and-a-later-upload) used the same account image. Longer recordings and concurrent uploads on the target host remain unmeasured.

Private package `db77a8e8581311db16ca38a735f26f046780db1c2cb8964eb182c2b2bca6f6aa` passed its 156-file offline rehearsal. Six word searches took 855, 16, 15, 16, 20 and 16 ms with 2, 2, 2, 3, 0 and 0 suggestions. The simulated providers verified limited readiness, secure cookies, reset and retirement. The operator’s live allowance is separate.

## Linux film delivery and withdrawal

The previous account image ran Node 24.24.0 and FFmpeg 5.1.9. Its scale filter rejected `reset_sar`, preventing a combined film. The revised image pins Node 24.11.1 and packages FFmpeg and FFprobe 8.0.1 with a separate loader. The Linux CI job now takes the same media tools from the image build. The local export succeeded. A hosted CI run and public deployment remain unverified.

The [revised account image](device-checks.md#two-approvals-on-the-linux-account-image) passed the offline portrait, excerpt, combined film, retrieval and cancellation checks at one CPU, 1 GiB, read-only root and 96 MiB temporary storage. The check took 10,436 ms and sampled a peak working set of 696 MiB after subtracting inactive file cache. It verified 137,752 excerpt bytes and 317,868 film bytes, eight visual samples and a caption at 1.1 seconds. These are synthetic test sizes. The first image with the updated renderer also passed 14 Linux integration checks covering probes, cuts, keepsakes and event films in 44.73 seconds with 640 MiB of temporary storage.

The 156-file private demo package manifest `f87d80ae7c83aec65b086a90442bc387fbf63bc3c3911860d3ec72e3720d4e02` passed its offline Linux rehearsal, including cookie handling, limited readiness, reset and retirement. Six word searches took 1,166, 26, 23, 26, 24 and 19 ms and returned 2, 2, 2, 3, 0 and 0 suggestions. The live providers, hosted planner and physical devices have not been exercised together on this build.

## Linux account rehearsal

The previous hosted account image lacked the interpreter and model files for private word search. The replacement uses fixed asset hashes and an unprivileged worker that tests its socket restriction before accepting input. The agent’s required planner remains a separate service. The [browser record](device-checks.md#account-image-and-sample-replay) covers the scheduling defect, its repair and the two-profile sample replay.

The local Linux account image manifest list was `c70fd8893fbb7081b14428f263bef15067899306c0809abed5096f9ede1a047c`. With networking disabled, one CPU and 1 GiB it processed a synthetic four-second video, returned eight visual samples, located a caption at 1.1 s and rejected a cancelled question. The check took 6,885 ms. The sampled working set peaked at 645 MiB. The independent HTTPS browser run sampled 736 MiB with zero out-of-memory kills during the first two accounts. Samples subtract inactive file cache and are not a guaranteed ceiling. A deliberately substituted model path failed at startup. Verify larger libraries, long recordings, multiple concurrent uploads and the real planner on the eventual host before opening registration.

The local 156-file demo manifest `04fbd63202cb7b4e3e37ce148bcddeb506ef32914a63d71d3bd24c0521417aee` passed the network-disabled Linux rehearsal. Six queries took 916, 16, 15, 18, 15 and 15 ms. Four returned suggestions and the last two returned none. Cookie, closed admission, reset, worker retirement and visit cleanup passed with simulated providers. This build has no live provider pass.

## Quiet reactions on December 30

**Verified locally.** The new sound index recovered the later laugh missed in the previous open comparison. Fresh indexing of 100 seconds of cleared AMI material took 12.51 seconds per source minute. Twelve questions took 952–1,055 ms each. The combined top three contained all nine designated intervals versus six for semantic captions alone. Both rejected all three absent prompts. The earlier runs below document the miss. This is a development comparison on familiar recordings. It does not count toward independent held-out scoring.

The first single-alignment attempt failed after trimming 80 ms. The revised detector considers four starts per block and requires neighboring supported predictions within one alignment. No tuning of release matching thresholds. Four [local model tests](../tests/unit/reaction_audio.py) passed with the installed YAMNet model. These included six trims on each of two recordings of the same laugh, seven nonvocal controls without a reaction label, and checks for duplicate, isolated and unsupported evidence. The [owner browser check](device-checks.md#quiet-reactions-in-owner-uploads) used fresh, uncaptioned uploads. The new package has not run against the real connectors.

The standard Docker rehearsal passed after the engine recovered. Package `5ce2d5b9d69dd98c386d84a6ca67b36ab0abf667c1d714f368fbbcd81aee72a9` passed all six word searches with networking disabled. The laugh needed both caption and detector evidence in the target interval. The first query took 1,137 ms and the others took 26, 23, 30, 25 and 31 ms. The listener, cookie, populated account, closed live admission, worker reuse, reset and cleanup checks passed with simulated Box, Pinecone and planning.

## Live word search and two visitors

30 December 2026, 12:28–12:41 UTC. Admin-only Sprite, two separate Chrome profiles operated by one tester over a private tunnel. Desktop 1280 × 850 and emulated touch 390 × 844. The installer fingerprint was `20f04e258a0e0e5d2ad093eb4d0e2b32993231430c79befd0254a440ea7ea60e`. Its only change from package `303bddf4` was a temporary increase in the operator limit from 19 to 31 receipts. Only the five cleared AMI clips were used. This was a supervised visit window with simulated camera roles and real provider operations.

| Step | Observation |
| --- | --- |
| Cold entry | Listener started at 9,408 ms. Health and admission each returned 200 with the pinned identity. From browser navigation the phone and desktop reached their first heading in 9,238 and 11,742 ms respectively. These timers start after listener setup. |
| Words | First concurrent searches took 4,215 ms on phone and 4,105 ms on desktop over the tunnel. Three laughter cues, two table scenes and no result for applause. A question about the animal part found “I like its tail.” The specific dolphin query missed that line. |
| Box and Pinecone | The wrong take on the phone produced no clear match. The other take reached the desktop inbox. Adding that take separately on the phone produced a private proposal there too. Three confirmed Box receipts and two separate search scopes. |
| Jo decides | Decline on phone left Alex without a player. On desktop, the verified preview played 0–7.96 seconds with sound. Frame and audio review confirmed the watching participant and the guess. Only this cut was shared. |
| Live reasoning | Four preparation calls. On the phone the operator selected the laugh at 14.85 seconds and consented to a new search. The fifth call chose the full window. The agent found 12 sound cues and an offset of two seconds. The event request started with the lead-in. CheapKeyAI received anonymous planning signals through Fly. Memory text and recordings stayed out of the model request. |
| Playback | Both pairs reached their ends. During replay the measured source differences were 1.188 s against 1.210 s on desktop and 1.993 s against 2.000 s on touch. These are spot samples. Switching roles caused old requests to return 401 or 403. The new roles opened successfully. A separate diagnostic fetch timed out. The browser’s range read succeeded. |
| Withdrawal | Jo revoked the desktop share. The cut was removed. Alex saw “This view isn't available” with zero video elements. No long-duration reliability claim. |

The listener finished at 714,663 ms. All three active files and their exact trash entries returned 404 under the verified demo identity. Both search inventories were empty. There were no visit directories, slots or budget holds. Revocation returned 401 on identity read-back and removed the temporary credential. The outbound policy again allowed only `countershot.invalid`. The original package and expired configuration were restored with STOP present. The Box connector verified all six retained folders empty. Both tunnels closed and Fly confirmed suspension. See [costs](deployment.md#cost-and-budget-limits).

### Local dialogue correction

The specific query “someone talking about a dolphin’s tail” previously surfaced two other dolphin lines. The revised ranking uses up to six seconds of earlier eligible dialogue within one recording to support a detail. Sound labels, unrelated recordings and otherwise rejected lines cannot establish that context. Before/after queries keep their separate anchor check. The selected time remains on the answering line.

With the same three prepared recordings and real search models, Chrome at 390 × 844 returned “I like its tail” first in 1,848 ms. Tapping it selected 7.25 s and framed 3.25–11.25 s. Applause had no result and binocular eyesight returned two lines. The local test simulated the planner, Box and Pinecone. The five-clip open development check still missed the designated later laugh. Keep this newly discovered query separate from held-out scoring.

## Latest local verification

December 30 UTC, 19:53:22–19:58:01. Clean snapshot `BC1C2EC3E296BE6199E22FD944C1087DD7DEBCB2DD1C3F5135C024F2102554FC` passed **312 checks in 280 seconds**. Installation, compilation, web builds, type checks and lint passed. Unit 69, contract 64, integration 101, infrastructure 18, Chrome 60. The browser run took 190.3 seconds with no unexpected, flaky or skipped cases. Verified 371 of 371 input hashes, 255 local output files against the isolated build, whitespace and 14 logs for selected credential patterns. No differences or matches. See `dist/verification/c6ca3733d479409c95b7d83eb7c8629b/results.json` and its browser report.

The [physical iPhone check](device-checks.md#physical-iphone-playback-on-december-30) caught a decoder startup problem that Chrome had missed. The repaired browser waits for the audible clock. Two normal phone runs reached the final frames. The recording shows the full six seconds and the separate simulated refusal. Both private listeners are closed. The last live Sprite run predates this repair.

The rebuilt 157-file private demo passed the offline Linux rehearsal. Manifest SHA-256 `78dd41f9c1127fe340935f7244bcf1189eb49af1c0b1008d6928ecd85b57e2d5`, archive `ea41f27e6de431c378d25dc11958c17fc7a365f924e366e2cb9e4c6565fa0164`. Six word searches took 1,398, 26, 32, 21, 16 and 17 ms. The offline account check passed in 12,558 ms with 706 MiB sampled working memory under the same limits as the prior build. Account config SHA-256 `43b03d7323523a1a2a7fbbf77ba71295dc850aaab79f981c1efcd57f2e038130`. The first build attempt blocked package installation with network isolation. A standard Docker build reused the dependency layers. Both runtime checks ran with networking disabled.

### Previous local verification

December 30 UTC, 19:35:51–19:40:35. Clean snapshot `FA8D5601E59B5CDE26267267724B8895E495D64B76EAD2DF9A48F5C07A7CE7C6` passed **311 checks in 285 seconds**. Installation, compilation, web builds, type checks and lint passed. Unit 68, contract 64, integration 101, infrastructure 18, Chrome 60. No skipped, unexpected or flaky cases in the 189.8 s browser run. Checked all 371 input hashes, 270 local outputs against the clean build, whitespace and a limited scan of 14 stage logs for credential patterns. No differences or matches. See `dist/verification/a49e3101cc60450e9f82d8d9d06f2718/results.json` and its browser report.

| Stop condition | Desktop Chrome | Emulated touch |
| --- | --- | --- |
| Offline | 8 ms | 15 ms |
| Missing renewal | 1,098 ms | 1,071 ms |
| Revocation | 55 ms | 51 ms |
| Active withdrawal | 1,088 ms | 118 ms |

[An edit arriving before the other camera](device-checks.md#keeping-the-edit-while-another-camera-arrives) reproduced a stalled wish. The repaired private library passed with all three files retained. This does not establish performance across unrelated footage. The offline Linux account check on one CPU and 1 GiB passed in 11,058 ms with 729 MiB sampled working memory. Account config SHA-256 `4fa5cfec23e0f9319f992c3a7430cb43d383a698f95538ce06c3f4c07e08edd9`. The 157-file visitor package passed the offline listener, secure cookie, prepared library, limited readiness, reset and retirement rehearsal. The six word searches took 874, 16, 17, 14, 13 and 13 ms. Manifest SHA-256 `f077ad878db216e716e8e6e431f994be9836390051b010d08d9b302d80fc4a14`, archive SHA-256 `efe5190b1361da9432acfde834488638a7fc6054509a7525b00bcf285561cadc`. Live checks and publication remain closed. See [manual steps](finish-checks.md).

### Previous automatic discovery and Box recovery build

December 30 UTC, 19:25:04–19:29:47. Snapshot `17B7C5CC0368426FBFFFF360F4DC706DB249E9D33E27B1D9F4E27C455B4A4DAB` passed **310 checks in 283 seconds**. Clean dependency installation, compilation, front-end builds, type checks and lint passed. Unit 67, contract 64, integration 101, infrastructure 18 and Chrome 60. Browser time was 190 s with zero unexpected, skipped or flaky outcomes. Verified all 370 input hashes. No tested credential patterns appeared in the 14 stage logs. The 268 compiled server, shared, account web, visitor web and two script files checked against the clean build were identical. The account web directory has no separate version file. The visitor web build was `local-f7470c0b579f`. See `dist/verification/61307304c3b347e9a6714d62077e163d/results.json` and its adjacent browser report.

| Stop condition | Desktop Chrome | Emulated touch |
| --- | --- | --- |
| Offline | 17 ms | 7 ms |
| Missing renewal | 1,065 ms | 1,067 ms |
| Revocation | 57 ms | 80 ms |
| Active withdrawal | 1,030 ms | 1,017 ms |

The [hands-on review](device-checks.md#one-continuous-moment) separately measured a simulated provider denial during playback at 1,340 ms. Reconnecting restored the saved search after the new listing completed. A second owner identified a shortened re-encode as a likely edit and opened the 13.99 s discovery after adding the real second angle.

The updated Linux account image (config `cfdacec02ced3058e46ccbd5ca4a5552234148d80fcfe72f4dcebf658e3f3e91`) passed the separate offline media and model run with one CPU and 1 GiB of memory in 10,685 ms. The sampled working set reached 714 MiB. The 156-file visitor package `965357cf8046ace4eac4da2c5f67161d34f8a963a59d24937fa95e2e015f0809` passed installation, readiness, cookie, account, reset and retirement checks in an offline Linux container. Six word searches took 961, 18, 20, 16, 15 and 14 ms. Provider integrations were simulated. No live trial or deployment of this revision.

### Previous playback and role repair

December 30 UTC, 19:06:41–19:11:20. Snapshot `805CD4E6774C168CFA1A7BD4FF1254BE044B12FAB8CA3DED3CD133CB6A989606` passed **306 checks** in 279 seconds. Clean dependency installation, server and front-end builds, type checks and lint passed. Unit 64, contract 64, integration 100, infrastructure 18 and Chrome 60. Both browser groups finished in 188.4 seconds with zero unexpected, skipped or flaky outcomes. All 369 input hashes matched. The limited credential scan found no matches in 14 stage logs. See `dist/verification/246597a5bd324b8482d924da3cd1a612/results.json` and the browser report in that directory.

| Stop condition | Desktop Chrome | Emulated touch |
| --- | --- | --- |
| Offline | 7 ms | 10 ms |
| Missing renewal | 1,079 ms | 1,079 ms |
| Revocation | 80 ms | 82 ms |
| Active withdrawal | 1,049 ms | 117 ms |

The revised account image `0e8575ffc1f1c448db23281b515ea7097dbf3e0fa48767317675f6cc0f50010b` passed the separate offline portrait, cut, film, caption and model check in 10,401 ms with 736 MiB peak sampled working memory. The observed variation between checks warrants hosted measurement. All 156 files in private demo package `72c0e9843ce7553296884d09b8338dd2916d84f56bfb3b59eacd05d55f821dc4` passed the Linux rehearsal. Six word searches took 817, 16, 14, 13, 12 and 14 ms. The visitor package enforces the existing 30 receipts and has no unused allocation. The [live replay check](#interrupted-replay-on-december-30) used an earlier package. The two final fixes have local evidence only.

### Previous worker and folder build

December 30, 18:44:38–18:49:11 UTC. Clean snapshot `FB5E2788443681DD1CA052E5DCF214D03599472B83F88823DA771F2286B497AF` passed **305 checks in 273 seconds**. Clean dependencies, compilation, app bundles, type checks and lint passed. Unit 63, contract 64, integration 100, infrastructure 18, Chrome 60. Chrome reported zero skipped, unexpected or flaky results across both groups in 183 seconds. Verified all 369 inputs, whitespace and a limited credential-pattern scan of 14 stage logs. Local records are in `dist/verification/74e188630c6b45c093f86a6c3f0c6362`.

| Stop condition | Desktop Chrome | Emulated touch |
| --- | --- | --- |
| Offline | 7 ms | 8 ms |
| Missing renewal | 1,065 ms | 1,076 ms |
| Revocation | 55 ms | 81 ms |

Snapshot `654F6D2F` previously passed 242 checks outside Chrome and 59/60 browser checks. The stalled video test on the phone layout timed out. After the [runner work](test-performance.md), snapshot `30F032F6` passed 302 checks in 264 seconds. The current run adds three worker cases. Clean verification excludes live providers, physical devices, held-out evaluation, containers and publication. Separate container checks are [above](#account-and-visitor-isolation).

### Previous film and withdrawal run

At 17:01 UTC on December 30, snapshot `9527B326B993D81358E3C2B37376EBDF8DA06AA551C4731E0A3ACC4A33AE5C64` passed **298 checks on its first clean run**. Installation, build, type checks, lint and whitespace checks passed. Unit 60, contract 64, integration 98, infrastructure 18, Chrome 58. All 367 inputs still matched. The nine stage logs had no matches for the limited credential patterns checked. Logs and machine-readable results are under `dist/verification/e311391b3ee44625957fdbdda3bd6d06`. The 15-minute browser run reported no skipped, unexpected or flaky outcomes. Earlier timing failures remain relevant to sustained load testing.

| Current run | Desktop Chrome | Emulated touch |
| --- | --- | --- |
| Browser checks | 29 passed | 29 passed |
| Offline stop | 7 ms | 10 ms |
| Missing renewal | 1,071 ms | 1,086 ms |
| Revocation | 51 ms | 67 ms |
| Active withdrawal | 133 ms | 71 ms |

The separate [Linux rehearsal](#linux-film-delivery-and-withdrawal) and [hands-on check](device-checks.md#two-approvals-on-the-linux-account-image) used the private test environment. No new hosted deployment, approval, budget allocation or live proof.

### Previous clean run

At 15:39 UTC on December 30, clean snapshot `D1D588BD500555FB2D8C73898F5E8750D9B81E5FE21D0133F831CDEF5B650E2D` passed **298 checks on the second full run**. All 367 inputs matched afterward. Installation, builds, type checks, lint and whitespace checks passed. The nine stage logs had zero matches for the credential patterns checked. See `dist/verification/addf3c054da34b0ba64cc3a18cd302f6/results.json` and the adjacent `browser.json`.

| Final run | Desktop Chrome | Emulated touch |
| --- | --- | --- |
| Browser checks | 29 passed | 29 passed |
| Offline stop | 11 ms | 17 ms |
| Missing renewal | 1,082 ms | 1,089 ms |
| Revocation | 57 ms | 80 ms |
| Separate active revocation | 86 ms | 145 ms |
| Stalled video and late renewal test | 21.73 s | 21.72 s |

The other suites passed 60 unit, 64 contract, 98 integration and 18 infrastructure checks. No skips, automatic retries or unexpected results in this run. The Linux and [hands-on checks](device-checks.md#account-image-and-sample-replay) above were separate. The only input changed since those checks was the browser test below.

**Earlier failures** · On `8261E3D2` the phone stall test exceeded 48 s after showing its retry screen. The exact cause was not captured. The test could wait indefinitely on an intercepted reply. The revised test holds a genuine decoded HTTP 200 renewal in the browser, checks expiry, releases the reply and requires the player to remain closed. Four focused runs passed. No product timeout or test limit was increased.

On the first full `D1D588BD` run all 29 phone tests passed and five desktop cases failed. The excerpt preview stopped with saving disabled, the search was still pending at five seconds, and older request, delayed decoder and stalled media tests timed out. The stall case had no waiting-screen capture on that run. A separate active withdrawal took 1,936 ms. The root cause of this intermittent slowdown is unresolved. The second run used identical inputs. Keep the [host and device gates](#functional-and-measured-gates) open.

### Earlier guest build

At 14:23 UTC on 30 December, clean snapshot `08B3FD7E2D4AFF2D21207C575771E38F1542683930104F380A717C991C7ED328` passed **294 checks on its first run**. Verified all 360 input hashes against the working tree. The whitespace check passed and no tested credential pattern appeared in the nine stage logs. Results and browser timings are in `dist/verification/cc6620617a5d499aa817a69d8191cc52/results.json` and its adjacent `browser.json`.

| Stage | Result |
| --- | --- |
| Clean installation, builds, types and lint | Passed |
| Unit, contract, integration and infrastructure | 57, 64, 97 and 18 passed |
| Chrome desktop and emulated touch | 58 passed, zero skipped, unexpected or flaky. Retries disabled. |
| Guest delivery, interruption, restart and return | 3.71 s desktop and 3.84 s touch |
| Private event, approval, restart and withdrawal | 26.00 s desktop and 26.14 s touch |
| Two owners, offline stop | 6 ms desktop and 6 ms touch |
| Missing renewal | 1,065 ms desktop and 1,078 ms touch |
| Withdrawal | 44 ms desktop and 54 ms touch |
| Separate active revocation | 219 ms desktop and 55 ms touch |

All five cases that failed on the earlier quiet reaction build passed again. Their earlier timeouts remain unexplained. See the [guest visit](device-checks.md#returning-by-email) for measured withdrawal, notification contents and a separate manual review. This build uses the production SMTP client against a loopback TLS receiver in the guest browser test. The planner there is a test double. External inbox placement, hosted provider processing, physical devices, independent grading, container deployment and public access are outside this clean run.

### Earlier quiet reaction build

At 13:52 UTC on 30 December, clean snapshot `6E9F0774BA6588CEE26AD6BBF1E850265B1B1BB7DCBF1EAAAD022478E4A20F03` passed **289 checks on the second run**. All 359 input hashes matched the working tree afterward. The whitespace check passed. The nine stage logs had no matches for the credential patterns checked. The local record is `dist/verification/e87545b1ad9d46f2b3ab2704bbfc5097/results.json`.

| Stage | Second run |
| --- | --- |
| Clean installation, builds, types, lint | Passed |
| Unit, contract, integration, infrastructure | 57, 64, 94 and 18 passed |
| Chrome desktop and emulated touch | 56 passed, zero skipped, zero retries |
| Two owners, offline stop | 7 ms desktop and 6 ms touch |
| Missing renewal | 1,075 ms desktop and 1,081 ms touch |
| Withdrawal | 46 ms desktop and 51 ms touch |
| Separate active revocation | 236 ms desktop and 89 ms touch |

**Repeatability remains open.** The first run on identical inputs passed 233 non-browser checks and 51 of 56 Chrome checks. Five timeouts or visibility failures coincided with unusually slow responses. Their cause is unknown. The second clean run kept the same time limits. The original browser report is `dist/verification/3cc38fe06f424321bee08fe161be9b2f/browser.json`. Durations below cover each whole test.

| Case | First run, failed | Second run, passed |
| --- | ---: | ---: |
| Desktop invitations and library access, permanent deletion step | 137.71 s | 65.73 s |
| Desktop opening during session lookup | 99.00 s | 0.69 s |
| Desktop existing friend upgrade | 46.98 s | 7.71 s |
| Desktop event membership revision | 43.98 s | 25.23 s |
| Phone fixture benchmark | 85.64 s | 3.09 s |

The four local detector tests and the offline Docker rehearsal [above](#quiet-reactions-on-december-30) ran separately. The clean suite excludes real providers, physical devices, independent scoring and publication.

### Earlier dialogue build

At 13:02 UTC on 30 December, clean snapshot `C4C2FFB423498ECAF091D2F1DC9DCCC17430A0A06FD7AC41CCF424F6037D7077` passed **288 checks** with the dialogue correction. After the run all 358 verification inputs matched the working tree, the whitespace check passed and no tested credential pattern matched the nine stage logs. The record is in `dist/verification/1ab84dd02daf46d6806235eb53a26465/results.json`. Browser observations cover Chrome desktop and phone emulation. The separate Linux rehearsal, manual account checks and prior live trial have their own results.

| Stage | Result |
| --- | --- |
| Clean installation, builds, types, lint | Passed |
| Unit, contract, integration, infrastructure | 57, 64, 93 and 18 passed |
| Chrome desktop and touch | 56 passed, zero skipped, unexpected or flaky |
| Two owners, offline stop | 7 ms desktop and 12 ms touch |
| Missing renewal | 1,070 ms desktop and 1,082 ms touch |
| Withdrawal | 80 ms desktop and 49 ms touch |
| Separate active revocation | 122 ms desktop and 236 ms touch |

The separate open evaluation re-indexed the five cleared clips at 13:02 UTC. Over 100 seconds of material, indexing took 10.79 seconds per source minute. Twelve questions took 1,016–1,991 ms each. Combined evidence found eight of nine positive intervals in the top three. Semantic captions found six. Both rejected all three absent prompts and missed the designated later laugh. These timings apply to the local workstation. See [uncaptioned owner results](device-checks.md#new-account-without-prepared-captions) for separate observations with Whisper.

### Earlier film build

At 12:12 UTC on 30 December, clean snapshot `2B48CA50577F06CB3FAC6D315CC5143408EAE9AC1AAAD32648125AF5B7E87C42` passed all 287 checks. The independent comparison against the working tree matched all 358 verification inputs. The nine stage logs contained no matches for the credential patterns checked. This result covers a local install and test environment. Live provider processing, physical devices, held-out scoring, publication and the separate container rehearsal were outside this run.

| Stage | Actual result |
| --- | --- |
| Clean install, compile and web builds, typecheck, lint | Passed |
| Unit and contract | 56 and 64 passed |
| Integration and infrastructure | 93 and 18 passed |
| Chrome desktop and phone emulation | 56 passed, zero skipped, unexpected or flaky |
| Two-owner offline stop | 10 ms desktop and 10 ms phone layout |
| Two-owner missed renewal | 1,075 ms desktop and 1,069 ms phone layout |
| Two-owner withdrawal | 47 ms desktop and 80 ms phone layout |
| Separate active revocation case | 132 ms desktop and 136 ms phone layout |

The previous snapshot had four phone-layout failures. The [film retry record](device-checks.md#film-review-after-disconnection) describes the fault, the repairs and the separate hands-on check. The clean run used the existing test timeouts and no automatic browser retries. The [Linux visitor search](device-checks.md#questions-and-slow-entry) and the live checks below have distinct package identities.

### Offline package results

The updated 155-file package `acc636dfc70ad37619460828075c9345794ced68279e278b4c6aaf7334d4f1c6` passed on Ubuntu 22.04 under WSL. Docker Desktop returned HTTP 500 for both info and version. The fallback used a disposable directory, isolated user, process, mount and network namespaces, loopback only and the original runtime, query and release archives. The test harness used an isolated visit path. Provider doubles stayed outside the package. The first word search took 1,013 ms. The next five took 19, 17, 15, 16 and 15 ms. The second search verified the corrected dolphin result. The cookie, prepared account, restricted readiness, query worker reuse, reset and retirement assertions passed. This check does not establish cold capacity on Docker or the Sprite.

The separate private visitor package had 155 files and manifest SHA-256 `303bddf478e879474c263d0ce8b71013f62ed445a050b8da02fc8fae49a29547`. Two initial starts of the standard rehearsal failed on the twenty-second model probe. No visitor was admitted. The next three fresh containers all passed. Each checked the same release identity, session cookie, populated account, real query inference, no-match responses, worker reuse, reset and retirement. Box, Pinecone and the planner were simulated, networking was disabled and the readiness endpoint correctly refused live admission.

| Configuration | First search | Four additional questions |
| --- | --- | --- |
| Models in memory, persistent files on container disk, two CPUs and 1,900 MiB | 2,221 ms | 87, 96, 21, 75 ms |
| All files on container disk, two CPUs and 1,900 MiB | 2,048 ms | 68, 15, 16, 74 ms |
| Original disk configuration, third attempt | 1,024 ms | 22, 15, 22, 21 ms |

These times start after admission. The Linux host reported substantial I/O stalls during the comparison. The timing spread and two failed starts leave cold capacity unresolved. No timeout changed. Do not infer a reliable startup rate or attribute the failures solely to disk, model inference or provider behavior.

## Two live visitors on 30 December

The 148-file package `f11873e556ab6f3aa84f35e93809720ebc2108e358028af33c438a3a0acf8def` ran on the admin-only demo Sprite. Chrome reached the visitor listener over a private Fly tunnel with a local TLS endpoint. The service verified the pinned release and restricted Box, Pinecone and planning gateways. Health and admission both returned 200 initially. Admission returned 503 while both places were taken and health stayed 200.

| Measured step | 390 × 844 touch emulation | 1280 × 820 desktop |
| --- | --- | --- |
| Startup from the common navigation start | 12.29 s to the start response | 9.93 s to the start response |
| New wish for the same 7–15 s selection | “Who laughed just after that guess?” The model chose follow, then the agent checked the full interval. | “Who was smiling before the drawing?” The model chose lead, then the agent checked the full interval. |
| First arrival | Beside the board. Queued 07:36:02 UTC, verified 07:36:22, still looking 07:36:36. | Across the table. Queued 07:36:01, verified 07:36:04, review 07:36:19. |
| Second arrival | Across the table. Queued 07:36:44, verified 07:36:48, review 07:37:11. | Beside the board. Queued 07:36:35, verified 07:36:39, no open wish at 07:36:40. |
| Private review | Played the complete 10–16 s cut with audio, then approved six seconds for Alex. | Declined, zero grants, reset first. |
| Return | Reloaded successfully after desktop reset. Playback and withdrawal described below. | Previous session ended. New admission was refused for insufficient remaining model capacity. |

Both Chrome profiles closed their tabs after the first two accepted requests. The desktop result was already in the store before reopening. The mobile worker finished the unrelated check after reopening. The second two accepted operations also survived closing the tabs. Each inbox contained one new proposal for its own question and a separate prepared request. These are queued jobs in an awake process. The earlier scheduled wake test is separate.

The initial cold playback attempts stopped while the player awaited permission renewal. One first permission took 1.40 s, leaving about 0.60 s before the deadline. After opening tunnel connections with credential-free health checks, the same release played the full six seconds. The evidence panel showed 1.985 s between recordings. Alex ran from 8.015 to 14.015 s and Jo from 10 to 16 s. At six points during playback, including focus changes, the media clocks differed from their expected offset by 19–20 ms. Only Alex's track was enabled. No independent acoustic listening or physical handset result is implied. Revoke returned 204, the owner saw the cut removed and the recipient could no longer start playback.

A subsequent local change allows one new play ID if the first renewal times out while the shared media is still buffering and nothing has been shown. The old sources are discarded before the new check. An explicit denial still closes playback. An injected delay reproduced the earlier timing on the local phone layout, which recovered with a new permission, HTTP 206 and synchronized playback. The updated inbox waits for its first result and labels the arrival timeline by recording. The repeat below exercised this recovery path on a fresh private connection.

### Retirement and budget

The first cleanup login stopped on a folder mismatch. The operator removed that login in Box Security and verified four empty folders, including two from the previous account export check. The second login verified the exact inventory. Two new private folders kept the old quarantined slot out of use. Each upload was pinned by intent, owner, parent, item, version, name, digest and size. Reset cleaned the four test files automatically. A separate read confirmed four HTTP 404 responses for live files and four for the exact trash entries. Both Pinecone generations had empty inventories. Six empty folders remain. No visitor directories, active slots or model holds remained.

The operator stopped the listener, revoked temporary OAuth, verified a rejected identity request, removed the credentials, closed the tunnel, restored the restricted network policy and verified suspension and admin-only access. The connector bindings and historical receipts remain. No public origin or user registration changed.

Six new model receipts totalled 1,254 input and 66 output tokens. The demo ledger ended at 11/13. Across trials, 23 attempts including four production probes reserve USD 0.23 of the newly authorized USD 1 private ceiling. Production remains at four of 100 attempts. The USD 10 event ceiling includes both. Fly showed USD 0.57 before credits for December 26–30 at 07:46 UTC. Reporting may lag. Receipts and reserves are separate from invoices.

## Repeat with cold playback and reset

The single authorized repeat ran on December 30 with private package `8c5f5cca0915dd236ee437251059cbc7df26e761f8621fadbd97e1059616d96b` and local input digest `0486BAE62DB1149F12167045E78C56331EDED5E3158742F830A8F5045BCA150F`. The package passed the offline Linux rehearsal. Two initial gateway identity requests returned 500 before a successful read. The operator checked all six retained folders, restricted the temporary direct connection to api.box.com and used the existing connectors for upload, retrieval and model planning. The Sprite accepted only administrators. No released account changed.

| Step | Touch emulation · 390 × 844 | Desktop Chrome · 1280 × 820 |
| --- | --- | --- |
| Start response | 9.77 s | 12.31 s |
| Same 7–15 s selection | “Who was laughing just after that guess?” Model chose follow. | “Who was looking up before that laugh?” Model chose lead. |
| First pair queued at 09:21:20 UTC | Beside the board verified at 09:21:23, waiting at 09:21:37. | Across the table verified at 09:21:40, review at 09:21:54. |
| Second pair | Across the table queued at 09:21:49, verified at 09:21:58, review at 09:22:21. | Beside the board finished at 09:22:25 with no open request. |
| Review | Jo watched the full 10–16 s cut with sound and approved six seconds. | Jo declined. There was no new playable view. |

Both tabs closed after each pair of accepted uploads. The second checks finished before reopening. Each visitor saw one new proposal and the separate prepared request. The second phone arrival took about 32 seconds from queue to review. This run does not establish a 30-second guarantee or a scheduled wake.

**First opening.** No warm-up requests. Permission returned 200 at 717 ms and the media request returned 206 at 1,594 ms. The six seconds played to the end with only Alex’s soundtrack enabled. During focus changes, five sampled differences from the expected 8,015 ms separation of the player clocks were 0, +3, −11, −11 and −3 ms. The source sound offset remained 1,985 ms. These are software observations in Chrome.

**Reset.** Desktop reset succeeded at 09:24:32. Immediate entry returned 503 and suggested a ten-minute wait. The slot was actually free by 09:24:44. A manual retry opened a new visit by 09:24:58 with just the prepared request. The other visitor’s approved cut survived reload. The fresh profile received 404 for that media.

**New tunnel.** After the private proxy restarted, the first permission arrived at 1,455 ms. The player discarded the previous attempt and acquired another permission at 2,705 ms. Shared media returned 206 at 3,381 ms. The screenshot shows two moving views at 0.6 s. Renewal responses continued through 99.1 s. On later inspection the player had closed, showing a generic request error and an unavailable view. No failing HTTP response appears among the captured playback replies. The exact cause and completion of this second replay remain unverified. Jo subsequently withdrew the cut. The owner saw removal confirmed. Alex’s old link returned 404 and the playback button disappeared.

**Retirement.** The listener drained with STOP in place. Independent checks found four 404s each for the active files and their exact trash entries, six empty Box folders, three empty search scopes, zero slots, zero holds and no visit directories. The temporary authorization was revoked, rejected on identity read and removed. The operator closed both tunnels, restored the single countershot.invalid network rule and verified the Sprite was suspended and admin-only. The one-time exception has ended.

**Spend.** The demo ledger grew from 11 to 19 confirmed calls, with 1,672 new input and 88 new output tokens. The supervised limit was 23. The four unused attempts are retired in the follow-up source. The private reserve totals USD 0.31 of USD 1, including eight earlier local calls and four production probes. Those probes also count against the separate USD 1 production limit. Fly reported USD 0.57 before credits for December 26–30 at 09:34 UTC, subject to lag. The USD 10 total ceiling applies across both months. Actual provider invoices remain outstanding.

**Subsequent local changes.** A confirmed cleanup wait permits two foreground rechecks after six and twelve more seconds. No automatic retry follows a transport failure, capacity refusal, exhausted allowance or denied access. Two missed status polls show a temporary notice. A good reply clears it. A stalled permission ends the view and explains how to check access again. The two-second cutoff still applies. These changes have not run on Fly.

On Windows Chrome with simulated providers, the final sample reset received 503, 503 and 200 at 0, 6,010 and 18,994 ms. Only the prepared request remained. At 320 px with doubled text the last letter of the wordmark had wrapped. After the change it fit on a single line without horizontal overflow. The confirmation actions wrap with space between them.

A separate approved cut finished six seconds of playback and retained its final frame through 115 successful permission replies in about 114 seconds. During replay, withholding one renewal removed both videos and showed the recovery message in 1,388 ms from the withheld request. A new user action obtained fresh start and resume permissions. A second local run returned an explicit test 403, no automatic retry and no attached player. A later manual play succeeded under the valid grant. After another interrupted replay and recovery, Jo revoked the cut and Alex had no playback action. The live interruption did not reproduce spontaneously in these checks.

## Local three-camera review and interrupted video

In the [five-profile event](device-checks.md#five-accounts-and-three-cameras), the host saw three distinct views and one contributor saw two. The other contributor, the member who declined and a later arrival had no shared playback. The largest timing difference from the expected offsets across four moving samples was 22 ms. When one owner withdrew access, both viewers stopped within 809 ms of confirmation. The remaining six-second pair played through after reload. The final withdrawal left just the search. These checks used the real local media pipeline and simulated planning. Two microphone channels shared an array.

[Separate local failures](device-checks.md#interrupted-video) showed why the browser needs to distinguish stalled video from late permission. The revised player gives up after 12 seconds of continuous alignment even with successful renewals. The two-second permission limit still applies throughout. A [local observer](operations.md#diagnose-a-playback-interruption) can now distinguish stops without logging clip addresses. The older live build did not collect this evidence. The cause of the interruption after restarting the tunnel remains unknown.

Private package `83be5e0eee301842db27ca363844725186d68f0060919739e8ef02472be17a41` verified all 148 files in a disposable Linux container with networking disabled. The listener, secure cookie, prepared account, limited readiness, reset and retirement checks passed with test providers. This package has not run on the Sprite.

## Private Box delivery on 30 December

Two disposable members tested a local Windows account service with a test planner and real Box. The reader listed a cleared file but download returned 403. After explicit approval on the empty demo account, a broader read/write grant allowed GET for content. The signed redirect to `public.boxcloud.com` received no account headers. An independent download matched the input digest.

The event paired a 10 s reference with 12.01 s in the imported recording. Each participant viewed their cut, selected the other by name and released playback. Each permanent file took a new writer grant. Both participants watched and approved the same rendered bytes for the joint film.

| Receipt | Box | Independent inspection |
| --- | --- | --- |
| Contributor clip | Upload 201, writer revoke 200, version read-back verified | 352 × 288, 7.96 s H.264 and 7.96 s AAC |
| Both angles | Upload 201, writer revoke 200, version read-back verified | 960 × 480, 6 s H.264 and 6 s AAC |

Disconnect revoked the reader, removed the library import and ended shared playback. The two historical receipts remained visible. The operator checked owner, parent, file ID, version, digest and name for one input and two outputs, used conditional deletion and rechecked each trash entry before purging. Both folders were empty and all three trash reads returned 404. Revoking the setup grant returned 200 and the subsequent identity request returned 401. The reader returned to its narrower setting. Temporary local credentials and accounts were removed. The two Box app registrations and empty folders remain. No customer account was involved.

## Which service makes each decision?

```mermaid
flowchart LR
  Alex[Alex signed in] --> A[Requester Sprite]
  Jo[Jo signed in] --> B[Contributor Sprite]
  A -->|permission and anonymous planning signals| P[Planning Sprite]
  P -->|Fly custom API connector| M[Model provider]
  A -->|selected interval features| C[Comparison Sprite]
  A -->|wish and authorized context| B
  B -->|dated status and released cut only| A
  Wake[Fly schedule] --> B
  B -->|Box connector| F[Selected folder]
  B -->|Pinecone connector| I[Scoped sound index]
  B -->|candidate features| C
  C -->|timing evidence| B
  B -->|separate save decision| K[Private Box destination]
```

This is the operator-managed three-role design. A keeps its source and wish. B inventories the chosen collection, checks permissions and retains private review decisions. C has no archive credentials or browser UI. The planning service selects a permitted search interval. Only timing preference and relative sound variation accompany a fixed instruction. No model can approve a cut. A failed plan stops a new search. A saved plan may be used again when the original wish is still valid. See the [deployment matrix](deployment.md#deployed-three-role-private-architecture), [privacy notice](privacy.md) and [recovery instructions](deployment.md#operations).

```mermaid
flowchart TB
  Browser[Account holder] --> W[Account workspace]
  Guest[Guest with verified email] -->|event only| W
  W -->|permission and anonymous signals| P[Private planning Sprite]
  W -->|separate discovery OAuth| R[Owner Box library]
  W -->|one export grant after review| X[Private Box folder]
  W -->|where configured| L[Local speech, sound and picture models]
  Browser -->|Try Countershot on a separate origin| D[Demo Sprite]
  D -->|demo-only connectors| G[Fly gateway]
  G --> S[Cleared demo inputs, sound index and planner]
  Visitor[Older isolated public sample] --> U[Local fixtures only]
```

These services have different trust boundaries. The account server stores credentials for its own Box OAuth flow, separate from the Sprite gateway. Guest email needs an approved mail service. The Linux account image needs a persistent volume for real use. The demo role uses a generation per visit, controlled inputs and expiring grants. It must have enough search capacity and verified cleanup before visitors enter. Its private test OAuth grant for cleanup was retired. Never reuse that grant or the family account. See [guest and model setup](private-search-and-guests.md), [event copies](event-copies.md) and [visitor setup](private-demo-setup.md).

## Acceptance scenarios

Numbers refer to each scenario in the [original spec](../specs/001-find-another-view/spec.md). “Local” covers isolated services with simulated external calls unless qualified. Historical trials describe other revisions. The [results ledger](results.md) retains failures and earlier deployment identities.

| Story and scenario | Evidence and boundary | Verification still needed |
| --- | --- | --- |
| 1.1 Select, trim request and send | Local request UI and T082 wire trace, private Sprite planning | Repeat on a common live revision |
| 1.2 No comparison without consent | Pair and model contract tests, two-profile T109 | Repeat provider denial live |
| 1.3 One clear result, private review | Local checks, earlier scheduled AMI review, one new proposal per visitor in the combined trial | Repeat on frozen release |
| 1.4 Decoy and ambiguity | Mixed decoys and ambiguous user marks refused locally | Blind competing takes |
| 1.5 Unsaved miss | Search, closure and personal wish tests distinguish a miss from a saved wish | Live fresh account |
| 2.1 Restrict candidate and controls | Review contracts and role denials, multi-profile event test | Repeat deployed matrix |
| 2.2 Exact preview and approval | Six-second 10–16 s reviewed clip on phone layout | Hardware review and decode delivered cut |
| 2.3 Wrong or absent subject and decline | Review and resume tests, historical public sample run, combined desktop decline with no grant | Repeat wrong-subject action on final release |
| 2.4 Changed source, expiry or withdrawal | Release and closure tests, interrupted event playback | Repeat on real moved and changed originals |
| 2.5 Removal after refusal | Cleanup tests include an overdue outage, historical recovery | Current 15-minute evidence |
| 3.1 Approved intersection | T119 timing, playback, event film tests and three distinct views with mixed audiences | Repeat on hosted release and independently assess timing |
| 3.2 Seek, stalls and focus | Browser playback, single active soundtrack, offline denial, stalled media and late renewal. An iPhone played the full six seconds and closed on simulated permission loss. | Phone seek and replay, paired devices, listening and live verification after [renewal repair](#interrupted-replay-on-december-30) |
| 3.3 Portrait and evidence | Stacked and switchable player, timing explanation | Real rotation and screen reader |
| 4.1 Later version after sleep | Scheduled private Sprite scan, four windows and one review | Repeat on frozen build |
| 4.2 Unavailable Box | Controlled interruption and retry, incomplete collection blocks search | Hosted account outage |
| 4.3 Cancel, expire and withdraw | Historical C1 cancellation. Current local visitor closed one wish before an arrival. Only the separate open wish reached review. | Live cancellation and expiry on final release |
| 5.1 Sample actions | Try Countershot opens real sample components. Prepared activity, role switches and simulated tests are labelled | Visitor gateway deployment |
| 5.2 Visit isolation and reset | Local opposite outcomes, reset and new generation. Historical public two-profile run | Repeat verified fresh admission, clean history and surviving access in the other profile. Public entry and capacity remain open. |
| 6.1 Processing consent | Pair and scoped discovery tests, no provider permission by default | Inspect current live egress |
| 6.2 Distinctive and coarse retrieval | T206 controlled tests and historical gateway trace | Blind retrieval and ablations |
| 6.3 Withhold incomplete results | Search tests for rivals and incomplete preparation, planning outage visibly blocks search | Live outage matrix |
| 6.4 Retire obsolete records | Cleanup, replacement and local owner Box tests | Real move across folders. Demo disconnect and exact cleanup verified |
| 7.1 Playback and separate excerpt | Real Box excerpt and read-back above, historical T216 synthetic excerpt | Hosted account repeat |
| 7.2 Identical film decisions | Two reviews, real Box delivery and independent media check above | Hosted account repeat |
| 7.3 Refusal and changed destination | Local simulator denies changed private folder and stale permission | Real refusal after a destination changes |
| 7.4 Lost response and repeated decision | Simulated read-back, one file per format, no new import | Live uncertain upload verification |

## Functional and measured gates

| Requirements | Scope of the evidence |
| --- | --- |
| FR-001, FR-002, FR-003 | Independent account, pair and upload contracts. Browser selection, timing, consent, cancelled batch and unsupported format recovery. Real device codecs remain open. |
| FR-004, FR-005, FR-006 | Search, rival comparison, plan selection and scope enforcement. Supported audio alignment only. No identity inference. Blind accuracy and current provider trace remain open. |
| FR-007, FR-008, FR-009, FR-010 | Review and cut tests, private rejection, exact release and fixed recipient. The private account trial checked actual exported streams. Repeat with the operator build. |
| FR-011, FR-012 | Playback renewals, denial after withdrawal and cleanup retries. Buffering cannot recall a delivered file. A late deletion still fails the deadline. |
| FR-013, FR-014, FR-015 | Synchronized controls, captions, timing and review evidence. See [device checks](device-checks.md) for hardware gaps. |
| FR-016, FR-017, FR-018 | Persistent wishes, deadline, cancellation, scheduled wake and separate operator checks. Current live owner refresh remains open. |
| FR-019, FR-020 | Separate sample origin and credentials, simulated roles and private walkthrough. Human reproduction and visitor rollout remain open. |
| FR-021, FR-022, FR-023 | Scoped connector trials and retirement tests on the operator service. Regular account local discovery has a different implementation. |
| FR-024, FR-025, FR-026 | Private export confirmations and verification. The new account flow uses separate OAuth credentials. Both formats passed live OAuth checks on the local account service. |

| Criterion | Release assessment |
| --- | --- |
| SC-001 | Earlier three-pair AMI proof passed at 10 ms resolution. Independent handheld captures remain open. |
| SC-002, SC-003, SC-010 | No frozen score. Keep held-out answers sealed until cleared inputs, independent labels and a release identity are available. Require 18/20 for both first choice and top 20, zero of 20 negative accepts and every accepted supported error below 100 ms. Report both baselines and retrieval ablations. |
| SC-004 | [Protocol](benchmark.md) requires 101 decisions including warm-up. At one cent reserved per call it exceeds even a fresh USD 1 budget. No substitution of local timings. |
| SC-005 | Local denials and historical live receipts available. A simulated overdue case is recorded. Current live cut inspection and deadline proof remain open. |
| SC-006 | One scheduled trial woke from suspension and produced one review. Repeat interruption, cancellation and manual reconciliation on the frozen build. |
| SC-007 | Desktop Chrome and mobile emulation covered 200% text, keyboard, forced colors, landscape, focus restoration and status text. [Physical iPhone playback](device-checks.md#physical-iphone-playback-on-december-30) passed for the isolated two-camera player in portrait with landscape clips. A paired owner session, other orientations, listening and assistive technology remain open. |
| SC-008 | The revised 90-second film labels both recordings and Jo’s decision in the first 30 seconds. The audience test was retired by request. |
| SC-009 | Earlier public sample and two local profiles with opposite decisions, independent reset and fresh entry. Two live visits on f11873e5 made opposite decisions. The repeat on 8c5f5cca verified cold playback, reset, fresh entry and isolation. Further load, recovery and public entry checks remain. |
| SC-011, SC-012 | Earlier synthetic real-provider proof and later private AMI arrival are distinct. Repeat both formats, denial tests and the complete scheduled chain on one revision. |

The additional multimodal target requires a separate held-out set. Before the [quiet reaction update](#quiet-reactions-on-december-30), the repeated **open development** run found 8/9 positive moments in the top three versus 6/9 with semantic captions only. Both rejected all three absent prompts. Three other laughs ranked above the labelled 13.4–16.3 s interval on seat-02. This counts as a miss. The 100 seconds of AMI recordings required 13.1 seconds of indexing per source minute and questions took 1,269–1,620 ms on Windows under load. The earlier run measured 9.77 seconds per source minute and 902–1,084 ms per query. The [Linux visitor checks](device-checks.md#questions-and-slow-entry) used a three-recording catalog and reused models within a visit. None of these timings establishes Sprite latency or held-out accuracy.

Keep the [delivery ledger](implementation-checklist.md), [event rules](event.md), [submission draft](entry-draft.md), [source credit record](footage-research.md) and [release procedure](release.md) together. Every live observation needs its own build identity, provider scope and date. No customer recordings, private links or authorization codes belong in the public evidence.
