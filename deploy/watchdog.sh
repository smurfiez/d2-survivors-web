#!/usr/bin/env bash
# The AX42's power-on watchdog on the VPS (HOR-9386, deploy/watchdog.md, server/ax42Watchdog.ts), from the owner's
# terminal on the Mac. Reaches the VPS as .env.deploy's D2_DEPLOY_HOST with D2_DEPLOY_KEY; never touches the AX42.
#   deploy/watchdog.sh check          the code, unit and env put on the VPS, nothing started: Robot's read-only calls (the
#                                     AX42's server number, its reset options) and one real round of checks, dry run
#   deploy/watchdog.sh simulate       a dry run as if the AX42 were down: the whole chain walked and logged, nothing
#                                     called or posted (about 18 min; Ctrl-C ends it)
#   deploy/watchdog.sh test-alert     one test line posted to the watchdog's Discord channel
#   deploy/watchdog.sh install        check, then the service enabled and (re)started
#   deploy/watchdog.sh status         the service, its state and its last lines
#   deploy/watchdog.sh pause [hours]  no Robot call till then (default 24; checks and Discord lines go on)
#   deploy/watchdog.sh resume         the pause file removed
#   deploy/watchdog.sh uninstall      the service stopped and removed, its env file too
# From .env.deploy: HETZNER_ROBOT_USER and HETZNER_ROBOT_PASS (a Robot webservice user, the owner's; in single quotes),
# D2_SERVER_HOST (root@<the AX42's IPv4>), D2_WATCHDOG_WEBHOOK (a private channel's webhook; without it no Discord
# lines, never #changelog's), and WATCHDOG_SSH_PORT (22) if the AX42's ssh port is another. They travel on ssh's stdin into a root-only file on the
# VPS, never on a command line, and are never printed.
set -euo pipefail
cd "$(dirname "$0")/.."
source .env.deploy
: "${D2_DEPLOY_HOST:?set in .env.deploy}" "${D2_DEPLOY_KEY:?set in .env.deploy}"

cmd="${1:-}"
ssh=(ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes "$D2_DEPLOY_HOST")
red() { printf '\033[31m%s\033[0m\n' "$*" >&2; }
mask() { perl -pe 's/\b(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}\b/$1.$2.x.x/g'; }
# A one-off run of the watchdog on the VPS as the service runs it: the same env file read by systemd, a dynamic user,
# a fresh state folder of its own, gone after it (never the service's), so a check or a dry run never counts in the
# service's cap and always starts from nothing.
run_remote() { "${ssh[@]}" "systemd-run --quiet --wait --pipe --collect -p EnvironmentFile=/etc/d2s-ax42-watchdog.env -p DynamicUser=yes -p RuntimeDirectory=d2s-watchdog-check -E WATCHDOG_STATE_DIR=/run/d2s-watchdog-check -p PrivateTmp=yes /usr/bin/node /opt/d2s-watchdog/ax42Watchdog.mjs $*" 2>&1 | mask; }

push() {
  : "${HETZNER_ROBOT_USER:?add HETZNER_ROBOT_USER to .env.deploy (Robot, Settings, Web service and app settings)}"
  : "${HETZNER_ROBOT_PASS:?add HETZNER_ROBOT_PASS to .env.deploy}"
  : "${D2_SERVER_HOST:?set in .env.deploy}"
  local ip="${D2_SERVER_HOST#*@}"
  [[ "$ip" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || { red "D2_SERVER_HOST isn't user@<IPv4>: the watchdog needs the AX42's address."; exit 1; }
  # Its own private channel or none: never #changelog's D2_DISCORD_WEBHOOK, which players read (the owner, 13 Dec).
  local hook="${D2_WATCHDOG_WEBHOOK:-}"
  local v
  for v in "$HETZNER_ROBOT_USER" "$HETZNER_ROBOT_PASS" "$hook"; do
    case "$v" in *"'"* | *$'\n'*) red "A value holds a single quote or a line break, which the VPS's env file can't keep: pick another Robot password."; exit 1 ;; esac
  done
  if [ -n "$hook" ]; then echo "== Discord lines go to D2_WATCHDOG_WEBHOOK's channel"
  else echo "== No D2_WATCHDOG_WEBHOOK: no Discord lines, the service's log alone (deploy/watchdog.sh status)"; fi
  # The VPS runs Ubuntu's Node 20, which can't run TypeScript: the code goes as plain JavaScript, built here by esbuild.
  "${ssh[@]}" 'node -e "process.exit(Number(process.versions.node.split(\".\")[0])>=20?0:1)"' \
    || { red "The VPS's /usr/bin/node is older than 20: it can't run the watchdog."; exit 1; }
  local js; js="$(mktemp -d)/ax42Watchdog.mjs"
  npx --no-install esbuild server/ax42Watchdog.ts --bundle --platform=node --format=esm --target=node20 --log-level=warning --outfile="$js"
  "${ssh[@]}" 'install -d -m 755 /opt/d2s-watchdog && cat > /opt/d2s-watchdog/ax42Watchdog.mjs.new && chmod 644 /opt/d2s-watchdog/ax42Watchdog.mjs.new && mv /opt/d2s-watchdog/ax42Watchdog.mjs.new /opt/d2s-watchdog/ax42Watchdog.mjs && rm -f /opt/d2s-watchdog/ax42Watchdog.ts' < "$js"
  rm -rf "$(dirname "$js")"
  "${ssh[@]}" 'cat > /etc/systemd/system/d2s-ax42-watchdog.service.new && chmod 644 /etc/systemd/system/d2s-ax42-watchdog.service.new && mv /etc/systemd/system/d2s-ax42-watchdog.service.new /etc/systemd/system/d2s-ax42-watchdog.service && systemctl daemon-reload' < deploy/d2s-ax42-watchdog.service
  # The env file, root-only, written from stdin: printf is bash's own, so no value is ever on a command line.
  {
    printf "HETZNER_ROBOT_USER='%s'\n" "$HETZNER_ROBOT_USER"
    printf "HETZNER_ROBOT_PASS='%s'\n" "$HETZNER_ROBOT_PASS"
    printf "WATCHDOG_WEBHOOK='%s'\n" "$hook"
    printf "WATCHDOG_TARGET_IP='%s'\n" "$ip"
    printf "WATCHDOG_SSH_PORT='%s'\n" "${WATCHDOG_SSH_PORT:-22}"
  } | "${ssh[@]}" 'umask 077 && cat > /etc/d2s-ax42-watchdog.env.new && chown root:root /etc/d2s-ax42-watchdog.env.new && chmod 600 /etc/d2s-ax42-watchdog.env.new && mv /etc/d2s-ax42-watchdog.env.new /etc/d2s-ax42-watchdog.env'
  echo "== Put on the VPS: /opt/d2s-watchdog/ax42Watchdog.mjs, the unit, /etc/d2s-ax42-watchdog.env (root, 600)"
}

check() {
  push
  echo "== Robot (read-only: GET /server, GET /reset/<n>)"
  run_remote --check-robot || { red "Robot's calls failed (above): fix them before installing."; exit 1; }
  echo "== One round of real checks, dry run"
  run_remote --dry-run --once || { red "The dry run failed (above)."; exit 1; }
}

case "$cmd" in
  check) check ;;
  simulate)
    push
    echo "== Dry run, every check pretended down: down at 5 min, the first call at 5, the second at 11, stop at 17 (Ctrl-C ends it)"
    run_remote --dry-run --simulate-down
    ;;
  test-alert) push; run_remote --test-alert ;;
  install)
    check
    "${ssh[@]}" 'systemctl enable --quiet d2s-ax42-watchdog && systemctl restart d2s-ax42-watchdog && sleep 3 && systemctl is-active d2s-ax42-watchdog'
    "${ssh[@]}" 'journalctl -u d2s-ax42-watchdog -n 5 --no-pager -o cat' | mask
    echo "== Installed. Pause it: deploy/watchdog.sh pause [hours]; its state: deploy/watchdog.sh status"
    ;;
  status)
    "${ssh[@]}" 'systemctl is-active d2s-ax42-watchdog; ls /var/lib/d2s-watchdog/pause 2>/dev/null && echo "paused: $(cat /var/lib/d2s-watchdog/pause)"; cat /var/lib/d2s-watchdog/state.json 2>/dev/null; echo; journalctl -u d2s-ax42-watchdog -n 20 --no-pager -o short-iso' | mask
    ;;
  pause)
    hours="${2:-24}"
    [[ "$hours" =~ ^[0-9]+$ ]] || { red "pause takes whole hours"; exit 1; }
    until=$(date -u -v+"${hours}"H +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u -d "+${hours} hours" +%Y-%m-%dT%H:%M:%SZ)
    "${ssh[@]}" "install -d -m 700 /var/lib/d2s-watchdog && echo $until > /var/lib/d2s-watchdog/pause && chmod 644 /var/lib/d2s-watchdog/pause"
    echo "== Paused till $until: no Robot call till then (checks and Discord lines go on). deploy/watchdog.sh resume ends it."
    ;;
  resume) "${ssh[@]}" 'rm -f /var/lib/d2s-watchdog/pause' && echo "== Resumed" ;;
  uninstall)
    "${ssh[@]}" 'systemctl disable --now d2s-ax42-watchdog 2>/dev/null; rm -f /etc/systemd/system/d2s-ax42-watchdog.service /etc/d2s-ax42-watchdog.env; systemctl daemon-reload'
    echo "== Removed (its state stays in /var/lib/d2s-watchdog, its code in /opt/d2s-watchdog)"
    ;;
  *) sed -n '2,13p' "$0"; exit 1 ;;
esac
