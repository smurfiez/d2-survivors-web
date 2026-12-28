#!/bin/sh
# Builds the online server's image (deploy/selfhost/Dockerfile) from this checkout: the bundle made fresh, the files it
# needs staged in a folder of their own, tagged d2s-online:<commit> and d2s-online:current. Run on the box from a
# checkout of the commit to ship, or here (the Mac's image is arm64, the box's amd64: `--platform linux/amd64`).
#   deploy/selfhost/image.sh [docker build options...]
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
node "$root/online/build.ts" >/dev/null
mkdir -p "$stage/online/dist" "$stage/online/selfhost" "$stage/online/src" "$stage/tools/selfhost"
cp "$root/deploy/selfhost/Dockerfile" "$root/deploy/selfhost/package.json" "$stage/"
cp "$root/online/dist/worker.js" "$stage/online/dist/"
cp "$root/online/selfhost.wrangler.toml" "$stage/online/"
cp "$root/online/selfhost/serve.mjs" "$root/online/selfhost/stalls.mjs" "$root/online/selfhost/settle.mjs" "$stage/online/selfhost/"
# The reshard (deploy/selfhost.md "Several cores"), run from the image with the server stopped; shards.ts is its hash.
cp "$root/tools/selfhost/reshard.ts" "$stage/tools/selfhost/"
cp "$root/online/src/shards.ts" "$stage/online/src/"
cp -R "$root/online/migrations" "$stage/online/"
commit=$(git -C "$root" rev-parse --short HEAD)
docker build -q "$@" -t "d2s-online:$commit" -t d2s-online:current "$stage"
echo "d2s-online:$commit"
