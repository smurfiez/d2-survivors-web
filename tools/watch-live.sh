#!/usr/bin/env bash
# A close watch on a running online server, for a release day or an incident: one line every 5 minutes, and a line that
# starts with "!" as soon as something needs a look. Read-only. The server's own alerts (online/src/alerts.ts) work
# without it; this shows the box and the replay service beside them.
#   bash tools/watch-live.sh [live|staging]      Ctrl-C stops it
#   ONCE=1 bash tools/watch-live.sh              one round, then out
# Needs .env.deploy (docs/setup/README.md): D2_DEPLOY_KEY, D2_SERVER_HOST and the server's admin key.
# D2S_ONLINE_BASE and D2S_REPLAY_BASE name other addresses. The limits below fit an 8-core, 64 GB box: change them to yours.
set -u
cd "$(dirname "$0")/.." || exit 1
ENV_NAME=${1:-live}
[ -f .env.deploy ] && { set -a; . ./.env.deploy; set +a; }
domain=$(node -p 'require("./project.json").domain')
[ "$ENV_NAME" = live ] && api=https://api.$domain || api=https://api-staging.$domain
api=${D2S_ONLINE_BASE:-$api}
replay=${D2S_REPLAY_BASE:-https://replay.$domain}
LOAD_MOST=${LOAD_MOST:-20} MEMORY_LEAST_MB=${MEMORY_LEAST_MB:-1500} DISK_LEAST_GB=${DISK_LEAST_GB:-60}
host=${D2_SERVER_HOST:-${D2_REPLAY_HOST:-}}
say() { echo "$(date +%H:%M) $*"; }
fails=0; i=0
while true; do
  # Two failures in a row, since one is often the network's.
  health=$(curl -s -m 15 "$api/health")
  if grep -q "\"environment\": *\"$ENV_NAME\"" <<<"$health"; then fails=0; else
    fails=$((fails + 1)); { [ $fails -ge 2 ] || [ -n "${ONCE:-}" ]; } && say "! $api/health is failing: ${health:0:120}"
  fi
  box=""
  if [ -n "$host" ]; then
    box=$(ssh -i "${D2_DEPLOY_KEY:?}" -o BatchMode=yes -o ConnectTimeout=10 "$host" \
      'echo $(systemctl is-active d2s-online) $(cut -d" " -f1 /proc/loadavg) $(free -m | awk "/Mem:/{print \$7}") $(df --output=avail -BG / | tail -1 | tr -dc 0-9)' 2>/dev/null)
    read -r unit load memory disk <<<"${box:-unreachable}"
    [ "$unit" = active ] || say "! the box: d2s-online is $unit"
    awk -v l="${load:-0}" -v m="$LOAD_MOST" 'BEGIN { exit !(l > m) }' && say "! the box's load is $load (over $LOAD_MOST)"
    [ "${memory:-$MEMORY_LEAST_MB}" -lt "$MEMORY_LEAST_MB" ] && say "! the box has $memory MB of memory left"
    # The nightly backup is the first thing to stop on a full disk.
    [ "${disk:-$DISK_LEAST_GB}" -lt "$DISK_LEAST_GB" ] && say "! the box has $disk GB of disk left"
  fi
  if [ $((i % 5)) -eq 0 ]; then
    # `alerts` alone: the `replays` view reads every lease, seconds of the database's time, so never in a loop.
    node tools/online-mod.ts alerts --env "$ENV_NAME" --base "$api" 2>/dev/null | node -e '
      let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
        try { for (const a of JSON.parse(s).now) if (a.firing) console.log("! alert " + a.name + ": " + a.line); }
        catch { console.log("! the alerts could not be read"); } })' | while read -r line; do say "$line"; done
    r=$(curl -s -m 10 "$replay/health" | node -e '
      let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
        try { const h = JSON.parse(s); console.log(h.ok ? h.running + "/" + h.workers : "DOWN"); } catch { console.log("DOWN"); } })')
    [ "$r" = DOWN ] && say "! the replay service isn't answering"
    say "health $([ $fails = 0 ] && echo ok || echo failing) | box ${box:-not watched} (unit, load, MB free, GB disk) | replays running $r"
  fi
  [ -n "${ONCE:-}" ] && exit 0
  i=$((i + 1)); sleep 60
done
