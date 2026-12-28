#!/usr/bin/env bash
# Puts an earlier release back live in seconds (HOR-512, docs/release.md): the site's dist link swapped to it in one
# rename, its page, assets, d2/ and download/ (the installers and the desktop app's update feed) as they were with that
# build. Nothing is uploaded or rebuilt, and no tag changes.
#   deploy/rollback.sh                   the release before the live one
#   deploy/rollback.sh 20261017.13       that release
#   deploy/rollback.sh --list            the releases kept (the newest five) and which is live
#   deploy/rollback.sh --dry-run [build] what it would do
# A desktop app already updated to the rolled-back build keeps it (electron-updater never goes back a version) until a
# newer build ships: fix forward with the next deploy.
set -euo pipefail
cd "$(dirname "$0")/.."
source .env.deploy
: "${D2_DEPLOY_HOST:?set in .env.deploy}" "${D2_DEPLOY_KEY:?set in .env.deploy}" "${D2_DEPLOY_DIR:?set in .env.deploy}"
case "$D2_DEPLOY_DIR" in
  */d2survivors.example/dist) ;;
  *) echo "Refusing: $D2_DEPLOY_DIR (expected .../d2survivors.example/dist)" >&2; exit 1 ;;
esac
site=$(dirname "$D2_DEPLOY_DIR")

dry=
command=rollback
build=
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry=1 ;;
    --list) command=status ;;
    [0-9]*) build=$arg ;;
    *) echo "Unknown argument $arg ([--dry-run] [build], or --list)" >&2; exit 1 ;;
  esac
done
if [ -n "$build" ] && ! [[ "$build" =~ ^[0-9]{8}\.[0-9]+$ ]]; then
  echo "$build isn't a build number (20261017.13)" >&2
  exit 1
fi

ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes "$D2_DEPLOY_HOST" "bash -s --${dry:+ --dry-run} '$site' $command${build:+ '$build'}" < deploy/release-remote.sh
