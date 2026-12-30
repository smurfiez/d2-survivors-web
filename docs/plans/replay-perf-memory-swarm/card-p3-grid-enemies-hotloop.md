# Card P3 — `SpatialGrid` Zero-Alloc Reuse & `enemies.ts` Separation Fast Paths (`#2` CPU Hotspot: `19.0%`)

## Write Scope (ONLY these files in `/Users/smurf/games/d2-replay`)
- `src/sim/grid.ts`
- `src/sim/enemies.ts`

## Problem Proven by `--cpu-prof`
`src/sim/grid.ts` (`7.2%`) + `src/sim/enemies.ts` (`11.8%`) together consume **19.0%** of total CPU on 10k-tick runs:
- `separate` (`src/sim/enemies.ts:3000`) — **6.0%**
- `updateEnemies` (`src/sim/enemies.ts:990`) — **4.0%**
- `listsNear` (`src/sim/grid.ts:74`) — **2.7%**
- `insert` (`src/sim/grid.ts:37`) — **2.4%**
- `walk` (`src/sim/enemies.ts:1316`) — **1.8%**
- `lay` (`src/sim/grid.ts:102`) — **1.3%**
- `clear` (`src/sim/grid.ts:26`) — **0.8%**

## Exact Implementation Steps

### 1. Optimize `SpatialGrid` (`src/sim/grid.ts`) — Zero Per-Tick Allocations & Branchless Inner Loop
Read all 162 lines of `src/sim/grid.ts` first, then apply these exact bit-exact optimizations:
1. **Eliminate array allocation in `clear()`:**
   - Replace `for (const cells of [this.cells, this.far])` with two direct loops (skipping `this.far` when `this.far.size === 0` — 99.9% of ticks!).
   - Clear only the occupied indices of the reusable table (keep an `activeTableIndices: number[]` list populated during `lay()`, or zero out `[0..prevLen-1]` on `clear()`!) so `this.table` is **NEVER re-allocated** every tick!
   - Reset incremental bounds `this.minCx = Infinity; this.maxCx = -Infinity; this.minCy = Infinity; this.maxCy = -Infinity; this.laid = false;`.
2. **Track near bounds incrementally in `insert(item)`:**
   - Compute `const cx = Math.floor(item.x / this.cellSize); const cy = Math.floor(item.y / this.cellSize);` (keep exact division — NEVER replace with `* invCellSize` unless `cellSize` is a power of 2!).
   - Actually, in `constructor(cellSize)`: detect `const isPow2 = cellSize > 0 && (cellSize & (cellSize - 1)) === 0;` and `this.invCellSize = isPow2 ? 1 / cellSize : 0;` — for power-of-2 `cellSize`, `x * invCellSize` is IEEE-754 **bit-identical** to `x / cellSize`!
   - When `near !== null`, update `if (cx < this.minCx) this.minCx = cx; if (cx > this.maxCx) this.maxCx = cx; if (cy < this.minCy) this.minCy = cy; if (cy > this.maxCy) this.maxCy = cy;`.
   - Set `this.laid = false;`.
3. **Eliminate double-scan & fresh array in `lay()`:**
   - Use `this.minCx..this.maxCx` and `this.minCy..this.maxCy` directly instead of iterating `this.cells.keys()` to find min/max!
   - Reuse `private tableBuf: (T[] | undefined)[] = [];` and `private tableDirty: number[] = [];`! Before populating, clear only the previous `tableDirty` slots (`for (let i = 0; i < dirty.length; i++) tableBuf[dirty[i]] = undefined; dirty.length = 0;`).
   - Populate `tableBuf[idx] = list; dirty.push(idx);` in a single `for (const [key, list] of this.cells)` pass!
   - Set `this.laid = true;`.
4. **Inline & pre-clamp `listsNear()` and `query()`:**
   - When `!this.laid` call `this.lay()`.
   - Fast path when `!this.wide && this.far.size === 0` (the 99.9% common case!):
     - Clamp `const cx0 = x0 > this.x0 ? x0 : this.x0; const cx1 = x1 < this.x1 ? x1 : this.x1;`
     - Clamp `const cy0 = y0 > this.y0 ? y0 : this.y0; const cy1 = y1 < this.y1 ? y1 : this.y1;`
     - If `cx0 > cx1 || cy0 > cy1`, return `0` immediately!
     - Run tight index loop:
       ```ts
       const table = this.tableBuf;
       const tx0 = this.x0, ty0 = this.y0, th = this.h;
       let n = 0;
       for (let cx = cx0; cx <= cx1; cx++) {
         const base = (cx - tx0) * th - ty0;
         for (let cy = cy0; cy <= cy1; cy++) {
           const list = table[base + cy];
           if (list !== undefined) out[n++] = list;
         }
       }
       return n;
       ```
     - **Notice:** Iteration order `(cx ascending, cy ascending)` is **100% identical** to the original code, with ZERO function calls and ZERO bounds checks in the inner loop!
   - Keep the existing fallback loop when `this.wide || this.far.size > 0` so far-origin coordinates remain 100% bit-exact.

### 2. Optimize `src/sim/enemies.ts` (`separate`, `pushOut`, `updateEnemies`)
1. In `pushOut(e, o)` (`src/sim/enemies.ts:3013`):
   - Guard `mounts.get(o)` with `if (mounts.size > 0 && mounts.get(o) === e) return;` (avoids Map lookup on every overlapping pair when no Siege Beast riders exist!).
2. In `separate(world, e)` (`src/sim/enemies.ts:3000`):
   - Use indexed loops `for (let j = 0; j < cell.length; j++)` instead of `for..of` iterator protocol overhead, and skip `props` loop when `props.length === 0`!
3. In `updateEnemies(world, dt)` (`src/sim/enemies.ts:990`):
   - Read lines 990–1360 carefully. Check for purely visual sprite/tint/alpha/animation-frame updates (ONLY where `checksum.ts` does NOT read them — check `src/sim/checksum.ts` first!) that can be gated with `if (!isDrawless())` without touching `e.x`, `e.y`, `e.sprite.x`, `e.sprite.y`, `e.facing`, `e.mode`, `e.modeTime`, `e.attackCd`, or any RNG call!
   - Check if `walk()` (`line 1316`) allocates temporary `{ x, y }` objects on every tick that can be avoided while preserving exact IEEE-754 operations.

## Verification
```bash
bun run typecheck && bun test
D2S_D2_DIR="/Users/smurf/Library/Application Support/D2 Survivors/d2" bun run src/runner/replay/bench.ts --dir work/golden-replays --runner static --against work/baseline-oracle.json --runs 1 --mode jit
D2S_D2_DIR="/Users/smurf/Library/Application Support/D2 Survivors/d2" bun run src/runner/replay/bench.ts --dir work/bench-10k --runner static --against work/bench-10k-oracle.json --runs 1 --mode jit
```
**100% SHA-256 oracle match required on all 8 jobs (5 short + 3 × 10k).**
