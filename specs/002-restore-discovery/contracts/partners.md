# Deepgram and WorkOS in the hosted account workspace

**Feature 002 · US7 · T084–T088.** Proposed interfaces for the hackathon. [Research and provider links](../research.md#partner-references) support the design. Configuration and live service access remain unverified until tested.

## Service boundaries

- Keep `countershot.fly.dev` responsible for sessions, owner authorization, callbacks and persistence. No provider browser keys or permanent credentials in media workers, browser bundles, tests, sample apps or logs. The private planner keeps its existing contract.
- Prefer verified scoped Sprite connectors for Deepgram transcription and WorkOS audit delivery. Discover capabilities on the target Sprite before planning a grant. A private adapter accepts only a fixed operation and authorized input. Bind service identity, timeout, payload limit and destination. Never accept a caller-supplied URL. Prove allowed calls and denied ungranted access. Do not repurpose visitor credentials.
- AuthKit redirects and code exchange belong to the account host. Use server-only WorkOS credentials there when the SDK requires them. If another operation lacks a compatible connector, document the actual direct server route and obtain applicable egress and secret authorization before enabling it. A direct call is never evidence of a Sprite connector.
- Proposed account settings are `DEEPGRAM_ENABLED`, `WORKOS_AUTH_ENABLED` and `WORKOS_AUDIT_ENABLED`, off by default. Configure only the enabled paths. Record `WORKOS_CLIENT_ID`, exact registered `WORKOS_REDIRECT_URI` and private `WORKOS_AUDIT_ORGANIZATION_ID` as applicable. Keep `WORKOS_API_KEY` and any directly required `DEEPGRAM_API_KEY` in server secret storage only. Use the existing session mechanism. Document provider dashboard settings, actual key names, scopes, plan limits, revocation, DNS requirements if any, and cost before live use.
- Incomplete configuration leaves that capability visibly unavailable. Preserve existing local mode and existing sign-in, with zero new credential requirements. Never change planner requirements. Neither sample invokes either service or requires a hosted account. Show authorized account evidence in the walkthrough separately from the signed-out demo.

## Speech and captions

Extend the owner analysis action with selected recording version, consent revision, backend and supported language or detection. Disclose destination, mono audio, retention and removal before opt-in. Only the owning account can authorize an immutable source version. Check before send and before publishing results.

Send bounded metadata-stripped mono audio to pre-recorded transcription, with model improvement opt-out (`mip_opt_out=true`), punctuation, utterances and word timing. Verify the setting survives the actual route. Never send filenames, video, owner IDs, user queries, existing captions or media URLs. Verify current project terms and disclose any remaining metadata retention. If the configured retention requirement cannot be met, leave hosted analysis disabled.

Store private speech evidence with provenance. Use timed text for phrase search and playhead jumps. Preserve local speech as an explicit alternative and retain local non-speech and visual analysis. Box supplies scoped input and separately authorized export. Pinecone retrieves candidates in the existing Sprite flow. Deterministic sound comparison alone verifies timing. Speech cannot identify people, align cameras, approve sharing or modify a reviewed cut.

Convert word times to bounded millisecond cues. Run `validateCaptionCues` with at most 200 cues and 240 characters per cue. Merge or segment where possible. Reject unrepresentable drafts explicitly instead of silently losing speech. Keep drafts private until reviewed. Never overwrite authored captions or publish text outside the authorized interval. Report timeouts, rate limits and invalid responses as unavailable or retryable. Never publish partial results or a false miss. Withdrawal, deletion or version change cancels jobs, blocks stale writes and removes derived access immediately. Track cleanup to completion, targeting 15 minutes for controlled copies. Preserve independent authored content.

## WorkOS identity and consent history

Offer optional hosted AuthKit Magic Auth to owners and guests. Use the official flow with an exact allowlisted HTTPS callback, one-use state tied to the browser, PKCE where supported, verified session and a safe local return target. Reject replay, state mismatch and unverified identities. Rotate the local session. Do not return secrets or enumerate accounts. Use an opaque server-side reference for a pending invite. Never send the invitation token to WorkOS.

Bind a stable verified provider subject to the local identity. Require proof of both identities before linking. Never merge by email alone. Signing in does not consume the invite, join the event, grant access or approve a clip. Preserve existing sign-in, recovery and SMTP notices. Verify logout and stale-session denial. No forced enterprise enrollment.

For approved and revoked cuts, persist a redacted event with the local decision, then deliver asynchronously to WorkOS Audit Logs. Use a configured audit organization and registered actions. Validate the provider schema including required context. Use only permitted truthful non-personal context. If the provider requires unapproved personal data, keep remote delivery disabled and document the blocker. Never invent an address. No questions, names, emails, filenames, transcripts, links, IPs or tokens in audit records.

Use opaque internal references, role, action, UTC time and decision revision. Retry the same immutable payload with the same idempotency key. Cap retries, retain unresolved status and prevent duplicates. An outage cannot grant access or delay withdrawal. Restrict the summary to its owner and distinguish local decisions from confirmed delivery. The organization used for log routing grants no event membership. Do not promise permanent retention.

## Rollback and proof

Disable new jobs, remove credentials or grants, invalidate affected sessions, drain permitted queued work and erase withdrawn derivatives. Preserve account and grant keys across additive migrations. Keep prior sign-in and local search usable. Record provider configuration mode, time, build, redacted outcome and denied checks in [evidence](../evidence.md). Keep raw traces private. Use [V8](../quickstart.md) for the focused UI pass.
