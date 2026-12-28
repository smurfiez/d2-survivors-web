# The balance check's heroes play the boards' builds (HOR-4794), 30 Oct 2026

The balance check (HOR-2673, [its record](2026-10-29-balance-check.md)) plays one fixed hero a class. Its first heroes played the bot's own plan (`smart`), and the Paladin an Auradin, chosen because a career of it reached Hell's Baal. The owner asked whether they play what players play. This record compares them with the live boards, and sets out the heroes that replaced them.

The boards: the leaderboard's API on 30 Oct (`/api/leaderboard/stats` and `/boards/<board>?class=` with `flagged=hide`), build 20261029.4, 75k players. Each class's most held skills, passives and ten-skill sets at Hell and tiers 20, 50 and 100, and the six highest skills of each class's top 100 runs on those boards (a board row's build at a glance).

## What players play, against the first heroes

| Class | The boards' build | The first hero |
|---|---|---|
| Amazon | Guided Arrow → Widowmaker, Fire and Exploding Arrow → Immolation Arrow, Cold and Ice Arrow → Freezing Arrow, Strafe, often Lightning Fury | the same (smart): Magic, Fire and Guided Arrow maxed beside Widowmaker, Freezing and Immolation Arrow, Strafe |
| Necromancer | Corpse Explosion, Life Tap, Skeletal Mages, Bone Prison, Teeth or Bone Spirit, Revive | the same (smart): Corpse Explosion, Life Tap, Mages and Bone Prison maxed |
| Sorceress | Lightning and Static Field, with Hydra, Teleport, Chain Lightning, Meteor | mostly (smart): Lightning and Static Field maxed, and Inferno, which 7% of the top 100 at tier 20 max |
| Druid | Shock Wave, Spirit of Barbs, Volcano and Armageddon, Molten Boulder, Hurricane and Tornado, Fury, Summon Grizzly, Solar Creeper | the right skills (smart), but only Arctic Blast maxed: every other one an evolution at 1 |
| Barbarian | Double Throw → Lacerator and Double Swing → Frenzy, both maxed again, Battle Cry, Taunt and Grim Ward at 8, Berserk, Battle Command: at tiers 50 and 100, 97-98% of the top runs max Double Throw and Grim Ward | Whirlwind, Stun and War Cry maxed (smart): Hell's common build, rare in Terror |
| Paladin | Zeal, Smite, Charge and Vengeance maxed again beside Passion, Alma Negra, Herald of Zakarum and Rusthandle, Holy Shield and Sacrifice at 8; Might, Fanaticism, Vigor, Conviction, Holy Shock, Concentration. One ten-skill set is a fifth of all Paladin runs | the Auradin plan's evolutions and auras, but Blessed Hammer, Conversion and Holy Bolt maxed, which 5-27% of the top 100 at tier 20 max |
| Assassin | martial arts: Cobra, Phoenix and Tiger Strike, Fists of Fire → Claws of Thunder → Blades of Ice, Dragon Flight, Cloak of Shadows, Shadow Master | a trapper (smart): Shock Web, Psychic Hammer and Cloak of Shadows maxed, Death and Lightning Sentries |

The Druid's and the Paladin's main builds agree with [the 28 Oct second builds](../../tools/balance/second-builds.ts) (HOR-4165), read from the boards by main damage at tiers 11-25.

## Why the bot plays otherwise

Players take an evolved skill's base back and max it again: Zeal at 8 beside Passion, Double Throw beside Lacerator, Fists of Fire beside Claws of Thunder and Blades of Ice. The bot's picker passes such a base by on purpose (HOR-1145: off a plan it never evolves again, so the smart pick takes anything else first), and fills its slots with new skills instead. So a plan now names the bases it takes back (`picker.ts` `Plan.again`): each comes after the plan's own new cards and before its passives' levels, and keeps a slot until it's back.

## The new heroes

A build that follows the boards for each class whose smart pick doesn't (`builds.ts` `boards`, `check.ts` `CHECK_BUILDS`), one kiting career each, seed 1, `--career-deaths 3`, on `0a9c0c27` (build 20261029.4's game):

| Class | Career | What the hero holds | Its skills held at tier 20, before → after | Its maxed skills maxed by the top 100 at tier 20, before → after |
|---|---|---|--:|--:|
| Assassin | Hell's Baal at level 92 (170 s) | 9 of the boards' top ten-skill set (no Dragon Tail); maxes Cobra Strike, Cloak of Shadows, Fists of Fire and Tiger Strike, the four the top 100 max most | 35% → 72% | 28% → 54% |
| Barbarian | Hell's Baal at level 92 (148 s) | 9 of the boards' top set (no Concentrate), an axe in hand (Spellsteel); maxes Battle Cry, Double Throw, Grim Ward, Double Swing and Taunt, the top 100's five | 71% → 77% | 51% → 85% |
| Paladin | Hell's Baal at level 92 (210 s) | 9 of the set a fifth of Paladin runs hold (Zakarum's Hand for Smite, which evolved into Alma Negra with no slot left to take it back), their ten passives; maxes Zeal, Charge, Vengeance, Holy Shield and Sacrifice | 59% → 71% | 18% → 75% |
| Druid | Hell's Baal at level 92 (169 s) | 8 of the main build's 10 (no Volcano or Tornado back), every one an evolution at 1 as the main build's are | 75% → 76% | - |

Three first heroes needed a second look. The Druid's first plan maxed Twister and Fissure again (the top 100's six highest skills show them) and died three times in Hell's Act V at level 91; it now follows the 28 Oct main build, which takes Tornado and Volcano back instead. The Paladin's first plan reached Hell's Baal at level 93, but Defiance and Redemption, off his plan, filled his free passive slots and evolved Holy Shield and Sacrifice away; his plan now names the boards' ten passives, so no slot is left for them. The Barbarian's first hero held the boards' skills but wore Harmony, a Hydra Bow, and Ormus' Robes: the bot's gear scorer (`gear.ts`) weighed the bow's own stats over his Axe and Sword Masteries, which count with their weapon alone, and his throws and blows take his attack power. He read far under the Whirlwind hero he replaced (Hell 309-341 kills a minute against 457, tier 1 cleared on 1 of 4 runs, tier 25 at 55 a minute against 363). A build can now name its weapon (`builds.ts` `BuildDef.weapon`, `gear.ts` `ofKind`): with `--equip` the bot wears no other kind, and the boards' Throw Barbarian keeps to axes, as his players do. Remade, he wields Spellsteel, a Bearded Axe, clears tier 1 on every run and kills 260 a minute at tier 25.

The Amazon, Necromancer and Sorceress heroes stay as they were (29 Oct, `4977ba1f`).

## The arena's Throw Barbarian

The arena had no Throw Barbarian, the boards' most played. `ladder.ts` `ARCHETYPES` now has him as the boards hold him (his ten skills and passives, the Frenzy build's two axes), so the check's exact reads cover him. In the archetype ladder's band test (`tests/ladder.test.ts`) his kills sit in the band and his boss damage reads 2.16× the median, outside it: pinned in `OPEN` as the other known outliers are. It fits his boards: the Barbarian holds the highest tier on them (182).

## The baseline and the bands

The baseline is the check on the new heroes, on build 20261029.4's game (`0a9c0c27`: no `src` change since `29dfa382`), saved as `20261029.4`. The Amazon's, Necromancer's and Sorceress's runs repeat the 29 Oct baseline's to the bit.

Three other seed sets of the same code (seeds 5, 9 and 13 on), each judged against it:

| Read over every class | Widest ratio between two of the four sets | Band |
|---|--:|--:|
| Hell's kills a minute | ×1.09 | ±6% → ±10% |
| Tier 25's kills a minute | ×1.10 | ±7% → ±12% |
| Tier 25's minutes to clear | ×1.06 | ±8% |
| Tier 1's minutes to clear | ×1.10 | ±15% |
| A new hero's level after 12 minutes | ×1.09 | ±20% |
| Seconds alive standing still in Hell, in tier 1 | ×1.03, ×1.07 | ±20% |
| Tier 25's clears (of 21) | spread 3 | 4 |
| Runs dead within 1:30 standing still (of 28) | spread 1, 3 | 7 |

The new heroes scatter more in kills a minute over every class than the old (×1.02 and ×1.04 on 29 Oct): the Paladin's and the Barbarian's Hell, the Druid's tier 25 (one class alone up to ×1.44, inside its ×1.6). With the old bands, seed set 5 raised one false line (Hell's kills a minute ×1.07); with these, all three sets read PASS with nothing moved. One class alone stays inside its bands on every pair. The exact reads, which caught the 29 Oct deliberate change, don't move with seeds.

A check took 7.2-7.7 minutes on a quiet Mac, 14-15 minutes while the Mac was busy (`--max-load 16` waits).

## Decided

- The check's heroes play what the live boards' players play: the bot's own plan for the Amazon, the Necromancer and the Sorceress, the boards' build for the others.
- A plan names the bases it takes back after they evolve (`Plan.again`); off a plan, a base back stays the last card worth having.
- A build can name its weapon kind (`BuildDef.weapon`), which the bot keeps to; the boards' Throw Barbarian keeps to axes.
- The Throw Barbarian joins the arena, his boss damage pinned as an outlier for the owner to judge.
- The bot's kills a minute over every class read past ±10% in Hell and ±12% at tier 25, past the new heroes' scatter.
