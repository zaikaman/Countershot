# Recovery by decision point

> **Superseded by [004 · Personal Sprites](../004-personal-sprites/tasks.md).** Historical proposal only. Do not execute this migration or merge its implementation branches.

The release operator freezes deployments and scheduling, closes uncertain access and records the failing phase. Never start two writers. If ownership cannot be proven, stay closed.

| Failure | Immediate action |
|---|---|
| Preflight or staging | Leave production unchanged. Revert staged provider or network settings only if safe. Remove isolated trial access under its cleanup grant |
| Old host fenced, new lock not acquired | Prevent all new Sprite starts and confirm no lock. Return to the previous managed service |
| New lock acquired, validation fails | Drain and stop candidate. Disable wake and autorestart. Verify lock released, reconcile all effects, reverse transfer |
| New writes, approvals or deletions accepted | Preserve current MPG and bucket. Compare newly acknowledged changes and reconcile uncertain commits against receipts before restarting a compatible executable |
| Auth, old links, critical UX or deployment regression | Stop fresh logins and unsafe redirects. Restore provider registrations, bridge, release and pin together. Invalidate transferred sessions |
| Media, disk or database failure | Halt protected traffic, isolate failed cache, verify active manifests and private bytes. If authority is inconsistent, keep closed for data recovery |
| Lost wake, suspension, provider failure or budget breach | Pause trigger and paid work. Reconcile leases and usage before resuming. Do not hide an outage with a provider switch. If normal service cannot resume safely, reverse transfer within reserve |

## Reverse transfer

1. Disable new activation, traffic and trigger. Drain before termination. Prove the candidate cannot reacquire the lock. Inspect for committed changes, pending media, export receipts, withdrawals and ambiguous spend.
2. Restore the last compatible executable, configuration and visitor pair. For the first switch, replace the bridge with the managed Machine under maintenance. For later releases, select the previous directory on the same Sprite. Keep original keys and current managed data. Never import `/legacy`, rewind a checkpoint or restore a database independently of objects.
3. Restore exact callbacks, origin, safe return paths and any changed route policies without disrupting other services. Disable forward navigation loops. Start the sole writer, rebuild and verify identity, session retirement, grants, object hashes and new-write survival.
4. Reopen only after a fresh sign-in, authorized playback, withdrawn playback denial, visitor readiness and old-link checks. Resume only the corresponding scheduler and confirm its receipt. Record time, remaining impact, costs and recovery owner. A failed recovery stays closed for investigation.
