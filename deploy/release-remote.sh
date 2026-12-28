#!/usr/bin/env bash
# The site's releases on the server (HOR-512). deploy.sh, rollback.sh and migrate-releases.sh send this script over ssh
# (ssh host bash -s -- <site> <command> ... < deploy/release-remote.sh), so the server needs nothing new installed;
# tests/releaseLayout.test.ts runs it on a scratch folder. Under <site> (/home/deploy/d2survivors.example):
#   dist -> releases/20261017.14   what Caddy serves, its root unchanged: a symlink, swapped in one rename, so a deploy
#                                  or a rollback goes live all at once
#   releases/<build>/              each deployed build whole: its page, assets, d2/ and download/ (the desktop app's
#                                  installers and update feed as they were with that build). Unchanged files are hard
#                                  links to the release before's, so a release costs only what it changed. The newest
#                                  KEEP are kept, and the live one
#   releases/<build>.partial/      a deploy's upload until it goes live
#   next/                          the preview (deploy.sh --preview), served at /next/
#   candidate/                     the candidate's page (deploy.sh --preview --to candidate, HOR-7872), at /candidate/
#   takedown/                      the one-page notice deploy/takedown.sh puts live in place of the site (dist ->
#                                  takedown), when the project comes down (docs/takedown.md)
#   deploys.log                    each deploy, rollback, migration, preview and takedown, a line each
#
#   release-remote.sh [--dry-run] <site> status
#   release-remote.sh [--dry-run] <site> stage <build>            a .partial for <build>: the live release, hard-linked
#   release-remote.sh [--dry-run] <site> activate <build> [note]  the .partial goes live; the oldest past KEEP go
#   release-remote.sh [--dry-run] <site> rollback [build]         the release before the live one goes live, or <build>
#   release-remote.sh [--dry-run] <site> migrate [build]          once: the plain dist/ becomes releases/<build>
#   release-remote.sh [--dry-run] <site> preview <label> [folder] after an upload into next/ (or candidate/, the release
#                                                                 pipeline's private beta): permissions and the log
#   release-remote.sh [--dry-run] <site> takedown                 after an upload into takedown/: it goes live in place
#                                                                 of the site, and the preview and the private mirror go
#   release-remote.sh [--dry-run] <site> downloads <build>        after a downloads-only upload (deploy/downloads.sh) into
#                                                                 <build>'s .partial: the packages of every other build
#                                                                 out of its download/ (their blockmaps, its page and the
#                                                                 rest stay); a dry run reads the live release's instead
#   release-remote.sh [--dry-run] <site> staged <build>           reads only: <build>'s .partial is there, its three feeds
#                                                                 naming the build (downloads.sh --swap asks before the
#                                                                 hold, and again inside it, HOR-9080)
#   release-remote.sh [--dry-run] <site> serves <build>           reads only: dist's three feeds name <build>
#   release-remote.sh [--dry-run] <site> seed <live site> [build] a rehearsal's scratch site (downloads.sh
#                                                                 --rehearsal-site; its folder made if missing) with no release: live's newest release
#                                                                 before <build> (else its live one) hard-linked in, dist
#                                                                 pointing at it
# --dry-run says what it would do and changes nothing. While the takedown notice is live, no deploy or preview goes up
# and a rollback must name its build: only a person puts the site back (docs/takedown.md).
set -euo pipefail

KEEP=5
dry=
if [ "${1:-}" = "--dry-run" ]; then dry=1; shift; fi
site=${1:?site folder}
command=${2:?command}
shift 2

case "$site" in
  */d2survivors.example) ;;
  *) [ -n "${D2_RELEASES_TEST:-}" ] || { echo "Refusing to work in $site (expected .../d2survivors.example)" >&2; exit 1; } ;;
esac
# A rehearsal's scratch site is made by its seed: the 5 Dec rehearsal's first run stopped here, its folder not made yet.
if [ "$command" = seed ] && [ ! -d "$site" ]; then
  if [ -n "$dry" ]; then echo "Dry run, nothing changed. Would make $site and seed it"; exit 0; fi
  mkdir -p "$site"
fi
[ -d "$site" ] || { echo "No folder $site" >&2; exit 1; }
cd "$site"

die() { echo "$*" >&2; exit 1; }
say() { echo "$*"; }
# What a step left, or with --dry-run what it would have.
outcome() { if [ -n "$dry" ]; then echo "Dry run, nothing changed. Would be: $*"; else echo "$*"; fi; }
# A step that changes something: done, or with --dry-run said.
act() { if [ -n "$dry" ]; then echo "  would: $*"; else "$@"; fi; }
is_build() { [[ "$1" =~ ^[0-9]{8}\.[0-9]+$ ]]; }
# The releases, oldest first: by day, then by the day's count as a number.
releases() { [ -d releases ] || return 0; find releases -mindepth 1 -maxdepth 1 -type d -exec basename {} \; | grep -E '^[0-9]{8}\.[0-9]+$' | sort -t. -k1,1n -k2,2n || true; }
# The live build: what dist points at, or nothing in the old layout. "takedown" while the takedown notice is live.
live() { if [ -L dist ]; then basename "$(readlink dist)"; fi; }
# Refuses `$1` while the takedown notice is live: the site comes back only through a rollback a person names.
not_taken_down() { [ "$(live)" != takedown ] || die "The site is taken down (docs/takedown.md): no $1 until a person puts a build back with deploy/rollback.sh <build>"; }
# dist made to point at $1 in one rename, never missing in between.
point() {
  act ln -s "$1" "dist.swap.$$"
  if mv --version >/dev/null 2>&1; then act mv -T "dist.swap.$$" dist; else act mv -h "dist.swap.$$" dist; fi
}
# $2 as a copy of $1 whose files are hard links to $1's: instant, and no space.
clone() { act rsync -a --link-dest="$PWD/$1/" "$1/" "$2/"; }
# Caddy only reads; the site's files belong to deploy, as the other sites' under /home/deploy.
perms() {
  if [ "$(id -u)" = 0 ] && id deploy >/dev/null 2>&1; then act chown -R deploy:deploy "$1"; fi
  act chmod -R u=rwX,go=rX "$1"
}
log() { if [ -z "$dry" ]; then printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >> deploys.log; fi; }
# The releases past the newest KEEP, the live one aside, and any upload left by a deploy that stopped.
prune() {
  local current all count
  current=$(live)
  all=$(releases)
  count=$(printf '%s\n' "$all" | grep -c . || true)
  printf '%s\n' "$all" | awk -v n="$(( count - KEEP ))" 'NR <= n' | while read -r old; do
    [ -n "$old" ] && [ "$old" != "$current" ] && { say "Removing release $old"; act rm -rf "releases/$old"; }
  done
  for partial in releases/*.partial; do [ -d "$partial" ] && { say "Removing an unfinished upload, $partial"; act rm -rf "$partial"; }; done
  return 0
}
list() {
  local current
  current=$(live)
  releases | while read -r build; do [ -n "$build" ] && echo "  $build$([ "$build" = "$current" ] && echo '   <- live')"; done
}

case "$command" in
  status)
    if [ -L dist ]; then say "Releases layout: dist -> $(readlink dist)"; elif [ -d dist ]; then say "Old layout: dist/ is a plain folder (deploy/migrate-releases.sh moves it to releases/)"; else say "No dist yet"; fi
    [ "$(live)" != takedown ] || say "The takedown notice is live (docs/takedown.md): deploy/rollback.sh <build> puts a release back"
    say "Releases (newest $KEEP kept):"
    list
    [ -d next ] && say "Preview: next/ $(cat next/preview.json 2>/dev/null || echo '(no preview.json)')"
    [ -d candidate ] && say "Candidate: candidate/ $(cat candidate/preview.json 2>/dev/null || echo '(no preview.json)')"
    [ -f deploys.log ] && { say "Last in deploys.log:"; tail -n 5 deploys.log | sed 's/^/  /'; }
    df -h . | tail -n 1 | awk '{ print "Disk: " $4 " free of " $2 }'
    ;;

  stage)
    build=${1:?build}
    is_build "$build" || die "$build isn't a build number"
    # A new site has no dist yet; one from before HOR-512 has a plain folder, moved once by migrate-releases.sh.
    [ -L dist ] || [ ! -e dist ] || die "dist/ is still a plain folder: run deploy/migrate-releases.sh once first (docs/release.md)"
    not_taken_down deploy
    current=$(live)
    # The same build deployed again starts from itself, any other from the live one: what rsync then leaves alone
    # (download/'s installers when this deploy has none, older builds' blockmaps) is the release's to keep.
    from=
    if [ -d "releases/$build" ]; then from="releases/$build"; elif [ -n "$current" ] && [ -d "releases/$current" ]; then from="releases/$current"; fi
    act rm -rf "releases/$build.partial"
    act mkdir -p releases
    if [ -n "$from" ]; then say "Staging releases/$build.partial from $from"; clone "$from" "releases/$build.partial"; else act mkdir "releases/$build.partial"; fi
    ;;

  activate)
    build=${1:?build}
    note=${2:-}
    is_build "$build" || die "$build isn't a build number"
    [ -d "releases/$build.partial" ] || [ -n "$dry" ] || die "No upload for $build (releases/$build.partial): stage and upload it first"
    perms "releases/$build.partial"
    current=$(live)
    if [ "$current" = "$build" ]; then
      # The live build deployed again: live from its upload while the release folder is made anew from it.
      point "releases/$build.partial"
      act rm -rf "releases/$build"
      clone "releases/$build.partial" "releases/$build"
      point "releases/$build"
      act rm -rf "releases/$build.partial"
    else
      act rm -rf "releases/$build"
      act mv "releases/$build.partial" "releases/$build"
      point "releases/$build"
    fi
    log "deploy $build (was ${current:-none})${note:+ - $note}"
    outcome "Live: $build (was ${current:-none})"
    prune
    ;;

  rollback)
    current=$(live)
    [ -n "$current" ] || die "dist/ isn't a release link (the old layout): nothing to roll back to"
    target=${1:-}
    if [ -z "$target" ]; then
      # Back from a takedown only by name: a deliberate step, once that's allowed (docs/takedown.md).
      [ "$current" != takedown ] || die "The takedown notice is live: name the build to put back (deploy/rollback.sh <build>), only once that's allowed (docs/takedown.md). Releases:$(printf '\n'; list)"
      target=$(releases | awk -v live="$current" '$0 == live { print prev; exit } { prev = $0 }')
      [ -n "$target" ] || die "No release before $current to roll back to. Releases:$(printf '\n'; list)"
    fi
    is_build "$target" || die "$target isn't a build number"
    [ -d "releases/$target" ] || die "No release $target. Releases:$(printf '\n'; list)"
    [ "$target" != "$current" ] || die "$target is already live"
    point "releases/$target"
    log "rollback to $target (was $current)"
    outcome "Live: $target (was $current)"
    ;;

  migrate)
    [ ! -L dist ] || die "Already in the releases layout: dist -> $(readlink dist)"
    [ -d dist ] || die "No dist/ to migrate"
    build=${1:-}
    if [ -z "$build" ]; then
      # The build label the live bundle carries (vite.config.ts buildLabel): "20261017.14 · 82066fb".
      build=$(grep -ohE '[0-9]{8}\.[0-9]+ · [0-9a-f]{7,}' dist/assets/*.js 2>/dev/null | head -n 1 | cut -d' ' -f1 || true)
      [ -n "$build" ] || die "Couldn't read the live build from dist/assets: name it (migrate <build>)"
    fi
    is_build "$build" || die "$build isn't a build number"
    [ ! -e "releases/$build" ] || die "releases/$build already exists"
    [ ! -e dist.pre-releases ] || die "dist.pre-releases already exists: remove it first"
    say "Migrating: dist/ (build $build) becomes releases/$build, and dist a link to it"
    act mkdir -p releases
    clone dist "releases/$build"
    perms "releases/$build"
    act ln -s "releases/$build" dist.next
    # The two renames follow each other at once: dist is missing for a moment, the only time it ever is.
    act mv dist dist.pre-releases
    if mv --version >/dev/null 2>&1; then act mv -T dist.next dist; else act mv -h dist.next dist; fi
    log "migrate: dist/ became releases/$build"
    outcome "Live: $build, from releases/$build. Once the site checks out: rm -rf $site/dist.pre-releases (hard links: it frees nothing much)"
    ;;

  preview)
    label=${1:?label}
    # deploy.sh checks before it uploads; an upload that got here anyway is taken out again.
    where=${2:-next}
    case "$where" in next | candidate) ;; *) die "A preview goes into next/ or candidate/, not $where/" ;; esac
    if [ "$(live)" = takedown ]; then act rm -rf "$where"; not_taken_down preview; fi
    [ -d "$where" ] || [ -n "$dry" ] || die "No $where/ upload"
    perms "$where"
    log "preview $label${2:+ at $where/}"
    outcome "Preview $label is at /$where/"
    ;;

  takedown)
    # The notice in place of the site (deploy/takedown.sh, docs/takedown.md): dist points at takedown/ instead of a
    # release, in one rename, so every page, d2/, fonts-ko/ and download/ (the desktop app's installers and its update
    # feed, each release's own) stop at once. The preview, the private mirror and the plain website (site/, HOR-8691,
    # deploy/site.sh) go with them. The releases stay, unserved, so a person can put one back with deploy/rollback.sh
    # <build>.
    [ -L dist ] || [ ! -e dist ] || die "dist/ is still a plain folder (the old layout): run deploy/migrate-releases.sh first"
    [ -f takedown/index.html ] || [ -n "$dry" ] || die "No takedown/index.html: upload the notice first (deploy/takedown.sh)"
    perms takedown
    current=$(live)
    if [ "$current" = takedown ]; then say "The takedown notice is live already"; else point takedown; fi
    for gone in next candidate mirror site; do
      if [ -e "$gone" ]; then say "Removing $gone/"; act rm -rf "$gone"; fi
    done
    log "takedown (was ${current:-none})"
    outcome "Live: the takedown notice (was ${current:-none}). The releases are kept, unserved: deploy/rollback.sh <build> puts one back"
    ;;

  downloads)
    # A downloads-only release (deploy/downloads.sh, docs/release.md "Desktop-only releases"): staged from the live
    # release, its download/ took this build's packages and feeds on top, without rsync's --delete. Here the other
    # builds' packages (D2-Survivors-<build>-...) go, by name alone: their blockmaps stay (an installed app diffs
    # against its own build's, HOR-396), and so do the stable installer names and anything that isn't a package.
    build=${1:?build}
    is_build "$build" || die "$build isn't a build number"
    folder="releases/$build.partial/download"
    if [ ! -d "$folder" ]; then
      [ -n "$dry" ] || die "No upload for $build ($folder): stage and upload it first"
      folder="dist/download"
      say "No releases/$build.partial yet: what would go from the live release's download/"
    fi
    gone=0
    for file in "$folder"/D2-Survivors-*; do
      [ -f "$file" ] || continue
      name=$(basename "$file")
      [[ "$name" =~ ^D2-Survivors-[0-9]{8}\.[0-9]+- ]] || continue
      case "$name" in *.blockmap | "D2-Survivors-$build-"*) continue ;; esac
      say "Removing $name from download/"
      act rm -f "$file"
      gone=$((gone + 1))
    done
    outcome "download/ holds build $build's packages alone ($gone of other builds removed)"
    ;;

  staged)
    # A downloads-only upload staged before the hold (deploy/downloads.sh --stage, HOR-9080): what --swap renames in.
    # Reads only, a dry run the same.
    build=${1:?build}
    is_build "$build" || die "$build isn't a build number"
    folder="releases/$build.partial/download"
    [ -d "$folder" ] || die "Nothing staged for $build ($folder): deploy/downloads.sh --stage first"
    version="${build:0:4}.$((10#${build:4:4})).${build#*.}"
    for feed in latest-mac.yml latest.yml latest-linux.yml; do
      grep -qE "^version: '?$version'?\$" "$folder/$feed" 2>/dev/null || die "$folder/$feed doesn't name $version (build $build): stage it again (deploy/downloads.sh --stage)"
    done
    say "Staged: releases/$build.partial, its three feeds naming $version; live is $(live)"
    ;;

  serves)
    # What dist serves: its three feeds naming <build> (a rehearsal's check of what players would get, read on the server).
    build=${1:?build}
    is_build "$build" || die "$build isn't a build number"
    version="${build:0:4}.$((10#${build:4:4})).${build#*.}"
    for feed in latest-mac.yml latest.yml latest-linux.yml; do
      grep -qE "^version: '?$version'?\$" "dist/download/$feed" 2>/dev/null || die "dist/download/$feed doesn't name $version (dist -> $(live))"
    done
    say "dist -> releases/$(live): its three feeds name $version"
    ;;

  seed)
    # A rehearsal's scratch site (deploy/downloads.sh --rehearsal-site, HOR-9080), never live's: with no release yet, live's
    # live release copied in by hard links, and dist pointing at it. Live's site is only read.
    from=$(cd "${1:?the live site}" && pwd -P) || die "seed: no folder $1"
    [ "$from" != "$(pwd -P)" ] || die "seed: $site is the live site itself"
    if [ -L dist ]; then say "Rehearsal site: dist -> $(readlink dist)"; exit 0; fi
    [ ! -e dist ] || die "seed: $site/dist isn't a release link"
    # The newest of live's releases before the build rehearsed (else live's live one): the swap then moves dist, and its
    # rollback has a release before to go back to.
    before=${2:-}
    cur=
    if [ -n "$before" ]; then
      is_build "$before" || die "$before isn't a build number"
      cur=$( (cd "$from" && releases) | awk -v b="$before" -F. '{ split(b, p, "."); if ($1 < p[1] || ($1 == p[1] && $2 + 0 < p[2] + 0)) last = $0 } END { if (last) print "releases/" last }')
      [ -n "$cur" ] || die "seed: $from has no release before $before"
    else
      cur=$(readlink "$from/dist" || true)
    fi
    case "$cur" in releases/[0-9]*) ;; *) die "seed: $from/dist isn't a release ($cur)" ;; esac
    act mkdir -p releases
    [ -d "$cur" ] || act rsync -a --link-dest="$from/$cur/" "$from/$cur/" "$cur/"
    point "$cur"
    say "Rehearsal site seeded from $from's $cur"
    ;;

  *)
    die "Unknown command $command (status, stage, activate, rollback, migrate, preview, takedown, downloads, staged, serves, seed)"
    ;;
esac
