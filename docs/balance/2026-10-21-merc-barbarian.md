# The Barbarian's numbers (HOR-1685), 21 Oct 2026

Phase 3 of the mercenaries ([the design](../design/2026-10-21-mercenaries.md), §3.4): the ladder's Barbarian column with his two loadouts, and the hard gate's AFK arms played with him. Played in Node on this Mac, the same day as [the Rogue's](2026-10-21-merc-rogue.md).

## The ladder's Barbarian column

`npm run balance:ladder -- mercs --merc barbarian:frenzy,battleCry --merc barbarian:bash,taunt`, every archetype alone and with a Barbarian at the stage's level. [merc-ladder-barbarian.md](merc-ladder-barbarian.md) has the table. Boss damage a second, the gain he adds:

| Stage | Frenzy + Battle Cry, median | Most | Bash + Taunt, median | Most |
| -- | --: | --: | --: | --: |
| Normal Act V | +7% | +82% | +1% | +51% |
| Nightmare | +15% | +22% | 0% | +3% |
| Hell | +15% | +26% | 0% | +9% |
| Terror 1 | +13% | +24% | 0% | +4% |
| Terror 4 | +13% | +24% | 0% | +4% |

- Battle Cry is his multiplier pick (§3.2). At the whole of the Barbarian's Battle Cry the median gain was +26% to +28% from Nightmare on, the most +37% to +42%: over the design's budget (+10% to +20% on the median build, never above +35%), as his level of it climbs on Stun's curve. At half (`mercs/barbarian.ts` BATTLE_CRY_SHARE 0.5) he's in it.
- His own blows add almost nothing beside the builds' (Bash with Taunt: 0% at the median past Normal), as the Rogue's own arrows didn't. The one build over +35% is the Poison Necromancer at Normal Act V, the build with the least boss damage there (1,327 a second): his sword adds about 1,100, with either loadout.
- Kills don't move at the median (+2% at most), as for the Rogue: the ladder's horde dies as it walks in.

## The hard gate, with him

`pacing-check.ts --arms afk-2,afk-5,afk-nightmare,afk-hell,afk-fresh-nightmare,afk-fresh-hell,afk-2-returning,afk-5-returning,afk-nightmare-returning,afk-hell-returning --runs 2 --merc barbarian:bash,taunt`, from the same act-start checkpoints as the Rogue's (the main checkout's), on `763d3f29`. Bash with Taunt, the loadout that pulls monsters off the hero onto him. The base and the Rogue's columns are her record's, played earlier the same day (the base on batch/next `99a2595d`). Dead within the row's limit, and the median time standing:

| Row | Base | With the Rogue | With the Barbarian |
| -- | -- | -- | -- |
| Normal Act II, 3:00 | 14 of 14, 0:14 | 13 of 14, 0:26 | 13 of 14, 0:24 |
| Normal Act V, 3:00 | 12 of 14, 0:16 | 12 of 14, 0:26 | 12 of 14, 0:16 |
| Continued Nightmare, 1:30 | 9 of 12, 0:30 | 7 of 11, 0:50 | 8 of 11, 0:43 |
| Continued Hell, 1:30 | 3 of 5, 1:08 | 4 of 5, 1:06 | 6 of 8, 0:44 |
| Fresh Nightmare, 1:30 | 14 of 14, 0:16 | 14 of 14, 0:22 | 14 of 14, 0:18 |
| Fresh Hell, 1:30 | 14 of 14, 0:11 | 14 of 14, 0:15 | 14 of 14, 0:12 |
| Returning, Normal Act II | 13 of 14, 0:52 | 11 of 14, 0:58 | 11 of 14, 1:11 |
| Returning, Normal Act V | 12 of 14, 0:37 | 9 of 14, 1:08 | 9 of 14, 1:05 |
| Returning, continued Nightmare | 11 of 14, 0:54 | 7 of 14, 1:59 | 9 of 14, 1:16 |
| Returning, continued Hell | 7 of 11, 1:07 | 4 of 9, 1:48 | 4 of 9, 2:02 |

- The gate fails on the base already (WARN on Normal, FAIL on the rest), and with him as with the Rogue it fails by more on the returning rows: their medians are 15 to 55 s later than the base's, and two or three more heroes in 14 outlast the limits. On the first-timer's rows he's about the base's (Normal Act V, fresh Nightmare and Hell) or between the base and the Rogue.
- Taunt doesn't make it worse than the Rogue: the Barbarian's rows are within the noise of hers (two runs of the same merc differ by about 15 s on a median), better on four, worse on two.
- He joins at 28: the fresh Nightmare and Hell heroes (levels 1 to 24) stand without him, and from Normal's Act II (22 to 39) only some have him.
- He seldom falls before the hero on Normal (once in 56 runs) and often on Hell: 9 of 14 continued Hell runs, 12 of 14 returning ones, 4 and 7 of 14 on the Nightmare rows.
- As for the Rogue, the answer is the threat side's (HOR-446's knobs), with the balancing of the four (HOR-1686), never monster damage under D2's.
