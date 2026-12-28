# Concentration multiplies the Paladin's hammers (HOR-9203, 6 Dec 2026)

The owner, 6 Dec, 19:50, on measuring it: "Yes, measure it". At 22:40, on the table below: "yes, go with 8%". It follows HOR-9175 ([its record](2026-12-06-hammerdin.md)), which gave his spells the casters' pool, and HOR-9182 ([its record](2026-12-06-sorceress-masteries.md)), whose rule it takes. No player is named.

## Why
- **The Paladin is the class behind in push.** His 8 deepest live heroes are all Zealots. In the wall test with deaths on, they cleared 7 of 16 runs at their own tiers, where the other classes' 8th deepest cleared theirs.
- **What stops him is the timer, not deaths.** The Zealots kill 740-1,100 a minute at every tier from T426 to T1340, where the other classes kill 1,300-3,300. He dies 0.2 times a 1,000 kills, the Assassin 0.5. The gap is how many monsters he reaches.
- **The Hammerdin reaches the pile but hit too little.** After HOR-9175 he killed about a quarter of the Zealot at depth.
- **D2 has nothing more to carry.** D2's Zeal already moves to the next monster in reach (skills.txt srvdofunc 13, as Fend's), as ours does. D2's Hammerdin stands on Concentration's half (Param1, 4 in 8ths) and Blessed Hammer's synergies, which we carry.

## The change
- **Concentration multiplies Blessed Hammer, Zakarum's Hand and Fist of the Heavens by 1 + 8% a level** of it, gear's +skills in (`paladin.ts` `spellMore`, `CONCENTRATION_MORE`).
  - It's the Sorceress's mastery rule (`sorceress.ts` `coldPower`, `lightningPower`).
  - It comes on top of D2's half of Concentration's +% on the hammers (`CONCENTRATION_HAMMER`).
  - Holy Bolt and the holy auras stay as D2's.
- **Concentration's card says it:** "Your hammers and Fist of the Heavens deal 40% more" at level 5.
- **Nothing grows with the tier.** The deep Paladin's Concentration is about level 196 with his gear's +skills, so his hammers deal ×16.7 what they did.

## How it was measured
- **On a switch** (branch `measure/concentration-share`, from batch/next 2e748c535, never merged). The share came from an environment variable, so 0%, 2%, 4% and 8% played the same code.
  - The build here reads the same as that switch at 8%, on every hero and skill (`hero-damage.ts`).
- **Heroes:**
  - **Hammerdin, Grace:** HOR-9175's. The deepest live Paladin respecced to Blessed Hammer, Hammer of Zakarum, Holy Bolt and Fist of the Heavens, 326 points into Energy, and 11 Jewels of Grace in a socketed helm, armor and shield.
  - **Hammerdin, own gear:** the same respec and Energy on his own gear. His evolved melee (Holy Charge, Fanatic Zeal) stays in his kit and carries him.
  - **The deepest Zealot**, the control.
  - **Paladins 6 and 7**, who carry hammers beside Zeal.
- **Standing:** `live-heroes.ts --play --god` at T1300, 3 seeds, then `--dps`.
- **The wall test:** `live-heroes.ts --play`, deaths on, at T1340 (the deepest Paladin's tier), 2 seeds, 10 minutes, 99 Resurrects.

## Numbers

### Standing at T1300, kills a second (band 80-134; the Necromancer, the top class, about 128)

| Hero | 0% | 2% | 4% | 8% |
|---|--:|--:|--:|--:|
| Hammerdin, Grace | 85.9 | 101.2 | 103.4 | 101.3 |
|  damage a second | 457B | 841B | 931B | 1,070B |
|  the hammers' share of it | 51% | 79% | 86% | 91% |
| Hammerdin, own gear | 94.3 | 108.5 | 107.7 | 105.7 |
| The deepest Zealot | 102.7 | 102.9 | 101.4 | 99.4 |
| Paladin 6 | 26.9 | 28.9 | 32.3 | 38.0 |
| Paladin 7 | 6.8 | 8.7 | 10.4 | 11.8 |

Every share stands in the band, under the top class. Past 2% the kills stop near 100-108 a second while the damage rises: there, the spawns set the pace.

### The wall test at T1340, deaths on: kills a minute (2 seeds), runs cleared, deaths

| Hero | 0% | 2% | 4% | 8% |
|---|--|--|--|--|
| Hammerdin, Grace | 215, 417 · 0/2 · 2 | 1,196, 845 · 0/2 · 2 | 1,418, 1,194 · 0/2 · 4 | 1,816, 1,415 · 1/2 · 5 |
| Hammerdin, own gear | 297, 332 · 0/2 · 4 | 409, 393 · 0/2 · 7 | 596, 685 · 0/2 · 12 | 789, 720 · 0/2 · 12 |

**Beside them,** on the same code, 6 Dec:
- The deepest Zealot at T1340: 743, 736, 0/2 cleared.
- The other classes' 8th deepest at their own tiers, all clearing 2/2:
  - Druid (T1334): 3,190-3,220.
  - Assassin (T1571): 2,230-2,410.
  - Necromancer (T918): 2,400-2,640.
  - Amazon (T1109): 1,530-1,970.
  - Sorceress (T1109): 1,320-1,370.

## What it shows
- **At 8% the Grace Hammerdin kills ×1.9-2.5 the Zealot at T1340** and clears it once in two runs (Andariel at 470 s). His hammers deal 98% of his damage.
- **He stays under the Druid's and the Assassin's benches,** so he isn't the best class, standing or pushing.
- **The Zealot doesn't move** (his kit throws no hammers). Paladins 6 and 7, who throw some, rise ×1.4-1.7 standing.
- **Without magic gear the lift is small.** On his own gear the respecced hero reaches 720-790 a minute at 8%, the Zealot's pace, and dies more (12 deaths in two runs). The lift is for the Paladin who dresses for his spells, as the Sorceress's is for the tree she dresses for.
- **The arena ladder's Terror 1 cut** (`tests/ladder.test.ts`, HOR-1156), its kit's Concentration at 21: the Hammerdin's kills go to 2.53× the median and his boss damage to 3.81×. Both are pinned in OPEN by the owner's line on S1: "terror tier 1 is not relevant. whats relevant its the capability of push on TZ high tier levels".
- **Not run:** the hybrids at their own tiers with each share. They clear there already at 0%.
