#!/usr/bin/env bash
# Visitors to d2survivors.example from Caddy's access log (the site's Caddyfile block logs to /var/log/caddy):
# per day, people who opened the game, page loads, desktop downloads, and desktop apps checking for updates.
#   deploy/stats.sh [days]   (default 7)
set -euo pipefail
cd "$(dirname "$0")/.."
source .env.deploy
: "${D2_DEPLOY_HOST:?set in .env.deploy}" "${D2_DEPLOY_KEY:?set in .env.deploy}"
days="${1:-7}"
ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes "$D2_DEPLOY_HOST" "python3 - $days" < deploy/stats.py
