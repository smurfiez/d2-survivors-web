# Wave 4 — Milestone 2 Lockstep `d2/bot` Exploit Kills in Shared TypeScript (`20261224.1-fork.2`)

> **Zero Regex Patching!** Because both `d2-survivors-web` (`src/game/`) and `d2-replay` (`src/sim/`) run on unminified upstream TypeScript source, all Milestone 2 guards are implemented directly in strongly-typed TypeScript with byte-parity enforced by `check-repo-sync.ts`.  
> **3 parallel cards** with disjoint Write Scopes.

---

## Card `W4A-sim-guards`

- **Repos:** `/Users/smurf/games/d2-replay` + `/Users/smurf/games/d2-survivors-web`
- **Write Scope:**
  - `d2-replay/src/sim/anticheatGuards.ts` *(new)*
  - `d2-replay/src/sim/Game.ts` *(only movement input + `screenActs` hook points)*
  - `d2-replay/tests/simGuards.test.ts` *(new)*
  - `d2-survivors-web/src/game/anticheatGuards.ts` *(byte-identical copy)*
  - `d2-survivors-web/src/game/Game.ts` *(same 2 hook points + strip `globalThis.__d2game` in prod)*
  - `d2-survivors-web/tests/simGuards.test.ts` *(new)*
- **DO NOT TOUCH:** `d2-replay/src/runner/replay/play.ts`, `d2-survivors-web/src/game/online/run.ts`, `d2-private-server/*`

### Implementation Steps
1. Create byte-identical `anticheatGuards.ts` in both repos exporting:
   - `clampMoveVector(move: { x: number; y: number }): { x: number; y: number }`:
     - Maps non-finite (`NaN`/`Infinity`) to `{ x: 0, y: 0 }`.
     - If `Math.hypot(x, y) > 1`, normalizes `(x / len, y / len)`.
   - `isIllegalMoveVector(move: { x: number; y: number }): boolean`:
     - Returns `true` if `!Number.isFinite(x) || !Number.isFinite(y) || Math.hypot(x, y) > 1.01` (`adaptivehack` detection!).
   - `createScreenGuard()`:
     - Tracks `{ activeModal: 'levelUp' | 'boons' | null, pendingPicks: number }`.
     - `open(modal, picks)`: sets active modal & positive pick count.
     - `close()`: clears active modal and `pendingPicks = 0`.
     - `consume(screen, call)`: returns `{ ok: true }` only when `screen === activeModal && pendingPicks > 0`; otherwise returns `{ ok: false, fault: 'stale_screen_cmd' }` (`live_levelup` detection!).
   - `stripDebugHandles(globalObj: Record<string, unknown>, isProd: boolean)`: removes `__d2game` in production builds.
2. Wire the 2 clean TypeScript hook calls in `Game.ts` (both repos):
   - Movement step: clamp client input with `clampMoveVector`; during replay mode record `fault: 'illegal_move'` if `isIllegalMoveVector` triggers on a logged turn.
   - `screenActs` (`levelUp` / `boons`): gate through `screenGuard`; during replay mode record `fault: 'stale_screen_cmd'` on stale calls.
   - In `d2-survivors-web/src/game/Game.ts`: call `stripDebugHandles(globalThis, !import.meta.env.DEV)`.
3. Write `tests/simGuards.test.ts` in both repos testing `clampMoveVector`, `isIllegalMoveVector` (`{ x: 2, y: 0 }`, `NaN`), `createScreenGuard` stale pick after modal close, and `stripDebugHandles`.

### Verify
```bash
cd /Users/smurf/games/d2-replay && bun run typecheck && bun test tests/simGuards.test.ts
cd /Users/smurf/games/d2-survivors-web && npx tsc && npx vitest run tests/simGuards.test.ts
```

---

## Card `W4B-offer-epoch-seeds`

- **Repos:** `/Users/smurf/games/d2-replay` + `/Users/smurf/games/d2-survivors-web`
- **Write Scope:**
  - `d2-replay/src/runner/replay/play.ts`
  - `d2-replay/src/online/replayJob.ts`
  - `d2-replay/tests/offerEpochSeeds.test.ts` *(new)*
  - `d2-survivors-web/src/game/online/run.ts`
  - `d2-survivors-web/online/src/replayJob.ts`
  - `d2-survivors-web/tests/offerEpochSeeds.test.ts` *(new)*
- **DO NOT TOUCH:** `anticheatGuards.ts`, `Game.ts`, `d2-private-server/*`

### Implementation Steps
1. Extend `ReplayJob` & `ReplayVerdict` identically in both `replayJob.ts` files:
   - `ReplayJob`: add optional `epochSeeds?: Record<number, { seed: number; turnsHash: string }>` and `offerSeeds?: Record<number, { tick: number; seed: number; turnsHash: string }>`.
   - `ReplayVerdict`: add `faults: string[]` (`'illegal_move' | 'stale_screen_cmd' | 'offer_seed_mismatch' | 'epoch_seed_mismatch'`), `essences: Record<string, number>` (simulated essence deltas during the run, killing `ADD_ESSENCE_EXPR`), and `goldDelta: number`.
2. **Client (`d2-survivors-web/src/game/online/run.ts`):**
   - Route online run streaming over `window.d2app.wsRun` (10s / 300-tick `commitEpoch`, rotating act shard/spawn sub-seed from server `epoch_seed`; `requestOfferSeed(seq, tick, turnsHash)` before rolling level-up/boon offers; `finishRun` with structured `claimedSummary` containing `{ gold, essences, xp, level, tier, items }`).
3. **Replay Runner (`d2-replay/src/runner/replay/play.ts`):**
   - Consume `job.epochSeeds[epochIdx]` at every 300-tick epoch boundary; emit `'epoch_seed_mismatch'` into `verdict.faults` if missing or `turnsHash` differs.
   - Consume `job.offerSeeds[seq]` before rolling level-up/boon offers; emit `'offer_seed_mismatch'` if missing or `tick`/`turnsHash` differs.
   - Collect any `'illegal_move'` / `'stale_screen_cmd'` faults from `Game` into `verdict.faults`.
   - Track exact simulated `essences` delta map and `goldDelta` between start save and end save and attach to `verdict`.
4. Write `tests/offerEpochSeeds.test.ts` in both repos verifying clean match passes with `faults: []`, while missing/tampered `offerSeeds`, tampered `epochSeeds`, and forged essence deltas trigger expected faults/deltas.

### Verify
```bash
cd /Users/smurf/games/d2-replay && bun run typecheck && bun test tests/offerEpochSeeds.test.ts
cd /Users/smurf/games/d2-survivors-web && npx tsc && npx vitest run tests/offerEpochSeeds.test.ts
```

---

## Card `W4C-server-m2-verdict`

- **Repo:** `/Users/smurf/games/d2-private-server`
- **Write Scope:**
  - `src/replay/job.ts`
  - `src/replay/claim.ts`
  - `test/m2-verdict.test.ts` *(new)*
- **DO NOT TOUCH:** `d2-replay/*`, `d2-survivors-web/*`, `src/api/ws-runs.ts`

### Implementation Steps
1. Update `src/replay/job.ts` (`buildJob(db, runId)`):
   - Query `run_epochs` ordered by `epoch_idx` and `run_offer_seeds` ordered by `seq`, attaching `epochSeeds` and `offerSeeds` to the assembled `ReplayJob`.
2. Update `src/replay/claim.ts` (`verdictSaveMismatch` / verdict judging):
   - **Hard-reject** any run whose `verdict.faults` is non-empty (`illegal_move`, `stale_screen_cmd`, `offer_seed_mismatch`, `epoch_seed_mismatch`), recording the exact fault codes in `runs.server_flags_json` and triggering atomic `lineage.ts` rollback!
   - Cross-check `verdict.essences` and `verdict.goldDelta` against `runs.claimed_summary_json`; hard-reject any excess essence or gold claim (`forged_essence_delta` / `forged_gold_delta`).
3. Write `test/m2-verdict.test.ts` testing each fault code and essence/gold discrepancy triggers hard refusal + lineage rollback.

### Verify
```bash
cd /Users/smurf/games/d2-private-server && bun test test/m2-verdict.test.ts
```

---

## Gate 4 (Milestone 2 Gate — `20261224.1-fork.2`)

1. Bump `D2S_BUILD` default in `d2-private-server/src/config.ts` → `'20261224.1-fork.2'`.
2. Add `anticheatGuards.ts` byte-parity check to `d2-private-server/bin/check-repo-sync.ts`.
3. Rebuild `@d2s/replay/browser-worker` and run `bun run bin/sync-replay-lock.ts` to update `replay.lock.json` across both repos.
4. Run full verification:
   ```bash
   cd /Users/smurf/games/d2-replay && bun run typecheck && bun test
   cd /Users/smurf/games/d2-private-server && bun run typecheck && bun test && bun run bin/check-repo-sync.ts
   cd /Users/smurf/games/d2-survivors-web && npx tsc && npx vitest run tests/simGuards.test.ts tests/offerEpochSeeds.test.ts
   ```
**Milestone 2 Pass Criteria:** All 5 `d2/bot` exploit classes (`adaptivehack`, `live_levelup`, `ADD_ESSENCE_EXPR`, offer-peeking, epoch-peeking) are hard-rejected end-to-end and `check-repo-sync.ts` reports 0 drift.
