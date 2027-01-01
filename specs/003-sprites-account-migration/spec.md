# Feature Specification: Move Countershot accounts to Sprites

> **Superseded by [004 · Personal Sprites](../004-personal-sprites/tasks.md).** Historical proposal only. Do not execute this migration or merge its implementation branches.

**Feature 003** · `main` · 2027-01-02 · Proposed for implementation
[Plan](plan.md) · [Tasks](tasks.md) · [Acceptance matrix](verification-matrix.md)

The operator wants one recognizable public address for Countershot and the entire account service running on Fly.io Sprites 2. A judge must be able to try the agent without registering. People who already trust Countershot with recordings must keep their work and control over who can see it.

## User Scenarios & Testing

### User Story 1 - Return to an intact private library (Priority: P1)

An owner returns after the host changes, signs in again if asked and finds the same recordings, saved searches, approvals, event membership and deletions. This is the first priority because an unsafe recovery can expose private footage.

**Independent test.** Move a disposable two-owner workspace between hosts. Compare records and play an authorized excerpt after restarting.

1. **Given** an approved cut and a withdrawn cut, **when** the host restarts, **then** only the approved recipient can play the approved seconds.
2. **Given** a new upload and a deletion, **when** the service is interrupted, **then** confirmed work survives and incomplete work stays private until reconciled.
3. **Given** the authoritative records become unreachable or another service owns them, **when** anyone tries to use cached media, **then** access closes safely.

### User Story 2 - Arrive at the right workspace (Priority: P1)

A judge opens the main address, an owner signs in and a guest returns through a previously issued invitation. These entry points determine whether anyone can reach the product.

**Independent test.** In separate clean and returning browser profiles, follow new and old links through sign-in, guest return and the complete signup-free demonstration.

1. **Given** a fresh visit, **when** the homepage opens, **then** no sample is consumed until Try Countershot is chosen. A full sample still permits valid returns.
2. **Given** a returning owner, **when** they use an existing sign-in method, **then** they reach the same account. A different identity cannot take it over.
3. **Given** an unexpired invitation or email link, **when** it is opened from the old address, **then** the intended flow remains available with the original checks. Expired, altered and reused single-use links fail safely.
4. **Given** a sign-in or storage authorization already in progress, **when** the address changes, **then** it finishes safely or offers a fresh start without attaching the wrong identity.

### User Story 3 - Keep looking while I am away (Priority: P1)

An owner leaves a wish, closes the browser and later reviews a real match. Without unattended discovery the agent loses its purpose.

**Independent test.** Arrange one wrong and one right arrival in a cleared event, leave every browser closed through a scheduled check, then return as contributor and recipient.

1. **Given** an eligible new recording, **when** the service sleeps and a check is due, **then** it resumes work without a page visit. A repeated trigger creates no duplicate proposal.
2. **Given** two eligible contributors, **when** one authorizes an exact cut for one viewer, **then** that viewer can play it and a late joiner cannot. Withdrawal ends playback even after a restart.
3. **Given** an unavailable provider or missing consent, **when** a search runs, **then** no unapproved transfer, invented result or unreported substitution occurs.

### User Story 4 - Release and recover safely (Priority: P1)

The operator can update the app at its stable address and undo a bad release. Recovery must be proven before real users move.

**Independent test.** Rehearse two versions on isolated infrastructure, interrupt a release, then revert after an upload and a withdrawal.

1. **Given** overlapping releases, **when** the older one tries to publish, **then** only the approved current version may proceed.
2. **Given** a failed release after confirmed changes, **when** the previous compatible version returns, **then** those changes survive and the public address is unchanged.
3. **Given** an ongoing demo, **when** the account service changes, **then** the demo retains its session, allowance and review history.

### User Story 5 - Switch the public service with proof (Priority: P1)

The operator moves all account traffic and scheduled work to the new address and can account for every remaining old dependency. This is the final acceptance decision.

**Independent test.** Follow the cutover runbook against a rehearsal environment, then repeat on production only under separate authorization. Confirm service identity from outside and verify actual work on the new host.

1. **Given** a verified candidate, **when** the switch completes, **then** all account journeys run on the new host, including background checks with the former account runtime stopped.
2. **Given** a failed release gate, **when** the operator halts or reverses the switch, **then** one safe service resumes or access stays closed pending recovery.

### Edge Cases

Cover an interrupted upload or export, a delayed payment receipt, a dropped connection during approval, an expired guest code, a concurrent release, a suspended host, insufficient disk, a full visitor pool, and an unreachable provider. An uncertain result requires reconciliation before retry. Never reset a visit, reopen a revoked grant or repeat a paid action to repair a deployment.

## Requirements

### Functional Requirements

- **FR-001** Run all account experiences, processing and APIs on a dedicated Sprite 2. Use its stable HTTPS `.sprites.app` address as the primary product URL.
- **FR-002** Preserve all accounts, identities, grants, work, private recordings, versions, audit history and deletions across start, interruption and recovery. Allow at most one account writer.
- **FR-003** Preserve real media provenance, upload and playback capabilities, per-owner approval for exact cuts and viewers, export consent and timely withdrawal. Deny uncertain access.
- **FR-004** Support existing and new owner sign-in, linking, logout and guest verification without silently transferring sessions or credentials.
- **FR-005** Preserve safe legacy navigation, invitations, email and QR entry. Never relay sensitive sign-in responses or replay writes to a different origin.
- **FR-006** Keep signup-free Try, its availability and return behavior, separate visitor allowances and the legacy sample independent of customer accounts.
- **FR-007** Preserve unattended personal and event discovery, recovery, retries, cleanup and delivery without duplicate or missed work.
- **FR-008** Preserve each provider’s approved purpose, privacy restrictions and failure handling. Keep credentials and private content out of samples, logs and public artifacts.
- **FR-009** Require traceable, repeatable and reversible releases. Block unapproved or obsolete releases and mismatched visitor builds.
- **FR-010** Prove recovery before switching. Retain confirmed changes and respect withdrawals even after rollback.
- **FR-011** Verify cost, capacity, service health and public journeys separately. Require approval for live changes, spending, publication and resource retirement.
- **FR-012** Update current links, handoffs and operating instructions after verification. Preserve historical records and document remaining compatibility duties.

### Key Entities

An account owns recordings, saved wishes and provider grants. An event bounds contributor membership. Each permission names an owner, excerpt, version and recipients. A visit controls isolated sample roles. A release identifies a recoverable application version and its compatible visitor package. A scheduled check tracks work through completion or recovery.

## Success Criteria

### Measurable Outcomes

- **SC-001** All account journeys in the acceptance matrix complete on the new host with the old account process stopped. No active user journey requires the old host beyond old-link handling.
- **SC-002** Every confirmed item in the rehearsal inventory survives forward and reverse moves. Zero concurrent writers, lost confirmed changes or restored deletions.
- **SC-003** Every unauthorized access case is denied. Playback ceases within two seconds of withdrawal. Known fixture alignment error remains below 100 ms.
- **SC-004** Both new and returning profiles complete their intended paths on desktop and phone layouts. Two independent visitors cannot see each other’s work. Homepage-only visits use zero sample slots.
- **SC-005** With all browsers closed, a due check starts on the next 15-minute schedule under healthy conditions. After interruption the next successful check recovers due work with zero duplicate proposals or charges.
- **SC-006** A failed upgrade and a reversal after writes both pass rehearsal within the operator-approved interruption window. No stale release can replace the active one.
- **SC-007** Existing limits hold, including the USD 10 overall event ceiling before credits. Every release gate has recorded evidence and a responsible operator before retirement.

## Assumptions

A brief planned interruption and fresh sign-in may be necessary. The operator must accept the measured interruption before switching. A small old-link service may remain. The current storage, permissions, external providers and user experience stay in scope for preservation. Per-user infrastructure, redesign, new connectors and changes to contest submissions are excluded. This specification grants no operational authority.
