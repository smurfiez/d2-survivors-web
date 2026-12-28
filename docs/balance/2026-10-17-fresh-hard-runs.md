# Fresh Nightmare and Hell runs since today's builds (HOR-483)

2026-10-17. Players report that a fresh Nightmare or Hell run (level 1, one skill, the menu's start) has been near
impossible since today's builds. Three of today's changes meet there: no experience lead (HOR-450), gear that works only
from its Required Level (HOR-451), and D2's monster resistances (HOR-449). No arm of the pacing check played a fresh hard
run, so nothing caught it. This adds five such arms, measures main on them, and measures a lead given back to fresh hard
runs alone. **No lead fits every arm. The lead is 12 (`experience.ts FRESH_HARD_LEAD`): see "The decision".**

## The arms

`tools/harness/targets.ts`: full kiting runs from Act I with `--equip` (she wears what she finds), 2 runs a class, 14 an
arm. They differ by the hero who comes in:

| Arm | Her start | matrix.ts |
|---|---|---|
| fresh-nightmare | the returning player: a finished Normal's gear and Charsi's ranks (the `--replay` arm's kit) | `--difficulties nightmare --equip --carry replay` |
| fresh-hell | the same kit on Hell | `--difficulties hell --equip --carry replay` |
| fresh-nightmare-naked | nothing: no carried gear, no Charsi ranks | `--difficulties nightmare --equip --bare` |
| fresh-hell-naked | the same on Hell | `--difficulties hell --equip --bare` |
| fresh-hell-endgame | a finished Hell's gear (Hell's last minutes' rares, `carryOver.ts ENDGAME`) and a finished Normal's ranks | `--difficulties hell --equip --carry endgame` |

- **Rows**, for each arm: power over threat by act (band 0.8-2.0), runs that die (10-30%), her level at 3:00, 6:00 and
  12:00 (reported, no band), and, but for the naked arms, her carried gear's wait for her level: each item worn from the
  run's start, from then to the level-up that switches it on, pooled over the runs, its median (at most 6:00; one never on
  counts as later than any, one taken off still waiting is left out).
- **`--carry replay`** (new): `carryOver.ts`'s kit `'replay'` is `CARRY.nightmare` on either difficulty. Hell's default
  `?carry` is a finished Nightmare's gear with every rank; the ticket's arm is the returning player's.
- **`--arms a,b`** (new) plays those arms alone, as the full check does:
  `node tools/harness/pacing-check.ts --arms fresh-nightmare,fresh-hell,fresh-nightmare-naked,fresh-hell-naked,fresh-hell-endgame`
  (70 runs, 33-76 minutes at `--workers 3` depending on the machine's load). `--quick` is still fresh Normal alone.
- **The endgame arm's gear doesn't stay on.** The harness wears the item that gives most once on, so as she finds gear
  that works she swaps the red Hell items off: of 65 carried items on main, 39 were never on and most of those came off
  for found ones. It plays a player who swaps, not one who keeps the red set on.

## The steps

The lead goes where a fresh hard run's experience level is computed: `experience.ts experienceLevel` gives
`monsterLevel` (Normal's area level by the run's clock) plus `FRESH_HARD_LEAD` on a fresh Nightmare or Hell run, and
nothing changes on Normal or in a continued run. Each step is the five arms (`--workers 3 --max-load 16 --port-from 18600
--url http://localhost:5471/`). Main is `525bdd3` plus the arms; the step runs played on `d154de5` with the lead in the
working tree. At 12, one fresh-nightmare run (an Assassin) hung past matrix.ts's 25 real minutes on a loaded machine and
is left out (13 runs).

**Runs that die** (band 10-30%):

| Arm | Main (no lead) | 12 | 18 |
|---|---|---|---|
| fresh-nightmare | **0 of 14** | **0 of 13** | **0 of 14** |
| fresh-hell | 3 of 14 (21%) | **0 of 14** | **0 of 14** |
| fresh-nightmare-naked | **8 of 14 (57%)** | 4 of 14 (29%) | 3 of 14 (21%) |
| fresh-hell-naked | **13 of 14 (93%)** | **13 of 14 (93%)** | **9 of 14 (64%)** |
| fresh-hell-endgame | **8 of 14 (57%)** | 3 of 14 (21%) | 2 of 14 (14%) |

**Power over threat, Acts I / II / III / IV / V** (band 0.8-2.0):

| Arm | Main (no lead) | 12 | 18 |
|---|---|---|---|
| fresh-nightmare | 0.96 / 0.86 / **2.36** / **3.07** / **4.71** | 1.70 / 1.66 / **3.12** / **4.32** / **6.92** | 1.78 / 1.62 / **3.63** / **3.91** / **7.27** |
| fresh-hell | **0.44** / **0.51** / 0.90 / 1.56 / **2.10** | **0.70** / **0.78** / 1.12 / 1.93 / **2.87** | 1.13 / 1.03 / 1.94 / **2.56** / **4.03** |
| fresh-nightmare-naked | **0.30** / **0.39** / 0.86 / 1.69 / **3.31** | **0.40** / **0.67** / 1.43 / **2.59** / **3.91** | **0.44** / 0.87 / 1.91 / **2.13** / **4.01** |
| fresh-hell-naked | **0.08** / **0.07** / **0.18** / **0.62** / 0.91 | **0.09** / **0.28** / 1.02 / **3.02** / **3.41** | **0.11** / **0.38** / 1.27 / **2.29** / **4.13** |
| fresh-hell-endgame | **0.41** / **0.39** / **0.55** / 0.99 / **2.91** | **0.53** / **0.50** / 0.84 / 1.35 / **3.33** | **0.65** / **0.60** / 1.41 / **2.07** / **3.54** |

**Her level at 3:00 / 6:00 / 12:00** (median of the runs still playing):

| Arm | Main (no lead) | 12 | 18 |
|---|---|---|---|
| fresh-nightmare | 16 / 20 / 30 | 24 / 32 / 40 | 27 / 37 / 45 |
| fresh-hell | 16 / 21 / 30 | 25 / 33 / 40 | 28 / 37 / 45 |
| fresh-nightmare-naked | 14 / 19 / 29 | 19 / 30 / 38 | 22 / 32 / 43 |
| fresh-hell-naked | 12 / 16 / 27 | 9 / 25 / 39 | 12 / 21 / 42 |
| fresh-hell-endgame | 17 / 21 / 30 | 21 / 32 / 40 | 20 / 36 / 44 |

**Her carried gear's wait** (median; at most 6:00):

| Arm | Main (no lead) | 12 | 18 |
|---|---|---|---|
| fresh-nightmare | **8:19** (2 of 94 never on) | 3:00 | 2:48 |
| fresh-hell | **7:49** (4 of 95 never on) | 3:06 | 2:55 |
| fresh-hell-endgame | **never** (39 of 65 never on) | **18:50** (8 of 58) | **21:04** (11 of 67) |

The winners' level at Baal: 60-61 on main, 67-68 at 12, 71-72 at 18. Lead 6 wasn't measured: the trend already settles
whether one lead fits (below).

## What it comes to

**No single lead puts every arm in its band**, and the reason differs by arm:

- **The returning player in Nightmare is too easy at every lead, the lead only adds to it.** On main she already wins
  14 of 14 with Acts III-V at 2.36-4.71. That is `difficulty.ts TAKEN`'s softened Nightmare against a finished Normal's
  kit, the "level-1 monsters" HOR-465 retires, not the experience rule. On Hell the same kit is in band on main (21%
  deaths) but its gear waits 7:49; from 12 her gear is on by about 3:00 and she never dies.
- **The naked Hell hero's wall is Hell's Act I, not experience.** 10 of her 13 deaths on main are in Act I, and at every
  lead the same classes barely kill there: an Amazon 0-14 kills a minute with Magic Arrow, a Paladin 2-60, a Sorceress 1-32,
  where fresh Normal's Act I is about 300. A hero who doesn't kill gets nothing from a lead, and her level at 3:00 doesn't
  move with it (12 on main, 9 at 12, 12 at 18). Those that do kill still die there: 4 of the 6 Necromancer runs, at 81-144
  kills a minute, fell in Act I at levels 14-33 to its uniques and the Corrupted Rogues' arrows. At 18, 9 of 14 die, 7 of
  them in Act I. Her wall is Act I's life and hits against a level-1 hero with one skill and no gear (`TAKEN`'s share, and from
  HOR-449 Hell's resistances), which the lead can't reach and the ticket leaves alone.
- **Where the lead works:** from 12 the naked Nightmare (57% → 29%) and the endgame Hell (57% → 21%) come into the
  deaths band, and the returning player's gear is on within the 6-minute band on both difficulties (3:00 and 3:06). At 18
  they go further (21%, 14%, 2:48, 2:55) and Hell's naked deaths fall to 64%, at the cost of the returning player:
  Nightmare's Act V 7.27, Hell's IV-V 2.56 and 4.03, nobody dies.
- **A floor on the penalty** (a fresh hero keeps at least some share of a kill however far she stands above Normal's area
  level) acts as a lead does on a hero who is killing, and does nothing for one who isn't, so it wouldn't move the naked
  Hell arm either. It isn't built.

## The decision: 12

`FRESH_HARD_LEAD = 12`, on fresh Nightmare and Hell runs only (`experience.ts experienceLevel`). Normal and the continued
run read no lead, as HOR-450 left them.

- **Why 12:** it is the smallest lead that fixes what a lead can fix. The naked Nightmare comes into the deaths band
  (57% → 29%), and so does the Hell hero in red gear (57% → 21%). The returning player's carried gear is on by 3:00 in
  Nightmare and 3:06 in Hell, where it waited 8:19 and 7:49. 18 does a little more for those arms (21%, 14%, 2:48, 2:55)
  and takes the returning player's Hell out of its P/T band in Acts IV and V (2.56, 4.03), where 12 keeps Acts I-IV at
  0.70-1.93.
- **What it costs:** nobody with the returning player's kit dies at 12 (0 of 13 in Nightmare, 0 of 14 in Hell), and her
  Nightmare, out of band on main already (Acts III-V 2.36-4.71), goes further (3.12-6.92). That is `difficulty.ts
  TAKEN`'s softened Nightmare against a finished Normal's kit, which HOR-465 (phase 4) retires, not the lead's to fix.
- **What it doesn't fix:**
  - **The naked Hell hero's killing power in Act I.** She dies in 13 of 14 runs at 12, 11 of them in Act I, at the same
    few kills a minute for most classes as on main. A ticket of its own takes it.
  - **The naked Amazon's Magic Arrow.** At level 1 with no bow she kills 0-14 a minute in Hell's Act I and 1-5 in
    Nightmare's, at every lead, and every naked Nightmare Amazon is level 2 at 3:00.
- **Re-measure the lead** with these five arms (`--arms
  fresh-nightmare,fresh-hell,fresh-nightmare-naked,fresh-hell-naked,fresh-hell-endgame`) when HOR-490 (red gear working
  at part of its power) or HOR-420 (the first pick, and Hell's second pick when the first is fire) lands: both change what
  a fresh hard run's hero has in her first minutes, so the lead that fits may move.

## Normal, unchanged

The lead is read only off Normal and outside a continued run, so fresh Normal and the continued run play main's code. The
quick check on the lead (`node tools/harness/pacing-check.ts --quick --workers 3 --max-load 16 --port-from 18600 --url
http://localhost:5471/`, fresh Normal, one run a class), 7 runs in 7.6 minutes on `085322c` plus the lead. The committed
baseline (3b4b4f1) predates HOR-450, so its Main column has the old 18-level lead everywhere; the columns to read it
against are today's main as the HOR-450 and HOR-448/449 full checks measured it (21 runs each,
[2026-10-17-experience-lead.md](2026-10-17-experience-lead.md), [2026-10-17-hell-rules.md](2026-10-17-hell-rules.md)):

| Measure | Quick, lead 12 (7) | HOR-450 at 0 (21) | HOR-448/449 (21) | Baseline 3b4b4f1 (21) |
|---|---|---|---|---|
| Level at Andariel | 19 | 19 | 27 | 29 |
| Level at Baal | 59 | 60 | 68 | 67 |
| Her level over her monsters, I-V | +8 / +11 / +11 / +18 / +14 | +9 / +11 / +11 / +18 / +14 | +12 / +23 / +26 / +28 / +24 | +13 / +23 / +26 / +28 / +24 |
| Level 10 at | 1:40 | 1:52 | 1:40 | 1:45 |
| Power over threat, I-V | 0.81 / 0.84 / 1.84 / 1.96 / 4.94 | 0.82 / 0.79 / 1.38 / 1.93 / 3.48 | 0.95 / 1.17 / 2.28 / 2.30 / 4.43 | 1.00 / 1.08 / 1.75 / 2.82 / 4.98 |
| Runs that die, with gear | 2 of 7 | 3 of 21 | 3 of 21 | 1 of 21 |
| Kills a minute, I-V | 188 / 381 / 400 / 413 / 359 | 209 / 331 / 495 / 479 / 437 | 270 / 431 / 573 / 524 / 446 | 306 / 408 / 527 / 487 / 407 |

(The HOR-448/449 check ran on a branch without HOR-450, so its levels are the old lead's.) Her levels are HOR-450's to
the level: no lead reaches Normal. P/T and kills move within what 7 runs against 21 move by (Act V's P/T is 3.48 and
4.43 in the two 21-run checks).

## The runs

`tools/harness/reports/hor483-lead12` (the five arms at 12) is kept in the worktree, ignored by the repository; main's,
18's and the quick check's runs are removed.
