#!/usr/bin/env bash
# One live release of the desktop app and live's online server, in one command and one terminal, on the owner's word
# (the owner, 22 Nov: "DO A PROPER RUNBOOK", "the runbook during beta was good"). 20261122.1 went out by hand that night:
# a release worktree missing four git-ignored files, each found only when a step reached it; the update's admin key not
# in the environment; online.sh's typed "live" answered through expect; a `git tag` that opened a pager and hung the tab;
# outputs in log files nobody could follow; the balance baseline never saved. Every gate runs in order, says what it
# does, how long it takes and how it rolls back, and stops the release where it fails, saying what state online is in and
# the rollback. The runbook: deploy/live-release.md.
#
#   0. checkout  the release worktree (main with batch/next merged: made, or the one there checked), the git-ignored files
#                the build and the smoke need linked from the main checkout (public/d2, public/fonts-ko, public/landing,
#                .env.deploy, node_modules), nothing uncommitted, Docker running. Nothing changed yet
#   1. checks    npx tsc, npx tsc -p desktop, the full suite (--maxWorkers 2), the balance check against live's baseline,
#                the wiki's stale pages (a note: the website is down), live's
#                server answering every call the update makes, the Worker live serves noted for the rollback, the Worker
#                built by wrangler's dry run
#   2. build     the changelog folded once, the three installers built (each only where release/ lacks it), then
#                deploy/downloads.sh --dry-run: installers, notarization, the server's state and the smoke gate
#   3. warned    live's baseline, the update's notice (players warned at 10, 5 and 1 minutes), the wait, online held
#   4. server    deploy/online.sh live (its "live" typed once, at this script's start), then live's health. Since the
#                switch to our own box (25 Nov) gates 3-5 are refused, and since Cloudflare's Workers were deleted (19 Dec,
#                HOR-9552) for good: every run is --skip-server, the server by tools/selfhost/update-live.sh
#                (deploy/selfhost.md, "Deploys after the switch")
#   5. open      online open; live's health and notice checked open (a failure rolls the server back on its own); the
#                dials --dials names set
#   6. download  deploy/downloads.sh: the smoke, the simulation into live's buckets, the upload, the swap, the tag, the
#                feeds checked, Discord's #changelog
#   7. after     the feeds verified, the replay kit of every build live lacks one of put (HOR-9290: tools/replay/liveKits.ts;
#                the release stops while any build since 20261120.1 lacks one), the balance baseline saved and committed,
#                the website put up (deploy/site.sh), main and batch/next fast-forwarded and pushed, the Linear and Now
#                checklist with the fold's tickets
#
#   deploy/live-release.sh                     every gate, from a person's terminal, after a typed "release"
#   deploy/live-release.sh --dry-run           every gate's dry run: the checks and the smoke run, nothing on live
#                                              changes (no warning, deploy, upload, push or dial), nothing is typed
#   deploy/live-release.sh --from 4            resume at a gate after a failure; each gate before it must have passed on
#                                              this commit (or the one the fold made of it), its stamp says
#   deploy/live-release.sh --to 2              stop once that gate passed (its stamp kept), for a step between gates:
#                                              --skip-server --to 2, the server by update-live.sh, then --skip-server
#                                              --from 6 (docs/release.md: the server between the apps' smoke and upload)
#   deploy/live-release.sh --skip-server       the installers alone: no warning, no server update (gates 3-5)
#   deploy/live-release.sh --skip-downloads    the server alone: no fold, no installers (gates 2 and 6)
#   deploy/live-release.sh --dials "player-replays=1"   replays dials set right after online opens (gate 5)
#   deploy/live-release.sh --in 10 --for 15    the warning's minutes, and how long online is said to be away
#   deploy/live-release.sh --notes <file.md>   #changelog gets the owner's approved patch notes (downloads.sh --notes)
#   deploy/live-release.sh --worktree <dir>    the release worktree (default <worktrees>/release-<YYYYMMDD>, the day's)
#   deploy/live-release.sh --rehearse          the server path (gates 0, 1, 3, 4, 5, 7) played for real on STAGING, from
#                                              this checkout: warned, held, deployed, opened; no installers, nothing pushed
#   deploy/live-release.sh --rehearse-rollback the same, and gate 5's open check fails once on purpose: the rollback on
#                                              its own (held again, the Worker before, open) is played too
#   deploy/live-release.sh --skip-server --stage   the short hold (HOR-9080): gate 6 stages the installers instead of
#                                              swapping them (deploy/downloads.sh --stage: the simulation put, the
#                                              upload into releases/<build>.partial), players playing, and the run stops
#                                              there. The hold is one command, tools/selfhost/update-live.sh --min-build
#                                              <build> --installers <build>: the server and MIN_BUILD in one restart, the
#                                              installers' rename, open. Then --skip-server --from 7 (Discord's #changelog
#                                              after the open, the feeds, the baseline, main and batch/next)
# Gate 6 plays no second smoke where gate 2's dry run passed one on this exact commit (its stamp's commit is HEAD):
# deploy/downloads.sh --reuse-smoke, said in the output and in the server's deploys.log (HOR-9080).
# Run from the main checkout, main or batch/next, it makes the release worktree (or takes the one there) and runs in it.
# Full output on screen and in <worktrees>/lead/tmp/live-release-<build>.log. Never released, deployed or uploaded by a
# session on its own: only the owner starts it (CLAUDE.md).
set -euo pipefail
export GIT_PAGER=cat PAGER=cat

args=("$@")
dry=
from=0
to=
skip_server=
skip_downloads=
dials=
in=10
for=15
notes=
worktree=
rehearse=
fail_open=
stage=
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) dry=1 ;;
    --rehearse) rehearse=1 ;;
    --rehearse-rollback) rehearse=1 fail_open=1 ;;
    --from)
      [[ "${2:-}" =~ ^[0-7]$ ]] || { echo "--from takes a gate, 0 to 7" >&2; exit 2; }
      from=$2
      shift
      ;;
    --to)
      [[ "${2:-}" =~ ^[0-7]$ ]] || { echo "--to takes a gate, 0 to 7" >&2; exit 2; }
      to=$2
      shift
      ;;
    --skip-server) skip_server=1 ;;
    --skip-downloads) skip_downloads=1 ;;
    --stage) stage=1 ;;
    --dials)
      [[ "${2:-}" =~ ^[a-z][a-z-]*=[0-9.]+(,[a-z][a-z-]*=[0-9.]+)*$ ]] || { echo '--dials takes "name=value[,name=value]" (player-replays=1)' >&2; exit 2; }
      dials=$2
      shift
      ;;
    --in | --for)
      [[ "${2:-}" =~ ^[0-9]+$ ]] || { echo "$1 takes whole minutes" >&2; exit 2; }
      case "$1" in --in) in=$2 ;; --for) for=$2 ;; esac
      shift
      ;;
    --notes)
      [ -n "${2:-}" ] && [ -f "${2:-}" ] || { echo "--notes takes the approved patch notes' file" >&2; exit 2; }
      notes=$(cd "$(dirname "$2")" && pwd)/$(basename "$2")
      shift
      ;;
    --worktree)
      [ -n "${2:-}" ] || { echo "--worktree takes a folder" >&2; exit 2; }
      worktree=$2
      shift
      ;;
    *) echo "Unknown option $1 (--dry-run, --from <gate>, --to <gate>, --skip-server, --skip-downloads, --stage, --dials \"name=value\", --in <min>, --for <min>, --notes <file.md>, --worktree <dir>, --rehearse, --rehearse-rollback)" >&2; exit 2 ;;
  esac
  shift
done
if [ -n "$stage" ]; then
  # The short hold (HOR-9080): the installers staged at gate 6, the hold by update-live.sh --installers, then --from 7.
  { [ -n "$skip_server" ] && [ -z "$skip_downloads" ] && [ -z "$rehearse" ]; } || { echo "--stage stages the installers for update-live.sh --installers: with --skip-server, not --skip-downloads or --rehearse" >&2; exit 2; }
  [ "$from" -le 6 ] || { echo "--stage is gate 6's: not with --from 7" >&2; exit 2; }
  [ -n "$to" ] || to=6
fi
if [ -n "$to" ] && [ "$to" -lt "$from" ]; then echo "--to $to comes before --from $from: nothing to run" >&2; exit 2; fi
if [ -n "$rehearse" ]; then
  # The rehearsal (23 Nov, the owner: "review the runbook and rehearse it"): the server's gates for real, on staging.
  if [ -n "$skip_server" ] || [ -n "$notes" ] || [ -n "$worktree" ] || [ -n "$dry" ]; then echo "--rehearse plays the server's gates on staging: not with --skip-server, --notes, --worktree or --dry-run" >&2; exit 2; fi
  skip_downloads=1
fi
if [ -n "$skip_server" ] && [ -n "$skip_downloads" ]; then echo "--skip-server and --skip-downloads together release nothing" >&2; exit 2; fi
if [ -n "$skip_server" ] && [ -n "$dials" ]; then echo "--dials are set on live's server, which --skip-server leaves alone: set them by hand (npm run online:mod -- replays <dial> <n> --env live)" >&2; exit 2; fi
# The server the gates change: live's, or staging's in a rehearsal (its address, its admin key, its Worker).
ENV_NAME=live
[ -z "$rehearse" ] || ENV_NAME=staging
ENV_KEY=ONLINE_$(echo "$ENV_NAME" | tr '[:lower:]' '[:upper:]')_ADMIN_KEY
# Live's online server runs on our own box since 25 Nov (deploy/selfhost.md), and Cloudflare's Workers, D1 and Queues
# were deleted on 19 Dec 2026 (HOR-9552): gates 3-5 (deploy/online.sh's Cloudflare deploy, now gone) and --rehearse (the
# same on staging's Worker) can never run, so every run is --skip-server: the installers here, the server by
# tools/selfhost/update-live.sh. Gates 3-5's code below is unreachable, kept until it is taken out with a rehearsal.
if [ -z "$skip_server" ]; then
  echo "REFUSED: live's online server runs on our own box (deploy/selfhost.md, \"Deploys after the switch\"), and gates 3-5 deployed it to Cloudflare, whose Workers are deleted (HOR-9552). The installers: deploy/live-release.sh --skip-server. The server: tools/selfhost/update-live.sh, from a person's terminal." >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
main_checkout="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"
worktrees=${D2S_WORKTREES:-}
[ -d "$worktrees" ] || worktrees="$(dirname "$main_checkout")"
SITE=${D2_SITE_URL:-https://d2survivors.example}
LIVE_API=${D2S_ONLINE_BASE:-https://api.d2survivors.example}
[ -z "$rehearse" ] || LIVE_API=${D2S_ONLINE_BASE:-https://api-staging.d2survivors.example}
bold() { printf '\033[1m%s\033[0m\n' "$*"; }
note() { printf '\033[33mnote: %s\033[0m\n' "$*"; }
red() { printf '\033[1;31m%s\033[0m\n' "$*" >&2; }
die() { red "$*"; exit 1; }

# ---- 0a. The release worktree, made or found, and this script run in it -----------------------------------------------
# Run from the main checkout, or from main or batch/next, the release happens in its own worktree (never the owner's main
# checkout): made from origin/main with origin/batch/next merged (tools/merge.ts), or the one a run before made. The
# rest of this script runs there, as that commit's own copy.
branch=$(git rev-parse --abbrev-ref HEAD)
# A rehearsal runs in this checkout, whatever it is: it plays the runbook it holds.
if [ -z "${D2S_LIVE_RELEASE_HERE:-}" ] && [ -z "$rehearse" ] && { [ -n "$worktree" ] || [ "$ROOT" = "$main_checkout" ] || [ "$branch" = main ] || [ "$branch" = batch/next ]; }; then
  # The day's own folder (HOR-9349): one left by another day's release, finished or not, never takes this one. On 11 Dec
  # a 30 Nov release-live, never stamped finished, was taken as this release's, and its old copy of this script ran.
  release_dir=${worktree:-$worktrees/release-$(date +%Y%m%d)}
  case "$release_dir" in /*) ;; *) release_dir="$ROOT/$release_dir" ;; esac
  if [ "$(cd "$release_dir" 2>/dev/null && pwd -P)" != "$(pwd -P)" ]; then
    bold "== GATE 0a: the release worktree, $release_dir"
    git fetch -q origin
    if [ -d "$release_dir" ]; then
      # The last release's, finished and clean: it goes, and a new one is made. Finished is gate 7 passed on its commit
      # (a server update with no installers makes no build tag, and gate 7's baseline commit sits above the tag), or its
      # build tag on its commit, either on origin/main or origin/batch/next. Taken as this release's instead, a second
      # server update would ship the first one's code again (found in review, 23 Nov).
      head_there=$(git -C "$release_dir" rev-parse HEAD)
      tag=$(git -C "$release_dir" tag --points-at HEAD --list 'build/*' | tail -1)
      finished=$(grep '^7 ' "$release_dir/release/live-release/gates" 2>/dev/null | tail -1 | cut -d' ' -f3 || true)
      [ "$finished" = "$head_there" ] && tag=${tag:-"gate 7 passed on $(git -C "$release_dir" rev-parse --short HEAD)"}
      if [ -n "$tag" ] && { git merge-base --is-ancestor "$head_there" origin/main || git merge-base --is-ancestor "$head_there" origin/batch/next; } && [ -z "$(git -C "$release_dir" status --porcelain --untracked-files=no)" ]; then
        old=$(git -C "$release_dir" rev-parse --abbrev-ref HEAD)
        echo "the last release's worktree ($tag, pushed): removed, and a new one made"
        git worktree remove --force "$release_dir"
        [ "$old" = HEAD ] || git branch -D "$old" >/dev/null 2>&1 || true
      else
        echo "the release worktree there is this release's: run in it (what it holds is what ships)"
        ahead=$(git -C "$release_dir" rev-list --count HEAD..origin/batch/next)
        [ "$ahead" = 0 ] || note "origin/batch/next has $ahead commits this release doesn't (merged since the worktree was made): not in it"
      fi
    fi
    if [ ! -d "$release_dir" ]; then
      git worktree prune
      rbranch="release/live-$(date +%Y%m%d-%H%M)"
      git worktree add -q -b "$rbranch" "$release_dir" origin/main
      echo "made: $release_dir on $rbranch, from origin/main ($(git rev-parse --short origin/main))"
      if git merge-base --is-ancestor origin/batch/next origin/main; then
        echo "origin/batch/next is in origin/main already: nothing to merge"
      else
        (cd "$release_dir" && node tools/merge.ts origin/batch/next --message "Merge batch/next: the live release of $(date +%e' '%b | sed 's/^ //')") || die "The merge of batch/next stopped (above): resolve it in $release_dir (the merge skill), commit, then run deploy/live-release.sh again"
      fi
    fi
    exec env D2S_LIVE_RELEASE_HERE=1 bash "$release_dir/deploy/live-release.sh" ${args[@]+"${args[@]}"}
  fi
fi
branch=$(git rev-parse --abbrev-ref HEAD)

# ---- The log, the state kept between runs --------------------------------------------------------------------------------
state_dir="$ROOT/release/live-release${rehearse:+-rehearsal}"
mkdir -p "$state_dir"
stamps="$state_dir/gates"
online_state="$state_dir/online.json"
build=$(node tools/build-id.ts)
[ "$build" != dev ] || build=$(node tools/build-id.ts --next)
logdir=${D2S_LIVE_LOG_DIR:-$worktrees/lead/tmp}
[ -d "$logdir" ] || logdir="$state_dir"
log="$logdir/live-release-$build${dry:+-dry-run}${rehearse:+-rehearsal}.log"
exec 3>&1 4>&2
exec > >(tee -a "$log") 2>&1
started=$SECONDS
printf '\n\033[1m==== deploy/live-release.sh%s, %s, build %s (%s on %s)\033[0m\n' "${dry:+ --dry-run}${rehearse:+ --rehearse (on STAGING: nothing on live changes)}" "$(date '+%d %b %H:%M')" "$build" "$(git rev-parse --short HEAD)" "$branch"
echo "the whole output, also in $log"

# The gates: each says what it does, its time and its rollback, then how long it took.
step=
gate_at=$SECONDS
gate() {
  step=$1
  gate_at=$SECONDS
  printf '\n\033[1m== GATE %s: %s\033[0m   (about %s)\n' "$1" "$2" "$4"
  printf '   does:     %s\n' "$3"
  printf '   rollback: %s\n' "$5"
}
took() { printf '%dm%02ds' $(($1 / 60)) $(($1 % 60)); }
# A gate before --from is passed over only where it passed on this commit, or on the one the release's own commits (the
# fold, the baseline) were made on; gates 1 and 2 within 6 hours. Only a pass is stamped, after it passed.
passed() {
  printf '\033[32mok: gate %s %s in %s\033[0m\n' "$1" "$([ -n "$dry" ] && echo "dry run done" || echo passed)" "$(took $((SECONDS - gate_at)))"
  [ -n "$dry" ] || echo "$1 $(date +%s) $(git rev-parse HEAD) $build" >> "$stamps"
}
stamped() {
  local line at commit
  line=$(grep "^$1 " "$stamps" 2>/dev/null | tail -1) || return 1
  read -r _ at commit _ <<<"$line"
  git merge-base --is-ancestor "$commit" HEAD 2>/dev/null || return 1
  [ -z "$(git log --format=%s "$commit..HEAD" | grep -vE '^(Release [0-9]{8}\.[0-9]+: |Balance check: the baseline is live)' || true)" ] || return 1
  if [ "$1" -le 2 ] && [ $(( $(date +%s) - at )) -gt 21600 ]; then return 1; fi
}
skipped() {
  local why=$1
  printf '\n\033[1m== GATE %s\033[0m   \033[33mskipped: %s\033[0m\n' "$2" "$why"
}
# Whether gate $1 runs: not before --from (its stamp checked), not one the release leaves out.
runs() {
  local g=$1
  if [ -n "$to" ] && [ "$g" -gt "$to" ]; then skipped "--to $to: the rest waits for a run with --from" "$g"; return 1; fi
  if [ "$g" -ge 3 ] && [ "$g" -le 5 ] && [ -n "$skip_server" ]; then skipped "--skip-server: live's server is left as it is" "$g"; return 1; fi
  if { [ "$g" = 2 ] || [ "$g" = 6 ]; } && [ -n "$skip_downloads" ]; then skipped "--skip-downloads: no installers in this release" "$g"; return 1; fi
  if [ "$g" -lt "$from" ]; then
    if [ -n "$dry" ]; then skipped "--from $from (a real run asks its stamp: $(stamped "$g" && echo "it passed on this commit" || echo "NOT passed on this commit"))" "$g"; return 1; fi
    stamped "$g" || die "Gate $g hasn't passed on this commit ($(git rev-parse --short HEAD)) or the one its fold was made on: run with --from $g"
    local t
    t=$(grep "^$g " "$stamps" | tail -1 | cut -d' ' -f2)
    skipped "--from $from: passed on this commit at $(date -r "$t" +%H:%M 2>/dev/null || date -d "@$t" +%H:%M)" "$g"
    return 1
  fi
}

# What the report says of online: what this run did to it.
warned=
held=
opened=
rolled=
downloads_out=
went_up=
envs="set -a; . \"$ROOT/.env.deploy\"; set +a;"
report() {
  local code=$?
  set +e
  [ -z "${locked:-}" ] || sh tools/heavy-lock.sh release live-release >/dev/null 2>&1
  [ -z "$downloads_out" ] || { grep -q "installers are live on" "$downloads_out" 2>/dev/null && went_up=1; rm -f "$downloads_out"; }
  if [ "$code" -ne 0 ] && [ -n "$step" ]; then
    echo ""
    red "== RESULT: the release STOPPED at gate $step$([ -n "$dry" ] && echo " (dry run)"), after $(took $((SECONDS - started)))."
    local worker_before
    worker_before=$(cat "$state_dir/worker-before" 2>/dev/null || echo "<the version before: cd online && npx wrangler deployments list --env $ENV_NAME>")
    local open_line="cd \"$ROOT\" && $envs node online/maintenance.ts $ENV_NAME release \"$online_state\""
    local server_back="(cd \"$ROOT/online\" && $envs CI=true npx wrangler rollback $worker_before --env $ENV_NAME -m \"live release $build stopped at gate $step\" -y)"
    if [ -n "$dry" ]; then
      echo "   A dry run: nothing on live changed. Fix what it says above and run the dry run again."
    elif [ "$rolled" = ok ]; then
      printf '\033[1;32m   ROLLED BACK AND REOPENED with no hand on it: live serves the Worker before (%s), online open.\033[0m\n' "$worker_before"
      echo "   Post the LAST Discord message printed above (online back as it was before the update): it replaces the earlier one."
      echo "   The installers didn't go up. Fix forward calmly: a new commit, then deploy/live-release.sh again (every gate)."
    elif [ "$rolled" = stopped ]; then
      echo "   Online: the rollback didn't finish (its lines above say how far). By hand, each line in a fresh shell:"
      echo "     1. $server_back"
      echo "     2. open: $open_line --rolled-back"
    else
      case "$step" in
        0 | 1 | 2)
          echo "   Online: as found. Nobody warned, nothing deployed, nothing uploaded."
          [ "$step" != 2 ] || echo "   The fold and the build tag (if made) are local, unpushed: a run again builds only what's missing."
          ;;
        3)
          if [ -n "$held" ]; then
            echo "   Online: SHUT for the update (players see when it's back). Nothing deployed yet. Either:"
            echo "     go on once fixed:  deploy/live-release.sh --from 4"
            echo "     or open it:        $open_line"
          elif [ -n "$warned" ]; then
            echo "   Online: OPEN, the update's notice up (players are being warned). Either:"
            echo "     go on once fixed:  deploy/live-release.sh --from 3   (it warns again with a new time)"
            echo "     or clear it:       npm run online:mod -- update clear --env $ENV_NAME --reason \"no update\""
          else
            echo "   Online: as found. Nobody warned."
          fi
          ;;
        4)
          echo "   Online: SHUT for the update (players see when it's back). The Worker may be part deployed: deploy/online.sh's lines above."
          echo "   Recommended: roll back and open, then fix forward with players back in. Each line works in a fresh shell:"
          echo "     1. the Worker before:  $server_back"
          echo "     2. open:               $open_line"
          echo "   Or, fixed: deploy/live-release.sh --from 4   (online stays held till gate 5 opens it)"
          ;;
        5)
          if [ -n "$opened" ] && [ -n "$rolled" ]; then
            echo "   Online: OPEN on the new server, which isn't right (above), and NOT rolled back ($rolled). By hand, in a fresh shell:"
            echo "     1. held:              $envs node online/maintenance.ts $ENV_NAME relapse \"$online_state\""
            echo "     2. the Worker before: $server_back"
            echo "     3. open:              $open_line --rolled-back"
          elif [ -n "$opened" ]; then
            echo "   Online: OPEN on the new server. What failed above is after the open (a dial): set it by hand,"
            echo "     npm run online:mod -- replays <dial> <n> --env $ENV_NAME --reason \"live release $build\""
            echo "   then: deploy/live-release.sh --from 6"
          else
            echo "   Online: SHUT for the update, the new server deployed and healthy. Open it: deploy/live-release.sh --from 5"
            echo "   Or roll back and open: 1. $server_back"
            echo "                          2. $open_line"
          fi
          ;;
        6)
          if [ -n "$stage" ]; then
            echo "   Online: as found. --stage swaps nothing: the installers players get are as they were (an upload left in"
            echo "   releases/$build.partial is unserved). Fix it, then: deploy/live-release.sh --skip-server --stage --from 6"
          elif [ -n "$went_up" ]; then
            echo "   Online: OPEN on the new server. The installers WENT LIVE (downloads.sh said so) with the problem above."
            echo "   To put the installers before back (an app that updated keeps the new build: fix forward):"
            echo "     deploy/rollback.sh --dry-run && deploy/rollback.sh"
            echo "   Else, fixed: deploy/live-release.sh --skip-server --from 7"
          else
            echo "   Online: OPEN on the new server. The installers did NOT go up: players keep the app they have."
            echo "   Fix it, then: deploy/live-release.sh --skip-server --from 6"
          fi
          ;;
        7)
          echo "   Everything is live (online and the installers). What's left is the after: fix it, then deploy/live-release.sh --skip-server --from 7"
          echo "   Installers wrong after all: deploy/rollback.sh --dry-run && deploy/rollback.sh"
          ;;
      esac
      echo "   (deploy/rollback-update.sh is the beta's and the candidate's: on live, the lines above.)"
    fi
  fi
  exec 1>&3 2>&4
  sleep 0.2
  exit "$code"
}
trap report EXIT

# ---- 0b. This checkout, ready --------------------------------------------------------------------------------------------
gate 0 "the release checkout" "the git-ignored files linked (public/d2 from the batch worktree, the rest from the main checkout), nothing uncommitted, origin/main in it, Docker running, live's address and keys in .env.deploy (by name)" "a minute" "nothing to roll back: only this checkout's links"
missing=
# A link to the first of its sources there (the build, the suite and the smoke read them; never committed). fonts-ko and
# fonts-zh and fonts-zh-tw are copied: small files the packaged app carries (desktop/verify-package.ts fails a package without them).
#   link <path> link|copy "<the fix where none has it>" <source>...
link() {
  local path=$1 how=$2 fix=$3 from=
  shift 3
  if [ -e "$path" ]; then echo "here:   $path$([ -L "$path" ] && echo " -> $(readlink "$path")")"; return; fi
  for from in "$@" ''; do [ -z "$from" ] || [ ! -e "$from" ] || break; done
  if [ -z "$from" ]; then missing+=$'\n'"   $path: not here, nor at $*. $fix"; return; fi
  mkdir -p "$(dirname "$path")"
  local target=$from
  [ ! -d "$from" ] || target=$(cd "$from" && pwd -P)
  if [ "$how" = copy ]; then cp -R "$from" "$path"; else ln -s "$target" "$path"; fi
  echo "$([ "$how" = copy ] && echo copied || echo linked): $path <- $from"
}
batch_wt="$worktrees/batch"
link node_modules link "npm ci in the batch worktree ($batch_wt)" "$main_checkout/node_modules" "$batch_wt/node_modules"
link .env.deploy link "deploy/online.md says what it holds" "$main_checkout/.env.deploy"
# The extraction batch/next's checks run on first: on 23 Nov the main checkout's (5 Nov, 78 runewords, D2R's missing)
# failed five of the suite's tests that the batch's (11 Nov, 94) passes, and tools/extract-check.ts passed both.
link public/d2 link "the extraction (tools/extract.ts)" "$batch_wt/public/d2" "$main_checkout/public/d2"
link public/landing link "node tools/landing-shots.ts in the main checkout" "$main_checkout/public/landing" "$batch_wt/public/landing"
link public/fonts-ko copy "node tools/korean-fonts.ts in the main checkout" "$main_checkout/public/fonts-ko" "$batch_wt/public/fonts-ko"
for font in kodia irisl; do [ -f "public/fonts-ko/$font.woff2" ] || missing+=$'\n'"   public/fonts-ko/$font.woff2: missing (node tools/korean-fonts.ts): the Mac package fails without it"; done
link public/fonts-zh copy "node tools/chinese-fonts.ts in the main checkout" "$main_checkout/public/fonts-zh" "$batch_wt/public/fonts-zh"
for font in title text; do [ -f "public/fonts-zh/$font.woff2" ] || missing+=$'\n'"   public/fonts-zh/$font.woff2: missing (node tools/chinese-fonts.ts): the Mac package fails without it"; done
link public/fonts-zh-tw copy "node tools/chinese-fonts.ts in the main checkout" "$main_checkout/public/fonts-zh-tw" "$batch_wt/public/fonts-zh-tw"
for font in title text; do [ -f "public/fonts-zh-tw/$font.woff2" ] || missing+=$'\n'"   public/fonts-zh-tw/$font.woff2: missing (node tools/chinese-fonts.ts): the Mac package fails without it"; done
[ ! -f index.html ] || for shot in $(grep -o '\./landing/[a-z-]*\.webp' index.html | cut -c3- | sort -u); do
  [ -f "public/$shot" ] || missing+=$'\n'"   public/$shot: missing (node tools/landing-shots.ts): downloads.sh's smoke refuses without it"
done
[ -f public/d2/units.json ] || missing+=$'\n'"   public/d2/units.json: public/d2 is empty (tools/extract.ts)"
if [ -f public/d2/units.json ] && ! node tools/extract-check.ts public/d2 >/dev/null 2>&1; then missing+=$'\n'"   public/d2: older than this build reads (node tools/extract-check.ts public/d2 says which part to extract again)"; fi
# D2R's Warlock (HOR-4429): a release's extraction is a D2R one that has him, so gate 6 puts the D2R sim pack beside the
# classic one and his rows into the server's tables. A classic one passes extract-check and would leave every D2R
# player's run refused `no_simulation`.
if [ -f public/d2/units.json ] && ! node -e 'process.exit(JSON.parse(require("fs").readFileSync("public/d2/warlock.json","utf8")).installed === true ? 0 : 1)' 2>/dev/null; then missing+=$'\n'"   public/d2: no Warlock (warlock.json): a release's extraction is from a Diablo II: Resurrected install that has him (node tools/extract.ts \"<D2R folder>\" in the batch worktree)"; fi
if [ -f .env.deploy ]; then
  # The admin key with --skip-server too: gate 7 asks live which replay kits it serves (HOR-9290).
  keys="D2_DEPLOY_HOST D2_DEPLOY_KEY D2_DEPLOY_DIR $ENV_KEY"
  [ -n "$skip_server" ] || keys+=" CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID"
  for key in $keys; do grep -q "^$key=" .env.deploy || missing+=$'\n'"   .env.deploy: no $key"; done
  grep -q '^D2_DISCORD_WEBHOOK=' .env.deploy || note ".env.deploy has no D2_DISCORD_WEBHOOK: #changelog won't be told (downloads.sh)"
fi
if [ -n "$(git status --porcelain --untracked-files=no -- . ':!.claude')" ]; then
  missing+=$'\n'"   uncommitted changes (the release ships a commit): $(git status --porcelain --untracked-files=no -- . ':!.claude' | head -3 | tr '\n' ' ')"
fi
git fetch -q origin 2>/dev/null || note "origin wasn't fetched: the next checks read what this checkout knows"
git merge-base --is-ancestor origin/main HEAD || missing+=$'\n'"   origin/main has commits this checkout doesn't: the release would drop them from main (merge origin/main in first)"
behind=$(git rev-list --count HEAD..origin/batch/next 2>/dev/null || echo 0)
[ "$behind" = 0 ] || note "origin/batch/next has $behind commits this release doesn't: not in it"
if [ -z "$skip_server" ]; then
  # wrangler deploy builds the replay container's image (live has its containers): HOR-7849 met Docker off with online held.
  docker info >/dev/null 2>&1 || missing+=$'\n'"   Docker isn't running: gate 4's wrangler deploy builds the replay container's image. Start Docker Desktop"
fi
if [ -n "$missing" ]; then die "== GATE 0 stops, nothing changed:$missing"; fi
# Every key the gates use, in the environment (22 Nov: the update's warn failed with no ONLINE_LIVE_ADMIN_KEY).
set -a
# shellcheck disable=SC1091
. ./.env.deploy
set +a
live_build=$(node deploy/feeds.ts live-build "$SITE" 2>/dev/null || echo none)
live_tag=
if [ "$live_build" != none ] && git rev-parse -q --verify "refs/tags/build/$live_build" >/dev/null; then live_tag="build/$live_build"; fi
[ -n "$live_tag" ] || live_tag=$(git tag --list 'build/*' --sort=-creatordate --no-contains HEAD | head -1)
echo "ok: the checkout is $(git rev-parse --short HEAD) on $branch, nothing uncommitted; live's installers are build $live_build"
echo "    what ships since ${live_tag:-the last build}: $(git rev-list --count --no-merges "${live_tag:-HEAD~1}..HEAD") commits; the changelog's tickets: $(ls changes/*.json 2>/dev/null | sed 's|.*/||; s|\.json||' | tr '\n' ' ' | grep . || echo "none waiting in changes/")"
echo "    the gates: 1 checks (~25 min), 2 fold and build (~40 min), 3 warned (${in} min), 4 server (~4 min), 5 open (~1 min), 6 installers (~20 min), 7 after (~2 min)$([ -n "$skip_server" ] && echo "; --skip-server: no 3-5")$([ -n "$skip_downloads" ] && echo "; --skip-downloads: no 2 and 6")"
echo "    online held: from gate 3's hold to gate 5's open, about 5 minutes; players are told $for minutes"

if [ -z "$dry" ]; then
  # Or the owner's written word for this run (the owner, 16 Dec: "scripts no need my typing as long as my command asking
  # you do it is there"): D2S_OWNER_WORD, his words quoted with where and when, in this run's environment alone.
  owner_word="${D2S_OWNER_WORD:-}"
  [ ${#owner_word} -ge 20 ] || [ -t 0 ] || die "deploy/live-release.sh runs from a person's terminal, on the owner's word (--dry-run runs anywhere)."
  what="build $build"
  [ -n "$skip_server" ] || what+=" and live's online server (players warned $in minutes ahead, online held about 5)"
  [ -z "$skip_downloads" ] || what="live's online server (players warned $in minutes ahead, online held about 5), no installers"
  [ -z "$rehearse" ] || what="a REHEARSAL on staging's online server (staging's players warned $in minutes ahead, held about 5$([ -z "$fail_open" ] || echo ", then rolled back on purpose")); live is not touched"
  if [ ${#owner_word} -ge 20 ]; then
    answer=release
    echo "Release $what, on the owner's written word (D2S_OWNER_WORD): $owner_word"
  else
    read -r -p "Release $what? Only on the owner's word. Type \"release\": " answer
  fi
  [ "$answer" = release ] || { step=; die "Stopped: nothing changed."; }
  echo "typed \"release\": the gates run, from the checks on"
fi
# online.sh live and online-mod's live changes ask no second time, at this same terminal: given to them alone, never to the
# suite's tests. And the moderation log's reasons name this script (maintenance.ts).
confirmed=(env D2S_LIVE_CONFIRMED=live D2S_UPDATE_BY=deploy/live-release.sh)
passed 0

# One heavy job at a time on the owner's Mac (docs/working.md): the suite, the balance check, the builds and the smokes.
lock_dir=${D2S_HEAVY_LOCK:-/tmp/d2s/d2s-heavy.lock}
if [ -d "$lock_dir" ]; then echo "== waiting for the Mac's heavy lock, held by: $(cat "$lock_dir/holder" 2>/dev/null || echo '?')"; fi
sh tools/heavy-lock.sh acquire live-release
locked=1

# ---- 1. The checks --------------------------------------------------------------------------------------------------------
if runs 1; then
  gate 1 "the checks" "npx tsc, npx tsc -p desktop, the full suite, the balance check against live's baseline, the wiki's stale pages (a note), live's server answering every call the update makes, the Worker live serves noted, the Worker built by wrangler's dry run" "25 min: the suite 11, the balance check 10" "nothing to roll back: nothing changed"
  npx tsc
  npx tsc -p desktop
  env -u D2S_OWNER_WORD npx vitest run --maxWorkers 2
  if [ -n "$skip_downloads" ]; then
    echo "the balance check: none (--skip-downloads: no game build ships)"
  else
    base_build=$(node -e 'try { console.log(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).build ?? "none") } catch { console.log("none") }' tools/harness/heroes/baseline.json)
    [ "$base_build" = "$live_build" ] || note "the balance baseline is $base_build's, and live is $live_build: what Moved may be live's own too (gate 7 saves this release's)"
    check_out="$state_dir/balance-check"
    npm run balance:check -- --workers 2 --out "$check_out"
    echo "the balance check passed (no FAIL); what Moved, for the owner: the check's report in $check_out"
  fi
  stale=$(node tools/wiki/stale.ts 2>/dev/null | grep -c '^src/wiki/pages/' || true)
  echo "-- the wiki: ${stale:-0} written pages stale (a note only: the website is down; npm run wiki:stale lists them, docs/release.md \"The wiki\")"
  # No leaderboard guard (the owner, 3 Dec): the VPS's leaderboard service it held releases to is retired (removed 19
  # Dec), the boards are the online server's.
  if [ -z "$skip_server" ]; then
    echo "-- live's server: every call the update makes, read with the admin key (nothing changed)"
    node online/maintenance.ts "$ENV_NAME" ready "$state_dir/ready.json"
    rm -f "$state_dir/ready.json"
    worker_now=$(cd online && CI=true npx wrangler deployments status --env "$ENV_NAME" --json </dev/null 2>/dev/null | node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>{try{const v=JSON.parse(s).versions??[];const top=v.slice().sort((a,b)=>(b.percentage??0)-(a.percentage??0))[0];if(top?.version_id)console.log(top.version_id)}catch{}})' || true)
    [ -n "$worker_now" ] || die "The Worker live serves now wasn't read (wrangler deployments status --env $ENV_NAME): gate 4's rollback needs it"
    # A run again after gate 4 deployed keeps the one from before the release.
    if [ -f "$state_dir/worker-before" ] && stamped 4; then echo "the Worker before this release: $(cat "$state_dir/worker-before") (kept from the run that deployed)"; else
      [ -n "$dry" ] || echo "$worker_now" > "$state_dir/worker-before"
      echo "the Worker live serves now, for the rollback: $worker_now"
    fi
    echo "-- the Worker built by wrangler's own dry run (no token: it can't reach the account)"
    deploy/online.sh "$ENV_NAME" --dry-run
    # The server goes up before the installers (gate 4, then 6): a MIN_BUILD raised with it would refuse every app on the
    # build before till gate 6's installers are out, with nothing to update to.
    min_of() { git show "$1:online/wrangler.toml" 2>/dev/null | awk '/^\[/{s=($0=="[env.live.vars]")} s && /^MIN_BUILD/{print; exit}'; }
    if [ -z "$skip_downloads" ] && [ "$(min_of "${live_tag:-HEAD}")" != "$(min_of HEAD)" ]; then
      die "This release changes live's MIN_BUILD ($(min_of "${live_tag:-HEAD}") to $(min_of HEAD)): with the server first, every app on the build before would be refused till gate 6's installers are out. Release the installers first (deploy/live-release.sh --skip-server), then the server (--skip-downloads)."
    fi
  fi
  passed 1
fi

# ---- 2. Fold and build ----------------------------------------------------------------------------------------------------
semver() { echo "${1:0:4}.$((10#${1:4:4})).${1#*.}"; }
built() {
  local feed=$1 v
  v=$(semver "$build")
  grep -q "^version: $v\$" "release/$feed" 2>/dev/null || return 1
  if [ "$feed" = latest-mac.yml ]; then
    # Both .dmgs it names, Apple silicon's and Intel's (HOR-8713), there and notarized.
    local dmg dmgs
    dmgs=$(sed -n 's/^ *- url: *//p' release/latest-mac.yml | tr -d "'\"\r" | grep '\.dmg$')
    [ "$(printf '%s\n' "$dmgs" | grep -c '\.dmg$')" = 2 ] || return 1
    for dmg in $dmgs; do
      [ -f "release/$dmg" ] && xcrun stapler validate -q "release/$dmg" >/dev/null 2>&1 || return 1
    done
  fi
}
# downloads.sh --dry-run before the installers are built refuses only for what gate 2 makes: judged on the rest.
downloads_dry() {
  local out code=0
  out=$(mktemp)
  deploy/downloads.sh --dry-run ${notes:+--notes "$notes"} 2>&1 | tee "$out" || code=$?
  if [ "$code" -ne 0 ] && [ -n "$dry" ] && [ "$(node tools/build-id.ts)" = dev ] && grep -q '^Dry run of build .*a check above would stop the release' "$out" \
    && ! grep -Eq "^(Commit first|The full takedown notice is live|VITE_ONLINE is set|Live's online server doesn't answer|release/.*isn't notarized)" "$out"; then
    note "downloads.sh --dry-run refused only for what gate 2 makes (the fold, the build tag, the installers): its smoke and the server's checks passed"
    code=0
  fi
  rm -f "$out"
  return "$code"
}
if runs 2; then
  gate 2 "fold and build" "the changelog folded once (tools/changelog.ts release --next --commit), the Mac (signed, notarized), Windows and Linux installers built into release/ (each only where release/ lacks this build's), then deploy/downloads.sh --dry-run: the installers checked, the .dmg notarized, the server, the smoke gate on this commit's game" "40 min: the builds 20, Apple's notarization the longest of them; the smoke 20" "nothing live changed: the fold commit and the build tag are local till gate 6 pushes the tag (git tag -d build/<it> and git reset --hard HEAD~1 undo them)"
  if [ "$(node tools/build-id.ts)" != dev ]; then
    echo "folded and tagged already: build $build ($(git rev-parse --short HEAD)); only what release/ lacks is built"
  elif compgen -G 'changes/*.json' >/dev/null; then
    if [ -n "$dry" ]; then node tools/changelog.ts release --next --dry-run; else node tools/changelog.ts release --next --commit; fi
  else
    echo "nothing to fold (no changes/*.json)"
  fi
  for platform in mac win linux; do
    case $platform in mac) feed=latest-mac.yml; npm_script=desktop:dist ;; win) feed=latest.yml; npm_script=desktop:dist:win ;; linux) feed=latest-linux.yml; npm_script=desktop:dist:linux ;; esac
    if built "$feed"; then echo "$platform: release/ holds build $build's already$([ $platform = mac ] && echo ", notarized")"
    elif [ -n "$dry" ]; then echo "$platform: would build: npm run $npm_script"
    else
      echo "-- $platform: npm run $npm_script"
      npm run "$npm_script"
    fi
  done
  if [ -z "$dry" ]; then
    build=$(node tools/build-id.ts)
    [ "$build" != dev ] || die "No build tag on $(git rev-parse --short HEAD) after the builds: desktop/dist.ts makes it"
    node deploy/feeds.ts check release "$build"
    for feed in latest-mac.yml latest.yml latest-linux.yml; do built "$feed" || die "release/$feed isn't build $build's$([ $feed = latest-mac.yml ] && echo ", or its .dmg isn't notarized"): build it again (rm release/$feed, then --from 2)"; done
  fi
  echo "-- the installers, the server and the smoke gate, as gate 6 will meet them: deploy/downloads.sh --dry-run"
  downloads_dry
  passed 2
fi
build=$(node tools/build-id.ts)
[ "$build" != dev ] || build=$(node tools/build-id.ts --next)

# ---- 3. Players warned, online held --------------------------------------------------------------------------------------
maintenance=(env D2S_UPDATE_BY=deploy/live-release.sh node online/maintenance.ts "$ENV_NAME")
if runs 3; then
  gate 3 "players warned, online held" "live's baseline (what's wrong already: a warning after, never a rollback), the update's notice (players warned at 10, 5 and 1 minutes, no new run in the last 2; the Discord message printed in the app's words), the wait, online held" "$((in + 1)) min: the warning's $in, then the hold" "warned, not held: npm run online:mod -- update clear --env live; held: node online/maintenance.ts live release <state> opens it"
  if [ -n "$dry" ]; then
    "${maintenance[@]}" baseline "$state_dir/dry.json"
    echo "would run: ${maintenance[*]} warn $online_state --in $in --for $for   (the Discord message below, with this run's times)"
    node -e 'import("./online/maintenance.ts").then((m) => { const at = Date.now() + Number(process.argv[1]) * 60000; const w = m.discordWarning({ at, back: at + Number(process.argv[2]) * 60000 }, true); const b = m.discordBack(true); console.log(`\n   warned:\n   ${w.en}\n   ${w.ko}\n\n   open:\n   ${b.en}\n   ${b.ko}\n`) })' "$in" "$for"
    echo "would run: ${maintenance[*]} wait $online_state; ${maintenance[*]} hold $online_state"
  else
    "${maintenance[@]}" baseline "$online_state"
    "${maintenance[@]}" warn "$online_state" --in "$in" --for "$for"
    warned=1
    if grep -q '"found":"none"' "$online_state"; then die "Live's server didn't set the update's notice (above): nothing goes up. Nobody was warned."; fi
    if grep -q '"found":"shut"' "$online_state"; then note "online play is shut by the owner: it stays shut through the update, and gate 5 leaves it so"; fi
    "${maintenance[@]}" wait "$online_state"
    "${maintenance[@]}" hold "$online_state"
    grep -q '"found":"shut"' "$online_state" || held=1
  fi
  passed 3
elif [ -z "$skip_server" ] && [ -z "$dry" ]; then
  grep -q '"found":"\(open\|held\)"' "$online_state" 2>/dev/null && held=1 && warned=1 || true
fi

# ---- 4. The server ----------------------------------------------------------------------------------------------------------
live_health() {
  local i
  for i in 1 2 3; do
    if curl -fsS --max-time 15 "$LIVE_API/health" | grep -q "\"environment\": *\"$ENV_NAME\""; then return 0; fi
    [ "$i" = 3 ] || sleep "${D2S_LIVE_RETRY_S:-10}"
  done
  return 1
}
live_open() {
  local i
  for i in 1 2 3; do
    if curl -fsS --max-time 15 "$LIVE_API/v1/notice" | node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>{const n=JSON.parse(s);process.exit(n.shut===false&&!n.update?0:1)})'; then return 0; fi
    [ "$i" = 3 ] || sleep "${D2S_LIVE_RETRY_S:-10}"
  done
  return 1
}
if runs 4; then
  gate 4 "live's online server" "deploy/online.sh live: D1's migrations, the Worker, the watcher (online stays held for the update), then live's health" "4 min" "the Worker before (gate 1 noted it): wrangler rollback <it> --env live, then open"
  if [ -n "$dry" ]; then
    echo "would run: D2S_LIVE_CONFIRMED=live deploy/online.sh live   (its dry run passed at gate 1; \"live\" typed once, at the start)"
    echo "then: curl $LIVE_API/health says \"environment\":\"live\"   (now: $(curl -fsS --max-time 15 "$LIVE_API/health" | head -c 120 || echo 'no answer'))"
  else
    "${maintenance[@]}" extend "$online_state"
    "${confirmed[@]}" deploy/online.sh "$ENV_NAME"
    live_health || die "$LIVE_API/health doesn't answer as live after the deploy"
    echo "ok: $LIVE_API/health answers as live"
  fi
  passed 4
fi

# ---- 5. Open ----------------------------------------------------------------------------------------------------------------
# Rollback first, as the beta's (HOR-7873), for what breaks the game: live's server not answering as live, or online not
# open, once the update opened it. The Worker before (gate 1's), held again around it, then open. What only moderators
# meet (the replays' backlog, a clear waiting) is said, never a rollback (the owner's 17 Nov).
rollback_server() {
  red "== ROLLBACK FIRST: live's server isn't right after the open. Undoing the server update."
  local worker_before
  worker_before=$(cat "$state_dir/worker-before" 2>/dev/null || true)
  [ -n "$worker_before" ] || { rolled="none: no Worker noted before the release"; return 1; }
  rolled=stopped
  "${maintenance[@]}" relapse "$online_state" || return 1
  (cd online && CI=true npx wrangler rollback "$worker_before" --env "$ENV_NAME" -m "live release $build rolled back at gate 5" -y </dev/null) || return 1
  live_health || return 1
  "${maintenance[@]}" release "$online_state" --rolled-back || return 1
  rolled=ok
}
if runs 5; then
  gate 5 "open" "online opened with the update's end (the Discord message printed in the app's words); live's health and notice checked (a failure rolls the server back on its own)$([ -n "$dials" ] && echo "; the dials $dials set")" "a minute" "automatic on a failed check: held again, the Worker before, open"
  if [ -n "$dry" ]; then
    echo "would run: ${maintenance[*]} release $online_state; then $LIVE_API/health and /v1/notice checked open"
    for d in ${dials//,/ }; do echo "would run: npm run online:mod -- replays ${d%%=*} ${d#*=} --env $ENV_NAME --reason \"live release $build\"   (now $(npm run -s online:mod -- replays --env $ENV_NAME 2>/dev/null | grep -A1 "\"${d%%=*}\": {" | sed -n 's/.*"value": *\([^,]*\).*/\1/p' | head -1 | grep . || echo '?'))"; done
    "${maintenance[@]}" watch "$state_dir/dry.json" 2>&1 | sed 's/: the update rolls back$/: for the moderators/' || note "what live's moderators meet (above), as it is now: a note, never a rollback"
    rm -f "$state_dir/dry.json" "$state_dir/dry.json.baseline"
  else
    "${maintenance[@]}" release "$online_state"
    opened=1
    # Online shut by the owner before the update stays shut (gate 3): its notice isn't checked open, or a good server
    # would be rolled back for the owner's own switch (found in review, 23 Nov).
    owners_shut=
    grep -q '"found":"shut"' "$online_state" 2>/dev/null && owners_shut=1
    if [ -n "$fail_open" ]; then
      red "== --rehearse-rollback: the open check is failed on purpose, to play the rollback"
      rollback_server || true
      exit 1
    fi
    if ! live_health || { [ -z "$owners_shut" ] && ! live_open; }; then rollback_server || true; exit 1; fi
    if [ -n "$owners_shut" ]; then echo "ok: $ENV_NAME answers as $ENV_NAME; online stays shut, as the owner had it before the update"
    else echo "ok: $ENV_NAME answers as $ENV_NAME, online open with no notice"
    fi
    for d in ${dials//,/ }; do
      "${confirmed[@]}" npm run online:mod -- replays "${d%%=*}" "${d#*=}" --env "$ENV_NAME" --reason "deploy/live-release.sh: $build ships it, on at release (the owner's word)"
    done
    "${maintenance[@]}" watch "$online_state" 2>&1 | sed 's/: the update rolls back$/: for the moderators/' || note "what live's moderators meet (above): a note for them, never a rollback (the owner's 17 Nov)"
  fi
  passed 5
fi

# ---- 6. The installers ------------------------------------------------------------------------------------------------------
staged_file="$state_dir/staged"
if runs 6; then
  # Gate 2's dry run played the smoke on this very commit (its stamp names HEAD itself, not an ancestor): not again
  # (HOR-9080; about 17 minutes). downloads.sh still checks its own stamp of that smoke, and plays it where there's none.
  reuse=
  if [ "$(grep '^2 ' "$stamps" 2>/dev/null | tail -1 | cut -d' ' -f3)" = "$(git rev-parse HEAD)" ]; then reuse=--reuse-smoke; fi
  if [ -n "$stage" ]; then
    gate 6 "the installers staged (--stage)" "deploy/downloads.sh --stage: the commit and release/ checked, the smoke gate ($([ -n "$reuse" ] && echo "gate 2's on this commit, not played again" || echo "played: gate 2 passed on another commit")), the simulation and sim pack into live's buckets, the upload into releases/$build.partial; no swap, no tag pushed, players playing" "$([ -n "$reuse" ] && echo "3 min: the upload" || echo "20 min: the smoke 17")" "nothing live changed: the .partial is unserved"
  else
    gate 6 "the installers" "deploy/downloads.sh: the commit and release/ checked, the smoke gate ($([ -n "$reuse" ] && echo "gate 2's on this commit, not played again" || echo "played: gate 2 passed on another commit")), the simulation and sim pack into live's buckets, the upload as release $build, the swap, the tag pushed, the feeds checked, Discord's #changelog" "$([ -n "$reuse" ] && echo "4 min: the upload" || echo "20 min: the smoke 17")" "deploy/rollback.sh puts the installers and feeds before back (an app that updated keeps the new build: fix forward)"
  fi
  if [ -n "$dry" ]; then
    echo "deploy/downloads.sh --dry-run ran at gate 2: the real one is the same with the upload$([ -n "$stage" ] && echo " into releases/$build.partial (--stage: no swap, no push)" || echo ", the swap and the push")$([ -z "$reuse" ] || echo ", and --reuse-smoke")"
  elif [ -n "$stage" ]; then
    rm -f "$staged_file"
    deploy/downloads.sh --stage ${reuse:+"$reuse"}
    # Gate 7 posts #changelog after the open, with these notes.
    printf '%s %s\n' "$build" "${notes:--}" > "$staged_file"
  else
    downloads_out=$(mktemp)
    deploy/downloads.sh ${reuse:+"$reuse"} ${notes:+--notes "$notes"} 2>&1 | tee "$downloads_out"
  fi
  passed 6
fi

# ---- 7. After -----------------------------------------------------------------------------------------------------------------
if runs 7; then
  gate 7 "after" "the feeds verified, the replay kit of every build live serves none of put (made from its build's worktree), the balance baseline saved for $build and committed, the website rebuilt from the release and put up (deploy/site.sh), main and batch/next fast-forwarded to the release and pushed, the Linear and Now checklist" "3 min" "none: everything is live (deploy/rollback.sh for the installers)"
  staged_notes=
  [ ! -f "$staged_file" ] || [ "$(cut -d' ' -f1 "$staged_file")" != "$build" ] || staged_notes=$(cut -d' ' -f2- "$staged_file")
  if [ -n "$skip_downloads" ]; then echo "the feeds: no installers in this release"
  elif [ -n "$dry" ]; then echo "would run: node deploy/feeds.ts verify $SITE $build release"
  elif [ -n "$staged_notes" ]; then
    # Staged at gate 6 (--stage): the swap was the hold's (update-live.sh --installers). Nothing goes on without it.
    node deploy/feeds.ts verify "$SITE" "$build" release || die "Build $build's installers aren't what players get (above): staged at gate 6, they go live in the hold, tools/selfhost/update-live.sh --min-build $build --installers $build. Nothing pushed."
  else node deploy/feeds.ts verify "$SITE" "$build" release
  fi
  if [ -n "$staged_notes" ]; then
    # Discord's #changelog after the open (HOR-9080: never from inside the hold), as downloads.sh's step 10 posts it.
    [ "$staged_notes" = - ] && staged_notes= || true
    D2_DISCORD_WEBHOOK="${D2_DISCORD_WEBHOOK:-}" node deploy/announce.ts "$build" ${staged_notes:+--notes "$staged_notes"} || note "announce: not posted to #changelog (above): node deploy/announce.ts $build${staged_notes:+ --notes $staged_notes}"
    rm -f "$staged_file"
  fi
  # Every build's replay kit (HOR-9290): players' apps replay another build's runs only with its kit, and on 9 Dec five
  # builds had none (about 19,000 jobs stranded) because putting one was a hand step. Each kit live's GET /v1/admin/kits
  # doesn't list, of a build whose tag origin has since 20261120.1 (this release's own among them), is made from that
  # build's detached worktree (<worktrees>/b-<id>-kits, made where missing) and put, under this release's heavy-lock
  # place; then live is asked again, and the release isn't done while a build lacks its kit. A --from 7 puts only those
  # still missing.
  if [ -n "$rehearse" ]; then echo "the replay kits: not put (a rehearsal: staging needs no old builds' kits)"
  elif [ -n "$dry" ]; then node tools/replay/liveKits.ts put-missing live --worktrees "$worktrees" --dry-run || die "Live wasn't asked which replay kits it serves (above): the real gate 7 would stop there"
  else node tools/replay/liveKits.ts put-missing live --worktrees "$worktrees" || die "A build's replay kit isn't served (above): its players' runs wait where no other build's app can replay them. Fix what it says, then deploy/live-release.sh --skip-server --from 7 (it puts only the kits still missing; by hand: deploy/online.md, \"Players' apps on other builds\")"
  fi
  # The shipped chunks' shapes (HOR-9710): what the server tells an edited copy of our chunk by. After the server is up,
  # whose put takes them; a moderator's note alone waits on it, so a failure is a note.
  if [ -n "$skip_downloads" ]; then echo "the shipped chunks' shapes: unchanged (no game build shipped)"
  elif [ -n "$rehearse" ]; then echo "the shipped chunks' shapes: not put (a rehearsal)"
  else node tools/replay/chunkPut.ts put live --release release --build "$build" ${dry:+--dry-run} || note "the shipped chunks' shapes: not put (above), so an edited copy of this build's chunks isn't noted: node tools/replay/chunkPut.ts put live --release release --build $build"
  fi
  check_out="$state_dir/balance-check"
  if [ -n "$skip_downloads" ]; then echo "the balance baseline: unchanged (no game build shipped)"
  elif [ -n "$dry" ]; then echo "would run: npm run balance:check -- --save-baseline $build --report --out $check_out, and commit tools/harness/heroes/baseline.json"
  elif [ ! -f "$check_out/check.json" ]; then note "no balance check kept in $check_out (gate 1's): save the baseline by hand, docs/release.md \"The balance check\""
  else
    npm run balance:check -- --save-baseline "$build" --report --out "$check_out"
    if git diff --quiet -- tools/harness/heroes/baseline.json; then echo "the balance baseline: unchanged"; else
      git add tools/harness/heroes/baseline.json
      git commit -q -m "Balance check: the baseline is live's $build ($(git rev-parse --short HEAD)), played $(date '+%e %b' | sed 's/^ //')" -m "Docs: docs/release.md still holds (deploy/live-release.sh gate 7 saves the baseline as it says)"
      echo "committed: the balance baseline is $build's"
    fi
  fi
  # The website (HOR-8691, deploy/site.md): built from this release's commit and put up, so its wiki and leaderboard
  # read the build players get. Its own refusals stand (it waits while the takedown notice is live), and a failure here
  # is a note, never the release's: the installers and the server are live already.
  if [ -n "$rehearse" ]; then echo "the website: not put up (a rehearsal)"
  elif [ ! -x deploy/site.sh ]; then note "no deploy/site.sh in this release: the website stays as it was"
  elif [ -n "$dry" ]; then echo "would run: deploy/site.sh   (the website built from $(git rev-parse --short HEAD) and put up; it refuses while the takedown notice is live)"
  else deploy/site.sh || note "the website wasn't put up (deploy/site.sh said why): run deploy/site.sh again from $(pwd) once fixed"
  fi
  git fetch -q origin
  # main is the build players' installers are on: a server update with no installers moves batch/next alone, and main
  # waits for the next installers (found in review, 23 Nov: it pushed batch/next's unreleased app changes to main). A
  # rehearsal pushes nothing.
  pushes="main batch/next"
  [ -z "$skip_downloads" ] || { pushes="batch/next"; echo "origin/main: left at the installers players have (no installers in this release)"; }
  [ -z "$rehearse" ] || { pushes=""; echo "a rehearsal: nothing pushed, no checkout moved"; }
  for b in $pushes; do
    if git merge-base --is-ancestor HEAD "origin/$b"; then echo "origin/$b has the release already"
    elif ! git merge-base --is-ancestor "origin/$b" HEAD; then note "origin/$b moved during the release: merge the release into it (node tools/merge.ts $branch in its checkout), not fast-forwarded"
    elif [ -n "$dry" ]; then git push --dry-run -q origin "HEAD:refs/heads/$b" && echo "would push: $(git rev-parse --short HEAD) to origin/$b (a fast-forward)"
    else git push -q origin "HEAD:refs/heads/$b" && echo "pushed: origin/$b is the release, $(git rev-parse --short HEAD)"
    fi
  done
  if [ -z "$dry" ] && [ -n "$pushes" ]; then
    git fetch -q origin
    for pair in "$main_checkout main" "$worktrees/batch batch/next"; do
      dir=${pair% *}; b=${pair##* }
      [[ " $pushes " == *" $b "* ]] || continue
      [ -d "$dir" ] && [ "$(git -C "$dir" rev-parse --abbrev-ref HEAD 2>/dev/null)" = "$b" ] || continue
      git -C "$dir" merge --ff-only -q "origin/$b" 2>/dev/null && echo "fast-forwarded: $dir ($b)" || note "$dir ($b) didn't fast-forward: git -C \"$dir\" merge --ff-only origin/$b"
    done
  fi
  fold=$(git log --format=%H -1 --grep="^Release $build:" HEAD || true)
  tickets=$( { [ -z "$fold" ] || git log -1 --format=%B "$fold"; ls changes/*.json 2>/dev/null || true; } | grep -oE 'HOR-[0-9]+' | sort -t- -k2 -n -u | tr '\n' ' ' || true)
  echo ""
  if [ -n "$rehearse" ]; then echo "a rehearsal: no checklist (nothing shipped)"
  elif [ -n "$skip_downloads" ]; then
    # A server update ships no build: changes/*.json wait for the next installers, and only the server's tickets are done.
    bold "-- The checklist (whoever runs this does it):"
    echo "   Tickets: each ticket this server update carries to Done, with a line naming live's Worker now"
    echo "           ($(cd online && CI=true npx wrangler deployments status --env live --json </dev/null 2>/dev/null | node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>{try{console.log(JSON.parse(s).versions[0].version_id.slice(0,8))}catch{console.log("wrangler deployments status --env live")}})' || true)); changes/*.json stay for the next installers (an app change rides those)"
    echo "   Dials: $([ -n "$dials" ] && echo "set at gate 5: $dials" || echo "none set")"
  else
    bold "-- The checklist (whoever runs this does it; docs/release.md):"
    echo "   Tickets: \"Ship D2 Survivors $build\" (Chore, Release) Done, with this log's gates and times;"
    echo "           to Done, each with a line naming $build: ${tickets:-none in the fold}"
    echo "   Dials: $([ -n "$dials" ] && echo "set at gate 5: $dials" || echo "none set: a ticket that shipped behind a dial (off by default) is the owner's to turn on, at release: npm run online:mod -- replays <dial> <n> --env live")"
    echo "   The release worktree, once nothing's left: git worktree remove --force \"$ROOT\" && git branch -D $branch"
  fi
  passed 7
fi
step=
# --to: where the next run starts (gates 3-5 are none with --skip-server).
next=$(( ${to:-7} + 1 )); if [ -n "$skip_server" ] && [ "$next" -ge 3 ] && [ "$next" -le 5 ]; then next=6; fi
if [ -n "$stage" ] && [ "${to:-7}" = 6 ] && [ -z "$dry" ]; then result="build $build's installers are STAGED, nothing players get changed. The hold, one command from this checkout ($ROOT): sh tools/selfhost/update-live.sh --in 10 --for 10 --min-build $build --installers $build; then deploy/live-release.sh --skip-server --from 7"
elif [ -n "$to" ] && [ "$next" -le 7 ]; then result="gates up to $to $([ -n "$dry" ] && echo "dry run done" || echo passed), as --to asked: the rest by deploy/live-release.sh$([ -z "$skip_server" ] || echo " --skip-server") --from $next"
elif [ -n "$rehearse" ]; then result="the rehearsal on staging passed: warned, held, deployed and open (live untouched)"
elif [ -n "$dry" ]; then result="the dry run passed every gate: nothing on live changed"
elif [ -n "$skip_server" ]; then result="build $build's installers are live (the server left as it was)"
elif [ -n "$skip_downloads" ]; then result="live's online server is updated and open (no installers)"
else result="build $build is live: the server updated and open, the installers out"
fi
printf '\n\033[1;32m== RESULT: %s, in %s.\033[0m\n' "$result" "$(took $((SECONDS - started)))"
