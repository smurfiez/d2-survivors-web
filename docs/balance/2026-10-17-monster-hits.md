# Monster hits grow with their level (HOR-457)

2026-10-17. Phase 2 of the pace overhaul (HOR-446), the review's decision 7
([../design/2026-10-17-pacing-review.md](../design/2026-10-17-pacing-review.md)): monster hits grow with their level, as
D2's do.

## The rule

D2's monster hits for monlvl.txt's L-DM at its level times its monstats.txt A1/A2 MinD/MaxD percentages, in full. Here
every hit is DAMAGE_PER_D2 (3) times D2's (bestiary.ts), against a hero whose life is LIFE_SCALE (2) times charstats.txt's
(life.ts). Past Normal's level 10, `monsterHitShare` (difficulty.ts, HOR-140 and 151) cut it to a D2 character's
Vitality life at level 10 over at its own: 82% at level 14, 62% at 21, 52% at 27, 39% at 39. It stood in for the
Vitality a fresh hero hasn't got, when she levelled 18 ahead of D2's character. HOR-450 took that lead away.

HOR-457 adds `hitShare` (difficulty.ts), the share a field monster's hit takes. `enemies.ts` uses it for every monster but
the act bosses, which keep `actBossHitShare`:

- **Normal:** `monsterHitShare(level) ** HIT_SHARE_KEPT`. HIT_SHARE_KEPT went from 1 (main) to 0 in measured steps, and
  stays at **0.25**: 95% of D2's hit at level 14, 89% at 21, 85% at 27, 79% at 39.
- **A run continued past Baal:** D2's hit in full, as before (HOR-383). The Secret Cow Level's herd in a continued run
  now takes D2's hit in full too; it used to keep its farm level's share.
- **Fresh Nightmare and Hell:** the share in full, by the monster's Normal level, until phase 4 replaces those starts.

The diff touches nothing but the hit share. It leaves alone the divisors HOR-448 changed and the resistances HOR-449
changed.

## The steps

All runs use the pacing check's fresh arm (fresh Normal, kiting, `--equip`, smart builds, 3 runs a class, 21 runs):
`node tools/harness/matrix.ts --builds smart --modes kite --runs 3 --difficulties normal --equip --workers 3 --max-load
16`, read with `pacing-check.ts --report`. Each step got the quick check (7 runs) first. Main is today's main (0361681,
after HOR-448/449/450/451), played the same way. The committed baseline predates HOR-450 and 451.

| Measure | Main | 0.5 | 0.4 | **0.25** | 0 | Target |
|---|---|---|---|---|---|---|
| The field's hit, Act I to Act V | ×1.6 (12 → 19) | ×2.6 (11 → 29) | ×2.8 (12 → 32) | **×3.2 (12 → 38)** | ×4.4 (11 → 48) | ×3 or more |
| Lives lost a minute, II / III / IV / V | 0.09 / 0.11 / 0.36 / 0.18 | 0.09 / 0.15 / 0.49 / 0.22 | 0.12 / 0.18 / 0.52 / 0.17 | **0.13 / 0.15 / 0.44 / 0.23** | 0.12 / 0.18 / 0.76 / 0.72 | 0.15-0.40 |
| Runs that die, with gear | 10% (2 of 21) | 43% (9) | 43% (9) | **38% (8)** | 43% (9) | 10%-30% |
| Deaths in the first 3 minutes | 0 | 0 | 0 | **0** | 0 | none |
| Power over threat, I / II / III / IV / V | 0.77 / 0.70 / 1.41 / 1.87 / 3.38 | 0.79 / 0.58 / 0.98 / 1.27 / 2.09 | 0.77 / 0.58 / 0.93 / 1.12 / 1.98 | **0.70 / 0.61 / 0.80 / 0.88 / 1.54** | 0.71 / 0.59 / 0.83 / 0.80 / 1.00 | 0.8-2.0 |
| Melee's share of what she takes, I / II / III / IV / V | 8 / 63 / 14 / 5 / 16% | 9 / 46 / 11 / 2 / 9% | 8 / 47 / 18 / 2 / 15% | **14 / 34 / 16 / 2 / 7%** | 17 / 39 / 16 / 5 / 13% | 25%-50% |
| Act boss fight, I / II / III / IV / V | 75 / 37 / 38 / 18 / 27 s | 60 / 31 / 30 / 22 / 18 s | 69 / 29 / 28 / 21 / 42 s | **74 / 32 / 32 / 23 / 17 s** | 58 / 27 / 32 / 23 / 23 s | 30-90 s |
| Kills a minute, I / II / III / IV / V | 199 / 261 / 360 / 329 / 331 | 234 / 301 / 466 / 381 / 347 | 199 / 308 / 487 / 445 / 381 | **200 / 321 / 473 / 415 / 385** | 219 / 317 / 399 / 386 / 383 | 200-800 |
| Level at Andariel / Baal | 18 / 58 | 19 / 59 | 19 / 59 | **19 / 60** | 20 / 59 | 18-22 / 45-52 |
| Level 10 at | 1:52 | 1:39 | 1:54 | **1:55** | 1:53 | 1:30-3:00 |
| Her level over her monsters, I / II / III / IV / V | +8 / +11 / +11 / +18 / +14 | +9 / +11 / +11 / +18 / +14 | +8 / +11 / +11 / +18 / +14 | **+8 / +11 / +11 / +18 / +13** | +9 / +11 / +11 / +18 / +14 | at most +8 |

The quick checks (7 runs, one a class) came in this order: main, 0.5, 0, then 0.25. Each moved the same way as the full
arm:

| Quick (7 runs) | Main | 0.5 | 0.25 | 0 |
|---|---|---|---|---|
| The field's hit | ×1.8 (11 → 19) | ×2.7 (12 → 31) | ×3.3 (11 → 37) | ×4.3 (11 → 46) |
| Lives lost a minute, II / III / IV / V | 0.13 / 0.13 / 0.26 / 0.16 | 0.07 / 0.09 / 0.35 / 0.17 | 0.13 / 0.12 / 0.50 / 0.18 | 0.07 / 0.15 / 0.53 / 0.18 |
| Runs that die, with gear | 1 of 7 | 2 of 7 | 2 of 7 | 4 of 7 |

### What kills her

| Step | Deaths, with gear (act: killer) |
|---|---|
| Main | IV: Pit Lord's Inferno, Oblivion Knight's Bone Spirit |
| 0.5 | III: a Gloam's lightning ×2. IV: Bone Spirit ×3, Inferno ×2, a Corpse Spitter's corpse, a Spider Mage's shot |
| 0.4 | I: a Dark Ranger's arrow. II: the Plague Bearer, Duriel. III: Gloam's lightning ×2, a Vampire's fireball, an Undead Stygian Doll. IV: Bone Spirit, Inferno, Spider Mage |
| 0.25 | I: a Ghoul (Druid, 5:32). III: a unique's Lightning Enchanted bolt, a Ghoul Lord's fire head. IV: Bone Spirit ×4 (all three Paladins at 25:50). V: an Unholy Bolt |
| 0 | I: a Ghoul (Assassin, 5:24). II: Duriel. III: an Undead Stygian Doll. IV: Bone Spirit ×3, Inferno ×3 |

At every step, most of the deaths come in Acts III-IV to D2's spells, not to its swings: Oblivion Knights' Bone
Spirit (a missile with its own skill damage, bestiary.ts `ownMissileDamage`), Pit Lords' Inferno and Gloams' lightning.
Main loses 2 runs there too. Act IV is where she stands lowest against D2's character (the table below). Its monsters
are levels 27-32, where the share kept 45-52% of the hit. Act V's levels 36-38 kept 39-41%. Act V's loss stays at
0.17-0.23 down to 0.25 and jumps only at 0.

## Do the game's factors still match?

The ticket's check: are monstats damage × 3 and hero life × 2 still in step? The fresh arm's median run, act by act.
Here's hits are her maximum life over the field's average hit. D2's are a D2 character's life at her level (two of each
level's five stat points in Vitality, difficulty.ts `d2Life`) over the same monster's D2 hit (the hit here over 3 and
over the step's share):

| Act | Her level | Field level | Her max life | D2 character's life at her level | Here / D2 hits to kill: main | 0.5 | 0.25 | 0 |
|---|---|---|---|---|---|---|---|---|
| I | 14 | 6 | 150-157 | 139-143 | 0.36 | 0.35 | 0.38 | 0.35 |
| II | 27 | 16 | 211-235 | 233-237 | 0.44 | 0.34 | 0.33 | 0.30 |
| III | 34 | 23 | 251-285 | 281-283 | 0.57 | 0.40 | 0.38 | 0.30 |
| IV | 43-44 | 27 | 343-397 | 349-353 | 0.69 | 0.49 | 0.44 | 0.33 |
| V | 51 | 36-38 | 508-556 | 403-407 | 1.05 | 0.71 | 0.56 | 0.43 |

- **Her life is D2's for her level.** Without a stat point she has a D2 character's life at her level, give or take 15%,
  from her LifePerLevel, the Vitality and +Life on her gear, and her passives. HOR-450 brought her level to D2's, and
  that is what made the share unnecessary.
- **With the share gone, the ×3 and ×2 bite evenly.** At 0 a hit takes about three times D2's share of her life in
  every act (Here / D2 0.30-0.43), as it does in Act I, where those two factors were tuned. Main's share took that from
  3 times in Act I to D2's own in Act V (1.05). So the two factors still match. The share was what broke them apart.
- **At 0.25** a hit takes 2.3-3 times D2's share in Acts I-IV and 1.8 times in Act V.

## The full check at 0.25

`node tools/harness/pacing-check.ts --workers 3 --max-load 16 --port-from 17100 --url http://localhost:5421/ --out
tools/harness/reports/hor457-kept025-full`. Its fresh arm is the 0.25 column above (27c59c6; 7395fab only changes a
comment). Main is the committed baseline (`pacing-main-3b4b4f1`, before HOR-450 and 451).

| Measure | Arm | Runs | 0.25 | Main (the baseline) | Target | Verdict |
|---|---|---|---|---|---|---|
| Level at Andariel, as she arrives | fresh | 21 | 19 | 29 (FAIL) | 18-22 | PASS |
| Level at Baal, as he arrives | fresh | 21 | 60 | 67 (FAIL) | 45-52 | FAIL |
| Her level minus her monsters', each act's median minute | fresh | 21 | I +8, **II +11**, **III +11**, **IV +18**, **V +13** | I +13, II +23, III +26, IV +28, V +24 (FAIL) | at most +8 | FAIL |
| Level 10 at | fresh | 21 | 1:55 | 1:45 (PASS) | 1:30-3:00 | PASS |
| The build full (median; killing Baal without it counts as later) | fresh | 21 | never (5 of 21 filled) | 25:19 (17 of 21 filled) (WARN) | 26:00-33:00 | FAIL |
| The first evolution (a run without one counts as later) | fresh | 21 | 6:10 | 4:35 (FAIL) | from 10:00 | FAIL |
| The last evolution's act | fresh | 21 | Act III | Act II (FAIL) | Act IV or later | FAIL |
| Power over threat, by act | fresh | 21 | **I 0.70**, **II 0.61**, III 0.80, IV 0.88, V 1.54 | I 1.00, II 1.08, III 1.75, IV 2.82, V 4.98 (FAIL) | 0.8-2.0 | FAIL |
| Power over threat without gear, by act | gearless | 21 | **I 0.68**, **II 0.42**, **III 0.43**, **IV 0.45**, V 1.15 | I 0.84, II 0.74, III 1.00, IV 1.19, V 2.68 (FAIL) | 0.7-1.6 | FAIL |
| Lives lost a minute, Acts II-V | fresh | 21 | **II 0.13**, III 0.15, **IV 0.44**, V 0.23 | II 0.05, III 0.07, IV 0.12, V 0.08 (FAIL) | 0.15-0.40 | FAIL |
| Runs that die, with gear | fresh | 21 | 38% (8 of 21) | 5% (1 of 21) (WARN) | 10%-30% | FAIL |
| Runs that die, without gear | gearless | 21 | 95% (20 of 21) | 48% (10 of 21) (PASS) | 30%-50% | FAIL |
| Deaths in the first 3 minutes, with gear and without (when played) | fresh | 21 | 0 (of 42 runs) | 1 (of 42 runs) (FAIL) | none | PASS |
| Standing still from Act I's start: seconds to her death (median) | afk-1 | 14 | 21 s (0 of 14 past 60 s) | 19 s (0 of 14 past 60 s) (FAIL) | at least 60 s | FAIL |
| Standing still from Normal's Acts II and V: dead within 3:00 | afk-2, afk-5 | 14 | II 100% (14 of 14, median 0:23), **V 57% (8 of 14, median 2:21, 4 stood to the end)** | II 100% (14 of 14, median 0:47), V 57% (8 of 14, median 2:35, 4 stood to the end) (FAIL) | all | FAIL |
| Standing still from a continued Hell's Act I: dead within 1:30 | afk-hell | 14 | 8% (1 of 13, median 3:52, 4 stood to the end) | 0% (0 of 14, median 4:23, 3 stood to the end) (FAIL) | all | FAIL |
| Melee's share of the damage she takes, by act | fresh | 21 | **I 14%**, II 34%, **III 16%**, **IV 2%**, **V 7%** | I 9%, II 22%, III 6%, IV 1%, V 10% (FAIL) | 25%-50% | FAIL |
| The field's hit, Act I to Act V | fresh | 21 | ×3.2 (12 → 38) | ×1.7 (11 → 19) (FAIL) | ×3 or more | PASS |
| Kills a minute, by act | fresh | 21 | I 200, II 321, III 473, IV 415, V 385 | I 306, II 408, III 527, IV 487, V 407 (PASS) | 200-800 | PASS |
| Act boss fight, seconds, by act | fresh | 21 | I 74 s, II 32 s, III 32 s, **IV 23 s**, **V 17 s** | I 36 s, II 16 s, III 15 s, IV 10 s, V 18 s (FAIL) | 30-90 s | FAIL |
| Continued Nightmare: power over threat, by act | continued | 14 | I 1.16, II 0.91, III 1.48, IV 1.36, V 1.41 | I 1.80, II 1.31, III 1.99, IV 1.96, V 2.24 (FAIL) | 0.8-1.8 | PASS |
| Continued Hell: power over threat, by act | continued | 14 | I 1.04, **II 0.67**, III 1.38, IV 1.18, V 1.49 | I 1.75, II 1.47, III 1.70, IV 1.24, V 1.31 (PASS) | 0.8-1.8 | FAIL |
| Continued: each difficulty's first act its hardest (its P/T less the lowest of Acts II-V) | continued | 14 | **Nightmare +0.26 (I 1.16, II 0.91)**, **Hell +0.37 (I 1.04, II 0.67)** | Nightmare +0.48 (I 1.80, II 1.31), Hell +0.50 (I 1.75, IV 1.24) (FAIL) | at most 0: Act I the lowest | FAIL |
| The returning player's power over threat against a fresh hero's, by act | replay, fresh | 14 | **I +160%**, **II +157%**, **III +157%**, **IV +143%**, **V +65%** | I +593%, II +362%, III +292%, IV +120%, V +74% (FAIL) | within 25% | FAIL |

6 PASS, 0 WARN, 18 FAIL. The baseline is 4 PASS, 2 WARN, 18 FAIL, as HOR-450's write-up counts it. A value in bold is
an act outside its target.

Today's main played without gear, the same 21 runs (`hor457-main-fresh/gearless`): 19 of 21 die (90%), with P/T
0.73 / 0.48 / 0.61 / 0.62 / 1.20. At 0.25, 20 of 21 die (95%), 15 of them in Act IV: Bone Spirit ×9, Inferno ×6.
Main's gearless deaths come in the same places (Act IV: Bone Spirit ×8, Inferno ×3). The baseline's 48% predates
HOR-448 and 449, which this ticket leaves alone. So the gearless arm failed before this change; the share is not what
fails it.

Continued Nightmare and Hell already took D2's hit in full. Their change from the baseline (P/T 1.16 / 0.91 / 1.48 /
1.36 / 1.41 and 1.04 / 0.67 / 1.38 / 1.18 / 1.49) belongs to HOR-450's levels and HOR-448/449, not to this ticket.

## Where it falls short, and why

The done-when, at 0.25:

- **Monster hits grow ×3 or more from Act I to Act V: met.** ×3.2, 12 → 38. Main is ×1.6.
- **Life lost a minute, kiting, 0.15-0.40 in Acts II-V: not met.** Act III makes the band and Act V sits inside it at
  0.23. Act II is 0.13, and Act IV is 0.44 (main 0.36).
  - Act II is short at every step, 0 included (0.09-0.13). Its monsters are levels 14-19, where the share was already
    75-95%. What Act II lacks is not its hit.
  - Act IV is over at every step, main included. Its spells kill her.
- **Kiting deaths with gear 10-30%, none in the first 3 minutes: half met.** None died early (at 0.25 the earliest is
  a Druid at 5:32). But 8 of 21 died (38%), against main's 2 of 21.
  - From 0.5 down to 0 the death rate stays flat at 8-9 of 21. The 21-run arm's noise is ±2-3 runs.
  - The extra deaths are the Act III-IV spells above. No share step softer than 0.5 takes them away without giving back
    the ×3.
- **Without gear (not in the done-when)**: 20 of 21 die, against today's main's 19 of 21. The share isn't what
  fails that arm.

0.25 is the step that meets the hit's growth and keeps Act V's loss in the band (0 puts Acts IV and V at 0.76 and 0.72
lives a minute). The rest is for the tickets that own those numbers:

- Act IV's spells: Bone Spirit, Inferno and Gloam lightning, survivor-scaled like a swing.
- Density and the swarm closing in, decision 8.
- The hero in D2's units, phase 3, where her stat points come back and the last quarter of the share can go.

## How it's measured

- Runs: `tools/harness/reports/hor457-main-fresh` (main: fresh and gearless, 21 each), `hor457-kept05-fresh`,
  `hor457-kept04-fresh`, `hor457-kept025-full` (all arms), `hor457-kept0-fresh`, and the quick checks `hor457-main-quick`,
  `hor457-kept05-quick`, `hor457-kept025-quick` and `hor457-kept0-quick`. Not committed: the reports folder is ignored
  except for the baseline.
- `--workers 3 --max-load 16`, `--port-from 17100` (main's from 17200), Vite on 5421 (main's 5422, from a worktree at
  0361681). Headless Chrome with `--mute-audio`, on SwiftShader on a 4-core Linux VM. A 21-run fresh arm takes 18-21
  minutes.
- The comparison of hits to kill is a scratch script over the runs' `perMinute` rows (maxLife, monsterHit,
  monsterLevel, damage, takenRaw), taking the median run's average minute in each act.
