# Browser bundle trace (D1)

Read-only discovery over the readable de-minified client `work/deminified/web/` (build
`20261222.1 ·64d7f79a4`, `work/deminified/web/assets/site-Bw3kZ6A-.js:10`), compared with
`extracted/desktop/dist/preload.cjs`, `extracted/desktop/dist/main.cjs` and
`extracted/desktop/dist/setup/{index.html,setup.js}`. All paths below are relative to the repo
root. This note is the contract Tasks T6/T8/T19 review against.

Notation: de-minified identifiers (`fn459`, `v2127`, …) are the names in `work/deminified/web/assets/*.js`.
`d2url_t` = exported `fn8` of `d2url-cA4u5pgv.js`; `choice_n` = exported `fn5` of `choice-Dli1qeBq.js`.

---

## 1. Bridge calls (`d2app` / `d2desktop` / `d2update`)

### 1.1 What the desktop preload exposes

`extracted/desktop/dist/preload.cjs` exposes three globals, gated on `location.host`:

- `d2desktop` only when `location.host === "setup"` (`preload.cjs:13-25`): `state()`,
  `pickFolder()`, `prepare(dir)`, `extract(dir)`, `cancel()`, `play()`, `onProgress(listener)`,
  `report(body)`.
- `d2update` only when `location.host === "game"` (`preload.cjs:27-34`): `state()`,
  `setCheck(on)`, `restart()`, `onStatus(listener)`.
- `d2app` only when `location.host === "game"` (`preload.cjs:35-69`): `facts`, `report`,
  `online`, `onlineSignIn`, `onlineSignInCancel`, `betaPack` (beta builds only,
  `preload.cjs:43-44`), `quit`, `reextract`, `persist`, `saveCopy`, `saveCopies`, `font`,
  `fontFailed`, `systemLocale`, `graves`, `keepGraves`, `fullScreen`, `setFullScreen`,
  `onFullScreen`, `replays`.

The setup page (`extracted/desktop/dist/setup/setup.js:5023363`, `var api = window.d2desktop;`)
calls `state` (startup), `pickFolder`, `prepare`, `extract`, `cancel`, `play`, `onProgress`,
`report`; its handler contracts are `main.cjs:32280-32324` (`setup:state` returns
`{reason, install, art, canReturn, platform, version, home}`; `setup:pickFolder` returns an
install check or `null`; `setup:prepare` returns boolean; `setup:play` returns undefined). The
setup page lives only in the desktop extract (CSP `default-src 'self'`, `extracted/desktop/dist/setup/index.html:8`),
not in `work/deminified/web/assets`.

### 1.2 Call sites in the de-minified client

Exact grep of `d2app|d2desktop|d2update` in `work/deminified/web/assets/*.js`: 15 lines / 7 files
(`Game-wfSlMRf4.js` ×3, `itemArt-C5cx-gsN.js` ×2, `report-ARrbgexO.js` ×2,
`saveTransfer-CZCs44Xq.js` ×4, `screens-lwAfCC-_.js` ×2, `site-Bw3kZ6A-.js` ×1,
`wiki-Dua8CoSv.js` ×1). Many lines cover several `d2app.*` methods.

| # | Call site (file:line) | When | Expected return / argument shape | Desktop handler (`main.cjs`) | Bridge present | Bridge absent (https web / shim without bridge) |
|---|---|---|---|---|---|---|
| 1 | `Game-wfSlMRf4.js:2188` (`let v2127 = !!globalThis.d2app`) | Hero-select screen setup (`fn137`); passed to `fn108(itemArt_l_(), v2127)` (`:2189`, `fn108` `:2106-2112`) | Boolean presence only | n/a | `v2127 = true`; if `itemArt_l_()` is `"not in this install (a classic one)"`, adds the hint `Re-extract game files… from the app menu, then Change folder to D2R's` (`:2105-2110`) | `false`; hint is not shown (browser has no "app menu") |
| 2 | `Game-wfSlMRf4.js:3179-3186` (`v2649 = globalThis.d2app`) | Menu action build (`fn150`) | `v2649.quit()` — no return used; action present iff `d2app.quit` exists | `app:quit` (`main.cjs:31812-31815`), requires `app://game/`, calls `app.quit()`, returns undefined | Returns `() => v2649.quit()` | Returns `null`; no Exit-the-game action |
| 3 | `Game-wfSlMRf4.js:20380-20387` (`v10598 = globalThis.d2app`) | Online refusal dialog action build (`fn1196`, used at `:23785` for `build_old`+`no_simulation`, and `:23814` for `d2r_account` when `moved_n`) | `v10598.reextract()` — no return used; present iff `d2app.reextract` | `app:reextract` (`main.cjs:31816-31819`), `app://game/` only, `openSetup("reextract")`, returns undefined | Returns `() => v10598.reextract()` | Returns `null`; dialog loses its RE-EXTRACT button (`Game:23785-23793`, `:23814-23821`) |
| 4 | `itemArt-C5cx-gsN.js:6745` (in `Ire()`) | Number/date formatting locale (`fn301`), first use caches `Lre` | `d2app.systemLocale()` — **sync** string or null/undefined | `app:system-locale` (`main.cjs:31737-31743`), `sendSync`, returns `app.getSystemLocale() || null` | Uses returned locale string if truthy | `undefined`/absent; falls back to `navigator.languages?.[0] ?? navigator.language` (`:6745-6752`) |
| 5 | `itemArt-C5cx-gsN.js:26085,26090-26135` (`Kve = () => globalThis.d2app ?? null`, `Jve()`) | Font load at UI boot; `Jve()` called from `Hye()` (`:27057`) | `Kve()` returns bridge object; `await d2app.font()` returns `{name: string, bytes: Uint8Array\|ArrayBuffer}` or `null`. Client requires `bytes instanceof Uint8Array && bytes.length` (`:26107-26112`), then loads `FontFace` and returns `v1075.name`; on `FontFace` failure calls optional **`d2app.fontFailed?.()`** (`:26120`) | `app:font` (`main.cjs:31744`, `invoke` from `app://game/`; `readKeptFont` at `:29899-29907` returns `{name, bytes: Uint8Array}` or `null`). `app:font-failed` is a fire-and-forget `send` (`main.cjs:31745-31753`), shows warning dialog and forgets font | `Jve()` calls `font()` iff `Kve()?.font` exists and not `fn792()` and document/FontFace exist (`:26096-26098`); uses player font; `fontFailed` only if present | `Kve()` returns null → `Jve()` returns null; D2 atlas fonts loaded instead (`:27063-27067`), no fontFailed call |
| 6 | `report-ARrbgexO.js:8072-8142` (`fn459(v5094, v5095 = site_R())`) | Online transport creation in `fn901()` (`:15148-15151`), `fn459(base) ?? fn458(base)` | `d2app` must have `.online`; bound `online(base, build, method, path, bodyString\|undefined)` resolves `{status: number\|null, body: string\|null}`; client parses `body` with `fn455` (JSON.parse → object, `:7924-7936`) into `{status, body: object}`; exceptions → `{status: null, body: {}}`. Optional `betaPack(base, build, data)` → `{status, body}` (`:8096-8110`); optional `onlineSignIn(base, build, provider, lang)` → `{status, body}` and `onlineSignInCancel()` (`:8111-8139`) | `app:online` (`main.cjs:30663-30680`): validates `app://game/`, allowed base, build `/^\d{8}\.\d{1,4}$/` (`BUILD`), method, path, body length; returns `{status, body}` where body is string/null (`send`). `app:online-sign-in` (`:30650-30661`) returns `{status, body:string\|null}`; `app:online-sign-in-cancel` (`:30662`). `app:beta-pack` (`:30681-...`) returns `{status, body:string\|null}` (body sliced to 4 kB) | Transport uses IPC; bearer/refresh token stays in main process; `body` is JSON stringified by client and parsed back | `fn459` returns `null` (when `d2app?.online` absent, `:8074-8076`) → `fn901` falls back to `fn458(base)` (`:15150`), the direct `fetch` transport (`:7941-8070`) using `credentials: include` for cross-site and the bearer token stored in `sessionStorage` (`d2s:online-session`, `:7948-7962`); `betaPack`/`signInWith` properties are omitted if bridge lacks them |
| 7 | `report-ARrbgexO.js:15864-15889` (`fn958 = () => globalThis.d2app?.report ?? null`, `fn960(bodyString)`) | Manual/auto report POST | `await d2app.report(bodyString)` resolves `{status: number\|null, error?: string}` (client reads `v8389.status`, `v8389.error ?? null`, `:15871-15874`) | `app:report` (`main.cjs:30255-30272`): accepts `app://game/` or `app://setup/`; body must be string ≤ `MAX_BODY2` else `{status: 413, error: "too_large"}`; POSTs to fixed report endpoint; returns `{status, error: string\|null}` or `{status: null}` on exception | Uses IPC (`fn958()` truthy) | `POST /api/report` via `fetch` with `Content-Type: application/json`, `credentials: omit`, `cache: no-store`, 20 s timeout; parses `{"error":"…"}` from non-ok text (`:15876-15887`); returns `{status, code}` |
| 8 | `saveTransfer-CZCs44Xq.js:18412-18488` (`fn1234(v11896, localStorage)`, called at `:18481` as `fn1234(globalThis.d2app?.replays ? globalThis.d2app ?? null : null, localStorage)`) | Help "Check runs" background replay line; module init; debounced every 5 s (`:18439-18445`) and on visibility/focus | Bridge object passed only if `typeof d2app.replays === "function"` (`:18413`); `d2app.replays(state)` is fire-and-forget, no return; state shape `{on: boolean, free: boolean, server: site_L(), build: site_R(), frameP95: number\|null}` (`:18430-18435`) | `app:replays` (`main.cjs:31805-31811`), `send`, `app://game/` only; validates/filters state fields (`on`, `free`, `server`, `build`, `frameP95`) and hands to `replays.state` | `available: true`; toggling writes localStorage `d2s-help-replays` and sends state through bridge | `v11896 = null`; `available: false`, no sends; helpers still read/write localStorage `d2s-help-replays` (`:18413-18445`) |
| 9 | `saveTransfer-CZCs44Xq.js:18712-18738` (`fn1264()`) | Save backend selection (`fn1269`, `:18780-18787`): `desktop` backend | Requires **both** `d2app.graves` and `d2app.keepGraves` to be functions; returns `{read: () => string\|null (try/catch), write: (text) => boolean (d2app.keepGraves(text) === true, try/catch false)}`; any exception in read → null | `app:graves` (`main.cjs:31755-31757`) `sendSync` → string\|null (`GraveFile.read`, `main.cjs:29783-29795`); `app:keep-graves` (`:31758-31760`) `sendSync` → boolean (`GraveFile.write`, `:29796-29804`, JSON-validates `{v:1, gen:number, graves:[]}`, max 2 MB) | Uses sync IPC for graves | `fn1264()` returns `null`; backend object uses `local` and `far` (IndexedDB, `:18780-18786`; `fn1266` defined before) |
| 10 | `saveTransfer-CZCs44Xq.js:25271-25283` (`fn1851()`) | Loading saves from outside Chromium at startup/save load (used at `:25325`) | If `d2app.saveCopies` exists call it, else `[d2app.saveCopy?.()]` (sync, no await); expects array/string; filters to non-empty strings (`:25273-25278`), else `[]`; exceptions → `[]` | `app:save-copy` (`main.cjs:31731-31733`) `sendSync` → `string\|null` (`SaveCopy.read` = `copies()[0] ?? null`, `main.cjs:29733-29735`); `app:save-copies` (`:31734-31736`) `sendSync` → `string[]` last save first then previous (`main.cjs:29737-29749`) | Sync IPC returns up to two save strings | Both absent → `[undefined]` filtered to `[]` |
| 11 | `saveTransfer-CZCs44Xq.js:26803` (`fn1922`, called after save written to localStorage) | Every save write completion (softcore and hardcore) | `globalThis.d2app?.persist?.(urgent, text\|undefined)` — fire-and-forget, wrapped in try/catch, return ignored. Call is `persist(v16313, v16314 ? undefined : v16315)`: `v16313` = urgent boolean (hardcore path sets `v16314 = site_f()` and `fn1507`/gen at `:26756-26763`, text `v16315` = full JSON save string); hardcore passes no `text`, softcore passes the save text (`:26757-26804`) | `app:persist` (`main.cjs:31726-31730`) `send`: if `typeof text === "string"` `saveCopy.hold(text)`; `persister.request(urgent === true)` | Main mirrors save to disk (`save.json`/`previous.json`) | No-op (optional chain + try/catch); save remains in localStorage |
| 12 | `screens-lwAfCC-_.js:1355-1394` (`var v98 = window.d2update ?? null`) | Module init of screens; `d2update` mode | `state()` → `{active: boolean, check: boolean, ready: string\|null, status: UpdateStatus}`; client: `v99 = active`, `v100 = check`, `if (ready) fn106(ready)` (build string), `if (status.kind === "idle") fn107(status)` (`:1383-1392`). `onStatus(listener)` registers callback receiving `UpdateStatus` objects; `fn107` updates `obj102` and, when `kind === "ready"`, emits `status.build` (`:1368-1381`). `setCheck(on)` (`:1477-1480`) and `restart()` (`:1484-1490`) optional-chained when user toggles updates / presses RESTART TO UPDATE (`:3804`, `:4020`) | `update:state` (`main.cjs:31485-31488`) returns `{active: app.isPackaged, check: host.enabled(), ready: ready (string\|null), status}`; `update:set-check` (`:31489-31493`) returns undefined; `update:restart` (`:31494-31512`) returns undefined, opens manual link if `status.manual` else quits/relaunches; `update:status` pushed by `tell` (`:31477-31482`: `status = next; page.send("update:status", status)`); status kinds seen: `idle`, `checking`, `downloading` (`percent`), `ready` (`build`, `at`, flags), `error` (`at`, `manual?`), `installing` (`main.cjs:31447-31571`) | `v98` truthy → `available: true`; app-driven update UI and `update:set-check`/`update:restart` used | `v98 = null` → `available: false`, `setCheck`/`restart` fall through to no-op; sets `v108 = !v98 && /^https?:$/.test(location.protocol) && !navigator.webdriver && saveTransfer_Yi("20261222.1 ·64d7f79a4")` (`:1395`) → browser new-build **site watcher**: polls `../build.json` (`saveTransfer_Ki = "build.json"`, `saveTransfer-CZCs44Xq.js:18345`) every 180 s (`saveTransfer_Ji`, `:18346`) with `cache: "no-store"`, compares build (`screens-lwAfCC-_.js:1402-1440`), and if build changed decides reload/offer via `saveTransfer_$i` (`saveTransfer-CZCs44Xq.js:18398-18410`); on `kind === "reload"` `restart()` calls `location.reload()` (`:1484-1487`). `v109 = v108 && site_N()` beta flag (`:1396`) |
| 13 | `screens-lwAfCC-_.js:1520-1542` (`fn115(v1056)`, called with `globalThis.d2app ?? null`) | Video options fullscreen binding, module init | Checks `typeof fullScreen === "function" && typeof setFullScreen === "function"`; optional `onFullScreen?.(listener)`; `fullScreen()` promise → boolean; `setFullScreen(on:boolean)` promise ignored; exposes `{available, on, toggle()}`; toggle calls `await setFullScreen(!on)` | `app:full-screen` (`main.cjs:31820-31823`) returns `win?.isFullScreen() ?? false`; `app:set-full-screen` (`:31824-31827`) calls `win?.setFullScreen(on === true)`, returns undefined; `app:full-screen` event forwarded by preload `onFullScreen` (`preload.cjs:65`) | `available: true`; fullscreen through Electron window | `available: false`; `toggle()` returns immediately, `v1058` stays false |
| 14 | `site-Bw3kZ6A-.js:340,362-409` (`fn36 = () => globalThis.d2app ?? null`) | Diagnostics ("Copy diagnostics"/report) | If `d2app` exists, register diagnostic fact `desktop` (`fn42`, `:391-396`) and call `d2app.facts()`; raced with 1 s timeout (`fn41`, `:375-389`). Expected result shape (used in `fn35`, `:330-339`): `{memory: {main/GPU/page/other: {now, peak}}, gpu: {webgl, gpu_compositing, angle, …}, gone: [{type, reason, exitCode, atSeconds}], asar: string, data: {app, audio, at, leftOut?: string[], install?: string} \| null}` | `app:facts` (`main.cjs:32065-32093`): `app://game/` only, returns exact shape `{memory, gpu, gone, asar, data}` | Registers `desktop` fact and fills it from bridge | `fn36()` null → no `facts()` call; `fn40` skips `fn41`, returns `{asar: "unknown", page: [...]}`; fact not registered |
| 15 | `wiki-Dua8CoSv.js:85,143-146` (`fn9()`) | Wiki desktop detection | `'d2desktop' in window \|\| 'd2app' in window \|\| /\bElectron\//.test(navigator.userAgent)`; used at `:143` via `!fn7(location.pathname, fn9())` (`fn7` suppresses on paths containing `play`) to skip the Ko-fi dialog wiring | n/a (pure client check) | True under Electron/desktop and any shim exposing `d2app`/`d2desktop`; suppresses Ko-fi dialog on non-play wiki pages | False on ordinary https browser |

Notes that matter for the shim (hybrid behavior):

- `moved_n` (`work/deminified/web/assets/moved-BOlF6-Ss.js:8`) is `globalThis.location?.protocol === "app:"`.
  It is used for the desktop fast-path in boot (`game-CDVx6gyk.js:688-689`), the online
  `d2r_account` re-extract dialog (`Game-wfSlMRf4.js:23814`), and `site_o({inApp: moved_n})`
  (`game-CDVx6gyk.js:838-840`). A shim serving over `https:` does **not** get this fast-path
  unless it intercepts those checks; it will run the hosted-files branch described in §3.
- `d2url` decides "own files" from `choice_n()` (`choice-Dli1qeBq.js:33-41`): true on
  `/setup.html`, or when `localStorage["d2s:files"] === "own"` **and**
  `navigator.serviceWorker.controller` exists. On `app://` it is false, but the page has no
  `#d2-files` element (see §3), so no `?h=` hashes are added.
- Every `d2app` method access is optional (`d2app?.method?.()` / `if (d2app?.method)`), so a
  partial shim can expose a subset without crashing; missing methods select the web fallback
  listed above. The one exception is `d2update`: `window.d2update` drives the whole updater
  object (`screens-lwAfCC-_.js:1355-1395`); if the shim exposes it, `state()` must resolve or the
  `.then` at `:1383` is unhandled.

---

## 2. API base use sites (`https://api.d2survivors.lol`)

Literal matches in `work/deminified/web/assets/*.js` (exactly two, both in
`site-Bw3kZ6A-.js`):

- `site-Bw3kZ6A-.js:10-28` `fn3(...)` (exported as `site_L`, `:626`): returns null when
  `DEV && MODE === "warlock"`; staging (`https://api-staging.d2survivors.lol`) when
  `DEV`/`VITE_BETA_APP === "1"`/`VITE_PREVIEW` (`:19-23`); otherwise when `v82` (default
  `true`) or `VITE_ONLINE === "1"` returns **`https://api.d2survivors.lol`** (`:24`); else `null`.
- `site-Bw3kZ6A-.js:64-73` `fn8(...)` (exported as `site_P`, `:626`): returns
  `DEV && VITE_LIVE_API || "https://api.d2survivors.lol"` (`:71`).
- Beta/preview host `https://api-staging.d2survivors.lol` at `:20` and `:22`.

Where those bases are consumed (rewrite matters for all of these):

1. **Online session/transport (default base `site_L()`)**: `report-ARrbgexO.js:15148-15151`
   `fn901(v8106 = site_L())` → `new v462(fn459(v8106) ?? fn458(v8106))`. `fn458` builds URLs as
   `${base}${path}` for `fetch` (`:7973`, `:8016`), sending `x-d2s-build` and optional
   `x-d2s-page` headers; `v462` (`:8130`) endpoints include `/health`,
   `/v1/auth/email/code`, `/v1/auth/email/verify`, `/v1/auth/handoff`, `/v1/me`,
   `/v1/auth/sign-out` (`:8130-8190`); `report` re-exports `fn901 as f`, `fn458 as gi`, `fn459 as hi`, `v462 as mi`
   (`report-ARrbgexO.js:16272`). Without the IPC bridge the browser reaches
   `https://api.d2survivors.lol` directly, so CORS and cookie/bearer behavior are the web
   contract; with the shim/bridge the request goes through `d2app.online` and the base string is
   only an identifier/allowlist argument.
2. **Game online client (default base `site_P()`)**: `Game-wfSlMRf4.js:17322-17331`
   `fn946(v9272 = site_P())` builds `report_mi(fn945(t => report_hi(v9272, t) ?? report_gi(v9272, ...)))`
   (`report-ARrbgexO.js` exports `fn459 as hi`, `fn458 as gi`, `v462 as mi`); `fn948()` caches
   it (`Game:17329-17331`), used when a live signed-in session exists (`Game:20254`).
   Also used for "live copy"/"sign-in" client wrappers at `Game-wfSlMRf4.js:20333`,
   `:20358` (`site_P()`), while the normal non-live menu client uses `site_L()` at `:20367`.
   `Game-wfSlMRf4.js:20758` gates online UI on `site_L()` being non-null.
3. **Replay state reporting**: `saveTransfer-CZCs44Xq.js:18430-18435` sends
   `server: site_L()` and `build: site_R()` to `d2app.replays` (and the main process uses the
   server string to run background replays, `main.cjs:31805-31811`). Under https without
   bridge this is only local state.
4. **Report endpoint**: `report-ARrbgexO.js:15864-15889` POSTs to the **relative** `/api/report`
   (`str957`), not the API host; the desktop handler posts to its own fixed report endpoint
   (`main.cjs:30255-30272`). Rewriting `/api/report` on the web origin is sufficient for web
   reports; the API hostname only matters for online play/replay server URLs.
5. **Diagnostics/report metadata**: `saveTransfer-CZCs44Xq.js:18430-18435` (replay) and
   `report-ARrbgexO.js` online requests include the build string from `site_R()` (fn4, default
   `"20261222.1 ·64d7f79a4"`, `site-Bw3kZ6A-.js:8`; parsed in `:29-36`); `site_L()` also appears in
   `Game` diagnostics around `:20333`/`:20358`.

There are no other literal `api.d2survivors.lol` occurrences in the de-minified assets; the
hosted `download/`, `wiki/` HTML and `play/index.html` do not call the API directly.

---

## 3. Boot/data check and the 404 gate

### 3.1 Path building (`d2url-cA4u5pgv.js`)

- `choice_n()` check at `:10-12`: if true (own files: `/setup.html` or `d2s:files === "own"`
  + SW controller, `choice-Dli1qeBq.js:30-41`), `v1 = null` (no `#d2-files` map).
- Otherwise reads `document.getElementById("d2-files")?.textContent` and `JSON.parse`s it
  (`d2url-cA4u5pgv.js:13-22`); malformed/absent → `null`. Expected injected shape:
  `{hashes: {<folder>: <hash>}, webp: string[], recolors: string[]}` (`:24-25,47`).
- Base is hard-coded `var str5 = "../d2/"` (`:29`); with the page at `/play/index.html`, this
  resolves to `/d2/<path>`.
- `fn8(path, suffix = "", {png = false})` (`:39-53`): `data:` URLs pass through; otherwise
  looks up `v1?.hashes[dirname(path)]`. If found: `.png` → `.webp` substitution when
  `fn7()` webp probe passed and folder is in `webp` and `!png`, then `?h=<hash>` is appended.
  If not found (or `v1` null): returns `../d2/<path><suffix>` with **no** hash or version
  suffix. `fn9(url)` (`:54-56`) is simply `url.searchParams.has("h")`.
- `fn7()` (`:31-38`) probes WebP support with a 1×1 data-URI WebP image only when
  `v1?.webp` is non-empty.
- `play/index.html` has no `<div id="d2-files">`/JSON block (only the modulepreload at
  `play/index.html:56` and entry `<script type="module" src="../assets/game-CDVx6gyk.js">` at
  `:47`). The de-minified page is therefore the unhashed/desktop form; hosted builds inject
  `#d2-files` (the wiki reads the same element at `wiki-Dua8CoSv.js:345`, and uses the same
  `hashes`/`webp` lookup at `wiki-Dua8CoSv.js:351-365`).

### 3.2 Boot gate (`game-CDVx6gyk.js`)

Startup calls `site_o({inApp: moved_n})` (`:838-840`) then `fn38(...)` (`:841`):

- `site_o` = `fn75` in `site-Bw3kZ6A-.js:583-619`: if `inApp` (`location.protocol === "app:"`)
  returns `{hostedFiles: true}` immediately; otherwise checks query overrides
  (`hosted=1/true/0/false`; localhost/webdriver/dev query flags in `fn74`, `:565-581`), then fetches
  `/site.json` with `cache: "no-store"`, `credentials: "omit"`, 3 s timeout; if that fails/non-ok/
  oversized/invalid it falls back to `obj62 = {hostedFiles: true}` (`:502-504,613-618`).
  `site_i` = cached `hostedFiles` (`:620-622`); `site_s` sets it (`:623-625`).
- `fn38` (`:687-758`):
  - If `moved_n` (protocol `app:`) → returns `{play: true}` immediately (`:688-690`).
  - `v292 = saveTransfer_ia() && !fn37()` (`:692`; `ia` = `fn1217` — Worker + serviceWorker +
    OPFS + not `app:` + secure context, `saveTransfer-CZCs44Xq.js:18270-18272`). If
    `v292 && choice_t() === "own"` registers `sw.js` (`:694-698`).
  - `?setup` in URL and `v292` → `fn47("")` redirect (`:699-701`); `?saves` → plain saves page
    (`:702-708`).
  - `fn39(v292, choice_t(), hostedFiles, !location.search && !navigator.webdriver)`
    (`:712`, logic `:761-775`):
    - `fn42` = `!v292 && choice === "own" && hostedFiles` → `"drop"` (clear `d2s:files`,
      unregister SWs, reload; `:726-736`);
    - `v292 && choice === "own"` → `"own"`;
    - `hostedFiles` truthy (`v305`): if `v292 && clean-url && choice === null` → `"setup"`;
      else → `"play"` (returned as `{play: true}`);
    - otherwise → `"ended"` (plain "ended" page).
  - `fn47(reason)` replaces location with `setup.html?reason=<reason>` (`:829-831`).
  - For `"setup"` `game-CDVx6gyk.js:720-721` redirects to `setup.html` with no reason;
    for the OPFS status branch below it passes a reason.
  - After `fn39`, if not dropped/plain/play, calls `fn46()` (`:819-827`): spins up
    `new saveTransfer_ra()` (the `import/worker.js` Worker, `saveTransfer-CZCs44Xq.js:18278-18383`),
    races `status()` against a 5 s timeout, reads `?.check.state ?? "ok"`; **any error/timeout
    returns `"ok"`** (`:823-824`). If `"ok"`: waits for SW controller or reloads (`fn41`),
    else may redirect to `setup.html?reason=<state>` (`:737-758` + `fn47`). If non-ok
    (e.g. `missing`, `outdated`), redirects to setup with that reason.
- Global fetch wrapper installed after boot (`:863-877`):
  - Only rewrites URLs whose path matches `/(^|\/)d2\//`; others pass through untouched (`:866-868`).
  - If `!site_i() && !choice_n()` throws
    `TypeError("This website serves no Diablo II files: they are the player's own")` (`:869-871`).
  - Cache mode: `?h` present (`d2url_n(url)`) → pass caller's `cache`, else `"no-cache"`
    (`:872-876`); calls `itemArt_Cm` = `Cae` (`itemArt-C5cx-gsN.js:8508-8537`), which adds a
    20 s timeout per attempt, retries only network errors/5xx up to 4 attempts with exponential
    backoff, and returns 404/4xx/3xx responses directly.

### 3.3 Data reads and 404 handling

Boot data load (`game-CDVx6gyk.js:919-924`):
`report_ki()` = `fn361()` (`report-ARrbgexO.js:6781-6787`) does
`Promise.all([itemArt_Ds(), fn368(d2url_t("audio.json"))])` → `itemArt_Ds()` is `Hye`
(`itemArt-C5cx-gsN.js:27052`, fetches `d2url_t("ui.json")` via `fn1076`); then
`report_Oi(v347)` = `fn362` (`report-ARrbgexO.js:6788-6808`) fetches, all through `d2url_t`:
`tiles.json`, `items.json`, `scenery.json`, `itemstats.json`, `automap.json`, `timings.json`,
and `units.json` (lazy/parallel, `:6797`, `fn364 :6814-6816`); `fn368`:
`fetch(url)` → `res.ok ? res.json() : null`, catch → `null` (`report-ARrbgexO.js:6850-6858`).

404 behavior by file:

- **`ui.json` 404** (or two failed attempts): `fn1076(url, "ui.json")`
  (`itemArt-C5cx-gsN.js:26139-26157`) tries twice, 500 ms apart (`Qve = 500`, `:26138`),
  logs `game files: ui.json` + `HTTP 404`/error (`site_A`, `:26155`), returns `null`;
  `Hye()` returns `null` (`:27054-27056`). `Game.load` (`Game-wfSlMRf4.js:5848-5855`)
  returns `{missing: "no ui.json"}`; `openFrontend` logs `D2's menus didn't load, the plain
  class select stands in: no ui.json` (`Game:20763-20765`) and keeps the plain class select.
  It is a soft fallback, **not** a redirect.
- **`frontend.json` 404**: `Game-wfSlMRf4.js:5853` `itemArt_ic(d2url_t("frontend.json"), "frontend.json")`
  returns null → `{missing: "no frontend.json"}` (`:5854-5856`), same plain-select fallback.
  Frontend construction failure → `{missing: "the front end failed to start: …"}` (`:5860-5862`).
- **`audio.json` 404**: `fn368` returns `null`; `fn362` only installs audio when both
  `audio.json` and scenery data succeeded (`if (v4484 && v4490) itemArt_v_(...)`, `report:6803-6804`);
  audio state stays `null`, so all audio calls are no-ops (optional-chained `v60?.sounds` etc.)
  and diagnostics report `no audio.json; …` (`itemArt-C5cx-gsN.js:3200-3206`). No redirect.
- **Other d2 JSON 404s**: every fetch checks `res.ok` or goes through `fn368`/`fn46` and
  returns `null`/`{}`/fallback (`Game:9113,9237,10043,10126,12097,15738,16173,16574,16591`,
  `itemArt:3087,3874,9589`); some have local fallbacks (`units.json` → `{}`, `report:6814-6816`;
  `itemArt fn1076` retries only twice). None of these call the setup redirect.
- **The only hard gate** is the boot `fn38` logic above: hosted/no-own-files on a clean URL
  → `setup.html` (`game-CDVx6gyk.js:761-775,720-722`); OPFS check non-ok → `setup.html?reason=…`
  (`:819-831,744-758`); fetch wrapper rejects `/d2/` when not hosted and not own (`:869-871`).
- **Desktop path**: `main.cjs` serves `app://game/d2/...` from `DATA` (`main.cjs:31963-31968`)
  and returns `new Response("Not found", { status: 404 })` for a missing file (`main.cjs:31980,31983`).
  Since desktop does not inject `#d2-files` (`grep d2-files main.cjs` only finds the bundled
  `d2url.ts` copy at `:30770`) and `choice_n()` is false on `app:`, d2url emits plain
  `../d2/<path>` URLs. On hosted web, `/site.json` + `#d2-files` drive the hashed URLs.

---

## 4. Audio loader (`audio.json`, `<audio>`, loop points)

### 4.1 Path handling and loading

- Path builder is the same `d2url_t(file)` (`d2url-cA4u5pgv.js:39-53`): `audio.json` and every
  audio asset string in it become `../d2/<file>` or `../d2/<file>?h=<hash>` (hash keyed by
  directory; audio files live under subdirectories such as `sounds/…`, `music/…`).
- `audio.json` is fetched at boot in `report-ARrbgexO.js:6781-6787`:
  `fn368(d2url_t("audio.json"))`. `fn368` (`:6850-6858`) does plain `fetch`, returns parsed
  JSON only on `ok`, otherwise `null`.
- Once loaded, `fn362` merges it into audio state via `itemArt_v_` = `lte`
  (`itemArt-C5cx-gsN.js:2346-2370`), with `itemArt_dp.later(...)` also processing sounds
  (`report-ARrbgexO.js:6803-6808`). `lte` skips sound ids already present and rewrites
  `file` values that start with `scenery/` to the un-prefixed key when a scenery sound exists
  (`:2346-2366`), and appends new ids to `v60.run` (`:2367-2369`). `fn84` (`:2332-2345`)
  stores the first audio object in `v60` and wires the audio context unlock listeners.
- Expected `audio.json` shape used by the client: `sounds: {id: {variants: [{file,
  volume?, loop?: [start, end]}], volume?, loops?, falloff?, run?}}`, `music: {track: {file,
  volume}}`, `ambience: {environs: {id: {delay, loop, events, night, nightEvents, song,
  material}}}` (see `:2347` variants/file merge, `:2485-2555` variant playback,
  `:3147-3152` music entries, `:3267-3295` ambience environs).
- `<audio>` element usage: there is **no** `<audio>` tag in `play/index.html` or elsewhere in
  the de-minified web page; the only media element is created in `fn121`
  (`itemArt-C5cx-gsN.js:3147-3194`):
  - `new Audio(d2url_t(v4708.file))` (`:3164`), `audio4709.loop = true` (`:3165`; music files
    always loop whole-file, no loop points).
  - Playback rate support via `fn120` (`:3162-3167`, sets `preservesPitch = rate === 1` and
    `playbackRate = rate`).
  - `MediaElementAudioSourceNode(v62, {mediaElement: audio4709})` → gain ramp over `num55 =
    2.5 s` to `music[track].volume` → routes to music gain node `v67` (`:3169-3177`);
    `onerror`/`play()` rejection logs and skips (`:3183-3194`).
  - Music track selection `wte()`/ambience `ambience.environs[current].song`
    (`:2764-2768`) and mute/volume gates (`ene = () => !muted && music > 0`, `:3135`);
    `fn121` stops/fades a previous music element (`ane`, `:3337-...`).
- Sound files (SFX, loops, ambience) are fetched and decoded once into `map70`:
  `fn115` iterates `sounds[id].variants[].file`, does `fetch(d2url_t(file))` and
  `res.ok ? res.arrayBuffer() : null` (`itemArt-C5cx-gsN.js:3079-3094`); `fn116` runs
  `decodeAudioData(buffer.slice(0))` into `map70` (`:3095-3104`). Decode failures retry up to
  3 times, 250 ms apart (`Qte/$te`, `:3109-3133`); audio context is created only on first
  keydown/pointerdown (`fn107`, `:2941-2985`), so audio fetch/decode is lazy after gesture.
- Audio format: the loader relies on browser `decodeAudioData` / media element; no format
  sniffing or conversion in the client. `.m4a` (AAC-LC) and `.wav` from the pack must be
  served with a MIME type the browser accepts (main's `TYPES` maps `.m4a` → `audio/mp4`,
  `.wav` → `audio/wav`, `main.cjs:31946-31961`); `d2url_t` only appends `?h=`.

### 4.2 Loop points

Loop points come from `audio.json` variant/ambience fields named `loop` as a two-number array
`[loopStart, loopEnd]` in seconds (matching Web Audio `AudioBufferSourceNode.loopStart/loopEnd`).
They are applied in four places, always guarded by `loop` being truthy, and only copied when
they actually trim the buffer:

1. **One-shot buffered sound with explicit duration** (`fn91` playing a variant):
   `if (v4505 !== undefined && v4498.loop && v4505 > v4499.duration) { v4500.loop = true;
   [v4500.loopStart, v4500.loopEnd] = v4498.loop; }` (`itemArt-C5cx-gsN.js:2546-2551`).
2. **Persistent world loops (`bte`)**: creates `AudioBufferSourceNode(..., loop: true)`; if
   `variant.loop && (variant.loop[0] > 0 || variant.loop[1] < buffer.duration - 0.001)` sets
   `loopStart/loopEnd` (`:2624-2660`, specifically `:2650-2656`). Started with a random
   offset `start(v4533, Math.random() * duration)` (`:2665`).
3. **Ambience environs loop (`fn123`)**: `const v4747 = v60?.sounds[v4746]` where `v4746 =
   environs[id].night ? night : loop`; creates `AudioBufferSourceNode(..., loop: true)` (`:3277-3287`)
   and applies `[loopStart, loopEnd] = v4757.loop` only when
   `v4757.loop && (v4757.loop[0] > 0 || v4757.loop[1] < v4748.duration - 0.001)` (`:3285-3286`);
   events (`nightEvents`/`events`) are one-shots (`:3294-3314`).
4. **Weather/rain/other continuous bed (`Ete` / `str101`)**: creates `loop: true` source for
   `sounds[str101].variants[0]` and applies `variant.loop` only when
   `v4583.loop && v4583.loop[1] < v4586.duration - 0.001` (`:2793-2801`).

No loop points are applied to the `<audio>` music element (it always loops the whole file,
`:3164-3165`). The client does not write or re-encode audio; it only consumes `audio.json` paths,
volumes, and `loop` tuples. Settings/loop mode toggles are persisted under localStorage
`d2-survivors/audio/v2` (migrating from `d2-survivors/audio/v1`, `:2278-2279`), and diagnostics
`nne()` (`:3200-3206`) reports `no audio.json`, context state, sample rate, music state,
active voices (`set73`) and loops (`map95`).

---

## 5. Contract checklist for T6/T8/T19

- Shim globals under https should expose `d2app` (and optionally `d2update`) only where the
  desktop UI is desired; every method is optional except `d2update.state()` must resolve if
  `d2update` is present. Return shapes must match the table in §1.2 (especially sync vs async:
  `systemLocale`, `saveCopy`, `saveCopies`, `graves`, `keepGraves` are synchronous;
  `font`, `facts`, `online`, `onlineSignIn`, `report`, `fullScreen`, `setFullScreen` are async;
  `persist`, `replays`, `fontFailed` are fire-and-forget sends).
- `d2app.online` absence switches the online client to direct browser fetch to the API base;
  if the shim wants desktop-like cookie/bearer behavior it must implement `online`
  (`{status, body:string|null}`) or the rewrite must expose CORS-compatible API routes.
- `d2app.report` absence falls back to `POST /api/report` on the page origin.
- `d2app.graves`/`keepGraves` absence keeps saves/extras in the browser (IndexedDB/localStorage);
  `d2app.saveCopies`/`saveCopy` absence disables desktop copy recovery; `persist` is optional.
- `d2url` requires `#d2-files` JSON (`hashes`, `webp`, `recolors`) for hashed hosted URLs, or
  own-files mode (`d2s:files === "own"` + SW controller) for plain `/d2/<path>`; without either
  the fetch wrapper refuses `/d2/*`.
- 404 on data JSON is soft-fallback (`ui.json`/`frontend.json` → plain class select,
  `audio.json` → silent, others → null/`{}`); only the boot gate (`setup.html?reason=…`) and
  `TYPE`/MIME checks are hard.
- Audio playback is entirely client-side Web Audio + one `<audio>` music element; `audio.json`
  `loop: [start, end]` values are copied to `loopStart`/`loopEnd` only on buffered sources
  (one-shot, `bte` loops, ambience, `Ete` rain), music loops whole-file.
