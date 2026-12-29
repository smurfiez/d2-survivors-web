# Execution Plan: Auto-Updates, Cloudflare Cache Safety & Offline Play

> **Target executor:** OpenCode (or any coding agent)
> **Workspace:** repo root (`d2-survivors-web`)
> **Status:** Ready to execute

## Goals & Locked-In Decisions

1. **Instant auto-updates on Cloudflare Pages** with **no R2** and **no 1-hour CDN cache staleness**:
   - Auto-stamp content hashes onto `/shim/*` and `/boot.js` imports during `build-web.mjs` so Cloudflare caches them immutably forever.
   - Explicitly forbid Cloudflare edge caching (`Cloudflare-CDN-Cache-Control: no-store`) on the unhashed entrypoints (`/play`, `/play/*`, `/sw.js`, `/build.json`, `/setup`, `/setup.html`, `/setup/*`, `/`, `/index.html`, `/changelog.json`, `/site.json`, `/manifest.json`).
2. **True offline play** (browser/PWA + Electrobun) after one online load:
   - Keep Electrobun as a thin shell (no bundled web snapshot inside the installer).
   - Extend `/sw.js` with an atomic app-shell precache (`d2s-shell-<build>-<shimTag>`) stamped by `build-web.mjs`.
   - `/play/` navigation uses **network-first with a ~2.5s timeout**, falling back to the cached shell when offline.
   - `/d2/*` remains **OPFS-only fail-closed 404** (unchanged).
3. **Strict version gate for Online play**:
   - Offline play never checks versions and works without internet.
   - Online play cannot start if the client's `window.__d2Build` / `window.__d2LockId` does not match `/build.json` (or when the server reports a mismatch).
   - On mismatch: **block starting the online run** and surface the game's native in-game `"click to reload"` prompt (no surprise auto-reload).
4. **Silent background Electrobun shell updates** (macOS, Windows, **and Linux**):
   - Keep `release.baseUrl` on GitHub Releases (Electrobun uses `bsdiff` `.patch` deltas automatically for N-1 → N).
   - Check and download silently in the background on startup + periodically; ignore network errors silently when offline.
   - Once `updateReady`, push status into the game's existing native `window.d2update` UI (`"Update ready: click to restart"`). Clicking restart applies the update via `Updater.applyUpdate()`.

## Repo Invariants (Do Not Break)

- `tools/browser/lib/build-web.mjs` output must remain **100% deterministic** (sorted walks, no wall-clock timestamps, two identical runs produce byte-identical output).
- `tools/browser/shim/sw.js` must remain a **classic (non-module) Service Worker** (no `import`/`export` syntax; `build-web.mjs` stamps a plain `const APP_SHELL_MANIFEST = ...;` block).
- `tools/electrobun/src/bun/index.ts` keeps `sandbox: true` on `BrowserWindow`; communication with the page goes strictly through `host-message` + `webview.executeJavascript`.
- Do **not** hand-edit `work/deminified/web` or `work/build/web`.
- Run tests with `node --test ...` (Node 22+/24).

---

## Task 1: Cloudflare Edge-Bypass Headers & Auto-Hashed Shim Imports

### Files
- Modify `tools/browser/deploy/pages/_headers`
- Modify `tools/browser/lib/build-web.mjs`
- Update/add tests in `tools/browser/test/build-web.test.mjs` and `tools/browser/test/boot-contract.test.mjs`

### Steps
1. **Update `tools/browser/deploy/pages/_headers`**:
   - For every unhashed entrypoint (`/`, `/index.html`, `/play`, `/play/*`, `/setup`, `/setup.html`, `/setup/*`, `/shim/extract/extractor.worker.js`, `/sw.js`, `/build.json`, `/boot.js`, `/extract-worker.cjs`, `/manifest.json`, `/changelog.json`, `/site.json`, `/claim`, `/claim/*`), replace bare `Cache-Control: no-cache` with:
     ```text
     Cache-Control: no-store, no-cache, must-revalidate
     CDN-Cache-Control: no-store
     Cloudflare-CDN-Cache-Control: no-store
     ```
   - Keep `/assets/*`, `/fonts-ko/*`, `/fonts-zh/*` as `Cache-Control: public, max-age=31536000, immutable`.
   - Keep `/shim/*` as `Cache-Control: no-cache` (or `public, max-age=31536000, immutable` only if every `/shim/*` import is query-hashed; keeping `no-cache` on `/shim/*` while adding `?v=<shimTag>` to all imports is safe for both direct hits and hashed module imports).
   - Ensure `/build.json` has an explicit block with the three `no-store` headers above.

2. **Update `assertHeaders(headersPath)` in `tools/browser/lib/build-web.mjs`**:
   - Assert that `_headers` contains `/build.json` and `Cloudflare-CDN-Cache-Control: no-store` (in addition to the existing `microphone=(self)` check).

3. **Auto-stamp `?v=<shimTag>` on shim module imports in `tools/browser/lib/build-web.mjs`**:
   - `computeShimTag(shimDir)` already computes a deterministic 8-char SHA-256 over all `.js`/`.mjs` files in `shimDir`.
   - After copying `shimDir` to `output/shim` and `boot.js` to `output/boot.js`, add a deterministic pass `stampShimImports(output, shimTag)` that rewrites static ES import/export specifiers targeting `./...js`, `../...js`, or `/shim/...js` (stripping any existing `?v=...` query) in `output/boot.js`, `output/shim/**/*.{js,mjs}` (excluding `replay-worker.js` which is pre-bundled), and `output/setup.html` / `output/setup/index.html` to append `?v=${shimTag}`.
   - Keep `assertShimRelativeImports(output)` passing (it already strips `[?#]` before checking file existence).

4. **Stamp `APP_SHELL_MANIFEST` into `output/sw.js` in `tools/browser/lib/build-web.mjs`**:
   - After step 8 (`fingerprintChangedAssets` and `build.json`), build the deterministic sorted list of URLs needed for offline `/play/` boot:
     - `"/play/"`
     - `"/boot.js?v=${encodeURIComponent(build)}-${shimTag}"` (the exact tag written into `play/index.html`)
     - Every `.js`/`.mjs` file under `output/shim/` (except `sw.js` and `boot.js`):
       - `/shim/replay-worker.js` (unqueried, since workers load it directly, or match the exact URL `replay-manager.js` loads—verify `replay-manager.js` first!)
       - All other `/shim/**/*.js` with `?v=${shimTag}` (matching the stamped imports)
     - `"/import/worker.js"`
     - All `/assets/*` files referenced by `play/index.html` and reachable from `/assets/` (simplest & safest: all files in `output/assets/` that belong to the game build — verify size stays ~10 MB uncompressed and deterministic sorted order).
   - Replace a placeholder marker in `output/sw.js` (e.g. `const APP_SHELL_MANIFEST = null;`) with:
     ```js
     const APP_SHELL_MANIFEST = {
       cacheName: "d2s-shell-<build>-<shimTag>",
       build: "<build>",
       lockId: "<lockId or null>",
       urls: [ /* sorted list */ ],
     };
     ```
   - Fail loudly in `buildWeb()` if the `const APP_SHELL_MANIFEST = null;` marker is missing from `shim/sw.js`.

### Verification (Task 1)
```bash
node --test tools/browser/test/build-web.test.mjs tools/browser/test/boot-contract.test.mjs
```

---

## Task 2: Atomic Offline Caching in `/sw.js`

### Files
- Modify `tools/browser/shim/sw.js`
- Create `tools/browser/test/sw-offline.test.mjs`

### Steps
1. **Add `const APP_SHELL_MANIFEST = null;` near the top of `tools/browser/shim/sw.js`**.
   - When `APP_SHELL_MANIFEST` is `null` (local dev via `serve.mjs` or unit tests without a manifest), `sw.js` behaves **identically to today** (only intercepts `/d2/*`).
2. **Add constants & helpers** (keep pure functions exportable or testable via `vm` / global mocks like existing browser tests):
   - `const CACHE_PREFIX = "d2s-shell-";`
   - `const NAV_TIMEOUT_MS = 2500;`
   - `NEVER_CACHE_PREFIXES = ["/d2/", "/v1/", "/auth/", "/ws-"]`
   - `NEVER_CACHE_PATHS = new Set(["/build.json", "/sw.js", "/changelog.json", "/site.json"])`
3. **`install` event**:
   - If `APP_SHELL_MANIFEST && Array.isArray(APP_SHELL_MANIFEST.urls) && APP_SHELL_MANIFEST.urls.length > 0`:
     - `event.waitUntil((async () => { ... })())`:
     - Open `caches.open(APP_SHELL_MANIFEST.cacheName)`.
     - Fetch every URL in `APP_SHELL_MANIFEST.urls` (use `{ cache: "reload" }` for `/play/` and unhashed HTML so HTTP cache never poisons the SW cache).
     - Verify every response is `res.ok`; if any fails, throw so `install` aborts atomically (leaving the previous valid SW + cache intact).
     - `cache.put(url, res)` for each URL.
     - Do **not** blindly `skipWaiting()` if a controlled client already exists and we want controlled reload—OR call `skipWaiting()` only on first install (`!self.registration.active`) and on explicit `message` `{ type: "d2s:sw:skipWaiting" }`.
       - *Important:* If an existing tab is open on an older build, keeping the new SW in `waiting` until the user reloads (or sends `d2s:sw:skipWaiting`) guarantees the currently running tab never has its module graph swapped out mid-session!
   - When `APP_SHELL_MANIFEST` is `null`, keep `self.skipWaiting()`.
4. **`activate` event**:
   - Delete every cache key starting with `CACHE_PREFIX` other than `APP_SHELL_MANIFEST?.cacheName`.
   - Call `self.clients.claim()`.
5. **`message` event**:
   - On `event.data?.type === "d2s:sw:skipWaiting"`, call `self.skipWaiting()`.
6. **`fetch` event**:
   - Keep `/d2/*` → `handleD2Asset(url.pathname)` first and unchanged.
   - If `!APP_SHELL_MANIFEST` or `url.origin !== self.location.origin`: return (browser default).
   - If `NEVER_CACHE_PATHS.has(url.pathname)` or `NEVER_CACHE_PREFIXES.some((p) => url.pathname.startsWith(p))`: return (always hit network).
   - **Navigation / HTML (`/play`, `/play/`, `/setup`, `/setup.html`, `/shim/sync.html`)**:
     - Network-first with `NAV_TIMEOUT_MS` (2500ms) race:
       - Try `fetch(request)` (with `{ cache: "no-store" }` for `/play/`).
       - If network succeeds with `res.ok`, return it.
       - On network error or timeout, return `caches.match(url.pathname === "/play" ? "/play/" : url.pathname)` from `APP_SHELL_MANIFEST.cacheName` (or fallback across `caches.match`).
   - **Hashed/static assets (`/assets/*`, `/shim/*`, `/boot.js`, `/import/worker.js`)**:
     - Cache-first from `APP_SHELL_MANIFEST.cacheName` (matching full `url.pathname + url.search`), falling back to `fetch(request)`.
7. **Write `tools/browser/test/sw-offline.test.mjs`**:
   - Test atomic install (all succeed → cached; 1 failure → install rejects, old cache untouched).
   - Test activate prunes old `d2s-shell-*` caches and leaves non-`d2s-shell-` caches alone.
   - Test `/play/` network-first: fast network wins; offline rejection falls back to cache; slow >2.5s network falls back to cache.
   - Test `/assets/*` and `/shim/*?v=...` cache-first.
   - Test `/build.json` and `/v1/*` are never intercepted/cached.
   - Test `/d2/*` still serves strictly from OPFS and never falls back to network.

### Verification (Task 2)
```bash
node --test tools/browser/test/sw-offline.test.mjs tools/browser/test/opfs-paths.test.mjs
```

---

## Task 3: Live `window.d2update` Bridge & Online Version-Match Gate

### Files
- Modify `tools/browser/shim/bridge-update.js`
- Modify `tools/browser/shim/online.js`
- Modify `tools/browser/shim/index.js`
- Create `tools/browser/test/bridge-update.test.mjs`
- Update `tools/browser/test/online.test.mjs`

### Context on `src/game/frontend/updates.ts` & `updateLine.ts`
The game UI already reads `window.d2update` with this exact interface:
```ts
interface Bridge {
  state(): Promise<{ active: boolean; check: boolean; ready: string | null; status: UpdateStatus }>;
  setCheck(on: boolean): Promise<void>;
  restart(): Promise<void>;
  onStatus(listener: (status: UpdateStatus) => void): void;
}
```
And `UpdateStatus` supports:
- `{ kind: "idle" }`
- `{ kind: "checking", at: number }`
- `{ kind: "downloading", percent: number, at: number }`
- `{ kind: "ready", build: string, at: number }` → displays `"Update ready: click to restart"` + main menu **RESTART TO UPDATE**
- `{ kind: "reload", build: string, at: number }` → displays `"A new build is ready: click to reload"` (when at rest)
- `{ kind: "installing", at: number }` → displays `"Updating: the game opens again by itself"`
- `{ kind: "current", at: number }`
- `{ kind: "error", at: number }`

### Steps
1. **Implement `installUpdateBridge(target, options)` in `tools/browser/shim/bridge-update.js`**:
   - Accept injectable `options`: `{ fetch, build, lockId, pollMs = 5 * 60_000, minGapMs = 15_000, storage, shellUpdate, serviceWorker, reload }`.
   - Persist `AUTO UPDATE` preference in `localStorage` under `"d2s:auto-update"` (default `true`).
   - **Web update checker (`checkWebUpdate({ force = false })`)**:
     - Skip if `currentBuild === "dev"` (unless `options.allowDevCheck` in tests).
     - Throttle by `minGapMs` unless `force: true`.
     - Fetch `/build.json` with `{ cache: "no-store" }`. If offline/network error, return `{ ok: false, offline: true }` silently (never emit error status).
     - Compare `served.build` and `served.lockId` against `currentBuild` and `currentLockId`.
     - If either differs:
       - Best-effort call `registration.update()` on `navigator.serviceWorker` so the new atomic SW downloads in the background.
       - Emit `{ kind: "reload", build: served.build, at: Date.now() }` (unless a shell update is already `ready`, which takes precedence).
       - Return `{ ok: true, mismatch: true, served }`.
     - Otherwise return `{ ok: true, mismatch: false, served }`.
   - **Electrobun shell update integration**:
     - Detect `const shell = options.shellUpdate ?? target.__d2sShellUpdate ?? null`.
     - When present, subscribe via `shell.onStatus((status) => ...)`, update internal `ready` / `status`, and forward to `statusListener`.
   - **`restart()`**:
     - If a shell update is `ready` and `shell?.apply` exists: emit `{ kind: "installing", at: Date.now() }` and call `await shell.apply()`.
     - Otherwise (web `reload` update): if a waiting SW exists (`reg.waiting`), post `{ type: "d2s:sw:skipWaiting" }` and wait briefly (up to 1s) for `controllerchange`, then call `target.location.reload()`.
   - **Background polling**:
     - Start a lightweight timer (`pollMs`) + `online` window event listener when `check` is `true` and `currentBuild !== "dev"` (using `.unref?.()` when available so Node tests never hang).
   - Return `{ checkWebUpdate, notifyMismatch, dispose }` from `installUpdateBridge` (while still assigning `target.d2update = { state, setCheck, restart, onStatus }`).

2. **Wire the online version-match gate in `tools/browser/shim/online.js` and `tools/browser/shim/index.js`**:
   - Pass `checkBuildMatch` (from `bridge-update`) into `createOnline(deps)` in `tools/browser/shim/index.js`.
   - In `online.js` `request(base, build, method, path, body)`:
     - Before starting an online run (`path === "/v1/run/start"` or `path === "/v1/run/begin"` — check exact start path in `ws-run-adapter.js` / `online.js`), if `deps.checkBuildMatch` is provided:
       - Call `const check = await deps.checkBuildMatch()`.
       - If `check?.mismatch`: **block the request** (do not start the run), ensure `d2update` has emitted `{ kind: "reload", build: check.served.build, at: Date.now() }`, and return `{ status: 426, body: JSON.stringify({ error: "build_mismatch", build: check.served.build }) }`.
     - Also, after any `/v1/*` response, if `response.status === 426` or the JSON error is `"build_mismatch"` / `"update_required"` / `"stale_build"`, trigger `deps.onBuildMismatch?.()` (which forces a `/build.json` check and surfaces the `"click to reload"` prompt).
   - Ensure `initShim` in `tools/browser/shim/index.js` creates the update bridge before `createOnline` (or passes a late-bound getter) so both share it cleanly without breaking existing `init-shim.test.mjs` mocks.

3. **Add/update tests**:
   - `tools/browser/test/bridge-update.test.mjs`: test `/build.json` mismatch emits `reload`, offline fetch fails silently, `restart()` sends `skipWaiting` + reloads for web update, `restart()` calls `shell.apply()` when shell update is `ready`, `setCheck(false)` pauses polling.
   - `tools/browser/test/online.test.mjs`: test online run start is blocked on build mismatch and triggers the reload prompt, while matching builds pass through normally.

### Verification (Task 3)
```bash
node --test tools/browser/test/bridge-update.test.mjs tools/browser/test/online.test.mjs tools/browser/test/init-shim.test.mjs
```

---

## Task 4: Silent Background Electrobun Shell Updater (macOS, Windows & Linux)

### Files
- Create `tools/electrobun/src/bun/updater.ts`
- Modify `tools/electrobun/src/bun/preload.js`
- Modify `tools/electrobun/src/bun/index.ts`
- Create `tools/electrobun/test/updater.test.mjs`
- Update `tools/electrobun/test/preload.test.mjs`

### Steps
1. **Create `tools/electrobun/src/bun/updater.ts`**:
   - Export `createShellUpdater(opts)` with injectable deps (`updater`, `reply`, `showMessageBox`, `windowTitle`, `isPackaged`, `startupDelayMs = 5000`, `intervalMs = 4 * 60 * 60 * 1000`):
     - `pushStatus(status)` calls `opts.reply(\`window.__d2sShellUpdateStatus && window.__d2sShellUpdateStatus(\${JSON.stringify(status)})\`)`.
     - **`check({ interactive = false })`**:
       - Guard against concurrent runs (`running` flag).
       - Call `updater.checkForUpdate()`.
       - If network error / `info.error`:
         - If `!interactive`: **fail silently** (do not show any dialog; offline users must never be nagged).
         - If `interactive`: show the error dialog via `showMessageBox`.
       - If `!info.updateAvailable`:
         - If `interactive`: show `"You're up to date."` dialog.
         - Push `{ kind: "current", at: Date.now() }`.
         - Return.
       - If `info.updateAvailable`:
         - Push `{ kind: "downloading", percent: 0, at: Date.now() }`.
         - Call `await updater.downloadUpdate()` (Electrobun automatically fetches the `bsdiff` `.patch` from GitHub Releases when available, or `.tar.zst` fallback).
         - Verify `updater.updateInfo().updateReady`.
         - Push `{ kind: "ready", build: String(info.version || "new"), at: Date.now() }`.
         - If `interactive`: also show the `"Version X is ready. Restart now?"` question dialog and call `apply()` if confirmed.
     - **`apply()`**:
       - If `!updater.updateInfo().updateReady`, return `false`.
       - Push `{ kind: "installing", at: Date.now() }`.
       - Call `await updater.applyUpdate()`.
       - Return `true`.
     - **`handleMessage(detail)`**:
       - Handle `{ type: "d2s:update:check" }` → `void check({ interactive: false })`.
       - Handle `{ type: "d2s:update:apply" }` → `void apply()`.
       - Handle `{ type: "d2s:update:state" }` → push current `lastStatus` back to the page (so if the page reloads after an update already downloaded, it immediately knows the update is `ready`).
     - **`start()` / `dispose()`**:
       - When `isPackaged` is true, schedule one-shot `startupDelayMs` check + recurring `intervalMs` check (both `.unref?.()`).

2. **Expose `window.__d2sShellUpdate` in `tools/electrobun/src/bun/preload.js`**:
   - Follow the exact same pattern as `__d2sElectrobunReplay`:
     - Maintain `let lastStatus = null` and `const listeners = new Set()`.
     - `window.__d2sShellUpdateStatus = (status) => { lastStatus = status; for (const fn of listeners) try { fn(status); } catch {} };`
     - `window.__d2sShellUpdate = { check() { sendToHost({ type: "d2s:update:check" }); }, apply() { sendToHost({ type: "d2s:update:apply" }); }, onStatus(fn) { listeners.add(fn); if (lastStatus) fn(lastStatus); else sendToHost({ type: "d2s:update:state" }); return () => listeners.delete(fn); } };`

3. **Wire into `tools/electrobun/src/bun/index.ts`**:
   - Replace the inline `checkForUpdates()` function with `createShellUpdater({ updater: Updater, reply: replyToPage, showMessageBox: Utils.showMessageBox, windowTitle: WINDOW_TITLE, isPackaged: isProductionBuild() })`.
   - Call `shellUpdater.handleMessage(detail)` inside the `host-message` listener.
   - Call `shellUpdater.start()` after creating `mainWindow`.
   - Wire menu action `"check-for-updates"` to `void shellUpdater.check({ interactive: true })`.

4. **Add tests**:
   - `tools/electrobun/test/updater.test.mjs`:
     - Silent background check on network error → no dialog, no crash.
     - Silent background check with `updateAvailable: true` → downloads automatically, pushes `downloading` then `ready` to page, no modal dialog.
     - `handleMessage({ type: "d2s:update:apply" })` → pushes `installing` and calls `updater.applyUpdate()`.
     - `handleMessage({ type: "d2s:update:state" })` → replays `ready` status after a page reload.
     - Interactive menu check → shows dialogs for up-to-date and error states.
   - Update `tools/electrobun/test/preload.test.mjs` to test `window.__d2sShellUpdate` (`check`, `apply`, `onStatus`, and `__d2sShellUpdateStatus` fan-out).

### Verification (Task 4)
```bash
cd tools/electrobun && node --test test/*.test.mjs
```

---

## Task 5: Full End-to-End Verification

Run all affected test suites and verify no regressions:
```bash
# 1. All browser port unit tests
node --test tools/browser/test/*.test.mjs

# 2. All Electrobun shell tests
(cd tools/electrobun && node --test test/*.test.mjs)

# 3. Typecheck root project (if untouched, confirm clean)
npm run typecheck
```

### Manual Smoke Checklist (after automated tests pass)
1. **Offline boot:** Build with `build-web.mjs`, serve locally, open `/play/` once online so `sw.js` installs `d2s-shell-*`. Toggle DevTools **Offline**, reload `/play/` → game boots within ~2.5s and Offline play starts normally.
2. **Online version gate:** While offline/idle, edit `build.json` to a newer `build` string, go back online, click **Play Online** → online start is blocked and the bottom-left / menu shows *"A new build is ready: click to reload"*. Clicking it reloads cleanly into the new build.
3. **Cloudflare headers check:** Inspect `work/build/web/_headers` to confirm `Cloudflare-CDN-Cache-Control: no-store` is set on `/play/*`, `/sw.js`, and `/build.json`, and inspect `work/build/web/shim/index.js` to confirm all relative imports carry `?v=<shimTag>`.
4. **Electrobun dev check:** Run `cd tools/electrobun && hutch run dev` → window boots cleanly with no console errors, `typeof window.__d2sShellUpdate === "object"`, and menu **Check for Updates…** works.
