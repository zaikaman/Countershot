# Countershot

**For the person who was always behind the camera.**

A personal agent that remembers a moment you care about, looks for a second recording of it, and asks the other owner for permission to show you just the part you missed.

**One project for Fly, Pinecone and Box.** Alex picks the laugh. Jo adds a recording to Box hours later. An agent wakes, searches by sound through Pinecone, checks the timing and asks Jo what Alex can see. They watch the moment together. If they both agree, Jo can keep those seconds in Box.

| Handoff | Detail |
| --- | --- |
| Project | `D:\Countershot` on Windows |
| Revised | 27 December 2026 · private release and sponsor evidence |
| Stage | Design and research only. No app, accounts, deployment, recordings, benchmarks or permissions have been set up by this handoff. |
| Goal | Compete for the [Hack-mas](https://fly.io/hackmas/) Grand Prize and demonstrate both sponsor connectors in the same story. Award decisions belong to the judges. |
| Working assumption | One builder with coding agents, two consenting participants or two roles played by the builder, two phones, a small budget and seven calendar days. Verify what is actually available. |
| First deliverable | A repeatable test that finds a real second angle, gets its timing right and refuses an unrelated clip. |
| Product decision | Build Countershot only. The immediate reveal is the first milestone. A real late arrival, live retrieval and a separately authorized save complete the entry. |

### Where to start

| If you are working on… | Read |
| --- | --- |
| The idea and contest | [1. Story](#1-what-it-does) · [2. Event and competition](#2-what-we-are-trying-to-win) · [3. Scope](#3-scope-for-the-week) |
| The first working version | [4. First four hours](#4-first-four-hours) · [5. Matching and timing](#5-how-to-find-the-same-moment) · [6. Agent behavior](#6-agent-behavior-and-state) |
| Deployment and experience | [7. Permissions](#7-who-can-see-what) · [8. Engineering](#8-engineering-plan) · [9. Player and review](#9-the-player-and-the-two-people-using-it) |
| Execution and proof | [10. Schedule](#10-build-sequence) · [11. Tests](#11-validation-that-earns-the-claims) · [12. Demo script](#12-the-90-second-demo) |
| Shipping | [13. Submission](#13-submission-pack) · [14. Risks and fallback](#14-risks-cuts-and-fallback) · [15. Done checklist](#15-definition-of-done) |

Use PowerShell for shell work. Never use `rg`. Work on main. Use `design-taste-frontend` for UI design, implementation and review. Preserve the [design reference](DESIGN_REFERENCE.md) and accessibility requirements. Write clear, simple English.

**Build handoff.** Read the [specification](specs/001-find-another-view/spec.md), [plan and file ownership](specs/001-find-another-view/plan.md), [discovery and export contract](specs/001-find-another-view/contracts/discovery-export.md), [quickstart](specs/001-find-another-view/quickstart.md) and [ordered tasks](specs/001-find-another-view/tasks.md). Those details govern implementation. Record results separately. This brief contains targets and examples.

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
6. Mum can keep her short clip in Box. If you both agree to save both sides, you each review the finished film before Mum saves it. Either person can say no.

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

- Build during December 26, 2026 through January 1, 2027. The [entry form](https://docs.google.com/forms/d/e/1FAIpQLSfyfa0GMCBakU0rt54H54aFKYaVroS7R0yL96fNtbItREuRxg/viewform) closes **January 1 at 11:59 pm Pacific**. Aim for 4 pm Pacific. Recheck the live deadline before release.
- Check geographic eligibility, Fly account status and [Fly terms](https://fly.io/legal/terms-of-service/). The FAQ allows separate projects. We are entering **one**.
- Run a personal agent on Fly.io Sprites and exercise at least one Sprites connector. Our private deployment uses **both** Box and Pinecone through Fly. The form asks which connectors were used. Identify each and show its real operation.
- The [event page](https://fly.io/hackmas/) lists $2,500 for the Grand Prize, $1,500 for Box and AirPods Pro 3 for Pinecone. Check [Fly's sponsor announcement](https://x.com/flydotio/status/2135801102008205576), partner updates and the form before submission. No combined award, score, special rubric or bonus for API count is assumed.
- Use the [Pinecone partner video](https://youtu.be/Uo7tIQUFHnk) as inspiration for searching audio with two signals. The strongest evidence will be what happens on a real noisy recording and what happens when two takes sound alike.

### Evidence behind the choice

[Hacksgiving](https://fly.io/hacksgiving/) used the same basic Sprite and connector requirements. [Fly's results announcement](https://x.com/flydotio/status/2127958114662314462) reported over 300 entries. The public [Airlock repository](https://github.com/FilippoGalli001/airlock) describes the grand prize winner's two isolated Sprites, real connectors, deterministic checks and a drill visitors could run. [Commander Commander Commander](https://x.com/eliseworthy/status/2127244158264086872), a personal tabletop opponent with memory, placed second. A radio station for a single listener won the special award. The repository was inspected. The previous live drill was not independently run.

Our judgment is that a memorable human story, meaningful use of recently shipped infrastructure and a result judges can verify are strong bets. They are **inferences**, not published scoring rules.

| Goal | What the judge should be able to verify |
| --- | --- |
| Personal agent | Make a wish, leave the session, add a clip and see the agent resume the same job without retyping anything. |
| Runs on Sprites | Show the actual deployed roles, persistent state after wake and a scheduled run with its timestamp. |
| Pinecone | Show the matching window among decoys, then show how a competing timing can overturn the result. Compare sparse, dense and fused searches. |
| Box | Show the new source discovered after sleep, one replacement invalidating its old cut, and a separately approved film read back from a different folder. |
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

1. Establish that independent devices can agree on a moment. Test both gateways early with disposable data.
2. Build the smallest working reveal. Alex asks, Jo sees the right time, trims and approves, Alex plays both sides. Repeat with a wrong view and a decline.
3. Replace the local search fixture with the live private path. Index authorized windows, retrieve candidates and check all competing timings. Prove a saved wish resumes after a real Box arrival.
4. Add the separate decision to keep an excerpt or a combined film. Verify the actual file in Box. Keep ordinary playback independent.
5. Give judges a safe sample and dated proof of the private run. Freeze the build before scoring.

### Boundaries

One pair, one selected Box input folder, a separate private output folder and normal-speed H.264/AAC MP4 files below 30 MiB each. Start with short, independently recorded family scenes and original sound. Never scan a whole account automatically. Skip identity detection, generated views, transcript search, a social feed, native apps, payments, external alerts and extra partners. A model is optional. The agent's useful work must survive without one.

## 4. First four hours

**Question that can kill the project:** Can two different devices, facing opposite ways in a real room, produce enough common sound to match the right clip and line up the reaction?

| Time | Work | Exit evidence |
| --- | --- | --- |
| 0–30 minutes | Confirm the brief, devices, permissions, available Sprites, cost and dedicated Box and Pinecone connections. | List what can be tested and what can be shown publicly. |
| 30–75 minutes | Record several paired takes with different start times and distances. Include voices, wrapping paper, laughter and one visible clap for measuring timing. Keep unrelated takes too. | Two real views of a clear reaction. One pair where the other camera misses the person. One take with no counterpart. |
| 75–150 minutes | Decode mono audio, compare short windows using normalized cross-correlation and plot the strongest lags. Establish the sign using a known synthetic shift. Verify a pair without relying on the clap. | Source IDs, estimated offset, overlap, runner-up and independently checked timing error. |
| 150–210 minutes | Test quiet and confusing takes. Start the [two gateway checks](specs/001-find-another-view/contracts/discovery-export.md#prove-the-gateways-first) with authorized disposable data. | Record refusals and genuine operation receipts or named blockers. |
| 210–240 minutes | Compare against timing by date. Record the technical decision and unfinished external checks. | Continue local work after the timing gate. Keep live evidence open until verified. |

A usable first signal is three independently recorded positive pairs aligned within 100 ms and three clear negatives refused. Treat this as permission to keep testing. The larger acceptance suite is in section 11.

**Recording brief.** Use two phones, or one phone and a laptop camera, with consenting adults. One person films the unwrapping while a second camera includes the first person's face and phone. Record 20–40 seconds. Start B several seconds before A, then swap the order on another take. Make the important action readable without sound. Avoid a TV or a song in the hero recording. Shoot separate hard negatives. A cut-down copy of one file tests offset math but cannot prove independent capture.

If the story is staged, call it a staged example recorded on two devices. A builder alone can prop up a second device and film the act of recording. A personal claim about a parent is appropriate only if it really happened.

## 5. How to find the same moment

### Start with a small, explainable baseline

Use FFprobe to inspect duration, stream start times, orientation and audio availability. Normalize timestamps to a common local media clock for each file. Extract a mono 16 kHz PCM working copy with FFmpeg for analysis. Preserve original video presentation timestamps, including any delay between audio and video. Analyze a bounded region around the selected moment. Use a consistent sample rate, suppress constant offsets and normalize levels. Reject silent or near-constant windows.

For the first few clips, compare a normalized audio envelope at a low sample rate to find possible positions, then refine in short windows at higher resolution. Compare a candidate against several parts of the request. A single spike from a clap or one repeated phrase is weak evidence. The [SyncSink implementation](https://github.com/JorenSix/SyncSink) and [published research on user-generated video alignment](https://zenodo.org/record/268407/files/icassp17rev.pdf) are useful technical references. Check licenses before reusing code. SyncSink lists AGPL-3.0.

### Move from local proof to separate archives

The agent does the expensive reading when a clip arrives. Jo's Sprite extracts short sound patterns from the new recording once. Imagine a rip of paper, two quick taps and a laugh. It makes two descriptions for each overlapping eight-second section.

- **Sparse** records which particular pairs of sound peaks occurred. Distinctive details can separate similar takes.
- **Dense** groups the peaks into a short list of broader sound patterns. It might help when the microphones sound different. Measure whether it does.

B stores these descriptions in Pinecone under opaque IDs. Only B can map one back to a file and time. For a search, C turns Alex's permitted sound keys into the same kinds of descriptions. B asks Pinecone to combine the two rankings and return likely sections. Alex's query stays out of the stored index.

C checks whether events in each proposed recording line up at one consistent time difference. B checks for a competing explanation across the remaining collection. If the real winner was missed by retrieval, widen the ranked list once, then report uncertainty if still missing. Never accept an unreturned clip. A shared song can fool the sound test. Jo still needs to see the person.

This avoids re-downloading and decoding every video on each request. The small first release still checks all eligible timing patterns to catch false matches. Report measured latency including that work. See the [search contract](specs/001-find-another-view/contracts/discovery-export.md#search-and-verify).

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

A restores the original source clock only after approval. On the wire the request starts at zero. In this example A keeps its origin of 5 seconds, C measures a shift of 10.4 seconds, and Jo returns a start 1 second into the request. See the [wire convention](specs/001-find-another-view/contracts/agent-media.md#wire-coordinates).

### What machine learning should do

Use deterministic rules for timing, consent and access. An optional model on A may suggest the next permitted analysis window from a small approved summary. Never send media or ask it to identify Dad. Validate the choice, bound cost and fall back to local policy. See [model modes](specs/001-find-another-view/contracts/agent-media.md#optional-model-on-a).

## 6. Agent behavior and state

### One complete example

Alex selects eight seconds around the laugh. Jo's folder contains two decoys. A completed search finds no match. Alex chooses **Keep looking for 7 days**. Both browsers close. Jo adds a new video to Box. The next scheduled scan indexes that version, finds a candidate through Pinecone and verifies its timing with C. Jo sees one review, confirms Dad is visible and trims to six seconds. Alex watches both views. A repeated scan creates nothing. Jo then asks to save both sides. Alex approves sending the finished film to Jo. Jo checks the same bytes before saving to Box.

### Suggested state transitions

| State | Trigger and work | What the user sees |
| --- | --- | --- |
| Draft | Choose source, moment, partner and scope. | “Find another view of these 8 seconds.” |
| Searching | Extract features, look for evidence, retry a better authorized window at most twice. | “Checking for the same sounds.” |
| Waiting | No credible candidate. Keep the wish only if requested. | “No match yet. I'll check new clips until 2 January.” Use the real expiry date. |
| Needs input | Silent audio, very similar candidates, missing account access or insufficient scope. | One specific action such as “Pick a louder part” or “Reconnect Box.” |
| Private review | B sees their own excerpt and recipient. A sees only the permitted status. | “Check what Alex will receive.” |
| Approved | Commit a grant for the exact file Jo already reviewed. | “Preparing playback.” |
| Ready | Verify delivery and grant validity, then play. | “Show both sides.” |
| Declined, cancelled, expired or revoked | Stop work and release no further media. Invalidate pending deliveries. | “This view isn't available.” Keep the other owner's reason private. |
| Retryable error | Save progress, do bounded backoff and check permissions again before resuming. | “The archive couldn't be reached. Next check at …” |

Declining the wish ends the request. Declining a keepsake ends just that save. Avoid asking about the same clip again through repeated scans. If B merely marks “wrong moment,” discard that candidate and search any remaining authorized alternatives. A dismissed technical error must never become an approval. Distinguish “nothing matched” from “the archive could not be checked.”

### Tool and job contracts

These are proposed internal operations. Implement them as small typed functions or handlers. Avoid a generic model-controlled shell.

| Operation | Inputs | Outcome and constraint |
| --- | --- | --- |
| `create_wish` | Session owner, source version, selected instant, permitted interval, paired party, goal, expiry | Persist immutable scope and identifiers. Confirm any goal text B will see. |
| `scan_collection` | Local collection, cursor, item budget | List through connector, enqueue new versions, persist cursor after durable work. Restrict to opted-in items. |
| `index_clip` | Collection scope, pinned version, extractor version | Persist timed keys on B and reconcile window IDs in Pinecone. |
| `find_overlap` | Active query and corpus revision | Retrieve windows, verify timed evidence with C and check rivals before proposing. |
| `queue_review` | Candidate, requested interval and recipient | Deduplicate. Only the owning side can resolve the opaque ID to a file. |
| `review_excerpt` | Authenticated B, preview version, exact interval, recipient, rights and decision | Human action only. A change to source, bounds, recipient or playback rights requires fresh review. |
| `deliver_excerpt` | Recipient, action, release and version | Recheck both owners, relay only the reviewed cut and stop on denial. |
| `save_keepsake` | Separate save revision and exact final decisions | Write once to Jo's approved destination and verify by read-back. |
| `cancel_or_revoke` | Actor and request or grant ID | Stop future access, invalidate jobs and purge controlled temporary copies. Explain limits for saved copies. |

Persist jobs in SQLite on each durable owner Sprite. A small scheduler or an incoming event can drive the same idempotent worker. Use short transactions, a unique job key, a lease for interrupted work, bounded retry counts and a terminal state. Suggested key for indexing is collection + provider file ID + version + extractor version. Suggested key for reviews is wish + candidate version + interval + recipient. Include session or pair scope in every lookup. Keep UTC timestamps and display the user's zone.

Start with a scheduled scan every 15 minutes during the demo period, plus a manual **Check now** that calls the same worker. Use [Sprite automations](https://docs.fly.io/sprites/sprites-2/automations) to wake sleeping workers. Poll for results on open or refresh. Do not rely on an in-memory background loop surviving sleep. Do not pretend a manual refresh was a scheduled discovery. Show one real scheduled run in the evidence.

## 7. Who can see what

### Proposed deployment

```text
Alex → A  requester, wish, player        Jo → B  contributor, review, save
       A → C  relative query                  B → C  features and verification
       A → B  request, approved reads         B → A  status and active checks
       A → B  consented composite only        B → Box and Pinecone via Fly
                         C replies to callers only
```

Use three persistent Sprites in one Fly organization. Each browser talks only to its own app. The public sample runs separately with cleared fixtures and no private connections.

### Service permissions to configure and verify

| Caller | Allowed target | Denied by design |
| --- | --- | --- |
| A | B's exchange, C's query listener, optional approved model | B archive, Box and Pinecone |
| B | C's comparison listener, A's narrow status listener, both authorized gateways | A archive and owner session |
| C | Reply to authenticated calls | Provider access, originals, owner services |
| Owner browser | Its own authenticated app routes | Other owner's files, candidate previews, approvals or unrestricted media URLs |
| Public judge | A new isolated sample session, two explicitly labelled sample roles | Production accounts, real family archives, uncontrolled uploads and connector configuration |

[Service grants](https://docs.fly.io/sprites/sprites-2/internal-network) restrict named listeners. Also check the caller, pair, revision, recipient, action, deadline and object in the app. Inspect deployed labels and keep private data out of sample builds.

Use [per-service URLs](https://docs.fly.io/sprites/concepts/services) deliberately. Private URLs require Fly access by default. For real participants outside the organisation, expose only an app-authenticated entry point. A public URL alone does not authenticate anyone. For a one-builder demo, separate browser profiles with separate test identities are enough. Keep the owner-only preview inaccessible from the other profile. Put the fixture-only demo in a separate namespace with no path to real files. Prefer running the entire judging deployment on cleared sample materials only.

Apply [egress policies](https://docs.fly.io/sprites/sprites-2/egress-policies) after installing dependencies. Test that the necessary internal services and gateway still work. Show a benign allowed and denied connection using your own services. Make the test reproducible. Configuration screenshots alone do not prove the boundary.

### Privacy rules that change implementation

- Pair users explicitly. Let each select a collection and opt into comparing timed features. Explain that acoustic fingerprints can reveal similarities and may be sensitive. Limit comparisons to the active pair. Remove the query when the search expires. Remove indexed sections when their version or collection permission ends.
- A sends bounded timed keys to C. B receives an untimed query for Pinecone. Treat features as sensitive. Keep mapping, files, account details and names out of the search provider. No B candidate information goes to Alex before release.
- B previews the actual cut and hears its audio before release. Show the recipient, start, end, duration, sound included and expiry. This decision grants playback only. A must approve sending the finished film to B before B can review both sides.
- Trim and **re-encode** the approved interval on B. A player cropping a full file would leak the rest. Strip location tags, source names, extra streams, chapters and unapproved subtitle tracks. Check frame and audio boundaries including encoder padding. Send the exact final file that B reviewed. Never release the original as a fallback.
- Bind approval to the preview digest, source version, time range, recipient, purpose, rights and earliest expiry. A relays the cut through B on demand. Check every action and read, including buffered replay. Lose contact and playback stops within the two-second lease.
- Deny immediately on closure and verify removal of obsolete app copies and indexed data within 15 minutes. Record overdue cleanup and retry. Seven days is the default wish duration. Scans run every 15 minutes, maintenance every five.
- Saving is a separate choice. An approved file in Jo's Box remains there after revocation. Explain that before sending any new media. A screen recording, user copy or provider backup cannot be recalled by Countershot.

## 8. Engineering plan

### Stack and ownership

Use TypeScript, React 19, Vite, Node 24, Express 5, SQLite per role, FFmpeg and FFprobe 8 and fft.js. Preserve `AI_MODEL`, `AI_API_KEY` and `AI_BASE_URL` as optional server settings on A. The [plan](specs/001-find-another-view/plan.md#authoritative-path-manifest) owns the path list and [data model](specs/001-find-another-view/data-model.md) owns recovery rules. Keep recordings, secrets, review data and ground truth out of public code.

| Runtime | Durable responsibility |
| --- | --- |
| A | Source, goal, bounds, expiry, next attempt, receipt and any explicit composite decision. No durable B clip. |
| B | Box observations, local features, index mapping, private review, immutable cut, playback grants, export decisions and reconciliation. |
| C | Scoped timed query, revisions and expiry. Candidate batches are transient. |
| Public Vercel + Heroku | Independent, disposable sample sessions. Clearly label local retrieval and role simulation. No provider credentials or saves. |

### Two connectors in one loop

1. Discover both [Sprites connectors](https://docs.fly.io/sprites/sprites-2/connectors) from B. Use dedicated test accounts. Verify deliberate denials from A and C. No direct provider keys.
2. Box requires broad read/write permission. Show the difference between that and the app's narrower choice of folder. Page through direct children, verify current version and membership, stream only authorized new or changed files and recheck before use.
3. In Pinecone isolate each collection and consent generation. Verify document writes, search visibility, scope filtering, retrieval and deletion. A move, replacement or withdrawal immediately retires the old version and blocks its grant. Never trust a cached hit alone.
4. For a combined save Jo first authorizes the render. A produces a temporary preview using only the approved overlap and Alex's sound. Alex reviews and explicitly allows transfer to Jo. Jo reviews the identical result and approves a new file in a different private folder. For Jo's excerpt alone, Jo separately approves saving the already reviewed cut.
5. Read the upload back and verify it against the approved bytes. Keep a private receipt. Never overwrite, publish a link, index the output or blindly repeat an uncertain upload. Follow the [full contract](specs/001-find-another-view/contracts/discovery-export.md) for bounds, retries, withdrawal and evidence.

### Time and money

[Fly's pricing page](https://fly.io/pricing?view=full) listed three total Sprites and one Fly user on Free, with $5 monthly usage after adding a card and $1 welcome credit without one. Existing Sprites count toward the cap. Usage can become billable. Verify the actual account, available credit, budget and provider subscriptions before spending. No approval to buy services comes from this plan.

Budget for compute, storage during sleep, bandwidth, provider operations, retries, public hosting and any model calls. Track actual usage. Stop unnecessary schedules and remove temporary resources after the agreed judging period.

## 9. The player and the two people using it

Use Taste for the design, implementation and review. The film should be the first thing a visitor understands. Use original or permission-cleared footage, a near-black viewing surface, quiet type, high-contrast controls and a warm accent drawn from the footage. Keep technical details behind **How we found this**. The landing experience can be a real playable example.

### A. Requester's view

- Open on one real clip. The person filming is audible and absent from the picture. Provide a play button, captions, current time and an obvious **Find another view** action beside the playhead.
- On selection, show a small editable interval around the current moment. A prompt such as “I'd like to see the person filming” is optional. Show the chosen collection partner, what matching shares and whether the search will continue.
- Give specific feedback based on facts. “No similar sound yet.” “This video has no sound.” “The search could not finish.” “Waiting for a reply.” Do not show B's filename, thumbnail, list of recordings or explanation for a decline.
- After release, **Show both sides** opens the approved overlap. Keep playback continuous where the current time is in bounds. Label each angle by perspective, such as “Dad's phone” and “Across the room,” using owner-approved labels.
- The evidence drawer shows the approved portions on one clock, measured lag, what was checked, what the owner confirmed and media provenance within permitted scope. Label any post-approval timing adjustment. Do not show a fake probability or imply that matching verifies authenticity.

### B. Contributor's view

The private review should answer “Who is asking?”, “What will they actually receive?” and “What happens if I say no?” Show Jo's own preview with the permitted question and recipient. Let Jo play the exact excerpt with sound, shorten either end, mark the wrong moment, decline or approve **Share 6 seconds with Alex**. Update the label to the actual duration. The requester cannot operate these controls in a real session.

If the chosen person is absent, let Jo say so. A valid audio match does not entitle Alex to see the clip. Keep separate controls for permission to export. Default to no export. Decline should be easy to find and never trigger another request for the same wish.

### C. The reveal

On desktop, place two large views side by side. On narrow phones use stacked views or one large view with a clearly labelled angle switch. Preserve orientation and faces rather than blindly cropping portrait clips. Use one master clock, one seek bar and one audible stream. Keep captions aligned to the audible track. A draggable divider is optional and must have a keyboard alternative.

Use A as the master during the approved interval. Map A to B's zero-based excerpt once. Pause both on a stall, align before resume and stop at the exclusive end. If correction fails, stop and explain. Rendering a durable film requires its own decision.

Give visible focus, keyboard play and seek controls, labelled buttons, adequate contrast, captions, status announcements and reduced motion. Never rely on sound, dragging, animation or color alone. Test browser autoplay restrictions with a user-initiated play. Verify a narrow mobile viewport, a laptop viewport and keyboard-only use. During the key reveal let the real expressions carry the story.

## 10. Build sequence

Use the [task dependency graph](specs/001-find-another-view/tasks.md#dependencies-and-execution-order). IDs are stable. New work is inserted where needed. Protect time for filming, hosted checks and submission.

| Gate | What must be true |
| --- | --- |
| T025 | Real timing and negatives pass. Launch both connector probes early and resolve any live blockers before deployment. |
| T082, T105, T119 | A correct local proposal, an independently verified limited release and synchronized playback work in order. |
| US4 + US6 | A changed Box file resumes a real wish through Pinecone after sleep. Verify stale hits, denied access and measured retrieval quality. |
| US7 | Jo can keep either approved output. Both parties can block the combined film. Inspect actual Box bytes. |
| US5 and release | Judges can try a safe sample. Reconcile all deployed builds and collect evidence before publishing. |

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
| Warm search | At least 95 of 100 correct prepared outcomes under three seconds on ten 20–40 second clips. | Include live provider calls and rival checks. Report cold wake, import, indexing, review and render separately. |
| Candidate retrieval | Correct source window in first 20 fused hits on at least 18 of 20 positives before expansion. | Report sparse, dense, fusion, expansions and exhaustive verification side by side. |
| Save | Each approved format produces one verified file. No unexpected writes. | Check decoded bounds, withdrawal, conflict and a lost upload response. |
| Release controls | Zero unauthorized excerpts and zero out-of-bounds media. | Inspect the delivered file outside the player. Test intended recipient, wrong user, expired and revoked approval. |
| Persistence | A real scan after sleep creates one review when one new match appears. | Wish ID, job timestamps, item versions, duplicate runs and resulting review count. |
| Experience | At least two first-time viewers can explain both cameras and who granted permission after the first 30 muted seconds. | Ask what they think was generated. Correct any confusion. |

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

Start with the payoff. Show the waiting and the machinery only after viewers understand the wish. Use cleared recordings. Mark any staged roles, time cuts and simulated steps.

| Time | Picture and words |
| --- | --- |
| 0–7 s | Dad's phone shows the present. Caption the laugh. “I can hear Dad. He was always behind the camera.” |
| 7–16 s | Alex selects the laugh. Cut to Jo across the room with a second phone. “Jo filmed it too.” |
| 16–30 s | Jo trims and approves six seconds. Show both views in sync. “There he is.” Leave the reaction on screen. |
| 30–43 s | Rewind to a separate saved miss. Close the browsers. Show Jo adding a real file to Box. Label the elapsed time. |
| 43–57 s | Show the scheduled Sprite wake, the original wish and the new top windows among decoys from the actual Pinecone response. Show the measured time shift. |
| 57–68 s | Show a wrong view or a refusal and the blocked playback request. Return to the successful wish. |
| 68–83 s | Jo requests a keepsake. Alex checks and allows the film. Jo confirms and opens the verified copy in Box. |
| 83–90 s | “Two phones recorded this. Both people chose what to share.” Give a short link to the interactive sample. |

## 13. Submission pack

- In the public GitHub README put the demo link, two-sentence pitch and a three-step judge walkthrough first. Include the architecture, setup, cleared fixture rights, privacy limits, actual results and failures. Separate the public exercise from private service evidence.
- Show a dated chain of evidence for a single wish. Include one Box version, Pinecone window rank, measured shift, approval, unique save and verified read-back using safe aliases. Supply a refusal, cross-scope denial and verified removal alongside it. Publish no private footage or provider payloads.
- Test the public demo URL, repo and social post signed out. With approval, post the demo on X, Bluesky, LinkedIn or Reddit tagging `@flydotio`. Enter the post URL, public GitHub repo, public demo URL, contact details, agent name, description and both verified connectors in the [live form](https://docs.google.com/forms/d/e/1FAIpQLSfyfa0GMCBakU0rt54H54aFKYaVroS7R0yL96fNtbItREuRxg/viewform). Use the optional note to direct judges to the private-run evidence. Retain the submission receipt privately.

### Draft submission description

Countershot remembers a moment you missed and looks for it in another person's recordings, even if their video arrives days later. It searches by sound through Pinecone, asks the owner which seconds to share and lets both people approve a film to keep in Box.

### Draft social post

“I could hear Dad laughing behind the camera. I wanted to see him.” Two phones caught the same moment. Countershot found the other view and asked before sharing it. Built for Hack-mas on @flydotio Sprites with Box and Pinecone. [Add the verified demo link.]

Use that line as dialogue in a labelled staged example unless it is a true personal story. Publish only claims the release actually demonstrates.

## 14. Risks, cuts and fallback

The biggest risk is **availability of a useful second angle**. No algorithm fixes a camera that was never there. A second camera might have recorded the same sound while pointing at the floor. The immediate demo is feasible with two deliberately placed devices. Demand for a long-running family service still needs field testing on consented, naturally occurring recordings.

| Risk | Decision |
| --- | --- |
| The same scene sounds too different across phones. | Test a longer authorized window and multiple landmarks. Restrict the supported case to close-range, unedited clips. Keep the negative tests. |
| A good match has the wrong person. | Human confirmation is mandatory. A matching time alone can never authorize release. |
| A dense signal adds noise. | Show sparse-only and fused results honestly. Revisit the ranking on development data and retest on new held-out examples before changing it. |
| A gateway operation is unavailable. | Keep the wish or save pending. Verify the route and account, document the blocker and continue independent local tests. Never mislabel a simulation. |
| Delivery time runs short. | Cut the optional model, extra examples and visual polish first. Keep timing, permission, both live connectors and the late reveal as the target. Disclose any missing evidence. |
| Full archive access feels invasive. | Demonstrate with a dedicated account and explicit opt-in collection. Show the actual connector scope before connecting. Do not suggest a folder filter provides provider-level isolation. |
| False matches spoil the story. | Show an honest refusal. A credible failure is better evidence than a confident mistake. |

### Decision to switch

If a short, focused second attempt still cannot align independent phone recordings reliably, or there is no permission-cleared second view to demonstrate, tell the builder what failed before changing the product. Do not abandon the project for a transient Box setup issue. If the real blocker is access to footage, first try a new two-device scene with consenting adults.

Only if the whole release is already proven, consider **Find the rest of this memory** as a future mode. A short excerpt could locate its longer original in the same owner's opted-in collection. It requires that original to exist. Keep it outside the release, task list and contest pitch.

## 15. Definition of done

- [ ] Independent real devices, correct instant, credible negatives and full measured results meet the [success criteria](specs/001-find-another-view/spec.md#measurable-outcomes).
- [ ] Three private Sprites exercise both connectors with real service denials. One late arrival yields one review after a scheduled wake.
- [ ] Demonstrate Pinecone window retrieval, candidate verification, competing evidence and deletion of retired data. Account for all observed versions.
- [ ] Jo approves an exact playable cut. Decline, stale permission, expiry, revoke and cleanup work. The public exercise stays isolated.
- [ ] Demonstrate a separate save for each format and a blocked combined save. Independently verify the finished bytes in Box.
- [ ] First-time viewers understand the muted reveal. Verify release IDs, costs, public links, posting approval, submission receipt and follow-up ownership.

**First build session** — Read the plan and tasks, inventory real inputs and permissions, then start the two-device proof. Report a measured offset, a refusal and each gateway's actual status. No checkbox above is evidence until tested.
