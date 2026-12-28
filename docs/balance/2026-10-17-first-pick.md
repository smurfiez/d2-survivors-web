# D2's Attack and the first pick (HOR-420)

2026-10-17. A run now starts as a D2 character starts a game: no skill, only D2's Attack with the class's starting
weapon (`src/game/attack.ts`), which takes no slot, and the first card at once, one first skill of each tree
(`upgrades.ts firstChoices`). This measures it against main and records what the pacing check decided along the way.

## What was decided on the way

- **Attack steps aside.** It swings only while none of her skills is at work (`skills.ts skillsAtWork`). In every run
  below it dealt 0-0.1% of Act I's damage: it covers the moments before a skill, all of them rested, or what they can't
  reach or hurt, and is out of the way otherwise. Swinging in the gaps between casts was tried (below) and dropped.
- **The one exception to the tier-1 rule** (`classes/reqLevels.ts FIRST_CARD_EXCEPTIONS`): the Paladin's Blessed
  Hammer and the Barbarian's Double Swing are their tree-1 card and open from level 1, as their starting skills were.
  With D2's tier 1 alone their blows struck one monster a recharge, about 40 kills a minute at most.
- **Sacrifice as D2's:** +180% (+15% a point) on Attack's blow, 70 at level 1 (was 28: weaker than Attack's own blow).
- **Hell:** a first pick of fire (Fire Bolt, Fire Blast, Firestorm), which the opening is immune to, is followed by a
  second first pick from her other trees; a tree with a non-fire tier-1 skill offers that one there (Magic Arrow).
- **The first card's skills load with the run's opening** (`upgrades.ts firstCardSkills`), as the starting skill did.
- **The harness:** each plan names its first skill (`Plan.first`); the smart builds take the old starting skill
  (drawing once more for it, as the Amazon's tree-1 card is Magic or Fire Arrow at random); a level-1 card is never
  banished.

## The iteration (quick checks, one run a class unless said)

Act I kills a minute:

| Step | Paladin | Barbarian |
|---|---|---|
| main 72ccaf5 (quick) | 247 | 269 |
| tier 1 only (Smite or Sacrifice; Bash) | 20 | 154 |
| + Sacrifice at D2's | 22 | 47 |
| + Attack filling the gaps between casts | 37 | 74 |
| the exception (Blessed Hammer; Double Swing), 4 runs | 134 (main 176) | 155 (main 136) |
| + the first card's skills loaded with the opening, 4 runs | 141 | 134 |
| Paladin, 8 runs: Sacrifice at D2's / as before | 166 / 180 | |

The Paladin's runs spread 79-255 a minute on either side; the 8-run pair puts Sacrifice's change inside that.

## Against main (82066fb, the same arms)

`node tools/harness/pacing-check.ts --arms fresh,gearless,fresh-hell,fresh-hell-naked,fresh-nightmare-naked`
(`--workers 3 --max-load 16 --port-from 19200 --url http://localhost:5491/`). Main: `tools/harness/reports/hor420-main-82066fb`;
the branch: `hor420-full` (round 1) and `hor420-fresh2` (round 2, fresh and gearless again after the smart Amazon's
draw for Magic Arrow). Both ignored by the repository, kept in the worktree.

| Measure | Arm | Main | Round 1 | Round 2 | Band |
|---|---|---|---|---|---|
| Kills a minute, Act I / II / III / IV / V | fresh | 226 / 302 / 368 / 372 / 359 | 198 / 307 / 480 / 457 / 421 | 192 / 285 / 390 / 393 / 397 | 200-800 |
| Level 10 at | fresh | 2:03 | 2:03 | 2:01 | 1:30-3:00 |
| Level at Andariel | fresh | 19 | 19 | 17 | 18-22 |
| Runs that die, with gear | fresh | 7 of 21 | 3 of 21 | 6 of 21 | 10-30% |
| Runs that die, without gear | gearless | 17 of 21 | 18 of 21 | 14 of 21 | 30-50% |
| Deaths in the first 3 minutes | fresh + gearless | 0 of 42 | 0 of 42 | 1 of 42 | none |
| Power over threat, Act I | fresh | 0.74 | 0.73 | 0.65 | 0.8-2.0 |
| Fresh Hell: runs that die | fresh-hell | 0 of 14 | 0 of 14 | | 10-30% |
| Fresh Hell: level at 3:00 / 6:00 / 12:00 | fresh-hell | 27 / 33 / 40 | 23 / 32 / 40 | | reported |
| Fresh Hell, naked: runs that die | fresh-hell-naked | 12 of 14 | 11 of 14 | | 10-30% |
| Fresh Nightmare, naked: runs that die | fresh-nightmare-naked | 5 of 14 | 2 of 14 | | 10-30% |

Main's Act I has read 189 (HOR-452's 21 runs) to 226 on the same code: the branch's 192-198 is within it. The early
death is the Sorceress's in the Stony Field at 3:00-4:00, which main's fresh arm has twice (HOR-452's window).

**By class, fresh** (3 runs each; level 2 / 3 / 4 / 5, then Act I kills a minute):

| Class | Main | Round 2 |
|---|---|---|
| Amazon | 0:09 / 0:16 / 0:31 / 0:46, 226 | 0:09 / 0:17 / 0:24 / 0:44, 135 |
| Assassin | 0:09 / 0:12 / 0:25 / 0:36, 326 | 0:11 / 0:18 / 0:31 / 0:43, 238 |
| Barbarian | 0:08 / 0:13 / 0:21 / 0:40, 124 | 0:08 / 0:15 / 0:27 / 0:39, 138 |
| Druid | 0:07 / 0:14 / 0:23 / 0:38, 286 | 0:07 / 0:16 / 0:28 / 0:43, 196 |
| Necromancer | 0:37 / 0:48 / 0:58 / 1:09, 138 | 0:18 / 0:33 / 0:42 / 1:06, 144 |
| Paladin | 0:14 / 0:23 / 0:36 / 1:06, 163 | 0:12 / 0:25 / 0:37 / 0:55, 77 |
| Sorceress | 0:11 / 0:18 / 0:34 / 0:49, 237 | 0:12 / 0:19 / 0:36 / 0:49, 233 |

Levels 2-5 hold for every class. A class's Act I over 3 runs moves by half either way between rounds on the same code
(the Paladin 119 in round 1, 77 in round 2, 166 over 8 runs; the Amazon 176, 135); the arm's total is the measure.

## Not changed

- The fresh-hell-naked arm stays as deadly as main's (11 and 12 of 14): HOR-483's.
- Stalls: none in Act I on either side past the 3:00-4:00 deaths above.
