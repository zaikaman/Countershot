# Countershot quickstart and verification

This is an implementation runbook. The repository currently contains planning documents. The npm scripts, services and test datasets below are deliverables for implementation. They have not been run. See the [plan](plan.md) and [research](research.md).

## Check the workstation

From the project root in PowerShell, stay on main.

```powershell
git branch --show-current
node --version
npm --version
ffmpeg -version
ffprobe -version
ffmpeg -hide_banner -encoders 2>&1 | Select-String -Pattern 'libx264 | aac '
flyctl version
```

Observed on 2026-12-26 — Node 24.11.1, npm 11.6.2, FFmpeg and FFprobe 8.0 with H.264 and AAC encoding available. The built-in SQLite smoke query returned 3.50.4 with an experimental warning. Fly CLI 0.4.40 is below the 0.5.34 minimum for the documented [Sprites commands](https://docs.fly.io/sprites/sprites-2/connectors). Upgrade before using the laptop examples and recheck the version. No account or budget has been verified.

## Local sequence

Use a fresh PowerShell session from the project root. **These commands are the interface to implement.** During development use only the commands available at the named checkpoint. For a clean completed build follow sections 1–4 in order. Keep owner credentials and test inputs outside the checkout. Run live operations only with the appropriate account, cost and recording permissions.

### 1. Configure before installing or preparing fixtures

Arrange two independently recorded views per positive example and separate negatives as described in [the task list](tasks.md). Use 20–40 second takes, both start orders, an observable cue, a wrong view and a repeated take. Verify publication rights separately. Keep original inputs and private answers separate from the disposable application root.

```powershell
if ((git branch --show-current) -ne 'main') { throw 'Use main' }
$privateBase = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Countershot'
$env:COUNTERSHOT_DATA_ROOT = Join-Path $privateBase ('run-' + [guid]::NewGuid().ToString('N'))
$proofManifest = Join-Path $privateBase 'inputs/proof.json'
$tuningManifest = Join-Path $privateBase 'inputs/tuning.json'
$evaluationManifest = Join-Path $privateBase 'inputs/held-out.json'
if (Test-Path -LiteralPath $env:COUNTERSHOT_DATA_ROOT) { throw 'Choose a new data root' }
npm ci
npm run build
npm run fixtures:prepare
```

Run commands individually and stop on any nonzero exit. The fixture command creates A, B, C and visitor subdirectories under that new root. Keep the same root through restarts. On a clean reproduction use the released fixtures, preselected configuration and a new root. Do not regenerate a production calibration from evaluation fixtures. A run without private inputs can exercise the sample and synthetic suites. It cannot certify the real recording gates.

### 2. First proof and early access check

The local proof in T018–T025 uses only proof scripts and needs no web, database, provider or owner session. The separate live check at T025 requires authorized access. In an incremental build, use `npm run build:proof` in place of the full build. Complete setup T001–T014 first.

```powershell
if (!(Test-Path -LiteralPath $proofManifest)) { throw 'Supply the cleared proof manifest' }
$env:COUNTERSHOT_TEST_MANIFEST = $proofManifest
try {
    npm run proof -- --manifest "$env:COUNTERSHOT_TEST_MANIFEST"
    if ($LASTEXITCODE -ne 0) { throw 'Proof failed' }
} finally {
    Remove-Item -LiteralPath Env:COUNTERSHOT_TEST_MANIFEST -ErrorAction SilentlyContinue
}
```

Require three independent pairs within 100 ms and three correct refusals, both start orders and a case excluding the calibration clap. Report source aliases, signed offsets, runner-up, coverage, median and worst error. Repeat once with better cleared inputs if needed. Document a repeated failure before changing the product.

At T025 also test `infra/preflight.ps1` with `-DryRun` and, if authorized, `-Live` using the confirmed `FLY_ORG` and operator-selected cleared item. Follow the T025 preflight procedure for a real service denial and a real B-only list, metadata and pinned content read. Keep deployment pending if access is blocked. Local tests may continue after the media proof passes.

### 3. Bootstrap, calibrate and verify

T038 introduces the one-time interactive bootstrap. Create the two test identities, invitation material and service credentials under the prepared private root without echoing credentials. Use distinct browser profiles. On later starts skip both bootstrap and fixture preparation. For T049 run `npm run test:foundation` including middleware harnesses, session browser tests and dry-run provisioning. This gate has no scheduler or real recording endpoint dependency.

```powershell
npm run bootstrap
```

At T063, the builder uses the disjoint tuning manifest once to select and freeze thresholds. Run `npm run calibrate -- --manifest "$tuningManifest"` and rebuild. A reviewer uses the shipped thresholds and skips calibration. Keep private truth inaccessible to role processes. The [measurement protocol](contracts/agent-media.md#calibration-and-measurement) defines calibration, held-out sets and latency.

```powershell
npm run build
npm run typecheck
npm run lint
npm test
npm run test:contract
npm run test:integration
npm run test:browser
npm run verify
```

The last command is the aggregate runner introduced in T179. It includes the offline infrastructure checks. For an ordinary repeat, run that single aggregate command on the completed project. Run browser checks with a codec-capable browser. Use deterministic isolated test roots for each suite. Never run failure injection against real owner files.

### 4. Rehearse locally

- After calibration and verification, run `npm run dev` to launch the planned Express owner services at `http://localhost:4101` and `http://localhost:4102`, internal comparison on loopback and the isolated sample at `http://localhost:4104`. Serve the built Vite assets from each owner for a same-origin rehearsal. Use distinct browser profiles and the two provisioned test identities. Bind local-only listeners to loopback.
- Start in policy mode. To test direct AI planning, set `AI_MODEL`, `AI_API_KEY` and `AI_BASE_URL` only for the requester process through local secret configuration. Confirm the compatible API root and consent before a real request. Never prefix secrets with `VITE_`. Use mocked responses in automated tests. [Mode details](contracts/agent-media.md#optional-model-on-a).
- Pair and opt in. Pick the laugh and confirm the question. Before Jo responds, try the protected media path as Alex. Expect denial and no B media. Preview, trim, confirm and approve as Jo. Play both views, seek and replay. Inspect the actual excerpt outside the player. Repeat with decline, changed source, cancellation, expiry, revocation and another recipient.
- Test a saved miss with controlled input first. Reopen after a restart, interrupt a download, resume and run twice. Verify one review. Simulated arrivals, permission failures and manual checks must be labelled in the report.

## Real deployment rehearsal

After confirming available capacity, cost and account permissions, reuse the three verified dedicated preflight Sprites 2 in one organization using the reviewed deployment scripts. Keep credentials out of command arguments. Follow [Fly service setup](https://docs.fly.io/sprites/concepts/services) and the [listener matrix](contracts/http.md#internal-services). Register separate web and internal listeners on their declared ports. Verify every allowed connection and a genuine denied archive read without exposing files.

1. Recheck the dedicated cleared Box account connection through Fly. Disable broad access and grant only B. Explain the broad provider permission before Jo opts into one folder. From the authorized Sprite use `sprite-env connectors find box`. Check the selected account, connected status, gateway and usage example. Confirm A and C lack access. Capture a redacted list and download receipt.
2. Register five-minute cleanup and recovery maintenance on each private role with `infra/sprites.ps1`. Check the existing schedules before creating anything. Create one immediate example and a different saved wish with no match. Put B to sleep. Add one real clip to the selected folder. Use a [scheduled exec automation](https://docs.fly.io/sprites/sprites-2/automations) to run the B worker every 15 minutes. Example for a missing scan schedule only, for the proposed deployed layout after the CLI upgrade and app installation, with `FLY_ORG` set locally.

```powershell
flyctl sprites automations create -o $env:FLY_ORG countershot-b scan --cron '*/15 * * * *' --timezone UTC --exec --after sleep_if_woken --timeout 10m -- node /home/sprite/countershot/dist/server/worker.js scan
flyctl sprites automations get -o $env:FLY_ORG countershot-b scan
```

3. Record the scheduled time, start, completion, exit status, original wish alias, version and one review. Run **Check now** separately. Confirm no duplicate. Disconnect in a controlled test and verify an incomplete check is reported. Restore access, close the wish, verify deletion, and pause test schedules when no longer required.
4. Deploy the fixture-only web build on Vercel with the fixed sample rewrite to a single Heroku container. Verify availability and cost first. Run two fresh sessions through the public URL, approve in one, decline and reset in the other. Verify uncached media, cookie isolation, no uploads and no access to owner services. Clearly label role simulation, staged captures and elapsed-time cuts.

## Release evidence

Freeze release inputs, compare deployed build identities and run `npm run evaluate -- --manifest "$evaluationManifest"` on the separate 20 positive and 20 negative set. Run the 100-search warm trial separately with the compiled runner `node dist/scripts/benchmark.js` against the authorized deployed test collection. Repeat `infra/verify.ps1 -Release` before publication, after any redeploy and on final public links using the [release procedure](plan.md#release-reconciliation). Follow [SC-001 through SC-009](spec.md#measurable-outcomes). Keep the cleared manifest, runtime versions, collection sizes, timings, baselines, failures, redacted service receipts and distinction between real and simulated tests in `docs/results.md`. Record unmeasured checks as pending.

Prepare a 90-second captioned demonstration, code link, short description and walkthrough. Recheck [Hack-mas eligibility, daily challenge and submission instructions](https://fly.io/hackmas/). The published deadline is before midnight PST at the end of January 1, 2027. Aim for 16:00 PST. Obtain separate authorization before publishing footage, posting the tagged demo or submitting. Verify links from a fresh browser and retain the receipt.
