# Feature 004 · Personal Sprites for Countershot

**2027-01-02 · Active specification** · [Plan](plan.md) · [Tasks](tasks.md) · [Agent prompts](handoff.md)

The judge opens a public Sprite, sees one camera and asks what happened out of frame. The owner demonstration goes further. Alex and Jo each have a private agent. After both people leave the page, the agents check newly eligible recordings. Only Jo can authorize the specific seconds Alex will see.

This replaces 003 as the active direction. Keep the working account service on its Fly Machine. Ship the smallest verifiable two-owner path first. General enrollment follows separately.

**US4 extension, local only.** Explicit opt-in permanently assigns one clean, independently scheduled personal worker from a bounded inventory. Pause, retry and resume retain that identity. Removal consumes the reservation. Only the registered owner’s library and saved wishes qualify. Existing event and visitor boundaries remain separate.

## User Scenarios & Testing

### User Story 1 — Two owners have independent agents (P1)

**Value and independent test.** Alex and Jo can each leave work with a private agent. Enroll two consenting test owners, repeat enrollment, interrupt one and observe the other.

1. Given two authorized owners, when provisioning succeeds, each receives a distinct private Sprite, owner identity, memory and wake history. Repeating the same request consumes no extra slot.
2. Given a guest, sample visitor, unauthorized person or exhausted limit, when activation is attempted, it creates no agent or charge.
3. Given a paused or removed owner, when old work returns, it cannot publish. The other agent continues unaffected.

### User Story 2 — Discover an angle while both people are away (P1)

**Value and independent test.** A wish survives a closed tab. Use two independently bound agents in one private event, an unrelated recording and a true second angle.

1. Given a planned wish and approved search scope, when only the wrong recording arrives, neither owner sees a fabricated match.
2. Given both browsers closed and a later eligible recording, when the agents wake, the requester’s agent advances the wish and the contributor’s agent checks its own eligible material. Only Jo receives a private proposal. Alex cannot infer a pending proposal or rejection.
3. Given Jo approves exact seconds for Alex, when Alex returns, both views play together. A late joiner is denied. Withdrawal terminates playback within two seconds.
4. Given an agent outage, stale revision, duplicate delivery or incomplete search, when work resumes, no stale proposal, duplicate charge or false negative is recorded.

### User Story 3 — Try Countershot from a Sprite URL (P1)

**Value and independent test.** A judge can try the product immediately without real customer access. Open the public address from two clean profiles and a returning profile.

1. Given a simple page visit, when the landing page opens, no sample slot, account, agent or planner call is consumed. Try starts or resumes the existing isolated sample.
2. Given the family reveal and wedding challenge, when the judge changes roles, the recordings, owner review, approved playback, reset and isolation still work.
3. Given a judge chooses sign-in or registration, they reach the existing account origin. The sample accurately identifies simulated roles and shared demo hosting. A separately labeled historical walkthrough shows what happened during a verified run.

### User Story 4 — Enroll additional owners safely (P2, after the two-owner proof)

**Value and independent test.** A registered owner can opt in without operator provisioning. Test simultaneous requests and an exhausted quota using disposable accounts.

1. Given an eligible verified owner, when they request activation twice, at most one private agent becomes active. Restarting resumes the same identity.
2. Given failed setup or an exhausted allowance, when they return, the app shows the actual status and retains their existing account. No unbounded retry or hidden substitute runs.

## Edge cases

An old agent wakes after reassignment, a wish expires during matching, a video is removed mid-check, consent changes after dispatch, one page of evidence is missing, a paid request has no receipt, the visitor pool is full, a preview crawler loads the homepage, or the last release must be restored. Keep uncertain work private and recoverable.

## Requirements

- **FR-001** Preserve the existing account host, sign-in, guests, Box authorizations, storage, membership, audit, review, playback and unrelated search paths. No account migration or callback change.
- **FR-002** Bind exactly one active private Sprite per enrolled registered owner and one owner per Sprite. Require explicit enrollment and spending authority. Exclude guests and sample visitors.
- **FR-003** Give each personal agent durable, owner-scoped work and independent background execution. Distinguish actual agent decisions from delivery and shared coordination.
- **FR-004** Keep planning consent, provider restrictions and real evidence. Use an actual Sprites connector in the demonstrated path. No raw media, credentials, private question, transcript or unrelated evidence may pass between agents.
- **FR-005** Require current purpose-specific authority for any derived signal transfer. Revalidate owner, membership, version, revision and scope before publication. Preserve exact owner and recipient control and timely withdrawal.
- **FR-006** Recover safely from missed wakes, stale or duplicate responses, uncertain charges and partial results. Stop and erase agent work on revocation or retirement.
- **FR-007** Provide a public HTTPS Sprite landing page and explicit signup-free Try action. Preserve current visitor limits, returns, privacy and separate legacy sample.
- **FR-008** Distinguish the shared sample, the two private agents and future self-service enrollment in UI, documentation and release evidence. Keep contributor decisions private.
- **FR-009** Bound creation, compute, provider calls and cleanup by the existing budget. Require rollback, tested isolation, redacted evidence and authorization before release.
- **FR-010** After the pilot, support idempotent self-service activation, pause and removal for eligible registered owners under the same limits.

### Key entities

An enrolled owner has a private agent. An event defines possible collaborators. A wish names a selected instant and deadline. Each agent check carries current permission and a receipt. Only an approved excerpt authorizes the specified viewers to play it.

## Success Criteria

- **SC-001** Two registered owners demonstrate distinct private agents. Zero cross-owner reads or mutations across replay, pause and retirement. Zero duplicate resources on repeated activation.
- **SC-002** Both agents perform verifiable work with both browsers closed. Under healthy conditions a due wish starts at the next quarter-hour check and completes within two scheduled intervals. One real connector operation is evidenced.
- **SC-003** Wrong, duplicate, weak and incomplete inputs unlock zero clips. The correct pair produces one private review. Fixture alignment error remains below 100 ms. Revocation stops playback within two seconds.
- **SC-004** Two independent visitors and one returning profile complete the appropriate journeys on desktop and phone layouts. Zero allocations on page load. Existing owner login and guest return pass.
- **SC-005** A staged rollback preserves accounts, recordings, withdrawals, outstanding receipts and active visits. No spending beyond approved limits including the [current operator limits](../../docs/operations.md) before credits.
- **SC-006** Self-service races, denial and restart produce at most one active agent per eligible owner and zero automatic purchases for unverified users.

## Assumptions

The first live proof is a controlled two-owner event with cleared recordings and explicit processing approval. The visitor sample is separate. Production-wide provisioning, moving the account host and replacing the current storage are outside the competition release. A blocked personal trial must be disclosed even if the public sample works.
