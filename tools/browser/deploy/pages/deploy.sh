#!/usr/bin/env bash
# Build the static site tree (work/build/web) and deploy it to Cloudflare Pages.
#
# Deploy-time arguments (flags override environment variables):
#   --api-base <url>       private server origin baked into the client
#                          (defaults to https://d2s-api.smurfiez.com)
#   --build <id>           fork build id baked into /play/ and build.json
#                          (defaults to .build in replay.lock.json)
#   --project-name <name>  Cloudflare Pages project name (defaults to d2s)
#
# Environment equivalents: API_BASE, BUILD, PROJECT_NAME, PAGES_BRANCH (default
# main, the Pages production branch), FROM_SOURCE (default 1; 0 opts into the
# legacy deminified tree at work/deminified/web).
# Requires: Node 26, either src/ built via Vite (default) or the legacy
# de-minified web tree at work/deminified/web (produced by tools/deminify),
# setup assets built by node tools/browser/lib/build-setup-assets.mjs into
# work/dist/{setup,extract-worker.cjs,extract-parts.json} (deploy.sh runs it),
#
# the pre-bundled replay worker resolved via (1) $D2S_WORKER_PATH, (2) vendor/d2-replay/dist/browser-worker.js, or (3) ../../packages/replay/dist/browser-worker.js, verified by replay.lock.json,
# and Wrangler authenticated (`npx wrangler login` or CLOUDFLARE_API_TOKEN).
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: tools/browser/deploy/pages/deploy.sh [--api-base <url>] [--build <id>] [--project-name <name>]

Flags (or env API_BASE / BUILD / PROJECT_NAME / PAGES_BRANCH):
  --api-base <url>       private server origin baked into the verifier client
                         (optional; defaults to https://d2s-api.smurfiez.com)
  --build <id>           fork build id, e.g. 20261224.2 (numeric YYYYMMDD.N)
                         (defaults to .build in replay.lock.json)
  --project-name <name>  Cloudflare Pages project name (optional; defaults to d2s)
  --from-source          build game assets from src/ via Vite into work/dist/web (default)
  --deminified           legacy opt-in: use work/deminified/web instead of src/ (FROM_SOURCE=0)
  PAGES_BRANCH           target branch (default main = production; set another for a preview)
  -h, --help             show this help
EOF
}

API_BASE="${API_BASE:-https://d2s-api.smurfiez.com}"
BUILD_ID="${BUILD:-}"
PROJECT_NAME="${PROJECT_NAME:-d2s}"
FROM_SOURCE="${FROM_SOURCE:-1}"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --api-base)
      [ "$#" -ge 2 ] || { echo "deploy.sh: --api-base requires a value" >&2; exit 2; }
      API_BASE="$2"
      shift 2
      ;;
    --api-base=*)
      API_BASE="${1#*=}"
      shift
      ;;
    --build)
      [ "$#" -ge 2 ] || { echo "deploy.sh: --build requires a value" >&2; exit 2; }
      BUILD_ID="$2"
      shift 2
      ;;
    --build=*)
      BUILD_ID="${1#*=}"
      shift
      ;;
    --project-name)
      [ "$#" -ge 2 ] || { echo "deploy.sh: --project-name requires a value" >&2; exit 2; }
      PROJECT_NAME="$2"
      shift 2
      ;;
    --project-name=*)
      PROJECT_NAME="${1#*=}"
      shift
      ;;
    --from-source)
      FROM_SOURCE="1"
      shift
      ;;
    --deminified)
      FROM_SOURCE="0"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "deploy.sh: unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WEB_ROOT="$(cd "$SCRIPT_DIR/../../../.." && pwd)"

if [ -z "$BUILD_ID" ] && [ -f "$WEB_ROOT/replay.lock.json" ]; then
  BUILD_ID="$(node -e 'const fs=require("node:fs"); console.log(JSON.parse(fs.readFileSync(process.argv[1],"utf8")).build || "")' "$WEB_ROOT/replay.lock.json")"
fi

WORKER_PATH=""
if [ -n "${D2S_WORKER_PATH:-}" ] && [ -f "$D2S_WORKER_PATH" ]; then
  WORKER_PATH="$D2S_WORKER_PATH"
elif [ -f "$WEB_ROOT/vendor/d2-replay/dist/browser-worker.js" ]; then
  WORKER_PATH="$WEB_ROOT/vendor/d2-replay/dist/browser-worker.js"
elif [ -f "$WEB_ROOT/../../packages/replay/dist/browser-worker.js" ]; then
  WORKER_PATH="$WEB_ROOT/../../packages/replay/dist/browser-worker.js"
fi
if [ -z "$WORKER_PATH" ]; then
  echo "deploy.sh: browser-worker.js not found (checked \$D2S_WORKER_PATH, $WEB_ROOT/vendor/d2-replay/dist/browser-worker.js, $WEB_ROOT/../../packages/replay/dist/browser-worker.js)" >&2
  exit 1
fi

if [ -z "$API_BASE" ]; then
  echo "deploy.sh: --api-base <url> (or API_BASE) is required" >&2
  exit 2
fi
if [ -z "$BUILD_ID" ]; then
  echo "deploy.sh: --build <id> (or BUILD) is required" >&2
  exit 2
fi
if [ -z "$PROJECT_NAME" ]; then
  echo "deploy.sh: --project-name <name> (or PROJECT_NAME) is required" >&2
  exit 2
fi

cd "$WEB_ROOT"

# api-base and build are deploy-time arguments: the same de-minified (or Vite
# source-built) tree can be built for a staging or production API origin without
# editing any source. Deploys always verify replay.lock.json against the
# pre-bundled replay worker.
node tools/browser/lib/build-setup-assets.mjs

if [ "$FROM_SOURCE" = "1" ]; then
  npx vite build --outDir work/dist/web
  node tools/browser/lib/build-web.mjs --from-source --input work/dist/web --api-base "$API_BASE" --build "$BUILD_ID" --replay-worker "$WORKER_PATH" --verify-lock
else
  node tools/browser/lib/build-web.mjs --api-base "$API_BASE" --build "$BUILD_ID" --replay-worker "$WORKER_PATH" --verify-lock
fi

# work/build/web is a complete static tree (bundled _headers/_redirects included).
# The Pages project's production branch is main; name it explicitly so
# deploying from a feature branch still updates https://d2s.smurfiez.com
# (override with PAGES_BRANCH for a preview deployment).
npx wrangler pages deploy work/build/web --project-name "$PROJECT_NAME" --branch "${PAGES_BRANCH:-main}"
