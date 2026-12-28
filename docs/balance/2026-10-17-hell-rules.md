# Hell's rules as D2's: the divisors and the immunities (HOR-448, HOR-449)

2026-10-17. Phase 1 of the pace overhaul (HOR-446), the review's decision 16
([../design/2026-10-17-pacing-review.md](../design/2026-10-17-pacing-review.md)). The pacing check (HOR-447) on the
branch's two commits against main's committed baseline.

## What changed

- **HOR-448, the divisors the right way round.** difficultylevels.txt's MonsterColdDivisor, MonsterFreezeDivisor and
  AiCurseDivisor (1, 2, 4) shorten what the hero does to monsters: her chills and freezes, and her Terror, Dim Vision,
  Confuse and Attract (D2MOO `SUnitDmg.cpp` SUNITDMG_ApplyColdState and ApplyFreezeState for a monster defender;
  `SkillNec.cpp` SrvDo030, SrvDo061, SrvDo059). Monsters' chills, freezes and curses on her now last in full on every
  difficulty; on main they lasted a half and a quarter.
- **HOR-449, the immunities broken only as D2's.**
  - Monsters resist by monstats' Res columns on every difficulty. Damage of an element is × (100 − resistance)%, nothing
    at 100+, never below −100 (`SUnitDmg.cpp` SUNITDMG_ApplyResistancesAndAbsorb). On main they resisted nothing below
    an immunity.
  - Lowered resistance lands at a fifth, in whole points, on a monster whose own is 100+ (`SkillNec.cpp` sub_6FD0B450
    for curses, sub_6FD0B3D0 for auras).
  - Amplify Damage is −100% physical and Decrepify −50%. They were +25-49% and +50% of every damage.
  - Lower Resist (his passive) takes 44-62% off fire, cold, lightning and poison. It was +10% poison damage a level.
  - Conviction takes 45-125% off fire, cold and lightning. It was 10-30% more of every damage.
  - Summons' own blows are physical, and they pass by physical immunes.
  - A lowered guard (Battle Cry, Inner Sight) breaks no immunity.
- **Normal's resistances** come with a re-extraction of the monsters (the catalog's new top-level `resist`). This check
  ran on such a copy of `public/d2`, so Normal's Res columns are in its runs. The re-extraction changed nothing else: the
  catalog's only difference from main's is that field on 200 monsters, `monsters.json` is identical, and every monster
  sheet is byte for byte the same.

## The check

```bash
node tools/harness/pacing-check.ts --workers 3 --max-load 16 --port-from 17700 --url http://localhost:5441/ \
  --out tools/harness/reports/hor448-449-full
```

On `b8910b8` (HOR-448 `97153cb` and HOR-449 on main 9cecc4d, not rebased): 126 runs in 44.6 minutes, none errored. The
Main column is the committed baseline `tools/harness/reports/baseline/pacing-main-3b4b4f1`. The runs are kept in the
worktree's `tools/harness/reports/hor448-449-full/` and copied to `~/Developer/d2-survivors-runs/hor448-449-full/`; they
aren't in git.

| Measure | Arm | Runs | Branch | Main | Target | Verdict |
|---|---|---|---|---|---|---|
| Level at Andariel, as she arrives | fresh | 21 | 27 | 29 (FAIL) | 18-22 | FAIL |
| Level at Baal, as he arrives | fresh | 21 | 68 | 67 (FAIL) | 45-52 | FAIL |
| Her level minus her monsters', each act's median minute | fresh | 21 | **I +12**, **II +23**, **III +26**, **IV +28**, **V +24** | I +13, II +23, III +26, IV +28, V +24 (FAIL) | at most +8 | FAIL |
| Level 10 at | fresh | 21 | 1:40 | 1:45 (PASS) | 1:30-3:00 | PASS |
| The build full | fresh | 21 | 25:40 (17 of 21 filled) | 25:19 (17 of 21) (WARN) | 26:00-33:00 | WARN |
| The first evolution | fresh | 21 | 4:09 | 4:35 (FAIL) | from 10:00 | FAIL |
| The last evolution's act | fresh | 21 | Act II | Act II (FAIL) | Act IV or later | FAIL |
| Power over threat, by act | fresh | 21 | I 0.95, II 1.17, **III 2.28**, **IV 2.30**, **V 4.43** | I 1.00, II 1.08, III 1.75, IV 2.82, V 4.98 (FAIL) | 0.8-2.0 | FAIL |
| Power over threat without gear, by act | gearless | 21 | I 0.90, II 0.79, III 0.99, IV 1.13, **V 2.05** | I 0.84, II 0.74, III 1.00, IV 1.19, V 2.68 (FAIL) | 0.7-1.6 | FAIL |
| Lives lost a minute, Acts II-V | fresh | 21 | **II 0.06**, **III 0.06**, IV 0.26, **V 0.13** | II 0.05, III 0.07, IV 0.12, V 0.08 (FAIL) | 0.15-0.40 | FAIL |
| Runs that die, with gear | fresh | 21 | 14% (3 of 21) | 5% (1 of 21) (WARN) | 10%-30% | PASS |
| Runs that die, without gear | gearless | 21 | 62% (13 of 21) | 48% (10 of 21) (PASS) | 30%-50% | FAIL |
| Deaths in the first 3 minutes, with gear and without | fresh, gearless | 42 | 3 | 1 (FAIL) | none | FAIL |
| Standing still from Act I's start: seconds to her death (median) | afk-1 | 14 | 20 s (0 of 14 past 60 s) | 19 s (FAIL) | at least 60 s | FAIL |
| Standing still from Normal's Acts II and V: dead within 3:00 | afk-2, afk-5 | 28 | **II 86% (12 of 14, median 0:50, 2 stood to the end)**, **V 43% (6 of 14, median 4:48, 4 stood to the end)** | II 100% (median 0:47), V 57% (median 2:35, 4 stood to the end) (FAIL) | all | FAIL |
| Standing still from a continued Hell's Act I: dead within 1:30 | afk-hell | 14 | 7% (1 of 14, median 5:25, 2 stood to the end) | 0% (0 of 14, median 4:23, 3 stood to the end) (FAIL) | all | FAIL |
| Melee's share of the damage she takes, by act | fresh | 21 | **I 8%**, **II 18%**, **III 2%**, **IV 1%**, **V 9%** | I 9%, II 22%, III 6%, IV 1%, V 10% (FAIL) | 25%-50% | FAIL |
| The field's hit, Act I to Act V | fresh | 21 | ×1.7 (11 → 18) | ×1.7 (11 → 19) (FAIL) | ×3 or more | FAIL |
| Kills a minute, by act | fresh | 21 | I 270, II 431, III 573, IV 524, V 446 | I 306, II 408, III 527, IV 487, V 407 (PASS) | 200-800 | PASS |
| Act boss fight, seconds, by act | fresh | 21 | I 35 s, **II 21 s**, **III 14 s**, **IV 13 s**, **V 14 s** | I 36 s, II 16 s, III 15 s, IV 10 s, V 18 s (FAIL) | 30-90 s | FAIL |
| Continued Nightmare: power over threat, by act | continued | 14 | I 1.45, II 1.11, III 1.44, IV 1.52, V 1.60 | I 1.80, II 1.31, III 1.99, IV 1.96, V 2.24 (FAIL) | 0.8-1.8 | **PASS** |
| Continued Hell: power over threat, by act | continued | 14 | I 1.07, II 0.83, III 1.28, IV 1.10, V 1.04 | I 1.75, II 1.47, III 1.70, IV 1.24, V 1.31 (PASS) | 0.8-1.8 | PASS |
| Continued: each difficulty's first act its hardest | continued | 14 | **Nightmare +0.34 (I 1.45, II 1.11)**, **Hell +0.24 (I 1.07, II 0.83)** | Nightmare +0.48, Hell +0.50 (FAIL) | at most 0 | FAIL |
| The returning player's power over threat against a fresh hero's, by act | replay, fresh | 14 | **I +757%**, **II +241%**, **III +118%**, **IV +104%**, **V +32%** | I +593%, II +362%, III +292%, IV +120%, V +74% (FAIL) | within 25% | FAIL |

5 PASS, 1 WARN, 18 FAIL (main: 4 PASS, 2 WARN, 18 FAIL). An act's value in bold is outside its target.

- **Now passing:** continued Nightmare's power over threat (1.80-2.24 → 1.11-1.60, inside 0.8-1.8), and runs that die
  with gear (1 → 3 of 21).
- **Now failing:** runs that die without gear, 10 → 13 of 21, past the band's 50%.
- **Closer, still failing:** each difficulty's first act its hardest (Hell +0.50 → +0.24), Hell's standing hero (one
  dead within 1:30 against none), lives lost a minute in Act IV (now inside the band) and V.

## Nightmare and Hell, continued, by class

The continued arm: the fresh arm's Act V, then on past Baal twice, 2 runs a class. Medians, main → branch. **With 2 runs
a class and builds picked from random offers, a class's cell moves by 20-30% between two samples of the same code**: read
the rows for "all" and the large, steady moves.

**Kills a minute**

| Class | NM I | NM II | NM III | NM IV | NM V | Hell I | Hell II | Hell III | Hell IV | Hell V |
|---|---|---|---|---|---|---|---|---|---|---|
| Amazon | 1020 → 832 | 924 → 809 | 1058 → 921 | 1054 → 860 | 1001 → 927 | 1062 → 945 | 874 → 921 | 1045 → 1274 | 1211 → 1060 | 1075 → 1194 |
| Assassin | 293 → 251 | 209 → 172 | 250 → 213 | 226 → 196 | 155 → 128 | 162 → 159 | 90 → 85 | 127 → 87 | 152 → 121 | 120 → 66 |
| Barbarian | 455 → 529 | 478 → 494 | 528 → 467 | 467 → 443 | 496 → 455 | 535 → 460 | 493 → 400 | 531 → 570 | 530 → 510 | 508 → 493 |
| Druid | 486 → 466 | 472 → 410 | 483 → 499 | 442 → 388 | 379 → 399 | 374 → 381 | 328 → 338 | 350 → 460 | 297 → 357 | 307 → 305 |
| Necromancer | 344 → 384 | 280 → 285 | 341 → 332 | 328 → 266 | 278 → 231 | 231 → 244 | 177 → 172 | 213 → 184 | 198 → 185 | 152 → 130 |
| Paladin | 442 → 488 | 409 → 470 | 395 → 489 | 339 → 323 | 330 → 349 | 351 → 332 | 320 → 332 | 364 → 328 | 348 → 232 | 357 → 272 |
| Sorceress | 735 → 662 | 668 → 605 | 819 → 731 | 735 → 531 | 725 → 560 | 631 → 450 | 582 → 362 | 693 → 380 | 546 → 287 | 509 → 399 |
| All | 455 → 488 | 451 → 461 | 481 → 481 | 429 → 391 | 385 → 419 | 403 → 381 | 352 → 342 | 388 → 392 | 309 → 292 | 309 → 318 |

**Lives lost a minute** (damage taken over her average maximum life)

| Class | NM I | NM II | NM III | NM IV | NM V | Hell I | Hell II | Hell III | Hell IV | Hell V |
|---|---|---|---|---|---|---|---|---|---|---|
| Amazon | 0.02 → 0.13 | 0.02 → 0.00 | 0.01 → 0.03 | 0.04 → 0.03 | 0.03 → 0.01 | 0.03 → 0.01 | 0.01 → 0.01 | 0.02 → 0.03 | 0.06 → 0.11 | 0.05 → 0.10 |
| Assassin | 0.04 → 0.06 | 0.00 → 0.04 | 0.01 → 0.04 | 0.09 → 0.14 | 0.11 → 0.07 | 0.06 → 0.08 | 0.03 → 0.12 | 0.06 → 0.05 | 0.09 → 0.13 | 0.07 → 0.22 |
| Barbarian | 0.24 → 0.14 | 0.17 → 0.09 | 0.10 → 0.06 | 0.22 → 0.12 | 0.27 → 0.17 | 0.12 → 0.13 | 0.34 → 0.19 | 0.12 → 0.07 | 0.20 → 0.12 | 0.21 → 0.18 |
| Druid | 0.13 → 0.11 | 0.06 → 0.08 | 0.04 → 0.09 | 0.12 → 0.47 | 0.11 → 0.18 | 0.04 → 0.03 | 0.03 → 0.08 | 0.03 → 0.04 | 0.03 → 0.12 | 0.05 → 0.09 |
| Necromancer | 0.05 → 0.03 | 0.04 → 0.02 | 0.02 → 0.03 | 0.10 → 0.25 | 0.22 → 0.11 | 0.04 → 0.08 | 0.08 → 0.05 | 0.03 → 0.03 | 0.06 → 0.16 | 0.07 → 0.23 |
| Paladin | 0.08 → 0.09 | 0.07 → 0.07 | 0.07 → 0.06 | 0.30 → 0.45 | 0.40 → 0.66 | 0.18 → 0.22 | 0.28 → 0.32 | 0.14 → 0.14 | 0.23 → **0.63** | 0.38 → **0.74** |
| Sorceress | 0.05 → 0.21 | 0.03 → 0.05 | 0.06 → 0.13 | 0.09 → 0.26 | 0.08 → 0.14 | 0.15 → 0.22 | 0.06 → 0.20 | 0.09 → 0.21 | 0.22 → 0.44 | 0.21 → 0.42 |
| All | 0.08 → 0.09 | 0.05 → 0.05 | 0.04 → 0.04 | 0.11 → 0.18 | 0.15 → 0.13 | 0.07 → 0.10 | 0.06 → 0.09 | 0.06 → 0.05 | 0.10 → **0.20** | 0.08 → **0.21** |

**Act boss fight, seconds** (from its arrival to its death)

| Class | NM I | NM II | NM III | NM IV | NM V | Hell I | Hell II | Hell III | Hell IV | Hell V |
|---|---|---|---|---|---|---|---|---|---|---|
| Amazon | 21 → 15 | 16 → 14 | 13 → 16 | 11 → 14 | 8 → 26 | 6 → 13 | 4 → 12 | 2 → 10 | 6 → 6 | 10 → 15 |
| Assassin | 142 → 148 | 134 → 146 | 136 → 144 | 136 → 138 | 147 → 149 | 153 → 144 | 144 → 141 | 141 → 143 | 130 → 142 | 155 → 166 |
| Barbarian | 35 → 27 | 31 → 19 | 27 → 45 | 49 → 26 | 23 → 30 | 12 → 15 | 6 → 4 | 7 → 10 | 5 → 9 | 20 → 37 |
| Druid | 48 → 45 | 39 → 56 | 69 → 42 | 27 → 32 | 63 → 46 | 18 → 42 | 20 → 23 | 14 → 17 | 14 → 14 | 58 → 100 |
| Necromancer | 63 → 103 | 94 → 121 | 73 → 118 | 61 → 84 | 89 → 117 | 75 → 74 | 72 → 95 | 62 → 109 | 29 → 45 | 141 → 145 |
| Paladin | 104 → 43 | 77 → 25 | 112 → 57 | 45 → 62 | 79 → 69 | 46 → 114 | 26 → 47 | 35 → 73 | 16 → 26 | 72 → 100 |
| Sorceress | 61 → 62 | 52 → 102 | 42 → 69 | 34 → 46 | 52 → 114 | 43 → 91 | 35 → 132 | 46 → 127 | 34 → 56 | 89 → 133 |
| All | 56 → 48 | 53 → 64 | 53 → 63 | 33 → 47 | 60 → 93 | 24 → 74 | 20 → 47 | 14 → 73 | 15 → 26 | 73 → 104 |

**Power over threat** (against fresh Normal's Act I, 19.2 raw)

| Class | NM I | NM II | NM III | NM IV | NM V | Hell I | Hell II | Hell III | Hell IV | Hell V |
|---|---|---|---|---|---|---|---|---|---|---|
| Amazon | 1.74 → 1.00 | 0.98 → 1.05 | 0.76 → 1.01 | 1.28 → 0.86 | 1.44 → 1.60 | 2.14 → 0.88 | 2.84 → 0.99 | 1.61 → 1.64 | 1.05 → 0.81 | 1.21 → 0.96 |
| Assassin | 1.95 → 1.70 | 0.92 → 0.89 | 2.02 → 1.48 | 2.22 → 1.63 | 1.27 → 1.08 | 1.06 → 1.01 | 0.34 → 0.51 | 0.79 → 0.65 | 0.84 → 0.92 | 0.82 → 0.35 |
| Barbarian | 2.49 → 1.96 | 1.56 → 1.35 | 2.42 → 2.70 | 2.04 → 1.99 | 2.76 → 2.44 | 3.85 → 2.34 | 1.69 → 2.23 | 2.31 → 4.06 | 2.36 → 2.37 | 3.67 → 3.59 |
| Druid | 2.35 → 2.95 | 1.84 → 7.27 | 5.29 → 11.37 | 6.10 → 8.61 | 6.02 → 11.86 | 12.20 → 8.36 | 9.88 → 3.75 | 14.84 → 9.90 | 11.04 → 5.98 | 23.55 → 8.99 |
| Necromancer | 1.97 → 2.48 | 3.59 → 2.63 | 3.57 → 3.38 | 2.29 → 2.09 | 2.92 → 1.85 | 1.79 → 1.41 | 1.03 → 1.23 | 1.80 → 1.69 | 2.76 → 1.70 | 1.39 → 0.93 |
| Paladin | 0.86 → 0.98 | 0.64 → 0.81 | 0.82 → 0.82 | 1.11 → 0.96 | 1.36 → 0.96 | 0.84 → 0.67 | 0.66 → 0.58 | 0.70 → 0.71 | 0.96 → 0.59 | 0.98 → 0.78 |
| Sorceress | 1.49 → 1.22 | 1.35 → 1.00 | 1.72 → 1.25 | 1.88 → 1.38 | 2.66 → 1.49 | 1.43 → 0.93 | 1.65 → 0.71 | 1.43 → 0.90 | 1.13 → 0.91 | 1.61 → 1.26 |
| All | 1.80 → 1.45 | 1.31 → 1.11 | 1.99 → 1.44 | 1.96 → 1.52 | 2.24 → 1.60 | 1.75 → 1.07 | 1.47 → 0.83 | 1.70 → 1.28 | 1.24 → 1.10 | 1.31 → 1.04 |

- **How the continued runs ended:** 12 of 14 beat Baal in Hell, against 14 of 14 on main. A Sorceress died in Hell's
  Act V at 104 minutes (49,467 kills, where main's same run won at 98 minutes with 72,982), and a Paladin in Hell's
  Act IV at 98 minutes.
- **A Druid's power over threat** swings 2-4 times either way between samples on main too: little hits her, and the
  measure's mitigation term (what hit her before mitigation over what she lost) is a ratio of small numbers. Read her
  kills and lives instead: about main's.

## The standing hero

Seconds from the act's start to her first death, each run, main → branch ("end": she stood to the run's end).

| Class | Hell's Act I, main | Hell's Act I, branch | Normal's Act V, main | Normal's Act V, branch |
|---|---|---|---|---|
| Amazon | 261, end | 1065, 388 | 335, end | 121, 167 |
| Assassin | 185, 419 | 655, 214 | 79, 44 | 39, 61 |
| Barbarian | end, 360 | 246, end | 43, 93 | end, 321 |
| Druid | 266, 257 | end, 246 | end, end | 341, 281 |
| Necromancer | 227, 227 | 2309, 262 | 38, 42 | end, end |
| Paladin | end, 704 | 228, 1296 | end, 228 | 296, end |
| Sorceress | 209, 234 | 41, 211 | 155, 154 | 124, 53 |
| Median (check) | 4:23, 0 of 14 dead within 1:30 | 5:25, 1 of 14 | 2:35 | 4:48 |

- **In Hell she takes about twice the damage a minute standing** (lives lost a minute while she stands, median 0.48 →
  1.04), but dies no sooner. The Sorceress is the one dead inside 1:30 (41 s); the rest live 3.5-38 minutes, as on main.
- **The Necromancer and the Paladin** now take 3.0-3.5 lives a minute standing in Hell (main 0.4-0.7), yet one of each
  stood 20-38 minutes. With 2 runs a class, these are single runs, not a trend.

## Normal

- **Kills a minute by class (fresh, with gear):** the Sorceress −16% to −37% across the acts, the Amazon −3% to −40%,
  the Assassin −9% to −25%, the Druid −3% to −18%. The Barbarian is +35% to +98%, but all three of his branch runs drew
  Whirling Axes and one of main's did. The Paladin's Act I is +135% (155 → 362), from builds that differ too. The class average is −12% in Act I and +6% to +10% after.
- **Deaths:** 3 of 21 runs with gear die, all in Act I at 2:45-3:30 (a Sorceress, an Amazon and an Assassin, to Quill
  Rat spikes, Corrupted Rogue arrows and ravens), where main's one death was in Act IV. Without gear 13 of 21 die (main
  10), two of them in Act I (a Sorceress at 3:00, an Amazon at 5:00).

## The predictions, held or not

| Prediction | Held? |
|---|---|
| HOR-448: Normal unchanged | **Can't tell from this check.** HOR-448 changes nothing on Normal (its divisors are 1), but the check ran with HOR-449's Normal resistances in place, so Normal moved for that reason. |
| HOR-448: life lost a minute up on Nightmare and Hell | **Held in Hell's last acts:** Hell IV 0.10 → 0.20, Hell V 0.08 → 0.21; Nightmare IV 0.11 → 0.18; the first acts about the same. HOR-449's resistances feed the same rows: a field that lives longer hits longer. |
| HOR-448: the standing hero's survival in Hell down | **Did not hold.** She takes about twice the damage a minute standing, but dies no sooner: 1 of 14 within 1:30 (main 0), median 5:25 (main 4:23), 2 stood to the end (main 3). |
| HOR-449: Hell kill rates down and boss fights longer, every class | **Bosses: held** (Hell's act bosses 15-73 s → 26-104 s; Nightmare's longer from Act II). **Kills: for the Sorceress, Assassin, Paladin and Necromancer**; the class average in Hell is −6% to +3%, because the Amazon and the Druid hold or gain. |
| HOR-449: fire and cold Sorceress hit hardest | **Held, for the Sorceress there is:** every arm's builds mix her three elements (Meteor, Frozen Orb, Blizzard, Lightning, Inferno), so there is no fire-only or cold-only run. She loses the most of any class in Hell (kills −21% to −47%, lives 0.06-0.22 → 0.20-0.44, boss fights 34-89 s → 56-133 s), and one of her two continued runs died. |
| HOR-449: Necromancer: bone and poison lose Amplify's elemental share, summoners take physical resistance | **Partly:** no run drew Amplify Damage. All four continued runs held Decrepify and Lower Resist. Nightmare and Hell kills −3% to −19% from Act III on, and boss fights 61-94 s → 84-121 s on Nightmare. |
| HOR-449: Smiter/Zealot Paladin loses Conviction; elemental builds gain from it | **Not measured:** no Paladin run drew Conviction. His Hell Acts IV-V are the worst rows in the check (lives 0.63 and 0.74; kills −24% to −33%; one death), from Hell's physical resistances on Smite, Zeal and Vengeance. |
| HOR-449: Normal unchanged except builds holding the four skills, until a re-extraction | **Superseded:** the check ran on a re-extracted copy, so Normal resists too. Act I's kills −12%. |

## What's alarming

- **The Paladin in Hell's last acts:** 0.63-0.74 lives lost a minute, his kills down a quarter to a third, one of two
  runs dead in Act IV. His smart builds are physical (Smite, Zeal, Vengeance, Charge) against Hell's physical
  resistances (Andariel 66%, Baal 50%, Act V's kinds a median 33% and mostly 25-50%), and none drew Conviction or a physical answer. He isn't
  collapsing yet, but he's the first candidate.
- **The Sorceress in Hell:** kills −21% to −47%, lives doubled, one death, and among the longest Hell boss fights. Phase 5 (HOR-430) will want this.
- **The Assassin's Hell Act V:** kills 120 → 66 a minute (−45%), the lowest of any class anywhere in the check.
- **Normal's early deaths:** 3 of 21 runs with gear dead at 2:45-3:30 in Act I (main: none before Act IV), and the
  gearless arm past its band (13 of 21). The killers are physical missiles the resistances don't touch. A possible
  cause for two of them: Act I's Fallen Shamans now resist fire 25-40% (on main nothing), and the Sorceress (Fire Bolt)
  and the Assassin (Fire Trauma) open with fire, so they clear the Shamans more slowly and the field fills. The Amazon
  opens with Magic Arrow, which nothing there resists but the Death Clan. At main's rate (1 of 21) three or more in 21 come up
  about one time in 13, so chance can't be ruled out: a second sample of the fresh arm would tell.

## What wasn't measured

- **Amplify Damage and Conviction:** no run drew either. Their cards' new texts may change what the smart builds pick,
  but this check can't say.
- **HOR-448 alone:** this check ran both tickets together. Their Normal is HOR-449's, and the Nightmare and Hell rows
  mix them. Splitting them takes a check on `97153cb` alone.
- **Re-extracting main's `public/d2`:** safe for code without HOR-449. The new top-level `resist` is the catalog's only
  change, and main's `bestiary.ts` reads only the Nightmare and Hell ones.
