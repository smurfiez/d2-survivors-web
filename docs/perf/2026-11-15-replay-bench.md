# The replay benchmark's first baseline (HOR-7989, 15 Nov)

Where a replay's time goes, measured on the Windows runner (WSL2, 16 cores, AMD Ryzen 7 5800X3D, 16 GB, Node 26.13) with `tests/replayBench.test.ts` at f13a33e88 (orders 8 and 9) (`tools/replay/benchmark.ts`, [replay.md](../reference/replay.md)). Our own bots' runs only, never a player's: the balance check's fixed Necromancer, Paladin and Sorceress, a Terror run each at tiers 1, 20, 40 and 50, played for up to 4 minutes, kept, then each replayed twice in a worker of its own as the box does, every worker profiled.

## Short answer

- **3.39 seconds of replay a minute of play** (17.7 times real time; order 8, its two rounds 0.4% apart). A second order replaying the same kept jobs (order 9) came to 3.34, 1.4% apart, its CPU by area within half a point of the first.
- **No tier costs more than another:** tier 1 to 50 all sit between 2.9 and 3.8 s a minute; what a run costs is how long it is.
- **Each job's page boots in 2.8 s** on top (a fresh worker each job here; the box's processes play 4 jobs each since HOR-7982, so it pays that once in four).
- **The three places to look first** (the CPU's self time over 24 profiles, 393 s): monsters' movement and the grid (19.6%), the page's boot (14.4%), and drawing the replay never shows (8.9%). Below.

## The runs

12 runs, 46.4 minutes of play, all proven when played (`SOAK {"bench":{"runs":12,"proven":12,...}}`) and every replay agreeing at every act. Seconds a replayed minute, each round:

| run | class | tier | minutes | s a minute | boot s | peak MB | in the world's step |
|---|---|---|---|---|---|---|---|
| rBench01 | Sorceress | 1 | 3.26 | 3.25 / 3.45 | 2.87 | 1094 | 81% |
| rBench02 | Paladin | 1 | 4.03 | 3.72 / 3.35 | 2.84 | 1270 | 74% |
| rBench12 | Necromancer | 1 | 2.81 | 3.49 / 3.15 | 2.70 | 938 | 83% |
| rBench03 | Sorceress | 20 | 4.03 | 3.62 / 3.61 | 2.80 | 1117 | 86% |
| rBench04 | Paladin | 20 | 4.03 | 3.12 / 3.09 | 2.82 | 1000 | 84% |
| rBench05 | Necromancer | 20 | 4.03 | 3.30 / 3.68 | 2.78 | 1085 | 82% |
| rBench06 | Sorceress | 40 | 4.03 | 3.39 / 3.39 | 2.85 | 1075 | 86% |
| rBench07 | Paladin | 40 | 4.03 | 3.08 / 3.48 | 2.81 | 1130 | 78% |
| rBench08 | Necromancer | 40 | 4.03 | 3.53 / 3.61 | 2.79 | 1005 | 84% |
| rBench09 | Sorceress | 50 | 4.03 | 3.18 / 2.90 | 2.78 | 1103 | 86% |
| rBench10 | Paladin | 50 | 4.03 | 3.15 / 3.60 | 2.66 | 1141 | 81% |
| rBench11 | Necromancer | 50 | 4.03 | 3.79 / 3.39 | 2.87 | 1033 | 83% |

The replay's own parts are small: checksums 0.05-0.34 s a run, the items' checks 0.09-0.67 s, timers 0.43-0.64 s. Over 74% of a replay is the world's own step, the game played again.

## CPU by area

| area | share |
|---|---|
| simulation (the rest of the world's step) | 31.1% |
| AI and pathing | 15.7% |
| page boot | 14.4% |
| node and other | 9.9% |
| drawing and UI | 8.9% |
| missiles | 4.7% |
| idle | 4.1% |
| garbage collection | 4.0% |
| grid queries | 3.9% |
| items and gems | 1.8% |
| checksums | 0.9% |
| replay harness | 0.6% |
| sound | 0.1% |

The top functions by self time: the grid's `query` (3.3%), the enemies' `walk` and `updateEnemies` (2.7% each), the page's module transform (rolldown's parse and `transformSync`, Vite's module runner: 4.5% together), `runSave.ts` `checkpoint` (1.9%), `scenery.ts` `update` (1.4%), `skills.ts` `baseOf` (1.4%), the enemies' and scenery's `pushOut` (1.9%), and Pixi's `removeChild`, `ObservablePoint.set` and `Sprite`'s texture (2.6%).

## The three to look at first

1. **Monsters' movement and the grid (19.6%):** `grid.ts` `query`, `enemies.ts` `walk`, `updateEnemies` and `pushOut`, `scenery.ts` `pushOut`. It's the world's own rules, so a change here must keep every checksum (the replay's and the live game's alike): fewer or cheaper queries for the same answers, never different answers.
2. **The page's boot (14.4%, 2.8 s a job):** most of it is Vite turning the game's source into modules as each page starts. The box plays from the build's simulation bundle, and a process plays 4 jobs, so it pays this less than the benchmark does; worth measuring on the bundle before acting.
3. **Drawing nobody sees (8.9%):** a replay is headless, yet Pixi's containers, sprites and textures still move with the world (`removeChild`, `ObservablePoint.set`, `Sprite` texture), with `scenery.ts` `update`. What only draws can stay still in a replay, as long as nothing the simulation reads goes through it (HOR-7987: the simulation never reads art).

Runners-up: `runSave.ts` `checkpoint` (1.9%) and the garbage collector (4.0%).

## Measuring again

The jobs are kept on the runner (`~/.d2s-bench/jobs`), so the next benchmark replays the same work: a commit before a change and after it, each as a `file` order on `tests/replayBench.test.ts`, one order at a time ([stage.md](../../deploy/stage.md#on-the-test-runner)). Compare an order's seconds a replayed minute, the mean of its rounds, and its CPU by area. Rounds usually agree within 1%, but order 9's came 10% apart (3.50, then 3.18: its first round slower), so take a change as real only past about 5%, or measure each side twice.
