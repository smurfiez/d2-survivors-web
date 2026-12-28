#!/bin/sh
# The online server's image built on the box from this checkout (deploy/selfhost.md), at the lowest CPU weight beside
# the replays and the live server: the bundle made fresh here (node online/build.ts), the files the box needs staged and
# sent over ssh into /root/d2s-online (the unit, Caddy's site and the backup's script ride along: switch-live.sh installs
# them from there, and the backup timer runs backup.sh from there), npm's install and docker build run there. Tags
# d2s-online:<commit> alone and prints that tag on its last line: the caller moves :current (switch-live.sh step 3 at
# once; update-live.sh only once online is held and the server stopped). The repository's old images go once it's built
# (deploy/selfhost/prune-images.sh: :current, :rollback and the 3 newest kept).
#   sh tools/selfhost/box-image.sh <stage folder>
# Needs D2_DEPLOY_KEY and the server's box in the environment (.env.deploy, read by the caller with `set -a`): D2_SERVER_HOST,
# else D2_REPLAY_HOST, the box both ran on till the AX42 (docs/runbooks/set-up-a-server.md). The AX42's image before the move:
#   D2_SERVER_HOST=root@<the AX42> sh tools/selfhost/box-image.sh <stage folder>
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
stage=${1:?usage: sh tools/selfhost/box-image.sh <stage folder>}
D2_SERVER_HOST=${D2_SERVER_HOST:-${D2_REPLAY_HOST:-}}
: "${D2_DEPLOY_KEY:?D2_DEPLOY_KEY from .env.deploy}" "${D2_SERVER_HOST:?D2_SERVER_HOST (or D2_REPLAY_HOST) from .env.deploy}"
box() { ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes -o ConnectTimeout=15 "$D2_SERVER_HOST" "$@"; }

rm -rf "$stage"; mkdir -p "$stage/online/dist" "$stage/online/selfhost" "$stage/online/src" "$stage/tools/selfhost"
node "$ROOT/online/build.ts" >/dev/null
cp "$ROOT/deploy/selfhost/package.json" "$ROOT/deploy/selfhost/backup.sh" "$ROOT/deploy/selfhost/d2s-online.service" \
   "$ROOT/deploy/selfhost/d2s-online-backup.service" "$ROOT/deploy/selfhost/d2s-online-backup.timer" "$ROOT/deploy/selfhost/Caddyfile.online" "$stage/"
cp "$ROOT/online/dist/worker.js" "$stage/online/dist/"; cp "$ROOT/online/selfhost.wrangler.toml" "$stage/online/"
cp "$ROOT/online/selfhost/serve.mjs" "$ROOT/online/selfhost/stalls.mjs" "$ROOT/online/selfhost/settle.mjs" "$stage/online/selfhost/"; cp -R "$ROOT/online/migrations" "$stage/online/"
cp "$ROOT/tools/selfhost/r2.mjs" "$ROOT/tools/selfhost/r2cf.ts" "$ROOT/tools/selfhost/d1.ts" "$ROOT/tools/selfhost/s3check.ts" "$ROOT/tools/selfhost/reshard.ts" "$stage/tools/selfhost/"
cp "$ROOT/online/src/s3Bucket.ts" "$ROOT/online/src/shards.ts" "$stage/online/src/"
git -C "$ROOT" rev-parse --short HEAD > "$stage/COMMIT"
# macOS's tar would add its own metadata files; GNU tar has no such option and no such files.
[ "$(uname)" = Darwin ] && plain=--no-mac-metadata || plain=
COPYFILE_DISABLE=1 tar $plain -c -C "$stage" . | box 'rm -rf /root/d2s-online && mkdir -p /root/d2s-online && tar -x -C /root/d2s-online 2>/dev/null && echo "  staged on the box: $(cat /root/d2s-online/COMMIT)"'
box 'set -e; cd /root/d2s-online
  docker run --rm --cpu-shares 64 --memory 2g -v /root/d2s-online:/w -w /w -e npm_config_cache=/tmp/npm node:24-bookworm-slim sh -c "npm install --omit=dev --no-audit --no-fund >/dev/null && chown -R 1000:1000 node_modules"
  printf "%s\n" "FROM node:24-bookworm-slim" "RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*" "ENV NODE_ENV=production WRANGLER_SEND_METRICS=false HOME=/tmp CI=1" "WORKDIR /app" "COPY package.json ./" "COPY node_modules ./node_modules" "COPY online ./online" "COPY tools ./tools" "USER node" "ENTRYPOINT [\"node\", \"online/selfhost/serve.mjs\", \"--host\", \"127.0.0.1\", \"--port\", \"8799\", \"--state\", \"/data\", \"--env-file\", \"/run/d2s-online.env\"]" > Dockerfile.box
  c=$(cat COMMIT); nice -n 19 docker build -q -f Dockerfile.box -t d2s-online:$c . >/dev/null
  docker images d2s-online --format "  {{.Repository}}:{{.Tag}} {{.Size}}" | head -3
  command -v sqlite3 >/dev/null || { echo "  installing sqlite3 (apt, missing on the box)"; DEBIAN_FRONTEND=noninteractive apt-get install -y -qq sqlite3 >/dev/null; }'
# The old images removed (HOR-9281, deploy/selfhost/prune-images.sh): :current, :rollback, the 3 newest (this one first) kept.
box 'sh -s d2s-online 3' < "$ROOT/deploy/selfhost/prune-images.sh" || echo "  the old images weren't pruned (the next build tries again)"
echo "d2s-online:$(cat "$stage/COMMIT")"
