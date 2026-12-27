[CmdletBinding(DefaultParameterSetName = 'DryRun')]
param(
  [Parameter(ParameterSetName = 'DryRun', Mandatory = $true)]
  [switch]$DryRun,

  [Parameter(ParameterSetName = 'Apply', Mandatory = $true)]
  [switch]$Apply,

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
  $out = & $exe @rest 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw ("Command failed (exit {0}): {1}" -f $LASTEXITCODE, (ConvertTo-RedactedText ($out -join ' ')))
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

throw 'Live provisioning is deferred until T147 after T025 live preflight receipts are recorded.'
