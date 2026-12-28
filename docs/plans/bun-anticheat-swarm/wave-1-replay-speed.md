# Wave 1 — Max-Speed `d2-replay` Engine + Bun JIT vs Bun AOT Showdown

> **Repo:** `/Users/smurf/games/d2-replay` (all 5 cards run in parallel using 5 `git worktree` checkouts).  
> **Zero-Divergence Law:** Wave 1 optimizes **execution speed only**. Every card MUST preserve **bit-exact** tick-by-tick simulation parity against `work/baseline-oracle.json`. Never add, remove, or reorder any `Math.random()` call!

---

## Card `W1A-static-runner`

- **Repo:** `/Users/smurf/games/d2-replay`
- **Write Scope:**
  - `src/runner/replay/staticLoader.ts` *(new)*
  - `src/runner/replay/resetState.ts` *(new)*
  - `src/runner/replay/idleTail.ts` *(new)*
  - `src/runner/replay/play.ts`
  - `tests/staticRunner.test.ts` *(new)*
- **DO NOT TOUCH:** `src/runner/harness/headless/env.ts`, `src/sim/checksum.ts`, `src/sim/effects.ts`, `src/sim/pickups.ts`, `src/sim/minions.ts`, `src/online/saveHash.ts`

### Implementation Steps
1. Create `src/runner/replay/resetState.ts`:
   - Audit module-level mutable state (`let`, module-scoped `Map`/`Set`/caches) across `src/sim/` and `src/runner/harness/headless/`.
   - Export `resetSimulationState()` that cleanly resets:
     - `resetClock()` and global `window`/`document`/`localStorage` bindings
     - `Math` natives (`random`, `sin`, `cos`, `pow`)
     - Pixi texture/asset caches (`Cache.reset()` if present)
     - Any module-level singletons (item/hero caches, `diagnostics.log.clear()`, `online` session state, `cosmeticRandom` state).
   - Export `registerResetHook(fn: () => void)` so `src/sim/` modules can self-register cleanup without circular imports.
2. Create `src/runner/replay/staticLoader.ts`:
   - Export `createStaticLoader({ build, pixi }): Promise<Loader>` implementing the exact `Loader` interface from `src/runner/harness/headless/boot.ts` **without Vite, without `modules.json.gz`, and without `new AsyncFunction`**.
   - Map all `namedModules` (`/src/sim/cosmeticRandom.ts`, `/src/sim/Game.ts`, `/src/sim/saveActions.ts`, `/src/sim/online/actionCheck.ts`, `/src/sim/redraftSteps.ts`, `/src/sim/online/runPatch.ts`, `/src/sim/saveCheck.ts`, `/src/leaderboard/record.ts`, `/src/online/batchCheck.ts`, `/src/sim/config.ts`, `/src/sim/classes/index.ts`, `/src/sim/dataHash.ts`, `/src/sim/itemStats.ts`, `/src/runner/harness/seed.ts`, etc.) via static ES `import` / `await import(...)` table!
   - `forget()` calls `resetSimulationState()` instead of clearing a Vite module registry — keeping JIT-compiled machine code warm across jobs!
3. Create `src/runner/replay/idleTail.ts`:
   - Export:
     ```ts
     export interface IdleTailResult {
       died: boolean;
       deathTick: number | null;
       ticksSimulated: number;
       hpEnd: number;
     }
     export async function simulateIdleTail(
       loader: Loader,
       job: ReplayJob,
       idleTicks: number,
     ): Promise<IdleTailResult>
     ```
   - Replays `job` through its last committed batch, then appends `idleTicks` (default `180` = 6s at 30 Hz) of neutral zero-input turns (`move: { x: 0, y: 0 }`, no commands) and steps the active world. Returns `{ died: true, deathTick, ... }` if the hero dies during the idle tail.
4. Update `src/runner/replay/play.ts` to accept a `staticLoader` cleanly without requiring `vite` at runtime.
5. Create `tests/staticRunner.test.ts`:
   - Runs the same replay job **twice sequentially** on a single `createStaticLoader` instance and asserts 100% identical verdicts (verifying zero cross-run state leakage).
   - Tests `simulateIdleTail` on a synthetic job verifying it steps exactly `idleTicks` and reports `{ died, deathTick, ticksSimulated, hpEnd }`.

### Common Pitfalls
- `Game.ts` reads `location`, `matchMedia`, and `localStorage` during boot — ensure `installEnv()` runs before invoking game boot functions.
- Never clear `sumState` registrations (`checksum.ts` `kept` Map) in `resetSimulationState()`! Those are registered once at module load time!

### Verify
```bash
cd /Users/smurf/games/d2-replay && bun run typecheck && bun test tests/staticRunner.test.ts
```

---

## Card `W1B-clock-crypto`

- **Repo:** `/Users/smurf/games/d2-replay`
- **Write Scope:**
  - `src/runner/harness/headless/env.ts`
  - `src/online/saveHash.ts`
  - `src/sim/inputLog.ts`
  - `src/sim/items.ts` *(dirty-gated `gearTotals` memoization only)*
  - `tests/clockCrypto.test.ts` *(new)*
- **DO NOT TOUCH:** `src/runner/replay/play.ts`, `src/sim/checksum.ts`, `src/sim/effects.ts`, `src/sim/Game.ts`

### Implementation Steps
1. **Batched synchronous virtual clock (`src/runner/harness/headless/env.ts`):**
   - Add a `pumpSync` / batched pump mode when running in headless Bun/Node: advance virtual timers and `requestAnimationFrame` callbacks in tight synchronous loops up to `MAX_SYNC_STEPS` (e.g. 256) before yielding a single microtask, avoiding thousands of `realSetTimeout(0)` round-trips.
   - In browser Web Worker environments (where `typeof MessageChannel === 'function'` and `typeof Bun === 'undefined'`), yield via `MessageChannel.port2.postMessage(null)` instead of `setTimeout(..., 0)` to bypass the browser's 4 ms nested-timer clamp!
   - Keep `holdClock()` (`FrameGate` pause hook) checked cleanly between batches so desktop throttling still responds within < 5 ms.
2. **Synchronous SHA-256 (`src/online/saveHash.ts`):**
   - Keep `textHash(text: string): Promise<string>` signature backward-compatible, AND export `textHashSync(text: string): string`:
     - Uses `new Bun.CryptoHasher('sha256').update(text).digest('hex')` when `typeof Bun !== 'undefined'`.
     - Falls back to `node:crypto` `createHash('sha256')` on Node.
     - Falls back to `crypto.subtle.digest` async path in browsers.
   - Use `textHashSync` inside `textHash` when on Bun/Node (`Promise.resolve(textHashSync(text))`) to eliminate async subtle-crypto marshaling overhead.
3. **`inputLog.ts` decode optimization:**
   - Pre-size output arrays in `readTurns(bytes, count)` (`new Array(count)`) and avoid temporary per-tick intermediate allocations when no commands are present on a tick (99%+ of ticks!).
4. **Dirty-gated `gearTotals` (`src/sim/items.ts`):**
   - Memoize `gearTotals(gear, charms)` via a lightweight `WeakMap` or structural revision/reference key when the exact same worn gear + charms array references have not mutated (or fast-path identical item references), verified bit-identical to uncached `gearTotals`.
5. Create `tests/clockCrypto.test.ts`:
   - Assert `textHashSync(s) === await textHash(s)` across ASCII, UTF-8/Korean, and empty strings.
   - Assert `readTurns` round-trip bit-identical to `TurnWriter` for empty ticks, movement ticks, and command ticks.
   - Assert batched virtual clock runs 1000 virtual ticks in `< 10 ms` wall time while honoring `holdClock()`.

### Verify
```bash
cd /Users/smurf/games/d2-replay && bun run typecheck && bun test tests/clockCrypto.test.ts
```

---

## Card `W1C-drawless-pixi`

- **Repo:** `/Users/smurf/games/d2-replay`
- **Write Scope:**
  - `src/runner/replay/pixiDrawless.ts` *(new)*
  - `src/sim/drawlessFlag.ts` *(new)*
  - `src/sim/checksum.ts`
  - `src/sim/worldSounds.ts`, `src/sim/blowSounds.ts`, `src/sim/cowTier.ts` *(drawless short-circuits only)*
  - `tests/drawlessParity.test.ts` *(new)*
- **DO NOT TOUCH:** `src/sim/Game.ts`, `src/sim/effects.ts`, `src/sim/pickups.ts`, `src/sim/minions.ts`, `src/sim/classes/art.ts` (`classArt.ready()` / `animateCast` MUST NEVER be skipped!)

### Implementation Steps
1. Create `src/sim/drawlessFlag.ts`:
   ```ts
   let drawless = false;
   export const isDrawless = (): boolean => drawless;
   export function setDrawless(on: boolean): void { drawless = on; }
   ```
2. Create `src/runner/replay/pixiDrawless.ts`:
   - Export lightweight plain-class stubs (NO `Proxy` traps, NO WebGL, NO Canvas) for **all 41 PixiJS symbols** imported across `src/`:
     `AlphaFilter`, `Application`, `Assets`, `BLEND_MODES`, `BatchableSprite`, `BindGroup`, `BufferImageSource`, `ColorMatrixFilter`, `Container`, `DefaultBatcher`, `DefaultShader`, `DestroyOptions`, `Filter`, `GlProgram`, `Graphics`, `ImageSource`, `Particle`, `ParticleContainer`, `PointData`, `Rectangle`, `RenderGroup`, `RenderTexture`, `Renderer`, `RendererType`, `Shader`, `Sprite`, `Texture`, `TexturePool`, `TextureSource`, `TilingSprite`, `UPDATE_COLOR`, `UPDATE_PRIORITY`, `canvasUtils`, `colorBitGl`, `compileHighShaderGlProgram`, `defaultFilterVert`, `generateTextureBatchBitGl`, `getBatchSamplersUniformGroup`, `loadTextures`, `roundPixelsBitGl`, `uid`.
   - `Container` holds real `children: any[]`, `position: { x: 0, y: 0, set(x,y) }`, `scale: { x: 1, y: 1, set(x,y) }`, `pivot`, `visible`, `alpha`, `addChild`/`removeChild`/`removeChildren`/`destroy`.
   - `Texture.EMPTY` and `Texture.WHITE` exist as valid singleton stubs; `Texture.from()` returns a stub with `{ width, height }`; `Cache.reset()` is a no-op.
   - `Application` provides stub `stage`, `screen`, `renderer`, `ticker` (`add`, `remove`, `stop`, `start`, `minFPS`).
3. Add strictly audited **RNG-free** `if (isDrawless()) return;` short-circuits:
   - `worldSounds.ts`: sound playback/spatial mixing (verify ZERO `Math.random()` calls — if any sound picker calls `Math.random()`, use `cosmeticRandom` or DO NOT skip the RNG call!).
   - `blowSounds.ts` (`heroBlowSounds`): verify RNG-free before short-circuiting.
   - `cowTier.ts` (`CowTrip` visual-only trip/overlay rendering, NOT gameplay logic).
   - **STRICT RULE:** Do NOT touch `animateCast`, `classArt.ready()`, `flashes` if they advance `Math.random()`, or any monster/drop/combat logic.
4. Optimize `src/sim/checksum.ts` for zero hot-loop allocations:
   - Reuse module-scoped scratch `Float64Array(1)` + `Uint8Array(buf)` instead of allocating `new DataView(new ArrayBuffer(8))` per `Fnv` instance.
   - Avoid allocating intermediate `[...value]` arrays where avoidable while keeping **100% bit-exact identical FNV-1a output** for every section (`clock`, `heroes`, `build`, `allies`, `systems`, `monsters`, `missiles`, `floor`, `field`, `all`).
5. Create `tests/drawlessParity.test.ts`:
   - Verifies all 41 Pixi exports exist in `pixiDrawless.ts`.
   - Verifies optimized `checksum.ts` produces **bit-identical** output against reference FNV-1a on complex nested objects, Sets, Maps, undefined keys, and arrays.

### Verify
```bash
cd /Users/smurf/games/d2-replay && bun run typecheck && bun test tests/drawlessParity.test.ts
```

---

## Card `W1D-monomorphic`

- **Repo:** `/Users/smurf/games/d2-replay`
- **Write Scope:**
  - `src/sim/effects.ts`
  - `src/sim/pickups.ts`
  - `src/sim/minions.ts`
  - `src/sim/portal.ts`
  - `tests/monomorphic.test.ts` *(new)*
- **DO NOT TOUCH:** `src/sim/checksum.ts`, `src/sim/items.ts`, `src/sim/inputLog.ts`, `src/sim/Game.ts`, `src/runner/*`

### Implementation Steps
1. Follow framara's exact pattern in `src/sim/enemies.ts:840`:
   ```ts
   } satisfies { [K in keyof Required<EntityType>]: EntityType[K] };
   ```
2. Refactor entity factory/push sites in `effects.ts`, `pickups.ts`, `minions.ts`, and `portal.ts` for:
   - `Projectile`, `Ring`, `Zone`, `Missile`, `HostileMissile`, `Minion`, `Pickup`, `Corpse` (and `Player` helper factory if created here; if `Player` is created in `Game.ts`, export a pure `makePlayerShape(init)` helper in a new `src/sim/entityShapes.ts` and keep `Game.ts` untouched until Gate 1!).
   - Initialize **every optional property explicitly to `undefined`** in a single consistent key order so JSC/V8 keeps a single monomorphic hidden class per entity type.
   - Replace any `delete entity.prop` on hot entities inside these 4 files with `entity.prop = undefined` (**note:** `checksum.ts` line 82 already skips `v === undefined` keys on plain objects, so `entity.prop = undefined` is 100% checksum-identical to `delete entity.prop`!).
3. Create `tests/monomorphic.test.ts`:
   - Asserts entity factories produce identical `Object.keys()` order regardless of which optional fields are passed.
   - Asserts `plainFields()` in `checksum.ts` produces the **exact same hash** for `{ a: 1, b: undefined }` vs `{ a: 1 }`.

### Common Pitfalls
- **NEVER** replace `delete mapOrRecord[dynamicKey]` on dictionary maps (`seen[cls]`, `f.buffs[slot]`, `a.levels[id]`) where `Object.keys(dict).length` or `key in dict` is tested! Only replace `delete` on fixed-schema entity fields (`Projectile`, `Ring`, `Zone`, `Missile`, `HostileMissile`, `Minion`, `Pickup`, `Corpse`).

### Verify
```bash
cd /Users/smurf/games/d2-replay && bun run typecheck && bun test tests/monomorphic.test.ts
```

---

## Card `W1E-runtimes`

- **Repo:** `/Users/smurf/games/d2-replay`
- **Write Scope:**
  - `src/runtimes/browserWorker.ts` *(new)*
  - `src/runtimes/bunPool.ts` *(new)*
  - `src/runtimes/bunPoolWorker.ts` *(new)*
  - `src/runtimes/buildRuntimes.ts` *(new)*
  - `src/index.ts` *(new package entrypoint)*
  - `package.json` *(export map + `"build:runtimes"` script)*
  - `tests/runtimes.test.ts` *(new)*
- **DO NOT TOUCH:** `src/sim/*`, `src/runner/replay/play.ts`, `src/runner/replay/kit.ts`

### Implementation Steps
1. Create `src/runtimes/buildRuntimes.ts`:
   - Uses `Bun.build` (or `esbuild` with alias `'pixi.js' -> src/runner/replay/pixiDrawless.ts`) to bundle `src/runtimes/browserWorker.ts` into `dist/browser-worker.js` (single ESM file targeting browser, **zero `modules.json.gz`**, **zero Node shims**, **zero `pixi.js` WebGL**).
2. Create `src/runtimes/browserWorker.ts`:
   - Implements the exact Web Worker wire protocol:
     - In: `{ type: 'run', job, publicDir, d2Dir, due }`
     - Out: `{ type: 'progress', done, total }` | `{ type: 'verdict', verdict }` | `{ type: 'timeout', message }` | `{ type: 'error', message }`
   - Uses `staticLoader` + `pixiDrawless` + `MessageChannel` virtual clock. Fetches `/d2/*` assets from OPFS/Service Worker via `fetch()` (async prefetch of JSON manifests + sync fallback only if needed).
3. Create `src/runtimes/bunPool.ts` & `src/runtimes/bunPoolWorker.ts`:
   - Export `createBunReplayPool(opts)`:
     ```ts
     export interface BunPoolOptions {
       concurrency?: number;     // default: Math.max(1, Math.min(4, os.cpus().length - 1))
       maxJobsPerWorker?: number;// default: 100
       maxHeapMB?: number;       // default: 512
       idleMs?: number;          // default: 600_000
       d2Dir?: string;
       publicDir?: string;
       frameGate?: () => boolean; // true = throttle/pause worker (Electrobun foreground active)
     }
     ```
   - Exposes:
     - `run(job: ReplayJob, opts?: { timeoutMs?: number }): Promise<{ verdict?: ReplayVerdict; error?: string }>`
     - `runIdleTail(job: ReplayJob, idleTicks: number, opts?: { timeoutMs?: number }): Promise<IdleTailResult>`
     - `stats(): { spawns: number; jobs: number; alive: number; active: number; duty60s: number; heapMB: number; kills: number }`
     - `shutdown(): Promise<void>`
   - **Rolling 60-second duty tracker (`duty60s`):** Records busy intervals `(startMs, endMs)` in a ring buffer over the last 60s and computes `busyMs / (60_000 * concurrency)` clamped to `[0, 1]`. Consumed directly by Wave 3's `autoscaler.ts`!
   - Spawns native Bun `Worker` threads (`new Worker(new URL('./bunPoolWorker.ts', import.meta.url))`) with per-job timeout + automatic worker recycle on `maxJobsPerWorker`, `maxHeapMB`, timeout, or crash.
4. Wire exports in `src/index.ts` and `package.json` matching `00-contracts.md` §6.
5. Create `tests/runtimes.test.ts`:
   - Tests `createBunReplayPool` with 2 sequential mock/smoke jobs, verifying `stats().spawns === 1`, `stats().jobs === 2`, `stats().duty60s >= 0 && <= 1`, worker recycle at `maxJobsPerWorker: 2`, and clean `shutdown()`.
   - Runs `buildRuntimes.ts` and verifies `dist/browser-worker.js` is built, non-empty, and contains zero `node:fs` / `node:child_process` imports and zero `modules.json.gz` references.

### Verify
```bash
cd /Users/smurf/games/d2-replay && bun run typecheck && bun test tests/runtimes.test.ts
```

---

## Gate 1 (Hard Parity Gate + Bun JIT vs Bun AOT Showdown)

After merging `W1A`–`W1E` into `d2-replay/main`:
```bash
cd /Users/smurf/games/d2-replay
bun run typecheck
bun test
bun run src/runtimes/buildRuntimes.ts

# 1. Bun JIT parity + speed benchmark against frozen Wave 0 baseline-oracle.json
bun run src/runner/replay/bench.ts \
  --dir work/golden-replays \
  --runner static \
  --trace \
  --against work/baseline-oracle.json \
  --runs 5 \
  --mode jit \
  --report work/bench-jit.json

# 2. Bun AOT / compiled binary parity + speed benchmark
bun build --compile --minify src/runner/replay/bench.ts --outfile work/d2-replay-aot
./work/d2-replay-aot \
  --dir work/golden-replays \
  --runner static \
  --trace \
  --against work/baseline-oracle.json \
  --runs 5 \
  --mode aot \
  --report work/bench-aot.json
```
**Gate 1 Pass Criteria:**
- **100% bit-exact parity** (`--against work/baseline-oracle.json` exits `0` for BOTH JIT and AOT).
- Compare `work/bench-jit.json` vs `work/bench-aot.json` (and vs `work/baseline-node.json`) and record the faster mode for `d2-private-server` + Electrobun.
- Commit `d2-replay` before starting Wave 2!
