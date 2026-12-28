# The class balance baseline (HOR-4942, step 1), 30 Oct 2026

Measurement only: no balance change. The owner's calls on HOR-4942 (30 Oct) set the frame: Terror's flat class multipliers (`terror.ts` `TIER_CLASS_DAMAGE`, up to ×3.2) go; balance aims at the median build, never the top one; a measured outlier may be trimmed. So every number here is read twice, with the multipliers ("on", the live game) and without them ("off", the game they'll leave), and each build is set against the median build.

Base: origin/main `8147572e`, the live build 20261030.1. Branch `claude/hor-4942-baseline`. Played on the owner's Windows PC (Ryzen 7 5800X3D), in Node.

## How it was measured

**The switch.** `terror.ts` `CLASS_DAMAGE_OFF`: `?classdamage=off` on the page, or `TIER_CLASS_DAMAGE=off` in a Node process's environment, makes `tierClassDamage` 1 for every class. The game never sets either. `matrix.ts --class-damage off` passes it to a matrix's runs; the arena's Vitest runs take the environment variable. `tests/tierClassDamage.test.ts` holds both ways.

**The depth test** (`tools/harness/depth.ts`, new). Every build of the archetype ladder (`tools/balance/ladder.ts` `ARCHETYPES`: 23, two to five a class) plays from its class's fixed Terror hero, the balance check's (`tools/harness/heroes/`), dressed as the ladder holds it (`depthRows.ts` `depthHero`):

- level 99 (every class's median level on the live boards from tier 30 on), its ten skills and ten passives at the ladder's levels, D2's 5 points a level three to its stat for one to Vitality, every tree's +3;
- one kit for every class: the ladder's Terror accessories (Harlequin Crest, Mara's Kaleidoscope, two Stones of Jordan, Arkaine's Valor, Arachnid Mesh) and the build's own Terror weapon, uniques rolled at item level 99. No gloves, no boots, no charms, no hireling, no skill modifiers, and the same Charsi's ranks for everyone;
- 99 Resurrects, so a death goes on to the next and is counted;
- tiers 10, 30, 60, 100, 150 and 200, a tier a run (its only offer, no affixes), 3 seeds (Act I, III and V), on and off: **828 runs, none errored**, three hours at 4 workers;
- the bot kiting as the matrix's does, by its harness build's plan (`builds.ts`), wearing nothing it finds. A run ends as the tier's boss falls, its 10 minutes run out, or the Resurrects do.

Each run reads its kills a minute, whether and when it cleared, its deaths, the first death's second, each killing blow (`balanceProbe.ts` `deaths`: the monster, its skill, its element, one-shot or not), what dealt her damage, and what she took by element. Its report is `tools/harness/reports/depth-7b13a415/depth.md`.

Why not the existing tools alone: `matrix.ts --terror` and `--from-save terror` start as a career's hero in a harness build, wearing what she found, where this asks for the ladder's builds in one kit; the ladder's arena has no bot and no monster that strikes back, so no deaths. The depth test is the balance check's start (its heroes, its `atTier`, now in `depthRows.ts`, its Node workers) with the ladder's builds and kit put on the hero.

**The variants** (`depth.ts --variant`, `depthRows.ts` `VARIANTS`): the Zealot, the Throw Barbarian and the Javazon (a control) with one thing changed, tiers 30, 60 and 100, off, 3 seeds: 117 runs. Crushing Blow (Goblin Toe's 25% on the empty boots slot), Life Stolen (Bul-Kathos' Wedding Band's 4% for a Stone of Jordan: +1 skills either way), both; the Zealot without Salvation, or without Exile (Holy Shield's evolution: its block for good); the Barbarian without his warcries, or without Increased Stamina. The variants played on `b51f8268` and `268a721c`: the game and the harness's driver are the same as the main run's.

**The arena, both ways.** `npm run balance:ladder -- --stages hell`; the balance check's arena and guard at Hell and Terror 4 (`tests/checkArenaRun.test.ts`, its Terror stage a tier run so the shares apply); the second builds at Hell and tiers 10, 25 and 50 (`tools/balance/second-builds.ts`). The arena is exact, but its hero stands still while the horde walks in, so melee and moving builds land less than in play.

**The live boards.** The leaderboard API's stats (30 Oct 15:33 UTC, on HOR-4942: players reaching each tier by class) and the damage meter's sources of the kept runs in the live database's backup of 30 Oct (HOR-4942's comment of 18:25 UTC, `tools/balance/live-sources.ts`, read on the owner's Mac). Live numbers are with the shares on, and with each player's own gear.

**What to read with care.**

- The seeds scatter: a build's kills a minute at one tier spread ×2.1 between its three runs (the median build's max over min, tiers 10-60). Read moves past about ×1.5, and classes over their builds.
- The kit is weaker than a live hero's (no gloves, boots, charms or hireling, no Crushing Blow or Life Stolen but the Hammerdin's and the Druids' weapons), so no build clears much: past tier 30 nothing clears in its 10 minutes. Depth here is survival, read three ways (below), not the tier a player reaches.
- A build that kills faster meets more: the waves come as the field clears, so it reaches later waves, elites and the boss. Within one build that ties deaths to kills (the Bone Necromancer at tier 100: 22 kills a minute and 0.3 deaths a run off, 171 and 26.3 on); across builds at one tier it's weak (Spearman's at most 0.38 off). So deaths are also given per 1,000 kills.
- The bot kites, and holds a melee build at the horde's edge (`builds.ts` `KEEP.melee`). The melee Paladins and Barbarians kill at the median in the arena and on the live boards, and far under it in the bot's runs: their kills in the depth test are the bot's, not the game's.

## Kills a minute

The depth test, the median run of a build's three, and ×the median build (⚠ under 0.75×, ▲ over 1.33×):

| Build | Class | T10 off | T10 on | T30 off | T30 on | T60 off | T60 on | T100 off | T100 on |
| -- | -- | --: | --: | --: | --: | --: | --: | --: | --: |
| Strafe Bowazon | amazon | 406 (1.04) | 406 (0.81) | 163 (0.89) | 163 (0.50 ⚠) | 64 (0.70 ⚠) | 64 (0.38 ⚠) | 17 (0.55 ⚠) | 17 (0.22 ⚠) |
| Javazon | amazon | 444 (1.14) | 444 (0.88) | 233 (1.27) | 233 (0.71 ⚠) | 140 (1.54 ▲) | 140 (0.83) | 67 (2.16 ▲) | 67 (0.86) |
| Blade Fury | assassin | 204 (0.52 ⚠) | 423 (0.84) | 69 (0.38 ⚠) | 184 (0.56 ⚠) | 16 (0.18 ⚠) | 76 (0.45 ⚠) | 3 (0.10 ⚠) | 31 (0.40 ⚠) |
| Martial Arts | assassin | 389 (1.00) | 429 (0.85) | 236 (1.28) | 429 (1.31) | 122 (1.34 ▲) | 242 (1.44 ▲) | 64 (2.06 ▲) | 148 (1.90 ▲) |
| Trapsin | assassin | 391 (1.01) | 510 (1.01) | 171 (0.93) | 390 (1.19) | 60 (0.66 ⚠) | 180 (1.07) | 29 (0.94) | 86 (1.10) |
| Frenzy | barbarian | 263 (0.68 ⚠) | 487 (0.97) | 153 (0.83) | 253 (0.77) | 67 (0.74 ⚠) | 125 (0.74 ⚠) | 31 (1.00) | 52 (0.67 ⚠) |
| Throw | barbarian | 390 (1.00) | 560 (1.11) | 234 (1.27) | 384 (1.17) | 118 (1.30) | 219 (1.30) | 50 (1.61 ▲) | 106 (1.36 ▲) |
| Whirlwind | barbarian | 219 (0.56 ⚠) | 387 (0.77) | 119 (0.65 ⚠) | 227 (0.69 ⚠) | 63 (0.69 ⚠) | 100 (0.60 ⚠) | 27 (0.87) | 48 (0.62 ⚠) |
| Druid Summoner | druid | 380 (0.98) | 503 (1.00) | 227 (1.23) | 328 (1.00) | 163 (1.79 ▲) | 180 (1.07) | 85 (2.74 ▲) | 130 (1.67 ▲) |
| Fire Druid | druid | 370 (0.95) | 545 (1.08) | 194 (1.05) | 287 (0.88) | 91 (1.00) | 157 (0.93) | 53 (1.71 ▲) | 80 (1.03) |
| Fury Werewolf | druid | 818 (2.10 ▲) | 855 (1.70 ▲) | 589 (3.20 ▲) | 701 (2.14 ▲) | 453 (4.98 ▲) | 553 (3.29 ▲) | 244 (7.87 ▲) | 402 (5.15 ▲) |
| Wind | druid | 381 (0.98) | 516 (1.03) | 184 (1.00) | 339 (1.03) | 120 (1.32) | 168 (1.00) | 53 (1.71 ▲) | 78 (1.00) |
| Bone | necromancer | 528 (1.36 ▲) | 940 (1.87 ▲) | 234 (1.27) | 581 (1.77 ▲) | 104 (1.14) | 351 (2.09 ▲) | 22 (0.71 ⚠) | 171 (2.19 ▲) |
| Poison Nova | necromancer | 539 (1.39 ▲) | 1,071 (2.13 ▲) | 150 (0.82) | 716 (2.18 ▲) | 36 (0.40 ⚠) | 382 (2.27 ▲) | 8 (0.26 ⚠) | 66 (0.85) |
| Summoner | necromancer | 667 (1.71 ▲) | 1,175 (2.34 ▲) | 269 (1.46 ▲) | 789 (2.41 ▲) | 92 (1.01) | 392 (2.33 ▲) | 27 (0.87) | 203 (2.60 ▲) |
| Auradin | paladin | 332 (0.85) | 450 (0.89) | 149 (0.81) | 253 (0.77) | 71 (0.78) | 103 (0.61 ⚠) | 32 (1.03) | 57 (0.73 ⚠) |
| Avenger | paladin | 106 (0.27 ⚠) | 179 (0.36 ⚠) | 36 (0.20 ⚠) | 69 (0.21 ⚠) | 8 (0.09 ⚠) | 25 (0.15 ⚠) | 3 (0.10 ⚠) | 6 (0.08 ⚠) |
| Hammerdin | paladin | 359 (0.92) | 473 (0.94) | 141 (0.77) | 202 (0.62 ⚠) | 47 (0.52 ⚠) | 98 (0.58 ⚠) | 25 (0.81) | 42 (0.54 ⚠) |
| Smiter | paladin | 245 (0.63 ⚠) | 354 (0.70 ⚠) | 94 (0.51 ⚠) | 182 (0.55 ⚠) | 47 (0.52 ⚠) | 68 (0.40 ⚠) | 16 (0.52 ⚠) | 25 (0.32 ⚠) |
| Zealot | paladin | 286 (0.74 ⚠) | 358 (0.71 ⚠) | 105 (0.57 ⚠) | 148 (0.45 ⚠) | 34 (0.37 ⚠) | 68 (0.40 ⚠) | 14 (0.45 ⚠) | 30 (0.38 ⚠) |
| Blizzard | sorceress | 733 (1.88 ▲) | 1,064 (2.12 ▲) | 506 (2.75 ▲) | 600 (1.83 ▲) | 359 (3.95 ▲) | 384 (2.29 ▲) | 216 (6.97 ▲) | 308 (3.95 ▲) |
| Lightning | sorceress | 827 (2.13 ▲) | 1,031 (2.05 ▲) | 451 (2.45 ▲) | 627 (1.91 ▲) | 279 (3.07 ▲) | 459 (2.73 ▲) | 163 (5.26 ▲) | 286 (3.67 ▲) |
| Meteor | sorceress | 1,199 (3.08 ▲) | 1,355 (2.69 ▲) | 530 (2.88 ▲) | 760 (2.32 ▲) | 340 (3.74 ▲) | 518 (3.08 ▲) | 292 (9.42 ▲) | 308 (3.95 ▲) |
| **Median** | | 389 | 503 | 184 | 328 | 91 | 168 | 31 | 78 |

In the band (0.75-1.33×), off: 10 of 23 builds at tier 10, 13 at 30, 6 at 60. On: 13, 8 and 6. Each class's median build over tiers 10-60, off: Sorceress 2.88×, Necromancer 1.27×, Druid 1.23×, Amazon 1.14×, Assassin 0.93×, Barbarian 0.74×, Paladin 0.57×. On: Sorceress 2.29×, Necromancer 2.18×, Druid 1.03×, Assassin 1.01×, Amazon 0.81×, Barbarian 0.77×, Paladin 0.58×.

What the shares do: they raise a build's kills at tiers 30-100 ×1.13-1.30 for the Sorceress, ×1.22-1.71 for the Druid, ×1.39-1.71 for the Paladin, ×1.58-1.65 for the Barbarian, ×1.78-2.76 for the Assassin and ×2.41-3.30 for the Necromancer (×1 for the Amazon). Taking them out leaves the Sorceress the top killer and drops the Assassin and the Necromancer the most.

**The arena** (no bot; kills a second ×the median build): at Hell, on and off are the same, as they must be, and four builds sit under 0.75×: Blade Fury 0.48, Strafe Bowazon 0.49, Avenger 0.55 and Martial Arts 0.55. At Terror 4 off, the same four (0.52-0.59). The shares cost the Assassin's builds half their kills there (off/on 0.50-0.59) and the Necromancer's a quarter to a third (0.66-0.81); the Sorceress keeps 0.71, the Paladin 0.76-0.90, the Barbarian 0.76-0.85. The melee Paladins, at 1.05-1.10× at Hell in the arena, are after the Avenger the depth test's lowest killers: the bot, not the build.

**The second builds** (their main builds against the median main build, kills a minute): the Barbarian's Whirling Axes 0.62× at Hell and 0.24-0.49× in the tiers off; the Amazon's Lightning Fury 0.53× at Hell and 0.26-0.38× off; the Assassin's Royal Strike 0.51-0.73× in the tiers off. Their standing hero (the arena's) understates both: on the live boards the Barbarian kills 0.80× the median class at Hell and 0.94-1.17× in the tiers, the Amazon 1.67× at Hell. Inside each class the second builds fall behind their main build with depth where they lean on a fixed-damage skill: the Necromancer's Bone Spirit build 0.26× its main at tier 10 off and 0.04× at tier 50 (Corpse Explosion is the main), the Sorceress's Chain Lightning 0.59× at tier 50 off (Static Field the main), the Assassin's Lightning Sentry 0.09× at tier 50 off.

**The live boards** (with the shares, each player's gear): in the tiers every class's kills a minute sit within 0.85-1.17× the median class; Hell spreads wider (Sorceress 1.73×, Amazon 1.67×, Barbarian 0.80×). The classes part in depth, not kills: the Paladin keeps 15.9% of his tier 1 players at tier 50 and 3.2% at tier 100, the Barbarian 8.4% and 1.7%, the other five 2.4-4.2% and 0.1-0.5%.

## Depth

Each depth is the deepest of the tiers played that most of a build's three runs reach, every tier above it too. Clear: cleared in its 10 minutes, Resurrects and all. Stand: lived through with no death, cleared or not. Deaths per 1,000 kills, over tiers 30-100: how often she dies against what her kills brought on (the median build 2.7, off).

| Build | Class | Clear off | Stand off | Stand on | Deaths per 1,000 kills, off | Killing blows' elements, T60-100 off |
| -- | -- | --: | --: | --: | --: | -- |
| Strafe Bowazon | amazon | 0 | 30 | 30 | 3.0 (1.14×) | lightning 75%, fire 14%, cold 11% |
| Javazon | amazon | 10 | 0 | 0 | 10.9 (4.09×) | fire 44%, lightning 26%, cold 17%, physical 14% |
| Blade Fury | assassin | 0 | 100 | 30 | 1.1 (0.40×) | 4 deaths |
| Martial Arts | assassin | 0 | 10 | 30 | 2.7 (1.00×) | lightning 47%, physical 28%, fire 22% |
| Trapsin | assassin | 0 | 60 | 30 | 0.6 (0.21×) | 5 deaths |
| Frenzy | barbarian | 0 | 60 | 60 | 0.6 (0.24×) | 6 deaths |
| Throw | barbarian | 10 | 60 | 60 | 1.0 (0.36×) | physical 31%, lightning 31%, fire 23% |
| Whirlwind | barbarian | 0 | 150 | 60 | 1.1 (0.40×) | 8 deaths, all a Gloam's lightning |
| Druid Summoner | druid | 0 | 30 | 60 | 8.2 (3.09×) | physical 35%, cold 26%, lightning 20%, fire 19% |
| Fire Druid | druid | 0 | 30 | 30 | 14.1 (5.31×) | lightning 39%, fire 22%, cold 22% |
| Fury Werewolf | druid | 30 | 100 | 100 | 0.3 (0.11×) | 10 deaths |
| Wind | druid | 0 | 0 | 10 | 6.0 (2.26×) | lightning 34%, cold 30%, fire 29% |
| Bone | necromancer | 10 | 100 | 30 | 0.1 (0.03×) | 1 death |
| Poison Nova | necromancer | 10 | 100 | 10 | 0.3 (0.13×) | 3 deaths |
| Summoner | necromancer | 10 | 10 | 30 | 2.8 (1.04×) | lightning 58%, fire 23%, cold 15% |
| Auradin | paladin | 0 | 100 | 60 | 0.7 (0.27×) | physical 86% |
| Avenger | paladin | 0 | 60 | 60 | 5.6 (2.11×; 3 kills a minute at T100) | poison 60%, physical 27% |
| Hammerdin | paladin | 0 | 60 | 10 | 0.3 (0.12×) | 3 deaths |
| Smiter | paladin | 0 | 60 | 10 | 4.3 (1.62×) | physical 56%, poison 24% |
| Zealot | paladin | 0 | 60 | 30 | 2.3 (0.86×) | physical 42%, fire 25%, lightning 17% |
| Blizzard | sorceress | 10 | 10 | 10 | 4.0 (1.50×) | lightning 44%, fire 24%, poison 18% |
| Lightning | sorceress | 30 | 30 | 10 | 7.0 (2.62×) | lightning 62%, poison 19%; 51% one-shots |
| Meteor | sorceress | 30 | 10 | 10 | 19.0 (7.17×) | lightning 32%, fire 30%, physical 22%; 55% one-shots |
| **Median** | | 0 | 60 | 30 | 2.7 | |

What each class has against the blows, in this kit at level 99 (`heroAt` at the ladder's Terror stage, and in play the probe's average maximum life and the share of what she took that her resistances and Energy Shield took off):

| Class | Life (kit / in play) | Fire / cold / lightning / poison resistance, Hell's −100 in | Took off in play |
| -- | --: | -- | --: |
| Amazon | 1,962 / 2,245 | −76 / −76 / −76 / −76 | −62 to −77% (her resistances add) |
| Sorceress | 1,942 / 2,230 | −50 to −76, all | 43-93% (Energy Shield; the Meteor build's falls from 92% at T10 to 43% at T100) |
| Necromancer | 1,952 / 2,235 | −56 to −76 | 12-25% (Bone Armor) |
| Paladin | 2,092-2,134 / 2,375-2,416 | 75 / 75 / 75 / −26 (the Avenger 95) | 51-90% |
| Assassin | 1,962 / 2,245 | −1 to 65 | −19 to 15% |
| Barbarian | 4,031-4,585 / 8,670-9,460 | 4 / 4 / 4 / 4 | −8 to 4% |
| Druid | 1,516 / 6,474-11,470 | −26 to −76 | −19 to −73% |

## The outliers and their causes

The target band is 0.75-1.33× the median build (HOR-4942). These are the builds under it, off, on kills a minute at tiers 10-60 or on depth, each with the likely cause from the ticket's list and the evidence. Causes only: the fixes are their own tickets.

**Avenger (Paladin): kills 0.09-0.27×, the lowest of all; arena 0.55× at Hell.** Likely cause: auto-cast wasting it. Vengeance swings at the toughest monster in reach (`paladin.ts` `toughest`, a boss pick), with half its damage on what's within 40 px beside it, where a D2 player swings it into the pack. Alone it was already the weakest Paladin skill on the skill ladder (`docs/balance/skill-ladder.md`: 0.17-0.28× the median skill's horde damage, Normal to Hell), and the build holds no Fanaticism or Concentration, so its Fanatic Zeal (31% of its damage at tier 60) runs bare. Its boss damage is near the median (0.85-0.88× in the arena): the gap is on the horde.

**Blade Fury (Assassin): kills 0.52×, 0.38×, 0.18× at tiers 10, 30, 60; arena 0.48× at Hell.** Likely cause: a curve that stops. Its blades' damage is a fixed number (`assassin.ts` `bladeFury`: its own plus 75% of the weapon's, six blades) against monster life that grows past D2's level 99 by 115 a level and by /players: tier 60's monsters have 6.7 times tier 10's life, tier 100's 14.5 times. It falls three times faster than the median build from tier 10 to 60, and its kills move one to one with its damage (×2.76 with the Assassin's ×2.7 share, where most builds take ×1.6): a build on the edge of killing at all. The live boards agree: Blade Fury is 3% of a live Assassin's damage.

**Poison Nova (Necromancer): kills 1.39× at tier 10, 0.82× at 30, 0.40× at 60, 0.26× at 100.** Likely cause: a curve that stops. A monster takes one dose of poison at a time, the stronger staying (`afflictions.ts` `poison`, D2's), so however many novas land it loses one dose's rate, a fixed number against life ×6.7 by tier 60. Its kills move one to one with damage too (×3.30 with the ×3.2 share), and at tier 60 the nova itself is 22% of the build's damage, under Bone Spear's 38%. Live: Poison Nova is 2% of a Necromancer's damage at tiers 50-70.

**The Sorceress, all three builds: the top killers (1.9-3.9× off at tiers 10-60) and the worst survivors (deaths per 1,000 kills 4.0, 7.0 and 19.0 against 2.7; stand depth 10-30 against 60).** Likely cause: a missing survival layer. She has no resistance source in this kit (−50 to −76 under Hell's penalty), and her Energy Shield empties under sustained blows: the Meteor Sorceress's shield and resistances took 92% of what reached her at tier 10, 74% at 30, 47% at 60 and 43% at 100, as its mana ran dry (HOR-4932: its mana refills at its 120 s base rate, and gear's regeneration, leech and Mana After Each Kill do nothing for it). Lightning kills her most (32-62% of her killing blows), and half the Lightning and Meteor builds' deaths are one-shots. Live, she keeps 9.3% of her tier 1 players at tier 30 and 0.1% at tier 100, the fastest fall of any class. With the shares off she's also the measured outlier on top in kills, the one a trim would look at first.

**The Druid's casters and summoner (Wind, Fire Druid, Druid Summoner): deaths per 1,000 kills 6.0, 14.1 and 8.2 (2.3-5.3×); stand depth 0-30.** Likely cause: a missing survival layer, resistances. In play they carry 6,474 life (more than every class but the Barbarian), so life isn't the gap; their resistances are: Cyclone Armor's leave them at −26 (−76 without it), adding 24-37% to what reaches them, and 90-96% of the Wind's and Fire Druid's killing blows are elemental. The Druid keeps D2's life a level and a point of Vitality (6 and 8 fourths, `life.ts` `CHARSTATS`), the lowest of the seven since the Sorceress's and the Necromancer's were raised to the median class's (HOR-2962, HOR-2963), but his buffs more than make it up. His werewolf is the opposite: 0.3 deaths per 1,000 kills and the top kills.

**Javazon (Amazon): deaths per 1,000 kills 10.9 (4.1×), stand depth 0.** Likely cause: a missing survival layer, resistances and leech. −76 to every element in this kit, 87% of her killing blows elemental. 4% Life Stolen takes her from 16.3 deaths a run to 2.0 at tier 30, and from 13.3 to 1.3 at tier 60 (the variants, below). Her kills are in the band or over it (1.14-1.54× off at tiers 10-60).

**Strafe Bowazon (Amazon): kills 0.70× at tier 60 and 0.55× at 100; arena 0.49× at Hell.** Likely cause: a curve that stops. Strafe splits an arrow into several at the monsters around her, each a fixed number (`amazon.ts` `STRAFE_DAMAGE`), against life ×6.7 by tier 60. Live, Strafe is 7-10% of an Amazon's damage, and her largest source from tier 25 on is a gear proc (Explosive Arrow, 16-19%). Mild: inside the seeds' scatter at tiers 10 and 30.

**The melee Paladins and Barbarians (Zealot 0.37-0.74×, Smiter 0.51-0.63×, Frenzy 0.68-0.83×, Whirlwind 0.56-0.69×).** No cause from the list: the harness's bot. The same builds kill at the median in the arena (Zealot 1.06×, Smiter 1.05×, Frenzy 0.89×, Whirlwind 0.79× at Hell), and the live Paladins and Barbarians at 0.92-1.17× the median class in the tiers. The kiting bot holds a melee build at the horde's edge (`builds.ts` `KEEP.melee`) and lands fewer blows than a player. The Smiter is a boss build by design (Alma Negra; 3.0-3.3× the median's boss damage in the arena). A melee-aware measure has to confirm these before anything is sized on them.

**The rest inside the scatter:** Trapsin 0.66× at tier 60 only (0.93-1.01× elsewhere), Hammerdin 0.52× at 60 (0.77-0.92× at 10-30, 0.81× at 100), Martial Arts and the Necromancer's Summoner at stand depth 10 with deaths per 1,000 kills at the median (2.7, 2.8): they die as often as their kills bring on, no more.

**On top (×1.33 or more, off):** the three Sorceress builds (kills), the Fury Werewolf (kills 2.1-7.9×, the best survivor too), the Necromancer's three at tier 10 (1.36-1.71×), the Javazon and Martial Arts from tier 60 (1.34-2.16×). With the shares on, the Necromancer's three are 1.77-2.41× everywhere: ×3.2 is too much for him. The owner's two likely trims (the Paladin's depth, the Amazon's kill speed) don't show in this kit: the Paladin's depth comes from his live gear (below), and the Amazon's kills are inside the band without the others' shares.

## What carries the Paladin and the Barbarian deep

The variants, tiers 30, 60 and 100, off, deaths a run (kills a minute in brackets), plain → changed:

| Change | Zealot | Throw Barbarian | Javazon (control) |
| -- | -- | -- | -- |
| + 4% Life Stolen | 0.3 → 0.0, 0.3 → 0.3, 3.7 → **0.0** (kills +40%, +44%, +57%) | 0.0 → 0.0, 0.3 → 0.0, 4.0 → **0.0** (kills +6%, +6%, +26%) | 16.3 → **2.0**, 13.3 → **1.3**, 22.7 → 9.3 |
| + 25% Crushing Blow | 0.3 → 1.3, 0.3 → 0.7, 3.7 → 6.0 (kills +3%, +24%, 0%) | 0.0 → 0.0, 0.3 → 0.0, 4.0 → 2.7 (kills +9%, +7%, −2%) | 16.3 → 8.3, 13.3 → 8.3, 22.7 → 34.3 |
| Both | 0.3 → 0.0, 0.3 → 0.3, 3.7 → 3.3 | 0.0 → 0.0, 0.3 → 0.0, 4.0 → 0.0 | 16.3 → 1.0, 13.3 → 2.0, 22.7 → 2.0 |
| Without Salvation | 0.3 → 3.0, 0.3 → **17.3**, 3.7 → **18.7**; first death 442 → 101 s at T60 | | |
| Without Exile (Holy Shield's block) | 0.3 → 0.0, 0.3 → 3.7, 3.7 → 7.0 | | |
| Without Increased Stamina | | 0.0 → 0.0, 0.3 → 1.0, 4.0 → 8.0 | |
| Without Battle Cry, Grim Ward, Taunt | | deaths 0.0, 0.3, 1.7 (4.0 before); kills −13%, −20%, −26% | |

What keeps up, and why:

- **The Paladin: his resistances, every aura at once.** Salvation and the resist auras put him at 75% fire, cold and lightning (95 the Avenger), past Hell's −100, where every class but the Assassin and the Barbarian sits at −26 to −76. His auras all work at once (the user's call of 22 Oct), so the resist auras ride beside Fanaticism, Might, Conviction and Concentration where D2's Paladin picks one. Without Salvation the Zealot dies 17-18 times a run at tiers 60-100 against 0.3-3.7. His killing blows are physical (42-86%) and poison (20-60%: no aura covers poison, −26).
- **Both: Life Stolen.** It turns deaths to none for both, and for the Amazon too: a share of what a weapon blow takes, so it grows with the hero's own damage and, as monsters' life grows, its cap (what's left of the monster's life) bites less. Every live deep Paladin and Barbarian wears it (tier 100: Andariel's Visage 74% of Paladins, Bul-Kathos' Wedding Band 78% and 67%, Dracul's Grasp 65% each, Arreat's Face 76% of Barbarians). It's a weapon user's layer: no spell steals life.
- **The Barbarian: life.** Battle Orders, Battle Command and Increased Stamina give him 8,670-9,460 in play, four times a caster's; without Increased Stamina his deaths at tier 100 double. His warcries carry kills (Battle Cry's +% damage taken), not survival.
- **Crushing Blow: a damage engine, not a survival one, and a small one in this kit.** It takes a share of the monster's life (`strikes.ts` `crushingBlow`), so it's one of the few things that grows with the tiers, but alone it barely moved the Zealot's or the Barbarian's kills (−2% to +24%). Live it's 9% of a Barbarian's damage past tier 140 and 1-2% of a Paladin's: it pays where a blow lands on many monsters (Frenzy, Fanatic Zeal's sweep, the Druid's Shock Wave, whose every stomp is a weapon blow on each monster in reach, 63% of a live Druid's damage past tier 90).
- **Block: a little.** Exile (Holy Shield for good) halves the Zealot's deaths at tier 100, but a Paladin's block is D2's Chance to Block × (Dexterity − 15) / (level × 2), 7% standing in this kit and a third of it moving (HOR-1106).
- **Defense: nothing.** A monster's blow lands unless an avoid roll or a block turns it (`enemies.ts` `strike`); there's no attack rating against the hero's Defense. Defiance, Iron Skin, Shout and Holy Shield's Defense do nothing for survival, where D2's melee classes lean on them. A missing D2 mechanic, and one the melee classes would gain from most.

## Engines that grow with the tiers, by class

Monsters' life at tier 100 is 14.5 times tier 10's and at 200 46 times; their damage 7.9 and 22.9 times (`monlvl.ts` past 109 by its mean step, and /players climbing a tier at a time). The hero's own numbers stop at level 99. What grows with them, in the game's code:

| Class | Damage that grows with the monsters | Survival that grows, or doesn't fall |
| -- | -- | -- |
| Amazon | Crushing Blow from gear (a missile's at less) | Dodge, Avoid and Evade (a chance); Life Stolen from gear |
| Sorceress | Static Field (a share of life, to Hell's 50% floor; 17% of her live damage at tiers 5-15, 46% at 90-110) | Energy Shield (a fixed mana pool, HOR-4932); no resistance source |
| Necromancer | Corpse Explosion (a share of the corpse's life; 40-54% of his live damage), Iron Maiden (a share of the blow) | Bone Armor (a fixed absorb) |
| Paladin | Crushing Blow from gear; Thorns (a share of the blow; no archetype holds it) | resistances to 75-95% (every aura at once); Life Stolen from gear; block (small) |
| Barbarian | Crushing Blow from gear, on Frenzy's blows | life (Battle Orders, Increased Stamina); Life Stolen from gear |
| Druid | Shock Wave's blow on each monster, with Crushing Blow from gear; Spirit of Barbs (a share of the blow) | life in his forms and buffs; Cyclone Armor's resistances, short of Hell's penalty |
| Assassin | Death Sentry's corpse blasts (a share of the corpse's life) | Fade's resistances; weapon block |

A class with neither is where the design work is: the Sorceress (no survival that keeps up), the Amazon (nothing in her skills), and the Druid's casters (resistances short of Hell's penalty).

## Rerun

```sh
node tools/harness/depth.ts --workers 4                      # 828 runs, about 3 hours at 4 workers on the owner's PC
node tools/harness/depth.ts --variant leech --builds zealot,throw,javazon --tiers 30,60,100 --ways off
node tools/harness/depth.ts --report --out tools/harness/reports/depth-<commit>
npm run balance:ladder -- --stages hell                       # and again with TIER_CLASS_DAMAGE=off in front
CHECK_ARENA_STAGE=terror4 CHECK_ARENA_OUT=<file> npx vitest run tests/checkArenaRun.test.ts   # and with TIER_CLASS_DAMAGE=off
SECOND_BUILDS=t10 SECOND_BUILDS_CLASS=paladin SECOND_BUILDS_LABEL=off TIER_CLASS_DAMAGE=off npx vitest run tests/secondBuildsRun.test.ts
node tools/balance/live-sources.ts --db <a backup's .db.gz> --out <dir>   # the owner's copy, outside the repo
```

The ladder writes `docs/balance/ladder.md` from the stages played: put it back after a run at one stage (`git checkout -- docs/balance/ladder.md`).
