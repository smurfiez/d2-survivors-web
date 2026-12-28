#!/bin/sh
# The beta's online server on the server's box beside live, the AX42 since 2 Dec (HOR-8709, deploy/beta-app.md "The beta server on the box"; the
# owner's word of 27 Nov: "Yes, CCX33"), from a person's terminal, step by step. The beta server is staging's code and
# keys (ENVIRONMENT=staging, BETA_COPY=on) at the lowest CPU weight Docker gives, with its own everything, never live's:
#   the image      d2s-online-beta:<commit> and :current, staged in /root/d2s-online-beta (live's is /root/d2s-online)
#   the state      /var/lib/d2s-online-beta (live's /var/lib/d2s-online), a fresh one: beta accounts start empty and
#                  COPY MY LIVE SAVE is the way in (the owner's call: staging's old state can be moved instead, below)
#   the env file   /etc/d2s-online-beta.env (live's /etc/d2s-online.env): staging's keys, staging's R2 buckets
#   the port       127.0.0.1:8810 (live's 8799-8804, live's replays 8791, the candidate's 8792)
#   the replays    d2s-replay-beta on 127.0.0.1:8793, its own key (live's d2s-replay on 8791 is never sent a beta job)
#   the name       api-staging.d2survivors.example, its own Origin CA certificate (live's is api.d2survivors.example's)
# Live is checked before and after every step (its /health through Cloudflare, the replay service's, the box's load):
# a step that finds it worse stops. Nothing here touches live's units, state, env file, image or Caddy site.
#
#   sh tools/selfhost/box-beta.sh install   staged, the image built (lowest priority), env files, state, units: NOT started
#   sh tools/selfhost/box-beta.sh start     D1's migrations, both units started, its /health and the smoke through a tunnel
#   sh tools/selfhost/box-beta.sh update    a new image from this checkout (batch/next at the beta's commit), restarted;
#                                           the image before kept as :rollback, put back where the new one doesn't answer
#   sh tools/selfhost/box-beta.sh status    its units, its /health, its CPU and memory beside live's
#   sh tools/selfhost/box-beta.sh stop      both units stopped and disabled (staging's Worker on Cloudflare is the way back)
#   sh tools/selfhost/box-beta.sh image     the image alone, built from this checkout and tagged d2s-online-beta:<commit>,
#                                           its tag the last line; nothing restarted (update-live.sh --env staging's step 2)
# The switch of api-staging.d2survivors.example from Cloudflare's Worker to the box is by hand (deploy/beta-app.md).
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
CMD=${1:-}
case "$CMD" in install | start | update | status | stop | image) ;; *) echo "usage: sh tools/selfhost/box-beta.sh install | start | update | status | stop | image" >&2; exit 2 ;; esac
# A person's terminal, on the owner's word: never an agent's command. Or the owner's written word (D2S_OWNER_WORD, the
# owner 16 Dec: deploy/live-release.md), as update-live.sh --env staging passes it on in a release's modes gate.
OWNER_WORD="${D2S_OWNER_WORD:-}"
if [ ! -t 0 ] && [ ${#OWNER_WORD} -lt 20 ]; then
  echo "tools/selfhost/box-beta.sh runs only from a person's terminal, on the owner's word (deploy/beta-app.md)." >&2
  exit 1
fi
ENV_FILE="$ROOT/.env.deploy"
[ -f "$ENV_FILE" ] || ENV_FILE="$(dirname "$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)")/.env.deploy"
[ -f "$ENV_FILE" ] || { echo "No .env.deploy (deploy/online.md)." >&2; exit 1; }
set -a; . "$ENV_FILE"; set +a
# The online server's box (docs/runbooks/set-up-a-server.md): D2_SERVER_HOST, else D2_REPLAY_HOST, the box both ran on till the AX42.
D2_SERVER_HOST=${D2_SERVER_HOST:-${D2_REPLAY_HOST:-}}; export D2_SERVER_HOST
: "${D2_DEPLOY_KEY:?.env.deploy needs D2_DEPLOY_KEY}" "${D2_SERVER_HOST:?.env.deploy needs D2_SERVER_HOST (or D2_REPLAY_HOST)}"
export CI=1 WRANGLER_SEND_METRICS=false GIT_PAGER=cat PAGER=cat

STAGE_DIR=/root/d2s-online-beta
STATE=/var/lib/d2s-online-beta
ENV_BOX=/etc/d2s-online-beta.env
REPLAY_ENV=/etc/d2s-replay-beta.env
PORT=8810
IMAGE=d2s-online-beta
WORK=${WORK:-/tmp/d2s/d2s-box-beta}
mkdir -p "$WORK"

box() { ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes -o ConnectTimeout=15 "$D2_SERVER_HOST" "$@"; }
step() { echo; echo "== $1 ($(date +%H:%M:%S))"; }
# Live as players meet it, and the box's load: printed, and a stop where live isn't ok.
live() {
  l=$(curl -s -m 10 https://api.d2survivors.example/health || echo '{}')
  r=$(curl -s -m 10 https://replay.d2survivors.example/health || echo '{}')
  echo "  live: $(echo "$l" | tr -d '\n' | cut -c1-80) | replays: $(echo "$r" | tr -d '\n' | cut -c1-80) | box $(box uptime | sed 's/.*load/load/')"
  echo "$l" | grep -q '"ok": *true' || { echo "STOP: live's /health isn't ok: look before going on." >&2; exit 1; }
  echo "$l" | grep -q '"environment": *"live"' || { echo "STOP: api.d2survivors.example doesn't answer as live." >&2; exit 1; }
}
TUNNEL=""
tunnel() {
  lsof -i ":$PORT" -sTCP:LISTEN >/dev/null 2>&1 && return 0
  ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes -o ExitOnForwardFailure=yes -N -L "$PORT:127.0.0.1:$PORT" "$D2_SERVER_HOST" & TUNNEL="$TUNNEL $!"
  for i in $(seq 1 45); do curl -s -m 2 "127.0.0.1:$PORT/health" >/dev/null && return 0; sleep 2; done
  echo "no answer through the tunnel on $PORT" >&2; return 1
}
trap 'for p in $TUNNEL; do kill $p 2>/dev/null || true; done' EXIT
# The beta's own /health through the tunnel: staging's, BETA_COPY's guard answering (401 to no session, never 404).
beta_up() {
  tunnel || return 1
  h=$(curl -s -m 5 "127.0.0.1:$PORT/health")
  echo "  beta: $h"
  echo "$h" | grep -q '"environment": *"staging"' || { echo "STOP: the beta server doesn't answer as staging." >&2; return 1; }
  c=$(curl -s -o /dev/null -w '%{http_code}' -m 5 -X POST -H 'x-d2s-build: dev' -H 'content-type: application/json' --data '{"save":{"version":1}}' "127.0.0.1:$PORT/v1/save/softcore/beta-copy")
  echo "  COPY MY LIVE SAVE's call without a session: $c (401: it's there, 404: BETA_COPY is off)"
  [ "$c" = 401 ] || { echo "STOP: the beta server doesn't take COPY MY LIVE SAVE." >&2; return 1; }
}
# Inside the beta's image, at the lowest weight, its state mounted (wrangler and Miniflare as its server has them).
inimage() { box "docker run --rm --cpu-shares 2 --memory 2g -v $STATE:/data -v $ENV_BOX:/run/d2s-online.env:ro --entrypoint $1 $IMAGE:current $2"; }
# The image built on the box from this checkout: its files staged in its own folder, npm's install and docker build at
# the lowest priority. Tags $IMAGE:<commit> alone and prints it; the caller moves :current. The old images go once it's
# built (deploy/selfhost/prune-images.sh).
image() {
  stage="$WORK/stage"; rm -rf "$stage"; mkdir -p "$stage/online/dist" "$stage/online/selfhost" "$stage/online/src" "$stage/tools/selfhost"
  node "$ROOT/online/build.ts" >/dev/null
  cp "$ROOT/deploy/selfhost/package.json" "$ROOT/deploy/selfhost/d2s-online-beta.service" "$ROOT/deploy/selfhost/Caddyfile.beta" "$ROOT/deploy/d2s-replay-beta.service" "$stage/"
  cp "$ROOT/online/dist/worker.js" "$stage/online/dist/"; cp "$ROOT/online/selfhost.wrangler.toml" "$stage/online/"
  cp "$ROOT/online/selfhost/serve.mjs" "$ROOT/online/selfhost/stalls.mjs" "$ROOT/online/selfhost/settle.mjs" "$stage/online/selfhost/"; cp -R "$ROOT/online/migrations" "$stage/online/"
  cp "$ROOT/tools/selfhost/r2.mjs" "$ROOT/tools/selfhost/s3check.ts" "$stage/tools/selfhost/"
  cp "$ROOT/online/src/s3Bucket.ts" "$ROOT/online/src/shards.ts" "$stage/online/src/"
  git -C "$ROOT" rev-parse --short HEAD > "$stage/COMMIT"
  # macOS's tar would add its own metadata files; GNU tar has no such option and no such files.
  [ "$(uname)" = Darwin ] && plain=--no-mac-metadata || plain=
  COPYFILE_DISABLE=1 tar $plain -c -C "$stage" . | box "rm -rf $STAGE_DIR && mkdir -p $STAGE_DIR && tar -x -C $STAGE_DIR 2>/dev/null && echo \"  staged on the box: \$(cat $STAGE_DIR/COMMIT)\"" >&2
  box "set -e; cd $STAGE_DIR
    docker run --rm --cpu-shares 2 --memory 2g -v $STAGE_DIR:/w -w /w -e npm_config_cache=/tmp/npm node:24-bookworm-slim sh -c 'npm install --omit=dev --no-audit --no-fund >/dev/null && chown -R 1000:1000 node_modules'
    printf '%s\n' 'FROM node:24-bookworm-slim' 'RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*' 'ENV NODE_ENV=production WRANGLER_SEND_METRICS=false HOME=/tmp CI=1' 'WORKDIR /app' 'COPY package.json ./' 'COPY node_modules ./node_modules' 'COPY online ./online' 'COPY tools ./tools' 'USER node' > Dockerfile.beta
    nice -n 19 docker build -q -f Dockerfile.beta -t $IMAGE:\$(cat COMMIT) . >/dev/null" >&2
  # The old images removed (HOR-9281, deploy/selfhost/prune-images.sh): :current, :rollback, the 3 newest kept.
  box "sh -s $IMAGE 3" < "$ROOT/deploy/selfhost/prune-images.sh" >&2 || echo "  the old images weren't pruned (the next build tries again)" >&2
  echo "$IMAGE:$(cat "$stage/COMMIT")"
}

if [ "$CMD" = install ]; then
  : "${ONLINE_STAGING_SESSION_KEY:?.env.deploy needs ONLINE_STAGING_SESSION_KEY}" "${ONLINE_STAGING_ADDRESS_KEY:?}" "${ONLINE_STAGING_ADMIN_KEY:?}" "${ONLINE_STAGING_SMOKE_KEY:?}"
  : "${CLOUDFLARE_API_TOKEN:?}" "${CLOUDFLARE_ACCOUNT_ID:?}" "${R2_S3_ACCESS_KEY_ID:?.env.deploy needs the R2 S3 key (deploy/selfhost.md)}" "${R2_S3_SECRET_ACCESS_KEY:?}"
  step "1. live before"; live
  step "2. the beta's image from $(git -C "$ROOT" rev-parse --short HEAD), built on the box at the lowest priority"
  [ -z "$(git -C "$ROOT" status --porcelain --untracked-files=no)" ] || { echo "STOP: commit first: the image names a commit." >&2; exit 1; }
  tag=$(image); box "docker tag $tag $IMAGE:current && docker images $IMAGE --format '  {{.Repository}}:{{.Tag}} {{.Size}}' | head -3"
  live
  step "3. the env files (staging's keys, its R2 buckets, BETA_COPY on), the state folder, the units: not started"
  site=$(awk '/^\[env.staging.vars\]/{s=1;next} /^\[/{s=0} s && /^TURNSTILE_SITE_KEY/{gsub(/"/,"",$3); print $3; exit}' "$ROOT/online/wrangler.toml")
  turnstile=$(curl -s -m 20 -H "authorization: Bearer $CLOUDFLARE_API_TOKEN" "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/challenges/widgets/$site" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).result.secret||"")}catch{}})')
  [ -n "$turnstile" ] || { echo "STOP: Cloudflare gave no secret for staging's Turnstile widget $site." >&2; exit 1; }
  # The beta replay service's key: the one on the box where there is one (a rerun keeps it), else a new one.
  key=$(box "sed -n 's/^REPLAY_KEY=//p' $REPLAY_ENV 2>/dev/null" || true)
  [ -n "$key" ] || key=$(node -e 'console.log(require("node:crypto").randomBytes(32).toString("base64url"))')
  { printf 'ENVIRONMENT=staging\nBETA_COPY=on\nALLOWED_ORIGINS=https://d2survivors.example\nMIN_BUILD=\nALLOW_DEV_BUILD=1\nSMOKE_ADDRESS=smoke@d2survivors.example\nINVITES=off\nPLAYERS_MOST=5000\nALERT_TO=log\n'
    printf 'HOLD_BATCHES=0\nSWEEP_CHECKING=off\nREPLAY_PLACE=url\nREPLAY_URL=http://127.0.0.1:8793\nREPLAY_KEY=%s\n' "$key"
    printf 'TURNSTILE_SITE_KEY=%s\nTURNSTILE_SECRET=%s\n' "$site" "$turnstile"
    printf 'SESSION_KEY=%s\nADDRESS_KEY=%s\nADMIN_KEY=%s\nSMOKE_KEY=%s\n' "$ONLINE_STAGING_SESSION_KEY" "$ONLINE_STAGING_ADDRESS_KEY" "$ONLINE_STAGING_ADMIN_KEY" "$ONLINE_STAGING_SMOKE_KEY"
    printf 'R2_S3_ACCOUNT=%s\nR2_S3_KEY_ID=%s\nR2_S3_SECRET=%s\nR2_RUNS_BUCKET=d2s-online-runs-staging\nR2_TABLES_BUCKET=d2s-online-tables-staging\n' "$CLOUDFLARE_ACCOUNT_ID" "$R2_S3_ACCESS_KEY_ID" "$R2_S3_SECRET_ACCESS_KEY"
    printf 'GOOGLE_CLIENT_ID=%s\nGOOGLE_CLIENT_SECRET=%s\nDISCORD_CLIENT_ID=%s\nDISCORD_CLIENT_SECRET=%s\nRESEND_API_KEY=%s\n' "${GOOGLE_CLIENT_ID:-}" "${GOOGLE_CLIENT_SECRET:-}" "${DISCORD_CLIENT_ID:-}" "${DISCORD_CLIENT_SECRET:-}" "${RESEND_API_KEY:-}"
  } | box "umask 077 && cat > $ENV_BOX && chown 1000:1000 $ENV_BOX && chmod 600 $ENV_BOX && echo \"  $ENV_BOX: \$(wc -l < $ENV_BOX) lines, \$(stat -c %a $ENV_BOX)\""
  printf 'REPLAY_KEY=%s\n' "$key" | box "umask 077 && cat > $REPLAY_ENV && chmod 600 $REPLAY_ENV && echo \"  $REPLAY_ENV: \$(stat -c %a $REPLAY_ENV)\""
  box "set -e; mkdir -p $STATE && chown 1000:1000 $STATE
    cp $STAGE_DIR/d2s-online-beta.service $STAGE_DIR/d2s-replay-beta.service /etc/systemd/system/
    cp $STAGE_DIR/Caddyfile.beta /etc/caddy/d2s-online-beta.caddy
    systemctl daemon-reload
    docker image inspect d2s-replay:current >/dev/null && echo '  the replay image d2s-replay:current is there (the one live uses, shared read-only)'
    grep -E 'cpu-shares|memory|volume|port' /etc/systemd/system/d2s-online-beta.service /etc/systemd/system/d2s-replay-beta.service | sed 's/^/  /'
    echo '  installed, not started; /etc/caddy/d2s-online-beta.caddy is not imported yet (the switch, by hand)'"
  live
fi

if [ "$CMD" = start ]; then
  step "1. live before"; live
  step "2. D1's migrations on the beta's state, then its replays and its server started"
  inimage npx "wrangler d1 migrations apply DB --local -c online/selfhost.wrangler.toml --persist-to /data" | tail -2
  box "chown -R 1000:1000 $STATE && systemctl enable --now d2s-replay-beta d2s-online-beta && sleep 5 && systemctl is-active d2s-replay-beta d2s-online-beta"
  live
  step "3. its /health and COPY MY LIVE SAVE's call through a tunnel"
  beta_up
  step "4. the smoke against it (staging's smoke key)"
  (cd "$ROOT/online" && node smoke.ts --base "http://127.0.0.1:$PORT" > "$WORK/smoke.log" 2>&1) || true
  echo "  smoke: $(grep -c '✓' "$WORK/smoke.log") passed, $(grep -c '✗' "$WORK/smoke.log") failed ($WORK/smoke.log)"
  grep '✗' "$WORK/smoke.log" | cut -c1-150 | sed 's/^/  /' || true
  live
fi

if [ "$CMD" = update ]; then
  step "1. live before"; live
  [ -z "$(git -C "$ROOT" status --porcelain --untracked-files=no)" ] || { echo "STOP: commit first: the image names a commit." >&2; exit 1; }
  step "2. the new image, built on the box at the lowest priority; the running one kept as :rollback"
  tag=$(image)
  box "docker tag $IMAGE:current $IMAGE:rollback"
  live
  step "3. stopped, the new image :current, D1's migrations, started"
  box "systemctl stop d2s-online-beta && docker tag $tag $IMAGE:current"
  inimage npx "wrangler d1 migrations apply DB --local -c online/selfhost.wrangler.toml --persist-to /data" | tail -2
  box "chown -R 1000:1000 $STATE && systemctl start d2s-online-beta"
  if ! beta_up; then
    echo "  the new image doesn't answer: the one before put back" >&2
    box "systemctl stop d2s-online-beta && docker tag $IMAGE:rollback $IMAGE:current && systemctl start d2s-online-beta"
    beta_up || echo "STOP: the image before doesn't answer either: look at journalctl -u d2s-online-beta on the box." >&2
    exit 1
  fi
  live
fi

if [ "$CMD" = image ]; then
  [ -z "$(git -C "$ROOT" status --porcelain --untracked-files=no)" ] || { echo "STOP: commit first: the image names a commit." >&2; exit 1; }
  image
fi

if [ "$CMD" = status ]; then
  live
  box "systemctl is-active d2s-online-beta d2s-replay-beta; docker stats --no-stream --format '  {{.Name}} {{.CPUPerc}} {{.MemUsage}}' d2s-online-beta d2s-replay-beta d2s-online d2s-replay 2>/dev/null; curl -s -m 5 127.0.0.1:$PORT/health; echo; curl -s -m 5 127.0.0.1:8793/health; echo"
fi

if [ "$CMD" = stop ]; then
  box "systemctl disable --now d2s-online-beta d2s-replay-beta; systemctl is-active d2s-online-beta d2s-replay-beta || true"
  live
fi
