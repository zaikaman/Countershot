[CmdletBinding(DefaultParameterSetName = 'DryRun')]
param(
  [Parameter(ParameterSetName = 'DryRun', Mandatory = $true)]
  [switch]$DryRun,

  [Parameter(ParameterSetName = 'Apply', Mandatory = $true)]
  [switch]$Apply,

  [Parameter(ParameterSetName='Schedule',Mandatory=$true)]
  [ValidateSet('Ensure','Pause','Resume','Remove','Inspect','Observe')]
  [string]$Schedule,
  [switch]$Authorized,
  [switch]$BoxReadAuthorized,
  [switch]$BoxWriteAuthorized,
  [switch]$PineconeAuthorized,
  [switch]$PlannerAuthorized,
  [string]$PrivateRoot,
  [string]$FlyOrg = $env:FLY_ORG,
  [string]$MinFlyVersion = '0.5.34',
  [scriptblock]$Runner = $null
)

$ErrorActionPreference = 'Stop'

function ConvertTo-RedactedText {
  param([string]$Text)
  if ([string]::IsNullOrEmpty($Text)) { return '' }
  $out = $Text -replace '(?i)(bearer\s+)[a-z0-9._\-]+', '$1[REDACTED]'
  $out = $out -replace '(?i)((token|secret|key|password)\s*[:=]\s*)[^\s,;]+', '$1[REDACTED]'
  return $out
}

function Invoke-ProvisionCommand {
  param([string[]]$CommandArgs)
  if ($null -ne $Runner) {
    return (& $Runner $CommandArgs)
  }
  $exe = $CommandArgs[0]
  $rest = @()
  if ($CommandArgs.Count -gt 1) {
    $rest = $CommandArgs[1..($CommandArgs.Count - 1)]
  }
  $out = & $exe @rest 2>$null
  if ($LASTEXITCODE -ne 0) {
    throw "Fly command failed (exit $LASTEXITCODE), output withheld."
  }
  return ($out -join "`n")
}

$flyVersionOut = Invoke-ProvisionCommand -CommandArgs @('flyctl', 'version')
$verMatch = [regex]::Match($flyVersionOut, '(\d+)\.(\d+)\.(\d+)')
$flyOk = $false
if ($verMatch.Success) {
  $actualVer = [version]::new([int]$verMatch.Groups[1].Value, [int]$verMatch.Groups[2].Value, [int]$verMatch.Groups[3].Value)
  $flyOk = ($actualVer -ge [version]::new($MinFlyVersion))
}

$plan = [ordered]@{
  mode = $(if ($Apply) { 'apply' } else { 'dry_run' })
  flyCliVersion = $(if ($verMatch.Success) { $verMatch.Value } else { 'unknown' })
  flyCliVersionOk = $flyOk
  ownerUrlsPrivate = $true
  forkPrivateData = $false
  roles = @(
    [ordered]@{
      name = 'countershot-a'
      dataRoot = '/home/sprite/data/a'
      webPort = 4101
      listeners = @('web', 'status')
      public = $false
      inheritedLabels = @()
      egress = @('countershot-b:exchange', 'countershot-c:query', 'optional-ai-https')
    },
    [ordered]@{
      name = 'countershot-b'
      dataRoot = '/home/sprite/data/b'
      webPort = 4102
      listeners = @('web', 'exchange')
      public = $false
      inheritedLabels = @()
      egress = @('countershot-a:status', 'countershot-c:compare', 'box-gateway', 'pinecone-gateway')
    },
    [ordered]@{
      name = 'countershot-c'
      dataRoot = '/home/sprite/data/c'
      webPort = $null
      listeners = @('query', 'compare')
      public = $false
      inheritedLabels = @()
      egress = @()
    }
  )
  grants = @(
    'a->b:exchange',
    'a->c:query',
    'b->a:status',
    'b->c:compare'
  )
  connectors = [ordered]@{
    box = 'countershot-b'
    pinecone = 'countershot-b'
  }
  # No schedules are provisioned during Phase 2 (added at T150).
  schedules = @()
}

if ($DryRun) {
  Write-Output (ConvertTo-RedactedText ($plan | ConvertTo-Json -Depth 6))
  exit 0
}

if (-not $flyOk) {
  throw "Provisioning blocked: flyctl >= $MinFlyVersion is required."
}
if ([string]::IsNullOrWhiteSpace($FlyOrg)) {
  throw 'Provisioning blocked: FLY_ORG or -FlyOrg is required.'
}

if ($Schedule) {
  if ($Schedule -notin 'Inspect','Observe' -and !$Authorized) { throw 'Explicit schedule authorization required' }
  if (!$Runner -and $Schedule -in 'Ensure','Resume') {
    if (!$PrivateRoot) {throw 'Verify the installed release before scheduling'}
    $id=(Get-Content -Raw -LiteralPath "$PSScriptRoot/../dist/release-inputs.json" | ConvertFrom-Json).buildId
    & "$PSScriptRoot/verify.ps1" -Release -Targets a,b,c -Expected "$PrivateRoot/$id/expected.json" -FlyOrg $FlyOrg | Out-Null
  }
  $operations = @()
  function Read-Schedules([string]$sprite) {
    $response = Invoke-ProvisionCommand @('flyctl','sprites','automations','list','-o',$FlyOrg,$sprite,'--json') | ConvertFrom-Json
    if ($response.automations -isnot [array]) { throw 'Missing automation list' }
    $seen = @{}
    foreach ($item in $response.automations) {
      $job = $item.name
      if ($job -cne 'maintain' -and !($job -ceq 'scan' -and $sprite -eq 'countershot-b')) { throw 'Unexpected automation on dedicated Sprite' }
      $minutes = if ($job -eq 'scan'){15}else{5}
      $argv = @('/home/sprite/countershot/bin/node','--env-file=/home/sprite/private/role.env','/home/sprite/countershot/dist/server/worker.js',$job)
      if ($seen.ContainsKey($job) -or $item.when.type -cne 'cron' -or $item.when.timezone -cne 'UTC' -or
          $item.when.expression -cne "*/$minutes * * * *" -or $item.action.type -cne 'exec' -or
          $item.action.timeout -ne 600 -or $item.action.after -cne 'sleep_if_woken' -or
          $item.action.argv.Count -ne 4 -or ($item.action.argv -join "|") -cne ($argv -join "|") -or
          $item.enabled -isnot [bool]) {throw "Duplicate or changed worker on $sprite"}
      if ($item.enabled -and (!$item.next_run_at -or [datetimeoffset]$item.next_run_at -le [datetimeoffset]::UtcNow.AddSeconds(-5))) {throw 'No upcoming run'}
      $seen[$job]=$item
    }
    return $seen
  }
  if ($Schedule -eq 'Observe'){
    # Only read the scheduler, never run the command or wake the Sprite.
    $before=(Read-Schedules 'countershot-b')['scan']
    if (!$before.enabled){throw 'No active scheduled scan'}
    $due=[datetimeoffset]$before.next_run_at
    if ($due -gt [datetimeoffset]::UtcNow.AddMinutes(16)) {throw 'Unexpected cadence'}
    do {
      Start-Sleep -Seconds 10
      $after=(Read-Schedules 'countershot-b')['scan']
      if(!$after.enabled){throw 'Scan paused during observation'}
      if($after.last_triggered_at -and $after.last_triggered_at -ne $before.last_triggered_at){
        $trigger=[datetimeoffset]$after.last_triggered_at
        if($trigger -lt $due -or $trigger -gt $due.AddMinutes(2)){throw 'Unexpected trigger time. Verify operator activity.'}
        if($after.last_finished_at -and [datetimeoffset]$after.last_finished_at -ge $trigger -and $after.last_finished_at -ne $before.last_finished_at){
          if ($after.last_error -or $null -eq $after.last_exit_code -or $after.last_exit_code -ne 0) {throw 'Scheduled worker failed'}
          @{due=$due.ToString('o');trigger=$trigger.ToString('o');finish=$after.last_finished_at;exitCode=0;invokedByObserver=$false} | ConvertTo-Json
          return
        }
      }
    } while ([datetimeoffset]::UtcNow -lt $due.AddMinutes(12))
    throw 'No completed run within the observation window'
  }
  foreach ($role in $plan.roles) {
    $sprite=$role.name
    $existing=Read-Schedules $sprite
    $jobs=@('maintain')
    if ($sprite -eq 'countershot-b') { $jobs+='scan' }
    foreach ($job in $jobs) {
      $jobState=$existing[$job]
      $op=$null
      $suffix=@()
      if (!$jobState -and $Schedule -eq 'Ensure') {
        $minutes=if ($job -eq 'scan'){15}else{5}
        $op='create'
        $suffix=@('--cron',"*/$minutes * * * *",'--timezone','UTC','--exec','--after','sleep_if_woken','--timeout','10m','--',
          '/home/sprite/countershot/bin/node','--env-file=/home/sprite/private/role.env','/home/sprite/countershot/dist/server/worker.js',$job)
      } elseif ($jobState -and $Schedule -eq 'Remove') { $op='delete'; $suffix=@('--yes') }
      elseif ($jobState.enabled -and $Schedule -eq 'Pause') { $op='pause' }
      elseif ($jobState -and !$jobState.enabled -and $Schedule -eq 'Resume') { $op='resume' }
      elseif (!$jobState -and $Schedule -in 'Pause','Resume') {throw 'Worker missing'}
      if ($op) { $operations+=,@('flyctl','sprites','automations',$op,'-o',$FlyOrg,$sprite,$job)
        $operations[-1]+=$suffix }
    }
  }
  foreach ($command in $operations){ Invoke-ProvisionCommand $command | Out-Null }
  $receipts = foreach ($role in $plan.roles) {
    $items=Read-Schedules $role.name
    $count=if($Schedule -eq 'Remove'){0}elseif($role.name -eq 'countershot-b'){2}else{1}
    if($Schedule -ne 'Inspect' -and $items.Count -ne $count){throw 'Worker count mismatch'}
    foreach ($job in $items.Values) {
      if (($Schedule -eq 'Pause' -and $job.enabled) -or ($Schedule -eq 'Resume' -and !$job.enabled)) {throw 'Worker state mismatch'}
      [ordered]@{sprite=$role.name;job=$job.name;enabled=$job.enabled;next=$job.next_run_at;trigger=$job.last_triggered_at;finish=$job.last_finished_at;exitCode=$job.last_exit_code}
    }
  }
  @{changes=$operations.Count;automations=@($receipts)} | ConvertTo-Json -Depth 5
  return
}
if (!$Authorized -or !$PrivateRoot) { throw 'Explicit authorization and private release directory required' }
if (!$BoxReadAuthorized -or !$BoxWriteAuthorized -or !$PineconeAuthorized) {throw 'Preflight needs both provider permissions including disposable write'}
if (!$PlannerAuthorized) {throw 'Initial installation requires a scoped planner grant for the requester.'}
if ($Runner) {throw 'Use the isolated rehearsal for installation tests'}
$manifest=Get-Content -Raw -LiteralPath "$PSScriptRoot/../dist/release-inputs.json" | ConvertFrom-Json
if ($manifest.dirty -or $manifest.buildId -cnotmatch '^cs-[a-f0-9]{16}$') {throw 'Build from committed release inputs before live installation'}
$stage=Join-Path $PrivateRoot $manifest.buildId
$expected=Get-Content -Raw -LiteralPath "$stage/expected.json" | ConvertFrom-Json
$operator=Get-Content -Raw -LiteralPath "$PrivateRoot/operator.json" | ConvertFrom-Json
$plannerOrigin=$operator.plannerOrigin
$plannerToken=Join-Path $PrivateRoot 'planner.token'
if ($plannerOrigin -isnot [string] -or $plannerOrigin -cnotmatch '^https://countershot-planner-[a-z0-9]+\.sprites\.app$' -or
    (Get-Content -LiteralPath "$stage/a.env") -cnotcontains "COUNTERSHOT_PLANNER_URL=$plannerOrigin" -or
    !(Test-Path -LiteralPath $plannerToken -PathType Leaf) -or
    (Get-Item -LiteralPath $plannerToken).Attributes -band [IO.FileAttributes]::ReparsePoint -or
    (Get-Content -Raw -LiteralPath $plannerToken).Trim() -cnotmatch '^fm2_[a-zA-Z0-9_+./=-]{30,}$') { throw 'Prepare the exact planning origin and private proxy grant first' }
$runtime="$PSScriptRoot/../dist/linux/runtime.tar.gz"
if ($expected.buildId -cne $manifest.buildId -or (Get-FileHash -LiteralPath $runtime).Hash -ne $manifest.archiveDigest) {throw 'Release changed'}
foreach ($source in $manifest.inputs.PSObject.Properties) {
  if ((Get-FileHash -LiteralPath "$PSScriptRoot/../$($source.Name)").Hash -ne $source.Value) { throw 'Rebuild changed deployment inputs' }
}
if ($operator.pin.item -notmatch '^\d{1,32}$' -or $operator.pin.version -notmatch '^\d{1,32}$' -or $operator.pin.sha256 -cnotmatch '^[a-f0-9]{64}$') {throw 'Pin an authorized disposable input first'}
$inventory=Invoke-ProvisionCommand @('flyctl','sprites','list','-o',$FlyOrg,'--json') | ConvertFrom-Json
$planner=@($inventory.sprites | Where-Object name -CEQ 'countershot-planner')
if ($planner.Count -ne 1 -or $planner[0].url.TrimEnd('/') -cne $plannerOrigin -or
    $planner[0].url_settings.auth -cne 'sprite' -or $planner[0].labels -cnotcontains 'role:planning' -or
    $planner[0].labels -cnotcontains 'planner:countershot-planner') {throw 'Unexpected planner identity or access policy'}
$access=Invoke-ProvisionCommand @('flyctl','sprites','grants','list','-o',$FlyOrg,'--json') | ConvertFrom-Json
$needed=@('a-to-b-exchange','a-to-c-query','b-to-a-status','b-to-c-compare')
if ($access.grants.Count -ne 4){throw 'Unexpected grants in dedicated organization'}
foreach ($grant in $access.grants){
  if($needed -cnotcontains $grant.id){throw 'Unknown grant'}
  $needed=@($needed | Where-Object { $_ -cne $grant.id })
  $from,$unused,$to,$listener=$grant.id.Split('-')
  if ($grant.source_ref -cne "default/countershot-$from" -or $grant.target_ref -cne "default/countershot-$to/$listener" -or $grant.service_name -cne $listener) {throw 'Widened service grant'}
}
$base='/home/sprite/countershot'
$private='/home/sprite/private'
function Invoke-OnRole([string]$target,[string[]]$command){
  Invoke-ProvisionCommand (@('flyctl','sprites','exec','--no-port-forward','-o',$FlyOrg,'-s',$target,'--')+$command)
}
function Send-RoleFile([string]$target,[string]$source,[string]$dest){
  Invoke-ProvisionCommand @('flyctl','sprites','file','push','-o',$FlyOrg,'-s',$target,$source,$dest) | Out-Null
  $remote=Invoke-OnRole $target @('sha256sum',$dest)
  if (($remote -split '\s+')[0] -ne (Get-FileHash -LiteralPath $source).Hash){throw "Transfer mismatch on $target"}
  # Fly file push creates root-owned files inside the private staging directory.
  Invoke-OnRole $target @('sudo','-n','chown','sprite:sprite',$dest) | Out-Null
  Invoke-OnRole $target @('chmod','600',$dest) | Out-Null
}
# Finish all ownership and spending checks before waking a machine.
foreach($r in 'a','b','c'){
  $name="countershot-$r"
  $row=@($inventory.sprites | Where-Object name -CEQ $name)
  if ($row.Count -ne 1 -or $row[0].labels.Count -ne 1 -or $row[0].labels[0] -cne "role:$r" -or
      $row[0].url_settings.auth -cne 'sprite' -or $row[0].url_settings.private_access -cne 'admins' -or
      ($r -ne 'c' -and $row[0].url.TrimEnd('/') -cne $operator.($r+'Origin'))) {throw "Verify private labels and URL for $name"}
  $limit=(Invoke-ProvisionCommand @('flyctl','sprites','spend-limit','-o',$FlyOrg,$name,'-j') | ConvertFrom-Json).spend_limit
  if (!$operator.maxSpriteCents -or !$limit.amount_cents -or $limit.amount_cents -gt $operator.maxSpriteCents -or $limit.reached -ne $false) {throw 'Missing or incompatible approved monthly ceiling'}
  $jobs=(Invoke-ProvisionCommand @('flyctl','sprites','automations','list','-o',$FlyOrg,$name,'-j') | ConvertFrom-Json).automations
  if($jobs -isnot [array] -or $jobs.Count){throw 'Initial install requires clean schedule inventory'}
  $services=(Invoke-ProvisionCommand @('flyctl','sprites','services','list','-o',$FlyOrg,$name,'-j') | ConvertFrom-Json).services
  if ($services -isnot [pscustomobject] -or @($services.PSObject.Properties).Count -ne 1 -or
      $services.http.endpoint.port -ne 8080 -or $services.http.endpoint.protocol -cne 'http' -or
      $services.http.exposure -cne 'authenticated' -or $services.http.grants.Count -or
      $services.http.command -or $services.http.cmd -or $services.http.argv -or $services.http.needs) {
    throw 'Expected only the default authenticated HTTP endpoint on a clean Sprite'
  }
  $rules=(Invoke-ProvisionCommand @('flyctl','sprites','network-policy','show','-o',$FlyOrg,$name,'-j') | ConvertFrom-Json).rules
  if ($rules -isnot [array] -or $rules.Count){throw 'Review existing network policy before any change'}
  foreach($file in "$r.tar.gz","$r.env","$r.probe.json","bootstrap/$r/store.sqlite"){
    if(!(Test-Path -LiteralPath "$stage/$file" -PathType Leaf)){throw 'Missing prepared file'}
  }
}
foreach($r in 'a','b','c'){
  $name="countershot-$r"
  foreach ($dir in $base,$private,"/home/sprite/data/$r"){
    Invoke-OnRole $name @('test','!','-e',$dir) | Out-Null
  }
  $free=Invoke-OnRole $name @('df','-Pk','/home/sprite')
  if ($free -notmatch '\s(\d+)\s+\d+%\s+/' -or [int64]$Matches[1] -lt 2097152){throw 'Need 2 GiB free per role'}
}
# A nonempty allow list denies public internet access. No direct provider credential crosses this boundary.
$policy=Join-Path $stage 'network.json'
foreach($r in 'c','b','a'){
  $name="countershot-$r"
  $allowed=if ($r -eq 'a') { ([uri]$plannerOrigin).Host } else { 'countershot.invalid' }
  @{rules=@(@{domain=$allowed;action='allow'})} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $policy -Encoding ascii
  Invoke-ProvisionCommand @('flyctl','sprites','network-policy','set','-o',$FlyOrg,$name,'--file',$policy,'--yes') | Out-Null
  $rules=(Invoke-ProvisionCommand @('flyctl','sprites','network-policy','show','-o',$FlyOrg,$name,'-j') | ConvertFrom-Json).rules
  if($rules.Count -ne 1 -or $rules[0].domain -cne $allowed -or $rules[0].action -ne 'allow'){throw 'Egress restriction not confirmed'}
  Invoke-OnRole $name @('mkdir','-m','700',$base,$private) | Out-Null
  Invoke-OnRole $name @('mkdir','-p','-m','700',"/home/sprite/data/$r") | Out-Null
  Send-RoleFile $name $runtime "$base/runtime.tar.gz"
  Send-RoleFile $name "$stage/$r.tar.gz" "$base/code.tar.gz"
  foreach($archive in 'runtime','code'){
    Invoke-OnRole $name @('tar','-xzf',"$base/$archive.tar.gz",'-C',$base) | Out-Null
  }
  Send-RoleFile $name "$stage/$r.env" "$private/role.env"
  if ($r -eq 'a') {
    Send-RoleFile $name $plannerToken "$private/planner.token"
    $ready=Invoke-OnRole $name @("$base/bin/node","--env-file=$private/role.env","$base/dist/scripts/inspect.js",'planner') | ConvertFrom-Json
    if ($ready.planner -ne $true) { throw 'Private planner is not ready' }
  }
  Send-RoleFile $name "$stage/$r.probe.json" "$private/probe.json"
  Invoke-OnRole $name @('test','-f',"$base/dist/server/worker.js") | Out-Null
  Invoke-OnRole $name @("$base/bin/node",'--check',"$base/dist/server/main.js") | Out-Null
}
$receipt=& "$PSScriptRoot/preflight.ps1" -Live -FlyOrg $FlyOrg -BoxReadAuthorized -BoxWriteAuthorized -PineconeAuthorized | ConvertFrom-Json
if ($receipt.connectorEvidence -ne $true){throw 'Live preflight incomplete'}
$receipt | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath "$stage/preflight.json"
$ports=@{a=@{status=4201};b=@{exchange=4202};c=@{query=4203;compare=4204}}
foreach($r in 'c','b','a'){
  $name="countershot-$r"
  Send-RoleFile $name "$stage/bootstrap/$r/store.sqlite" "/home/sprite/data/$r/store.sqlite"
  $cmd=@('flyctl','sprites','services','register','-o',$FlyOrg,$name,'countershot','--cwd',$base,'--restart','on-failure','--',"$base/bin/node","--env-file=$private/role.env","$base/dist/server/main.js")
  Invoke-ProvisionCommand $cmd | Out-Null
  foreach ($listener in $ports[$r].Keys){
    Invoke-ProvisionCommand @('flyctl','sprites','services','register','-o',$FlyOrg,$name,$listener,'--port',[string]$ports[$r][$listener],'--needs','countershot') | Out-Null
  }
  for($attempt=1;$attempt -le 8;$attempt++){
    try { & "$PSScriptRoot/verify.ps1" -Release -Targets $r -Expected "$stage/expected.json" -FlyOrg $FlyOrg | Out-Null; break }
    catch {if($attempt -eq 8){throw};Start-Sleep -Seconds 2}
  }
}
foreach ($r in 'a','b','c'){
  $boundary=Invoke-OnRole "countershot-$r" @("$base/bin/node","--env-file=$private/role.env","$base/dist/scripts/inspect.js",'peers') | ConvertFrom-Json
  if ($boundary.peers -ne $true) {throw 'Peer probes failed'}
}
foreach ($r in 'a','b'){
  $port=if($r -eq 'a'){'4101'}else{'4102'}
  Invoke-ProvisionCommand @('flyctl','sprites','services','register','-o',$FlyOrg,"countershot-$r",'http','--port',$port,'--needs','countershot') | Out-Null
}
& "$PSScriptRoot/verify.ps1" -Release -Targets a,b,c -Expected "$stage/expected.json" -FlyOrg $FlyOrg
