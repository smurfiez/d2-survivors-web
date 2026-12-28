# The Rogue Scout's numbers (HOR-1680), 21 Oct 2026

Phase 1 of the mercenaries ([the design](../design/2026-10-21-mercenaries.md), §3.4): the ladder's Rogue column and the hard gate's AFK arms played with her. Played in Node on this Mac, the same day.

## The ladder's Rogue column

`npm run balance:ladder -- mercs` on the Rogue's branch, every archetype alone and with a Rogue at the stage's level (her 1.14 Normal template: her bow, Fire Arrow, Inner Sight), with her Inner Sight at a third of the Amazon's (`merc.ts` SIGHT_SHARE 0.35). [merc-ladder.md](merc-ladder.md) has the table.

| Stage | Kills/s gain, median | Boss damage/s gain, median | Most, boss |
| -- | --: | --: | --: |
| Normal Act V | 0% | +11% | +19% |
| Nightmare | 0% | +14% | +21% |
| Hell | 0% | +15% | +32% |
| Terror 1 | 0% | +13% | +23% |
| Terror 4 | 0% | +13% | +23% |

- At the whole of the Amazon's Inner Sight (SIGHT_SHARE 1), Normal Act V's boss damage gain was +32% for nearly every build, and it grows with her D2 level (27 by Hell): over the design's budget (+10% to +20% on the median build, never above +35%). A third keeps her in it.
- Kills don't move at the median: the ladder's horde dies as it walks in, its kills capped by the walk, as for the merc-less ladder.

## The hard gate, with her

`pacing-check.ts --arms afk-2,afk-5,afk-nightmare,afk-hell,afk-fresh-nightmare,afk-fresh-hell,afk-2-returning,afk-5-returning,afk-nightmare-returning,afk-hell-returning --runs 2`, from the same act-start checkpoints (the main checkout's, built on 19 Oct code: stale for class changes, the same for both). With her: `--merc rogue` on the Rogue's branch (16aa8b99). The base: batch/next as it stood (99a2595d), untouched. Dead within the row's limit, and the median time standing:

| Row | Base | With the Rogue |
| -- | -- | -- |
| Normal Act II, 3:00 | 14 of 14, 0:14 | 13 of 14, 0:26 |
| Normal Act V, 3:00 | 12 of 14, 0:16 | 12 of 14, 0:26 |
| Continued Nightmare, 1:30 | 9 of 12, 0:30 | 7 of 11, 0:50 |
| Continued Hell, 1:30 | 3 of 5, 1:08 | 4 of 5, 1:06 |
| Fresh Nightmare, 1:30 | 14 of 14, 0:16 | 14 of 14, 0:22 |
| Fresh Hell, 1:30 | 14 of 14, 0:11 | 14 of 14, 0:15 |
| Returning, Normal Act II | 13 of 14, 0:52 | 11 of 14, 0:58 |
| Returning, Normal Act V | 12 of 14, 0:37 | 9 of 14, 1:08 |
| Returning, continued Nightmare | 11 of 14, 0:54 | 7 of 14, 1:59 |
| Returning, continued Hell | 7 of 11, 1:07 | 4 of 9, 1:48 |

- The gate fails on the base already (WARN on Normal, FAIL on the rest), as the Now document has said since 20 Oct. With her it fails by more: most rows' medians are 6 to 65 s later, and two to four more heroes in 14 outlast the returning rows' limits.
- She seldom falls while the hero stands (3 of 14 runs from Normal's Act II, 2 from Act V): the hero dies first. From a fresh Nightmare she falls in 10 of 14, the hero within 2 to 26 s after.

## What keeps the standing hero alive

The design's answers, in order (§3.6): her pick's knob, then her life and defense, then the threat side. Each played on the four Normal AFK arms (56 runs, about a minute each), dead within 3:00 and the median standing, against the base and against her as built:

| Variant | II | V | Returning II | Returning V |
| -- | -- | -- | -- | -- |
| The base, no merc | 14/14, 14 s | 12/14, 16 s | 13/14, 52 s | 12/14, 37 s |
| The Rogue as built | 13/14, 29 s | 12/14, 21 s | 11/14, 76 s | 10/14, 62 s |
| No Inner Sight | 13/14, 23 s | 12/14, 25 s | 11/14, 59 s | 10/14, 84 s |
| None of her damage | 13/14, 34 s | 12/14, 19 s | 11/14, 74 s | 9/14, 74 s |
| No regeneration | 14/14, 28 s | 12/14, 27 s | 12/14, 62 s | 9/14, 76 s |
| Half her life | 13/14, 16 s | 12/14, 28 s | 11/14, 68 s | 10/14, 66 s |
| Half her life, no regeneration, no defense | 13/14, 23 s | 12/14, 22 s | 11/14, 105 s | 9/14, 55 s |
| Monsters never go for her | 14/14, 21 s | 12/14, 21 s | 12/14, 54 s | 10/14, 35 s |

- Neither her pick nor her damage nor her life and defense move the standing hero's time out of the noise (two runs of the same Rogue differ by about 15 s on a median).
- Monsters going for her do: those that reach her first, standing 64 units behind the hero, spend their approach and their blows on her. With them ignoring her, the rows read as the base's. Monsters attacking her is D2's, and the user's call (§10, decision 7), so it stays.
- So the answer is the design's third: the threat side (HOR-446's knobs: the field's floor, its batches, the elite packs), never monster damage under D2's. It moves every player's game, and belongs with the balancing of the four types (HOR-1686), with the gates played with a merc.
