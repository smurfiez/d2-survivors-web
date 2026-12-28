# The Sorceress's Chain Lightning jumps as D2's (HOR-9192, 6 Dec 2026)

The owner, 6 Dec, on the class review's pick: "go ahead". It follows HOR-9182 ([its record](2026-12-06-sorceress-masteries.md)), which made Cold Mastery and Lightning Mastery their trees' multipliers.

## Why
- **Her own Chain Lightning jumped 8 times a bolt at every level.** An item's already hit D2's count at its level (`gearChainJumps`, HOR-5261).
- **The 8 wasn't D2's.** It came from the card's old text, before HOR-5261.
- **At the deep heroes' +150-210 levels** her bolts reached a few monsters, while Fire Ball's and Meteor's blasts reached the pile.

## D2's count, from D2 1.14d
- **`skills.txt`, row Chain Lightning:** `calc1 = ln34 / 5`, with `Param3 = 26` and `Param4 = 1`. So the count is floor((25 + level) / 5): 5 at level 1, 9 at 20.
- **`SkillSor.cpp`'s `Skills_SrvDoFunc_026_ChainLighting`** sets the bolt's count from `calc1` at the skill's level.
- **`MissilesMode.cpp`'s `Missiles_SrvHitFunc_ChainPierceWithBounce`** sends each next bolt with one fewer.

## The change
- **Her cast hits D2's count at D2's level 20**, which her evolved card stands for, with gear's +skills on top as D2's soft points (`sorceress.ts` `chainJumps`).
- That's 9 with no +skills, then one more for every 5 levels: 17 at +40, 45 at +184.
- The Storm Chain and Tether options keep their own counts. Nothing grows with the tier.

## How it was measured
- **Heroes:** the 12 of HOR-9182's record.
  - The deepest live Sorceress respecced to Lightning and to Cold, on her own fire gear and on the tree's gear.
  - The 8 deepest live Sorceresses, all fire, unchanged.
- **Play:** `live-heroes.ts --play --god` at Terror 1300, 12 minutes standing, 3 seeds (Acts I and III), on the branch and on batch/next a998f9ad3 (HOR-9182 in).
- **The screen read:** `hero-damage.ts`, the same heroes on both codes.

## Numbers

### Kills a second at T1300, seed 1 (the band's seed: the middle class 107.2, ±25% = 80-134)

| Hero | batch/next | HOR-9192 |
|---|--:|--:|
| Lightning, lightning gear | 99.7 | 106.0 |
| Lightning, her fire gear | 58.6 | 64.1 |
| Cold, cold gear | 87.6 | 87.6 |
| Cold, her fire gear | 72.0 | 72.0 |

### Kills a minute over 3 seeds, HOR-9192 over batch/next

| Heroes | × | 95% range |
|---|--:|--:|
| Lightning, both gears (6 runs) | 1.09 | 1.03-1.16 |
| Cold, both gears (6 runs) | 1.000 | – |
| The 8 deepest fire Sorceresses (24 runs) | 1.011 | 1.000-1.022 |

- **The fire 8:**
  - Six play no Chain Lightning, so their runs are identical.
  - The two who hold it gain ×1.03 and ×1.05.
- **On the screen:**
  - Chain Lightning's damage a second rises ×5.0-6.9: its hit is unchanged, and each bolt reaches more monsters.
  - Every Fire Ball and Meteor reads ×1.00.

## What it shows
- **Lightning was already in the band with HOR-9182** (99.7 on lightning gear). Chain Lightning lifts her ×1.09 more.
  - In play it went from 5% to 23% of her damage on lightning gear. Lightning's bolt was 30% of it, and is 18%.
- **Lightning on her fire gear (64.1) stays under the band,** as Cold on fire gear (72.0) does. The gap is her gear's fire lines.
