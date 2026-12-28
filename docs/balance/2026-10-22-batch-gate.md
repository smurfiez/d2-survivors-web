# The paired batch gate: the mercenaries and Cain's quests (22 Oct)

**Verdict: PASS.** Nothing moves on the same heroes, and the hard gate on the batch's own heroes is the live build's or better on three of its four rows. The fourth, Normal standing still, is WARN, one run within noise.

- **The batch:** `34c7aea2`, batch/next with the four mercenaries (HOR-179, HOR-1679 to HOR-1687) and Cain's quests (HOR-1609, HOR-1632 to HOR-1639, HOR-2027, HOR-2032, HOR-2049, HOR-2094, HOR-2097), plus the end-to-end fixes HOR-2113 and HOR-2114.
- **The merge base:** `a6cdb2e8`, build 20261021.3, live.
- **Where it ran:** all three steps in Node on the Mac, 21-22 Oct. Step 3 ran at 23:18-00:31. Steps 1 and 2 ran at 01:13-02:11, after the cloud session meant to play them never pushed its branch.
  - Step 1 played without the parity check, which step 3 had passed on the same machine.
  - Commands as in [docs/release.md](../release.md#the-paired-batch-gate).
  - Folders: `tools/harness/reports/2026-10-21-gate/` `base-mac`, `paired-mac` and `batch`.

## Step 2: the batch's code on the merge base's heroes

Every arm is within noise. No MOVES (every p ≥ 0.39).

| Arm | Pairs | Deaths, base → batch | P/T, batch over base | AFK, seconds to death |
|---|---|---|---|---|
| continued | 12 | 7 → 9 (p 0.63) | ×0.82 (p 0.75) | - |
| saved-hero | 12 | 9 → 10 (p 1.00) | ×0.98 (p 0.55) | - |
| continued-returning | 12 | 7 → 7 (p 1.00) | ×1.03 (p 0.77) | - |
| afk-2 | 14 | 14 → 14 | - | 17 → 16 (p 1.00) |
| afk-5 | 12 | 12 → 11 (p 1.00) | ×0.99 | 16 → 15 (p 0.75) |
| afk-nightmare | 12 | 12 → 11 (p 1.00) | ×1.75 (p 0.63) | 39 → 30 (p 0.55) |
| afk-hell | 12 | 11 → 10 (p 1.00) | ×1.00 (p 1.00) | 102 → 56 (p 1.00) |
| afk-2-returning | 14 | 14 → 14 | ×1.03 (p 0.51) | 60 → 62 (p 0.79) |
| afk-5-returning | 12 | 12 → 12 | ×0.81 (p 0.45) | 46 → 50 (p 1.00) |
| afk-nightmare-returning | 12 | 12 → 12 | ×1.02 (p 1.00) | 46 → 54 (p 0.39) |
| afk-hell-returning | 12 | 12 → 12 | ×0.92 (p 0.77) | 119 → 35 (p 1.00) |

That's as the batch means. None of the gate's arms hires a mercenary, and the harness's heroes carry no Cain record: their runs never count, so the Search for Cain never opens and the rewards never apply. Cain's rewards were measured on their own in HOR-1638 ([its record](2026-10-21-cain-rewards.md)), and the user passed them on 21 Oct.

## Step 3: the batch with its own heroes, against step 1's

The hard gate (targets.ts `gate`):

| Row | Batch | Merge base (live) |
|---|---|---|
| afk-normal | WARN: Normal II 14 of 14 dead within 3:00, V 13 of 14 (one stood to the end) | PASS: 14 of 14, 12 of 12 |
| afk-hell | PASS: 7 of 7 within 1:30 | FAIL: 3 of 5 |
| afk-hard | WARN: Nightmare I 11 of 12, fresh Nightmare 14 of 14, fresh Hell 14 of 14 | WARN: 11 of 12, 13 of 14, 14 of 14 |
| afk-returning | WARN: II 12/14, V 12/14, Nightmare 13/14, Hell 9/9 | FAIL: 12/14, 10/12, 11/12, 8/12 |

- **Every other guard-rail row** is the merge base's or within its noise. Act I standing still is 68 s against 67 s, and no run died in the first 3 minutes.
- **The Terror arms** couldn't be judged on either side. They need a hero who killed Hell's Baal in the continued arm, and kiting runs rarely do (1 of 14 here, 2 of 12 on the base). It's the same harness limit on both sides, and HOR-1638 met it too.
- **The continued arms die past Normal more often** on the batch's own heroes (12 of 14 against 7 of 12), and their boss fights run longer. The paired step, on the same heroes, finds that within noise (7 → 9). Both are far outside the 10-40% band, as live already is.

## After the gated commit

These merged into batch/next after `34c7aea2`. None changes how a run plays for the gate's heroes:
- **HOR-2125:** the merc's life shown, display only.
- **HOR-2066:** Akara's re-draft. Its own tests; the gate's heroes never re-draft.
- **HOR-2144:** the landing's link.
- **HOR-2167:** freeing art rebuilds Pixi's batches, render only.

The release's trial run, batch/next at `dce30cd0` merged into main at 02:00 on 22 Oct, passed all of these:
- tsc, `tsc -p desktop` and vitest (3937);
- the changelog check, the docs check and the build;
- the full smoke gate: 14 runs and the landing.
