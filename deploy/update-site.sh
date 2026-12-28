#!/usr/bin/env bash
# Replaces the d2survivors block that enable-site.sh appended with the current deploy/Caddyfile.d2survivors.
# The live block is found by its content wherever it sits (other sites' blocks may follow it, as another site's
# do, HOR-268): it must appear exactly once, matching the version given (default: the committed one), so nothing
# else in the file can be touched. The splice is made here, and the server swaps it in only if its Caddyfile is still
# the one read. Backs up, validates, reloads; restores on failure.
#   deploy/update-site.sh [--dry-run] [git-rev-of-the-live-block]
set -euo pipefail
cd "$(dirname "$0")/.."
source .env.deploy
: "${D2_DEPLOY_HOST:?set in .env.deploy}" "${D2_DEPLOY_KEY:?set in .env.deploy}"

dry=
if [ "${1:-}" = "--dry-run" ]; then dry=1; shift; fi
ssh=(ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes "$D2_DEPLOY_HOST")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

git show "${1:-HEAD}:deploy/Caddyfile.d2survivors" > "$work/old.caddy"
"${ssh[@]}" 'cat /etc/caddy/Caddyfile' > "$work/live"
# The live file with the old block swapped for the new one, or an error if the old block isn't there exactly once.
python3 - "$work/live" "$work/old.caddy" deploy/Caddyfile.d2survivors "$work/new" <<'PY'
import sys
live, old, new = (open(p).read() for p in sys.argv[1:4])
found = live.count(old)
if found != 1:
    sys.exit(f"The d2survivors block appears {found} times in the Caddyfile, not once; edit it by hand.")
open(sys.argv[4], 'w').write(live.replace(old, new))
PY
if cmp -s "$work/live" "$work/new"; then
  echo "d2survivors.example's block is already current; nothing to do."
  exit 0
fi
diff -u --label Caddyfile --label Caddyfile.new "$work/live" "$work/new" || true
if [ -n "$dry" ]; then exit 0; fi

sum=$(shasum -a 256 < "$work/live" | cut -d' ' -f1)
"${ssh[@]}" 'cat > /tmp/d2survivors.Caddyfile' < "$work/new"
"${ssh[@]}" "bash -s '$sum'" <<'REMOTE'
set -euo pipefail
trap 'rm -f /tmp/d2survivors.Caddyfile' EXIT
cd /etc/caddy
if [ "$(sha256sum < Caddyfile | cut -d' ' -f1)" != "$1" ]; then
  echo "The Caddyfile changed since it was read; run again." >&2
  exit 1
fi
backup="Caddyfile.bak-d2survivors-$(date +%Y%m%d%H%M%S)"
cp Caddyfile "$backup"
cat /tmp/d2survivors.Caddyfile > Caddyfile
if caddy validate --config Caddyfile --adapter caddyfile >/dev/null 2>&1; then
  systemctl reload caddy
  echo "Updated d2survivors.example (backup: /etc/caddy/$backup)"
else
  cp "$backup" Caddyfile
  echo "Validation failed; Caddyfile restored from $backup" >&2
  exit 1
fi
REMOTE
