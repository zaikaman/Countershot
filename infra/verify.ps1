[CmdletBinding()]
param(
  [string]$PlanJson = '',
  [string]$MinFlyVersion = '0.5.34',
  [string]$Expected,
  [string]$FlyOrg=$env:FLY_ORG,
  [ValidateSet('a','b','c','sample')][string[]]$Targets=@('a','b','c','sample'),
  [scriptblock]$ReadTarget,
  [ValidateSet('Access','Read','Trace','Combined','Excerpt','Track','Retired','Cleanup')]
  [string]$Probe,
  [string]$ProbeFile,
  [switch]$Release
)

$ErrorActionPreference = 'Stop'

if ($Probe) {
  if ($PlanJson -or $Release -or !$FlyOrg -or !$Expected) { throw 'Use a separate probe with -Expected and -FlyOrg' }
  $verified=& $PSCommandPath -Release -Targets a,b,c -Expected $Expected -FlyOrg $FlyOrg | ConvertFrom-Json
  $checks=if ($Probe -eq 'Access') { 'a:peers','b:peers','c:peers','a:denials','c:denials' } else { 'b:'+$Probe.ToLowerInvariant() }
  if ($ProbeFile) {
    if($Probe -notin 'Trace','Combined','Excerpt','Track','Retired'){throw 'Use a private case file only for case-specific probes'}
    $data=Get-Content -Raw -LiteralPath $ProbeFile | ConvertFrom-Json
    foreach ($key in $data.PSObject.Properties) {
      if ($key.Name -cnotin 'wish','retired','excerpt' -or $key.Value -isnot [string] -or $key.Value -cnotmatch '^[A-Za-z0-9_-]{1,128}$') {throw 'Unexpected case fields'}
    }
    & flyctl sprites file push -o $FlyOrg -s countershot-b $ProbeFile /home/sprite/private/case.json *> $null
    if ($LASTEXITCODE){throw 'Case file transfer failed'}
  } elseif($Probe -in 'Trace','Combined','Excerpt','Track','Retired'){throw 'Supply a private case file'}
  $observations=foreach ($check in $checks) {
    $role,$op=$check.Split(':')
    $raw=& flyctl sprites exec --no-port-forward -o $FlyOrg -s "countershot-$role" -- /home/sprite/countershot/bin/node --env-file=/home/sprite/private/role.env /home/sprite/countershot/dist/scripts/inspect.js $op 2>$null
    if ($LASTEXITCODE -or !$raw){throw "Inspection failed ($role, $op)"}
    @{role=$role;probe=$op;result=($raw | ConvertFrom-Json)}
  }
  @{buildId=$verified.buildId;observedAt=[datetime]::UtcNow.ToString('o');observations=@($observations)} | ConvertTo-Json -Depth 7
  return
}

if ($Release) {
  if (!$Expected -or $PlanJson -or !$Targets.Count -or @($Targets | Sort-Object -Unique).Count -ne $Targets.Count) {throw 'Supply -Expected with unique release targets, without a plan'}
  $manifest=Get-Content -Raw -LiteralPath $Expected | ConvertFrom-Json
  if ($manifest.buildId -cnotmatch '^cs-[a-f0-9]{16}$') {throw 'Invalid release ID'}
  foreach ($target in $Targets) {
    $want=$manifest.targets.$target
    if ($want.role -cne $target -or $want.buildId -cne $manifest.buildId -or $want.schema -ne 7 -or
        $want.artifact -cnotmatch '^[0-9a-f]{64}$' -or $want.fingerprint -cnotmatch '^[0-9a-f]{64}$') {throw "Incomplete expected descriptor ($target)"}
    if ($ReadTarget) { $seen=& $ReadTarget $target }
    elseif ($target -eq 'sample') {
      $base='https://countershot-sample.fly.dev/sample/'
      $responses=foreach($part in 'api/health','version.json'){
        $response=Invoke-WebRequest -UseBasicParsing -Uri ($base+$part+'?probe='+[guid]::NewGuid()) -Headers @{'Cache-Control'='no-cache'} -MaximumRedirection 0 -TimeoutSec 30
        if ($response.StatusCode -ne 200 -or $response.Headers['Cache-Control'] -notmatch 'no-store' -or [int]$response.Headers['Age'] -gt 0) {throw 'Cached sample response'}
        $response.Content | ConvertFrom-Json
      }
      if ($responses[0].role -cne 'sample' -or $responses[0].buildId -cne $responses[1].buildId) {throw 'Sample server and client differ'}
      $seen=@{descriptor=$responses[1];cached=$false;status=$responses[0].status}
    } else {
      if (!$FlyOrg){throw 'Missing private organization'}
      $observed= & flyctl sprites exec --no-port-forward -o $FlyOrg -s "countershot-$target" -- /home/sprite/countershot/bin/node --env-file=/home/sprite/private/role.env /home/sprite/countershot/dist/scripts/inspect.js release 2>$null
      if ($LASTEXITCODE) {throw "Cannot read $target"}
      $seen=$observed | ConvertFrom-Json
    }
    if ($seen.status -cne 'ok' -or $seen.cached -isnot [bool] -or $seen.cached) {throw "Missing or cached response ($target)"}
    foreach ($key in 'role','buildId','artifact','fingerprint','schema') {
      if ($seen.descriptor.$key -is [array] -or $seen.descriptor.$key -cne $want.$key) { throw "Release mismatch ($target, $key)" }
    }
  }
  @{buildId=$manifest.buildId;verified=$Targets} | ConvertTo-Json
  return
}
if ([string]::IsNullOrWhiteSpace($PlanJson)) {
  throw 'Supply -PlanJson or use -Release -Expected <manifest>.'
}

if ($PlanJson -match '(?i)(bearer\s+[a-z0-9._\-]{12,}|sk-[a-z0-9]{12,}|password\s*[:=]\s*["'']?[^"'',\s]{4,})') {
  throw 'Secret value detected in deployment plan output.'
}

$plan = $PlanJson | ConvertFrom-Json

if ($plan.forkPrivateData -eq $true) {
  throw 'Forking live private data into a test environment is forbidden.'
}

if (-not $plan.flyCliVersion -or ([version]$plan.flyCliVersion -lt [version]$MinFlyVersion)) {
  throw "Incompatible Fly CLI version '$($plan.flyCliVersion)'; minimum required is $MinFlyVersion."
}

$allowedGrants = @('a->b:exchange', 'a->c:query', 'b->a:status', 'b->c:compare')
$seenGrants = @()
foreach ($g in $plan.grants) {
  if ($allowedGrants -notcontains $g) {
    throw "Excess or unexpected service grant detected: $g"
  }
  if ($seenGrants -contains $g) {
    throw "Duplicate service grant detected: $g"
  }
  $seenGrants += $g
}

if ($seenGrants.Count -ne 4 -or $plan.ownerUrlsPrivate -ne $true -or $plan.connectors.box -cne 'countershot-b' -or $plan.connectors.pinecone -cne 'countershot-b') {throw 'Incomplete grants or wrong provider access'}
$expectedRoots = @{
  'countershot-a' = '/home/sprite/data/a'
  'countershot-b' = '/home/sprite/data/b'
  'countershot-c' = '/home/sprite/data/c'
}

if (-not $plan.roles -or $plan.roles.Count -ne 3) {
  throw 'Deployment plan must define exactly three roles (countershot-a, countershot-b, countershot-c).'
}

$seenRoles = @()
foreach ($r in $plan.roles) {
  if ($seenRoles -contains $r.name) {
    throw "Duplicate role detected: $($r.name)"
  }
  $seenRoles += $r.name
  if ($r.public -isnot [bool] -or $r.public) {
    throw "Role '$($r.name)' must keep web/internal listeners private during Phase 2."
  }
  if ($r.inheritedLabels -and $r.inheritedLabels.Count -gt 0) {
    throw "Role '$($r.name)' must not inherit unexpected labels."
  }
  if (!$expectedRoots.ContainsKey($r.name) -or $expectedRoots[$r.name] -ne $r.dataRoot) {
    throw "Role '$($r.name)' uses unexpected dataRoot '$($r.dataRoot)'."
  }
  $profile = switch ($r.name) {
    'countershot-a' { @{port=4101;listeners='web,status';egress='countershot-b:exchange,countershot-c:query,optional-ai-https'} }
    'countershot-b' { @{port=4102;listeners='web,exchange';egress='countershot-a:status,countershot-c:compare,box-gateway,pinecone-gateway'} }
    'countershot-c' { @{port=$null;listeners='query,compare';egress=''} }
  }
  if ($r.webPort -ne $profile.port -or ($r.listeners -join ',') -cne $profile.listeners -or ($r.egress -join ',') -cne $profile.egress) {throw 'Unexpected port, listener or outbound route'}
  if ($r.name -eq 'countershot-c' -and $r.egress -and $r.egress.Count -gt 0) {
    throw 'Role countershot-c must have zero outbound egress grants.'
  }
}

$probes = @(
  'allow:a->b:exchange',
  'allow:a->c:query',
  'allow:b->a:status',
  'allow:b->c:compare',
  'deny:a->box',
  'deny:a->pinecone',
  'deny:c->box',
  'deny:c->pinecone',
  'deny:c->b:archive'
)

$result = [ordered]@{
  ok = $true
  releaseCheckRequested = [bool]$Release
  probes = $probes
  note = 'Plan validation passed; live allow/deny probes require authorized T025/T148 run.'
}

Write-Output ($result | ConvertTo-Json -Depth 4)
