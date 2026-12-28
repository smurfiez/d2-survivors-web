# The balance batch: phase-2 with the combat audit's fixes (18-19 Oct)

2026-10-18. phase-2 (HOR-453 to 458, HOR-530's shares) and the combat audit's held fixes (HOR-732: HOR-745, 747, 748,
then HOR-754, 755, 588 from `claude/hor-754-755-588`) and HOR-875, tuned once together on the Node harness
(`--workers 2-3`, 2 runs a class, 3 for the fresh and gearless arms). The goal changed twice on the way; each section says
which one it measured against. Write-ups behind it: [2026-10-18-phase-2-plus-530.md](2026-10-18-phase-2-plus-530.md),
[docs/design/2026-10-18-combat-audit.md](../design/2026-10-18-combat-audit.md).

## Where it stands (19 Oct, 07:00 UTC)

phase-2's game code is 1a189eaa: every combat fix (HOR-745, 747, 748, 754, 755, 588, 746, 901, 875) and HOR-455's
step-1 fixes, with D2's damage jump at TAKEN.damage 0.5 (Nightmare) / 0.35 (Hell) for a fresh run and
CONTINUED_TAKEN.damage 1 (D2's full jump; Terror tiers are continued runs, so they start from it), HIT_SHARE_KEPT 1,
`/players` on the act's ramp (1 → 4 on Normal, 1 → 6 past it), Nightmare's and Hell's packs at a random angle
(RING_AIM off), HARD_PACKS 0.5. The final full check (f2, `98772719`) differs from it only in Normal's HIT_SHARE_KEPT
(0.5 there); the targeted check f3 (`1a189eaa`, the shipped code) re-measured the arms that reaches.

Every gate and limit of the user's 20:07 goal, on the shipped code (f3 for the arms HIT_SHARE_KEPT reaches, f2 for the
fresh Nightmare and Hell arms, which it doesn't):

| Gate or limit | Target | Result | |
|---|---|---|---|
| Fresh Normal, runs that die | ≤ 40% | 33% (7 of 21), f3 | PASS |
| Continued, runs that die past Normal | ≤ 40% | 36% (5 of 14), f3 | PASS |
| Fresh Nightmare, runs that die | ≤ 50% | 57% (8 of 14), f2 | FAIL |
| Fresh Hell, runs that die | ≤ 50% | 64% (9 of 14), f2 | FAIL |
| Standing still from Normal's Act I: seconds to death | at least 60 s | 70 s, 14 of 14 past 60, f2 | PASS |
| Standing still from Normal's Act II: dead within 3:00 | all | 14 of 14 (0:15), f3 | PASS |
| Standing still from Normal's Act V: dead within 3:00 | all | 10 of 14 (0:23, 3 stood to the end), f3 | FAIL |
| Standing still from a continued Nightmare's Act I: dead within 1:30 | all | 3 of 11 (3:09), f3 | FAIL |
| Standing still from a continued Hell's Act I: dead within 1:30 | all | 2 of 8 (3:48), f3 | FAIL |
| Standing still from a fresh Nightmare's Act I: dead within 1:30 | all | 14 of 14 (0:17), f2 | PASS |
| Standing still from a fresh Hell's Act I: dead within 1:30 | all | 14 of 14 (0:11), f2 | PASS |
| Gearless, runs that die | reported (HOR-659) | 81% (17 of 21), f3 | - |

The misses, with their numbers and the levers to try, are on HOR-928 (the continued AFK gate against the bot's
continued limit, and the rest).


## The code

| Commit | What |
|---|---|
| 8b3e61b | D2's +% damage (Extra Strong, Berserker, Might, Fanaticism) adds, and a skill missile's own damage (missiles.txt SrcDam 0: Bone Spirit, Inferno) takes none of it (`Enemy.boost`); a fresh Nightmare or Hell run's Aura Enchanted at its monsters' level (Normal's by the run's clock and FRESH_HARD_LEAD), at Normal's point |
| c857274 | Nightmare and Hell bring their packs at a random angle, as Normal (`stage.ts fieldAngle`, `RING_AIM`) |
| ee6e0d5 | HOR-455's changelog line: elite packs at half D2's rate on Nightmare and Hell, with its Korean |
| 21f3113 | main merged in: HOR-732's narrow fixes, HOR-713, HOR-721, HOR-693, the harness fix 36d35bd |
| f6ea893 | **HOR-748**: a physical blow's bonuses (Strength and masteries, gear's +% Damage, Dexterity's 0.6% a point, +% vs Undead/Demons) add into one pool that multiplies the weapon's Attack Damage once; the character screen says so |
| 75cb347 | **HOR-747**: Damage Reduced is one sum of points (gear, Charsi, shrines, skills' Defense), physical only, at most 50% (`combat.ts physicalTaken`) |
| 39b4710 | **HOR-745**: every passive on its skills.txt curve at its D2 level, set not compounded, within D2's caps; Natural Resistance, Fade and Cyclone Armor as resistances |
| 2a9bb9b | **HOR-875**: only Normal's fresh Act I opens gently; a fresh Nightmare or Hell run opens at Act III's floor (`field.ts opensThick`) |
| 119424a | `claude/hor-754-755-588` merged: HOR-754's grey uniques, HOR-755 (Battle Orders on base life, the Combat Shrine in the pool, resist auras from hard points), HOR-588 (speed skills in Faster Run/Walk's pool) |
| the trials | `TAKEN.damage`, `CONTINUED_TAKEN.damage`, `HIT_SHARE_KEPT`, `RANGED_FLOOR/SHARE` (below) |

Checks on the final head: `npx tsc`, `npx tsc -p desktop`, `npx vitest run` (all pass but two that fail on main in a
cloud container too: `casc.test.ts`'s case-insensitive Node fs, and `recolor.test.ts`, which times out under the
harness's load and passes alone off it), `node tools/changelog.ts check`. The parity check (`npm run balance:parity`,
the full check's first step): every gameplay value the same in Chrome and Node; only `perMinute[].sprites` differs, a
count of drawn sprites from HOR-455's aura overlays loading on first use (HOR-632, known since phase-2).

## Main, the baseline

Main `b7b00e0` (after the harness fix 36d35bd, HOR-732's audit), measured here: `tools/harness/reports/main-b7b00e0`
(branch `claude/phase-2-main-b7b00e0-results` until this doc took its numbers).

| Arm | Deaths | P/T I-V |
|---|---|---|
| Fresh Normal (21) | 14% (3) | 0.74 / 0.74 / 1.33 / 1.79 / 3.31 |
| Gearless (21) | 67% (14) | 0.70 / 0.56 / 0.68 / 0.77 / 1.70 |
| Continued (14) | 7% (1) | NM 1.41 / 1.54 / 1.79 / 1.65 / 1.94, Hell 1.49 / 0.93 / 1.18 / 0.96 / 1.06 |
| Fresh Nightmare (14) | 0% | 1.17 / 1.13 / 1.68 / 1.67 / 2.21 |
| Fresh Hell (14) | 0% | 1.16 / 0.69 / 1.05 / 1.41 / 1.59 |

## The trials

Each trial is a commit on phase-2, played in a worktree of its own; the reports were pushed to
`claude/phase-2-<trial>-results` branches as they ran, and their numbers are here. Deaths are runs that die (past Normal
for the continued arm), P/T is power over threat by act (targets.ts PT_ANCHOR). "-" is an arm the trial didn't play:
its changes didn't reach it, and the trial above's numbers stand for it.

### Goal 1 (18 Oct, 14:30): the old bands, main as the baseline

Bands: fresh deaths 10-30%, gearless 30-50%, continued 10-25%, fresh Nightmare and Hell 10-25%, P/T 1.0-1.6 on the
veteran arms.

| Trial | Knobs | Fresh Normal | Gearless | Continued | Fresh NM | Fresh Hell |
|---|---|---|---|---|---|---|
| main b7b00e0 | | 14%, 0.74 / 0.74 / 1.33 / 1.79 / 3.31 | 67%, 0.70 / 0.56 / 0.68 / 0.77 / 1.70 | 7%, NM 1.41-1.94, Hell 0.93-1.49 | 0%, 1.17 / 1.13 / 1.68 / 1.67 / 2.21 | 0%, 1.16 / 0.69 / 1.05 / 1.41 / 1.59 |
| b1 39b4710 | the batch's code, HOR-530's shares (TAKEN.damage 0.75 / 0.5, CONTINUED 1), HIT_SHARE_KEPT 1 | 33%, 0.77 / 0.97 / 1.52 / 1.55 / 3.35 | 86%, 0.66 / 0.60 / 0.65 / 0.65 / 1.15 | 64%, NM 0.67-0.97, Hell 0.53-0.85 | 36%, 0.70 / 0.78 / 0.75 / 0.53 / 0.90 | 57%, 0.53 / 0.38 / 0.59 / 0.48 / 0.84 |
| b2 f059e42 | HIT_SHARE_KEPT 1.5 | 19%, 0.73 / 0.91 / 1.95 / 2.12 / 5.13 | 67%, 0.72 / 0.75 / 0.86 / 1.05 / 2.09 | - | - | - |
| b3 fca4c82 | TAKEN.damage 0.65 / 0.42, CONTINUED 0.85 | - | - | (stopped) | 64%, 0.92 / 0.65 / 0.91 / 0.68 / 0.98 | 57%, 0.64 / 0.49 / 0.58 / 0.65 / 0.75 |
| b4 c4e7b5a | RANGED_FLOOR 24, RANGED_SHARE 0.27 (reverted) | 14%, 0.76 / 0.97 / 1.71 / 1.93 / 4.48 | 71%, 0.72 / 0.70 / 0.94 / 1.14 / 2.75 | - | - | - |
| b5 f5bbb3c | TAKEN.damage 0.35 / 0.15, CONTINUED 0.6 | - | - | 29%, NM 1.83 / 1.20 / 1.08 / 0.97 / 1.20, Hell 2.02 / 1.21 / 1.14 / 1.10 / 1.08 | 43%, 1.69 / 1.05 / 1.41 / 1.00 / 1.49 | 14%, 1.61 / 1.22 / 1.10 / 1.00 / 1.11 |
| b6 971a3ff | HIT_SHARE_KEPT 2 (reverted to 1.5) | 24%, 0.80 / 1.24 / 2.57 / 2.48 / 6.39 | 67%, 0.62 / 0.76 / 1.17 / 1.41 / 3.88 | - | - | - |
| b7 2a9bb9b | HOR-875 on b5's shares | - | - | - | 43%, 1.71 / 1.16 / 1.13 / 0.84 / 1.24 | 21%, 1.66 / 1.10 / 1.45 / 1.14 / 1.17 |
| f1 b3dce0df | TAKEN.damage 0.2 / 0.15, CONTINUED 0.5, HIT_SHARE_KEPT 1.5, HOR-754/755/588 merged; the full check, stopped at the change of goal | 19%, 0.80 / 0.93 / 2.04 / 2.17 / 4.85 | - | 15%, NM 2.29 / 1.33 / 1.19 / 1.09 / 1.49, Hell 2.85 / 1.26 / 1.39 / 1.23 / 1.03 | - | - |

What b1 showed: HOR-745 and HOR-747 halved what a veteran's defences take off a hit (her mitigation, takenRaw over
damage, 1.9-3.0 on main, 1.0-1.5 here: Damage Reduced no longer cuts fire, cold, lightning and magic, and stops at 50%),
while her damage went up (HOR-748's pool takes nothing from a typical build; dealt a minute 3.3 M against main's 2.4 M on
fresh Hell). The deaths were Act IV-V casters (Bone Spirits, Infernos, Death Maulers) and fresh Hell's first acts.
Gearless sat at main's 67% whatever Normal's hit share did: it is HOR-659's (naked starts).

f1's parity step: 0 of 3 seeded cells the same to the bit, but only `perMinute[].sprites` differs (HOR-632); end, level,
kills, gold and picks match.

### Goal 2 (18 Oct, 20:07): harder, and AFK-proof

The user: players find the game far too easy and most builds can stand still and win. Keep every combat fix; D2's damage
jump back to at least 0.5 / 0.35 (fresh Nightmare / Hell) and in full continued, never lowered to fix a band. The gate:
standing still from a fresh or continued Nightmare or Hell act's start she dies within 1:30, from Normal's Acts II and V
within 3:00. The kiting bot plays worse than a person: its limits are fresh Normal ≤ 40%, continued ≤ 40%, fresh
Nightmare and Hell ≤ 50%. Gearless is reported only (HOR-659). The harness gained three AFK arms for it (targets.ts):
`afk-nightmare` (the fresh arm's Act V kited, then standing from a continued Nightmare's Act I), `afk-fresh-nightmare`
and `afk-fresh-hell` (standing from a fresh run's first second with a finished Normal's kit), judged by `afk-hard`.

| Trial | Knobs | Fresh Normal | Continued | Fresh NM | Fresh Hell | Gearless |
|---|---|---|---|---|---|---|
| c1 ef21d184 | TAKEN.damage 0.5 / 0.35, CONTINUED 1, HIT_SHARE_KEPT 1 | 24%, 0.77 / 0.90 / 1.30 / 1.60 / 3.28 | (stopped) | 36%, 1.33 / 0.92 / 0.94 / 0.82 / 1.02 | - | - |
| c2 8df56534 | c1 with `hor-746-fcr` merged (HOR-746, HOR-901) | 43%, 0.68 / 1.01 / 1.39 / 1.39 / 2.88 | 43%, NM 0.79 / 0.71 / 0.73 / 0.57 / 0.83, Hell 0.67 / 0.39 / 0.16 / 0.18 / 0.09 | 50%, 1.20 / 0.81 / 0.93 / 0.77 / 1.20 | 50%, 0.73 / 0.60 / 0.67 / 0.68 / 0.79 | 95%, 0.74 / 0.59 / 0.73 / 0.70 / 1.73 |
| c3 3913fe06 | c2, a continued run at /players 8 throughout, HIT_SHARE_KEPT 0.5 | 43%, 0.79 / 0.73 / 1.22 / 0.99 / 1.86 | 79%, NM 0.67 / 0.51 / 0.58 / 0.46 / 0.83, Hell 0.80 / 0.46 / 0.86 / 0.98 / 1.74 | - | - | - |
| c4 e5edbef8 | c3, a continued run's acts at /players 4 climbing to 8 (reverted: the ramp 1 → 6 is final) | - | 71%, NM 0.76 / 0.56 / 0.56 / 0.47 / 3.75, Hell 3.19 / 3.83 / 3.14 / 1.69 / 1.77 | - | - | - |

The AFK gate, dead within the limit (median time to death):

| Trial | Normal Act II (3:00) | Normal Act V (3:00) | Continued NM Act I (1:30) | Continued Hell Act I (1:30) | Fresh NM Act I (1:30) | Fresh Hell Act I (1:30) |
|---|---|---|---|---|---|---|
| main b7b00e0 | (not played) | | | 0 of 14 (4:23, on the old BASELINE) | | |
| f1 b3dce0df | | | | 0 of 1 (3:42) | | |
| c1 ef21d184 | 14 of 14 (0:16) | 5 of 14 (4:59, 4 stood to the end) | 2 of 14 (3:04) | | 13 of 14 (0:19) | 13 of 14 (0:14) |
| c2 8df56534 | 14 of 14 (0:20) | 10 of 14 (0:19, 2 to the end) | 6 of 13 (1:57) | 0 of 6 (3:22) | 14 of 14 (0:18) | 14 of 14 (0:12) |
| c3 3913fe06 | 14 of 14 (0:17) | 11 of 14 (0:17, 2 to the end) | 7 of 12 (1:07) | 3 of 4 (0:54) | - | - |
| c4 e5edbef8 | - | - | 4 of 12 (2:53) | 0 of 4 (3:43) | - | - |

### The AFK gate against the bot's continued limit

The user's hard gate says a hero standing still from a continued Nightmare's or Hell's Act I dies within 1:30. The bot's
limit says no more than 40% of kiting continued runs die. The continued run's `/players` was the lever tried; no setting
met both:

| Trial | A continued run's /players | Standing, continued NM Act I: dead within 1:30 (median) | Standing, continued Hell Act I (median) | Kiting continued: runs that die |
|---|---|---|---|---|
| c2 8df56534 (shipped) | the act's ramp, 1 → 6 | 6 of 13 (1:57) | 0 of 6 (3:22) | 43% (6 of 14) |
| c3 3913fe06 | 8 throughout | 7 of 12 (1:07) | 3 of 4 (0:54) | 79% (11 of 14) |
| c4 e5edbef8 | 4 → 8 | 4 of 12 (2:53) | 0 of 4 (3:43) | 71% (10 of 14) |

The shipped configuration keeps c2's ramp. It misses the AFK gate on the continued arms: about half of those standing in
a continued Nightmare's Act I live past 1:30, median about 2:00, and none in Hell's of the six measured, median 3:22. It
is 3 points over the bot's continued limit (43% against 40%), within 14 runs' noise. c3 comes nearer the gate (median
1:07 and 0:54) but kills twice the bot's limit. With 12-14 runs an arm, c2 and c4 differ by noise as much as by their
knob: the continued arms swing 20-30 points between trials of the same code. The follow-up (HOR-928) takes the
call to the user.

### The final full check (f2, 98772719)

`npm run balance:pacing`, every arm, Node at 4 workers, 2 runs a class (3 for fresh and gearless), with the parity step
first: 0 of 3 seeded cells the same to the bit, only `perMinute[].sprites` differing (HOR-632), every gameplay value the
same.

| Arm | Deaths | P/T I-V |
|---|---|---|
| Fresh Normal (21) | 71% (15) | 0.78 / 0.88 / 1.12 / 1.15 / 1.84 |
| Gearless (21) | 100% (21) | 0.70 / 0.51 / 0.46 / 0.42 / 0.35 |
| Continued (14) | 43% (6) | NM 0.84 / 0.73 / 0.70 / 0.59 / 0.69, Hell 0.54 / 0.52 / 0.42 / 0.40 / 0.09 |
| Saved hero (14) | 50% (7) | NM 0.76 / 0.61 / 0.53 / 0.56 / 0.72, Hell 0.58 / 0.56 / 0.62 / 0.30 / 1.97 |
| Fresh Nightmare (14) | 57% (8) | 1.14 / 0.77 / 0.99 / 0.65 / 1.17 |
| Fresh Hell (14) | 64% (9) | 0.71 / 0.57 / 0.56 / 0.67 / 0.91 |
| Fresh Nightmare, naked (14) | 100% | 0.08 / 0.22 / 0.32 / 0.34 / - |
| Fresh Hell, naked (14) | 100% | 0.02 / - |
| Fresh Hell, endgame kit (14) | 43% (6) | 0.96 / 0.88 / 0.72 / 0.89 / 0.91 |

| Standing still from | Dead within | f2 |
|---|---|---|
| Normal's Act I (median time to death, at least 60 s) | | 70 s, 14 of 14 past 60 s |
| Normal's Act II | 3:00 | 14 of 14 (0:14) |
| Normal's Act V | 3:00 | 4 of 9 (5:48, 4 stood to the end) |
| A continued Nightmare's Act I | 1:30 | 3 of 7 (3:10) |
| A continued Hell's Act I | 1:30 | 3 of 7 (3:08) |
| A fresh Nightmare's Act I | 1:30 | 14 of 14 (0:17) |
| A fresh Hell's Act I | 1:30 | 14 of 14 (0:11) |

Other rows: Andariel at level 21 (18-22), Baal at 65, kills a minute 215-640 (200-800), no death in the first 3 minutes,
the act bosses 18-29 s in Acts I-IV on Normal and 67-205 s past it.

### The targeted re-check of the shipped code (f3, 1a189eaa)

f2 with Normal's HIT_SHARE_KEPT back at 1, the arms it reaches, at 4 workers (the container restarted once mid-run; the
matrix resumed from the runs written):

| Arm | Deaths | P/T I-V |
|---|---|---|
| Fresh Normal (21) | 33% (7) | 0.69 / 0.95 / 1.48 / 1.56 / 2.98 |
| Continued (14) | 36% (5) | NM 0.93 / 0.79 / 0.98 / 0.63 / 0.95, Hell 0.72 / 0.56 / 0.84 / 0.38 / 0.49 |
| Saved hero (14) | 43% (6) | NM 0.79 / 0.64 / 0.80 / 0.54 / 0.95, Hell 0.87 / 0.48 / 0.67 / 0.56 / 0.73 |
| Gearless (21) | 81% (17) | 0.68 / 0.56 / 0.73 / 0.67 / 1.20 |

| Standing still from | Dead within | f3 |
|---|---|---|
| Normal's Act II | 3:00 | 14 of 14 (0:15) |
| Normal's Act V | 3:00 | 10 of 14 (0:23, 3 stood to the end) |
| A continued Nightmare's Act I | 1:30 | 3 of 11 (3:09) |
| A continued Hell's Act I | 1:30 | 2 of 8 (3:48) |

The branches the trials' reports were pushed to (`claude/phase-2-*-results`) are kept: the session's git proxy refused
their deletion (HTTP 403).
