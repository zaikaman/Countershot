$provision = Join-Path $PSScriptRoot '../../infra/sprites.ps1'
Describe 'T150 UTC scheduled workers' {
  BeforeEach {
    $state = @{}
    $fake = {
      param($arg)
      if ($arg[1] -eq 'version') {return '0.5.42'}
      $op = $arg[3]; $sprite=$arg[6]; $name=$arg[7]; $key="$sprite/$name"
      switch ($op) {
        'list' { return (@{automations=@($state.Keys | Where-Object { $_.StartsWith("$sprite/") } | ForEach-Object {$state[$_]})} | ConvertTo-Json -Depth 6) }
        'create' {
          if ($state.ContainsKey($key)) {throw 'duplicate create'}
          $state[$key]=@{name=$name; enabled=$true; next_run_at='2099-01-01T00:00:00Z'; when=@{type='cron';expression=$arg[9];timezone=$arg[11]};action=@{type='exec';timeout=600;after=$arg[14];argv=$arg[18..($arg.Count-1)]}}
        }
        'pause' {$state[$key].enabled=$false}
        'resume' {$state[$key].enabled=$true}
        'delete' {$state.Remove($key)}
        default {throw 'unexpected command'}
      }
      return '{}'
    }
    $options=@{FlyOrg='test';Runner=$fake;Authorized=$true}
  }
  It 'ensures, pauses, resumes and removes only the four exact workers twice' {
    foreach($operation in 'Ensure','Pause','Resume','Remove'){
      foreach($iteration in 1,2){
        $res=& $provision @options -Schedule $operation | ConvertFrom-Json
        if($operation -eq 'Remove'){ $state.Count | Should Be 0 }
        else {
          $state.Count | Should Be 4
          $state['countershot-b/scan'].when.expression | Should Be '*/15 * * * *'
          $state['countershot-c/maintain'].when.expression | Should Be '*/5 * * * *'
          $state['countershot-a/maintain'].enabled | Should Be ($operation -ne 'Pause')
        }
      }
    }
  }
  It 'rejects drift and duplicate worker definitions' {
    & $provision @options -Schedule Ensure | Out-Null
    $state['countershot-a/other']=$state['countershot-a/maintain']
    { & $provision @options -Schedule Ensure } | Should Throw
    $state.Remove('countershot-a/other')
    $state['countershot-b/scan'].action.argv+=@('secret')
    { & $provision @options -Schedule Resume } | Should Throw
  }
  It 'requires explicit authorization' {
    { & $provision -Schedule Ensure -Runner $fake -FlyOrg test } | Should Throw
  }
  It 'observes only scheduler metadata and rejects unsuccessful completions' {
    & $provision @options -Schedule Ensure | Out-Null
    $scan=$state['countershot-b/scan']
    $scheduled=[datetimeoffset]::UtcNow
    $scan.next_run_at=$scheduled.ToString('o')
    $exit=@{code=0}
    function Start-Sleep([int]$Seconds) {
      $scan.next_run_at=$scheduled.AddMinutes(15).ToString('o')
      $scan.last_triggered_at=$scheduled.ToString('o')
      $scan.last_finished_at=$scheduled.AddSeconds(2).ToString('o')
      $scan.last_exit_code=$exit.code
    }
    $observer={
      param($arg)
      if ($arg[1] -eq 'version'){return '0.5.42'}
      if ($arg[2] -ne 'automations' -or $arg[3] -ne 'list' -or $arg[6] -ne 'countershot-b'){throw 'Unexpected observer action'}
      & $fake $arg
    }
    $result=& $provision -Schedule Observe -Runner $observer -FlyOrg test | ConvertFrom-Json
    $result.invokedByObserver | Should Be $false
    $result.exitCode | Should Be 0
    $exit.code=1
    $scan.next_run_at=$scheduled.ToString('o')
    $scan.Remove('last_triggered_at')
    $scan.Remove('last_finished_at')
    { & $provision -Schedule Observe -Runner $observer -FlyOrg test } | Should Throw 'Scheduled worker failed'
  }
}

Describe 'US2 independent account schedule' {
  It 'pins the cold wake target, refuses a missing identity and keeps zero idle Machines' {
    $worker = Join-Path $PSScriptRoot '../../infra/workspace-schedule.mjs'
    (Test-Path -LiteralPath $worker) | Should Be $true
    $fly = Get-Content (Join-Path $PSScriptRoot '../../fly.workspace.toml') -Raw
    $fly | Should Match 'auto_start_machines = true'
    $fly | Should Match 'min_machines_running = 0'
    $fly | Should Match 'COUNTERSHOT_WAKE_INTERVAL = "900"'
    $result = & node --input-type=module -e "delete process.env.COUNTERSHOT_WAKE_TOKEN; await import('node:url').then(u=>import(u.pathToFileURL(process.argv[2]))).then(m=>m.wake()).catch(()=>console.log('refused'))" probe $worker
    $result | Should Be 'refused'
    $result = & node --input-type=module -e "process.env.COUNTERSHOT_WAKE_TOKEN='x'.repeat(43); process.env.COUNTERSHOT_WAKE_STOP=String(Date.now()+1000); global.fetch=()=>process.exit(9); const u=await import('node:url'); const m=await import(u.pathToFileURL(process.argv[2])); await m.wake().catch(()=>console.log('expired'))" probe $worker
    $result | Should Be 'expired'
  }
}
