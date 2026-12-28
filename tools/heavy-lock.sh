#!/bin/sh
# The Mac's lock for heavy steps (a full vitest run, a headless Chrome, a dev build, a harness job), shared by every
# session and agent (docs/working.md, "Heavy work on one machine"). It has SLOTS places, two by default since 14 Dec (one
# from 1 Nov, the owner: "easy on cpu/memory you are crashing the system", after four harness plays at once put the load near
# 38; on 31 Oct it was three, for speed). Each place names its holder, when it was taken and the shell that took it. A
# waiter clears a place whose shell has died, or one older than STALE seconds while nothing heavy runs (25 Oct: a dead
# holder's lock stalled three waiters for 25 minutes).
#
#   tools/heavy-lock.sh acquire <who>   waits for a free place, then takes it
#   tools/heavy-lock.sh release <who>   gives back the place <who> holds (31 Oct: a release freed another's lock); with
#                                       no <who>, the first place
#   tools/heavy-lock.sh light           takes no place: waits only until the 1-minute load is under LIGHT_LOAD (10, one per core), for a
#                                       light check (tsc, or vitest on a few named files with --maxWorkers 2). The owner,
#                                       14 Dec: "it takes a full day to fix 2 or 3 tickets": seven fix sessions queued up to
#                                       an hour behind 17-minute full suites for checks of seconds, with the load near 5.
LOCK=${D2S_HEAVY_LOCK:-/tmp/d2s/d2s-heavy.lock}
SLOTS=${D2S_HEAVY_SLOTS:-2}
STALE=300
LIGHT_LOAD=${D2S_LIGHT_LOAD:-10}
HEAVY='vitest|chrome-headless-shell|tools/stage\.ts|tools/stage/|harness/check\.ts|harness/matrix\.ts|harness/depth\.ts|harness/live-heroes\.ts|tools/smoke\.ts|vite build|balance:'

# The place of slot $1: the first keeps the old single lock's path.
place() { if [ "$1" -eq 1 ]; then echo "$LOCK"; else echo "$LOCK.$1"; fi; }

# Only node and Chrome processes count: a waiting shell's own command line names vitest too.
heavy() { ps -axo comm=,args= | awk '$1 ~ /(^|\/)(node|chrome-headless-shell)$/' | grep -Eq "$HEAVY"; }

stale() {
  shell=$(cut -d' ' -f3 "$1/holder" 2>/dev/null)
  if [ -n "$shell" ]; then ! kill -0 "$shell" 2>/dev/null; return; fi
  taken=$(stat -f %m "$1" 2>/dev/null || echo 0)
  [ $(( $(date +%s) - taken )) -gt "$STALE" ] && ! heavy
}

case "$1" in
  acquire)
    who=$(echo "${2:-unnamed}" | cut -d' ' -f1)
    # Its folder made first: after a reboot /tmp/d2s is gone, and mkdir of a place in it failed forever
    # (13 Nov's red team): the waiter spun, never stale, never taken.
    mkdir -p "$(dirname "$LOCK")"
    while :; do
      i=1
      while [ "$i" -le "$SLOTS" ]; do
        p=$(place "$i")
        if mkdir "$p" 2>/dev/null; then
          echo "$who $(date '+%H:%M:%S') $PPID" > "$p/holder"
          exit 0
        fi
        if stale "$p"; then
          echo "heavy-lock: cleared a stale place ($(cat "$p/holder" 2>/dev/null || echo 'no holder'))" >&2
          rm -rf "$p"
          continue
        fi
        i=$((i + 1))
      done
      sleep 15
    done
    ;;
  release)
    who=$(echo "${2:-}" | cut -d' ' -f1)
    i=1
    while [ "$i" -le "$SLOTS" ]; do
      p=$(place "$i")
      holder=$(cut -d' ' -f1 "$p/holder" 2>/dev/null)
      if [ -z "$who" ] || [ "$holder" = "$who" ]; then rm -rf "$p"; exit 0; fi
      i=$((i + 1))
    done
    echo "heavy-lock: not released, $who holds no place" >&2
    ;;
  light)
    while [ "$(sysctl -n vm.loadavg | awk '{print int($2)}')" -ge "$LIGHT_LOAD" ]; do sleep 20; done
    ;;
  *)
    echo 'Usage: tools/heavy-lock.sh acquire <who> | release <who> | light' >&2
    exit 2
    ;;
esac
