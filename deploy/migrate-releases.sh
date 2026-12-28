#!/usr/bin/env bash
# Once (HOR-512): moves the server from one dist/ folder updated in place to the releases layout deploy.sh and
# rollback.sh work in (deploy/release-remote.sh). The live dist/ becomes releases/<its build>, hard-linked (instant, no
# space), and dist a link to it, which Caddy serves as before: its root stays /home/deploy/d2survivors.example/dist. The
# old folder stays as dist.pre-releases until it's removed by hand.
#   deploy/migrate-releases.sh --dry-run [build]   the steps, changing nothing
#   deploy/migrate-releases.sh [build]             the migration; the build is read from the live bundle if not given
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
build=
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry=1 ;;
    [0-9]*) build=$arg ;;
    *) echo "Unknown argument $arg ([--dry-run] [build])" >&2; exit 1 ;;
  esac
done
if [ -n "$build" ] && ! [[ "$build" =~ ^[0-9]{8}\.[0-9]+$ ]]; then
  echo "$build isn't a build number (20261017.14)" >&2
  exit 1
fi

ssh=(ssh -i "$D2_DEPLOY_KEY" -o BatchMode=yes "$D2_DEPLOY_HOST")
"${ssh[@]}" "bash -s -- '$site' status" < deploy/release-remote.sh
"${ssh[@]}" "bash -s --${dry:+ --dry-run} '$site' migrate${build:+ '$build'}" < deploy/release-remote.sh
