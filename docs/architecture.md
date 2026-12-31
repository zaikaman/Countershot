# How Countershot finds and shares a moment

A search can produce a private suggestion. Only the contributor can turn that suggestion into permission to see a particular cut. Three installations use this rule. Their deployment and evidence differ.

| Installation | Verified boundary as of 30 December 2026 |
| --- | --- |
| Paired owners | Separate private A, B and C Sprites, directional calls and a scheduled Box arrival on an earlier build. Current packages rehearsed offline. |
| Regular accounts | Disposable accounts on a private Sprite, a private application image calling the authenticated production planner, and a local account service exporting to real Box in separate checks. The publicly hosted account image is older. |
| Visitor exercise | Two concurrent visits on the private demo Sprite with three live connectors. The listener was retired. The earlier public sample uses fixed inputs and has no live connectors. |

## What runs on a Sprite

```mermaid
flowchart LR
  Alex[Alex's session] --> A[Requester A]
  Jo[Jo's session] --> B[Contributor B]
  A -->|anonymous categories| P[Private planning service]
  P -->|Fly connector| M[LLM]
  A -->|scoped query landmarks| C[Comparison C]
  A -->|request and checked playback reads| B
  B -->|status| A
  B -->|candidate landmarks| C
  Wake[Fly automation] -->|scheduled scan| B
  B -->|connector| Box[Selected Box collection]
  B -->|connector| I[Pinecone sound windows]
  B -->|separately approved file| Out[Box destination]
```

Only the four directed peer calls A to B, A to C, B to A and B to C are admitted by the paired design. Responses travel on the requesting connection. The planning route is a separate authenticated service in the current design. The [deployment inventory](deployment.md) records earlier release identities and live grants. The diagram does not imply that all revisions are running together.

1. A keeps Alex’s original, selection, question and wish state. Alex authorizes a search for a specific interval. The planner takes an intent of before, after or neutral and low, medium or high sound variation for eligible windows. Fly injects the provider key. The model cannot read the question, footage, raw sound, names or precise timestamps through this request. It chooses whole, lead or follow. Failure, invalid output or unavailable allowance stops a new explicit search. A saved request can reuse its approved choice. See [planner](../server/agent/planner.ts) and [receipts](../server/store/decisions.ts).
2. C validates scope, versions, attempt and relative times, holds query features and compares timed landmarks. It has no owner web session, archive, Box route or Pinecone credentials. C returns evidence to the calling service. It cannot grant playback. See [comparison](../server/http/comparison.ts).
3. B keeps its archive, selected folder inventory, version receipts, index state, private proposals, grants and removal work. B narrows candidates via scoped sound windows in Pinecone. It checks rivals and timing before showing Jo a proposal. An unsuccessful narrow search needs the full selection checked. Incomplete preparation or an unavailable service cannot certify a miss. A cannot enumerate B’s archive. See [retrieval](../server/agent/retrieve.ts), [candidates](../server/agent/candidates.ts) and [scan](../server/agent/scan.ts).
4. A saved wish remains eligible until completion, cancellation, expiry or loss of scope. B’s scheduled scan can wake it without a browser. Check actual trigger records separately from manual scans. A new file can cause one proposal for Jo while Alex still sees no footage. Recheck revisions before accepting any delayed work.
5. Jo previews and approves the actual interval. An authorized A request can relay the released bytes from B. Authentication, recipient, scope, revision, expiry and range checks apply on the server. Seeking or replaying requires authorization. On lost permission the client stops and discards the sources within the two-second lease. The latest client allows one fresh start only for a stalled first renewal before display. Explicit denial closes playback. See [authority](../server/consent/authorize.ts), [reads](../server/http/grants.ts) and [client state](../shared/playback.ts).
6. Saving a permanent copy is a separate decision. A combined film requires approvals for the rendered result. Keep the delivery receipt and resolve ambiguous responses before sending again. Withdrawal cannot recall an already delivered copy. See [copy procedure](event-copies.md).

## Regular accounts and guests

```mermaid
flowchart TB
  Owner[Signed-in member] --> W[Account service]
  Guest[Email-verified guest] -->|invited event only| W
  W --> V[Persistent database and media volume]
  W -->|explicit search| P[Authenticated planning Sprite]
  W -->|discovery grant| In[Owned Box files]
  W -->|separate export grant| Out[Private Box destination]
  W -->|owner enabled categories| L[On-server search models]
  Owner -->|separate site| D[Visitor Sprite]
  D --> F[Fly connector gateway]
  F --> B[Demo Box]
  F --> I[Demo Pinecone index]
  F --> M[Planning provider]
```

The account service enforces membership and per-recipient grants in a shared process. The server operator can access originals, derived records and database backups. The hosted volume may retain deleted data in snapshots for seven days. The owner can disable discovery without deleting recordings. Local word, sound and picture discovery uses separately enabled evidence. A newly joined member has no prior grants. Leaving withdraws their contributions. A verified guest gets only the invited event. Production email delivery still needs verification.

Box discovery reads eligible files from the owner’s chosen subset. The provider grant can cover the entire Box account. If Box requires write scope for downloads, the operator must enable the disclosed mode and obtain fresh consent. The app uses a different grant to deliver a file. Disconnect removes linked imports and requests revocation. Temporary trial grants have been revoked. See [privacy](privacy.md) and [account configuration](deployment.md#account-library).

## A disposable visitor

The trial at [two live visitors](release-audit.md#two-live-visitors-on-30-december) ran the agent and both simulated camera roles on one admin-only Sprite. Each visit had a distinct session, storage generation, Box input folder, index scope and reserved attempts. The approved inputs were five staged excerpts. The service never needed the regular account cookie. It accepts no arbitrary visitor video in this exercise.

The [visitor worker](../server/demo/service.ts) checks queued work every 15 seconds while awake. This differs from the separate 15-minute owner automation. The trial used Fly’s Box gateway for intake, a custom gateway pinned to the demo index host for search and a custom planning gateway. The index shares the free project quota. Its underlying key has wider rights than the gateway. The temporary Box cleanup grant had separate authority and required a restricted outbound exception. Both the grant and the exception were retired.

Visits last at most 45 minutes. Expiry, reset or operator shutdown closes access. Cleanup must verify the receipt-bound file, its trash entry, index scope and local files. Hold a slot if any destination is unresolved. Preserve usage receipts, quarantine records and the last verified policy. Never roll back a spending ledger or a withdrawal. The [operator guide](private-demo-setup.md) describes the six retained folders, admission limits and restart conditions. The [audit](release-audit.md) distinguishes live evidence from simulator results, overdue cleanup and untested conditions.
