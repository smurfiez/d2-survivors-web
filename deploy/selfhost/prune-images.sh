#!/bin/sh
# Old images of the online server removed on the box (HOR-9281, deploy/selfhost.md "Installing it on the box", step 1), run by the scripts that
# build one (tools/selfhost/box-image.sh for live, box-beta.sh's image for the beta) once the new image is built. Every
# update builds an image of its own (~90 MB not shared with the others, about four a day across live and the beta) and
# nothing removed them: 35 on 10 Dec, ~3 GB, ~0.3 GB more a day on a disk that can't grow.
# Kept: the repository's :current and :rollback, its KEEP newest commit tags, and every image a container uses (running
# or stopped). Only the named repository is touched: the replays' images and the base image are left as they are. An
# image another tag still names stays (docker rmi of a tag only drops the tag then), and a tag docker won't remove is
# passed over: this never fails the build that runs it.
#   ssh <box> sh -s <repository> [keep] < deploy/selfhost/prune-images.sh       keep defaults to 3
set -u
repo=${1:?usage: prune-images.sh <repository> [keep]}
keep=${2:-3}
id() { docker image inspect --format '{{.Id}}' "$1" 2>/dev/null || true; }
held=" $(id "$repo:current") $(id "$repo:rollback") $(docker ps -aq | xargs -r docker inspect --format '{{.Image}}' 2>/dev/null | tr '\n' ' ') "
n=0; gone=0
# docker images lists the newest first.
for tag in $(docker images "$repo" --format '{{.Tag}}'); do
  case $tag in current|rollback|'<none>') continue ;; esac
  n=$((n + 1))
  [ "$n" -le "$keep" ] && continue
  full=$(id "$repo:$tag")
  [ -n "$full" ] || continue
  case $held in *" $full "*) continue ;; esac
  if docker rmi "$repo:$tag" >/dev/null 2>&1; then gone=$((gone + 1)); fi
done
echo "  $repo: $gone old image tag(s) removed; :current, :rollback and the $keep newest kept"
