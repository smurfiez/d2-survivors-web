# Wave 0 — Bun Foundation, Frozen Contracts & Synthetic Golden Oracle

> **Run Order:**
> 1. **Wave 0 Integrator** runs once sequentially (freezes `00-contracts.md` files).
> 2. **`W0A-oracle-synth`** and **`W0B-bun-auth-db`** run in parallel in separate repos (`d2-replay` and `d2-private-server`).
> 3. **Gate 0** freezes `d2-replay/work/baseline-oracle.json` and validates `bun test`.

---

## Wave 0 Integrator Pass (Sequential — Before Fan-Out)

**Repos & Write Scope:**
- `/Users/smurf/games/d2-private-server/package.json` & `tsconfig.json`
- `/Users/smurf/games/d2-private-server/src/db.ts` *(new, ported from `src/db.mjs` onto `bun:sqlite`)*
- `/Users/smurf/games/d2-private-server/src/config.ts` *(new, ported from `src/config.mjs` + all Contract 0.2 getters)*
- `/Users/smurf/games/d2-private-server/src/rate-limit.ts` *(new, ported from `src/rate-limit.mjs` + Contract 0.3 presets)*
- `/Users/smurf/games/d2-private-server/src/ws-game-protocol.ts` *(new — Contract 0.4)*
- `/Users/smurf/games/d2-survivors-web/tools/browser/shim/ws-game-protocol.js` *(new — JS equivalent of Contract 0.4)*

**Checklist:**
1. Update `d2-private-server/package.json`: add `"@d2s/replay": "file:../d2-replay"`, add scripts `"start:bun": "bun run src/index.ts"`, `"test:bun": "bun test"`, `"typecheck": "tsc --noEmit"` (keep `"test": "node --test test/"` intact until Gate 2 hard cutover). Add minimal `tsconfig.json` (`"types": ["bun"]`, `"noEmit": true`, `"moduleResolution": "bundler"`).
2. Write `src/db.ts` using `import { Database } from 'bun:sqlite';` implementing every table, column, index, WAL pragma, and `withImmediateTx` from `00-contracts.md` §2.
3. Write `src/config.ts` implementing every env getter from `00-contracts.md` §3 (30 Hz calibrated: `hcIdleTailTicks = 180`, `paceMinHz = 21`, `paceMaxHz = 33`, `stickySeedMinPlayMs = 180000`, `microPauseMs = 1500`, `microPauseMaxPerMin = 4`, `adjudicateTopK = 100`, `verifyMaxDuty = 0.35`, `autoscaleMinAsns = 30`, `pushOnlyLeases = true`).
4. Write `src/rate-limit.ts` with all existing + Contract 0.3 presets.
5. Write `ws-game-protocol.ts` and `tools/browser/shim/ws-game-protocol.js` with `validateClientEnvelope()` and all Contract 0.4 constants.

---

## Card `W0A-oracle-synth`

- **Repo:** `/Users/smurf/games/d2-replay`
- **Write Scope:**
  - `scripts/gen-golden.ts` *(new)*
  - `src/runner/replay/bench.ts` *(new)*
  - `tests/bench.test.ts` *(new)*
  - `.gitignore` *(ensure `work/` is ignored)*
- **DO NOT TOUCH:** `src/sim/*`, `src/online/*`, `src/runner/replay/play.ts`, `src/runner/replay/kit.ts`
- **Context:** Local D2 extracted assets exist at `/Users/smurf/Library/Application Support/D2 Survivors/d2` (override via `D2S_D2_DIR`). We need deterministic **synthetic multi-act golden `ReplayJob` files** generated locally via the existing headless harness (`src/runner/harness/headless/boot.ts` + `src/runner/harness/driver.ts`) — zero SSH or prod DB required.

### Implementation Steps
1. Create `scripts/gen-golden.ts`:
   - Reads `D2S_D2_DIR` (default `"/Users/smurf/Library/Application Support/D2 Survivors/d2"`).
   - Uses existing `loader()` + `boot()` + `driver.ts` + `TurnWriter` to record **5 deterministic multi-act synthetic `ReplayJob` JSON files** into `work/golden-replays/` covering:
     1. `sc-amazon-act1-2.job.json` (Softcore Amazon, 2 acts, level-ups + item equips)
     2. `sc-sorceress-act1.job.json` (Softcore Sorceress, caster missiles/zones/rings)
     3. `hc-barbarian-death.job.json` (Hardcore Barbarian, `afkFrom: 1` leading to death + tail)
     4. `sc-necromancer-summons.job.json` (Softcore Necromancer, minions + corpses)
     5. `sc-paladin-terror.job.json` (Softcore Paladin, Terror tier run)
   - Each job JSON must conform to `ReplayJob` in `src/online/replayJob.ts` with `build: '20261224.1'` and valid batch `turns` + `sum` checkpoints.
2. Create `src/runner/replay/bench.ts`:
   - CLI flags:
     - `--dir <dir>` (default `work/golden-replays`)
     - `--runs <N>` (default `1`)
     - `--trace` (hash every tick's world checksum into a per-job `traceSha256`)
     - `--write-oracle <path>` (writes `{ version: 1, build, jobs: { [id]: { agreed, died, gold, xp, ticks, items, traceSha256 } } }`)
     - `--against <path>` (compares every field + `traceSha256` against oracle; **exits 1** on any 1-bit mismatch and prints the exact first diverging job/field)
     - `--mode <node|jit|aot>` (labels report JSON)
     - `--report <path>` (optional JSON report with `runtime`, `bunVersion`, per-job `wallMs`, `bootMs`, `ticksPerSec`, `maxRssMB`)
     - `--runner <vite|static>` (default `vite` in Wave 0; `static` enabled in Wave 1)
   - Uses `process.hrtime.bigint()` for wall time and prints a compact summary table.
3. Create `tests/bench.test.ts`:
   - Export pure `compareOracle(actual, expected)` from `bench.ts` and test:
     - Identical verdicts + `traceSha256` pass with 0 diffs.
     - Single-bit change in `traceSha256`, `gold`, `xp`, `died`, or `items` fails loudly naming the job ID and field.
4. Ensure `work/` is listed in `.gitignore`.

### Common Pitfalls
- Do NOT hardcode `/Users/smurf` without falling back to `process.env.D2S_D2_DIR` and `path.join(os.homedir(), 'Library/Application Support/D2 Survivors/d2')`.
- Set `D2S_PUBLIC_DIR` to `path.join(repoRoot, 'public')` when running `gen-golden.ts`.

### Verify
```bash
cd /Users/smurf/games/d2-replay && bun run typecheck && bun test tests/bench.test.ts
```

---

## Card `W0B-bun-auth-db`

- **Repo:** `/Users/smurf/games/d2-private-server`
- **Write Scope:**
  - `src/auth/better.ts` *(new — ported from `src/auth/better.mjs`)*
  - `test/bun-foundation.test.ts` *(new)*
- **DO NOT TOUCH:** `src/db.ts`, `src/config.ts`, `src/rate-limit.ts`, `src/ws-game-protocol.ts`, existing `.mjs` files

### Implementation Steps
1. Create `src/auth/better.ts` porting `src/auth/better.mjs` to `bun:sqlite`:
   - `import { Database } from 'bun:sqlite';`
   - `openAuthDatabase(path = DB_PATH)` opens `new Database(path)` and runs `db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;')`.
   - Pass `database: authDb` to `betterAuth(...)` with `google`, `discord`, and `passkey({ rpID: base.hostname, rpName: 'D2 Survivors', origin: base.origin })`.
   - Preserve memoized `ensureAuthSchema()` with error-retry reset and `assertAuthSecret()`.
2. Create `test/bun-foundation.test.ts` using `import { describe, test, expect } from 'bun:test'`:
   - Opens `openDb(':memory:')` and verifies all Wave 0 tables (`sticky_act1_seeds`, `run_epochs`, `run_offer_seeds`, `craft_sessions`, `legacy_claim_challenges`, `legacy_claims`, `legacy_run_snapshots`) and new columns (`saves.save_rev`, `runs.server_pause_ms`, `runs.measured_hz`, `runs.hc_idle_tail_result`, `item_states.provenance_id`, `replay_votes.ip_subnet`, etc.) exist.
   - Verifies `withImmediateTx()` commits on success and rolls back completely on throw.
   - Verifies `ensureAuthSchema()` initializes Better Auth + passkey tables cleanly on an in-memory/temp `bun:sqlite` DB.
   - Verifies `config.ts` frozen 30 Hz defaults (`hcIdleTailTicks() === 180`, `paceMinHz() === 21`, `paceMaxHz() === 33`, `adjudicateTopK() === 100`, `pushOnlyLeases() === true`).
   - Verifies `validateClientEnvelope()` accepts valid Wave 0 messages (`auth`, `run_start`, `epoch_commit`, `pause_start`, `pause_end`, `town_action`) and rejects unknown types, bad protocol version, and malformed shapes.

### Common Pitfalls
- `bun:sqlite` does **not** have `db.pragma('journal_mode = WAL')` — always use `db.exec('PRAGMA ...')`.
- Test with a temp directory (`mkdtempSync`) for `openAuthDatabase`, not `:memory:`, if Better Auth inspects file paths — clean it up in `afterEach`.

### Verify
```bash
cd /Users/smurf/games/d2-private-server && bun test test/bun-foundation.test.ts
```

---

## Gate 0 (Integrator Verification)

Run sequentially after merging `W0A` and `W0B`:
```bash
# 1. Generate 5 local synthetic golden runs and freeze baseline-oracle.json
cd /Users/smurf/games/d2-replay
bun run scripts/gen-golden.ts
bun run src/runner/replay/bench.ts \
  --dir work/golden-replays \
  --trace \
  --write-oracle work/baseline-oracle.json \
  --report work/baseline-node.json \
  --mode node

# 2. Verify oracle self-check passes 100%
bun run src/runner/replay/bench.ts \
  --dir work/golden-replays \
  --trace \
  --against work/baseline-oracle.json

# 3. Verify server Bun foundation + legacy Node tests both pass
cd /Users/smurf/games/d2-private-server
bun test test/bun-foundation.test.ts && npm test
```
**Gate 0 Pass Criteria:** `work/baseline-oracle.json` exists with 5 passing golden runs, self-check exits 0, and `bun test test/bun-foundation.test.ts` passes with 0 failures.
