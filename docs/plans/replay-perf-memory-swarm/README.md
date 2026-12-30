# OpenCode (`deepseek1214flash`) Swarm Plan — `d2-replay` Memory (`−75%`) & 10k-Tick Speed (`2×+`)

Target repo: `/Users/smurf/games/d2-replay` (branch: `feat/replay-perf-v2` off `main` @ `d94a37e`).
Companion sync at Final Gate only: `/Users/smurf/games/d2-private-server` & `/Users/smurf/games/d2-survivors-web` (`replay.lock.json` via `sync-replay-lock.ts`).

---

## 1. Baseline & Targets (Measured on Mac M-series, Bun `1.4.2`)

| Metric | Current `main` (`d94a37e`) | Target After Plan |
| :--- | ---: | ---: |
| 10k-tick total wall (`29,844` ticks across 3 jobs) | `5,348 ms` (`5,580 t/s` · `186× RT`) | **`<= 2,800 ms`** (`>= 10,500 t/s` · `>= 350× RT`) |
| Peak RSS (full local D2 dir, 10k warm) | `604–849 MB` (`ext=131 MB`, `ab=106 MB`) | **`<= 200 MB`** (`ext <= 20 MB`, `ab <= 15 MB`) |
| Peak RSS (minimal 12-JSON prod dir, 10k warm) | `363 MB` | **`<= 180 MB`** |
| Bit-exact oracle parity (5 short + 3 × 10k jobs) | 100% SHA-256 match | **100% SHA-256 match (zero diff)** |

---

## 2. Parallel Card Index & Disjoint Write Scopes

All 4 cards are **100% file-disjoint** inside `/Users/smurf/games/d2-replay` and can run concurrently in separate `git worktree`s:

| Card | File | Write Scope (STRICT — no other files) | Primary Impact |
| :--- | :--- | :--- | :--- |
| **P1** | [card-p1-drawless-pixi-memory.md](./card-p1-drawless-pixi-memory.md) | `src/runner/replay/drawlessPlugin.ts` (new), `src/runner/replay/pixiDrawless.ts`, `src/runner/replay/staticLoader.ts`, `src/runner/replay/bench.ts`, `src/runner/replay/play.ts`, `src/runner/harness/headless/env.ts`, `src/runtimes/bunPoolWorker.ts`, `scripts/build-aot.ts` (new), `tests/drawlessMemory.test.ts` (new) | **−70–80% RSS** (`pixi.js` Bun alias + zero PNG/visual JSON loads + cached read-only JSON + `advanceSync` zero-Promise tick clock) |
| **P2** | [card-p2-scenery-spatial-grid.md](./card-p2-scenery-spatial-grid.md) | `src/sim/scenery.ts`, `tests/sceneryGridParity.test.ts` (new) | **−14–15% CPU** (static obstacle spatial grid replacing O(E×O) scans in `aroundProps`, `collide`, `pushOut`, `blocked`) |
| **P3** | [card-p3-grid-enemies-hotloop.md](./card-p3-grid-enemies-hotloop.md) | `src/sim/grid.ts`, `src/sim/enemies.ts` | **−8–10% CPU** (reused `SpatialGrid.table`, incremental bounds, clamped inner loop, `mounts.size` fast path) |
| **P4** | [card-p4-corpses-pickups-allocs.md](./card-p4-corpses-pickups-allocs.md) | `src/sim/effects.ts`, `src/sim/pickups.ts`, `src/sim/Game.ts` | **−6–10% CPU** (remove `delete c.lying`, drawless visual short-circuits in `updateCorpses`/`updatePickups`, in-place compaction replacing hot `.filter()`) |

---

## 3. Universal `deepseek1214flash` Guardrails (Pass to Every Card)

1. **Bit-exact determinism is law:** NEVER change RNG call count/order (`simRandom()`), NEVER change floating-point evaluation order on positions/damage/HP/XP/gold, NEVER skip `animateCast` or `classArt.ready()` or any gameplay state mutation.
2. **Never edit `src/sim/anticheatGuards.ts`:** Must stay byte-identical with `d2-survivors-web/src/game/anticheatGuards.ts`.
3. **Never edit files outside your card's Write Scope.**
4. **Every card MUST verify BOTH oracles before reporting done:**
   ```bash
   cd <worktree>
   bun run typecheck && bun test
   D2S_D2_DIR="/Users/smurf/Library/Application Support/D2 Survivors/d2" \
     bun run src/runner/replay/bench.ts --dir work/golden-replays --runner static --against work/baseline-oracle.json --runs 1 --mode jit
   D2S_D2_DIR="/Users/smurf/Library/Application Support/D2 Survivors/d2" \
     bun run src/runner/replay/bench.ts --dir work/bench-10k --runner static --against work/bench-10k-oracle.json --runs 1 --mode jit
   ```
   *(Note: symlink `work` from `/Users/smurf/games/d2-replay/work` into each worktree so `work/golden-replays`, `work/bench-10k`, and both oracle JSONs are available without copying.)*

---

## 4. Orchestrator Worktree Spawn & Merge Runbook

```bash
cd /Users/smurf/games/d2-replay
git checkout -b feat/replay-perf-v2 main

for card in p1 p2 p3 p4; do
  git worktree add -b "perf/$card" "/tmp/d2-replay-$card" feat/replay-perf-v2
  ln -s /Users/smurf/games/d2-replay/node_modules "/tmp/d2-replay-$card/node_modules"
  ln -s /Users/smurf/games/d2-replay/work "/tmp/d2-replay-$card/work"
done
```

Launch 4 parallel OpenCode (`deepseek1214flash`) workers, each given **only** this `README.md` + its single `card-pN-*.md` file and working inside `/tmp/d2-replay-pN`.

### Merge & Final Gate

```bash
cd /Users/smurf/games/d2-replay
for card in p1 p2 p3 p4; do
  git merge --no-ff "perf/$card" -m "perf(replay): merge $card"
  git worktree remove --force "/tmp/d2-replay-$card"
  git branch -d "perf/$card"
done

# 1. Rebuild locked browser worker + run full tests
bun run src/runtimes/buildRuntimes.ts
bun run typecheck && bun test

# 2. Verify 100% parity + measure final 10k-tick JIT & AOT speed + RSS
export D2S_D2_DIR="/Users/smurf/Library/Application Support/D2 Survivors/d2"
bun run src/runner/replay/bench.ts --dir work/golden-replays --runner static --against work/baseline-oracle.json --runs 3 --mode jit --report work/bench-short-v2.json
bun run src/runner/replay/bench.ts --dir work/bench-10k --runner static --against work/bench-10k-oracle.json --runs 2 --mode jit --report work/bench-10k-jit-v2.json
bun run scripts/build-aot.ts && ./work/d2-replay-aot-v2 --dir work/bench-10k --runner static --against work/bench-10k-oracle.json --runs 2 --mode aot --report work/bench-10k-aot-v2.json

# 3. Verify minimal 12-JSON prod directory (no PNGs/ui/tiles/gear) still matches 100%
TMPD2=$(mktemp -d /tmp/d2-min12-XXXXXX)
for f in classes.json hirelings.json items.json itemstats.json missiles.json monster-catalog.json monster-missiles.json monsters.json scenery.json timings.json tristram.json warlock.json; do
  ln -s "$D2S_D2_DIR/$f" "$TMPD2/$f"
done
D2S_D2_DIR="$TMPD2" bun run src/runner/replay/bench.ts --dir work/bench-10k --runner static --against work/bench-10k-oracle.json --runs 2 --mode jit --report work/bench-10k-min12-v2.json
rm -rf "$TMPD2"

# 4. Sync replay.lock.json across d2-private-server and d2-survivors-web (after committing d2-replay)
cd /Users/smurf/games/d2-private-server && bun run bin/sync-replay-lock.ts && bun run bin/check-repo-sync.ts && bun test
```

### Final Acceptance Criteria
- [ ] `bun run typecheck` & `bun test` green (0 failures)
- [ ] Both `work/baseline-oracle.json` (5 jobs) and `work/bench-10k-oracle.json` (29,844 ticks) match **100% bit-exact** under full D2 dir AND minimal 12-JSON dir, in BOTH JIT and AOT
- [ ] Peak RSS `<= 200 MB` on 10k warm runs (down from `604–849 MB`)
- [ ] 10k total wall `<= 2,800 ms` / `>= 10,000 ticks/s` (down from `5,348 ms` / `5,580 ticks/s`)
- [ ] `check-repo-sync.ts` reports `26/26 checks clean`
