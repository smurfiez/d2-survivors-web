# Replay cost: where it goes, and the world's hot paths cut (HOR-8382, 21 Nov)

Launch day: about 400 players on live, the replay box (CCX33, 8 slots) and the owner's PC (4) only just keeping pace, the background queue at about 170. The box's journal that day: 3.06 CPU seconds a replayed minute, 1,562 jobs, 52,447 CPU seconds, the background 55% of the jobs and 23% of the CPU. This is where a replay's time goes on today's code, what was cut, and what a denser Terror field would cost.

Measured on this Mac (an M4, Node 26.10, `nice`, the heavy lock held, load 3-5). The Mac's access to the external disk hung that day, so every measure played from a copy of the branch on the internal disk.

## Two facts that shape every option

- **A replay already plays in Node, with no browser.** `worker.ts` boots the game on the headless harness (`boot.ts`, `env.ts`, Vite's module runner, cached modules since HOR-8013). Chrome is `tools/replay/chrome/` alone, a diagnosis.
- **A run replays on its own build's code.** The service starts `<build>/tools/replay/worker.ts` from the build's simulation in R2 (`bundle.ts`: `src/`, the harness, `tools/replay/`). Only `service.ts`, `format.ts` and the Dockerfile are the image's. So a cut in the game, `play.ts` or the harness reaches only runs played on a build released after it. A rebuilt box changes only the service.

## Where a job's time goes

Six runs our bots played on this branch (`benchmark.ts`: the Necromancer, the Paladin and the Sorceress at Terror 1 and 20, 3 minutes each, 17.8 replayed minutes, 32,112 ticks), every one agreed. One process for the six, as the box plays them (`bench.ts --warm`, `D2S_BENCH_PARTS`): 1.70 s a replayed minute, 35 times real time.

| part | share |
|---|---|
| the world's step (`game.update`) | 78% |
| the rest of each tick (commands; `tally`'s `Game.checkpointRun` after every tick, runSave's capture and JSON) | 10% |
| the page's clock, a real event-loop turn a tick | 6% |
| checksums and item hashes at checkpoints | 3% |
| the page's boot, its camp and the act's load | 3% |

Inside the step (CPU profile, inclusive): `updateEnemies` 19% (`think` 14%, `approach` 13%, `walk` 8%, `separate` 4%), `grid.ts` `query` 9% (self 6%, the most of any function), `updateSkills` 8% (`baseOf` 3%), `updateProjectiles` 4%, scenery's `aroundProps` 4%, `enemiesWithin` 4%, hostile missiles 3.5%, scenery's `layout` 3%. GC 4%. No function above 6% self.

- **Deep tiers aren't dearer a minute.** Players' Terror 167, 176 and 180 Amazon runs (kept cases, played on other data, replayed till they part at batch 10-16): 2.20, 2.26 and 1.79 s a replayed minute, against 1.58-1.92 for our bots' Terror 1 and 20. Every run, deep or not, stands at about 85-110 monsters alive. (Traced, the same runs took 11-14 s a minute: a trace writes every tick's checksum and fields, and grows with the horde. Measure without it.)
- **The heap cap** (`REPLAY_HEAP_MB`) 7168 against 1536, one process, two rounds each: 1.70 / 1.69 against 1.68 / 1.69 s a minute. None on one core.

## What a tick costs by the monsters alive

Each tick's step timed against the monsters alive (a scratch copy of `play.ts`, never committed), the bots' six runs and the players' deep ones, the first 300 ticks of each left out:

| alive | ms a tick |
|---|---|
| none | 0.25 |
| 75-99 | 0.81 |
| 100-124 | 0.94 |
| 125-149 | 1.10 |
| 150-174 | 1.30 |

About 7 µs a monster a tick, on 0.17 ms of its own.

**A Terror field twice as dense** (the owner's question, 21 Nov): `terrorWaves.ts` `WAVE_FIELD_FROM` and `WAVE_FIELD` doubled in a scratch copy (80 → 150 standing became 160 → 300), and our bots played three Terror 20 runs of 3 minutes on it and three on today's field, each replayed as the box plays it:

| | today's field | twice the field |
|---|---|---|
| monsters alive, mean (most) | 100 (131) | 195 (316) |
| the step, ms a tick | 0.86 | 1.40 (+63%) |
| a replayed minute | 1.59 s | 2.35 s (+48%) |

Per tick the cost grows about in step with the monsters, with no blow-up up to 300. How long a clear takes on a denser field isn't in it: these runs were cut at 3 minutes.

## The cuts (the world's hot paths, the next release's runs)

Each is bit-exact by construction and proven so:

- **`grid.ts`:** `cellKey`'s keys pass 2^31, so every lookup hashed a heap number. A near cell (|cx|, |cy| < 16,384, 786,432 units at 48 a cell) now goes by a small integer key. Any other goes by `cellKey` as before, and a far pair `cellKey` gives a near cell's key shares that cell's list, as it always did. A query reads the near cells from a table laid out over the frame's cells after the last insert, with no hashing (`lay`; past 65,536 cells, from the map). The same lists, in the same order (`tests/spatialGrid.test.ts` sets it against the grid as it was, near, far, colliding and not finite).
- **`skills.ts` `baseOf`:** a walk over every class's skills at every cast, now read once into a lookup (the kits' skills are fixed as they load; the first in their order, as `find` gave).
- **`enemies.ts` `separate`:** one callback for every monster's query, not one made for each.
- **`scenery.ts` `aroundProps`:** the floor distance to her worked out only past the way straight at her, which most monsters take every tick.
- **`scenery.ts` `animate`:** a page never drawn (`drawless.ts` `isDrawless`, a replay's) leaves the props' frames and see-through as they are: each piece's `see` and `lifted` feed its alpha alone, which nothing that plays reads. The opening chests' list is kept.

**Measured,** the six runs, one process, baseline and cut in turn, three rounds each:

| | baseline | cut | |
|---|---|---|---|
| the world's step (s, 6 jobs) | 23.43 / 22.99 / 23.10 | 19.50 / 19.42 / 20.22 | −14.9% |
| a job's wall time (s, 6 jobs) | 29.97 / 29.41 / 29.51 | 25.76 / 25.61 / 26.72 | −12.1% |

The grid's small key alone was −3.8% of the step, and the four cuts without the table −11.5%.

**The same at every tick** (`bench.ts --trace --against`): the six runs, every line of every tick the same as the baseline's and as their live games' (5,459 of 5,460 ticks each), every verdict the same. And the 24 kept player jobs (a local folder: every class, Softcore and Hardcore, Normal runs, continues, Terror 1 to 1,192, 81 replayed minutes, played on other builds and data so they part where they part), each replayed with the cuts and without: every line the same, every verdict the same.

## Leads not taken here

- **`tally` after every tick** (5.5%): `Game.checkpointRun` captures and stringifies the saved run every tick so the gold and experience counts read each rise. Cheaper only by changing what the replay counts, which HOR-7457, HOR-7881 and HOR-8133 made verdict-critical.
- **The page's clock** (6%): a real event-loop turn a tick, HOR-8133's ground.
- **Idle per slot** (3-5%): a slot's process waits that long each job. With 8 slots on 8 vCPUs that's core time lost; a ninth slot might take it back, to be measured on the box.
- **The rest of the step** (projectiles, minions, allocations, checksums) is the Windows PC's slice of HOR-8382.
