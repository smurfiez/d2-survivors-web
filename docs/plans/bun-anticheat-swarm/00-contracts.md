# Frozen Shared Contracts (`00-contracts.md`)

> **READ-ONLY REFERENCE FOR ALL WORKERS (Waves 0–5).**  
> Only the **Wave 0 Integrator** writes these files. Every downstream card MUST match every table, column, config getter, wire message type, and export signature below byte-for-byte.

---

## 1. Frozen Simulation Timing Law (`TICK = 1 / 30`)

Verified from `/Users/smurf/games/d2-replay/src/sim/config.ts:75`:
- Simulation tick interval: **`TICK = 1 / 30` seconds (30 Hz)**
- 10-second streaming epoch: **`EPOCH_TICKS = 300`**
- 6-second Hardcore idle-tail dead-man's switch: **`HC_IDLE_TAIL_TICKS = 180`**
- Sustained unpaused wall-clock pace band: **`PACE_MIN_HZ = 21`** (70% of 30 Hz) to **`PACE_MAX_HZ = 33`** (110% of 30 Hz)

---

## 2. Frozen SQLite Schema Additions (`d2-private-server/src/db.ts` on `bun:sqlite`)

`openDb(path = DB_PATH)` opens `new Database(path)` from `bun:sqlite` and runs `migrate(db)` with:
```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys = ON;
PRAGMA cache_size = -64000;
PRAGMA temp_store = MEMORY;
```

Export helper `withImmediateTx<T>(db: Database, fn: () => T): T`:
```ts
export function withImmediateTx<T>(db: Database, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  }
}
```

### Additive Columns on Existing Tables (`ensureColumns`)

| Table | Column | Definition | Purpose |
| :--- | :--- | :--- | :--- |
| `saves` | `save_rev` | `INTEGER NOT NULL DEFAULT 0` | Monotonic CAS optimistic lock (`client_rev === db_rev`) |
| `item_states` | `provenance_id` | `TEXT` | Server provenance (`run:<id> \| craft:<id> \| gamble:<id> \| legacy:<id>`) |
| `item_states` | `unique_item_uid` | `TEXT` | Server-assigned unique item UID (reject duplicates) |
| `account_signals` | `hc_disconnects_30d` | `INTEGER NOT NULL DEFAULT 0` | Rolling 30-day ungraceful HC disconnects |
| `account_signals` | `hc_window_start` | `INTEGER` | Start timestamp (ms) of rolling 30d window |
| `account_signals` | `hc_ranked_restricted_until` | `INTEGER` | 7-day ranked restriction timestamp (ms) at strike 3 |
| `account_signals` | `soft_flag_score` | `INTEGER NOT NULL DEFAULT 0` | Cumulative soft risk score (tamper + micro-pause) |
| `account_signals` | `shadow_flagged_at` | `INTEGER` | Non-null holds account from Top-100 pending silent review |
| `runs` | `hc_grace_deadline` | `INTEGER` | Active 60s HC reconnect deadline (ms) |
| `runs` | `hc_idle_tail_result` | `TEXT` | `NULL \| 'survived' \| 'died' \| 'skipped'` |
| `runs` | `provisional_depth` | `INTEGER NOT NULL DEFAULT 0` | Unverified run chain depth (`< maxProvisionalChain()`) |
| `runs` | `server_pause_ms` | `INTEGER NOT NULL DEFAULT 0` | Strictly server-stamped pause total (ms) |
| `runs` | `pause_started_at` | `INTEGER` | Non-null while server considers the run paused |
| `runs` | `micro_pause_count` | `INTEGER NOT NULL DEFAULT 0` | Count of server-stamped pauses `< 1500 ms` |
| `runs` | `measured_hz` | `REAL` | Rolling unpaused `ticks / (server_unpaused_ms / 1000)` |
| `runs` | `tamper_signals_json` | `TEXT` | Silent `diagnostics.ts` tamper summary JSON |
| `runs` | `force_server_verify` | `INTEGER NOT NULL DEFAULT 0` | `1` forces 100% server-side replay verification |
| `runs` | `claimed_summary_json` | `TEXT` | Structured drops/gold/essences/xp/tier/endReason (zero client `patch.ops`) |
| `replay_leases` | `job_kind` | `TEXT NOT NULL DEFAULT 'initial'` | `'initial' \| 'shadow' \| 'canary' \| 'reaudit'` |
| `replay_votes` | `is_shadow` | `INTEGER NOT NULL DEFAULT 0` | `1` for Phase 2 blinded shadow votes |
| `replay_votes` | `ip_subnet` | `TEXT` | `/24` IPv4 or `/48` IPv6 bucket for verifier separation |
| `validator_stats` | `quarantined_until` | `INTEGER` | Bitflip tolerance quarantine timestamp (ms) |
| `validator_stats` | `quarantine_canaries_left` | `INTEGER NOT NULL DEFAULT 0` | Must pass 3 canaries to exit quarantine |

### New Tables (`CREATE TABLE IF NOT EXISTS`)

```sql
CREATE TABLE IF NOT EXISTS sticky_act1_seeds (
  account_id TEXT NOT NULL REFERENCES accounts(id),
  mode TEXT NOT NULL CHECK (mode IN ('softcore', 'hardcore')),
  cls TEXT NOT NULL,
  tier INTEGER NOT NULL DEFAULT 0,
  seed INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  unlocked_at INTEGER,
  PRIMARY KEY (account_id, mode, cls, tier)
);

CREATE TABLE IF NOT EXISTS run_epochs (
  run_id TEXT NOT NULL REFERENCES runs(id),
  epoch_idx INTEGER NOT NULL,
  tick_start INTEGER NOT NULL,
  tick_end INTEGER NOT NULL,
  turns_zst BLOB NOT NULL,
  turns_hash TEXT NOT NULL,
  checkpoints_json TEXT NOT NULL,
  next_seed INTEGER NOT NULL,
  server_unpaused_ms INTEGER NOT NULL DEFAULT 0,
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
  status TEXT NOT NULL DEFAULT 'open',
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

CREATE INDEX IF NOT EXISTS item_states_uid ON item_states (unique_item_uid) WHERE unique_item_uid IS NOT NULL;
```

---

## 3. Frozen Config Getters (`d2-private-server/src/config.ts`)

| Exported Getter | Env Variable | Default | Notes |
| :--- | :--- | :--- | :--- |
| `BUILD` | `D2S_BUILD` | `'20261224.1-fork.1'` *(bumped to `fork.2` at Gate 4)* | Build gate |
| `adjudicateTopK()` | `D2S_ADJUDICATE_TOP_K` | **`100`** | Permanently server-verified |
| `verifyMaxDuty()` | `D2S_VERIFY_MAX_DUTY` | **`0.35`** | Clamped `[0.05, 1.0]` |
| `autoscaleMinAsns()` | `D2S_AUTOSCALE_MIN_ASNS` | **`30`** | Sybil floor for Phase 2 → 3 |
| `pushOnlyLeases()` | `D2S_PUSH_ONLY_LEASES` | **`true`** | HTTP `POST /v1/replays/lease` returns `403 push_only` |
| `maxProvisionalChain()` | `D2S_MAX_PROVISIONAL_CHAIN` | **`5`** | Cap unverified chained runs |
| `hcGraceMs()` | `D2S_HC_GRACE_MS` | **`60000`** | 60s HC disconnect grace |
| `hcStrikeLimit()` | `D2S_HC_STRIKE_LIMIT` | **`3`** | Strikes in 30d → 7d ranked restriction |
| `hcIdleTailTicks()` | `D2S_HC_IDLE_TAIL_TICKS` | **`180`** | 6s standing still at 30 Hz |
| `stickySeedMinPlayMs()` | `D2S_STICKY_SEED_MIN_PLAY_MS` | **`180000`** | 3 min unpaused play unlocks Act 1 seed |
| `paceMinHz()` | `D2S_PACE_MIN_HZ` | **`21`** | Slow-motion floor (70% of 30 Hz) |
| `paceMaxHz()` | `D2S_PACE_MAX_HZ` | **`33`** | Speedhack ceiling (110% of 30 Hz) |
| `microPauseMs()` | `D2S_MICRO_PAUSE_MS` | **`1500`** | Pauses shorter than this count as micro-pauses |
| `microPauseMaxPerMin()` | `D2S_MICRO_PAUSE_MAX_PER_MIN` | **`4`** | Ranked Terror micro-pause shadow-flag ceiling |
| `upstreamLbUrl()` | `D2S_UPSTREAM_LB_URL` | `'https://api.d2survivors.lol'` | Strict SSRF allowlist target for Legacy Claim |
| `REPLAY_LOCK` | *(loaded from `replay.lock.json`)* | frozen object | `{ build, replayCommit, workerSha256, protocolSha256, guardsSha256, lockId }` |

> **Clean Hard Cutover:** Legacy HTTP run endpoints (`POST /v1/run/:mode/{start,batch,end}`) are **removed** at Gate 3 (return `426 { error: 'ws_required' }` — no `D2S_ALLOW_LEGACY_HTTP_RUNS` toggle).

---

## 4. Frozen Rate-Limit Presets (`d2-private-server/src/rate-limit.ts`)

Keep existing presets (`oauth`, `invite`, `key`, `claim`, `lease`, `batch`, `attest`, `appeal`) and add:
- `ws_connect`: `{ limit: 30, windowMs: 60_000, burst: 10 }`
- `epoch_commit`: `{ limit: 20, windowMs: 60_000, burst: 6 }`
- `offer_seed`: `{ limit: 60, windowMs: 60_000, burst: 15 }`
- `town_action`: `{ limit: 120, windowMs: 60_000, burst: 25 }`
- `legacy_lookup`: `{ limit: 20, windowMs: 60_000, burst: 10 }`
- `legacy_start`: `{ limit: 10, windowMs: 3_600_000, burst: 5 }`
- `legacy_verify`: `{ limit: 12, windowMs: 60_000, burst: 2 }`

---

## 5. Frozen Wire Protocol (`ws-game-protocol.ts` & `ws-game-protocol.js`)

Byte/behavior parity enforced by `check-repo-sync.ts`.

### Constants
```ts
export const WS_GAME_PATH = '/ws-game';
export const WS_SIGNAL_PATH = '/ws-signal';
export const WS_PROTO_VERSION = 1;
export const WS_MAX_FRAME_BYTES = 256 * 1024;          // 256 KiB compressed/text frame cap
export const WS_MAX_DECOMPRESSED_BYTES = 1024 * 1024;  // 1 MiB decompressed cap (zip-bomb safe)
export const WS_GZIP_PREFIX = 0x01;
export const WS_KEEPALIVE_MS = 25_000;
export const WS_AUTH_TIMEOUT_MS = 5_000;
export const EPOCH_TICKS = 300;                        // 10s at 30 Hz
```

### Message Envelopes
Every JSON message carries `{ v: 1, type: string, reqId?: string, ...payload }`.

- **Client → Server (`CLIENT_TYPES`):**
  - `auth`: `{ token: string, build: string, lockId: string, engineFamily: 'browser' | 'electrobun' }`
  - `run_start`: `{ mode: 'softcore' | 'hardcore', cls: string, kind: string, difficulty: string, tier: number, dataHash: string }`
  - `epoch_commit`: `{ runId: string, epochIdx: number, act: number, tickStart: number, tickEnd: number, turnsB64: string, turnsHash: string, checkpoints: unknown[], actCompleted?: boolean, tamperSignals?: Record<string, unknown> }`
  - `offer_commit`: `{ runId: string, seq: number, tick: number, turnsHash: string }`
  - `pause_start`: `{ runId: string, reason: 'menu' | 'hidden' | 'panel' }`
  - `pause_end`: `{ runId: string }`
  - `run_finish`: `{ runId: string, endReason: 'won' | 'death' | 'quit' | 'left', claimedSummary: { gold: number, essences: Record<string, number>, xp: number, level: number, tier: number, items: unknown[], clearTime?: number }, tamperSignals?: Record<string, unknown> }`
  - `town_action`: `{ mode: 'softcore' | 'hardcore', clientRev: number, action: string, payload: Record<string, unknown> }`
  - `worker_ready`: `{ maxConcurrent: number, engineFamily: 'browser' | 'electrobun' }`
  - `verify_verdict`: `{ lease: string, verdict: Record<string, unknown> }`
  - `verify_drop`: `{ lease: string, reason: string }`

- **Server → Client (`SERVER_TYPES`):**
  - `auth_ok`: `{ accountId: string, build: string, lockId: string, serverTime: number }`
  - `run_start_ack`: `{ runId: string, save: Record<string, unknown>, saveRev: number, seed0: number, epochTicks: 300, pauseBudgetMs: 600000 }`
  - `epoch_seed`: `{ runId: string, epochIdx: number, nextSeed: number, nextActSeed?: number }`
  - `offer_seed`: `{ runId: string, seq: number, seed: number }`
  - `pause_ack`: `{ runId: string, paused: boolean, serverPauseMs: number, pauseBudgetLeftMs: number }`
  - `run_queued`: `{ runId: string, saveRev: number, provisionalDepth: number }`
  - `run_finalized`: `{ runId: string, outcome: 'pass' | 'fail', saveRev: number, ranked: boolean }`
  - `save_restored`: `{ mode: 'softcore' | 'hardcore', save: Record<string, unknown>, saveRev: number, reason: string }`
  - `town_ack`: `{ mode: 'softcore' | 'hardcore', save: Record<string, unknown>, saveRev: number, craftSession?: Record<string, unknown> }`
  - `verify_job`: `{ lease: string, job: Record<string, unknown>, due: number }`
  - `hc_grace`: `{ runId: string, deadline: number, strikes30d: number }`
  - `error`: `{ code: string, message: string, retryAfter?: number }`

Export `validateClientEnvelope(raw: unknown): { ok: true, msg: ClientMessage } | { ok: false, error: string }`.

---

## 6. Frozen `@d2s/replay` Exports & `replay.lock.json`

### Package Exports (`/Users/smurf/games/d2-replay/package.json`)
```json
{
  "exports": {
    ".": "./src/index.ts",
    "./bun-pool": "./src/runtimes/bunPool.ts",
    "./browser-worker": "./dist/browser-worker.js",
    "./idle-tail": "./src/runner/replay/idleTail.ts",
    "./guards": "./src/sim/anticheatGuards.ts"
  }
}
```

### `replay.lock.json` (Identical in `d2-private-server` & `d2-survivors-web`)
```json
{
  "build": "20261224.1-fork.1",
  "replayCommit": "<short-sha-of-d2-replay>",
  "workerSha256": "<sha256-of-d2-replay/dist/browser-worker.js>",
  "protocolSha256": "<sha256-of-ws-game-protocol>",
  "guardsSha256": "<sha256-of-anticheatGuards.ts-or-null-in-M1>",
  "lockId": "<build>-<replayCommit>-<workerSha256.slice(0,12)>"
}
```
