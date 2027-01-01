# Runtime and credential contract

Use the tested production image by digest as a bootstrap candidate. Verify an explicit service command runs once on 0.0.0.0:8080, drops to the application user and uses `/data/workspaces`. Keep Node 24, `/usr/local/bin/python3.12`, `/opt/countershot/models`, `/opt/countershot/media/bin`, FFmpeg/FFprobe 8 and existing model hashes. Test the automation user exists separately. Never run workers with network access or inherited provider secrets. Verify the existing seccomp denial probes in the actual image.

**First gate.** Verify the operator has recoverable originals and an approved delivery mechanism. A Fly secret name alone cannot restore a credential. Prefer an existing secret manager with a narrowly scoped, revocable workload identity, memory-only handoff at startup and no operator needed on wake. Prove with a canary across cold starts, rotation, denial, logs, process isolation and release rollback. If unavailable, block production and record the missing dependency. Do not introduce a new secret service on the deadline path or improvise plaintext files, Docker layers, shell arguments, snapshots or forkable credentials.

| Source today | Destination and scope | Rotation and test |
|---|---|---|
| Machine secrets `COUNTERSHOT_DATABASE_URL`, `CS_BUCKET_NAME`, `CS_AWS_ACCESS_KEY_ID`, `CS_AWS_SECRET_ACCESS_KEY` | Account startup to storage worker only | Verify TLS, bucket and denied outside access. Coordinate rotation with writer stop |
| `COUNTERSHOT_BOX_CLIENT_ID`, `COUNTERSHOT_BOX_CLIENT_SECRET`, `COUNTERSHOT_BOX_ENCRYPTION_KEY`, `COUNTERSHOT_BOX_EXPORT_CLIENT_ID`, `COUNTERSHOT_BOX_EXPORT_CLIENT_SECRET` | Separate owner clients, existing key unchanged | Keep IDs stable, rotate secrets independently, verify old and refreshed grants both directions |
| `WORKOS_API_KEY`, `WORKOS_CLIENT_ID`, `WORKOS_AUDIT_ORGANIZATION_ID` | Account entry and audit only | Verify production mode, callback and allowed audit events, test revoked key |
| `COUNTERSHOT_SMTP_HOST`, `COUNTERSHOT_SMTP_PORT`, `COUNTERSHOT_SMTP_USER`, `COUNTERSHOT_SMTP_PASSWORD`, `COUNTERSHOT_MAIL_FROM` | Guest mail only | Rotate sender grant and verify controlled inbox with permission |
| `COUNTERSHOT_PLANNER_TOKEN`, `DEEPGRAM_SPRITE_TOKEN`, `DEEPGRAM_SIGNING_KEY` | Existing authenticated account adapters | Verify exact origins, signed expiry and failures after rotation. No direct fallback |
| `COUNTERSHOT_WAKE_TOKEN`, `COUNTERSHOT_WAKE_STOP` | Scheduler and verifier only | Separate staging and production, disable previous trigger, verify invalid and expired cases |
| Production CI deploy credentials and `COUNTERSHOT_VISITOR_DEPLOY_TOKEN` | Separate account-only release principal, existing visitor-only principal, recovery-only Machine access | Scope operations and identity, expire/revoke staging rights. Treat arbitrary exec as privileged. Deny unrelated Sprites, checkpoints and forks |

Retain all enablement, retention, routing, audit, registration and spending switches in the verified configuration. Fail startup on missing production settings, reject test keys and unsafe worker mode. Keep logs to redacted operation, status and duration. No transcripts in alignment or private data in audit events.
