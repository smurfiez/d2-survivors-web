# The Assassin's fire traps and blades (HOR-9425), 14 Dec 2026

Players asked on Discord (+7) for her fire-tree traps at 20-30% more damage and synergies of 5-10% among her blades. The owner approved a trap buff on 14 Dec: traps to parity with her other builds, not beyond. Measured on `feat/hor-9425` against batch/next 59ccaaa53, the Assassin alone, in Node. No player is named.

## The change

- **Fire Blast's bomb, Wake of Fire's waves and Wake of Inferno's flames deal 20% more** than her other traps (`assassin.ts` `FIRE_TRAP_BOOST` 1.2), their hits and their cards. Lightning Sentry, Death Sentry, Charged Bolt Sentry and Shock Web stay as they were. The ask's low end, as the Trapsin build already stood at parity.
- **Blade Sentinel, Blade Fury and Blade Shield each grow with the other two** (`BLADE_SYNERGY`, 4% a D2 point). D2's blades have none. Her skills count their sources at D2's points (`skills.ts` `synergiesOf`) at the synergies' half, so 5% a level of Blade Sentinel and 40% for Blade Fury or Blade Shield. Blade Fury always has Blade Sentinel maxed behind it (+40%), Blade Shield both (+80%).

## Before

Each skill alone, horde damage a second at T30 (the skill ladder), against the martial art beside it:

| Skill | Damage | Against |
| -- | --: | -- |
| Fire Blast | 431k | 0.33× Fists of Fire (1.32M) |
| Wake of Fire | 1.07M | 0.36× Claws of Thunder (2.98M) |
| Wake of Inferno | 1.67M | 0.49× Blades of Ice (3.43M) |
| Blade Sentinel | 683k | 0.52× Fists of Fire |
| Blade Fury | 1.41M | 0.47× Claws of Thunder |
| Blade Shield | 2.01M | 0.59× Blades of Ice |

Per skill, the fire traps and the blades trailed. Per build, the Trapsin already stood at 0.88-1.5× the Martial Arts Assassin's kills; the Blade Fury build trailed at 0.78× (T30) and 0.72× (T60), its blades only 7-12% of its damage.

## After

**The depth test** (`depth.ts --classes assassin --tiers 10,30,60 --seeds 3`, the ladder's kit, level 99), kills a minute, median run, before → after:

| Build | T10 | T30 | T60 |
| -- | -- | -- | -- |
| Trapsin | 787 → 691 | 467 → 458 | 332 → 289 |
| Martial Arts | 521 → 630 | 528 → 502 | 338 → 335 |
| Blade Fury | 597 → 668 | 414 → 420 | 243 → 278 |

The scorecard puts all three in band at 0.95-1.05× the median Assassin build. Three seeds' bot noise is larger than the change: Martial Arts' code didn't move, yet its T10 moved 21%. Blade Fury came from 0.72× to 0.83× Martial Arts at T60, its blades from 7-12% to 11-18% of its damage.

**The archetype ladder** (arena, exact), kills a second / boss damage a second:

| Stage | Trapsin | Blade Fury | Martial Arts |
| -- | -- | -- | -- |
| Hell | 54.5 → 56.4 / 2.10M → 2.24M | 41.9 → 46.0 / 1.58M → 1.78M | 38.8 → 36.6 / 2.73M → 2.74M |
| T30 | 50.7 → 53.7 / 2.64M → 2.82M | 42.7 → 45.7 / 2.30M → 2.58M | 37.2 → 37.6 / 3.22M → 3.24M |
| T60 | 46.1 → 46.3 / 2.66M → 2.85M | 37.0 → 39.4 / 2.29M → 2.58M | 35.3 → 33.9 / 3.23M → 3.25M |

Martial Arts keeps her best boss damage; neither trap build passes it.

**The skill ladder**, boss damage a second at T30 (one monster): Fire Blast 13.3k → 15.9k, Wake of Fire 23.1k → 27.7k, Wake of Inferno 199k → 239k, Blade Sentinel 40.5k → 42.9k, Blade Fury 147k → 198k, Blade Shield 96.7k → 148k. The martial skills rose about 6%, as the ladder's kit gear casts Wake of Fire and Wake of Inferno beside them.

## Left

- The Shadow Master placing her own traps outside the trap limit (the same post's third ask) is not built: a design change beyond traps to parity, the owner's to open as its own ticket.
