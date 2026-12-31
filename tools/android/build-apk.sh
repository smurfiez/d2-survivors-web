#!/usr/bin/env bash
# Build the D2 Survivors Android APK shell.
#
#   bash tools/android/build-apk.sh debug
#   bash tools/android/build-apk.sh release
#
# Release signing reads ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD,
# ANDROID_KEY_ALIAS and ANDROID_KEY_PASSWORD (or ANDROID_KEYSTORE_BASE64, which
# is decoded to a temporary keystore for CI). Extra arguments are passed to
# Gradle, e.g. -PD2S_GAME_URL=https://example.test/play/ or -PD2S_VERSION_NAME=1.2.0.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Gradle 8.x cannot run on the Homebrew openjdk@25 that may be the default
# JAVA_HOME on macOS; pin JDK 21 when the macOS helper can find it.
if [[ -x /usr/libexec/java_home ]]; then
  JDK21="$(/usr/libexec/java_home -v 21 2>/dev/null || true)"
  if [[ -n "$JDK21" ]]; then
    export JAVA_HOME="$JDK21"
  fi
fi
if [[ -z "${JAVA_HOME:-}" || ! -x "${JAVA_HOME}/bin/java" ]]; then
  echo "build-apk.sh: JDK 21 not found; set JAVA_HOME to a JDK 21 install" >&2
  exit 1
fi
export PATH="$JAVA_HOME/bin:$PATH"

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$ANDROID_HOME}"
if [[ ! -d "$ANDROID_HOME" ]]; then
  echo "build-apk.sh: Android SDK not found at $ANDROID_HOME; set ANDROID_HOME" >&2
  exit 1
fi

if [[ $# -lt 1 ]]; then
  echo "usage: build-apk.sh <debug|release> [gradle args...]" >&2
  exit 2
fi
VARIANT="$1"
shift

KEYSTORE_TMP=""
cleanup() {
  if [[ -n "$KEYSTORE_TMP" && -f "$KEYSTORE_TMP" ]]; then
    rm -f "$KEYSTORE_TMP"
  fi
}
trap cleanup EXIT

if [[ -z "${ANDROID_KEYSTORE_PATH:-}" && -n "${ANDROID_KEYSTORE_BASE64:-}" ]]; then
  KEYSTORE_TMP="$(mktemp "${TMPDIR:-/tmp}/d2s-release.XXXXXX.keystore")"
  if printf '' | base64 --decode >/dev/null 2>&1; then
    printf '%s' "$ANDROID_KEYSTORE_BASE64" | base64 --decode > "$KEYSTORE_TMP"
  else
    printf '%s' "$ANDROID_KEYSTORE_BASE64" | base64 -D > "$KEYSTORE_TMP"
  fi
  chmod 600 "$KEYSTORE_TMP"
  export ANDROID_KEYSTORE_PATH="$KEYSTORE_TMP"
fi

case "$VARIANT" in
  debug)
    TASK="assembleDebug"
    APK="app/build/outputs/apk/debug/app-debug.apk"
    ;;
  release)
    TASK="assembleRelease"
    if [[ -n "${ANDROID_KEYSTORE_PATH:-}" ]]; then
      APK="app/build/outputs/apk/release/app-release.apk"
    else
      APK="app/build/outputs/apk/release/app-release-unsigned.apk"
    fi
    ;;
  *)
    echo "build-apk.sh: unknown variant '$VARIANT' (expected debug or release)" >&2
    exit 2
    ;;
esac

if [[ -n "${D2S_GAME_URL:-}" && " $* " != *" -PD2S_GAME_URL="* ]]; then
  set -- "-PD2S_GAME_URL=$D2S_GAME_URL" "$@"
fi

GRADLE_BIN="${GRADLE_BIN:-gradle}"
if ! command -v "$GRADLE_BIN" >/dev/null 2>&1; then
  echo "build-apk.sh: gradle not found; install Gradle 8.11+ or set GRADLE_BIN" >&2
  exit 1
fi

cd "$ROOT_DIR"
"$GRADLE_BIN" :app:"$TASK" --console=plain "$@"

if [[ ! -f "$APK" ]]; then
  echo "build-apk.sh: expected APK not found at $ROOT_DIR/$APK" >&2
  exit 1
fi
echo "APK: $ROOT_DIR/$APK"
