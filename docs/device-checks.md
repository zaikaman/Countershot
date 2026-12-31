# Phase 5 device checks

## One continuous moment

December 30 UTC. Windows Chrome at 1360 × 880 and 320 × 730 with keyboard navigation. One disposable owner and two windows. The application ran locally with real AMI media, the production audio matcher, a test planner and a simulated Box account. These observations cover the local change set for snapshot `17B7C5CC`. The longer playback was inspected before switching the explanation to the explicit `joined` flag. The narrow recovery was repeated after the last UI build.

1. Uploaded room-01, marked 11 seconds, named the wish and gave planning consent. Saved the miss. Connected the test account and selected Drawing night. The second recording arrived via the importer.
2. The previous implementation discarded part of the overlap. The new automatic discovery combined four verified windows across both directions. The evidence panel showed 2.01–16 s on camera one and 4–17.99 s on camera two, with an 8 s mark on the first clock. Replay reached the end of all 13.99 seconds. The two sampled differences were 2.0032 and 2.0028 s against a chosen 1.99 s offset. Only camera one was unmuted. These samples measure the player. Independent human timing labels are still needed.
3. Opened the saved wish at 320 px. During playback the second window requested a check that returned a simulated Box 401. Before the server fix an integration test received 200 on renewal. After the fix the test received 503. Chrome removed both video elements 1.34 s after activating Check now in the final run. An early run showed a redundant connection alert and a plain text link. Library initially showed Manage after authorization had changed.
4. Repeated after changing the paused message, recovery button and Library refresh. Used Check Box in Library, Reconnect and Continue to Box. The original folder remained selected. Returned to Wishes and played the original 7–15 s selection with its mark at 11 s. Its paired mark was 12.985 s. The test service logged one download across the reconnects. The automated case also checked a failed listing after renewed consent and a single plan for the full flow.

The temporary store and browser were closed. Private captures in the **One continuous moment** chapter include `solo-overlap-1360`, `solo-merged-1360`, `solo-hold-320`, `solo-reconnect-320`, `solo-restored-320` and `solo-wish-320`. A real owner reconnect and hardware playback remain unverified.

### An edit of the same camera

On the final local web build at 390 × 844 with emulated touch, a second disposable owner uploaded room-01 and a 16 s edit starting 2 s later. FFmpeg resized the copy from 352 × 288 to 264 × 216 and re-encoded both H.264 and AAC. The library found no automatic second camera. The 4–12 s search in the edited recording and the 7–15 s search in the original both identified a likely edit. Neither created a wish. A byte-for-byte repeat upload was refused. Removed the edit through its confirmation dialog and added seat-01. Automatic discovery then opened to the matching instant and the explanation showed the 13.99 s range with 11 cues in the strongest section.

The private review includes `solo-edited-390`, `solo-duplicate-390`, `solo-real-390` and `solo-real-detail-390`. Removed the test store and temporary media. This exercises one edit and two views of one event. It cannot establish accuracy across arbitrary crops, overlays or camera changes.

### Keeping the edit while another camera arrives

December 30 UTC. Local Chrome with touch emulation at 390 × 844 and a test planner. The first edited-copy test had removed the edit before adding the seat camera. With the edit left in place, a new regression found the original wish in `needs_input`. In a separate diagnostic the strongest sound score at 11 s was 160 for the edit and 8 for the seat camera. The owner could not reach that angle.

On the repaired build, a fresh account saved a miss on room-01 at 11 s. A shorter copy arrived first and the wish kept waiting. Uploaded seat-01, closed the tab and returned with the owner’s session. The same wish played room-01 and seat-01. The paired mark read 12.985 s. Library still showed all three files. A direct search at 9 s in the edit put the other camera at 13.01 s. The integration test also checked the reverse direction, one automatic discovery and no new model decision on arrival.

Private review chapter **When an edit arrives first**. Removed the local account store and temporary edit. These are two camera positions and an edit of one. Three independent cameras and generalization to other edits remain unmeasured in this check.

## A saved search and a later upload

December 30 UTC. Chrome with a keyboard at 1360 × 880 and emulated touch at 390 × 844. The [Linux account image](release-audit.md#account-and-visitor-isolation) ran its compiled service, matcher, web build and media tools with temporary storage. One operator used two new browser profiles. A loopback test entry provided a test planner. No real Box connection, email, cloud upload or live model request was made in this test.

Created a host account, uploaded the room video, made a private event and opened the invitation on the phone layout. Both accounts agreed to sound search. The host selected 10 s, saved a miss and waited. The other account added the seat recording, privately received a match at 12.01 s and chose 10–16 s. The host chose 8–14 s. Both played the full six seconds and confirmed the specific viewer. The first run showed one audible stream and both stopped at the end. Withdrawal removed the player in 853 ms.

The contributor’s phone repeated the other owner’s name in the sound credit. After removing the redundant label, repeated the whole journey with new accounts. The contributor saw “Sound from Alice” and the host retained the distinct file title. Confirming withdrawal while the host replayed removed both videos in 884 ms, hid replay and focused the notice. The host’s separate outgoing share stayed visible. See **A wish finds a new upload** in the private walkthrough. Timing is from confirmation interaction to observed video removal, including browser automation overhead.

## Two tabs editing Box folders

December 30 UTC. Local Chrome with a disposable account and an in-memory Box provider. The library, access checks, scans and media parsing ran in the regular Windows account service. Both Box folders contained the same cleared recording. The files had different names, identifiers and pinned versions. No cloud login or customer account was involved.

- **Before repair.** Opened Manage in two tabs. Removing Drawing night in one left zero videos and one skipped, although From my phone was still selected. After the other tab polled, saving the earlier checked boxes returned 200 and restored Drawing night.
- **After repair.** The library showed one duplicate. Removing Drawing night rechecked the second item and produced a single private recording under its own title. The old tab could no longer overwrite the selection. Tried saving before the poll and kept a disconnect confirmation open across a later poll. Both led to Review current settings. Keyboard activation reopened the current selection with focus on Close. The removed folder was unchecked. The remaining folder opened to its selected MP4.
- **Intentional deletion.** Re-selected both folders, confirmed deletion of the local copy and pressed Check now. The original stayed in simulated storage. The library remained empty and reported one duplicate and one local deletion. No new downloads followed the deletion. A later explicit disconnect returned to Connect Box.
- **Layout.** A 320 × 720 screen originally cut off the last row of actions. After adjusting the spacing and help text, the 296 × 610 picker fit both folders and all three actions. At double-size text the inner width and content width both measured 272 px. Vertical scrolling remained available. Also checked 390 × 844 and desktop 1360 × 880. Escape returned to Library. Screenshots are in **Changing Box folders**. Independent live Box accounts and physical touch devices remain untested on this build.

## Two approvals on the Linux account image

December 30 UTC. Image manifest list `bc4df371b1b1fb3fa42af026b76d8f0ea1a186348121361b75af4e54c61caa50`, local Chrome, 1360 × 880, 1024 × 820 and 390 × 844. A single operator ran two separate disposable profiles with keyboard and emulated touch. The loopback test used the image’s compiled account service, interface, matcher, media tools and storage logic with a temporary entry point, a test planner and a Box simulator. The test bypassed hosted startup and OAuth. No live calls or persistent account storage.

1. Created Alice, added the room recording and invited Jon to Friday drawing night. Jon signed up from the link and chose to join. Alice marked ten seconds and kept the search open before Jon uploaded his seat recording. Each person watched a six-second trim to the end, checked the named viewer and approved. Jon shared seconds 10–16 and Alice shared seconds 8–14.
2. Jon watched and saved his 352 × 288 excerpt. Alice reviewed both angles at 960 × 480 with her sound and allowed Jon to keep a copy. He watched all 5.96 seconds and confirmed. The simulator dropped the film upload reply after storing it. Both receipts survived reload. Two uploads produced files of 157,619 and 232,357 bytes. Both write grants were revoked.
3. On the first build the player closed but the last event response briefly offered both views again. The first fix still left “Another angle is ready” in search results. On the revised image, interrupted the event feed while Jon withdrew his angle. The video and replay action disappeared, keyboard focus moved to the notice and the pending search showed “Access unconfirmed”. A delayed 503 kept the action hidden. Automatic retry confirmed the withdrawal. Dismiss returned to the event.
4. Jon could still play Alice’s independently approved clip. With the event feed returning 503 again, Alice withdrew it during playback. The single player closed and no video with a shared event source or Watch clip action remained. Refresh after reconnection confirmed the change. Opened Library and verified both delivery records remained. Closed the browser and stopped the temporary container.

Screenshots are in **Keeping both angles** in the private walkthrough. The initial browser regression delayed a network route that the application aborted. Its attempt to resume the cancelled request failed on both layouts. Replaced that test fixture with a 503 response while leaving playback checks and the two-second deadline in force. Both focused Chrome runs passed. The separate live Box check used earlier code.

## Account image and sample replay

30 December 2026 UTC. Test operator using two Chrome profiles and a third fresh context. These checks used the compiled application, visible controls and the five cleared clips. Database reads counted rows separately after UI actions. No customer data, live connectors or paid LLM calls were used.

**Account service** · Local HTTPS to the read-only Linux image `c70fd889`, one CPU and 1 GiB, temporary storage. Desktop 1360 × 860 and emulated touch 390 × 844. Only the mandatory planner readiness reply was simulated. All account inference ran on the real local model files.

| Action and expectation | Observed |
| --- | --- |
| Add five uncaptioned clips on desktop and two on touch. Each person chooses their own inputs. | All four sources were off initially. The first account chose all four and the second only sound. In the first build the smaller batch was still at zero after about 41 seconds. It waited behind the first owner. |
| Repeat with one recording per turn. Count actual completed jobs. | Both counters advanced to one. From the start of the first opt-in the phone was ready at 33.275 s with desktop at two of five. Desktop was ready at 75.255 s. |
| Play results while the other account is still preparing. | “People chuckling together” found seat-02 at 15.36 s and room-02 at 13.44 s. Both opened at those times and played. Reload cleared the question. Applause gave no result. |
| Find an uncaptioned line and a room. | “A woman talking about an animal” matched “your animal?” at 5.05 s in room-03. The player advanced from there. The conference table query returned three room recordings. Outdoor barking returned no result. |
| Withdraw consent, including during a new job. | The sound account retained two originals and zero indexed videos. Playback still worked. After interrupting a fresh job and reloading, search was off and no index reappeared. The desktop owner still had all five indexed videos before separately withdrawing. |
| Close the only tab during preparation. | The third account completed both jobs while closed. A fresh tab found the two laughter cues. After withdrawal all three accounts had zero indexed videos and retained five, two and two originals respectively. The disposable service, storage and loopback proxy were stopped. |

**Visitor journey** · Local web build packaged in `04fbd632`. Desktop 1440 × 880 with keyboard and touch emulation 390 × 844. Two new profiles entered through Try Countershot. Planning, Box and Pinecone used test services. Each asked who laughed at the drawing, saved the miss and switched to Jo. Beside the board found no match on touch. Across the table produced one review for the new wish in each visit, distinct from the prepared question. Jo trimmed both ends to 9.12–16.88 s. Both unmuted previews reached 7.76 s before approval in these simulated visits.

Both players reached the shared end with only Alex’s soundtrack enabled. The expected difference between the original and the trimmed clip was 7.135 s. Simultaneous media-clock reads during playback gave 7.111 s desktop and 7.122 s touch. These are spot checks. The timing sheet showed the 1.985 s original camera offset and returned keyboard focus to its button on Escape. Desktop reset left only the prepared wish. The phone replay continued. After Jo revoked the phone share, the cut was removed and Alex had no playback action. The refreshed desktop recovered three laughter cues and jumped to 14.85 s on the first. The local service reported clean shutdown.

**T118 is open for a physical phone.** The laptop and emulated phone runs passed on 2026-12-28 UTC. No handset was connected. The touch profile uses the Windows browser and decoder. Phone hardware, native mobile playback, background handling, mobile screen readers and sensors remain unmeasured.

## Returning by email

30 December 2026, 13:58–14:06 UTC. Windows Chrome with separate profiles. Desktop 1280 × 840 and 1040 × 804, tablet layout 820 × 610, touch emulation 390 × 844 and 320 × 700. Local account service, actual Nodemailer delivery over TLS to the [test inbox](../tests/support/guest-inbox.ts), real AMI uploads and sound comparison, simulated planner. No external email, provider charge or physical phone. The first round exposed problems and the second checked the corrections. The 25 images in **Coming back by email** document both rounds.

1. Noa registered, created an event and issued an invitation. The first SMTP message was refused after DATA. The invitation kept both fields and focused the error. Retry reached the local inbox. At 320 × 700 the retry button originally fell below the fold. Rechecked after tightening the spacing, including a separate refusal for a different test address. The button ended at 648 px. The form stayed within 320 px at double root font size.
2. A new profile followed the message link. The verification code left the address bar. Lea confirmed the address and chose to join with the event consent initially clear. Reuse from the original phone profile failed. In the first automated pass on both layouts, opening a new link in the existing guest tab left the inbox instructions on screen. After handling fragment-only navigation, a fresh link in the same tab reached confirmation, then the original event membership.
3. Lea enabled event emails, uploaded seat-01 and closed both signed-in guest profiles. Noa requested a search on room-01 at ten seconds. The regular timer sent one notice with a generic sign-in address. There were no member names, event title, image or verification code in that message. A new guest profile opened the notice, requested a sign-in link and reached the private review. The host still had no angle to play.
4. Lea trimmed to 9.36–14.52 seconds after frame rounding. The viewer choices appeared after the entire unmuted preview. Only Noa was selected. During replay the two active players showed 8.466 s and 1.108 s into the cut. The cut mapped to 10.468 s of seat-01. Only the original was audible. Both players were gone by 815 ms after the withdrawal tap. The event refresh erased the interruption message and the player showed a generated guest ID. Both details were changed locally.
5. Lea opted out. In the second round, seat-02 succeeded and the room-03 transfer was deliberately interrupted. Retry brought the selection to two saved recordings. Noa uploaded room-02 and requested a search at 12 seconds. The next timed check, with the proposal pending, left the mailbox at the same four messages. The editor blocked a range missing the marked instant. The actual preview ran from 11.00 to 16.48 s. Noa’s player showed **You** and **Lea**. Playback samples at 9.883 s and 0.911 s into the excerpt imply a 2.028 s offset against a 2.000 s target. These are software spot checks.
6. The second withdrawal removed the playing pair within 1,368 ms of the tap. The remaining original thumbnails were paused. The explanation persisted at 1040 and 320 px. Enter on **Dismiss** returned focus to the event permissions. Closed the browsers, TLS receiver and account server. Verified the disposable store was removed.

The [browser regression](../tests/browser/workspaces.spec.ts) also closes the uploading guest profile, restarts the account service and opens the verified guest library after a fresh link. The failure, same-tab return, saved uploads and withdrawal cases passed on both layouts. No human deliverability or mobile operating system claim.

## Quiet reactions in owner uploads

30 December 2026, 13:09–13:20 UTC. Windows Chrome, fresh disposable accounts created through the front door, three uncaptioned AMI MP4s added through the library. No hosted provider calls. Sound analysis and source alignment ran locally. The explicit angle search used the labelled test provider. This is separate from the earlier live LLM check.

1. At 390 × 844 with touch and reduced motion, enabled only sound labels. “People chuckling together” returned At the board at 15.36 s, From the table at 13.44 s and Talking about the drawing at 7.80 s. The same three candidates appeared for “a burst of laughter.” Tapping the first two moved the original playheads. Listened to the three original excerpts with temporary monitor gain. Each contained a chuckle or laugh. Applause, barking, loud cheering and a birthday party qualifier had no result.
2. Added speech and frames. The library rebuilt. All three laughter results returned again, with the first two reversed. Applause still had no result. A question about a woman describing her animal’s tail returned “your animal?” rather than the detailed answer. After erasure and reload the word results were gone. The 15.36 s mark and originals remained.
3. After adding two checks for a zero original score and a partial final window, retested on the final build. At 1440 × 920 a second account used sound alone and pressed Enter on the top result. The selected time was 15.36 s. The separately discovered earlier overlap used 4–12 s and 2–10 s with 15 cues. Its explanation showed marks at 8 and 6 s. Returning preserved the selected later time.
4. On a fresh 390 × 844 account with the simulated planner, selected 15.36 s from the same search. Authorized the explicit comparison and opened the new result above the existing background match. Twelve cues aligned 11.36–19.36 s to 9.36–17.36 s. The corresponding mark was 13.36 s. The 13.44 s classifier suggestion is approximate. Two initial readings and one replay reading differed from the expected offset by 4.4, 4.5 and 15.4 ms. One track was audible. Replay ended at 8.0 s. Back to my video returned to 19.36 s. Both test servers stopped and removed their disposable storage.

Reviewed the private screenshots at both widths. The mobile results identify the source, time and evidence type. The stacked player displays both views and one soundtrack. The timing explanation identifies the owner and distinguishes acoustic correspondence from identifying a person.

## Live visitor search and private playback

30 December, 12:28–12:41 UTC. Chrome at 1280 × 850 and emulated touch 390 × 844 with reduced motion on Windows. Two independent profiles, one operator. [Trial details and timings](release-audit.md#live-word-search-and-two-visitors). A private encrypted tunnel reached the admin-only Sprite. No public visit.

- In Discoveries, “people chuckling together” returned 7.25, 14.85 and 5.25 seconds. “People applauding together” returned no clear result. “Everyone around a meeting table” suggested two scene frames. In a separate desktop visit “someone talking about a dolphin’s tail” found the topic but omitted the relevant detail. One thumbnail was still loading at capture. “Which animal part did they like?” found the question and answer.
- Switch to Jo, add an unmatched recording on the phone and a matched one on desktop. The phone stayed at “No clear match yet.” Add the correct take on the phone and inspect both private proposals. Decline on the phone. On desktop preview the entire 7.96 seconds, confirm and share. Alex on the phone could not play a cut. Desktop Alex could play the approved pair.
- In the phone library tap 14.85 seconds, allow anonymous planning, search, play both sides and open the timing explanation. One soundtrack per pair. Replay reached the end. Jo withdrew the desktop share. Alex returned to an unavailable view with no player.
- Inspected the private captures in Chrome. The phone explanation names both sources and their marks. The private review separates preview, the two confirmations and sharing. The wrong take remains distinct from the pending review in the other profile. The evidence chapter shows the missed query followed by the local correction.

At 12:45 UTC the corrected local app used the same prepared evidence and real search models with simulated services. Through Search your own library on touch, the original dolphin query returned “I like its tail” first. Tapping the answer set the player to 7.25 seconds, showed the matching subtitle and moved the marker into the 3.25–11.25 s selection. Applause still returned no result. Binocular eyesight returned two relevant lines. The correction has no hosted test.

## New account without prepared captions

At 12:52–12:54 UTC, local clean input `C4C2FFB4`, ordinary account service, Chrome touch at 1024 × 768. Server startup without a managed planner failed before accepting requests. A local test relay then simulated a provider outage. No paid or external processing. The first browser file picker automation timed out and its disposable profile was abandoned. The repeat went through Create account and Add my videos with the labelled MP4 input.

1. Three cleared originals, room-03, seat-02 and room-02, uploaded in one batch. Renamed all three. Each reported success. All three remained owner-only. There were no prepared subtitle tracks.
2. Enabled spoken English, sound and sampled frames. Kept captions off. Independently opted into private discovery. While word indexing continued the overlap detector found an existing eight-second pair.
3. Opted into planning for a new search. The failed relay returned HTTP 503. The interface said the agent was unavailable and that no comparison ran. The checkbox cleared and the submit button became disabled. The separately discovered pair remained available.
4. Whisper found the dolphin discussion at 10.67 seconds, then “I like its tail” at 6.64 seconds. Selecting the latter moved the marker and framed 2.64–10.64 s. Binocular eyesight found two approximate transcriptions. CLIP returned two relevant table scenes. The absent applause prompt returned no result.
5. “People chuckling together” missed the quiet laughter without captions. The local sound model supplied no strong laugh tags in those three clips. Kept the evidence thresholds. “What part of the animal did they like?” also missed the specific tail line on the generated transcripts. The prepared captions performed better. These are open development observations.
6. Turned off word search and requested erasure. After reloading, its search field and results were gone. The originals, independent match and selected position remained. The reload capture caught the video before the frame painted. Closed the temporary account service and verified its disposable directory was removed.

## Film review after disconnection

30 December UTC. Chrome touch emulation at 390 × 844 and a second 1280 × 820 profile with a keyboard. Test setup supplied a pair of approved synthetic color clips. The two people used the ordinary sign-in, film request, review, decision and save screens. Box was simulated. These captures demonstrate interrupted review rather than the quality of footage or timing accuracy.

- Jo asked for both views. During Alex’s six-second review I disconnected the phone. The old display left a blank player, two conflicting notices and an instruction to close and reopen that survived a successful replay.
- On the revised screen the source vanished, a single recovery action appeared and the send button stayed disabled. I held the next permission request open. No video source appeared and neither playback nor sending was enabled. After 12 seconds the preview stopped again. This loading deadline cannot extend the two-second playback lease.
- I retried, watched all six seconds, sent the reviewed film to Jo and finished watching it independently in the other profile. Jo saved one copy. The simulator counted exactly one write. The old warning did not return.
- The separate automated test inserts a labelled caption into the first authorized response. It must disappear immediately on disconnection and stay absent while retrying. A failed status read during a separate offer must still allow the other person to see a decline.

The private captures are named `permission-watch`, `permission-stopped`, `permission-pending`, `permission-expired`, `permission-rewatched`, `permission-delivered` and `permission-saved`.

## Questions and slow entry

30 December 2026. Chrome, desktop 1440 × 920 and emulated touch 390 × 844 with reduced motion. Linux x86-64 ran in Docker without networking. A loopback bridge connected the browsers. Two CPUs, 1,600 MiB. Models and media were real. Box, Pinecone and the mandatory planner were simulated. Timings include the test bridge.

1. Before repair, “people chuckling together” returned no results. On package `1820a56a` the same question suggested three captioned laughs. “People applauding together” returned none. The photograph and speech searches let the visitor select an instant, including “I like its tail” at 7.25 s. The second-camera action still required consent.
2. Selecting the laugh at 14.85 s and allowing the test planner matched 10.85–18.85 s with 8.85–16.85 s. The explanation showed 12 cues and a two-second offset. Replay returned to the chosen moment with a single unmuted track. Maximum sampled difference after subtracting the offset was 29 ms on browser clocks. These samples do not measure displayed frames or audible echo.
3. Under heavy load the previous opening screen stalled for minutes on disk and advised checking diagnostics on a server error. A separate 320 MiB memory-backed volume failed the recording intake guard, which requires 512 MiB free. No safeguard was disabled. A fresh disk-backed container opened both visits. This does not settle the earlier live tunnel interruption.
4. With an unanswered request and a controlled browser clock the revised screen explained the delay after 8 seconds, stopped waiting at 45 seconds and sent no retry over another minute. Enter issued one new request. A forced HTTP 500 displayed a plain-language next step. After tightening spacing, the action fit at 320 × 700 with 200% text and no horizontal scrolling. Both Chrome layouts passed the focused test.
5. On `a9415046` first searches took 3,459 ms on desktop and 3,345 ms on touch. A follow-up about binocular eyesight took 75 ms. Parallel questions about the table and dolphin took 167 and 370 ms. Enter selected 7.25 s on desktop. Tapping a visual suggestion selected 0 s on touch. Desktop reset passed through the cleanup notice and opened a fresh visit. The other visit found three laughs in 97 ms. The memory peak reached the container limit including cache, with 430 limit events and no out-of-memory kill. Do not infer capacity from two visits.

Private captures include `linux-word-sound`, `query-final-*`, `slow-start-*`, `warm-eyesight`, `warm-meeting` and `warm-after-reset`. The earlier cold build and the later warm worker build have separate evidence.

## Environment

Tested on Windows 11 Pro build 26300, `main` at `4c19b08` plus Phase 5 changes. Node 24.11.1, npm 11.6.2, FFmpeg and ffprobe 8.0, Playwright 1.66.1. The staged services used three separate local listeners and databases, two isolated owner profiles and disposable test data. No production accounts or live storage were used.

| Staged browser | Laptop | Simulated touch | Additional checks |
| --- | --- | --- | --- |
| Chrome 159.0.8154.113 | 1280 × 800 | 390 × 844 | Native Chrome with Narrator and 200% zoom, independent recordings at 1366 × 768 |
| Edge 159.0.4402.78 | 1280 × 800 | 390 × 844 | Same Playwright controls, faults and layout checks as Chrome |

Both browser projects also exercised 320 × 640, 640 × 400 and 844 × 390 CSS pixels, reduced motion and forced colors. The generated 12 s H.264/AAC pair has a landscape front view (160 × 120, 25 fps) and a side view rotated 90° by display metadata (120 × 160 on screen).

## Staged path and observations

1. Sign in separately, agree to sound comparison in each profile and upload labelled recordings. Add a private front caption at 3.5–7.5 s. Select 3–11 s with a chosen moment of 7 s. Request another view. Only Jo can inspect the waiting proposal.
2. Trim Jo’s view to 4–10 s. Play the preview with sound, complete both confirmations and share six seconds. Refresh Alex’s status and use **Show both sides**. Alex · Front and Jo · Side open paused at shared time 3 s. The review tests also covered a lost approval reply, decline, wrong moment, fractional frame rates, edits and sign-out.
3. Mute, select Jo and toggle captions. The front caption remains available in this angle. Open **How we found this**, check the two markers, recording labels, timing explanation and separate confirmation. Escape returns focus to the evidence button. Return to Both and unmute. Play, pause, seek with Home and Right, then play and change angles. The two views retain one clock. At the exclusive end the button changes to Replay and retains focus.
4. Reopen a previously approved pair with Alex at exactly 10 s. Playback opens at shared 0 s. Tap or activate the controls, rotate to landscape while playing, return to Both, seek to the end, replay and return to the original. Time advanced through rotation and the original retained its mute setting. The opener regained focus.
5. Revoke during active playback and after buffering the cut. Repeat with suspended-page events, a missing renewal and a browser offline transition. Jo’s source clears and Alex’s original remains available. See [timing and permission results](results.md#t119-synchronized-playback) for actual samples, elapsed times and simulated fault boundaries.

## Layout, keyboard and hearing checks

- The desktop views share one row. At narrow widths they stack or switch by name. The landscape and rotated portrait pictures use contain sizing. Captions have a separate line. The common position stayed at 3 s through paused resizes. No horizontal overflow appeared in the player or evidence panel. At 200% browser zoom the controls remained reachable by vertical scrolling. Zoom was restored to 100%.
- The near-black surround, light text, 44 px player controls, high-contrast focus outline, names, underlines and pressed states preserve the project design. The seek control remained visible with forced colors. Reduced motion required no animation to follow playback. The existing amber token `#FFBD72` remains in use pending a cleared opening frame for color sampling.
- In native Chrome, opening from 11.041 s selected the start. With Jo alone visible, keyboard seeking advanced the shared position from 2,124 to 2,224 ms. Windows Narrator announced “Both sides dialog”, “Shared time” and “2.2 seconds of 6.0 seconds. Paused.” This was a keyboard check. The workstation reported no touch input.
- The generated marker tones sounded once with Jo alone visible. No echo was audible. Only Alex supplied sound. Both tracks were muted when mute was selected. The last visible test frame stayed blue at displayed 6.0 s. Returning to the original showed 9.999 s.
- Earlier checks exposed Escape closing both dialogs and focus disappearing at playback end. The inner dialog now handles Escape independently and the same transport button becomes Replay. Both regressions passed on repeat. At 320 px width the initial evidence spacing left part of Close below the fold. Reduced padding and paragraph gaps preserve the text size. The browser test checks the entire focused button is visible.

## 2026-12-29 regression check

On Windows, both Chrome projects repeated the owner and playback cases including T109. Reopening the pair, switching during playback and returning to Alex passed on desktop and the emulated touch viewport. The desktop T213 save dialog timed out once and passed on a focused rerun. See the [test record](results.md#9-phases-1-through-7-local-verification). The earlier clock samples and Narrator observations above are still the measured baseline.

## Phone playback report and regression test

On 2026-12-29 the supplied handset recording showed the approved pair opening around 2.9 s. The playhead moved from 4.0 s to about 4.7 s with short bursts of sound, repeated alignment and a return to Inbox by 7.1 s. The recording alone cannot establish the exact decoder timing.

The room and portrait clips reproduced the close in a disposable workspace when the second decoder started 180 ms late on every Play. Both attempts to seek restarted the delay. The revised player avoids redundant seeks and temporarily adjusts the muted angle on confirmed small clock differences. With the second decoder delayed 180 ms, then the audible decoder delayed 210 ms in a separate test, both runs reached the approved end without a repair seek. Offline, expiry, revocation and the two-repair limit remain enforced.

All eight T109 Chrome checks passed across laptop and touch emulation. In a separate Windows WebKit test, the native media request omitted the sign-in cookie and the server correctly returned 401. A standalone player with local test clips and simulated grants reached the end with either decoder delayed 180 ms. Neither test verifies the repaired build on a physical handset. Reopen the same approved pair, play to the end, replay and switch angles on the phone before closing T118.

## December 30 UI review

The [live repeat](release-audit.md#repeat-with-cold-playback-and-reset) used Chrome on Windows over a private tunnel. The following checks used local production assets, simulated external services and real cleared media. The private report groups the paired captures under **Start to finish** and the account return under **Personal library**.

| View | Expected | Observed |
| --- | --- | --- |
| Desktop 1440 × 920 with keyboard and touch emulation at 390 × 844 with reduced motion | Enter through the front page, create a request distinct from the prepared one and control exactly who gets which seconds | Each profile entered independently without a referring URL, selected 11 s in the drawing and asked about the laugh. Jo received the new request and a separate prepared review. Trimming, full preview and approval released 10–16 s. Both views played with one enabled soundtrack. Approximate deviations from the expected clock difference were 30 ms on desktop and 29 ms on the phone layout. Withdrawal removed the play action. |
| 320 px personal workspace | A new owner sees no prepared recordings. A saved miss can succeed after leaving. | Started with an empty account. In a new profile saved an 11 s wish and closed the tab. Uploaded the second recording after returning and closed again. The front door then led to a playable discovery. Viewed the complete eight seconds, replayed, focused the second camera, returned to both and removed the wish. Removal persisted across reload. |
| Narrow view and 200% text | Identity and confirmation actions remain readable | Repaired the split wordmark and space between wrapped confirmation controls. Rechecked at 320 px. |
| Service interruption | Old access must end on time. A fresh action may recover if the grant remains valid. | A withheld renewal removed the videos in 1,388 ms from withholding. An explicit denial led to one start and no automatic retry. On reset the pending cleanup allowed re-entry in about 19 s with only prepared activity. |

The user journeys used visible controls. Clock readings and deliberate network failures were separate diagnostics. Browser audio state cannot establish whether a person heard echo. These checks leave physical playback, native accessibility and the cause of the later live interruption open.

## Five accounts and three cameras

December 30, local Windows Chrome. One operator used five independent profiles, a local instance of the built app, real matching and media, and a simulated planner. In the earlier practice session closing a temporary page destroyed its browser context. For this pass the profiles survived closing individual tabs. The disposable store was removed after the checks.

1. Lane created an event on desktop at 1280 × 820, marked 10 seconds using the keyboard, searched seconds 6–14 and closed the tab. Three members attached different recordings. Each received a private proposal. The host's question stayed private. Will declined the board view because the relevant reaction was out of frame.
2. On the 390 px touch layout Nina previewed 9.20–15.20 seconds and chose only Lane. On the 768 px layout Remy previewed 8.52–13.68 seconds after inward rounding and chose Lane and Nina. Lane could watch all three views, Nina could watch her own and Remy's, and Remy saw only the outgoing share. Neither Will nor the new member at 320 px saw the shared moment.
3. The host opened all angles, replayed, focused each guest, restored the grid and replayed in a 390 × 844 window. Four desktop samples in milliseconds appear below. One sound track was enabled. These checks measure software clocks.

| Lane | Nina | Remy | Largest departure from expected separation |
| ---: | ---: | ---: | ---: |
| 7950 | 779 | 469 | 19 ms |
| 8402 | 1224 | 914 | 12 ms |
| 9000 | 1832 | 1522 | 22 ms |
| 10629 | 3454 | 3144 | 15 ms |

Expected separations from Lane were 7,190 and 7,500 ms. The last clocks read 12,659 / 5,469 / 5,159 ms. Remy withdrew while Lane and Nina were playing. From immediately before confirmation the response arrived at 39 ms and both players released the views by 808 and 809 ms. The previous angle count remained briefly before refresh. Lane then reopened the remaining pair. After reload the pair played to 13,189 / 5,999 ms. Nina withdrew the last clip. Lane reloaded and saw the saved search watching for recordings, with no play action.

The source was [AMI ES2011a](https://groups.inf.ed.ac.uk/ami/download/) from the University of Edinburgh, Idiap and TNO, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The three approved pictures came from Corner, Closeup4 and Closeup1. Array1-01, Array2-01 and Array2-02 provide different audio channels, two from the same array. Closeup3 used the same audio as Closeup1 for the declined proposal. The two additional local excerpts cover seconds 257–277, transcoded to AVC and AAC with 10 dB gain. Verified both private manifests against their camera, audio and output files. No new clips were released, sent to providers or used for blind scoring. The physical phone check remains separate.

## Interrupted video

At 390 × 844, withholding video while approving renewals previously left a largely blank panel with camera controls after 13.77 seconds and 14 permission successes. On the revised build the browser showed a compact alignment message and a way back. After 12 uninterrupted seconds of waiting the player closed and explained that the videos took too long to load. Reopening played the cut to its end.

On replay a successful renewal was deliberately delayed 1.5 seconds. The previous permission expired while the response was outstanding, 991 ms after the latest command started. The player closed with an access message. Another manual open reached the end. The [local diagnostic](operations.md#diagnose-a-playback-interruption) distinguished these failures. Neither experiment identifies the earlier live tunnel interruption.

## Creator feedback and second edit

One creator watched the original silent opening. The response identified the payoff and both names but did not assign each camera, expressed doubt about who approved access and did not establish whether the reaction was recorded. The private text file remains outside the repository. This is a design observation. The creator retired the audience test.

The second edit names the camera roles explicitly. Alex filmed the drawing. Jo filmed the reaction and alone approved six seconds for Alex. The sound match and the role of AI are explained separately. Preserved the original and reviewed five frames spanning all five opening scenes, including the captioned replay. Both cuts are private.

- FFprobe measured 2,250 video frames in the 90 s walkthrough and 750 in the silent 30 s excerpt, both 1080p at 25 fps. The walkthrough’s audio stream matched the first edit byte for byte. The excerpt has no audio stream.
- Played the new excerpt in offline Chrome at 390 × 844. Questions stayed hidden during playback. After 30 seconds, focus moved to the heading. Four answers were available. A blank download recorded four skipped fields. Removed that test download. Reloading cleared the form.

## Physical iPhone playback on December 30

One iPhone in portrait, Safari, unknown OS and browser versions. The owner supplied two screen recordings. Their encoded 576 × 1246 frame size is independent of the CSS viewport. The test used the real BothSides, usePlayback, Playback, captions and controls with two cleared landscape clips. The harness served the room recording and a silent six-second excerpt of the second camera. It used a temporary, single-phone Tailscale connection, simulated grants, a random UUID compatibility shim on the private HTTP origin and local numeric timing diagnostics. No account server, new search or provider request. The full hosted flow remains untested on hardware.

1. The first 5.4 s recording showed the two-angle player quitting near 1.3 s. The page displayed the synchronization error. A repeat found Jo’s camera at 190 ms while the room clock had yet to advance. The gap grew to 237 ms before the first correction. The side clock then stayed near 397 ms through two speed changes and the run stopped.
2. The regression initially failed because both decoders started immediately. The browser now holds the muted camera at the aligned frame until the sound clock advances, with a 350 ms fallback for coarse clocks. An interrupted start cannot play the second camera after a pause, expiry or denial. The two-second access limit and drift thresholds are unchanged. The isolated Chrome check also exercised Replay, Jo, Both, rotation and the timed refusal.
3. Two regular iPhone runs near the end of the cut recorded 82 and 84 samples respectively. Median absolute offsets were 80 and 1 ms, with maxima of 81 and 71 ms. Neither needed a playback speed change. These are player measurements from a development pair. They do not establish independent capture alignment. The second recording showed the laugh, changing captions, 6.0 s, End of shared clip and Replay.
4. In the same 15.8 s recording, Test access ending opened a three-second grant. The server refused renewal 3.188 s after opening. The two images went black at frame 419 (zero-based, 30 fps). Only the paused original remained at frame 420. Audio fell below −45 dB at 14.107 s and stayed there through the recording. The roughly 0.1 s difference includes the phone recording pipeline. No exact server-to-device latency is inferred from separate clocks.
5. Stopped both listeners and verified neither port was listening. Removed the temporary QR page. The private worksheet preserves the observations separately. Raw recordings and phone identifiers remain outside Git. T118 still needs a real second person or owner session, a physical laptop, a portrait pair, lock and wake, offline, accessibility checks and the other unobserved steps below. Phone replay and rotation were not confirmed in the recording.

## Remaining hardware pass

December 30 at 19:42 UTC. Windows reported no connected portable device or phone interface and no Android bridge command. No screen reader was running. The local account and sample ports were idle. The local account launcher listens on loopback and verifies the planner before starting. A phone cannot use this computer’s loopback link directly. No network exposure or new live session was started.

Both files in the private first-look archive matched the standalone files. FFprobe found a silent 30 s H.264 video, 1920 × 1080 at 25 fps. Compared all 750 frames with the start of the private 90 s walkthrough. The two encodes have different decoded hashes. Framewise structural similarity averaged 0.997857 with a minimum of 0.994964. This checks that the silent edit closely follows the walkthrough.

Record observations in the private [phone worksheet](recording-guide.md#5-next-actions). Duplicate rows when testing more than one orientation, browser or pass.

Use an authorized physical handset and a separate owner session. Record the OS, browser versions, CSS viewport, recording orientation and device orientation. Repeat steps 1–5 with a handheld portrait recording and an independent recording of the same moment. Try real rotation, locking and waking, actual connectivity loss, muted playback, reduced motion, the phone screen reader and keyboard navigation where available. Record both clocks at entry, play, seek, switch and end, plus elapsed removal times. Check for echo, crop, stale playback and obscured controls. Repeat any repaired case before closing T118. Keep device identifiers, credentials, recordings and private URLs out of the ledger.
