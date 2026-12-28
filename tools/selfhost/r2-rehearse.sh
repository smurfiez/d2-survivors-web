#!/bin/sh
# The buckets over R2's S3 API rehearsed on the Mac against STAGING's buckets (HOR-8536, deploy/selfhost.md "The buckets
# stay on R2"), before the box: the key on both buckets and each call's time (a probe put, read and deleted in staging's
# runs bucket), then the server under Miniflare with RUNS and TABLES over S3 (a fresh local D1, staging's vars and keys),
# the smoke against it, and 100 players for 2 minutes against it beside the same with Miniflare's local buckets: the run
# end's latency with and without R2's S3 in it. Light: the heavy lock for the load only.
#   sh tools/selfhost/r2-rehearse.sh            R2_S3_ACCESS_KEY_ID / R2_S3_SECRET_ACCESS_KEY in .env.deploy
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
WORK=${WORK:-/tmp/d2s/d2s-r2-rehearsal}
case "$WORK" in */d2s-r2-rehearsal) ;; *) echo "WORK must end in /d2s-r2-rehearsal: this script empties it" >&2; exit 1 ;; esac
rm -rf "$WORK"; mkdir -p "$WORK"
MAIN=$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)/..
set -a; . "$MAIN/.env.deploy"; set +a
export CI=1 WRANGLER_SEND_METRICS=false GIT_PAGER=cat ONLINE_STAGING_SMOKE_KEY ONLINE_STAGING_ADMIN_KEY
[ -n "${R2_S3_ACCESS_KEY_ID:-}" ] || { echo "no R2_S3_ACCESS_KEY_ID in .env.deploy" >&2; exit 1; }
cd "$ROOT/online"
echo "== 1. the key on staging's buckets, from the Mac"
node ../tools/selfhost/s3check.ts d2s-online-runs-staging --write
node ../tools/selfhost/s3check.ts d2s-online-tables-staging
node build.ts >/dev/null
pids=""
trap 'for p in $pids; do kill $p 2>/dev/null || true; done' EXIT
serve() { # port state s3|local
  npx wrangler d1 migrations apply DB --local -c selfhost.wrangler.toml --persist-to "$2" >/dev/null 2>&1
  { printf 'ENVIRONMENT=staging\nALLOWED_ORIGINS=https://d2survivors.example\nALLOW_DEV_BUILD=1\nSMOKE_ADDRESS=smoke@d2survivors.example\nTURNSTILE_SITE_KEY=1x00000000000000000000AA\nTURNSTILE_SECRET=1x0000000000000000000000000000000AA\nREPLAY_PLACE=off\n'
    printf 'SESSION_KEY=%s\nADDRESS_KEY=%s\nSMOKE_KEY=%s\nADMIN_KEY=%s\n' "$ONLINE_STAGING_SESSION_KEY" "$ONLINE_STAGING_ADDRESS_KEY" "$ONLINE_STAGING_SMOKE_KEY" "$ONLINE_STAGING_ADMIN_KEY"
    [ "$3" = s3 ] && printf 'R2_S3_ACCOUNT=%s\nR2_S3_KEY_ID=%s\nR2_S3_SECRET=%s\nR2_RUNS_BUCKET=d2s-online-runs-staging\nR2_TABLES_BUCKET=d2s-online-tables-staging\n' "$CLOUDFLARE_ACCOUNT_ID" "$R2_S3_ACCESS_KEY_ID" "$R2_S3_SECRET_ACCESS_KEY"
  } > "$2.env"; chmod 600 "$2.env"
  if [ "$3" = local ]; then mkdir -p "$WORK/t"; cp "$MAIN/public/d2/itemstats.json" "$MAIN/public/d2/hirelings.json" "$WORK/t/"; node ../tools/selfhost/r2.mjs import --state "$2" --binding TABLES --from "$WORK/t" >/dev/null; fi
  node selfhost/serve.mjs --port "$1" --state "$2" --env-file "$2.env" --no-crons > "$2.log" 2>&1 & pids="$pids $!"
  for i in $(seq 1 60); do curl -s "127.0.0.1:$1/health" >/dev/null && return 0; sleep 1; done; echo "server $1 never answered" >&2; exit 1
}
serve 8789 "$WORK/s3" s3
serve 8788 "$WORK/local" local
echo "== 2. the smoke against the server on R2's S3"
node smoke.ts --base http://127.0.0.1:8789 > "$WORK/smoke.log" 2>&1 || true
echo "  smoke: $(grep -c '✓' "$WORK/smoke.log") passed, $(grep -c '✗' "$WORK/smoke.log") failed"; grep '✗' "$WORK/smoke.log" | cut -c1-150 | sed 's/^/  /' || true
grep -i -E 'R2 \(S3\)|error' "$WORK/s3.log" | head -5 | sed 's/^/  server: /' || true
echo "== 3. 100 players for 2 minutes on each, the run end's latency with and without R2's S3"
sh ../tools/heavy-lock.sh acquire r2-rehearse
for p in 8789 8788; do
  node ../tools/online-load.ts prepare --accounts 100 --concurrency 20 --base "http://127.0.0.1:$p" --state "$WORK/acc-$p.json" --out "$WORK" >/dev/null
  node ../tools/online-load.ts step --players 100 --ramp 20 --hold 100 --base "http://127.0.0.1:$p" --state "$WORK/acc-$p.json" --out "$WORK" > "$WORK/load-$p.log" 2>&1 || true
  echo "  $([ $p = 8789 ] && echo 'R2 by S3   ' || echo 'local R2   '): $(grep -E '^run/(batch-end|start)|^save/load' "$WORK/load-$p.log" | tr -s ' ' | tr '\n' '|')"
done
sh ../tools/heavy-lock.sh release r2-rehearse
echo "== done: the load accounts' run logs are in staging's runs bucket under runs/<their accounts>/ (the load's own; its cleanup deletes them)"
