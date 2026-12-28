# Phase-2's re-scope: Normal keeps live's fresh numbers

2026-10-17/18, the phase-2 integration branch. HOR-446's corrected yardstick (its comments of 17 Oct, evening): Normal is
the newcomer's, and its guard rail is live's `fresh` arm (a naked start that wears what she finds). `gearless` is a
stress check only. Nightmare and Hell are the geared veteran's, and HOR-530 tunes their bands on main. Phase-2 lost
38-50% of its fresh runs against live's ~14-29%. This brings Normal's fresh arm back to main's numbers, keeps phase-2's
feel (the thicker field, the swarm, the elites, `/players`), and moves the extra threat onto Nightmare and Hell rather
than deleting it.

## What phase-2 now holds

| Commit | What |
|---|---|
| 983389f | main merged in (HOR-490's `gearLevelRule = false`, HOR-511), pushed first |
| c4210f2 | HOR-454 merged: the field thickens across the run (`claude/hor-454-field-across-run` 1948706). Its changelog line moves from PENDING into `changes/HOR-454.json` |
| 179354d | HOR-458 merged: the swarm closes in (`claude/hor-458-swarm-closes-in` 72279a9). HOR-455's elite packs come in on the ring too. Its line goes into `changes/HOR-458.json` |
| 23e0fe7 | the re-scope (below) |
| 598da14 | this write-up |
| c38c956 | main merged in again: HOR-489 (the act's end a breather), HOR-418/419/430 (class fixes), HOR-515 (the matrix in Node; game powers through `Math.pow`, which HOR-457's two powers now follow), release 20261018.1 |
| d8f94ac | the re-scope's last knob: Normal's act bosses keep their own level (below, "After main came in") |

## The re-scope (23e0fe7)

Each knob acts on a fresh Normal run alone. Nightmare, Hell and every run continued past Baal keep phase-2's rules.

| Knob | phase-2 | Normal now | Nightmare / Hell |
|---|---|---|---|
| The field's hit share (`difficulty.ts HIT_SHARE_KEPT`, HOR-457) | 0.25 (D2's growing hit, most of it) | 1: main's share | unchanged: fresh starts the share in full, continued runs D2's hit in full |
| Where packs come in (`stage.ts fieldAngle`, HOR-458) | the emptiest side of the ring | a random angle all round her, as on main | the emptiest side |
| `/players`' top (`difficulty.ts NORMAL_MAX_PLAYERS`, HOR-453) | 6 | 4: life ×2.5 by the act's end, near the ×2.8 ramp it replaced | 6 |
| A boss's lead over her (`experience.ts NORMAL_LEAD`, HOR-456) | +5 (Terror Zones) | 0: it still meets her level | +5 |
| Act bosses rising to her level (`enemies.ts meetHerLevel`, HOR-456; d8f94ac) | yes | no: they fight at their D2 level, as on live; super uniques still rise | yes |

On Normal these stay as phase-2 has them: HOR-454's thicker field, HOR-458's run while chasing and D2's diminishing
Faster Run/Walk, HOR-455's elite packs and mods, `/players`' sawtooth, and super uniques rising to her level.

The changelog fragments now say what reaches players. HOR-456's line says named uniques meet her level, and act bosses only on Nightmare and Hell, up to 5 above. HOR-457's
Normal line is gone, because Normal's hit is main's again; it now reads that a continued run's Cow Level herd hits with
full strength. Both have their Korean.

## Before and after: the targeted arms (headless Chrome, 2 runs a class, on 23e0fe7)

`pacing-check.ts --arms fresh,gearless,continued,fresh-nightmare,fresh-hell --runs 2`, 70 runs a side, 0 errored, on
4-core cloud VMs. Each column is untouched code. The raw runs are kept on their own branches, git-ignored elsewhere:

- main: 85e4ae3, `claude/rescope-main-baseline`, `tools/harness/reports/rescope/main-85e4ae3`
- phase-2: 983389f, `claude/rescope-p2-baseline`, `…/p2-983389f`
- the re-scope: 23e0fe7, `claude/rescope-targeted-23e0fe7`, `…/rescope-23e0fe7`

P/T is against targets.ts PT_ANCHOR (19.2 raw).

### Normal, fresh: the guard rail

| Measure | Main 85e4ae3 | phase-2 983389f | **Re-scope 23e0fe7** | Target |
|---|---|---|---|---|
| Runs that die | 4 of 14 (29%): Acts I, IV ×3 | 7 of 14 (50%): I, III, IV ×5 | **3 of 14 (21%): I, II, IV** | 10-30%, and no worse than main |
| Deaths in the first 3 minutes | 0 of 28 | 0 of 28 | **0 of 28** | none |
| P/T, I / II / III / IV / V | 0.76 / 0.81 / 1.59 / 1.88 / 4.04 | 0.57 / 0.52 / 0.94 / 1.04 / 2.04 | **0.77 / 1.10 / 2.10 / 3.12 / 5.51** | 0.8-2.0 |
| Lives lost a minute, II / III / IV / V | 0.08 / 0.11 / 0.33 / 0.10 | 0.16 / 0.19 / 0.51 / 0.24 | **0.09 / 0.13 / 0.29 / 0.17** | 0.15-0.40 |
| Kills a minute, I-V | 203 / 330 / 379 / 377 / 336 | 158 / 242 / 476 / 435 / 444 | **229 / 478 / 767 / 775 / 803** | 200-800 |
| Level at Andariel / at Baal | 19 / 59 | 20 / 66 | **23 / 65** | 18-22 / 45-52 |
| The build full | never (3 of 14) | never (3 of 14) | **31:03 (9 of 14)** | 26:00-33:00 |
| The first evolution | 5:57 | 6:25 | **4:55** | from 10:00 |
| Act boss fight, s, I-V | 68 / 28 / 24 / 14 / 15 | 68 / 43 / 41 / 24 / 26 | **34 / 24 / 21 / 28 / 32** | 30-90 |
| Melee's share taken, I-V | 6 / 53 / 20 / 4 / 17% | 24 / 52 / 23 / 2 / 21% | **10 / 54 / 20 / 5 / 10%** | 25-50% |

### Normal, gearless (a stress check, not a guard rail)

| | Main | phase-2 | Re-scope |
|---|---|---|---|
| Runs that die | 11 of 14 (79%) | 13 of 14 (93%) | 13 of 14 (93%): 10 in Act IV |
| P/T, I-V | 0.73 / 0.54 / 0.75 / 0.86 / 2.14 | 0.52 / 0.35 / 0.44 / 0.63 / 1.24 | 0.71 / 0.52 / 0.61 / 0.64 / 2.65 |

### Nightmare and Hell, reported only (HOR-530 owns their bands)

| | Main | phase-2 | Re-scope |
|---|---|---|---|
| Continued: runs that die (acts, as the record numbers them) | 3 of 14 (9, 14, 15) | 4 of 14 (4, 4, 9, 9) | 6 of 14 (6, 9, 10, 14 ×3) |
| Continued Nightmare P/T, I-V | 1.50 / 1.02 / 1.28 / 1.08 / 1.61 | 0.97 / 1.25 / 1.90 / 1.10 / 1.43 | 1.52 / 1.48 / 1.81 / 1.34 / 1.67 |
| Continued Hell P/T, I-V | 1.16 / 1.07 / 1.16 / 1.08 / 0.94 | 1.14 / 0.88 / 1.30 / 1.31 / 1.03 | 1.50 / 0.88 / 0.84 / 0.72 / 1.99 |
| Fresh Nightmare (Normal's kit): dies / P/T I-V | 0 of 14 / 2.95 / 2.68 / 3.58 / 3.85 / 6.55 | 0 of 14 / 2.61 / 2.41 / 4.31 / 4.15 / 6.03 | 0 of 14 / 2.50 / 1.99 / 3.74 / 4.73 / 5.52 |
| Fresh Hell (Normal's kit): dies / P/T I-V | 0 of 14 / 2.05 / 1.64 / 2.48 / 3.52 / 5.66 | 2 of 14 / 1.43 / 1.92 / 2.98 / 3.96 / 6.69 | 2 of 14 / 1.36 / 1.60 / 2.53 / 3.24 / 3.51 |

The continued runs now die only on Nightmare and Hell (acts 6-14). That's where the ring's aim, `/players`' top of 6
and the bosses' +5 still act. The continued-Hell P/T dip in Acts III-IV and Act I being its hardest are HOR-530's to
judge.

## How the knobs were chosen: headless runs

The Node runner (`tools/harness/headless/run.ts`, HOR-513) plays the fresh arm's run (smart build, kiting, `--equip`,
Normal from Act I) about 15 times faster than the browser, 4 at a time on this VM. Its numbers match the browser's: on
main, 3 of 21 die with P/T 0.77 / 0.79 / 1.22 / 1.64 / 2.99, against the Mac's 3 of 21 at 0.79 / 0.71 / 1.05 / 1.73 /
3.43 (docs/balance/2026-10-17-red-gear-full.md). On phase-2, 9 of 21 die (43%), against the tickets' 38-43%. Seeds 1-3
are 21 runs; seeds 1-6 are 42. The runs, and the scripts that played and read them (`batch.sh`, `sum.ts`), are on
`claude/rescope-headless-runs` (2cc40d2), under `tools/harness/reports/rescope/headless`.

| Variant (each on the one above, from phase-2 + HOR-454 + HOR-458) | Runs | Die (by act I/II/III/IV/V) | P/T I / II / III / IV / V | Kills a minute I-V |
|---|---|---|---|---|
| main 85e4ae3 | 42 | 10 (24%) 1/2/2/5/0 | 0.77 / 0.76 / 1.23 / 1.63 / 3.06 | 207 / 328 / 431 / 386 / 400 |
| phase-2 983389f | 21 | 9 (43%) 1/0/1/7/0 | 0.54 / 0.55 / 0.80 / 1.00 / 1.96 | 190 / 290 / 368 / 375 / 394 |
| + HOR-454 + HOR-458 (179354d) | 21 | **15 (71%)** 5/0/3/6/1 | 0.69 / 0.67 / 0.94 / 1.21 / 2.48 | 173 / 423 / 706 / 674 / 690 |
| V1: hit share 1 on Normal | 21 | 8 (38%) 3/1/1/2/1 | 0.64 / 0.79 / 1.52 / 2.14 / 3.17 | 173 / 373 / 644 / 732 / 664 |
| V2: + random angles on Normal | 21 | 7 (33%) 1/3/0/3/0 | 0.57 / 0.71 / 1.24 / 2.22 / 4.23 | 163 / 378 / 602 / 636 / 631 |
| V3: + `/players` top 4 on Normal | 21 | 6 (29%) 1/1/1/3/0 | 0.68 / 0.75 / 1.45 / 1.64 / 3.20 | 177 / 373 / 533 / 606 / 608 |
| **V4: + bosses' lead 0 on Normal (23e0fe7)** | 42 | **10 (24%) 2/1/2/5/0** | **0.74 / 0.73 / 1.44 / 1.84 / 3.73** | 192 / 366 / 617 / 731 / 713 |
| V5: V4 + Normal floors trimmed (II 35→90 … V 50→105) | 42 | 10 (24%) 2/1/0/7/0 | 0.74 / 0.68 / 1.55 / 2.42 / 4.75 | 192 / 317 / 492 / 522 / 582 |
| V7: V4 + Normal's `/players` gives no experience | 42 | 15 (36%) 2/1/2/9/1 | 0.65 / 0.86 / 1.38 / 1.79 / 3.88 | 178 / 365 / 640 / 642 / 701 |

What killed the runs on each step:

- **phase-2 + HOR-454 + HOR-458.** Five Act I deaths at 5-6 minutes, among them all three Necromancers, to Ghouls and
  Black Rogues. These are HOR-458's runners, in the thicker field, packed on the emptiest side. Act IV's deaths were to
  Oblivion Knights' Bone Spirits (up to 271 a hit) and Inferno. Act III's were to the Council's lightning.
- **V1.** Restoring main's hit fixed Act IV. Act I still lost Druids and Necromancers to elite packs and archers in the
  first 5 minutes.
- **V2.** The deaths moved into Act II: Duriel at Terror Zones' level (36 against her 31) killed 3.
- **V3 and V4.** Lowering `/players`' top to 4 and the bosses' lead to 0 gave main's death count and main's acts of
  death. Act IV is the only real killer left, as on main: poison casters and Inferno.

## After main came in (c38c956, d8f94ac)

Main moved overnight: HOR-489, HOR-418/419/430, HOR-515 and release 20261018.1. Since HOR-515 the pacing check plays in
Node by default, about 8 minutes for 42 fresh runs on this VM, so the fresh arm got 63 runs a side.

| Fresh Normal, Node | Runs | Die (by act I/II/III/IV/V) | P/T I / II / III / IV / V | Kills a minute I-V |
|---|---|---|---|---|
| main 457961c | 63 | 15 (24%) 2/1/1/10/1 | 0.72 / 0.81 / 1.25 / 1.69 / 3.39 | 174 / 295 / 440 / 398 / 383 |
| phase-2 c38c956 (bosses at her level on Normal) | 63 | 20 (32%) 5/5/1/7/2 | 0.77 / 0.89 / 1.48 / 1.97 / 3.52 | 194 / 382 / 663 / 684 / 732 |
| V8a: bosses at her level − 3 | 42 | 17 (40%) 2/1/0/12/2 | 0.75 / 0.91 / 1.49 / 1.90 / 3.88 | 198 / 359 / 541 / 620 / 633 |
| **V8b: Normal's act bosses at their own level (d8f94ac)** | 63 | **19 (30%) 6/0/2/10/1** | **0.75 / 0.89 / 1.34 / 1.90 / 3.71** | 208 / 385 / 583 / 629 / 688 |

- **The noise is large.** V8a changed only the bosses' level, yet its Act IV deaths swung to 12 of 42 against
  c38c956's 4. A gap of 4-6 deaths in 42 runs is noise, and 30% against 24% at 63 runs a side is about one standard
  error.
- **The one repeated cost was Duriel.** With act bosses at her level, Duriel was in 5 of c38c956's Act II deaths
  (lead 0: 6 of 105 runs in Act II across 23e0fe7 and c38c956), against 1 of 63 on main. With act bosses at their own
  level, Act II lost none of 63. So d8f94ac keeps Normal's act bosses at their D2 level, as on live.
- **Act I's deaths are main's killers, a little more often.** They are Corrupt Archers and Quill Rats at 3-6 minutes,
  and once a random unique's pack at 1:12, an elite pack from HOR-455. HOR-458's archers now run to keep her in range;
  the chasers stay, as the parent asked.

### The parity flag

On phase-2 the full check's parity step reads 1 of 3 seeded runs the same to the bit in Chrome and Node (main: 3 of 3),
so `pacing-check.ts` exits 1.

- **Only the sprite tally differs.** The two runs part only at `perMinute[n].sprites`, the HOR-455 count of the field
  layer's display objects. Every gameplay value matches (diffed whole), so the numbers here are sound.
- **The cause.** `monsterAuras.ts overlayArt` loads an aura's overlay sheet on first use, in real time, while the harness
  steps the world.
- **Filed as HOR-632:** preload the seven sheets with the act's required demand.

## The full check: phase-2 d8f94ac against main 457961c

Every arm, `node tools/harness/pacing-check.ts` (Node, HOR-515), 196 runs a side, 0 errored, run once on the final
head:
- phase-2 d8f94ac: 84.5 minutes on this VM. The runs are on `claude/rescope-full-d8f94ac` (6d39571).
- main 457961c: played by a helper session. The runs are on `claude/rescope-main-full-457961c` (04ecd12).

The game is the same at 0de6175, which adds only this doc.

### The guard rails (docs/release.md: no row worse than live's)

| Row | Main 457961c | **phase-2 d8f94ac** | Verdict |
|---|---|---|---|
| Fresh: runs that die | 3 of 21 (14%): I, IV ×2 | **5 of 21 (24%): I, III, IV ×2, V** | in band (10-30%); 63-run samples 24% against 30%, about one standard error apart |
| Deaths in the first 3 minutes (fresh and gearless) | 1 of 42 | **0 of 42** | better |
| Standing still from Act I: median seconds to death | 70 s (12 of 14 past 60) | 67 s (13 of 14 past 60) | PASS on both |
| Standing still from Acts II / V: dead within 3:00 | 100% / 50% | 100% / 57% | no worse |
| Performance at the field's peak (117 alive, Act V) | not measured | not measured | **Mac only** (HOR-454's open gate) |

### Normal's other rows

| Row | Main | phase-2 | Target |
|---|---|---|---|
| Fresh P/T, I-V | 0.75 / 0.80 / 1.26 / 1.54 / 3.25 | 0.75 / 0.83 / 1.31 / 1.97 / 3.67 | 0.8-2.0 |
| Level at Andariel / at Baal | 20 / 60 | 22 / 65 | 18-22 / 45-52 |
| Kills a minute, I-V | 183 / 325 / 425 / 419 / 365 | 212 / 423 / 565 / 578 / 654 | 200-800 (PASS) |
| Lives lost a minute, II-V | 0.07 / 0.09 / 0.40 / 0.19 | 0.10 / 0.17 / 0.42 / 0.28 | 0.15-0.40 |
| Act boss fight, s, I-V | 62 / 27 / 26 / 18 / 21 | 23 / 19 / 22 / 25 / 24 | 30-90 |
| Melee's share taken, I-V | 11 / 31 / 10 / 2 / 8% | 9 / 21 / 28 / 6 / 11% | 25-50% |
| Gearless (stress only): die / P/T I-V | 13 of 21 / 0.69 / 0.56 / 0.69 / 0.79 / 1.52 | 19 of 21 / 0.65 / 0.56 / 0.61 / 0.56 / 2.77 | - |
| The returning player over a fresh hero, I-V | +554 / +328 / +290 / +221 / +119% | +532 / +359 / +319 / +131 / +99% | within 25% (dropped by HOR-490) |

- **Andariel dies in 23 s against main's 62.** HOR-456's `ACT_BOSS_LIFE` (0.4) was tuned for bosses at her level.
  Normal's act bosses now stay at their own level, so their fights run short.
- **She runs above main from Act IV,** as in the known gap below. Act IV's P/T reads 1.97 against 1.54.

### Nightmare and Hell, reported only (HOR-530 owns their bands)

| Arm | Main: die / P/T I-V | phase-2: die / P/T I-V |
|---|---|---|
| Continued Nightmare | 0 of 14 / 1.44 / 1.36 / 1.58 / 1.40 / 1.50 | 5 of 14 (acts 9, 10, 10, 12, 13) / 1.08 / 1.02 / 1.39 / 1.45 / 1.53 |
| Continued Hell | (same runs) / 1.21 / 0.89 / 1.14 / 1.20 / 1.07 | (same runs) / 0.87 / 0.83 / 0.86 / 1.03 / 1.04 |
| Continued: Act I its difficulty's hardest | Nightmare +0.08, Hell +0.31 | Nightmare +0.06, Hell +0.05 |
| Standing still in a continued Hell's Act I: dead within 1:30 | 0 of 13 (median 6:45) | 1 of 10 (median 4:11) |
| Fresh Nightmare, Normal's kit | 0 of 14 / 3.08 / 1.82 / 4.59 / 4.86 / 8.02 | 0 of 14 / 2.42 / 2.33 / 3.58 / 4.31 / 5.93 |
| Fresh Hell, Normal's kit | 0 of 14 / 1.91 / 1.33 / 2.47 / 2.53 / 5.99 | 2 of 14 / 1.86 / 2.00 / 3.53 / 4.97 / 6.87 |
| Fresh Nightmare, naked | 3 of 14 / 0.46 / 0.76 / 1.44 / 1.60 / 3.26 | 5 of 14 / 0.41 / 0.72 / 1.45 / 2.19 / 3.00 |
| Fresh Hell, naked | 8 of 14 / 0.31 / 0.67 / 1.23 / 2.06 / 4.10 | 13 of 14 / 0.18 / 0.58 / 1.03 / 2.10 / 4.09 |
| Fresh Hell, endgame kit | 1 of 14 / 1.87 / 1.56 / 2.39 / 3.63 / 5.22 | 1 of 14 / 1.54 / 1.63 / 2.50 / 3.48 / 5.04 |

The extra threat now sits where the re-scope put it. A continued hero dies 5 times in 14 (main: none), all in Nightmare's
Acts IV-V and Hell. The fresh hard starts are harder in their first acts, and continued P/T is inside its 0.8-1.8 band
in every act. The continued deaths are the first thing the playtest's continued Nightmare (HOR-459) will meet, and
they're HOR-530's to weigh.

The parity flag repeats here: 1 of 3, the sprite tally only (HOR-632).

## Decided (delegated design call)

**The call.** With deaths back to main's, she is stronger than main from Act III on: browser P/T 2.10 / 3.12 / 5.51
against main's 1.59 / 1.88 / 4.04, and level 23 at Andariel against 19. The parent session, standing in for the user
overnight, chose (B): trim Normal's thicker field if, headless, that kept deaths at or below main's, brought Acts
III-V P/T within about 10% of main's (1.23 / 1.63 / 3.06) and put Act V's kills back inside 200-800. Failing that, (A):
keep the re-scope and record the gap.

**What the runs said: (A).**

- **Trimming the floors (V5) raises P/T.** It reached 1.55 / 2.42 / 4.75: a thinner field is less threat, and her power
  barely drops. Act V's kills do come down to 582. Deaths stayed at 10 of 42.
- **Taking `/players`' experience off on Normal (V7) costs lives without moving P/T.** She leaves Act I at level 22
  against 24, but 15 of 42 die (9 in Act IV), and P/T is 1.38 / 1.79 / 3.88.
- **Why neither lever works.** The late-Normal gap is in the power metric itself (her damage over the field's
  arriving life). Neither the field's size nor her level moves it without costing deaths.

**The known gap, for phase 3 (the hero in D2's units) and the playtest (HOR-459) to judge:**

- Acts III-V P/T is 15-25% over main's (headless, 42 runs) or 30-65% (browser, 14 runs).
- Level 23 at Andariel (main 19, target 18-22) and 65 at Baal (main 59, target 45-52).
- Act V's kills are 803 a minute in the browser, just past the band's 800. Headless, 42 runs, they are 713.
- On the final head (d8f94ac, full check, 21 runs) the gap is smaller.
  - P/T: 0.75 / 0.83 / 1.31 / 1.97 / 3.67 against main 457961c's 0.75 / 0.80 / 1.26 / 1.54 / 3.25. Acts I-III are within
    noise; Act IV is +28%, Act V +13%.
  - Level 22 at Andariel (main 20) and 65 at Baal (main 60).
  - Act V's kills: 654.

A second delegated-style call, made here within the parent's "don't wait for me again": Normal's act bosses keep their
own level (d8f94ac), for the Act II deaths to Duriel. That's in "After main came in" above.

## Not done here

- **Performance at the thicker field's peak.** HOR-454's frame-time gate still needs the Mac: `desktop.ts --target
  chrome` and `--target app`, and `longrun.ts --throttle 4 --weak 40` at Act V. The harness steps the world with the
  ticker stopped, so it draws no frames.
- **Nightmare and Hell bands** are HOR-530's, on main. The continued arm's 5 of 14 deaths (main: none) are the row to
  weigh first.
- **The pacing check's parity flag** (HOR-632): the sprite tally only, from the aura overlays' lazy load.
- **Normal's act boss fights run short** (Andariel 23 s against main's 62). `ACT_BOSS_LIFE` was tuned for bosses at her
  level. A Normal-only factor near main's lengths would be a small follow-up, if the playtest finds the bosses soft.
