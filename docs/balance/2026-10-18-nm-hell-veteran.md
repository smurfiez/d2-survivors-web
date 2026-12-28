# Nightmare and Hell for the geared veteran (HOR-530)

2026-10-18. Gear works at any level again (HOR-490, `items.ts gearLevelRule = false`), so a hero who brings her kit
into Nightmare or Hell has all of it from level 1. HOR-446's corrected yardstick: **Normal is the newcomer's** (the
`fresh` arm, unchanged), **Nightmare is tuned for a hero with Normal's gear, Hell for one with Nightmare's**: hard but
beatable, dying sometimes. Based on main `76234e8`; not phase-2 (no elite, `/players` or density change).

**What changed:** fresh Nightmare and Hell runs (the menu's start for a class without a saved hero) take more of D2's
jump, their monsters hit in full, and their act bosses stand longer. Continued runs and saved-hero starts are unchanged: they were already in their
bands on main. A standing hero in Hell still lives for minutes: that needs phase-2 (see "Not landed").

## The arms

`node tools/harness/pacing-check.ts --arms … --runs 2` (2 runs a class, 14 an arm), `--workers 2-3` on a 4-core cloud
VM. The bands (`tools/harness/targets.ts`, new in this ticket for the geared arms): power over threat (P/T) 1.0-1.6 in
every act, 10-25% of runs die, act bosses 30-90 s, a standing hero dead within 1:30 in Hell.

| Arm | Her start | Notes |
|---|---|---|
| fresh | fresh Normal, naked, wears what she finds | Normal's guard rail |
| continued | the fresh arm's Act V, then CONTINUE TO NIGHTMARE and on to Hell | P/T and bosses by each difficulty's act, deaths past Normal |
| saved-hero | **new** (HOR-465's start): the fresh arm's Act V, END THE RUN at Baal's screen, then the menu's Nightmare start as the hero who beat him, and the same into Hell (`matrix.ts --saved 2`) | the hero as Baal fell, Charsi's Resurrects again, the gear the class wears |
| afk-hell | continued, standing still from Hell's Act I | |
| fresh-nightmare, fresh-hell | level 1 with a finished Normal's gear and Charsi's ranks (`--carry replay`) | |
| fresh-hell-endgame | level 1 in a finished Hell's gear (the stash veteran) | may feel strong, Hell should still bite |
| fresh-nightmare-naked, fresh-hell-naked | level 1, no gear, no ranks | not a target: reported |

The saved-hero arm plays the menu's own path (`Game.startRun` → `snapshotRun` → `restoreRun(…, { onward })`): its
records show the kills starting over at each start, as a new run's do. The balance probe keeps the run's record across
the start, as a continued run's (`balanceProbe.ts`).

## Main (the baseline)

`tools/harness/reports/hor530-base`, played on `4426b1a` (main plus the saved-hero arm; no game change).

| Measure | Main | Band |
|---|---|---|
| Continued Nightmare: P/T by act | 1.52 / 1.45 / 1.60 / 1.34 / 1.43 | 1.0-1.6 |
| Continued Hell: P/T by act | 1.17 / **0.78** / **0.89** / 1.03 / 1.33 | 1.0-1.6 |
| Continued: runs that die past Normal | 7% (1 of 14) | 10-25% |
| Continued Nightmare: act bosses, s | 80 / 78 / **96** / 78 / **112** | 30-90 |
| Continued Hell: act bosses, s | 34 / 43 / 38 / **17** / 60 | 30-90 |
| Saved hero Nightmare: P/T by act | 1.07 / 1.14 / 1.43 / 1.12 / 1.15 | 1.0-1.6 |
| Saved hero Hell: P/T by act | **0.84** / **0.78** / **0.93** / 1.18 / 1.35 | 1.0-1.6 |
| Saved hero: runs that die past Normal | 14% (2 of 14) | 10-25% |
| Saved hero Nightmare: act bosses, s | 63 / **104** / **94** / 59 / 81 | 30-90 |
| Saved hero Hell: act bosses, s | 61 / **22** / 41 / **14** / **95** | 30-90 |
| Standing still in a continued Hell's Act I: dead within 1:30 | **0 of 14** (median 10:32, 2 stood to the end) | all |
| Fresh Nightmare: P/T by act | **3.04 / 2.99 / 3.64 / 3.97 / 4.63** | 1.0-1.6 |
| Fresh Nightmare: runs that die | **0 of 14** | 10-25% |
| Fresh Hell: P/T by act | **2.08 / 1.71 / 2.77 / 3.03 / 5.46** | 1.0-1.6 |
| Fresh Hell: runs that die | **0 of 14** | 10-25% |
| Fresh Hell, endgame: P/T by act | **2.05** / 1.51 / **3.22 / 3.31 / 5.35** | 0.8-2.0 |
| Fresh Hell, endgame: runs that die | **0 of 14** | 10-30% |

- **The veteran who goes on (continued, saved hero) was already where the yardstick wants him.** Nightmare's P/T is in
  band in every act, Hell's at or just under its floor, and 1-2 of 14 die. HOR-462's Hell life 0.9 → 1.0 would push
  Hell's P/T further under (by about 172^0.1, 1.7 times Act I's life), so it isn't taken. `CONTINUED_TAKEN` is unchanged.
- **The fresh hard start with a kit was the slack:** 1.7-5.5 times main's Act I power over threat, rising through the
  acts, no run dying, act bosses down in 7-32 s. `TAKEN` softened D2's jump for a level-1 hero (0.25 of it, in log space),
  and Normal's `monsterHitShare` cut her monsters' hits to 40-55% from Act III on, while a continued run's hit in full.
  With gear at any level she outlevels it all.

## The steps

Each step changes `difficulty.ts TAKEN` (fresh Nightmare and Hell only; Normal and continued runs never read it). Step
1 on adds the full hit (`enemies.ts`: no `monsterHitShare` on Nightmare and Hell, as a continued run's). Experience keeps
life's share (HOR-364). Probes at 1 run a class (7 runs) came first: TAKEN 0.3 left Nightmare's P/T at 2-12 and no
deaths, and 0.5 without the full hit still at 2-10 by Acts III-V, as the extra experience levelled her past the extra
life. The steps below are 14 runs each.

**Fresh Nightmare** (Normal's kit):

| Step | life / damage | P/T by act | Runs that die | Level at 3:00 / 6:00 / 12:00 |
|---|---|---|---|---|
| Main | 0.25 / 0.25 | 3.04 / 2.99 / 3.64 / 3.97 / 4.63 | 0 of 14 | 27 / 32 / 40 |
| 1 | 0.5 / 0.5 | 1.63 / 1.32 / 1.68 / 1.50 / 1.89 | 0 of 14 | 28 / 33 / 41 |
| 2 | 0.55 / 0.6 | 1.23 / 1.21 / 1.54 / 1.77 / 1.71 | 0 of 14 | 29 / 34 / 42 |
| **3** | **0.5 / 0.75** | **0.99 / 0.91 / 1.47 / 1.52 / 1.74** | **1 of 14** | 29 / 34 / 41 |

Life and damage both cut P/T; only damage ends runs. A hero with Charsi's ranks carries revives, so a run ends only to
hits that come faster than they do: Nightmare's bite moved from life to hit at step 3.

**Fresh Hell** (Normal's kit) and **Fresh Hell, endgame** (a finished Hell's gear):

| Step | life / damage | Fresh Hell P/T | dies | Endgame P/T | dies |
|---|---|---|---|---|---|
| Main | 0.25 / 0.25 | 2.08 / 1.71 / 2.77 / 3.03 / 5.46 | 0 of 14 | 2.05 / 1.51 / 3.22 / 3.31 / 5.35 | 0 of 14 |
| 1 | 0.45 / 0.5 | 0.75 / 0.49 / 0.73 / 0.93 / 0.87 | 3 of 14 | - | - |
| 3 | 0.4 / 0.5 | 0.80 / 0.65 / 0.81 / 0.85 / 0.98 | 2 of 14 | 0.90 / 0.57 / 0.87 / 0.85 / 1.16 | 2 of 14 |
| 4 | 0.33 / 0.5 | 1.12 / 0.73 / 1.11 / 1.06 / 1.42 | 0 of 14 | 1.27 / 0.64 / 1.12 / 1.12 / 1.41 | 0 of 14 |
| 5 | 0.33 / 0.55 | 0.71 / 0.48 / 0.70 / 0.93 / 1.15 | 1 of 14 | 1.04 / 0.68 / 0.82 / 0.97 / 1.62 | 0 of 14 |
| **6** | **0.36 / 0.5** | **0.90 / 0.83 / 1.10 / 1.33 / 1.87** | **2 of 14** | **1.01 / 0.65 / 1.14 / 1.19 / 1.66** | **1 of 14** |

- **The noise:** steps 4 and 5 differ by a twentieth of the damage share and read 0.71-1.12 for the same act. At 14
  runs, P/T moves about ±20-25% between samples and deaths ±1-2 runs. The pooled deaths go by Hell's life share: 4 of
  28 at 0.4, 1 of 56 at 0.33.
- **Hell's yardstick is Nightmare's gear.** These arms carry Normal's kit and Hell's; on main the two played alike (the
  endgame kit's harness swaps red items off for found ones, HOR-483). A Nightmare-geared hero falls between them, so
  Hell is set where both sit about 1: 0.36.
- **Act II reads low on every arm**, fresh Normal included (0.67-0.75 on main). It's the act's shape, not a share's.

**Step 7: the act bosses.** With step 3's Nightmare and step 6's Hell, a fresh hard run's act bosses still fell in
11-31 s (the median, by act; 7-32 s on main). A continued run's come with 4 times their life (`CONTINUED_BOSS`)
because its hero has a full build; a fresh hard hero has her kit, so hers now come with 3 times
(`difficulty.ts FRESH_HARD_BOSS`, `enemies.ts`), the doom's grace left as the difficulty's.

| Arm | Act bosses, s: main | step 3 / 6 | **step 7** | P/T, step 7 | dies, step 7 |
|---|---|---|---|---|---|
| fresh-nightmare | 16 / 15 / 14 / 13 / 16 | 27 / 15 / 18 / 11 / 13 | **70 / 66 / 58 / 34 / 55** | 1.15 / 1.02 / 1.15 / 1.08 / 1.26 | 1 of 14 |
| fresh-hell | 20 / 22 / 10 / 7 / 11 | 27 / 25 / 20 / 11 / 20 | **77 / 58 / 36 / 16 / 47** | 0.80 / 0.68 / 0.90 / 1.20 / 1.72 | 0 of 14 |
| fresh-hell-endgame | 23 / 32 / 16 / 9 / 15 | 31 / 25 / 21 / 11 / 19 | **51 / 47 / 37 / 16 / 46** | 1.07 / 0.77 / 1.05 / 1.10 / 1.34 | 0 of 14 |

Hell's Diablo still falls in about 16 s: his fight is short on every arm, continued ones included (17-22 s). Step 7's
Hell deaths (0 of 14 on both) against step 6's (2 and 1 of 14) on the same shares are the noise above: pooled, 2 of
28 and 1 of 28.

## The result

The final code is `e22ac6a`: `TAKEN` life 0.5 on Nightmare and 0.36 in Hell, damage 0.75 and 0.5 (now one a
difficulty), experience life's; fresh Nightmare and Hell monsters hit in full; their act bosses at 3 times their life.

| Measure | Main | **HOR-530** | Band |
|---|---|---|---|
| Fresh Nightmare: P/T by act | 3.04 / 2.99 / 3.64 / 3.97 / 4.63 | **1.15 / 1.02 / 1.15 / 1.08 / 1.26** | 1.0-1.6 |
| Fresh Nightmare: runs that die | 0 of 14 | **1 of 14 (7%)** | 10-25% |
| Fresh Nightmare: act bosses, s | 16 / 15 / 14 / 13 / 16 | **70 / 66 / 58 / 34 / 55** | 30-90 |
| Fresh Hell: P/T by act | 2.08 / 1.71 / 2.77 / 3.03 / 5.46 | **0.80 / 0.68 / 0.90 / 1.20 / 1.72** | 1.0-1.6 |
| Fresh Hell: runs that die | 0 of 14 | **0 of 14** (2 of 14 at step 6, same shares) | 10-25% |
| Fresh Hell: act bosses, s | 20 / 22 / 10 / 7 / 11 | **77 / 58 / 36 / 16 / 47** | 30-90 |
| Fresh Hell, endgame: P/T by act | 2.05 / 1.51 / 3.22 / 3.31 / 5.35 | **1.07 / 0.77 / 1.05 / 1.10 / 1.34** | 0.8-2.0 |
| Fresh Hell, endgame: runs that die | 0 of 14 | **0 of 14** (1 of 14 at step 6) | 10-30% |
| Fresh Hell, endgame: act bosses, s | 23 / 32 / 16 / 9 / 15 | **51 / 47 / 37 / 16 / 46** | 30-90 |
| Fresh hard: her level at 3:00 / 6:00 / 12:00 | 27-29 / 32-33 / 40-41 | 29-30 / 34 / 41-42 | reported |
| Continued Nightmare: P/T by act | 1.52 / 1.45 / 1.60 / 1.34 / 1.43 | 1.47 / 1.05 / 1.28 / 1.36 / 1.23 | 1.0-1.6 |
| Continued Hell: P/T by act | 1.17 / 0.78 / 0.89 / 1.03 / 1.33 | 1.09 / 0.92 / 0.89 / 0.96 / 0.96 | 1.0-1.6 |
| Continued: runs that die past Normal | 1 of 14 | 0 of 14 | 10-25% |
| Continued: act bosses, s, Nightmare / Hell | 80-112 / 17-60 | 72-99 / 22-122 | 30-90 |
| Fresh Normal: Andariel / Baal level | 19 / 60 | 19 / 60 | 18-22 / 45-52 |
| Fresh Normal: P/T by act | 0.78 / 0.67 / 1.10 / 1.52 / 3.74 | 0.75 / 0.75 / 1.23 / 1.89 / 3.52 | 0.8-2.0 |
| Fresh Normal: runs that die | 4 of 14 (29%) | 3 of 14 (21%) | 10-30% |
| Fresh Normal: act bosses, s | 66 / 36 / 30 / 21 / 17 | 61 / 28 / 23 / 13 / 20 | 30-90 |
| Fresh Normal: kills a minute | 208 / 303 / 471 / 378 / 409 | 207 / 303 / 484 / 471 / 447 | 200-800 |

- **Normal is unchanged.** No line of this ticket runs on Normal (`TAKEN`, the hit and `FRESH_HARD_BOSS` all go by a
  difficulty other than Normal), and its fresh arm, played again (`hor530-final/fresh`, on step 6's code, whose Normal
  is the final one), reads the same within noise: the same levels at Andariel and Baal, a run's difference in deaths.
- **Continued runs are unchanged** too: they read `CONTINUED_TAKEN` and `CONTINUED_BOSS` and already hit in full. The
  continued arm played again (`hor530-final/continued`, on `d3a46c1`, whose continued path is the final one) is the
  measure of the noise on that arm: 1.05-1.47 against 1.34-1.60 in Nightmare, 0 deaths against 1. The saved-hero and
  afk-hell arms take the same path and weren't played again.
- **Fresh Nightmare** is in band in every act; its deaths sit one run under the band's floor (a WARN).
- **Fresh Hell** sits about 1, under the band in Acts I-III with Normal's kit, as Hell is tuned for Nightmare's; the
  stash veteran (endgame) is in its band but for Act II. Their deaths are under the band (0-2 of 14 a sample).

## On main as it is now (merged)

Main moved while this was tuned: HOR-515 (the matrix plays in Node, game powers through `Math.pow`), HOR-418/419/430
(the Amazon's Dodge, Avoid and Evade one at a time, which takes much more Hell damage), HOR-489 (the act's end) and
HOR-532. The branch merges main (`f257574`), and every targeted arm was played again on it, in Node
(`tools/harness/reports/hor530-merged`, 126 runs):

| Measure | Merged | Band |
|---|---|---|
| Continued Nightmare: P/T by act | 1.04 / 1.10 / 1.45 / 1.21 / 1.41 | 1.0-1.6 |
| Continued Hell: P/T by act | 1.11 / 1.06 / 1.18 / 1.01 / 1.35 | 1.0-1.6 |
| Continued: runs that die past Normal | 29% (4 of 14) | 10-25% |
| Continued: act bosses, s, Nightmare / Hell | 60 / 75 / 103 / 56 / 73, 73 / 36 / 16 / 23 / 92 | 30-90 |
| Saved hero Nightmare: P/T by act | 1.29 / 1.02 / 1.49 / 1.65 / 1.89 | 1.0-1.6 |
| Saved hero Hell: P/T by act | 1.11 / 0.83 / 1.13 / 1.18 / 1.18 | 1.0-1.6 |
| Saved hero: runs that die past Normal | 7% (1 of 14) | 10-25% |
| Saved hero: act bosses, s, Nightmare / Hell | 69 / 61 / 61 / 48 / 54, 43 / 34 / 38 / 18 / 99 | 30-90 |
| Standing still in a continued Hell's Act I: dead within 1:30 | 1 of 13 (median 4:18, 4 stood to the end) | all |
| Fresh Nightmare: P/T by act | 1.00 / 0.74 / 1.11 / 1.23 / 1.38 | 1.0-1.6 |
| Fresh Nightmare: runs that die | 0 of 14 | 10-25% |
| Fresh Hell: P/T by act | 1.00 / 0.78 / 1.12 / 1.23 / 1.28 | 1.0-1.6 |
| Fresh Hell: runs that die | 2 of 14 (14%) | 10-25% |
| Fresh Hell, endgame: P/T by act | 1.06 / 0.69 / 0.84 / 0.99 / 1.53 | 0.8-2.0 |
| Fresh Hell, endgame: runs that die | 2 of 14 (14%) | 10-30% |
| Fresh Nightmare, naked: runs that die | 12 of 14 | not a target |
| Fresh Hell, naked: runs that die | 14 of 14 | not a target |
| Fresh Normal: P/T by act / runs that die | 0.74 / 0.83 / 1.30 / 1.23 / 2.19, 3 of 14 | 0.8-2.0, 10-30% |

- The veteran arms read about 1 in every act but Act II (the act's own shape, as above), and 1-4 of 14 die.
- **The Amazon (HOR-419)** wins every Hell run of these arms, but her P/T sits under the arms' medians: 0.35-1.0 on
  fresh Hell and endgame, 0.40-1.62 continued and saved in Hell. That is mostly within phase 5's "every class within 0.5-2× the median", and
  under it in a few acts. Phase 5 should look at it when it measures the classes again.
- Fresh Normal is main's own here: nothing of this ticket runs on Normal. Its rows moved with main's merges (HOR-489's
  act end, HOR-419), not with HOR-530.

## Decided (delegated design call)

Both decisions were made by the parent session for the user, who was offline overnight.

- **Continued runs and the standing hero.** Leave `CONTINUED_TAKEN` as it is and skip HOR-462's Hell life 0.9 → 1.0.
  The kiting P/T band is the guard rail, and continued and saved-hero already sit at its floor. Tune the fresh hard
  starts into the bands (TAKEN's softening and a continued run's full hit). Don't force `afk-hell`: report it unmet
  (0 of 14 dead within 1:30 on main, median 10:32 standing) and hand it to phase-2's swarm and density work. A note is on
  HOR-458 and HOR-453 for the phase-2 re-measure.
- **The naked fresh starts.** Ship as is; the follow-up is **HOR-673** (Backlog). Why it's a corner case:
  - `Game.ts` victory keeps the hero as Baal falls (`keepSnapshot` whenever `DEBUG.start === 0`), and difficulties
    unlock per class (`meta.ts unlockedDifficulties`). So a menu start of Nightmare or Hell without a saved hero needs
    a class that unlocked it before HOR-465 (build 20261017.12) and hasn't beaten Baal since, or an imported version-6
    save.
  - Such a player starts in her worn Normal kit, which is the in-band `fresh-nightmare` arm. Naked, she took off
    everything on purpose.
  - The smallest lever, softer shares when she wears nothing at the start, could be gamed: start naked, then put the
    kit on mid-run. A lever that follows what she wears is HOR-673's.

## Not landed

- **A standing hero in Hell.** On main 0 of 14 die within 1:30 of standing still in a continued Hell's Act I (median
  10:32). Her skills fire without her, and they clear what reaches her, while her leech and regeneration keep pace
  with the rest: in the standing Barbarian's first Hell minutes she took 1,000-2,500 a minute against 1,700-3,400 life
  and healed about as much. A 90 s death takes about 3-5 times the damage reaching her, and through hit or life that
  would take a kiting continued Hell's P/T (already at the floor, 0.78-1.33) to about 0.3-0.6. It needs what reaches a
  hero who stands still to change, which is phase-2's (HOR-458's swarm, HOR-453's `/players`), not a share of D2's jump.
- **HOR-462** (continued Hell life 0.9 → 1.0): not taken, as above.
- **Continued and saved-hero act bosses** are uneven by class: 120-170 s for the Assassin, Necromancer and Paladin
  (their doom ends them), 3-20 s in Hell for the Amazon, Barbarian and Druid. The medians are out of band at either
  end in some acts; a per-class issue (phase 5), not a difficulty one.

## HOR-483 and HOR-508 with gear on

The naked fresh starts (no gear, no Charsi ranks) aren't this ticket's target, and they pay for it:

| Arm | Main: P/T by act | dies | **HOR-530** (`e22ac6a`): P/T by act | dies |
|---|---|---|---|---|
| fresh-nightmare-naked | 0.60 / 0.66 / 1.46 / 2.29 / 3.53 | 1 of 14 | **0.09 / 0.37 / 0.74 / 0.72 / 1.06** | **11 of 14** |
| fresh-hell-naked | 0.12 / 0.51 / 1.02 / 1.14 / 2.07 | 9 of 14 | **0.03 / - / - / - / -** | **14 of 14, all in Act I** |

- **HOR-483's lead** (`experience.ts FRESH_HARD_LEAD = 12`): with gear on, the kit carries a fresh hard run from its
  first minute (level 29-30 at 3:00), and the lead isn't what holds it up any more. It's what keeps a naked start
  levelling at all (19 at 3:00 on Nightmare), so it stays.
- **HOR-508's naked Hell** was 9 of 14 dead on main and is 14 of 14 now. Since HOR-465, beating Baal keeps the hero to
  start the next difficulty, so a naked fresh Nightmare or Hell start needs a class with no saved hero and nothing worn:
  a corner case. Still, if naked fresh starts should stay playable, they need a lever of their own (the lead, or
  softer shares, for a hero who wears nothing), which is HOR-673's (see "Decided" above for why it ships as is).

## Reproduce

```bash
node tools/harness/pacing-check.ts --arms fresh,continued,afk-hell,saved-hero,fresh-nightmare,fresh-hell,fresh-hell-endgame,fresh-hell-naked,fresh-nightmare-naked --runs 2
```

Kept in git under `tools/harness/reports/`: `hor530-base` (main), `hor530-step7` (the final fresh hard arms),
`hor530-final` (fresh Normal, continued and the naked arms) and `hor530-merged` (every arm on the merged branch), with
their runs; `hor530-step1` to `hor530-step6`, their
`pacing-check.md` and `.json` alone. The 1-run probes aren't kept.
