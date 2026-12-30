# Card P4 — Drawless Visual Short-Circuits & Per-Tick Allocation Cleanup (`effects.ts`, `pickups.ts`, `Game.ts`)

## Write Scope (ONLY these files in `/Users/smurf/games/d2-replay`)
- `src/sim/effects.ts`
- `src/sim/pickups.ts`
- `src/sim/Game.ts` *(NEVER touch `src/sim/anticheatGuards.ts`!)*

## Problem Proven by `--cpu-prof`
- `Array.prototype.filter` — **2.0%**
- `updateCorpses` (`src/sim/effects.ts:826`) — **2.0%**
- `keepFinite` (`src/sim/finite.ts:39`, called from `Game.ts`) — **1.6%**
- `updatePickups` (`src/sim/pickups.ts:793`) — **1.4%**
- `compact` (`src/sim/Game.ts:13308`) — **0.9%**
- `stepWorld` (`src/sim/Game.ts:6296`) — **0.7%**

## Exact Implementation Steps

### 1. Optimize `src/sim/effects.ts` (`updateCorpses` & `runTimers`)
Read `src/sim/effects.ts` lines 820–900 AND `src/sim/checksum.ts` (to verify which `Corpse` fields are checksummed!):
1. **`updateCorpses(world, dt)` (lines 826–858):**
   - Replace `delete c.lying;` (line 849 — forces hidden-class dictionary mode de-opt!) with `c.lying = undefined;`!
   - Replace `for (const c of world.corpses)` with indexed loop `for (let i = 0; i < corpses.length; i++)`.
   - Under `if (!isDrawless())`: skip purely visual texture/alpha/zIndex/anchor updates:
     - `c.sprite.anchor.set(...)`
     - `c.sprite.texture = animFrame(...)`
     - `c.sprite.alpha = 1 - fade`
     - `if (c.floor && c.time >= played) c.sprite.zIndex = bodyZ(c.sprite.y);` *(ONLY skip `zIndex` if `checksum.ts` does NOT read `c.sprite.zIndex` — verify in `checksum.ts` first!)*
   - **KEEP 100% UNCHANGED:** `c.time`, `c.spent`, `c.fadeFrom`, `c.dead`, `c.played`, `c.direction`, `c.anim`, `c.lying = undefined`, and `SimMath.hypot` distance check!
2. **`runTimers(world)` (lines 865–885):**
   - Currently runs `.some(...)` + TWO `.filter(...)` passes allocating two new arrays whenever a timer is due!
   - Replace with a single indexed scan: first check if any timer has `t.at <= time` (early return with zero allocations when none are due!). When at least one is due, partition in-place in ONE pass (`due` scratch/local array + compact `world.timers` in place with `w` write pointer, `timers.length = w`), preserving exact timer execution order!

### 2. Optimize `src/sim/pickups.ts` (`updatePickups`)
Read `src/sim/pickups.ts` lines 785–890 AND verify `checksum.ts` pickup fields first!
- Under `if (!isDrawless())`: skip purely visual animation work inside `updatePickups` (e.g. bobbing/float sprite offset, shimmer/alpha/tint/scale, `animFrame` texture swaps, label redraws) while keeping ALL gameplay logic (pickup `x`/`y`, magnet velocity, `age`/`ttl`, pickup collection radius, gold/gem/potion/item collection, `p.dead`, `simRandom()` calls) **100% bit-identical**!
- Use indexed loop instead of `for..of` / `.filter()` where hot.

### 3. Optimize `src/sim/Game.ts` (`compact` & Per-Tick `.filter()` Allocations)
Read `src/sim/Game.ts` around `stepWorld` (line ~6296) and `compact` (line ~13308):
1. Check `compact()` (`line 13308`) and all per-tick `.filter((x) => !x.dead)` calls in `stepWorld`!
   - Replace `arr = arr.filter((x) => !x.dead)` on hot entity arrays (`enemies`, `projectiles`, `rings`, `zones`, `missiles`, `hostileMissiles`, `minions`, `pickups`, `corpses`, `slashes`, `flashes`, etc.) with an in-place order-preserving compaction helper:
     ```ts
     function compactInPlace<T extends { dead?: boolean }>(list: T[]): void {
       let w = 0;
       for (let i = 0; i < list.length; i++) {
         const item = list[i];
         if (!item.dead) {
           if (w !== i) list[w] = item;
           w++;
         }
       }
       list.length = w;
     }
     ```
   - **CRITICAL:** Only use `compactInPlace` when nothing holds a snapshot reference to the old array expecting it to stay unmutated (verify each call site carefully!).
2. Check if `stepWorld` calls any purely visual HUD/camera/lighting/weather/particle/damage-number syncs that are not yet gated by `isDrawless()` — gate ONLY verified visual-only calls (NEVER `animateCast`, `classArt.ready()`, `world.rng`, `world.time`, or any `checksum.ts` field!).

## Verification
```bash
bun run typecheck && bun test
D2S_D2_DIR="/Users/smurf/Library/Application Support/D2 Survivors/d2" bun run src/runner/replay/bench.ts --dir work/golden-replays --runner static --against work/baseline-oracle.json --runs 1 --mode jit
D2S_D2_DIR="/Users/smurf/Library/Application Support/D2 Survivors/d2" bun run src/runner/replay/bench.ts --dir work/bench-10k --runner static --against work/bench-10k-oracle.json --runs 1 --mode jit
```
**100% SHA-256 oracle match required on all 8 jobs (5 short + 3 × 10k).**
