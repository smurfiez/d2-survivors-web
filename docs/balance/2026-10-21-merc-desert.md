# The Desert Mercenary's numbers (HOR-1683), 21 Oct 2026

Phase 3 of the mercenaries ([the design](../design/2026-10-21-mercenaries.md), §3.4, §3.6): the ladder's Desert column with his two loadouts, and the hard gate's AFK arms played with him. Played in Node on this Mac, the same day as the Rogue's ([2026-10-21-merc-rogue.md](2026-10-21-merc-rogue.md)), on the merc core's final shape (`1ba8d35e`).

## The ladder's Desert column

`npm run balance:ladder -- mercs --merc desert:jab,might --merc desert:jab,holyFreeze`, every archetype alone and with him at the stage's level. [merc-ladder-desert.md](merc-ladder-desert.md) has the table.

| Stage | Jab with Might: boss damage/s gain, median | Most | Jab with Holy Freeze: median | Most |
| -- | --: | --: | --: | --: |
| Normal Act V | +4% | +51% | +1% | +28% |
| Nightmare | +4% | +23% | 0% | +4% |
| Hell | +5% | +24% | 0% | +14% |
| Terror 1 | +4% | +23% | 0% | +10% |
| Terror 4 | +4% | +23% | 0% | +10% |

- Under the design's budget (+10% to +20% on the median build): his aura is our level 2 to 5 on hireling.txt's curve (§3.2), and Might's lift is a Paladin's at that level. Kills a second move 0 to 2% at the median, as for the Rogue: the ladder's horde dies as it walks in.
- The biggest boss gains are builds that deal almost nothing to the boss alone: Normal Act V's Poison Nova (1,327 a second alone, +51% with him, his own spear) and the Summoner (+37%). Every other build gains +28% at most. The Auradin, the Strafe Bowazon and Martial Arts gain the most from Might past Normal (+19% to +25%).
- Holy Freeze adds next to nothing to the ladder's damage: its strike is small, and the ladder can't see its slow.

## The hard gate, with him

`pacing-check.ts --arms afk-2,afk-5,afk-nightmare,afk-hell,afk-fresh-nightmare,afk-fresh-hell,afk-2-returning,afk-5-returning,afk-nightmare-returning,afk-hell-returning --runs 2 --merc desert:<picks>`, from the main checkout's act-start checkpoints, as the Rogue's were. The base and the Rogue are her record's, played this morning from the same checkpoints. Dead within the row's limit, and the median time standing:

| Row | Base | The Rogue | Jab and Prayer | Jab and Holy Freeze |
| -- | -- | -- | -- | -- |
| Normal Act II, 3:00 | 14 of 14, 0:14 | 13 of 14, 0:26 | 12 of 14, 0:42 | 14 of 14, 0:26 |
| Normal Act V, 3:00 | 12 of 14, 0:16 | 12 of 14, 0:26 | 12 of 14, 0:46 | 12 of 14, 0:32 |
| Continued Nightmare, 1:30 | 9 of 12, 0:30 | 7 of 11, 0:50 | 9 of 14, 1:00 | 7 of 12, 0:53 |
| Continued Hell, 1:30 | 3 of 5, 1:08 | 4 of 5, 1:06 | 5 of 7, 0:54 | 5 of 6, 0:40 |
| Fresh Nightmare, 1:30 | 14 of 14, 0:16 | 14 of 14, 0:22 | 14 of 14, 0:25 | 14 of 14, 0:29 |
| Fresh Hell, 1:30 | 14 of 14, 0:11 | 14 of 14, 0:15 | 14 of 14, 0:14 | 14 of 14, 0:13 |
| Returning, Normal Act II | 13 of 14, 0:52 | 11 of 14, 0:58 | 10 of 14, 1:11 | 12 of 14, 0:59 |
| Returning, Normal Act V | 12 of 14, 0:37 | 9 of 14, 1:08 | 9 of 14, 2:16 | 9 of 14, 1:23 |
| Returning, continued Nightmare | 11 of 14, 0:54 | 7 of 14, 1:59 | 8 of 14, 1:26 | 8 of 13, 1:07 |
| Returning, continued Hell | 7 of 11, 1:07 | 4 of 9, 1:48 | 7 of 12, 0:37 | 8 of 10, 0:53 |

- The gate fails on the base already (WARN on Normal, FAIL on the rest), and it fails with him as with the Rogue: afk-normal WARN, afk-hell, afk-hard and afk-returning FAIL, with either loadout.
- With Holy Freeze he reads as the Rogue does: the standing hero lives 10 to 20 s longer than on the base in Normal, from the monsters that go for him.
- With Prayer, Normal's medians are 15 to 20 s later again, and the returning Act V a minute later. Past Normal the two loadouts read alike.

## Prayer's knob

The design's first answer (§3.6): the pick that keeps a standing hero alive takes a knob of its own. Prayer's is `mercs/desert.ts` AURA_OFFSET.prayer, levels off his curve's. Played on the four Normal arms, the same checkpoints:

| Prayer | II | V | Returning II | Returning V |
| -- | -- | -- | -- | -- |
| D2's curve (0) | 12/14, 42 s | 12/14, 46 s | 10/14, 71 s | 9/14, 136 s |
| A level off (-1) | 12/14, 41 s | 12/14, 32 s | 11/14, 62 s | 8/14, 158 s |
| Off | 13/14, 27 s | 12/14, 22 s | 11/14, 69 s | 9/14, 97 s |

- Prayer off reads as the Rogue and Holy Freeze do, so the gap is Prayer's heal: D2's own, 2 a cast at level 1 and a point more a level, every 2 s, at his our-level 2 to 5.
- A level off is inside two runs' noise (Act V 14 s better, the returning Act V 22 s worse). So the knob stays at 0, D2's curve, and it's the balancing ticket's to set (HOR-1686), with more runs and with the threat side: the AFK rows get later with any merc, because monsters go for him (the Rogue's record).
