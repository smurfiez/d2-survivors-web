#!/usr/bin/env bash
# Only Cloudflare reaches d2survivors.example (HOR-9409): turns Authenticated Origin Pulls on or off for the site's block,
# on its own, apart from update-site.sh and every other change (deploy/README.md "Only through Cloudflare"). A person
# runs it from their terminal; nothing else does. The box's half is deploy/site-aop-remote.sh, sent over SSH.
#
#   deploy/site-aop.sh check     what it needs (the box's `check`), and the site answering through Cloudflare now
#   deploy/site-aop.sh on        check; then on the box, one transaction (`arm`): the snippet staged outside the import,
#                                the Caddyfile validated with it, a revert armed for this activation alone (REVERT_S),
#                                then renamed into the import and Caddy reloaded. Every probe below read through
#                                Cloudflare within VERIFY_S, well inside REVERT_S; all well, the revert is disarmed
#                                (`confirm`), else this activation alone is taken off (`rollback <token>`, never a
#                                newer one's). Stopped mid-way, the same; the terminal gone, the box reverts alone.
#   deploy/site-aop.sh off       taken off on the box, every revert disarmed, and the probes read again
#   deploy/site-aop.sh status    the box's state, reverts armed, lock, Caddy's version, the CA's dates
#
# Recovery never goes through the site: every step is SSH to the VPS by D2_DEPLOY_HOST (.env.deploy, its address).
# By hand, on the VPS: rm /etc/caddy/d2survivors-aop.caddy && echo off > /etc/caddy/d2survivors-aop.state &&
# systemctl reload caddy (then deploy/site-aop.sh off, which stops any revert left). Never turn Authenticated Origin Pulls off for the zone to get the site back: the AX42's API
# needs it.
set -uo pipefail
cd "$(dirname "$0")/.."
source .env.deploy
: "${D2_DEPLOY_HOST:?set in .env.deploy}" "${D2_DEPLOY_KEY:?set in .env.deploy}"

what=${1:-}
case "$what" in check | on | off | status) ;; *) echo "deploy/site-aop.sh check|on|off|status" >&2; exit 2 ;; esac
ssh=(ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes -o ConnectTimeout=15 "$D2_DEPLOY_HOST")
site=${D2_SITE_URL:-https://d2survivors.example}
# How long the box waits before taking it off alone, and how long this script may verify before it gives up: the
# verification ends well inside the box's deadline, so it never reports success for a change the box has reverted.
REVERT_S=900
VERIFY_S=420
# Each probe's own limit, and how many tries.
PROBE_S=15
TRIES=2

remote() { "${ssh[@]}" "bash -s -- $*" < deploy/site-aop-remote.sh; }

# What must answer through Cloudflare from the origin (a fresh query string each time: never Cloudflare's cache), each
# by its kind (probe below). Every one exists on the plain site as the takedown left it (deploy/site.md): its pages,
# the desktop app's feeds and installers, the beta's feed (published or not), REPORT and a run's preview.
PROBES=(
  "page / D2 Survivors"
  "page /leaderboards/ D2 Survivors"
  "page /patch-notes/ D2 Survivors"
  "feed /download/latest.yml"
  "feed /download/latest-mac.yml"
  "feed /download/latest-linux.yml"
  "installer /download/D2-Survivors-Setup-win-x64.exe"
  "installer /download/D2-Survivors-mac-arm64.dmg"
  "installer /download/D2-Survivors-mac-x64.dmg"
  "installer /download/D2-Survivors-linux-x64.AppImage"
  "beta /download/beta/latest.yml"
  "report /api/report"
  "preview /run/aopCheck000000"
)

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# One probe: `kind path [marker]`. Prints nothing and returns 0 when the answer is right; else prints why. A transport
# failure (curl's exit: a timeout, a cut-off body, a refused size) fails whatever status came. Only an answer the
# origin gave through Cloudflare counts: it must carry `cf-ray` (it came through Cloudflare), and a `cf-cache-status`
# of HIT, STALE or UPDATING (served from Cloudflare's cache, STALE and UPDATING even while the origin fails) fails.
# MISS, EXPIRED, REVALIDATED (the origin asked), DYNAMIC, BYPASS or none count. Each asks with a fresh query string
# and `Cache-Control: no-cache`, so a healthy origin is asked every time.
probe() {
  local kind=$1 path=$2 marker=${3:-} code rc cache range=() why=""
  [ "$kind" = installer ] && range=(-r 0-0 --max-filesize 65536)
  rm -f "$work/body" "$work/head"
  code=$(curl -sS -o "$work/body" -D "$work/head" -w '%{http_code}' --max-time "$PROBE_S" -H 'Cache-Control: no-cache' ${range[@]+"${range[@]}"} "$site$path?aop=$RANDOM$RANDOM" 2>"$work/err")
  rc=$?
  [ "$rc" = 0 ] || { echo "$path: transport failed (curl $rc: $(head -c 120 "$work/err"))"; return 1; }
  grep -iq '^cf-ray:' "$work/head" || { echo "$path: no cf-ray (not through Cloudflare)"; return 1; }
  cache=$(sed -n 's/^[Cc][Ff]-[Cc]ache-[Ss]tatus: *\([A-Za-z]*\).*/\1/p' "$work/head" | tr '[:lower:]' '[:upper:]' | head -1)
  case "$cache" in HIT | STALE | UPDATING) echo "$path: from Cloudflare's cache ($cache), not the origin"; return 1 ;; esac
  case "$kind" in
    page) [ "$code" = 200 ] && grep -q "$marker" "$work/body" || why="wanted 200 with \"$marker\", got $code" ;;
    feed) [ "$code" = 200 ] && grep -q '^version:' "$work/body" || why="wanted 200 with a version: line, got $code" ;;
    installer)
      if [ "$code" != 206 ]; then why="wanted 206 for one byte, got $code"
      elif ! grep -Eiq '^content-range: *bytes 0-0/[0-9]+' "$work/head"; then why="206 without Content-Range bytes 0-0/<size>"
      elif [ "$(wc -c < "$work/body" | tr -d ' ')" != 1 ]; then why="206 with $(wc -c < "$work/body" | tr -d ' ') bytes, not 1"; fi ;;
    beta) case "$code" in 404) ;; 200) grep -q '^version:' "$work/body" || why="200 without a version: line" ;; *) why="wanted 200 (published) or 404 (none), got $code" ;; esac ;;
    report) [ "$code" = 405 ] || why="wanted REPORT's 405 for a GET, got $code" ;;
    preview) [ "$code" = 200 ] && grep -q 'og:title' "$work/body" || why="wanted 200 with og:title, got $code" ;;
  esac
  [ -z "$why" ] && return 0
  echo "$path: $why"
  return 1
}

# Every probe, TRIES each, all within `until` (epoch seconds, or none). Prints the failures; 0 when none.
reachable() {
  local until=${1:-} line kind path marker out bad=0 i
  for line in "${PROBES[@]}"; do
    read -r kind path marker <<<"$line"
    for ((i = 1; i <= TRIES; i++)); do
      if [ -n "$until" ] && [ "$(date +%s)" -ge "$until" ]; then echo "verification ran past its ${VERIFY_S} s"; return 1; fi
      out=$(probe "$kind" "$path" "$marker") && break
      [ "$i" -lt "$TRIES" ] && sleep 3
    done
    [ -n "$out" ] && { echo "  $out"; bad=1; }
    out=""
  done
  return $bad
}

case "$what" in
  status) remote status ;;
  check)
    remote check || exit 1
    echo "Through Cloudflare now:"
    if failed=$(reachable); then echo "ok: every probe answers"; else echo "$failed" >&2; echo "Some don't answer as they should even now: fix that first." >&2; exit 1; fi
    ;;
  on)
    remote check || exit 1
    if ! failed=$(reachable); then echo "$failed" >&2; echo "Some don't answer as they should even before: nothing changed." >&2; exit 1; fi
    token="$(date +%s)-$RANDOM"
    snippet=$(base64 < deploy/Caddyfile.d2survivors-aop | tr -d '\n')
    started=$(date +%s)
    answer=$(remote arm "$token" "$REVERT_S" "$snippet"); rc=$?
    echo "$answer"
    case "$rc" in
      0) ;;
      10) echo "Already on; nothing changed. deploy/site-aop.sh status says since when."; exit 0 ;;
      3 | 7) echo "Not turned on: another change is under way on the box (above). Nothing changed." >&2; exit 1 ;;
      *) echo "Not turned on (box step: $rc)." >&2; exit 1 ;;
    esac
    # From here the box takes it off alone at REVERT_S unless confirmed. Stopped here, this activation alone is taken
    # off now (a newer one, never), the box's revert there if this fails.
    trap 'echo "Stopped: taking this activation off." >&2; remote rollback "$token"; exit 1' INT TERM
    sleep 5
    if failed=$(reachable $((started + VERIFY_S))); then
      if remote confirm "$token"; then
        trap - INT TERM
        echo "Only Cloudflare reaches d2survivors.example now; every probe answers through it. The revert is disarmed."
        echo "Off again: deploy/site-aop.sh off"
        exit 0
      fi
      echo "Verified, but not confirmed on the box: taking it off." >&2
    else
      echo "Through Cloudflare with it on, these failed:" >&2
      echo "$failed" >&2
    fi
    trap - INT TERM
    remote rollback "$token"; rc=$?
    if [ "$rc" != 0 ]; then echo "Taking it off failed (box step: $rc): see above; its revert still acts at its deadline. deploy/site-aop.sh off is the override." >&2; exit 4; fi
    sleep 5
    if again=$(reachable); then echo "Taken off; every probe answers again." >&2
    else echo "Taken off, and still failing (not this change?):" >&2; echo "$again" >&2; fi
    exit 1
    ;;
  off)
    remote off || exit 4
    sleep 5
    if failed=$(reachable); then echo "ok: every probe answers"; else echo "$failed" >&2; echo "Off, but some probes still fail." >&2; exit 1; fi
    ;;
esac
