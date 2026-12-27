# Feature Specification: Countershot — Find another view

**Feature Branch**: `main`

**Created**: 2026-12-26

**Status**: Draft

**Input**: [Countershot product brief](../../IDEA.md), especially sections 1–9, 11–12 and 15.

Alex hears Dad laugh behind the camera. Alex wants to see that laugh in a video Jo recorded across the room. Countershot looks for the same few seconds in recordings the two people have chosen. Only Jo can confirm what is visible and release a clip. If a recording arrives later, Alex can still get an answer.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Find the moment by sound (Priority: P1)

As Alex, I want to pick a moment in my video and ask for another view, even when the two phones started recording at different times.

**Why this priority** — Finding the right instant and refusing a misleading match are the first tests of the idea.

**Independent Test** — Use two independently recorded views with misleading dates, a similar take and an unrelated clip. Compare the proposed moment in Jo's private preview with a timing reference kept out of the search. Repeat with the correct recording removed.

**Acceptance Scenarios**

1. **Given** two linked owners who opted in, **When** Alex pauses at the laugh, chooses **Find another view**, edits the interval and confirms what Jo may read, **Then** only the permitted interval and collection participate in the search.
2. **Given** Jo has yet to opt in, **When** Alex tries to search, **Then** no comparison occurs. Jo can see the account permissions, collection limits and retention terms before deciding.
3. **Given** a clear shared sequence of sounds, **When** the search finishes, **Then** Jo can review the corresponding seconds and Alex sees only “Waiting for a reply.”
4. **Given** similar words in a different take or a match elsewhere in the video, **When** the sound cannot place the selected instant, **Then** Countershot withholds the match and offers Alex a different interval or a chance to keep looking.
5. **Given** a completed search with no counterpart, **When** Alex leaves without saving, **Then** no ongoing search remains and no substitute view appears.

---

### User Story 2 - Decide exactly what to share (Priority: P1)

As Jo, I want to see who is asking, check my own footage and decide whether to share just the part I am comfortable showing.

**Why this priority** — Permission to search never entitles Alex to see Jo's recording.

**Independent Test** — Start with a proposed eight-second cut in Jo's session. Put a visible sign and a spoken word just outside a six-second trim. Inspect the file Alex receives independently of the player. Repeat with a refusal and with a different recipient.

**Acceptance Scenarios**

1. **Given** a pending review, **When** Alex tries to preview, approve or play it, **Then** Alex gets no footage or decision controls. Jo alone sees the preview, recipient and permitted question.
2. **Given** Dad appears in the clip, **When** Jo trims both ends, checks the final picture and sound, confirms the subject and selects **Share 6 seconds with Alex**, **Then** only Alex can play that cut. Neither outside marker is present.
3. **Given** the wrong moment or a missing subject, **When** Jo marks the problem, **Then** that candidate is dismissed privately and other eligible candidates remain possible. **When** Jo declines the entire request, **Then** it ends without another prompt or disclosure of the reason.
4. **Given** approval, **When** the source changes, permission expires or Jo revokes it during preparation or after delivery, **Then** pending delivery and subsequent attempts to open or replay the old clip fail, even when the player already holds the whole cut.
5. **Given** a declined cut or an expired pairing, **When** the reviewer checks both owners' storage and comparison records after the cleanup deadline, **Then** the declined preview is gone, expired permissions leave no associated sound patterns or controlled copies, and both originals remain unchanged.

---

### User Story 3 - Watch both recordings together (Priority: P1)

As Alex, I want to see the gift open and Dad laugh at the same time, with one continuous soundtrack.

**Why this priority** — The value is seeing a real reaction in context.

**Independent Test** — Start with an approved pair. Play, pause, seek, switch views and replay on a laptop and a narrow phone. Repeat with a keyboard, muted sound and reduced motion.

**Acceptance Scenarios**

1. **Given** the laugh at 8.2 seconds in Alex's video and 13.6 in Jo's, **When** Jo shares seconds 11.4 through just before 17.4 from a request for seconds 5–13, **Then** choosing **Show both sides** plays seconds 6–12 of Alex's video. Both views reach the laugh 2.2 seconds into the shared clip.
2. **Given** both views are playing, **When** Alex seeks or one view stalls, **Then** both wait for the same moment before resuming. Switching angles keeps the time, captions and single soundtrack. Jo's view ends at the approved boundary.
3. **Given** a portrait recording playing with sound muted, **When** Alex uses the player and opens **How we found this**, **Then** the action, sound cues, two perspectives, timing difference and Jo's confirmation are understandable without hearing the clip.

---

### User Story 4 - Keep looking after I leave (Priority: P2)

As Alex, I want to save a request, called a wish, so a recording Jo adds later can help without my having to search again.

**Why this priority** — A saved wish makes a later discovery possible once immediate matching and consent work. It is required for the first release.

**Independent Test** — Start with a saved miss and close both sessions. Add one matching recording to Jo's chosen Box collection. Observe a scheduled check after sleep, interrupt processing, resume and repeat the check.

**Acceptance Scenarios**

1. **Given** an unfulfilled wish with a visible deadline, **When** the next scheduled check finds the new version after wake, **Then** the original wish produces exactly one private review. Reopening, retrying and selecting **Check now** create no duplicates.
2. **Given** Box becomes unavailable, **When** a check fails, **Then** Jo sees the retry time or an action to restore access. Alex sees an incomplete check. Restoring access resumes the same work. Every version already observed has a recorded outcome, including any that are no longer eligible.
3. **Given** a waiting wish, **When** Alex cancels, the deadline passes or either owner withdraws consent, **Then** later arrivals and unfinished checks cannot reopen it or release footage.

---

### User Story 5 - Try a private sample (Priority: P3)

As a visitor, I want to try both roles with cleared recordings and see what happens when the owner says no.

**Why this priority** — Visitors can evaluate the experience without connecting a personal archive.

**Independent Test** — Use two fresh visitor sessions. Approve in one, decline in the other and reset only the first.

**Acceptance Scenarios**

1. **Given** a labelled sample, **When** a visitor selects a moment and switches simulated roles, **Then** real matching, trimming and permission checks determine the result. The visitor can also try a close decoy and an unmatched clip.
2. **Given** separate visitors, **When** one resets the sample, **Then** the other's choices remain intact and neither can reach private accounts, uploads or collections.

### Edge Cases

- **Permission changes during playback** — Revoke a fully loaded clip in Jo's session. Alex's player must stop on notification or loss of live permission, refuse replay and remove the second view. A manual copy made outside the app can survive.
- **Rapid replacement** — If Jo replaces a file twice before a scan, compare only the current eligible version. If an earlier scan already observed a version, account for it even if it was superseded during an interruption. Never reuse old approval.
- **Moved recordings** — Move an indexed video out of Jo's selected folder before a search. Exclude it before comparison. If the folder cannot be checked, identify the check as incomplete.
- **Competing decisions** — Race a trim with approval, and race cancellation with delivery. Only the latest reviewed cut can be granted. A closed request cannot be reopened by a delayed success.

- **Timing boundaries** — Test either camera starting first, simultaneous starts and partial overlap. Include the start and exclude the end. Reject empty, reversed or out-of-range cuts. A trim that removes the chosen instant cannot fulfill the wish.
- **Misleading sound** — A repeated countdown, a single clap or a broadcast in different rooms cannot establish who was present. Withhold a weak or tied result. Even a strong correspondence requires visual review.
- **Bad input** — Distinguish missing sound, silence, unreadable or unsupported video and excessive size. Offer a louder interval or a replacement file as applicable. Leave the original intact.
- **Interrupted consent** — Repeat approval, retry old work and open a stale link after revocation. A prior decision cannot release an additional copy or restore permission.
- **Unstable timing** — Shorten to a stable, approved overlap containing the selected instant or explain why synchronized playback is unavailable. Never use extra footage to fill a gap.

## Requirements *(mandatory)*

### Functional Requirements

#### Choosing and finding a moment

- **FR-001** — Both owners MUST sign in separately, explicitly pair and opt into comparing sound patterns from chosen collections. Before consent, each MUST see the actual access requested, what leaves their control, who can access it and when it is removed.
- **FR-002** — Alex MUST be able to play a captioned source, see elapsed time, select an instant, edit the surrounding interval, choose the linked partner and confirm any optional text Jo will see. Continuing the search MUST require a separate choice.
- **FR-003** — Countershot MUST state the file limit before import, preserve orientation and originals, and explain how to correct each bad input listed above. It MUST treat filenames, recorded speech and file contents solely as material to examine.
- **FR-004** — The agent MUST compare shared sounds in sequence across multiple parts of the permitted interval, check competing recordings and timings, and propose only a clear alignment covering the selected instant. Names, dates, repeated words and pre-entered answers MUST NOT determine a match.
- **FR-005** — When sound is weak, the agent MUST try a more distinctive part of the authorized interval if available, stopping after a clear result or two additional attempts. It MUST ask before widening that interval. It MUST distinguish silence, ambiguous evidence, a completed miss, a failed check and a lack of permission, giving the affected owner a specific next action.
- **FR-006** — Comparison MUST use only timed sound patterns and references limited to the pair. Original media, names, transcripts, file locations, capture details and account access MUST stay outside the comparison. Neither participant may browse the other's archive. Before release Alex MUST see no candidate details, preview, private reason or media.

#### Reviewing and releasing footage

- **FR-007** — Jo alone MUST be able to review the permitted question, recipient, exact picture and sound, start, end, duration, expiry and sharing rights. Trimming either end MUST update the preview and the duration on the sharing action.
- **FR-008** — Jo MUST be able to mark a wrong moment or absent subject, decline the whole wish, or confirm the requested view and explicitly approve it. A rejected candidate MUST stay dismissed for that wish. A decline MUST end all attempts for the wish. The agent MUST never identify people or approve on their behalf.
- **FR-009** — Approval MUST cover one source version, exact reviewed cut, named recipient, purpose, rights and expiry. Changing any of these MUST invalidate the earlier approval and require a fresh review before release. Playback is the default. Any optional keepsake requires separate consent.
- **FR-010** — Only the approved cut may reach Alex. Countershot MUST exclude all surrounding frames and sound, source filenames, location details, hidden tracks, chapters and unapproved captions. Sharing Alex's view back would require Alex's separate approval.
- **FR-011** — Countershot MUST check both owners’ current permissions at delivery, each start, resume, replay and seek, including when video is already buffered. If permission cannot be confirmed, keep the shared view stopped. Jo MUST be able to revoke access. The earliest of the pairing, request and approval deadlines ends access. Cancellation, expiry, withdrawal or revocation MUST block further controlled access and invalidate pending work and old links. Before sharing, explain that buffered, downloaded or recorded copies may remain.
- **FR-012** — Countershot MUST deny further access immediately when permission ends. Begin removal of temporary cuts on failure, rejection or decline and of obsolete sound patterns and controlled copies when their permission ends. Verify removal within 15 minutes of the triggering event. Show pending removal until confirmed. An outage past the deadline counts as a missed target and requires an automatic retry on recovery. It MUST disclose retention to both owners and leave their originals untouched.

#### Playing the approved moment

- **FR-013** — **Show both sides** MUST use only the intersection of the request, both recordings and Jo's approved cut. Preserve the current instant if in bounds. Otherwise start at the shared beginning. Keep one timeline, Alex's sound and synchronized captions across play, pause, seek, replay, stalls and angle changes.
- **FR-014** — The player MUST show owner-approved perspective labels, preserve portrait and landscape framing, and provide side-by-side views on laptops and stacked or switchable views on narrow phones. Selection, review and playback MUST support keyboard and touch, visible focus, labelled high-contrast controls, announced status changes and reduced motion. No action may depend on dragging, color or sound alone.
- **FR-015** — **How we found this** MUST distinguish recorded sources, measured timing difference, later adjustments and human confirmation within the approved scope. Countershot MUST never invent media, present an unsupported probability or claim sound proves identity, authenticity or presence.

#### Following up and demonstrating the result

- **FR-016** — Alex MUST be able to save a miss with an editable deadline, see the deadline and next check in local time, check now and cancel. The wish, authorized scope, previous attempts, decisions and next action MUST survive closed sessions, sleep and restarts.
- **FR-017** — Scheduled and manual checks MUST process new or changed current recordings only in Jo's selected Box folder. Jo's side alone may access the account. Confirm current folder membership, version and consent before comparing any recording, including previous candidates. After interruption, resume with current permissions and account for every version observed by a scan without duplicate reviews, duplicate releases or repeated charges for completed work. Tell Jo that changes wholly between scans can go unseen.
- **FR-018** — The agent MUST distinguish manual from scheduled checks in a dated history, explain its decisions within each owner's permissions and preserve progress on failure. After bounded retries it MUST pause and request help. A failed check MUST never count as an empty search.
- **FR-019** — Visitors MUST have isolated, resettable sample sessions with cleared footage, labelled role simulation, a selectable moment, a decoy, a miss and working approval and refusal paths. The sample MUST exclude personal storage, unrestricted uploads and real account controls. Staged footage and time cuts MUST be labelled.
- **FR-020** — A reviewer MUST be able to reproduce the immediate reveal, refusal and a separate late discovery from a guide and inspect dated evidence of real archive access, denied access and scheduled wake. The demonstration and evaluation record MUST distinguish live, staged, simulated and unmeasured cases and omit private material and credentials.

### Key Entities

- **Pair and collection** — Two owners, their selected recordings, permitted comparisons and consent periods.
- **Recording version** — One owner's particular copy, its duration, orientation, available sound and approved perspective label. A replacement is a new version.
- **Wish** — Alex's goal, recording version, instant, interval, partner, permitted question, status, deadline and history of checks.
- **Candidate** — A private proposed correspondence for Jo, including the time difference, usable overlap and supporting sound evidence.
- **Review and approval** — Jo's preview, decision and any permission granted for an exact excerpt, recipient, use and period.
- **Excerpt** — The bounded recording Jo reviewed, its placement alongside Alex's view and its delivery and access status.

## Success Criteria *(mandatory)*

### Measurable Outcomes

These are acceptance targets. Record observations and failures separately from this specification.

- **SC-001** — Before expanding the trial, align three independently captured pairs within 100 milliseconds of a separately observed cue and refuse three clear negatives. Include both start orders and a search without the calibration clap.
- **SC-002** — On 20 usable trials held back from tuning, the first choice covers the selected instant in the correct recording at least 18 times. Count missing answers as misses. Accept zero of 20 unrelated or insufficient-evidence trials. Include a search among multiple plausible recordings.
- **SC-003** — Every accepted supported pair has absolute timing error below 100 milliseconds against an independently labelled reference. Report median and worst error, reused takes, missing dates and failures alongside the same queries matched by nearest recording date and by simple sound comparison.
- **SC-004** — At least 95 of 100 consecutive searches by one user against ten prepared recordings of 20–40 seconds each MUST show the correct review-pending or completed-miss status in under three seconds from selecting Find another view. Count failures, wrong outcomes and timeouts as misses. Report wake, import, preparation, review and delivery times separately.
- **SC-005** — Across all refusal, wrong-recipient, pre-approval, changed-source, cancellation, expiry and revocation tests, zero unauthorized media reaches a recipient. Independent inspection finds zero outside frames or sounds in delivered cuts. Require immediate denial and zero obsolete app-controlled copies or sound patterns remaining at the 15-minute cleanup deadline. Record any overdue instance as a failure even if it later recovers.
- **SC-006** — One late recording after sleep produces exactly one review for the original wish on the next successful scheduled check. An interruption, a repeated check and a manual check produce zero additional reviews. Closed wishes produce none.
- **SC-007** — On both phone and laptop, reviewers complete selection, trim, approval, playback, seek, angle change and replay without echo or loss of framing. All actions also work by keyboard. Playback stops at the approved boundary in every run.
- **SC-008** — After the first 30 seconds of the captioned demonstration with sound off, at least two first-time viewers each explain who filmed each view, why a second camera was needed and who authorized sharing. Neither believes the reaction was generated.
- **SC-009** — Two fresh sample sessions can reach opposite decisions with no shared choices or private access. A reviewer can independently reproduce all three outcomes in FR-020 and distinguish the scheduled discovery from a manual check.

## Assumptions

- The first release serves one linked pair with a small curated collection. A builder may play both roles in separate sessions. Participants trust the operator, who retains administrative access. Sound patterns can reveal sensitive similarities.
- Initial inputs are normal-speed MP4 phone recordings with H.264 video and AAC audio, each under 30 MiB. Matching needs overlapping original sound. Large timing drift, speed changes, dubbed tracks and silent footage are outside supported matching.
- Each scan covers current files directly in the selected folder. A version is observed when its listing page or a newer version discovered during verification is durably recorded. Permission to search the collection does not grant access to historical versions. A replacement, removal or withdrawal can make prior work ineligible.
- The demo starts with an editable eight-second selection, seven-day saved wishes and checks every 15 minutes. For this release, assume at most two automatic retries per failed check before asking for help. Assume a one-time request can stay in review for up to seven days without further searches. Show the effective expiry before approval.
- Real validation depends on consenting participants, independently recorded footage, a dedicated Box account for Jo and verified access to the hosted agent and its required storage connection. Planning must retain the deployment and live connection requirements in [section 2](../../IDEA.md#2-what-we-are-trying-to-win) and [section 8](../../IDEA.md#8-engineering-plan) of the brief. Availability, publication permission and measured performance remain unverified.
- Export is optional. The first release excludes face recognition, generated reactions, stranger searches, automatic whole-library scans, live capture, social feeds, native apps, billing, additional partners and external notifications. Publication, contest submission and any fallback product are separate decisions.
