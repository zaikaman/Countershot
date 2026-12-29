$verify = Join-Path $PSScriptRoot '../../infra/verify.ps1'
Describe 'T148 compare-only release checks' {
  BeforeEach {
    $observations = @{}
    foreach($role in 'a','b','c','sample'){
      $observations[$role]=@{role=$role; buildId='cs-1234567890abcdef'; artifact=('a'*64); fingerprint=('b'*64); schema=7 }
    }
    $file = Join-Path $TestDrive 'expected.json'
    @{ buildId='cs-1234567890abcdef';targets=$observations } | ConvertTo-Json -Depth 5 | Set-Content $file
    $read = {param($role) @{descriptor=$observations[$role]; status='ok';cached=$false} }
  }
  It 'compares all four roles and reports only public results' {
    $out = & $verify -Release -Expected $file -ReadTarget $read
    ($out | ConvertFrom-Json).verified.Count | Should Be 4
    $out | Should Not Match ('b'*64)
  }
  It 'rejects missing metadata, old builds, mismatched artifact and config' {
    foreach($key in 'schema','role','artifact','buildId','fingerprint'){
      $before = $observations.b[$key]
      $observations.b[$key] = $null
      { & $verify -Release -Expected $file -ReadTarget $read } | Should Throw
      $observations.b[$key] = 'stale'
      { & $verify -Release -Expected $file -ReadTarget $read } | Should Throw
      $observations.b[$key] = $before
    }
  }
  It 'rejects cached observations and missing targets' {
    { & $verify -Release -Expected $file -ReadTarget {param($role) @{descriptor=$observations[$role]; status='ok';cached=$true}} } | Should Throw
    { & $verify -Release -Expected $file -ReadTarget {param($role) $null} } | Should Throw
  }
  It 'rejects an offline plan as release evidence' {
    { & $verify -Release -PlanJson '{}' } | Should Throw
  }
  It 'exits zero only for a complete matching release in a separate shell' {
    $shell=(Get-Process -Id $PID).Path
    $script=Join-Path $TestDrive 'compare.ps1'
    @'
param($verify,$expected,$state)
$observations=(Get-Content -Raw $expected | ConvertFrom-Json).targets
& $verify -Release -Expected $expected -ReadTarget {
  param($role)
  if ($role -eq 'sample' -and $state -eq 'bad') {$observations.sample.schema=6}
  @{descriptor=$observations.$role;status='ok';cached=$false}
}
'@ | Set-Content $script
    & $shell -NoProfile -File $script $verify $file good *> $null
    $LASTEXITCODE | Should Be 0
    & $shell -NoProfile -File $script $verify $file bad *> $null
    $LASTEXITCODE | Should Not Be 0
  }
}
