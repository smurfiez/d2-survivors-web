# The balance matrix in Node (HOR-515)

**Verdict:** `matrix.ts` now plays in Node by default, and so do `balance:quick` and `balance:pacing`. `--browser` keeps the Chrome path. Seeded runs with `--pin-math` write the same record in both, to the bit, in every mode the matrix has: 26 cells over every flag, and 28 pairs from the speed runs. On a 4-core VM the same 14 runs take 119 s in Node, against 300 s for Chrome at its best (2 workers) and 520 s at its default (1 worker on 4 cores). That's 2.5 times as fast as Chrome's best and 4.4 times its default.

It builds on HOR-513's spike ([2026-10-17-headless-harness.md](2026-10-17-headless-harness.md)). Branch `claude/hor-515-headless-matrix`. Measured in a cloud session on a 4-core VM with 16 GB: Node v22.22.0 (V8 12.4) against Playwright's HeadlessChrome 141.0.7390.37 on SwiftShader, with `public/d2` mirrored by `npm run fetch-d2`.

## What changed

- **One run, two engines.** `tools/harness/job.ts` is the matrix's run, taken out of `matrix.ts`. It holds the job and its URL, the checkpoint restore, the driver's options, the wait for the end, the record read off `window`, and the checkpoints saved. It drives a `Page`: three calls, `evaluate`, `driver` and `sleep`.
  - Chrome's page is the tab, over CDP.
  - Node's page is the process itself, where `window` is `globalThis` and `sleep` waits on the virtual clock.
  - Every field of the record comes from the same code in both.
- **Node by default.** `matrix.ts` forks a worker process per worker slot (`tools/harness/headless/worker.ts`). No Vite server and no ports. `--browser` plays as before. `--headless` is accepted and changes nothing. Each Node record also carries `headless`, `bootSeconds`, `processRun` and `maxRssMB`. `matrix.json` names the engine and the worker count of each invocation.
- **Every flag works in Node.** `--from-act` and checkpoints, `--to-act`, `--continue`, `--cow`, `--afk` and `--afk-from`, `--carry`, `--bare`, `--replay`, `--equip`, god mode, Nightmare and Hell, `--seed`, `--pin-math`, `--trace`. All of them were in the parity cells below.
- **The 5-7 s start is paid once per process.**
  - Loading the game's modules through Vite's SSR loader cost 5.1 of a run's 6-7 s before play: transforming the TypeScript of 164 modules. Evaluating them again from Vite's kept transforms takes 0.1-0.2 s.
  - So a worker's process plays up to 8 runs (`--runs-per-process`). Each run is a new page: env.ts installed again on a reset clock, the last run's globals deleted, Math's own functions put back, and every game module evaluated afresh.
  - A run played as a process's 3rd is the same to the bit as one played in a process of its own (checked, and in the speed runs below: `node` against `node-rpp1`).
  - A process goes after an errored run, after its 8 runs, or once its memory passes half of `--max-memory`.
  - This beats bundling the game with esbuild. The driver imports game modules by root path mid-run (`/src/game/skills.ts`), and a bundle would also stop the game loading as the dev server loads it.
- **Workers default to the cores** in Node, at most one per 2 GB of memory. Chrome keeps a quarter of the cores. `--max-memory` (MB, default 4096) is a run's heap cap. A run past it errors, and the matrix goes on.
- **The parity check.** `npm run balance:parity` (`tools/harness/headless/parity.ts`) plays a few seeded, pinned cells in Chrome and in Node. By default that's 3 classes, 6 minutes, `--equip`. It compares every field of each pair of records except the timings, and fails if any differs.
  - It can't run in CI, which has no `public/d2`. So the full pacing check runs it first, and a failure fails the check.
  - `--no-parity` skips it, and `--parity` adds it to `--quick` or `--arms`.
  - `--compare <a> <b>` compares two folders played already.
- **The pacing check** plays its arms in Node. `--browser` plays them in Chrome, at `--workers 3` unless given, as before. Its report names the engine and the parity result.
- **`headless/run.ts`** is now a thin wrapper over the same boot and `playJob`, for one run by hand.

## Three things that kept runs from being the same

HOR-513's parity covered fresh Normal runs. Over every flag, three more causes came up. Each is fixed on the branch.

1. **The world went on after the run's end.**
   - Problem: the driver started the ticker again as a run ended. Until the matrix read the record, the world kept moving in real time, and the last act's probe counted it: its end, kills and damage dealt. In Chrome that was 0.5 to 2 seconds of world time, by how soon the next poll came. In Node it was up to the poll's 2 virtual seconds.
   - Fix: a new driver option, `hold`, keeps the world where the run ended. The matrix sets it in both engines.
   - Effect: Chrome's records lose that bit of noise. Only the last act's probe totals change, by those few seconds.
2. **Carried kits weren't seeded.**
   - Problem: `?carry` and `?replay` roll the carried gear with `Math.random` after the game starts but before the run's `reset()`, which is where seed.ts seeded. A seeded Nightmare, Hell or replay run wore different gear on every page load, Chrome against Chrome too.
   - Fix: seed.ts now seeds that stretch from a stream of its own (`seed ^ 0x5bd1e995`) as `window.game` is set. By then the game's modules have loaded, so sounds and lights keep the browser's own generator.
3. **`**` wasn't pinned.**
   - Problem: `--pin-math` pins `Math.pow`, but the game still wrote 36 powers as `a ** b`. Node 22's V8 and Chrome 141's differ by an ulp on `**` as on `Math.pow`: 17 of 120 of `1.03 ** k`, `0.92 ** k`, `1.1 ** k` and `1.4 ** k` for k = 1 to 30 (`1.03 ** 12`, `0.92 ** 6`, ...). That covers Charsi's ranks, the upgrades, item stats, class passives, XP and the doom curve.
   - What it did: runs with ranks or gear agreed in every played number, but their probe's damage totals were an ulp apart (relative 1e-16 to 2e-12). A long enough run could flip a cooldown on it.
   - Fix: they now call `Math.pow`, which is the same function as `**` in any one engine, so play doesn't change.
   - A test (`tests/headlessHarness.test.ts`) allows `**` only for squares and exact powers of 2 and 10, which agree.

## Equivalence

Seed 1, `--pin-math`, smart builds, kiting unless god. Each cell was played by `matrix.ts --browser` and by `matrix.ts`, both on commit 3bbf5ed, and compared field by field. The script and every record are in `tools/harness/reports/baseline/hor515-parity/` (`cells.sh`, `README.md`).

| Cells | Flags | Runs | End (each the same in both) | Same |
|---|---|---|---|---|
| Fresh Normal, 7 classes | `--equip`, 10 min | 7 | time limit in Act II, levels 26-28, 1,632-2,791 kills | 7 of 7 to the bit |
| Gearless Normal: Sorceress, Barbarian, Necromancer | 10 min | 3 | time limit in Act II, level 27 | 3 of 3 |
| God mode: Paladin, Druid | `--modes god`, 6 min | 2 | time limit in Act I, levels 20-21 | 2 of 2 |
| Nightmare, carried kit: Sorceress, Paladin | `--difficulties nightmare --equip`, 8 min | 2 | time limit in Act II, levels 34-35 | 2 of 2 |
| Hell, modest kit: Amazon | `--difficulties hell --carry modest`, 6 min | 1 | died in Act I at 285 s, level 31 | 1 of 1 |
| Hell, a finished Normal's kit: Necromancer | `--carry replay --equip`, 6 min | 1 | time limit in Act I, level 32 | 1 of 1 |
| Returning player: Druid, Assassin | `--replay --equip`, 8 min | 2 | time limit in Act II, levels 26-27 | 2 of 2 |
| Cow level: Sorceress | `--cow`, 8 min | 1 | time limit in Act I, level 22, 1,643 kills | 1 of 1 |
| Standing still: Assassin, Amazon | `--afk --equip`, 6 min | 2 | died in Act I at 60 and 74 s | 2 of 2 |
| From Act II's checkpoint: Sorceress, Necromancer | `--from-act 2 --equip`, 14 min | 2 | time limit in Acts II and III | 2 of 2 |
| Act II alone: Barbarian | `--from-act 2 --to-act 2 --equip` | 1 | act limit at 761 s, level 32 | 1 of 1 |
| A whole run: Sorceress | `--equip`, 60 min | 1 | Baal killed at 36 min, level 59, 13,921 kills, all 61 picks | 1 of 1 |
| Continued past Baal: Sorceress | `--from-act 5 --continue 1 --equip`, 52 min | 1 | time limit in Nightmare's Act II, level 65, 23,696 kills | 1 of 1 |
| **All** | | **26** | | **26 of 26 to the bit** |

"To the bit" means every field of the two records is equal. That's stricter than HOR-513's "same minute by minute", which compared each minute's level, kills, life, damage and P/T, with P/T within 1e-6. Here it's every minute's whole row, every pick, the end, the probe (each act, every death, life every 5 s, the census every 10 s, damage dealt and taken by source), the gear worn and each swap, the chests, the missiles, and the checkpoint restored. The only fields left out are the timings: `realSeconds`, plus Node's own `bootSeconds`, `processRun` and `maxRssMB`.

The 14 speed runs below (seeds 11 and 12, the 7 classes, fresh `--equip`, 10 minutes) were also compared twice: Chrome at 2 workers against Node at 8 runs a process, and Chrome at 1 worker against Node at 1 run a process. That's 28 of 28 more pairs the same to the bit.

Unseeded runs, which is what the pacing arms play, draw from Math.random and differ run to run in either engine. They're the same game, so they sample the same distribution. HOR-513 checked that over seeds 1-5 without `--pin-math`, and it found no sign of a difference.

## Speed

The same 14 runs (the 7 classes × 2 seeds, fresh Normal `--equip`, 10 minutes, `--pin-math`), one way after another on an idle 4-core VM:

| How | Workers | Wall | A run (median, range) |
|---|---|---|---|
| Chrome, matrix.ts's default here | 1 | 520 s | 37 s (33-42) |
| Chrome, HOR-513's best on 4 cores | 2 | 300 s | 42.5 s (38-46) |
| **Node, the new default** | 4, 8 runs a process | **119 s** | 27.5 s (24-38) |
| Node, a process a run | 4 | 136 s | 34.5 s (32-38) |

- **4.4 times as fast as Chrome's default, 2.5 times its best.** HOR-513 measured 2.4 times for Node at a process a run against Chrome's best. Playing several runs per process adds 12% more (136 s down to 119 s): runs after a process's first start in 0.1-0.2 s instead of 5-7 s.
- **Memory.** In a process of its own, a Node run peaked at 0.64-0.87 GB. A process 3 or 4 runs in held up to 1.2 GB. The recycling (a new process past 2 GB, or after 8 runs) keeps it there. Chrome's runs take about 1.4 GB each (HOR-513).
- **The everyday commands, in Node on this VM:**
  - `npm run balance:quick` (21 runs of 12 minutes): 3.5 minutes, and its check passed.
  - `npm run balance:pacing -- --quick --parity`: 5.2 minutes. That's 1.6 for the parity check's 3 cells both ways (3 of 3 the same to the bit), then 3.6 for the fresh arm's 7 runs, each a whole run to Baal or a death.
- **The pacing check** is 154 runs, about an hour in Chrome on the Mac at `--workers 3` with a GPU. Not measured here: a full check on this VM would take most of an hour of Node time, and the parity cells were the better use of it. By the per-run rate above it should take roughly a quarter to a third of Chrome's time on the same machine, with more cores helping in proportion.

## Not done here

- **Measure it on the Mac.** Workers at once, and the pacing check's wall time against today's 50-70 minutes. That has to be the local session. The Mac needs no browser slot for it now: the matrix and the pacing check play in Node, and only the parity check's Chrome half and `--browser` take one.
- **Re-baseline the pacing check.** `targets.ts` BASELINE is main's runs at 3b4b4f1, played in Chrome before HOR-513 changed what the driver waits for and before `hold`. Its Main column is what tonight's balance branches compare against, so it's left as it is. Re-baseline with a full check on main once this merges.

## Reproducing

```bash
npm run fetch-d2                                         # docs/cloud.md
npm run balance:parity                                   # 3 seeded cells in Chrome and Node; exits 1 if any differs
node tools/harness/matrix.ts --classes sorceress --minutes 10 --seed 1 --pin-math --out /tmp/n               # Node
node tools/harness/matrix.ts --browser --classes sorceress --minutes 10 --seed 1 --pin-math --out /tmp/b     # Chrome
node tools/harness/headless/parity.ts --compare /tmp/b /tmp/n
S=/tmp/hor515 tools/harness/reports/baseline/hor515-parity/cells.sh        # every cell above, both ways
S=/tmp/hor515 tools/harness/reports/baseline/hor515-parity/speed/speed.sh  # the speed table
```
