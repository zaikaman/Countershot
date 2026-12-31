# Disposable Linux rehearsal only. Tests stay outside the release archive.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$container = 'cs-private-demo-' + [guid]::NewGuid().ToString('N')
$pin = (Get-FileHash dist/demo-manifest.json).Hash.ToLowerInvariant()
$archives = @('dist/linux/runtime.tar.gz','dist/demo-trial.tar.gz','dist/linux/query.tar.gz')
$image = 'debian:bookworm-slim@sha256:8fc23199a66929a35c183c2592c022cd5a99f07fd512fc0e1b9cee4b7329fe2c'
docker run --pull never --network none --rm -d --name $container -w /home/sprite/countershot $image sleep 240 | Out-Null
try {
    foreach ($archive in $archives) {
        docker cp $archive "${container}:/tmp/bundle.tgz"
        docker exec $container tar -xzf /tmp/bundle.tgz
    }
    docker exec $container mkdir -p dist/tests/support
    foreach ($file in 'dist/tests/support/demo-box.js','dist/tests/support/pinecone.js','dist/tests/support/workspace-planner.js') {
        docker cp $file "${container}:/home/sprite/countershot/$file"
    }
    docker cp infra/rehearse-demo.mjs "${container}:/home/sprite/countershot/check.mjs"
    docker exec $container bin/node check.mjs $pin
} finally {
    docker stop -t 1 $container | Out-Null
}
