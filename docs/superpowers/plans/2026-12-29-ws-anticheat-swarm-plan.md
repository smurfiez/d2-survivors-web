# OpenCode Swarm Execution Plan (`deepseek1214flash`) — Full-Ownership JS Game + Server Overhaul

**OpenCode Launch CWD:** `/Users/smurf/games/d2-survivors-web`  
**Sibling Server Repo:** `../d2-private-server` (`/Users/smurf/games/d2-private-server`)  
**Worker Model:** `deepseek1214flash`

Because you **own both the game (`d2-survivors-web`) and the server (`d2-private-server`)**, this swarm plan drops stock desktop/HTTP compatibility shackles completely:
- **Native `/ws-game` streaming protocol** (replaces 30s HTTP batching and eliminates client-submitted `patch.ops` save mutations).
- **100% push-only verification** (disables HTTP `POST /v1/replays/lease` pulls completely).
- **100% server-side CSPRNG crafting/tempering/Hellforging** (client never receives craft seeds).
- **Clean standalone ES modules + tiny 1-line call-site hooks** (instead of sprawling regex blobs — ideal for fast, reliable `deepseek1214flash` execution).
- **Zero `globalThis.__d2game` debug handle in production builds.**

---

## Quick-Start Orchestrator Instructions (For OpenCode in `/Users/smurf/games/d2-survivors-web`)

Run waves strictly in order:
1. Execute **Wave 0** yourself (Integrator) and pass **Gate 0** before spawning any parallel workers.
2. Spawn all **6 Wave 1 workers** in parallel (`deepseek1214flash`), giving each worker **only** its card + the Global Guardrails + Wave 0 Frozen Contracts. Wait for all 6 to pass their scoped test commands, then run **Integration Gate 1**.
3. Spawn all **4 Wave 2 workers** in parallel, wait for green scoped tests, then run **Integration Gate 2**.
4. Spawn **1 read-only Wave 3A recon worker** to produce `work/hooks-map.json`, then spawn the **2 Wave 3B workers** in parallel, then run **Integration Gate 3**.

---

## 1. Swarm Wave DAG (Strict Exclusive File Locks)

```mermaid
flowchart TB
    W0["Wave 0: Integrator (Frozen DB Schema, Config, Rate Presets, ws-game-protocol)"]

    subgraph W1["Wave 1: 6 Parallel deepseek1214flash Workers (Zero Overlap)"]
        W1A["W1-ws-hub: ../d2-private-server/src/ws-game.mjs"]
        W1B["W1-autoscaler: ../d2-private-server/src/replay/autoscaler.mjs"]
        W1C["W1-ws-runs: ../d2-private-server/src/api/ws-runs.mjs"]
        W1D["W1-town-craft: ../d2-private-server/src/api/saves.mjs + craft-server.mjs"]
        W1E["W1-legacy-claim: ../d2-private-server/src/api/legacy-claim.mjs"]
        W1F["W1-web-modules: tools/browser/shim/ws-transport.js + ws-run-client.js + anticheat-guards.js"]
    end

    G1["Gate 1: Integrator wires index.mjs, signaling.mjs, app.mjs, login.mjs + Tests"]

    subgraph W2["Wave 2: 4 Parallel deepseek1214flash Workers (Zero Overlap)"]
        W2A["W2-adjudicator: ../d2-private-server/src/replay/adjudicator.mjs"]
        W2B["W2-replays-push: ../d2-private-server/src/api/replays.mjs + quorum + job + claim"]
        W2C["W2-lb-cutover: ../d2-private-server/src/api/leaderboard.mjs + runs.mjs"]
        W2D["W2-web-shim: tools/browser/shim/online.js + replay-manager.js + index.js"]
    end

    G2["Gate 2: Integrator links ws-game <-> adjudicator/replays + Full Cross-Repo Tests"]
    W3R["Wave 3A: 1 Read-Only Recon Worker (Locate 5 Exact Call Sites -> work/hooks-map.json)"]

    subgraph W3["Wave 3B: 2 Parallel Workers (Thin Game + Replay-Kit Hooks)"]
        W3A["W3-game-hooks: tools/browser/lib/transform.mjs (5 thin 1-line hooks)"]
        W3B["W3-replay-worker: tools/replay/ worker (epochSeeds, offerSeeds, faults, essences)"]
    end

    G3["Gate 3: sync-replay-kit, bump kit.lock.json & BUILD, Adversarial + Full Tests"]

    W0 --> W1A & W1B & W1C & W1D & W1E & W1F
    W1A & W1B & W1C & W1D & W1E & W1F --> G1
    G1 --> W2A & W2B & W2C & W2D
    W2A & W2B & W2C & W2D --> G2
    G2 --> W3R
    W3R --> W3A & W3B
    W3A & W3B --> G3
```

### Mandatory System Prompt Guardrails for Every `deepseek1214flash` Worker
1. **Strict Write Lock:** Modify **ONLY** the files listed in your card's `Write Scope`. Never touch Integrator-owned shared files (`../d2-private-server/src/db.mjs`, `src/config.mjs`, `src/app.mjs`, `src/index.mjs`, `src/rate-limit.mjs`, `kit.lock.json`).
2. **Exact Frozen Symbols:** Use the exact exports, SQLite column names, and wire keys specified in **Wave 0**. Never rename or invent alternative keys.
3. **Never Hand-Edit `work/deminified/web`:** All game-bundle hooks go through anchor-checked transforms in `tools/browser/lib/transform.mjs` calling clean ES modules under `tools/browser/shim/`.
4. **Zero New Dependencies:** Use Node 26 built-ins (`node:crypto`, `node:zlib`, `node:http`, `node:test`), existing `ws` + `better-sqlite3`, and browser built-ins (`WebSocket`, `CompressionStream`, `DecompressionStream`, `crypto.subtle`).
5. **Green Scoped Tests Required:** Execute your card's exact `Verify` command from `/Users/smurf/games/d2-survivors-web` and report passing output before finishing. Zero live external network calls in tests.

---

## 2. Wave 0 — Integrator Foundation (Run Once Before Fan-Out)

**Owner:** Integrator (single sequential pass).  
**Write Scope:**
- `../d2-private-server/src/db.mjs`
- `../d2-private-server/src/config.mjs`
- `../d2-private-server/src/rate-limit.mjs`
- `../d2-private-server/src/ws-game-protocol.mjs` *(new)*
- `tools/browser/shim/ws-game-protocol.js` *(new — byte-identical copy)*
- `../d2-private-server/bin/check-sister-sync.mjs` *(add `ws-game-protocol` parity check)*

### Contract 0.1 — SQLite Additions (`../d2-private-server/src/db.mjs`)
Add via `SCHEMA` / `ensureColumns` inside `migrate(db)`:
- `account_signals`: `hc_disconnects_30d INTEGER NOT NULL DEFAULT 0`, `hc_window_start INTEGER`, `hc_ranked_restricted_until INTEGER`
- `runs`: `hc_grace_deadline INTEGER`, `provisional_depth INTEGER NOT NULL DEFAULT 0`, `pause_hint_ms INTEGER NOT NULL DEFAULT 0`, `claimed_summary_json TEXT`
- `replay_leases`: `job_kind TEXT NOT NULL DEFAULT 'initial'` (`initial | shadow | canary | reaudit`)
- `replay_votes`: `is_shadow INTEGER NOT NULL DEFAULT 0`
- `validator_stats`: `quarantined_until INTEGER`, `quarantine_canaries_left INTEGER NOT NULL DEFAULT 0`
- New tables:
  ```sql
  CREATE TABLE IF NOT EXISTS run_epochs (
    run_id TEXT NOT NULL REFERENCES runs(id),
    epoch_idx INTEGER NOT NULL,
    tick_start INTEGER NOT NULL,
    tick_end INTEGER NOT NULL,
    turns_zst BLOB NOT NULL,
    turns_hash TEXT NOT NULL,
    checkpoints_json TEXT NOT NULL,
    next_seed INTEGER NOT NULL,
    received_at INTEGER NOT NULL,
    PRIMARY KEY (run_id, epoch_idx)
  );
  CREATE TABLE IF NOT EXISTS run_offer_seeds (
    run_id TEXT NOT NULL REFERENCES runs(id),
    seq INTEGER NOT NULL,
    tick INTEGER NOT NULL,
    turns_hash TEXT NOT NULL,
    seed INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (run_id, seq)
  );
  CREATE TABLE IF NOT EXISTS craft_sessions (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id),
    mode TEXT NOT NULL,
    cls TEXT NOT NULL,
    secret_seed INTEGER NOT NULL,
    wave INTEGER NOT NULL DEFAULT 1,
    state_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open', -- open | finished | cancelled
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS legacy_claim_challenges (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id),
    legacy_player_id TEXT NOT NULL,
    original_name TEXT NOT NULL,
    search_mode TEXT NOT NULL CHECK (search_mode IN ('softcore', 'hardcore')),
    nonce TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    consumed_at INTEGER,
    status TEXT NOT NULL DEFAULT 'open'
  );
  CREATE TABLE IF NOT EXISTS legacy_claims (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL UNIQUE REFERENCES accounts(id),
    source_kind TEXT NOT NULL CHECK (source_kind IN ('name_nonce', 'dev_db', 'frozen_lb_snapshot')),
    legacy_player_id TEXT NOT NULL UNIQUE,
    original_name TEXT NOT NULL,
    verified_nonce TEXT,
    verified_at INTEGER NOT NULL,
    snapshot_status TEXT NOT NULL DEFAULT 'pending',
    snapshot_error TEXT,
    snapshot_runs INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS legacy_run_snapshots (
    id TEXT PRIMARY KEY,
    claim_id TEXT NOT NULL REFERENCES legacy_claims(id),
    legacy_player_id TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('softcore', 'hardcore')),
    hero_class TEXT NOT NULL,
    run_id TEXT NOT NULL,
    board TEXT,
    tier INTEGER NOT NULL DEFAULT 0,
    hero_level INTEGER NOT NULL DEFAULT 1,
    clear_time REAL,
    ended_at TEXT,
    is_clean INTEGER NOT NULL DEFAULT 1,
    raw_sha256 TEXT NOT NULL,
    raw_json TEXT NOT NULL,
    fetched_at INTEGER NOT NULL,
    UNIQUE (claim_id, run_id)
  );
  ```

### Contract 0.2 — Config Getters (`../d2-private-server/src/config.mjs`)
- Update `adjudicateTopK()` default: `20` -> **`100`**.
- Add getters:
  - `verifyMaxDuty()` -> `D2S_VERIFY_MAX_DUTY` in `[0.05, 1.0]`, default `0.35`
  - `autoscaleMinAsns()` -> `D2S_AUTOSCALE_MIN_ASNS`, default `30`
  - `pushOnlyLeases()` -> `flag('D2S_PUSH_ONLY_LEASES', true)` *(default `true` — pull disabled!)*
  - `allowLegacyHttpRuns()` -> `flag('D2S_ALLOW_LEGACY_HTTP_RUNS', false)` *(default `false` once cut over)*
  - `maxProvisionalChain()` -> `D2S_MAX_PROVISIONAL_CHAIN`, default `5`
  - `hcGraceMs()` -> `D2S_HC_GRACE_MS`, default `60000`
  - `hcStrikeLimit()` -> `D2S_HC_STRIKE_LIMIT`, default `3`
  - `upstreamLbUrl()` -> `D2S_UPSTREAM_LB_URL`, default `'https://api.d2survivors.lol'`

### Contract 0.3 — Rate Presets (`../d2-private-server/src/rate-limit.mjs`)
Add: `ws_connect` (30/min, burst 10), `epoch_commit` (20/min, burst 6), `offer_seed` (60/min, burst 15), `town_action` (120/min, burst 25), `legacy_lookup` (20/min, burst 10), `legacy_start` (10/hr, burst 5), `legacy_verify` (12/min, burst 2).

### Contract 0.4 — Native Shared Wire Protocol (`../d2-private-server/src/ws-game-protocol.mjs` & `tools/browser/shim/ws-game-protocol.js`)
Export pure constants & `validateEnvelope(obj)` (zero Node-only imports):
- `WS_GAME_PATH = '/ws-game'`, `WS_PROTO_VERSION = 1`, `WS_MAX_FRAME_BYTES = 256 * 1024`, `WS_MAX_DECOMPRESSED_BYTES = 1024 * 1024`, `WS_GZIP_PREFIX = 0x01`, `WS_KEEPALIVE_MS = 25_000`, `WS_AUTH_TIMEOUT_MS = 5_000`, `EPOCH_TICKS = 300` *(10s at 30 Hz)*.
- **Client -> Server types:** `auth`, `run_start`, `epoch_commit`, `offer_commit`, `pause_set`, `run_finish`, `town_action`, `worker_ready`, `verify_verdict`, `verify_drop`
- **Server -> Client types:** `auth_ok`, `run_start_ack`, `epoch_seed`, `offer_seed`, `pause_ack`, `run_queued`, `run_finalized`, `save_restored`, `town_ack`, `verify_job`, `hc_grace`, `error`

**Gate 0 Command (from `/Users/smurf/games/d2-survivors-web`):**
```bash
(cd ../d2-private-server && npm test && node bin/check-sister-sync.mjs)
```

---

## 3. Wave 1 — 6 Parallel Workers (Launch All 6 Together)

### Card `W1-ws-hub`
- **Write Scope:** `../d2-private-server/src/ws-game.mjs` *(new)*, `../d2-private-server/test/ws-game.test.mjs` *(new)*
- **Read-Only Inputs:** `../d2-private-server/src/signaling.mjs`, `../d2-private-server/src/auth/session.mjs`, `../d2-private-server/src/ws-game-protocol.mjs`, `../d2-private-server/src/config.mjs`, `../d2-private-server/src/http.mjs`, `../d2-private-server/src/rate-limit.mjs`
- **Exports:**
  ```js
  export function createGameWsHub({
    db, origins, rateLimiter, now, handlers,
  })
  // handlers = { onRunStart, onEpochCommit, onOfferCommit, onPauseSet,
  //              onRunFinish, onTownAction, onWorkerReady, onVerifyVerdict, onVerifyDrop }
  // Returns: { handleUpgrade, pushToAccount, pushVerifyJob, eligibleWorkers,
  //            trustedOnlineAsnCount, closeAll }
  ```
- **Spec:**
  - Origin check (`isAllowedOrigin`), `ws_connect` rate limit, `maxPayload = WS_MAX_FRAME_BYTES`.
  - First-frame `auth { token, build, kitId, engineFamily }` within 5s (never query-string tokens); verifies session, `acceptsBuild`, `kitId`, binds `(accountId, asn, ipBucket, engineFamily)`.
  - Text JSON + binary gzip (`0x01` prefix, bounded `zlib.gunzip` aborting if decompressed `> 1 MiB` — zip-bomb safe).
  - Per-account 2-min LRU `reqId` idempotency cache (max 256/account) so reconnect retries never duplicate mutations.
  - 25s server `ping`/`pong` keepalive (terminates after 2 missed pongs); `.unref()` timers.
  - On `ws.on('close')`: if account has an open `hardcore` run, arms `hcGraceMs()` timer (`runs.hc_grace_deadline`). Reconnect within 60s cancels (0 strikes). Expiry closes run as `abandoned_disconnect`, increments `account_signals.hc_ungraceful_disconnects` + rolling 30d `hc_disconnects_30d`, sets `hc_ranked_restricted_until = now + 7 * 86400_000` when `>= hcStrikeLimit()`.
- **Verify:** `(cd ../d2-private-server && node --test test/ws-game.test.mjs)`

### Card `W1-autoscaler`
- **Write Scope:** `../d2-private-server/src/replay/autoscaler.mjs` *(new)*, `../d2-private-server/test/autoscaler.test.mjs` *(new)*
- **Read-Only Inputs:** `../d2-private-server/src/config.mjs`
- **Exports:**
  ```js
  export const MODE_PHASE2 = 'phase2_server_shadow';
  export const MODE_PHASE3 = 'phase3_peer_offload';
  export function createAutoscaler(opts = {})
  // -> { mode, recordJobRuntime, dutyUtilization, nextPacerDelayMs, evaluate, snapshot }
  export function pickFairAdjudicationJob(pendingRows, recentAccountCounts)
  ```
- **Spec:**
  - Starts in `MODE_PHASE2`. Tracks rolling 60s warm-worker duty vs `verifyMaxDuty()` (`0.35`).
  - `PHASE2 -> PHASE3` **only** when `(queueDepth >= 15 || waitP95Ms >= 120_000 || dutyUtil >= 0.90 * maxDuty)` continuously for `>= 60s` **AND** `trustedOnlineAsns >= autoscaleMinAsns()` (`30`).
  - `PHASE3 -> PHASE2` immediately when `trustedOnlineAsns < 25`, or when `queueDepth <= 3 && dutyUtil <= 0.50 * maxDuty` continuously for `>= 5 min`.
  - `pickFairAdjudicationJob`: tiers (`top_k`/`item_origin`/`chase_item` -> `disputed`/`flagged` -> `phase2_server`/`sample`), round-robin by lowest recent count per `account_id` within tier, then oldest `requested_at`.
- **Verify:** `(cd ../d2-private-server && node --test test/autoscaler.test.mjs)`

### Card `W1-ws-runs`
- **Write Scope:** `../d2-private-server/src/api/ws-runs.mjs` *(new)*, `../d2-private-server/test/ws-runs.test.mjs` *(new)*
- **Read-Only Inputs:** `../d2-private-server/src/api/runs.mjs`, `../d2-private-server/src/lineage.mjs`, `../d2-private-server/src/config.mjs`, `../d2-private-server/src/db.mjs`
- **Exports:**
  ```js
  export function createWsRunHandlers({ db, onRunEnded, now })
  // -> { onRunStart, onEpochCommit, onOfferCommit, onPauseSet, onRunFinish }
  ```
- **Spec (No Client `patch.ops`!):**
  - `onRunStart`: verifies account standing, `cls`/`kind`/`difficulty`/`tier`, enforces `provisional_depth < maxProvisionalChain()` (`5`), checks `hc_ranked_restricted_until` (`hc_chicken_flag`), snapshots server-owned `save_at_start` + pre-run `save_checkpoints` row, mints CSPRNG `seed_0`, returns `run_start_ack { runId, save, seed0, epochTicks: 300, pauseBudgetMs: 600000 }`.
  - `onEpochCommit`: validates monotonic `epochIdx` & `tickStart..tickEnd`, enforces live wall-clock pacing (flags `speedhack`/`slowmo` accounting for `pause_hint_ms`), stores compressed `turns_zst` + `checkpoints_json` in `run_epochs`, derives & returns `epoch_seed = HMAC(secret, "epoch|" + runId + "|" + epochIdx + "|" + turnsHash)` (idempotent on `(runId, epochIdx)`).
  - `onOfferCommit`: validates open run + monotonic `seq`/`tick`, derives & stores single-use `offer_seed = HMAC(secret, "offer|" + runId + "|" + seq + "|" + turnsHash)` in `run_offer_seeds` (idempotent on `(runId, seq)`), returns `offer_seed`.
  - `onPauseSet`: tracks explicit server-timestamped pause spans against finite pause budget (rejects negative/overflow pauses).
  - `onRunFinish`: stores final `claimed_summary_json` (structured drops/gold/essences/xp/tier/endReason — **never** arbitrary client JSON-patch ops!), applies bounded provisional credit to `saves` (`lineage_run_id = runId`) with checkpoint preserved for atomic rollback, calls `onRunEnded(run)`, and immediately returns `run_queued` (zero player wait!).
- **Verify:** `(cd ../d2-private-server && node --test test/ws-runs.test.mjs)`

### Card `W1-town-craft`
- **Write Scope:** `../d2-private-server/src/api/saves.mjs`, `../d2-private-server/src/api/craft-server.mjs` *(new)*, `../d2-private-server/test/town-craft.test.mjs` *(new)*
- **Read-Only Inputs:** `../d2-private-server/src/api/saves.mjs`, `../d2-private-server/src/game/kit.mjs`, `../d2-private-server/src/db.mjs`
- **Exports:**
  - `../d2-private-server/src/api/saves.mjs`: replace `const seed = 1000 + i;` with CSPRNG `randomInt(1, 0x7fffffff)` (injectable override for tests only).
  - `../d2-private-server/src/api/craft-server.mjs`: `createTownActionHandler({ db, now })` handling `town_action` over `/ws-game`:
    - Refuses mutations while an unpaused run is open on `(accountId, mode)`.
    - Server-side multi-wave crafting (`craft_start`, `craft_pick`, `craft_reroll`, `craft_raise`, `craft_finish`) persisted in `craft_sessions` with **server-only `secret_seed`** — responses send ONLY the current wave's 4 cards (never `secret_seed`!).
    - Server-side tempering, Hellforging, equip/move/sell, Charsi ranks via `kit.actions.apply` with CSPRNG seeds inside atomic SQLite transactions.
- **Verify:** `(cd ../d2-private-server && node --test test/town-craft.test.mjs)`

### Card `W1-legacy-claim`
- **Write Scope:** `../d2-private-server/src/api/legacy-claim.mjs` *(new)*, `../d2-private-server/test/legacy-claim.test.mjs` *(new)*
- **Read-Only Inputs:** `../d2-private-server/src/db.mjs`, `../d2-private-server/src/http.mjs`, `../d2-private-server/src/auth/session.mjs`, `../d2-private-server/src/config.mjs`, `../d2-private-server/src/api/leaderboard.mjs`
- **Exports:** `generateNonce`, `selectBestCleanRuns`, `legacyClaimRoutes({ fetchImpl } = {})`
- **Spec:**
  - `GET /v1/legacy/lookup?name=&mode=softcore|hardcore|auto` — proxies strictly to `upstreamLbUrl()`, SSRF-safe IDs, 10s timeout, 2 MiB body cap, marks `alreadyClaimed`.
  - `POST /v1/legacy/claim/start` — strict `/^[A-Za-z0-9_-]{1,64}$/` on `legacyPlayerId`, `409` on double-claim, supersedes open challenges, mints 15-min `D2S-XXXXXXXX` Crockford nonce (12 chars <= 20 `NAME_MAX`, 40-bit CSPRNG).
  - `POST /v1/legacy/claim/verify` — requires **both** `row.player === challenge.legacy_player_id` **and** exact `row.name.trim().toUpperCase() === challenge.nonce` (throwaway account hijack -> `400 nonce_not_matched`!). Commits `legacy_claims` (`source_kind = 'name_nonce'`) atomically first, then fetches best clean (`!checking && !flags.length`) run details per `(mode, class)` across SC + HC (max 16, concurrency 2, verifying `detail.player === legacy_player_id`), setting `snapshot_status = 'complete' | 'partial'`.
  - `POST /v1/legacy/claim/resync` & `GET /v1/legacy/claim/status`.
- **Verify:** `(cd ../d2-private-server && node --test test/legacy-claim.test.mjs)` *(local mock HTTP upstream covering SC, HC-only, hijack rejection, expiry, double-claim, partial 500 + resync)*

### Card `W1-web-modules`
- **Write Scope:** `tools/browser/shim/ws-transport.js` *(new)*, `tools/browser/shim/ws-run-client.js` *(new)*, `tools/browser/shim/anticheat-guards.js` *(new)*, `tools/browser/test/ws-client-suite.test.mjs` *(new)*
- **Read-Only Inputs:** `tools/browser/shim/ws-game-protocol.js`, `tools/browser/shim/online.js`
- **Spec (3 Clean, Independently Tested ES Modules):**
  1. `ws-transport.js`: `createWsTransport(...)` — `/ws-game` first-frame auth, browser `CompressionStream`/`DecompressionStream` (`0x01` gzip > 4 KiB, 1 MiB cap), exponential backoff reconnect, `reqId` retry buffer, server push dispatch (`verify_job`, `run_finalized`, `save_restored`, `hc_grace`).
  2. `ws-run-client.js`: `createWsRunClient(wsTransport)` — native `startRun`, 10s `commitEpoch` (with 1s lookahead), `requestOfferSeed`, `setPaused`, `finishRun`, `sendTownAction`.
  3. `anticheat-guards.js`:
     - `clampMoveVector(move)`: clamps `Math.hypot(x, y) <= 1`, rejects `NaN`/`Infinity` -> `{ x: 0, y: 0 }`.
     - `createScreenGuard()`: tracks active modal (`levelUp`/`boon`) + `pendingPicks`, clears on close, throws/drops stale closure calls.
     - `stripDebugHandles(globalObj, isProd)`: removes `globalThis.__d2game` in production builds.
- **Verify:** `node --test tools/browser/test/ws-client-suite.test.mjs`

---

## 4. Integration Gate 1 (Integrator)

**Write Scope:** `../d2-private-server/src/index.mjs`, `../d2-private-server/src/signaling.mjs`, `../d2-private-server/src/app.mjs`, `../d2-private-server/src/api/login.mjs`
1. Export `createSignalingHandler` from `src/signaling.mjs`; install single `server.on('upgrade')` router in `src/index.mjs` for `/ws-signal` + `/ws-game` (connected to `ws-runs.mjs` + `craft-server.mjs`).
2. Mount `legacyClaimRoutes()` in `src/app.mjs` with rate presets (`legacy_lookup`, `legacy_start`, `legacy_verify`) and add the signed-in *"Claim `d2survivors.lol` Profile"* panel on `/login` (`src/api/login.mjs`).
3. Run Gate 1 check:
   ```bash
   (cd ../d2-private-server && npm test) && node --test tools/browser/test/
   ```

---

## 5. Wave 2 — 4 Parallel Wiring Workers (Launch Together After Gate 1)

### Card `W2-adjudicator`
- **Write Scope:** `../d2-private-server/src/replay/adjudicator.mjs`, `../d2-private-server/test/adjudicator-autoscaler.test.mjs` *(new)*
- **Read-Only Inputs:** `../d2-private-server/src/replay/autoscaler.mjs`, `../d2-private-server/src/config.mjs`, `../d2-private-server/src/db.mjs`
- **Spec:**
  - Wire `createAutoscaler()` + `pickFairAdjudicationJob()` + `nextPacerDelayMs()` (`D2S_VERIFY_MAX_DUTY=0.35`) into the adjudication loop; export `getAutoscaler()`.
  - Add `gradeShadowVotes(db, runId, serverOutcome)` grading `replay_votes WHERE is_shadow = 1` against `warm-worker.mjs` ground truth; on a trusted worker's first mismatch set `quarantined_until` + `quarantine_canaries_left = 3` (bitflip tolerance) before permanent slash.
  - Add `enqueueDelayedReaudits(db, now)` for finalized Top-100 runs.
  - Accept optional `{ onRunFinalized, onSaveRestored }` callbacks to push instant WebSocket notifications on verification pass or lineage rollback.
- **Verify:** `(cd ../d2-private-server && node --test test/adjudicator-autoscaler.test.mjs)`

### Card `W2-replays-push`
- **Write Scope:** `../d2-private-server/src/api/replays.mjs`, `../d2-private-server/src/replay/quorum.mjs`, `../d2-private-server/src/replay/job.mjs`, `../d2-private-server/src/replay/claim.mjs`, `../d2-private-server/test/replays-push.test.mjs` *(new)*
- **Read-Only Inputs:** `../d2-private-server/src/replay/autoscaler.mjs`, `../d2-private-server/src/ws-game-protocol.mjs`, `../d2-private-server/src/config.mjs`
- **Spec:**
  - Enforce `pushOnlyLeases()` (default `true`): HTTP `POST /v1/replays/lease` returns `403 { error: 'push_only' }`.
  - Export `issuePushedLease(db, { accountId, ipBucket, asn, engineFamily, mode })` serving blinded `'shadow' | 'canary' | 'reaudit' | 'initial'` jobs (quarantined workers get canaries only until 3 pass).
  - Export `handlePushedVerdict` / `handlePushedDrop` for `ws-game.mjs` (`is_shadow = 1` stored without deciding the run directly).
  - In `src/replay/job.mjs`: assemble `buildJob()` from `run_epochs` + `run_offer_seeds` (passing `epochSeeds` + `offerSeeds` into the replay job).
  - In `src/replay/claim.mjs`: extend `verdictSaveMismatch()` to check `verdict.essences` deltas and reject any run with worker `verdict.faults` (`illegal_move`, `stale_screen_cmd`, `offer_seed_mismatch`).
- **Verify:** `(cd ../d2-private-server && node --test test/replays-push.test.mjs)`

### Card `W2-lb-cutover`
- **Write Scope:** `../d2-private-server/src/api/leaderboard.mjs`, `../d2-private-server/src/api/runs.mjs`, `../d2-private-server/test/leaderboard-lineage.test.mjs` *(new)*
- **Read-Only Inputs:** `../d2-private-server/src/config.mjs`, `../d2-private-server/src/db.mjs`
- **Spec:**
  - In `src/api/leaderboard.mjs`: enforce `lineage_verified = 1` unconditionally on public ranked boards (keeping `is_legacy = 1` fixtures and owner pending views intact).
  - In `src/api/runs.mjs`: gate legacy HTTP `POST /v1/run/:mode/batch` & `start` behind `allowLegacyHttpRuns()` (returning `426 { error: 'ws_required' }` when disabled in prod; existing HTTP tests can opt in via `D2S_ALLOW_LEGACY_HTTP_RUNS=1`).
- **Verify:** `(cd ../d2-private-server && node --test test/leaderboard-lineage.test.mjs)`

### Card `W2-web-shim`
- **Write Scope:** `tools/browser/shim/online.js`, `tools/browser/shim/replay-manager.js`, `tools/browser/shim/index.js`, `tools/browser/test/shim-ws-wiring.test.mjs` *(new)*
- **Read-Only Inputs:** `tools/browser/shim/ws-transport.js`, `tools/browser/shim/ws-run-client.js`, `tools/browser/shim/anticheat-guards.js`, `tools/browser/shim/ws-game-protocol.js`
- **Spec:**
  - Connect `ws-transport.js` + `ws-run-client.js` inside `online.js` / `index.js`; expose `window.d2app.wsRun` and `window.d2app.guards`; invoke `stripDebugHandles()` when not in dev mode.
  - Wire `document.visibilitychange` -> `wsRun.setPaused(document.hidden)`.
  - Update `replay-manager.js` to **push-only mode** (`handlePushedLease(lease)` triggered by `/ws-game` `verify_job`, gated by `FrameGate`, returning `verify_verdict`/`verify_drop` over WS; remove 60s HTTP lease polling loop).
- **Verify:** `node --test tools/browser/test/shim-ws-wiring.test.mjs`

---

## 6. Integration Gate 2 (Integrator)

**Write Scope:** `../d2-private-server/src/index.mjs`, `../d2-private-server/src/app.mjs`
1. Wire `ws-game` hub <-> `adjudicator.mjs` (`getAutoscaler`, `trustedOnlineAsnCount`, `onRunFinalized`, `onSaveRestored`, `enqueueDelayedReaudits`) and `replays.mjs` (`issuePushedLease`, `handlePushedVerdict`, `handlePushedDrop`).
2. Run Gate 2 check:
   ```bash
   (cd ../d2-private-server && npm test && node bin/check-sister-sync.mjs) && node --test tools/browser/test/
   ```

---

## 7. Wave 3 — Thin Game & Replay-Kit Hooks (Kill Every `d2/bot` Exploit End-to-End)

### Wave 3A — Read-Only Call-Site Recon (1 Worker)
- **Worker ID:** `W3-recon` (read-only; writes only `work/hooks-map.json`)
- **Task:** Inspect `work/deminified/web` and `tools/replay/` (`modules.json.gz` / `worker.mjs`) and write `work/hooks-map.json` with exact line numbers & single-match anchors for the **5 thin 1-line hook points**:
  1. Movement vector input/step (`__d2Guards.clampMoveVector`)
  2. `screenActs` register/close & `levelUp`/`boon` handlers (`__d2Guards.screenGuard`)
  3. Online offer roller (`await __d2WsRun.requestOfferSeed(...)`)
  4. Online run session class (`wsRunClient` 10s `commitEpoch` + rolling `epochSeed` + `finishRun`, replacing 30s HTTP batch/patch)
  5. Replay worker verdict assembly & turn stepper (`epochSeeds`, `offerSeeds`, `illegal_move`, `stale_screen_cmd`, `essences`)

### Wave 3B — 2 Parallel Hook Workers (Zero Overlap)

#### Card `W3-game-hooks`
- **Write Scope:** `tools/browser/lib/transform.mjs`, `tools/browser/test/game-hooks.test.mjs` *(new)*
- **Read-Only Inputs:** `work/hooks-map.json`, `tools/browser/shim/anticheat-guards.js`, `tools/browser/shim/ws-run-client.js`
- **Spec:** Using `work/hooks-map.json`, wire the 4 tiny 1-line call-site hooks delegating all logic to `anticheat-guards.js` and `ws-run-client.js` (keeping `transform.mjs` minimal and failing loudly if any anchor shifts).
- **Verify:** `node --test tools/browser/test/game-hooks.test.mjs`

#### Card `W3-replay-worker`
- **Write Scope:** `tools/replay/` worker/patch files, `tools/browser/test/replay-anticheat.test.mjs` *(new)*
- **Read-Only Inputs:** `work/hooks-map.json`
- **Spec:** Using `work/hooks-map.json`, update the replay worker to:
  1. Consume `job.epochSeeds` and `job.offerSeeds` (emitting `fault: 'offer_seed_mismatch'` if missing/mismatched).
  2. Emit `fault: 'illegal_move'` if any turn vector has `Math.hypot(x, y) > 1.01` (`adaptivehack`).
  3. Emit `fault: 'stale_screen_cmd'` if `levelUp`/`boon` fires outside active modal state or with `pendingPicks <= 0` (`live_levelup`).
  4. Include simulated `essences` delta in `verdict` (`ADD_ESSENCE_EXPR`).
  5. Add adversarial replay tests reproducing each exploit and asserting hard rejection.
- **Verify:** `node --test tools/browser/test/replay-anticheat.test.mjs`

### Integration Gate 3 (Final Lockstep Sync & Deploy)
1. Sync replay kit & update build pin (`20261224.1-fork.2`):
   ```bash
   (cd ../d2-private-server && node bin/sync-replay-kit.mjs && npm test && node bin/check-sister-sync.mjs)
   node --test tools/browser/test/
   ```
2. Deploy `../d2-private-server` to `smurf-sg-1` (`rsync` + `npm ci` + `sudo systemctl restart d2s`) and rebuild/deploy `d2-survivors-web` to Cloudflare Pages with `--build 20261224.1-fork.2`.
