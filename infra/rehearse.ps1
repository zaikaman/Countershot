# Run the exact private archives on Linux with no network or host credentials.
[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$root=Join-Path ([IO.Path]::GetTempPath()) ('countershot-rehearsal-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
function Invoke-RehearsalDocker {
  $out=& docker @args
  if ($LASTEXITCODE){throw "Docker rehearsal failed during $($args[0])"}
  return $out
}
try {
  @{
    aOrigin='https://a.invalid'; bOrigin='https://b.invalid'
    plannerOrigin='https://countershot-planner-test.sprites.app'
    BOX_ACCOUNT='11'; BOX_FOLDER='12'; BOX_OUTPUT_FOLDER='13'
    BOX_GATEWAY='http://sprite.internal/v1/gateway/box/test'
    PINECONE_GATEWAY='http://sprite.internal/v1/gateway/pinecone/test'
  } | ConvertTo-Json | Set-Content -LiteralPath "$root/operator.json" -Encoding ascii
  node dist/scripts/release.js prepare $root
  if($LASTEXITCODE){throw 'Could not prepare isolated rehearsal'}
  $id=(Get-Content -Raw dist/release-inputs.json | ConvertFrom-Json).buildId
  $stage=Join-Path $root $id
  $expected=Get-Content -Raw "$stage/expected.json" | ConvertFrom-Json
  $app='/home/sprite/countershot'
  foreach ($role in 'c','b','a'){
    $name='cs-rehearse-'+[guid]::NewGuid().ToString('N')
    Invoke-RehearsalDocker run --rm -d --network none --name $name -w $app alpine:3.23 sleep 240 | Out-Null
    try {
      Invoke-RehearsalDocker exec $name mkdir -p "/home/sprite/data/$role" /home/sprite/private
      Invoke-RehearsalDocker cp "$stage/$role.env" "${name}:/home/sprite/private/role.env"
      if ($role -eq 'a') {
        ('fm2_'+[guid]::NewGuid().ToString('N')) | Set-Content -LiteralPath "$root/planner.token" -Encoding ascii
        Invoke-RehearsalDocker cp "$root/planner.token" "${name}:/home/sprite/private/planner.token"
        Invoke-RehearsalDocker exec $name chmod 600 /home/sprite/private/planner.token
      }
      Invoke-RehearsalDocker cp "$stage/bootstrap/$role/store.sqlite" "${name}:/home/sprite/data/$role/store.sqlite"
      foreach($archive in 'dist/linux/runtime.tar.gz',"$stage/$role.tar.gz"){
        Invoke-RehearsalDocker cp $archive "${name}:/tmp/bundle.tgz"
        Invoke-RehearsalDocker exec $name tar -xzf /tmp/bundle.tgz
      }
      $node=@("$app/bin/node",'--env-file=/home/sprite/private/role.env')
      Invoke-RehearsalDocker exec -d $name @node "$app/dist/server/main.js"
      Start-Sleep -Seconds 2
      $observed=Invoke-RehearsalDocker exec $name @node "$app/dist/scripts/inspect.js" release | ConvertFrom-Json
      if ($observed.status -ne 'ok' -or $observed.descriptor.artifact -ne $expected.targets.$role.artifact){throw 'Mismatched artifact'}
      $result=Invoke-RehearsalDocker exec -w /home/sprite $name @node "$app/dist/server/worker.js" maintain | ConvertFrom-Json
      if(!$result.complete -or $result.role -ne $role){throw 'Maintenance failed'}
      if($role -eq 'b'){
        $scan=Invoke-RehearsalDocker exec -w /home/sprite $name @node "$app/dist/server/worker.js" scan | ConvertFrom-Json
        if(!$scan.complete){throw 'Empty scan failed'}
      }
      "Verified $role $id in isolated Linux runtime"
    } finally {Invoke-RehearsalDocker stop -t 1 $name | Out-Null}
  }
} finally {
  $resolved=(Resolve-Path -LiteralPath $root).Path
  if ((Split-Path $resolved -Parent) -eq [IO.Path]::GetTempPath().TrimEnd('\','/') -and (Split-Path $resolved -Leaf) -match '^countershot-rehearsal-[a-f0-9]{32}$'){
    Remove-Item -LiteralPath $resolved -Recurse -Force
  }
}
