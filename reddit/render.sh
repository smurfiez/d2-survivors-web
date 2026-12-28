#!/usr/bin/env bash
# Render the four subreddit graphics from reddit/src/*.html at exact pixel sizes.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="$HERE/src"
OUT="$HERE/out"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

if [ ! -x "$CHROME" ]; then
  echo "Chrome not found at $CHROME" >&2
  exit 1
fi

rm -rf "$OUT"
mkdir -p "$OUT"

render() {
  local template="$1" w="$2" h="$3" name="$4"
  local profile
  profile="$(mktemp -d "${TMPDIR:-/tmp}/d2s-reddit-render.XXXXXX")"
  "$CHROME" \
    --headless=new \
    --disable-gpu \
    --hide-scrollbars \
    --no-first-run \
    --no-default-browser-check \
    --allow-file-access-from-files \
    --force-device-scale-factor=1 \
    --user-data-dir="$profile" \
    --window-size="${w},${h}" \
    --screenshot="$OUT/$name.png" \
    "file://$SRC/$template" >/dev/null 2>&1
  rm -rf "$profile"
}

render icon.html 512 512 icon-512
render banner.html 1920 384 banner-1920x384
render banner-mobile.html 1600 480 banner-mobile-1600x480
render welcome-card.html 1200 630 welcome-card-1200x630

# Reddit's community-icon uploader requires exactly 256x256.
python3 - "$OUT" <<'PY'
import sys
from PIL import Image
out = sys.argv[1]
Image.open(f"{out}/icon-512.png").convert("RGB").resize((256, 256), Image.LANCZOS).save(
    f"{out}/icon-256.png"
)
PY

python3 "$HERE/lib/check_assets.py"
