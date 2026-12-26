# Countershot

**For the person who was always behind the camera.**

A personal agent that remembers a moment you care about, looks for a second recording of it, and asks the other owner for permission to show you just the part you missed.

| Handoff | Detail |
| --- | --- |
| Project | `D:\Countershot` on Windows |
| Prepared | 26 December 2026, around 00:22 PST |
| Stage | Design and research only. No app, accounts, deployment, recordings, benchmarks or permissions have been set up by this handoff. |
| Goal | Win the $2,500 Grand Prize at [Fly.io Hack-mas](https://fly.io/hackmas/). Pursue Box if the announced challenge fits. |
| Working assumption | One builder with coding agents, two consenting participants or two roles played by the builder, two phones, a small budget and seven calendar days. Verify what is actually available. |
| First deliverable | A repeatable test that finds a real second angle, gets its timing right and refuses an unrelated clip. |
| Product decision | Build Countershot. The fallback in section 14 only applies if the essential test fails. |

### Where to start

| If you are working on… | Read |
| --- | --- |
| The idea and contest | [1. Story](#1-what-it-does) · [2. Event and competition](#2-what-we-are-trying-to-win) · [3. Scope](#3-scope-for-the-week) |
| The first working version | [4. First four hours](#4-first-four-hours) · [5. Matching and timing](#5-how-to-find-the-same-moment) · [6. Agent behavior](#6-agent-behavior-and-state) |
| Deployment and experience | [7. Permissions](#7-who-can-see-what) · [8. Engineering](#8-engineering-plan) · [9. Player and review](#9-the-player-and-the-two-people-using-it) |
| Execution and proof | [10. Schedule](#10-build-sequence) · [11. Tests](#11-validation-that-earns-the-claims) · [12. Demo script](#12-the-90-second-demo) |
| Shipping | [13. Submission](#13-submission-pack) · [14. Risks and fallback](#14-risks-cuts-and-fallback) · [15. Done checklist](#15-definition-of-done) |

For the next coding agent, use PowerShell for shell work and never use `rg`. Use the `design-taste-frontend` skill for UI design, implementation and review. Check the actual project instructions and existing work before editing. Preserve any design system and accessibility requirements. Write product copy in clear, simple English. Keep this document as the original plan and record measured results separately.

## 1. What it does

### The story in simple English

Dad films you opening a present. You hear him laugh. You cannot see him because he is holding the phone.

Mum is on the other side of the room. She also records a video. In her video, you can see Dad holding his phone and laughing. She started filming earlier. Her video has a different name. It might be in a different account.

Later, you have a copy of Dad's video. You pause it and ask, **“Can I see Dad when I opened this?”**

1. Your agent remembers the moment you picked. It looks for the sound of the paper tearing, your voice and the laugh.
2. Mum has agreed to let her agent check some of her videos for matches. Her agent looks for the same sounds in the same order.
3. The sound lines up. That tells the agents where the two videos probably show the same moment.
4. Mum privately watches a short part of her own video. She checks that Dad is there. She can shorten it, say no, or share those seconds with you.
5. You press **Show both sides**. You see yourself open the present in one video and Dad smile in the other. Both play together. You hear one continuous sound.

If Mum's video arrives next week, the agent can find it then. You do not need to remember to search again.

**If nobody recorded Dad, Countershot cannot show him.** Dad's phone captured what he saw. The missing view is *of Dad*, filmed by someone else. Sound can help find a matching time. It cannot tell us who is visible. Never invent a camera angle, a face, a voice or a reaction.

### Words used in the rest of this handoff

- **A** is the person asking and their copy of the first video. **B** owns the other recording. **C** is the service that compares the sounds. There are two cameras, not three.
- A **Sprite** is a separate Linux computer hosted by Fly. A **connector** lets it call a service like Box while Fly keeps the service key outside that computer.
- A **wish** is a saved request to keep looking for a moment. An **excerpt** is the short piece of video the other owner agrees to share.
- An **audio fingerprint** is a compact description of patterns in sound. An **offset** is the difference between the times shown on the two players when the same sound happens.

### Why someone would use it

The person who films a family event is often missing from the record. One [family historian preparing a memorial slideshow](https://www.reddit.com/r/Genealogy/comments/una25w/) described going through thousands of pictures and finding very few of the father who took them. This is evidence of a human problem. We have no estimate of how often another recording exists or how many people would pay.

Today you ask relatives to dig through old files, send long videos, and scrub through them yourself. The valuable outcome is a short, real moment you can keep, with the other person's permission. The first user can try this with two collections they own. A second person can contribute without giving the requester access to their archive.

The first use cases are holidays, graduations, birthdays, weddings and recitals. A single phone filming a quiet room alone is a poor use case. Long term, paid storage or event packages might make sense. Skip payments and market-size claims for Hack-mas.

### What makes this a personal agent

The person gives it a goal that can outlive the current session. The agent chooses a useful sound window, checks for matches, tries a better window if the sound is weak, remembers what it already tried, waits for new material, asks the right owner for review and stops when the owner declines. It can explain each step from evidence.

The strongest demonstration is a request that initially fails, survives sleep and succeeds later because another person adds a real recording. A one-time file synchronizer would miss that story.

## 2. What we are trying to win

### Verified event facts

The [official brief and rules](https://fly.io/hackmas/) are authoritative. Check them again at kickoff, each day for partner announcements, and before submitting.

- The project must be built during **26 December 2026 through 1 January 2027**. Submit before midnight PST at the end of Friday, 1 January. That boundary is 08:00 UTC on 2 January. Aim for **16:00 PST on 1 January** or earlier. Check the live form for any more specific cutoff.
- One entry per developer. A Fly.io account is required. Check the geographic restrictions on the event page and the [Fly terms](https://fly.io/legal/terms-of-service/). AI development tools are permitted.
- Build a **personal agent running on Fly.io Sprites**. It must actually **use at least one Sprites connector**. A direct SDK call using a provider key would not demonstrate this requirement.
- Post a short demo on X, Bluesky, LinkedIn or Reddit and tag `@flydotio`. Submit the code link, demo and one or two sentences describing the agent. Video is useful for showing the experience, with no formal score bonus. The page requires a code link and does not specify a particular open-source license.
- Grand Prize $2,500, second $1,500, Ugliest Sweater $1,000. Box lists $1,500, Pinecone lists AirPods Pro 3, WorkOS lists an M5Stack StopWatch, and Deepgram lists acceptance into its Startup Program. Prize announcements are scheduled for 4–7 January by email.
- At the check above, the public page still showed the general partner announcement. The submission link in the page markup pointed back to the submission section. No numerical rubric, tie-break rule, specific Box task or separate live form was verified. Check [How to submit](https://fly.io/hackmas/#hackmas-submit) again. If it remains unavailable, contact `customer-success@email.fly.io` early. Do not assume awards can be combined.

### Evidence behind the choice

[Hacksgiving](https://fly.io/hacksgiving/) used the same basic Sprite and connector requirements. [Fly's results announcement](https://x.com/flydotio/status/2127958114662314462) reported over 300 entries. The public [Airlock repository](https://github.com/FilippoGalli001/airlock) describes the grand prize winner's two isolated Sprites, real connectors, deterministic checks and a drill visitors could run. [Commander Commander Commander](https://x.com/eliseworthy/status/2127244158264086872), a personal tabletop opponent with memory, placed second. A radio station for a single listener won the special award. The repository was inspected. The previous live drill was not independently run.

Our judgment is that a memorable human story, meaningful use of recently shipped infrastructure and a result judges can verify are strong bets. They are **inferences**, not published scoring rules.

| Goal | What the judge should be able to verify |
| --- | --- |
| Personal agent | Make a wish, leave the session, add a clip and see the agent resume the same job without retyping anything. |
| Runs on Sprites | Show the actual deployed roles, persistent state after wake and a scheduled run with its timestamp. |
| Connector in the critical path | Import the matching clip via the Box gateway. Show an actual successful operation and which Sprite was authorized. |
| Originality | Recover one requested reaction even with poor timestamps. Let the other person share a precise interval. |
| Trust | Show the refusal path, a real denied service connection and the result of trying to play an unapproved excerpt. |
| Craft | A single smooth reveal with a common playhead and no audio echo. A judge should understand it with captions and sound off. |

### Closest public alternatives

| Precedent | Existing capability | The difference to demonstrate |
| --- | --- | --- |
| [Golden Angle](https://goldenangle.co/multi-angle-wedding-video-from-guest-phones) | Collects guest videos on a synchronized wedding timeline. | A person asks for one missing reaction across separate collections and can wait for it. |
| [Memory Multi View](https://apps.apple.com/us/app/memory-multi-view/id6832116660) | Uses overlapping recording times, nearby sharing, owner approval and split playback. | Find a match without reliable dates, resume later and release only the approved excerpt. Permission by itself is already available elsewhere. |
| [SyncSink](https://github.com/JorenSix/SyncSink) | Finds shared audio and estimates time offsets. | Use alignment to complete a personal request with independent review. |
| [Rewind](https://devpost.com/software/rewind-7ir2hn) | Offers multiple perspectives, including concert clips. | Find a real reaction and show exactly where the approved material came from. |
| [Family Memory Vault](https://devpost.com/software/family-memory-vault) | Searches authorized family recordings using questions. | Locate a simultaneous recording held by someone else, then ask for its release. |

Research covered public Fly posts, GitHub, general web and app listings, papers, and searches across Devpost, Devfolio, DoraHacks, ETHGlobal and itch.io. No identical public Hack-mas entry was verified. There was no complete live gallery to inspect. Private projects remain unknown. Check for new submissions before investing in extras. Never pitch audio synchronization as our invention.

## 3. Scope for the week

### Ship in this order

1. **Prove the audio match.** Play two independent recordings on one timeline. Include a convincing refusal.
2. **Give each participant control.** Two distinct sessions, two owner environments, a narrow matching service, bounded review and a real denial path.
3. **Use Box for a real discovery.** Import the late second clip from a dedicated Box account. Never require two paid accounts to run the demo.
4. **Make the request persistent.** Save a wish, resume after sleep, process one new item, request approval exactly once. Support cancel, expiry and decline.
5. **Make the payoff beautiful.** One playhead, two perspectives, one audio track, captions, clear source evidence and an optional approved keepsake.
6. **Make it reproducible.** Ship a fixture-only interactive example, a setup guide, a short film and honest benchmark results.

### Boundaries

The first build supports two linked participants, a selected source clip and moment, a small curated collection, normal-speed recordings with overlapping sound, one pending review per candidate and a short output. Start with MP4 H.264/AAC samples under 30 MiB each. Support mobile rotation. Test at least one real phone export before promising any other format.

Cut first if time is tight — semantic scene ranking, alternate audio selection, multilingual transcripts, extra partner integrations, notification delivery outside the app, multiple participants and export effects. Keep actual matching, consent, one working connector, persistence and playback.

Exclude facial recognition, generated memories, voice cloning, global searches for strangers, scanning an entire camera roll by default, real-time capture, social feeds, native mobile apps, billing and a custom-trained model. Do not build an unrestricted public upload service for the judging demo.

## 4. First four hours

**Question that can kill the project:** Can two different devices, facing opposite ways in a real room, produce enough common sound to match the right clip and line up the reaction?

| Time | Work | Exit evidence |
| --- | --- | --- |
| 0–30 minutes | Confirm the current brief, available devices, recording permissions, Fly organisation limits, Sprites 2 availability and Box connector access. Arrange a dedicated test account. | Written inventory of what is real, what is unavailable and which clips can be published. |
| 30–75 minutes | Record several paired takes with different start times and distances. Include voices, wrapping paper, laughter and one visible clap for measuring timing. Keep unrelated takes too. | Two real views of a clear reaction. One pair where the other camera misses the person. One take with no counterpart. |
| 75–150 minutes | Decode mono audio, compare short windows using normalized cross-correlation and plot the strongest lags. Establish the sign using a known synthetic shift. Verify a pair without relying on the clap. | Source IDs, estimated offset, overlap, runner-up and independently checked timing error. |
| 150–210 minutes | Try confusing clips, an easy negative, a quiet take, wrong timestamps and the same sentence spoken twice. Test Box list and download through a real Sprite. | A playback proof, a refusal and a redacted connector result. |
| 210–240 minutes | Compare results against filename/time matching. Decide whether to continue, narrow input support or run the fallback experiment. | Short decision record and actual failures. No invented benchmark numbers. |

A usable first signal is three independently recorded positive pairs aligned within 100 ms and three clear negatives refused. Treat this as permission to keep testing. The larger acceptance suite is in section 11.

**Recording brief.** Use two phones, or one phone and a laptop camera, with consenting adults. One person films the unwrapping while a second camera includes the first person's face and phone. Record 20–40 seconds. Start B several seconds before A, then swap the order on another take. Make the important action readable without sound. Avoid a TV or a song in the hero recording. Shoot separate hard negatives. A cut-down copy of one file tests offset math but cannot prove independent capture.

If the story is staged, call it a staged example recorded on two devices. A builder alone can prop up a second device and film the act of recording. A personal claim about a parent is appropriate only if it really happened.

## 5. How to find the same moment

### Start with a small, explainable baseline

Use FFprobe to inspect duration, stream start times, orientation and audio availability. Normalize timestamps to a common local media clock for each file. Extract a mono 16 kHz PCM working copy with FFmpeg for analysis. Preserve original video presentation timestamps, including any delay between audio and video. Analyze a bounded region around the selected moment. Use a consistent sample rate, suppress constant offsets and normalize levels. Reject silent or near-constant windows.

For the first few clips, compare a normalized audio envelope at a low sample rate to find possible positions, then refine in short windows at higher resolution. Compare a candidate against several parts of the request. A single spike from a clap or one repeated phrase is weak evidence. The [SyncSink implementation](https://github.com/JorenSix/SyncSink) and [published research on user-generated video alignment](https://zenodo.org/record/268407/files/icassp17rev.pdf) are useful technical references. Check licenses before reusing code. SyncSink lists AGPL-3.0.

### Move from local proof to separate archives

Running waveform comparison over both original tracks is fine for a local benchmark with approved files. It would break the intended sharing boundary if the central matcher required both original tracks. Validate the deployed path separately.

1. Each owner processes their own recording locally on their Sprite. Produce a time-frequency representation and select distinctive peaks. Pair nearby peaks into landmarks described by their frequency bins and time separation. Store a compact key and anchor time for each landmark. Version the extractor parameters.
2. A sends only a small set of timed features around the selected instant for the current authorized pair. B sends timed features for opted-in candidate clips, each with an opaque, pair-specific ID. Batch and cap these records. No raw samples, transcripts, thumbnails, provider IDs, names or file paths in the matcher.
3. For matching landmark keys, form a histogram of **B time minus A time**. A cluster at a consistent lag across several windows suggests a shared event. Downweight common keys. Count distinct anchors, temporal spread, peak separation from the next plausible lag and the fraction of usable windows that agree.
4. Check for competing offsets or nearly tied clips. A repeated advert, countdown, TV broadcast or reused soundtrack can align perfectly in different rooms. Audio alone never proves a shared physical event. Ask the owner for visual confirmation. If the evidence is weak, abstain.
5. Return an opaque candidate reference, proposed lag, usable interval and evidence summary to the owners. Keep the candidate private from the requester until review. No confidence percentages unless calibrated on held-out data.
6. After release, A may refine alignment using the **already approved excerpt** and A's own audio. Refine only within permitted bounds. If the two ends disagree, shorten playback to a stable overlap or report drift. Never request unapproved padding automatically.

Try a wider window only within the scope A explicitly allowed. If the match depends on a broader interval, ask before using it. For the short demo prefer a stable constant lag. Variable speed, large clock drift, dubbed audio, silent clips and unrelated soundtracks are unsupported until tested.

### Offset convention and worked example

Use integer milliseconds at API boundaries. Use half-open intervals `[start, end)`. Keep original timestamps separate from the player's elapsed time. Write down the lag sign once and test both directions.

```text
offset = time_in_B - time_in_A   for the same real event
time_in_B = time_in_A + offset

first usable A time = max(0, -offset)
last usable A boundary = min(duration_A, duration_B - offset)
```

Suppose A is 22 seconds long and B is 30 seconds long. The laugh occurs at 8.2 seconds in A and 13.6 seconds in B. The offset is **+5.4 seconds**. A requests seconds 5–13. B sees a preview of 10.4–18.4. B trims it to 11.4–17.4. That permits A seconds 6–12. The laugh is now at 2.2 seconds on the common playhead. If B's approved file starts at zero, play that file at 2.2 seconds and A at 8.2 seconds. Never apply the offset a second time.

Intersect the common interval with the requested range, the exact approved range and both file lengths. If the selected moment falls outside it, report that the requested instant is unavailable. An overlap elsewhere is insufficient. Reject empty intervals and invalid bounds. Test a negative offset, an exact zero offset, partial overlap, a trimmed start, a missing audio track and an event lying exactly at the exclusive end.

### What machine learning should do

- **Required behavior** — understand a concrete request tied to a selected moment, keep its state, choose the next permitted action based on actual evidence and stop when appropriate. The event requires an agent. The official page does not prescribe a model.
- **Recommended model role** — use a small tool-calling model on the owner side. Give it the user's approved text and a limited summary such as “weak signal, two eligible windows left.” Let it select an allowed next action or request clarification. If using a hosted model, disclose what leaves the Sprite and obtain appropriate consent. Keep audio, frames and names out of model requests by default.
- **Deterministic rules** — code validates tool arguments, budgets, permissions, timing, release scope, revocation and retry limits. The model cannot approve, grant access, choose a new recipient, change a reviewed interval or claim who appears.
- **Optional** — [faster-whisper](https://github.com/SYSTRAN/faster-whisper) locally or opt-in prerecorded Deepgram transcription can locate a phrase in the requester's own video. [CLIP](https://github.com/openai/CLIP) can help rank a scene such as “someone holding up a phone.” Human review still determines who is there. Skip these if the main interaction suffers.

## 6. Agent behavior and state

### One complete example

Alex owns a copy of A. Jo controls B. They have paired their accounts and opted into this search. Alex picks an eight-second interval around a laugh and asks to see the person filming. The agent initially finds no match. Alex selects **Keep looking for 7 days**. The deadline is shown and editable. Jo later adds a video to the authorized Box collection. On its next scan Jo's agent indexes the new file. The matcher finds an overlap with Alex's pending wish. Jo's agent constructs a preview from Jo's own copy and asks for review. Jo shortens it to six seconds, confirms the person is visible and approves sharing with Alex. Alex sees the two views together. A repeat scan does nothing.

### Suggested state transitions

| State | Trigger and work | What the user sees |
| --- | --- | --- |
| Draft | Choose source, moment, partner and scope. | “Find another view of these 8 seconds.” |
| Searching | Extract features, look for evidence, retry a better authorized window at most twice. | “Checking for the same sounds.” |
| Waiting | No credible candidate. Keep the wish only if requested. | “No match yet. I'll check new clips until 2 January.” Use the real expiry date. |
| Needs input | Silent audio, very similar candidates, missing account access or insufficient scope. | One specific action such as “Pick a louder part” or “Reconnect Box.” |
| Private review | B sees their own excerpt and recipient. A sees only the permitted status. | “Check what Alex will receive.” |
| Approved | Record the exact grant and enqueue a bounded render. | “Preparing 6 seconds for Alex.” |
| Ready | Verify delivery and grant validity, then play. | “Show both sides.” |
| Declined, cancelled, expired or revoked | Stop work and release no further media. Invalidate pending deliveries. | “This view isn't available.” Keep the other owner's reason private. |
| Retryable error | Save progress, do bounded backoff and check permissions again before resuming. | “The archive couldn't be reached. Next check at …” |

A decline is final for that request. Avoid asking about the same clip again through repeated scans. If B merely marks “wrong moment,” discard that candidate and search any remaining authorized alternatives. A dismissed technical error must never become an approval. Distinguish “nothing matched” from “the archive could not be checked.”

### Tool and job contracts

These are proposed internal operations. Implement them as small typed functions or handlers. Avoid a generic model-controlled shell.

| Operation | Inputs | Outcome and constraint |
| --- | --- | --- |
| `create_wish` | Session owner, source version, selected instant, permitted interval, paired party, goal, expiry | Persist immutable scope and identifiers. Confirm any goal text B will see. |
| `scan_collection` | Local collection, cursor, item budget | List through connector, enqueue new versions, persist cursor after durable work. Restrict to opted-in items. |
| `index_clip` | Local clip version and extractor version | Produce local features. Record missing audio or decode failure explicitly. |
| `find_overlap` | Pair, wish, feature batch, extractor version | Return candidate evidence or abstention. Never deliver media. |
| `queue_review` | Candidate, requested interval and recipient | Deduplicate. Only the owning side can resolve the opaque ID to a file. |
| `review_excerpt` | Authenticated B, preview version, exact interval, recipient, rights and decision | Human action only. A change to source, bounds, recipient or export rights requires fresh review. |
| `deliver_excerpt` | Approved grant ID and immutable render version | Revalidate, deliver only the bounded file and store receipt. No model access. |
| `cancel_or_revoke` | Actor and request or grant ID | Stop future access, invalidate jobs and purge controlled temporary copies. Explain limits for saved copies. |

Persist jobs in SQLite on each durable owner Sprite. A small scheduler or an incoming event can drive the same idempotent worker. Use short transactions, a unique job key, a lease for interrupted work, bounded retry counts and a terminal state. Suggested key for indexing is collection + provider file ID + version + extractor version. Suggested key for reviews is wish + candidate version + interval + recipient. Include session or pair scope in every lookup. Keep UTC timestamps and display the user's zone.

Start with a scheduled scan every 15 minutes during the demo period, plus a manual **Check now** that calls the same worker. Use [Sprite automations](https://docs.fly.io/sprites/sprites-2/automations) to wake sleeping workers. Poll for results on open or refresh. Do not rely on an in-memory background loop surviving sleep. Do not pretend a manual refresh was a scheduled discovery. Show one real scheduled run in the evidence.

## 7. Who can see what

### Proposed deployment

```text
Alex's signed-in session                       Jo's signed-in session
          |                                              |
  A  requester Sprite                           B  contributor Sprite
  A original, wish, player                      B originals, owner review
  private excerpt inbox                         Box connector, clip renderer
          |                                              |
          +------ pair-scoped features and results ------+
                                |
                       C  matching Sprite
                       timed features, offsets
                       no provider credentials

  B -- approved, trimmed media only --> A's internal delivery service
```

Use three durable Sprites in one Fly organisation for the hackathon. Two participants are application users, not two Fly administrators. Keep the matcher free of source footage. The single-organisation operator retains administrative power. This is a demonstration of restricted service access within a trusted operator's deployment. It does not provide end-to-end encryption, secrecy from the operator, or anonymous matching.

### Service permissions to configure and verify

| Caller | Allowed target | Denied by design |
| --- | --- | --- |
| A | C's named match service, scoped to the active pair | B's filesystem, original media, private review service and Box connection |
| B | C's named match service and A's named delivery inbox | A's originals, other wishes and general administrative services |
| C | Return responses to A and B as they poll | Both archive services, both owner UIs and all external provider connectors |
| Owner browser | Its own authenticated app routes | Other owner's files, candidate previews, approvals or unrestricted media URLs |
| Public judge | A new isolated sample session, two explicitly labelled sample roles | Production accounts, real family archives, uncontrolled uploads and connector configuration |

[Service grants](https://docs.fly.io/sprites/sprites-2/internal-network) restrict access by labels and named services. A grant is at service level. Put the delivery inbox on a separate service from archive reads. Enforce recipient, role, session, object and request checks inside the application too. The owners poll C for matching results, so C needs no outbound archive grant. Keep grants narrow and inspect actual labels after provisioning. Forks inherit labels. Do not fork a live private archive into a sample environment.

Use [per-service URLs](https://docs.fly.io/sprites/concepts/services) deliberately. Private URLs require Fly access by default. For real participants outside the organisation, expose only an app-authenticated entry point. A public URL alone does not authenticate anyone. For a one-builder demo, separate browser profiles with separate test identities are enough. Keep the owner-only preview inaccessible from the other profile. Put the fixture-only demo in a separate namespace with no path to real files. Prefer running the entire judging deployment on cleared sample materials only.

Apply [egress policies](https://docs.fly.io/sprites/sprites-2/egress-policies) after installing dependencies. Test that the necessary internal services and gateway still work. Show a benign allowed and denied connection using your own services. Make the test reproducible. Configuration screenshots alone do not prove the boundary.

### Privacy rules that change implementation

- Pair users explicitly. Let each select a collection and opt into comparing timed features. Explain that acoustic fingerprints can reveal similarities and may be sensitive. Limit comparisons to the active pair. Remove stale features when consent or the search expires.
- Keep originals, file paths, exact capture metadata, embeddings, transcripts and provider URLs local to the owning environment by default. Redact request logs and never expose a signed Box URL or internal token to the player. Limit the other owner to an approved short description of the request.
- B previews the actual cut and hears its audio before release. Show the recipient, start, end, duration, sound included, expiry and whether a downloadable keepsake is permitted. Default to playback only. A keeps their own recording. If the result is sent back to B, A needs to approve sharing A's side too.
- Trim and **re-encode** the approved interval on B. A player cropping a full file would leak the rest. Strip location tags, source names, extra streams, chapters and unapproved subtitle tracks. Check frame and audio boundaries including encoder padding. Prefer sending the exact final file that B reviewed. Never release the original as a fallback.
- Bind approvals to a specific immutable source version, prepared clip, interval, recipient and purpose. Recheck at delivery and every subsequent playback authorization. Reject stale approval after an edit, a changed file, a cancellation or expiry. A pending job cannot override a later revocation.
- Revocation blocks future controlled access and removes app-managed copies according to policy. Previously downloaded, buffered or screen-recorded material may remain. Make this clear before sharing. A disabled download button cannot prevent copying.
- Suggested defaults for the demo are seven-day wishes, short-lived review and playback sessions, temporary render deletion after failed or declined requests and a cleanup job on expiry. Show actual retention behavior. Keep public test data independent of private originals. Obtain permission from people appearing in footage before any public demo.

## 8. Engineering plan

### Suggested stack and project layout

Use a React and TypeScript player built with Vite, a Python FastAPI server, SQLite per role, FFmpeg and FFprobe, and NumPy and SciPy for signal processing. One codebase can launch three role-specific processes with different data roots and capability sets. Keep model calls behind a typed adapter. Start on CPU. There is no need for a training job, GPU, managed database or message broker to test the concept.

The following paths are **proposed**. They have not been created.

```text
IDEA.md                      original brief
README.md                    setup, public demo, measured limitations
web/                         viewer, wish composer, owner review
server/agent/                goals, tool policy, state machine, retry worker
server/media/                probe, decode, features, render, boundary checks
server/matcher/              candidate lookup, lag voting, abstention
server/owners/               pairing, collections, approvals, delivery, deletion
server/integrations/         Sprite connector adapter and scheduled scan
infra/                       reproducible provisioning and grant descriptions
fixtures/                    publishable samples and ground truth only
tests/                       unit, integration, browser and permission scenarios
docs/results.md              dated measurements, failures, deployment evidence
```

Keep private recordings, local databases, credentials, temporary renders and raw logs outside version control from the first commit. Document the exact runtime versions and reproducible setup commands once tested. Keep the test fixture manifest separate from the agent's input. The matcher must never read the expected answers.

### Minimal records

| Location | Persist | Important constraint |
| --- | --- | --- |
| A and B separately | User sessions, pairing and expiry, local collection, clip reference and version, duration, stream metadata, features | A provider ID never serves as an access token. Resolve objects through the session owner. |
| A | Wish ID, partner, source version, selected instant, allowed interval, permitted query, state, next check, expiry | Preserve across restarts. Do not expand scope without permission. |
| C | Pair reference, opaque clip references, bounded feature records, algorithm version, candidate lag and supporting counts, expiry | No provider secrets or raw media. Purge expired jobs and indexes. |
| B | Review ID, source version, proposed cut, actual rendered preview ID, recipient, rights, decision, timestamp and expiry | One final decision per immutable review version. |
| A and B | Grant reference, approved relative placement, delivery status, revocation, retry count and audit event | Only approved bytes on the receiving side. Treat repeat deliveries idempotently. |
| Each worker | Job ID, unique operation key, attempts, lease expiry, last safe error, next run | Recover after an interrupted upload or a sleeping process. |

For local development, run A, B and C with distinct ports and data directories. Use identical matching logic locally and on Fly. A local run can prove computation and flow. Demonstrate hardware isolation and service denials on real Sprites before claiming them.

### Box is the first connector

The compelling integration is **an unfulfilled wish becoming possible because a recording arrived in Box**. Putting only the finished movie in Box is weaker.

1. Verify the organisation is using [Sprites 2](https://fly.io/changelog/sprites-2-0-is-generally-available/). The feature set was announced on 15 December 2026. Confirm available capacity before creating resources.
2. Connect a **dedicated Box demo account** with only permission-cleared content. Authorize B alone. A can use a local recording. Avoid granting C any connectors.
3. Follow [Fly's connector discovery guide](https://docs.fly.io/sprites/sprites-2/connectors). On B, check `sprite-env connectors list` and use the configured gateway and usage example. The gateway adds the credential. Do not put a Box key, access token or refresh token in app code, browser storage, screenshots or environment files.
4. Let Jo opt in to one collection. List items, handle pagination, compare provider IDs and versions, download one new supported clip and index it. Filtering to a folder is an app choice. [Fly's Box connector](https://fly.io/sprites/ecosystem/) requires broad read/write permission even for reads. It is not a folder-scoped grant. Check the name or label policy carefully.
5. Current gateway limits are **64 MiB per download response** and **50 MiB including multipart overhead per upload**. Range downloads are available for larger files. Chunked uploads are unsupported. Keep fixtures under 30 MiB and exports comfortably below the upload limit. For the first version, state the size limit before import. Do not truncate a large clip silently.
6. Verify a real gateway call on B, demonstrate that A and C lack B's access, and retain a redacted receipt. Separate an empty collection from denied access, throttling, a stale connection or a failed download. Leave originals untouched. New versions require re-indexing and fresh approval.
7. If export is added, save to a destination authorized by the receiving owner. The default setup gives **only B** a Box connection. A can download an explicitly approved keepsake locally. If A also wants Box export, configure a separate A connection and owner permission. Never route A's private video through B for convenience.

If Box access is genuinely unavailable, use owner-selected local files and a real Sprites model connector such as OpenRouter for bounded planning, or opt-in Deepgram for locating spoken phrases. Verify that the connector is enabled and actually used at runtime. The [connector catalogue](https://fly.io/sprites/ecosystem/) describes availability, scopes and billing. Explain the change and stop claiming Box prize fit until it works. The official requirement for at least one connector still applies.

| Partner | Add only for this purpose | Limit |
| --- | --- | --- |
| Deepgram | Find the words “you kept it” in A's recording and propose the correct time. | Explicit consent before sending audio. Prerecorded HTTP transcription is supported. Gateway availability varies. Do not assume streaming access. |
| WorkOS | Handle real participant sign-in if the challenge requires it and time permits. | Application-level clip permissions still need to be enforced. |
| Pinecone | Search a much larger set of opted-in semantic scene descriptions. | No need for a hosted vector index to estimate an audio offset. Keep private data local by default. |

### Time and money

[Fly's pricing page](https://fly.io/pricing?view=full) listed three total Sprites and one Fly user on Free, with $5 monthly usage after adding a card and $1 welcome credit without one. Existing Sprites count toward the cap. Usage can become billable. Verify the actual account, available credit, budget and provider subscriptions before spending. No approval to buy services comes from this plan.

Illustrative compute only — 30 **combined** CPU-hours × $0.0385 plus 30 GiB-hours × $0.021875 is **$1.81** rounded. This excludes storage, bandwidth, retries, model inference and transcription. Storage persists while asleep at the cold rate. The earlier planning range was $2–18 total, assuming small clips, modest model calls and available credits. It is an estimate, not a cap. Track actual usage. Stop scheduled scans and clean up test data when no longer needed, while keeping the promised judge demo available through review.

## 9. The player and the two people using it

Use Taste for the design, implementation and review. The film should be the first thing a visitor understands. Use original or permission-cleared footage, a near-black viewing surface, quiet type, high-contrast controls and a warm accent drawn from the footage. Keep technical details behind **How we found this**. The landing experience can be a real playable example.

### A. Requester's view

- Open on one real clip. The person filming is audible and absent from the picture. Provide a play button, captions, current time and an obvious **Find another view** action beside the playhead.
- On selection, show a small editable interval around the current moment. A prompt such as “I'd like to see the person filming” is optional. Show the chosen collection partner, what matching shares and whether the search will continue.
- Give specific feedback based on facts. “No similar sound yet.” “This video has no sound.” “Box needs to reconnect.” “Waiting for a reply.” Do not show B's filename, thumbnail, list of recordings or explanation for a decline.
- After release, **Show both sides** opens the approved overlap. Keep playback continuous where the current time is in bounds. Label each angle by perspective, such as “Dad's phone” and “Across the room,” using owner-approved labels.
- The evidence drawer shows the approved portions on one clock, measured lag, what was checked, what the owner confirmed and media provenance within permitted scope. Label any post-approval timing adjustment. Do not show a fake probability or imply that matching verifies authenticity.

### B. Contributor's view

The private review should answer “Who is asking?”, “What will they actually receive?” and “What happens if I say no?” Show Jo's own preview with the permitted question and recipient. Let Jo play the exact excerpt with sound, shorten either end, mark the wrong moment, decline or approve **Share 6 seconds with Alex**. Update the label to the actual duration. The requester cannot operate these controls in a real session.

If the chosen person is absent, let Jo say so. A valid audio match does not entitle Alex to see the clip. Keep separate controls for permission to export. Default to no export. Decline should be easy to find and never trigger another request for the same wish.

### C. The reveal

On desktop, place two large views side by side. On narrow phones use stacked views or one large view with a clearly labelled angle switch. Preserve orientation and faces rather than blindly cropping portrait clips. Use one master clock, one seek bar and one audible stream. Keep captions aligned to the audible track. A draggable divider is optional and must have a keyboard alternative.

Treat A as the master during the approved interval. Let the player map A time to B's zero-based excerpt. Wait until both players can start. Synchronize play, pause, seek, replay and buffering. On seek, align both before resuming. If one stalls, pause both. Measure drift against decoded frame presentation time where supported. Correct a persistent large discrepancy, and avoid hard seeking on every frame. Stop the dual view precisely at the approved boundary. If synchronization is unreliable, render a combined preview from approved inputs and keep the source toggle as an inspection tool.

Give visible focus, keyboard play and seek controls, labelled buttons, adequate contrast, captions, status announcements and reduced motion. Never rely on sound, dragging, animation or color alone. Test browser autoplay restrictions with a user-initiated play. Verify a narrow mobile viewport, a laptop viewport and keyboard-only use. During the key reveal let the real expressions carry the story.

## 10. Build sequence

The deadlines below are proposed project milestones for a solo builder. If starting late, preserve the order and remove extras. Recheck the daily partner announcement before deciding what to add.

| Day | Main task | Proof by end of day |
| --- | --- | --- |
| Dec 26 | Capture fixtures, run the first spike, connect Box and confirm deployment limits. | Offset math, positive and negative recordings, gateway read and go/no-go note. |
| Dec 27 | Implement local feature extraction and matching on separate roles. Deploy A, B, C and service grants. | No raw audio on C. A genuine denial between services. Measure a match on the deployed path. |
| Dec 28 | Add persistent wishes, tool policy, scan cursor, scoped jobs, deduplication and scheduled wake. | An initial miss survives restart and becomes a review after a late Box upload. |
| Dec 29 | Build private review, exact excerpt rendering, authorization, delivery and common playback. | Two separate sessions complete an approval, a trim and a refusal. |
| Dec 30 | Polish viewer and mobile behavior, error states, accessibility and technical evidence. | A first-time viewer understands the first 30 seconds. Optional export only if the core works. |
| Dec 31 | Run the benchmark, adversarial cases, sleep and repeat tests. Finalize a public sample flow and README. | Reproducible numbers, cleared assets, clean deployment, working unauthenticated sample link if offered. |
| Jan 1 | Retest on a fresh browser, record the real demonstration, review partner requirements, share and submit with the user's authorization. | Links validated before the target time. Preserve submission confirmation. |

## 11. Validation that earns the claims

### Fixture design

Keep tuning recordings separate from the evaluation set. Collect 20 positive trials with usable overlapping sound and 20 negatives where no acceptable match should be returned. Vary recordings, rooms, devices and start orders where possible. If several tests come from one take, report that dependency. Do not describe 20 cuts of one take as 20 independent events.

For each trial, record the true source pair, whether the selected instant is covered, a timing reference determined independently by manual inspection, expected visible subject if known, whether the file was altered, and permission to publish. Keep ground truth out of the application search path. Include wrong filenames, stripped dates, re-encoding, off-axis microphones, partial overlap, room noise, quiet speech and competing matches. Measure timing using an identifiable event in both recordings. Exclude the calibration clap from the search window where possible.

Compare the exact same queries against a baseline that selects the closest capture timestamp and another that uses the simple local waveform method. Report missing timestamps separately. Compare the baseline and feature matcher on eligibility, top choice, incorrect matches, abstentions, timing error, latency and processing cost. Test a single crowded candidate pool too. Pair-by-pair classification alone does not measure whether the right recording ranks first.

### Acceptance targets, all unmeasured

| Check | Target | Record |
| --- | --- | --- |
| True overlap retrieval | At least 18 of 20 usable queries return the correct top candidate covering the selected instant. | Count missing results as misses. List failures by cause. |
| Negative trials | 0 of 20 unrelated or insufficient-evidence queries incorrectly accepted. | Separate uncertain suggestions from accepted results. A small sample cannot establish a zero real-world error rate. |
| Timing accuracy | Absolute error under 100 ms for accepted supported cases. | Median and worst error against independently labelled timing. |
| Warm search | Under 3 seconds for the small pre-indexed demo collection. | Collection size, audio duration, repeated timings and p95. Report cold wake, download, indexing, approval and rendering separately. |
| Release controls | Zero unauthorized excerpts and zero out-of-bounds media. | Inspect the delivered file outside the player. Test intended recipient, wrong user, expired and revoked approval. |
| Persistence | A real scan after sleep creates one review when one new match appears. | Wish ID, job timestamps, item versions, duplicate runs and resulting review count. |
| Experience | A new viewer can say who filmed each angle and why the second view exists. | Try with at least two people if available. Ask what they think was generated. Correct the demo if anyone thinks AI made Dad. |

A recording of the same broadcast in two rooms is a special ambiguity test. Acoustic similarity can be genuine even when physical events differ. Route it to human review or abstain and never claim that the two people were together based on that sound.

### Required failure drills

- **No other camera** — no result, an invitation to keep looking and no invented imagery.
- **Right time, wrong view** — Jo sees the same event but Dad is outside the frame. Jo rejects the candidate. No clip reaches A.
- **Close but wrong** — repeat the same words during two takes. Do not use transcript similarity as proof of simultaneous capture.
- **Before approval** — in A's authenticated session request playback. Expect denial and zero B media bytes. Repeat as a different user after approval.
- **Trim** — place distinctive visual and spoken markers just outside the permitted boundaries. Decode the delivered file. Neither marker may be present.
- **Consent changes** — replace a source after preview, revoke during rendering, repeat approval, retry an old job and try a stale playback link. No new unauthorized delivery.
- **Interrupted scan** — stop and resume between download and indexing. No lost wish, skipped version, duplicate notification or duplicate chargeable model loop.
- **Bad input** — reject an unsupported codec, an unreadable file, missing audio and an oversized import with specific, recoverable messages. Bound decoder runtime, memory and file size. Never treat content or filenames as instructions.
- **Access failure** — disconnect the connector in a controlled test environment or simulate the error in integration tests. A failed scan must never appear as a completed search with no matches.
- **Public demo isolation** — a new visitor gets independent sample state. Closing or resetting one session cannot change another visitor's choices or access private integrations.

Publish the test manifest for cleared samples, methodology, runtime versions, relevant configuration, observed results, failures and redacted logs. Distinguish real deployment checks, controlled fixtures and simulated error tests. Never replace missing measurements with the targets in this document.

## 12. The 90-second demo

Prepare one pre-indexed story for the immediate reveal and a **different** saved wish for the live late-arrival test. Label them clearly. Start the second wish before the demonstration, show its actual history and choose a small new file. Do a timed rehearsal. If wake or indexing is slow, show the real elapsed time in a clearly marked cut. No simulated success, hidden hand-entered offsets or fake progress bars.

| Time | What happens on screen | Suggested narration |
| --- | --- | --- |
| 0–8 s | Play A's view. Paper tears, the recipient looks up and the camera operator laughs. Caption the laugh. | “You can hear Dad laughing. He's filming, so you can't see him.” |
| 8–16 s | Select the laugh and press **Find another view**. Run the actual query over indexed features. | “Someone else had a phone out. Can we find those same few seconds?” |
| 16–23 s | Show B's separately authenticated review. Preview the candidate, trim and approve. | “Jo found the same moment. She decides which seconds to share.” |
| 23–30 s | Press **Show both sides**. The paper tears once. Dad laughs in view on the right. Hold the frame long enough to read his expression. | Let the shared sound play. Avoid narration over the reveal. |
| 30–44 s | Scrub backward, switch angles and open the alignment evidence. Show that the start times differ. | “Two real recordings. We lined up the sounds and checked the actual picture.” |
| 44–60 s | Show the deployed Sprite roles, a real denied archive read and a declined sample request. | “The matching service receives sound features. The owner chooses the excerpt.” |
| 60–82 s | Open the second wish that was waiting. Introduce the new Box recording, run the actual scan and show a single new private review. | “This wish was saved yesterday. The recording just arrived.” Use the real date and trigger. |
| 82–90 s | Return to the first pair. Replay the moment from both sides. Show the project name. | “For everyone who was always behind the camera.” |

**Judge interaction.** Offer a cleared sample with a real choice of source moment, one close decoy, one unmatched clip, adjustable approval and a reset. Make it possible to decline and verify that nothing plays. Mark switching between the two sample roles as a simulation of the two people. Run real matching, permission checks and rendering behind it. Provide a separate recording of two actual sessions if the public sandbox simplifies sign-in. Do not require a judge to connect personal storage just to understand the example.

**Narrative honesty.** If no family archive is available, use “We filmed this scene twice at the same time, on two phones.” Never pass a staged scene off as a recovered childhood recording. Only use “my dad” or “the first time I've seen this” if true. The two shots should share an unmistakable physical and audible cue. Avoid a soundtrack that could hide timing mistakes.

## 13. Submission pack

### README outline

1. One-line pitch, 90-second video and interactive sample link.
2. Three-step walkthrough with a success, a refusal and a late discovery.
3. Diagram of the actual deployed services, which service calls Box and where each kind of data goes.
4. Reproducible local setup, fixture-generation or recording instructions, Fly setup, connector policies and automation configuration. Include tested commands and versions.
5. An explanation of what the agent chooses, what is enforced in code and what only a human can decide.
6. Timing convention, evaluation manifest, measured results against baselines, failures and supported inputs.
7. Privacy boundaries, operator access, third-party processing, deletion and revocation limits, demo reset, usage costs and cleanup.
8. Credits, permissions, dependency licenses, known limitations and the build dates. Keep private recordings, provider keys, identifying logs and deployment secrets out of the repository and commit history.

### Draft submission description

> Countershot is a personal agent that looks for another recording of a moment you care about, even if the recording arrives later. It matches shared sounds across Fly Sprites, asks the owner for the few seconds you need and plays both real views together.

### Draft social post

> You can hear the person behind the camera laughing. What if someone across the room caught their smile?
>
> Countershot finds the same moment in two real recordings and asks permission to share just those seconds.
>
> Built on @flydotio Sprites for Hack-mas.

Use these only after the described features work. Attach the real demo and adapt the tag to the platform. Recheck the live submission form for partner-specific questions. The builder should approve publication and submission. This document grants no authority to publicly share footage, send messages, connect personal accounts or purchase services.

## 14. Risks, cuts and fallback

The biggest risk is **availability of a useful second angle**. No algorithm fixes a camera that was never there. A second camera might have recorded the same sound while pointing at the floor. The immediate demo is feasible with two deliberately placed devices. Demand for a long-running family service still needs field testing on consented, naturally occurring recordings.

| Risk | Decision |
| --- | --- |
| The same scene sounds too different across phones. | Test a longer authorized window and multiple landmarks. Restrict the supported case to close-range, unedited clips. Keep the negative tests. |
| A good match has the wrong person. | Human confirmation is mandatory. A matching time alone can never authorize release. |
| Too few candidate clips to justify semantic search. | Drop vector search. A small reliable index and one compelling saved wish are enough. |
| Connector or model fails. | Preserve the pending job. Use the verified connector alternative in section 8 if needed. Never show local files as a live Box call. |
| Three roles take too long to orchestrate. | Reduce optional features first. A two-Sprite version can have B compare A's authorized feature query locally and send back an approved excerpt. Update the architecture, privacy claims and tests to reflect that change. |
| Full archive access feels invasive. | Demonstrate with a dedicated account and explicit opt-in collection. Show the actual connector scope before connecting. Do not suggest a folder filter provides provider-level isolation. |
| False matches spoil the story. | Show an honest refusal. A credible failure is better evidence than a confident mistake. |

### Decision to switch

If a short, focused second attempt still cannot align independent phone recordings reliably, or there is no permission-cleared second view to demonstrate, tell the builder what failed before changing the product. Do not abandon the project for a transient Box setup issue. If the real blocker is access to footage, first try a new two-device scene with consenting adults.

**Fallback — Aftercut.** A personal agent takes a short edited clip, finds the longer original in an authorized archive using sequences of visually similar frames and lets the user watch what happened immediately after the edit. Drag the playhead beyond the old end and reveal a real continuation. This requires the longer source recording. It cannot recover anything after the original camera stopped. Prove it on one compressed excerpt, two similar takes and a missing original. Reuse Box import, the persistent wish, provenance, consent and player. Replace cross-device sound matching with visual subsequence alignment. [CutMatch](https://cutpointlabs.com/workflow-guides/match-reference-edit-original-source-footage/) is relevant precedent for professional edit reconstruction.

The third finalist, **Fire Drill**, would restore personal backups into a disposable environment and test what survived. It has a good infrastructure story but a weaker immediate emotional reveal. It is outside Countershot's build scope. Do not divide the week across multiple entries.

## 15. Definition of done

### Product

- [ ] Someone unfamiliar with the concept can explain why a second camera is necessary after seeing the first 30 seconds.
- [ ] A real two-device clip pair aligns without pre-entered offsets or trusted capture dates. The viewer can play, pause, seek and switch perspectives without echo.
- [ ] An unmatched request can be saved, cancelled and expired. A late Box upload creates one review for a prior wish after a real wake.
- [ ] A separate owner can preview the exact excerpt, trim it, deny it or authorize it for a named recipient. The recipient never receives the unapproved remainder.
- [ ] The app distinguishes silence, no match, weak evidence, missing visual subject, a technical failure and lack of permission.

### Engineering and trust

- [ ] The running agent and its decision history are visible on real Sprites. At least one genuine runtime connector call can be verified.
- [ ] Service boundaries, owner sessions, denied access, stale approval, revocation and cleanup have been exercised. Any simplified boundaries are documented.
- [ ] Measurements, baselines and actual failures are published. Synthetic timing tests are labelled separately from independent recordings.
- [ ] The public demo contains only cleared assets. No real provider credentials, personal files or private media links appear in the repo, logs or screen recording.
- [ ] The experience works on a phone and a laptop, with captions, keyboard controls, visible focus and reduced motion.

### Delivery

- [ ] Live rules, eligibility, daily challenge requirements and form deadline rechecked.
- [ ] Code link, working sample, setup guide, architecture, test results and short demo verified from a fresh browser session.
- [ ] User has approved any external publication. Social post includes the demo and tag. Submission contains the code, demo and description. Receipt saved before the deadline.

---

**First instruction for the next build session:** Read this document and any project instructions. Check what has changed since 26 December. Start with the two-device timing experiment in section 4. Report which real inputs were used, the first measured offset, a negative result and the Box connector status. If the evidence supports the idea, carry the smallest complete flow through to real approval and synchronized playback before adding anything else.
