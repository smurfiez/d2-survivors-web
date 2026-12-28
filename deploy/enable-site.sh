#!/usr/bin/env bash
# Turns the site on: appends deploy/Caddyfile.d2survivors to the VPS's Caddyfile, validates, reloads.
# Backs up the Caddyfile first (same naming as the existing backups) and restores it if validation fails.
#   deploy/enable-site.sh           enable it
#   deploy/enable-site.sh --check   validate the block against a throwaway copy; touches nothing live
set -euo pipefail
cd "$(dirname "$0")/.."
source .env.deploy
: "${D2_DEPLOY_HOST:?set in .env.deploy}" "${D2_DEPLOY_KEY:?set in .env.deploy}"

ssh=(ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes "$D2_DEPLOY_HOST")
# The block travels as a file, never inside a remote command line, so its quotes can't break the command.
"${ssh[@]}" 'cat > /tmp/d2survivors.caddy' < deploy/Caddyfile.d2survivors

if [ "${1:-}" = "--check" ]; then
  "${ssh[@]}" 'bash -s' <<'REMOTE'
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp" /tmp/d2survivors.caddy' EXIT
{ cat /etc/caddy/Caddyfile; printf '\n'; cat /tmp/d2survivors.caddy; } > "$tmp/Caddyfile"
caddy validate --config "$tmp/Caddyfile" --adapter caddyfile >/dev/null 2>&1 && echo "Valid" || { echo "Invalid:" >&2; caddy validate --config "$tmp/Caddyfile" --adapter caddyfile 2>&1 | tail -3 >&2; exit 1; }
REMOTE
  exit
fi

"${ssh[@]}" 'bash -s' <<'REMOTE'
set -euo pipefail
trap 'rm -f /tmp/d2survivors.caddy' EXIT
cd /etc/caddy
if grep -q '^d2survivors.example {' Caddyfile; then
  echo "d2survivors.example is already in the Caddyfile; edit it by hand." >&2
  exit 1
fi
backup="Caddyfile.bak-d2survivors-$(date +%Y%m%d%H%M%S)"
cp Caddyfile "$backup"
{ printf '\n'; cat /tmp/d2survivors.caddy; } >> Caddyfile
if caddy validate --config Caddyfile --adapter caddyfile >/dev/null 2>&1; then
  systemctl reload caddy
  echo "Enabled d2survivors.example (backup: /etc/caddy/$backup)"
else
  cp "$backup" Caddyfile
  echo "Validation failed; Caddyfile restored from $backup" >&2
  exit 1
fi
REMOTE
