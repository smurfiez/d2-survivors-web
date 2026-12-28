# The build's length: fewer chest level-ups from Act III (HOR-416)

2026-10-16. A player had every skill and passive maxed by the middle of Act III on Normal. HOR-394 tried slower
experience curves. They starved the gearless Amazon, stalled Act I and made Act IV deadlier. The experience curve
(src/game/experience.ts) stays as it is, so the build has to get longer through what the cards and chests give.

**Verdict.** A champion pack's or a unique's chest now holds a level-up in Acts I and II as before, one in four times
in Act III, and never in Acts IV and V (`FIELD_CHEST_LEVEL_UPS`, src/game/upgrades.ts). A field chest without a
level-up holds what a full build's chest already held: attribute points, or +1 to a tree. It still evolves a ready
skill and still holds gold. Act bosses' chests are unchanged (1, 3 or 5 level-ups). On fresh Normal the build now
fills at **25:44** (median of the runs that filled it) instead of **18:45**. Over all runs, counting a build that never
filled as later than any, the median is **29:18** instead of **19:00**. Main fills in Act III; the change fills in
Acts IV-V. Act I, Andariel and Act IV hold. Evolutions still come in Acts I-II, which the change doesn't reach (see
"Not met").

## Runs

Every run is fresh Normal, smart builds, kiting, with `--equip`, `--minutes 45`, on this VM with 4 workers:
`node tools/harness/matrix.ts --builds smart --modes kite --runs N --minutes 45 --equip --workers 4`. The main
baseline ran on 80e4987, which is origin/main (94ceff4) plus the harness additions below and no game change.

| Arm | Change | Runs | Real minutes |
|---|---|---|---|
| main | none | 21 (3 a class) | 11.1 |
| main, returning player | none, `--replay` | 14 (2 a class) | 8.2 |
| C1 | field-chest level-ups by act 1, ½, 0, 0, 0 | 21 | 10.3 |
| C2 | 1, 1, 0, 0, 0 (no level means nothing) | 28 | 14.3 |
| (max 10) | skills to level 10, chests 1, 1, 1, 0, 0 | stopped | 1.5 |
| C5 | 1, 1, 0, 0, 0, and a full build's pick when no level | 28 | 13.3 |
| C6 | 1, 1, ½, 0, 0, with that pick | 28 | 14.1 |
| **C7 (shipped)** | **1, 1, ¼, 0, 0, with that pick** | 28 | 14.3 |
| C7, returning player | `--replay` | 14 | 8.0 |
| balance:quick | C7 and main | 21 + 21 | 4.2 + 4.1 |

That is 182 full runs and 42 quick runs, plus the max-10 arm, stopped before any of its runs finished. It took about
104 real minutes of harness time in all, inside the 2-hour cap.

**Harness additions** (tools/harness, 80e4987):

- Each run's record has `chests`: every chest opened, with its world time, level, act, whether an act boss dropped it,
  and its toast's lines. The lines show an evolution, the levels it gave and the gold.
- `--replay [modest]` plays Normal as a returning player does (dev-only `?replay`, carryOver.ts `replayNormal`). She
  wears the gear and has the Charsi ranks of a class that has finished Normal (CARRY's Nightmare kit: a rare in every
  slot from Normal's last minutes, about 40,000 gold of ranks), but on Normal and with nothing unlocked.

The guard rails come from each run's record. **Build full** is `end.buildFullAt`. An **Act I stall** is the longest
time between two levels inside Act I, counting from 0:00 and to Act I's end. **Andariel** is the probe's Act I boss
time. **Act IV lives** is damage taken over average maximum life, a minute, as pacing.ts counts it.

## Where main's build came from

Main's Normal run opens 64 chests. A champion pack's last monster drops one, and so do a unique or super unique and
each act boss. Before the build fills, each one is a level-up. These are the medians over main's 18 victories:

| Act | Chests | Of them level-ups | Of them a full build's pick |
|---|---|---|---|
| I | 7.7 | 5.8 | 0 |
| II | 13.6 | 10.7 | 0.1 |
| III | 12.5 | 9.8 | 2.7 |
| IV | 8.5 | 0.8 | 7.3 |
| V | 22.3 | 0 | 22.2 |

A full build is 6 skills at 8 and 6 passives at 5, about 76 picks. The build filled at level 50 with 27 of its picks
from chests: a third of the build. Without them, level-ups alone would fill it at about level 77, which Normal never
reaches (Baal falls at 66-70).

## Why the chests (D2's reasoning)

- **D2 gives skill points for character levels and a few quests,** and never for a champion or a unique. The quests
  are Den of Evil, Radament and Izual's two, four a difficulty. A champion's or a unique's worth is what it drops.
  This game's chests were handing out a skill point per pack, more than the character's own levels did in Acts II-III.
  From Act III the build's last levels now come from the character, as D2's do. The act boss's chest stays the act's
  quest reward.
- **The opening is untouched.** Acts I and II give exactly what they did, so Act I's levels, stalls, kills and Andariel
  don't move. That is HOR-394's failure, and it doesn't come back.
- **A field chest from Act III holds what a full build's always did:** attribute points, or +1 to a tree. That is
  D2's other half of a level, and the +skills its champions and uniques drop on gear. It keeps the late power of the
  pick without filling the build. It's why Act IV holds where C1 and C2, which gave nothing in its place, didn't.
- **The other levers:**
  - *Skills to level 10* (closer to D2's 20 points) broke the evolutions. Every "an evolution never deals less than
    its base" test (HOR-387/391) failed, because a base at 10 out-deals its evolution at 1. Making it work means
    re-deriving every evolution's scale. It was stopped after 90 s of harness time and isn't in this branch.
  - *Required levels* (HOR-119) can't move the build. D2's tiers (1/6/12/18/24/30) and the cap of character level −
    required level + 1 are reached by level 37. Main's build fills at level 50 because it runs out of picks, not
    because a level holds it back.
  - *Passive levels* would need every passive's number rewritten to keep its maximum.

## Before and after: fresh Normal, by class

Each cell is the median minute the build filled, over the runs that filled it, with filled/runs in brackets.

| Class | Main (3 runs) | C7 (4 runs) |
|---|---|---|
| Amazon | 17:57 (3/3) | 26:01 (3/4) |
| Assassin | 21:17 (3/3) | 26:22 (1/4) |
| Barbarian | 18:17 (3/3) | 19:43 (3/4) |
| Druid | 19:03 (3/3) | 23:17 (4/4) |
| Necromancer | 20:30 (3/3) | 22:54 (1/4) |
| Paladin | 17:43 (3/3) | 20:36 (3/4) |
| Sorceress | 25:49 (1/3) | 31:27 (3/4) |
| **All** | **18:45 (19/21), level 50, Act III** | **25:44 (18/28), level 57, Act IV** |
| All, never-filled counted as last | 19:00 | 29:18 |

Of C7's 26 victories, 18 filled the build. They filled at 17.6-32.3 minutes, and 10 of the 18 filled after 25:00.
The other 8 reached Baal with the build not yet full, so their cards still had a skill or passive level to offer.
Main's 18 victories all filled, at 17.6-25.8 minutes. A fresh hero now spends Act IV and most of Act V still
building, where she used to bank attribute points from mid Act III.

## The guard rails

| Arm | Runs | Baal | Build full (filled) | Filled / victories | Evolutions by act | Act I stalls > 120 s (longest) | Andariel s | Act I kills/min | Act IV lives/min, median (mean ± se, n) | Act IV deaths |
|---|---|---|---|---|---|---|---|---|---|---|
| main | 21 | 18 | 18:45 | 19 / 18 | I 38, II 55, III 7, IV 0, V 0 | 0 (116) | 55 | 259 | 0.19 (0.20 ± 0.02, 19) | 1 |
| C1 | 21 | 17 | 30:48 | 5 / 17 | I 41, II 46, III 1, IV 4, V 1 | 0 (82) | 40 | 261 | 0.28 (0.33 ± 0.05, 18) | 1 |
| C2 | 28 | 21 | 25:12 | 15 / 21 | I 55, II 74, III 2, IV 7, V 3 | 1 (134) | 51 | 299 | 0.35 (0.36 ± 0.04, 27) | 5 |
| C5 | 28 | 21 | 26:39 | 13 / 21 | I 52, II 57, III 7, IV 4, V 2 | 1 (171) | 46 | 244 | 0.23 (0.24 ± 0.03, 24) | 2 |
| C6 | 28 | 26 | 23:15 | 23 / 26 | I 61, II 54, III 5, IV 4, V 0 | 1 (205) | 52 | 264 | 0.21 (0.27 ± 0.04, 26) | 0 |
| **C7** | 28 | 26 | **25:44** | 18 / 26 | I 53, II 63, III 10, IV 1, V 0 | 1 (133) | **56** | **270** | **0.22 (0.26 ± 0.03, 27)** | 1 |

- **Act IV lives:** C7's 0.22 is inside main's 0.17-0.24 (HOR-394's range) and close to this baseline's 0.19, with
  one death in Act IV as main had. The means differ by 0.06 at a standard error of about 0.03, so C7 might be a shade
  harder than main, or the same. C1 and C2, which put nothing in place of the lost level, were clearly worse: 0.28-0.35,
  and five Act IV deaths in C2. That is HOR-394's Act IV failure again, and why the shipped change gives a full
  build's pick instead.
- **Act I, Andariel, Act I kills:** C7 changes nothing before Act III, so these are main's Act I measured again.
  Andariel takes 56 s (main 55; 40-65 wanted) and Act I makes 270 kills a minute (main 259).
- **Act I stalls:** 1 of C7's 28 runs sat at one Act I level for 133 s, a Necromancer at level 17-18 before
  Andariel. Main's 21 runs had none. Act I is the same code in main, C1, C2, C5, C6 and C7, though. Over all 154
  runs with main's Act I, 4 stalled past 120 s (134, 171, 205 and 133 s), all Necromancers: 4 of 22 Necromancer runs.
  That is main's own rate, which a 3-run baseline can't show, not this change. It's filed as HOR-429.
- **Late power:** C7's hero at Act IV is ahead of main's on P/T (2.7 against 1.8; Act V 4.8 against 3.8; Diablo
  13 s against 18). Her level-ups there buy skill levels where main's bought attribute points, so Normal's end
  isn't any harder.

## A returning player (`--replay`)

A real player plays with her stash and Charsi's ranks: level 21 within three minutes of a new game.
The finished-Normal kit reproduces that pace: level 20 at 2:59 (fresh: 4:08). The change works on picks, whatever the
experience rate, so it moves her build too:

| Class (2 runs each) | Main | C7 |
|---|---|---|
| Amazon | 16:38 | 21:49 |
| Assassin | 20:58 | 26:58 |
| Barbarian | 16:14 | 21:42 |
| Druid | 21:07 | 27:56 |
| Necromancer | 17:29 | 21:30 |
| Paladin | 14:33 | 24:43 |
| Sorceress | 17:14 | 25:10 |
| **All** | **17:14 (14/14), Act III** | **25:05 (14/14), Acts IV-V** |

That is about 8 minutes later. She fills at level 50 → 57 or so, every run still kills Baal, and her Act IV lives stay
tiny (0.05 → 0.09).

## balance:quick

`node tools/harness/matrix.ts --quick --workers 4` (7 classes × smart × Normal kite, 3 runs of 12 minutes each, then
report.ts --check):

Both passed with no failures. Each flagged the Sorceress's Act I lives as a warning: 0.40 a minute (2.4× the median
class's), and main 0.38 (2.9×). C7 changes nothing in a quick run's 12 minutes (Acts I-II), so the two differ only by
noise.

| Class | Main: kills/min (Act I / II) | C7: kills/min (Act I / II) |
|---|---|---|
| Amazon (gearless) | 289 (204 / 415) | 312 (227 / 428) |
| Assassin | 351 (368 / 327) | 349 (353 / 346) |
| Barbarian | 328 (260 / 387) | 332 (215 / 463) |
| Druid | 353 (326 / 392) | 345 (297 / 398) |
| Necromancer | 203 (174 / 237) | 232 (162 / 312) |
| Paladin | 236 (234 / 263) | 400 (376 / 375) |
| Sorceress | 314 (227 / 475) | 269 (220 / 449) |

The gearless Amazon makes 227 kills a minute in Act I (main here 204; HOR-394's main 250-276). Every class is inside
the band. Each arm took about 4 real minutes for 21 runs.

## Not met, and what's next

- **Evolutions still come in Acts I-II** (C7: 53 in Act I, 63 in II, 10 in III, 1 in IV). An evolution needs the
  base at its max, the catalyst, and the evolution's D2 required level (6-30). A fresh hero is level 30 by 6:27 and
  maxes an evolving skill in a few picks (HOR-153 weights them). No chest lever reaches that. It's filed as HOR-426.
- **Build full by class:** the Barbarian (19:43) and the Paladin (20:36) still fill in Act IV's first minutes, and
  the Sorceress (31:27) late. Every class's median is later than main's. With 4 runs a class, a class's median moves
  by 2-4 minutes from run to run: C5, C6 and C7, at ¼-step apart, overlap.
- **Builds that never fill:** 8 of C7's 26 victories reached Baal with the build not yet full. If that should be fewer,
  the next step is ½ in Act III (C6: 23 of 26 filled, median 23:15, in Act IV).
- **The Sorceress dies in Act I** in about half of the fresh smart kiting runs, under every arm, main's included
  (main 2 of 3; 9 of 22 pooled). She falls to skeleton archers' arrows and a unique's lightning at 3-6 minutes. That
  isn't this change, and it's filed as HOR-430.
- **Nightmare and Hell aren't measured.** The rule goes by the act on every difficulty, so a fresh hard run and a
  continued run's acts gain the same: their Acts I-II as before, fewer level-ups from Act III. A continued run's +2/+2
  slots fill from its level-ups (HOR-375). Neither was in this budget.

**Noise.** These are 3-4 runs a class (main's 21 runs; each candidate's 28). An all-class median minute moves by about
±1.5 min between same-code samples. A class's median moves by 2-4 min. Act IV lives' standard error is 0.02-0.04.
Act I's guard rails come from 154 runs of identical Act I code.
