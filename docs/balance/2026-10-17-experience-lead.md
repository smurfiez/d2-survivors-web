# D2's experience penalty with no lead (HOR-450)

2026-10-17. Phase 1 of the pace overhaul (HOR-446), the review's decision 9
([../design/2026-10-17-pacing-review.md](../design/2026-10-17-pacing-review.md)): she levels where D2's character
would.

## The rule

D2 cuts a kill's experience by how far the character stands above the monster (Game.exe 1.14's table, in 256ths; the
Arreat Summit's percentages):

| Levels above the monster | up to 5 | 6 | 7 | 8 | 9 | 10+ |
|---|---|---|---|---|---|---|
| Share kept | 256 (100%) | 207 (81%) | 159 (62%) | 110 (43%) | 61 (24%) | 13 (5%) |

A champion counts 2 levels above its monster, a unique and its minions 3, an act boss at its own level (12, 22, 26,
40, 60). From level 70 experience.txt's ExpRatio cuts every gain as well. All of it was already in
`src/game/experience.ts`.

This game read the hero's level 18 below her own (`LEVEL_LEAD = 18`), so the penalty started 24 levels over her
monsters, which is where she stood. HOR-450 takes the lead from 18 to 0 in steps (12, 6, 0), measured with the pacing
check (HOR-447) at each, and then removes the constant: `killExperience` is D2's, her level against the monster's.

- **Left as they are:** fresh Nightmare and Hell's `experienceLevel` (Normal's area level by the run's clock; phase 4
  replaces those starts). They lose the lead too, so a fresh Nightmare or Hell hero is cut sooner than before; no arm of
  the check plays them.
- **The Druid's summons** stood at the hero's level less the lead (D2: the summoner's character level, never below the
  monsters'). They now stand at his level, as in D2.

## The steps

Each step is the quick check (`node tools/harness/pacing-check.ts --quick --workers 3 --max-load 16 --port-from 17100
--url http://localhost:5421/`: fresh Normal, kiting, with gear, one run a class, 7 runs), beside main's baseline (21
runs, [2026-10-17-pacing-baseline.md](2026-10-17-pacing-baseline.md)) and, for 0, the full check (21 fresh runs). The
quick check at 18 is main again, for the quick check's own noise: it read Andariel 27 and Act I's P/T 0.80 where the
baseline has 29 and 1.00.

| Lead | Main (18), baseline | 18, quick | 12, quick | 6, quick | 0, quick | **0, full** | Target |
|---|---|---|---|---|---|---|---|
| Level at Andariel, as she arrives | 29 | 27 | 28 | 25 | 21 | **19** | 18-22 |
| Level at Baal, as he arrives | 67 | 67 | 65 | 64 | 59 | **60** | 45-52 |
| Her level over her monsters, I / II / III / IV / V | +13 / +23 / +26 / +28 / +24 | +12 / +24 / +25 / +28 / +24 | +14 / +20 / +21 / +24 / +21 | +13 / +16 / +16 / +21 / +18 | +9 / +11 / +11 / +18 / +14 | **+9 / +11 / +11 / +18 / +14** | at most +8 |
| Level 10 at | 1:45 | 1:28 | 1:25 | 1:48 | 1:54 | **1:52** | 1:30-3:00 |
| Act I stalls over 120 s | 1 of 21 (an Assassin, 177 s) | 0 of 7 | 1 of 7 (a Sorceress, 134 s) | 2 of 7 (an Assassin 158 s, a Paladin 201 s) | 0 of 7 | **0 of 21** | no more than main |
| Runs that die, with gear | 1 of 21 | 1 of 7 | 0 of 7 | 1 of 7 | 0 of 7 | **3 of 21** | 10%-30% |
| Power over threat, I / II / III / IV / V | 1.00 / 1.08 / 1.75 / 2.82 / 4.98 | 0.80 / 1.02 / 1.90 / 2.02 / 4.09 | 0.98 / 0.95 / 1.41 / 1.76 / 4.02 | 1.00 / 1.07 / 1.83 / 2.07 / 3.46 | 0.86 / 0.82 / 1.17 / 1.53 / 3.54 | **0.82 / 0.79 / 1.38 / 1.93 / 3.48** | 0.8-2.0 |
| The build full | 25:19 (17 of 21) | 27:36 (6 of 7) | 28:57 (6 of 7) | 28:33 (4 of 7) | 32:32 (4 of 7) | **never (7 of 21)** | 26:00-33:00 |

- **An Act I stall** is the longest time between two levels inside Act I, from 0:00 to Act I's end (as
  [2026-10-16-build-length.md](2026-10-16-build-length.md) counts it), from each run's picks. The gearless arm: main 0
  of 21, the full check at 0 1 of 21 (a Paladin, 135 s).
- **12 barely bites.** The penalty starts 17 levels over her monsters, and Act I's hero stands 12-17 over them, so
  Andariel is still 28.
- **6's Act I stalls** are builds that stopped killing, not the penalty: the Paladin sat at level 12 from 4:00 to 7:00
  with 6 kills a minute, 2-7 levels over her monsters and inside that lead's 11 free ones. It died to Duriel at 14:36.
- **0** brings Andariel into her band and keeps level 10 and the stalls as they were.

## The full check at 0

`node tools/harness/pacing-check.ts --workers 3 --max-load 16 --port-from 17100 --url http://localhost:5421/ --out
tools/harness/reports/hor450-lead0`: 126 runs in 70.8 minutes (the machine was loaded), none errored. The runs are in
that folder (not committed: the reports folder is ignored but for the baseline).

| Measure | Arm | Runs | No lead | Main | Target | Verdict |
|---|---|---|---|---|---|---|
| Level at Andariel, as she arrives | fresh | 21 | 19 | 29 (FAIL) | 18-22 | PASS |
| Level at Baal, as he arrives | fresh | 21 | 60 | 67 (FAIL) | 45-52 | FAIL |
| Her level minus her monsters', each act's median minute | fresh | 21 | **I +9**, **II +11**, **III +11**, **IV +18**, **V +14** | I +13, II +23, III +26, IV +28, V +24 (FAIL) | at most +8 | FAIL |
| Level 10 at | fresh | 21 | 1:52 | 1:45 (PASS) | 1:30-3:00 | PASS |
| The build full (median; killing Baal without it counts as later) | fresh | 21 | never (7 of 21 filled) | 25:19 (17 of 21 filled) (WARN) | 26:00-33:00 | FAIL |
| The first evolution (a run without one counts as later) | fresh | 21 | 5:59 | 4:35 (FAIL) | from 10:00 | FAIL |
| The last evolution's act | fresh | 21 | Act III | Act II (FAIL) | Act IV or later | FAIL |
| Power over threat, by act | fresh | 21 | I 0.82, **II 0.79**, III 1.38, IV 1.93, **V 3.48** | I 1.00, II 1.08, III 1.75, IV 2.82, V 4.98 (FAIL) | 0.8-2.0 | FAIL |
| Power over threat without gear, by act | gearless | 21 | I 0.71, **II 0.53**, **III 0.62**, IV 0.71, **V 1.62** | I 0.84, II 0.74, III 1.00, IV 1.19, V 2.68 (FAIL) | 0.7-1.6 | FAIL |
| Lives lost a minute, Acts II-V | fresh | 21 | **II 0.08**, **III 0.10**, IV 0.28, **V 0.14** | II 0.05, III 0.07, IV 0.12, V 0.08 (FAIL) | 0.15-0.40 | FAIL |
| Runs that die, with gear | fresh | 21 | 14% (3 of 21) | 5% (1 of 21) (WARN) | 10%-30% | PASS |
| Runs that die, without gear | gearless | 21 | 48% (10 of 21) | 48% (10 of 21) (PASS) | 30%-50% | PASS |
| Deaths in the first 3 minutes, with gear and without (when played) | fresh | 21 | 0 (of 42 runs) | 1 (of 42 runs) (FAIL) | none | PASS |
| Standing still from Act I's start: seconds to her death (median) | afk-1 | 14 | 17 s (0 of 14 past 60 s) | 19 s (0 of 14 past 60 s) (FAIL) | at least 60 s | FAIL |
| Standing still from Normal's Acts II and V: dead within 3:00 | afk-2, afk-5 | 14 | II 100% (14 of 14, median 0:29), **V 57% (8 of 14, median 2:26, 4 stood to the end)** | II 100% (14 of 14, median 0:47), V 57% (8 of 14, median 2:35, 4 stood to the end) (FAIL) | all | FAIL |
| Standing still from a continued Hell's Act I: dead within 1:30 | afk-hell | 14 | 0% (0 of 14, median 4:19, 2 stood to the end) | 0% (0 of 14, median 4:23, 3 stood to the end) (FAIL) | all | FAIL |
| Melee's share of the damage she takes, by act | fresh | 21 | **I 11%**, II 47%, **III 9%**, **IV 3%**, **V 9%** | I 9%, II 22%, III 6%, IV 1%, V 10% (FAIL) | 25%-50% | FAIL |
| The field's hit, Act I to Act V | fresh | 21 | ×1.7 (11 → 19) | ×1.7 (11 → 19) (FAIL) | ×3 or more | FAIL |
| Kills a minute, by act | fresh | 21 | I 209, II 331, III 495, IV 479, V 437 | I 306, II 408, III 527, IV 487, V 407 (PASS) | 200-800 | PASS |
| Act boss fight, seconds, by act | fresh | 21 | I 68 s, **II 25 s**, **III 18 s**, **IV 14 s**, **V 19 s** | I 36 s, II 16 s, III 15 s, IV 10 s, V 18 s (FAIL) | 30-90 s | FAIL |
| Continued Nightmare: power over threat, by act | continued | 14 | I 1.39, II 1.10, III 1.26, IV 1.54, V 1.48 | I 1.80, II 1.31, III 1.99, IV 1.96, V 2.24 (FAIL) | 0.8-1.8 | PASS |
| Continued Hell: power over threat, by act | continued | 14 | I 1.01, **II 0.71**, III 0.96, **IV 0.78**, V 1.12 | I 1.75, II 1.47, III 1.70, IV 1.24, V 1.31 (PASS) | 0.8-1.8 | WARN |
| Continued: each difficulty's first act its hardest (its P/T less the lowest of Acts II-V) | continued | 14 | **Nightmare +0.29 (I 1.39, II 1.10)**, **Hell +0.31 (I 1.01, II 0.71)** | Nightmare +0.48 (I 1.80, II 1.31), Hell +0.50 (I 1.75, IV 1.24) (FAIL) | at most 0: Act I the lowest | FAIL |
| The returning player's power over threat against a fresh hero's, by act | replay, fresh | 14 | **I +438%**, **II +333%**, **III +234%**, **IV +158%**, **V +130%** | I +593%, II +362%, III +292%, IV +120%, V +74% (FAIL) | within 25% | FAIL |

7 PASS, 1 WARN, 16 FAIL (main: 4 PASS, 2 WARN, 18 FAIL). A value in bold is an act outside its target.

### Her level, minute by minute

The fresh arm's median level and the field's median monstats Level:

| Minute | 4 | 7 | 8 | 13 | 19 | 20 | 21 | 25 | 31 |
|---|---|---|---|---|---|---|---|---|---|
| Main | 20 (field 5) | 33 (14) | 36 (14) | 44 (21) | 50 (25) | 52 (25) | 54 (26) | 56 (27) | 66 (37) |
| No lead | 14 (5) | 20 (10) | 26 (14) | 30 (19) | 35 (24) | 37 (25) | 44 (25) | 46 (27) | 52 (40) |

## Where it falls short, and why

The lead is gone, and no step softer than D2's penalty is left to take. What's left over is D2's own rule meeting this
game's curve, so it is for the later phases, not for this ticket:

- **Baal at 60, not 45-52.** She is 52 (the band's top) through Act V's last minute, and then gains 6-9 levels in the
  minute before Baal on the Throne's waves: Lister's Minions of Destruction are monstats level 55 (experience 2,054) and
  Lister 3 above them, so a hero of 52 takes all of it, as in D2. A level here costs far less than D2's
  (`xpForLevel`, the 30-minute curve), so the same kills buy more levels. The Necromancer, who kills least, comes to
  Baal at 52.
- **Act IV's +18.** She comes out of Act III at 36-37, where Act III's level 24-25 monsters are 12 below her and give
  5%. Act IV's are 24-32 (Venom Lords, Storm Casters and Oblivion Knights 30, Urdars 32), with D2's monstats experience
  about twice Act III's (Venom Lord 1,001, Urdar 1,072, against a Blood Lord's 531), and the elites 2-3 higher: she
  keeps 62-100% of them. She gains 7 levels in Act IV's first 90 s (37 → 44), then holds there. The measure takes the
  field's median level (25-28), not that of what pays her.
- **Acts I-III's +9 to +11** sit where D2's table settles a hero who out-kills her area: she keeps the 5% past 10
  levels and 24-43% at 8-9, and this game's levels are cheap enough that 5% of a 400-kill minute still buys some.
- **Nothing goes flat on Normal.** Act III is the slowest (32 → 37 over six minutes), still a level a minute or so.
- **The continued Nightmare's Acts I-II are nearly flat: 61 → 63 in 12 minutes** (main: 68 → 74). She comes in at 61,
  about 20 levels above Nightmare's opening areas (36 and up), so nearly every kill is cut to 5%, as D2 would cut it; from
  Nightmare's Act III the areas catch up and she climbs again (63 → 76 by Nightmare's end, 89 at Hell's; main 85 and 91).
  The cause is the Normal surplus above: a D2 character would come in near 40. It's left as is (the ticket: the field's
  growth in phase 2 keeps experience coming, not a softer penalty).

## The other rows

- **Power over threat** falls in every Normal act: Acts I-II at the band's floor (0.82, 0.79), Act V 4.98 → 3.48.
  Without gear Acts II-III drop under the band (0.53, 0.62). Phase 2 tunes the threat round these levels.
- **Deaths.** With gear, 3 of 21 die (main 1): two in Act IV (a Necromancer and a Paladin at 24-26 minutes) and an
  Assassin in Act I at 4:00. Without gear 10 of 21, as main: 7 in Act IV (main 6), 1 in Act III (main 3), 1 in Act II and 1 in Act I at 4:00
  (main's in Act I was at 2:29). Lives lost a minute rise in
  every act (Act IV 0.12 → 0.28, inside the band). The continued arm loses 3 of 14 (main 0).
- **The build** no longer fills in the median run (7 of 21 do, main 17): fewer levels are fewer cards (58 picks to
  main's 65) and the slots still fill (6 and 6) but don't all reach their maximum. The first evolution comes later
  (5:59) and the last in Act III.
- **The returning player** is less far ahead in Acts I-III (+438% in Act I, main +593%) and further in IV-V, as the
  fresh hero's own levels fall there.
- **Unchanged within noise:** standing still from Act I, II and V, standing in a continued Hell, the field's hit, kills a
  minute.
