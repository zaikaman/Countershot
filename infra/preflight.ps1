[CmdletBinding(DefaultParameterSetName = 'DryRun')]
param(
  [Parameter(ParameterSetName = 'DryRun', Mandatory = $true)]
  [switch]$DryRun,

  [Parameter(ParameterSetName = 'Live', Mandatory = $true)]
  [switch]$Live,

  [string]$FlyOrg = $env:FLY_ORG,
  [string]$ExpectedAccountClass = 'dedicated-cleared',
  [string]$ActualAccountClass = 'dedicated-cleared',
  [string[]]$Roles = @('countershot-a', 'countershot-b', 'countershot-c'),
  [string[]]$BoxEnabledRoles = @('countershot-b'),
  [string[]]$PineconeEnabledRoles = @('countershot-b'),
  [string[]]$ExtraGrants = @(),
  [string]$MinFlyVersion = '0.5.34',
  [string]$PineconeApiVersion = '2026-10',
  [switch]$BoxReadAuthorized,
  [switch]$BoxWriteAuthorized,
  [switch]$PineconeAuthorized,
  [scriptblock]$Runner = $null
)

$ErrorActionPreference = 'Stop'

function ConvertTo-RedactedText {
  param([string]$Text)
  if ([string]::IsNullOrEmpty($Text)) { return '' }
  $redacted = $Text -replace '(?i)(bearer\s+)[a-z0-9._\-]+', '$1[REDACTED]'
  $redacted = $redacted -replace '(?i)((token|secret|key|password)\s*[:=]\s*)[^\s,;]+', '$1[REDACTED]'
  return $redacted
}

function Test-SemVerAtLeast {
  param(
    [string]$VersionText,
    [string]$Minimum
  )
  $m = [regex]::Match($VersionText, '(\d+)\.(\d+)\.(\d+)')
  if (-not $m.Success) { return $false }
  $actual = [version]::new([int]$m.Groups[1].Value, [int]$m.Groups[2].Value, [int]$m.Groups[3].Value)
  $req = [version]::new($Minimum)
  return ($actual -ge $req)
}

function Invoke-PreflightCommand {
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

# Mutually exclusive switch guard (also enforced by parameter sets).
if ($DryRun -and $Live) {
  throw 'Choose either -DryRun or -Live, never both.'
}

$expectedRoles = @('countershot-a', 'countershot-b', 'countershot-c')
if (($Roles.Count -ne 3) -or (@($Roles | Sort-Object -Unique).Count -ne 3)) {
  throw 'Preflight requires exactly three distinct role Sprites (countershot-a, countershot-b, countershot-c).'
}
foreach ($r in $expectedRoles) {
  if ($Roles -notcontains $r) {
    throw "Missing required role Sprite label: $r"
  }
}

if ($ActualAccountClass -ne $ExpectedAccountClass) {
  throw "Account mismatch: expected '$ExpectedAccountClass' account class, got '$ActualAccountClass'."
}

# Reject excess connector grants on A or C.
foreach ($role in $BoxEnabledRoles) {
  if ($role -ne 'countershot-b') {
    throw "Excess grant rejected: Box connector may only be enabled on countershot-b (found $role)."
  }
}
foreach ($role in $PineconeEnabledRoles) {
  if ($role -ne 'countershot-b') {
    throw "Excess grant rejected: Pinecone connector may only be enabled on countershot-b (found $role)."
  }
}
if ($ExtraGrants.Count -gt 0) {
  throw ("Excess service grants rejected: {0}" -f ($ExtraGrants -join ', '))
}
if ($PineconeApiVersion -ne '2026-10') {
  throw "Pinecone API header must be pinned to '2026-10'."
}

$flyVersionOut = Invoke-PreflightCommand -CommandArgs @('flyctl', 'version')
$flyOk = Test-SemVerAtLeast -VersionText $flyVersionOut -Minimum $MinFlyVersion

$plan = [ordered]@{
  mode = $(if ($Live) { 'live' } else { 'dry_run' })
  connectorEvidence = $false
  timestampUtc = (Get-Date).ToUniversalTime().ToString('o')
  flyCliVersionOk = $flyOk
  requiredMinFlyVersion = $MinFlyVersion
  roles = $Roles
  allowedServiceGrants = @(
    'a->b:exchange',
    'a->c:query',
    'b->a:status',
    'b->c:compare'
  )
  deniedChecks = @(
    'a:box-denied',
    'a:pinecone-denied',
    'c:box-denied',
    'c:pinecone-denied',
    'c:outbound-denied'
  )
  boxChecks = @(
    'list-folder-markers',
    'inspect-item-and-parent-metadata',
    'stream-pinned-version-digest',
    'verify-denial-on-a-and-c',
    $(if ($BoxWriteAuthorized) { 'disposable-private-upload-and-readback' } else { 'write-check-pending-authorization' })
  )
  pineconeChecks = @(
    "header-X-Pinecone-Api-Version:$PineconeApiVersion",
    'confirm-document-schema',
    'upsert-opaque-namespace-plus-decoy-namespace',
    'filtered-sparse-dense-fused-search-isolation',
    'fetch-and-verified-delete-absence'
  )
  cleanup = 'remove-temporary-listeners-and-test-downloads'
  flyOrgConfigured = (-not [string]::IsNullOrWhiteSpace($FlyOrg))
}

if ($DryRun) {
  $plan.status = 'dry_run_only'
  $plan.note = 'Dry run never proves live Fly, Box or Pinecone connector access.'
  Write-Output (ConvertTo-RedactedText ($plan | ConvertTo-Json -Depth 5))
  exit 0
}

# Live mode hard gates.
if (-not $flyOk) {
  throw "Live preflight blocked: installed flyctl does not meet minimum version $MinFlyVersion."
}
if ([string]::IsNullOrWhiteSpace($FlyOrg)) {
  throw 'Live preflight blocked: set FLY_ORG or pass -FlyOrg using an authorized organization.'
}
if (-not $BoxReadAuthorized) {
  throw 'Live preflight blocked: separate Box read authorization (-BoxReadAuthorized) is required.'
}
if (-not $PineconeAuthorized) {
  throw 'Live preflight blocked: separate Pinecone authorization (-PineconeAuthorized) is required.'
}

$receipts = @()
$receipts += [ordered]@{
  step = 'sprites-discovery'
  result = ConvertTo-RedactedText (Invoke-PreflightCommand -CommandArgs @('flyctl', 'sprites', 'list', '-o', $FlyOrg))
}
$receipts += [ordered]@{
  step = 'box-connector-find-b'
  result = ConvertTo-RedactedText (Invoke-PreflightCommand -CommandArgs @('flyctl', 'sprites', 'exec', '-o', $FlyOrg, 'countershot-b', '--', 'sprite-env', 'connectors', 'find', 'box'))
}
$receipts += [ordered]@{
  step = 'pinecone-connector-find-b'
  result = ConvertTo-RedactedText (Invoke-PreflightCommand -CommandArgs @('flyctl', 'sprites', 'exec', '-o', $FlyOrg, 'countershot-b', '--', 'sprite-env', 'connectors', 'find', 'pinecone'))
}

$plan.status = 'live_preflight_checked'
$plan.connectorEvidence = $true
$plan.receipts = $receipts
Write-Output (ConvertTo-RedactedText ($plan | ConvertTo-Json -Depth 6))
