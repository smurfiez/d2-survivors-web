# The Frost Grump in Krampus's gifts on the ladder (HOR-9184), 6 Dec 2026

Can the Frost Grump, wearing Krampus's Lash (a Knout with a level 12 Conviction aura, 250% damage, 40% Crushing Blow, Prevent Monster Heal, Frost Nova on kill, -20% enemy cold resistance, Freezes Target) and Krampus's Mask (HOR-9177), keep up with the Desert Mercenary in Infinity, deep heroes' usual hireling? The owner, 6 Dec, "is grinch merc with these 2 new items able to compete with act2 merc?", then "yes, run the ladder after the checks". On branch `feat/krampus-chains`, not merged and not released.

## In short

- **Kills: level at every stage.** (Grump first, then Desert, throughout.) The median build's kills gain is +17% vs +18% at Hell, and +26% vs +25% at Terror 700. The Grump does better on kills for 10 to 14 of the 23 builds.
- **Boss damage: level at Hell, a little behind at Terror 1 to 4, well behind deep.** The median gain is +47% each at Hell, +37% vs +42% at Terror 1 and 4, +75% vs +117% at Terror 300, and +203% vs +282% at Terror 700.
- **Who gains most from him:** the Grump does better on bosses for 9 to 10 builds through Terror 4 (the Paladin melee builds, Frenzy, Whirlwind, Throw, Summon Necro, Lightning). From Terror 300 on that drops to 5 (Hammerdin, Whirlwind, Summon Necro, both Druid elementals). The biggest gaps deep are Javazon (+551% vs +1049% at Terror 700), Avenger (+319% vs +654%), Fury, Poison and Frenzy.
- **Why, as far as this run shows:** both carry the same level 12 Conviction, so the gap is the rest of the kit. That means the Desert's own Infinity polearm blows with Might, against the Grump's Lash blows with Heart of Wolverine and the Mask in Andariel's Visage's place. This run doesn't split those parts.

## How it was measured

- **The arena:** `npm run balance:ladder -- mercs --merc <type>:<picks> --merc-gear christmas --stages hell,terror1,terror4,terror300,terror700` (`tools/balance/ladder.ts`, `tests/ladderRun.test.ts`). It ran every archetype of the ladder alone, and again with the merc, at each stage. The gain is over the same build alone: boss damage a second, and kills a second. Each column is the median of the 23 builds.
- **The two hirelings:** the Desert Mercenary with Jab and Might in his endgame kit, which is `mercKit.ts`'s uniques (Andariel's Visage, Shaftstop) with Infinity on an ethereal Thresher in place of The Reaper's Toll (`--merc-gear christmas` leaves every type but the Grump as `endgame`). The Frost Grump with Arctic Blast and Heart of Wolverine (Wolverine was in 72 of the 148 latest Grump runs on live, 6 Dec), in his endgame kit (Shaftstop) with Krampus's Lash in the weapon slot and Krampus's Mask in the head slot (`tests/classArena.ts` `mercEndgame`). Both ran in the same session on commit cef21e525, so they compare.
- The generated tables (`merc-ladder-desert.md`, `merc-ladder-frostGrump.md`) were left as they were. This record holds the numbers.

## The medians

| Stage | Desert + Infinity, kills | Grump + Lash + Mask, kills | Desert + Infinity, boss | Grump + Lash + Mask, boss |
|---|--:|--:|--:|--:|
| Hell | +18% | +17% | +47% | +47% |
| Terror 1 | +16% | +12% | +42% | +37% |
| Terror 4 | +16% | +14% | +42% | +37% |
| Terror 300 | +19% | +20% | +117% | +75% |
| Terror 700 | +25% | +26% | +282% | +203% |

The most boss gain any build got: Desert +351%, +332%, +331%, +455%, +1049%; Grump +309%, +298%, +298%, +324%, +611%. The top gainers are the same builds for both hirelings: Javazon, Blade Fury and Trapsin.

## Builds that do better with the Grump

| Stage | Boss damage (of 23) | Kills (of 23) |
|---|--:|--:|
| Hell | 10 | 14 |
| Terror 1 | 9 | 12 |
| Terror 4 | 9 | 10 |
| Terror 300 | 5 | 13 |
| Terror 700 | 5 | 14 |

(Grump first, then Desert.) At Terror 700 the Grump is ahead on bosses for Whirlwind (+519% vs +483%), Summon Necro (+337% vs +297%), both Druid elementals (+22% vs +14%) and Hammerdin (+0% vs -15%). On kills he is well ahead for Avenger (+72% vs +17%), Zealot, Smiter, Whirlwind, Frenzy and Throw. He is behind on kills for the Druid Summoner (+26% vs +54%) and Fury (-6% vs +12%).
