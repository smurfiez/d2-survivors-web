# The batch's paired gate, 21 Oct

The full check of `batch/next` at `3d948b21` against its merge base with main, `5978ffee` (live build 20261020.3's code), run as [docs/release.md](../release.md#the-paired-batch-gate) sets it out. It played overnight, 04:38 to 06:02, in Node at `--workers 4 --max-load 16`, into fresh folders. The load stayed under 9.

| Step | What | Folder | Wall |
|---|---|---|---|
| 1 | The merge base, its own heroes, with parity | `base` | 35 min |
| 2 | The batch's code on step 1's heroes (`--paired`) | `paired` | 13 min |
| 3 | The batch, its own heroes, step 1 as its Main column, with parity | `batch` | 34 min |

The reports stay on disk, 61 MB, too big to commit: `tools/harness/reports/2026-10-21-gate/` (`*/pacing-check.md`, `.json`). Both commits' act-start checkpoints are kept there under `checkpoints/`, so step 2 can be played again without step 1.

- **Parity:** 3 of 3 runs the same to the bit, on both commits.
- **Provenance:** every arm was played on its own commit alone.
- **What is left out of each check:** 45 runs.
  - 40 are the Terror arms (`terror-1`, `-4`, `-4-worst`, `-cow`). They need a hero who killed Hell's Baal in the continued arm. Only the Druid and Assassin did, so the other 5 classes' runs error, on both commits. The same happened at the 20 Oct gate.
  - 5 are the Terror climb's runs for those 5 classes.
- **Checkpoint arms:** each leaves out 2 runs (step 2) or 4 (step 3) for classes whose fresh run died before Act V. These arms are `continued`, `saved-hero`, `afk-5`, `afk-hell` and `afk-nightmare`.
- **Nothing was left unplayed.**

## Verdict

**It passes, with one named regression on the same heroes.**

- **The hard gate is no worse than live, and its Hell row now passes.**
  - Live: afk-normal FAIL, afk-hell FAIL, afk-hard FAIL.
  - Batch: afk-normal FAIL, afk-hell PASS, afk-hard FAIL.
- **On the batch's own heroes, no AFK arm is easier.** Every median time to death is the same or sooner.
- **On the same heroes, Normal's Act V AFK is easier for the Paladin, from HOR-1449.** HOR-1449 makes a monster's nova strike the hero once, as D2's NextHit missiles do. It is D2-correct and stays (D2 first). Details in "The one regression" below.
- **The paired gate's one MOVES row is noise.**
  - `afk-hell`'s kited Nightmare Act II P/T is ×1.63, p 0.039: one act of six.
  - The `continued` arm reads the same heroes' same act at ×0.86.
  - Its AFK seconds don't move: 30 s to 69 s, 2 sooner and 3 later, p 1.00.
- **The death rows above their band all fail harder, not easier.** That fits the user's stance that players say the game is too easy (death bands are floors).
  - Fresh Hell: 71% against 50% on live, band at most 50%.
  - Fresh Hell endgame: 64% against 50%.
  - Fresh Normal: 43% against 38%, a WARN over the 40% band.

## The paired gate (step 2: the batch's code on the merge base's heroes)

| Arm | Pairs | Deaths, base → batch | P/T batch over base, all acts | AFK, seconds to death | Verdict |
|---|---|---|---|---|---|
| continued | 12 | 9 → 9 | ×1.08 (p 0.55) | - | within noise |
| afk-hell | 12 | 11 → 12 | ×1.25 (p 0.065); NM II ×1.63, p 0.039 | 30 s → 69 s (2 sooner, 3 later, p 1.00) | MOVES (noise, above) |
| saved-hero | 12 | 9 → 10 | ×1.00 | - | within noise |
| afk-2 | 14 | 14 → 14 | - | 18 s → 18 s (p 0.79) | within noise |
| afk-5 | 12 | 10 → 10 | ×0.96 | 25 s → 27 s (7 sooner, 3 later, p 0.34) | within noise |
| afk-nightmare | 12 | 12 → 12 | ×1.14 | 65 s → 66 s (p 0.39) | within noise |

Its guard-rail rows against the base's:

| Row | Base | Batch | |
|---|---|---|---|
| Normal Act II, dead within 3:00 | 14 of 14 | 14 of 14 | same |
| Normal Act V, dead within 3:00 | 10 of 12 | 9 of 12 | **worse**: the Paladin, below |
| Continued Hell Act I, dead within 1:30 | 5 of 6 | 3 of 6 (median 2:09) | **worse**: different heroes reach Hell, sign test p 1.00 |
| Continued Nightmare Act I, dead within 1:30 | 10 of 12 | 10 of 12 | same |

## The batch on its own heroes (step 3)

The few numbers per arm. "Won" is the median minute of a winning run's end, the arm's clear time. Kills a minute and boss fights are by act, from the pacing check.

| Arm | Deaths, base → batch | Clear time, base → batch | Other |
|---|---|---|---|
| fresh | 8 → 9 of 21 (38% → 43%, WARN) | 35:31 → 36:12 | kills/min I 196 → **176**, III 629 → 486, V 565 → 379; level at Baal 62 → 56 |
| gearless | 12 → 15 of 21 | 34:05 → 35:47 | |
| replay | 0 → 1 of 14 | 32:22 → 32:14 | |
| fresh-nightmare | 8 → 7 of 14 | 35:30 → 38:09 | P/T flat (I 1.14 → 1.13) |
| fresh-hell | 7 → 10 of 14 (**FAIL**, ≤ 50%) | 38:50 → 42:36 | P/T I 0.82 → 0.67, V 0.91 → 0.37 |
| fresh-hell-endgame | 7 → 9 of 14 (**FAIL**) | 38:00 → 39:25 | |
| continued | 9 of 12 → 9 of 10 past Normal (75% → 90%) | 3 → 1 killed Hell's Baal | |
| saved-hero | 9 of 12 → 7 of 10 past Normal | | |
| Terror 1 / 4 / 4-worst (Druid and Assassin only) | 1 → 0 of 4 each | | Act I-II P/T lower, Act III higher |
| Terror climb (2 runs) | tier 6 → 9 | | kills/min 151 → 118 |

The guard rails:

| Row | Live (merge base) | Batch | |
|---|---|---|---|
| Deaths in the first 3 minutes | 0 of 42 | 0 of 42 | same |
| Level 10 at | 2:14 | 2:09 | same |
| Act I standing still, seconds to death | 68 s (12 of 14 past 60) | 68 s (13 of 14) | same |
| Normal Act II, dead within 3:00 | 14 of 14 (0:18) | 14 of 14 (0:15) | sooner |
| Normal Act V, dead within 3:00 | 10 of 12 (0:25, 2 stood) | 8 of 10 (0:17, 2 stood) | sooner; one run fewer as a share, within `near` |
| Continued Hell Act I, dead within 1:30 | 5 of 6 (0:34) | 7 of 7 (0:19) | **now PASS** |
| Continued Nightmare Act I, dead within 1:30 | 10 of 12 (1:05) | 8 of 10 (0:23, 1 stood) | sooner; share one run lower |
| Fresh Nightmare / Hell Act I, dead within 1:30 | 14 / 14 of 14 | 14 / 14 of 14 | same |

The slower kill rate and the lower level at Baal fit HOR-546 (D2 1.14's experience cut for monsters above the hero) and the batch's damage-type fixes. Act I's 176 a minute is under the 200-800 band. That band row isn't a guard rail; it's worth a look in the playtest.

## The one regression: the Paladin standing still in Normal's Act V (HOR-1449)

On the merge base's heroes, the Paladin's two `afk-5` pairs went from 74 s to 353 s (level 47 → 64 while standing) and from 23 s to 118 s. AFK runs aren't bit-repeatable, so each commit was probed at 6 Paladin runs from the same checkpoints (`probe/r6-*`):

| Code | Seconds to death, 6 runs | Median |
|---|---|---|
| 5978ffee (merge base) | 13, 30, 30, 115, 192, 193 | ~72 |
| e56cbfda (merge #17) | 13, 29, 30, 30, 30, 192 | 30 |
| d35c0c6a (HOR-1007, on #17) | 11, 12, 30, 32, 190, 195 | 31 |
| **ab06945c (HOR-1449)** | 113, 202, 209, 354, 355, never | ~280 |
| 04a2e55d (merge #18) | 136, 199, 201, 205, 351, never | 203 |
| 3d948b21 (batch tip) | 119, 199, 203, 348, 352, never | ~275 |

- **The cause:** HOR-1449. Before it, a Normal Act V nova (frost nova, a Cold Enchanted death nova) struck a still hero once per shard, up to 16 times, and that was what killed the standing Paladin.
- **Why it stays:** the fix is D2's rule (missiles.txt NextHit, D2MOO JUSTHIT).
- **Elsewhere:** the batch's own heroes stand no longer in Act V. The median is 0:17 against 0:25, and the batch's Paladin died in 23 s.
- **Follow-up:** the AFK floor for a Paladin in Normal's Act V belongs to the pacing work (HOR-446), not to undoing D2's nova.
