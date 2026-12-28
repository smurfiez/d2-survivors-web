# The balance harness without a browser (HOR-513, a spike)

**Verdict: go.** The game's world steps in Node with nothing drawn. A seeded run plays exactly the same there as in headless Chrome: every minute's level, kills, life and P/T, and every level-up pick, for three classes over 10 minutes and for a whole run to Baal. Without the pinned math (below), runs part within a few minutes through one-ulp float noise, and come out the same across seeds. Node plays a run 1.5 times as fast as Chrome. On a busy machine it gets through about 2.4 times as many runs, since a run takes one core and under 1 GB where Chrome's takes several processes and about 1.4 GB. That's less than "several times faster" per run: stepped runs never drew anything in Chrome either, so most of a run's time was always the game's own update. The rest of the gain is in how many runs fit at once, and the seeds are a gain of their own (see "What it's worth").

The prototype is on `claude/hor-513-headless-harness`. It ran in a cloud session on a 4-core VM with 16 GB, against Node v22.22.0 (V8 12.4) and Playwright's HeadlessChrome 141.0.7390.37 on SwiftShader, with `public/d2` mirrored by `npm run fetch-d2`.

## What steps the world, and what it's tied to

`driver.ts` already steps `game.update(1/60)` itself with the ticker stopped (HOR-140), and nothing is drawn while it does. So the question was what `Game` needs to be built and updated, not what rendering costs. What it reaches for:

- **PixiJS.** Containers, sprites and textures work in Node as they are (the tests already build them). What doesn't is anything that wants a GPU or a canvas: `Application.init`, the renderer (`createArt` bakes placeholder shapes with `renderer.generateTexture`), `Assets.load` (Pixi's loader wants an image element), `Texture.from(canvas)` (lighting's radial gradient), and text measurement. Pixi registers its texture sources only when a renderer starts (`rendering/init.mjs`).
- **The DOM.** The HUD, the D2 panels, the character screen (which `--equip` drives), the veil between acts, the act card, and the front end. The game reads very little back from it in play: `document.elementFromPoint` in the character screen and `CSS.supports` for the cursor.
- **Keys.** The driver presses keys on `document` (level-up picks, the belt, C for the character screen) and the game listens on `window`, so a key has to bubble.
- **The loaders.** Every JSON manifest and PNG comes through `fetch` and `createImageBitmap`. What the rules need from art is frame counts, sizes and anchors, which all come from the JSON and the PNG's size. No pixel is ever read in play.
- **Time.** The veil's fades, the loading screen's polls (`Game.actReady`), notices and the driver's own sleeps run on `setTimeout` and `performance.now`.

## The prototype

- **`tools/harness/headless/env.ts`** stands in for the browser.
  - `window` and `document` dispatch events, a key bubbling from the document to the window.
  - Elements are inert stand-ins that keep what's set on them. A canvas measures text and draws nothing.
  - `fetch` reads `public/` from disk synchronously (sounds answer 404).
  - `createImageBitmap` gives an `ImageBitmap` of the PNG's size (read from its IHDR) with no pixels.
  - Timers, `requestAnimationFrame` and `performance.now` run on a virtual clock that jumps to the next timer whenever nothing else is left to run. A fade between acts or a sleep costs no real time.
- **`tools/harness/headless/run.ts`** plays one run.
  - It loads the game's own modules through Vite's SSR module loader (TypeScript and `import.meta.env.DEV` as the dev server has them) and builds `Game` as `main.ts` does.
  - Its stand-ins: a fake `Application` (a ticker on the virtual clock, a renderer that bakes nothing), `Assets.load` giving size-only textures, and `game.render` a no-op.
  - It then hands the run to the harness's own `driver.ts` and `picker.ts`, so the same code plays it as in Chrome, and writes matrix.ts's record.
  - Options: `--class`, `--build`, `--difficulty`, `--minutes`, `--equip`, `--seed`, `--pin-math`.
- **`tools/harness/seed.ts`** seeds a run. `matrix.ts --seed N` sends it into the page before it loads; `run.ts --seed N` calls it before any game module loads.
  - As each run starts (`Game.reset`), it swaps `Math.random` for mulberry32 from the seed and stops the ticker.
  - `--trace N` keeps the call site of the first N draws and a digest of each frame. `--trace-detail t0-t1` keeps every monster in that stretch. That's how each cause below was found.
- **`tools/harness/headless/compare.ts`** puts two runs side by side minute by minute: level, kills, deaths and P/T, and the first pick that differs. With `--dirs` it compares two folders of runs class by class.
- **`tools/harness/headless/mathprobe.ts`** compares Node's `Math` with Chrome's.

## Equivalence

### What kept a seeded run from playing the same

Seeding `Math.random` wasn't enough. Each of these came up as the first frame where a browser run and a Node run parted. Every one was fixed on the branch:

1. **Sounds and lights drew from the run's numbers.**
   - Problem: `audio.ts` picks a variant and a pitch with `Math.random`, and whether a sound starts at all depends on `AudioContext.currentTime`, the real clock. `lighting.ts` seeds each light's flicker as frames are drawn.
   - Fix: both now draw from `src/game/cosmeticRandom.ts` (the browser's own generator, captured as the game loads).
2. **Vite's module loader drew from them too.**
   - Problem: it names each request with `Math.random` (nanoid), whenever the driver imports `skills.ts` mid-run.
   - Fix: `run.ts` gives its requests the native generator.
3. **Art that lands by the real clock.**
   - Problem: the driver waited for the monster bank's looks before stepping on, but not for these:
     - its missiles (`bank.loading`);
     - the class's skill art (a skill waits to fire until its art is in);
     - the next area's floor and scenery (the border waits for them);
     - the stills `MonsterBank.cutStills` cuts of fallen bodies (a body's still decides which modes of a look are kept, and so which looks fit the budget).
   - Fix: `loading()` in `driver.ts` now waits for all of them. The bank counts its cuts in flight (`MonsterBank.cuts`).
4. **Real-time frames after each act came in.**
   - Problem: the ticker runs between acts (the loading screen), and it went on updating the world, unsteered and by the frame's real length, until the driver's next look stopped it.
   - Fix: stepped, the world now moves only by the driver's own steps.
5. **The act's demand clock.**
   - Problem: `Director.ready()` counts down the once-a-second request for monster art, and the loading screen polls it every 100 ms of real time. After each act the requests were out of step by however long the load took. The first run to show it parted when Chrome dropped a fallen super unique's look a second later than Node.
   - Fix: the timer starts over when the wait ends (`stage.ts`).
6. **The world's first frames.**
   - Problem: Chrome played real-time frames between the run's start and the driver arriving.
   - Fix: the seed's hook stops the ticker as the run starts.
7. **V8's own math.** `Math.sin`, `Math.cos` and `Math.pow` (and `**`) differ by one unit in the last place between Node 22's V8 and Chrome 141's. That's 3% of inputs for sin and cos and 9% for pow; tan, exp, log, atan2, hypot and sqrt agree on every input tried (`mathprobe.ts`). A one-ulp difference in a monster's step grows, through who hits whom first, into a different run within a few minutes.
   - `--pin-math` swaps the three for versions built on tan, exp, log and multiplication, the same to the bit in both. They're a few ulps less exact, which no balance number can see (`tests/headlessHarness.test.ts`).
   - The game's four non-integer `**` powers now go through `Math.pow` so they can be pinned. In a browser that's the same function.
   - Since HOR-1167 (20 Oct): Node 26's V8 and Chrome 156's part on tan, exp, log, atan and atan2 too, so pinned functions built on them parted as well, and parity failed on any commit. `--pin-math` now pins sin, cos, atan, atan2, exp, log, pow and hypot as FreeBSD's msun in plain arithmetic, on no engine function but sqrt. `mathprobe.ts` probes the pinned ones in both engines after the native ones, and fails if any part.

Two of these were Chrome against itself, not Chrome against Node:
- Before (3), a seeded browser run parted from itself at about 3 minutes depending on how fast Chrome was going: a traced run, slowed by its stack captures, played differently.
- Before (5), runs could part at every act change.

The browser harness is now reproducible on its own, which matters even if matrix.ts never moves.

### Results

Seed 1, `--pin-math`, fresh Normal, kiting, the smart build, 10 minutes:

| Class | End (both) | Level | Kills | Gold | Picks | Frames | Same minute by minute |
|---|---|---|---|---|---|---|---|
| Sorceress | time limit, Act II | 26 | 1723 | 866 | 25 | 36028 | every minute, every pick |
| Barbarian | time limit, Act II | 27 | 1401 | 1604 | 28 | 36002 | every minute, every pick |
| Necromancer | time limit, Act II | 27 | 2445 | 1551 | 29 | 36029 | every minute, every pick |

"Same" means each minute's whole row is equal: level, kills, life, damage taken and dealt, P/T, the field's census, and deaths. A whole run, the Sorceress with `--equip` and no time limit, also played the same in both: Baal killed at 36 minutes, level 61, 14,531 kills, all 58 picks. Before fixes (3) and (5) that run parted at minute 17.

Without `--pin-math`, seeds 1-5 each, the same arms. Each pair parted in its first 1 to 3 minutes, but for one Sorceress run that died the same way in both at 3 minutes, before any ulp mattered. Medians (range):

| Class | Measure | Chrome | Node |
|---|---|---|---|
| Sorceress | level at 3 / 6 / 10 min | 12 / 18 / 27 (12-28) | 12 / 19 / 27 (12-27) |
| Sorceress | kills at 10 min | 2322 (660-2425) | 2250 (660-2427) |
| Sorceress | P/T Act I, Act II | 9.43, 6.44 | 10.24, 5.00 |
| Sorceress | deaths | 1 | 1 |
| Barbarian | level at 3 / 6 / 10 min | 12 / 18 / 27 (25-28) | 12 / 18 / 27 (27-27) |
| Barbarian | kills at 10 min | 1360 (1303-2213) | 1500 (1420-1862) |
| Barbarian | P/T Act I, Act II | 14.09, 11.19 | 13.06, 10.96 |
| Necromancer | level at 3 / 6 / 10 min | 12 / 20 / 27 (25-27) | 10 / 19 / 27 (27-28) |
| Necromancer | kills at 10 min | 1839 (1302-2574) | 2031 (1603-2909) |
| Necromancer | P/T Act I, Act II | 13.39, 9.22 | 11.98, 10.34 |

At five runs a class, every median is inside the other side's range: no sign of a difference, as there shouldn't be one once the pinned runs agree to the bit. Two Chromes on two V8 versions would part from each other the same way. A player's browser is no closer to "the" run than Node is.

## Speed

Each a 10-minute fresh Normal run (Sorceress seeds 11-18 for the throughput rows):

| | Chrome (matrix.ts) | Node (run.ts) |
|---|---|---|
| One run, alone | 29-32 s | 19-23 s (5 s of it Vite and the manifests) |
| A whole run to Baal, `--equip` (36 game minutes) | 112 s | 75 s |
| 8 runs, one at a time | ~250 s | 169 s |
| 8 runs, 2 at once | 152 s | 94 s |
| 8 runs, 4 at once (4 cores) | 139 s | 59 s |
| Peak memory a run | ~1.4 GB (all of its Chrome's processes) | 0.65-0.85 GB at 10 min, 1.36 GB over the whole run |

- **One run** is about 1.5 times as fast. Stepped runs never drew anything in Chrome either (the driver steps `update` with the ticker stopped). What Node saves is decoding and uploading the art, Chrome's start-up and its processes. The game's own update is most of a run in both.
- **Throughput.** Chrome stops gaining past two workers on 4 cores: each run keeps a renderer, a GPU process on SwiftShader and the browser process busy. A Node run is one thread, and four at once on four cores took 59 s for what Chrome's best took 139 s: 2.4 times.
- **On the Mac.** Not measured here. The ticket says the Mac holds at most two Chrome jobs at once, and the Mac's Chrome draws on a real GPU, so its single-run gain will be smaller than on SwiftShader. A Node run needs a core and about 1-1.5 GB, so a Mac with 10 or more cores and 16 GB or more should hold 8 to 10 at once. The pacing check, 50 to 70 minutes today, would then take roughly a quarter to a third of that, by this VM's per-core rate. The follow-up should measure it.

## What it's worth

- **Throughput:** 2-3 times as many runs an hour on the same machine, more as cores allow, with no Chrome to keep in step.
- **Seeds.** A balance change can be judged on the same seeds before and after. The two runs share every roll up to the first one the change touches, so far fewer runs tell the change from the noise. With `--pin-math` a Node run can also be checked against Chrome's, to the bit, whenever it's in doubt.
- **The caveat:** the headless run trusts that nothing in play reads what's drawn. Today nothing does (the parity above is the proof), but a future change that reads a pixel back, or a DOM element's size, would make the two differ silently. A periodic `--pin-math` parity run of a few seeds in both catches that.

## Changes on this branch that touch the game or the browser harness

- `src/game/cosmeticRandom.ts`, used by `audio.ts` and `lighting.ts`: sounds and lights no longer draw from `Math.random`. Nothing changes in play.
- `bestiary.ts`, `stage.ts`, `upgrades.ts`: four `a ** b` with a non-integer `b` written as `Math.pow(a, b)`, the same function in V8.
- `stage.ts`: `Director.ready()` starts the act's demand timer over when its wait ends. An act's first request for monster art comes on its first frame in play rather than up to a second later.
- `monsterBank.ts`: `cuts`, the stills being cut.
- `driver.ts`:
  - `loading()` also waits for the bank's missiles and cuts, the class's skill art, and the next area's floor and scenery;
  - stepped, the world moves only by the driver's steps.
  - The first change plays out in real time and so costs no world time. The second drops the few unsteered real-time frames that followed each act's arrival.
  - Pacing numbers may move within their noise; a re-baseline on the follow-up's first check settles it.
- `matrix.ts`: `--seed`, `--pin-math`, `--trace`, `--trace-detail`. Without them it plays as before.

## Follow-up

**Done in HOR-515:** matrix.ts plays in Node by default, and `--browser` keeps Chrome. See [2026-10-17-headless-matrix.md](2026-10-17-headless-matrix.md) for the equivalence and the speed. The plan as it stood:
- `--headless` (the default once it's proven) plays each job with `run.ts`'s engine in a worker process. The rest stays as it is: jobs, records and checkpoints.
- What `run.ts` doesn't wire up yet: `--from-act` and checkpoints, `--continue`, `--cow`, `--afk`, `--carry` and `--replay`.
- Cut the 5 s start: bundle the game once with esbuild instead of Vite's SSR loader per run, or play several runs per process.
- Workers default to the cores, with a memory cap a run.
- A parity check in CI or the pacing check: a few `--pin-math` seeds in both, failing if any minute differs.
- Measure it on the Mac.

## Reproducing

```bash
npm run fetch-d2                      # docs/cloud.md
# One seeded run each way, then side by side:
node tools/harness/matrix.ts --browser --classes sorceress --builds smart --modes kite --runs 1 --minutes 10 --workers 1 \
  --seed 1 --pin-math --out /tmp/b      # --browser since HOR-515: matrix.ts plays in Node without it
node tools/harness/headless/run.ts --class sorceress --minutes 10 --seed 1 --pin-math --out /tmp/n.json
node tools/harness/headless/compare.ts /tmp/b/sorceress-smart-normal-kite-1-seed1.json /tmp/n.json --labels browser,node
# Folders of runs, class by class:
node tools/harness/headless/compare.ts --dirs <chrome dir>,<node dir> --labels browser,node
# Where two runs part: --trace 40000 on both, then compare their records' trace.frames.
node tools/harness/headless/mathprobe.ts
```
