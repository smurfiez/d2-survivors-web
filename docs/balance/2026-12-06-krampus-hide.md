# The Frost Grump in Krampus's Hide on the ladder (HOR-9188), 6 Dec 2026

Krampus's Hide is a Demonhide Armor with +2 to All Skills, Damage Reduced by 15%, +40 to All Resistances, and 15% chance to cast level 15 Lower Resist on striking. It is the fourth presents round. Does it close the Frost Grump's gap to the Desert Mercenary in Infinity that [2026-12-06-krampus-merc-gear.md](2026-12-06-krampus-merc-gear.md) found? The owner, 6 Dec, picked Variant A on Demonhide Armor ("Yes, build it"), the ladder run included. On branch `feat/krampus-chains` (commit 5707f2809), not merged and not released.

## In short

- **Boss damage: a little more, and only deep.** The median build's boss gain is unchanged through Terror 300 (+37% at Terror 1 and 4, +75% at Terror 300). At Terror 700 it goes from +203% to +216%, against the Desert's +282%. The Grump is still behind on bosses from Terror 1 on.
- **Kills: level, as before.** Grump +13% to +27%, Desert +16% to +25%. The Grump does better on kills for 11 to 14 of the 23 builds.
- **Who gains:** the builds that put most on the Grump's targets do, at Terror 700. Bowazon goes from +611% to +852% (Desert +928%), Frenzy +241% to +361%, Lightning +71% to +100%, Zealot +86% to +120%, Smiter +76% to +104%, Poison +444% to +543% and Whirlwind +519% to +569%. Blizzard and Meteor barely move (+23% to +25%, +42% to +41%).
- **Noise:** the run's spread is wide. Avenger (+319% to +257%), Bone (+275% to +216%) and Summon Necro (+337% to +290%) fell with no reason in the Hide to lower them. The Hell kills median (+17% to +13%) moves on builds within a few points of each other. Read single builds' changes under about 50 points as noise.
- **Why so little:** the Lower Resist rolls on 15% of the Grump's own blows and curses the monster he strikes (gearSkills.ts mercPassive). The hero's spells land mostly elsewhere. The +2 skills and the defences don't add damage on the ladder, where the merc doesn't die.

## How it was measured

- **The arena:** `npm run balance:ladder -- mercs --merc frostGrump:arcticBlast,heartOfWolverine --merc-gear christmas --stages hell,terror1,terror4,terror300,terror700`, as in the Lash's record. The `christmas` kit now dresses the Grump in Krampus's Lash, Krampus's Mask and Krampus's Hide, with Shaftstop's slot taken by the Hide (`tests/classArena.ts`).
- **The comparisons:** the Desert's JSONs from the Lash's run (commit cef21e525; its kit is unchanged), and the Grump's Lash-and-Mask JSONs from that same run, kept apart before this one wrote over them. Each build's "alone" numbers are identical in both Grump runs, so only the merc changed.
- The generated table (`merc-ladder-frostGrump.md`) was left as it was. This record holds the numbers.

## The medians

| Stage | Desert + Infinity, kills | Grump, Lash + Mask, kills | Grump, + Hide, kills | Desert + Infinity, boss | Grump, Lash + Mask, boss | Grump, + Hide, boss |
|---|--:|--:|--:|--:|--:|--:|
| Hell | +18% | +17% | +13% | +47% | +47% | +45% |
| Terror 1 | +16% | +12% | +13% | +42% | +37% | +37% |
| Terror 4 | +16% | +14% | +14% | +42% | +37% | +37% |
| Terror 300 | +19% | +20% | +21% | +117% | +75% | +75% |
| Terror 700 | +25% | +26% | +27% | +282% | +203% | +216% |

The most boss gain any build got with the Hide: +316%, +314%, +315%, +418%, +852%.

## Builds that do better with the Grump in the Hide

| Stage | Boss damage (of 23) | Kills (of 23) |
|---|--:|--:|
| Hell | 11 | 12 |
| Terror 1 | 13 | 12 |
| Terror 4 | 8 | 11 |
| Terror 300 | 8 | 12 |
| Terror 700 | 4 | 14 |

At Terror 700 the Grump in the Hide is ahead on bosses for Whirlwind (+569% vs +483%), both Druid elementals (+30% vs +14%) and, by a hair, Hammerdin (-15% each). Throw is level (+252% vs +253%). Summon Necro fell to +290% against the Desert's +297%.
