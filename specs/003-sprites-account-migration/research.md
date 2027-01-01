# Research and decisions

Reviewed 2027-01-02 against local main `bdb7071`. These are design inputs. No live resource, credential, remaining balance or current deployment was inspected. Check platform limits again before provisioning.

## Choose the execution boundary

[Hack-mas](https://fly.io/hackmas/) calls for an agent on Sprites using a connector. The canonical domain is a product goal. [Bixel's service bootstrap](https://github.com/ahmardchain/Bixel/blob/main/deploy/sprite-bootstrap.sh), [family provisioning](https://github.com/ahmardchain/Bixel/blob/main/deploy/family.py) and [visitor isolation](https://github.com/ahmardchain/Bixel/blob/main/bixel/demo.py) illustrate a public service, per-child forks and separate demo data. Countershot's events span owners, and authorization and withdrawal require a consistent shared record.

| Option | Delivery and cost | Reliability, privacy and scaling | Decision |
|---|---|---|---|
| A. One account Sprite and existing MPG/Tigris | Medium to high work. One new runtime plus rehearsals. Retains existing provider contracts | One writer limits horizontal scaling. Approved storage recovery already exists. Separate visitor and adapter permissions | Choose A, subject to gates |
| B. Authoritative SQLite and media on Sprite disk | Adds a full data migration, backup and retention system | Fork or restore could revive grants and private media. Harder rollback after new writes | Reject |
| C. Sprite per user | Highest provisioning and ongoing coordination costs | Stronger compute isolation. Requires distributed approval, cross-owner discovery, cleanup and consistency design | Defer |
| D. Frontend or proxy only | Fastest, keeps two compute bills | Preserves current recovery but depends on the old runtime | Fails FR-001 |

## Platform decisions and blocking experiments

1. **Identity and updates.** [Sprites 2 quickstart](https://docs.fly.io/sprites/quickstart) fixes a Linux amd64 image at creation. The default HTTP service has a short address and a service alias. Hold one named account Sprite, capture the provider-returned HTTPS origin and reject the alias. Stage versioned releases on its durable disk. Preserve a separate immutable bootstrap and prove runtime patching in place. Recreating a name is no URL guarantee. An unavoidable rebase requires another authorized origin migration. Verify CLI version, org generation and the [versioned API](https://docs.fly.io/sprites/sprites-2/overview). Do not reuse Sprites 1 calls.
2. **Runtime.** [Services](https://docs.fly.io/sprites/concepts/services) support explicit launch commands and at most 20 s stop grace. The Machine allows 30 s. Drain before stop, including commits that can wait 35 s. Prove image pull, user IDs, model paths, seccomp and failed launch recovery. The [file API](https://docs.fly.io/sprites/quickstart) accepts 16 MiB per file. Use verified bounded chunks or a supported large transfer and verify the entire archive before extraction.
3. **Transport.** [Platform limits](https://docs.fly.io/sprites/sprites-2/overview) currently give public requests 100 MB, responses 5 GiB and 100 s to first byte. The app's 180 s request timeout cannot override the edge. Measure cold rebuild plus actual operations, uploads, slow clients and provider timeouts. If necessary, acknowledge only durable work and poll existing job status. Preserve the final authorization check. The connector request limit of 32 MB can exclude a 32 MiB render plus overhead. Keep account export on separate direct owner OAuth.
4. **Storage and networking.** [Fly private networking](https://docs.fly.io/sprites/sprites-2/fly-private-network) permits the direct MPG hostname on the same org's default network. One connection per org. Reposting replaces policy and destinations. Default destination access can be broad. Capture existing policy privately, require a safe combined policy and prove negative access. If unrelated principals would gain access or lose required routes, stop. No public Postgres or generic org token in the Sprite.
5. **Sleep.** [Lifecycle](https://docs.fly.io/sprites/concepts/lifecycle) distinguishes suspension from a warm stop that restarts processes. Start with warm-stop, a measured idle interval and explicit holds for active bounded work. Avoid carrying a stale database client across sleep. Measure full cache rebuild at every restart. Gate on pending sign-in survival, costs and wake latency. Reject always-on as a default given the budget.
6. **Scheduling.** [Exec automations](https://docs.fly.io/sprites/sprites-2/automations) wake the Sprite and run as the sprite user. Use normal idle after completion, bounded local dispatch and a receipt. A successful trigger alone proves no completion. Only one automation runs concurrently. Reuse the existing scheduler's idempotency and account worker. [Internal networking](https://docs.fly.io/sprites/sprites-2/internal-network) offers grants to named services if later required. Keep currently authenticated adapter routes unchanged.
7. **Credentials.** [Connectors](https://docs.fly.io/sprites/sprites-2/connectors) mediate supported requests. [Scoped tokens](https://docs.fly.io/sprites/sprites-2/scoped-tokens) limit operator actions. Neither establishes a drop-in Fly App secret store for all runtime credentials. Require a demonstrated unattended, revocable secret delivery method before real credentials. [Egress rules](https://docs.fly.io/sprites/sprites-2/egress-policies) need explicit review for non-HTTP SMTP. Verify Tigris, gateway, DNS, private routing and SMTP independently. Do not expand private adapter or visitor privileges.
8. **Durability.** [Disk choices](https://docs.fly.io/sprites/sprites-2/disks) favor durable release directories for in-place upgrades. The cache now survives stops. Never checkpoint or fork a populated account Sprite. Verify cleanup on restart and retirement. Ephemeral disk alone would discard installed release state on cold start.

## Budget worksheet

Use the [published rates](https://docs.fly.io/sprites/sprites-2/overview) as an estimate only. Confirm organization pricing, billed memory, retained disk and accumulated charges outside Git before any live action.

| Incremental account runtime example | USD before credits |
|---|---:|
| 96 wakes/day × 60 awake seconds each including idle tail, 1 billed GB, 1 CPU in use, 2 hot GiB | 1.6 × (0.0385 + 0.021875 + 2 × 0.000683) ≈ 0.0988/day |
| 4 cold GiB retained for 24 h plus 1,000 storage writes/listings | 4 × 24 × 0.000027 + 0.005 ≈ 0.0076/day |
| Same utilization continuously for 24 h, same retained disk and requests | ≈ 1.49/day |

Illustrative workload only. A ten-minute idle tail could spend most of the day awake. Price staging, tests, registry, old service overlap and remaining redirect service separately. Add December and January usage, MPG, Tigris, frozen volume, existing Sprites, provider holds, planner reservations, pending charges and reporting lag once each. Require positive headroom under USD 10 before credits and every narrower cap through rollback and cleanup. Unknown spend or no safe margin blocks paid work. Keep existing STOP, manual shutdown ownership and visitor ledger intact.

## Evidence boundaries

[Managed storage evidence](../002-restore-discovery/evidence.md#managed-account-storage-on-1-january-2027) supports reuse of MPG and Tigris. [Visitor evidence](../002-restore-discovery/evidence.md#faster-visitor-opening-and-role-changes) records 4.233 s to first frame and a slow replay issue. Neither validates this migration. Compare like-for-like profiles and preserve the open hosted replay check. Reconfirm exact release identities from operator receipts, including any newer fixes.
