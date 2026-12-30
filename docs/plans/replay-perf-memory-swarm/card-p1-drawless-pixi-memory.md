# Card P1 — Alias `'pixi.js' → pixiDrawless` in Bun, Drawless Asset Skip, JSON Cache & Sync Clock Fast Path

## Write Scope (ONLY these files in `/Users/smurf/games/d2-replay`)
- `src/runner/replay/drawlessPlugin.ts` *(new)*
- `src/runner/replay/pixiDrawless.ts`
- `src/runner/replay/staticLoader.ts`
- `src/runner/replay/bench.ts`
- `src/runner/replay/play.ts`
- `src/runner/harness/headless/env.ts`
- `src/runtimes/bunPoolWorker.ts`
- `scripts/build-aot.ts` *(new)*
- `tests/drawlessMemory.test.ts` *(new)*

## Problem Proven by Profiling
1. `buildRuntimes.ts` aliases `'pixi.js' → pixiDrawless.ts` for `dist/browser-worker.js`, **but `bunPoolWorker.ts` and `bench.ts --runner static` never registered a Bun resolver plugin**. As a result, all 40+ `src/sim/*.ts` files still import real `node_modules/pixi.js` (confirmed in `--cpu-prof`: `Container @ node_modules/pixi.js/...` and `loadImageBitmap @ node_modules/pixi.js/...`), burning ~150+ MB RSS and extra GC.
2. In `src/runner/harness/headless/env.ts:486-510`, `fetch()` still serves `.png` blobs (triggering `decodeSheet` / `fontPixels` `ArrayBuffer` allocations of `106 MB`!) and re-reads/re-parses ~12 MB of static JSON from disk on every warm replay job.
3. In `src/runner/replay/play.ts:986`, every single tick does `await page.sleep(TICK * 1000)` — allocating 10,000 Promises and yielding 10,000 microtasks even when no virtual timer is due within `33.33 ms`.

## Exact Implementation Steps

### 1. Bun `'pixi.js' → pixiDrawless.ts` Resolver Plugin (`src/runner/replay/drawlessPlugin.ts`)
Create `src/runner/replay/drawlessPlugin.ts`:
```ts
import { fileURLToPath } from 'node:url';

let installed = false;
export const PIXI_DRAWLESS_PATH = fileURLToPath(new URL('./pixiDrawless.ts', import.meta.url));

/** Redirects static `import ... from 'pixi.js'` inside `src/sim/*` to `pixiDrawless.ts` in Bun runtimes. */
export function installDrawlessPixiPlugin(): void {
  if (installed || typeof Bun === 'undefined' || typeof Bun.plugin !== 'function') return;
  installed = true;
  Bun.plugin({
    name: 'd2s-drawless-pixi',
    setup(build) {
      build.onResolve({ filter: /^pixi\.js$/ }, () => ({ path: PIXI_DRAWLESS_PATH }));
    },
  });
}
```
- **CRITICAL ORDERING RULE:** In Bun, `Bun.plugin()` ONLY affects modules imported **after** it runs!
  - In `src/runtimes/bunPoolWorker.ts`: remove static top-level imports of `play.ts`, `staticLoader.ts`, and `idleTail.ts`. Call `installDrawlessPixiPlugin()` at module top, then lazily `await import(...)` `play.ts`, `staticLoader.ts`, and `idleTail.ts` inside an `init()` promise before handling the first message!
  - In `src/runner/replay/bench.ts`: parse args first; when `args.runner === 'static'`, call `installDrawlessPixiPlugin()` BEFORE dynamically importing `play.ts` and `staticLoader.ts`! (When `args.runner === 'vite'`, do NOT call `installDrawlessPixiPlugin()`, so `--runner vite` keeps testing full `pixi.js`!)
  - Verify `pixiDrawless.ts` exports every single Pixi symbol imported by any `src/sim/*.ts` file (if any symbol is missing when real `pixi.js` is fully bypassed, add lightweight no-op stubs in `pixiDrawless.ts`!).

### 2. AOT Build Script with `'pixi.js'` Alias (`scripts/build-aot.ts`)
Create `scripts/build-aot.ts` using `Bun.build({ entrypoints: ['src/runner/replay/bench.ts'], compile: { outfile: 'work/d2-replay-aot-v2' }, alias: { 'pixi.js': PIXI_DRAWLESS_PATH } })` (or equivalent `bun build --compile` flags supported by Bun `1.4.2`) so the compiled AOT binary ALSO strips real `pixi.js` completely! Verify `./work/d2-replay-aot-v2 --dir work/bench-10k --runner static --against work/bench-10k-oracle.json --runs 2 --mode aot` works cleanly.

### 3. Drawless Asset Short-Circuit & Static JSON Cache (`src/runner/harness/headless/env.ts` & `src/runner/replay/staticLoader.ts`)
- In `src/runner/harness/headless/env.ts`:
  - Add optional `drawless?: boolean` to `installEnv` options (pass `drawless: true` from `staticLoader.ts`).
  - Keep a module-level `const SIM_ONLY_D2_JSON = new Set(['classes.json', 'hirelings.json', 'items.json', 'itemstats.json', 'missiles.json', 'monster-catalog.json', 'monster-missiles.json', 'monsters.json', 'scenery.json', 'timings.json', 'tristram.json', 'warlock.json']);`.
  - When `drawless` is true inside `g.fetch`:
    - Return `notFound()` immediately for `.png` / `.webp` / `.jpg` / `.woff2` / `.ttf` files (never read PNG headers or bytes from disk!).
    - For `/d2/*.json` files NOT in `SIM_ONLY_D2_JSON` (e.g. `ui.json`, `tiles.json`, `gear.json`, `automap.json`, `audio.json`, `frontend.json`, `npcs.json`, `town.json`, `units.json`, `weather.json`), return `notFound()` immediately! (Already proven 100% bit-exact in `d94a37e`!)
  - Add a bounded text/JSON file cache (`Map<string, { mtimeMs: number; text: string }>`, max 64 entries) in `env.ts` using `statSync(file).mtimeMs` so warm replays reuse the UTF-8 string without re-reading 12 MB from disk and without allocating temporary Node `Buffer`s on every fetch! (Parse `JSON.parse(cached.text)` per call so callers can still mutate parsed objects safely if needed, or verify read-only safety.)
  - Also ensure `resetClock()` clears any lingering `ImageBitmap` / `Blob` / `EventTarget` references.

### 4. Synchronous Clock Fast Path (`src/runner/harness/headless/env.ts` & `src/runner/replay/play.ts`)
- Inspect how `sleep(ms)` and `timers` work in `src/runner/harness/headless/env.ts` (`pump` / `nextTimerAt`).
- Add `advanceSync(ms: number): Promise<void> | void` onto the `page` object returned by `boot()` (wrapping `env.ts`):
  - Check the earliest scheduled timer `at` across `timers` (note: only `setTimeout`, `setInterval`, `requestAnimationFrame`, `requestIdleCallback` put entries into `timers`).
  - If NO timer in `timers` has `timer.at <= now + ms`: simply execute `now += ms;` and return `undefined` synchronously (ZERO Promise allocation, ZERO microtask yield!).
  - Otherwise fall back to `return sleep(ms);` (exact existing behavior whenever ANY timer fires inside the tick!).
- In `src/runner/replay/play.ts` line ~986 (inside the main tick loop):
  - Replace `await page.sleep(TICK * 1000);` with:
    ```ts
    const pendingSleep = page.advanceSync ? page.advanceSync(TICK * 1000) : page.sleep(TICK * 1000);
    if (pendingSleep) await pendingSleep;
    ```
  - Note: in `browserBoot.ts` / `browserEnv.ts`, `page.advanceSync` may be undefined, so the `page.advanceSync ? ... : page.sleep(...)` guard keeps browser-worker 100% compatible!

### 5. Unit Test (`tests/drawlessMemory.test.ts`)
Add a fast test verifying:
1. `installDrawlessPixiPlugin()` resolves `await import('pixi.js')` to `pixiDrawless` (no real `pixi.js` `WebGLRenderer`).
2. `page.advanceSync` returns `undefined` (synchronous) when no timer is due and advances `performance.now()` by exact `ms`, and returns a `Promise` and fires callbacks in order when a timer IS due within `ms`.
3. Under `drawless: true`, fetching `/d2/tiles.json` and `/d2/items/invgsba.png` returns `404` while `/d2/items.json` succeeds and caches.

## Verification
```bash
bun run typecheck && bun test
D2S_D2_DIR="/Users/smurf/Library/Application Support/D2 Survivors/d2" bun run src/runner/replay/bench.ts --dir work/golden-replays --runner static --against work/baseline-oracle.json --runs 2 --mode jit
D2S_D2_DIR="/Users/smurf/Library/Application Support/D2 Survivors/d2" bun run src/runner/replay/bench.ts --dir work/bench-10k --runner static --against work/bench-10k-oracle.json --runs 2 --mode jit
```
Confirm **100% oracle match** on both suites and peak RSS drops dramatically (`<= 220 MB`).
