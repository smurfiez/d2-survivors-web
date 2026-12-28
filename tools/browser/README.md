# tools/browser

Browser port tooling: dev harness, shim/boot/service worker, in-browser
extractor, replay worker, static build (`build-web`) and deploy notes.

The **browser-only runtime rule** applies: everything that runs runs in the
browser. Node is only the development harness (`serve.mjs`), the private server
(auth/replay/attestation/signaling) and the unit-test runner (`node --test`) -
never a runtime for game logic. Signaling is the only new server duty and relays
only small JSON.

## Source-built client rule

- The client source is the upstream TypeScript source under `src/` (imported from
  `d2-survivors-community/d2-survivors`), built with Vite. There is no
  de-minifier tree and no dependency on `extracted/` or `work/deminified/`.
- `node tools/browser/lib/build-src.mjs` builds all source artifacts into
  `work/dist/`:
  - `work/dist/web/` — the full site + game Vite build (`D2_HASHES=off`, `D2_IMPORT=off`),
  - `work/dist/setup/` — the first-launch setup screen (`desktop/setupBuild.ts`),
  - `work/dist/extract-worker.cjs` — the extraction worker (`desktop/extract-worker.ts`),
  - `work/dist/kit/` — the replay kit (`tools/replay/kit.ts`; `--build <id>`).
- `serve.mjs` and `build-web.mjs` default to those `work/dist/*` outputs. Never
  commit game files: `work/`, `extracted/`, `data/`, `local/` are gitignored.
- Never hand-edit `work/dist/` or `work/build/web`. Fork UI patches live in
  TypeScript source: the **PLAY ON MOBILE** title-menu entry opens
  `/shim/sync.html?mode=send&from=play` (`src/game/frontend/screens.ts`); the
  **HELP CHECK RUNS** option is hidden because replay checks stay always on;
  **GAME FILES** links resolve to root `/setup.html` on `location.origin`; the
  sign-in screen offers Google and Discord (**SIGN IN WITH EMAIL** and
  **SIGN IN WITH PASSKEY** hidden for now; the passkey path is
  `/auth/passkey/start`); inside Electrobun (`__d2sElectrobunSignIn` from the
  shell preload) the sign-in URL helper runs in the system browser with a
  loopback redirect and exposes `cancelSignIn`. Runtime config reads
  `window.__d2ApiBase` and `window.__d2Build` natively, so no bundle string
  rewriting is needed.

## Run the dev harness

```bash
node tools/browser/serve.mjs [--port 5299] [--web <dir>] [--data <dir>]
  [--kit <dir>] [--api-base <url>] [--build <id>] [--replay-fixture <dir>]
```

Defaults (after `node tools/browser/lib/build-src.mjs`):

- `--web`: `work/dist/web`.
- `--setup`: `work/dist/setup`.
- `--kit`: `work/dist/kit`.
- `--extract-worker`: `work/dist/extract-worker.cjs`.
- `--data`: accepted for backwards compatibility and ignored; `/d2/*` comes only
  from the service worker's active OPFS generation.
- `--port`: `PORT` or `5299`; listens on `http://127.0.0.1:5299`.
- `--api-base <url>`: private server origin injected as `window.__d2ApiBase`
  (also the dev proxy + signaling target). `--build <id>` injects
  `window.__d2Build`.
- `--replay-fixture <dir>`: serve a local replay lease fixture for development.

Routes (mirrored by the static Pages build's paths):

```
GET /                  -> play/index.html
GET /play/*            -> web/play/* (index.html transformed, see below)
GET /assets/* /download/* /wiki/* -> as in web/
GET /setup.html        -> work/dist/setup/index.html (transformed)
GET /setup/*           -> work/dist/setup/*   (COOP/COEP only here)
GET /kit/*             -> work/dist/kit/*
GET /sw.js /shim/* /boot.js -> tools/browser/shim/*
GET /extract-worker.cjs -> work/dist/extract-worker.cjs
GET /d2/*              -> service worker: active OPFS generation (no network fallback)
ALL /v1/* /auth/*      -> dev proxy to --api-base (when set)
WS  /ws-signal         -> dev signaling relay
```

Play page transform: replaces the Vite game module tag
`<script type="module" crossorigin src="../assets/game-<hash>.js"></script>`
with an inline `window.__d2GameModule` assignment plus
`<script type="module" src="/boot.js"></script>`, injects
`window.__d2Build` and runtime config (`window.__d2ApiBase`,
`window.__d2SignalUrl`, `window.__d2KitId`) before `/boot.js`. `boot.js` routes `?sync=<code>` to
`/shim/sync.html` before the gate, otherwise calls `initShim()` and redirects to
`/setup.html` when no active OPFS generation exists. Setup HTML rewrites relative
assets to `/setup/*`, relaxes CSP for the inline config/bootstrap and API origin,
injects runtime config, the sync-page link and the setup bootstrap before
`setup.js`. The sync page also gets runtime config injected.

Game asset transforms: every served/built `/assets/**/*.js` passes through
`transformGameAsset(fileName, source)` (case-sensitive file-name match).
`screens-*.js` gets the **PLAY ON MOBILE** menu button in every branch of the
title menu (online, offline-first and online-unavailable), loses the
`HELP CHECK RUNS` option row, and has its
`new URL(\`setup.html...\`, document.baseURI)` URLs rewritten to root
`/setup.html` on `location.origin`; `Game-*.js` gets the setup-link rewrite plus
`nav.mobile` (flush saves, navigate to `/shim/sync.html?mode=send&from=play`)
and loses the stock Account row warning that online play closes on December 31;
`saveTransfer-*.js` has the stock online shutdown date gates neutralized (the
fork's private server, menu order and replay checking stay open instead of
following the stock Dec 30 / Jan 1 / Feb 1 2026-27 cutoffs).
`build-web` and `serve.mjs` startup scan `/assets/**/*.js` and fail loudly
("game build changed") when any required game patch is missing. The sync page
treats `from=play` in send mode as the focused Play on Mobile presentation
(phone copy, hidden Send/Receive tabs, visible **Back to the game** link) while
the QR content is `${origin}/play/?sync=<roomId>` (and root `/?sync=` links
forward to `/play/`); `?sync=` links always land in
receive mode, even alongside `from=play`. Replay verification is always on: the
browser bridge normalizes `d2app.replays` with `on: true`, so a stale
`d2s-help-replays = "0"` cannot disable checks.

## Browser extraction

- The setup page's sync-FS broker wakes on `Atomics.waitAsync` instead of a 4 ms `setInterval` poll; runtimes without it (or tests injecting `brokerIntervalMs`/`setInterval`) keep the polling fallback. Extra broker buffers opened by nested workers (`broker-open`) are tracked and stopped with the run on done, error or cancel.
- The setup extractor worker runs the shipped `extract-worker.cjs` lane scheduler in nested module Web Workers (`thread-bridge.js`), with the `?v=3` worker URL preserved. Lanes default to 4 on desktop and are capped at 2 for coarse/mobile pointers or `navigator.deviceMemory <= 4`; `workers: false` forces the single-thread path.
- The shipped bundle stays unmodified on disk: `lane-seam.js` applies anchor-checked in-memory patches (PNG worker pool disabled, manifest data shared across lanes, Warlock pinned to the Missiles lane, mid-run lane crashes reject instead of falling back). Each lane flushes its OPFS writes before reporting `done`, and generations still activate last.
- If fewer than 2 lanes qualify, nested workers are unavailable or lane startup fails, extraction falls back to the in-order single-thread path. Browser `os` memory/parallelism comes from `navigator.hardwareConcurrency` and `navigator.deviceMemory` (4 GiB fallback). AAC m4a headers use a fixed muxing timestamp so repeated/laned runs produce the same generation `manifestHash`.
- Extraction picks the first audio codec WebCodecs can both encode and decode (`probeAudioFormat`): AAC-LC `.m4a`, then Opus in MP4 `.m4a` (resampled to 48 kHz, same 64/72 kbps bitrates), then PCM `.wav` (~2.1 GB warning) only when neither codec works. Chromium/CEF builds expose an AAC encoder but no AAC decoder, so they get Opus; probing the encoder alone would leave extracted `.m4a` files silent.

## Build the static site

```bash
node tools/browser/lib/build-src.mjs            # -> work/dist/{web,setup,extract-worker.cjs,kit}
node tools/browser/lib/build-web.mjs --api-base <url> --build <id> \
  [--input <dir>] [--output <dir>] [--no-verify-kit]
```

- Input defaults to the source-built tree: `work/dist/web`, `work/dist/setup`,
  `work/dist/extract-worker.cjs`, `work/dist/kit`. Output default
  `work/build/web` (gitignored, cleaned and recreated on every build).
- `--no-verify-kit`: a source-built kit has new bytes, so its hashes differ from
  the checked-in `kit.lock.json`; pass this to build without lock verification.
  The lock's live server `kitId` is still injected so pages match
  `d2-private-server`. Default verification fails loudly on drift.
- Applies the page transforms: root `/?sync=` forward, play boot/config tag,
  runtime config on every site HTML page and `shim/sync.html`, setup HTML asset
  rewrite + CSP hardening + sync link + config/bootstrap, and assembles
  `shim/**`, root `boot.js`/`sw.js`, `import/worker.js`, `setup/**`,
  `setup.html`, `extract-worker.cjs`, `kit/**`, `LICENSE.txt` and Pages
  `_headers`/`_redirects`.
- Fails loudly on safety violations across built HTML/JS: any `ko-fi`/`kofi`
  reference, `/cdn-cgi/`, a relative `setup.html` link, or missing
  `microphone=(self)` in `_headers`.
- Runtime config: `window.__d2ApiBase = <api-base>; window.__d2SignalUrl =
  <wss://<api-host>/ws-signal>` when `--api-base` is set; kit id from the lock.
  Real deployments pass `--api-base` and `--build`.

## Deploy: Pages + Linux split

Two deployables, no game files on either server:

1. **Cloudflare Pages (static client origin).** `deploy/pages/deploy.sh`
   requires `--api-base`, `--build` and `--project-name` (or env `API_BASE`,
   `BUILD`, `PROJECT_NAME`), runs `build-web.mjs`, then
   `npx wrangler pages deploy work/build/web --project-name <name>`.
   `tools/browser/deploy/pages/_headers` sets COOP/COEP on `/setup.html`,
   `/setup/*` and the exact setup extractor worker script
   `/shim/extract/extractor.worker.js` (Chrome blocks a module worker under
   COEP unless the worker response itself carries COEP; imported shim modules
   stay unisolated). Never `/play/*`; the setup page needs SharedArrayBuffer.
   It also sets `no-cache` on `/play/*`, `/shim/*`, `/boot.js`, `/sw.js`,
   `/extract-worker.cjs`, `/kit/*` and manifests, and immutable caching for
   hashed `/assets/*` and font subsets. `_redirects` keeps `/` as the landing
   page (the copied official site), keeps `/play /play/ 302`, sends the old
   `/play/setup.html` link to `/setup` (301), and redirects the official
   installers to `https://d2survivors.lol/download/` (`download/latest.yml` is
   vendored so the landing page's version label reads it same-origin).
   Requires Wrangler auth (`npx wrangler login` or `CLOUDFLARE_API_TOKEN`).
2. **Linux private server (dynamic).** See `deploy/linux/README.md` and
   `~/games/d2-private-server/AGENTS.md`. It serves auth, saves, runs,
   leaderboard, replay lease/verdict, attestation/`/v1/files/attest` and the
   `/ws-signal` relay only - no game files, no archive routes. Set
   `D2S_CORS_ORIGINS` to the Pages origin and `D2S_WEB_ORIGINS` to the Pages
   origin plus local dev origins (`http://127.0.0.1:5299`, ...). Health smoke:
   `curl -sS https://d2s-api.smurfiez.com/health` and a fork-build header check.

Deploy steps:

1. Server: update/restart `d2s` per its `AGENTS.md`, ensure env origins, remove
   any leftover `/srv/d2/d2s/data/files`, run health smoke.
2. Client: `node tools/browser/lib/build-src.mjs`, then
   `tools/browser/deploy/pages/deploy.sh --api-base https://d2s-api.smurfiez.com
   --build <id> --project-name <name>` (deploy.sh passes `--no-verify-kit` for
   the source-built kit).
3. Verify Pages headers: `/setup` (and `/setup.html`) plus
   `/shim/extract/extractor.worker.js` are cross-origin isolated, `/play/` is
   not, `/assets/*` is immutable; smoke `/play/`, `/setup`, `/shim/sync.html`.

## P2P sync flow

Non-game data never touches a server; assets move device-to-device.
Direct transfer is LAN-only: both devices must be connected to the same Wi-Fi
network (same local network). Different networks, guest Wi-Fi/client isolation,
or VPNs cannot form a direct connection and fall back to the `.zip` flow below.

- Open `/shim/sync.html` from the setup page link, or a `?sync=<code>` link
  (boot routes it before the gate). Runtime config (`window.__d2ApiBase`,
  `window.__d2SignalUrl`) tells the page which API origin and `/ws-signal`
  relay to use; defaults derive from the location at runtime.
- **Send:** sender opens the Send tab (or arrives from the title menu's **PLAY ON
  MOBILE** entry `/shim/sync.html?mode=send&from=play`, which shows phone-specific
  status copy, hides the tabs and shows **Back to the game** with the same QR
  sender), presses **Start transfer** (on browsers with `getUserMedia`, this
  asks for microphone permission once so Chrome exposes a raw LAN host
  candidate instead of an mDNS `.local` name that Android Chrome cannot
  resolve; the stream is stopped immediately and no audio is recorded or sent),
  then gets a QR code, share URL and 6-character room code. Signaling messages (small JSON only) are relayed by `/ws-signal`;
  asset bytes go over an ordered WebRTC DataChannel using LAN-only host
  candidates (no STUN or TURN), chunked to `min(pc.sctp.maxMessageSize, 65536)`,
  paused above 1 MB buffered and resumed at 256 KB, with META text -> binary ->
  EOF framing. The signaling WebSocket closes once connected. A failed
  connection (8 s timeout, off-LAN, guest Wi-Fi/client isolation, or VPN)
  points to the manual fallback.
- **Receive:** scan the QR or enter the room code (`?sync=<code>` links always
  land in receive mode, even with `from=play`); the received
  `d2s-asset-pack/1` zip is validated (traversal/duplicates/size/SHA-256),
  written to a new OPFS generation (`d2/g-<ts>`) and activated last
  (`d2/active.json`). Failed runs leave the old generation active.
- **Manual fallback:** sender uses **Download .zip Pack**; move the `.zip` by
  cable/cloud/AirDrop, then **Import .zip File** on the receiving device. It
  runs the same validation/generation activation and needs no connection.
  Required across different networks, guest Wi-Fi/client isolation, or VPNs.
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
