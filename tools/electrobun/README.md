# tools/electrobun

Electrobun desktop shell for the browser port, released through GitHub Releases.

The app is a thin Chromium (CEF) window that loads the deployed game at
`https://d2s.smurfiez.com/play/`. It ships no web tree, game or Diablo II files:
the static site is built from the upstream TypeScript source (`vite build`
through `node tools/browser/lib/build-src.mjs`, then
`node tools/browser/lib/build-web.mjs`) and deployed to Cloudflare Pages,
extracted game data stays in the app's persistent webview profile (OPFS) on the
player's machine, and online play still uses the private server. There is no
de-minified tree or extracted desktop bundle in the shell or in the site build.
`D2S_GAME_URL` overrides the start URL for local development.

## Background behavior

The game must keep running when the window is unfocused, covered by another
window, minimized, or hidden - the same requirement the earlier desktop build met with
`backgroundThrottling: false`, plus no self-pause.

Two layers enforce it:

1. `electrobun.config.ts` bundles CEF on macOS, Windows and Linux and sets
   `chromiumFlags` on each platform: `disable-background-timer-throttling`,
   `disable-renderer-backgrounding`, `disable-backgrounding-occluded-windows`,
   `disable-background-mode`, and `autoplay-policy=no-user-gesture-required`.
   On Windows the GPU switches also include `force_high_performance_gpu` and
   `disable-gpu-sandbox` (the GPU child's sandbox init crashes on some Windows
   11 builds with "GPU process exited unexpectedly"; the window itself keeps
   `sandbox: true`). The runtime supplies `--use-angle=d3d11on12` explicitly,
   and every relaunch supplies the complete desired flag set because
   Electrobun replaces its child argv. `D2S_ANGLE=d3d11on12|d3d11|gl` is the
   runtime override; the host cannot reliably distinguish a build-time ANGLE
   from an explicit operator override, so the packaged config does not pin one.
   An explicit command-line `--use-angle` takes priority. COPY DIAGNOSTICS'
   `renderer:` line shows the GPU or `SOFTWARE RENDERING`.
   After the trusted game page loads, the preload's one-time WebGL probe reports
   a hardware renderer or a missing/known-software renderer to the host. The
   latter remembers `--use-angle=d3d11` in `<userData>/gpu-fallback.json` for
   this app version and relaunches once. A working hardware renderer—including
   Chromium's own successful D3D11 fallback—does not relaunch. ANGLE selection
   is never inferred from a vendor ID. The probe is limited to the game origin,
   disposes its own canvas without counting that as a GPU crash, and exposes no
   relaunch RPC to the page. This adds no game diagnostics or other preload API.
   A new app version resets to D3D11on12.
   Independently, the preload reports lost WebGL contexts as GPU crashes; after
   two crashes in the same app version the main process remembers the fallback
   in `<userData>/gpu-fallback.json` and relaunches with Chromium's
   `--disable-direct-composition` switch. AMD display adapters
   (`MatchingDeviceId` `pci\ven_1002&...` in the Windows display-adapter class
   registry key) relaunch with the switch on the first launch, because
   DirectComposition crashes the GPU process on AMD drivers. A new app version
   tries DirectComposition again; `D2S_DISABLE_DIRECT_COMPOSITION=1` or `0`
   forces or suppresses the fallback for diagnosis.
2. `src/bun/preload.js` is installed as the main-frame preload. It keeps
   `document.hidden === false` and `document.visibilityState === "visible"` so
   the game's `visibilitychange` handler never pauses the run, and it replaces
   `requestAnimationFrame` with a hybrid pump: native rAF while the window is on
   screen, an unthrottled 60 Hz `setTimeout` pump while Chromium reports the page
   hidden (Chromium stops rAF for hidden pages even with timer throttling off).
   Cancellation and frame ordering are preserved; callbacks scheduled during a
   frame run on the next frame. It also cancels the browser's own `contextmenu`
   event in the capture phase, so the deployed site's older pages cannot open a
   right-click menu in the shell either.

The system sleep state still suspends the whole process, as it does in any app;
this covers window focus, occlusion, minimize and hide.

## Helper bundles in the Dock

Electrobun ships the CEF helper `.app` folders without an `Info.plist`, so macOS
can treat them as foreground apps. The `postBuild` hook
(`scripts/post-build.mjs`) writes `LSUIElement` plists for every helper in
`Contents/Frameworks/` before signing and update packaging, keeping the helpers
out of the Dock and app switcher.

## Audio format

Electrobun's CEF build includes an AAC encoder (WebCodecs `AudioEncoder`) but
no AAC decoder: AAC `.m4a` files fail with `DEMUXER_ERROR_NO_SUPPORTED_STREAMS`
and "media error 4". CEF can both encode and decode Opus, so the browser port
picks AAC when encode+decode work, then Opus (MP4 `.m4a`, 48 kHz, ~64/72 kbps)
when AAC decode is missing, and PCM `.wav` only when neither codec is usable
(`probeAudioFormat` in `tools/browser/shim/audio-aac.js`). Extraction inside
this app therefore produces compressed Opus audio at roughly the AAC size.
Generations extracted before that check existed contain silent AAC `.m4a`
audio and must be re-extracted once from the setup page.

## Sign-in and passkeys

CEF in this build has no platform authenticator (`PublicKeyCredential` exists but
`isUserVerifyingPlatformAuthenticatorAvailable()` is false), so Google/Apple
passkeys cannot complete inside the app window. The preload exposes
`__d2sElectrobunSignIn` / `__d2sElectrobunSignInCancel`; the game's browser
sign-in helper calls them when present. The Bun main process opens the system
browser at `/auth/<provider>/start?to=desktop:<port>&app=<challenge>`, listens
on an ephemeral `127.0.0.1` port for `/d2s-signin?code=...|error=...`, returns
the result to the page, and the window reloads with `#d2s-signin=<code>` so the
normal handoff stores the bearer session. Google, Discord and the fork's own
passkey flow all run in the system browser, where passkeys work. The server must
allow desktop loopback redirects (`D2S_ALLOW_DESKTOP_REDIRECT=1`).

## Native folder and file pickers

The macOS CEF build has no `CefDialogHandler`, so Chromium's own
file choosers never resolve there: `showDirectoryPicker()` stays pending and
`<input type=file>` never opens. The preload works around it without turning
off the window sandbox:

- `window.showDirectoryPicker` is replaced with a lazy `FileSystemDirectoryHandle`
  backed by host messages. The main process (`src/bun/picker.ts`) opens the
  native folder dialog with `Utils.openFileDialog({ canChooseDirectory: true })`,
  then serves directory listings, sizes and bounded read-at-offset chunks only
  inside the folder the user picked (real paths are checked against the picked
  root, so symlinks cannot escape).
- Clicks on `<input type=file>` are intercepted in the capture phase before
  CEF sees them. The same native dialog picks files; the input then carries a
  lazy `File`-like object whose `stream()`, `slice()` and `arrayBuffer()` read
  chunks through the bridge. This covers the sync page's **Import .zip File**
  and setup's `<input webkitdirectory>` fallback.
- Replies travel back with `webview.executeJavascript` calling
  `window.__d2sPickerResolve`; the window keeps `sandbox: true`, so the remote
  page still gets no Electrobun RPC.

## Run locally

Requires [Hutch](https://electrobun.dev/electrobun/guides/hutch/) on `PATH`
(`hutch` 0.31.0 is pinned in `hutch.config.ts` with Electrobun 2.5.0-beta.5,
which bundles CEF 158.0.7 / Chromium 158.0.8127.108).

1. Install dependencies and confirm the lockfile is unchanged:

   ```bash
   cd tools/electrobun
   hutch run install
   ```

   Check: exits 0 with `Checked ... installs ... (no changes)`.

2. Run the shell tests:

   ```bash
   node --test test/
   ```

   Check: all shell tests pass, including the external-browser sign-in bridge
   (`test/auth.test.mjs`); the preload's native rAF/timer, visibility, picker,
   sign-in and startup-GPU tests; and the host's versioned ANGLE relaunch,
   DirectComposition and independent crash-recovery transitions. The GPU harness
   simulates fresh process argv on each launch and cannot prove CEF/driver
   behavior: validate a packaged build on a real Windows AMD machine, checking
   first-launch DirectComposition, missing/software WebGL recovery, a healthy
   hardware-run no-retry, and a two-context-loss crash fallback. An unknown
   renderer diagnostic is deliberately insufficient evidence to retry.

3. Start the app:

   ```bash
   hutch run dev
   ```

   Check: a window titled **D2 Survivors** opens at 4:3 and shows the game or
   its setup page after loading `https://d2s.smurfiez.com/play/`. On the setup
   page, pressing **LOCATE DIABLO II…** opens a native **Open** folder dialog
   (the default profile shows setup until game data is extracted).

   To point the shell at the local browser harness instead, build the source
   outputs and serve them in another terminal:

   ```bash
   node tools/browser/lib/build-src.mjs
   node tools/browser/serve.mjs --api-base https://d2s-api.smurfiez.com --build dev
   ```

   then:

   ```bash
   D2S_GAME_URL=http://127.0.0.1:5299/play/ hutch run dev
   ```

   `D2S_GAME_URL` must be an `http(s)` URL without credentials; the window's
   navigation allowlist is built from that URL plus the sign-in origins in
   `src/shared/game.ts`.

4. Check background running: start a run, switch to another application for
   30 s, switch back. Check: no pause dialog appeared and the run timer advanced
   by the time spent away. Minimize the window for 60 s and restore it. Check:
   the run timer advanced by ~60 s with no pause. When unfocused the game's
   input state clears on `blur` as before, but the simulation does not pause.

5. Build a local release:

   ```bash
   hutch run build
   ```

   Build on the target OS (it cannot cross-build). Check: `artifacts/` contains
   the installer, the compressed update bundle, `stable-<os>-<arch>-checksum.json`
   and `stable-<os>-<arch>-update.json` for the host target.

## File layout

| Path | Role |
| --- | --- |
| `electrobun.config.ts` | App identity, CEF bundling and Chromium flags, signing switch, `release.baseUrl`. |
| `src/bun/index.ts` | Window, link handling, application menu, GitHub Releases update check. |
| `src/bun/auth.ts` | Main-process external-browser sign-in bridge: loopback listener + one-time code. |
| `src/bun/preload.js` | Main-frame preload: right-click menu suppression, visibility spoof + rAF pump, picker and sign-in host bridges. |
| `src/bun/picker.ts` | Main-process side of the picker bridge: native dialog, root-confined list/stat/read. |
| `src/shared/auth.ts` | Pure sign-in request validation, desktop start URL, loopback callback parsing. |
| `src/shared/game.ts` | Default game URL, sign-in origin allowlist, navigation rules, popup URL parsing. |
| `assets/` | App icon source (`icon.iconset`, `icon.ico`, `icon.png`) for all targets. |
| `test/auth.test.mjs` | Deterministic `node:test` coverage of sign-in validation, URL building and the bridge. |
| `test/preload.test.mjs` | Deterministic `node:test` coverage of the preload, picker handle and sign-in handoff. |
| `scripts/check-release-tag.mjs` | CI gate: tag `electrobun/v<version>` equals `app.version`. |
| `scripts/post-build.mjs` | macOS `postBuild` hook: `LSUIElement` `Info.plist` for every CEF helper bundle. |
| `hutch.config.ts` / `hutch.lock` | Pinned Electrobun 2.5.0-beta.5 build config and dependency lock. |

## GitHub Releases

`.github/workflows/electrobun-release.yml` runs on tags matching
`electrobun/v*`:

1. `check` verifies the tag matches `app.version` and runs the shell tests (`node --test test/`).
2. `build` builds every target in parallel: `macos-arm64`, `macos-x64`,
   `linux-x64`, `linux-arm64`, `win-x64`, `win-arm64` (CEF bundled). Tags
   containing `-canary.` build with `--env=canary`; all other tags build stable.
3. `publish` uploads the merged `artifacts/` to a GitHub Release
   (`prerelease: true` for canary tags) with generated release notes.

Stable builds point `release.baseUrl` at
`https://github.com/smurfiez/d2-survivors-web/releases/latest/download`, so
**Check for Updates…** in the app menu (macOS and Windows) downloads
`stable-<os>-<arch>-update.json` and its bundle from the latest stable release
and restarts into it. GitHub excludes prereleases from `/releases/latest`, so
canary builds are installed manually from the release page. Linux has no
Electrobun application menu; download updated installers from Releases.

### Cut a release

1. Edit `app.version` in `tools/electrobun/electrobun.config.ts` (for example
   `0.1.0` -> `0.2.0`) and commit it.
2. Run `node tools/electrobun/scripts/check-release-tag.mjs electrobun/v0.2.0`
   locally; check it prints the match.
3. Tag and push:

   ```bash
   git tag electrobun/v0.2.0
   git push origin electrobun/v0.2.0
   ```

   For a canary, use a prerelease version such as `0.2.0-canary.1` and tag
   `electrobun/v0.2.0-canary.1`.
4. Watch the **Electrobun Release** workflow. Check: all six build jobs pass,
   the publish job creates the release, and the release page lists installers
   (`macos-<arch>-D2Survivors.dmg`, `win-<arch>-D2Survivors-Setup.zip`,
   `linux-<arch>-D2Survivors-Setup.tar.gz`), `*-update.json`, `*-checksum.json`
   and `.tar.zst` bundles for each target.
5. Install the release on each platform and smoke-test the checklist below.

Never rename the files in `artifacts/`: the updater derives exact filenames from
the channel, OS and architecture.

### macOS signing

Unsigned builds work: on first launch macOS needs right-click -> **Open**.
Signing and notarization switch on automatically in `electrobun.config.ts` when
the repository secrets are present:

| Secret | Used when |
| --- | --- |
| `ELECTROBUN_DEVELOPER_ID` | Enables `codesign` for macOS canary/stable builds. |
| `ELECTROBUN_APPLEID`, `ELECTROBUN_APPLEIDPASS`, `ELECTROBUN_TEAMID` | Enables notarization with an Apple ID app-specific password. |
| `ELECTROBUN_APPLEAPIKEY`, `ELECTROBUN_APPLEAPIKEYPATH` | Alternative notarization credentials (path must exist on the runner). |

With no secrets set, the workflow still builds and publishes unsigned DMGs.

### Manual smoke checklist

Run once per release on macOS, Windows and Linux:

- [ ] Launch the installer; the app opens **D2 Survivors** and loads `/play/`.
- [ ] On the setup page, **LOCATE DIABLO II…** opens the native folder dialog;
      cancelling leaves the page usable, picking a Diablo II / D2R folder shows
      its verdict (or the missing-file message for a wrong folder).
- [ ] On `/shim/sync.html`, **Import .zip File** opens the native file dialog
      and a valid `.zip` pack imports to a new generation.
- [ ] Sign in with Discord or Google; the OAuth redirect leaves and returns to
      `/shim/signin.html`, then to the game, without the window getting stuck
      on a blocked navigation.
- [ ] Click the title-menu wiki or Discord link; it opens in the system
      browser and the game window stays on the game.
- [ ] Start a run, switch to another app for 30 s, switch back: the run timer
      advanced and the game is not paused.
- [ ] Minimize for 60 s, restore: the run timer advanced by ~60 s and the game
      is not paused.
- [ ] Quit and relaunch: extracted game data (OPFS) and saves are still present,
      so the setup gate does not reappear.
- [ ] On macOS/Windows, with the previous stable installed, use
      **Check for Updates…** against the new release: it downloads, restarts and
      the new version is running.
