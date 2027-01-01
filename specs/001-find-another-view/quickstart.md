# Countershot quickstart and verification

Use the [architecture guide](../../docs/architecture.md) to choose an installation. The account workspace and paired services require a verified planning Sprite. The standalone exercise uses the five cleared clips and no external providers. The [two-visitor demo](../../docs/private-demo-setup.md) has separate permissions, limits and a separate origin. Its private trial has ended.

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

Checked 30 December 2026 on Windows with PowerShell 7, Node 24.11.1, npm 11.6.2, FFmpeg and FFprobe 8.0, Chrome and Fly CLI 0.5.42. Node may print a SQLite experimental warning. The Fly CLI is needed only for the operator steps. Keep the public app and any personal Box account out of local tests.

## Local sequence

Start in PowerShell on main. Run each step separately and stop on errors. For a provider-free check use `npm run verify` from the repository root. It builds an isolated snapshot using locked dependencies, runs all local suites and records the input fingerprint, counts and exclusions. For an interactive example follow [the sample instructions](../../docs/release.md#reproduce-on-loopback). Neither step requires private owner files. The following setup is for the separate operator-managed pair.

### 1. Configure before installing or preparing fixtures

Create an unused root. The shipped sample already includes its media. Only the private proof commands need separately cleared inputs and manifests. Keep the input pack, credentials and any test answers outside the checkout.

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

At T025 also test `infra/preflight.ps1` with `-DryRun` and, if authorized, `-Live` using confirmed accounts and a cleared input. Run the [gateway checklist](contracts/discovery-export.md#prove-the-gateways-first). Check one named service denial and real B-only grants for both providers. Test a pinned Box download and separately authorized disposable write with read-back. Check Pinecone document upsert, isolation, fused search, fetch and verified deletion. Record partial access as pending. Local work may continue after the timing gate.

### 3. Bootstrap, calibrate and verify

After withdrawal or expiry, run `npm run bootstrap -- --renew-invitations` with the same private data root. This replaces the two invitation codes in the private bootstrap file. Both owners must agree again. Existing credentials and originals stay in place.

Run bootstrap once. It creates two disposable owner identities, invitations and service credentials in `private/bootstrap.json` below the new data root. Protect that file and open it only on the test computer. Never paste its contents in a report. The first run returns created true. A repeat on the same complete store returns preserved true. If the store is incomplete, stop and reconcile it. On later starts reuse the same root and skip fixture preparation. The two roles need distinct browser profiles.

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
npm run test:infra
npm run test:browser
npm run verify
```

The last command is the aggregate runner introduced in T179. It includes the offline infrastructure checks. For an ordinary repeat, run that single aggregate command on the completed project. Run browser checks with a codec-capable browser. Use deterministic isolated test roots for each suite. Never run failure injection against real owner files.

### 4. Rehearse locally

- To try just the isolated sample, use `npm run build` then `npm run sample` from a clean shell without private settings. Open [the sample](http://127.0.0.1:4104/sample/). See the [two-profile walkthrough](../../docs/release.md). Stop this standalone process before using the combined launcher.
- For [offline development](../../README.md#run-the-personal-workspace-locally) only, `npm run dev` accepts `COUNTERSHOT_DEV_PLANNER=local` in `.env.local` with separate development accounts. This mode cannot verify hosted planning.
- For live checks, configure the authenticated [planning service](../../docs/deployment.md#private-planning-service) through private server settings for `COUNTERSHOT_PLANNER_URL` and `COUNTERSHOT_PLANNER_TOKEN`. Remove the local opt-in. Keep the model key in the Fly connector. Use a disposable `COUNTERSHOT_WORKSPACES` directory outside Git for the account service, separate from the pair data root. Model calls require consent and remaining allowance.
- With those prerequisites, `npm start` serves [accounts](http://127.0.0.1:4100/). Stop that process before using `npm run dev`, which also starts [Alex](http://127.0.0.1:4101/), [Jo](http://127.0.0.1:4102/), private comparison listeners and the [isolated sample](http://127.0.0.1:4104/sample/). Use the exact loopback addresses. Stop with Ctrl+C. Confirm all listeners stopped before restarting. The combined command and new production settings still need a clean live rehearsal. See [operations](../../docs/operations.md) for recovery and retirement.
- Pair and opt in. Pick the laugh and confirm the question. Before Jo responds, try the protected media path as Alex. Expect denial and no B media. Preview, trim, confirm and approve as Jo. Play both views, seek and replay. Inspect the actual excerpt outside the player. Repeat with decline, changed source, cancellation, expiry, revocation and another recipient.
- Test a saved miss with controlled input first. Reopen after a restart, interrupt a download, resume and run twice. Verify one review. Simulated arrivals, permission failures and manual checks must be labelled in the report.
- With fixture adapters, inject an out-of-scope top hit, omitted competitor, stale version and missing page. Exercise dismissal, withdrawal and delayed deletion. Simulate both save formats, refusals, a lost response and duplicate confirmation. Verify the sample cannot reach these providers or save routes.

## Real deployment rehearsal

After confirming available capacity, cost and account permissions, reuse the three verified dedicated preflight Sprites 2 in one organization using the reviewed deployment scripts. Keep credentials out of command arguments. Follow [Fly service setup](https://docs.fly.io/sprites/concepts/services) and the [listener matrix](contracts/http.md#internal-services). Register separate web and internal listeners on their declared ports. Verify every allowed connection and a genuine denied archive read without exposing files.

1. Recheck the dedicated cleared Box account connection through Fly. Disable broad access and grant only B. Explain the broad provider permission before Jo opts into one folder. From the authorized Sprite use `sprite-env connectors find box`. Check the selected account, connected status, gateway and usage example. Confirm A and C lack access. Capture a redacted list and download receipt. Also run `sprite-env connectors find pinecone` on B. Verify the selected account and pinned API header. Confirm schema, upsert and retrieval against cleared data, deny A and C on both connectors and keep the write and deletion evidence.
2. Register five-minute cleanup and recovery maintenance on each private role with `infra/sprites.ps1`. Check the existing schedules before creating anything. Create one immediate example and a different saved wish with no match. Put B to sleep. Add one real clip to the selected folder. Use a [scheduled exec automation](https://docs.fly.io/sprites/sprites-2/automations) to run the B worker every 15 minutes. Example for a missing scan schedule only, for the proposed deployed layout after the CLI upgrade and app installation, with `FLY_ORG` set locally.

```powershell
flyctl sprites automations create -o $env:FLY_ORG countershot-b scan --cron '*/15 * * * *' --timezone UTC --exec --after sleep_if_woken --timeout 10m -- node /home/sprite/countershot/dist/server/worker.js scan
flyctl sprites automations get -o $env:FLY_ORG countershot-b scan
```

3. Record trigger time, start, completion, exit code, original wish alias, indexed windows, fused rank, measured shift and a single review. Repeat manually with **Check now**. Expect no duplicate. Disconnect each connector in a controlled drill. A failed check remains incomplete. Restore access.
4. Use a fresh valid grant per case. Rehearse [Jo's excerpt and both sides](contracts/discovery-export.md#save-a-keepsake) with separate authorization to write real test files. Open each file in Box, compare the approved digest, inspect decoded boundaries, confirm private access and repeat the scan. Expect no re-import. Verify refusal by each person and label simulated response loss.
5. Replace or move the current source. Check immediate denial, retired ID removal and new-version preparation. Withdraw the collection grant and verify absence of its scoped documents within 15 minutes. Leave already delivered outputs under Jo's control. Close test wishes and pause unneeded schedules only after remaining release checks.
6. Deploy the isolated fixture-only sample container (`infra/sample.Dockerfile` + `fly.sample.toml`) as a single Fly App Machine (`countershot-sample`) serving both `dist/web-sample` and `/sample/api/*` on one origin. Verify availability and cost first. Run two fresh sessions through the public URL, approve in one, decline and reset in the other. Verify uncached media, cookie isolation, no uploads and no access to owner Sprites or connectors. Clearly label role simulation, staged captures and elapsed-time cuts.

## Release evidence

Before opening labels, follow the [freeze and scoring protocol](../../docs/evaluation.md#3-blinded-scoring-protocol-for-the-current-candidate). The local reference command requires both `--manifest` and `--freeze` for held-out work. Follow [SC-004](../../docs/benchmark.md) separately for the live workload. Repeat `infra/verify.ps1 -Release` before publication, after deployments and against final public links. Compare the actual identifiers. Record measured and pending results separately in [the results ledger](../../docs/results.md).

Prepare one captioned 90-second demonstration and a short description. Recheck [Hack-mas rules](https://fly.io/hackmas/) and the [live form](https://docs.google.com/forms/d/e/1FAIpQLSfyfa0GMCBakU0rt54H54aFKYaVroS7R0yL96fNtbItREuRxg/viewform). Target 16:00 Pacific on January 1, 2027 ahead of the 23:59 Pacific deadline. Verify the public GitHub repository, public demo URL and approved post tagging `@flydotio` from a fresh browser. Name both connectors only after verifying them. Include the redacted evidence link in the judge note. Obtain authorization before publishing, posting or submitting. Retain the receipt privately.
