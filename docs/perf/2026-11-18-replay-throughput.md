# Replay throughput: a process's start without Vite (HOR-8013, 18 Nov)

The replay box (a CCX23, 4 vCPU, 4 slots) fell behind on 18 Nov: its background backlog grew from 55 to 119 jobs. This is where a job's time went on our own bots' runs, what was cut, and jobs an hour before and after. Measured on the Windows PC (Ryzen 7 5800X3D, Node 22.23), every process pinned to 4 logical CPUs (12-15: two cores and their SMT siblings, as a CCX23's 4 vCPU are) at below-normal priority, while the PC played a game and ran the WSL test runner and other sessions: the absolute seconds are this PC's under load, roughly twice the quiet runner's (7.5-7.9 s a replayed minute here, 3.4 on the runner, [the 15 Nov baseline](2026-11-15-replay-bench.md)), so read the before and after side by side, never against another day's.

## Short answer

- **A process's start was most of what a short job paid beyond its play:** 1.3 s for Vite's server, then 4.0-4.4 s transforming the game's TypeScript on its first page (quiet), 7.5-7.9 s under load. The box ends a process every 4 jobs (`REPLAY_JOBS_A_PROCESS`), so every fourth job paid it.
- **Cut:** each build's modules as Vite made them are kept by the service (`tools/replay/modules.ts`, `/data/modules/<build>.json`) and every later process starts from them with no Vite. A process's first page boots in 0.56-0.63 s instead of 7.5-7.9 s, its first job takes 5-6 CPU-seconds less, and the process holds 200-250 MB less (no Vite server).
- **Jobs an hour, 4 slots, 4 jobs a process, the same jobs:** short Terror clears 519 → 556 (+7%), all 22 jobs 449 → 491 (+9%).
- **The same at every tick:** 9 jobs replayed with the cache and without, each line of every tick's trace the same and every verdict the same, art present and art withheld; each the same as its live game at every tick with art present; 8 jobs played one after another in one cached process the same as each alone without it. `check.ts --only clean,damage,speed,god,forge,clock,stack,reach,tail,release` with the cache in its service: every clean run proven, every cheat refused, every tail settled.
- **Left:** the world's own step is 75-80% of a short clear's replay (HOR-8014: monsters' movement and the grid), the page's clock's real event-loop turn a tick 7-9%, the page and its camp 1.2-1.4 s a job. None of it is the tools'.

## The jobs

Played with `check.ts --soak bench` on this PC's local server (our bots' balance heroes, never a player's run), kept with `D2S_KEEP_JOBS`/`D2S_KEEP_ALL`: 22 Terror runs, 81.4 minutes. 7 were clears won in 2.2-3.8 minutes (the Amazon, Necromancer and Sorceress at tiers 1, 2 and 5), the kind that fills the box's queue; 15 ran into the 4-minute cap (tiers 1, 2, 5, 10, 20). Every run proven when played (the second play's soak: 9 of 9, its service already on the cache).

## Where a short clear's replay goes

`bench.ts --warm` with `D2S_BENCH_PARTS`, three T1 clears in one cached process (17-20 s each under load):

| part | share |
|---|---|
| the world's step (`game.update`) | 75-80% |
| the page's clock between ticks (a real event-loop turn a tick; the page's own timers ran 0.02 s of it) | 7-9% |
| the rest of a tick (commands, tallies, awaits) | 5-7% |
| items' hashes and checksums | 2-4% |
| the page, its camp and the act's load, outside the act's ticks | 1.2-1.4 s a job (7%) |
| the page's boot (modules evaluated afresh) | 0.1-0.5 s |

Before the cut, a process's first page added 7.5-7.9 s more (5.4-5.7 s quiet).

## Jobs an hour

`bench.ts --slots 4 --jobs-a-process 4`: every job handed at once to the service itself (`service.ts`, 4 slots, a process ending after 4 jobs, as the box), a first job alone untimed so the service stands as it does once it has played the build; `--module-cache off` for before. Rounds alternated off, on, off, on.

| | before | after | |
|---|---|---|---|
| Short clears (the 7, three times: 21 jobs, 62.7 min) | 532 / 506 | 537 / 574 | +7% |
| All 22 jobs (81.4 min) | 452 / 445 | 484 / 497 | +9% |
| CPU-seconds, short clears (the workers' own, after ready) | 503 / 523 | 487 / 469 | -7% |
| CPU-seconds, all 22 | 638 / 622 | 592 / 579 | -7% |
| A process's first job: page boot | 7.5-7.9 s | 0.56-0.63 s | |
| A process's first job: CPU | 28.9 s (clears), 34.3 s (all) | 23.6 s, 28.5 s | |
| A later job: page boot | 0.38-0.39 s | 0.39-0.41 s | |
| A process's resident memory after its first job | 668-689 MB | 421-481 MB | -200 to -250 MB |
| A process's peak over its 4 jobs | 1,318-1,427 MB | 1,252-1,509 MB | |

Every verdict agreed in every round. The rounds of one side came 5% apart (the PC's other load), so the gain is the rounds' means, measured twice each way.

**On the box:** its first page's transforms are CPU like the rest, so a fourth job's start goes at the same share. The image's Vite (8.3.4) is this checkout's, its module-runner file the same. A process idle 5 minutes ends (`REPLAY_IDLE_MS`), and every new one now starts in about a second, so the box's quiet hours lose less too.

## Proof

- `bench.ts --trace` on the first 9 jobs: without the cache (`--module-cache off`) and with it, each set against its live game's trace (every tick's checksum the same, 3,881-7,259 ticks) and against each other (`--against`: every line the same, every verdict the same).
- Art withheld (`D2S_ART_WITHHELD`): with the cache and without, every line and verdict the same. Both part from their live games near tick 70 on this PC's extraction, which has no `timings.json`: a monster's attack and cast take their length from its art's frames there. Not the cut's (it parts the same without it); the beta's extraction has `timings.json` (HOR-8012 measured on it).
- `--warm`: 8 jobs played one after another in one cached process, each the same at every tick and in its verdict as that job alone without the cache (HOR-8013's rule: nothing of one job reaches the next).
- A cache missing 40 of its modules: Vite started for them mid-page, every tick the same as the live game, the 40 kept again.
- `check.ts --seconds 45 --only clean,damage,speed,god,forge,clock,stack,reach,tail,release`, the service on the cache: every check ok, "every clean run proven, every cheat refused, every tail settled"; its replays booted in 0.1-0.3 s but each build's first (3.9-4.0 s: "dev" and the release build 20261112.1, a cache each).
- `tests/replayModules.test.ts`: a stale entry never handed out; the transport stands the real clock and generator in for Vite's call's start alone. Its first version held them across the call's await: the page's code that ran meanwhile armed real timers, a 2-minute clear replayed in 192 s where it took 65 s, its CPU four times as much; caught by the bench, every tick still the same.

## Leads not taken here

- **A background job stopped for another** (`x-d2s-spare`, HOR-7772's round 3) is killed with its process and played from its start next time: on a box short of room, its work so far is replayed again. With the cache, the restart's start costs about a second instead of 5-8; the play itself is still lost. Whether to let a background job near its end finish is the server's policy.
- **The world's step** (75-80%): HOR-8014.
- **Pixi's own import** is most of a cached process's start (1.3 s here under load, before ready): one bundled file might load faster than Node's ESM over Pixi's hundreds; not measured.
