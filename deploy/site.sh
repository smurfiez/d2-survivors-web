#!/usr/bin/env bash
# Puts the plain website (HOR-8691, deploy/site.md) on the server: builds it (tools/site/build.ts, its audit refusing any
# image, font, sound or game file), uploads dist-site/ into site/ beside the releases, and with --caddy swaps Caddy's
# d2survivors block for this checkout's (deploy/update-site.sh), which serves site/ at every page's address. The
# downloads, the desktop app's update feed, /api/report, /api/leaderboard and /save/ answer as before.
#   deploy/site.sh [--dry-run] [--caddy <git-rev-of-the-live-block>]
# The owner's word only, from his own terminal, like a deploy (docs/release.md): it refuses without one. --dry-run
# builds and says what it would upload, and connects to nothing.
set -euo pipefail
cd "$(dirname "$0")/.."

dry=
caddy=
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) dry=1 ;;
    --caddy) caddy=${2:?--caddy needs the git rev of the live block (deploy/site.md)}; shift ;;
    *) echo "Unknown option $1 (--dry-run, --caddy <rev>)" >&2; exit 1 ;;
  esac
  shift
done

D2S_OWNER_WORD="${D2S_OWNER_WORD:-}"
# Or the owner's written word (D2S_OWNER_WORD, the owner 16 Dec: deploy/live-release.md).
if [ -z "$dry" ] && [ ! -t 0 ] && [ ${#D2S_OWNER_WORD} -lt 20 ]; then
  echo "The website goes up only from the owner's terminal (deploy/site.md). --dry-run runs anywhere." >&2
  exit 1
fi

if [ -f .env.deploy ]; then
  # shellcheck disable=SC1091
  source .env.deploy
elif [ -z "$dry" ]; then
  echo "No .env.deploy: copy .env.deploy.example and fill it in (deploy/README.md)" >&2
  exit 1
else
  echo "(No .env.deploy here: the server is shown as placeholders.)"
  D2_DEPLOY_HOST='<user@host>' D2_DEPLOY_KEY='<ssh key>' D2_DEPLOY_DIR=/home/deploy/d2survivors.example/dist
fi
: "${D2_DEPLOY_HOST:?set in .env.deploy}" "${D2_DEPLOY_KEY:?set in .env.deploy}" "${D2_DEPLOY_DIR:?set in .env.deploy}"
case "$D2_DEPLOY_DIR" in
  */d2survivors.example/dist) ;;
  *) echo "Refusing $D2_DEPLOY_DIR (expected .../d2survivors.example/dist)" >&2; exit 1 ;;
esac
site=$(dirname "$D2_DEPLOY_DIR")
ssh=(ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes)
act() { if [ -n "$dry" ]; then echo "  would: $*"; else "$@"; fi; }

# Never after a takedown without a person deciding it: the notice live means the project is down (docs/takedown.md).
if [ -z "$dry" ] && "${ssh[@]}" "$D2_DEPLOY_HOST" "[ \"\$(readlink '$site/dist')\" = takedown ]"; then
  echo "The takedown notice is live (dist -> takedown): the site stays down until the owner puts it back (docs/takedown.md)." >&2
  exit 1
fi

echo "1. Build and audit (tools/site/build.ts)"
node tools/site/build.ts
echo
echo "2. Upload dist-site/ into $site/site/ (files no longer built are removed; rework/ is kept)"
act "${ssh[@]}" "$D2_DEPLOY_HOST" "mkdir -p '$site/site'"
# Permissions set here, not with rsync --chmod: macOS's own rsync (openrsync) has no --chmod (30 Nov: the first upload failed on it).
act chmod -R u=rwX,go=rX dist-site
act rsync -rlpz --checksum --delete -e "${ssh[*]}" dist-site/ "$D2_DEPLOY_HOST:$site/site/"

echo
echo "3. The run preview service's code into $site/site-preview/ (server/sitePreview.ts, src/site/preview.ts)"
act "${ssh[@]}" "$D2_DEPLOY_HOST" "mkdir -p '$site/site-preview/server' '$site/site-preview/src/site'"
act chmod 644 server/sitePreview.ts src/site/preview.ts
act rsync -lpz --checksum -e "${ssh[*]}" server/sitePreview.ts "$D2_DEPLOY_HOST:$site/site-preview/server/"
act rsync -lpz --checksum -e "${ssh[*]}" src/site/preview.ts "$D2_DEPLOY_HOST:$site/site-preview/src/site/"
act "${ssh[@]}" "$D2_DEPLOY_HOST" "echo '{\"type\":\"module\"}' > '$site/site-preview/package.json'"
echo "   Once, as root: deploy/d2s-site-preview.service installed and enabled (deploy/site.md, Run links); after an update, systemctl restart d2s-site-preview"

if [ -n "$caddy" ]; then
  echo
  echo "4. Caddy's d2survivors block, from $caddy to this checkout's (deploy/update-site.sh)"
  if [ -n "$dry" ]; then deploy/update-site.sh --dry-run "$caddy" || true; else deploy/update-site.sh "$caddy"; fi
else
  echo
  echo "4. Caddy left as it is (--caddy <rev> swaps its block; once, the first time)"
fi
echo
echo "Check: https://d2survivors.example/, /wiki/, /leaderboards/ and /download/latest.yml"
