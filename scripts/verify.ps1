# Local candidate check. No live endpoints, benchmark manifests or release operations.
[CmdletBinding()]
param([ValidateRange(1, 2)][int]$WindowsWorkersPerShard = 2)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$repo = Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $repo
if ((git branch --show-current) -ne 'main' -or $LASTEXITCODE) { throw 'Verify from main.' }
$branchHead = git rev-parse HEAD
if ($LASTEXITCODE) { throw 'Cannot identify HEAD.' }
$root = Join-Path $repo ('dist/verification/' + [guid]::NewGuid().ToString('N'))
$candidate = Join-Path $root 'candidate'
New-Item -ItemType Directory -Path $candidate | Out-Null
$manifest = @('package.json','package-lock.json','tsconfig.json','tsconfig.web.json','tsconfig.server.json',
  'eslint.config.js','playwright.config.ts','fly.sample.toml','fly.workspace.toml','.dockerignore')
$manifest += git ls-files --cached --others --exclude-standard -- scripts server shared web tests infra fixtures/cleared fixtures/visitor fixtures/party fixtures/reveal
if ($LASTEXITCODE) { throw 'Could not enumerate the verification inputs.' }
$sha256 = [System.Security.Cryptography.SHA256]::Create()
function Get-FastSha256([string]$FilePath) {
  $stream = [IO.File]::OpenRead($FilePath)
  try {
    return ([BitConverter]::ToString($sha256.ComputeHash($stream))).Replace('-', '')
  } finally {
    $stream.Dispose()
  }
}
$hashes = foreach ($name in ($manifest | Sort-Object -Unique)) {
  if ($name -match '(^/|:|\\|(^|/)\.\.(/|$)|(^|/)\.env)' -or
      $name -notmatch '\.(ts|tsx|js|mjs|ps1|py|css|html|sql|json|woff2|txt|jpg|webp|svg|md|toml|dockerignore|Dockerfile|mp4)$' -or
      ($name -match '^fixtures/party/' -and $name -cnotmatch '^fixtures/party/(manifest\.json|(room-0[123]|seat-0[12])\.(mp4|json))$') -or
      ($name -match '^fixtures/reveal/' -and $name -cnotmatch '^fixtures/reveal/(manifest\.json|(clue|guess|balloon)\.(mp4|json))$') -or
      ($name -match '^fixtures/visitor/' -and $name -cnotmatch '^fixtures/visitor/(manifest\.json|(clue|guess|balloon)\.(mp4|json))$') -or
      ($name -match '\.mp4$' -and $name -notmatch '^fixtures/((cleared|party)/(room|seat)-\d\d|(visitor|reveal)/(clue|guess|balloon))\.mp4$')) {
    throw 'Unexpected verification input. Review the source allowlist.'
  }
  $from = Join-Path $repo $name
  if (!(Test-Path -LiteralPath $from -PathType Leaf)) { continue }
  $source = Get-Item -Force -LiteralPath $from
  for ($item=$source; $item -and $item.FullName -ne $repo; ) {
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Symbolic link in verification inputs.' }
    if ($item -is [IO.DirectoryInfo]) { $item=$item.Parent } else { $item=$item.Directory }
  }
  $to = Join-Path $candidate $name
  [void][IO.Directory]::CreateDirectory((Split-Path $to -Parent))
  [IO.File]::Copy($from, $to, $true)
  (Get-FastSha256 $to) + '  ' + $name
}
$checksum = Join-Path $root 'inputs.sha256'
[IO.File]::WriteAllLines($checksum,[string[]]$hashes,[Text.UTF8Encoding]::new($false))
$identity = Get-FastSha256 $checksum
if ((Get-FastSha256 (Join-Path $candidate 'fixtures/cleared/manifest.json')) -ne
    'EBC1BBC091329495CC60B302D48A5A25BAFBF208A46550BBAB01A41185B5BA94') {throw 'Clearance review required.'}
$visitor = Join-Path $candidate 'fixtures/visitor'
if ((Get-FastSha256 (Join-Path $visitor 'manifest.json')) -ne
    '58ce9e559d30a3169bbf89fb697ef9e1ba338eba7d3cafcccd864a0eeca9732e') { throw 'Visitor clearance review required.' }
foreach ($item in (Get-Content (Join-Path $visitor 'manifest.json') -Raw | ConvertFrom-Json).items) {
  if ((Get-FastSha256 (Join-Path $visitor ($item.alias + '.mp4'))) -ne $item.sha256 -or
      (Get-FastSha256 (Join-Path $visitor $item.captionFile)) -ne $item.captionSha256) {
    throw 'Visitor recording or captions changed.'
  }
}
foreach ($set in @(
  @{directory='party';pin='43438996adf24fe6351cda9a0f684344edadf7edda698aca7e80c27ae82f10f7'},
  @{directory='reveal';pin='ea12db0a0e8e9db8308f730c6ae8799ef1e679dd51dee012663e22c07e77673b'}
)) {
  $folder = Join-Path $candidate ('fixtures/' + $set.directory)
  $receipt = Join-Path $folder 'manifest.json'
  if ((Get-FastSha256 $receipt) -ne $set.pin) { throw 'Celebration clearance review required.' }
  foreach ($item in (Get-Content $receipt -Raw | ConvertFrom-Json).items) {
    if ((Get-FastSha256 (Join-Path $folder ($item.alias + '.mp4'))) -ne $item.sha256 -or
        (Get-FastSha256 (Join-Path $folder $item.captionFile)) -ne $item.captionSha256) {
      throw 'Celebration recording or captions changed.'
    }
  }
}
$records = [ordered]@{
  head=$branchHead; input=$identity; started=[DateTime]::UtcNow.ToString('o'); status='incomplete'
  suites=@(); excluded=@('live providers','physical devices','held-out scoring','publication','optional container checks')
}
function Save-VerificationRecord {
  $records | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $root 'results.json') -Encoding UTF8
}
Save-VerificationRecord
Write-Host "Testing snapshot $identity in $root"
# The child PowerShell process owns its environment. Never inherit provider credentials or test overrides.
foreach ($entry in Get-ChildItem Env:) {
  if ($entry.Name -match '^(COUNTERSHOT_|OWNER_|CS_|SPRITE|FLY_|AI_|OPENAI_|DEEPGRAM_|WORKOS_|BOX_|PINECONE_|VITE_|PLAYWRIGHT_|NODE_OPTIONS|FORCE_COLOR|NODE_ENV|NODE_PATH)') {
    [Environment]::SetEnvironmentVariable($entry.Name,$null,'Process')
  }
}
$env:NO_COLOR='1'
$env:CI='true'
$env:COUNTERSHOT_FFMPEG_THREADS='1'
$env:COUNTERSHOT_NO_TEST_CACHE='1'
# On busy Windows hosts use one worker per shard without changing coverage or deadlines.
$shardWorkers = if ($IsWindows) { $WindowsWorkersPerShard } else { 3 }
$env:COUNTERSHOT_PLAYWRIGHT_WORKERS = [string](2 * $shardWorkers)
$env:NODE_NO_WARNINGS='1'
$env:PLAYWRIGHT_JSON_OUTPUT_NAME=Join-Path $root 'browser.json'
$npm = if ($env:OS -eq 'Windows_NT') {'npm.cmd'} else {'npm'}
$npx = if ($env:OS -eq 'Windows_NT') {'npx.cmd'} else {'npx'}
function Invoke-LocalStage([string]$Stage,[string[]]$Arguments,[string]$Kind='command',[string]$Exe=$npm) {
  $sw=[Diagnostics.Stopwatch]::StartNew()
  $log=Join-Path $root ($Stage+'.log')
  Write-Host "Running $Stage"
  $ErrorActionPreference='Continue'
  & $Exe @Arguments *> $log
  $code=$LASTEXITCODE
  $ErrorActionPreference='Stop'
  $sw.Stop()
  $row=[ordered]@{stage=$Stage;exit=$code;elapsedMs=[math]::Round($sw.Elapsed.TotalMilliseconds);status='incomplete'}
  $records.suites+=@($row)
  Save-VerificationRecord
  if ($code -ne 0) {
    Get-Content -LiteralPath $log -Tail 15 | Write-Host
    Write-Error "Failed $Stage with exit $code" -ErrorAction Continue
    exit $code
  }
  $raw=Get-Content -LiteralPath $log -Raw
  if ($Kind -eq 'node') {
    if ($raw -notmatch '(?m)\bpass\s+(\d+)\s*$') { throw "Missing pass count for $Stage." }
    $row['passed']=[int]$Matches[1]
    if ($raw -notmatch '(?m)\bskipped\s+(\d+)\s*$') { throw "Missing skip count for $Stage." }
    $row['skipped']=[int]$Matches[1]
    if ($raw -match '(?m)\b(todo|cancelled|fail)\s+[1-9]\d*\s*$') { throw "Unfinished cases in $Stage." }
  } elseif ($Kind -eq 'pester') {
    if ($raw -notmatch 'Passed:\s*(\d+).*?Skipped:\s*(\d+)') { throw 'Missing Pester counts.' }
    $row['passed']=[int]$Matches[1]
    $row['skipped']=[int]$Matches[2]
    if ($raw -match '(Pending|Failed|Inconclusive):\s*[1-9]') { throw 'Unfinished infrastructure checks.' }
  } elseif ($Kind -eq 'browser') {
    $result=Get-Content -LiteralPath $env:PLAYWRIGHT_JSON_OUTPUT_NAME -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($result.stats.unexpected -or $result.stats.flaky -or $result.errors.Count) { throw 'Browser failures.' }
    $row['passed']=[int]$result.stats.expected
    $row['skipped']=[int]$result.stats.skipped
  }
  if ($Kind -ne 'command') {
    if ($row.passed -lt 1) {throw "No tests passed in $Stage."}
    Write-Host "$Stage passed $($row.passed), skipped $($row.skipped) ($([math]::Round($sw.Elapsed.TotalSeconds,1))s)"
  }
  $row.status='passed'
  Save-VerificationRecord
}
function Invoke-ParallelStages([hashtable[]]$Specs) {
  $procs = @()
  foreach ($s in $Specs) {
    $outLog = Join-Path $root ($s.Stage + '.log')
    $errLog = Join-Path $root ($s.Stage + '.err.log')
    $exe = if ($s.ContainsKey('Exe')) { $s.Exe } else { $npm }
    $envBackup = @{}
    if ($s.ContainsKey('Env')) {
      foreach ($k in $s.Env.Keys) {
        $envBackup[$k] = [Environment]::GetEnvironmentVariable($k, 'Process')
        [Environment]::SetEnvironmentVariable($k, $s.Env[$k], 'Process')
      }
    }
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $p = Start-Process -FilePath $exe -ArgumentList $s.Args -WorkingDirectory $candidate -NoNewWindow -PassThru -RedirectStandardOutput $outLog -RedirectStandardError $errLog
    foreach ($k in $envBackup.Keys) {
      [Environment]::SetEnvironmentVariable($k, $envBackup[$k], 'Process')
    }
    $procs += @{ Spec=$s; Proc=$p; Sw=$sw; Out=$outLog; Err=$errLog }
  }
  $failedStage = $null
  foreach ($item in $procs) {
    $item.Proc.WaitForExit()
    $item.Sw.Stop()
    $code = $item.Proc.ExitCode
    if ((Test-Path -LiteralPath $item.Err) -and ((Get-Item -LiteralPath $item.Err).Length -gt 0)) {
      "`n" + (Get-Content -LiteralPath $item.Err -Raw) | Add-Content -LiteralPath $item.Out
    }
    Remove-Item -LiteralPath $item.Err -Force -ErrorAction SilentlyContinue
    $row = [ordered]@{stage=$item.Spec.Stage;exit=$code;elapsedMs=[math]::Round($item.Sw.Elapsed.TotalMilliseconds);status='incomplete'}
    if ($code -ne 0) {
      $records.suites += @($row)
      Save-VerificationRecord
      Get-Content -LiteralPath $item.Out -Tail 15 | Write-Host
      if (-not $failedStage) { $failedStage = "$($item.Spec.Stage) (exit $code)" }
      continue
    }
    $kind = if ($item.Spec.ContainsKey('Kind')) { $item.Spec.Kind } else { 'command' }
    if ($kind -eq 'node') {
      $raw = Get-Content -LiteralPath $item.Out -Raw
      if ($raw -notmatch '(?m)\bpass\s+(\d+)\s*$') { throw "Missing pass count for $($item.Spec.Stage)." }
      $row['passed'] = [int]$Matches[1]
      if ($raw -notmatch '(?m)\bskipped\s+(\d+)\s*$') { throw "Missing skip count for $($item.Spec.Stage)." }
      $row['skipped'] = [int]$Matches[1]
      if ($raw -match '(?m)\b(todo|cancelled|fail)\s+[1-9]\d*\s*$') { throw "Unfinished cases in $($item.Spec.Stage)." }
      Write-Host "$($item.Spec.Stage) passed $($row.passed), skipped $($row.skipped) ($([math]::Round($item.Sw.Elapsed.TotalSeconds,1))s)"
    } elseif ($kind -eq 'pester') {
      $raw = Get-Content -LiteralPath $item.Out -Raw
      if ($raw -notmatch 'Passed:\s*(\d+).*?Skipped:\s*(\d+)') { throw 'Missing Pester counts.' }
      $row['passed'] = [int]$Matches[1]
      $row['skipped'] = [int]$Matches[2]
      if ($raw -match '(Pending|Failed|Inconclusive):\s*[1-9]') { throw 'Unfinished infrastructure checks.' }
      Write-Host "$($item.Spec.Stage) passed $($row.passed), skipped $($row.skipped) ($([math]::Round($item.Sw.Elapsed.TotalSeconds,1))s)"
    } else {
      Write-Host "$($item.Spec.Stage) passed ($([math]::Round($item.Sw.Elapsed.TotalSeconds,1))s)"
    }
    $row.status = 'passed'
    $records.suites += @($row)
    Save-VerificationRecord
  }
  if ($failedStage) {
    Write-Error "Failed $failedStage" -ErrorAction Continue
    exit 1
  }
}
Push-Location -LiteralPath $candidate
try {
  $records['node']=node --version
  $records['ffmpeg']=(ffmpeg -version)[0]
  $records['ffprobe']=(ffprobe -version)[0]
  Invoke-LocalStage 'dependencies' @('ci','--prefer-offline','--no-audit','--no-fund')
  Write-Host 'Running build, typecheck:web and lint in parallel'
  Invoke-ParallelStages @(
    @{ Stage='build-server'; Args=@('run','build:server') },
    @{ Stage='build-web'; Args=@('run','build:web') },
    @{ Stage='build-web-sample'; Args=@('run','build:web:sample') },
    @{ Stage='build-web-demo'; Args=@('run','build:web:demo') },
    @{ Stage='typecheck-web'; Exe=$npx; Args=@('tsc','-p','tsconfig.web.json','--noEmit') },
    @{ Stage='lint'; Args=@('run','lint') }
  )
  Invoke-LocalStage 'build-sample' @('scripts/build-sample.mjs') 'command' 'node'
  Invoke-ParallelStages @(
    @{ Stage='unit'; Args=@('run','test'); Kind='node' },
    @{ Stage='infrastructure'; Args=@('run','test:infra'); Kind='pester' }
  )
  Invoke-LocalStage 'contract' @('run','test:contract') 'node'
  Invoke-LocalStage 'integration' @('run','test:integration') 'node'
  Write-Host "Running browser (2 LPT-balanced shards, $shardWorkers workers each)"
  $browserSw = [Diagnostics.Stopwatch]::StartNew()
  # Both shards must partition the same discovery, even with a cold transform cache.
  $env:PLAYWRIGHT_JSON_OUTPUT_NAME = Join-Path $root 'browser-plan.json'
  Invoke-LocalStage 'browser-discovery' @('node_modules/@playwright/test/cli.js','test','--list','--reporter=json') 'command' 'node'
  $env:PLAYWRIGHT_JSON_OUTPUT_NAME = Join-Path $root 'browser.json'
  $jsonA = Join-Path $root 'browser-a.json'
  $jsonB = Join-Path $root 'browser-b.json'
  $artA = Join-Path $root 'browser-artifacts-a'
  $artB = Join-Path $root 'browser-artifacts-b'
  Invoke-ParallelStages @(
    @{ Stage='browser-a'; Exe='node'; Args=@('scripts/ci-shards.mjs','browser','--plan=../browser-plan.json','--shard=1/2',"--workers=$shardWorkers",'--reporter=json',("--out="+$jsonA),("--output="+$artA)) },
    @{ Stage='browser-b'; Exe='node'; Args=@('scripts/ci-shards.mjs','browser','--plan=../browser-plan.json','--shard=2/2',"--workers=$shardWorkers",'--reporter=json',("--out="+$jsonB),("--output="+$artB)) }
  )
  $browserSw.Stop()
  Invoke-LocalStage 'browser-coverage' @('scripts/ci-shards.mjs','check-browser','../browser-plan.json',$jsonA,$jsonB) 'command' 'node'
  $repA = Get-Content -LiteralPath $jsonA -Raw -Encoding UTF8 | ConvertFrom-Json
  $repB = Get-Content -LiteralPath $jsonB -Raw -Encoding UTF8 | ConvertFrom-Json
  $merged = [ordered]@{
    suites = @($repA.suites) + @($repB.suites)
    errors = @($repA.errors) + @($repB.errors)
    stats = [ordered]@{
      expected = [int]$repA.stats.expected + [int]$repB.stats.expected
      unexpected = [int]$repA.stats.unexpected + [int]$repB.stats.unexpected
      flaky = [int]$repA.stats.flaky + [int]$repB.stats.flaky
      skipped = [int]$repA.stats.skipped + [int]$repB.stats.skipped
      duration = [math]::Round($browserSw.Elapsed.TotalMilliseconds)
    }
  }
  $merged | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $env:PLAYWRIGHT_JSON_OUTPUT_NAME -Encoding UTF8
  Remove-Item -LiteralPath $jsonA,$jsonB -Force -ErrorAction SilentlyContinue
  if ($merged.stats.unexpected -or $merged.stats.flaky -or $merged.errors.Count -or $merged.stats.expected -lt 1) { throw 'Browser failures.' }
  $records.suites += @([ordered]@{stage='browser';exit=0;elapsedMs=[math]::Round($browserSw.Elapsed.TotalMilliseconds);passed=[int]$merged.stats.expected;skipped=[int]$merged.stats.skipped;status='passed'})
  Write-Host "browser passed $($merged.stats.expected), skipped $($merged.stats.skipped) ($([math]::Round($browserSw.Elapsed.TotalSeconds,1))s)"
  foreach ($line in $hashes) {
    if ((Get-FastSha256 (Join-Path $candidate $line.Substring(66))) -ne $line.Substring(0,64)) {
      throw 'An input changed during verification.'
    }
  }
  $records.status='passed'
  $records['ended']=[DateTime]::UtcNow.ToString('o')
  Save-VerificationRecord
  Write-Host "Local verification complete for $identity. See $root/results.json for exclusions."
} finally {
  Pop-Location
  $sha256.Dispose()
  $resolved=(Resolve-Path -LiteralPath $candidate).Path
  if ($resolved -ne $candidate -or (Split-Path $resolved -Parent) -ne $root -or
      (Split-Path $resolved -Leaf) -ne 'candidate' -or ((Get-Item -LiteralPath $resolved).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Unsafe temporary directory. Retained for inspection.'
  }
  Remove-Item -LiteralPath $resolved -Recurse -Force
}
