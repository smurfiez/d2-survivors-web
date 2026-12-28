# Wave 2 — Full Bun Server Port, Legacy Claim, Native `/ws-game`, Anti-Cheat Guards & Electrobun Pool

> **9 micro-sized parallel cards** (split intentionally to ≤ 300–400 LOC each for reliable `deepseek1214flash` execution).  
> **Order Guarantee:** Legacy Claim (`W2G-legacy-claim`) ships in Wave 2 — **strictly BEFORE** Wave 3's Autoscaler.  
> **Hard Cutover:** Node `better-sqlite3`, `ws`, and `vendor/replay-kit/` are retired at Gate 2.

---

## Card `W2A-server-http-account`

- **Repo:** `/Users/smurf/games/d2-private-server`
- **Write Scope:**
  - `src/http.ts` *(ported from `src/http.mjs` for Bun `Request`/`Response`)*
  - `src/api/account.ts` *(ported from `src/api/account.mjs`)*
  - `src/api/files.ts` *(ported from `src/api/files.mjs`)*
  - `test/account.test.ts`, `test/files.test.ts`, `test/cors.test.ts`, `test/client-ip.test.ts`, `test/health.test.ts`
- **DO NOT TOUCH:** `src/db.ts`, `src/config.ts`, `src/rate-limit.ts`, `src/app.ts`, `src/index.ts`, `src/auth/*`, `src/api/{saves,runs,replays,leaderboard,login}.*`

### Implementation Steps
1. Port `src/http.mjs` → `src/http.ts` using standard Web `Request`/`Response` (native to `Bun.serve`):
   - Export `json(status, body, extraHeaders?)`, `HttpError`, `readJson(req, capBytes)`, `applyCorsHeaders(req, headers)`, `clientIp(req)`, `ipBucket(ip)`, and **`ipSubnet(ip)`** (returns `/24` for IPv4 e.g. `203.0.113.0/24` and `/48` for IPv6, used by Wave 3 peer-verifier subnet separation!).
2. Port `src/api/account.mjs` → `src/api/account.ts` and `src/api/files.mjs` → `src/api/files.ts` onto `bun:sqlite` (`db.query(...)`) and Web `Request`/`Response` handlers.
3. Port corresponding tests to `bun:test` (`account.test.ts`, `files.test.ts`, `cors.test.ts`, `client-ip.test.ts`, `health.test.ts`), adding unit tests for `ipSubnet()` on IPv4, IPv4-mapped IPv6, and IPv6 addresses.

### Verify
```bash
cd /Users/smurf/games/d2-private-server && bun test test/account.test.ts test/files.test.ts test/cors.test.ts test/client-ip.test.ts test/health.test.ts
```

---

## Card `W2B-server-auth-lineage`

- **Repo:** `/Users/smurf/games/d2-private-server`
- **Write Scope:**
  - `src/auth/{codes,oauth,session,turnstile}.ts` *(ported from `.mjs`)*
  - `src/lineage.ts` *(ported from `src/lineage.mjs`)*
  - `test/session.test.ts`, `test/oauth.test.ts`, `test/passkey.test.ts`, `test/lineage.test.ts`, `test/lineage-verdict.test.ts`
- **DO NOT TOUCH:** `src/auth/better.ts`, `src/db.ts`, `src/config.ts`, `src/http.ts`, `src/api/*`

### Implementation Steps
1. Port `codes.mjs`, `oauth.mjs`, `session.mjs`, and `turnstile.mjs` to TypeScript using `bun:sqlite` (`db.query(...)`), `Bun.CryptoHasher('sha256')`, and Web `Request`/`Response`.
   - Ensure `session.ts` enforces `accounts.standing` and preserves persistent keyed HMAC deny-hashes on deleted/banned accounts.
2. Port `src/lineage.mjs` → `src/lineage.ts` onto `bun:sqlite` + `withImmediateTx()` so lineage rollback atomically restores `save_checkpoints`, increments `saves.save_rev`, and invalidates downstream runs.
3. Port tests (`session`, `oauth`, `passkey`, `lineage`, `lineage-verdict`) to `bun:test`.

### Verify
```bash
cd /Users/smurf/games/d2-private-server && bun test test/session.test.ts test/oauth.test.ts test/passkey.test.ts test/lineage.test.ts test/lineage-verdict.test.ts
```

---

## Card `W2C-server-game-kit`

- **Repo:** `/Users/smurf/games/d2-private-server`
- **Write Scope:**
  - `src/game/{invariants,item-manifest,kit,mod-names,patch,save-hash,validate}.ts` *(ported from `.mjs`)*
  - `src/replay/verify.ts` *(ported from `verify.mjs`, wired to `@d2s/replay/bun-pool`)*
  - `test/invariants.test.ts`, `test/item-manifest.test.ts`, `test/save-hash.test.ts`, `test/validate.test.ts`, `test/verify-bun-pool.test.ts` *(new)*
- **DO NOT TOUCH:** `src/replay/{adjudicator,autoscaler,canary,claim,job,proof,quorum}.*`, `src/api/*`, `src/ws-game.ts`

### Implementation Steps
1. Port `src/game/*.mjs` → `src/game/*.ts`:
   - `src/game/kit.ts` imports simulation helpers (`saveActions`, `actionCheck`, `redraftSteps`, `runPatch`, `saveCheck`, `record`, `batchCheck`, `config`, `classes`, `dataHash`) **directly from `@d2s/replay`** — zero `vendor/replay-kit/` or `vendor/kit_loader.mjs`!
   - `src/game/save-hash.ts` uses `Bun.CryptoHasher('sha256')`.
2. Port `src/replay/verify.mjs` → `src/replay/verify.ts`:
   - Replace Node child-process `warm-worker.mjs` with `createBunReplayPool` from `@d2s/replay/bun-pool`!
   - Export `verifyRun(db, runId, opts?)`, `runIdleTailCheck(db, runId, idleTicks)`, `warmWorkerStats()` (returning `{ spawns, jobs, alive, active, duty60s, heapMB, kills }`), and `shutdownWarmWorker()`.
3. Port game tests + write `test/verify-bun-pool.test.ts` confirming warm reuse (`spawns === 1` for 2 sequential jobs) and live `duty60s` reporting.

### Verify
```bash
cd /Users/smurf/games/d2-private-server && bun test test/invariants.test.ts test/item-manifest.test.ts test/save-hash.test.ts test/validate.test.ts test/verify-bun-pool.test.ts
```

---

## Card `W2D-ws-hub`

- **Repo:** `/Users/smurf/games/d2-private-server`
- **Write Scope:**
  - `src/ws-game.ts` *(new — native `Bun.serve` WebSocket hub)*
  - `src/signaling.ts` *(ported from `signaling.mjs` + `signaling-core.mjs` onto native `Bun.serve` WS)*
  - `test/ws-game.test.ts` *(new)*
  - `test/signaling.test.ts` *(ported to `bun:test`)*
- **DO NOT TOUCH:** `src/ws-game-protocol.ts`, `src/api/ws-runs.ts`, `src/index.ts`, `src/app.ts`

### Implementation Steps
1. Create `src/ws-game.ts` exporting:
   ```ts
   export function createGameWsHub(opts: {
     db: Database;
     origins: () => string[];
     rateLimiter: RateLimiter;
     now?: () => number;
     runIdleTail: (runId: string, idleTicks: number) => Promise<IdleTailResult>;
     handlers: WsGameHandlers;
   })
   // Returns: { handleUpgrade, websocket, pushToAccount, pushVerifyJob,
   //            eligibleWorkers, trustedOnlineAsnCount, closeAll }
   ```
2. Implement strict security & framing:
   - Origin check (`isAllowedOrigin`), `ws_connect` rate limit, `maxPayloadLength: WS_MAX_FRAME_BYTES` (`256 KiB`).
   - First-frame `auth { token, build, lockId, engineFamily }` within `WS_AUTH_TIMEOUT_MS` (`5000 ms`) — never read tokens from URL query params! Validates session token, `acceptsBuild(build)`, `lockId === REPLAY_LOCK.lockId`, binds `{ accountId, asn, ipBucket, ipSubnet, engineFamily }`.
   - Binary `0x01` gzip frames decompressed with **streaming byte-counted cap** (`> WS_MAX_DECOMPRESSED_BYTES = 1 MiB` aborts & closes with `1009` — zip-bomb safe!).
   - Per-account 2-minute LRU `reqId` idempotency cache (max 256 entries/account) so reconnect retries replay cached responses without re-running mutations.
   - 25s server ping/pong keepalive (terminate after 2 missed pongs); `.unref()` timers.
3. **Hardcore 60s Disconnect Grace + 180-Tick Idle-Tail Dead-Man's Switch:**
   - On unexpected close with an open `hardcore` run, set `runs.hc_grace_deadline = now + hcGraceMs()` (60s) and arm a timer.
   - Reconnect within 60s cancels the timer (0 strikes) and sends `hc_grace` status.
   - On 60s expiry without tail delivery (or immediately when `hc_disconnects_30d >= hcStrikeLimit()` = 3):
     1. Call `await runIdleTail(runId, hcIdleTailTicks())` (`180` ticks = 6s at 30 Hz standing still).
     2. If `result.died === true`: mark `runs.status = 'ended'`, `end_reason = 'death'`, `hc_idle_tail_result = 'died'` (Hardcore hero dies!).
     3. Else: close run as `abandoned_disconnect`, `hc_idle_tail_result = 'survived'`, increment rolling 30-day `account_signals.hc_disconnects_30d`, and when `>= hcStrikeLimit()` (`3`), set `hc_ranked_restricted_until = now + 7 * 86400_000`.
4. Port `src/signaling.ts` to native `Bun.serve` WS handler sharing `websocket` dispatch with `ws-game.ts`.
5. Write `test/ws-game.test.ts`: test first-frame auth timeout, bad lockId close, zip-bomb `> 1 MiB` rejection, `reqId` idempotency replay, HC reconnect within 60s (0 strikes), HC expiry idle-tail death (`died: true`), and 3-strikes 7-day restriction.

### Verify
```bash
cd /Users/smurf/games/d2-private-server && bun test test/ws-game.test.ts test/signaling.test.ts
```

---

## Card `W2E-ws-runs-pace`

- **Repo:** `/Users/smurf/games/d2-private-server`
- **Write Scope:**
  - `src/api/ws-runs.ts` *(new)*
  - `test/ws-runs.test.ts` *(new)*
- **DO NOT TOUCH:** `src/ws-game.ts`, `src/api/saves.ts`, `src/db.ts`, `src/config.ts`

### Implementation Steps
Export `createWsRunHandlers({ db, onRunEnded, now, hmacSecret })` returning `{ onRunStart, onEpochCommit, onOfferCommit, onPauseStart, onPauseEnd, onRunFinish }`:
1. **`onRunStart`:**
   - Validate standing, `cls`/`kind`/`difficulty`/`tier`, enforce `provisional_depth < maxProvisionalChain()` (`5`), check `hc_ranked_restricted_until`.
   - **Sticky Act 1 Seed (`sticky_act1_seeds`):**
     - Query `sticky_act1_seeds WHERE account_id=? AND mode=? AND cls=? AND tier=? AND unlocked_at IS NULL`.
     - If found, reuse that exact `seed`! Otherwise mint CSPRNG `crypto.randomInt(1, 0x7fffffff)` and `INSERT OR REPLACE`.
     - Unlock (`unlocked_at = now`) **only** when the hero clears Act 1 (`actCompleted && act === 1`), dies (`endReason === 'death'`), or accumulates `>= stickySeedMinPlayMs()` (`180_000 ms` = 3 min) of server-measured unpaused play.
   - Snapshot `save_at_start` + pre-run `save_checkpoints`, return `run_start_ack { runId, save, saveRev, seed0, epochTicks: 300, pauseBudgetMs: 600000 }`.
2. **`onPauseStart` & `onPauseEnd` (Server-Stamped Pauses):**
   - `pause_start`: if `pause_started_at IS NULL`, set `pause_started_at = now`; return `pause_ack`.
   - `pause_end`: if `pause_started_at IS NOT NULL`, compute `delta = Math.max(0, now - pause_started_at)`, add to `server_pause_ms`, clear `pause_started_at = NULL`. If `delta < microPauseMs()` (`1500 ms`), increment `micro_pause_count`. Never trust any client-reported `pausedMs`!
3. **`onEpochCommit` (30 Hz Wall-Clock Pace + Per-Act Seed Gating + Silent Tamper Signals):**
   - Reject if `runs.pause_started_at IS NOT NULL` (`error { code: 'run_paused' }`).
   - Validate monotonic `epochIdx` and `tickStart..tickEnd` (idempotent on duplicate `(runId, epochIdx)`).
   - Compute server-measured `server_unpaused_ms = (now - run.started_at) - run.server_pause_ms` and rolling `measured_hz = tickEnd / (server_unpaused_ms / 1000)`.
   - After `>= 3` epochs (`>= 30s` play), if `measured_hz < paceMinHz()` (`21`) or `measured_hz > paceMaxHz()` (`33`): **hard-reject** as slow-motion / speedhack (`verdict_outcome = 'fail'`, `server_flags_json` records `pace_violation`, run marked `ranked_eligible = 0`).
   - Check micro-pause rate: if `ranked && unpausedMinutes >= 1 && (micro_pause_count / unpausedMinutes) > microPauseMaxPerMin()` (`4/min`), silently set `force_server_verify = 1` + increment `account_signals.soft_flag_score` and set `shadow_flagged_at = now` (never return a hint to client!).
   - If `tamperSignals` is non-empty (e.g. non-native `requestAnimationFrame`/`performance.now`/`WeakMap.get` or foreign script origin), silently store `tamper_signals_json` and set `force_server_verify = 1` (zero client warning).
   - Store compressed turns in `run_epochs`; derive `nextSeed = HMAC(secret, "epoch|" + runId + "|" + epochIdx + "|" + turnsHash)`.
   - **Per-Act Seed Gating:** Mint and return `nextActSeed` (inserting into `run_acts`) **only** when `actCompleted === true` and `epoch_commit` succeeds.
4. **`onOfferCommit`:** Validate open run + monotonic `seq`/`tick`, derive & persist single-use `offer_seed` in `run_offer_seeds` (idempotent on `(runId, seq)`).
5. **`onRunFinish`:** Store structured `claimed_summary_json` (zero client `patch.ops`!), unlock sticky seed if `death` or `unpausedMs >= 180_000`, apply bounded provisional credit inside `withImmediateTx` incrementing `saves.save_rev`, call `onRunEnded(run)`, return `run_queued`.
6. Write `test/ws-runs.test.ts` testing every branch above (including 15 Hz slow-mo hard reject, 45 Hz speedhack hard reject, tick advance while server-paused reject, sticky seed reuse + unlock on Act 1 clear / death / 3 min, micro-pause silent shadow-flag, silent tamper signal routing).

### Verify
```bash
cd /Users/smurf/games/d2-private-server && bun test test/ws-runs.test.ts
```

---

## Card `W2F-town-saves`

- **Repo:** `/Users/smurf/games/d2-private-server`
- **Write Scope:**
  - `src/api/saves.ts` *(ported from `saves.mjs` + `save_rev` CAS + provenance)*
  - `src/api/craft-server.ts` *(new — server-only `craft_sessions`)*
  - `test/town-craft.test.ts` *(new)*
  - `test/saves.test.ts` *(ported to `bun:test`)*
- **DO NOT TOUCH:** `src/db.ts`, `src/api/ws-runs.ts`, `src/ws-game.ts`

### Implementation Steps
1. Port `src/api/saves.mjs` → `src/api/saves.ts`:
   - Wrap every save mutation in `withImmediateTx(db, () => ...)`:
     - Check `clientRev === row.save_rev`; on mismatch throw `new HttpError(409, { error: 'save_rev_conflict', saveRev: row.save_rev })` (kills concurrent double-spend & item-duping races!).
     - Increment `save_rev = save_rev + 1` atomically on every write.
   - Replace deterministic `1000 + i` seeds with CSPRNG `crypto.randomInt(1, 0x7fffffff)` (optional deterministic test injector only).
   - Stamp server provenance on every created/modified item in `item_states`: `provenance_id = 'craft:' + id | 'gamble:' + id | 'run:' + runId | 'legacy:' + claimId` and generate unique `unique_item_uid` (`crypto.randomUUID()`) for unique/rolled gear items.
2. Create `src/api/craft-server.ts`:
   - Export `createTownActionHandler({ db, now })` handling `town_action` over `/ws-game`:
     - Refuses mutations while an unpaused run is open on `(accountId, mode)` (`error { code: 'run_open' }`).
     - Enforces `clientRev === saves.save_rev` inside `withImmediateTx`.
     - Multi-wave crafting (`craft_start`, `craft_pick`, `craft_reroll`, `craft_raise`, `craft_finish`) stored in `craft_sessions` with **server-only `secret_seed`** (`crypto.randomInt`) — `town_ack` returns ONLY the current wave's 4 cards, **never `secret_seed`**!
     - Supports tempering, Hellforging, equip/move/sell, gamble, imbue, and Charsi ranks via `kit.actions.apply` with CSPRNG seeds.
3. Write `test/town-craft.test.ts` proving:
   - Parallel `town_action` with identical `clientRev` succeeds once and rejects the duplicate with `409 save_rev_conflict`.
   - `town_ack` never leaks `secret_seed`.
   - Every crafted/gambled item receives non-null `provenance_id` and `unique_item_uid`.

### Verify
```bash
cd /Users/smurf/games/d2-private-server && bun test test/town-craft.test.ts test/saves.test.ts
```

---

## Card `W2G-legacy-claim`

- **Repo:** `/Users/smurf/games/d2-private-server`
- **Write Scope:**
  - `src/api/legacy-claim.ts` *(new)*
  - `test/legacy-claim.test.ts` *(new)*
- **DO NOT TOUCH:** `src/app.ts`, `src/api/login.ts`, `src/db.ts`, `src/replay/*`

### Implementation Steps (Ships Strictly BEFORE Wave 3 Autoscaler!)
1. Export `generateNonce()`, `selectBestCleanRuns(rows)`, and `legacyClaimRoutes({ fetchImpl } = {})`:
   - `generateNonce()`: `D2S-` + 8 Crockford Base32 chars from 40-bit CSPRNG (`crypto.randomBytes(5)`), length 12 ≤ 20 `NAME_MAX`.
   - `GET /v1/legacy/lookup?name=&mode=softcore|hardcore|auto`: proxies strictly to `upstreamLbUrl()` (SSRF-safe URL construction, 10s `AbortSignal.timeout(10000)`, 2 MiB body cap), annotates `alreadyClaimed` from `legacy_claims`.
   - `POST /v1/legacy/claim/start`: validates `/^[A-Za-z0-9_-]{1,64}$/` on `legacyPlayerId`, returns `409 already_claimed` if claimed, supersedes open challenges for account, inserts 15-minute `legacy_claim_challenges` row with unique nonce.
   - `POST /v1/legacy/claim/verify`:
     - Fetches upstream leaderboard for `challenge.search_mode`; requires **BOTH** `row.player === challenge.legacy_player_id` **AND** `row.name.trim().toUpperCase() === challenge.nonce` (throwaway account hijack returns `400 { error: 'nonce_not_matched' }`!).
     - Inside `withImmediateTx`: commits `legacy_claims` (`source_kind = 'name_nonce'`) and marks challenge consumed FIRST.
     - Outside tx: fetches best clean (`!checking && !flags.length`) run details per `(mode, class)` across SC + HC (max 16 runs, concurrency 2, verifying `detail.player === legacy_player_id`), hashes each raw JSON with `Bun.CryptoHasher('sha256')`, inserts into `legacy_run_snapshots`, updates `snapshot_status = 'complete' | 'partial'`.
   - `POST /v1/legacy/claim/resync` & `GET /v1/legacy/claim/status`.
2. Write `test/legacy-claim.test.ts` with a local mock upstream covering: SC claim, HC-only claim, throwaway account hijack rejection (`400`), expired nonce (`410`), double-claim (`409`), partial upstream `500` + `resync` recovery.

### Verify
```bash
cd /Users/smurf/games/d2-private-server && bun test test/legacy-claim.test.ts
```

---

## Card `W2H-web-ws`

- **Repo:** `/Users/smurf/games/d2-survivors-web`
- **Write Scope:**
  - `tools/browser/shim/ws-transport.js` *(new)*
  - `tools/browser/shim/ws-run-client.js` *(new)*
  - `tools/browser/shim/online.js`
  - `tools/browser/shim/replay-manager.js`
  - `tools/browser/shim/index.js`
  - `tools/browser/test/ws-client-suite.test.mjs` *(new)*
- **DO NOT TOUCH:** `tools/browser/shim/ws-game-protocol.js`, `tools/browser/lib/build-web.mjs`, `tools/electrobun/*`, `src/game/*`

### Implementation Steps
1. Create `tools/browser/shim/ws-transport.js`:
   - `createWsTransport({ wsUrl, getAuth, onPush })`: connects to `/ws-game`, sends first-frame `auth`, compresses payloads `> 4 KiB` using browser `CompressionStream('gzip')` prefixed with `0x01` (cap `1 MiB` on `DecompressionStream`), exponential-backoff reconnect, `reqId` retry buffer, dispatches server pushes (`verify_job`, `run_finalized`, `save_restored`, `hc_grace`).
2. Create `tools/browser/shim/ws-run-client.js`:
   - `createWsRunClient(wsTransport)`: `startRun`, 10s `commitEpoch` (300 ticks), `requestOfferSeed`, `pauseStart(reason)`, `pauseEnd()`, `finishRun(endReason, claimedSummary)`, `sendTownAction(mode, clientRev, action, payload)`.
   - Collects silent `tamperSignals` from `window.__d2DiagTamper?.()` (native checks on `requestAnimationFrame`, `performance.now`, `WeakMap.get`, foreign `<script>` origins) and attaches silently to `epoch_commit` and `run_finish`.
3. Update `tools/browser/shim/online.js`, `index.js`, and `replay-manager.js`:
   - Wire `ws-transport.js` + `ws-run-client.js` onto `window.d2app.wsRun`.
   - Wire `document.visibilitychange` → `wsRun.pauseStart('hidden')` / `wsRun.pauseEnd()`.
   - Convert `replay-manager.js` to **push-only mode** (`handlePushedLease(lease)` invoked on WS `verify_job`, running pre-bundled `/shim/replay-worker.js` from `@d2s/replay/browser-worker` — or delegating to Electrobun's native Bun pool bridge when `window.__d2sElectrobunReplay` exists — gated by `FrameGate`, replying with `verify_verdict`/`verify_drop` over WS; remove HTTP 60s lease polling loop).
4. Write `tools/browser/test/ws-client-suite.test.mjs` covering framing, gzip prefix, `reqId` retry, pause start/end, silent tamper attachment, and push-only `replay-manager` dispatch.

### Verify
```bash
cd /Users/smurf/games/d2-survivors-web && node --test tools/browser/test/ws-client-suite.test.mjs tools/browser/test/replay-manager.test.mjs tools/browser/test/online.test.mjs
```

---

## Card `W2I-electrobun-pool`

- **Repo:** `/Users/smurf/games/d2-survivors-web`
- **Write Scope:**
  - `tools/electrobun/src/bun/replay-bridge.ts` *(new)*
  - `tools/electrobun/src/bun/index.ts`
  - `tools/electrobun/src/bun/preload.js`
  - `tools/electrobun/electrobun.config.ts`
  - `tools/electrobun/package.json` *(add `@d2s/replay` dependency)*
  - `tools/electrobun/test/replay-bridge.test.mjs` *(new)*
- **DO NOT TOUCH:** `tools/electrobun/src/bun/auth.ts`, `tools/electrobun/src/bun/picker.ts`, `tools/browser/shim/*`

### Implementation Steps
1. Create `tools/electrobun/src/bun/replay-bridge.ts`:
   - Instantiates `createBunReplayPool` from `@d2s/replay/bun-pool` with `frameGate` tied to foreground game activity.
   - Handles host messages `{ type: 'd2s:replay:run', reqId, job, due }` from `preload.js` and replies via `mainWindow.webview.executeJavascript(...)` with `{ verdict }` or `{ error }`.
2. Update `tools/electrobun/src/bun/preload.js`:
   - Expose `window.__d2sElectrobunReplay = { run(job, due) }` bridging to `replay-bridge.ts` so desktop replay verification runs natively on Bun threads instead of CEF Web Workers.
3. **Production Hardening (`tools/electrobun/src/bun/index.ts` & `electrobun.config.ts`):**
   - Reject/strip `--remote-debugging-port` and disable DevTools menu/shortcuts whenever `process.env.D2S_DEVTOOLS !== '1'` in packaged production builds.
   - Keep `sandbox: true` and strict `navigationRules`.
4. Write `tools/electrobun/test/replay-bridge.test.mjs` testing message dispatch, `FrameGate` throttling, and production DevTools / remote-debugging-port blocking.

### Verify
```bash
cd /Users/smurf/games/d2-survivors-web && node --test tools/electrobun/test/ && npx tsc -p tools/electrobun
```

---

## Gate 2 (Integrator Wiring & Clean Hard Cutover of Node/ws/vendor-kit)

**Integrator Write Scope:** `d2-private-server/src/index.ts`, `d2-private-server/src/app.ts`, `d2-private-server/src/api/login.ts`, `d2-private-server/package.json`
1. Merge `W2A`–`W2G` into `d2-private-server/main` and `W2H`–`W2I` into `d2-survivors-web/main`.
2. Write native `Bun.serve` entry in `d2-private-server/src/index.ts` routing HTTP via `createApp()` and WebSocket upgrades for `/ws-game` + `/ws-signal` via `createGameWsHub()`.
3. Mount `legacyClaimRoutes()` in `src/app.ts` with rate presets (`legacy_lookup`, `legacy_start`, `legacy_verify`) and add the signed-in *"Claim `d2survivors.lol` Profile"* panel on `/login` (`src/api/login.ts`).
4. **Hard cutover cleanup:** Delete retired Node-only `.mjs` duplicates, `vendor/replay-kit/`, `vendor/kit_loader.mjs`, `src/replay/warm-worker.mjs`, and remove `better-sqlite3` and `ws` from `d2-private-server/package.json` (`"start": "bun run src/index.ts"`, `"test": "bun test"`).
5. **Verify:**
   ```bash
   cd /Users/smurf/games/d2-private-server && bun run typecheck && bun test
   cd /Users/smurf/games/d2-survivors-web && node --test tools/browser/test/ && node --test tools/electrobun/test/
   ```
