# Architecture and trust boundaries

## Current deployment model

```mermaid
flowchart LR
  Browser --> M["countershot.fly.dev · account Machine"]
  Cron["Independent UTC cron"] --> M
  M --> DB[(Direct MPG)]
  M --> Bucket["Private Tigris"]
  M --> A["WorkOS, owner Box clients, SMTP"]
  M --> P["Private planner Sprite"]
  M --> S["Private speech Sprite"]
  M -->|health and ready with pinned release| V["Visitor Sprite"]
  Browser -->|Try| V
  V --> C["Visitor Box, Pinecone and AI connectors"]
```

The old volume is mounted at `/legacy` with import disabled. The fixture-only legacy sample is a third, independent public experience.

## Proposed deployment

```mermaid
flowchart LR
  Old["Old host · navigation only"] -->|validated browser navigation| UI["Browser"]
  UI -->|canonical HTTPS| AS["Account Sprite · HTTP service"]
  UI -->|Try without account cookies| VS["Visitor Sprite · unchanged sessions"]
  AS -->|pin probe| VS
  AS -->|restricted 6PN and TLS| PG[(Single MPG writer)]
  AS -->|private manifest objects| TG["Tigris"]
  AS -->|direct| O["WorkOS, Box owner OAuth, SMTP"]
  AS -->|authenticated| P["Private planner"]
  AS -->|signed opt-in audio| S["Private speech adapter"]
  S --> DG["Deepgram connector"]
  P --> AI["Planning connector"]
  VS --> VC["Visitor-only connectors"]
  W["Quarter-hour exec automation"] -->|local authenticated wake| AS
```

Only the account service handles real identities, approvals and private media. No shared session cookie, wildcard origin, arbitrary proxy or customer credentials in the visitor. Each private adapter keeps its existing authentication. An app outage must leave the visitor's existing sessions and retirement process intact.

## Identity and data flow

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Account Sprite
  participant I as WorkOS or Box
  participant D as MPG
  participant T as Tigris
  B->>A: Fresh login or explicit owner connection
  A->>B: Host-only binding and provider authorization URL
  B->>I: Authorize the designated client
  I->>B: Return to exact callback on initiating origin
  B->>A: Present single-use response and binding
  A->>A: Validate session, expiry, intent and identity
  A->>I: Exchange once
  A->>D: Commit identity or scoped grant
  A-->>B: Session or confirmation without code
  B->>A: Upload a cleared recording
  A->>T: Stage private bytes and verify digest
  A->>D: Recheck permission and commit manifest transition
  D-->>A: Acknowledge
  A-->>B: Confirm only committed work
```

WorkOS may require an additional verified finish step. Password login remains same-origin. An unknown commit outcome terminates the writer. A staged object cannot be served until authorized and active.

## Scheduled discovery

```mermaid
sequenceDiagram
  participant E as Exec automation
  participant A as Account service
  participant D as Managed records
  participant P as Approved providers
  E->>A: Wake, wait for readiness, submit bounded run
  A->>D: Claim due leases and check receipts
  A->>P: Only eligible scoped operations
  A->>D: Revalidate version and approval, publish once
  A-->>E: Scheduled receipt with deferred and recovered counts
```

## Deployment and recovery

```mermaid
flowchart LR
  Tested["Tested main artifact"] --> Stage["Stage inactive release and verify"]
  Stage --> Drain["Pause triggers and drain old writer"]
  Drain --> Fence["Verify no auto-start or writer"]
  Fence --> Start["Select candidate, rebuild under lock"]
  Start --> Gate{"Readiness, identity and consent checks"}
  Gate -->|pass| Serve["Open approved traffic and one scheduler"]
  Gate -->|fail| Stop["Fence candidate and reconcile writes"]
  Stop --> Previous["Compatible previous release on current data"]
```

First cutover transfers the writer between hosts. Later updates switch local release directories on the same Sprite. A failed switch never restores old permission data.
