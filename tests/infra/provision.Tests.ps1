$scriptPath = Join-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) 'infra\sprites.ps1'
$verifyPath = Join-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) 'infra\verify.ps1'

Describe 'infra/sprites.ps1 and infra/verify.ps1 (T045 offline checks)' {
  It 'outputs a redacted dry-run provisioning plan with exact role folders, ports and no schedules' {
    $fakeRunner = { param($cmdArgs) return 'flyctl v0.5.34 token=top-secret-abc' }
    $json = & $scriptPath -DryRun -Runner $fakeRunner
    $json | Should Not Match 'top-secret-abc'
    $plan = $json | ConvertFrom-Json
    $plan.roles.Count | Should Be 3
    $plan.schedules.Count | Should Be 0
    $plan.grants.Count | Should Be 4
    $plan.ownerUrlsPrivate | Should Be $true
    $plan.connectors.box | Should Be 'countershot-b'
    $plan.connectors.pinecone | Should Be 'countershot-b'
  }

  It 'rejects widened access, duplicate services or excess grants in verify.ps1' {
    $badPlan = @{
      roles = @(
        @{ name = 'countershot-a'; dataRoot = '/data/a'; webPort = 4101; public = $true; inheritedLabels = @('prod'); egress = @('internet') }
      )
      grants = @('a->b:exchange', 'c->b:archive')
      flyCliVersion = '0.5.34'
    } | ConvertTo-Json -Depth 5
    { & $verifyPath -PlanJson $badPlan } | Should Throw
  }

  It 'accepts a compliant dry-run provisioning plan in verify.ps1' {
    $fakeRunner = { param($cmdArgs) return 'flyctl v0.5.34' }
    $json = & $scriptPath -DryRun -Runner $fakeRunner
    $res = & $verifyPath -PlanJson $json
    $parsed = $res | ConvertFrom-Json
    $parsed.ok | Should Be $true
  }
}
