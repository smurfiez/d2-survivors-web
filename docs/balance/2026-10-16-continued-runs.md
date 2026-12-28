# Continued runs and the cow portal at Griswold (HOR-375, HOR-376)

2026-10-16. In D2 the same character goes Normal → Nightmare → Hell, and the cow portal is an Act I thing. Here every
run ended at Baal, and the cow portal opened beside Mephisto's after a transmute at Charsi's (HOR-215). Both change.

## What it is

- **After Baal**, his screen offers three ways on:
  - **CONTINUE TO NIGHTMARE** (to Hell after Nightmare's Baal). The same run goes on into the next difficulty's Act I,
    through the loading screen as between acts, with the same hero, level, build, gear, belt and inventory. Its
    monsters are the difficulty's from there on.
  - **CHARSI'S WARES**: her store, gamble, buy back, the hero's inventory and the shared stash, as between runs. The run
    is held meanwhile and its gold so far is banked, so it can be spent. Leaving her brings Baal's screen back.
  - **END THE RUN**: as a run ended before (gold banked, Charsi restocked, the summary with what Baal's death opened).
  - Baal's death itself opens the next difficulty for the class and records the best time, whichever way follows.
- **Slots**: +2 skill and +2 passive slots a difficulty: 6/6, 8/8, 10/10 (`config.ts SLOTS_PER_DIFFICULTY`,
  `Build.slots`). Crossing into the next difficulty offers four level-ups at once, two of new skills and two of new
  passives (`rollChoices` fill), so a high-level hero doesn't wait on Nightmare's penalised experience to fill them.
  The HUD's slot rows, the level-up screen's counts and the cards' "New skill 7/8" go by the build's slots.
- **Best times**: a continued difficulty's (from its Act I to its Baal) go to `Save.continuedBest`, apart from a fresh
  run's `bestTimes`, which Charsi's stock and gamble go by.
- **Death** on a continued difficulty ends the run, as anywhere (left for the user to soften once it's played).
- **Save and Exit / CONTINUE** works across difficulties: a continued difficulty's Act I is saved as it begins (the
  saved run now takes Act I, its slots, `continuedAt` and `pastBaal`), and resumes there with its slots and difficulty.
- **Wirt's Leg (HOR-376)** is an item: D2's quest club, 1×3, unique gold, its own art (invleg, flpleg), "One-Hand
  Damage: 2 to 8" and one line of hint, "Bring it back to Tristram, in a harder world." It stays in the inventory or the
  stash between runs like any item. Charsi won't buy it, and no hero wears it. Saves and codes from before keep their
  leg (`Save.wirtsLeg` becomes the item), and so do saves with a transmuted portal still open (its leg comes back).
- **The cow portal, at Griswold**: when Griswold falls in Act I (4:45) and the hero carries the leg in her inventory, D2's
  red portal opens where he fell instead of another leg dropping, and the leg is used up. Without one, a leg drops.
  Walking in plays the Moo Moo Farm; the Cow King's death (or the farm's three minutes) opens its portal back to Act I
  where she left it: the act's clock goes on from there, its events from the next one, its monsters anew. The portal
  closes with Act I's boss. Taking it saves the run at Act I's start. Charsi's transmute and the portal beside
  Mephisto's are gone.
- **The farm's level** (`acts/cows.ts farmLevel`): in a run continued past Baal, D2's farm level (MonLvl1Ex 28, 64,
  81), the herd at all its life. In any other run (a leg carried into a fresh one), the level of the area she left, the
  herd at a quarter of its life and experience: a Hell Bovine's monstats hit points are 208% of monlvl.txt's at its
  level, four times an Act I monster's. Life, damage and experience follow monlvl.txt's L-HP, L-DM and L-XP columns on
  each difficulty (`src/game/monlvl.ts`); the drops roll at the farm's level, the King's at it +3.
- **The Cow King's quest rule** (slaying him shuts the portal for good) stays out: the skills cast on their own, so he
  can't be spared, and each portal costs a leg anyway.

## Measured

`matrix.ts --from-act 5 --continue N` starts from Normal's Act V checkpoints (from 02bbdae, a warning for a stale hero
side), kills Baal, takes CONTINUE (`game.afterBaal`) and plays on. A continued difficulty's acts are numbered on in the
records: Nightmare's Act I is act 6, Hell's act 11. The fresh comparison is `--difficulties nightmare,hell` (a fresh hero
with `?carry`, as HOR-271/358/364 measure it). Smart builds, one run each, the Mac at load 15-40 (other agents).

Lives are damage taken over the hero's average maximum life in the act; kills a minute; the act boss's time to fall.

| | Act I | Act II | Act III | Act IV |
|---|---|---|---|---|
| **Nightmare, continued** (kite: Sor, Pal, Nec) | 523-732/min, 0.1-1.6 lives, boss 14-25 s | 382-490, 0.4-0.9, 21-27 s | 404-497, 0.4-1.7, 20-59 s | 246-395, 0.7-3.4, 22 s / standing |
| **Nightmare, continued** (god) | 577-590/min | 480-496 | 478-495 | 373 |
| **Nightmare, fresh** (kite, carry) | 217-408/min, 0.4-1.2 lives, boss 19-83 s | 305-453, 0.4-0.6, 15-58 s | 326-453, 0.6-1.9, 19-30 s | 285-351, 1.9-3.2, 15-38 s |
| **Hell, continued** (kite) | 472-811/min, 0.1-2.1 lives, boss 6-11 s | 349-614, 0.2-1.2, 12-25 s | 412-555, 0.1-3.2, 7-60 s | 238-451, 0.5-7.6 (Paladin died) |
| **Hell, fresh** (kite, carry) | 192-451/min, 0.6-2.4 lives, boss 24-97 s | 133-471, 0.5-1.7, 11-56 s | 149-479, 0.8-4.7, 13-96 s | 191-461, 2.4-4.2 (Paladin died) |

- **The hero**: continued into Nightmare at level 66-67, out of its Act IV at 69-70; into Hell at 71-72 and still 72 in
  its Act IV. D2's experience penalty (experience.ts) all but stops levelling past 70, as in D2. A fresh hero climbs from
  1 to 61-65 over the same acts.
- **No continued run died in Nightmare**; one of three died in Hell's Act IV (the Paladin, as the fresh Hell Paladin).
- **Continued is easier early and about even late.** In Act I-III it kills 1.3-2× as fast and takes about half the
  damage of a fresh run there, and the act bosses fall in seconds. By Act IV the two are close.
- That is D2's shape: a character who has just beaten Normal walks through Nightmare's Act I.

## Targets, and the levers

- **Target**: a continued difficulty should be no easier than a fresh one from its Act II on, by act (kills a minute
  and lives within the fresh runs' band), and its act bosses should last half a minute or more.
- **Levers, D2's first** (not changed here; for the user to pick once continued runs are played):
  1. D2's own Nightmare and Hell hits in full for a continued hero. A fresh run's monsters take a share of their
     Nightmare/Hell damage (difficulty.ts TAKEN.damage, monsterHitShare) because the hero starts at level 1; a
     continued hero has D2's levels and gear for them.
  2. The act bosses' doom grace (difficulty.ts doomGrace) longer for a continued hero, so they aren't hurried.
  3. No change at all for Act I, where D2 is easy for a continued character too.

## The farm, measured

From the browser checks (god mode, Normal, a level-8 Sorceress carrying the leg into Tristram): the portal opened where
Griswold fell and the leg left her inventory; the farm was at the area's level (8, a quarter of the herd's life); the
Cow King came at 1:00 and fell within 15 s; the portal back opened; she was back in Act I with its clock 7 s on from
where she left it. Save and Exit inside the farm and CONTINUE started Act I over from 0:00 at her level.

## Performance

`tools/perf/longrun.ts --mode stepped --class sorceress --from-act 5 --continue 2 --minutes 101 --every 100 --throttle
6` (new `--continue` and `--query` options): the smart god Sorceress from Normal's Act V checkpoint, on through
Nightmare into Hell's Act IV, sampled under HOR-350's **t6** condition (the CPU 6× slower, the M4's GPU, 1280×800).
Her build there was 9 skills and 9 passives of 10/10 (the picker passed one of each by).

| | fps | work p50 / p95 ms | synced p50 / p95 ms | draws |
|---|---|---|---|---|
| HOR-350, Normal Act IV, after (6/6) | 60 | 6.9 (mean) | 8.7 | 78 (before) |
| Normal Act V, this run (6/6) | 60 | 3.3-5.7 / 4.8-8.3 | 5.0-7.4 / 7.3-10.1 | 37-110 |
| **Hell Act IV, this run (9/9 of 10)** | **60** | **4.0-6.0 / 7.4-8.5** | **6.3-7.6 / 8.3-10.3** | **66-84** |
| Hell Act I-III, this run | 60 | 4.0-7.6 / 5.6-10.9 | 5.8-9.0 / 8.2-12.8 | 47-104 |

Hell's Act IV with the bigger build stays within HOR-350's Act IV frame: no long frames, 60 fps throughout, the CPU's
work at or under its 6.9 ms. An earlier run of the same (with the Mac at load 20-40) had one Hell Act I sample at 12.9
/ 18.5 ms, still 59 fps.

The HUD: with 10 slots, the in-run strip shows each kind in two rows of five on a wide screen, clear of the act's line.
