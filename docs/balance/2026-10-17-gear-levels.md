# Gear works from its D2 Required Level (HOR-451)

2026-10-17. Phase 1 of the pace overhaul (HOR-446), the review's decision 10
([../design/2026-10-17-pacing-review.md](../design/2026-10-17-pacing-review.md)). The user's design: nothing refuses to
be worn, since every run starts at level 1 (HOR-260's point), but an item above her level is worn **inactive**, red,
and gives nothing until a level-up reaches it. Then it comes on by itself. Level only: no Strength or Dexterity
(HOR-175).

## The rule

`items.ts requiredLevel(item, cls)` is D2's `ITEMS_GetRequiredLevel` (D2MOO, D2Common Items.cpp), the highest of:

| Part | D2's table and column | Here |
|---|---|---|
| The base | weapons.txt, armor.txt, misc.txt `levelreq` | itemstats.json `bases[name].level` (tools/item-stats.ts already extracted it) |
| A magic item's prefix and suffix | magicprefix.txt, magicsuffix.txt `levelreq` | every hand-written D2 row in items.ts now carries it (311 rows, matched to the 1.14 tables by name, level, group, frequency and item types) |
| A rare's every affix | the same: rareprefix.txt and raresuffix.txt are only names | the same |
| The class and tree prefixes (this game's rolls of D2's rows) | magicprefix.txt `levelreq`, by the row the base's type takes | +1/+2 class skills: 27/67 on amulets and circlets, 22/42 on the class's weapons (the Paladin's Monk's/Priest's on swords, maces, hammers and shields 27/58); +1/+2/+3 to a tree: 15/30/45 |
| Automagic (an orb's life, an auric shield's resistances, a class bow's +skills) | automagic.txt `levelreq` | on each AUTOMAGIC row; counted on magic and rare items only, as D2's normal quality reads no affix |
| A unique | uniqueitems.txt `lvl req` | itemstats.json `uniques[name].level` |
| A +N to a single skill, an oskill | skills.txt `reqlevel` (`item_singleskill`; `item_nonclassskill` +6 for another class's) | itemstats.json `skills` |

- **Sets** (setitems.txt `lvl req`): the game has none yet (HOR-174, deferred).
- **classlevelreq:** no affix row the game rolls has one, so it plays no part.
- **Of Attraction** is this game's pickup radius under a D2 name whose own row is a charged skill (levelreq 60). It rolls
  from minute 0, so it asks nothing.
- **What's stored:** nothing. The level comes from the item as saved: its base, rarity, name, mods and a unique's stats.
  Saves, save codes, the stash and a resumed run need no change. A magic item's affixes come from its name and mods, a
  rare's from its mods (`itemAffixes`). Where two rows fit alike (Cruel at 51 and at 56, or overlapping ranges), it
  takes the one asking less.

## What it does

- **Equipping** is never refused for a level. An item above her level is worn and gives nothing: its stats, defence,
  damage, +skills, charges, auras and procs alike (`activeGear`, ahead of `gearTotals` and `applyGear`).
- **It comes on** in the frame of the level-up that reaches it (Game.ts `gainXp` → `refreshGear`), with a notice
  ("Harlequin Crest: active") and the item's own sound.
- **Weapons:** the game has no weapon swap (the panel's I and II tabs are D2's art). A weapon still inactive strikes
  with nothing; a dual wielder's other weapon strikes alone, as `gearTotals` already plays a weapon in the left hand
  alone.
- **The box:** D2's "Required Level: 62" under the class line, red while she's below it. The item's tile on the paper
  doll, the inventory and the stash is tinted red, as D2's unusable items are. Between runs (the stash, Charsi's
  store and gamble) the level is 1, where her next run starts.
- **The harness** (`--equip`) still wears the item that gives most once on, as a player wears the better item and
  waits for it. Its records count only what works: `gear` snapshots' worth, and each item's `req` and `active`. Each
  run's `waited` lists every worn item that waited, with when it came on.

## The pacing check, before and after

```bash
node tools/harness/pacing-check.ts --workers 3 --max-load 16 --port-from 17400 --url http://localhost:5431/ --out tools/harness/reports/hor451-full
```

It played 126 runs on 4f0b38f (main 9cecc4d plus this branch) in 57.9 minutes, with none errored. Main is the committed
baseline ([2026-10-17-pacing-baseline.md](2026-10-17-pacing-baseline.md), main 3b4b4f1), judged the same way.

| Measure | Arm | Runs | Now | Main | Target | Verdict |
|---|---|---|---|---|---|---|
| Level at Andariel, as she arrives | fresh | 21 | 28 | 29 (FAIL) | 18-22 | FAIL |
| Level at Baal, as he arrives | fresh | 21 | 67 | 67 (FAIL) | 45-52 | FAIL |
| Her level minus her monsters', each act's median minute | fresh | 21 | **I +14**, **II +23**, **III +25**, **IV +28**, **V +25** | I +13, II +23, III +26, IV +28, V +24 (FAIL) | at most +8 | FAIL |
| Level 10 at | fresh | 21 | 1:32 | 1:45 (PASS) | 1:30-3:00 | PASS |
| The build full (median; killing Baal without it counts as later) | fresh | 21 | 27:45 (15 of 21 filled) | 25:19 (17 of 21 filled) (WARN) | 26:00-33:00 | PASS |
| The first evolution (a run without one counts as later) | fresh | 21 | 5:04 | 4:35 (FAIL) | from 10:00 | FAIL |
| The last evolution's act | fresh | 21 | Act II | Act II (FAIL) | Act IV or later | FAIL |
| Power over threat, by act | fresh | 21 | I 1.02, II 0.99, III 1.49, **IV 2.46**, **V 4.50** | I 1.00, II 1.08, III 1.75, IV 2.82, V 4.98 (FAIL) | 0.8-2.0 | FAIL |
| Power over threat without gear, by act | gearless | 21 | I 0.84, **II 0.69**, III 0.82, IV 0.97, **V 1.81** | I 0.84, II 0.74, III 1.00, IV 1.19, V 2.68 (FAIL) | 0.7-1.6 | FAIL |
| Lives lost a minute, Acts II-V | fresh | 21 | **II 0.04**, **III 0.06**, IV 0.28, **V 0.14** | II 0.05, III 0.07, IV 0.12, V 0.08 (FAIL) | 0.15-0.40 | FAIL |
| Runs that die, with gear | fresh | 21 | 14% (3 of 21) | 5% (1 of 21) (WARN) | 10%-30% | PASS |
| Runs that die, without gear | gearless | 21 | 33% (7 of 21) | 48% (10 of 21) (PASS) | 30%-50% | PASS |
| Deaths in the first 3 minutes, with gear and without (when played) | fresh | 21 | 2 (of 42 runs) | 1 (of 42 runs) (FAIL) | none | FAIL |
| Standing still from Act I's start: seconds to her death (median) | afk-1 | 14 | 15 s (0 of 14 past 60 s) | 19 s (0 of 14 past 60 s) (FAIL) | at least 60 s | FAIL |
| Standing still from Normal's Acts II and V: dead within 3:00 | afk-2, afk-5 | 14 | **II 93% (13 of 14, median 0:46)**, **V 36% (5 of 14, median 5:46, 6 stood to the end)** | II 100% (14 of 14, median 0:47), V 57% (8 of 14, median 2:35, 4 stood to the end) (FAIL) | all | FAIL |
| Standing still from a continued Hell's Act I: dead within 1:30 | afk-hell | 14 | 14% (2 of 14, median 4:23, 4 stood to the end) | 0% (0 of 14, median 4:23, 3 stood to the end) (FAIL) | all | FAIL |
| Melee's share of the damage she takes, by act | fresh | 21 | **I 11%**, II 47%, **III 5%**, **IV 2%**, **V 9%** | I 9%, II 22%, III 6%, IV 1%, V 10% (FAIL) | 25%-50% | FAIL |
| The field's hit, Act I to Act V | fresh | 21 | ×1.7 (11 → 18) | ×1.7 (11 → 19) (FAIL) | ×3 or more | FAIL |
| Kills a minute, by act | fresh | 21 | I 301, II 399, III 517, IV 507, V 395 | I 306, II 408, III 527, IV 487, V 407 (PASS) | 200-800 | PASS |
| Act boss fight, seconds, by act | fresh | 21 | I 48 s, **II 17 s**, **III 13 s**, **IV 12 s**, **V 16 s** | I 36 s, II 16 s, III 15 s, IV 10 s, V 18 s (FAIL) | 30-90 s | FAIL |
| Continued Nightmare: power over threat, by act | continued | 14 | I 1.60, II 1.51, **III 2.44**, **IV 2.11**, **V 2.10** | I 1.80, II 1.31, III 1.99, IV 1.96, V 2.24 (FAIL) | 0.8-1.8 | FAIL |
| Continued Hell: power over threat, by act | continued | 14 | I 1.31, II 1.17, III 1.32, IV 1.18, V 1.41 | I 1.75, II 1.47, III 1.70, IV 1.24, V 1.31 (PASS) | 0.8-1.8 | PASS |
| Continued: each difficulty's first act its hardest (its P/T less the lowest of Acts II-V) | continued | 14 | **Nightmare +0.09 (I 1.60, II 1.51)**, **Hell +0.15 (I 1.31, II 1.17)** | Nightmare +0.48 (I 1.80, II 1.31), Hell +0.50 (I 1.75, IV 1.24) (FAIL) | at most 0: Act I the lowest | FAIL |
| The returning player's power over threat against a fresh hero's, by act | replay, fresh | 14 | **I +194%**, **II +314%**, **III +258%**, **IV +108%**, **V +73%** | I +593%, II +362%, III +292%, IV +120%, V +74% (FAIL) | within 25% | FAIL |

6 PASS, 0 WARN, 18 FAIL. An act's value in bold is outside its target. A WARN is outside it by no more than the measure's noise (targets.ts `near`).

### What moved, and what didn't

- **The returning player is the change.** With a finished Normal's gear and Charsi's ranks (`--replay`), her power over
  threat against a fresh hero's fell in Act I from +593% to +194%: 6.9 times a fresh hero to 2.9 times. Act II went from
  +362% to +314%, Act III from +292% to +258%; Acts IV and V barely moved (+120% to +108%, +74% to +73%), as by then all
  her gear works. The target (within 25%) is still far: see "Why the returning player is still ahead".
- **A fresh run hardly meets the rule.** She finds gear at or below her level: in 21 fresh runs she put on 388 items and
  1 of them was above her level when worn (a Paladin's rare shield asking 15 at level 13, on 24 seconds later). The
  fresh arm's moves (P/T IV 2.82 to 2.46, V 4.98 to 4.50, 3 deaths in 21 where main had 1, the build full at 27:45) are
  the measure's noise between two samples, and main's own changes since the baseline (HOR-467's slots, HOR-421's
  stamina bar): the gearless arm, which wears nothing, moved as much (V 2.68 to 1.81, 7 deaths in 21 where main had 10).
- **Continued Nightmare and Hell** wear what Nightmare and Hell drop, which she outlevels too: 1 item of 253 put on
  waited (a Sorceress's rare amulet asking 67 at level 61, on 3 minutes later). Their P/T moves (Hell's Act I 1.75 to
  1.31) are noise and HOR-467's, not this rule's. The standing-still arms put on 294 items between them, and 1 waited.

## How long items wait

From each run's `waited` record: every worn item her level hadn't reached, from when she wore it (or the run began) to
the level-up that switched it on.

| Arm | Items put on | Waited | Median wait | Longest | Never came on |
|---|---|---|---|---|---|
| replay | 94 swaps, plus about 9 worn from the start | 132 (all worn from the start) | **4.5 min** (p75 5.0) | 13.9 min | 0 (2 swapped off first, after 4.8 min) |
| fresh | 388 | 1 | 0.4 min | 0.4 min | 0 |
| continued | 253 | 1 | 3.0 min | 3.0 min | 0 |
| afk-hell | 220 | 1 | 3.6 min | 3.6 min | 0 |
| afk-1, afk-2, afk-5 | 74 | 0 | | | |

- **The returning player's kit** asks 25 for most of it: 71 of the 132 waits are 25, D2's levelreq of the exceptional
  bases a finished Normal wears (armor.txt and weapons.txt levelreq). The rest spread from 3 to 45, set by their
  affixes' levelreq.
- **She climbs past it fast.** With Charsi's ranks the replay hero is level 12-20 at 3:00, 24-36 at 6:00 and 40-46 at
  12:00. Half her items come on by 4.5 minutes, in Act I; in 12 of 14 runs everything she wore was on by 11.9
  minutes (median), early in Act II. The longest waits are an Assassin's level-45 rares, about 14 minutes.

## Why the returning player is still ahead

D2's levels hold her Normal gear back for Act I only: the gear asks 25-45, and her level passes that within the first
12 minutes. What's left of her lead is what she brings besides the gear's stats:

- **Charsi's ranks** (the replay arm's CARRY profile, about 40,000 gold's worth): six ranks of each attribute, four of
  Replenish Life and three of Damage Reduced, from the first second. The review's decision 13 keeps the ranks and caps
  them if they push a run out of band. With the gear held back, the returning player is still out of band from Act I.
- **Her pace of levels**, which the gear's levels are measured against: level 24-36 at 6:00 where D2 players are 13-15 at
  Andariel. Phases 2 and 3 (the threat clock, the hero in D2's units) slow it, and with it the gear comes on later.
  This arm doesn't split the ranks' share from the gear's.

So the ticket's done-when for this arm (Acts I-II within 25% of a fresh hero's) isn't met by this rule alone. It falls
to the ranks' cap (decision 13) and phase 2-3's level pace.

## Checked in the browser

A Sorceress at level 1 wearing a Harlequin Crest (asking 62) and a Snake's Amulet (asking 4): the Crest's tile is red on
the paper doll and its box reads "Required Level: 62" in D2's red, and her Life (80) and attributes show none of its
stats. A level-up to 4 switched the amulet on with "Snake's Amulet: active" over her head.
Screenshots: tools/harness/reports/hor451/ (git-ignored).
