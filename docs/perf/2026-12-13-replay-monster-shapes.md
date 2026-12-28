# Replay cost: one shape for every monster, the lava pools' far skip (HOR-9403, 13 Dec)

The AX42's replay service was CPU-bound at the 13 Dec peak: completed work filled about 97% of its worker time, and places waited up to about 75 minutes (the online replay audit of 13 Dec). The box wasted little. Craft losses were about 5% of Craft runs over 7 days (89,622 won, 709 deaths, 4,027 quits), diverging replays already stop at their first missed checkpoint, and re-draft re-asks were under 1%. So the lever was the cost of each replay.

## What the box spends (its timing lines, 24 h to 13 Dec 19:00 UTC)

| kind | jobs | CPU s | CPU s a replayed minute, median (p90) |
|---|---:|---:|---|
| Craft | 4,711 | ~100,700 | 9.3 (13.1) |
| Terror 1,000+ | 577 | ~69,400 | 23.6 (36.5) |
| Terror 500–999 | 333 | ~16,900 | 16.2 (28.8) |
| Terror under 100 | 81 | ~2,900 | 9.9 (18.4) |
| campaign runs | 19 | ~3,400 | 5.7 (7.7) |

Craft and deep Terror are nearly all of it. The monster field doesn't grow with the tier (`terrorWaves.ts` `WAVE_FIELD`), yet a deep tier's minute costs about 2.4 times a low tier's. The [21 Nov profile](2026-11-21-replay-hotpath.md) found them about equal.

## The fixtures

Our own bots' runs, never a player's (`benchmark.ts`, `check.ts --soak bench`, which now opens tiers past 50 by the local server's `/local/terror`), kept in `~/.d2s-bench/jobs-9403`:

- Terror 10, 500, 1,000 and 1,500, the Necromancer and the Paladin, 3 minutes at most each (eight runs, all proven);
- Craft at Terror 101 (`check.ts --only craft --craft-win`): the Sorceress's won, the Barbarian's left in The Smith's fight (both proven, the same at every tick).

43.2 replayed minutes in all. The kept player cases on T9 (`d2s-data/cases`: Terror 167 to 1,192) were played on other data and part from their live games at once, so they cover 150–850 ticks each: a check of sameness only, never a measure.

## Where the time went

Each frame system timed in turn (a scratch copy of `frameGuard.ts`'s `run` on the real clock, never committed; the game's own clock is a replay's):

| run | step (s) | monsters | of which separation | lava pools |
|---|---:|---:|---:|---:|
| Terror 1,000 Necromancer | 5.0 | 3.2 | 1.8 | — |
| Craft Sorceress | 12.0 | 3.6 | 1.5 | 1.9 |
| Terror 1,500 Paladin | 3.3 | 2.2 | 1.3 | — |
| Terror 10 Necromancer | 3.2 | 1.2 | 0.3 | — |

Two findings:

- **A monster had one of 19 shapes.** `spawnEnemy` built it with conditional spreads (`...(aura && { aura })`) and some 35 optional fields set later in any order. A sample of the field held 19 key layouts, so every read of a monster's `x` anywhere in the game went through V8's megamorphic path. A separation looked at 41 monsters on average and found 3 overlapping, at about 30 ns a look.
- **The lava pools** (`craftRun.ts` `keepOutOfPools`) worked out every monster against every pool within 1,800 of her each frame, about 100 by 16, a `SimMath.hypot` each: a sixth of a Craft replay's step.

## The cuts

All bit-exact by construction:

- **`enemies.ts` `spawnEnemy`:** every field of `Enemy` in its literal, in one order, an absent one as `undefined`. The literal `satisfies` a type naming every key of `Enemy`, so a field left out is a compile error. `dress` and the Barbarian's Taunt set `undefined` where they used to `delete`. Unset reads as missing everywhere: no reader asks `in` of a monster or lists its keys but the checksum, which leaves out a field set to undefined (`checksum.ts` `plainFields`, HOR-8454), and the trace's detail (below). One layout in the sample after it.
- **`enemies.ts` `separate`:** its own loop over the grid's cells (`grid.ts` `listsNear`, the same cells' lists in `query`'s order), not `query`'s callback, which every search shares and V8 can't inline. `pushOut` asks the mounts map only of a monster that overlaps; either way a rider is left where it is.
- **`craftRun.ts` `keepOutOfPools`:** a monster further from a pool than its radius, its own and 41 more is skipped. Both ways the loop can act, pushed out (nearer than the pool's radius and 0.7 of its own) and turning aside (its edge under 40), need it nearer than that. The extra unit is room for `hypot`'s rounding.
- **`traceDetail.ts` `detail`:** each one's lines sorted by path, as the checksum sorts keys. The detail hash (`dh`, the harness's alone: `check.ts` sets a live game's against its replay's) had read fields in the order they were first set, which the one shape moved.

## Measured

On this Mac (an M4, Node 26.10, `nice`, the heavy lock held), `benchmark.ts --rounds 3`, one process a job, the ten runs:

| run | before (s a replayed minute) | after | |
|---|---|---|---|
| Craft, Sorceress (won) | 1.32 / 1.29 / 1.29 | 0.80 / 0.81 / 0.81 | −37% |
| Craft, Barbarian | 1.01 / 1.01 / 1.01 | 0.61 / 0.62 / 0.61 | −40% |
| Terror 1,000, Necromancer | 2.23 / 2.06 / 2.05 | 1.16 / 1.18 / 1.18 | −43% |
| Terror 1,000, Paladin | 2.09 / 2.08 / 2.07 | 1.26 / 1.27 / 1.33 | −39% |
| Terror 1,500, Paladin | 1.99 / 2.01 / 1.98 | 1.20 / 1.20 / 1.25 | −39% |
| Terror 500, Necromancer | 1.51 / 1.53 / 1.48 | 0.94 / 0.95 / 1.00 | −37% |
| Terror 10, Necromancer | 1.52 / 1.49 / 1.48 | 1.18 / 1.14 / 1.17 | −23% |
| Terror 10, Paladin | 1.34 / 1.32 / 1.37 | 1.06 / 1.08 / 1.07 | −20% |
| **all ten** | **1.402 / 1.378 / 1.377** | **0.879 / 0.887 / 0.892** | **−36%** |

The rounds were 1.8% and 1.5% apart. In the profile, "AI and pathing" went from 37.5 s to 15.4 s and "grid queries" from 20.9 s to 3.5 s. The lava pools went from 1.88 s to 0.12 s of the Craft run's step.

**The same at every tick** (`bench.ts --trace --against`): the ten runs replayed on the code before the cuts, then after. Every line of every tick was the same, the monsters' every field, the hero's, the build's and the generator's. Every tick's checksum was the same as the live game's, played on the code before them. Every verdict was the same. The five kept player cases were the same before and after over the ticks they play. New tests: `tests/spatialGrid.test.ts` sets `listsNear` against the reference grid, and `tests/craftPoolsSkip.test.ts` sets the skip against the full loop, to the last bit, at the skip's very reach. That test fails with the margin at 0.

## What it reaches

A run replays on its own build's code (the service runs `<build>/tools/replay/worker.ts` from the build's simulation). So these cuts reach only runs played on a build released after them, and none needs a rebuilt box. They change the live game's speed too, in the same proportion, which is the page's frame time, not its play.

At the box's 24 h mix, Craft and Terror 500+ were about 187,000 of some 205,000 CPU seconds. Cut by the bots' 37–43%, that's about a third of the box's CPU back once players are on the new build. That is an estimate from bots on an M4, not the box's own measure; its timing lines after the release are the measure.

## Leads not taken

- **Separation's crowd:** 41 looked at for 3 overlapping, even at one shape. A tighter cell box can't be bit-exact as the monster moves while it's pushed (a neighbour out of the box it began with is never asked).
- **Drawing in a drawless replay** (8% after): Pixi's `ObservablePoint.set` and `Sprite.texture` from the game's own `sprite.position.set` calls.
- **Other shapes:** the hero, missiles, minions and pickups were not sampled. The same fix may pay there.
