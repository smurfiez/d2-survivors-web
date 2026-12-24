# Browser bundle trace (de-minified web client)

Source: `work/deminified/web/assets/*.js` (readable bundle), with `work/deminified/web/play/index.html`,
`extracted/desktop/dist/main.cjs`, and `extracted/desktop/dist/preload.cjs` read-only for handler shapes.
Build string in the bundle: `20261222.1 ·64d7f79a4` (`site-Bw3kZ6A-.js:9`, `:29-35`).
Not present in the de-minified extract: `sw.js`, `import/worker.js` (the browser shim must provide them).

## 1. Bridge calls and the hybrid desktop/web branch under `https:`

### Detection and exposure

- Desktop preload exposes `d2desktop` only on `location.host === "setup"` (`preload.cjs:11-27`), and `d2update`
  plus `d2app` only on `location.host === "game"` (`preload.cjs:28-69`). Every `main.cjs` handler additionally
  checks `event.senderFrame.url.startsWith("app://game/")` (or `app://setup/`) and rejects otherwise
  (e.g. `main.cjs:31727`, `:31732`, `:31813`, `:32066`).- The game decides "desktop" purely by global presence, not protocol:
  `wiki-Dua8CoSv.js:85` (`"d2desktop" in window || "d2app" in window || /\bElectron\//.test(navigator.userAgent)`),
  `itemArt-C5cx-gsN.js:26085` (`Kve = () => globalThis.d2app ?? null`),
  `site-Bw3kZ6A-.js:340` (`fn36 = () => globalThis.d2app ?? null`),
  `Game-wfSlMRf4.js:2188` (`v2127 = !!globalThis.d2app`, picks a fallback hero portrait path),
  `screens-lwAfCC-_.js:1355` (`v98 = window.d2update ?? null`).
- `site-Bw3kZ6A-.js:325` reports `app` fact as `desktop` only when `location.protocol === "app:"`, else
  `web (<host>)`.
- Update polling in the game shell is explicitly `https?:`-only and only when `d2update` is absent:
  `screens-lwAfCC-_.js:1394-1395` (`v108 = !v98 && /^https?:$/.test(location.protocol) && !navigator.webdriver && saveTransfer_Yi(build)`).
  `screens-lwAfCC-_.js:1492-1513` (`watchSite`) polls `../build.json` (`saveTransfer-CZCs44Xq.js:18345`),
  every 180 s (`num1221 = 180000`, `saveTransfer:18346`; `setInterval` at `screens:1497`), compares
  `build` (`saveTransfer-CZCs44Xq.js:18348-18354`), and decides reload vs offer with `fn1231`
  (`saveTransfer:18397-18409`, `saveTransfer_$i`). `d2update` present replaces all of this.

### Every bridge call, when, and expected return shape

| Call | Game site / when | Arguments | Expected return | `main.cjs` handler |
|---|---|---|---|---|
| `d2update.state()` | `screens:1363-1371` once at module init | none | Promise `{active:boolean, check:boolean, ready:string\|null, status:status}` (used: `v99=v1022.active`, `v100=v1022.check`, `v1022.ready`, `v1022.status` with `kind`) | `update:state` `main.cjs:31485-31488` returns `{active, check: host.enabled(), ready, status}` |
| `d2update.onStatus(cb)` | `screens:1372` once | listener | status object pushed on `update:status` | `preload.cjs:33`; `main.cjs:31480` sends `update:status` |
| `d2update.setCheck` / `restart` | declared in `preload.cjs:30-31`; not directly read by bundle (UI uses bridge via `d2update` object if present) | — | — | `update:set-check` `main.cjs:31489-31493`, `update:restart` `main.cjs:31494+` |
| `d2app.quit()` | `Game:3180-3183` builds exit-menu action only if `d2app.quit` exists; otherwise menu action is `null` | none | ignored (IPC invoke) | `app:quit` `main.cjs:31812-31815` |
| `d2app.reextract()` | `Game:20381-20384` menu action only if present, else `null` | none | ignored | `app:reextract` `main.cjs:31816-31819` |
| `d2app.systemLocale()` | `itemArt:6745` (`Ire()`) read to format numbers | none | sync locale string or null; falls back when falsy | `app:system-locale` `main.cjs:31737-31743` (`sendSync` via `preload.cjs:56`) |
| `d2app.facts()` | `site:375-390` (`fn41`) on report/diagnostics and background refresh, raced against 1000 ms timeout | none | `{memory:{[kind]:{now,peak}}, gpu:{...}, gone:[...], asar:string, data:{app,audio,at,leftOut?,install?}\|null}`; rendered by `fn35` `site:332-339`; `fn39` maps `asar` string (`site:343-360`) | `app:facts` `main.cjs:32065-32092`; `preload.cjs:36` |
| `d2app.online(base, build, method, path, body)` | `report:8072-8101` (`fn459`); transport selected at `report:15148-15152` (`fn459(base) ?? fn458(base)`), i.e. when `d2app.online` exists it replaces the direct `fetch` transport | `base:site_L()`, `build:site_R()`, `method`, `path`, `body = JSON.stringify(obj)\|undefined` | Promise `{status:number\|null, body:string\|null}`; wrapper parses body via `fn455` (`report:7924-7936`) and returns `{status, body:{}}` on throw | `app:online` `main.cjs:30663-30693` (validates `allowedServer(base)`, `build` regex `BUILD`, `METHODS`, `PATH`, body size, optional Turnstile for `/v1/auth/email/code`, returns `{status, body}`); `preload.cjs:39` |
| `d2app.onlineSignIn(base, build, provider, lang)` / `onlineSignInCancel()` | optional, exposed on wrapper only when `v5096.onlineSignIn` exists (`report:8102-8122`) | provider, lang | `{status, body}` | `main.cjs:30650-30662`; `preload.cjs:41-42` |
| `d2app.betaPack(base, build, data)` | optional (`v5096.betaPack`, `report:8084-8098`) | base, build, data id | `{status, body}` | `app:beta-pack` `main.cjs:30694-30725`; beta only `preload.cjs:44` |
| `d2app.report(body)` | `report:15864` (`fn958`), `fn960` `report:15866-15900` | JSON string body | Promise `{status:number\|null, error?:string}`; main may return `{status, error}` or `{status:413, error:"too_large"}`; wrapper reads `{status, code: error ?? null}` | `app:report` `main.cjs:30255-30272`; `preload.cjs:37` |
| `d2app.saveCopies()` / `saveCopy()` | `saveTransfer:25271-25283` (`fn1851`) at save load/recovery; uses `saveCopies()` if present else `[saveCopy()]`, filters to non-empty strings | none | sync `string[]` (or `string\|null` for `saveCopy`) | `app:save-copies` `main.cjs:31734-31736` returns `saveCopy.copies()` or `[]`; `app:save-copy` `:31731-31733` returns `saveCopy.read()` or `null`; `preload.cjs:50-53` (`sendSync`) |
| `d2app.graves()` / `d2app.keepGraves(text)` | `saveTransfer:18712-18743` (`fn1264`): reader `graves()` sync, writer `keepGraves(text)` sync returning `true` | none / string | sync string-or-null / boolean; bridge adapter is `{read, write}` or `null` when either is not a function | `app:graves` `main.cjs:31755-31757`, `app:keep-graves` `:31758-31760`; `preload.cjs:61-63` |
| `d2app.persist(urgent, text?)` | `saveTransfer:26803` after localStorage save succeeds (`:26779-26802`), before `fn1614` updates backup copies | `urgent:boolean` (`v16313`), `text:string` only when not hardcore (`v16314 ? undefined : v16315`) | fire-and-forget (`ipcRenderer.send`), errors swallowed | `app:persist` `main.cjs:31726-31730` (`saveCopy.hold(text)` if string, `persister.request(urgent === true)`); `preload.cjs:48` |
| `d2app.replays(state)` | `saveTransfer:18412-18479` (`fn1234`), wired at `:18481` only if `d2app.replays` is a function; sends when the JSON of the payload changes (`:18437-18441`), hooked to body-class `MutationObserver`, `visibilitychange`, and a 5 s interval (`:18473-18479`) | `{on:boolean, free:boolean, server:site_L(), build:site_R(), frameP95:number\|null}` (`:18443-18449`) | fire-and-forget; return ignored | `app:replays` `main.cjs:31805-31811` validates/sanitizes object; `preload.cjs:67` |
| `d2app.fullScreen()` / `setFullScreen(on)` / `onFullScreen(cb)` | `screens:1520-1541` (`fn115`), exported as `v116` at `screens:1542`; `available` true only when both `fullScreen` and `setFullScreen` are functions | none / boolean / listener | `fullScreen()` Promise<boolean>; `setFullScreen` Promise; `onFullScreen` callback receives boolean | `app:full-screen` `main.cjs:31820-31823`, `app:set-full-screen` `:31824-31828`; events `app:full-screen` sent at `:31869-31870`; `preload.cjs:64-66` |
| `d2desktop.*` | only setup page (`preload.cjs:11-27`); not part of the game bundle in `play/` | — | `setup:state` etc. | `setup:state` `main.cjs:32280-32290` returns `{reason, install, art, canReturn, platform, version, home}` |
| `d2app.font()` / `fontFailed()` | exposed in `preload.cjs:54-55`; helper `Kve()` (`itemArt:26085`) is the bundle's accessor (not traced further here) | — | font record/null | `app:font` `main.cjs:31744`, `app:font-failed` `:31745-31752` |

### What changes under `https:` with vs without the bridge

With the bridge globals present (desktop or a shim injecting `d2app`/`d2update`):

- `d2app.online` wins the transport choice (`report:15148-15152`); the page never holds the bearer token itself
  and never sends `x-d2s-build`/`authorization` directly.
- `d2app.report` replaces `POST /api/report` (`report:15866-15900`).
- `d2update` disables the web update poller (`screens:1394`) and feeds `state()`/`onStatus`.
- Desktop-only actions appear (`quit` `Game:3180`, `reextract` `Game:20381`); full-screen uses the bridge
  (`screens:1520-1541`); save copies, graves, locale, persist, facts, replays all go through the bridge.
- The `/d2/` fetch gate still applies independently: `game:869-871` throws only when
  `!site_i() && !choice_n()` (hostedFiles false and not setup / own+SW), regardless of `d2app`.

Without the bridge (plain browser over `https:`):

- `report` falls back to same-origin `POST /api/report` with `credentials: omit`, `cache: no-store`,
  `AbortSignal.timeout(20000)` (`report:15873-15893`).
- `online` falls back to `fn458(base)` (`report:7941-8068`): `fetch(`${base}${path}`)` with
  `x-d2s-build: site_R()`, optional `x-d2s-page: site_z()` (preview-only build id, `site:81-91`), JSON body,
  20 s timeout (`num453 = 20000`, `report:7934`), `keepalive` for calls `<= 60000` bytes when `live` flag true.
  Session/bearer handling is origin-suffix dependent: `v5051 = !v5050 && !fn457(pageHost, new URL(base).hostname)`
  (`report:7942-7944`, `fn457` compares last two dot labels `report:7937-7940`). When same registrable suffix
  (e.g. `d2survivors.lol` vs `api.d2survivors.lol`), the token is read/stored in `sessionStorage["d2s:online-session"]`
  and sent as `Authorization: Bearer` (`report:7985-8055`); when not same suffix it uses `credentials: "include"`
  (cookies) and does not touch the token.
- `saveCopies`/`saveCopy` -> `[]`; `graves` -> `null`; `persist` -> no-op; `replays` -> local flag only,
  `available:false` (`saveTransfer:18419`, `:18481`); `fullScreen` -> `available:false` (`screens:1521-1525`);
  `quit`/`reextract` -> menu action `null`; `facts` -> `desktop` fact absent (`site:391-395`, `:401`);
  `systemLocale` -> built-in fallback (`itemArt:6745-6755`).
- Update check runs: `screens:1394-1468` fetches `../build.json` (`screens:1412`) with `no-store`, compares
  `saveTransfer_ta/ea/na` (`saveTransfer:18348-18370`), and either reloads (`fn112` `screens:1404`) or emits
  `{kind:"reload", build, at, stale?, unranked?}` (`screens:1437-1466`); `fn113` is also hooked to
  `visibilitychange`, `vite:preloadError`, and a 60 s `setInterval` (`screens:1497`, `:1510-1512`).

## 2. API base use sites and where the rewrite matters

### Literals and helpers (`site-Bw3kZ6A-.js`)

- `fn3` (`site:10-27`): default API base. Returns staging for `DEV`/`MODE==="warlock"`/`VITE_BETA_APP`/`VITE_PREVIEW`,
  `https://api.d2survivors.lol` when `v82` is true (default) or `VITE_ONLINE === "1"` (literal at `:24`), else `null`.
  Exported as `site_L` (`site:626` export line).
- `fn8` (`site:64-72`): `DEV && VITE_LIVE_API || "https://api.d2survivors.lol"` (second literal at `:71`),
  exported as `site_P` (`site:626`).
- `fn4` (`site:29-35`): build `20261222.1` (`site_R`); `str2 = "20261222.1 ·64d7f79a4"` (`site:9`, `site_V`).
- `fn11` (`site:81-91`): preview-only `hash@timestamp` id (`site_z`), else `null`.
- `fn3`, `fn8` are the only two matches for `api.d2survivors.lol` in `work/deminified/web/assets/*.js`.

### Use sites

- `report-ARrbgexO.js:15148-15152` `fn901(base = site_L())`: builds `new v462(fn459(base) ?? fn458(base))`,
  i.e. the single transport factory for all online API calls (`/health`, `/v1/auth/email/code`, `/v1/auth/email/verify`,
  `/v1/auth/handoff`, etc. at `report:8130+`). If `site_L()` returns `null`, `fn901()` returns `null`.
- `Game-wfSlMRf4.js:17322` `fn946(base = site_P())`: live transport (`report_hi(site_P) ?? report_gi(site_P, ..., hostname, null, ...)`).
- `Game-wfSlMRf4.js:20333` (live copy menu uses `site_P()`), `:20358` (live sign-in menu uses `site_P()`),
  `:20367` (non-live menu uses `site_L()`), `:20758` (`...(site_L() && { online: fn1194() })` — Online menu
  entry only exists when base is non-null).
- `report-ARrbgexO.js:7941` and `:8072`: default `build = site_R()` for direct and bridge transports.
- `saveTransfer-CZCs44Xq.js:18433-18434`: replays payload `server: site_L(), build: site_R()`.
- `/site.json` is separate (`site:502-505`, fetched at `site:583-618` via `site_o`
  `fn75`, returns `{hostedFiles}` with defaults `true` on any error/timeout, 4096-byte cap, 3 s timeout).
- Report fallback is same-origin `/api/report` (`report:15863`, `:15878`) — no API base involved.

### Where the rewrite matters for the browser port

1. Direct online fallback `fn458(base)` (`report:7941-8068`) prefixes `base` verbatim to every path; with the
   shipped literal it targets `https://api.d2survivors.lol` cross-origin and the bearer-token path is only taken
   when page host and API host share the last two labels (`report:7937-7945`). A browser-only runtime should
   either inject a `d2app.online` shim (so `fn459` wins at `report:15150`) or rewrite/route the base consistently
   and keep the suffix rule and `x-d2s-build` header (`site_R()` = `20261222.1`) intact. Both literals (`site:24`
   and `site:71`) matter because `Game:17322` uses `site_P()` while `report:15148` uses `site_L()`.
2. `site_L()` gates online UI (`Game:20758`) and replays server string (`saveTransfer:18433`); returning `null`
   disables online; returning a non-null value keeps the UI and passes that string to `d2app.online`.
3. `fn960` report path uses relative `/api/report` when there is no `d2app.report` bridge (`report:15878`); on a
   static browser host this is a 404 unless rewritten/routed or the bridge is injected.
4. `/site.json` (`site:502-505`, `site:583-618`) controls `hostedFiles` (`site:503-505`, `site:620-625`). The `/d2/`
   fetch gate (`game:864-874`) requires `site_i()` true or `choice_n()` true; a rewrite/dev host that serves
   `site.json` with `hostedFiles:false` will make all `/d2/` fetches throw `TypeError("This website serves no
   Diablo II files: they are the player’s own")` unless own-mode SW is active (`choice_n()` = `/setup.html` or
   `choice_t()==="own" && navigator.serviceWorker.controller`, `choice-Dli1qeBq.js:30-39`).
5. Update polling (`screens:1412`) fetches relative `../build.json`, not the API base; rewriting API hosts does
   not affect it, but a browser build needs `build.json` present or the poll safely returning early
   (`screens:1417-1425` catches and returns).

## 3. Boot / data check and the 404 gate (`d2url`, `play/index.html`, boot loaders)

### `d2url-cA4u5pgv.js`

- On module init (`d2url:11-26`): unless `choice_n()` (setup page, or own mode + SW controller), parses
  `JSON.parse(document.getElementById("d2-files")?.textContent)` into `v1`; on any error/absence `v1 = null`.
  Uses: `v1.hashes` (per-directory content hash), `v1.webp` (dirs with webp variants), `v1.recolors` (`d2url:21-27`).
- `str5 = "../d2/"` (`d2url:29`). `fn8` (exported `t` = `d2url_t`, `d2url:43-56`): leaves `data:` URLs untouched;
  if `v1.hashes[dir]` exists returns `../d2/<path>?h=<hash>` (rewriting `.png` -> `.webp` when the WebP probe
  succeeded and dir is in `v1.webp`); otherwise `../d2/<path><suffix>` with no hash.
- WebP probe `fn7` (`d2url:32-40`): decodes a 1x1 WebP data URL, sets `v6` boolean. `d2url_r` (`fn7`).
- `fn9` (`d2url:57-59`, `d2url_n`): true if URL has `?h=`; used by the fetch gate to keep caller's `cache` when
  hashed, else force `no-cache` (`game:872`).
- `fn4` (`d2url_i`, `d2url:28-30`): membership test in `v1.recolors`.

### `play/index.html`

- Loads `../assets/game-CDVx6gyk.js` as module (`play/index.html:41`) and modulepreloads `d2url` (`:56`),
  `choice` (`:54`), etc. The de-minified copy contains no `<script id="d2-files">` element (only references are in
  `d2url:14` and `wiki-Dua8CoSv.js:345`), so on this static copy `v1` is `null` and every `d2url_t()` resolves to
  unhashed `../d2/<path>`. Hosted production HTML injects the `d2-files` JSON (hashes/webp/recolors).
- `play/index.html:31-40` inserts analytics only when `location.hostname === 'd2survivors.lol'`.

### Boot sequence and data check (`game-CDVx6gyk.js`)

1. Top-level: diagnostics `fn13()`, build label `site_E(site_B)`, preloads `Game-wfSlMRf4.js` (`game:830-836`).
2. `v326 = site_o({ inApp: moved_n })` (`game:838-840`) -> `fn75` (`site:583-618`) fetches `/site.json` with
   `cache:no-store`, 3 s timeout, 4096 byte cap; `inApp` short-circuits to `{hostedFiles:true}` (`site:583-589`).
   `site_i()` = `fn77` returns current `hostedFiles` (`site:620-623`).
3. `v327 = await fn38(v326)` (`game:841`, `fn38` `game:687-755`):
   - If `moved_n` true -> plain play (`game:688-690`).
   - Own-files setup: if own-files flag (`saveTransfer_ia()`, `saveTransfer:18270-18272`: Worker + serviceWorker +
     `navigator.storage.getDirectory` + not `app:` + secure context) and `choice_t()==='own'` (`choice:22-29`),
     registers `new URL('../sw.js', document.baseURI)` with same scope (`game:692-698`, `saveTransfer:18267-18269`,
     `fn1216 as aa`). `?setup` redirects to `setup.html` via `fn47` (`game:699-701`, `:829-832`).
   - `fn39` (`game:761-772`) selects `drop` (stale own mode with hosted files), `own`, `setup` (hosted, fresh,
     no stored choice), `play` (hosted) or `ended` (no hosted files and no own mode).
   - `play` returns `{play:true}` immediately (`game:720-722`).
   - Otherwise SW activation/reload dance (`fn41`/`fn43`/`fn44`/`fn45`, `game:723-757`): one-shot reload guard
     in `sessionStorage["d2s:own-files-reloaded"]` (`game:675`, `:801-813`), reloads via `location.reload()`.
   - **Boot data check**: `fn46()` (`game:819-828`) instantiates `saveTransfer_ra` (`saveTransfer:18278-18336`) =
     `new Worker(new URL('../import/worker.js', document.baseURI) + '?b=<build>')` (`saveTransfer:18273-18277`,
     `game:788-792`), posts `{type:'status'}`, races 5 s timeout, and returns `response?.check.state ?? 'ok'`
     (`game:821`). If `check.state === 'ok'` it ensures the SW controls the page (`fn41`) and reloads once or
     plays (`game:737-747`); any other state redirects to setup with `?reason=<state>` (`game:748`, `fn47`).
     Note: `import/worker.js` is not in the de-minified extract; its message protocol is inferred from
     `v1219` (`{type:'status'}` in -> `{type:'status', ...}` out, `saveTransfer:18280-18332`) plus the expected
     `{check:{state}}` shape at `game:821`.
4. `window.fetch` is wrapped (`game:864-874`): for URLs whose pathname matches `/(^|\/)d2\//`:
   - **Gate**: if `!site_i() && !choice_n()` throws `TypeError("This website serves no Diablo II files: they are the player’s own")`
     (`game:869-871`). So serving hosted files requires `/site.json` `{hostedFiles:true}`; otherwise only setup
     page or own-mode-with-SW-controller passes.
   - Otherwise cache = `d2url_n(url) ? v344?.cache : "no-cache"` (`game:872`) and calls `itemArt_Cm` =
     `Cae` (`itemArt:8508-8545`): per-request AbortController with 20 s timeout, retries only `status >= 500`
     up to 4 attempts with 1 s * 2^(n-1) backoff (`Sae = 1000`, `itemArt:8506`), returns the final `Response`
     (including 404) to the caller. So **404s are not retried/converted by the wrapper**; each loader decides.
5. Playing path (`v327.play` true, `game:916-927+`): `await d2url_r()` (WebP probe, `game:917`), `lang_l()`,
   `report_ki()` = `fn361` (`report:6781-6785`) -> `{ui, audio}` where `ui` is `itemArt_Ds()` (ui.json/fonts)
   and `audio` is `fn368(d2url_t("audio.json"))`; then `report_Oi(ui)` = `fn362` (`report:6788-6820`) loads
   `tiles.json` (`fn46`), `items.json` (`itemArt_r`), `scenery.json` (`fn166`), monster files (`fn63`),
   `itemstats.json`, `automap.json` (`fn61`), `timings.json`, `units.json` (`report:6824-6831`).
6. Non-play path shows `plain-DzC2-BWy.js` with `v327.plain` / `v327.reach` (`game:927-945`).

### What each loader does on 404 / failure (the gate's per-file behaviour)

- `fn1076` (`itemArt_ic`, `itemArt:26139-26156`): retries twice 500 ms apart; on `!res.ok` records
  `HTTP ${status}`; after both failures calls `site_A("game files: <name>", reason)` diagnostics and returns
  `null`. Used for `ui.json` (`itemArt:27053`) and other JSON (`frontend.json` `Game:5853`).
- `fn368` (`report:6850-6860`): single `fetch`, returns `res.ok ? res.json() : null`, catches to `null`.
  Used for `audio.json`, `itemstats.json`, `timings.json`, `units.json`.
- `fn46` tiles (`report:989-1006`): `(await fetch(url)).json()` in try/catch; returns `null` if parse fails
  or `!json.areas`. `fn61` automap (`report:1441-1456`): null on `!ok` or missing `cels`/`areas`.
  `fn166` scenery (`report:2682-2701`): null on `!ok`/catch or missing `sets`.
- `fn63` monsters (`report:1463-1480`): throws `Error("${url}: ${status}")` on `!ok` (aggregated in `fn362`'s
  `Promise.all`; `report:6800` logs `game files` diagnostics on rejection).
- Game menu data loaders `fetch(d2url_t("npcs.json"))` / `town.json` / `tristram.json` / `weather.json` /
  `frontend.json` use `.ok ? .json() : null` then `.catch(() => null)` (e.g. `Game:5853`, `:9113`, `:9237`,
  `:10126`, `:15738`, `:16173`; `itemArt:9589` missiles; `itemArt:3874` warlock).
- Missing `audio.json`: `fn361` returns `audio:null`; `fn362` skips `itemArt_v_` merge (`report:6803-6805`);
  audio status reports `no audio.json; ...` (`itemArt:3203-3205`) and sound stays unavailable.
- Note: `d2/active.json` is not referenced anywhere in the de-minified assets; URL construction is purely
  `../d2/<path>(?h=<hash>)` (`d2url:29,43-56`). The `/d2/*` generation/active-pointer logic lives in the
  service worker / `import/worker.js` (not included in this extract).

## 4. Audio loader, `audio.json` path handling and loop points

### Loading and wiring

- `audio.json` is loaded once at boot via `fn368(d2url_t("audio.json"))` in `report-ARrbgexO.js:6782`
  (inside `fn361`, `report:6781-6785`), fetched through the patched `window.fetch` (`game:864-874`) so it passes
  the `/d2/` gate and URL rewrite (`d2url_t`).
- `fn362` (`report:6788-6820`) receives `{ui, audio}`; if both `audio.json` (`v4484`) and `scenery.json`
  (`v4490`, which also has a `sounds` map, `report:2690-2699`) are present, calls `itemArt_v_(audio, scenery.sounds)`
  (`report:6803-6805`). `itemArt_v_` = `lte` (`itemArt:2346-2369`): for each scenery sound not already in
  `audio.sounds`, adds it and its variants, stripping a leading `scenery/` from variant files when that stripped
  file already exists in `audio.sounds` (`itemArt:2347-2366`), and appends the name to `audio.run`.
- `itemArt_qg` / `fn84` (`itemArt:2332-2345`) installs the audio data object (`v60 = audio`, only if non-null):
  sets `audioSession` type (`ambient`/`playback`, `itemArt:2987-3005`), preloads sounds matching `ote` =
  `["click"]` (`itemArt:2310`, `:2340`), and installs first-gesture AudioContext startup listeners
  (`keydown`/`pointerdown` capture, `itemArt:2341-2342`; `fn107` `itemArt:2941-2980` creates `new AudioContext()`,
  resumes, wires master/sfx/music gains through DynamicsCompressorNode -> limiter gain -> destination at
  `itemArt:2970-2978`; also `setInterval(fn123, ...)` for ambience at `:2983-2986`).
- Settings live in `localStorage["d2-survivors/audio/v2"]` (`str57`, `itemArt:2278`), shape
  `{sfx, music, muted, otherMusic}` (`one()` `itemArt:3369+`, `fn128` `itemArt:3352-3367`).

### File path handling

- Every sound file goes through `d2url_t(...)` when fetched: `fetch(d2url_t(v4678))` in `fn115`
  (`itemArt:3079-3093`), then `decodeAudioData(arrayBuffer.slice(0))` in `fn116` (`itemArt:3095-3105`); decode
  failures retry up to 3 times at 250 ms (`Qte`/`$te`, `itemArt:3107-3145`). Since `d2url_t` uses `../d2/`
  (`d2url:29`), sound URLs become `../d2/<variant.file>` (or with `?h=<hash>` / `.webp` replacement only applies
  to image paths; audio files are not in `webp` set).
- Music is fetched as an HTML media element, not decoded: `new Audio(d2url_t(v4708.file))` (`itemArt:3164`),
  `audio.loop = true` (`:3165`), optional `preservesPitch`/`playbackRate` (`:3167-3169`), routed through
  `MediaElementAudioSourceNode` -> gain ramp (`num55 = 2.5` s fade, `itemArt:3171-3181`) -> music gain `v67`
  (`fn112` `itemArt:3020-3027`, `fn107` `:2972-2975`). Errors just `console.warn` (`:3182-3191`).
- `audio.json` URL itself is `d2url_t("audio.json")` -> `../d2/audio.json` (hashed when `#d2-files` supplies a
  hash for root dir, else plain, `d2url:43-56`).
- `<audio>` element creation in `itemArt` `:(1180-1205)` is the generic video/audio media loader for sprite/video
  assets (`document.createElement("video")`, `loop` attribute only when `obj3981.loop === true`), not the music
  path; music uses `new Audio(...)` at `:3164`.
- `weather.rain` loop (`str101 = "weather.rain"`, `itemArt:2772`) preloads via `fn115([str101])` on `Tte`
  (`:2778-2783`) and creates a looped `AudioBufferSourceNode` (`Ete` `itemArt:2787-2810+`).

### `audio.json` shape (inferred from consumers)

- `sounds.<name>` (`itemArt:2460-2670`, `:3267+`):
  `{ variants: [{ file, volume?, loop?: [start,end], duration?, jitter? }], volume?, loop?: [start,end],
  falloff?, priority?, loops?: boolean, ... }`.
  - `fn93` (`itemArt:2464-2560`): picks `variants[Vte(len, take)]`, sets `loop`/`loopStart`/`loopEnd` only when
    a requested `duration` exceeds the decoded buffer duration (`:2548-2550`), then applies fade/stop.
  - `fn97(audio, name)` returns `!!audio.sounds[name]?.loops` (`itemArt:2621-2623`); `bte` (`itemArt:2624-2695`)
    maintains positional looped sources using `variants[0]` and sets `[loopStart, loopEnd] = variant.loop` only
    when `variant.loop[0] > 0 || variant.loop[1] < buffer.duration - 0.001` (`:2652-2656`).
  - `Ete` rain loop (`itemArt:2795-2800`) sets `loopStart/loopEnd` only when `variant.loop[1] < buffer.duration - 0.001`.
  - `fn88`/`mte` preload by prefix (`starts with`) or `audio.run` list (`itemArt:2419-2444`; `run` appended by
    `lte` `:2365-2366`; `fn115` loads sound files lazily as `fetch(d2url_t(file))`).
- `music.<name>`: `{ file, volume }` (`itemArt:3155-3175`); selected by `wte()` using `audio.ambience.environs[id].song`
  override or current music id (`itemArt:2764-2770`, `:3146-3153`).
- `ambience.environs.<id>`: `{ song?, delay?, loop?: soundName, events?: soundName, night?: soundName,
  nightEvents?: soundName }` (`itemArt:3221-3330`: `fn122` fades/switches environs, `fn123` starts looped
  `AudioBufferSourceNode` for `loop/night` and random one-shots from `events/nightEvents` every `delay` seconds,
  `fn124` collects `[loop, events, night, nightEvents]` for preload, `fn125`/`ine` pick night variants).
  Looped ambience nodes use `{loop: true}` with optional `loopStart/loopEnd` from the sound variant
  (`itemArt:3281-3287`).
- `run`: string[] of sound names preloaded during a run (`itemArt:2430`, `:2365-2366`).
- Default empty shape when `ute` installs scenery sounds first: `{sounds:{}, music:{}, drops:{}}` (`itemArt:2370-2385`).
- Source JSON uses `loopStart`/`loopEnd` fields for sprite/monster animation loops, converted to `loop: [loopStart, loopEnd]`
  when both exist (`itemArt:9608`, `:9626`, `:29218`); the same `[start,end]` pair shape is what audio loop
  consumers expect on sound variants (`itemArt:2550`, `:2655`, `:3286`). Sound files are `.m4a`/`.wav`/etc. per
  `file` string; paths are `/d2/`-relative (e.g. `scenery/...` handling at `itemArt:2347-2361`).
