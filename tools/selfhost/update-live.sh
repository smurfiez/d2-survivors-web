#!/bin/sh
# Live's online server updated on our own box (deploy/selfhost.md, "Deploys after the switch"), from a person's
# terminal, on the owner's word: never `wrangler deploy --env live` or deploy/online.sh live since the switch (they
# would take api.d2survivors.example back to Cloudflare's Worker). The hand restarts of 25 Nov, as one script:
#   1. checks: this checkout committed, the box's unit read (its --shards), the running image tagged d2s-online:rollback
#   2. the image built on the box from this checkout (tools/selfhost/box-image.sh, the lowest CPU weight; players play on)
#   3. players warned (--in minutes, 2) that online goes for --for minutes (5), the wait, online held
#   4. the server stopped; with --reshard N the objects resharded (tools/selfhost/reshard.ts), the unit's --shards and
#      Caddy's upstreams rewritten; the new image tagged :current; D1's migrations applied; the server started
#   5. every shard's port answers /health on the box, then live's /health through Cloudflare as live
#   5d. with --board-reset-above N, the Terror boards started over past tier N (online/maintenance.ts board-reset: its dry
#      run's counts, then applied), still held: every run begun after it is the new build's (online/src/boardReset.ts).
#      One that fails leaves online HELD and says what to run; the new server stays.
#   6. online open (the Discord line printed by maintenance.ts); with --keep-held, left held for the steps after the
#      server (docs/runbooks/set-up-a-server.md's one window: the apps' upload before the open), the commands to open or go back said
# Run while online is held for an update already (the window's move, held by maintenance.ts warn and hold), step 3 warns
# no one again and waits for nothing (maintenance.ts: "shut already by an update ... it's this one's"); its notice says
# online back --for minutes from now, and the Discord message it prints is posted only where that's later than said.
# A failure in 4-5 rolls back on its own, online still held: the server stopped, the shards and Caddy as they were, the
# image before (:rollback) as :current, started and checked the same way; then online opens with the rolled-back line.
# A rollback that doesn't answer leaves online HELD and says what to run. Held batches are on disk (durable), so a
# restart loses no run; every object reloads, a minute or two of slowness.
#
# The short hold (HOR-9080: the owner, 4 Dec, "the online downtime needs to be much much shorter"): only swaps inside it.
#   --min-build <build|none>  the box's env file's MIN_BUILD set in the same restart as the image (4: written with the
#                     server stopped, read as it starts), so apps older than it are told to update from the open. Its way
#                     back is the rollback's: the env file before put back with the image before. Refused above the
#                     installers that will be live: every app would be refused with nothing to update to
#   --installers <build>  the release's installers, staged before the hold (deploy/downloads.sh --stage, checked at 1),
#                     renamed in after the server answers and before the open (5i: deploy/downloads.sh --swap: the dist
#                     swap, the tag, the purge, the feeds checked), so a new server never plays old apps for longer than
#                     the hold (docs/release.md rule 1). This checkout must be the build's commit. A swap that fails
#                     with nothing renamed (or renamed with its call failing) rolls back on its own: the installers before
#                     (release-remote.sh rollback, one rename), then the server and env file before, then open. One that
#                     renamed and whose check after found a problem leaves online HELD with both ways said
#   --env staging     the same update on the beta's staging server on the box (d2s-online-beta, tools/selfhost/box-beta.sh's
#                     names), for the morning's rehearsal: staging's players warned and held, never live's anything
#   --rehearsal-site <.../d2survivors.example>  with --env staging and --installers: the scratch site downloads.sh --stage
#                     --rehearsal-site staged, never live's /download/
#   --rehearsal-from <checkout>  with --rehearsal-site: the installers of another checkout (a release's worktree, its
#                     release/ and build tag), staged by downloads.sh --stage --rehearsal-from, so the split is rehearsed
#                     from a branch before it's merged
#   --rehearse-rollback  with --env staging and --installers: the swap played, then failed on purpose, so the rollback
#                     on its own (the installers, the server and its env file before, then open) is played too
#
# Never a build missing what went live (HOR-9400: on 13 Dec main's 4ce7e9767 replaced batch/next's 2b17cea51 and took
# HOR-9367 off live unnoticed). Live's box keeps a ledger (/root/d2s-online.went-live, one commit a line, appended after
# each update that leaves the new server up; seeded with LIVE_SEED where the box has none yet). At 1, the running image's
# commit tag (d2s-online:<commit>, box-image.sh's) and every commit in the ledger must be in this checkout and ancestors of
# its HEAD, else nothing changes. The running image is read again just before the hold and after it: another update in
# between stops this one with nothing changed.
#   --replaces <commit>  a commit that went live and is left out on purpose (a revert done another way), on the owner's
#                     word: printed, and written in the ledger as dropped, so later updates don't ask for it again.
#                     Repeat it for more than one
#
#   sh tools/selfhost/update-live.sh [--in <min>] [--for <min>] [--reshard <N>] [--board-reset-above <N>] [--keep-held]
#                                    [--min-build <build|none>] [--installers <build>] [--replaces <commit>]... [--env staging [--rehearsal-site <dir> [--rehearsal-from <checkout>]] [--rehearse-rollback]]
set -u
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
IN_MIN=2; FOR_MIN=5; RESHARD=""; RESET_ABOVE=""; KEEP_HELD=""; MIN_BUILD_TO=""; INSTALLERS=""; ENV_NAME=live; REHEARSAL_SITE=""; REHEARSAL_FROM=""; FAIL_SWAP=""; REPLACES=""
USAGE="usage: sh tools/selfhost/update-live.sh [--in <min>] [--for <min>] [--reshard <N>] [--board-reset-above <N>] [--keep-held] [--min-build <build|none>] [--installers <build>] [--replaces <commit>]... [--env staging [--rehearsal-site <dir> [--rehearsal-from <checkout>]] [--rehearse-rollback]]"
is_build() { printf '%s' "$1" | grep -Eq '^[0-9]{8}\.[0-9]+$'; }
while [ $# -gt 0 ]; do case "$1" in
  --keep-held) KEEP_HELD=1; shift ;;
  --rehearse-rollback) FAIL_SWAP=1; shift ;;
  --in | --for | --reshard | --board-reset-above)
    case "${2:-}" in '' | *[!0-9]*) echo "$1 takes a whole number" >&2; exit 2 ;; esac
    case "$1" in --in) IN_MIN=$2 ;; --for) FOR_MIN=$2 ;; --reshard) RESHARD=$2 ;; *) RESET_ABOVE=$2 ;; esac; shift 2 ;;
  --min-build) { [ "${2:-}" = none ] || is_build "${2:-}"; } || { echo "--min-build takes a build (20261205.1) or none" >&2; exit 2; }; MIN_BUILD_TO=$2; shift 2 ;;
  --installers) is_build "${2:-}" || { echo "--installers takes the build staged (20261205.1)" >&2; exit 2; }; INSTALLERS=$2; shift 2 ;;
  --replaces) printf '%s' "${2:-}" | grep -Eq '^[0-9a-f]{7,40}$' || { echo "--replaces takes a commit (its hash)" >&2; exit 2; }; REPLACES="$REPLACES $2"; shift 2 ;;
  --env) case "${2:-}" in live | staging) ENV_NAME=$2 ;; *) echo "--env takes live or staging" >&2; exit 2 ;; esac; shift 2 ;;
  --rehearsal-site) case "${2:-}" in /*/d2survivors.example) REHEARSAL_SITE=$2 ;; *) echo "--rehearsal-site takes the scratch site folder, /<path>/d2survivors.example" >&2; exit 2 ;; esac; shift 2 ;;
  --rehearsal-from) [ -d "${2:-}/release" ] || { echo "--rehearsal-from takes a release's checkout, its release/ built" >&2; exit 2; }; REHEARSAL_FROM=$(cd "$2" && pwd); shift 2 ;;
  *) echo "$USAGE" >&2; exit 2 ;; esac; done
[ -z "$RESHARD" ] || [ "$RESHARD" -ge 1 ] || { echo "--reshard takes 1 or more" >&2; exit 2; }
[ -z "$RESET_ABOVE" ] || [ "$RESET_ABOVE" -ge 1 ] || { echo "--board-reset-above takes the last tier kept, 1 or more" >&2; exit 2; }
# Held at the end, the way back is by hand (said then): one image swap, never a reshard undone.
[ -z "$KEEP_HELD" ] || [ -z "$RESHARD" ] || { echo "--keep-held and --reshard: reshard in an update of its own" >&2; exit 2; }
# A reshard's way back isn't one swap: the installers and MIN_BUILD go in an update with no reshard.
[ -z "$RESHARD" ] || { [ -z "$INSTALLERS" ] && [ -z "$MIN_BUILD_TO" ]; } || { echo "--reshard with --installers or --min-build: reshard in an update of its own" >&2; exit 2; }
# The builds compared as builds: the day, then its count.
newer() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -t. -k1,1n -k2,2n | tail -1)" = "$1" ]; }
if [ -n "$INSTALLERS" ] && [ -n "$MIN_BUILD_TO" ] && [ "$MIN_BUILD_TO" != none ] && newer "$MIN_BUILD_TO" "$INSTALLERS"; then
  echo "--min-build $MIN_BUILD_TO is above the installers it ships ($INSTALLERS): every app would be refused" >&2; exit 2
fi
if [ "$ENV_NAME" = live ] && { [ -n "$REHEARSAL_SITE" ] || [ -n "$REHEARSAL_FROM" ] || [ -n "$FAIL_SWAP" ]; }; then echo "--rehearsal-site, --rehearsal-from and --rehearse-rollback are staging's (--env staging)" >&2; exit 2; fi
[ -z "$REHEARSAL_FROM" ] || [ -n "$REHEARSAL_SITE" ] || { echo "--rehearsal-from goes with --rehearsal-site" >&2; exit 2; }
if [ "$ENV_NAME" = staging ] && [ -n "$INSTALLERS" ] && [ -z "$REHEARSAL_SITE" ]; then echo "--env staging --installers swaps a rehearsal site, never live's /download/: --rehearsal-site <dir>" >&2; exit 2; fi
[ -z "$FAIL_SWAP" ] || [ -n "$INSTALLERS" ] || { echo "--rehearse-rollback fails the installers' swap: with --installers" >&2; exit 2; }
[ "$ENV_NAME" = live ] || [ -z "$RESHARD$RESET_ABOVE" ] || { echo "--env staging: no --reshard or --board-reset-above (live's alone)" >&2; exit 2; }
[ "$ENV_NAME" = live ] || [ -z "$REPLACES" ] || { echo "--replaces is live's ledger's (staging rehearses branches, no ledger)" >&2; exit 2; }

# A person's terminal, before anything is read: never an agent's command. Or the owner's written word for this run
# (the owner, 16 Dec: "scripts no need my typing as long as my command asking you do it is there"): D2S_OWNER_WORD,
# his words quoted with where and when he gave them, in the environment of this run alone (never .env.deploy, read after).
OWNER_WORD="${D2S_OWNER_WORD:-}"
if [ ${#OWNER_WORD} -lt 20 ] && [ ! -t 0 ]; then
  echo "tools/selfhost/update-live.sh updates live's online server only from a person's terminal, on the owner's word." >&2
  exit 1
fi

ENV_FILE="$ROOT/.env.deploy"
[ -f "$ENV_FILE" ] || ENV_FILE="$(dirname "$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)")/.env.deploy"
[ -f "$ENV_FILE" ] || { echo "No .env.deploy (deploy/online.md)." >&2; exit 1; }
set -a; . "$ENV_FILE"; set +a
# The online server's box (docs/runbooks/set-up-a-server.md): D2_SERVER_HOST, else D2_REPLAY_HOST, the box both ran on till the AX42.
D2_SERVER_HOST=${D2_SERVER_HOST:-${D2_REPLAY_HOST:-}}; export D2_SERVER_HOST
: "${D2_DEPLOY_KEY:?.env.deploy needs D2_DEPLOY_KEY}" "${D2_SERVER_HOST:?.env.deploy needs D2_SERVER_HOST (or D2_REPLAY_HOST)}"
export CI=1 GIT_PAGER=cat PAGER=cat
# The server it updates: live's, or the beta's staging server beside it (--env staging, box-beta.sh's names).
if [ "$ENV_NAME" = live ]; then
  : "${ONLINE_LIVE_ADMIN_KEY:?.env.deploy needs ONLINE_LIVE_ADMIN_KEY}"
  PUBLIC=${D2S_ONLINE_BASE:-https://api.d2survivors.example}
  SVC=d2s-online; IMAGE=d2s-online; STATE=/var/lib/d2s-online; ENV_BOX=/etc/d2s-online.env; PORT0=8799
else
  : "${ONLINE_STAGING_ADMIN_KEY:?.env.deploy needs ONLINE_STAGING_ADMIN_KEY}"
  PUBLIC=${D2S_ONLINE_BASE:-https://api-staging.d2survivors.example}
  SVC=d2s-online-beta; IMAGE=d2s-online-beta; STATE=/var/lib/d2s-online-beta; ENV_BOX=/etc/d2s-online-beta.env; PORT0=8810
fi
UNIT=/etc/systemd/system/$SVC.service
# HOR-9400: live's ledger of what went live. LIVE_SEED: commits that went live before the ledger existed, for a server
# that had updates by hand first (short hashes, spaces between); empty on a new one, where the running image starts it.
LEDGER=/root/$SVC.went-live
LIVE_SEED=${LIVE_SEED:-}
CADDY=/etc/caddy/d2s-online.caddy
WORK=${WORK:-/tmp/d2s/d2s-update-live}
mkdir -p "$WORK"
HOLD="$WORK/held-$(date +%Y%m%d-%H%M%S).json"

box() { ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes -o ConnectTimeout=15 "$D2_SERVER_HOST" "$@"; }
maint() { (cd "$ROOT" && D2S_UPDATE_BY=tools/selfhost/update-live.sh node online/maintenance.ts "$ENV_NAME" "$@"); }
red() { printf '\033[1;31m%s\033[0m\n' "$*" >&2; }
step() { echo; echo "== $1 ($(date +%H:%M:%S))"; }
# The upstreams of Caddy's API site for N shards: the player shards 1..N-1 on 8800 up; one process on 8799 alone.
upstreams() { if [ "$1" -le 1 ]; then echo 127.0.0.1:8799; else i=1; u=""; while [ "$i" -lt "$1" ]; do u="$u 127.0.0.1:$((8799 + i))"; i=$((i + 1)); done; echo "${u# }"; fi; }
# The shard count a unit's text (on stdin) starts the server with: its ExecStart's --shards, its continued lines joined,
# never a comment's (HOR-8860: the box's unit says "# --shards 4: four workerd processes" above an ExecStart of
# --shards 6, and the first line naming --shards was read: the ports check took 4 of 6, a rollback after a reshard
# would have restarted with 4). None: the one process.
unit_shards() {
  awk '/^[[:space:]]*[#;]/ { next } { line = line $0 } /\\$/ { sub(/\\$/, "", line); next } { if (line ~ /^[[:space:]]*ExecStart=/) print line; line = "" }' \
    | sed -n 's/.*--shards \([0-9][0-9]*\).*/\1/p' | head -1
}
# Every shard's port answers /health on the box (90 s at most): 8799 up to 8799+N-1 (staging's one on 8810).
ports_up() {
  box "n=$1; i=0; while :; do bad=''; k=0; while [ \$k -lt \$n ]; do p=\$(($PORT0 + k)); curl -s -m 3 127.0.0.1:\$p/health | grep -q '\"ok\": *true' || bad=\"\$bad \$p\"; k=\$((k + 1)); done
    [ -z \"\$bad\" ] && { echo \"  every shard answers: $PORT0-\$(($PORT0 + n - 1))\"; exit 0; }; i=\$((i + 1)); [ \$i -ge 45 ] && { echo \"  not answering after 90 s:\$bad\" >&2; exit 1; }; sleep 2; done"
}
# The server's /health through Cloudflare as its environment (60 s at most).
public_up() {
  i=0; while [ $i -lt 20 ]; do curl -s -m 5 "$PUBLIC/health" | grep -q "\"environment\": *\"$ENV_NAME\"" && { echo "  $PUBLIC/health answers as $ENV_NAME"; return 0; }; i=$((i + 1)); sleep 3; done
  echo "  $PUBLIC/health doesn't answer as $ENV_NAME" >&2; return 1
}
# The installers' site on the deploy server: live's (.env.deploy's D2_DEPLOY_DIR's folder), or the rehearsal's scratch one.
SITE_DIR=${REHEARSAL_SITE:-$(dirname "${D2_DEPLOY_DIR:-/x/d2survivors.example/dist}")}
web() { ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes -o ConnectTimeout=15 "${D2_DEPLOY_HOST:?.env.deploy needs D2_DEPLOY_HOST}" "$@"; }
# deploy/downloads.sh's split (HOR-9080), its rehearsal site named where there is one.
downloads() { (cd "$ROOT" && bash deploy/downloads.sh "$@" ${REHEARSAL_SITE:+--rehearsal-site "$REHEARSAL_SITE"} ${REHEARSAL_FROM:+--rehearsal-from "$REHEARSAL_FROM"}); }
# The build dist serves on the deploy server (releases/<build>), or what it points at.
serving() { web "readlink '$SITE_DIR/dist'" 2>/dev/null | sed 's|^releases/||'; }
# HOR-9400: the new server stays up, so its commit went live: the ledger appended (with the seed, the first time, and
# each --replaces as dropped). One that fails is said, with the line to add by hand; the update itself stands.
went_live() {
  [ "$ENV_NAME" = live ] || return 0
  at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  lines=""
  [ -z "$LEDGER_NEW" ] || for c in $LIVE_SEED; do lines="$lines$c seed\n"; done
  for c in $ALLOWED; do lines="$lines-$c $at replaced by $COMMIT (--replaces)\n"; done
  lines="$lines$COMMIT $at"
  box "printf '%b\n' '$lines' >> $LEDGER" && echo "  $LEDGER: $COMMIT went live" \
    || red "  $LEDGER wasn't appended: add the line by hand on the box (echo '$COMMIT $at' >> $LEDGER), or the next update won't ask for it"
}
# The image running is still the one read at 1: another update in between and this one stops.
same_running() { [ "$(box "docker inspect $SVC --format '{{.Image}}'")" = "$RUNNING" ]; }
HELD=""; DONE=""
trap '[ -z "$HELD" ] || [ -n "$DONE" ] || { red "== Stopped with online HELD. Look first; once the server answers: node online/maintenance.ts $ENV_NAME release $HOLD"; }' EXIT

# ---- 1. checks --------------------------------------------------------------------------------------------------------
step "1. checks"
[ -z "$(git -C "$ROOT" status --porcelain --untracked-files=no)" ] || { red "This checkout has uncommitted changes: the image is tagged by its commit. Commit or stash first."; exit 1; }
COMMIT=$(git -C "$ROOT" rev-parse --short HEAD)
echo "  this checkout: $(git -C "$ROOT" log --oneline -1) ($(git -C "$ROOT" rev-parse --abbrev-ref HEAD))"
# Which box (D2_SERVER_HOST): the AX42 (hostname d2s-main) since 3 Dec (docs/runbooks/set-up-a-server.md).
echo "  the server's box: $D2_SERVER_HOST ($(box hostname 2>/dev/null || echo 'no answer'))"
UNIT_TEXT=$(box "cat $UNIT") || { red "The box doesn't answer over ssh, or has no $UNIT."; exit 1; }
SHARDS=$(printf '%s\n' "$UNIT_TEXT" | unit_shards)
SHARDS=${SHARDS:-1}
NEW_SHARDS=${RESHARD:-$SHARDS}
echo "  the box's unit: --shards $SHARDS$([ "$NEW_SHARDS" = "$SHARDS" ] || echo ", to be $NEW_SHARDS")"
RUNNING=$(box "docker inspect $SVC --format '{{.Image}}'") || { red "No $SVC container running on the box: nothing to update (deploy/selfhost.md, Installing it on the box)."; exit 1; }
RUN_TAGS=$(box "docker image inspect $RUNNING --format '{{join .RepoTags \" \"}}'")
if [ "$ENV_NAME" = live ]; then
  # HOR-9400: what went live is in this build. The running image's commit (its d2s-online:<commit> tag) and the ledger's.
  LEDGER_TEXT=$(box "if [ -f $LEDGER ]; then cat $LEDGER; else echo '#none'; fi") || { red "The box's $LEDGER wasn't read: nothing changed."; exit 1; }
  if [ "$LEDGER_TEXT" = '#none' ]; then LEDGER_TEXT=$(printf '%s\n' $LIVE_SEED); LEDGER_NEW=1; echo "  the box has no $LEDGER yet: what went live before it, ${LIVE_SEED:-the running image alone}"; else LEDGER_NEW=""; fi
  RUN_COMMIT=$(printf '%s\n' $RUN_TAGS | sed -n "s/^$IMAGE:\\([0-9a-f]\\{7,40\\}\\)$/\\1/p" | sort -u)
  # Two commits that built the same image (nothing the server's bundle holds between them) tag it twice: the one the
  # ledger names last is the one that went live.
  if [ "$(printf '%s\n' "$RUN_COMMIT" | grep -c .)" -gt 1 ]; then
    LAST=$(printf '%s\n' "$LEDGER_TEXT" | awk '$1 ~ /^[0-9a-f]+$/ { c = $1 } END { print c }')
    printf '%s\n' "$RUN_COMMIT" | grep -qx "$LAST" && RUN_COMMIT=$LAST
  fi
  [ "$(printf '%s\n' "$RUN_COMMIT" | grep -c .)" = 1 ] || { red "The running image ($RUN_TAGS) has $([ -z "$RUN_COMMIT" ] && echo "no" || echo "more than one") $IMAGE:<commit> tag$([ -z "$RUN_COMMIT" ] || echo ", none the ledger's last"): which commit is live isn't known. Look on the box first: nothing changed."; exit 1; }
  # Each line's first word: a commit that went live, or -<commit>, one left out on purpose since (--replaces).
  DROPPED=$(printf '%s\n' "$LEDGER_TEXT" | awk '$1 ~ /^-/ { print substr($1, 2) }')
  WENT_LIVE=$( { printf '%s\n' "$LEDGER_TEXT" | awk '$1 ~ /^[0-9a-f]+$/ { print $1 }'; echo "$RUN_COMMIT"; } | awk '!seen[$0]++')
  MISSING=""; UNKNOWN=""
  for c in $WENT_LIVE; do
    printf '%s\n' $DROPPED | grep -qx "$c" && continue
    full=$(git -C "$ROOT" rev-parse --verify -q "$c^{commit}" 2>/dev/null) || { UNKNOWN="$UNKNOWN $c"; continue; }
    git -C "$ROOT" merge-base --is-ancestor "$full" HEAD || MISSING="$MISSING $c"
  done
  [ -z "$UNKNOWN" ] || { red "Went live, and not in this checkout (or more than one commit by that name):$UNKNOWN. git fetch, then again: nothing changed."; exit 1; }
  ALLOWED=""
  for c in $MISSING; do
    if printf '%s\n' $REPLACES | grep -qx "$c"; then ALLOWED="$ALLOWED $c"; continue; fi
    red "This build ($COMMIT) is missing $c, which went live: $(git -C "$ROOT" log -1 --format='%s' "$c")"
    BAD=1
  done
  [ -z "${BAD:-}" ] || { red "Merge each into this checkout first; or, on the owner's word that one goes, --replaces <commit>. Nothing changed."; exit 1; }
  for c in $REPLACES; do printf '%s\n' $MISSING | grep -qx "$c" || { red "--replaces $c: it isn't a commit that went live and is missing here. Nothing changed."; exit 1; }; done
  echo "  what went live is in this build: $(printf '%s\n' $WENT_LIVE | grep -c .) commits (running $RUN_COMMIT)$([ -z "$ALLOWED" ] || echo "; left out on purpose (--replaces):$ALLOWED")"
fi
box "docker tag $RUNNING $IMAGE:rollback" || { red "The running image couldn't be tagged for the rollback."; exit 1; }
echo "  running now, tagged $IMAGE:rollback for the way back: $RUN_TAGS"
curl -s -m 10 "$PUBLIC/health" | grep -q "\"environment\": *\"$ENV_NAME\"" || { red "$PUBLIC/health doesn't answer as $ENV_NAME before the update: look first."; exit 1; }
echo "  $PUBLIC/health answers as $ENV_NAME"
[ "$ENV_NAME" != live ] || box "diff <(grep -o -- '--[a-z-]* [^ ]*' $UNIT | grep -v -- '--shards') <(grep -o -- '--[a-z-]* [^ ]*' /root/d2s-online/d2s-online.service 2>/dev/null | grep -v -- '--shards') >/dev/null 2>&1" \
  || echo "  note: the box's unit and the last staged repo unit differ (flags other than --shards); this update leaves the box's unit as it is"
# MIN_BUILD (HOR-9080): what the env file says now, and what this restart writes.
MIN_BEFORE=$(box "sed -n 's/^MIN_BUILD=//p' $ENV_BOX | tail -1") || { red "The box's $ENV_BOX wasn't read."; exit 1; }
MIN_NEW=""
if [ -n "$MIN_BUILD_TO" ]; then
  [ "$MIN_BUILD_TO" = none ] || MIN_NEW=$MIN_BUILD_TO
  echo "  MIN_BUILD: ${MIN_BEFORE:-none} now, ${MIN_NEW:-none} from this restart ($ENV_BOX, written with the server stopped; the file before kept for the rollback)"
  # Installers that will be live by the open: these, or live's now. Apps below MIN_BUILD are refused, with nothing to update to
  # if no installer reaches it.
  if [ "$ENV_NAME" = live ] && [ -n "$MIN_NEW" ] && [ -z "$INSTALLERS" ]; then
    LIVE_INSTALLERS=$(cd "$ROOT" && node deploy/feeds.ts live-build "${D2_SITE_URL:-https://d2survivors.example}" 2>/dev/null || echo none)
    if [ "$LIVE_INSTALLERS" = none ] || newer "$MIN_NEW" "$LIVE_INSTALLERS"; then
      red "--min-build $MIN_NEW is above the installers live serves ($LIVE_INSTALLERS): every app would be refused with nothing to update to. Add --installers $MIN_NEW (staged first), or release the installers first."
      exit 1
    fi
  fi
else
  echo "  MIN_BUILD: ${MIN_BEFORE:-none}, left as it is"
fi
if [ -n "$INSTALLERS" ]; then
  # One commit for both (docs/release.md rule 1): the image is built from this checkout, so it must be the installers'.
  # A rehearsal's installers are another checkout's build (--rehearsal-from).
  if [ -n "$REHEARSAL_FROM" ]; then
    [ "$(git -C "$REHEARSAL_FROM" describe --tags --match 'build/*' --abbrev=0 2>/dev/null)" = "build/$INSTALLERS" ] || { red "$REHEARSAL_FROM's build isn't $INSTALLERS: --installers names the build it holds."; exit 1; }
  else
  [ -n "$(git -C "$ROOT" tag --points-at HEAD --list "build/$INSTALLERS")" ] || { red "This checkout ($COMMIT) isn't build $INSTALLERS's commit (no build/$INSTALLERS tag on it): the server and the installers ship from one commit. Run from the release checkout."; exit 1; }
  fi
  echo "  the installers: build $INSTALLERS, staged on the deploy server (deploy/downloads.sh --swap --dry-run):"
  rc=0; downloads --swap --dry-run > "$WORK/swap-check.out" 2>&1 || rc=$?
  sed 's/^/    /' "$WORK/swap-check.out"
  [ "$rc" = 0 ] || { red "Build $INSTALLERS isn't staged to swap (above): deploy/downloads.sh --stage${REHEARSAL_SITE:+ --rehearsal-site $REHEARSAL_SITE} first. Nothing changed."; exit 1; }
  INSTALLERS_BEFORE=$(serving)
  [ "$INSTALLERS_BEFORE" != "$INSTALLERS" ] || { red "Build $INSTALLERS's installers are live already ($SITE_DIR): leave out --installers."; exit 1; }
  echo "  the installers live now: ${INSTALLERS_BEFORE:-?} ($SITE_DIR); the swap's way back puts it back (one rename)"
fi

printf 'Update %s'"'"'s online server to %s (players warned %s min ahead, held about %s)%s%s%s%s%s? Only on the owner'"'"'s word. Type "%s": ' \
  "$ENV_NAME" "$COMMIT" "$IN_MIN" "$FOR_MIN" "$([ "$NEW_SHARDS" = "$SHARDS" ] || echo ", resharded $SHARDS to $NEW_SHARDS")" "$([ -z "$RESET_ABOVE" ] || echo ", the Terror boards started over past T$RESET_ABOVE")" \
  "$([ -z "$MIN_BUILD_TO" ] || echo ", MIN_BUILD ${MIN_NEW:-none} in the same restart")" "$([ -z "$INSTALLERS" ] || echo ", the installers $INSTALLERS swapped in before the open${REHEARSAL_SITE:+ (the rehearsal site)}$([ -z "$FAIL_SWAP" ] || echo ", then rolled back on purpose")")" "$([ -z "$KEEP_HELD" ] || echo ", online LEFT HELD at the end")" "$ENV_NAME"
if [ ${#OWNER_WORD} -ge 20 ]; then
  typed=$ENV_NAME
  printf '\non the owner'"'"'s written word (D2S_OWNER_WORD): %s\n' "$OWNER_WORD"
else
  read -r typed || typed=
fi
[ "$typed" = "$ENV_NAME" ] || { echo "Not confirmed: nothing changed." >&2; exit 1; }

# ---- 2. the image -----------------------------------------------------------------------------------------------------
step "2. the image built on the box from $COMMIT (players play on)"
if [ "$ENV_NAME" = live ]; then build_image() { sh "$ROOT/tools/selfhost/box-image.sh" "$WORK/stage"; }; else build_image() { sh "$ROOT/tools/selfhost/box-beta.sh" image; }; fi
build_image > "$WORK/image.out" || { cat "$WORK/image.out"; red "The image didn't build: nothing on $ENV_NAME changed."; exit 1; }
cat "$WORK/image.out"; NEW=$(tail -1 "$WORK/image.out")

# ---- 3. warned and held -----------------------------------------------------------------------------------------------
step "3. players warned ($IN_MIN min), then online held"
same_running || { red "$SVC's image isn't the one read at 1 any more: another update ran meanwhile. Nothing changed; read again, then again."; exit 1; }
maint baseline "$HOLD" || exit 1
maint warn "$HOLD" --in "$IN_MIN" --for "$FOR_MIN" || exit 1
grep -q '"found":"none"' "$HOLD" 2>/dev/null && { red "The server didn't take the notice: nothing held."; exit 1; }
maint wait "$HOLD" || exit 1
HELD=1
maint hold "$HOLD" || exit 1
if ! same_running; then
  # Nothing of this update reached the server: open again as it is.
  maint release "$HOLD" || { DONE=1; red "Another update changed $SVC's image while held, and online didn't open: node online/maintenance.ts $ENV_NAME release $HOLD"; exit 1; }
  DONE=1
  red "== $SVC's image changed while this update waited (another update): nothing of this one went in, online open again. Read again, then again."
  exit 1
fi

# ---- 4-5. restarted, checked, or rolled back ---------------------------------------------------------------------------
# The shard count changed: the objects moved to their owners' folders, the unit's flag and Caddy's upstreams to match.
reshard_to() { # N; the server stopped
  box "docker run --rm --network host -v $STATE:/data --user 1000 --entrypoint node $IMAGE:current tools/selfhost/reshard.ts --state /data --shards $1" || return 1
  box "set -e; sed -E -i '/^[[:space:]]*[#;]/!s/--shards [0-9]+/--shards $1/' $UNIT && systemctl daemon-reload
    sed -E -i 's#^([[:space:]]*reverse_proxy)( 127\.0\.0\.1:[0-9]+)+ \{#\1 $(upstreams "$1") {#' $CADDY
    grep -q 'reverse_proxy $(upstreams "$1") {' $CADDY
    caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile >/dev/null 2>&1 && systemctl reload caddy
    echo '  unit --shards $1; Caddy: $(upstreams "$1")'" || return 1
}
update() {
  step "4. the server stopped$([ "$NEW_SHARDS" = "$SHARDS" ] || echo ", resharded to $NEW_SHARDS"), $NEW as :current, D1's migrations, started"
  box "systemctl stop $SVC" || return 1
  box "docker tag $NEW $IMAGE:current" || return 1
  if [ -n "$MIN_BUILD_TO" ]; then
    # The env file is read as the server starts: MIN_BUILD in this one restart, the file before kept for the rollback.
    box "set -e; cp -p $ENV_BOX $ENV_BOX.before-update; if grep -q '^MIN_BUILD=' $ENV_BOX; then sed -i 's/^MIN_BUILD=.*/MIN_BUILD=$MIN_NEW/' $ENV_BOX; else echo 'MIN_BUILD=$MIN_NEW' >> $ENV_BOX; fi; echo \"  $ENV_BOX: \$(grep '^MIN_BUILD=' $ENV_BOX)\"" || return 1
    MIN_WRITTEN=1
  fi
  if [ "$NEW_SHARDS" != "$SHARDS" ]; then
    box "cp $UNIT /root/d2s-online-unit.before-reshard && cp $CADDY /root/d2s-online-caddy.before-reshard" || return 1
    RESHARDED=1
    reshard_to "$NEW_SHARDS" || return 1
  fi
  # D1 is shard 0's, in the state folder itself; only the migrations not yet applied run.
  box "docker run --rm --cpu-shares 64 --memory 3g -v $STATE:/data --entrypoint npx $IMAGE:current wrangler d1 migrations apply DB --local -c online/selfhost.wrangler.toml --persist-to /data 2>&1 | grep -E '^│ 0|No migrations|ERROR|✘'; exit \${PIPESTATUS:-0}" || return 1
  [ "$ENV_NAME" = live ] || box "chown -R 1000:1000 $STATE" || return 1
  box "systemctl start $SVC" || return 1
  step "5. every shard's port, then $ENV_NAME through Cloudflare"
  ports_up "$NEW_SHARDS" || return 1
  public_up || return 1
}
rollback() {
  red "== ROLLBACK: the update didn't come up. Online stays held; the image before goes back$([ -z "${MIN_WRITTEN:-}" ] || echo ", with the env file before (MIN_BUILD ${MIN_BEFORE:-none})")."
  box "systemctl stop $SVC"
  if [ -n "${RESHARDED:-}" ]; then
    # Back to the shard count before with the new image's reshard (it's on :current now), then its unit and Caddy file.
    box "docker run --rm --network host -v $STATE:/data --user 1000 --entrypoint node $IMAGE:current tools/selfhost/reshard.ts --state /data --shards $SHARDS" || return 1
    box "set -e; cp /root/d2s-online-unit.before-reshard $UNIT && cp /root/d2s-online-caddy.before-reshard $CADDY && systemctl daemon-reload
      caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile >/dev/null 2>&1 && systemctl reload caddy && echo '  unit and Caddy as before: --shards $SHARDS'" || return 1
  fi
  if [ -n "${MIN_WRITTEN:-}" ]; then
    box "cp -p $ENV_BOX.before-update $ENV_BOX && echo \"  $ENV_BOX as before: \$(grep '^MIN_BUILD=' $ENV_BOX || echo 'no MIN_BUILD')\"" || return 1
  fi
  box "docker tag $IMAGE:rollback $IMAGE:current && systemctl start $SVC" || return 1
  ports_up "$SHARDS" || return 1
  public_up || return 1
}
# The way back by hand from a hold kept (--keep-held, or a swap whose check found a problem): every line pasted as it is.
way_back() {
  [ -z "$RESET_ABOVE" ] || echo "    node online/maintenance.ts $ENV_NAME board-reset-undo $HOLD"
  [ -z "${SWAPPED:-}" ] || echo "    ssh -i \"\$D2_DEPLOY_KEY\" \"\$D2_DEPLOY_HOST\" \"bash -s -- '$SITE_DIR' rollback $INSTALLERS_BEFORE\" < deploy/release-remote.sh   (the installers before, one rename)"
  echo "    ssh -i \"\$D2_DEPLOY_KEY\" \"\$D2_SERVER_HOST\" '$([ -z "${MIN_WRITTEN:-}" ] || echo "cp -p $ENV_BOX.before-update $ENV_BOX && ")systemctl stop $SVC && docker tag $IMAGE:rollback $IMAGE:current && systemctl start $SVC'"
  echo "    curl -s $PUBLIC/health   (says \"environment\": \"$ENV_NAME\"), then   node online/maintenance.ts $ENV_NAME release $HOLD --rolled-back"
  [ "$ENV_NAME" != live ] || echo "    (HOR-9400: $LEDGER names $COMMIT as gone live; once back by hand, the next update takes --replaces $COMMIT unless it holds $COMMIT)"
}
RESHARDED=""; MIN_WRITTEN=""; SWAPPED=""
if update; then
  if [ -n "$RESET_ABOVE" ]; then
    step "5d. the Terror boards started over past T$RESET_ABOVE, online still held"
    maint board-reset "$HOLD" "$RESET_ABOVE" || {
      DONE=1
      went_live
      red "== The board reset failed: online is HELD, the new server up ($NEW). Look first (nothing reset, or the moderation log's board-reset line), then:"
      red "   node online/maintenance.ts live board-reset $HOLD $RESET_ABOVE    and    node online/maintenance.ts live release $HOLD"
      exit 1
    }
    echo "  the boards started over past T$RESET_ABOVE"
  fi
  if [ -n "$INSTALLERS" ]; then
    # The installers renamed in with the server up and online still held (HOR-9080): the new server meets old apps for no
    # longer than the hold, and MIN_BUILD's refusals have their update to point at from the open.
    step "5i. the installers $INSTALLERS swapped in (deploy/downloads.sh --swap), online still held"
    rc=0; downloads --swap || rc=$?
    [ -z "$FAIL_SWAP" ] || { red "  --rehearse-rollback: the swap is failed on purpose, to play the rollback"; rc=1; }
    [ "$(serving)" != "$INSTALLERS" ] || SWAPPED=1
    if [ "$rc" = 3 ] && [ -n "$SWAPPED" ]; then
      # Renamed in, and its check after found a problem: not a broken game for sure. A person decides, online held.
      DONE=1
      went_live
      red "== The installers $INSTALLERS are live, and a check after the swap found a problem (above). Online is HELD, the new server up ($NEW)."
      red "   Look first. Open as it is:  node online/maintenance.ts $ENV_NAME release $HOLD"
      red "   Or put everything back, still held, then open:"
      way_back >&2
      exit 1
    elif [ "$rc" != 0 ]; then
      red "== The installers' swap failed (above): everything goes back, online still held."
      if [ -n "$SWAPPED" ]; then
        web "bash -s -- '$SITE_DIR' rollback $INSTALLERS_BEFORE" < "$ROOT/deploy/release-remote.sh" || { DONE=1; red "== The installers before didn't go back: online is HELD. By hand, then the server:"; way_back >&2; exit 1; }
        SWAPPED=""
      fi
      echo "  the installers live: $(serving) (were ${INSTALLERS_BEFORE:-?})"
      if rollback; then
        maint release "$HOLD" --rolled-back || { red "Rolled back and answering, but online didn't open: node online/maintenance.ts $ENV_NAME release $HOLD --rolled-back"; exit 1; }
        DONE=1
        red "== ROLLED BACK: the installers before (${INSTALLERS_BEFORE:-?}), the server's image before ($IMAGE:rollback)$([ -z "$MIN_WRITTEN" ] || echo " and MIN_BUILD ${MIN_BEFORE:-none}"), open again. Fix the swap, stage again, then the update again."
        exit 1
      fi
      DONE=1
      red "== THE SERVER'S ROLLBACK DIDN'T ANSWER: online is HELD, the installers before live. On the box: journalctl -u $SVC -n 100. Once it answers: node online/maintenance.ts $ENV_NAME release $HOLD --rolled-back"
      exit 1
    fi
  fi
  went_live
  if [ -n "$KEEP_HELD" ]; then
    # The window's next steps play before anyone is let in (docs/runbooks/set-up-a-server.md): no open, no watch (it wants online open).
    DONE=1
    step "6. online left HELD (--keep-held)"
    echo "  $ENV_NAME's online server is $NEW, every shard and Cloudflare answering; the image before is $IMAGE:rollback.$([ -z "$SWAPPED" ] || echo " The installers $INSTALLERS are live.")"
    echo "  Open, once the steps after it pass:  node online/maintenance.ts $ENV_NAME release $HOLD   then   node online/maintenance.ts $ENV_NAME watch $HOLD"
    echo "  Or back to the image before, still held, then open:"
    way_back
    exit 0
  fi
  step "6. online open"
  maint release "$HOLD" || { red "The server answers, but online didn't open: node online/maintenance.ts $ENV_NAME release $HOLD"; exit 1; }
  DONE=1
  maint watch "$HOLD" || echo "  (a note for the moderators, never a rollback)"
  echo; echo "== $ENV_NAME's online server is $NEW$([ "$NEW_SHARDS" = "$SHARDS" ] || echo ", $NEW_SHARDS shards")$([ -z "$MIN_WRITTEN" ] || echo ", MIN_BUILD ${MIN_NEW:-none}")$([ -z "$SWAPPED" ] || echo ", the installers $INSTALLERS live"); the image before is $IMAGE:rollback"
  [ -z "$SWAPPED" ] || [ "$ENV_NAME" != live ] || echo "   Next, at once: deploy/live-release.sh --skip-server --from 7 (Discord's #changelog, the feeds, the baseline, main and batch/next)"
  [ "$NEW_SHARDS" = "$SHARDS" ] || echo "   The repo: deploy/selfhost/d2s-online.service's --shards and Caddyfile.online's upstreams to $NEW_SHARDS, committed."
  exit 0
fi
if rollback; then
  maint release "$HOLD" --rolled-back || { red "Rolled back and answering, but online didn't open: node online/maintenance.ts $ENV_NAME release $HOLD --rolled-back"; exit 1; }
  DONE=1
  red "== ROLLED BACK: $ENV_NAME's online server is the image before ($IMAGE:rollback$([ -z "$RESHARDED" ] || echo ", $SHARDS shards")$([ -z "$MIN_WRITTEN" ] || echo ", MIN_BUILD ${MIN_BEFORE:-none}")), open again. $NEW didn't come up: journalctl -u $SVC on the box.$([ -z "$INSTALLERS" ] || echo " The installers weren't swapped: ${INSTALLERS_BEFORE:-the ones before} stay live.")"
  exit 1
fi
DONE=1  # the lines below say it all, the EXIT trap's line not again
red "== THE ROLLBACK DIDN'T ANSWER EITHER: online is HELD. On the box: systemctl status $SVC; journalctl -u $SVC -n 100."
red "   Once it answers: node online/maintenance.ts $ENV_NAME release $HOLD --rolled-back"
exit 1
