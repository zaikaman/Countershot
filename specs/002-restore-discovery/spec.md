# Feature Specification: Restore discovery in Countershot

**Branch** `main` · **Created** 2026-12-31 · **Status** Ready for planning

A child opens a present. Dad laughs behind the camera. Someone asks to see his reaction, leaves, then comes back to an approved view from across the room. Build this experience for real families and let a stranger try it alone using the true story in the available recordings. Preserve the consumer product and the original permissions.

## User Scenarios & Testing

### User Story 1 - Try a discovery alone (Priority: P1)

**Why this priority** A visitor should experience the surprise before deciding to register.

**Independent test** Start signed out on the public homepage with no files. Use the sample in two independent browsers.

1. **Given** a fresh visit, **when** I choose **Try Countershot**, **then** I enter a labeled populated personal workspace in one action, with a single featured angle, an editable question, real library, discovery, waiting wish, private event and separate review.
2. **Given** that workspace, **when** I browse out of order, change the instant and run a search, **then** I can inspect real results and reveal a verified angle I may watch. Prepared actions show their actual origin. I can start a real empty account separately.
3. **Given** two visitors, **when** one switches roles, declines and resets while the other approves, **then** their results stay independent. Expired links stop working and a full service explains how to retry.

### User Story 2 - Recover a moment while away (Priority: P1)

**Why this priority** The person asking may have no idea who else was filming.

**Independent test** Save a real miss. Leave every Countershot window closed during the later arrival and verify progress before reopening.

1. **Given** a waiting wish, **when** a plausible wrong take arrives, **then** no review opens. A later correct take produces exactly one private owner review for the original wish.
2. **Given** a delayed or interrupted check, **when** I return, **then** the same wish shows what ran, when, why and the next action. Cancellation or expiry before completion suppresses stale results.
3. **Given** a visitor, **when** I choose either cleared arrival in either order as the contributor, **then** I can observe this process and decide on the cut myself without another person.

### User Story 3 - Find my own other camera (Priority: P1)

**Why this priority** Even a single person with an unsorted archive must get value.

**Independent test** Start with an empty real account, two owned angles and unrelated recordings, without invitations.

1. **Given** permission for one folder, several or all owned videos, **when** I enable discovery, **then** existing and future eligible recordings can yield private overlaps with zero wishes. Excluded or merely accessible files stay out.
2. **Given** permitted recordings, **when** I describe a spoken phrase, noise or visible action, **then** I see supporting instants, can correct the selection and play my own verified angles. Missing or uncertain evidence permits refinement or saving a genuine miss.
3. **Given** two owners, **when** one narrows access or disconnects, **then** only that owner's affected searches and dependent access stop.

### User Story 4 - Discover and share inside an event (Priority: P1)

**Why this priority** Joining should enable private discovery without exposing anyone's archive.

**Independent test** Join an event with two independent owners and zero requests. Repeat with new footage, different audiences and a late member.

1. **Given** consent to event comparisons, **when** members join or eligible recordings arrive, **then** each affected owner can review their own candidate without picking an instant. No outsider or fellow member can browse unapproved media.
2. **Given** three owners, **when** two approve exact seconds for me and one declines, **then** I can watch just the two together. Late joiners need fresh approval. Withdrawal blocks new reads immediately and stops playback within two seconds while other valid permissions survive.
3. **Given** separate saving permission, **when** I review and save an approved film, **then** I understand who receives the permanent copy and what withdrawal cannot undo.

### User Story 5 - Contribute from a phone and return (Priority: P2)

**Why this priority** Guests should participate with the videos already on their phones.

**Independent test** Start at a QR code on a phone with no Box account. Close the browser and return through email.

1. **Given** a valid invitation, **when** I verify my name and email and select several clips, **then** only those clips enter this event. Each has progress, recovery and a clear outcome.
2. **Given** a discovery notice, **when** I return by private sign-in link, **then** I can review, trim, approve, decline or withdraw. Expired or reused links cannot grant access.

### User Story 6 - See a reaction from a different event (Priority: P1)

**Why this priority** Visitors should experience the surprise of finding something their first camera missed and still be able to explore the original meeting.

**Independent test** V7 from a signed-out visit on desktop and phone.

1. **Given** an eligible new pair, **when** I enter Try Countershot, **then** one camera sets up a real question without showing the answer.
2. **Given** my selected instant, **when** I search and reveal the verified view, **then** the second camera shows a reaction missing from the first, even with sound muted. I can inspect credits and replay with one soundtrack.
3. **Given** a wrong take or unavailable source, **when** I search, **then** no fabricated result appears. The existing meeting, wish and review remain usable.

### User Story 7 - Find a spoken moment and return privately (Priority: P1)

**Why this priority** A person can search for something they heard, understand a clip on mute and check who authorized the shared moment.

**Independent test** V8 on a controlled account with two people. The public sample stays accessible without sign-in.

1. **Given** my recording, **when** I allow Deepgram for this version, **then** a supported spoken phrase takes me to the right instant and I can review timed draft captions without losing my own edits.
2. **Given** an invitation, **when** I sign in with WorkOS, **then** joining and granting access remain separate decisions. A reused return link cannot sign me in again.
3. **Given** an approved clip, **when** I withdraw it, **then** access stops within the current lease and I see the actual decision history even if audit delivery is delayed.

### Edge Cases

Test ambiguous repeated laughter, silent footage, wrong take, same file twice, altered or removed sources, interruptions, membership changes during review, missed notices, unavailable analysis, exhausted allowance, stalled playback, stale tabs and a visitor reset during processing.

## Requirements

### Functional Requirements

- **FR-001** Offer Try Countershot from home and a direct sample link alongside registration and sign-in. No upload, invitation, tour or signup required.
- **FR-002** Use the regular product navigation and interactions, all five cleared meeting excerpts across authorized roles, accurate captions, credit and clear sample labeling. Keep the second view out of the opening. Generate distinct prepared activities through actual searches.
- **FR-003** Isolate each visit, decision and reset. Enforce expiry and cleanup. Give truthful retry options without substituting scripted results.
- **FR-004** Let a visitor or member ask, persist a miss, try unrelated and correct arrivals, resume, cancel and inspect the original wish. Record time, trigger, evidence and outcome without exposing another library.
- **FR-005** Continue authorized checks during inactivity, recover from interruptions, suppress duplicates and never count incomplete checks as misses.
- **FR-006** Support independent Box connections with nested one, several or all owned folders, exclusions, ongoing refresh, clear access disclosure, scope changes and disconnection.
- **FR-007** Discover personal overlaps proactively using sound and available recording times. Support manual selection, correction, direct personal playback and optional private analysis of speech, sounds and images. No identity claims.
- **FR-008** Explain what analysis leaves the service and require applicable informed consent. Respect withdrawal, pending work and outages. Preserve access to existing authorized results and show when new searches cannot run.
- **FR-009** Enable event-only proactive comparisons on joining and later changes without a request, alongside explicit event wishes. Require informed membership and protect private evidence.
- **FR-010** Require owner confirmation of the actual excerpt and named recipients or current members. Check membership changes, decline, withdrawal, leave and deletion across all views including previews.
- **FR-011** Reveal only approved or personally owned seconds in sync with captions, one soundtrack, focus, seek and replay. Require separate approval to save a permanent copy.
- **FR-012** Support link and QR entry, passwordless verified guest return, private discovery notices and selected-only multiple phone uploads including common portrait MOV and MP4 recordings. Explain bounds before selection and recover individual failures.
- **FR-013** Make all journeys usable by touch and keyboard, with readable focus, captions, reduced motion, accessible status changes and recovery after refresh.
- **FR-014** Release only reproducible, attributable experiences with verified capacity, privacy, rollback, and accurate public claims. Preserve real accounts and existing authorized content.

- **FR-015** Assess the additional recordings in the [footage research](../../docs/footage-research.md) for permitted use, usable sound, correct timing and visible reaction. Add at least one verified pair from another event alongside all five meeting excerpts. Show accurate credits, edits and captions.
- **FR-016** Feature the strongest eligible new reaction in Try Countershot with an editable question, real search and synchronized reveal. Keep the existing personal discovery, waiting wish, separate review and role boundaries working.

- **FR-017** Offer per-recording opt-in Deepgram speech search and timed caption drafts in supported languages. Preserve local speech and authored captions. Show failures and remove withdrawn derivatives. Transcripts cannot establish alignment or identity.
- **FR-018** Offer optional WorkOS passwordless access for hosted owners and guests. Preserve existing identities, invitation consent, notices, local mode and signup-free samples.
- **FR-019** Record approval and withdrawal privately. Send minimized events to WorkOS Audit Logs, distinguish pending and delivered status, and enforce access independently of delivery.

### Key Entities

An owner controls recordings and search scope. A visitor has a temporary workspace and role. An event groups consenting members. A discovery links aligned instants. A wish records an explicit request and history. A review belongs to the source owner. A grant names the excerpt, audience and permitted use.

## Success Criteria

### Measurable Outcomes

- **SC-001** From signed out, one action opens the populated workspace. Two simultaneous visitors make opposite decisions without interference. The featured second angle remains unseen until reveal.
- **SC-002** With every window closed, a scheduled check after an eligible arrival creates exactly one review before the next visit. Wrong, canceled and expired cases create zero. Repeat after interruption.
- **SC-003** With zero wishes, both a personal library and a private event produce an overlap on initial and incremental searches. A fresh paraphrase locates a supported cue. An absent cue yields no invented evidence.
- **SC-004** Zero unauthorized frames, audio, captions or thumbnails across the audience matrix. When two owners approve and the third declines, both approved views play together with less than 100 ms alignment error on the supported timed fixture.
- **SC-005** Complete guest return and review on a physical phone after selecting MP4, MOV and an unsupported file in one batch. Valid files succeed independently. The rejected item explains recovery.
- **SC-006** Complete every critical journey through visible controls on the release candidate, including keyboard and phone layouts. Verify public entry, unattended work and playback on the deployed build. Record every unverified step separately.

- **SC-007** On desktop and phone, one newly added pair reveals a previously unseen reaction with less than 100 ms absolute alignment error against an independently marked cue. A plausible wrong take unlocks zero clips. All five meeting excerpts remain available to their designated roles.

- **SC-008** V8 finds a supported non-English phrase, shows a draft on mute and removes hosted evidence after withdrawal. One verified return grants zero automatic memberships. One approval and one revocation produce two distinct audit events despite retries. Both sample experiences make zero calls to the new services.

## Assumptions

The meeting is staged and roles are illustrative. The family story describes the problem. New media requires separate clearance for intended use. The five AMI excerpts are the baseline, expanded by US6, subject to rights for each distribution and processing context. Keep the previously deferred independent performance study and additional outside viewer out of this release. Every story above remains required. Preparing submission materials does not authorize public posting or submission.
