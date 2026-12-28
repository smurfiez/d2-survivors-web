# The Sorceress's Cold tree, Whirlwind and Sacrifice (HOR-207), 2026-10-15

Proposed issues 8, 9 and 11 of [the 2026-10-14 report](2026-10-14.md), measured again on tonight's main (`16901e3`):

- the Blizzard Sorceress cleared 18-46 monsters a minute in Acts I-II, against the Meteor Sorceress's 179-323, until
  Blizzard opens at level 24;
- Whirlwind dealt 11-17% of the Whirlwind Barbarian's damage, and the Barbarian was the lowest class in god mode in
  Acts II-V;
- Sacrifice's price was 47-60% of all the Paladin took in Acts I-III, and 7 of his 12 kiting runs died in Act I or II.

## Causes

Harness and game both, by build:

1. **Blizzard Sorceress, game (most of it).** D2's cold skills all cast in her 13-frame SC, as Fire Bolt does, and at
   the same skill level Ice Blast deals 3.3 times a Fire Bolt (3 points) to 4.9 times (20 points), Frost Nova 1.0-1.17
   times (on everything around her), Ice Bolt 0.83-0.87 times (skills.txt EMin/EMax and EMinLev1-5/EMaxLev1-5, HitShift
   7). Here Ice Blast dealt 16-58 against Fire Bolt's 21-49 (1.0-1.2 times) and Frost Nova 8-36 (0.4-0.7 times). Before
   Glacial Spike opens at 18 the build has nothing else, so it crawled through Acts I-II.
2. **Blizzard Sorceress, harness (a little).** The plan listed Faster Cast Rate and Replenish Life ahead of Ice Bolt,
   so until Ice Blast opens at 6, two of three runs spent levels 2-5 on passives and Frozen Armor and leveled no
   damage skill until 6 or 7. In D2, Ice Bolt is Ice Blast's prerequisite (skills.txt reqskill1) and where a cold
   Sorceress's first points go.
3. **Whirlwind, game.** D2's Whirlwind hits with the weapon's blow at -50% damage, +8% a level (calc1 ln12, Param1
   -50, Param2 8, SrcDam 128): 0.66 of a blow at 3 points, 2.02 at 20. Here a hit was 12-47, 0.84-0.86 of a Double
   Swing blow at every level, so a maxed Whirlwind hit for 42% of D2's.
4. **Whirlwind, harness (barely).** Whirlwind opens at 30 and is first drawn at 30-45. The plan spent its two rerolls
   early on hands of nothing. Keeping them for Whirlwind (below) moved its first draw by a level or two on average,
   which is within the noise.
5. **Paladin, harness: the Hammerdin took Sacrifice.** The Hammerdin's plan holds no melee skill, so the smart
   fallback took Sacrifice, Smite and Zeal as "new damage skills". Sacrifice then cost him 1.2-3 times what the monsters
   dealt him in Acts I-III (54-76% of all he took) for under 2% of his damage. A D2 Hammerdin puts no points in them.
6. **Paladin, not changed: Sacrifice itself and his deaths.** In the Zealot and smart builds, Sacrifice's price is
   still about half of what he takes in Acts I-III (0.4-0.5 lives a minute), and Sacrifice deals 1-2% of their damage.
   That's the design question, so it's measured below and left for the user. Without it, the monsters' damage to the
   Paladin in Acts I-III (0.2-0.6 lives a minute, the Zealot highest) is a little above the Barbarian's (0.1-0.4). His
   early kiting deaths are now mostly at act bosses in melee: Andariel's poison, Duriel and Act II's Salamanders. 12
   of 24 kiting Paladins (before and after) reached Act IV. The 2026-10-14 report's 7 deaths of 12 in Acts I-II were
   before tonight's other fixes. Here it was 3 of 12 before and 5 of 12 after, on unchanged Paladin code, so that's
   noise. I found nothing else in his kit that
   is off D2's numbers and would explain them.
7. **Barbarian in god mode: noise and Lacerator.** The smart Barbarian's god runs swing from 134 to 260 kills a minute.
   It depends on whether the cards evolve Double Throw into Lacerator (Whirling Axes): it dealt 32-64% of the damage in
   runs that got it. Nothing here is a fault in one skill. Whirlwind now helps the Whirlwind build, not the smart one.

## Changes

- `src/game/classes/sorceress.ts`, "The Cold tree by D2 1.14's skills.txt (HOR-207)":
  - `iceBoltDamage`, `frostNovaDamage` and `iceBlastDamage` are Fire Bolt's bolt here (`fireBoltDamage`) times D2's
    ratio at the D2 level a level here is worth (gearHooks.ts `d2Level`), as the Assassin's Fire Blast is (HOR-204):
    - Ice Blast 69 / 93 / 117 / 147 / 178 / 202 / 222 / 240, was 16-58;
    - Frost Nova 21 / 29 / 36 / 42 / 47 / 52 / 54 / 57, was 8-36;
    - Ice Bolt 18 / 21 / 25 / 28 / 32 / 36 / 38 / 40, was 16-37.
  - `GLACIAL_SPIKE` is Fire Ball's burst (`FIRE_BALL`, 55) times D2's Glacial Spike against Fire Ball at 20 points
    (233.75 / 213): 60, was 70. `BLIZZARD_SHARD` is Meteor's crash (`METEOR`, 90) times D2's Blizzard against Meteor
    at 20 points (594.5 / 898, both HitShift 8): 60, was 50.
  - `BLIZZARD_DELAY`: Blizzard recharges on skills.txt's delay, 45 frames, 1.8 s (was 2.2 s). Meteor's 1.3 s here is
    already D2's 30 frames and a little.
  - Fire Ball's and Meteor's damage are now the named constants above. Their values don't change.
- `src/game/classes/barbarian.ts`, "D2's Whirlwind (HOR-207)": `whirlDamage` is Double Swing's blow
  (`doubleSwingDamage`, D2's one plain blow a swing) times 1 + `whirlPercent` (-50% + 8% a D2 level): 9 / 16 / 28 / 39 /
  55 / 71 / 93 / 113, was 12-47.
- `tools/harness/builds.ts` and `tools/harness/picker.ts`:
  - `coreLevel`: a plan whose core skill opens late (Whirlwind 30, Ice Blast 6, from `REQ_LEVELS`) keeps its rerolls
    until then, and from then rerolls hands without it.
  - The Blizzard plan lists Ice Bolt second, ahead of its passives.
  - `caster`: a spell build of a melee class (the Hammerdin) fights at the class's edge (keep 25), but its picks pass
    by skills that only strike in reach (the `ranged` rule), so it no longer takes Sacrifice, Smite or Zeal.
    `matrix.ts` and `kite.ts` hand that flag to the picker. `driver.ts` sends the character's level with each hand.
- Tests:
  - `tests/sorceress.test.ts` (new): D2's cold and fire columns, the ratios at every level, the evolutions and
    Blizzard's delay, and the cards' texts.
  - `tests/barbarian.test.ts` (new): Whirlwind's percent, its hits at every level and the card.
  - `tests/balance.test.ts`: `coreLevel`'s rerolls, the Blizzard plan's order and the Hammerdin's picks.

Checked and left as they were:

- **The cold skills' recharge.** Ice Bolt 1.2 s, Ice Blast 1.6 s and Frost Nova 3 s at level 1 stand to Fire Bolt's
  0.85 s about as D2's mana costs do: Ice Bolt 3 a cast, Ice Blast 7-15.5, Frost Nova 11-28, Fire Bolt 2.5. Their bolt
  counts are ours, as Fire Bolt's are.
- **The cold synergies** are D2's already: Ice Bolt +15%, Frost Nova +10%, Ice Blast +8%, Glacial Spike and Blizzard
  +5% a level of each source (skills.txt par8).
- **Why the evolutions aren't taken from Ice Blast.** HOR-204/205/206 took each evolution from its maxed base skill.
  Done here, a Blizzard shard would be 549, six times a Meteor. This game's fire evolutions deal 1.1 and 1.8 times a
  Fire Bolt, where D2's deal 4 and 17 times. That compression is the whole Sorceress's, and needs a check of its own.
  So the cold evolutions stand to the fire ones as D2's do. A maxed Ice Blast now hits harder than a Glacial Spike
  (240 to one monster against 60 in a burst), as a maxed Fire Bolt's four bolts do against a Fire Ball here.
- **Frozen Orb** (2.2 s here, D2's delay 25 frames, 1 s; 22 a shard, about D2's ratio to Meteor) is outside this issue.
- **Whirlwind's rate and recharge.** It hits each monster every 0.2 s, where D2's strikes every 4 to 8 frames by
  weapon speed. The recharge (4 s down to 2.4 s) stands in for mana. A whirl costs 12.5 mana, +0.5 a level (skills.txt
  mana 25, manashift 7), and a gearless Barbarian has 50-odd mana at level 40 and no leech.
- **Sacrifice's numbers.** A hit is 28-105, 3.5-3.6 of a Zeal hit, where D2's is 2.9-3.1 Zeal hits (Sacrifice ln12
  180% +15% a level; Zeal +6% a level from 5). Its 1.6 s recharge is like the Paladin's other single blows (Smite 1.8
  s, Vengeance 1.6 s). Nothing there is clearly off D2's, so nothing changed.

## Before and after

`node tools/harness/matrix.ts --classes sorceress,barbarian,paladin --modes kite,god --runs 3 --workers 2 --port-from
17800`, Normal, 60 world minutes, 72 runs each. Before is `16901e3` (main). Each was played from a snapshot of its
commit, so edits during a run couldn't reach it. "Game only" is the after matrix, which had the game changes and the
Whirlwind and Hammerdin harness changes, but not the Blizzard plan's. "Harness only" is `d6859b5` for the Whirlwind
and Hammerdin builds. "Final" adds the Blizzard plan's change (`55eb6fe`, 6 runs). Kills a minute are medians of 3
runs. "Own" is the share of the build's damage dealt by Whirlwind, or by the cold skills.

| Build | Mode | Before | Harness only | Game only | Final |
|---|---|---|---|---|---|
| Blizzard | kite | 66 (Acts I/II 38/46; own 59%) | | 209 (50/239; own 64%) | 177 (52/186; own 84%) |
| Blizzard | god | 55 (32/25; own 67%) | | 130 (70/121; own 81%) | 128 (62/133; own 63%) |
| Meteor (unchanged) | kite / god | 258 (178/306) / 270 (179/271) | | 310 (187/302) / 290 (226/278) | |
| Whirlwind | kite | 178 (own 12%) | 182 (own 15%) | | 173 (own 27%) |
| Whirlwind | god | 160 (own 20%) | 152 (own 18%) | | 178 (own 38%) |
| Hammerdin | kite | 332 (Sacrifice 68-75% of taken, Acts I-III) | 387 (none) | | 418 (none) |
| Hammerdin | god | 229 (54-76%) | 355 (none) | | 337 (none) |

The final column for Whirlwind and the Hammerdin is the after matrix. The Whirlwind and Hammerdin code didn't change
after it.

- **Blizzard.** Act II went from 46 to 186-239 kills a minute kiting, which is 0.6-0.8 of the Meteor build's 302,
  and the run from 0.26 to 0.57-0.67 of Meteor's. Act I barely moves: 38 to 50-52 kiting, 32 to 62-70 in god mode.
  She fights Act I with Ice Bolt and one or two Ice Blasts at levels 1-3 (85 a second). A Meteor Sorceress has Fire
  Bolt's four bolts at level 7 (about 350 a second, spread over the pack), then Fire Ball at 12. Over a run the build
  is still the Sorceress's slowest in god mode (128 against Meteor's 290 and Lightning's 369). Blizzard itself is now
  42-56% of its damage.
- **Whirlwind.** Its own share doubled (12-20% to 27-38%), and in god mode it out-damages Frenzy (38% to 35%). The
  build's kill rate moved within the noise (160-178 god, 173-182 kite). Whirlwind arrives at 30-45 and reaches level
  1-7 by the end. Frenzy and Berserk carry the 30 levels before it, as in D2.
- **Hammerdin.** With no Sacrifice, its kiting kill rate went from 332 to 387-418, and it no longer pays 0.4-0.6 lives
  a minute in Acts I-III.
- **Noise.** The other builds' code didn't change, and their medians moved by up to half: the Smiter's kiting went from
  193 to 76 (two Act I deaths to Andariel), the smart Paladin's from 416 to 203. Read single cells with care.

### Cross-class smart check

`node tools/harness/matrix.ts --builds smart --modes kite,god --runs 3 --workers 2 --port-from 17800` on the final
code (`55eb6fe`): 42 runs, 0 errored, 15 minutes. Kills a minute, medians of 3 runs, and the ratio to the median class:

| | Kite | God |
|---|---|---|
| Amazon | 289 (1.00×) | 361 (1.18×) |
| Assassin | 366 (1.27×) | 340 (1.11×) |
| Barbarian | 186 (0.64×) | 195 (0.64×) |
| Druid | 334 (1.16×) | 403 (1.32×) |
| Necromancer | 229 (0.79×) | 172 (0.56×) |
| Paladin | 129 (0.45×) | 217 (0.71×) |
| Sorceress | 323 (1.12×) | 305 (1.00×) |

- The Barbarian in god mode is at 0.64× (0.46× in HOR-206's check). The smart Barbarian seldom holds Whirlwind, so
  this is his cards (Lacerator or not) more than anything here.
- The smart Paladin's kiting 129 is two Act II deaths, at levels 33 and 43, to a unique Salamander and Preserved
  Dead. The Paladin code didn't change. Two smart Barbarians died in Act II too, to a Salamander and an unholy bolt. In
  god mode he's at 0.71×. The report fails the Paladin and the Sorceress for never passing Act IV kiting. That's the
  Act IV wall (issue 1 of the 2026-10-14 report). The Sorceress's smart kiting runs all died in Act IV before this
  branch too.
- Other flags are lives a minute: the Paladin in Acts I-IV (Sacrifice's price is not counted there, so this is
  the monsters), and the Barbarian in Act II.

### balance:quick

`npm run balance:quick -- --port-from 17800`, on the final code: 21 runs, 0 errored, **check passed**. Kills a
minute: Amazon 316, Assassin 390, Barbarian 149, Druid 325, Necromancer 218, Paladin 412, Sorceress 222. Warnings
only:
- the Barbarian's Act II, at 0.43× the median class;
- the Barbarian's and the Paladin's Act II lives a minute.

The smart Barbarian is the class nearest the band's edge again. His first 12 minutes are Double Swing, Bash and the
throws, which this branch doesn't touch.

## Sacrifice options

The user is unsure how Sacrifice should work, so its design and price weren't changed. Here are four ways to go,
measured. The Zealot and smart Paladin builds (the ones that take it) were run 3 times each, kiting and in god mode, so
6 runs a cell, pooled over Acts I-III. Option A is this branch. B-D are the same code with only Sacrifice's price
changed (not committed).

| Option | Mode | Sacrifice's share of all taken | Its lives a minute (monsters') | Deaths in I-III (of 6) | Run kills/min |
|---|---|---|---|---|---|
| A. 2% of maximum life a blow, held below 40% life (now) | kite | 54% | 0.41 (0.34) | 3 | 233 |
| | god | 51% | 0.51 (0.49) | – | 266 |
| B. D2's: 8% of the damage the blow deals (skills.txt Sacrifice calc2, Param3) | kite | 60% | 0.53 (0.37) | 4 | 316 |
| | god | 62% | 0.70 (0.43) | – | 294 |
| C. 1% of maximum life a blow | kite | 38% | 0.25 (0.42) | 3 | 326 |
| | god | 45% | 0.33 (0.39) | – | 289 |
| D. 2%, held below 60% life | kite | 52% | 0.44 (0.42) | 2 | 238 |
| | god | 52% | 0.63 (0.58) | – | 140 |

What they show:

- **Sacrifice returns almost nothing.** In every option it deals 1-2% of these builds' damage, but costs about as
  much life as all the monsters together. Hammers, Fist of the Heavens, Holy Bolt, Zeal and Charge do the killing.
  The price matters less than what it buys.
- **B, D2's own price, costs more, not less.** In Act I it costs about what A does. It then grows with his damage, to
  1.2-2 lives a minute in the Zealot's Acts III-IV kiting. D2 players pay it with life leech, which a gearless run
  doesn't have. Over a run it took 2.5 times A's life in god mode (43k against 18k for the smart Paladin).
- **C halves the price** and loses nothing measurable.
- **D doesn't lower the price a minute.** He swings it less often, but sits at higher life longer. In god mode the
  builds killed less.
- **None of them moves the deaths.** Deaths in Acts I-III are 2-4 of 6 in every option, at act bosses and in the
  Act I-II swarms, which is within the noise of 6 runs.

Other ways the user may want it, not measured:

- **E. Synergy only.** In D2 1.14, Sacrifice gives Zeal +12% damage a level, and many Zealots put points in it for
  that and never swing it. Here every skill held is cast, so the Zealot's plan, which takes it for the synergy, pays
  the price too. Sacrifice could count for Zeal without being cast, or the Zealot plan could drop it.
- **F. D2's cadence.** D2's Sacrifice is one attack at the Paladin's normal swing speed, where here it waits 1.6 s
  (0.96 s at level 8), longer than a whole Zeal flurry (0.9 s). It would deal more, at a higher price a minute.
- **G. Keep it out of the smart pick**, as the Hammerdin's picks now are. That's a harness call. A player choosing
  each swing would hold it whenever the price outweighs the hit, which here is nearly always.

My suggestion, if one is wanted: C, or E for the Zealot. Both lower what he pays for a skill that returns 1-2% of his
damage, and neither changes how Sacrifice works.
