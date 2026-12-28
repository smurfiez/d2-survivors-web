#!/usr/bin/env bash
# Build the static site tree (work/build/web) and deploy it to Cloudflare Pages.
#
# Deploy-time arguments (flags override environment variables):
#   --api-base <url>       private server origin baked into the client (required)
#   --build <id>           fork build id baked into /play/ and build.json (required)
#   --project-name <name>  Cloudflare Pages project name (required)
#
# Environment equivalents: API_BASE, BUILD, PROJECT_NAME, PAGES_BRANCH (default
# main, the Pages production branch).
# Requires: Node 22+, the source checkout with npm dependencies installed, and
# Wrangler authenticated (`npx wrangler login` or CLOUDFLARE_API_TOKEN). Builds
# work/dist/{web,setup,extract-worker.cjs,kit} from TypeScript source first.
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: tools/browser/deploy/pages/deploy.sh --api-base <url> --build <id> --project-name <name>

Flags (or env API_BASE / BUILD / PROJECT_NAME / PAGES_BRANCH):
  --api-base <url>       private server origin baked into the verifier client (required)
  --build <id>           fork build id, e.g. 20261224.1-fork.1 (required)
  --project-name <name>  Cloudflare Pages project name (required)
  PAGES_BRANCH           target branch (default main = production; set another for a preview)
  -h, --help             show this help
EOF
}

API_BASE="${API_BASE:-}"
BUILD_ID="${BUILD:-}"
PROJECT_NAME="${PROJECT_NAME:-}"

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

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../../.." && pwd)"
cd "$REPO_ROOT"

# api-base and build are deploy-time arguments: the same source tree can be
# built for a staging or production API origin without editing any source.
# --no-verify-kit: the source-built kit differs in bytes from kit.lock.json,
# which describes the live server's locked kit; build-web still injects its kitId.
node tools/browser/lib/build-src.mjs --build "$BUILD_ID"
node tools/browser/lib/build-web.mjs --api-base "$API_BASE" --build "$BUILD_ID" --no-verify-kit

# work/build/web is a complete static tree (bundled _headers/_redirects included).
# The Pages project's production branch is main; name it explicitly so
# deploying from a feature branch still updates https://d2s.smurfiez.com
# (override with PAGES_BRANCH for a preview deployment).
npx wrangler pages deploy work/build/web --project-name "$PROJECT_NAME" --branch "${PAGES_BRANCH:-main}"
