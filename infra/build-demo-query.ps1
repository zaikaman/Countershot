# Package the query runtime only. No recordings, feature rows or credentials enter this container.
[CmdletBinding()]
param([string] $Models = 'dist/models', [switch] $Offline)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
Set-Location -LiteralPath (Split-Path $PSScriptRoot -Parent)
$base = 'debian:bookworm-slim@sha256:8fc23199a66929a35c183c2592c022cd5a99f07fd512fc0e1b9cee4b7329fe2c'
$linux = Join-Path $PWD 'dist/linux'
$wheels = Join-Path $linux 'query-wheels'
$python = Join-Path $linux 'python-3.12.13-demo.tgz'
[void][IO.Directory]::CreateDirectory($wheels)
if (!$Offline) {
    docker pull $base
    if (!(Test-Path -LiteralPath $python)) {
        Invoke-WebRequest -Uri 'https://releases.astral.sh/github/python-build-standalone/releases/download/20260610/cpython-3.12.13%2B20260610-x86_64-unknown-linux-gnu-install_only_stripped.tar.gz' -OutFile $python -TimeoutSec 240
    }
    python -m pip download --index-url https://pypi.org/simple --disable-pip-version-check --no-deps --require-hashes --only-binary=:all: --python-version 312 --implementation cp --abi cp312 --abi abi3 --platform manylinux_2_28_x86_64 --platform manylinux_2_27_x86_64 --platform manylinux_2_17_x86_64 --platform manylinux2014_x86_64 -d $wheels -r infra/demo-query-wheels.txt
}
if ((Get-FileHash -LiteralPath $python).Hash -ne '6682AFEF6B510037A0AD84E61150E5121AF2E2785C9CA27B047E029270A840FE') {
    throw 'Unexpected Python distribution'
}
& ./scripts/memory-setup.ps1 -Directory $Models -VerifyOnly
$container = 'cs-query-' + [guid]::NewGuid().ToString('N')
docker run --pull never --network none --rm -d --name $container -w /bundle $base sleep 360 | Out-Null
try {
    docker exec $container mkdir -p query/models /wheels
    docker cp $python "${container}:/tmp/python.tgz"
    docker exec $container tar -xzf /tmp/python.tgz -C query
    foreach ($wheel in Get-ChildItem $wheels -Filter '*.whl' -File) {
        if ($wheel.LinkType -or (Get-Content infra/demo-query-wheels.txt -Raw) -notmatch (Get-FileHash $wheel.FullName).Hash) { throw 'Unexpected wheel' }
        docker cp $wheel.FullName "${container}:/wheels/"
    }
    docker cp infra/demo-query-wheels.txt "${container}:/tmp/requirements.txt"
    docker exec $container query/python/bin/python3.12 -I -B -m pip install --no-index --no-cache-dir --no-compile --no-deps --require-hashes --only-binary=:all: --find-links=/wheels -r /tmp/requirements.txt
    foreach ($asset in 'clip-tokenizer.json','clip-text_model_fp16.onnx','sentence-tokenizer.json','sentence-model_quantized.onnx') {
        $file = Get-Item -LiteralPath (Join-Path $Models $asset)
        if ($file.LinkType) { throw 'Unexpected model link' }
        docker cp $file.FullName "${container}:/bundle/query/models/"
    }
    docker cp infra/query-receipt.py "${container}:/tmp/receipt.py"
    docker exec $container query/python/bin/python3.12 -I -B /tmp/receipt.py
    docker exec $container tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -czf /tmp/query.tar.gz query
    docker cp "${container}:/tmp/query.tar.gz" (Join-Path $linux 'query.tar.gz')
    docker cp "${container}:/tmp/query-files.json" (Join-Path $linux 'query-files.json')
    Get-FileHash (Join-Path $linux 'query.tar.gz') | Select-Object -ExpandProperty Hash
} finally {
    docker stop -t 1 $container | Out-Null
}
