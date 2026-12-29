[CmdletBinding(DefaultParameterSetName='Check')]
param(
  [Parameter(ParameterSetName='Check')][switch]$Check,
  [Parameter(ParameterSetName='Deploy',Mandatory=$true)][switch]$Deploy,
  [Parameter(ParameterSetName='Deploy',Mandatory=$true)][string]$ApprovalFile,
  [Parameter(ParameterSetName='Hosted',Mandatory=$true)][switch]$Hosted
)
$ErrorActionPreference='Stop'
$release=Get-Content -Raw dist/release-inputs.json | ConvertFrom-Json
$sample=Get-Content -Raw dist/sample/release.json | ConvertFrom-Json
$build=$release.buildId
if($build -cnotmatch '^cs-[a-f0-9]{16}$' -or $sample.buildId -cne $build -or $sample.role -ne 'sample'){throw 'Prepare the release first'}
$tag="countershot-sample:$build"
$app='countershot-sample'
function Invoke-SampleCommand {
  $exe,$arguments=$args
  $out=& $exe @arguments
  if ($LASTEXITCODE) {throw "$exe failed ($LASTEXITCODE)"}
  return $out
}
function Test-SampleBrowser([string]$url){
  $previous=$env:COUNTERSHOT_SAMPLE_TEST_ORIGIN
  $env:COUNTERSHOT_SAMPLE_TEST_ORIGIN=$url
  try{
    npm run test:browser -- sample.spec.ts --reporter=list --output=dist/sample-browser
    if ($LASTEXITCODE){throw 'Two-visitor verification failed'}
  } finally {$env:COUNTERSHOT_SAMPLE_TEST_ORIGIN=$previous}
}
$expected='dist/sample-expected.json'
@{buildId=$build;targets=@{sample=$sample}} | ConvertTo-Json -Depth 5 | Set-Content $expected -Encoding ascii
if (!$Deploy -and !$Hosted) {
  Invoke-SampleCommand docker build -t $tag -f infra/sample.Dockerfile .
  $image=Invoke-SampleCommand docker image inspect $tag --format '{{.Id}}'
  $previous=$env:COUNTERSHOT_SAMPLE_IMAGE
  try{
    $env:COUNTERSHOT_SAMPLE_IMAGE=$tag
    npm run test:us5
    if($LASTEXITCODE){throw 'Sample container verification failed'}
  } finally {$env:COUNTERSHOT_SAMPLE_IMAGE=$previous}
  $listener=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0)
  try { $listener.Start(); $port=$listener.LocalEndpoint.Port } finally { $listener.Stop() }
  $id=Invoke-SampleCommand docker run --rm -d --read-only --tmpfs '/work:rw,noexec,nosuid,size=600m,mode=1777' --memory 1g --cpus 1 -e "PORT=$port" -p "127.0.0.1:${port}:$port" $tag
  try {
    $addr=Invoke-SampleCommand docker port $id "$port/tcp"
    if ($addr -notmatch '^127\.0\.0\.1:\d+$'){throw 'Expected one loopback port'}
    $url="http://$addr"
    for($attempt=0;$attempt -lt 20;$attempt++){
      try { $health=Invoke-RestMethod "$url/sample/api/health" -TimeoutSec 3;break } catch {Start-Sleep -Seconds 1}
    }
    if($health.buildId -cne $build){throw 'Unexpected sample build'}
    Test-SampleBrowser $url
  } finally { Invoke-SampleCommand docker stop -t 2 $id | Out-Null }
  @{buildId=$build;image=$image;artifact=$sample.artifact} | ConvertTo-Json | Set-Content dist/sample-tested.json -Encoding ascii
  return
}
if($Deploy) {
  foreach($source in $release.inputs.PSObject.Properties) {
    if ((Get-FileHash -LiteralPath $source.Name).Hash -ne $source.Value) {throw 'Rebuild and review changed sample inputs'}
  }
  $approval=Get-Content -LiteralPath $ApprovalFile -Raw | ConvertFrom-Json
  $tested=Get-Content dist/sample-tested.json -Raw | ConvertFrom-Json
  $image=Invoke-SampleCommand docker image inspect $tag --format '{{.Id}}'
  if ($release.dirty -or $approval.buildId -cne $build -or $approval.image -cne $image -or $tested.image -cne $image -or
      $tested.buildId -cne $build -or $tested.artifact -cne $sample.artifact -or $approval.network -notmatch '^countershot-sample-[a-z0-9-]+$' -or
      !$approval.org -or !$approval.shutdownOwner -or [datetimeoffset]$approval.expires -le [datetimeoffset]::UtcNow -or
      [decimal]$approval.maxUsd -le 0 -or $approval.reviewed -isnot [bool] -or !$approval.reviewed -or
      $approval.publish -isnot [bool] -or !$approval.publish -or $approval.isolationApproved -isnot [bool] -or !$approval.isolationApproved -or
      (Get-FileHash fly.sample.toml).Hash -ne $sample.fingerprint) {throw 'Missing or mismatched review, image, isolation, budget or hosting approval'}
  # Creation must succeed. Never replace an existing app or join its network by name.
  Invoke-SampleCommand flyctl apps create $app --org $approval.org --network $approval.network | Out-Null
  Invoke-SampleCommand flyctl auth docker | Out-Null
  $remote="registry.fly.io/${app}:$build"
  Invoke-SampleCommand docker tag $image $remote
  Invoke-SampleCommand docker push $remote | Out-Null
  $refs=Invoke-SampleCommand docker image inspect $remote --format '{{json .RepoDigests}}' | ConvertFrom-Json
  $pinned=@($refs | Where-Object {$_ -cmatch '^registry\.fly\.io/countershot-sample@sha256:[a-f0-9]{64}$'})
  if ($pinned.Count -ne 1){throw 'Expected one reviewed registry digest'}
  Invoke-SampleCommand flyctl deploy --config fly.sample.toml --app $app --ha=false --image $pinned[0]
}
$machines=@(Invoke-SampleCommand flyctl machines list -a $app --json | ConvertFrom-Json | ForEach-Object {$_})
if ($machines.Count -ne 1 -or $machines[0].config.mounts.Count -or $machines[0].config.env.COUNTERSHOT_SAMPLE_ALLOWED_ORIGIN -cne 'https://countershot-sample.fly.dev') {throw 'Unexpected machine count, mounts or origin'}
& "$PSScriptRoot/verify.ps1" -Release -Targets sample -Expected $expected
Test-SampleBrowser 'https://countershot-sample.fly.dev'
