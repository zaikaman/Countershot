<p align="center">
  <img src="web/src/mark.svg" width="68" alt="">
</p>

<h1 align="center">Countershot</h1>

<p align="center"><strong>Find the other camera, even if its video arrives tomorrow.</strong></p>

<p align="center">
  <a href="https://countershot.fly.dev/signup"><strong>Get a personal Sprite</strong></a> ·
  <a href="https://countershot-demo-2qpm.sprites.app/"><strong>Try the public demo</strong></a> ·
  <a href="https://x.com/ThinhDinh1706/status/2138995664747213071">Watch the demo</a> ·
  <a href="#hosted-evidence">See the results</a>
</p>

You filmed the couple. Someone behind you filmed the room. **Countershot is a personal video agent that finds the moment those cameras share.** Your private Fly Sprite checks new recordings and saved searches while you're away. Come back to both angles in sync, with one soundtrack.

In a [hosted recovery test](#hosted-evidence), two owners signed out after their uploads. Both initial checks failed. Their Sprites woke on schedule, finished the searches and each found the right camera **within 10 ms of the reference offset**.

[![Countershot Home shows Avery’s private Fly Sprite, eight verified comparisons and the two meeting cameras it matched.](docs/readme/sprite-home.jpg)](https://countershot.fly.dev/signup)

*Eight verified comparisons. One matching pair.* [How the account server verifies the Sprite’s work](#how-a-personal-sprite-works)

## Two ways to try Countershot

| Start here | What you'll see | What you need |
| --- | --- | --- |
| **[My own Sprite](#try-a-personal-sprite)** | Add two meeting videos. Leave the page. Come back to a private match and inspect the work your Sprite completed. | A registered account and available trial capacity. The clips are included. |
| **[Public Sprite](#try-it-without-signing-up)** | Find the other side of a balloon pop, see what the agent found on its own, then give a saved wedding search a wrong recording and a right one. Approve a clip and take it back. | One browser. No signup, uploads or API keys. |

Built for [Fly.io Hack-mas](https://fly.io/hackmas/). The [public agent](infra/demo-agent.mjs) uses **Sprites connectors for Box, Pinecone and AI planning**. The account service uses separate Sprites for [personal discovery](scripts/personal-sprite.ts), [planning](infra/production-planner.mjs) and [Deepgram](scripts/speech-adapter.ts). [WorkOS](server/integrations/workos.ts) handles passwordless sign-in and receives redacted audit events directly from the account service.

[Architecture](#architecture-and-recovery) · [Partner integrations](#fly-sprites-and-the-hack-mas-partners) · [Matching algorithm](#how-two-recordings-agree-on-a-moment) · [Features](#inside-the-account-workspace) · [Local setup](#run-countershot-locally) · [Tests](#reproduce-the-result) · [Credits](#footage-and-license)

## Try a personal Sprite

1. [Create an account](https://countershot.fly.dev/signup) and choose **Set up my Sprite**. Returning members can go to **Account → Personal Sprite**. Creating an account alone allocates nothing.
2. Review which sound patterns your Sprite can compare and when access ends. If you agree, check the permission box and choose **Activate my Sprite**. Wait for **Your Sprite is ready**.
3. Choose **Try two sample videos**. Countershot adds two 20-second recordings of the same meeting to your private Library. Once both finish uploading, you can close the tab. You can delete the recordings later.
4. Open **Discoveries → Matching moments**. Look for **The drawing** and **Across the table**. Choose **Show both sides**. The cameras started two seconds apart. Watch the person at the whiteboard from both seats.
5. Open **Account → Personal Sprite → Refresh status** to see **Verified comparisons**, **Last checked** and **Access ends**. The repository build also shows the count and time under **Home → Your Countershot agent**, above your latest match. If your hosted version lacks that panel, use Account.

| Give permission | See the result | Manage your agent |
| :---: | :---: | :---: |
| ![Setup explains sound comparison and access expiry. The permission checkbox starts empty.](docs/readme/sprite-setup.jpg) | ![Home reports eight comparisons and shows the discovered meeting pair.](docs/readme/sprite-phone.jpg) | ![The Personal Sprite panel shows its check time, expiry, sample videos and pause and remove controls.](docs/readme/sprite-controls.jpg) |

**If setup is unavailable**, use [the public Sprite](https://countershot-demo-2qpm.sprites.app/) or continue with standard account discovery. Personal enrollment depends on a finite supply of unused Sprites and a time-limited trial. The expiry in Account applies to your assignment. You can skip setup and opt in later if capacity remains.

*These screenshots show the repository build in Chrome, including phone emulation. The private worker ran locally with real comparison code. The public sample used local Box, Pinecone and planner substitutes. The [hosted measurements](#hosted-evidence) come from separate runs.*

## How a personal Sprite works

A Sprite belongs to one opted-in owner for the life of the assignment. It has its own disk, credentials, schedule and record of completed work. **Your original videos stay with the account service.** The comparison worker receives short lists of sound landmarks and relative times. It has no need for your Box login, filenames, video frames or transcripts.

```mermaid
sequenceDiagram
    participant U as Owner
    participant M as Fly Machine
    participant S as Personal Sprite
    U->>M: Opt in to private discovery
    M->>S: Bind an unused Sprite to this account
    U->>M: Add recordings
    Note over U,S: The browser can close
    S->>M: Scheduled check for this owner
    M->>S: Signed comparison with sound landmarks
    S->>M: Claim this request while it is current
    M-->>S: Confirm permission and recording versions
    S->>S: Compare timings and update the journal
    S-->>M: Return evidence and a signed receipt
    M->>M: Recompute, verify and combine results
    U->>M: Return to Home
    M-->>U: Verified activity and any matching angles
```

### What counts as a verified comparison?

1. **Assign once.** The [coordinator](server/personal-agent/dedicated.ts) checks consent, eligibility, expiry and budget before reserving a preconfigured resource. A setup retry keeps the original assignment. A used disk or signing key cannot be handed to another owner.
2. **Wake for this owner.** New uploads can queue work immediately. A [Fly automation](infra/personal-sprites.mjs) also wakes the [worker](scripts/personal-sprite.ts) every 15 minutes. A signed tick identifies the assignment. A repeated tick in the same quarter-hour cannot advance the job twice.
3. **Send one comparison.** The [library scanner](server/solo.ts) prepares a bounded [page of landmarks](server/personal-agent/protocol.ts) for the selected sound and one candidate. The coordinator substitutes a fresh alias and attaches a sequence number and expiry. The Sprite must claim the live request before it can compare.
4. **Keep a receipt.** The [worker](server/personal-agent/dedicated-worker.ts) compares the landmarks. Its journal stores the assignment, state, sequence, count, time and latest receipt. It discards the sound patterns after the request.
5. **Verify before counting.** The Machine checks the signed reply, recomputes the comparison and checks that the assignment and library are still current. Only an agreeing result increments the verified count. The [matcher](server/personal-match.ts) combines the evidence and checks for duplicate footage before a pair appears.

**A comparison can be valid even when there is no match.** In the [two-account hosted test](#hosted-evidence), a wrong camera produced eight verified comparisons and zero discoveries. That distinction lets you tell a working agent with no answer from one that couldn't run.

### What happens when you pause?

| Control | Effect |
| --- | --- |
| **Pause Sprite** | Stops automatic discovery for this assignment. The agent keeps its identity and prior count. |
| **Resume my Sprite** | Requires fresh permission. Resumes the same agent with a new assignment revision, so old work can't publish. |
| **Remove Sprite → Confirm removal** | Ends the assignment. Removal is final for this trial. Use pause if you intend to come back. |
| **Use standard discovery** | After removal or expiry, explicitly allow the account service to resume automatic checks without a Sprite. A worker failure never selects this option for you. |
| **Discoveries → Turn off private discovery** | Clears discovery patterns, results and wishes while keeping original recordings in Library. |

The [setup controls](web/src/Account.tsx), [Home activity](web/src/Home.tsx) and [sample importer](web/src/SampleVideos.tsx) all use the account's current state. A pending invitation takes priority over setup. Neither opening an invite nor signing in grants another viewer access.

## Try it without signing up

**You filmed the balloon pop. Who filmed the room?** Open [the public Sprite](https://countershot-demo-2qpm.sprites.app/) and choose **Try Countershot**. The landing page and preview don't reserve a visit. Starting the sample creates an isolated workspace with six recordings for Alex and a wedding wish already waiting. You control both Alex and Jo, fictional camera owners in a single visit.

1. Choose **Play the countdown**. **Show me how** opens an optional tour. Alex filmed the parents. Listen for the pop at the red mark, **6.3 seconds**. You can move the mark, return to the pop or change the question.
2. **Search my library.** Read the planning permission and check the box if you agree. Open **How the search worked** to see the evidence before you see the other camera.
3. **Show both sides.** Watch the people on the right. Select **The family** to fill the player with that angle, then **Both**. The diamond returns you to the chosen instant. Let the replay finish and choose **Meet Alex’s agent**.
4. Open **Home** to see what happened without your search. The shared agent checks a prepared interval earlier in the countdown. Its comparison count and discovery time come from that visit. Choose **Show both sides** to hear who started counting early, or **Open the wedding wish** to give the agent a new camera. **Take a tour** explains both choices.

![Alex’s Home shows the shared agent, a waiting wedding wish and both sides of the early countdown.](docs/demo/after-home-1440.jpg)

The shared demo never assigns you a private Sprite. **[Get my own Sprite](https://countershot.fly.dev/signup)** opens account signup. Activation requires separate consent and an available time-limited trial. [Compare the demo before and after the refresh](docs/demo/README.md).

[![Two synchronized videos in Countershot. The parents throw their hands up on the left while the room jumps on the right. Both play on one timeline with captions.](docs/readme/both-sides.jpg)](https://countershot-demo-2qpm.sprites.app/)

*One pop, two cameras, one soundtrack.* Countershot found [14 matching sound landmarks](#how-two-recordings-agree-on-a-moment) and estimated a 350 ms shift, **8 ms** from the measured offset of the pop.

![The big reveal in Alex’s workspace. A red mark sits under the parents’ recording and the prompt asks who jumped at the pop.](docs/readme/countdown.jpg)

**Try to make it fail.** Choose **Try a harder recording** after playback. Allow planning and search the first eight seconds of **After the pop**. Several timings can fit. The library’s midpoint selection has too little distinct sound. Neither result unlocks a second angle. Return to the reveal or open the wedding wish. The [media test](tests/integration/demo-service.test.ts) also checks that a second ID for the same file cannot count as another camera.

The hosted demo has five spaces and each visit lasts an hour. Return in the same browser profile before the displayed expiry. If all spaces are busy, use the retry time, choose **Watch example** on the homepage for a short preview, or [run locally](#run-countershot-locally). When you're finished, choose **Reset sample → End visit** to release the space. Choosing **Reset sample** again starts a fresh visit and runs its preparation steps.

## The wedding test

> How did he react when he turned around?

Alex's camera is behind the groom. Jo's is in the garden, looking straight at him. At the start of this exercise, **the recording that can answer Alex's question hasn't arrived**. The wish is prepared. You decide what arrives and whether Alex ever gets to see it.

| What to do | What to look for |
| --- | --- |
| Open **Wishes → The first look** or follow **Open the wedding wish** on Alex’s Home. | Alex marked 5.2 s. The saved search shows when it will check again. |
| Choose **Add recordings as Jo** or **Switch to Jo**. Try **Before the countdown → Add to Box** first. | Several timings fit. The wish stays open. Alex gets no clip. |
| Add **Garden camera** to Box. Once it's queued, close the tab. | The worker can finish without the browser. Reopen the [public Sprite](https://countershot-demo-2qpm.sprites.app/) in the same profile to resume the visit. |
| As Jo, open **How the search is going**. Close the history, then choose **Open inbox → Inspect privately** under **The first look**. | Compare the two checks. Only Jo can inspect the proposal. |
| Trim around the mark, choose **Preview cut**, then **Play preview with sound**. | Watch to the end. Confirm that you've reviewed it and can see the requested view. Share the displayed cut with Alex, or decline. |
| **Switch to Alex** and open **Wishes → Show both sides**. | Watch the turn from both cameras. Only the approved overlap plays. |
| After the replay choose **Manage access as Jo → Revoke access**. Return to Alex. | History remains. The playback button is gone. |

<p align="center">
  <img src="docs/readme/search-activity.jpg" width="560" alt="Jo’s search activity. Before the countdown has several possible timings. Garden camera goes to private review.">
</p>

Jo can answer a question without handing over a camera roll. In this run, the original proposal was eight seconds long. Jo shortened it, watched the verified render and shared **5.96 seconds**.

![Jo reviews the exact wedding cut and its audio, recipient and playback expiry before choosing whether to share.](docs/readme/private-review.jpg)

| Alex receives the cut | Both cameras at the turn | Jo withdraws access |
| :---: | :---: | :---: |
| ![Alex’s wish reports a 5.96-second share with a Show both sides button.](docs/readme/shared-wish.jpg) | ![Alex’s and Jo’s cameras stacked above one playhead on a phone layout.](docs/readme/wedding.jpg) | ![Alex can still open the history but the view is unavailable.](docs/readme/withdrawn.jpg) |

## Three ways to find a moment

The hardest part of finding a reaction is often **waiting for a video you don't know exists**. At a wedding, you might know exactly when someone turned around. You probably don't know which guest recorded it, when they'll upload it or what else is on their phone.

Countershot remembers the moment and the permissions around it. There are three ways to start.

| Starting point | What the agent does | Who sees the result |
| --- | --- | --- |
| **I know the instant.** Mark a frame and select the surrounding seconds. | Plans where to listen first and checks the allowed recordings. **Keep looking** saves an unresolved search as a wish. | You can immediately replay your own angles. A friend's footage goes to its owner for review. |
| **I remember a detail.** Search for words, a sound or a scene. | Suggests a timestamp with a reason. Choose an occurrence to move the mark into the original recording. | The search and its drafts are private to the owner. A camera search is a separate action. |
| **Surprise me.** Enable private discovery or join an event with comparison consent. | Looks for overlapping recordings as the collection changes, including when nobody has written a wish. | Private discoveries stay in your workspace. Event contributors review their own excerpts before anyone else sees them. |

A wish carries the selected recording version, time interval, mark, question and deadline. Its history distinguishes a new arrival from a manual or scheduled check. You can check now, cancel or let it expire. A failed provider call leaves the search interrupted or paused. A genuine miss can keep waiting.

### What the AI decides

Countershot derives a coarse time preference from the question and measures how much the sound varies inside the permitted interval. For example, a question about what happened *before* the pop might produce this [planner input](server/agent/planner.ts).

```json
{
  "intent": "before",
  "variation": { "whole": "medium", "lead": "high", "follow": "low" }
}
```

The model chooses one available action, **whole**, **lead** or **follow**. Each candidate window includes the selected instant. The model receives these categories only. The video, raw sound, question text, names and transcripts stay out of that request.

The [planner](server/agent/selection.ts) validates the choice against the authorized windows. The [matcher](server/agent/candidates.ts) decides whether the evidence supports an alignment. The **owner** decides whether the picture answers the question. That's why Jo can choose **Wrong moment** or **Subject absent** even after a strong sound match.

## Fly Sprites and the Hack-mas partners

| Integration | Where it runs | What it makes possible |
| --- | --- | --- |
| [Fly Sprites](infra/demo-agent.mjs) | One [private worker](scripts/personal-sprite.ts) per enrolled owner, a separate public visitor Sprite, and private planning and speech services | A saved search can continue after the tab closes. Each service has its own permissions. |
| [Box](server/demo/inputs.ts) | Native Sprites connector for visitor arrivals. Separate owner OAuth in accounts. | A new video can answer an old question. The owner can also authorize a permanent copy separately. |
| [Pinecone](server/integrations/pinecone.ts) | Custom Sprites connector restricted to the visitor sound index | Retrieves plausible sound windows and helps detect when an important candidate was left out. |
| [AI planning](infra/production-planner.mjs) | Custom Sprites connectors for the visitor and account planners | CheapKeyAI receives the bounded timing and variation request. The configured model ID is `claude-haiku-5-5`. |
| [Deepgram](scripts/speech-adapter.ts) | Native connector on a private, account-only Sprite | A spoken phrase becomes a precise starting point for another camera search. |
| [WorkOS](server/integrations/workos.ts) | Direct server calls from the account Machine | Passwordless return through AuthKit and delivery of redacted approval and withdrawal events to Audit Logs. |

### Fly.io · The public Sprite and its connectors

The [visitor process](infra/demo-agent.mjs) serves the populated workspace and opens a private worker socket. A [scheduled wake](infra/demo-schedule.mjs) can reach that worker without exposing a public endpoint that accepts visitor or recording IDs. The [queue](server/demo/queue.ts) records arrivals, and [checks](server/demo/checks.ts) turn the resulting work into a history Jo can inspect.

At startup the Sprite reads its connector inventory from `http://sprite.internal/v1/gateway/list`. The [gateway checks](server/demo/gateway.ts) validate the expected providers, hosts, authentication methods and access policies. An unexpected connection, a broader grant or a changed binding can stop the operation. Fly's gateway supplies the upstream credentials for these calls.

The [planning ledger](server/agent/budget.ts) reserves capacity before dispatch. A lost usage receipt blocks further calls until the uncertainty is resolved. Resetting a visit doesn't reset the budget. A new hosted search that needs planning stops if the planner is unavailable.

### Box · A file arriving is an event

- **In Try Countershot**, only Jo can add the two [authorized inputs](fixtures/party/manifest.json). The agent verifies the file against its expected identity and contents before checking the wish. Each visit has a dedicated folder. [Cleanup](infra/demo-cleaner.mjs) uses separate authority.
- **In an account**, connect your own Box, select owned folders or all owned videos, and exclude individual files or subfolders. New owned files under that selection can enter the private library. The [catalog](server/integrations/owner-box-catalog.ts) and [import history](web/src/BoxHistory.tsx) explain skipped files, local removals and access problems. An incomplete inventory can pause dependent searches.
- **To keep a copy**, review the exact event clip or request a two-angle film. A combined copy requires the other owner's approval. The [export client](server/integrations/owner-export.ts) uses a separate grant, checks the private **Countershot exports** destination and verifies the bytes. If the upload response is lost, **Check Box now** looks for the copy without sending it again. [Export recognition](server/owner-box.ts) keeps a saved film from becoming a new discovery.

[Box OAuth grants](server/integrations/owner-box-auth.ts) can be account-wide. Countershot enforces folder selection in the application and requests revocation of export credentials after the transfer.

### Pinecone · Check the runner-up

The wedding search turns overlapping eight-second audio windows, normally four seconds apart, into [sparse and dense vectors](server/media/projection.ts). The sparse representation captures distinctive landmark pairs. The dense representation counts them in 128 bins by frequency band and time gap. Pinecone combines both rankings using reciprocal rank fusion inside the current index namespace.

The [first query](server/agent/retrieve.ts) asks for 20 windows. The [search worker](server/agent/search.ts) prioritizes retrieved recordings and compares the eligible evidence. If the leading result or a credible rival is missing from retrieval, it expands to 80 windows. If a required contender is still absent, it **withholds the proposal**. This gives the second-best explanation a chance to disprove the first.

Jo can inspect how many recordings were compared for a completed check. Alex doesn't get Jo's inventory or vector IDs. The opening family reveal uses the private library matcher. **Add Garden camera to exercise Pinecone.**

### Deepgram · Start with a sentence

In an account with speech enabled, open **Discoveries → Search spoken words by language**. Pick a recording and choose Spanish, French, German or English. Changing the selection sends nothing. **Send audio to Deepgram** is the explicit opt-in for that recording.

1. The [account service](server/integrations/deepgram.ts) verifies ownership and the current recording version and reserves processing time.
2. The [speech transport](server/integrations/speech-transport.ts) sends stripped 16 kHz mono PCM through a signed, expiring request to the private Sprite. Its [adapter](scripts/speech-adapter.ts) checks the request and the native Deepgram binding before calling Nova-3 with [`mip_opt_out=true`](server/integrations/speech-wire.ts).
3. Search the private, timed draft. Preview a phrase and choose **Use this instant**. The selected occurrence sets the camera mark even if playback has moved on.
4. Start a separate camera search if you want another angle. **Withdraw and erase speech** removes the draft and its index. Authored captions remain yours.

The words locate a moment. **Original sound aligns the cameras.** The selected Sprite route does not retry against a direct provider key on failure. Neither visitor experience calls Deepgram.

### WorkOS · Return as yourself, then decide

[AuthKit and Magic Auth](server/integrations/workos.ts) let a member create a passwordless library or return by email code. Linking an existing password account requires proof of that account. The [account service](server/workspace-accounts.ts) binds the return to the initiating browser, rejects a replay and rotates the session. Accepting an event invitation is still a separate step.

When an owner approves or withdraws an event cut, Countershot records the decision locally. The [audit queue](server/reconciliation.ts) sends WorkOS an action, time, opaque owner and cut identifiers, revision and required routing context. It excludes video, transcript, question, filenames and participant names. The owner can check delivery under **Events → Your sharing history**.

Revocation takes effect even if WorkOS is offline. Retries reuse the same event key and payload. A late failure can't overwrite a successful delivery. [The integration tests](tests/integration/events.test.ts) exercise retries, restart and audience restrictions.

## How two recordings agree on a moment

For the balloon reveal, the first recording's sharp pop lands at **6.244 s** and the second's at **6.586 s**. Subtracting the two gives a reference gap of **342 ms**. Countershot measured **350 ms** using the sound around the mark. That's **8 ms of difference on this pair**.

<p align="center">
  <img src="docs/readme/sound-evidence.jpg" width="560" alt="The search explanation shows 14 sound landmarks aligned with a 0.35 second shift.">
</p>

| Stage | What happens | Implementation |
| --- | --- | --- |
| Decode | FFprobe inspects the streams. FFmpeg extracts mono sound for the permitted search window. | [Probe](server/media/probe.ts) · [Audio](server/media/audio.ts) |
| Fingerprint | A 1,024-sample Fourier transform advances in 10 ms steps at 16 kHz. Pairs of frequency peaks and the gap between them form landmarks. | [Feature extractor](server/media/features.ts) |
| Vote | Matching landmarks vote for a time shift. Countershot groups nearby votes, refines the offset and checks how widely the supporting instants are spread. | [Comparison](server/media/compare.ts) |
| Challenge the winner | Compare the strongest offset with other offsets and other recordings. Weak evidence, a tie or a missing contender can stop the search. | [Decision rules](server/agent/candidates.ts) · [Thresholds](server/media/thresholds.json) |
| Check the picture | The private library matcher rejects duplicate files and compares small frame samples at the proposed alignment to catch copies. | [Personal matcher](server/personal-match.ts) |
| Cut and replay | Keep the mark in the overlap. Verify rendered boundaries and let the owner inspect the result. The player follows one camera's clock and uses one soundtrack. | [Timing](shared/timing.ts) · [Cut verification](server/media/verify-cut.ts) · [Playback](web/src/usePlayback.ts) |

The calibrated rules require at least **four supporting instants**, spanning **1.5 seconds** across at least **two one-second bins**. The chosen instant must fall inside the overlap. When a rival has a positive score, the winner needs at least **twice** its weight. Multiple echoes of one shout can be far less useful than a countdown, a pop and a cheer.

The [reference measurement](specs/002-restore-discovery/evidence.md#family-and-wedding-release) uses 1 ms energy bins in decoded 48 kHz audio. It measures agreement with the pop in the two soundtracks. It doesn't establish a universal frame accuracy or prove that every reaction in the room was caused by the pop.

## Inside the account workspace

[Create a workspace](https://countershot.fly.dev/signup) for your own recordings. **Home** brings back recent videos and matching moments. The optional tour introduces Library, Discoveries, Wishes and Events without submitting a search or granting permission.

With your permission, the personal Sprite checks the library and follows up on saved wishes. Without a Sprite you can still turn on **standard discovery** in Discoveries. See [the controls](#what-happens-when-you-pause) for what changes when you pause, resume or remove a Sprite.

### One private library

Upload several videos at once, see which files failed, filter by title and open a filmstrip to mark a frame. Edit private timed captions from **CC**. Keep an eye on storage, change friend access per recording or delete the source. A silent video can still be watched privately.

![An isolated local account in Discoveries. A meeting recording is marked at ten seconds and a second camera appears under Matching moments.](docs/readme/discoveries.jpg)

*The [AMI meeting pair](fixtures/cleared/manifest.json) in a disposable local account. The [sample importer](web/src/client.ts) checks each file’s hash, skips clips already present and uploads missing ones with no friends selected. You can also [add the second recording later](#reproduce-a-late-arrival-in-your-own-library).*

**Turn on private discovery** to compare current and future recordings. You can use **Adjust timing** to narrow a search around the mark. **Wishes** keeps results and search history. Turning off discovery removes its patterns, results and wishes while leaving the originals in your library.

When the optional search models are installed, **Find a moment with words** lets you choose which evidence to prepare. Each result explains what supported the suggested time.

| What you remember | Evidence Countershot can search |
| --- | --- |
| A line you captioned | Private captions and MiniLM similarity |
| A remark in an uncaptioned English recording | Local Whisper transcription and MiniLM |
| Laughter or another sound | YAMNet sound labels and MiniLM |
| An action or a scene | CLIP on sampled frames |
| A particular spoken phrase in a supported language | An explicitly requested, timed Deepgram draft |

Try a question like *laughter after the announcement*. For a before-or-after search, the [ranking code](server/memory-rank.ts) looks for evidence of the reference phrase as well as the requested moment. Laughter alone is insufficient.

The first four modes run on the installation's server. They can be turned off and erased separately from Deepgram drafts. See [model setup](infra/install-owner-models.py), [search](server/memory.ts) and [the controls](web/src/MemoryFinder.tsx).

### Friends and group playback

- **Partners.** Create a single-use invitation for each friend, valid for seven days. Replace or cancel a pending link. Each person consents to sound comparison. Older one-way connections can be upgraded when both people agree. Disconnecting stops searches and playback for that pair.
- **Library.** Choose who can request clips during upload or later in **Manage access**. A friend can request a matching excerpt from allowed videos. Only you can browse your originals.
- **Inbox.** Ask several friends about one mark. Filter **To review**, **Sent** and **Shared**, or search by friend or question. Each contributor can trim, label, preview, set access, decline or revoke independently.
- **Watch 3 angles.** When two friends reply, open **Sent** and play their approved overlap with your original. Focus on any camera, return to **All angles**, jump to the mark or open a longer approved reply separately.
- **Share moment.** Preview your own excerpt, review the named participants and ask everyone for permission. Each contributor reviews the group request separately. **Watch together** gives everyone the approved angles with independent playback controls. A new reply doesn't silently join the group.
- **Stop group sharing.** End group playback while preserving the underlying private exchanges. Withdrawal or expiry of a required source also ends the group view.

[Request editor](web/src/RequestMoment.tsx) · [Inbox](server/inbox.ts) · [Multi-angle player](web/src/MomentThread.tsx) · [Group permissions](server/group-sharing.ts)

### Events and returning guests

Create an event and invite people using a private **link or QR code**. The link lasts 24 hours and can be replaced or revoked. Where guest email is configured, a guest can verify a one-use link, explicitly join, select supported MP4s and return later with a fresh link to review a proposal. In **Account → Event emails**, guests can opt in to notices about reviews and shared clips. The messages omit names, photos and event details.

**Event scope is broader than a friend request.** Joining with comparison consent permits automatic sound comparison across the member's current and future Library videos with audio. A guest controls which files they add. Members can also request a specific moment. The agent checks new arrivals and suppresses duplicate proposals.

Each contributor reviews their own exact cut and viewers. A person joining later doesn't inherit an earlier approval. A viewer can watch the available approved angles, but can't open an owner's private preview. A member can revoke a clip, leave the event or, as host, close it.

[Events](server/events.ts) · [Guest access](server/guest-access.ts) · [Review editor](web/src/EventReviewEditor.tsx) · [Event player](web/src/EventFilm.tsx) · [Box copies](server/event-films.ts)

## Architecture and recovery

```mermaid
flowchart TD
    U[Registered owner] --> M[Account service on a Fly Machine]
    M -->|Signed comparison| S[Dedicated personal Sprite]
    S -->|Scheduled tick, live claim and receipt| M
    M -->|Timing categories| A[Private planning Sprite]
    A -->|Custom connector| L[AI planning provider]
    M -->|Opted-in mono audio| D[Private speech Sprite]
    D -->|Native connector| G[Deepgram]
    M -->|AuthKit and Audit Logs| W[WorkOS]
    M -->|Owner OAuth| O[Owner Box]
    M --> P[Fly Managed Postgres]
    M --> T[Private Tigris media]
    U2[Visitor] --> V[Public demo Sprite]
    V -->|Native connector| B[Dedicated demo Box folders]
    V -->|Custom connector| I[Pinecone demo index]
    V -->|Custom connector| L
```

### Which computer does the work?

| Task | Where it runs |
| --- | --- |
| Automatic discovery and saved personal wishes | For enrolled owners the [account service](server/workspaces.ts) prepares the search, the dedicated Sprite compares sound, and the Machine verifies the evidence. Standard discovery runs on the account service. |
| A new manual library search | The [interactive search](server/solo.ts) gets an authorized plan and compares on the Machine. A manual search does not increment the Sprite counter. Saving an unanswered wish allows later background checks. |
| Public balloon and wedding exercises | The [visitor Sprite](server/demo/service.ts) runs its own workspace and worker. Visitors share the service, with separate session state, Box folders and index namespaces. |
| Account events, private proposals and group playback | The Machine enforces [event membership](server/events.ts), [review permissions](server/store/reviews.ts) and [group consent](server/group-sharing.ts). A personal discovery Sprite has no authority to publish footage. |

**What changed.** The January 2 dedicated release replaced the two shared account discovery workers. The earlier [two-owner event pilot](specs/004-personal-sprites/judge-run.md) used separate requester and contributor Sprites and is paused. The public sample is still shared. Registration never assigns a visitor session or enrolls an owner automatically.

**Browser.** React 19, TypeScript and Vite build separate account, visitor and legacy sample frontends. Shared controls keep the selected time visible across search, review and replay. Captions, keyboard controls, focus return, reduced motion and phone layouts are covered in the [browser suite](tests/browser).

**Visitor service.** A separate origin and [session slots](server/demo/slots.ts) isolate visits. Switching roles rotates access. Reset or expiry takes the old visit out of service. A slot with unresolved cleanup stays quarantined. The [legacy sample](https://countershot-sample.fly.dev/sample/) has its own build, fixture ranking and no live connectors.

**Account service.** Node 24 and Express 5 run the [workspace](server/workspaces.ts) on a [Fly Machine](fly.workspace.toml). Local development uses SQLite and files. The hosted [storage bridge](server/store/cloud.ts) keeps the synchronous SQLite interface, waits for Fly Managed Postgres to acknowledge committed changes and uses [private Tigris objects](server/store/cloud-worker.ts) for media. If acknowledgement is uncertain, the single writer stops and reconstructs from durable state.

**Account maintenance.** In addition to the individual Sprite schedules, an independent [quarter-hour schedule](infra/workspace-schedule.cron.txt) wakes the account service even when the Machine has stopped. [Reconciliation](server/reconciliation.ts) claims due work with expiring leases, checks ownership before publishing and stores a receipt for each completed run. Replaying a completed run returns its receipt. A visitor's immediate Box arrival check is a separate trigger. The schedules determine when work can start. Completion depends on the queue and available providers.

## Hosted evidence

### A scheduled recovery with both owners signed out

On **January 2, 2027**, two test accounts received different personal Sprites. Each ran a private search within its own library. The operators interrupted the callback path to test whether work would finish later without a browser. The [dedicated release record](specs/004-personal-sprites/evidence.md) includes the deployment, schedule changes, journal counts and remaining checks.

| UTC | What happened | What it established |
| --- | --- | --- |
| 04:23–04:24 | Two accounts competed for one available Sprite. One activation succeeded. The other waited until a second resource became available. | Two distinct assignments. Repeating activation created no duplicate. |
| 04:24 | The first owner received the wrong second recording. | Eight comparisons verified, zero matches. |
| 04:25–04:26 | The correct angle arrived for both accounts while worker callbacks were denied. Both sessions ended. | Both immediate attempts failed. Neither published a result or switched to standard discovery. |
| 04:30 and 04:31 | After callbacks were restored, temporarily staggered Fly automations ran. | Each scan reached six of eight windows. Repeated wakes in the same quarter-hour left progress unchanged. |
| 04:47 and 04:54 | The original schedules completed the remaining windows. | **One private match per account at +1,990 ms**, within 10 ms of the +2,000 ms reference. The worker journals and the Machine agreed on 16 and 8 comparisons respectively. |
| 04:59 | Both owners returned and played the result in desktop Chrome and Pixel 7 emulation. | One audible track per player. Observed player offsets were 2,003 ms and 1,997 ms. |

This trial measured automatic discovery in two independent accounts. The operators supplied the meeting clips through authenticated clients. The [one-click sample and Home checks](tests/browser/dedicated.spec.ts) exercise the interface locally. Neither test establishes physical phone performance or a guaranteed completion time.

### The public Sprite and the earlier event pilot

- **Public wedding search.** In the [January 1 visitor run](specs/004-personal-sprites/evidence.md#public-sprite-and-account-checks--january-12-utc), Jo queued Garden camera and closed the tab 114 ms later. The Sprite produced one private review **18.41 seconds after queueing**, before anyone returned. The earlier wrong recording produced none. This was an immediate arrival check.
- **Two-owner event pilot.** In a [separate scheduled trial](specs/004-personal-sprites/judge-run.md), the requester's Sprite advanced the search at 01:15 UTC and the contributor's compared sound at 01:20. An unauthorized preview was denied. After the owner shared the cut, withdrawal stopped playback in **205 ms** from confirmation. This measurement belongs to the pilot.

### Partner and storage checks

These observations come from earlier runs on December 31, 2026 and January 1, 2027. Each link describes the specific conditions.

| Question | Observed result |
| --- | --- |
| Did the work continue with the tab closed? | In the [hosted wedding run](specs/002-restore-discovery/evidence.md#public-deployment-and-live-trials), Box verified Garden camera at 17:03:54 UTC. At 17:04:10 the agent produced one private proposal. The first recording had left the wish unresolved. |
| Could two visitors affect each other? | [Two returning visits](specs/002-restore-discovery/evidence.md#box-import-outcomes-and-export-recognition) each got one proposal. Jo saw different comparison counts in each visit. Alex saw neither. Cross-visit and stale-role requests returned 401. |
| What happened at capacity? | [Five concurrent visits](specs/002-restore-discovery/evidence.md#production-visitor-and-connector-checks) received distinct cookies. A sixth new visit was refused while a returning visitor could recover the existing wish. |
| Did speech reach the private Sprite? | A [six-second Spanish example](specs/002-restore-discovery/evidence.md#visitor-return-after-a-background-check) returned a hit at 1.040 s. The owner transferred the mark after the player advanced and withdrew the draft. |
| Could a real member return? | [WorkOS email codes](specs/002-restore-discovery/evidence.md#production-visitor-and-connector-checks) linked and reopened an existing account. Joining, review and playback were exercised with two profiles. |
| Did withdrawal work during playback? | In a [hosted event trial](specs/002-restore-discovery/evidence.md#combined-sponsor-verification), a viewer's private preview request returned 404. After approval, withdrawal stopped playback in 345 ms. The old media URL returned 404. Both redacted WorkOS decisions were delivered. |
| Was the Box export real? | The [hosted owner check](specs/002-restore-discovery/evidence.md#workos-audit-completion-after-claim-expiry) found an existing verified four-second save. Lost-response recovery and duplicate suppression were exercised separately with [controlled transports](specs/002-restore-discovery/evidence.md#box-import-outcomes-and-export-recognition). |
| Did private media survive the storage migration? | The [managed storage checks](specs/002-restore-discovery/evidence.md#managed-account-storage-on-1-january-2027) verified restored rows and media hashes. An isolated restart test read back an uploaded video range, denied anonymous object access and denied playback after deletion. |

## Run Countershot locally

Use **Node.js 24.11.1**, **npm 11**, **FFmpeg 8** and **ffprobe** on your PATH. Run the following in PowerShell from a clean checkout. The demo needs no provider keys or model downloads. If you already have the repository, start at `npm ci` in its root.

```powershell
git clone https://github.com/zaikaman/Countershot.git
Set-Location Countershot
npm ci
npm run build
$env:COUNTERSHOT_DEV_PLANNER = 'local'
npm run dev
```

Open [127.0.0.1:4100](http://127.0.0.1:4100/) and choose **Try Countershot**. Keep the terminal running. The visitor workspace opens on a separate loopback origin. To make the setting persistent, put `COUNTERSHOT_DEV_PLANNER=local` in the ignored root `.env.local` file.

- [Local planning](scripts/dev-planner.ts) uses deterministic window rules. Leave hosted planner credentials, production mode and storage overrides unset. [Local visitors](scripts/dev-demo.ts) use disposable Box and Pinecone implementations. Media decoding, matching, rendering and review still run.
- The [launcher](scripts/dev.ts) runs standard account discovery without provisioning a Fly Sprite. It also starts a paired development installation and a separate legacy sample. Accounts persist under `$HOME\.countershot\dev-workspaces`. Keep that directory private. Rebuild after source changes.
- `npm start` uses the [workspace entry point](scripts/workspace.ts) and requires a configured private planner. Hosted setup and recovery are covered in [operations](docs/operations.md).

### Exercise a dedicated worker locally

Run these commands after the build. The integration suite launches local worker processes and uses a test inventory. The Playwright suite needs Chrome. Neither command provisions Fly resources.

```powershell
node --test dist/tests/integration/dedicated.test.js
npx playwright test tests/browser/dedicated.spec.ts --workers=2
```

The [integration suite](tests/integration/dedicated.test.ts) covers two owners, a restart with the browser absent, expired dispatches, forged results, stale claims and removal. The [browser tests](tests/browser/dedicated.spec.ts) exercise consent, interrupted setup, retry, sample import, verified activity, pause, resume, removal and unavailable capacity on desktop and emulated phones.

### Reproduce a late arrival in your own library

1. Choose **Get my own Sprite** on the public site or **Create account** in local setup. For password signup, use at least 15 characters. Generate a single-use recovery code in **Account** and keep it somewhere private. There is no email reset for a password. A password change signs you out everywhere.
2. Choose **Add my videos** and add [room-01.mp4](fixtures/cleared/room-01.mp4) alone. Turn on private discovery.
3. Mark **10 s**, open **Find another angle**, name the wish and review the planning permission. Choose **Search my library → Keep looking**.
4. Add [seat-01.mp4](fixtures/cleared/seat-01.mp4). Return to **Wishes**. The original question should now have a second angle. **Discoveries** also shows the automatically detected pair.

For a two-person rehearsal, use two fresh browser profiles on the same computer. Connect through **Partners → Create invite link**, complete both permissions and give each profile just one file. Allow the friend on the recording, request the marked moment, then review and revoke it from the other profile's **Inbox**.

## Reproduce the result

For the **public sample**, run this focused check from the repository root after building. It reads the [same pinned inputs](server/demo/inputs.ts) as the visitor service. No browser, provider credentials or running server required.

```powershell
node --test --test-name-pattern="cleared discovery" dist/tests/integration/demo-service.test.js
```

The [test](tests/integration/demo-service.test.ts) indexes the recordings, checks the chosen instant and compares measured offsets with independent references. On the local Windows run, all six scenarios and the parent test passed.

| Recording pair or control | Measured shift | Supporting instants | Decision |
| --- | ---: | ---: | --- |
| Parents → family at the pop | +350 ms | 14 | Match |
| Early countdown → other camera | −2,000 ms | 14 | Match |
| First look → garden camera | +2,010 ms | 26 | Match |
| Later countdown review window | −2,000 ms | 26 | Match |
| Parents → After the pop | — | — | Ambiguous, no match |
| Withheld camera, unrelated question or duplicate bytes | — | — | No playable second angle |

A positive shift means the chosen instant occurs later on the second recording's timeline. For the wedding, **5.200 s + 2.010 s = 7.210 s**. That's the time Jo sees in private review.

### More checks by boundary

| Behavior | Tests |
| --- | --- |
| Dedicated assignment, independent schedules and worker recovery | [Provisioning](tests/infra/personal-sprites.test.mjs) · [Coordinator](tests/integration/dedicated.test.ts) · [Setup and Home](tests/browser/dedicated.spec.ts) |
| Connector permissions, changed grants and provider outages | [Gateway](tests/contract/demo-gateway.test.ts) · [Required planner](tests/integration/required-planner.test.ts) · [Pinecone](tests/contract/pinecone.test.ts) |
| Session isolation, capacity, reset and stale responses | [Slots](tests/integration/demo-slots.test.ts) · [Browser journey](tests/browser/demo-entry.spec.ts) |
| Searches that survive restart, import changes and export uncertainty | [Personal search](tests/integration/solo.test.ts) · [Box](tests/integration/owner-box.test.ts) · [Films](tests/integration/event-films.test.ts) |
| Consent withdrawal, stale speech results and identity replay | [Memory](tests/integration/memory.test.ts) · [Speech transport](tests/contract/speech-transport.test.ts) · [Identity](tests/integration/guest-access.test.ts) · [Partner UI](tests/browser/partners.spec.ts) |
| Guest return, late joiners, group viewing and revoked playback | [Guest](tests/browser/guest-return.spec.ts) · [Events](tests/browser/event-discovery.spec.ts) · [Workspaces](tests/browser/workspaces.spec.ts) |
| Managed persistence, transaction failure and recovery | [Storage](tests/integration/cloud-storage.test.ts) · [Upgrade](tests/contract/workspace-upgrade.test.ts) |

Use `npm run verify:quick` during development. For a targeted change, run `npm run verify:affected -- --files server/events.ts,web/src/Events.tsx`. The [verification guide](docs/test-performance.md) covers browser prerequisites and the clean release suite. The active plan is [004 · Personal Sprites](specs/004-personal-sprites/plan.md). See the [implementation checklist](specs/004-personal-sprites/tasks.md) and [existing discovery architecture](specs/002-restore-discovery/plan.md).

## Practical limits

- Use normal-speed H.264 MP4 files under 30 MiB each, with AAC for sound. The [account library](server/personal-library.ts) holds 128 MiB. Convert MOV and HEVC before importing.
- Shared music or repeated sounds can support several alignments. A timing match alone cannot tell whether the other camera caught the reaction you wanted.
- Shared playback relies on short, renewable permissions. Revocation stops future access. It cannot recall buffered footage, screen recordings or an independently authorized Box copy.
- The account service processes originals. Server operators can access stored files and backups can outlive active-library deletion. See [privacy](docs/privacy.md) and [managed storage](docs/operations.md#managed-account-storage).

## Footage and license

Countershot's software is licensed under the [MIT License](LICENSE). The recordings have separate permissions.

| Footage | Source and edits |
| --- | --- |
| Personal Sprite meeting sample | [AMI Meeting Corpus, ES2011a](fixtures/cleared/manifest.json), University of Edinburgh, Idiap and TNO. Staged meeting excerpts trimmed and amplified under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). |
| Balloon reveal | *Baby Vazquez Gender Reveal* by The Raging Yoni-Hawk. [Parents](https://www.youtube.com/watch?v=fi6G7q2lTP0) and [family](https://www.youtube.com/watch?v=r5eKwq94piI) cameras. |
| Wedding | *First Look* by Xuanami. [First camera](https://www.youtube.com/watch?v=fNvoJVP3lb4) and [garden camera](https://www.youtube.com/watch?v=viaZDZv3dcU). A posed first look. |

The [reveal](fixtures/reveal/manifest.json) and [party and wedding](fixtures/party/manifest.json) excerpts are used with permission. Edits include trimming, scaling, adjusted volume, timed captions and brief muted passages. The permissions for these recordings do not extend to downstream reuse or external transcription. See [interface credits](web/DESIGN.md) for the other assets.
