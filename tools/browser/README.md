# tools/browser

Browser port tooling: dev harness, shim/boot/service worker, in-browser
extractor, replay worker, static build (`build-web`) and deploy notes.

The **browser-only runtime rule** applies: everything that runs runs in the
browser. Node is only the development harness (`serve.mjs`), the private server
(auth/replay/attestation/signaling) and the unit-test runner (`node --test`) -
never a runtime for game logic. Signaling is the only new server duty and relays
only small JSON.

## Client source rule

- The default client source for Cloudflare Pages deploys is `src/`, built with
  `npx vite build --outDir work/dist/web` and passed to `build-web.mjs` with
  `--from-source --input work/dist/web`. `deploy/pages/deploy.sh` defaults to
  `FROM_SOURCE=1` (`--from-source`).
- The legacy de-minified web tree `work/deminified/web` (produced locally by
  `tools/deminify`: Babel scope-aware rename + webcrack unminify; same file
  names/exports so `play/index.html` loads unchanged) is an explicit opt-in:
  pass `--deminified` (or `FROM_SOURCE=0`) to `deploy.sh`, or `--input
  work/deminified/web` to `build-web.mjs`.
- `serve.mjs` defaults to `work/dist/web` (legacy `work/deminified/web` when
  present); `build-web.mjs` requires its input tree and fails with
  `run tools/deminify first` when a deminified input is missing.
- `node tools/browser/lib/build-setup-assets.mjs` builds the setup screen,
  extractor worker and part fingerprints into `work/dist/`; `deploy.sh` runs it
  before the Vite build.
- Never serve or deploy the shipped minified bundle; never commit game files.
  `work/`, `extracted/`, `data/`, `local/` are gitignored (never stage
  `work/` or `extracted/`).
- Never hand-edit `work/deminified/web` or `work/build/web`. Fork patches are
  anchor-checked transforms (`lib/transform.mjs`, `lib/build-web.mjs`) that throw
  loudly when a game update moves an anchor. Game UI transforms patch
  `screens-*.js` and `Game-*.js`: the **PLAY ON MOBILE** title-menu button opens
  `/setup?mode=send&from=play`; the Help **HELP CHECK RUNS** option is
  removed because replay checks are always on in the browser port; **GAME FILES**
  goes to `/setup` via `leaveOnPurpose` on web, mobile web and Android APK (and
  legacy deminified `setup.html` links resolve to root `/setup.html` on
  `location.origin`); the sign-in screen
  gains **SIGN IN WITH PASSKEY** next to Google and Discord, using the private
  server's `/auth/passkey/start` flow; inside Electrobun (`__d2sElectrobunSignIn`
  exposed by the shell preload) the sign-in URL helper runs in the system
  browser with a loopback redirect and exposes `cancelSignIn` while waiting.

## Run the dev harness

```bash
node tools/browser/serve.mjs [--port 5299] [--web <dir>] [--data <dir>]
  [--kit <dir>] [--api-base <url>] [--build <id>] [--replay-fixture <dir>]
```

Defaults:

- `--web`: `work/dist/web` (legacy `work/deminified/web` if present).
- `--data`: `D2_DATA_DIR` or `~/Library/Application Support/D2 Survivors CDP/d2`
  (falls back to `.../D2 Survivors/d2` when present). Without a data dir,
  `/d2/*` 404s.
- `--kit`: `work/dist/replay-kit`.
- `--setup`: `work/dist/setup`.
- `--port`: `PORT` or `5299`; listens on `http://127.0.0.1:5299`.
- `--api-base <url>`: private server origin the served JS API constant is
  rewritten to (also the dev proxy + signaling target). When set and different
  from the stock API host, startup fails if no `/assets/*.js` contains the stock
  constant (game build changed). `--build <id>` sets `window.__d2Build`.
- `--replay-fixture <dir>`: serve a local replay lease fixture for development.

Routes (mirrored by the static Pages build's paths):

```
GET /                  -> play/index.html
GET /play/*            -> web/play/* (index.html transformed, see below)
GET /claim             -> web/claim/index.html (runtime config injected)
GET /assets/* /download/* /wiki/* -> as in web/
GET /setup             -> work/dist/setup/index.html (transformed, clean route)
GET /setup.html        -> work/dist/setup/index.html (transformed)
GET /setup/*           -> work/dist/setup/*   (COOP/COEP only here)
GET /shim/asset-pack.worker.js /shim/asset-pack.mjs -> COEP require-corp only
GET /kit/*             -> work/dist/replay-kit/*
GET /sw.js /shim/* /boot.js -> tools/browser/shim/*
GET /extract-worker.cjs -> work/dist/extract-worker.cjs
GET /d2/*              -> service worker: active OPFS generation (no network fallback)
ALL /v1/* /auth/*      -> dev proxy to --api-base (when set)
WS  /ws-signal         -> dev signaling relay
```

Play page transform: replaces
`<script type="module" crossorigin src="../assets/game-<hash>.js"></script>`
with an inline `window.__d2GameModule` assignment plus
`<script type="module" src="/boot.js"></script>`, injects
`window.__d2Build` and runtime config (`window.__d2ApiBase`,
`window.__d2SignalUrl`) before `/boot.js`. `boot.js` routes `?sync=<code>` to
`/setup?sync=<code>` before the gate, otherwise calls `initShim()` and redirects
to `/setup` when no active OPFS generation exists. The unified `/setup` screen
never loads Diablo II assets before or after import: `setup-deps.js` `state()` is
async, always returns `art: false`, sets `canReturn` from the active OPFS/native
generation, and `prepare()` returns `false`; `src/setup/setup.ts` renders only
our own `EmberLook` HTML and unhides `#back-to-game` when `canReturn` is true.
Setup HTML rewrites relative assets to `/setup/*`, relaxes CSP for the inline
config/bootstrap, API origin, WebSocket (`wss://`) signaling and `img-src 'self'
data: blob:`, injects runtime config, stamps `<script
src="/shim/vendor/qrcode.js?v=<tag>">` and `<script type="module"
src="/shim/sync.js?v=<tag>">` before `</body>` (no old `#d2s-sync-link`), and
adds the setup bootstrap before `setup.js`. The unified screen has
`#mode-tabs` (`#tab-import`, `#tab-send`, `#tab-receive`) and the Import, Send
and Receive panels: desktop `/setup` defaults to Import (send signaling opens
lazily only on entering Send), mobile/handheld defaults to Receive with Send
hidden (`body.receive-only`; Windows desktop browsers stay desktop even when a
touchscreen reports a coarse-only pointer), desktop **PLAY ON MOBILE** opens
`/setup?mode=send&from=play` on Send with `#back-to-game` visible, and
`?sync=` opens Receive and joins the room. The legacy 2-tab `/shim/sync.html`
stays functional and also gets runtime config injected.

Game asset transforms: every served/built `/assets/**/*.js` passes through
`transformGameAsset(fileName, source)` (case-sensitive file-name match).
`screens-*.js` gets the **PLAY ON MOBILE** menu button in every branch of the
title menu (online, offline-first and online-unavailable), loses the
`HELP CHECK RUNS` option row, and has its
`new URL(\`setup.html...\`, document.baseURI)` URLs rewritten to root
`/setup.html` on `location.origin`; `Game-*.js` gets the setup-link rewrite plus
`nav.mobile` (flush saves, navigate to `/setup?mode=send&from=play`)
and loses the stock Account row warning that online play closes on December 31;
`saveTransfer-*.js` has the stock online shutdown date gates neutralized (the
fork's private server, menu order and replay checking stay open instead of
following the stock Dec 30 / Jan 1 / Feb 1 2026-27 cutoffs).
`build-web` and `serve.mjs` startup scan `/assets/**/*.js` and fail loudly
("game build changed") when any required game patch is missing. On the unified
`/setup` screen `from=play` in send mode is the Play on Mobile presentation
(phone copy, visible **Back to the game** link, tabs still visible) while the QR
content is `${origin}/play/?sync=<roomId>` (and root `/?sync=` links forward to
`/play/`); `?sync=` links always land in receive mode, even alongside
`from=play`, and the legacy `/shim/sync.html` hides its two tabs when focused.
Replay verification stays on for desktop browsers and off on mobile: the
browser bridge normalizes `d2app.replays` with `on: !shouldDisableBackgroundReplays(target)`,
so a stale `d2s-help-replays = "0"` cannot disable desktop checks while phones,
tablets and the Android shell skip the replay manager, worker and validator key.

## Browser extraction

- Pressing Extract in the setup always runs a whole extraction from the picked install into a new OPFS generation; the active generation stays in place until the new one completes and activates. Part fingerprints stamp the generation for the extractor tag, but they never skip a player-requested re-extract: D2R patches, a newly added class part (the Warlock) or a part that failed before must be picked up by pressing Extract again. Partial in-place updates are not used because parts such as the Warlock read manifests and classic missile/overlay sheets from the generation.
- The setup page's sync-FS broker wakes on `Atomics.waitAsync` instead of a 4 ms `setInterval` poll; runtimes without it (or tests injecting `brokerIntervalMs`/`setInterval`) keep the polling fallback. Extra broker buffers opened by nested workers (`broker-open`) are tracked and stopped with the run on done, error or cancel.
- The setup extractor worker runs the shipped `extract-worker.cjs` lane scheduler in nested module Web Workers (`thread-bridge.js`), with the `?v=3` worker URL preserved. Lanes default to 4 on desktop and are capped at 2 for coarse/mobile pointers or `navigator.deviceMemory <= 4`; `workers: false` forces the single-thread path.
- The shipped bundle stays unmodified on disk: `lane-seam.js` applies anchor-checked in-memory patches (PNG worker pool disabled, manifest data shared across lanes, Warlock pinned to the Missiles lane, mid-run lane crashes reject instead of falling back). Each lane flushes its OPFS writes before reporting `done`, and generations still activate last.
- If fewer than 2 lanes qualify, nested workers are unavailable or lane startup fails, extraction falls back to the in-order single-thread path. Browser `os` memory/parallelism comes from `navigator.hardwareConcurrency` and `navigator.deviceMemory` (4 GiB fallback). AAC m4a headers use a fixed muxing timestamp so repeated/laned runs produce the same generation `manifestHash`.
- Extraction picks the first audio codec WebCodecs can both encode and decode (`probeAudioFormat`): AAC-LC `.m4a`, then Opus in MP4 `.m4a` (resampled to 48 kHz, same 64/72 kbps bitrates), then PCM `.wav` (~2.1 GB warning) only when neither codec works. Chromium/CEF builds expose an AAC encoder but no AAC decoder, so they get Opus; probing the encoder alone would leave extracted `.m4a` files silent.
- On Windows browsers the setup's folder picker uses `<input webkitdirectory>` rather than `showDirectoryPicker`, because Chromium's File System Access picker refuses folders that contain system-attribute files (common in Steam/Battle.net installs) with "can't open this folder because it contains system files". Electrobun keeps its preload's native folder picker, which has no such blocklist and bridges file inputs to a file-only dialog.
- Audio encodes are bounded to two jobs at once (`createAudioSeam`), like the desktop encoder pool: starting every sound and music track together kept their PCM and resampled copies in memory and crashed the tab at the end of a classic 1.14 extraction. A lane's output cache releases each file's bytes once its OPFS write lands, keeping only manifests (JSON) and the missile/overlay sheets D2R's Warlock recolours; the extractor worker is terminated before the page hashes the stored generation back for its manifest.

## Build the static site

```bash
node tools/browser/lib/build-web.mjs --api-base <url> --build <id> \
  [--input <dir>] [--output <dir>] [--from-source]
```

- `--from-source` builds from the Vite-compiled `src/` tree
  (`npx vite build --outDir work/dist/web`): fork UI features are already in
  source and the assets read `window.__d2ApiBase` directly, so the deminified
  regex patching is skipped. Without it, input default `work/deminified/web`
  (required legacy deminified tree; missing input errors with
  `run tools/deminify first`). Output default `work/build/web` (gitignored build
  artifact, cleaned and recreated on every build).
- Deterministic: sorted walk, bytes copied unchanged except transforms, no
  timestamps, stable `build.json` `{ "apiBase", "build" }` key order. Two builds
  from the same inputs are byte-identical.
- Copies the de-minified web tree; applies the game UI transforms above to
  `/assets/**/*.js` and rewrites every asset containing the stock constant
  `https://api.d2survivors.lol` to the normalized `--api-base` (other assets are
  only UI-transformed when matched). The build fails loudly ("game build
  changed") when required game UI patches are missing, or when `--api-base`
  differs from the stock constant and no asset holds it.
- Transforms `play/index.html` (`transformPlayHtml` + `injectBuild` + runtime
  config), injects runtime config into `shim/sync.html`, and assembles the
  complete static tree: `shim/**` plus root `boot.js`/`sw.js`,
  `setup/**` plus transformed `setup.html` (and the same unified, stamped HTML
  in `setup/index.html`; `setup.html` serves the clean `/setup` route),
  `extract-worker.cjs`, `kit/**`, and the Pages `_headers`/`_redirects` files at
  the output root. `assertHeaders` requires
  `Permissions-Policy: camera=(), microphone=(self), geolocation=(),
  payment=(), usb=()` on `/setup`, `/setup.html` and `/shim/sync.html`.
- The whole public site is built by Vite into the input tree (`index.html`,
  `leaderboards/index.html`, `patch-notes/index.html`, `claim/index.html`,
  `faq/`, `privacy/`, `legal/`, `wiki/**` and `play/setup.html`) from
  `src/landing/` and `src/wiki/`. Vite renders `/patch-notes/` from
  `public/changelog.json` + `src/game/lang/ko.json` and emits
  `assets/item-words-<hash>.json` for the leaderboard (`src/landing/siteBuild.ts`).
  `build-web` injects the runtime config and
  `<script type="module" src="/shim/site-auth.js"></script>` before `</head>`
  on every site page (including `play/setup.html`), keeps the legacy `/?sync=`
  forward on `index.html`, and leaves the rest of the HTML and site assets
  untouched (the Vite bundles read `window.__d2ApiBase` directly). The
  standalone barless `/setup` screen (`setup.html`, `setup/index.html`, its own
  meta CSP and COOP/COEP headers) gets the runtime config but no site chrome or
  `/shim/site-auth.js`. Site HTML is rejected if it still contains Cloudflare leftovers
  (`/cdn-cgi/`, `cloudflareinsights`, `email-decode`). There is no vendored
  site tree and no `/download/latest.yml`.
- Runtime config: `window.__d2ApiBase = <api-base>; window.__d2SignalUrl =
  <wss://<api-host>/ws-signal>` when `--api-base` is set. When it is empty,
  both are `""` and the game assets are left unmodified; `sync.js` derives the
  API base and a same-origin `ws(s)://<location.host>/ws-signal` at runtime.
  Real deployments always pass `--api-base` (deploy-time argument in
  `deploy/pages/deploy.sh`).

## Versioning & Changelog

Three independent version tracks:

- **Sim / protocol (`build` + `lockId`):** owned by `replay.lock.json`
  (byte-identical in `d2-survivors-web` and `d2-private-server`). Uses purely
  numeric `YYYYMMDD.N` build IDs (no `-fork.N` suffix) matching
  `public/changelog.json[0].build` and `replay.lock.json` in both repos. Bump
  only when the upstream game base, `d2-replay`, the WS protocol or
  `anticheatGuards.ts` changes. `deploy.sh` defaults `--build` from
  `replay.lock.json`, and the private server's `BUILD` defaults to
  `REPLAY_LOCK.build`.
- **Web client (`webRev`):** a deterministic 10-char SHA-256 hash computed by
  `build-web.mjs` over the built app shell (`play/index.html`, `boot.js`,
  `import/worker.js` and every `/assets/*` path + bytes, excluding
  `changelog.json` and site-only text). It is stamped into `window.__d2WebRev`
  on `/play/`, `build.json`, and `APP_SHELL_MANIFEST.cacheName`
  (`d2s-shell-<build>-<webRev>`). A `webRev`-only deploy triggers a soft reload
  and SW update without blocking online run starts; a `build`/`lockId` change is
  a hard mismatch (online run starts answer 426).
- **Desktop shell (Electrobun SemVer):** `tools/electrobun/package.json`
  `.version`, `electrobun.config.ts` `app.version` and the git tag
  `electrobun/v<version>` must match (`node
  tools/electrobun/scripts/check-release-tag.mjs electrobun/v0.2.2`).

Patch notes live in `public/changelog.json` (single source of truth, newest
first). Build IDs must be `YYYYMMDD.N` — the in-game NEWS screen silently drops
anything else. Validate with `node tools/browser/lib/changelog.mjs check`; print
today's next ID with `node tools/browser/lib/changelog.mjs next`. `build-web.mjs`
copies `public/changelog.json` to `/changelog.json`; Vite renders
`/patch-notes/index.html` from it with `src/game/lang/ko.json` translations at
build time. `serve.mjs` serves `public/changelog.json` at `/changelog.json` in
local dev.

## Deploy: Pages + Linux split

Two deployables, no game files on either server:

1. **Cloudflare Pages (static client origin).** `deploy/pages/deploy.sh`
   defaults `--api-base` to `https://d2s-api.smurfiez.com` and `--project-name`
   to `d2s` (overridable via flags or env `API_BASE`, `PROJECT_NAME`);
   `--build` (or env `BUILD`) defaults to `.build` in `replay.lock.json`. It
   defaults to `--from-source` (`FROM_SOURCE=1`): runs
   `npx vite build --outDir work/dist/web`, then
   `build-web.mjs --from-source --input work/dist/web`, then
   `npx wrangler pages deploy work/build/web --project-name <name>`.
   `--deminified` (or `FROM_SOURCE=0`) is the legacy opt-in that builds from
   `work/deminified/web` instead of `src/`.
   `tools/browser/deploy/pages/_headers` sets COOP/COEP on `/setup`,
   `/setup.html`, `/setup/*` and the exact setup extractor worker script
   `/shim/extract/extractor.worker.js` (Chrome blocks a module worker under
   COEP unless the worker response itself carries COEP). Never `/play/*`; the
   setup page needs SharedArrayBuffer. `/setup`, `/setup.html` and `/setup/*`
   also detach the global policy and allow `microphone=(self)` for the LAN
   retry (and `/shim/sync.html`/`/shim/sync` do the same), while the
   `/shim/asset-pack.worker.js` and `/shim/asset-pack.mjs` responses carry COEP
   without COOP. The worker's imported module graph and
   `/extract-worker.cjs` also carry COEP, with a global
   `Cross-Origin-Resource-Policy: same-origin`, because WebKit blocks those
   imports under COEP without it; a COEP header on a script response does not
   isolate pages that load the same script unisolated. When a browser has no
   `SharedArrayBuffer` at all (privacy modes, embedded views, old releases),
   setup-deps collects the picked files (`source.files` or a directory-handle
   walk) and the worker reads them directly with `FileReaderSync`,
   single-threaded, with no broker or isolation; the normal fast path still
   uses the SharedArrayBuffer broker and lanes.
   It also sets `no-cache` on `/play/*`, `/shim/*`, `/boot.js`, `/sw.js`,
   `/extract-worker.cjs`, `/kit/*` and manifests, and immutable caching for
   hashed `/assets/*` and font subsets. `_redirects` keeps `/` as the landing
   page (the Vite-built site), keeps `/play /play/ 302`, sends the old
   `/play/setup.html` link to `/setup` (301), and redirects the old
   installer paths to GitHub Releases.
   Requires Wrangler auth (`npx wrangler login`); production deploys run
   `env -u CLOUDFLARE_API_TOKEN tools/browser/deploy/pages/deploy.sh` so a stale
   token in the shell cannot override OAuth.
2. **Linux private server (dynamic).** See `deploy/linux/README.md` and
   `../d2-private-server/AGENTS.md`. It runs on Bun as the `d2s-bun` systemd
   unit at `https://d2s-api.smurfiez.com` and serves auth, saves, runs,
   leaderboard, replay lease/verdict, attestation/`/v1/files/attest` and the
   `/ws-signal` relay only - no game files, no archive routes. Set
   `D2S_CORS_ORIGINS` to the Pages origin and `D2S_WEB_ORIGINS` to the Pages
   origin plus local dev origins (`http://127.0.0.1:5299`, ...). Health smoke:
   `curl -sS https://d2s-api.smurfiez.com/health` and a fork-build header check.

Deploy steps:

1. Server: update/restart the Bun server per `../d2-private-server/AGENTS.md`,
   ensure env origins, remove any leftover `/srv/d2/d2s/data/files`, run health
   smoke.
2. Client: `env -u CLOUDFLARE_API_TOKEN tools/browser/deploy/pages/deploy.sh`
   with no flags uses `--from-source 1`, `--api-base
   https://d2s-api.smurfiez.com`, `--project-name d2s`, and `--build` from
   `replay.lock.json` (all overridable by flag or env; pass `--deminified` only
   for a legacy `work/deminified/web` deploy, which requires producing that tree
   first).
3. Verify Pages headers: `/setup` (and `/setup.html`) plus
   `/shim/extract/extractor.worker.js` are cross-origin isolated, `/play/` is
   not, `/assets/*` is immutable; smoke `/play/`, `/setup`, `/shim/sync.html`.

## P2P sync flow

Non-game data never touches a server; assets move device-to-device.

- Open `/setup` and use its Import, Send and Receive tabs, or follow a
  `?sync=<code>` link (boot routes it to `/setup?sync=<code>` before the gate).
  Legacy `/shim/sync.html` bookmarks still work with its two tabs. Runtime
  config (`window.__d2ApiBase`, `window.__d2SignalUrl`) tells the page which API
  origin and `/ws-signal` relay to use; defaults derive from the location at
  runtime.
- **Send:** desktop /setup defaults to Import and opens no signaling socket until
  the Send tab is chosen (leaving an idle waiting room cancels it). The sender
  gets a QR code, share URL and 6-character room code; the title menu's **PLAY
  ON MOBILE** entry `/setup?mode=send&from=play` opens Send directly with
  phone-specific copy and **Back to the game**, tabs still visible. Phones and
  the Android APK default to Receive, hide Send (`body.receive-only`) and never
  open a send room; Windows desktops (touchscreens included) remain senders.
  Signaling messages (small JSON only) are relayed by `/ws-signal`;
  asset bytes go over an ordered WebRTC DataChannel (STUN only, no TURN),
  chunked to `min(pc.sctp.maxMessageSize, 65536)`, paused above 1 MB buffered
  and resumed at 256 KB, with META text -> binary -> EOF framing. The signaling
  WebSocket stays open with 20 s PINGs and reattaches with a token after a drop;
  rooms slide their 120 s TTL up to 30 min while both peers are attached and
  keep a detached peer for a 30 s grace. A 20 s connect deadline / 5 s
  disconnected grace triggers rebuild + `RESUME` from the receiver offset; if
  the initial STUN attempt fails, the sender can retry once with microphone
  permission (raw LAN candidates). Fallback remains **Download .zip Pack**.
- **Receive:** scan the QR or enter the room code (`?sync=<code>` links and
  phones always land in receive mode, even with `from=play`); the received
  `d2s-asset-pack/1` zip is validated (traversal/duplicates/size/SHA-256),
  written to a new OPFS generation (`d2/g-<ts>`) and activated last
  (`d2/active.json`). Failed runs leave the old generation active.
- **Manual fallback:** sender uses **Download .zip Pack**; move the `.zip` by
  cable/cloud/AirDrop, then **Import .zip File** on the receiving device. It
  runs the same validation/generation activation and needs no connection.
- **Phone add-to-home-screen note:** after a pack is installed, the sync page
  shows an Add to Home Screen card (iPhone Safari: Share -> Add to Home Screen;
  Android Chrome: menu -> Add to Home screen / Install app). This opens the game
  fullscreen and offline; storage quota is estimated against `totalBytes` up
  front and `QuotaExceededError` is reported. Safari pre-26 OPFS writes go
  through `createSyncAccessHandle` in a dedicated worker (no directory rename).

## Tests

```bash
node --test tools/browser/test/
```

Plain `node:test`, no CI/lint. Tests cover pack format, traversal/hash checks,
OPFS generations, shim/bridges, transforms, build-web (temp fixtures, no `work/`
required), signaling core, sync state machine, audio and touch. Browser smoke
checks live in `tools/browser/smoke.mjs` (agent-browser driven; play boots, gate,
save persists, replay fixture, touch, sync page and manual zip import).
