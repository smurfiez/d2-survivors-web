# Bosses meet the hero's level (HOR-456)

2026-10-17. Phase 2 of the pace overhaul (HOR-446), the review's decision 6
([../design/2026-10-17-pacing-review.md](../design/2026-10-17-pacing-review.md)): act bosses and super uniques meet the
hero's level, so a boss stays a check however far ahead she is.

## The rule

D2R 2.5's Terror Zones (d2.md §6): a terrorized unique stands at the character's level + 5, never below its area's
level, at most 48 on Normal, 74 on Nightmare and 99 in Hell (a plain monster's cap is 45, 71 and 96, a champion's 47,
73 and 98). Its life, damage, attack rating and experience are monlvl.txt's at that level.

Here (`experience.ts` `metLevel`, `enemies.ts` `meetHerLevel`):

- **Who.** The act bosses, and the super uniques and named uniques that the act's events bring (`stage.ts` `boss`:
  Bishibosh to the Council, the seal bosses, Baal's wave leaders, the Cow King). The horde, champions, D2's random
  uniques, minions, Baal's tentacles and his Vile Effigy don't rise (the review's "not doing").
- **The level.** max(its D2 level, min(her level + 5, the cap)). Its D2 level is the one the experience penalty
  already read: an act boss's monstats Level (12, 22, 26, 40, 60), a super unique's its monster's + 3 (D2's unique
  bonus). Normal's Baal, at 60, is above the cap and keeps his own. A fresh Nightmare or Hell run reads its levels on
  Normal's scale, as its experience does (`experienceLevel`); a run continued past Baal on the difficulty's own, with
  its cap.
- **Life, damage, experience.** Each is multiplied by monlvl.txt's L-HP, L-DM and L-XP at the met level over its own
  (`monlvl.ts` `levelRatio`, as the Cow Level's farm already does). Its hit's share of the hero's life is taken at
  the met level too (`actBossHitShare`, `monsterHitShare`), as for a boss whose own level that were. Andariel at 24
  against a level-19 hero: life ×2.35, hit ×1.56 (×2.00 D2's damage, ×0.78 the share), experience ×3.14.
- **Monster level and drops.** `Enemy.lift` holds the levels it rose. `eliteLevels` adds it, so the experience
  penalty reads the met level (she is 5 below: full experience), and its drops roll at that item level, as D2R's
  terrorized monsters' do: an act boss's two drops at its own item level + the lift (at most 99), a super unique's at
  the area's + 3 + the lift.

### The act boss's life, reconciled

It was 2048 · √(life / 4096) × gain × the act's factor (3, 2, 1.5, 1.25, 2) × toughening: the square root and the
act factors flattened D2's 26× climb from Andariel to Baal, as the run's toughening stood in for D2's levels. With
the bosses' levels now carrying the climb, it is D2's own:

**its monstats life at the met level × gain × `ACT_BOSS_LIFE` (0.4) × toughening** (`lifeScale` by `monsterClock`,
the stand-in for a survivor build's power over a D2 character, unchanged).

From the quick check on main, the old formula's life over the measured fights put the hero's damage on each boss at
roughly 250, 1,500, 2,650, 5,500 and 10,900 a second. D2's life at the met levels × the toughening, for a 50 s fight,
then needs 0.47, 0.51, 0.39, 0.45 and 0.52: one factor for all five. Mephisto alone ran long (about 100 s in two
quick checks, the doom ending 8 of 12): he teleports off and keeps his distance, so his act keeps a `life` of 0.6.
The other acts' factors are gone.

### The doom

Its grace is 30 s longer: 90 s on Normal (it was 60), 95 on Nightmare, 100 in Hell, with its end 30 s later too
(170, 180, 190). The fights now run 30-90 s, so the doom is the backstop past the band, not the end of a fight
inside it.

## The steps

The quick check (`node tools/harness/pacing-check.ts --quick --workers 3 --max-load 16 --port-from 17400 --url
http://localhost:5432/`: fresh Normal, kiting, with gear, one run a class) on untouched main (`0361681`) first, then
each step. Fight seconds and the boss's level are each act's median over its runs; "doomed" counts the fights its
doom reached (on main, those past its 60 s grace).

| | Main, quick | 0.5, doom 60 s, quick | 0.45, doom 90 s, quick | + Mephisto 0.6, quick | **0.45, full** | **0.4, full** |
|---|---|---|---|---|---|---|
| Act boss fight, I / II / III / IV / V | 67 / 23 / 21 / 24 / 16 s | 75 / 48 / 71 / 44 / 37 s | 48 / 34 / 103 / 50 / 41 s | 37 / 34 / 60 / 50 / 41 s | **53 / 37 / 46 / 39 / 47 s** | **65 / 39 / 55 / 75 / 51 s** |
| Fights the doom reached | 8 of 32 | 18 of 35 | 6 of 26 | 6 of 30 | **26 of 92 (28%)** | **34 of 101 (34%)** |
| The boss's level, I / II / III / IV / V | 12 / 22 / 26 / 40 / 60 | 22 / 37 / 45 / 48 / 60 | 24 / 38 / 46 / 48 / 60 | 25 / 39 / 47 / 48 / 60 | **24 / 40 / 46 / 48 / 60** | **23 / 39 / 46 / 48 / 60** |
| Her level as it comes | 18 / 30 / 35 / 46 / 53 | 17 / 32 / 40 / 54 / 57 | 19 / 33 / 40 / 54 / 58 | 20 / 34 / 42 / 54 / 57 | **19 / 35 / 41 / 55 / 58** | **18 / 34 / 41 / 55 / 57** |
| Runs that die, with gear | 2 of 7 | 0 of 7 | 2 of 7 | 1 of 7 | **5 of 21** | **1 of 21** |

The boss chest's level is the act boss's: its two drops roll at the level it met her at, **23, 39, 46, 48 and 60**
(the medians of the 0.4 check; main 12, 22, 26, 40, 60).

## The full checks

`node tools/harness/pacing-check.ts --workers 3 --max-load 16 --port-from 17400 --url http://localhost:5432/ --out
tools/harness/reports/hor456-full` (0.45) and `…/hor456-full-b` (0.4, the branch as pushed): 126 runs each, 86 and 91
minutes, none errored. The Main column is the committed baseline (`targets.ts` BASELINE, from before HOR-450), as the
check prints it; for the rows this ticket moves, the quick check on today's main is in the table above, and
[2026-10-17-experience-lead.md](2026-10-17-experience-lead.md)'s full check at no lead is today's main but for
HOR-448 and HOR-449.

| Measure | Arm | 0.45 | **0.4 (pushed)** | HOR-450's full check | Main (baseline) | Target |
|---|---|---|---|---|---|---|
| **Act boss fight, seconds, by act** | fresh | I 53, II 37, III 46, IV 39, V 47 (PASS) | **I 65, II 39, III 55, IV 75, V 51 (PASS)** | I 68, II 25, III 18, IV 14, V 19 | I 36, II 16, III 15, IV 10, V 18 | 30-90 s |
| Level at Andariel, as she arrives | fresh | 19 | **18** | 19 | 29 | 18-22 |
| Level at Baal, as he arrives | fresh | 61 | **61** | 60 | 67 | 45-52 |
| Her level minus her monsters', I / II / III / IV / V | fresh | +8 / +15 / +17 / +27 / +20 | **+8 / +15 / +17 / +27 / +21** | +9 / +11 / +11 / +18 / +14 | +13 / +23 / +26 / +28 / +24 | at most +8 |
| Level 10 at | fresh | 1:40 | **1:51** | 1:52 | 1:45 | 1:30-3:00 |
| The build full | fresh | never (7 of 21) | **never (4 of 21)** | never (7 of 21) | 25:19 | 26:00-33:00 |
| The first evolution | fresh | 6:30 | **7:02** | 5:59 | 4:35 | from 10:00 |
| Power over threat, by act | fresh | 0.68 / 0.70 / 1.64 / 2.08 / 3.10 | **0.57 / 0.75 / 1.42 / 2.19 / 3.63** | 0.82 / 0.79 / 1.38 / 1.93 / 3.48 | 1.00 / 1.08 / 1.75 / 2.82 / 4.98 | 0.8-2.0 |
| Power over threat without gear | gearless | 0.54 / 0.56 / 0.68 / 0.71 / 1.26 | **0.62 / 0.52 / 0.63 / 0.80 / 1.60** | 0.71 / 0.53 / 0.62 / 0.71 / 1.62 | 0.84 / 0.74 / 1.00 / 1.19 / 2.68 | 0.7-1.6 |
| Lives lost a minute, II-V | fresh | 0.07 / 0.10 / 0.23 / 0.21 | **0.07 / 0.10 / 0.27 / 0.17** | 0.08 / 0.10 / 0.28 / 0.14 | 0.05 / 0.07 / 0.12 / 0.08 | 0.15-0.40 |
| Runs that die, with gear | fresh | 24% (5 of 21) | **5% (1 of 21)** | 14% (3 of 21) | 5% | 10%-30% |
| Runs that die, without gear | gearless | 81% (17 of 21) | **67% (14 of 21)** | 48% (10 of 21) | 48% | 30%-50% |
| Deaths in the first 3 minutes | fresh, gearless | 2 of 42 | **0 of 42** | 0 of 42 | 1 of 42 | none |
| Kills a minute, by act | fresh | 202 / 319 / 389 / 376 / 383 | **177 / 301 / 406 / 410 / 388** | 209 / 331 / 495 / 479 / 437 | 306 / 408 / 527 / 487 / 407 | 200-800 |
| Continued Nightmare, P/T | continued | 1.42 / 1.29 / 1.45 / 1.45 / 1.67 | **1.15 / 0.95 / 2.09 / 1.94 / 2.20** | 1.39 / 1.10 / 1.26 / 1.54 / 1.48 | 1.80 / 1.31 / 1.99 / 1.96 / 2.24 | 0.8-1.8 |
| Continued Hell, P/T | continued | 1.35 / 0.99 / 1.15 / 1.21 / 1.40 | **1.61 / 1.17 / 1.06 / 1.10 / 1.27** | 1.01 / 0.71 / 0.96 / 0.78 / 1.12 | 1.75 / 1.47 / 1.70 / 1.24 / 1.31 | 0.8-1.8 |

The rest (standing still, melee's share, the field's hit, the returning player) moved within their noise; the
reports folders have every row (`pacing-check.md`, not committed).

### The doom, class by class

The fights the doom reached, of each class's act boss fights (both full checks):

| | Druid | Necromancer | Barbarian | Paladin | Amazon | Sorceress | Assassin |
|---|---|---|---|---|---|---|---|
| 0.45 | 0 of 15 | 0 of 13 | 3 of 15 | 3 of 11 | 5 of 15 | 4 of 9 | 12 of 14 |
| 0.4 | 0 of 15 | 2 of 15 | 2 of 15 | 1 of 11 | 8 of 15 | 8 of 15 | 13 of 15 |

The median class (the fourth of seven) is doomed in 27% of its fights at 0.45 and 13% at 0.4. Across all fights it is
28% and 34%. Between the two checks the shift is noise, not the factor: 0.4 is 11% less life, yet the fights ran
longer. The Assassin is the one weak build the doom is for: her fights run 100-150 s at either factor (her traps and
kicks against one target). The Amazon and the Sorceress swing between a third and a half.

### Deaths

- **With gear**, 1 of 21 (an Assassin) at 0.4 and 5 of 21 at 0.45. In the 0.45 check, 3 of the 5 died inside a boss
  fight (Andariel at 76 s, Diablo at 97 s and 105 s).
- **Without gear**, 14 of 21 at 0.4 and 17 of 21 at 0.45 (main 10 of 21). At 0.45, 10 of the 17 died inside an act boss
  fight, 5 of them against Duriel, who meets a hero of 31-37 at 36-42: his hit is ×1.5-1.6 what it was, with his Holy
  Freeze. That is the check the ticket asks for, and too hard for a gearless hero. The review's "Too hard at once" risk
  applies, and the later tickets of the threat clock tune to the band.

## What it does, and what it leaves

- **The ticket's measure passes.** Every act's median fight is in 30-90 s in both full checks (main: Andariel alone).
  The median boss stands 11, 17 and 20 levels above its own in Acts I-III, and Diablo at Normal's cap (48).
- **The doom target is not met overall.** The median class is doomed in 13-27% of its fights, all classes in 28-34%,
  most of them the Assassin's. Its start moved from 60 s to 90 s, the band's top.
- **Her level runs further ahead.** A boss at her level + 5 pays D2's experience at that level in full: Andariel ×3.1,
  and the super uniques likewise. So her level over her monsters climbs in Acts II-V (+11/+11/+18/+14 → +15/+17/+27/
  +21), and Baal still comes at 61. The review's later tickets (quest rewards, the field's growth) take this up. A
  softer experience rule for risen bosses would leave D2's.
- **Power over threat** falls in Act I (0.82 → 0.57-0.68). Act I's runs are longer, with a minute's Andariel fight in
  the act, and kill less (209 → 177-202 a minute).
- **Elites** take a little longer: the median champion's or unique's seconds, I-V, 24.5 / 15.4 / 10.4 / 12.6 / 7.8 on
  main's quick check, 29.0 / 17.6 / 13.6 / 13.0 / 8.1 at 0.4.
