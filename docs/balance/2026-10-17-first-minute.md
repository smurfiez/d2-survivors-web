# A gentle first minute (HOR-452)

2026-10-17. Phase 1 of the pace overhaul (HOR-446), the review's decision 3
([../design/2026-10-17-pacing-review.md](../design/2026-10-17-pacing-review.md)): the first minute teaches movement
with walkers, and the spikes come after it.

## The change

Act I only, on every difficulty, by Act I's own density clock (`field.ts openingFloor`, `openingRangedCap`,
`openingBatch`; stage.ts's Director applies them; any other act and the Cow Level are as they were):

| | 0:00-0:30 | 0:30-1:00 | 1:00-2:00 | From 2:00 |
|---|---|---|---|---|
| The floor (monsters kept on the field) | 8 | 8 | climbs evenly from 8 to the act's own (38 → 51) | the act's own, as before |
| Batches on top of it (a monster a second) | none | none | as before | as before |
| Monsters that fight from afar (`rangedCap`) | none | at most 2 | climbs evenly from 2 to its own (30) | its own, as before |

- **Corpsefire** comes at 0:55 instead of 0:35 (act1.ts): the Den of Evil's super unique, still in the Blood Moor's
  minute, now its end.
- **The mix is D2's, as before.** levels.txt's Blood Moor is Zombies, Fallen and Quill Rats (the catalog's
  `areas`); act1.ts adds the Cold Plains' Fallen Shamans. A Quill Rat or Shaman pick that the cap holds back waits
  (`rangedFull`) and the Director picks again, so the first 30 s are Fallen and Zombies; from 0:30 one or two Quill Rats
  or Shamans come. Nothing else in the act moved: its phases, events, champions and monster stats are untouched.
- **The field in a kiting run** (the full check's fresh arm against the baseline's, medians): 8 alive at 0:30 and 41
  at 1:00 (the 30 Fallen of the 1:00 ring among them), against 30 and 66; 0 ranged at 0:30 against 7. From 2:00 the
  census is main's (49 alive, 3 ranged at 2:00; the baseline 48 and 4).

## How it got there

The ticket's own numbers (a ranged cap of 2 from the first second, the floor climbing from 8 to 25 by 1:00) were the
first try. They didn't get a standing hero past 60 s, so each part was measured alone. Each row is the standing-hero
arm (`matrix.ts --builds smart --modes kite --difficulties normal --equip --afk --runs 2 --minutes 3`, 14 runs, about
2 minutes), on main 3325ca7 (HOR-450 and 451, before HOR-448/449):

| Try | Floor, 0:00-1:00 | Ranged | Batches before 1:00 | Corpsefire | Median death | Past 60 s |
|---|---|---|---|---|---|---|
| Main | 25, +1 a second | up to 30 | yes | 0:35 | 18 s | 0 of 14 |
| The ticket's | 8 → 25 | 2 | yes | 0:35 | 40 s | 1 of 14 |
| | 8 → 25 | 2 | none | 0:35 | 35 s | 3 of 14 |
| | 8 → 25 | none until 1:00 | yes | 0:35 | 44 s | 5 of 14 |
| | 8 | 2 | yes | 0:35 | 40 s | 0 of 14 |
| | 8 → 25 (eased) | none, then 2 from 0:30 | yes | 0:35 | 49 s | 5 of 14 |
| | 8 | none until 1:00 | yes | 0:35 | 62 s | 7 of 14 |
| | 8 | none, then 2 from 0:30 | yes | 0:35 | 61 s | 7 of 14 |
| | 8, climbing from 1:00 | none, then 2 from 0:30 | yes | 1:05 | 71 s | 10 of 14 |
| | 8, climbing from 1:00 | none, then 2 from 0:30 | none | 1:05 | 71 s | 11 of 14 |
| | 8, climbing from 1:00 | none, then 2 from 0:30 | none | 0:35 | 58 s | 7 of 14 |
| **This change** | **8, climbing from 1:00** | **none, then 2 from 0:30** | **none** | **0:55** | **67 s** | **10 of 14** |

What each part does to a hero who doesn't move:

- **Two that fight from afar are enough to kill her.** A Quill Rat holds its distance behind the walkers her skills
  go for first, and its spikes (4.5 every 2 s) take a level-1 hero's 80-100 life in about 40 s by themselves. With 2
  allowed from the first second, the floor's shape made no difference (40 s either way). None for 30 s, then 2,
  keeps the Blood Moor's Quill Rats and Shamans in it: they come in its second half, when she's level 3-5.
- **A floor that reaches 25 by 1:00 kills her by 45-50 s** to Fallen and Zombies alone (44-49 s). At level 1-4 she
  kills about a monster a second, and they all walk to where she stands.
- **The batch of a monster a second** comes on top of the floor whether she kills or not: a Sorceress or an Amazon who
  kills slower than that had 13 round her by 0:20 with a floor of 8, and died at 0:18-0:26. Without it, a floor of 8
  is 8.
- **Corpsefire at 0:35** with his Zombies killed 5 of 14 at 0:50 (58 s). At 0:55 he ends the minute instead.

Without the standing hero there is no first-minute fight to speak of in a kiting run either way: no kiting run died
before 2:40 in any arm below. The kiting hero's opening is slower (79 kills in the first minute, main 146; level 5 at
1:00, main 7) and has caught up by 3:00 (level 13 against 13).

## Main moved: HOR-448 and HOR-449

Main took HOR-448 and HOR-449 (0361681) while this was measured, so the branch was rebased onto it and everything below
was measured again on 0361681, main untouched against main with this change (f6fafa8).

**Main, untouched (0361681).** The quick check (`pacing-check.ts --quick`, 7 fresh runs, in
`tools/harness/reports/hor452-main-quick`) and the same side arms as below. Main's numbers for every row of the next
table are from those, not from the committed baseline, which predates HOR-448 to 451; the full check's table further
down has the baseline's Main column, as the check prints it.

## The first-minute rows

| Row | Main 0361681 | This change | Target |
|---|---|---|---|
| Standing still from Act I's start: median death (afk-1, 14 runs) | 16 s (0 of 14 past 60 s) | **66 s (12 of 14 past 60 s)**; side run 66 s (14 of 14) | at least 60 s |
| Deaths before 3:00, fresh and gearless (42 runs) | 0 of 7 (quick); baseline 1 of 42 | **1 of 42** (a geared Sorceress at 2:59, Spike Fiends) | none |
| Deaths before 3:30, fresh and gearless | 0 of 7 (quick); baseline 1 of 42 | 3 of 42 (that Sorceress; a gearless Sorceress at 3:05 and Assassin at 3:09) | |
| Level 2 at (median) | 0:10 (21 Act I runs) | 0:11 fresh, 0:09 gearless | within 0:20 |
| Level 10 at (median) | 1:47 (quick); 1:56 (21 Act I runs) | **1:56** (fresh); 2:07 gearless | 1:30-3:00 |
| Act I stalls over 120 s (fresh) | 2 of 21 Act I runs (an Assassin from 5:08, a Sorceress from 3:10) | 2 of 21 (Paladins from 3:59 and 5:27); gearless 1 of 21 (a Necromancer from 4:04) | no more than main |
| Kills a minute in Act I (fresh) | 249 (quick); 223 (21 Act I runs) | **189** (WARN); 208 (21 Act I runs) | 200-800 |

- **The standing hero, by class** (the full check's two runs each): Amazon 62 / 67 s, Assassin 67 / 87, Barbarian 68 /
  93, Druid 62 / 81, Necromancer 60 / 63, Paladin 50 / 64, Sorceress 66 / 66. Six classes' medians are 60 s or more;
  the Paladin's is 57 s (one died at 0:50 to a Quill Rat's spikes), and his side runs were 64 and 67 s. What kills her
  past the minute is the Quill Rats' spikes (6 of 14), Corpsefire (5), Fallen (2) and a Zombie; main's died to spikes
  (7 of 14), Fallen (5) and Zombies (2).
- **Level 2** comes no later: the walkers come to her, where the Quill Rats held back.
- **The stalls** are late in Act I (3:59-5:27, at levels 11-14), at the field's own density, which this doesn't touch;
  they're the build's, as HOR-450's were.
- **Kills a minute** lose the first minute's thin field: the first minute's 79 kills against 146, and Andariel's
  fight's minute (63 s) counts in the act. Act I's 21 side runs (from the start to Andariel's portal, without the boss
  fight's thin field) read 208 against main's 223.

## HOR-430: the Sorceress in Act I

Thirty Sorceress runs a side, Act I only (`--classes sorceress --runs 30 --to-act 1 --fresh`), on 0361681:

| Sorceress, Act I | Main: died in Act I | Main: before 3:00 / 3:30 | Change: died in Act I | Change: before 3:00 / 3:30 |
|---|---|---|---|---|
| Gearless (no `--equip`) | 10 of 30 | 2 / 2 | **7 of 30** | 1 / 4 |
| Wearing what she finds (`--equip`) | 7 of 30 | 1 / 4 | **5 of 30** | 1 / 5 |

The full check's Sorceresses: 1 of 3 geared (2:59) and 2 of 3 gearless (3:05, 7:04) died in Act I.

- **Her deaths in Act I fall** a little (17 of 60 to 12 of 60), within the measure's noise.
- **They're not the first minute's.** Every one before 3:30 on both sides comes at 2:40-3:25, from the Stony Field's
  archers and Coldcrow's: Dark Rangers' arrows (`cr_arrow1`) in all of them, Spike Fiends' spikes (`spike2`), and Blood
  Raven's (`raven1`, `raven2`, from 2:25), with her at levels 11-14. That window is as dense on main as with this change
  (the census at 2:30, 2:50 and 3:10: 12, 14 and 26 ranged on the field on main, 11, 15 and 24 with this change), so it's left to HOR-430 itself, or to
  phase 2 (HOR-455's elites at D2's rate; Blood Raven and Coldcrow come regardless of the cap).

## The full check

```bash
node tools/harness/pacing-check.ts --workers 3 --max-load 16 --port-from 18000 --url http://localhost:5451/ \
  --out tools/harness/reports/hor452-full
```

126 runs on f6fafa8 (main 0361681 plus this change) in 71.2 minutes (the machine was loaded), none errored. The runs are
in that folder (not committed). Main is the committed baseline (main 3b4b4f1, before HOR-448 to 451), as the check
prints it; the rows the first minute moves are compared with main 0361681 in the table above.

| Measure | Arm | Runs | Now | Main 3b4b4f1 | Target | Verdict |
|---|---|---|---|---|---|---|
| Level at Andariel, as she arrives | fresh | 21 | 19 | 29 (FAIL) | 18-22 | PASS |
| Level at Baal, as he arrives | fresh | 21 | 59 | 67 (FAIL) | 45-52 | FAIL |
| Her level minus her monsters', each act's median minute | fresh | 21 | I +8, **II +11**, **III +11**, **IV +18**, **V +14** | I +13, II +23, III +26, IV +28, V +24 (FAIL) | at most +8 | FAIL |
| Level 10 at | fresh | 21 | 1:56 | 1:45 (PASS) | 1:30-3:00 | PASS |
| The build full (median; killing Baal without it counts as later) | fresh | 21 | never (5 of 21 filled) | 25:19 (17 of 21 filled) (WARN) | 26:00-33:00 | FAIL |
| The first evolution (a run without one counts as later) | fresh | 21 | 6:41 | 4:35 (FAIL) | from 10:00 | FAIL |
| The last evolution's act | fresh | 21 | Act III | Act II (FAIL) | Act IV or later | FAIL |
| Power over threat, by act | fresh | 21 | **I 0.73**, **II 0.67**, III 1.11, IV 1.46, **V 3.39** | I 1.00, II 1.08, III 1.75, IV 2.82, V 4.98 (FAIL) | 0.8-2.0 | FAIL |
| Power over threat without gear, by act | gearless | 21 | I 0.71, **II 0.51**, III 0.77, IV 0.87, V 1.15 | I 0.84, II 0.74, III 1.00, IV 1.19, V 2.68 (FAIL) | 0.7-1.6 | FAIL |
| Lives lost a minute, Acts II-V | fresh | 21 | **II 0.10**, **III 0.11**, IV 0.36, V 0.17 | II 0.05, III 0.07, IV 0.12, V 0.08 (FAIL) | 0.15-0.40 | FAIL |
| Runs that die, with gear | fresh | 21 | 19% (4 of 21) | 5% (1 of 21) (WARN) | 10%-30% | PASS |
| Runs that die, without gear | gearless | 21 | 57% (12 of 21) | 48% (10 of 21) (PASS) | 30%-50% | FAIL |
| Deaths in the first 3 minutes, with gear and without (when played) | fresh | 21 | 1 (of 42 runs) | 1 (of 42 runs) (FAIL) | none | FAIL |
| Standing still from Act I's start: seconds to her death (median) | afk-1 | 14 | 66 s (12 of 14 past 60 s) | 19 s (0 of 14 past 60 s) (FAIL) | at least 60 s | PASS |
| Standing still from Normal's Acts II and V: dead within 3:00 | afk-2, afk-5 | 14 | II 100% (14 of 14, median 0:20), **V 50% (7 of 14, median 2:50, 3 stood to the end)** | II 100% (14 of 14, median 0:47), V 57% (8 of 14, median 2:35, 4 stood to the end) (FAIL) | all | FAIL |
| Standing still from a continued Hell's Act I: dead within 1:30 | afk-hell | 14 | 0% (0 of 13, median 4:11, 1 stood to the end) | 0% (0 of 14, median 4:23, 3 stood to the end) (FAIL) | all | FAIL |
| Melee's share of the damage she takes, by act | fresh | 21 | **I 16%**, II 50%, **III 11%**, **IV 2%**, **V 14%** | I 9%, II 22%, III 6%, IV 1%, V 10% (FAIL) | 25%-50% | FAIL |
| The field's hit, Act I to Act V | fresh | 21 | ×1.6 (11 → 18) | ×1.7 (11 → 19) (FAIL) | ×3 or more | FAIL |
| Kills a minute, by act | fresh | 21 | **I 189**, II 292, III 431, IV 409, V 377 | I 306, II 408, III 527, IV 487, V 407 (PASS) | 200-800 | WARN |
| Act boss fight, seconds, by act | fresh | 21 | I 63 s, II 30 s, **III 22 s**, **IV 16 s**, **V 17 s** | I 36 s, II 16 s, III 15 s, IV 10 s, V 18 s (FAIL) | 30-90 s | FAIL |
| Continued Nightmare: power over threat, by act | continued | 14 | I 1.35, II 1.06, III 1.38, IV 1.57, V 1.71 | I 1.80, II 1.31, III 1.99, IV 1.96, V 2.24 (FAIL) | 0.8-1.8 | PASS |
| Continued Hell: power over threat, by act | continued | 14 | I 1.38, II 1.30, **III 2.03**, **IV 1.90**, V 1.73 | I 1.75, II 1.47, III 1.70, IV 1.24, V 1.31 (PASS) | 0.8-1.8 | FAIL |
| Continued: each difficulty's first act its hardest (its P/T less the lowest of Acts II-V) | continued | 14 | **Nightmare +0.29 (I 1.35, II 1.06)**, **Hell +0.07 (I 1.38, II 1.30)** | Nightmare +0.48 (I 1.80, II 1.31), Hell +0.50 (I 1.75, IV 1.24) (FAIL) | at most 0: Act I the lowest | FAIL |
| The returning player's power over threat against a fresh hero's, by act | replay, fresh | 14 | **I +168%**, **II +141%**, **III +175%**, **IV +134%**, **V +55%** | I +593%, II +362%, III +292%, IV +120%, V +74% (FAIL) | within 25% | FAIL |

5 PASS, 1 WARN, 18 FAIL. An act's value in bold is outside its target.

- **Passing now:** the standing hero from Act I (19 s → 66 s).
- **Main 0361681 against the same rows** (its quick check, 7 runs: the fresh rows only): Andariel 19, Baal 58, level
  10 at 1:47, P/T I 0.79, II 0.64, III 1.11, IV 1.67, V 3.55, kills a minute I 249, II 414, III 485, IV 469, V 383, the
  first evolution 5:26. The change's fresh rows match it but for Act I's kills (above) and P/T I (0.73 against 0.79,
  the thinner first minute; within the quick check's noise). `pacing-check-vs-main-quick.md` in the run folder has the
  full check judged against it (`--report --baseline tools/harness/reports/hor452-main-quick`).
- **Past Act I nothing moved but by noise** and by HOR-448/449, which came in between: the gearless deaths (12 of 21)
  are HOR-448/449's own check's (13 of 21, docs/balance/2026-10-17-hell-rules.md); the gearless arm's deaths are after
  Act I but for the three at 3:05-7:04 above.

## Found on the way

- **A monster's hit in Act I is about three of D2's**, with no roll to hit. A Fallen hits for 4.5 (monstats fallen1
  A1 1-2), a Zombie for 6-7.5 (1-3), against a level-1 hero's 80-100 life (D2's 40-55), and every swing lands: D2 rolls
  each monster swing against her Defense (D2's to-hit: 2 × mlvl / (mlvl + clvl) × AR / (AR + Defense)). That's what
  makes eight walkers lethal to a hero who stands. It's decision 7's ticket (HOR-457, monster hits by level), not this
  one's; the missing to-hit roll is worth a look there.
- **The standing-hero arm is noisy** with 2 runs a class: a class's median moves 10-15 s between two samples of the
  same code (the Paladin 50 / 64 s in the full check, 64 / 67 s in the side run).
