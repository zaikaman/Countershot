# Fast verification path

> **Superseded by [004 · Personal Sprites](../004-personal-sprites/tasks.md).** Historical proposal only. Do not execute this migration or merge its implementation branches.

From the repository root in PowerShell, select 003 on fresh checkouts if the ignored local selector is missing or stale.

```powershell
git branch --show-current
git status --short
$env:SPECIFY_FEATURE_DIRECTORY = 'specs/003-sprites-account-migration'
& ./.specify/scripts/powershell/check-prerequisites.ps1 -Json -RequireTasks -IncludeTasks
```

Use main or the two [assigned branches](parallel.md). Preserve unrelated changes. Start at [tasks](tasks.md). No setup reset. Keep planning local.

## During implementation

Use focused regressions or `npm run verify:quick`. For actual pass inputs, including committed paths, use one comma-separated list. Example for a storage change only:

```powershell
npm run verify:affected -- --files server/store/cloud.ts,server/store/cloud-worker.ts,tests/integration/cloud-storage.test.ts
```

If selection expands to full while iterating, run relevant suites directly, record coverage and avoid duplicate runs. Windows caps are six integration, eight contract and six browser workers total. Example after building, if not already covered:

```powershell
npm run test:browser -- tests/browser/partners.spec.ts tests/browser/guest-return.spec.ts tests/browser/demo-entry.spec.ts --workers=6
```

Follow [V1–V11](verification-matrix.md). The existing optional [MPG test](../../docs/operations.md#managed-account-storage) uses a proxy and needs separate test storage. It cannot prove Sprite networking. No production secrets in local tests.

## Authorized hosted work only

Verify current CLI support and protected target, test account storage, network grants and caps before provisioning. Use the [release contract](contracts/deployment.md) and record exact working commands from the isolated trial. No invented deploy command. Require verified stage, inspect, drain, activate and reverse operations before production. Run `npm run verify:release` on the clean final candidate once, repeat only for failed checks or changed release inputs. Follow the [cutover](cutover.md) and [rollback](rollback.md).
