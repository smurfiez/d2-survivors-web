# Card P2 — Static Spatial Grid for `scenery.ts` Obstacles (`#1` CPU Hotspot: `17.4%`)

## Write Scope (ONLY these files in `/Users/smurf/games/d2-replay`)
- `src/sim/scenery.ts`
- `tests/sceneryGridParity.test.ts` *(new)*

## Problem Proven by `--cpu-prof`
`src/sim/scenery.ts` is the **#1 CPU consumer** in 10,000-tick replays (`17.4%` total self-time):
- `aroundProps` (`src/sim/scenery.ts:1694`) — **7.3%**
- `layout` (`src/sim/scenery.ts:1196`) — **3.3%**
- `heldByProps` (`src/sim/scenery.ts:99`) — **2.7%**
- `pushOut` (`src/sim/scenery.ts:2091`) — **2.1%**
- `collide` (`src/sim/scenery.ts:1775`) — **2.0%**

Why:
1. Both `aroundProps()` and `collide()` **linear-scan every obstacle in `this.obstacles`** for every monster on every tick (`O(enemies × obstacles)`).
2. `aroundProps()` allocates `{ x, y }` (`straight`), a closure `room = (o) => ...`, `this.obstacles.filter(...)` (`near`), `[first]` (`group`), and `new Set([first])` (`joined`) on hot calls.
3. `pushOut()` allocates a new `{ x, y }` normal object on every single collision!

## Exact Implementation Steps

### 1. Build a Static Obstacle Spatial Index inside `Scenery`
- Add private fields on the `Scenery` class (reset cleanly whenever `this.obstacles` is rebuilt in `layout()` or cleared in `reset()`/`destroy()`):
  - `private obstacleGrid = new Map<number, Placed[]>();` (using `cellKey(cx, cy)` with `OBS_CELL = 160` px — or a flat grid array if bounded!)
  - `private obstacleMaxBlock = 0;` (max `o.kind.block` across `this.obstacles`)
  - `private obstacleIds = new Map<Placed, number>();` (or store a non-enumerable/private `oid` index via a parallel `WeakMap` or `idx` on internal wrapper `{ o: Placed; idx: number }`, so we NEVER add enumerable fields to `Placed` objects!)
    - **TIP:** Storing `{ o: Placed; idx: number; block: number; x: number; y: number }` entries in each grid cell is BOTH faster (cache-friendly, no extra property reads!) AND guarantees we NEVER mutate `Placed` objects or affect `checksum.ts`!
  - `private queryStamp = 0;` and `private seenStamp: Int32Array = new Int32Array(0);` (sized to `this.obstacles.length` when rebuilt!) for **O(1) zero-allocation deduplication**!
  - Reusable scratch array `private candScratch: ObstacleEntry[] = [];` (sorted by `idx` when `candScratch.length > 1` so iteration order is **100% identical** to `for (const o of this.obstacles)`!).
- Build helper `private rebuildObstacleGrid()`:
  - Called ONLY right after `this.obstacles` is populated/mutated (check every site in `src/sim/scenery.ts` that pushes to, assigns, splices, or clears `this.obstacles`!).
  - Compute `obstacleMaxBlock`. For each `idx` in `0..this.obstacles.length - 1`, insert `{ o, idx, block: o.kind.block, x: o.x, y: o.y }` into every cell overlapping `[o.x - o.kind.block, o.x + o.kind.block] × [o.y - o.kind.block / FLOOR_Y, o.y + o.kind.block / FLOOR_Y]`.
- Add helper `private queryObstacles(cx: number, cy: number, halfX: number, halfY: number): number`:
  - Increments `const stamp = ++this.queryStamp;` (if `stamp >= 0x7fffffff`, `this.seenStamp.fill(0); this.queryStamp = 1;`).
  - Scans cells `[Math.floor((cx - halfX) / OBS_CELL) .. Math.floor((cx + halfX) / OBS_CELL)]` × `[Math.floor((cy - halfY) / OBS_CELL) .. Math.floor((cy + halfY) / OBS_CELL)]`.
  - Pushes unseen entries (`this.seenStamp[entry.idx] !== stamp`) into `this.candScratch[count++] = entry`.
  - If `count > 1`, insertion-sorts `this.candScratch[0..count-1]` by `entry.idx` (count is typically 0–6, so insertion sort is 3–10 comparisons, zero allocation, and **guarantees exact original `this.obstacles` order**!).
  - Returns `count`.

### 2. Optimize `collide()` and `pushOut()` (Zero-Alloc Normal + Spatial Query)
- In `pushOut` (`src/sim/scenery.ts:2091`):
  - Add an allocation-free variant `pushOutInto(body, o, min, out: { x: number; y: number }): boolean` using a module-level reusable `const pushNormal = { x: 0, y: 0 };`!
  - In `collide(world, dt)`:
    - For `player`: query `this.queryObstacles(player.x, player.y, player.radius + this.obstacleMaxBlock, (player.radius + this.obstacleMaxBlock) / FLOOR_Y)` and call `pushOutInto(player, entry.o, entry.block + player.radius, pushNormal)`.
    - For each `e` in `world.enemies`:
      - Inline/fast-path `heldByProps(e)`.
      - Compute `const pad = e.radius * 0.7 + this.obstacleMaxBlock;`.
      - Query `const nCand = this.queryObstacles(e.x, e.y, pad, pad / FLOOR_Y);`
      - If `nCand === 0`, skip completely!
      - Otherwise iterate `0..nCand-1` in `idx` order, calling `pushOutInto(e, entry.o, entry.block + e.radius * 0.7, pushNormal)`.
      - Note: if `pushOutInto` moves `e`, remember `e` only moves by a tiny fraction of `e.radius`, OR check if `pad + e.radius` safely covers any secondary obstacle overlap — include `+ e.radius` margin in `pad` to guarantee **zero missed overlaps**!

### 3. Optimize `aroundProps()` (`src/sim/scenery.ts:1694`)
- Eliminate the per-call closure `const room = (o: Placed) => o.kind.block + body + DETOUR_MARGIN;` — compute `const r = entry.block + bodyPlusMargin;` inline!
- Replace the full `for (const o of this.obstacles)` loop with `this.queryObstacles(e.x, e.y, look + bodyPlusMargin + this.obstacleMaxBlock, (look + bodyPlusMargin + this.obstacleMaxBlock) / FLOOR_Y)` (note `oy = (o.y - e.y) * FLOOR_Y`, so `|oy| <= look + r` means `|o.y - e.y| <= (look + r) / FLOOR_Y`!).
- Inside the rare `if (first)` branch (only when an obstacle is actually blocking the monster!):
  - Replace `this.obstacles.filter(...)` with a spatial query of radius `DETOUR_GROUP + bodyPlusMargin + this.obstacleMaxBlock` into a reusable scratch array `nearScratch`, and use a reusable `groupScratch` + stamp array instead of `new Set([first])`!
- Keep EVERY floating-point expression (`along`, `across`, `half`, `firstAt`, `turn`, `wide`, `ux`, `uy`, `n`) **100% identical**!

### 4. Also Optimize `blocked()` if It Linear-Scans `this.obstacles`
- Check `blocked()` in `src/sim/scenery.ts` — if it scans `this.obstacles`, switch it to `queryObstacles` with exact margin too!

### 5. Parity Test (`tests/sceneryGridParity.test.ts`)
Write a focused test verifying `queryObstacles` returns identical obstacle sets in exact `idx` order as linear scan across negative/positive coordinates, boundary cells, and repeated calls.

## Verification
```bash
bun run typecheck && bun test
D2S_D2_DIR="/Users/smurf/Library/Application Support/D2 Survivors/d2" bun run src/runner/replay/bench.ts --dir work/golden-replays --runner static --against work/baseline-oracle.json --runs 1 --mode jit
D2S_D2_DIR="/Users/smurf/Library/Application Support/D2 Survivors/d2" bun run src/runner/replay/bench.ts --dir work/bench-10k --runner static --against work/bench-10k-oracle.json --runs 1 --mode jit
```
**100% SHA-256 oracle match required on all 8 jobs (5 short + 3 × 10k).**
