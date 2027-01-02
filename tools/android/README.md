# D2 Survivors Android APK shell

A thin native Kotlin/Gradle WebView shell for `https://d2s.smurfiez.com/play/`
(package `com.smurfiez.d2survivors`). It adds:

- landscape-only gameplay (`sensorLandscape` requested on `/play*`, unspecified on
  `/setup*` and `/shim/sync*`, with the activity manifest launched unspecified so
  setup can be portrait), immersive sticky fullscreen, cutout short edges
  and keep-screen-on;
- app-private `/d2/*` asset storage in `filesDir/d2/` (`active.json`,
  `g-<timestamp>/`, `.staging/`), served to the WebView and its service worker
  with `Accept-Ranges: bytes`, HTTP `206` slicing, MIME types and
  `Cross-Origin-Resource-Policy: same-origin`;
- two-way P2P asset sync: native `.zip` import, chunked WebRTC staging writes
  and chunked export packing;
- background play during active runs (or active syncs) via a `specialUse`
  foreground service, partial WakeLock + WifiLock, and a native 30 Hz ticker
  that drives the page's `requestAnimationFrame` loop while backgrounded;
- Google/Discord sign-in through Chrome Custom Tabs with a loopback callback;
- silent background APK self-updates from GitHub Releases (`android/v*`).

## Build

Requirements: JDK 21, Gradle 8.11+ (8.14.9 tested), Android SDK with
`platforms;android-35` and `build-tools;35.0.0`.

```sh
node --test tools/android/test/preload.test.mjs
bash tools/android/build-apk.sh debug
# -> tools/android/app/build/outputs/apk/debug/app-debug.apk

bash tools/android/build-apk.sh release
```

The script pins JDK 21 through `/usr/libexec/java_home -v 21` when present and
defaults `ANDROID_HOME` to `$HOME/Library/Android/sdk`. The loaded game URL is `BuildConfig.GAME_URL` (default
`https://d2s.smurfiez.com/play/`), and the updater release feed is
`BuildConfig.RELEASES_API_URL` (default
`https://api.github.com/repos/smurfiez/d2-survivors-web/releases?per_page=10`);
override either with Gradle properties:

```sh
bash tools/android/build-apk.sh debug \
  -PD2S_GAME_URL=https://d2s.smurfiez.com/play/ \
  -PD2S_RELEASES_API_URL=https://api.github.com/repos/smurfiez/d2-survivors-web/releases?per_page=10
```

Release signing reads these environment variables (GitHub Secrets in CI):

| Variable | Meaning |
| --- | --- |
| `ANDROID_KEYSTORE_PATH` | Release keystore file |
| `ANDROID_KEYSTORE_BASE64` | Base64 keystore (decoded to a temporary file by `build-apk.sh`) |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Signing key alias |
| `ANDROID_KEY_PASSWORD` | Signing key password |

**Keystore continuity:** Android enforces matching signing certificates for
in-place APK upgrades. Keep the same release keystore across `android/v*`
releases so self-updates and manual APK installs keep `filesDir/d2/` and
WebView storage intact without requiring an uninstall first.

## Self-updates

`ShellUpdater.kt` checks `BuildConfig.RELEASES_API_URL` on a background IO
thread 5 seconds after startup (staying silent on offline or network errors
unless manually triggered). It picks the newest non-draft, non-prerelease entry
whose `tag_name` starts with `android/v` and compares its `major.minor.patch`
semver against `BuildConfig.VERSION_NAME`, preferring `*release*.apk` assets.

When a newer APK exists, it pushes `{ kind, version, build, percent, message, at }`
status updates to `window.__d2sShellUpdateStatus(...)` and displays a native
`AlertDialog` ("Update available (vX.Y.Z)", "Download & Install" / "Later").
On acceptance (or `window.__d2sShellUpdate.apply()`), it downloads the APK to
`cacheDir/updates/d2s-update.apk`, verifies `REQUEST_INSTALL_PACKAGES`
(`PackageManager.canRequestPackageInstalls()` on Android 8+, opening
`Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES` if not yet granted), and launches
the system package installer via `FileProvider` (`res/xml/file_paths.xml`,
authority `${applicationId}.fileprovider`).

## Layout

- `app/src/main/java/com/smurfiez/d2survivors/MainActivity.kt` — WebView
  (with third-party cookies enabled for Turnstile/OAuth and origin-checked
  `/d2/*` interception for both page and service worker requests), orientation
  switching, immersive mode, preload injection, WebMessage channels, file
  chooser, back-to-Escape, background ticker, updater wiring and lifecycle.
- `ShellUpdater.kt` — GitHub Releases `android/v*` semver check, APK streaming
  to `cacheDir/updates/`, install-permission prompt and `FileProvider` launch.
- `NativeAssetStore.kt` — `/d2/*` generation store, HTTP Range serving, `.zip`
  import validation/activation/sweep, P2P sync staging and export packing.
- `KeepAliveService.kt` — foreground service with notification, WakeLock and
  WifiLock (active run or sync only).
- `AuthBridge.kt` — loopback `127.0.0.1` OAuth callback + Chrome Custom Tabs.
- `app/src/main/assets/preload.js` — document-start bridge exposing
  `__d2sKeepAlive`, `__d2sBackgroundRenderSkip` + `d2s-background-change`,
  `__d2sAndroid`, `__d2sAndroidAssets`, `__d2sNativeSignIn`,
  `__d2sNativeSignInCancel`, `__d2sAuthResolve`, `__d2sAndroidTick`,
  `__d2sAndroidSetBackground`, `__d2sShellUpdate` and `__d2sShellUpdateStatus`.
- `test/preload.test.mjs` — Node VM harness tests for `preload.js`.
- `.github/workflows/android-apk.yml` (repo root) — `workflow_dispatch`, PR
  check on `tools/android/**`, and `android/v*` tag releases.

## Native protocol

`window.__d2sAndroidHost` carries JSON requests with `{ id, type, ... }` and
replies `{ id, ok, result | error }`. Types: `auth:signIn`, `auth:cancel`,
`bg:setRunActive`, `bg:setSyncActive`, `update:check`, `update:apply`,
`update:state`, `assets:readActive`, `assets:importZip`, `assets:syncBegin`,
`assets:syncChunk`, `assets:syncFinalize`, `assets:syncCancel`,
`assets:exportBegin`, `assets:exportReadChunk`, `assets:exportEnd`.

`window.__d2sAndroidBinary` carries array-buffer frames for P2P sync chunk
writes: `[4-byte big-endian meta length][UTF-8 JSON meta][chunk bytes]`, where
meta is `{ id, sessionId, sequence }`. The native reply is
`{ id, ok, result: { bytesWritten } }` on the same channel.
