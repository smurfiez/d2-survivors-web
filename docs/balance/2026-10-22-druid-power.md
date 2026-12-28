# The Druid's power against D2's rules (HOR-2253), 2026-10-22

The user, 22 Oct: "apparently druid damage is completely over the moon." Players said the same (HOR-2227, HOR-1856's
"Druid 40k hp playable"), the Terror audit's climb had the Druid clear 47 and 25 tiers where most classes stop by 5-9
(docs/audits/2026-10-21-terror.md), and HOR-2155 found a level-92 Druid with 7,300-8,000 life, 4-7 times the others'.

Measured on live (20261022.2, `2824d9c7`) against the branch (`claude/hor-2253-druid-power`), the same day:
`npm run balance:ladder` (all five stages), each archetype's life in the ladder's arena (its hero at the stage's level,
slots, points and gear, the peak of her maximum life over a horde fight; a scratch test, not kept), the pacing arms in
Node (`fresh,afk-1,afk-hell`, 2 runs a class) and the Druid's Terror climb in Node.

## What was over

**Damage.** On the ladder only the wereform builds stood out. The Fury Werewolf's boss damage was 7.5-20.8 times the
stage's median (Terror 1: 4.50M a second, the best of the twenty builds, 1.38 times the top three's); his kills were in
the band (1.06×). A Werebear (Maul and Shock Wave, measured beside the ladder, not one of its archetypes) was worse: at
Terror 1 41 kills a second, the most of any build, and 5.38M a second on the boss, 13.6 times the median. The Wind and
Fire Druids sat at 0.65-1.6× the median, as they still do.

**Life.** Every Druid with a spirit or a form had several times every other class's life (the arena's peak, Terror 1):

| Build | Life |
|---|--:|
| Sorceress, Amazon, Assassin, Necromancer, Paladin | 1,280-1,976 |
| Barbarian (Battle Orders, Increased Stamina) | 6,816-7,612 |
| Druid, Wind, Fire or Summoner (Heart of Wolverine or Spirit of Barbs) | 9,099 |
| Druid, Fury or Werebear (a form, Lycanthropy, Heart of Wolverine) | 13,059 |

His own life (D2's base: his class's, his levels' and his Vitality's) is 921 there, the others' alike; skills lent him
12.7 times it more.

## The causes

Three are bugs against D2 1.14, and against the game's own rules. Fixed.

1. **Heart of Wolverine's damage multiplied his blows.** skills.txt Wolverine Aura's damagepercent is Enhanced
   Damage: D2 adds it with Strength's, the masteries' and gear's into one pool, then multiplies the weapon's damage
   once (SUnitDmg.cpp; HOR-748 made the game do so, and Might and Fanaticism go into the pool here). Here it multiplied
   his Attack Damage on top of the pool. At Terror's +12 skills its boon was +685%, so a Fury or Maul blow took 7.85
   times what the pool gave it. It now joins the pool (`Player.blowDamage`, `combat.ts` `physicalPool`): weapon blows
   only, never spells, as before.
2. **Gear's +skills raised his pelts.** Ravenlore and Spirit Keeper stand for D2's Druid pelts (HOR-153), D2 items as
   the shared passives are, and no +skills reach those. But they sit on his Summoning tree for its slots, and the tree
   let gear's +all and +tree skills in: a Spirit Keeper at 5 + 12 made his spirit's life and damage 3.04 times (not 1.6),
   a Ravenlore his beasts' 3.55 times (not 1.75). `PassiveDef.item` keeps the slots and lets no +skills in.
3. **The Vitality passive's life took shares.** Its +20 a level is a D2 item's +Life (maxhp), which no skill's +% maximum
   life takes a share of (itemstatcost.txt op 11: the base life alone). Here it was counted as her own life, so every
   form, spirit and Battle Orders took its share of it: 12 times its 100 on a Terror Druid. It counts with gear's now
   (`Player.gearLife`).

What stays, D2's or the game's own and strong here, for the user (below):

4. **Each spirit keeps the one before's boon** (ours: `classes/druid.ts`, "D2's druid has one at a time"). Heart of
   Wolverine and Spirit of Barbs lend a maxed Oak Sage's life, grown with +skills, as the evolution's `keeps` carries a
   base's effect. HOR-2155's Druid had no form: this was his life.
5. **Gear's +skills count 2.5 of D2's points on a skill and 4 on a passive** (`d2Level`, every class's: a level here is
   2.5 of D2's). D2 gives one a point. At +12, Lycanthropy is D2's at 68 (+355%), not 32 (+175%), and Oak Sage at 50
   (+275%), not 32 (+185%).
6. **Spirit Keeper's ×1.6** on the boons (ours, a pelt as a passive).

Checked and D2's: the forms' life (+25%, +75%) and Lycanthropy's (+20%, +5% a level) are skills.txt's and add to one
another and to Oak Sage's, each of the base life alone (`life.ts` `lendLife`), as D2's op 11 does; none of them takes a
share of gear's life or of the others'. LIFE_SCALE doubles the base and gear's alike. Fury's and the Werebear's blows
are D2's at 20 points. Windhammer's Twister from a Werebear's blows (HOR-2107) is D2's: procs cast in any form.

## After

**The ladder**, every stage: every other class's kills and boss damage are unchanged to the digit.

| Druid build | Stage | Kills/s | ×median | Boss dmg/s | ×median | ×top |
|---|---|--:|--:|--:|--:|--:|
| Fury Werewolf | Normal V | 23.9 → 23.9 | 0.56 → 0.56 | 743k → 397k | 7.53 → 4.02 | 1.31 → 0.74 |
| Fury Werewolf | Nightmare | 24.1 → 23.1 | 0.86 → 0.82 | 3.99M → 1.07M | 20.75 → 5.57 | 3.06 → 1.00 |
| Fury Werewolf | Hell | 23.7 → 17.9 | 1.14 → 0.90 | 2.89M → 727k | 8.25 → 2.07 | 1.20 → 0.39 |
| Fury Werewolf | Terror 1 | 23.7 → 19.6 | 1.06 → 0.90 | 4.50M → 960k | 11.40 → 2.43 | 1.38 → 0.43 |
| Fury Werewolf | Terror 4 | 24.1 → 19.1 | 1.08 → 0.86 | 4.53M → 965k | 10.90 → 2.32 | 1.38 → 0.43 |
| Werebear (beside it) | Nightmare | 35.3 → 34.1 | | 4.35M → 1.10M | | |
| Werebear (beside it) | Terror 1 | 41.1 → 34.2 | 1.84 → 1.58 | 5.38M → 1.07M | 13.6 → 2.7 | |
| Wind, Fire | every stage | unchanged | | unchanged | | |

The Fury Werewolf's boss damage now sits with the other melee builds' (Frenzy 3.2×, Whirlwind 2.1×, Smiter 5.7× at
Terror 1), his kills at 0.86-0.90× the median and 0.50-0.51× the top three's. The ladder's guard cut (Terror 1, 8 s)
reads 0.48× the top three's, and `fury:top` joins its OPEN list beside the Wind and Fire Druids': under half the best,
the next to come up by the user's rule, never by putting a bug's multiplier back. The Summoner (beside the ladder) was
already the weakest build measured and is weaker: 4.4 → 3.0 kills a second at Terror 1, its beasts without the +skills
on Ravenlore.

**Life**, the arena's peak:

| Build | Normal V | Nightmare | Hell | Terror 1 |
|---|--:|--:|--:|--:|
| Sorceress | 519 | 770 | 1,232 | 1,280 |
| Paladin (Hammerdin) | 672 | 1,168 | 1,864 | 1,934 |
| Barbarian (Whirlwind) | 2,690 → 2,613 | 3,833 → 3,750 | 7,015 → 6,922 | 7,612 → 7,508 |
| Druid, Fury or Werebear | 4,267 → 3,657 | 9,477 → 6,308 | 11,037 → 7,580 | 13,059 → 8,542 |
| Druid, Summoner | 4,467 → 2,525 | 6,384 → 3,605 | 7,570 → 4,503 | 9,099 → 5,011 |
| Druid, Wind or Fire | 601 | 833 | 7,570 → 4,503 | 9,099 → 5,011 |

(The Wind and Fire Druids hold Heart of Wolverine from Hell's ten slots.)

**Pacing** (`npm run balance:pacing -- --arms fresh,afk-1,afk-hell --runs 2 --workers 3`, base and branch in fresh
folders, both played in Node from copies of the two commits at 11:00, 26 minutes each):

| Measure | Base | Branch |
|---|--:|--:|
| Fresh: runs that die | 5 of 14 | 5 of 14 |
| Fresh: power over threat, Acts I-V | 0.88, 0.90, 1.37, 1.67, 2.21 | 0.91, 0.88, 1.11, 1.24, 1.82 |
| AFK from Normal's Act I: seconds to her death (median) | 67 s | 69 s |
| AFK from a continued Hell's Act I: dead within 1:30 | 6 of 7 (median 0:31) | 4 of 5 (median 0:18) |
| The Druid AFK from Hell's Act I, seconds he stood (life) | 185 s (5,891), 54 s (4,466) | 15 s (2,491), 18 s (2,748) |
| The Druid AFK from Normal's Act I | 72 s, 95 s | 102 s, 64 s |

The AFK arms are no easier: the Druid who outlived the Hell gate on live (185 s) now falls in 15-18 s, and the arms'
other runs move as two runs a class do (the arms' heroes differ by run between the two plays: Vitality's life moved
every class's first minutes a little, and the runs diverge from there). Fresh Normal's P/T is two runs a class too;
its Act V fell (2.21 to 1.82), which is in the harder direction.

**The Terror climb**, the Druid alone in Node (the `terror-climb` arm's arguments, `matrix.ts --classes druid --runs
12 --checkpoints <19 Oct's 1387359d>`: the god-mode heroes the audit review measured, HOR-2155's build with Spirit of
Barbs and no form, rebuilt by each commit's code; 12 runs a side, 15 minutes each):

| | Tiers reached, sorted | Median | Mean | His life (median of runs) |
|---|---|--:|--:|--:|
| Base | 4, 5, 6, 6, 7, 12, 14, 17, 17, 18, 19, 38 | 13 | 13.6 | 7,500 |
| Branch | 1, 1, 4, 7, 9, 9, 12, 12, 14, 20, 21, 27 | 10.5 | 11.4 | 5,100 |

Lower, and within the climb's noise (a Terror death is a burst: one run of each side spans 1-38). This hero's life is
cause 4's; the other classes stop by tier 5-9 in the audit.

## For the user

The Druid's damage is in line now. His life is a third to a half lower but still 3-7 times the casters' and level with
the Barbarian's, from causes 4 and 5, which are design calls rather than bugs:

- **A. One spirit at a time, as D2's.** Heart of Wolverine and Spirit of Barbs lend no life; Oak Sage's stays Oak
  Sage's, so evolving it trades life for damage, D2's own choice. Terror 1: Wind, Fire and Summoner 5,011 → 1,399;
  Fury and Werebear 8,542 → 4,929. Cuts against the evolutions' "keeps what it replaced" rule.
- **B. The life shares take gear's +skills at D2's one point each** (Lycanthropy past its 5, Oak Sage past its 8).
  Terror 1: Fury and Werebear 8,542 → 5,882; Wind, Fire, Summoner 5,011 → 3,829. The Druid's alone, where every other
  skill of every class takes 2.5 points a +skill.
- **A and B:** Fury and Werebear 3,452, Wind and Fire 1,399: the 3,000-4,000 HOR-2155 put a D2 Druid with Oak Sage and
  Werebear at.
