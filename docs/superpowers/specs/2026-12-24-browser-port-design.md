# D2 Survivors browser port - design

Status: **v3** (2026-12-24). Supersedes v1/v2 where they differ. Date: 2026-12-24. **This is a fork**: client, server
and build identities are ours. The stock build 2026.1222.1 (`20261222.1 ·64d7f79a4`;
`app.asar` sha256 pin in AGENTS.md) is only the starting point the fork was cut from.

**v3 decisions** (the binding rules; see `docs/superpowers/plans/2026-12-24-browser-port-v3-plan.md`):

- **No game files on any server.** The private server stores only an account attestation
  flag `{manifestHash, build, installKind, at}` (the "extracted once" legal record) and
  relays small signaling JSON. Assets live in device OPFS only.
- **OPFS generations.** `d2/active.json` = `{build, manifestHash, gen, at}` is written
  last (activation); data lives in `d2/g-<ts>/<path>`; the service worker answers
  `/d2/*` from the active generation only, with no network fallback. Extraction,
  import and seed write a new generation and activate the pointer last; failed runs
  leave the old generation active.
- **Pack format `d2s-asset-pack/1`.** A deterministic zip with root `manifest.json` +
  `/d2/`-relative files, used for P2P transfer and manual download/import.
- **P2P asset sync.** Client-to-client WebRTC DataChannel transfer with a `ws`
  signaling server on the private server at `/ws-signal`; a manual `.zip` download/import
  fallback always works. No TURN.
- **Audio: AAC-LC `.m4a`** via WebCodecs `AudioEncoder` (`mp4a.40.2`) + vendored MIT
  `mp4-muxer`; if unsupported, fall back to PCM `.wav` with a size warning and a
  "no music" toggle. No `afconvert`/`ffmpeg`.
- **De-minified client source.** The fork serves, patches and deploys
  `work/deminified/web` (built by `tools/deminify` from the player's own extract,
  gitignored) - never the shipped minified bundle. Game files are never committed.

## 1. Intent and the why

Run D2 Survivors in a web browser instead of the Electron desktop shell, where every
player's browser is a client instance. The port must:

- **Extract in the browser, or not play.** The game's Diablo II / D2R files are
  extracted on the client, from an existing Diablo installation the player picks.
  Play is gated on that extraction - no extraction, no game. (The desktop setup
  screen already works this way; the browser keeps it.)
- **Run replays on client instances.** When somebody loads the game to play, their
  client verifies other people's replays: it leases a replay job from the server,
  runs the whole-simulation replay kit, and submits the verdict - the same thing
  `main.cjs`'s replay manager does today, but in the browser instead of an Electron
  utility process.
- **Keep desktop-equivalent behavior.** The full preload bridge (`d2app`,
  `d2update`, `d2desktop`) is reimplemented in the browser, so the game behaves as
  it does in the Electron build wherever the browser allows it.
- **Online through the private server.** Online play talks to our own private
  server (`d2s/`) instead of the stock API: its origin is configurable, CORS is
  ours, and the served JS's API constant is rewritten to point at it. No domain
  impersonation, no hosts file, no local CA. As a fork the server's protocol,
  build ids and auth flow are ours to define - they need not match the stock
  server's.

This is NOT a graphics rewrite: the stock renderer bundle is web tech already and
is used byte-identical (only the boot wrapper is injected at serve time). As a
fork, the served copy may diverge from stock where the fork needs it (the base
rewrite is one such point); the stock `extracted/` stays the unmodified reference.

**Exclusivity rule:** everything that runs runs in the browser - game logic,
extraction, replay execution, storage, bridging. No Electron main process, no Node
process, no native binary and no local helper process for game logic at runtime.
The static HTTP origin (and the private server for online play) is infrastructure,
not game code.

## 2. Goals

- **G1 - Playable in a browser with the gate.** The stock `web/play/` frontend boots
  in a desktop browser and cannot play before the files requirement is met: local
  extraction on the device, or a signed-in account that extracted once (for devices
  without local files, like phones).
- **G2 - Complete bridge.** `window.d2desktop`, `window.d2update` and `window.d2app`
  (the 70-line `preload.cjs` surface) are implemented with behavior equivalent to
  `main.cjs`'s handlers for every method the frontend calls.
- **G3 - Saves persist.** Saves, save copies, graves, font and session survive a
  reload; sync-shaped methods still look synchronous to the game.
- **G4 - Client-side replay verification.** A browser Web Worker runs the replay kit
  on leased jobs and returns a verdict the server accepts, with
  lease/drop/verdict-submit/again-backoff matching `main.cjs`'s replay manager.
  Correctness is judged end-to-end on other people's real replays (the server's
  acceptance), not by a Node-oracle parity harness.
- **G5 - Online via the private server.** The static site (Cloudflare Pages) talks
  to the private server (`d2s/`) for sign-in, online play and replay leasing, with
  CORS under our control and no domain impersonation.
- **G6 - In-browser extraction.** The shipped `extract-worker.cjs` runs in the
  browser over a player-picked Diablo II / D2R folder (classic MPQ or CASC), writing
  the game data the browser build loads.
- **G8 - Touch-optimized.** Phones and tablets are first-class: landscape-first
  play, safe areas, gesture handling, HUD scaling and touch-sized targets - without
  editing the game bundle.
- **G9 - Cross-device assets without server storage.** No game files are stored on any
  server. Assets move device-to-device over a client-to-client WebRTC P2P transfer
  signaled by the private server (`/ws-signal`), with a downloadable `.zip` pack and
  manual file import as the always-available fallback. A browser that already has the
  assets keeps using its active OPFS generation. Data JSONs are part of the pack and
  the active generation (the service worker serves `/d2/*` from OPFS only).
- **G7 - One command.** One command serves everything; the online target is
  configured with `--api-base`.

## 3. Non-goals and anti-goals

Non-goals:
- No auto-update: `d2update` is a no-op / reload.
- No edits to game modules on disk. The only transforms are applied at serve time
  (boot wrapper injection; optional base rewrite for non-stock targets).
- No Rust replay port here (own design: `2026-12-24-rust-replay-port-design.md`);
  the browser uses the JS kit.
- No domain impersonation or hosts-file tricks: online means the private server.
- No redistribution of game or Diablo assets; everything reads the user's installs.

Anti-goals (failure even if it works):
- Any runtime code that is not in the browser: Electron main, Node, a native
  binary, or a local helper process doing game logic.
- A product path that plays without an extraction (a dev-only browser seed page
  may bypass it; the product path may not).
- A browser replay that "runs" but disagrees with the Node oracle.
- Extracted files committed to the repo or served off the machine.

## 4. Constraints

- **Fork, not mirror.** The fork owns its build id, protocol and auth flow; it starts
  from stock build 2026.1222.1 (`extracted/` is the unmodified reference extract) and
  may diverge in the served copy and on the server.
- **Online build match is the only version check.** Offline play runs whatever
  build/data the player has; online requires the client's fork build to equal the
  server's accepted build (7.9).
- Never patch `app.asar`/`Info.plist` for online play (repo rule). This port patches
  nothing on disk: serve-time transforms only.
- No impersonation: the stock API host is never redirected; online points at the
  private server via `--api-base`.
- macOS dev machine, Node 26. Browsers: Chromium primary (File System Access API);
  Safari/Firefox best-effort (directory input instead of a picker); mobile
  Safari/Chrome for touch play - iOS has no directory picker, so extraction there
  goes through the import path (7.10).
- COOP/COEP are set on the setup page only (SharedArrayBuffer for the extraction
  worker), never on the game page (Turnstile and third-party scripts break under
  COEP).
- **No game files on any server.** The private server keeps only the account
  attestation flag `{manifestHash, build, installKind, at}` and relays signaling
  messages; assets live in device OPFS only.
- **De-minified client source.** `work/deminified/web` (gitignored) is the served,
  patched and deployed client; patch via build-time transforms with anchors that throw
  when missing - never hand-edit `work/deminified/web` and never commit game files.
- **OPFS generations.** `d2/active.json` + `d2/g-<ts>/<path>`; pointer activated last;
  failed writes leave the old generation active; the service worker serves the active
  generation only.
- **Pack format `d2s-asset-pack/1`** for P2P and manual download/import; fflate
  streaming; level 0 binaries, level 6 JSON; reject traversal, duplicates, missing or
  extra entries, size/SHA-256 mismatch.
- **Documents:** repo rules: no CI/lint; Node code tested with `node --test`; commit
  prefixes; stage only task paths. Node is only the static origin, the proxy and the
  unit-test runner - never a runtime for game code.
- Deployment split: static site on Cloudflare Pages (the client origin), dynamic JS
  on the user's Linux server (auth, replay leases, CORS, `/ws-signal` signaling). The
  Linux server serves no game assets.
- Extracted JS/HTML is untrusted data: read it, never execute it blindly.

## 5. Verified facts this design rests on

- `extracted/desktop/dist/web/` is the complete static frontend (32 MB); the game
  page is `web/play/index.html`, loading `../assets/game-*.js` as a module. Its own
  meta description already advertises browser play from the user's D2/D2R files.
- `preload.cjs` exposes exactly three globals: `d2desktop` (setup), `d2update`,
  `d2app` (~20 methods: save copy/copies, persist, graves, keep-graves, font,
  font-failed, system-locale, full-screen trio, online, online-sign-in(-cancel),
  replays, quit, re-extract, facts, report, beta-pack).
- The web bundle references the bridge 17 times (15 `d2app`, 1 `d2desktop`,
  1 `d2update`) and has its own browser path under `location.protocol !== "app:"`
  (localStorage saves, its own sign-in, Turnstile, cookie/bearer transport). With
  the bridge exposed, behavior is a hybrid of desktop and web branches.
- `main.cjs` is the behavior reference: sync `app:save-copy`/`save-copies`,
  fire-and-forget `app:persist`, token-holding `app:online`, system-browser OAuth
  `app:online-sign-in`, and the replay manager (below).
- Replay manager protocol (`main.cjs`): kit pack `GET /v1/replays/kit/<build>`
  (`d2s-replay-kit/1`, KIT_BYTES_MOST cap), lease acquisition `POST /v1/replays/lease`,
  job run with `{job, publicDir, d2Dir, due}`, verdict `POST /v1/replays/lease/<id>`
  answering `{again}` (seconds), drop `POST /v1/replays/lease/<id>/drop` on
  timeout/stop. The frontend drives it through `d2app.replays({on, free, server,
  build, frameP95})`; a FrameGate throttles by frame time.
- Setup extraction is a main-process utility process:
  `utilityProcess.fork(extract-worker.cjs, [mode, installDir, out, ...names])` with
  `progress`/`at`/`done` messages, driven by `setup:state/pick-folder/prepare/
  extract/cancel/play` and `setup:progress`.
- `extract-worker.cjs` is a read-only CASC/MPQ reader (`openStaticCasc`,
  `walkTvfs`, `decodeBlte`, `parseConfig`) using sync fs (`readFileSync`, `openSync`,
  `readSync` seeking into multi-GB `.data` archives, `writeFileSync`, `mkdirSync`),
  sync `zlib`/`crypto`, and `worker_threads`; audio on macOS is converted with
  `afconvert` (there is a `D2_AUDIO=wav` path for other platforms).
- The renderer fetches its data from `../d2/` (`d2url-*.js`); in Electron the `app:`
  protocol serves it. The browser bundle redirects to `/setup.html` when data is
  missing (7 refs).
- The replay kit (`extracted/desktop/dist/replay-kit/`) runs the whole game headless
  (`tools/replay/worker.mjs`, `modules.json.gz`, `public/`), with Node imports
  `child_process, fs, os, path, readline, timers, url, zlib`.
- Local Diablo installs on the development machine: a D2R CASC install and a
  classic Diablo II MPQ install (paths are machine-local, not committed).

## 6. Approaches (and why the one picked)

1. **Shim the stock client (picked).** Serve the shipped web bundle; implement the
   preload globals in the browser; run the replay kit in a worker; extract in the
   browser. Highest fidelity, no game rewrite. Cost: a shim re-audited per game
   build, and browser limits (sync fs, COOP/COEP) to engineer around.
2. **Kit-first web game.** The replay kit as the engine with a new UI. Replay ==
   engine by construction, deeply moddable, but rebuilds menus, audio, HUD and
   presentation - a different game, out of proportion to the ask.
3. **Remote play.** Stream the Electron app to the browser. No porting, but replays
   cannot run on the client instances and a server must always be on - it works
   against two stated requirements.

## 7. Architecture

### 7.1 Topology, origins and serving

Two deployables in production, one process in development:

- **Static site - Cloudflare Pages.** The game page (`/play/`), assets, setup UI,
  boot/shim modules and the service worker. This is the browser origin (the
  *client origin*); OPFS, the service worker and the gate live here. Keeping the
  bulk here keeps the Linux server's bandwidth to API calls only.
- **Dynamic server - the user's Linux server.** The private server (`d2s/`):
  auth, saves, runs, leaderboard, replay lease/submit, CORS for the client
  origin, account attestation, and the `/ws-signal` WebSocket signaling relay for
  P2P asset sync. It stores and serves no game assets.
- **Development harness** `tools/browser/serve.mjs` (Node 26, zero deps) plays
  every role at once at `http://127.0.0.1:5299`: static files, proxy (optional),
  signaling, replay fixture, shim.

The browser therefore makes real cross-site requests to the private server: it
answers CORS for the client origin, and auth is its own Better Auth flow (cookies
with the right SameSite settings, or the shim's bearer token - the
desktop-equivalent bridge holds one).

Dev-harness routes (the Pages deployment serves the same static paths):

```
GET /                  -> /play/
GET /play/*            -> extracted/desktop/dist/web/play/*  (index.html transformed, 7.2)
GET /setup.html        -> extracted/desktop/dist/setup/*      (setup UI, COOP/COEP, 7.8)
GET /assets/* /download/* /wiki/* -> as in web/
GET /kit/*             -> extracted/desktop/dist/replay-kit/*
GET /d2/*              -> service worker: active OPFS generation (no network fallback)
GET /sw.js /shim/* /boot.js -> tools/browser/shim/*
GET /shim/sync.html    -> P2P send/receive + manual pack import page
ALL /v1/* /auth/*      -> dev proxy to the private server (--api-base, dev only)
WS  /ws-signal         -> dev signaling relay (lib/signaling-dev.mjs)
```

Flags: `--port`, `--web`, `--kit`, `--api-base <url>` (the private server origin the
served JS is rewritten to; the dev proxy/signaling target), `--build`.

Setup routes use `extracted/desktop/dist/setup/`; COOP/COEP are set on
`/setup.html` and `/setup/*` only.

### 7.2 Boot, the gate, and the HTML transform

The shim must finish async init (IndexedDB -> memory mirror, OPFS marker check)
before the game module executes, because `saveCopy`/`saveCopies`/`graves` are
sync-shaped (7.4).

Rule (single, documented, tested): when serving `play/index.html`, replace
`<script type="module" crossorigin src="../assets/game-<hash>.js"></script>` with
`<script type="module" src="/boot.js"></script>` after an inline classic script
setting `window.__d2GameModule = "/assets/game-<hash>.js"`. `boot.js`:

```js
import { initShim } from "/shim/index.js";
const ok = await initShim();          // IDB mirror + data source (local OPFS or account-backed)
if (!ok) location.replace("/setup.html");
else import(window.__d2GameModule);   // the stock bundle, untouched
```

The service worker (`/sw.js`, scope `/`) answers `/d2/*` from the active OPFS
generation only (`d2/active.json` -> `d2/g-<ts>/<path>`), with no network
fallback; a missing active pointer or file answers `404` so the game's own data
check fails closed. A dev-only browser seed page (`/shim/seed.html`) can import a
zip into a new generation for development and tests; `/play/` still goes through
the gate. `boot.js` routes `?sync=<code>` to `/shim/sync.html` before the gate.

### 7.3 The bridge shim

`tools/browser/shim/`, plain ES modules, no build step. Shapes mirror `main.cjs`
handlers (the builder reads the handler for each).

| Global | Method | Browser behavior |
|---|---|---|
| `d2update` | `state` | same shape as `update:state`, always up to date |
| | `setCheck` | no-op |
| | `restart` | `location.reload()` |
| | `onStatus` | registers; never fires |
| `d2app` | `saveCopy` / `saveCopies` | memory mirror -> last copy / both copies, last first |
| | `persist(urgent, text)` | mirror now; IndexedDB write (urgent immediate, else ~250 ms debounce) |
| | `graves` / `keepGraves(text)` | mirror; store and return true |
| | `font` / `fontFailed` | stored font data or null / no-op |
| | `systemLocale` | `navigator.language` |
| | `fullScreen` / `setFullScreen(on)` / `onFullScreen` | Fullscreen API + `fullscreenchange` |
| | `online(base, build, method, path, body)` | `fetch(base + path, {method, credentials: "include", headers: {authorization: token, "x-d2s-build": build, "content-type": "application/json"}, body: body == null ? undefined : JSON.stringify(body)})`; 401 clears the stored token |
| | `onlineSignIn(base, build, provider, lang)` | `location.assign(base + "/auth/" + provider + "/start?to=" + encodeURIComponent(origin + "/shim/signin.html") + "&app=" + await challenge(verifier))`; the return page reads the `#d2s-signin=<code>` fragment, POSTs `/v1/auth/handoff {code, verifier, session: "bearer"}`, stores the bearer token, returns to `/play/` (the d2s web sign-in contract; origin must be in the server's `D2S_WEB_ORIGINS`) |
| | `onlineSignInCancel` | cancel flag; pending redirect abandoned |
| | `replays(state)` | the replay manager (7.5) |
| | `quit` | `window.close()` (may be ignored) |
| | `reextract` | `location.assign("/setup.html")` |
| | `facts` | same keys as `app:facts`, platform "web" |
| | `report(body)` | POST to `/shim/report` (logged locally; nothing leaves the machine) |
| | `betaPack` | absent (not beta) |
| `d2desktop` | `state` | `main.cjs`'s shape: reason, install (null), art, canReturn, platform, version, home |
| | `pickFolder` | `showDirectoryPicker()` else `<input webkitdirectory>`; returns `{ok, dir, kind}` like `checkInstall` |
| | `prepare` / `extract` / `cancel` | the in-browser extraction (7.7), progress via `onProgress` |
| | `play` | `location.assign("/play/")` |
| | `onProgress` | registers the `setup:progress` listener |

The game's `location.protocol` checks still see `https:`, so the running code is a
hybrid of desktop and web branches; M1 traces which branch each consumer takes and
the shim matches it (the bridge makes the desktop-style transport win where both
exist).

### 7.4 Storage

IndexedDB database `d2s-web`: `saves` (mode -> text), `saveCopies`, `graves`, `font`,
`session`, `settings`, `kitCache` metadata. The shim loads these into an in-memory
mirror during `initShim()` so sync-shaped calls answer synchronously. `persist`
updates the mirror first, then IndexedDB (coalesced unless urgent). OPFS holds
extracted game data and cached replay kits.

### 7.5 Client-side replays (verify other people's replays)

`tools/browser/shim/replay.worker.js` (module worker), managed by
`tools/browser/shim/replay-manager.js`, a browser port of `main.cjs`'s
`startReplays`:

1. The frontend sends `d2app.replays({on, free, server, build, frameP95})`. While
   `on && free` and the server is known, ask for work with a FrameGate-style
   throttle based on `frameP95`.
2. Kit: `GET /v1/replays/kit/<build>` (`d2s-replay-kit/1` pack) cached in OPFS by
   build; unpacked to the worker's virtual FS.
3. Lease: `POST /v1/replays/lease` -> `{lease, job, due}`.
4. Run: the worker loads the kit's `tools/replay/worker.mjs` with the job
   `{job, publicDir, d2Dir, due}` and posts `{verdict}` back (or is dropped at
   `due`).
5. Submit: `POST /v1/replays/lease/<id>` `{verdict}`; the answer's `again` (seconds)
   sets the next ask time. Drop: `POST /v1/replays/lease/<id>/drop` on stop/timeout.
   Errors back off like `main.cjs`.

Browser kit execution:
- `worker.mjs` is loaded after a serve-time rewrite of its `node:` import
  specifiers to the browser shims (a pure string transform, no bundler).
- Virtual FS: `modules.json.gz`, the kit `public/` tree and the `d2/` files a job
  reads are fetched asynchronously first (from the device's data source - local
  OPFS or account-backed, 7.6), held in memory, then served synchronously to the
  kit's sync reads.
- Shims: `zlib` -> in-repo sync inflate (CASC/BLTE-style zlib), `path` -> small
  POSIX implementation, `url` -> URL, `timers` -> globals, `os` ->
  `navigator.hardwareConcurrency`, `worker_threads` -> Web Worker wrapping or
  single-threaded mode, `child_process`/`readline` -> stubs that throw if reached
  (a test asserts the replay path never reaches them).
- Verification (G4): no parity harness. The worker is exercised against real
  leased replays from other players; the server's acceptance of the submitted
  verdict is the correctness check. When debugging a mismatch, the Node
  `worker.mjs` on the same envelope is the oracle by hand, not a committed corpus.
- Playback rendering is out of scope: this delivers replay execution on clients.

### 7.6 Game data root: OPFS generations

One namespace, `/d2/`, answered by the service worker from the **active OPFS
generation** with no network pass-through:

- **Layout.** `d2/active.json` = `{build, manifestHash, gen, at}` is the active
  pointer, written last (activation). Data lives at `d2/g-<ts>/<path>`. On
  activation, older `g-*` generations are deleted; a failed extraction/import
  leaves the old pointer active.
- **Data JSONs are part of the generation.** The service worker no longer
  splits `.json` from assets: every `/d2/*` request reads `active.json`, then
  `d2/<gen>/<d2OpfsPath>` and serves it with a content type, or `404`.
- **Gate.** No active pointer with a `manifestHash` means boot sends the browser
  to `/setup.html` (or to sync for `?sync=`). Extraction, pack import and seed
  all write a new generation and call `activate()` last.
- **Cross-device.** There is no server copy. A device without assets receives a
  `d2s-asset-pack/1` zip either over WebRTC P2P (signaled through the private
  server's `/ws-signal`) or through the manual download/import fallback; both
  write a new generation and activate it. A dev-only seed page can import a
  directory zip into a generation.

`find_data_dir()` precedence in `tools/d2s_items.py` stays untouched for the bot.

### 7.7 In-browser extraction (the risky milestone)

Run the shipped `extract-worker.cjs` unmodified inside a Web Worker:

- **Input FS (sync over async handles).** `FileSystemDirectoryHandle` reads are
  async; the extractor's `readFileSync`/`openSync`/`readSync` are sync and seek into
  multi-GB `.data` archives (preloading them is impossible). A broker thread does
  the async reads while the extractor worker blocks on `Atomics.wait` over a
  `SharedArrayBuffer` request/response protocol. `<input webkitdirectory>` File
  objects are the fallback (also async slice reads). Requires cross-origin
  isolation on `/setup.html` (COOP/COEP: `credentialless` if a third-party script
  must load, else `require-corp`).
- **Output FS.** `writeFileSync`/`mkdirSync` -> OPFS `FileSystemSyncAccessHandle`
  (synchronous inside a worker), written into a new `d2/g-<ts>/` generation; the
  caller calls `activate()` on `done`. Safari pre-26 writes OPFS only via
  `createSyncAccessHandle` in a dedicated worker (the import/extract worker is one).
- **Audio.** AAC-LC `.m4a` via WebCodecs `AudioEncoder` (`codec: "mp4a.40.2"`,
  music 72 kbps, sfx 64 kbps/channel) muxed with the vendored MIT `mp4-muxer`
  (faststart); `audio.json` gets `.m4a` paths. Probe with a real short encode
  first; if unsupported fall back to PCM `.wav` with the size warning (~2.1 GB
  vs ~1 GB) and a "no music" (`includeMusic: false`) toggle. No `afconvert` or
  `ffmpeg` anywhere.
- **Other shims.** `zlib` -> sync inflate/deflate, `crypto` -> sync md5/sha in JS,
  `worker_threads` -> Web Workers or forced single-threaded mode,
  `os.availableParallelism` -> `navigator.hardwareConcurrency`, `path`/`url` as in
  7.5. No system converter exists in a browser; `afconvert`/`ffmpeg` are never used
  on any OS, including macOS.
- **Messages.** The worker's `progress`/`at`/`done` IPC messages are forwarded to
  the setup page as `setup:progress`; on `done` the generation is activated.
- **Exclusivity.** No Node-side extraction exists. The product path and its e2e
  checks are browser-only; pure modules (manifest, broker protocol) are unit-tested
  in Node.

### 7.8 Setup UI

`extracted/desktop/dist/setup/` is served at `/setup.html` (with its assets) and
driven by the full `d2desktop` shim (7.3): state shape from `main.cjs`'s
`setup:state`, folder pick, prepare/extract with progress, cancel, play. The gate
redirects here whenever the browser has no active OPFS generation. After a
successful local extraction the shim records the account attestation (best
effort; no-op signed out), then offers the sync/export flow (`/shim/sync.html`)
and an add-to-home-screen step for phones. Phones normally receive the pack
instead of extracting (P2P `?sync=<code>` or manual `.zip` import).

### 7.9 Online target, the base rewrite and the fork build

Online means the private server (`d2s/`), not the stock API - the user's call
(2026-12-24): no forwarder, no impersonation. As a fork, the server's protocol,
auth flow and build ids are ours; they need not match the stock server's.

- **Base rewrite.** The frontend's compiled API constant
  (`https://api.d2survivors.lol`, in the served JS) is rewritten at serve time to
  `--api-base` (the private server origin). One documented string replacement on
  the served copy; the Pages deployment ships the already-rewritten files.
- **No machine changes.** No `/etc/hosts`, no local CA, no forwarder. The private
  server is addressed directly over HTTPS and answers CORS for the client origin.
- **Sign-in** is the private server's web flow (already in `d2s/src/auth/oauth.mjs`):
  `GET /auth/{provider}/start?to=<allowlisted client page>&app=<challenge>` redirects
  back to that page with `#d2s-signin=<code>` (or `#d2s-signin-error=`), and the
  client exchanges code + PKCE verifier at `POST /v1/auth/handoff` for a bearer
  token. The client origin must be listed in the server's `D2S_WEB_ORIGINS`.
- **Replay leasing** needs the private server to implement the lease/kit/verdict
  endpoints; today `/v1/replays/*` is a quiet no-op there. That extension is a
  companion task to the private-server plan and a dependency of G4's e2e check.
- **Fork build identity (online only).** The fork stamps its own build id into the
  served bundle (`window.__d2Build`, injected at serve time) and the private server
  accepts that id in `x-d2s-build`. Matching is required only for online actions
  (sign-in, saves, runs, leaderboards, replay leases): the client sends its build,
  a mismatch means the server refuses (`426`-style) and the client disables online
  and prompts a reload via `d2update`. Offline play ignores builds entirely - the
  player runs whatever data they have. The replay kit fetched for a job is the one
  the server names for the job's build; the data JSONs come from the device's
  active OPFS generation.

### 7.10 Touch optimization (phones + tablets)

The game bundle is never edited. `boot.js` detects `(pointer: coarse)` (or a
`?touch=1` override) and injects `shim/touch.css` + `shim/touch.js` on `/play/`;
the setup page gets the same stylesheet.

- **Viewport and gestures.** `width=device-width, viewport-fit=cover`; no user
  scaling during play; `touch-action: none` on the canvas; suppress pull-to-refresh,
  overscroll bouncing, double-tap zoom, long-press context menu and text selection.
- **Safe areas and layout.** `env(safe-area-inset-*)` padding on the HUD and
  overlays; the 800x600 virtual stage is scaled to fit the shorter viewport
  dimension; a portrait-mode "rotate to landscape" hint overlay (gameplay is
  landscape-first).
- **Touch targets.** The stock `touch-only` controls stay; the injected layer
  enlarges hit areas, spaces overlay buttons for thumbs and hides desktop-only
  hints (keyboard shortcut labels).
- **Setup page.** Touch pass over the stock setup UI (big buttons, scroll into view
  for inputs).
- **Extraction on touch devices.** Android/Chromium can pick a folder via
  `<input webkitdirectory>`; iOS has neither a directory picker nor
  `webkitdirectory`. Phones normally do not extract: they receive the asset pack
  by P2P (`?sync=<code>`) or by importing a `.zip` pack (7.11). Phone fit checks
  `navigator.storage.estimate()` against the announced total bytes, catches
  `QuotaExceededError`, and shows an add-to-home-screen step after `pack-done`.
- **Replay verification on battery.** One lease at a time on slower hardware; honor
  the game's `free` signal and the Battery API where available.

### 7.11 P2P asset sync, the pack format, and attestation

The extracted data is large (~985 MB over 17,395 files on a real install) and it
is the same game data for everyone. **No game files are stored on any server.**

- **Proof first (legal, not technical).** After a successful *local extraction*
  the client calls `POST /v1/files/attest {manifestHash, build, installKind, at}`
  (best effort, bearer token from the online session; no-op when signed out). The
  server records only that flag on the account and exposes it in `/v1/me`'s
  `account.files`. It is not called after P2P receive or zip import.
- **Pack format `d2s-asset-pack/1`.** Root `manifest.json`
  (`{format, build, totalBytes, files:[{path, size, sha256}]}`, sorted) plus
  files at their `/d2/`-relative paths. Deterministic (sorted entries, mtime 0);
  fflate streaming (`Zip`/`Unzip`); level 0 for binaries (`.bin` is zlib, `.png`
  already compressed), level 6 for `.json`. One codec serves P2P and manual
  download/import. Import rejects traversal (`..`, leading `/`, `\`, NUL),
  duplicates, missing/extra entries, and size or SHA-256 mismatch; a failed
  import leaves the old generation active.
- **P2P transport.** Signaling is the only new server duty: a `ws` WebSocket
  server on the private server at `/ws-signal` (`noServer`, `maxPayload 16 KB`):
  `Map<roomId, {sender, receiver?, expiresAt}>`, 6-char codes from
  `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, 120 s TTL, 30 s `unref()` sweep, cleanup on
  close, messages `CREATE_ROOM`/`ROOM_CREATED`/`JOIN_ROOM`/`PEER_JOINED`/`SIGNAL`/
  `ERROR`, 20 conn/min/IP, Origin allowlist (`D2S_WEB_ORIGINS` + localhost).
  WebRTC uses STUN `stun:stun.l.google.com:19302` and
  `stun:stun.cloudflare.com:3478`; no TURN. DataChannel ordered, chunks =
  `min(pc.sctp.maxMessageSize, 65536)`, pause above 1 MB buffered, resume at
  256 KB; `META{totalBytes, version, manifestHash, offset, range?}` text ->
  binary chunks -> `EOF`; close WS when `connectionState === "connected"`; 8 s
  no-peer/connect timeout falls back to manual import. Optional parallel
  `RTCPeerConnection`s tagged `{pc: n}` (default 1; 2-4 only if a 5 s benchmark
  is under 3 MB/s); resume from the last verified boundary; warn when the
  selected candidate pair is not host.
- **Sync page `/shim/sync.html`.** Desktop send mode: create room, show QR of
  `${origin}/?sync=<roomId>` plus the 6-char code, live state, and **Download
  .zip Pack**. Mobile receive mode: `?sync=XXXXXX` joins and receives
  automatically, checks `navigator.storage.estimate()` against
  `META.totalBytes` (catches `QuotaExceededError`), shows progress, an
  add-to-home-screen step if not standalone, then `/play/`. Always available and
  on any P2P failure: **Import .zip File** via the same worker import path, and
  manual 6-char code entry.
- **Server work.** The signaling host is a companion addition to the
  private-server plan; the old archive/upload/serve-file endpoints are removed.

## 8. Decisions I made (check these while reading)

- Node for the server and tooling (one language with shim, kit, extractor).
- The API base is rewritten at serve time - the one JS transform besides the boot
  wrapper - because online now targets the private server.
- The setup page alone is cross-origin isolated; the game page never is.
- Hosting split: Cloudflare Pages is the client origin for all static files; the
  Linux server runs only dynamic JS (the private server). No impersonation.
- No replay parity harness: server acceptance of verdicts on other people's real
  replays is the correctness check (the Node worker stays the manual oracle when
  debugging).
- `/d2/` is one namespace served from the active OPFS generation only (no network
  fallback); data JSONs and assets live together in a generation.
- Extraction reuses `extract-worker.cjs`; no CASC/MPQ reimplementation.
- No game files on any server: only the account attestation flag is recorded; P2P
  asset sync relays small signaling JSON through the private server's `/ws-signal`.
- Cross-device transfer uses the `d2s-asset-pack/1` zip codec for both P2P and
  manual download/import; failed imports leave the old generation active.
- Touch optimization is injected CSS/JS from the shim, never a game-bundle edit;
  phones and tablets share one landscape-first layout, plus an add-to-home-screen
  step and Safari's worker-only OPFS write path.
- Browser audio: AAC-LC `.m4a` via WebCodecs + vendored `mp4-muxer`; fallback PCM
  `.wav` with a size warning and "no music" toggle; no part of the port uses
  `afconvert`/`ffmpeg`.
- The served client is the de-minified `work/deminified/web` tree; build-web
  patches it with anchored transforms and Pages deploys the result. Never the
  shipped minified bundle, never committed game files.
- Everything runs in the browser; Node is only the static origin, the proxy, the
  signaling/replay dev harness and the unit-test runner.

## 9. Left to the builder

- Exact payload shapes of `update:state`, `app:facts` and `app:online`
  responses (read `main.cjs` handlers).
- Which branch each bridge consumer takes under `https:` with `d2app` exposed
  (hybrid desktop/web behavior) - trace in M1.
- The exact lease acquisition request body for `POST /v1/replays/lease`.
- Which kit `public/` files and `d2/` files a replay job reads (instrument the Node
  worker once).
- Import-map vs serve-time rewrite for the kit worker's `node:` specifiers
  (spike in M2).
- Preload-vs-Atomics-broker details for the extraction input FS (spike in M4).
- Browser matrix details (what degrades on Safari/Firefox).

## 10. Test strategy

- `node --test tools/browser/test/`: pack round-trip/traversal/hash-mismatch/generation
  activation, service worker generation paths, signaling core, sync state machine,
  audio wrapper (stubbed encoder + WAV fallback), transforms/build-web, proxy, setup
  routes, attestation, bridges, replay, extractor seam.
- Real-device spike (not a task gate): desktop Chrome -> iPhone Safari 100 MB
  WebRTC benchmark (64 KB frames, 1 vs 2 connections), synthetic 1 GB OPFS
  write/quota check, AAC `.m4a` `<audio>` playback.
- Browser smoke (agent-browser against the dev server): boot reaches the main menu
  from a seeded generation; the gate redirects to setup when OPFS is empty; save
  survives reload; replay fixture; touch class; sync page in two contexts; manual
  zip import.
- Replay e2e: real leased replays run in the browser worker and the server accepts
  the verdicts (skipped without an online session).
- Extraction: browser e2e from a picked install when present (skipped otherwise);
  manifest schema and the sync-FS broker protocol unit-tested in Node against a
  fake handle.
- The bot suite is untouched, but run it if any shared file moves.

## 11. Milestones

- **M0 - Boot spike.** serve.mjs + minimal shim + transform; `web/play/` reaches the
  main menu in Chromium (data seeded into OPFS through the browser seed page).
  Proves the port.
- **M1 - Full bridge, offline.** All `d2app` methods, IndexedDB saves, fullscreen,
  locale, font, graves; run starts, saves, reloads; hybrid-branch trace.
- **M2 - Replay verification worker.** Kit in a browser worker, import strategy
  spike, VFS preload; then lease/submit/drop/again wired to `d2app.replays`,
  verified by the server accepting verdicts on real replays from other players.
- **M3 - Online via the private server and split hosting.** Pages static deploy,
  private server on Linux, base rewrite, sign-in, online play; replay lease
  endpoints added to the private server.
- **M4 - In-browser extraction + gate.** Sync-FS broker, OPFS output, setup UI with
  the full `d2desktop` shim, the boot gate; extraction from the local D2R install
  verified end to end. OPFS generations and pack export/import ride along.
- **M5 - Touch optimization.** Injected touch layer on play + setup, phone/tablet
  smoke tests, P2P pack receive + manual zip import on devices without a picker.
- **M6 - Packaging and docs.** Pages deploy config, Linux service docs, one-command
  dev serve, README (incl. the private-server and Pages deploy steps), brain note,
  tests green.
