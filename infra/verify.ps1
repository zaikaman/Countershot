[CmdletBinding()]
param(
  [string]$PlanJson = '',
  [string]$MinFlyVersion = '0.5.34',
  [switch]$Release
)

$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($PlanJson)) {
  throw 'Supply -PlanJson for offline deployment-plan verification. Live -Release reconciliation lands at T148.'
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
  if ($r.public -eq $true) {
    throw "Role '$($r.name)' must keep web/internal listeners private during Phase 2."
  }
  if ($r.inheritedLabels -and $r.inheritedLabels.Count -gt 0) {
    throw "Role '$($r.name)' must not inherit unexpected labels."
  }
  if ($expectedRoots[$r.name] -ne $r.dataRoot) {
    throw "Role '$($r.name)' uses unexpected dataRoot '$($r.dataRoot)'."
  }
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
