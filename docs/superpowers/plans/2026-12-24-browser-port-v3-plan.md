# D2 Survivors browser port - final swarm plan (v3)

Date: 2026-12-24. Supersedes the v1 design/plan where they differ (the repo docs) and
folds in the v2 delta (`browser-port-v2-asset-sync.md`): **no game files on any
server**, client-to-client **P2P asset sync**, **AAC-LC audio**, **OPFS generations**,
**de-minified client source**. Written for swarm execution.

## Repos

| Repo | Role | State |
|---|---|---|
| `~/games/d2-survivors-web` | The fork's browser port (origin `github.com/smurfiez/d2-survivors-web`, branch `main`). | **Waves 1-2 of the v1 plan implemented**: `9c35a13`, `4867df8`; 86 tests pass (`node --test tools/browser/test/`). Deminifier + headless smoke exist. Docs are v1. |
| `~/games/d2-private-server` | The private server (deployed `https://d2s-api.smurfiez.com`, see its `AGENTS.md`). | CORS, fork build `20261222.1-fork.1`, real replay leases, account attestation + **on-disk game archive (to be removed)**. Branch `feat/replay-verdict-quorum`. |
| `~/games/d2` | Original D2 Survivors workspace. | Reference only - never edit. |

### What exists in `d2-survivors-web` (v1 semantics, from `9c35a13` + `4867df8`)

`tools/browser/`: `lib/routes.mjs`, `lib/transform.mjs` (`transformPlayHtml`,
`rewriteApiBase`, `injectBuild`), `lib/zip.mjs`, `lib/import-rewrite.mjs`,
`serve.mjs`, `smoke.mjs`, `shim/{boot.js,opfs.js,sw.js,seed.*,storage.js,idb.js,kit-vfs.js,replay.worker.js,replay-manager.js,files.js,bridge-app.js,touch.*,vendor/fflate.js,node/*,extract/*}`,
`test/*` (16 files, 86 tests), `package.json` (fflate).
`tools/deminify/`: `deminify.mjs`, `rename.mjs`, `verify.mjs` → `work/deminified/web`
(gitignored, present locally; `serve.mjs` serves it by default, falling back to
`extracted/desktop/dist/web`).

**Rework markers** below: R1/R2/R3/R4 replace v1 `opfs.js`/`sw.js`/`files.js`/
`opfs-writer.js`/`extractor.worker.js` behaviour (v1 served `*.json` from network,
stored the pack via server archive, no generations, WAV audio).

## Global constraints

- **Browser-only runtime.** No Electron/Node for game logic. Node = dev harness,
  private server, unit tests. Signaling is the only new server duty and relays only
  small JSON.
- **No game files on any server.** Remove the private server's archive storage and
  per-file serving. Only an account attestation flag `{manifestHash, build, installKind, at}`
  is recorded (the "extracted once" legal record). Assets live in device OPFS only.
- **De-minified client source.** `work/deminified/web` (built by `tools/deminify` from
  the player's extract; gitignored) is the fork's client that is served, patched and
  deployed - never the shipped minified bundle. Never commit game files.
- **OPFS generations.** `d2/active.json` = `{build, manifestHash, gen, at}` (written
  last = activation); data in `d2/g-<ts>/<path>`; the service worker answers `/d2/*`
  from the active gen only (no network fallback); extraction, import and seed write a
  new gen and activate the pointer last; failed runs leave the old gen active.
- **Pack format `d2s-asset-pack/1`.** `manifest.json` at root +
  `{format, build, totalBytes, files:[{path,size,sha256}]}` sorted; files at their
  `/d2/`-relative paths; deterministic (sorted, mtime 0); fflate streaming (`Zip`/
  `Unzip`), level 0 for binaries (`.bin` is already zlib, `.png` incompressible),
  level 6 for `.json`; one codec for P2P and manual download/import; import rejects
  traversal (`..`, leading `/`, `\`, NUL), duplicates, missing/extra entries, size
  or SHA-256 mismatch.
- **Audio: AAC-LC `.m4a`** via WebCodecs `AudioEncoder` (`codec:"mp4a.40.2"`, music
  72 kbps, sfx 64 kbps/ch) + vendored MIT `mp4-muxer`; probe with a real short encode
  first; if unsupported fall back to PCM `.wav` with the size warning (~2.1 GB vs
  ~1 GB; "no music" toggle). No `afconvert`/`ffmpeg`. `audio.json` gets `.m4a` paths.
- **P2P asset sync.** `ws` signaling on the private server at `/ws-signal`
  (`WebSocketServer({noServer:true, maxPayload:16*1024})`): `Map<roomId, {sender,
  receiver?, expiresAt}>`, 6-char codes (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`), TTL
  120 s, 30 s `unref()` sweep, cleanup on close, `CREATE_ROOM`/`ROOM_CREATED`/
  `JOIN_ROOM`/`PEER_JOINED`/`SIGNAL`/`ERROR`, max 20 conn/min/IP, Origin allowlist
  (`D2S_WEB_ORIGINS` + localhost). No TURN; STUN `stun:stun.l.google.com:19302`,
  `stun:stun.cloudflare.com:3478`. DataChannel: ordered, chunks =
  `min(pc.sctp.maxMessageSize, 65536)`, pause > 1 MB buffered, resume at 256 KB
  (`bufferedAmountLowThreshold`), `META{totalBytes, version, manifestHash, offset,
  range?}` text → binary → `EOF`, close WS when `connectionState==="connected"`,
  8 s no-peer/connect timeout → manual fallback, optional parallel `RTCPeerConnection`s
  tagged `{pc:n}` (default 1; 2-4 only if a 5 s benchmark < 3 MB/s), resume from last
  verified boundary, warn when selected candidate pair is not host (internet path).
- **Touch** injected via `shim/touch.*` only (already exists). **COOP/COEP only on
  `/setup.html`**. **Fork build** `window.__d2Build`; online build-match only.
- **Version matching is online-only** (offline runs whatever data exists).
- **Phone fit**: check `navigator.storage.estimate()` vs `META.totalBytes` (catch
  `QuotaExceededError`); add-to-home-screen step after `pack-done`; Safari pre-26 writes
  OPFS only via `createSyncAccessHandle` in a dedicated worker (the import worker does);
  no directory rename (pointer activation).
- **Repo rules**: no CI/lint; `node --test tools/browser/test/` (browser repo),
  `node --test test/` (server repo); no TDD (implement then write tests); commit
  prefixes `feat(browser):` / `fix(browser):` / `feat(server):` / `docs:`; stage only
  task paths; never override models; follow each repo's `AGENTS.md`.

## Swarm execution rules

- Orchestrator uses `superpowers:subagent-driven-development` with **disjoint waves**:
  a task runs only when its `Depends on` is complete; tasks in the same wave have
  disjoint write scopes; a shared file has exactly one owner per wave.
- One fresh implementer subagent per task, one fresh reviewer per task (spec + quality);
  fix loop before the next wave; ledger at `.superpowers/ledger-browser-port.md`
  (`Task <id>: complete (commit <sha>, review clean)`).
- Each dispatch gives the subagent: its task section from this file (or the v1 plan
  section for tasks marked "as v1"), the Global constraints, exact paths, its write
  scope. Subagents must not edit outside their listed files and must not spawn
  subagents.
- Each task ends with its tests passing and a path-scoped commit.
- Deltas for v1-task texts are listed in the "Deltas to v1 tasks" section below; use
  the v1 text (in `~/games/d2-survivors-web/docs/superpowers/plans/2026-12-24-browser-port.md`)
  unless a delta overrides it.
- Step 0 (before any task): branch + copy this plan into the repo docs and update the
  spec to v3 (see the start prompt).

## Task index - browser repo (`~/games/d2-survivors-web`)

| Wave | ID | Title | Depends on | Write scope |
|---|---|---|---|---|
| 1 | R1 | OPFS generations + SW + seed (rework T3) | existing (fflate in T10) | `shim/opfs.js`, `shim/sw.js`, `shim/seed.html`, `shim/seed.js`, `lib/zip.mjs` (delete), `test/opfs-paths.test.mjs`, `test/zip.test.mjs` (delete) |
| 1 | R2 | OPFS writer -> generation (rework T17) | existing | `shim/extract/opfs-writer.js`, `test/opfs-writer.test.mjs` |
| 1 | N1 | AAC-LC audio module | existing (fflate) | `shim/audio-aac.js`, `shim/vendor/mp4-muxer.js`, `test/audio-aac.test.mjs` |
| 1 | N2 | Signaling core + dev module | existing | `lib/signaling-core.mjs`, `lib/signaling-dev.mjs`, `tools/browser/package.json` (+`ws`), `test/signaling-core.test.mjs` |
| 1 | T7 | `d2update` + `d2desktop` bridges (as v1) | existing T5 | `shim/bridge-update.js`, `shim/bridge-desktop.js`, `test/bridge-desktop.test.mjs` |
| 1 | T13 | Replay fixture endpoints (as v1) | existing T1 | `lib/replay-fixture.mjs`, `test/replay-fixture.test.mjs` |
| 1 | T14 | Dev proxy + transform test delta (as v1) | existing T2 | `lib/proxy.mjs`, `test/proxy.test.mjs`, `test/transform.test.mjs` |
| 1 | T15 | Online sign-in/session (as v1, d2s contract) | existing T5 | `shim/online.js`, `shim/signin.html`, `test/online.test.mjs` |
| 1 | D1 | De-minified bundle trace (read-only discovery) | none | `docs/notes/browser-bundle-trace.md` |
| 2 | R3 | Asset-pack codec (rework T21) | R1, existing fflate | `shim/asset-pack.mjs` (replaces `shim/files.js`), `test/asset-pack.test.mjs`, `test/files.test.mjs` (remove) |
| 2 | R4 | Extractor audio hook + generation output (rework T18) | N1, R2, existing T18 | `shim/extract/extractor.worker.js`, `test/extractor-audio.test.mjs` |
| 2 | T4 | Boot wrapper/gate + `initShim` skeleton (delta) | R1, existing T2 | `shim/boot.js`, `shim/index.js`, `test/gate.test.mjs` |
| 3 | N3 | Asset-pack worker | R3 | `shim/asset-pack.worker.js`, `test/asset-pack-worker.test.mjs` |
| 3 | T19 | Setup routes/headers/deps (as v1) | T4, T7, R4 | `lib/setup-routes.mjs`, `shim/extract/setup-deps.js`, `test/setup-routes.test.mjs` |
| 4 | N4 | WebRTC asset sync + signaling client | N2, N3, R3 | `shim/asset-sync.js`, `test/asset-sync.test.mjs` |
| 4 | T8 | Final integration wiring + smoke (delta) | T4, T7, T13, T14, T15, T19, N2, R4, existing T6/T12/T20 | `shim/index.js`, `serve.mjs`, `test/init-shim.test.mjs` |
| 4 | T27 | Attestation call after extraction | T15, T19 | `shim/attest.js`, `shim/extract/setup-deps.js` (modify), `test/attest.test.mjs` |
| 5 | T26 | Sync page + boot `?sync=` routing | T4, N3, N4, R3 | `shim/sync.html`, `shim/sync.js`, `shim/boot.js` (modify), `shim/vendor/qrcode.js`, `test/sync.test.mjs` |
| 6 | T22 | Build-web (deminified -> build + patches) + Pages deploy + docs (delta) | all above | `lib/build-web.mjs`, `deploy/**`, `README.md`, `test/build-web.test.mjs` |

## Task index - companion server repo (`~/games/d2-private-server`)

Run in parallel with browser waves (own repo, own branch).

| Wave | ID | Title | Depends on | Write scope |
|---|---|---|---|---|
| P | P1 | Remove on-disk game archive, keep attestation | none | `src/api/files.mjs`, `src/config.mjs`, `test/files.test.mjs`, docs |
| P | P2 | Signaling host `/ws-signal` | none | `package.json` (`ws`), `src/signaling-core.mjs`, `src/signaling.mjs`, `src/index.mjs`, `test/signaling.test.mjs` |

P1 and P2 are disjoint (run together). After P1 is deployed, delete
`/srv/d2/d2s/data/files` on the box per the repo's `AGENTS.md`.

---

## Full task texts (new + reworked tasks)

### R1: OPFS generations + service worker + seed page

**Files:** `shim/opfs.js`, `shim/sw.js`, `shim/seed.html`, `shim/seed.js`; delete
`lib/zip.mjs`, `test/zip.test.mjs`; rewrite `test/opfs-paths.test.mjs`.

**Interfaces - produces:** `MANIFEST_PATH = "d2/active.json"`; `d2OpfsPath(urlPath)`
(`/d2/items.json` -> `items.json`, reject `..`); `readActive(root)` ->
`{build, manifestHash, gen, at} | null`; `newGeneration(root, {build, manifestHash})`
-> `gen` name (`g-<ts>`) + `genPath(gen)`; `activate(root, {gen, build, manifestHash})`
(writes `active.json` LAST, then deletes other `g-*`); `readManifest(root)` = active
pointer; `contentTypeFor(path)`.
**`sw.js`:** install/activate claim; `fetch` for same-origin `/d2/*`: read
`active.json`; if none `404`; else read `d2/<gen>/<d2OpfsPath>` and respond with
content type; miss -> `404`. No network pass-through, no `isDataJson`.
**`seed.html/.js`:** `<input type=file accept=.zip>` -> unpack with
`/shim/vendor/fflate.js`, write `g-<ts>/`, `activate(...)`; status text. Dev only.
**Tests:** `node --test` pure helpers (`d2OpfsPath`, `contentTypeFor`, pointer path
validation); `test/opfs-paths.test.mjs` updated.

### R2: OPFS extraction writer -> generation

**Files:** `shim/extract/opfs-writer.js`, `test/opfs-writer.test.mjs`.
**Interfaces:** `createOpfsWriter(root, gen)` writes to `d2/<gen>/<path>`; caller
writes `active.json` via `activate()` after the extractor's `done`. `mkdir`, `writeFile`,
`exists`, `readdir` as today.
**Tests:** nested write/truncate; failed run leaves previous `active.json` unchanged.

### N1: AAC-LC audio module

**Files:** `shim/audio-aac.js`, `shim/vendor/mp4-muxer.js` (MIT build, license header
intact), `test/audio-aac.test.mjs`.
**Interfaces:**
- `probeAacEncoder(): Promise<boolean>` - `AudioEncoder.isConfigSupported({
  codec:"mp4a.40.2", sampleRate:44100, numberOfChannels:1, bitrate:64000})` AND a real
  1-second silent encode that completes with output.
- `encodeAacM4a({ samples, sampleRate, channels, bitrate }): Promise<Uint8Array>` -
  PCM -> `AudioEncoder` (`mp4a.40.2`, `bitrate` = 72000 music / 64000*channels sfx) ->
  `mp4-muxer` (`Mp4OutputFormat`-style audio-only m4a, faststart) -> bytes. Returns
  null if unsupported.
- `encodeWavFallback(pcm)`: the existing PCM WAV path (unchanged).
- Constants `MUSIC_BITRATE = 72000`, `SOUND_BITRATE_PER_CHANNEL = 64000`.
**Tests (Node):** bitrate constants, WAV header fallback, muxer wrapper against a
stubbed encoder (box layout `ftyp`/`moov`), `probeAacEncoder` returns false when
`AudioEncoder` is undefined. Browser check (Chrome): encode a short real clip; plays in
`<audio>` in Chrome and iOS Safari.

### R3: Asset-pack codec (`shim/asset-pack.mjs`)

**Files:** `shim/asset-pack.mjs` (replaces `shim/files.js`), `test/asset-pack.test.mjs`.
**Interfaces:**
- `validateEntryPath(path): boolean` - false for `..` segment, leading `/`, `\`, NUL,
  duplicate, non-string.
- `manifestHash(manifest): Promise<string>` - sha256 over sorted
  `path\0size\0sha256\n` lines.
- `buildManifest(files: Map<string, Uint8Array>, {build}): Promise<{manifest, manifestHash}>`.
- `classifyCompression(path)`: `6` for `.json`, `0` otherwise.
- `exportPack(root, onChunk): Promise<{manifestHash, totalBytes}>` - reads active gen
  (`readActive` + `d2/<gen>/*`), streams `fflate.Zip` chunks (sorted entries, mtime 0,
  per-file level, plus root `manifest.json` on a STORE? no: level 6).
- `importPack(stream: ReadableStream<Uint8Array>, root, onProgress): Promise<{manifestHash}>`
  - `fflate.Unzip` streaming; reject invalid paths; verify `size` + `crypto.subtle.digest("SHA-256")`
  per file against `manifest.json` (arrived first; otherwise buffer-bounded fail);
  write into `g-<ts>/`; after all verified `activate(root, {gen, build, manifestHash})`;
  progress `{bytes, total}`; any failure -> error, old gen intact.
**Tests:** round-trip via fake OPFS; traversal rejected; hash mismatch rejected;
tampered stream leaves old gen active; compression levels per path; deterministic
bytes (same tree -> same manifestHash).

### R4: Extractor worker audio hook + generation output

**Files:** `shim/extract/extractor.worker.js`, `test/extractor-audio.test.mjs`.
**Interfaces:** consumes `N1.encodeAacM4a/probeAacEncoder`, `R2` writer, existing
`extract-worker.cjs` `writeAudio` seam and `audio.json` writer.
- Before extraction: `const aac = await probeAacEncoder()`.
- In the CJS require map / audio seam: replace the `afconvert`/`ffmpeg` spawn with
  `encodeAacM4a`; write `<base>.m4a`, return `"m4a"` so `audio.json` paths are `.m4a`
  (identical names/bitrates to the macOS extract). If `aac` is false use existing
  `encodeWav` -> `.wav` and report the ~2.1 GB warning; expose `includeMusic` option
  (defaults true; when false skip music files and `audio.json` music entries).
- Output goes to the generation dir; `setup-deps`/caller calls `activate()` on `done`.
**Tests:** seam pure helpers (extension -> audio.json entry), AAC path returns m4a
names; headless fake encoder; `audio.json` entry shape matches the desktop extract.

### N2: Signaling core + dev module

**Files:** `lib/signaling-core.mjs`, `lib/signaling-dev.mjs`, `tools/browser/package.json`
(add `ws`), `test/signaling-core.test.mjs`.
**Interfaces:**
- `createRooms({ now, ttlMs = 120000, sweepMs = 30000 })` ->
  `{ create(sender), join(roomId, receiver), relay(from, msg), leave(socket), sweep(), get(roomId) }`;
  code alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, 6 chars, collision-safe;
  `expiresAt = now() + ttlMs`; per-IP sliding window `allow(ip)` (20/min, direct
  `remoteAddress`); message validation: JSON object, `type` in the protocol (§Global),
  `SIGNAL.payload` object, raw size <= 16 * 1024.
- `lib/signaling-dev.mjs` (dev only): `attachSignaling(server)` creates
  `new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 })` from `ws`, listens
  on `upgrade` for pathname `/ws-signal`, checks Origin (same host or configured), wires
  sockets to `createRooms`, 30 s `unref()` sweep. serve.mjs wiring is done in T8.
**Tests:** create/join/relay only between the pair; expiry + sweep closes; close removes
room; oversize -> close 1009; unknown/expired room -> ERROR; third peer -> room_full;
rate limit; `attachSignaling` smoke on a Node http server (two `ws` clients).

### T4 (delta): Boot wrapper/gate + initShim skeleton

**As v1 Task 4, with:**
- `shouldGate(active)` = `!active || !active.manifestHash`.
- `initShim(options)` reads `readActive(root)`; gated -> false.
- `boot.js` (final, after T26: `?sync=` routing): at T4 time it also routes
  `new URLSearchParams(location.search).has("sync")` to
  `/shim/sync.html?sync=<code>` before gating (one line; T26 extends sync page).
- Browser check seeds via `/shim/seed.html` (zip upload) then reloads `/play/`.

### N3: Asset-pack worker

**Files:** `shim/asset-pack.worker.js`, `test/asset-pack-worker.test.mjs`.
**Interfaces:** module worker protocol -
in `{type:"export-start"}` | `{type:"import-begin", totalBytes}` |
`{type:"import-chunk", data}` (ArrayBuffer, transferable) | `{type:"import-end"}`;
out `{type:"chunk", data}`* `{type:"export-done", manifestHash, totalBytes}` |
`{type:"progress", bytes, total}`* `{type:"pack-done", manifestHash}` |
`{type:"error", message}`. Uses `asset-pack.mjs`; `root = await
navigator.storage.getDirectory()` (injected seam for tests).
**Tests:** protocol helpers pure-exported; codec covered in R3.

### N4: WebRTC asset sync + signaling client

**Files:** `shim/asset-sync.js`, `test/asset-sync.test.mjs`.
**Interfaces:** `connectSignaling(url)` ->
`{createRoom(), joinRoom(code), signal(payload), close(), onMessage(fn)}`;
`sendAssets({ws, root, onProgress}) -> Promise<{done, fallback?}>`;
`receiveAssets({ws, roomId, root, onProgress, workerFactory?}) -> Promise<{manifestHash,
fallback?}>`; `preferParallel(rateMBps)` -> 1 | 2 | 4.
Protocol + tuning exactly as Global constraints (META with `totalBytes, version,
manifestHash, offset, range?`, binary chunks = `min(pc.sctp.maxMessageSize, 65536)`,
`bufferedAmount > 1048576` pause / `bufferedAmountLowThreshold = 262144`, close WS at
`connectionState === "connected"`, `stun:` servers as listed, no TURN, 8 s timeout ->
`{fallback:"manual"}`). Optional parallel: additional `RTCPeerConnection`s tagged
`{pc: n}` in `SIGNAL`, byte ranges split across them, importer reassembles by offset.
Resume: `offset` in META; receiver keeps staging gen and asks sender to resume from the
last verified boundary.
**Tests (fake WS / fake RTCPeerConnection / fake worker):** META/chunk/EOF; pause/resume
thresholds; WS closed on connected; timeout -> fallback; mid-stream close leaves old
gen; parallel range reassembly; resume offset.

### T26: Sync page + boot routing

**Files:** `shim/sync.html`, `shim/sync.js`, `shim/boot.js` (modify), `shim/vendor/qrcode.js`
(MIT, offline), `test/sync.test.mjs`.
- `sync.html`: desktop `?mode=send` after extraction / from setup link: connects
  `wss://<api-origin>/ws-signal` (`window.__d2ApiBase` or same origin dev), CREATE_ROOM
  -> shows QR of `${origin}/?sync=<roomId>` + 6-char code + live state (waiting /
  connected / sending MB + %), and **Download .zip Pack** (streams `exportPack` to a
  downloaded file).
- Mobile: `?sync=XXXXXX` lands in receiving state automatically (no tap/login): JOIN_ROOM
  -> receive -> progress -> `pack-done` -> add-to-home-screen step if not standalone
  (`?mode=receive` also reachable from the setup link) -> then `location.assign("/play/")`.
- Always available + after 8 s timeout/P2P failure: **Import .zip File**
  `<input type=file accept=".zip">` -> `file.stream()` -> same worker import path.
  Manual 6-char code entry too.
- Quota check before receiving: `navigator.storage.estimate()` vs `META.totalBytes`
  (catch `QuotaExceededError`).
- Boot: `/play/?sync=...` and `/?sync=...` -> `location.replace("/shim/sync.html?sync=...")`
  before the gate; `/setup.html` link to the sync page.
**Tests:** URL routing helper; progress formatting; quota decision helper; smoke list.

### T27: Attestation call

**Files:** `shim/attest.js`, `shim/extract/setup-deps.js` (modify), `test/attest.test.mjs`.
- `postAttest({fetch, base, build, token, manifestHash, installKind})` ->
  best-effort `POST /v1/files/attest {manifestHash, build, installKind, at}` (bearer
  token from online session). Called after a successful *local extraction* only; not
  after P2P receive or zip import. No-op when signed out; failures ignored.
**Tests:** fake fetch call shape; no-op when no token.

### T14 (delta) - details

v1 Task 14's `rewriteApiBase` and `injectBuild` already exist in `lib/transform.mjs`
(from commit `c4970a9`); do only: `lib/proxy.mjs` (`handleProxy(req, res, {upstream,
corsOrigin})` - method/path/query/headers/body forwarded, CORS + credentials +
allow-headers, `OPTIONS` -> 204, upstream status/headers/body back), `test/proxy.test.mjs`,
and confirm/extend `test/transform.test.mjs` for `rewriteApiBase`/`injectBuild`.

### T8 (delta) - details

As v1 Task 8 (index.js + serve.mjs wiring + `test/init-shim.test.mjs`) with:
- `index.js` passes the real `online` (T15), `attest` call hook, `replay-manager`
  transport, `touch`, and the sync-related config `window.__d2ApiBase`/`__d2SignalUrl`
  injected by serve.mjs (from `--api-base`; dev default same origin).
- `serve.mjs`: existing routes + `resolveSetupRoute`/`headersFor` (T19) + `handleProxy`
  (T14) + `createReplayFixture` (T13) + `attachSignaling` from `lib/signaling-dev.mjs`
  (N2) + `rewriteApiBase`/`injectBuild` on served assets/HTML (already partly there) +
  `/extract-worker.cjs` route (already there) + `/shim/sync.html` via `/shim/*`.
- Smoke: save persists; replay fixture line works; touch class; sync page loads.

### D1: De-minified bundle trace (read-only discovery)

**Files:** `docs/notes/browser-bundle-trace.md` (create; no code).
Use the readable bundle `work/deminified/web/assets/*.js` (not the minified extract) to
write down, with file:line evidence, the exact behaviour the shim must match:
- every `d2app` / `d2desktop` / `d2update` call the game makes, when, expected return
  shapes (compare `main.cjs` handlers), and which branch it takes under `https:` when
  the bridge exists vs not (the hybrid desktop/web behaviour);
- the API base use sites (matches of `https://api.d2survivors.lol`) and where the
  rewrite matters;
- the boot/data check: where the game reads `d2/*.json` (`d2url-*.js`) and what it does
  on 404 (the gate);
- the audio loader: `<audio>` / `audio.json` path handling and loop points.
This becomes the contract Tasks T6/T8/T19 review against.

### T22 (delta): Build-web (deminified) + Pages deploy + docs

As v1 Task 22 with:
- `lib/build-web.mjs` (create, test/build-web.test.mjs): input `work/deminified/web`
  (require it; error with "run tools/deminify first"), output `work/build/web`:
  copy tree; apply `rewriteApiBase` to every `.js` under `assets/` using `--api-base`;
  apply `transformPlayHtml` + `injectBuild` to `play/index.html`; verify anchors; write
  a `build.json` `{build, apiBase}`. Deterministic.
- `deploy/pages/_headers` (COOP/COEP on `/setup.html` only; cache rules),
  `deploy/pages/deploy.sh` (run build-web with the deploy `--api-base`/`--build`, then
  `wrangler pages deploy work/build/web --project-name <name>`).
- README (how to run `tools/browser/serve.mjs`, the deminified source rule, Pages/Linux
  split, browser-only rule, P2P sync flow, phone add-to-home-screen note).
- Brain note in `~/games/d2/brain/...` only if asked; otherwise repo README only.

### P1: Remove on-disk game archive, keep attestation (server repo)

**Files:** `src/api/files.mjs`, `src/config.mjs`, `test/files.test.mjs`, docs.
- Delete `PUT /v1/files/:manifestHash` and `GET /v1/files/:manifestHash/*` and
  `/status`; delete archive storage code and `filesDir` use (config), unpack code,
  body caps for archive; keep the `account_files` table + `POST /v1/files/attest`
  (requireSession; body `{manifestHash, build, installKind, at}`) and
  `accountJson.files` in `/v1/me`.
- Add a note to README/AGENTS: existing `/srv/d2/d2s/data/files` on the box is to be
  removed (deploy note).
- Tests: attest sets flag in `/v1/me`; archive routes are 404; attest rejects bad body.
**After deploy:** remove `/srv/d2/d2s/data/files` on the Linux box per `AGENTS.md`.

### P2: Signaling host `/ws-signal` (server repo)

**Files:** `package.json` (add `ws`), `src/signaling-core.mjs`, `src/signaling.mjs`,
`src/index.mjs`, `test/signaling.test.mjs`.
- `signaling-core.mjs`: same pure room core as described in Global constraints (own
  copy in this repo; the protocol is the contract).
- `signaling.mjs`: `attachSignaling(server, {origins})` ->
  `new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 })`, handles `upgrade`
  for pathname `/ws-signal`; Origin allowlist from `D2S_WEB_ORIGINS` + localhost dev;
  per-IP limit (20/min); 30 s `unref()` sweep.
- `src/index.mjs`: call `attachSignaling(server, ...)` after creating the HTTP server.
- Tests: room lifecycle, relay isolation, TTL/sweep, close cleanup, oversize -> 1009,
  bad origin refused, rate limit.

### P3 (ops, after P1/P2 deploy)

Per `~/games/d2-private-server/AGENTS.md`: pull, `npm ci`, restart `d2s`, run
`sudo rm -rf /srv/d2/d2s/data/files`, smoke `curl https://d2s-api.smurfiez.com/health`,
and if the tunnel needs it confirm WebSocket upgrade on `wss://d2s-api.smurfiez.com/ws-signal`.

---

## Deltas to v1 tasks (use with `docs/superpowers/plans/2026-12-24-browser-port.md`)

- **Task 1** (done): no change; `serve.mjs` default web dir is `work/deminified/web`
  when present.
- **Task 2** (done): transforms exist; R1/T8 feed them.
- **Task 3**: superseded by **R1**.
- **Task 4**: see delta above.
- **Task 5, 6, 9, 10, 11, 12** (done): unchanged.
- **Task 7**: as v1; `d2app` in `bridge-app.js` exists, `installDesktopBridge` must be
  wired by T8 (index.js).
- **Task 8**: see delta above.
- **Task 13**: as v1.
- **Task 14**: see delta above.
- **Task 15**: as v1 (d2s contract: `to=...&app=challenge`, `#d2s-signin=<code>`,
  `POST /v1/auth/handoff {code, verifier, session:"bearer"}`, `onlineBuildState`).
- **Task 16** (done): unchanged.
- **Task 17**: superseded by **R2**.
- **Task 18** (existing extractor worker): modified by **R4** (audio + generations).
- **Task 19**: as v1 (`resolveSetupRoute` under `extracted/desktop/dist/setup/`,
  `headersFor` COOP/COEP setup only, `createSetupDeps`) - source paths relative to
  the repo's `extracted/` (repo-local extract; setup dir is in `extracted/desktop/dist/setup/`).
- **Task 20** (done): unchanged.
- **Task 21**: superseded by **R3**.
- **Task 22**: see delta above.
- **Task 23-27**: add per index (N2, N3, N4, T26, T27).

## De-minified source rule (details)

- The fork's client JS comes from `work/deminified/web` (`tools/deminify`: Babel
  scope-aware rename + webcrack unminify; output gitignored; same file names/exports
  so `play/index.html` loads unchanged; `work/deminified/web` exists locally, 50 MB).
- `serve.mjs` already defaults to it (falls back to `extracted/desktop/dist/web` when
  absent). The build (`lib/build-web.mjs`, T22) produces `work/build/web` from the
  de-minified tree + patches; Pages deploys that. No minified bundle is served or
  committed.
- Because it is de-minified, the hybrid-branch trace (D1) and fork patches read
  readable source. Patches are applied by `build-web.mjs` (string anchors checked and
  throw when missing) - never hand-edit `work/deminified/web`.
- Never commit `work/` or `extracted/` (game content).

## Test strategy

- Browser repo: `node --test tools/browser/test/` per task (pack round-trip, traversal,
  hash mismatch, generation activation, signaling core, sync state machine, audio
  wrapper, transform/build-web).
- Browser smoke (`tools/browser/smoke.mjs` + agent-browser): play boots, gate, save
  persists, replay fixture, touch class, sync page with two contexts, manual zip import.
- Server repo: `node --test test/` (CORS, attest, no archive, signaling).
- Real-device spike (not a task gate): desktop Chrome -> iPhone Safari 100 MB WebRTC
  benchmark (64 KB frames, 1 vs 2 conns) + synthetic 1 GB OPFS write/quota check + AAC
  `.m4a` playback.
