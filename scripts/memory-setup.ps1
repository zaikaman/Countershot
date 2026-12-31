[CmdletBinding()]
param([Parameter(Mandatory)][string] $Directory, [switch] $VerifyOnly)
$ErrorActionPreference = 'Stop'
$base = [IO.Path]::GetFullPath($Directory)
function Install-MemoryAsset([string]$Repo, [string]$Commit, [string]$Remote, [string]$File, [string]$SHA256) {
    $target = Join-Path $base $File
    if (!(Test-Path -LiteralPath $target -PathType Leaf)) {
        if ($VerifyOnly) { throw "Missing $File" }
        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target)) | Out-Null
        $temporary = $target + '.' + [guid]::NewGuid().ToString() + '.tmp'
        try {
            Invoke-WebRequest -UseBasicParsing -Uri "https://huggingface.co/$Repo/resolve/$Commit/$Remote" -OutFile $temporary -TimeoutSec 300
            if ((Get-FileHash -LiteralPath $temporary).Hash -ne $SHA256) { throw "Wrong download for $File" }
            [IO.File]::Move($temporary, $target)
        } finally {
            if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
        }
    }
    if ((Get-FileHash -LiteralPath $target).Hash -ne $SHA256) { throw "Wrong file for $File" }
    Write-Output "Verified $File"
}
$assets = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'memory-assets.json') | ConvertFrom-Json
if ($assets.Count -ne 11 -or ($assets.file | Sort-Object -Unique).Count -ne 11) { throw 'Invalid model inventory' }
foreach ($asset in $assets) {
    if ($asset.repo -notmatch '^[\w.-]+/[\w.-]+$' -or $asset.revision -notmatch '^[a-f0-9]{40}$' -or
        $asset.source -notmatch '^(onnx/)?[\w-]+\.[\w]+$' -or $asset.file -notmatch '^(whisper/)?[\w-]+\.[\w]+$' -or
        $asset.sha256 -notmatch '^[a-f0-9]{64}$') { throw 'Invalid model asset' }
    Install-MemoryAsset $asset.repo $asset.revision $asset.source $asset.file $asset.sha256
}
