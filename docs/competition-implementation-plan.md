# Countershot competition implementation plan

**Draft for review · December 29, 2026 · Hack-mas**

Dad is filming you opening a present. You hear him laugh, but you can’t see his face. You pause the video and ask, **“Can I see Dad when I opened this?”**

You can close the app without knowing who else was filming or where they put the recording. Later, Countershot finds the same instant in a video from across the room. Its owner checks that Dad is visible and approves a few seconds. You press **Show both sides** and see him laughing, still holding the phone.

That’s the promise of [IDEA.md](../IDEA.md). The live [Hack-mas](https://fly.io/hackmas/) demo should give judges that experience using the actual story in the licensed footage. If nobody recorded the reaction, Countershot can keep looking or end the search. It can’t create the missing view.

## Decisions and remaining checks

The product scope includes all three experiences. Someone alone can discover overlaps or ask for a specific moment. Private event members can find each other’s angles with permission. A judge can try both sides of a live discovery without an account. The schedule below proposes which parts to deliver first.

| Planning question | Agreed direction | What still needs proof |
| --- | --- | --- |
| What can judges try immediately? | Open a fully populated personal sample account. Explore discoveries, search recordings, revisit a wish or review a clip in any order. | Verify live searches and background work, measure cost per visit and confirm that two visitors can make opposite decisions independently. |
| How does each person control their collection? | Connect Box once. Choose one folder, several folders or all videos the account owns. Joining an event lets the agent search that area privately for the event. | Test independent authorization, offline refresh and disconnection with two accounts. Show both the access Box grants and the narrower scope the app enforces. |
| How can judges verify work done while away? | Let the visitor close the tab and return to the same wish. | Show a timestamped history linking the wish, Box arrival, worker trigger, Pinecone search and review. Distinguish an immediate job from a scheduled wake. |
| Which recordings will carry the story? | Use real views of one moment with a reaction visible only from the second angle. | The Vazquez balloon reveal is the leading creative candidate. Public use and provider processing remain unconfirmed. The approved meeting sample is a technical reference. |

## What to protect before the deadline

The agreed priority is the strongest entry for the grand prize. The test of the product is whether a stranger can **cause a discovery, see how it happened and understand who controlled the footage**. A judge should be able to do that alone without signing up, providing a video or connecting a personal account.

| Priority | Deliverable | Evidence worth showing |
| --- | --- | --- |
| Protect first | A real search on a Sprite, an initially missing recording, a saved wish, an actual Box arrival, live Pinecone retrieval and owner review | Close the tab. Return to the same wish and one review. An unrelated arrival cannot unlock a clip. |
| Protect first | Personal discovery and multimodal search | Find an overlap without a wish. Use a fresh description of a sound or visible action to locate an instant. Change the wording and see the evidence. |
| Protect first | The reveal | One camera opens into two synchronized views, with original sound, captions and an unmistakable missing reaction. A decline leaves only the original. |
| Protect first | Isolation, cost controls and recovery | Two judges can make opposite decisions. Restarting a worker preserves a wish. At capacity, offer a retry time. Never substitute a simulation. |
| Next | Product use beyond the demo | A person connects their own Box collection, searches alone, then joins a private event. Demonstrate a real household with independent accounts if verified. |
| Finish as capacity allows | General event onboarding | Multi-person audiences, guest links, QR codes, passwordless email, notifications, phone batches and broader phone formats. |

**Proposed deadline tradeoff.** Prove the discovery journey for a bounded, licensed collection and two clearly labeled participant roles first. Keep the full product scope below. Show general self-service access, scale and phone support only to the extent they pass real tests. The competition journey must exercise the same search, consent and playback logic as the product.

## The experience judges should get

### A fully populated personal sample account

**Try with sample recordings** opens the ordinary signed-in home in a temporary, isolated sample account. Give judges a direct link to that same destination. Label the sample and the current role. All sections are available immediately, with no registration, upload or guided sequence. Use one prominent, playable moment to draw attention to the missing reaction. Let the visitor ignore it and explore freely.

| Area | What a judge can do on arrival |
| --- | --- |
| Home | Play the featured original, move the playhead or ask a question in their own words. Leave the second angle out of the featured preview. |
| Discoveries | Open a verified overlap the agent found on its own. Inspect the evidence or run a fresh search at another instant. |
| Library | Browse the sample owner's cleared recordings, including unrelated takes. Search any supported moment. Never list another participant's originals. |
| Events and wishes | Open an existing private event. Revisit a saved search that has yet to find a match, add a recording as the contributor or create a new wish. |
| Inbox | Preview a separate pending cut, change its duration, approve or decline it, then inspect the result from the other role. |

**Prepare the collection, then run the agent.** Provision sample profiles, event membership and licensed recordings in advance. Use real scans to produce the initial discovery, a completed miss to create the waiting wish and a separate match to create the review. Label these as prepared sample activity with their actual times. Keep every visitor's searches, decisions and new arrivals live and independent. Reuse only cleared source assets across visitors. Never invent matches, counts, approvals or elapsed time.

**Preserve the surprise.** Use different moments for the featured question, the waiting wish and the pending review. The missing recording for a waiting wish stays outside its search area until a real arrival. Enforce access to other people's clips on the server, including thumbnails and captions. Allow free browsing of the sample owner's own library.

| Path | Starting state | What the judge tests |
| --- | --- | --- |
| **Find the other angle** | The judge acts as one owner with several cleared recordings, including a counterpart and an unrelated clip. | Run a fresh search at the selected instant. If verified, offer **Show both sides** without a role switch. This demonstrates personal discovery. |
| **Try a late arrival** | Enter an existing private event with two labeled roles. The counterpart is absent from the searchable collection. | Resume the waiting wish or save a new miss, add a recording through Box and see the original wish resume. The contributor must review and approve before the requester can watch. |

**Example pending permission.** Begin with the parents and a gold balloon. Ask “What did everyone do when the balloon popped?” Replay from just before the pop with the family alongside the parents. The second angle should answer the question even with sound muted.

**Release check.** The [footage research](footage-research.md) identifies the Vazquez and Scott recordings as permission-dependent. Keep them out of the hosted experience, provider processing and public bundle until each intended use is cleared. Link each approved excerpt to its source, permitted uses, credits, captions and digest. Check permissions separately for any decoy. If clearance is unavailable, use another approved pair and write the question to match its actual content.

### Live event challenge

Give the judge a real choice between two recordings to add. One sounds plausible but belongs to a different take. The other captures the same moment. The judge can try either order. The server never receives an answer key.

| Screen | What the visitor does | What the system must prove |
| --- | --- | --- |
| First frame | Play one short, captioned view. See **Find the other angle** and an editable question about the actual scene. | No account wall, second angle, stock montage or infrastructure dashboard spoils the reveal. |
| Choose a moment | Ask in their own words. Inspect the suggested instant and adjust it with the playhead. | The suggestion has a time and an observable reason. If uncertain, offer candidates or ask the user to mark it. |
| Remember | Search the authorized collection and select **Keep looking** after a genuine miss. | Persist the wish, its allowed interval and deadline. Show the next check and a way to cancel. An outage is an interrupted search. |
| Change the outcome | Switch to the labeled contributor role and choose **Add to Box** for a cleared source. Close the tab if desired. | A real file arrives. An independent job checks the version, updates the index and reopens the same wish. A bad take leaves it waiting. |
| Decide | As the contributor, preview the actual cut, trim it and approve or decline for a named viewer. | The requester sees no private preview. Show that the visitor is playing both roles. No claim of a human responding remotely. |
| Reveal | Return as requester and select **Show both sides**. Replay the instant, focus either camera or withdraw permission as the owner. | One clock and one soundtrack. The second angle starts and ends inside the approved cut. Withdrawing halts access. |
| Inspect | Open **How it was found**. | Show the actual trigger, elapsed times, query outcome, verified offset and decision for this session. Hide other accounts, paths, private candidates and provider IDs. |

**Acceptance test.** One visitor starts in the inbox and declines a cut. Another starts in the library and finds a new match. Both can return to their work after closing the tab before expiry. Resetting one account restores its prepared starting state, invalidates its old links and leaves the other visitor’s account unchanged.

### Visual and accessibility direction

Follow the [visual reference](../DESIGN_REFERENCE.md) and [existing interface guide](../web/DESIGN.md). Preserve Fraunces, Instrument Sans, cobalt actions, the red time marker and dark playback surface. Use the original recording as the visual focus. Let the still, question and chosen instant carry through waiting, review and playback.

- **Public opening and home.** Change `Entry.tsx` and `Dashboard.tsx` so a visitor can try a discovery immediately. Signed-in users see their most relevant discovery, a question field and active wishes. Keep setup, library and inbox available through navigation.
- **Wish and review.** Reuse `RequestMoment`, `FollowUp`, `ReviewCut` and `ReviewActions`. Show the selected time, editable range, audience and exact duration beside the image. A trim clears prior confirmation. Keep decline and cancellation easy to find.
- **Playback.** Extend `BothSides`, `MomentThread` and `Evidence`. Place views beside each other on wide screens and stack them on narrow screens. Keep the subject uncropped. Preserve the playhead on focus change and show the second view immediately with reduced motion.
- **Review with Taste.** Inspect 320, 390, 768, 1024 and 1440 px, then a physical phone and laptop. Check keyboard return, screen reader status, captions, large text, touch controls, stalled media and orientation changes. Make the first 30 seconds understandable with audio muted.

## What changes in the architecture

The [current plan](../specs/001-find-another-view/plan.md) separates the requester (A), recording owner (B) and sound comparison (C). Keep the existing private services, the hosted workspace and the [isolated sample](../server/sample-main.ts) separate. The current sample forbids live connectors. The [previous private trial](results.md#10-private-live-run-2026-12-29-utc) used generated signals and needed operator help before its final automated retry.

| Boundary | Proposal | First verification |
| --- | --- | --- |
| Public demo | Give a dedicated demo Sprite a narrow API and only cleared materials. Separate each visitor’s requester, owner and comparison stores, Box input folder, Pinecone namespace, media and job history. Use a bounded number of slots. | Prove separation with two visitors, restart, reset and stale links before opening access. The demo cannot reach family accounts. |
| Workspace | Add owner-only search to the private library. Keep the existing login and pair paths working. Introduce events and membership as separate records. | One person can find another recording they control before inviting anyone. |
| Owner archive | Store the account binding, authorized roots, exclusions, source versions, consent revision and progress under that owner. | Changing the account, moving a parent folder or revoking consent prevents use of stale results. |
| Matching | Keep timed sound comparison separate from the personal search index. Pinecone receives opaque sound features within the authorized scope. | A semantic guess can propose an instant. Only sound verification can align two cameras. Only a person can release an excerpt. |

### Live session and job contract

1. Assign a visitor a short-lived secure session and a server-selected slot. Bind every action to its session generation, current role and consent revision. Accept cleared source choices only. Never accept arbitrary paths, provider identifiers, recipient IDs outside the event or credentials from a visitor.
2. Adapt the dependency injection pattern in [local-cluster.ts](../server/local-cluster.ts). Require actual gateway clients in live mode and fail startup on a fixture ranker. Verify the [Pinecone binding](../server/integrations/pinecone.ts) against a dedicated demo environment. Never loosen the private allowlist or reuse private grants to make the demo work.
3. Persist the upload intent before writing a cleared input to Box. Confirm its exact version and reconcile a lost response before retrying. Use a separate input operation. The existing keepsake exporter writes to an excluded output folder.
4. Queue a scan after confirmed arrival. Run it independently of the browser with durable leases, retries and a recovery schedule. A scheduled reconciliation also catches missed arrivals. Use the existing 15-minute private schedule for a separate sleep-and-wake proof. Label queue triggers and scheduled wakes accurately.
5. On every retry, verify the session, ownership, source version, permissions and deadline. Deduplicate by session, wish, version and consent revision. A completed miss may wait. Weak evidence asks for input. Incomplete scans retry. Decline, expiry or cancellation stops that wish. No closed wish may produce another review.
6. Expire sessions and deny old links immediately. Remove temporary media, mappings and provider records and verify absence. Confirm an authorized Box cleanup route before recycling a folder. If cleanup cannot be confirmed, quarantine the slot, cap new admissions and report the actual status.

**Resume test.** Save a miss, add a clip, close the tab and interrupt the worker during indexing. Reopen in the same browser before expiry. The original wish must have exactly one review, or an honest pending or error state until it recovers. Repeat with cancellation and prove zero reviews.

## Discovery, intelligence and permission

### Search without organizing files

Offer **All videos I own**, **Selected folders** or **One folder** for Box, with subfolders and future arrivals included. Offer individual exclusions. Guests can choose several phone videos in one visit. A phone picker grants access only to selected uploads.

The current [Box scanner](../server/integrations/box.ts) skips folders, and the [scan job](../server/agent/scan.ts) ordinarily exits without a saved wish. Add a resumable inventory job independent of wishes. Filter metadata before downloading, verify ownership, parent chain and pinned version, skip output folders and deduplicate overlapping roots. Do not assume a shared file belongs to the account. Save each folder cursor. A partial scan cannot establish deletion.

Process each new version once. Compare it with prior eligible recordings, exclude the source and identical copies, and merge adjacent verified windows with consistent offsets. Flag possible edits of the same camera. Test two real angles, three simultaneous cameras, repeated sounds, silence, a moved folder and a newly arrived clip. Show progress while indexing. A partial inventory cannot justify saying nothing matched.

**Connection test.** The [private connector](deployment.md#cost-and-budget-limits) currently has broad read/write reach on one configured account. Distinguish provider permissions from the smaller search area enforced by Countershot. Prove two independent owners can connect, refresh while offline and disconnect independently. If Fly onboarding cannot do that for ordinary users, assess per-user [Box OAuth](https://developer.box.com/guides/authentication/index) with read-only discovery and separately authorized export. Keep live demo connectors in their own environment. No shared personal credential.

### Ask in ordinary language

For example, “When did everyone laugh after the guess?” should bring up a short list of real instants with reasons such as a spoken phrase, a burst of laughter or a visible reaction. Use language that fits the selected footage.

1. Build private, timestamped evidence for speech, sound events and visual actions or objects. Reuse captions when available. Sample frames and examine short sequences near candidate actions. Preserve visual-only hits for personal browsing. A silent clip cannot establish synchronized playback under the sound contract.
2. Search each source of evidence independently and combine results. Let the user confirm or move the proposed instant. A vague description can have several good answers. Never identify a relative automatically, invent a reaction or treat a smile as proof of how someone felt.
3. Use [retrieval](../server/agent/retrieve.ts) to rank authorized sound windows and [comparison](../server/media/compare.ts) to verify alignment and competing timings. Preserve the existing bounded expansion and refusal rules. Keep exact media bounds and release decisions outside model control.
4. **Measure before choosing a model.** Test spoken, audible and visible cues, paraphrases and absent events on cleared clips. Compare against captions alone. Record accuracy, cold start, processing cost per minute and cost per query. For the demo, precompute authorized evidence once per version and run each new question and match live. Label preparation honestly.
5. The [existing planner](../specs/001-find-another-view/contracts/agent-media.md) accepts a tiny signal summary. Add separate permission for a named provider, selected frames, audio excerpts, transcripts, question text where needed, retention and withdrawal. A requester cannot opt another owner in. Keep raw media out of the comparison service. If permission is absent or AI fails, keep manual selection, local audio matching and ongoing wishes usable. Mark unavailable capabilities clearly.

### Private events and guest access

A host creates a private event and invites family or friends. **Joining authorizes automatic discovery across that member’s entire chosen search area for this event.** Explain this before joining. Members can participate without sorting videos into an event folder. Use sound, permitted visual evidence and dates where available. Only the owner sees candidate footage before approval. Keep other members’ searches, filenames, thumbnails and counts private. Membership, external AI, playback and permanent saving are independent permissions.

- On approval, show the precise clip and named viewers. Resolve “everyone” to current member IDs. Reconfirm if membership changes during review. A late joiner needs fresh approval. The existing [group sharing model](../server/group-sharing.ts) requires unanimous approval and ties viewers to contributors. Add per-clip audiences for events and preserve prior group behavior.
- Build each viewer’s timeline using only authorized angles. If two people approve and a third declines, keep the two. If a grant changes during playback, stop within the existing two-second lease and allow reopening still-authorized views. Recheck permissions on every read.
- Leaving an event or narrowing access invalidates affected jobs, previews, grants and search records. Reject late worker results. Preserve independent personal permissions. A permanent Box save is a separate, previewed decision with read-back verification. Explain that revocation cannot retrieve a file already delivered.
- A revocable event link or QR code starts enrollment. Guests can select multiple phone videos without a Box account or password. Collect the guest’s name and verify their email through a short-lived sign-in link. Keep established password accounts intact and require proof before linking identities. Send private, opt-in discovery notices without thumbnails or sensitive detail. A guest who closed the browser can use a fresh private link to review, approve, decline or withdraw a clip. Recheck identity, membership and clip permissions on return.
- Reuse [personal imports](../server/personal-library.ts) with per-file progress, retries and duplicates. Start with supported H.264/AAC MP4s under 30 MiB and the existing 128 MiB account quota. Validate portrait, interrupted batches, unsupported HEVC and quota failures on real phones before broadening support.

## Delivery calendar and exit tests

All dates below are Pacific time. These proposed checkpoints cover the competition sprint. The broader product will take longer. Work on `main` in PowerShell. Respect existing uncommitted changes. Reconcile the [task list](../specs/001-find-another-view/tasks.md) and contracts before changing any behavior they currently forbid.

| When | Work in dependency order | Exit test and decision |
| --- | --- | --- |
| Dec 29, first work block | Clear one footage pair and a decoy first. Identify additional cleared moments for the populated account. Check actual spend, demo credentials, separation, cleanup and AI capacity. Start model evaluation on authorized material. | Verify two independent sound tracks, visible payoff, timing below 100 ms, decoy refusal and permission for each intended use. Confirm there are enough distinct moments to populate the account. |
| Dec 29, second block | Build the smallest live path using the existing wish, review and player. Add session isolation, a real Box input action and a durable queue. | A stranger’s choice changes the result. A closed tab does not stop discovery. Record a complete trace and cost. |
| Dec 30 | Add proactive indexing, solo suggestions, question-to-instant search, adjustable selection, private review and the reveal. Start the scheduled sleep test early. | A new paraphrase finds the right instant. The wrong clip produces no approval. One scheduled arrival produces one review without operator help. |
| Dec 31, morning | Exercise repeat visits, cold starts, simultaneous sessions, expiry, revocation and cost limits. Add the smallest real event only when core checks are green. | Two visitors reach opposite outcomes. The same stale link cannot open either visitor’s replacement session. A new event member gains no earlier clips. |
| Dec 31, afternoon | Freeze a candidate, run evaluation and device checks, capture the demonstration and check the captions. | Fix blockers, rebuild, repeat affected checks and record the final build identity. Keep failed runs in the evidence. |
| Jan 1, by 16:00 | Verify public links, licensing, final instructions, entry eligibility and actual spend. Prepare the authorized post and submission. | A fresh browser can complete the experience. Leave time before the official deadline for corrections. Keep the demo available through judging within budget. |

**If behind**, cut extra events, additional sources, onboarding polish and export UI from the competition walkthrough first. Keep the decisions above in the product roadmap. If the live chain, media rights or cost controls fail, report the affected capability as blocked. No fixture substitution, fabricated activity or unapproved spend.

## Evidence and release checklist

### Footage and cost come first

- Review [The Balance Corpus](https://zenodo.org/records/19853626) for a guessing-game reaction and [CoMind](https://comind.ethz.ch/) for a shared action seen from different viewpoints. Both are leads. No specific new excerpt is cleared. Verify the source license, processing, participant rights, separate audio, captions, music, attribution, edits and public distribution for every chosen excerpt. The [current release](release.md) covers only the listed meeting sample.
- A second view must reveal something missing from the first. Run the matcher on the exact proposed excerpts before committing the story. Keep permission records private and keep evaluation footage separate. If the original family scene is unavailable, tell the story the recordings actually support.
- The [entire event budget](deployment.md#cost-and-budget-limits) is **USD 10 before credits** across both months. The current allocation reserves USD 6 for private Sprites and USD 4 for remaining services. Measure current usage and reserve the cost of keeping the app online through judging. Reallocate within the cap before adding compute. Paid inference is unapproved.
- Measure a cold run, repeated searches, transfers, indexing, retries and cleanup. Set a conservative allowance per visitor. Admit only as many sessions as the remaining spend, clean slots and provider quotas support. Add a watchdog for the actual demo build, a stop date and a kill switch. The existing sample watchdog does not cover it.

### What counts as passing

| Test | Required evidence |
| --- | --- |
| Search | Follow [SC-002, SC-003 and SC-010](../specs/001-find-another-view/spec.md). At least 18 of 20 held-out positives retrieved in the top 20 and at least 18 correct final proposals. Zero accepted negatives out of 20. Every accepted supported offset below 100 ms absolute error. |
| Speed | At least 95 of 100 prepared searches correct in under three seconds under SC-004. Report cold wake, import, inference, live arrival, human review and playback separately. Do not promise a 30-second live result. |
| Multimodal quality | Proposed minimum for a demo claim is a held-out set of 12 prompts, three each for speech, nonverbal sound, visible action and absent events. Require at least eight of nine real moments in the top three and all three absences handled without asserting a match. State the small sample size. |
| Autonomy | One original wish survives sleep. A scheduled check finds a later Box version and produces one review. Repeat, interrupt and cancel. Show no duplicates or reviews after cancellation. Keep queue and scheduled evidence distinct. |
| Privacy | Zero unapproved media, thumbnails or captions. Inspect cut boundaries. Verify cleanup under SC-005. Check outsider, late joiner, revoked, deleted, moved and replaced sources. Confirm no model call after opt-out. |
| Silent opening | The captions name both cameras, explain what the other recording reveals and identify who approved the excerpt. |
| Release | Reproduce from clean inputs. Compare build IDs and configuration across applicable targets, including the new demo. Exercise verified saves privately and retain the existing sample isolation test. Redact identities, raw queries, file paths, tokens and credentials. |

Run the existing PowerShell-compatible npm commands after implementation, in order. Use `npm ci` in the clean verification checkout, then `npm run build`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:contract`, `npm run test:integration`, `npm run test:infra` and `npm run test:browser`. Add focused tests beside existing search, resume, discovery, release, workspace and sample tests. Implement and validate the missing evaluation and benchmark scripts before claiming T174–T179. The package entry alone does not prove they run.

## Submission story

**Pitch.** Countershot remembers a moment you want to see from another angle. When another recording arrives, it finds the same instant by sound and asks the owner to share just those seconds.

| Video time | Show |
| --- | --- |
| 0–10 s | The original shot, the missing reaction and the question. |
| 10–30 s | Show the approved reveal with the sound off. Caption the original and second camera and identify who approved the excerpt. |
| 30–55 s | Replay how it happened. Show the initial miss, an unrelated take, the saved wish and a real later Box arrival. Label any cut in elapsed time. |
| 55–75 s | Show the Sprite job, Pinecone candidates, timing check and owner trimming the exact seconds. Include a real refusal or cancellation. |
| 75–90 s | Replay the reaction. Invite the judge to choose the next recording in the live session. |

Recheck the [official rules and deadline](https://fly.io/hackmas/) before release. Prepare the code link, live demo, captioned video, short description and a public post tagging `@flydotio`. The official cutoff is before midnight PST on January 1, 2027. Verify all links signed out. Obtain explicit authorization for publication, posting and submission. Record the receipt, monitor through judging, then retire demo access and temporary records.

**Decisions to verify during implementation.** The exact footage, available infrastructure, permission for provider processing, model quality, email delivery and measured visitor capacity remain unresolved. Resolve each with the tests above before relying on it. No vendor, budget increase or public release has been approved by this plan.
