#!/usr/bin/env bash
# Builds the game, plays it through the smoke gate, and makes it the live site on the VPS as a release of its own
# (HOR-512; the whole process is docs/release.md). Only ever writes inside the site's folder on the server, the parent
# of $D2_DEPLOY_DIR (deploy/release-remote.sh has the layout); serving it is enable-site.sh's job.
#
# The smoke gate plays the build with this checkout's public/d2, and then every file of Blizzard's comes out of it: no
# release and no preview holds Diablo II's files or D2R's fonts, whatever site.json says (LEGAL.md, docs/takedown.md).
#   deploy/deploy.sh                       the changelog folded, built, smoke-tested, tagged, uploaded, live
#   deploy/deploy.sh --dry-run             built and smoke-tested, then what the upload would change; tags, commits
#                                          and writes nothing
#   deploy/deploy.sh --skip-smoke "why"    emergencies only: no smoke gate, said in the output, the build's tag and the
#                                          server's deploys.log
#   deploy/deploy.sh --preview             this branch's build at d2survivors.example/next/, for the playtest; the live site,
#                                          its download/ and the build tags untouched
#   deploy/deploy.sh --preview --keep <dir>
#                                          built and through its smoke gate now, kept whole in <dir>; nothing uploaded
#                                          (deploy/beta.sh's first gate, HOR-7810: a build that fails, fails before
#                                          anyone is warned or online shut)
#   deploy/deploy.sh --preview --publish <dir>
#                                          a build kept so put at /next/ as it is: never built again, no gate again
#                                          (it passed)
#
# PLAY ONLINE (HOR-7540): a release plays online on live's server once src/game/online/opening.ts ONLINE_OPEN is true,
# the one switch for opening day (docs/release.md, "Opening day"). Then, before anything is built, live's online server
# must answer, and the first release that opens it asks for "open"; and after the tag, before the site goes live, the
# build's simulation and the game data's sim pack go into live's buckets (tools/replay/bundle.ts put live, HOR-7464),
# so no player's run is refused for a build the server can't replay. VITE_ONLINE in the environment is a rehearsal's
# (opening day's, 22 Nov) and refused here for a release.
set -euo pipefail
cd "$(dirname "$0")/.."

# One deploy at a time on this machine, whichever checkout it runs in (18 Oct: a second one rebuilt dist/ under the
# first's smoke gate, which failed on the files it had taken away). A lock left by one that died is taken over.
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
trap 'rm -rf "$lock"' EXIT

dry=
preview=
skip=
reason=
keep_dir=
publish=
# Where a preview goes: next/, the beta's /next/ (the candidate's /candidate/ was retired on 19 Dec 2026, HOR-9552).
to=next
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) dry=1 ;;
    --preview) preview=1 ;;
    --skip-smoke)
      skip=1
      reason=${2:-}
      if [ -z "$reason" ] || [ "${reason#--}" != "$reason" ]; then
        echo 'Say why: --skip-smoke "the reason" (it goes into the tag and the server log)' >&2
        exit 1
      fi
      shift
      ;;
    --to)
      case "${2:-}" in next) to=$2 ;; *) echo "--to takes next" >&2; exit 1 ;; esac
      shift
      ;;
    --keep | --publish)
      [ -n "${2:-}" ] && [ "${2#--}" = "$2" ] || { echo "$1 takes the kept build's folder" >&2; exit 1; }
      if [ "$1" = --keep ]; then keep_dir=$2; else publish=$2; fi
      shift
      ;;
    *) echo "Unknown option $1 (--dry-run, --preview, --to next, --keep <dir>, --publish <dir>, --skip-smoke \"why\")" >&2; exit 1 ;;
  esac
  shift
done
if { [ -n "$keep_dir" ] || [ -n "$publish" ]; } && { [ -z "$preview" ] || { [ -n "$keep_dir" ] && [ -n "$publish" ]; }; }; then
  echo "--keep and --publish are the preview's, one at a time (--preview --keep <dir>, then --preview --publish <dir>)" >&2
  exit 1
fi
if [ "$to" != next ] && [ -z "$preview" ]; then
  echo "--to is the preview's (--preview --to next)" >&2
  exit 1
fi

# A live release is the user's call, made at their own terminal (docs/release.md, "Who does what"). An agent's commands
# run with no terminal, so they stop here: on 18 Oct a session fixing one report released and deployed 20261018.7 by
# itself. --dry-run and --preview change nothing players see, so they run anywhere.
if [ -z "$dry" ] && [ -z "$preview" ] && [ ! -t 0 ]; then
  echo "A live deploy runs only from a person's terminal: the user releases (docs/release.md). --dry-run and --preview run anywhere." >&2
  exit 1
fi

# D2_DEPLOY_HOST (user@host), D2_DEPLOY_KEY (ssh key path), D2_DEPLOY_DIR come from the git-ignored .env.deploy.
source .env.deploy
: "${D2_DEPLOY_HOST:?set in .env.deploy}" "${D2_DEPLOY_KEY:?set in .env.deploy}" "${D2_DEPLOY_DIR:?set in .env.deploy}"

# rsync --delete is only safe aimed at this site's own folders.
case "$D2_DEPLOY_DIR" in
  */d2survivors.example/dist) ;;
  *) echo "Refusing to deploy to $D2_DEPLOY_DIR (expected .../d2survivors.example/dist)" >&2; exit 1 ;;
esac
site=$(dirname "$D2_DEPLOY_DIR")

if [ ! -f public/d2/units.json ]; then
  echo "public/d2 is empty: run tools/extract.ts first" >&2
  exit 1
fi
# An extraction older than what this build reads (HOR-2987): its set items' rows, which the game reads from the
# hosted itemstats.json, or the Druid's vine pods. The preview serves the live site's d2/ instead.
if [ -z "$preview" ] && ! node tools/extract-check.ts public/d2; then
  echo "public/d2 is older than this build: extract what it names again (docs/release.md)" >&2
  exit 1
fi
# D2R's Warlock (HOR-4429): a release's extraction is a D2R one that has him, so bundle.ts puts the D2R sim pack beside
# the classic one and online/tables.ts his rows. A classic extraction passes extract-check (it writes him as not
# installed), and would leave every D2R player's run refused `no_simulation` (docs/release.md, "The online server's
# simulations").
if [ -z "$preview" ] && ! node -e 'process.exit(JSON.parse(require("fs").readFileSync("public/d2/warlock.json","utf8")).installed === true ? 0 : 1)' 2>/dev/null; then
  echo "public/d2 has no Warlock: a release's extraction is from a Diablo II: Resurrected install that has him (node tools/extract.ts \"<D2R folder>\")" >&2
  exit 1
fi
# The landing's screenshots (never committed, HOR-730): every one its hooks and gallery name (HOR-4052).
for shot in $(grep -o '\./landing/[a-z-]*\.webp' index.html | cut -c3- | sort -u); do
  if [ ! -f "public/$shot" ]; then
    echo "public/$shot is missing: run node tools/landing-shots.ts (--only <scene>) first" >&2
    exit 1
  fi
done

ssh=(ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes)
# deploy/release-remote.sh on the server, its arguments single-quoted (build numbers and plain notes only).
remote() {
  local quoted=
  for arg in "$@"; do quoted+=" '${arg//\'/}'"; done
  "${ssh[@]}" "$D2_DEPLOY_HOST" "bash -s --${dry:+ --dry-run} '$site'$quoted" < deploy/release-remote.sh
}
# The smoke gate (tools/smoke.ts) on the build in dist/: a failure stops the deploy here.
smoke() {
  if [ -n "$skip" ]; then
    printf '\n\033[1;31mSMOKE GATE SKIPPED: %s\033[0m\n\n' "$reason" >&2
    return
  fi
  if ! node tools/smoke.ts --dist dist "$@"; then
    echo "The smoke gate failed: nothing deployed. Fix it, or in an emergency --skip-smoke \"why\" (docs/release.md)." >&2
    exit 1
  fi
}
# The site's pages (HOR-730): the landing at the root and the game at play/, each always asked again, and the game's
# page and build.json never stored (HOR-2079: a restored tab ran a build replaced hours before). The server's Caddyfile
# must say so before a build goes up, or a browser may keep an old game page that names bundles the deploy removed:
# deploy/update-site.sh puts deploy/Caddyfile.d2survivors live. Read-only here.
caddy_ready() {
  if ! "${ssh[@]}" "$D2_DEPLOY_HOST" "grep -q '@play path /play/ /play/index.html /build.json' /etc/caddy/Caddyfile"; then
    echo "The server's Caddyfile doesn't keep /play/ and build.json unstored yet: run deploy/update-site.sh first (docs/release.md)" >&2
    [ -n "$dry" ] || exit 1
  fi
}
# A takedown (deploy/takedown.sh, docs/takedown.md) holds until a person puts a build back with deploy/rollback.sh: no
# deploy or preview brings the game back by itself. Checked before anything is built (a preview uploads before any
# server command runs); release-remote.sh's stage and preview refuse too. Read-only here.
not_taken_down() {
  if [ "$("${ssh[@]}" "$D2_DEPLOY_HOST" "readlink '$site/dist'" || true)" = takedown ]; then
    echo "The site is taken down (docs/takedown.md): nothing goes up until a person puts a build back with deploy/rollback.sh <build>" >&2
    [ -n "$dry" ] || exit 1
  fi
}
# PLAY ONLINE in this release (HOR-7540): the committed switch, src/game/online/opening.ts. The build's own build.json
# says the same once it's built (vite.config.ts `online`), checked below.
online=
if grep -Eq '^export const ONLINE_OPEN: boolean = true;' src/game/online/opening.ts; then online=1; fi
LIVE_API=https://api.d2survivors.example
# A release with PLAY ONLINE on needs live's online server answering as live, and the first one asks for opening day by
# name (the live site's build.json has no `online` yet). Read-only: two GETs.
online_ready() {
  if [ -n "${VITE_ONLINE:-}" ]; then
    echo "VITE_ONLINE is set: a rehearsal's (opening day's, 22 Nov). A release plays online by src/game/online/opening.ts alone: unset it" >&2
    [ -n "$dry" ] || exit 1
  fi
  if [ -z "$online" ]; then
    echo "PLAY ONLINE: off in this release (src/game/online/opening.ts)"
    return
  fi
  echo "PLAY ONLINE: on in this release, on $LIVE_API"
  if ! curl -fsS --max-time 15 "$LIVE_API/health" | grep -q '"environment":"live"'; then
    echo "Live's online server doesn't answer $LIVE_API/health as live: update it first (tools/selfhost/update-live.sh, deploy/selfhost.md)" >&2
    [ -n "$dry" ] || exit 1
  fi
  if ! curl -fsS --max-time 15 https://d2survivors.example/build.json | grep -q '"online":true'; then
    echo "The live site doesn't play online yet: this release opens it (docs/release.md, \"Opening day\")."
    if [ -z "$dry" ]; then
      read -r -p 'Open PLAY ONLINE to every player? Only on the owner'"'"'s word. Type "open": ' answer
      [ "$answer" = open ] || { echo "Stopped: nothing built." >&2; exit 1; }
    fi
  fi
}
# The note a skipped gate or check leaves: printable characters only, as it travels in a remote command line.
printable() { printf '%s' "$1" | tr -c 'A-Za-z0-9 ._:,()/+-' ' '; }
# Out of a build once its smoke gate has played it: every file of Blizzard's (Diablo II's extraction, D2R's fonts).
drop_game_files() { rm -rf "${1:?}/d2" "$1/fonts-ko" "$1/fonts-zh" "$1/fonts-zh-tw"; }
note=
if [ -n "$skip" ]; then note="smoke gate skipped: $(printable "$reason")"; fi

if [ -n "$preview" ]; then
  # ---- The preview: this branch at /next/ ------------------------------------------------------------------------------
  branch=$(git rev-parse --abbrev-ref HEAD)
  commit=$(git rev-parse --short HEAD)
  label="preview/${branch//\//-}-$commit"
  caddy_ready
  not_taken_down
  if [ -n "$publish" ]; then
    # A build kept by --keep (deploy/beta.sh, HOR-7810): put up as it is, its label its own. Built and gated already.
    [ -f "$publish/preview.json" ] && [ -f "$publish/index.html" ] || { echo "No kept build in $publish (deploy/deploy.sh --preview --keep $publish makes one)" >&2; exit 1; }
    # Built for its folder's path (HOR-7872): a /next/ build's pages name /next/'s files.
    built_to=$(sed -n 's/.*"to": *"\([a-z]*\)".*/\1/p' "$publish/preview.json")
    [ "${built_to:-next}" = "$to" ] || { echo "$publish was built for /${built_to:-next}/, not /$to/: publish it with --to ${built_to:-next}" >&2; exit 1; }
    label=$(sed -n 's/.*"label": "\([^"]*\)".*/\1/p' "$publish/preview.json")
    out=$publish
  else
    out=dist
    rm -rf dist
    npx tsc
    # Built for /next/, its storage its own (src/game/previewStorage.ts).
    D2_BUILD_ID="preview $branch" VITE_D2_BASE=/d2/ VITE_PREVIEW=1 npx vite build --base "/$to/"
    # Its NEWS: the lines waiting in changes/, as the build they'd ship in.
    node tools/changelog.ts release "$(node tools/build-id.ts --next)" --out dist/changelog.json || echo "The preview's NEWS shows main's changelog only" >&2
    printf '{ "label": "%s", "branch": "%s", "commit": "%s", "d2": "live", "to": "%s", "built": "%s" }\n' "$label" "$branch" "$commit" "$to" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > dist/preview.json
    smoke --base "/$to/"
    drop_game_files dist
    if [ -n "$keep_dir" ]; then
      rm -rf "$keep_dir"
      mkdir -p "$(dirname "$keep_dir")"
      mv dist "$keep_dir"
      echo "Preview $label built and through its smoke gate, kept in $keep_dir: nothing uploaded (deploy/deploy.sh --preview$([ "$to" = next ] || echo " --to $to") --publish $keep_dir puts it up)"
      exit 0
    fi
  fi
  [ -n "$dry" ] || "${ssh[@]}" "$D2_DEPLOY_HOST" "mkdir -p '$site/$to' && rm -rf '$site/$to/d2'"
  # Its bundles first, beside the last previews' (HOR-7641): a tab open on an earlier preview still finds the bundles its
  # page names, and the new pages never name one not up yet. -t keeps each file's build time, so the ones no preview of
  # the last two days built go, and a bundle this build shares with the one before is kept as this build's.
  rsync -rlptz --checksum --stats ${dry:+--dry-run} -e "${ssh[*]}" "$out/assets/" "$D2_DEPLOY_HOST:$site/$to/assets/"
  # Then the rest. Never d2/ (a build kept from before drop_game_files may hold one), download/ (the live site's installers and
  # update feed), nor assets/ (above).
  rsync -rlpz --checksum --delete --exclude=/d2/ --exclude=/download/ --exclude=/assets/ --stats ${dry:+--dry-run} -e "${ssh[*]}" "$out/" "$D2_DEPLOY_HOST:$site/$to/"
  [ -n "$dry" ] || "${ssh[@]}" "$D2_DEPLOY_HOST" "find '$site/$to/assets' -type f -mtime +2 -delete"
  if [ "$to" = next ]; then remote preview "$label"; else remote preview "$label" "$to"; fi
  echo "Preview $label${dry:+ (dry run)}: https://d2survivors.example/$to/"
  exit 0
fi

# ---- A release ---------------------------------------------------------------------------------------------------------
if [ -z "$dry" ] && [ -n "$(git status --porcelain --untracked-files=no -- . ':!.claude')" ]; then
  echo "Commit first: a build number names a commit" >&2
  exit 1
fi
caddy_ready
not_taken_down
online_ready
# The wiki's written pages (HOR-3882): each names the code its rules explain and the commit it was checked against. A
# page whose code changed since is read against the change and rewritten before a release (docs/release.md), so players
# never read a rule the build no longer has. A dry run only says which.
if ! node tools/wiki/stale.ts --check; then
  if [ -z "$dry" ]; then
    echo "The wiki has stale pages: rewrite them against their changes, then node tools/wiki/stale.ts --mark <file> (docs/release.md, \"The wiki\")" >&2
    exit 1
  fi
fi

# Every deploy is a numbered build (tools/build-id.ts): the commit's own, or the day's next.
tagged=$(node tools/build-id.ts)
build=$(node tools/build-id.ts --next)
# The tickets' changelog lines (changes/*.json) fold into the build's entry, committed, before anything is built.
if compgen -G 'changes/*.json' >/dev/null; then
  if [ "$tagged" != dev ]; then
    echo "This commit is build $tagged already (desktop:dist tagged it?), but changes/ still has lines for it: fold them first (node tools/changelog.ts release --next --commit), then build the installers again" >&2
    exit 1
  fi
  if [ -n "$dry" ]; then node tools/changelog.ts release "$build" --dry-run; else node tools/changelog.ts release "$build" --commit; fi
  [ -n "$dry" ] || build=$(node tools/build-id.ts --next)
fi

rm -rf dist
D2_BUILD_ID="$build" npm run build
# build.json, which open pages ask for to hear of this build (HOR-2079): it must name it.
if ! grep -q "\"build\": *\"$build " dist/build.json 2>/dev/null; then
  echo "dist/build.json doesn't name build $build: open tabs wouldn't hear of it" >&2
  exit 1
fi
# The build plays online as the switch says, never otherwise (a stray VITE_ONLINE, a stale switch read).
if { [ -n "$online" ] && ! grep -q '"online":true' dist/build.json; } || { [ -z "$online" ] && [ -z "$dry" ] && grep -q '"online":true' dist/build.json; }; then
  echo "dist/build.json's PLAY ONLINE isn't the switch's (src/game/online/opening.ts): nothing deployed" >&2
  exit 1
fi
smoke
drop_game_files dist
# Only a build that passed is numbered: the tag, and with a skipped gate the note saying so.
if [ -z "$dry" ]; then
  tagged=$(node tools/build-id.ts --tag ${note:+--note "$note"})
  if [ "$tagged" != "$build" ]; then
    echo "Built as $build but tagged $tagged: deploy again" >&2
    exit 1
  fi
fi

# PLAY ONLINE on (HOR-7540, HOR-7464): this build's simulation and the game data's sim pack into live's private buckets
# before the site goes live, so live's server takes its players' runs from the first one. The put is checked against
# what live's server then serves (HOR-7718: R2 holds exactly it, served under the build's id). A failure stops the
# deploy here, the site untouched. A dry run makes them and says where they'd go.
if [ -n "$online" ]; then
  node tools/replay/bundle.ts put live --id "$build" ${dry:+--dry-run}
  # And the tables the server's save actions roll from (online/tables.ts: itemstats.json, hirelings.json, warlock.json),
  # this extraction's: a gamble or Charsi's stock of a unique whose row live's tables lack (HOR-9458's, the Warlock's
  # grimoires) came out with no stats. No release put them before HOR-4429; opening day did, once.
  node online/tables.ts live ${dry:+--dry-run}
fi

# The desktop app's packages (npm run desktop:dist, desktop:dist:win and desktop:dist:linux, in the git-ignored
# release/) go up under download/. The installers under fixed names, where the website's download buttons link them
# (HOR-148, HOR-1602); the files the installed apps update from (HOR-186) under their own: latest-mac.yml and the .zip
# it names for a Mac, latest.yml and the setup .exe it names for Windows, latest-linux.yml and the .AppImage it names
# for Linux (an AppImage is the app itself, and updates itself in place). They hold no Blizzard file
# (desktop/verify-package.ts). Without all three on this machine, built as this build (a trial build, desktop/dist.ts
# --trial, is numbered .0), or with a .dmg that isn't notarized, the release keeps the live one's download/ (it starts
# as its copy), so the update feed always matches what's live.
keep=(--filter='protect download/')
# The file a latest*.yml names (its path:), if it's in release/.
named() { local file; file=$(sed -n 's/^path: *//p' "$1" 2>/dev/null | tr -d "'\"\r"); [ -n "$file" ] && [ -f "release/$file" ] && echo "$file"; }
# The version a latest*.yml names.
feed_version() { sed -n 's/^version: *//p' "$1" 2>/dev/null | tr -d "'\"\r"; }
zip=$(named release/latest-mac.yml || true)
exe=$(named release/latest.yml || true)
appimage=$(named release/latest-linux.yml || true)
# The Mac's feed names two apps, Apple silicon's and Intel's (HOR-8713): their .zips and .dmgs, each .dmg by its chip.
mac_files=$(sed -n 's/^ *- url: *//p' release/latest-mac.yml 2>/dev/null | tr -d "'\"\r" || true)
dmg=$(printf '%s\n' "$mac_files" | grep -- '-mac-arm64\.dmg$' || true)
dmg_x64=$(printf '%s\n' "$mac_files" | grep -- '-mac-x64\.dmg$' || true)
# This build as the app's version (tools/version.ts semver): 20261017.15 is 2026.1017.15.
version="${build:0:4}.$((10#${build:4:4})).${build#*.}"
if [ -z "$zip" ] || [ -z "$exe" ] || [ -z "$appimage" ] || [ -z "$dmg" ] || [ ! -f "release/$dmg" ] || [ -z "$dmg_x64" ] || [ ! -f "release/$dmg_x64" ]; then
  echo "release/ lacks a Mac, Windows or Linux build with its latest*.yml (npm run desktop:dist, desktop:dist:win, desktop:dist:linux): keeping the live download/" >&2
elif [ "$(feed_version release/latest-mac.yml) $(feed_version release/latest.yml) $(feed_version release/latest-linux.yml)" != "$version $version $version" ]; then
  echo "release/'s packages aren't all build $build ($version): build them again from this commit. Keeping the live download/" >&2
elif ! xcrun stapler validate -q "release/$dmg" || ! xcrun stapler validate -q "release/$dmg_x64"; then
  echo "release/$dmg or $dmg_x64 isn't notarized (no stapled ticket): keeping the live download/" >&2
else
  mkdir -p dist/download
  cp -c "release/$dmg" dist/download/D2-Survivors-mac-arm64.dmg
  cp -c "release/$dmg_x64" dist/download/D2-Survivors-mac-x64.dmg
  cp -c "release/$exe" dist/download/D2-Survivors-Setup-win-x64.exe
  cp -c "release/$appimage" dist/download/D2-Survivors-linux-x64.AppImage
  cp -c "release/$exe" "release/$appimage" release/latest-mac.yml release/latest.yml release/latest-linux.yml dist/download/
  for file in $mac_files; do cp -c "release/$file" dist/download/; done
  # Their blockmaps, for differential updates (HOR-396). An installed app diffs against its own build's blockmap, so
  # older builds' stay on the server (about 260 KB a build). The AppImage carries its own inside it.
  for map in "release/$exe.blockmap" $(for file in $mac_files; do echo "release/$file.blockmap"; done); do [ -f "$map" ] && cp -c "$map" dist/download/; done
  keep=(--filter='protect download/*.blockmap')
  installers=1
fi

# The desktop app's downloads and update feed, as players reach them (through Cloudflare, uncached for download/).
site_url=${D2_SITE_URL:-https://d2survivors.example}
downloads=(latest-mac.yml latest.yml latest-linux.yml D2-Survivors-mac-arm64.dmg D2-Survivors-mac-x64.dmg D2-Survivors-Setup-win-x64.exe D2-Survivors-linux-x64.AppImage)
missing_downloads() {
  local f
  for f in "${downloads[@]}"; do
    [ "$(curl -s -o /dev/null -w '%{http_code}' -r 0-0 "$site_url/download/$f?deploy=$RANDOM")" = 206 ] || echo "$f"
  done
}
# A release keeps the live one's download/ when it brings none: with nothing live to keep, it would go out with no
# installers and no update feed, and every desktop app would stop seeing updates (18 Oct: 20261018.7's feed and
# installers were gone from the site after its deploy, and nobody saw it until the user's app found no update).
if [ -z "${installers:-}" ] && [ -z "$preview" ] && [ -n "$(missing_downloads)" ]; then
  echo "The live site is missing $(missing_downloads | tr '\n' ' ')and this deploy brings no installers: build them (npm run desktop:dist, desktop:dist:win, desktop:dist:linux) and deploy again" >&2
  exit 1
fi

# --checksum: Vite writes every file anew, so only content tells what changed; an unchanged file stays the hard link to
# the live release's, and costs no space (release-remote.sh). --delete takes out a d2/ that an old
# release it starts from still had.
if [ -n "$dry" ]; then
  remote status
  # Against what's live now, which a release starts as.
  rsync -rlpz --checksum --delete ${keep[@]+"${keep[@]}"} --stats --dry-run -e "${ssh[*]}" dist/ "$D2_DEPLOY_HOST:$D2_DEPLOY_DIR/"
  echo "Dry run of build $build: nothing tagged, uploaded or changed"
  exit 0
fi
remote stage "$build"
rsync -rlpz --checksum --delete ${keep[@]+"${keep[@]}"} --stats -e "${ssh[*]}" dist/ "$D2_DEPLOY_HOST:$site/releases/$build.partial/"
# The swap: the release goes live in one rename, and the oldest past five go.
remote activate "$build" ${note:+"$note"}
git push -q origin "refs/tags/build/$build"
echo "Build $build is live on $D2_DEPLOY_HOST${note:+ ($note)}"
# What players get: the six downloads answer, and each feed (Mac, Windows, Linux) names this build when it brought
# installers.
gone=$(missing_downloads)
feed=
for yml in latest-mac.yml latest.yml latest-linux.yml; do
  feed+="$(curl -s "$site_url/download/$yml?deploy=$RANDOM" | sed -n 's/^version: *//p' | tr -d "'\"\r") "
done
feed=${feed% }
want=$(node tools/build-id.ts --semver)
if [ -n "$gone" ]; then
  echo "WARNING: live but the site doesn't serve $(echo $gone): desktop apps can't update. Roll back (deploy/rollback.sh) or deploy with installers" >&2
elif [ -n "${installers:-}" ] && [ "$feed" != "$want $want $want" ]; then
  echo "WARNING: the update feeds (Mac, Windows, Linux) say $feed, not this build's $want" >&2
else
  echo "Downloads and update feeds: OK (Mac, Windows, Linux: $feed)"
fi
# Its changelog lines to the Discord server's #changelog (deploy/announce.ts): only once it's live, and only with
# D2_DISCORD_WEBHOOK set in .env.deploy. A failed post never fails the deploy.
D2_DISCORD_WEBHOOK="${D2_DISCORD_WEBHOOK:-}" node deploy/announce.ts "$build" || echo "announce: not posted" >&2
if [ -n "$(git log --format=%h "origin/$(git rev-parse --abbrev-ref HEAD)..HEAD" 2>/dev/null)" ]; then
  echo "Push the branch too: it has commits (the changelog's) origin doesn't"
fi
