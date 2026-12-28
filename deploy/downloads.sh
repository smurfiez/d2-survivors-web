#!/usr/bin/env bash
# A downloads-only release (docs/release.md, "Desktop-only releases"): since the 20 Nov takedown d2survivors.example answers
# 404 everywhere but /download/ (the desktop app's installers and update feed) and /api/report (deploy/Caddyfile.d2survivors),
# so a release is the installers alone (two for the Mac: Apple silicon's and Intel's, HOR-8713), which deploy/deploy.sh
# can't do (it uploads the website, then checks its pages, the old leaderboard and site.json, all gone). This puts this
# commit's installers, built by npm run desktop:dist, desktop:dist:win and desktop:dist:linux into release/ (each tags
# the commit with its build), live in /download/:
#
#   1. the commit: clean, its changelog folded, a build tag (desktop:dist made it)
#   2. release/: the three feeds (latest-mac.yml, latest.yml, latest-linux.yml) name this build, every file they name is
#      there with their size and sha512 (deploy/feeds.ts check), and both .dmgs are notarized
#   3. the server: not under the full takedown (deploy/takedown.sh's notice)
#   4. PLAY ONLINE, when src/game/online/opening.ts has it on: live's online server answers as live, and the first
#      release with it asks for "open"
#   5. the smoke gate on the game this commit builds (npm run build, tools/smoke.ts): the installers carry the same game
#   6. PLAY ONLINE on: the build's simulation and the sim pack into live's buckets (tools/replay/bundle.ts put live), so
#      live's replay box proves its runs from the first one
#   7. the upload, as a release of its own: releases/<build>.partial staged from the live release's hard links (its
#      page, assets and download/ as they are), this build's files into its download/, the other builds' packages out
#      of it (release-remote.sh downloads; their blockmaps stay), then the dist link swapped in one rename, so an app
#      never reads a half-written feed. The release before stays whole: deploy/rollback.sh puts its download/ back
#   8. the tag pushed, Cloudflare's cache of the changed names purged (or the dashboard step printed)
#   9. what players get: deploy/feeds.ts verify (each feed names the build, every file it names answers with its size,
#      the stable names are this build's, / answers 404), and live's online server answers
#  10. Discord's #changelog told (deploy/announce.ts, as deploy.sh does): the owner's approved patch notes with --notes,
#      else the build's changelog lines. Only with D2_DISCORD_WEBHOOK; a failed post never fails the release
#
# No website build uploaded, no site.json, no wiki or old leaderboard check. The release's line in the server's
# deploys.log says "downloads only".
#   deploy/downloads.sh                       the release, from a person's terminal only
#   deploy/downloads.sh --dry-run             every check and the smoke gate, then what the upload would change; puts,
#                                             uploads, swaps and pushes nothing. Before the installers are built it goes
#                                             on as the build the commit would be, and says what's missing
#   deploy/downloads.sh --notes <file.md>     #changelog gets the owner's approved patch notes, not the raw lines
#   deploy/downloads.sh --skip-smoke "why"    emergencies only: no smoke gate, said in the output and deploys.log
#   deploy/downloads.sh --reuse-smoke         the smoke gate passed on this exact commit and build (its stamp,
#                                             release/smoke-passed, written by a passing smoke, a dry run's too, within 6
#                                             hours) is not played again: said in the output and deploys.log. With no such
#                                             stamp it plays, as ever (live-release.sh's gate 6 asks it after gate 2)
# The short hold (HOR-9080: the owner, 4 Dec, "the online downtime needs to be much much shorter"): the release split in
# two, so only the rename runs while online is held.
#   deploy/downloads.sh --stage               before the hold, players playing: steps 1-6 and 7's upload into
#                                             releases/<build>.partial, then stops. Nothing players get changed: no swap,
#                                             no tag pushed. Its way back: nothing (the .partial is unserved; the next
#                                             stage or activate replaces or prunes it)
#   deploy/downloads.sh --swap                inside the hold (tools/selfhost/update-live.sh --installers runs it): the
#                                             staged upload checked (release-remote.sh staged), the dist swap, the tag,
#                                             the purge, what players get checked. No Discord: #changelog is posted
#                                             after online opens (live-release.sh gate 7). Exits 1 where nothing was
#                                             swapped, 3 where it swapped and a check after found a problem. Its way
#                                             back: deploy/rollback.sh (one rename). --swap --dry-run: the checks alone
#   --rehearsal-site <.../d2survivors.example>    with --stage or --swap: a scratch site folder on the same server in place
#                                             of live's (seeded from live's release by hard links), the simulation put in
#                                             staging's buckets, no tag pushed, no purge, what's served read on the
#                                             server: the morning's rehearsal of the split, nothing players get changed
#   --rehearsal-from <checkout>               with --rehearsal-site: the installers and build of another checkout (a
#                                             release's worktree, its release/ and its build tag), so the split is
#                                             rehearsed from a branch before it's merged; no smoke, no PLAY ONLINE check,
#                                             no simulation put (the release's own run plays those)
set -euo pipefail
cd "$(dirname "$0")/.."

dry=
skip=
reason=
notes=
reuse=
mode=
rehearsal=
from_checkout=
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) dry=1 ;;
    --reuse-smoke) reuse=1 ;;
    --stage | --swap)
      [ -z "$mode" ] || [ "$mode" = "${1#--}" ] || { echo "--stage and --swap are two runs: the upload before the hold, the rename inside it" >&2; exit 1; }
      mode=${1#--}
      ;;
    --rehearsal-from)
      from_checkout=${2:-}
      [ -d "$from_checkout/release" ] || { echo "--rehearsal-from takes a release's checkout, its release/ built" >&2; exit 1; }
      from_checkout=$(cd "$from_checkout" && pwd)
      shift
      ;;
    --rehearsal-site)
      rehearsal=${2:-}
      case "$rehearsal" in /*/d2survivors.example) ;; *) echo "--rehearsal-site takes a scratch site folder on the server, /<path>/d2survivors.example" >&2; exit 1 ;; esac
      shift
      ;;
    --notes)
      notes=${2:-}
      if [ -z "$notes" ] || [ ! -f "$notes" ]; then
        echo 'Name the approved patch notes: --notes <file.md> (deploy/announce.ts reads its format)' >&2
        exit 1
      fi
      shift
      ;;
    --skip-smoke)
      skip=1
      reason=${2:-}
      if [ -z "$reason" ] || [ "${reason#--}" != "$reason" ]; then
        echo 'Say why: --skip-smoke "the reason" (it goes into the server log)' >&2
        exit 1
      fi
      shift
      ;;
    *) echo "Unknown option $1 (--dry-run, --notes <file.md>, --skip-smoke \"why\", --reuse-smoke, --stage, --swap, --rehearsal-site <folder>)" >&2; exit 1 ;;
  esac
  shift
done
if [ -n "$rehearsal" ] && [ -z "$mode" ]; then echo "--rehearsal-site rehearses --stage or --swap" >&2; exit 1; fi
if [ -n "$from_checkout" ] && [ -z "$rehearsal" ]; then echo "--rehearsal-from is a rehearsal's: with --rehearsal-site" >&2; exit 1; fi
# The installers' folder: this checkout's release/, or in a rehearsal the release checkout's it names.
rel_dir=release
[ -z "$from_checkout" ] || rel_dir="$from_checkout/release"
if [ "$mode" = swap ] && { [ -n "$skip" ] || [ -n "$reuse" ]; }; then echo "--swap plays no smoke: --stage did (or reused) it" >&2; exit 1; fi

# A live release is the user's call, made at their own terminal (docs/release.md, "Who does what"). An agent's commands
# run with no terminal, so they stop here. --dry-run changes nothing, so it runs anywhere.
D2S_OWNER_WORD="${D2S_OWNER_WORD:-}"
# Or the owner's written word (D2S_OWNER_WORD, the owner 16 Dec: deploy/live-release.md).
if [ -z "$dry" ] && [ ! -t 0 ] && [ ${#D2S_OWNER_WORD} -lt 20 ]; then
  echo "A downloads-only release runs only from a person's terminal: the user releases (docs/release.md). --dry-run runs anywhere." >&2
  exit 1
fi

# One deploy at a time on this machine, deploy.sh's lock, whichever checkout it runs in.
lock="$(git rev-parse --git-common-dir)/deploy.lock"
if ! mkdir "$lock" 2>/dev/null; then
  held=$(cat "$lock/pid" 2>/dev/null || true)
  if [ -n "$held" ] && kill -0 "$held" 2>/dev/null; then
    echo "Another deploy is running (pid $held, in $(cat "$lock/dir" 2>/dev/null || echo '?')): wait for it to finish" >&2
    exit 1
  fi
  rm -rf "$lock" && mkdir "$lock"
fi
echo $$ > "$lock/pid"
pwd > "$lock/dir"
scratch=
trap 'rm -rf "$lock" ${scratch:+"$scratch"}' EXIT

# D2_DEPLOY_HOST (user@host), D2_DEPLOY_KEY (ssh key path), D2_DEPLOY_DIR come from the git-ignored .env.deploy, and
# D2_CF_ZONE and D2_CF_TOKEN when they're set (a token that may only purge the cache: docs/takedown.md). Never printed.
# shellcheck disable=SC1091
source .env.deploy
: "${D2_DEPLOY_HOST:?set in .env.deploy}" "${D2_DEPLOY_KEY:?set in .env.deploy}" "${D2_DEPLOY_DIR:?set in .env.deploy}"
case "$D2_DEPLOY_DIR" in
  */d2survivors.example/dist) ;;
  *) echo "Refusing to deploy to $D2_DEPLOY_DIR (expected .../d2survivors.example/dist)" >&2; exit 1 ;;
esac
site=$(dirname "$D2_DEPLOY_DIR")
site_url=${D2_SITE_URL:-https://d2survivors.example}
LIVE_API=https://api.d2survivors.example
# The rehearsal (HOR-9080): a scratch site on the same server, never live's, seeded below from live's release.
live_site=$site
if [ -n "$rehearsal" ]; then
  [ "$rehearsal" != "$live_site" ] || { echo "--rehearsal-site is live's own site: a rehearsal never touches it" >&2; exit 1; }
  site=$rehearsal
fi

ssh=(ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes)
# deploy/release-remote.sh on the server, its arguments single-quoted (build numbers and plain notes only).
remote() {
  local quoted=
  for arg in "$@"; do quoted+=" '${arg//\'/}'"; done
  "${ssh[@]}" "$D2_DEPLOY_HOST" "bash -s --${dry:+ --dry-run} '$site'$quoted" < deploy/release-remote.sh
}
step() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
# A check that fails: the release stops, a dry run says so and goes on.
refuse() {
  echo "$*" >&2
  [ -n "$dry" ] || exit 1
  failed=1
}
failed=
printable() { printf '%s' "$1" | tr -c 'A-Za-z0-9 ._:,()/+-' ' '; }

# The smoke gate's stamp: a passing smoke on this commit and build, its time (--reuse-smoke reads it).
smoke_stamp=release/smoke-passed
# What players get, as the server serves it: in a rehearsal its scratch site's dist read on the server (no URL serves it).
served_check() {
  if [ -n "$rehearsal" ]; then remote serves "$build"; else node deploy/feeds.ts verify "$site_url" "$build" release; fi
}
# A scratch site with no release yet starts as a copy of live's live release, by hard links (no space, nothing served):
# the stage clones it as it would live's, and the swap has a release before for its rollback.
# A rehearsal's site is seeded at step 1 from live's newest release before the build rehearsed, so the swap moves dist
# and its rollback has one to go to.

step "1. The commit"
if [ -n "$from_checkout" ]; then
  build=$(git -C "$from_checkout" describe --tags --match 'build/*' --abbrev=0 2>/dev/null | sed 's|^build/||')
  [ -n "$build" ] || { echo "$from_checkout has no build tag: a release's checkout after its gate 2" >&2; exit 1; }
  echo "A rehearsal of $from_checkout's build $build ($(git -C "$from_checkout" rev-parse --short "build/$build")), its installers in $rel_dir: this checkout's commit isn't checked"
  remote seed "$live_site" "$build"
else
  if [ -n "$(git status --porcelain --untracked-files=no -- . ':!.claude')" ]; then
    refuse "Commit first: the installers' build number names a commit, and a changed file makes their build line end in \"+\""
  fi
  if compgen -G 'changes/*.json' >/dev/null; then
    refuse "changes/ still has changelog lines: fold them (node tools/changelog.ts release --next --commit), then build the installers again"
  fi
  build=$(node tools/build-id.ts)
  if [ "$build" = dev ]; then
    # A dry run before the installers are built goes on as the build this commit would be, to show the rest.
    build=$(node tools/build-id.ts --next)
    refuse "This commit has no build tag: build the installers first (npm run desktop:dist, desktop:dist:win, desktop:dist:linux tag it). A dry run goes on as build $build"
  fi
fi
if [ -n "$rehearsal" ] && [ -z "$from_checkout" ]; then remote seed "$live_site" "$build"; fi
# The build as the app's version (tools/version.ts semver): 20261121.1 is 2026.1121.1.
echo "Build $build ($(git rev-parse --short HEAD)), app version ${build:0:4}.$((10#${build:4:4})).${build#*.}"

online=
if grep -Eqs '^export const ONLINE_OPEN: boolean = true;' src/game/online/opening.ts; then online=1; fi
# A rehearsal of another checkout's installers checks no PLAY ONLINE, plays no smoke and puts no simulation: the
# release's own run does (--rehearsal-from).
[ -z "$from_checkout" ] || online=

if [ "$mode" = swap ]; then
  # Inside the hold (HOR-9080): nothing built, played or uploaded here, only what --stage left renamed in. Every check
  # that can run before the hold ran in --stage; this asks the server once more what it holds.
  [ -z "$failed" ] || { echo "Nothing swapped: this commit isn't the release's (above)" >&2; exit 1; }
  step "2. What --stage left on the server"
  remote staged "$build" || { echo "Nothing swapped: build $build isn't staged (deploy/downloads.sh --stage first)" >&2; exit 1; }
  if [ "$("${ssh[@]}" "$D2_DEPLOY_HOST" "readlink '$site/dist'" || true)" = takedown ]; then echo "Nothing swapped: the full takedown notice is live (docs/takedown.md)" >&2; exit 1; fi
  note=$(cat "release/staged-$build" 2>/dev/null || echo "downloads only")
  note="$note. staged before the hold, swapped in it"
  step "3. The swap: dist to releases/$build, one rename"
  if [ -n "$dry" ]; then
    remote activate "$build" "$note"
    echo "Dry run of the swap of build $build: it's staged, nothing renamed"
    exit 0
  fi
  remote activate "$build" "$note" || { echo "Nothing swapped: the server's activate failed (above); dist is as it was" >&2; exit 1; }
  [ -n "$rehearsal" ] || git push -q origin "refs/tags/build/$build" || echo "The tag build/$build didn't push: git push origin refs/tags/build/$build" >&2
  echo "Build $build's installers are live on $D2_DEPLOY_HOST${rehearsal:+ (the rehearsal site $site)} ($note)"
else
step "2. The installers in release/"
installers=1
if ! node deploy/feeds.ts check "$rel_dir" "$build"; then
  installers=
  refuse "$rel_dir/ isn't build $build's three installers: nothing changed"
fi
# Every .dmg the Mac's feed names: Apple silicon's and Intel's (HOR-8713), each notarized.
if [ -n "$installers" ]; then
  for dmg in $(sed -n 's/^ *- url: *//p' "$rel_dir/latest-mac.yml" 2>/dev/null | tr -d "'\"\r" | grep '\.dmg$' || true); do
    if [ ! -f "$rel_dir/$dmg" ]; then
      refuse "release/$dmg is missing: npm run desktop:dist makes it"
    elif ! xcrun stapler validate -q "$rel_dir/$dmg"; then
      refuse "release/$dmg isn't notarized (no stapled ticket): build it again with the notary profile (desktop/dist.ts)"
    else
      echo "release/$dmg is notarized"
    fi
  done
fi

step "3. The server"
if [ "$("${ssh[@]}" "$D2_DEPLOY_HOST" "readlink '$site/dist'" || true)" = takedown ]; then
  refuse "The full takedown notice is live (docs/takedown.md): /download/ isn't served. Nothing goes up until a person puts a build back with deploy/rollback.sh <build>"
fi
remote status

step "4. PLAY ONLINE"
if [ -n "$from_checkout" ]; then echo "None: a rehearsal of $from_checkout's installers (its release plays online by its own switch)"; fi
if [ -n "${VITE_ONLINE:-}" ]; then
  refuse "VITE_ONLINE is set: a rehearsal's (opening day's, 22 Nov). A release plays online by src/game/online/opening.ts alone: unset it"
fi
if [ -z "$online" ]; then
  echo "Off in this build (src/game/online/opening.ts): no simulation goes to live's buckets"
else
  echo "On in this build, on $LIVE_API"
  if ! curl -fsS --max-time 15 "$LIVE_API/health" | grep -q '"environment":"live"'; then
    refuse "Live's online server doesn't answer $LIVE_API/health as live: update it first (tools/selfhost/update-live.sh, deploy/selfhost.md)"
  else
    echo "$LIVE_API/health answers as live"
  fi
  # The site's build.json is gone with the pages: the build live's feed names says whether PLAY ONLINE is out already.
  was=$(node deploy/feeds.ts live-build "$site_url" || echo none)
  if [ "$was" = none ] || ! git show "build/$was:src/game/online/opening.ts" 2>/dev/null | grep -Eq '^export const ONLINE_OPEN: boolean = true;'; then
    echo "The installers live now (build $was) don't play online: this release opens PLAY ONLINE to every desktop app that updates"
    if [ -z "$dry" ]; then
      read -r -p 'Open PLAY ONLINE to every player? Only on the owner'"'"'s word. Type "open": ' answer || answer=
      [ "$answer" = open ] || { echo "Stopped: nothing changed." >&2; exit 1; }
    else
      echo '  would ask: Type "open"'
    fi
  fi
fi

step "5. The smoke gate on this commit's game"
note="downloads only"
# --reuse-smoke (HOR-9080): a smoke that passed on this very commit and build, within 6 hours, isn't played again (the
# release's gate 2 played it in its dry run: about 17 minutes, the most of gate 6's). Anything else plays it.
reused=
if [ -n "$reuse" ] && [ -z "$skip" ]; then
  s_commit=; s_at=0; s_build=
  [ ! -f "$smoke_stamp" ] || read -r s_commit s_at s_build < "$smoke_stamp" || true
  if [ -z "$failed" ] && [ "$s_commit" = "$(git rev-parse HEAD)" ] && [ "$s_build" = "$build" ] && [[ "$s_at" =~ ^[0-9]+$ ]] && [ $(( $(date +%s) - s_at )) -le 21600 ]; then
    reused="passed on $(git rev-parse --short HEAD) at $(date -r "$s_at" +%H:%M 2>/dev/null || date -d "@$s_at" +%H:%M)"
  else
    echo "--reuse-smoke: no smoke passed on this commit and build in the last 6 hours ($smoke_stamp: $([ -n "$s_commit" ] && echo "${s_commit:0:9}, build $s_build" || echo none)): it plays"
  fi
fi
if [ -n "$skip" ]; then
  printf '\033[1;31mSMOKE GATE SKIPPED: %s\033[0m\n' "$reason" >&2
  note="$note. smoke gate skipped: $(printable "$reason")"
elif [ -n "$from_checkout" ]; then
  echo "None: a rehearsal of $from_checkout's installers (the release's own gates 2 and 6 play its smoke)"
  note="$note. a rehearsal, no smoke"
elif [ -n "$reused" ]; then
  printf '\033[1mSMOKE GATE: %s (%s), not played again (--reuse-smoke)\033[0m\n' "$reused" "$smoke_stamp"
  note="$note. smoke gate $reused, not played again"
else
  # What the gate plays: the game the installers carry, built here as the website was, with the extracted files and
  # the landing's screenshots it reads (deploy.sh's checks).
  [ -f public/d2/units.json ] || { echo "public/d2 is empty: the smoke gate plays it (tools/extract.ts, or a link to the main checkout's)" >&2; exit 1; }
  node tools/extract-check.ts public/d2 || { echo "public/d2 is older than this build: extract what it names again (docs/release.md)" >&2; exit 1; }
  for shot in $(grep -o '\./landing/[a-z-]*\.webp' index.html | cut -c3- | sort -u); do
    [ -f "public/$shot" ] || { echo "public/$shot is missing: node tools/landing-shots.ts, or a link to the main checkout's public/landing" >&2; exit 1; }
  done
  rm -rf dist
  D2_BUILD_ID="$build" npm run build
  grep -q "\"build\": *\"$build " dist/build.json || { echo "dist/build.json doesn't name build $build" >&2; exit 1; }
  if { [ -n "$online" ] && ! grep -q '"online":true' dist/build.json; } || { [ -z "$online" ] && grep -q '"online":true' dist/build.json; }; then
    echo "dist/build.json's PLAY ONLINE isn't the switch's (src/game/online/opening.ts): nothing changed" >&2
    exit 1
  fi
  if ! node tools/smoke.ts --dist dist; then
    echo "The smoke gate failed: nothing changed. Fix it, or in an emergency --skip-smoke \"why\"." >&2
    exit 1
  fi
  # Its stamp, for a run after it on the same commit (--reuse-smoke): only a clean tree's, the commit its game.
  if [ -z "$(git status --porcelain --untracked-files=no -- . ':!.claude')" ]; then
    mkdir -p release && printf '%s %s %s\n' "$(git rev-parse HEAD)" "$(date +%s)" "$build" > "$smoke_stamp"
  fi
fi

if [ -n "$online" ] && [ -n "$rehearsal" ]; then
  step "6. The simulation and the sim pack into staging's buckets (a rehearsal: live's untouched)"
  node tools/replay/bundle.ts put staging ${dry:+--dry-run}
elif [ -n "$online" ]; then
  step "6. The simulation and the sim pack into live's buckets"
  # Before the installers go up, so live's server takes their runs from the first one; checked against what it then
  # serves (bundle.ts check live). A failure stops here, /download/ untouched. The server live runs before the release
  # ignores a newer build's kit, so with --stage this goes before the hold (HOR-9080).
  node tools/replay/bundle.ts put live --id "$build" ${dry:+--dry-run}
  # And the tables the server's save actions roll from (online/tables.ts: itemstats.json, hirelings.json, warlock.json),
  # this extraction's: a gamble or Charsi's stock of a unique whose row live's tables lack (HOR-9458's, the Warlock's
  # grimoires) came out with no stats. No release put them before HOR-4429; opening day did, once. Safe under the Worker
  # before it: its rules read the same tables, with rows it doesn't roll.
  node online/tables.ts live ${dry:+--dry-run}
else
  step "6. The simulation: none (PLAY ONLINE off)"
fi

step "7. The upload, as release $build: staged from the live release, its download/ this build's, then the swap"
scratch=$(mktemp -d)
staged=$scratch/download
if [ -n "$dry" ]; then
  if [ -n "$installers" ]; then
    node deploy/feeds.ts stage "$rel_dir" "$build" "$staged"
    echo "Against the live release's download/ (no --delete: the other builds' packages go in the next step):"
    rsync -rlpz --checksum --stats --dry-run -i -e "${ssh[*]}" "$staged/" "$D2_DEPLOY_HOST:$site/dist/download/"
  else
    echo "No upload to show: release/ isn't build $build's installers (step 2)"
  fi
  remote downloads "$build"
  if [ "$mode" = stage ]; then echo "--stage stops here: the swap is deploy/downloads.sh --swap, inside the hold"; else remote activate "$build" "$note"; fi
  echo "Step 10, Discord's #changelog, once live:"
  node deploy/announce.ts "$build" ${notes:+--notes "$notes"} --dry-run | tail -1
  echo
  if [ -n "$failed" ]; then
    echo "Dry run of build $build: a check above would stop the release. Nothing put, uploaded or changed" >&2
    exit 1
  fi
  echo "Dry run of build $build: nothing put, uploaded or changed"
  exit 0
fi
node deploy/feeds.ts stage "$rel_dir" "$build" "$staged"
remote stage "$build"
rsync -rlpz --checksum --stats -e "${ssh[*]}" "$staged/" "$D2_DEPLOY_HOST:$site/releases/$build.partial/download/"
remote downloads "$build"
if [ "$mode" = stage ]; then
  # Before the hold, players playing (HOR-9080): uploaded, not live. What the swap's deploys.log line says, kept here.
  mkdir -p release && printf '%s\n' "$note" > "release/staged-$build"
  echo
  printf '\033[1;32mSTAGED: build %s uploaded into %s/releases/%s.partial%s; nothing players get changed (no swap, no tag pushed).\033[0m\n' "$build" "$([ -n "$rehearsal" ] && echo "$site" || echo "the server's site")" "$build" "${rehearsal:+ (a rehearsal)}"
  echo "The swap, inside the hold: tools/selfhost/update-live.sh --installers $build (it runs deploy/downloads.sh --swap$([ -z "$rehearsal" ] || echo " --rehearsal-site $site")), or by hand deploy/downloads.sh --swap"
  exit 0
fi
remote activate "$build" "$note"
git push -q origin "refs/tags/build/$build" || echo "The tag build/$build didn't push: git push origin refs/tags/build/$build" >&2
echo "Build $build's installers are live on $D2_DEPLOY_HOST ($note)"

fi

step "8. Cloudflare's cache of the names that changed"
# It never kept /download/'s feeds and stable names (Caddy says no-cache), and this build's packages are new names:
# purged anyway, so no edge can hand an app the feed before.
urls=()
for name in latest-mac.yml latest.yml latest-linux.yml D2-Survivors-mac-arm64.dmg D2-Survivors-mac-x64.dmg D2-Survivors-Setup-win-x64.exe D2-Survivors-linux-x64.AppImage ''; do
  urls+=("\"$site_url/download/$name\"")
done
body="{\"files\":[$(IFS=,; echo "${urls[*]}")]}"
purged=
if [ -n "$rehearsal" ]; then
  echo "None: a rehearsal (its site isn't served)"
  purged=1
elif [ -n "${D2_CF_ZONE:-}" ] && [ -n "${D2_CF_TOKEN:-}" ]; then
  # The token reaches curl as its config on stdin, never in a command line or the output (takedown.sh's way).
  answer=$(printf 'header = "Authorization: Bearer %s"\n' "$D2_CF_TOKEN" | curl -s -K - -X POST -H 'Content-Type: application/json' --data "$body" "https://api.cloudflare.com/client/v4/zones/$D2_CF_ZONE/purge_cache" || true)
  if printf '%s' "$answer" | grep -Eq '"success"[[:space:]]*:[[:space:]]*true'; then
    echo "Purged /download/'s feeds, stable names and page"
    purged=1
  else
    echo "Cloudflare's API didn't purge: $(printf '%s' "$answer" | head -c 300)" >&2
  fi
fi
if [ -z "$purged" ]; then
  echo "Purge by hand: dash.cloudflare.com, d2survivors.example, Caching, Configuration, Custom Purge, URL, these:"
  for name in latest-mac.yml latest.yml latest-linux.yml D2-Survivors-mac-arm64.dmg D2-Survivors-mac-x64.dmg D2-Survivors-Setup-win-x64.exe D2-Survivors-linux-x64.AppImage ''; do
    echo "  $site_url/download/$name"
  done
  echo "(Not urgent: the edge doesn't keep them. The checks below ask as the apps do.)"
fi

step "9. What players get"
problems=0
served_check || problems=1
if [ -n "$online" ] && [ -z "$rehearsal" ]; then
  if curl -fsS --max-time 15 "$LIVE_API/health" | grep -q '"environment":"live"'; then
    echo "  OK: $LIVE_API/health answers as live"
  else
    echo "  WARNING: $LIVE_API/health doesn't answer as live" >&2
    problems=1
  fi
fi
if [ "$mode" = swap ]; then
  # #changelog is posted after online opens (deploy/live-release.sh gate 7), never from inside the hold.
  echo
  if [ "$problems" != 0 ]; then
    echo "SWAPPED, with the problems above: build $build's installers are live. The way back: deploy/rollback.sh (one rename)" >&2
    exit 3
  fi
  echo "SWAPPED: build $build's installers and feeds are live, checked. Discord's #changelog: after the open (deploy/live-release.sh --from 7). The way back: deploy/rollback.sh"
  exit 0
fi
step "10. Discord's #changelog"
# As deploy.sh does (21 Nov: the first downloads-only release posted nothing, and the owner had to ask). The dry run
# said above what it would post.
D2_DISCORD_WEBHOOK="${D2_DISCORD_WEBHOOK:-}" node deploy/announce.ts "$build" ${notes:+--notes "$notes"} || echo "announce: not posted" >&2
echo
if [ "$problems" != 0 ]; then
  echo "Build $build is live with the warnings above. To put the installers before back: deploy/rollback.sh" >&2
else
  echo "Build $build: the three installers and feeds are live, checked. To put the ones before back: deploy/rollback.sh"
fi
if [ -n "$online" ]; then
  echo "Next, on the owner's word (docs/release.md, \"Desktop-only releases\"): npm run online:mod -- open --env live --reason \"opening day\""
fi
if [ -n "$(git log --format=%h "origin/$(git rev-parse --abbrev-ref HEAD)..HEAD" 2>/dev/null)" ]; then
  echo "Push the branch too: it has commits (the changelog's) origin doesn't"
fi
exit "$problems"
