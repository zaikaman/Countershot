<p align="center">
  <img src="web/src/mark.svg" width="68" alt="">
</p>

<h1 align="center">Countershot</h1>

<p align="center"><strong>You filmed the balloon pop. Who filmed the room?</strong></p>

<p align="center">
  <a href="https://countershot-demo-2qpm.sprites.app/"><strong>Try Countershot on a Sprite</strong></a> ·
  <a href="https://countershot.fly.dev/">Account sign-in</a> ·
  <a href="#the-wedding-test">Try the wedding search</a> ·
  <a href="#fly-sprites-and-the-hack-mas-partners">Explore the integrations</a> ·
  <a href="#reproduce-the-result">Run the proof locally</a>
</p>

Countershot is a personal video discovery agent. The signup-free sample runs on a shared **Fly Sprite**. Mark a frame, ask what you missed, and close the tab. When another recording of that moment arrives, Countershot lines it up by sound and asks its owner which seconds you can see.

**Try a personal Sprite without bringing footage, when enrollment is open.** [Create an account](https://countershot.fly.dev/signup), choose **Set up my Sprite**, read the permission and select **Activate my Sprite**. Choose **Try two sample videos**. When the two meeting angles appear in **Matching moments**, choose **Show both sides**. Look in **Account** for the verified comparison count. No invitation or judge code is needed.

You can also add your own videos of the same moment. Returning users can start in **Account → Personal Sprite**.

The [January shared-worker release](specs/004-personal-sprites/evidence.md) used two private Fly Sprites for registered accounts. The new [dedicated option](docs/operations.md#dedicated-personal-sprites) is a local release candidate. With approved capacity, each owner who opts in gets a clean private Sprite with its own disk, credential and 15-minute schedule. It checks sound patterns for that library and saved wishes. The account Machine independently verifies results and controls storage, review and playback. A removed Sprite never goes to a different owner. The [earlier two-owner event trial](specs/004-personal-sprites/judge-run.md) used a different pair of dedicated Sprites. That trial is closed.

[![Two synchronized videos in Countershot. The parents throw their hands up on the left while the room jumps on the right. Both play on one timeline with captions.](docs/readme/both-sides.jpg)](https://countershot-demo-2qpm.sprites.app/)

*One pop, two cameras, one soundtrack.* Countershot found [14 matching sound landmarks](#how-two-recordings-agree-on-a-moment) and estimated a 350 ms shift, **8 ms** from the measured offset of the pop.

Built for [Fly.io Hack-mas](https://fly.io/hackmas/). See the [Countershot demo post on X](https://x.com/ThinhDinh1706/status/2138995664747213071). The [visitor worker](infra/demo-agent.mjs) checks saved wishes through three [Sprites connectors](server/demo/gateway.ts) for **Box**, **Pinecone** and **AI planning**. The account workspace adds private speech search through a **Deepgram connector** on a dedicated Sprite and uses **WorkOS** for sign-in and audit delivery.

## Try it without signing up

Open [the public Sprite](https://countershot-demo-2qpm.sprites.app/) and choose **Try Countershot**. No upload, account or API key needed. Alex and Jo are fictional roles you control within one visit. The recordings are real.

1. **Play the countdown.** Alex filmed the parents. Listen for the pop at the red mark, **6.3 seconds**. You can move the mark, return to the pop or change the question.
2. **Search my library.** Read the planning permission and check the box if you agree. Open **How the search worked** to see the evidence before you see the other camera.
3. **Show both sides.** Watch the people on the right. Select **The family** to fill the player with that angle, then **Both**. The diamond returns you to the chosen instant. Let the replay finish to open the wedding wish.

![The big reveal in Alex’s workspace. A red mark sits under the parents’ recording and the prompt asks who jumped at the pop.](docs/readme/countdown.jpg)

**Try to make it fail.** Choose **Try a harder recording** after playback. Allow planning and search the first eight seconds of **After the pop**. Several timings can fit. The library’s midpoint selection has too little distinct sound. Neither result unlocks a second angle. Return to the reveal or open the wedding wish. The [media test](tests/integration/demo-service.test.ts) also checks that a second ID for the same file cannot count as another camera.

The hosted demo has five spaces and each visit lasts an hour. Return in the same browser profile before the displayed expiry. If all spaces are busy, use the retry time, choose **Watch example** on the homepage for a short preview, or [run locally](#run-countershot-locally). When you're finished, choose **Reset sample → End visit**. Resetting starts a fresh visit and prepares its searches.

## The wedding test

> How did he react when he turned around?

Alex's camera is behind the groom. Jo's is in the garden, looking straight at him. At the start of this exercise, **the recording that can answer Alex's question hasn't arrived**. The wish is prepared. You decide what arrives and whether Alex ever gets to see it.

| What to do | What to look for |
| --- | --- |
| Open **Wishes → The first look** or follow **Open the wedding wish** after the reveal. | Alex marked 5.2 s. The saved search shows when it will check again. |
| Choose **Add recordings as Jo** or **Switch to Jo**. Try **Before the countdown → Add to Box** first. | Several timings fit. The wish stays open. Alex gets no clip. |
| Add **Garden camera** to Box. Once it's queued, close the tab. | The worker can finish without the browser. Return through **Try Countershot** in the same profile. |
| As Jo, open **How the search is going** and then **Inbox → The first look → Inspect privately**. | Compare the two checks. Only Jo can inspect the proposal. |
| Trim around the mark, choose **Preview cut**, then **Play preview with sound**. | Watch to the end. Confirm that you've reviewed it and can see the requested view. Share the displayed cut with Alex, or decline. |
| **Switch to Alex** and open **Wishes → Show both sides**. | Watch the turn from both cameras. Only the approved overlap plays. |
| Switch back to Jo and choose **Inbox → Revoke access**. Return to Alex. | History remains. The playback button is gone. |

<p align="center">
  <img src="docs/readme/search-activity.jpg" width="560" alt="Jo’s search activity. Before the countdown has several possible timings. Garden camera goes to private review.">
</p>

Jo can answer a question without handing over a camera roll. In this run, the original proposal was eight seconds long. Jo shortened it, watched the verified render and shared **5.96 seconds**.

![Jo reviews the exact wedding cut and its audio, recipient and playback expiry before choosing whether to share.](docs/readme/private-review.jpg)

| Alex receives the cut | Both cameras at the turn | Jo withdraws access |
| :---: | :---: | :---: |
| ![Alex’s wish reports a 5.96-second share with a Show both sides button.](docs/readme/shared-wish.jpg) | ![Alex’s and Jo’s cameras stacked above one playhead on a phone layout.](docs/readme/wedding.jpg) | ![Alex can still open the history but the view is unavailable.](docs/readme/withdrawn.jpg) |

*Screenshots throughout this README come from the local app in Chrome, including emulated phone layouts. The local run uses real recordings and matching with simulated Box, Pinecone and planning. [Hosted trial records](#hosted-evidence) are separate.*

## Contents

- [What makes this a personal agent](#what-makes-this-a-personal-agent)
- [Fly Sprites and the Hack-mas partners](#fly-sprites-and-the-hack-mas-partners)
- [How two recordings agree on a moment](#how-two-recordings-agree-on-a-moment)
- [Inside the account workspace](#inside-the-account-workspace)
- [Architecture and recovery](#architecture-and-recovery)
- [Hosted evidence](#hosted-evidence)
- [Run Countershot locally](#run-countershot-locally)
- [Reproduce the result](#reproduce-the-result)

## What makes this a personal agent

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
| [Fly Sprites](infra/demo-agent.mjs) | Public visitor, two [private discovery workers](scripts/discovery-sprite.ts), account planner, speech adapter and scheduled wake jobs | A saved search can continue after the tab closes. Each service has its own permissions. |
| [Box](server/demo/inputs.ts) | Native Sprites connector for visitor arrivals. Separate owner OAuth in accounts. | A new video can answer an old question. The owner can also authorize a permanent copy separately. |
| [Pinecone](server/integrations/pinecone.ts) | Custom Sprites connector restricted to the visitor sound index | Retrieves plausible sound windows and helps detect when an important candidate was left out. |
| [AI planning](infra/production-planner.mjs) | Custom Sprites connectors for the visitor and account planners | CheapKeyAI receives the bounded timing and variation request. The configured model ID is `claude-haiku-5-5`. |
| [Deepgram](scripts/speech-adapter.ts) | Native connector on a private, account-only Sprite | A spoken phrase becomes a precise starting point for another camera search. |
| [WorkOS](server/integrations/workos.ts) | Direct server calls from the account Machine | Passwordless return through AuthKit and delivery of redacted approval and withdrawal events to Audit Logs. |

### Fly.io · Where the agent lives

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

**Personal Sprite** is optional. Opting in enables private discovery for current and future recordings, including automatic follow-up on saved wishes. The [coordinator](server/personal-agent/enrollment.ts) sends short, aliased sound patterns to an available worker. Only the count and time persist on that worker. **Pause Sprite** or **Remove Sprite** stops that processing. Standard account discovery can continue. Use **Discoveries → Turn off private discovery** to remove its patterns, results and wishes. Your original videos remain in Library.

### One private library

Upload several videos at once, see which files failed, filter by title and open a filmstrip to mark a frame. Edit private timed captions from **CC**. Keep an eye on storage, change friend access per recording or delete the source. A silent video can still be watched privately.

![An isolated local account in Discoveries. A meeting recording is marked at ten seconds and a second camera appears under Matching moments.](docs/readme/discoveries.jpg)

*The [AMI meeting pair](fixtures/cleared/manifest.json) in a disposable local account. Add the second recording after saving a wish to reproduce this discovery.*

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
    J[Visitor] -->|Try Countershot| V[Public visitor Sprite]
    H[Fly Machine coordinator] -->|Admission check| V
    R[Private requester Sprite] -->|Claim and advance| H
    C[Private contributor Sprite] -->|Compare sound landmarks and return evidence| H
    V -->|Native connector| B[Dedicated Box folders]
    V -->|Custom connector| P[Pinecone sound index]
    V -->|Custom connector| L[AI planner]
    H -->|Account session| A[Private account workspace]
    A -->|Timing categories| S[Planning Sprite]
    S -->|Custom connector| L
    A -->|Opted-in mono audio| D[Speech Sprite]
    D -->|Native connector| G[Deepgram]
    A -->|Sign-in and audit| W[WorkOS]
    A -->|Owner OAuth| O[Owner Box]
    A --> M[Fly Managed Postgres]
    A --> T[Private Tigris media]
```

**Why give each owner a Sprite?** Alex can leave a wish running without a browser. Jo can compare the sound of a new video without giving Alex access to her library. In the [private trial](specs/004-personal-sprites/judge-run.md), each agent had its own credential, disk, journal and schedule. Alex’s [worker](server/personal-agent/worker.ts) advanced the plan and computed the permitted interval. Jo’s worker compared batches of sound landmarks. The [coordinator](server/personal-agent/dispatch.ts) checked the evidence again and enforced permission at review and playback. The wrong video produced no proposal. With the correct one, the 01:15 and 01:20 UTC schedules produced one private review. Withdrawal stopped playback **205 ms** after confirmation.

**Browser.** React 19, TypeScript and Vite build separate account, visitor and legacy sample frontends. Shared controls keep the selected time visible across search, review and replay. Captions, keyboard controls, focus return, reduced motion and phone layouts are covered in the [browser suite](tests/browser).

**Visitor service.** A separate origin and [session slots](server/demo/slots.ts) isolate visits. Switching roles rotates access. Reset or expiry takes the old visit out of service. A slot with unresolved cleanup stays quarantined. The [legacy sample](https://countershot-sample.fly.dev/sample/) has its own build, fixture ranking and no live connectors.

**Account service.** Node 24 and Express 5 run the [workspace](server/workspaces.ts) on a [Fly Machine](fly.workspace.toml). Local development uses SQLite and files. The hosted [storage bridge](server/store/cloud.ts) keeps the synchronous SQLite interface, waits for Fly Managed Postgres to acknowledge committed changes and uses [private Tigris objects](server/store/cloud-worker.ts) for media. If acknowledgement is uncertain, the single writer stops and reconstructs from durable state.

**Background work.** An independent [quarter-hour schedule](infra/workspace-schedule.cron.txt) wakes the account service even when the Machine has stopped. [Reconciliation](server/reconciliation.ts) claims due work with expiring leases, checks ownership before publishing and stores a receipt for each completed run. Replaying a completed run returns its receipt. A visitor's immediate Box arrival check is a separate trigger. Neither schedule guarantees a fixed response time.

## Hosted evidence

In the [January 1 release run](specs/004-personal-sprites/evidence.md), the first frame appeared in **2.89 seconds** after Try. The balloon search took **4.98 seconds**. Jo closed the tab 114 ms after the correct Box upload was queued. The shared worker produced one private review **18.41 seconds** after queueing, before anyone returned. The earlier wrong recording produced none. We tested desktop Chrome and phone emulation. Physical phone playback remains unverified.

The table below covers earlier runs on **December 31, 2026 and January 1, 2027**. Each link goes to the test conditions, including failures and recovery. The measurements describe individual trials.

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
- The [launcher](scripts/dev.ts) also starts a paired development installation and a separate legacy sample. Accounts persist under `$HOME\.countershot\dev-workspaces`. Keep that directory private. Rebuild after source changes.
- `npm start` uses the [workspace entry point](scripts/workspace.ts) and requires a configured private planner. Hosted setup and recovery are covered in [operations](docs/operations.md).

### Reproduce a late arrival in your own library

1. Choose **Create account**. For password signup, use at least 15 characters. Generate a single-use recovery code in **Account** and keep it somewhere private. There is no email reset for a password. A password change signs you out everywhere.
2. Choose **Add my videos** and add [room-01.mp4](fixtures/cleared/room-01.mp4) alone. Turn on private discovery.
3. Mark **10 s**, open **Find another angle**, name the wish and review the planning permission. Choose **Search my library → Keep looking**.
4. Add [seat-01.mp4](fixtures/cleared/seat-01.mp4). Return to **Wishes**. The original question should now have a second angle. **Discoveries** also shows the automatically detected pair.

For a two-person rehearsal, use two fresh browser profiles on the same computer. Connect through **Partners → Create invite link**, complete both permissions and give each profile just one file. Allow the friend on the recording, request the marked moment, then review and revoke it from the other profile's **Inbox**.

## Reproduce the result

After building, run this focused check from the repository root. It reads the [same pinned inputs](server/demo/inputs.ts) as the visitor service. No browser, provider credentials or running server required.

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
| Connector permissions, changed grants and provider outages | [Gateway](tests/contract/demo-gateway.test.ts) · [Required planner](tests/integration/required-planner.test.ts) · [Pinecone](tests/contract/pinecone.test.ts) |
| Session isolation, capacity, reset and stale responses | [Slots](tests/integration/demo-slots.test.ts) · [Browser journey](tests/browser/demo-entry.spec.ts) |
| Searches that survive restart, import changes and export uncertainty | [Personal search](tests/integration/solo.test.ts) · [Box](tests/integration/owner-box.test.ts) · [Films](tests/integration/event-films.test.ts) |
| Consent withdrawal, stale speech results and identity replay | [Memory](tests/integration/memory.test.ts) · [Speech transport](tests/contract/speech-transport.test.ts) · [Identity](tests/integration/guest-access.test.ts) · [Partner UI](tests/browser/partners.spec.ts) |
| Guest return, late joiners, group viewing and revoked playback | [Guest](tests/browser/guest-return.spec.ts) · [Events](tests/browser/event-discovery.spec.ts) · [Workspaces](tests/browser/workspaces.spec.ts) |
| Managed persistence, transaction failure and recovery | [Storage](tests/integration/cloud-storage.test.ts) · [Upgrade](tests/contract/workspace-upgrade.test.ts) |

Use `npm run verify:quick` during development. For a targeted change, run `npm run verify:affected -- --files server/events.ts,web/src/Events.tsx`. The [verification guide](docs/test-performance.md) covers browser prerequisites and the clean release suite. The active plan is [004 · Personal Sprites](specs/004-personal-sprites/plan.md). See the [implementation checklist](specs/004-personal-sprites/tasks.md) and [existing discovery architecture](specs/002-restore-discovery/plan.md).

## License

Countershot is licensed under the [MIT License](LICENSE).
