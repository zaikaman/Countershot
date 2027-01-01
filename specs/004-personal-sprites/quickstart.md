# Verification and rollback

Work in PowerShell with full command names. From a checkout containing 004:

```powershell
git branch --show-current
git status --short
$env:SPECIFY_FEATURE_DIRECTORY = 'specs/004-personal-sprites'
& ./.specify/scripts/powershell/check-prerequisites.ps1 -Json -RequireTasks -IncludeTasks
```

Use [handoff](handoff.md) for parallel work and [tasks](tasks.md) for order. Reuse [002 proof](../002-restore-discovery/evidence.md) where unchanged. Run focused suites first. Run `npm run verify:affected -- --files <comma-separated-paths>` once per actual diff including commits. If the selector expands to full while developing, run relevant suites directly. Run `npm run verify:release` once on a clean final candidate, repeat only on failure or changed release inputs. No overlapping full checks. Across Windows worktrees cap integration at 6, contract at 8, browser at 6.

| Gate | Independent trial and denial | Evidence |
|---|---|---|
| V1 Visitor | Direct load, stale link, account handoff, Try, reload, role switch, two profiles, full and resume, reset, sign-in and guest return. Countdown → family → wedding with unrelated and correct arrival → approval → reveal → withdrawal. Verify no new allocation on plain loads | Desktop and emulated phone controls, first-frame timing, visitor pin, real vs simulated providers. Physical device separately |
| V2 Binding | Two isolated installations, concurrent duplicate creation, wrong credential, swapped lease, expired task, rebind, stale agent after restart, quota failure, pause and cleanup | Server and worker identity checks, independent receipts, no stored peer signals, no excess charges |
| V3 Discovery | Two pre-authorized owners, wrong then correct arrival with browsers closed through actual scheduled execution. Inspect both workers and planner. Deny stale response, partial pages, duplicate file, unauthorized recipient, late joiner, reversal after withdrawal | One live check per agent, connector route, timings and private review. Match error under 100 ms on known fixture. Withdrawal within two seconds |
| V4 Recovery | Simulate offline owner, cancellation, lost acknowledgement, unknown provider charge, interrupted provisioning and failed deploy. Check unrelated customers, storage, guest access, visitor health, admission and active sessions | No competing execution, stale access, duplicate effects, ledger resets or changed callbacks. Confirm restoration of stable build and pin |
| V5 Later | Self-service opt-in race, over-cap, deletion and restart | One active binding, truthful status, no silent fallback |

**Authorized live proof only.** Check time, organization quota, original spend, grants, test owners and private rollback receipt before provisioning. Use cleared fixtures and controlled inboxes with explicit authority. Wait for actual scheduled completions. The public visitor and two-owner tests are separate. A skipped test is open. Keep private evidence outside Git and record only redacted outcomes in [evidence](evidence.md).

**Rollback.** Stop new enrollment and dispatch. Pause the two owner automations and invalidate generations. Deny and drain unresolved tasks. Preserve delegated wishes in a paused state. Before returning to an older coordinator prove it cannot pick up previously delegated work locally. If incompatible, leave the feature disabled on the compatible build. Keep the account Machine, original cron, callbacks, single writer, committed data and withdrawal history intact. Restore visitor package and matching account pin together if affected. Verify existing visits, denials, account health and independent cleanup. Reconcile pending charges and provider effects before retry. Purge scoped artifacts and retire only approved resources. Never rewind customer data.

## Operator checklist

1. Confirm actual running release pair from a private operator receipt, independent package fingerprint, current usage including reservations and the latest verified backup. Do not use a dated 002 entry as current proof. Identify an owner for shutdown and an approved end time. Skip live work if time cannot cover verification and cleanup.
2. Prepare approved test capacity, credential rotation and denied outbound controls. Run the provisioner in dry-run mode. Compare desired and observed resource identities before applying. Never recreate an installation on an ambiguous response. Do not turn on public access to owner workers.
3. For the pilot, record the two processing approvals and clear origin of each recording before activation. Verify both automations, their generation-specific authorizations and the coordinator denial path. Stage the unrelated and correct arrivals separately. Keep the existing account cron active. Verify there is no competing local proposal. Observe real completion receipts and check the exposed and withheld fields for both people.
4. Before promoting any demo change, require the current main tip, passing release checks, paired rollback artifacts and an independently verified visitor fingerprint. Keep the existing [visitor procedure](../../docs/operations.md#updating-try-countershot-with-fly). Do not reset someone else's session or cleanup allowance. Verify account and Sprite health separately after rollout.
5. Stop for unexpected access, a changed grant, duplicate review, inability to withdraw, unknown charge, missing receipt, unavailable cleanup or insufficient time. Use the rollback procedure above. Distinguish approval to run a private trial from permission to release, disclose evidence or submit the project.
