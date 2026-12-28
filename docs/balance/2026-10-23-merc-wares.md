# Charsi's wares for the mercenary (HOR-2544), 23 Oct 2026

The owner, 23 Oct: "we need charsi ranks to make the merc more tankier, seems like it dies easy. life, resis, def." Three wares, five ranks each with ranks past the maximum: +6% of his own life a rank, +5 to each resistance a rank, +10% of his own Defense a rank. Measured in Node on this Mac, the base batch/next `bfe4e89f` and the branch side by side.

## When he dies, before

`matrix.ts --classes barbarian,necromancer,paladin,sorceress --builds smart --modes kite --equip --difficulties normal,nightmare,hell --runs 4 --merc rotate --fresh --minutes 35 --workers 2` (each class's four runs take the four types: Inner Sight with Exploding Arrow, Jab with Might, Fire Ball with Enchant, Frenzy with Battle Cry). Nightmare and Hell runs start at level 1 with the carried kit, as every run does.

| Difficulty | Merc fell | Median minute | Hero's level then |
| -- | --: | --: | --: |
| Normal | 11 of 16 | 3.3 | 16 |
| Nightmare | 15 of 16 | 3.2 | 32 |
| Hell | 16 of 16 | 2.9 | 33 |

- **He falls in Act I, three minutes in, on every difficulty,** at whatever level the hero has then (13-18 on Normal, 20-40 on Nightmare and Hell). Every type but the Barbarian on Normal, who joins at 28 and lived through all four Normal runs.
- So what kills him is the run's start, not its end: his row at a low level against the act's first swarms. His Defense is small there (Damage Reduced is a sixtieth of a point: 2-6% at levels 14-33), and on Normal and Nightmare his resistances are already at 75.
- Terror 1 couldn't be played from the saved Hell's Baal heroes (they're `smart+equip` heroes from 7cc5e0bc, and `--equip` on them errors), so Terror is the probe's alone, below.

## Blows to kill him, by ranks

`MERC_RANKS=N MERC_STAGES=… npx vitest run tests/mercStagesRun.test.ts --silent=false` (`tools/balance/merc-stages.ts`): bare, at the stage's level, blows of the 90th percentile's unique (and the median's in brackets: the median unique / the worst), and a pack of 4 of the median normal kind in seconds.

| Stage | Type | Life 0 → 2 → 5 ranks | Unique, median (90th) at 0 / 2 / 5 | Pack of 4, s at 0 / 2 / 5 |
| -- | -- | -- | -- | -- |
| Normal Act V | Rogue | 594 → 665 → 772 | 17.7 (11.9) / 20.2 (13.5) / 24.1 (16.2) | 11.2 / 12.8 / 15.2 |
| Nightmare | Iron Wolf | 1,832 → 2,052 → 2,382 | 8.3 (4.3) / 9.5 (4.9) / 11.2 (5.9) | 4.7 / 5.4 / 6.4 |
| Hell | Rogue | 2,940 → 3,293 → 3,822 | 4.8 (2.5) / 5.7 (3.1) / 8.0 (4.3) | 3.8 / 4.5 / 5.6 |
| Hell | Iron Wolf | 2,390 → 2,677 → 3,107 | 3.7 (2.0) / 4.6 (2.5) / 6.4 (3.3) | 2.9 / 3.3 / 4.1 |
| Terror 1 | Rogue | 3,180 → 3,562 → 4,134 | 9.7 (3.7) / 12.2 (4.6) / 18.1 (6.6) | 9.6 / 11.4 / 14.4 |
| Terror 10 | Desert | 6,654 → 7,452 → 8,650 | 15.8 (6.0) / 19.9 (7.7) / 26.4 (10.2) | 11.0 / 13.5 / 17.6 |

- At a mid-game 2 ranks of each he takes about 15-25% more blows; at all 15 ranks about 1.35× on Normal and Nightmare (life and Defense alone: his resistances are at 75 there) and 1.6-1.9× in Hell and Terror, where Hell's -100 leaves his resistances at 44-64% and the five ranks bring them to 69-75.

## The harness, at five ranks

The same matrix on the branch with `--merc-ranks 5`:

| Difficulty | Merc fell, before → after | Median minute | Hero died, before → after |
| -- | -- | -- | -- |
| Normal | 11 → 13 of 16 | 3.3 → 3.4 | 6 → 5 of 16 |
| Nightmare | 15 → 14 of 16 | 3.2 → 4.5 | 8 → 9 of 16 |
| Hell | 16 → 15 of 16 | 2.9 → 3.7 | 12 → 11 of 16 |

- **He lives a minute or so longer on Nightmare and Hell,** and two Nightmare runs and one Hell run kept him to the end (one Iron Wolf to Act IV). On Normal, nothing beyond the noise: his early swarms take a 30% bigger pool about as fast.
- **The hero's runs are the base's,** within the noise of 16 runs a difficulty: as many deaths, the same acts.
- **Not solved by these wares:** his Act I death at a low level. That needs his early life or the swarms looked at (his life's share on Normal is HOR-1686's AFK-gate answer, a decision of its own), not bigger wares: the sizes stay a nudge, as Charsi's other ranks are.

## Not done here

- Terror past tier 1 in the harness (no fresh Hell's Baal heroes); the probe covers it.
- Her page: with 25 ranks and the imbue, a fresh Amazon's 10×10 page listed 2 of her 6 stock items (HOR-2537's rule: ranks and imbue first). Her ranks and her stock on pages of their own is the owner's idea, a ticket of its own.
