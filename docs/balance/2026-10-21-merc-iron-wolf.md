# The Iron Wolf's numbers (HOR-1684), 21 Oct 2026

Phase 3 of the mercenaries ([the design](../design/2026-10-21-mercenaries.md), §3.4): the ladder's Iron Wolf column with his two loadouts, and the hard gate's AFK arms played with him. Played in Node on this Mac, on the Iron Wolf's branch at `11eee9d9` (the final merc core and batch/next merged in).

## The ladder's Iron Wolf column

`npm run balance:ladder -- mercs --merc ironWolf:fireBall,enchant --merc ironWolf:lightning,staticField`: every archetype alone and with an Iron Wolf at the stage's level, each loadout in a process of its own. [merc-ladder-ironWolf.md](merc-ladder-ironWolf.md) has the table.

| Stage | Fire Ball + Enchant: boss gain, median / most | Lightning + Static Field: boss gain, median / most |
| -- | --: | --: |
| Normal Act V | +1% / +26% | +1% / +278% (Poison) |
| Nightmare | +2% / +35% | +2% / +76% (Trapsin) |
| Hell | +4% / +19% | +2% / +280% (Trapsin) |
| Terror 1 | +4% / +21% | +2% / +238% (Trapsin) |
| Terror 4 | +4% / +21% | +2% / +252% (Trapsin) |

- Kills a second move by -1% to +3% at the median, as for the Rogue: the ladder's horde dies as it walks in.
- **Enchant's knob.** At D2's whole Enchant fire on the hero's attacks (`mercs/ironWolf.ts` ENCHANT_SHARE 1), the weapon builds gained up to +78% boss damage (Nightmare's Zealot and Smiter) and +44% to +47% past it (Frenzy, Whirlwind, Strafe). At 0.4 Nightmare's most was +38%; at 0.35, the Rogue's SIGHT_SHARE too, the most is +35% (Zealot, Smiter), within the design's ceiling.
- **Static Field's outliers.** Its gain is a share of each monster's life, a third of it on an act boss, down to the difficulty's floor (`sorceress.ts` `staticFieldDamage`). Against the builds whose own boss damage is weakest (Poison Necromancer, Trapsin, Blade Fury) it is 1.8 to 3.8 times what they deal in the arena's 15 s with the boss, and the boss window, short of the floor, shows it at its strongest. The other 17 builds stay under +35%. It is D2's Static Field from D2's lightning merc, with no knob of its own here; whether it takes one is the balancing of the four's call (HOR-1686).
- Every build's median is far under the design's +10% to +20%: his damage is his own, a Sorceress's skills at power 1 with none of her masteries or Energy (`IRON_WOLF_POWER`, HOR-1686's knob).

## The hard gate, with him

`pacing-check.ts --arms afk-2,afk-5,afk-nightmare,afk-hell,afk-fresh-nightmare,afk-fresh-hell,afk-2-returning,afk-5-returning,afk-nightmare-returning,afk-hell-returning --runs 2 --merc ironWolf --workers 2 --max-load 12`, from the main checkout's act-start checkpoints, the same the Rogue's were played from. He has his template, Fire Ball and Inferno. The base and the Rogue are her record's, played the same day ([2026-10-21-merc-rogue.md](2026-10-21-merc-rogue.md)). Dead within the row's limit, and the median time standing:

| Row | Base | With the Rogue | With the Iron Wolf |
| -- | -- | -- | -- |
| Normal Act II, 3:00 | 14 of 14, 0:14 | 13 of 14, 0:26 | 14 of 14, 0:24 |
| Normal Act V, 3:00 | 12 of 14, 0:16 | 12 of 14, 0:26 | 12 of 14, 0:29 |
| Continued Nightmare, 1:30 | 9 of 12, 0:30 | 7 of 11, 0:50 | 7 of 11, 0:36 |
| Continued Hell, 1:30 | 3 of 5, 1:08 | 4 of 5, 1:06 | 5 of 6, 0:58 |
| Fresh Nightmare, 1:30 | 14 of 14, 0:16 | 14 of 14, 0:22 | 14 of 14, 0:19 |
| Fresh Hell, 1:30 | 14 of 14, 0:11 | 14 of 14, 0:15 | 14 of 14, 0:12 |
| Returning, Normal Act II | 13 of 14, 0:52 | 11 of 14, 0:58 | 12 of 14, 0:50 |
| Returning, Normal Act V | 12 of 14, 0:37 | 9 of 14, 1:08 | 9 of 14, 1:33 |
| Returning, continued Nightmare | 11 of 14, 0:54 | 7 of 14, 1:59 | 7 of 14, 1:26 |
| Returning, continued Hell | 7 of 11, 1:07 | 4 of 9, 1:48 | 7 of 11, 1:00 |

- The gate fails on the base already (WARN on Normal, FAIL on the rest), and with him it fails as it does with the Rogue: most rows' medians 3 to 56 s later, the returning Normal Act V and continued Nightmare rows the most.
- He falls more than she does: in 2 of 14 runs from Normal's Act II and Act V, 6 of 14 from a fresh Nightmare, 9 to 13 of 14 on the continued and returning rows. He stands 64 units behind the hero and walks up to swing his sword when no spell comes up, so the near monsters meet him first.
- The answer is the one the Rogue's record gives: the threat side, with the balancing of the four (HOR-1686), never monster damage under D2's.
