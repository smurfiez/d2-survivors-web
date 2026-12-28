# The pacing check's baseline: main 3b4b4f1 (HOR-447)

2026-10-17. Phase 0 of the pace overhaul (HOR-446): the pace review's "How we'll know it works"
([../design/2026-10-17-pacing-review.md](../design/2026-10-17-pacing-review.md)) as an automated harness check, run on
main. No game rule changed. Main fails 18 of the 24 targets, as the review expected.

## The check

```bash
npm run balance:pacing                 # the full check: 8 arms, 126 runs, about 52 minutes at --workers 3
npm run balance:pacing -- --quick      # fresh Normal only, 1 run a class: 7 runs, about 2-3 minutes
npm run balance:pacing -- --report --out <dir>   # judge runs already played, play nothing
```

- **The targets** are data in `tools/harness/targets.ts`: each row's band and its WARN margin (`near`, about the
  measure's noise between two samples of the same code). Inside the band is a PASS, outside it by `near` or less a
  WARN, past that (or nothing measured) a FAIL. A row is as good as its worst act.
- **The arms** are matrix.ts runs of the 7 classes' smart builds (`targets.ts ARMS`). The fresh arm plays first, because
  the continued and AFK arms start from its act-start checkpoints.
- **Reuse.** Runs already in `--out` are kept, as matrix.ts keeps them. `--baseline` (by default this baseline) adds a
  Main column.
- **Output.** The table goes to stdout, `<out>/pacing-check.md` and `<out>/pacing-check.json`.
- **The baseline's command:** `npm run balance:pacing -- --workers 3 --max-load 16 --port-from 24800 --url
  http://localhost:24890/ --out tools/harness/reports/baseline/pacing-main-3b4b4f1`. It played on c0b2d70 (main 3b4b4f1
  plus the check, no game change) in 51.6 minutes, with no run errored.
- **The report dir:** `tools/harness/reports/baseline/pacing-main-3b4b4f1/`, one folder an arm, kept in git.

| Arm | Runs | What |
|---|---|---|
| fresh | 21 | fresh Normal, kiting, `--equip` |
| gearless | 21 | the first run: fresh Normal, kiting, no gear, no Charsi ranks |
| replay | 14 | the returning player (`--replay`): a finished Normal's gear and ranks |
| continued | 14 | the fresh arm's Act V, then `--continue 2 --minutes 150`: Nightmare and Hell |
| afk-1, afk-2, afk-5 | 14 each | standing still from Normal's Act I, II (checkpoint) and V (checkpoint) |
| afk-hell | 14 | the fresh arm's Act V and a continued Nightmare kited, then standing still from Hell's Act I |

## Main today

| Measure | Arm | Runs | Main 3b4b4f1 | Target | Verdict |
|---|---|---|---|---|---|
| Level at Andariel, as she arrives | fresh | 21 | 29 | 18-22 | FAIL |
| Level at Baal, as he arrives | fresh | 21 | 67 | 45-52 | FAIL |
| Her level minus her monsters', each act's median minute | fresh | 21 | **I +13**, **II +23**, **III +26**, **IV +28**, **V +24** | at most +8 | FAIL |
| Level 10 at | fresh | 21 | 1:45 | 1:30-3:00 | PASS |
| The build full (median; killing Baal without it counts as later) | fresh | 21 | 25:19 (17 of 21 filled) | 26:00-33:00 | WARN |
| The first evolution (a run without one counts as later) | fresh | 21 | 4:35 | from 10:00 | FAIL |
| The last evolution's act | fresh | 21 | Act II | Act IV or later | FAIL |
| Power over threat, by act | fresh | 21 | I 1.00, II 1.08, III 1.75, **IV 2.82**, **V 4.98** | 0.8-2.0 | FAIL |
| Power over threat without gear, by act | gearless | 21 | I 0.84, II 0.74, III 1.00, IV 1.19, **V 2.68** | 0.7-1.6 | FAIL |
| Lives lost a minute, Acts II-V | fresh | 21 | **II 0.05**, **III 0.07**, **IV 0.12**, **V 0.08** | 0.15-0.40 | FAIL |
| Runs that die, with gear | fresh | 21 | 5% (1 of 21) | 10%-30% | WARN |
| Runs that die, without gear | gearless | 21 | 48% (10 of 21) | 30%-50% | PASS |
| Deaths in the first 3 minutes, with gear and without | fresh, gearless | 42 | 1 (a gearless Necromancer at 2:29, to a raven) | none | FAIL |
| Standing still from Act I's start: seconds to her death (median) | afk-1 | 14 | 19 s (0 of 14 past 60 s) | at least 60 s | FAIL |
| Standing still from Normal's Acts II and V: dead within 3:00 | afk-2, afk-5 | 14 + 14 | II 100% (14 of 14, median 0:47), **V 57% (8 of 14, median 2:35, 4 stood to the end)** | all | FAIL |
| Standing still from a continued Hell's Act I: dead within 1:30 | afk-hell | 14 | 0% (0 of 14, median 4:23, 3 stood to the end) | all | FAIL |
| Melee's share of the damage she takes, by act | fresh | 21 | **I 9%**, **II 22%**, **III 6%**, **IV 1%**, **V 10%** | 25%-50% | FAIL |
| The field's hit, Act I to Act V | fresh | 21 | ×1.7 (11 → 19) | ×3 or more | FAIL |
| Kills a minute, by act | fresh | 21 | I 306, II 408, III 527, IV 487, V 407 | 200-800 | PASS |
| Act boss fight, seconds, by act | fresh | 21 | I 36 s, **II 16 s**, **III 15 s**, **IV 10 s**, **V 18 s** | 30-90 s | FAIL |
| Continued Nightmare: power over threat, by act | continued | 14 | I 1.80, II 1.31, **III 1.99**, **IV 1.96**, **V 2.24** | 0.8-1.8 | FAIL |
| Continued Hell: power over threat, by act | continued | 14 | I 1.75, II 1.47, III 1.70, IV 1.24, V 1.31 | 0.8-1.8 | PASS |
| Continued: each difficulty's first act its hardest (its P/T less the lowest of II-V) | continued | 14 | **Nightmare +0.48 (I 1.80, II 1.31)**, **Hell +0.50 (I 1.75, IV 1.24)** | at most 0: Act I the lowest | FAIL |
| The returning player's power over threat against a fresh hero's, by act | replay, fresh | 14 | **I +593%**, **II +362%**, **III +292%**, **IV +120%**, **V +74%** | within 25% | FAIL |

4 PASS, 2 WARN, 18 FAIL. A value in bold is an act outside its target.

- **The near misses:** the build fills at 25:19, 41 s before the band (HOR-416's change). 1 kiting run in 21 dies with
  gear, where the band starts at 2.
- **The few passes:** level 10 at 1:45, kills a minute, the gearless run's deaths and continued Hell's power over
  threat.
- **The worst gaps:**
  - a returning player is 7 times a fresh hero in Act I;
  - a hero standing still in a continued Hell's Act I lives 4:23 (median), and 3 of 14 stand through all of Hell;
  - she is 23-28 levels over her monsters from Act II on.

## How it's measured

- **Power over threat** is curves.ts `actPace`, pacing.ts's P/T, against `targets.ts PT_ANCHOR`. That anchor is this
  baseline's fresh Normal Act I, 19.2 raw (19.15), so main's Act I reads 1.00. HOR-394's scale was hor414's 16.7, and its
  numbers read 0.87 times as much on this one.
- **Her level at a boss** is her level as the boss arrives: the last level-up she took by then.
- **Her level over her monsters** is each act's median minute (her level minus the field's monstats Level), not its
  last minute. Act V ends on Baal's Throne, whose last minute holds Lister's Minions (level 55) in one run and the
  Throne's Stygian Furies (35) in the next. hor414's runs mostly caught the Minions (+13). Today's mostly catch the
  Furies: 14 of the 20 that reached Act V, a median of +31 at the act's end. Its median minute reads +24.
- **The build full** counts a run that killed Baal without it as later than any. A run that died first is left out.
- **Standing still** is curves.ts `stood`: seconds from the act's start to her first death. "Stood to the end" means
  no death before Baal fell.
- **Frame time at the field's peak isn't a row.** The matrix steps the world with the ticker stopped, so its runs draw no
  frames, and its Chromes run WebGL on SwiftShader, three at once. `npm run perf:long` measures frames. The check
  prints the field's busiest act instead: 91 alive in Act I (the 90th percentile of its census, the median fresh run).

## The review's "Today" column

The review's numbers came from HOR-394's runs (hor414 on 1df05ff, hor383-continued, and its own on e2f7a44). Main has
moved since (HOR-414's Throne, HOR-416's chests), and the check pins each measure down. Every cell of the review's
table now holds this baseline's number:

| Row | Was | Now | Why it moved |
|---|---|---|---|
| Level at Andariel / Baal | 30 / 66-70 | 29 / 67 | As each arrives: 30 was Act I's end |
| Her level over her monsters | +18 to +28 | +13 to +28 | The median minute, not the act's end (above) |
| Level 10 at | 1:29 | 1:45 | Kiting with gear only; 1:29 pooled kiting and god runs |
| The build full | 19:18 (HOR-416: ~25:44) | 25:19 | HOR-416 is merged |
| First / last evolution | ~4:00 / by ~10:00 | 4:35 / Act II | Measured from the chest log |
| P/T, fresh Normal | 1.0-5.2 | 1.0-5.0 | Main's own Act I as 1 |
| P/T, without gear | 0.8-2.1 | 0.7-2.7 | Main's own Act I as 1; Act V is 2.7 |
| Lives a minute, Acts II-V | 0.07-0.26 | 0.05-0.12 | hor414's Act IV had 3 deaths in 14 runs; today 1 in 21 |
| Kiting runs that die | 3 of 14 / 10 of 21 | 1 of 21 / 10 of 21 | The same; the gearless run's is unchanged |
| Standing from Act I | 18 s | 19 s | |
| Standing from Act II on | Normal 1-3 min, Act V 5 of 14 survive; Hell Act V 10 of 14 | Normal II 14 of 14 dead within 3:00, V 8 of 14 (4 stand to Baal); continued Hell's Act I 0 of 14 within 90 s (3 stand to its end) | The check's arms: a continued Hell, not a fresh one's Act V |
| Melee's share | 0-19% | 1-22% | Fresh Normal alone |
| Monster hit | 11 → 18-26 | 11 → 19 (×1.7) | Act V over Act I |
| Kills a minute | 230-450 | 306-527 | Fresh Normal with gear, by act |
| Act boss fight | 24-56 s | 10-36 s | Fresh Normal with gear: only Andariel lasts 30 s |
| Continued P/T | 1.4-2.0 / 1.0-1.7 | 1.3-2.2 / 1.2-1.8 | On main's scale; neither difficulty's first act is its hardest |
| Returning player | above a fresh hero's | 1.7-6.9 times | Measured |
| Frame time | Act IV budget | not in the check | Above |
