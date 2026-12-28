#!/usr/bin/env bash
# Takes D2 Survivors down in one command (HOR-1315): the server's part of the takedown runbook, docs/takedown.md, done
# the way deploy.sh puts a release up. The one-page notice (deploy/takedown/index.html) goes up into takedown/ beside
# the releases, at the address of each of the site's pages, and goes live in place of the site in one rename of the
# dist link (deploy/release-remote.sh takedown). Every page, d2/, the Korean fonts and download/ stop with it: the
# desktop app's installers and its update feed answer 404 from then on, so no app is offered a build, and an app
# already installed shows nothing for it. The preview at /next/ and the private mirror are removed. The releases stay on
# the server, unserved, so deploy/rollback.sh <build> can put the site back if that's ever allowed. Then Cloudflare's
# cache is purged (through its API with a token in .env.deploy, else by hand in the dashboard, which the script waits
# for), and it checks what players get. The website's run previews, which Caddy serves apart from the site's folder, are
# stopped and disabled with it (deploy/site.md).
#   deploy/takedown.sh            from a person's terminal only, once they type the confirmation
#   deploy/takedown.sh --dry-run  every step printed; it connects to nothing and changes nothing, here or on the server
set -euo pipefail
cd "$(dirname "$0")/.."

dry=
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) dry=1 ;;
    *) echo "Unknown option $1 (--dry-run)" >&2; exit 1 ;;
  esac
  shift
done

# A takedown is the user's call, made at their own terminal, as a live deploy is (docs/release.md, "Who does what"). An
# agent's commands run with no terminal, so they stop here. --dry-run changes nothing, so it runs anywhere.
if [ -z "$dry" ] && [ ! -t 0 ]; then
  echo "A takedown runs only from a person's terminal (docs/takedown.md). --dry-run runs anywhere." >&2
  exit 1
fi

# D2_DEPLOY_HOST (user@host), D2_DEPLOY_KEY (ssh key path) and D2_DEPLOY_DIR come from the git-ignored .env.deploy, and
# with them, when they're set, D2_CF_ZONE and D2_CF_TOKEN: Cloudflare's zone id and a token that may only purge its
# cache (docs/takedown.md, "Ready beforehand"). Neither is ever printed. A dry run without the file shows placeholders.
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
# Only ever this site's own folders.
case "$D2_DEPLOY_DIR" in
  */d2survivors.example/dist) ;;
  *) echo "Refusing to take down $D2_DEPLOY_DIR (expected .../d2survivors.example/dist)" >&2; exit 1 ;;
esac
site=$(dirname "$D2_DEPLOY_DIR")
site_url=${D2_SITE_URL:-https://d2survivors.example}
notice=deploy/takedown/index.html
[ -f "$notice" ] || { echo "No $notice: the notice page is missing" >&2; exit 1; }
# The site's pages (vite.config.ts pages, and public/download/'s): the notice answers at each of their addresses. The
# wiki's at its front page; its other pages (HOR-3880) go with the rest of the build and serve no file.
pages=(index.html play/index.html play/setup.html faq/index.html privacy/index.html legal/index.html leaderboards/index.html wiki/index.html download/index.html)
# What the checks look for on a page: the notice's title.
marker='<title>D2 Survivors has been taken down</title>'
ssh=(ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes)

# A step that changes something: done, or with --dry-run said.
act() { if [ -n "$dry" ]; then echo "  would: $*"; else "$@"; fi; }
step() { printf '\n%s\n' "$*"; }

stage=
if [ -z "$dry" ]; then
  # Never beside a deploy on this machine (deploy.sh's lock): one that finished after this would put the site back.
  lock="$(git rev-parse --git-common-dir)/deploy.lock"
  if ! mkdir "$lock" 2>/dev/null; then
    held=$(cat "$lock/pid" 2>/dev/null || true)
    if [ -n "$held" ] && kill -0 "$held" 2>/dev/null; then
      echo "A deploy is running (pid $held, in $(cat "$lock/dir" 2>/dev/null || echo '?')): stop it (Ctrl-C in its terminal), then run this again" >&2
      exit 1
    fi
    rm -rf "$lock" && mkdir "$lock"
  fi
  echo $$ > "$lock/pid"
  pwd > "$lock/dir"
  trap 'rm -rf "$lock" ${stage:+"$stage"}' EXIT
fi

echo "This takes D2 Survivors down: $site_url becomes a one-page notice, and its installers, the desktop app's update"
echo "feed, the preview at /next/, the private mirror and the run previews stop. The releases stay on"
echo "$D2_DEPLOY_HOST, unserved."
phrase='take down d2survivors.example'
if [ -n "$dry" ]; then
  echo "  would ask: Type \"$phrase\" to go on"
else
  read -r -p "Type \"$phrase\" to go on: " typed || typed=
  if [ "$typed" != "$phrase" ]; then
    echo "Not confirmed: nothing changed" >&2
    exit 1
  fi
fi

step "1. The notice, at each of the site's pages, into $site/takedown/"
if [ -n "$dry" ]; then
  for page in "${pages[@]}"; do echo "  would stage: $notice as takedown/$page"; done
else
  stage=$(mktemp -d)
  for page in "${pages[@]}"; do
    mkdir -p "$stage/$(dirname "$page")"
    cp "$notice" "$stage/$page"
  done
fi
act "${ssh[@]}" "$D2_DEPLOY_HOST" "mkdir -p '$site/takedown'"
act rsync -rlpz --checksum --delete --chmod=D755,F644 -e "${ssh[*]}" "${stage:-<the staged notice>}/" "$D2_DEPLOY_HOST:$site/takedown/"

step "2. The notice live in place of the site, in one rename; the preview and the private mirror removed"
if [ -n "$dry" ]; then
  echo "  would: ${ssh[*]} $D2_DEPLOY_HOST bash -s -- '$site' takedown < deploy/release-remote.sh"
  echo "         (on the server: dist -> takedown, next/ and mirror/ removed, a line in deploys.log, the releases kept)"
else
  "${ssh[@]}" "$D2_DEPLOY_HOST" "bash -s -- '$site' takedown" < deploy/release-remote.sh
fi

step "3. The website's run previews stopped and disabled, so /run/<id> serves nothing (deploy/site.md)"
# /run/<id> (HOR-8691) is Caddy's to its service, not the site's folder, which the swap leaves running. Stopped and
# disabled, so a reboot doesn't start it again; a server without it says so.
preview='if systemctl cat d2s-site-preview.service >/dev/null 2>&1; then systemctl disable --now d2s-site-preview && echo "  Stopped and disabled d2s-site-preview"; else echo "  No d2s-site-preview service on the server: nothing to stop"; fi'
if [ -n "$dry" ]; then
  echo "  would: ${ssh[*]} $D2_DEPLOY_HOST systemctl disable --now d2s-site-preview (if it's installed)"
else
  "${ssh[@]}" "$D2_DEPLOY_HOST" "$preview" || { echo "  WARNING: the run previews didn't stop: ssh in and run systemctl disable --now d2s-site-preview" >&2; stop_failed=1; }
fi

step "4. Cloudflare's cache purged, so no edge keeps serving the site's files"
by_hand=
if [ -n "${D2_CF_ZONE:-}" ] && [ -n "${D2_CF_TOKEN:-}" ]; then
  api="https://api.cloudflare.com/client/v4/zones/$D2_CF_ZONE/purge_cache"
  if [ -n "$dry" ]; then
    echo "  would: curl -X POST $api with {\"purge_everything\":true} (the token from .env.deploy, never on a command line)"
  else
    # The token reaches curl as its config on stdin, never in a command line or the output.
    answer=$(printf 'header = "Authorization: Bearer %s"\n' "$D2_CF_TOKEN" | curl -s -K - -X POST -H 'Content-Type: application/json' --data '{"purge_everything":true}' "$api" || true)
    if printf '%s' "$answer" | grep -Eq '"success"[[:space:]]*:[[:space:]]*true'; then
      echo "  Purged everything"
    else
      echo "  Cloudflare's API didn't purge: $(printf '%s' "$answer" | head -c 300)" >&2
      by_hand=1
    fi
  fi
else
  by_hand=1
fi
if [ -n "$by_hand" ]; then
  where='dash.cloudflare.com: d2survivors.example, Caching, Configuration, Purge Everything'
  if [ -n "$dry" ]; then
    echo "  would ask: purge by hand ($where), then press Enter"
  else
    read -r -p "  Purge it by hand now ($where), then press Enter: " _ || true
  fi
fi

step "5. What players get"
problems=${stop_failed:-0}
if [ -n "$dry" ]; then
  echo "  would check: /, /play/, /faq/, /legal/, /wiki/ and /download/ at $site_url show the notice"
  echo "  would check: download/latest-mac.yml, latest.yml, latest-linux.yml, the .dmg, the .exe and the .AppImage, /next/ and d2/units.json serve no file"
else
  for page in '' play/ faq/ legal/ wiki/ download/; do
    if curl -s "$site_url/$page?takedown=$RANDOM" | grep -qF "$marker"; then
      echo "  OK: /$page shows the notice"
    else
      echo "  WARNING: /$page doesn't show the notice" >&2
      problems=$((problems + 1))
    fi
  done
  # The update feed and the installers past any cache (Cloudflare never caches download/); d2/ as an edge would have
  # kept it, with no query, so a copy left unpurged shows.
  for path in download/latest-mac.yml download/latest.yml download/latest-linux.yml download/D2-Survivors-mac-arm64.dmg download/D2-Survivors-mac-x64.dmg download/D2-Survivors-Setup-win-x64.exe download/D2-Survivors-linux-x64.AppImage next/ d2/units.json; do
    url="$site_url/$path"
    [ "$path" = d2/units.json ] || url="$url?takedown=$RANDOM"
    answer=$(curl -s -o /dev/null -w '%{http_code}' -r 0-0 "$url" || true)
    case "$answer" in
      200 | 206) echo "  WARNING: /$path still answers $answer" >&2; problems=$((problems + 1)) ;;
      000 | '') echo "  WARNING: /$path didn't answer" >&2; problems=$((problems + 1)) ;;
      *) echo "  OK: /$path answers $answer" ;;
    esac
  done
fi

step "6. The rest is by hand, in docs/takedown.md's order"
echo "  - the skill chart, if you published one: delete it"
echo "  - Discord: delete #changelog's webhook (and D2_DISCORD_WEBHOOK in .env.deploy), unpin the chart, post the notice"
echo "  - GitHub: your-org/d2-survivors stays private (gh repo view your-org/d2-survivors --json visibility)"
echo "  - the reply to the rights holder from hello@d2survivors.example: the template is in docs/takedown.md"

if [ -n "$dry" ]; then
  printf '\nDry run: nothing connected to, uploaded or changed\n'
elif [ "$problems" -gt 0 ]; then
  printf '\nTaken down, with %s warning(s) above: see docs/takedown.md\n' "$problems" >&2
else
  printf '\nTaken down: %s shows the notice\n' "$site_url"
fi
