$scriptPath = Join-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) 'infra\preflight.ps1'

Describe 'infra/preflight.ps1 (T025 offline checks)' {
  It 'runs a redacted dry-run plan and marks connectorEvidence false' {
    $fakeRunner = {
      param($cmdArgs)
      if ($cmdArgs[0] -eq 'flyctl' -and $cmdArgs[1] -eq 'version') {
        return 'flyctl v0.5.34 token=secret-value-123'
      }
      throw "Unexpected command in dry-run: $($cmdArgs -join ' ')"
    }
    $json = & $scriptPath -DryRun -Runner $fakeRunner
    $json | Should Not Match 'secret-value-123'
    $parsed = $json | ConvertFrom-Json
    $parsed.mode | Should Be 'dry_run'
    $parsed.connectorEvidence | Should Be $false
    $parsed.flyCliVersionOk | Should Be $true
    $parsed.roles.Count | Should Be 3
    ($parsed.deniedChecks -contains 'a:box-denied') | Should Be $true
    ($parsed.deniedChecks -contains 'c:pinecone-denied') | Should Be $true
  }

  It 'rejects incorrect account class' {
    $fakeRunner = { param($cmdArgs) return 'flyctl v0.5.34' }
    { & $scriptPath -DryRun -ActualAccountClass 'personal-archive' -Runner $fakeRunner } | Should Throw 'Account mismatch'
  }

  It 'rejects excess Box or Pinecone grants on A or C and extra service grants' {
    $fakeRunner = { param($cmdArgs) return 'flyctl v0.5.34' }
    { & $scriptPath -DryRun -BoxEnabledRoles @('countershot-a', 'countershot-b') -Runner $fakeRunner } | Should Throw 'Excess grant rejected'
    { & $scriptPath -DryRun -PineconeEnabledRoles @('countershot-b', 'countershot-c') -Runner $fakeRunner } | Should Throw 'Excess grant rejected'
    { & $scriptPath -DryRun -ExtraGrants @('c->b:archive') -Runner $fakeRunner } | Should Throw 'Excess service grants rejected'
  }

  It 'blocks live mode when flyctl is below 0.5.34 or authorizations are missing' {
    $oldFly = { param($cmdArgs) return 'flyctl v0.4.40' }
    { & $scriptPath -Live -FlyOrg 'test-org' -BoxReadAuthorized -PineconeAuthorized -Runner $oldFly } | Should Throw 'minimum version'

    $newFly = { param($cmdArgs) return 'flyctl v0.5.34' }
    { & $scriptPath -Live -FlyOrg 'test-org' -PineconeAuthorized -Runner $newFly } | Should Throw 'Box read authorization'
    { & $scriptPath -Live -FlyOrg 'test-org' -BoxReadAuthorized -Runner $newFly } | Should Throw 'Pinecone authorization'
  }

  It 'never treats a discovery listing alone as connector evidence' {
    $fake={param($cmdArgs) if($cmdArgs[1] -eq 'version'){return '0.5.42'}; return '{"match":"connected"}'}
    { & $scriptPath -Live -FlyOrg test -BoxReadAuthorized -BoxWriteAuthorized -PineconeAuthorized -Runner $fake } | Should Throw
  }
  It 'requires write authorization and removes the temporary listener even on a failed probe' {
    $calls=New-Object Collections.ArrayList
    $fake={
      param($cmdArgs)
      [void]$calls.Add(($cmdArgs -join ' '))
      if($cmdArgs[1] -eq 'version'){return '0.5.42'}
      if($cmdArgs[3] -eq 'list'){return $serviceList}
      if($cmdArgs[2] -eq 'exec' -and ($cmdArgs -join ' ') -notmatch ' -s countershot-[abc] -- '){throw 'Missing target'}
      if($cmdArgs[-1] -eq 'allow'){return '{"allow":true}'}
      if($cmdArgs[-1] -eq 'deny'){return '{"peers":true}'}
      if($cmdArgs[-1] -eq 'denials'){return '{"denials":true}'}
      if($cmdArgs[-1] -eq 'probe'){return $proof}
      return '{}'
    }
    $opts=@{Live=$true;FlyOrg='test';BoxReadAuthorized=$true;PineconeAuthorized=$true;Runner=$fake}
    { & $scriptPath @opts } | Should Throw
    $serviceList='{"services":{"exchange":{}}}'
    { & $scriptPath @opts -BoxWriteAuthorized } | Should Throw
    ($calls -join ' ') | Should Not Match 'services register'
    $serviceList='{"services":{"http":{"endpoint":{"port":8080,"protocol":"http"}}}}'
    $proof='{"pinned":true}'
    { & $scriptPath @opts -BoxWriteAuthorized } | Should Throw
    ($calls -join ' ') | Should Match 'services unregister'
    $proof='{"pinned":true,"output":true,"index":true,"private":"sentinel-value"}'
    $out=& $scriptPath @opts -BoxWriteAuthorized
    $out | Should Not Match 'sentinel-value'
    ($out|ConvertFrom-Json).connectorEvidence | Should Be $false
  }
}
