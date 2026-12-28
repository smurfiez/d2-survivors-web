# Pacing today: the numbers on main (HOR-394)

2026-10-17, main e2f7a44 (build 20261016 + HOR-405). Measurement only: no game rule changed. The harness gained an AFK
mode and per-minute tallies of life, healing, slots, chests and hits (below, "Harness additions"). Players and the
developer say the hero gets powerful too fast: every skill and passive maxed by mid Act III on Normal, the first 10-15
levels too quick, and Nightmare and Hell that feel like level-1 monsters. This is the hard data on that, for the
design review.

## The numbers that matter

| | I | II | III | IV | V |
|---|---|---|---|---|---|
| **Her level over the field** (end of act; Normal: the field's monstats Level, Nightmare/Hell: D2's area level) | | | | | |
| Normal | +18 | +24 | +26 | +28 | +13 (Baal's Throne, 43) |
| Nightmare, fresh | −6 | −3 | −1 | +4 | +4 |
| Hell, fresh | −35 | −33 | −28 | −23 | −14 |
| Nightmare, continued | +30 | +25 | +24 | +24 | +19 |
| Hell, continued | +15 | +9 | +7 | +6 | +6 |
| **P/T** (power over threat, fresh Normal Act I = 1, kiting) | | | | | |
| Normal | 1.0 | 1.1 | 2.1 | 2.2 | 5.2 |
| Nightmare, fresh | 1.8 | 1.4 | 3.4 | 4.4 | 7.1 |
| Hell, fresh | 1.9 | 1.8 | 3.0 | 4.6 | 8.9 |
| Nightmare, continued | 2.0 | 1.4 | 2.2 | 1.9 | 1.9 |
| Hell, continued | 1.7 | 1.1 | 1.5 | 1.0 | 1.3 |
| **Lives lost a minute** (kiting) | | | | | |
| Normal | 0.16 | 0.07 | 0.08 | 0.26 | 0.07 |
| Nightmare, fresh | 0.18 | 0.05 | 0.05 | 0.08 | 0.05 |
| Hell, fresh | 0.22 | 0.05 | 0.06 | 0.08 | 0.06 |
| Nightmare, continued | 0.05 | 0.05 | 0.08 | 0.13 | 0.11 |
| Hell, continued | 0.19 | 0.14 | 0.09 | 0.14 | 0.14 |

Fresh: hor414 `m414-before` (smart, kiting, `--equip`, Nightmare and Hell with the modest kit; 14 runs each).
Continued: hor383-continued (the continued rules that shipped). Both read the same on today's main within their
spread (below).

- **The build fills at 19:18** (median, level 50, Act III) on fresh Normal, 18:09 on Nightmare and 16:58 in Hell. Its
  six skill slots fill at 14:30 (level 47), its passive slots at 7:30. Evolutions start at 4:00 and are all done by
  9:00-10:40 (four a run).
- **Chests double the cards.** A fresh Normal run opens 64 chests (59 level-ups and 4 evolutions) next to its 65
  experience level-ups. Every super unique drops one (10, 10, 11, 5 and 19 an act), plus three champion packs an act.
- **Levels:** 2 at 0:12, 5 at 0:37, 10 at 1:29, 15 at 2:33, 20 at 3:46, 30 at 5:56 (Andariel's arrival), 40 at 9:46, 50
  at 18:41. On fresh Hell, level 30 comes at 2:29.
- **Standing still (AFK):** on Normal, 0 of 14 heroes survive standing from Act I, II or III's start (dead in 0.3, 0.8
  and 1.9 minutes, median); from Acts IV and V, 4 and 5 of 14 stand to Baal. Fresh Hell: 0 of 14 from Act I, 5 of 14
  from Act III, **10 of 14 from Act V**. Continued: 1 of 14 stands through Nightmare and Hell (73 minutes), and 4 of 14
  stand through all of a continued Hell (36-37 minutes).
- **Deaths, kiting:** fresh Normal 3 in 14 runs (all Act IV), Nightmare 0, Hell 2; continued Nightmare 1, Hell 2
  (hor383); today's continued runs 0 in 14. A gearless first run dies far more: 10 of 21, 7 of them in Act IV.
- **Why it's safe:** a fresh field's monsters hit for 11-40 on every difficulty and act while her life grows 6-7 times
  and gear and passives take two thirds of each hit off. An average monster needs 16 hits to kill her in Normal's Act I
  and 96-112 in Act V on every difficulty. Her pace is 1.7-3.7 times the field's, and from Act III on 84-95% of what
  still hurts her comes from missiles.

## How it's measured

- **Baselines read:** `tools/harness/reports/baseline/hor414/m414-before` (1df05ff: 7 classes, Normal, Nightmare and
  Hell, kite and god, 2 runs, `--equip --carry modest`; smart builds only here), `hor383-continued/continued` (c594df1:
  `--from-act 5 --continue 2 --minutes 150 --equip`).
- **New on today's main** (e2f7a44 with this branch's harness additions; `tools/harness/reports/hor394-today/`, git
  ignored): 280 runs, 0 errored, smart builds, kiting driver, `--workers 3 --max-load 16 --port-from 24600`, Vite on
  24690:

| Folder | Command (all with `--classes amazon,assassin,barbarian,druid,necromancer,paladin,sorceress --builds smart --modes kite`) | Runs |
|---|---|---|
| `normal-kite` | `--difficulties normal --runs 3 --equip --fresh` | 21 |
| `gearless` | `--difficulties normal --runs 3 --fresh` (no gear, no Charsi ranks) | 21 |
| `hard-kite` | `--difficulties nightmare,hell --runs 2 --equip --carry modest --fresh` | 28 |
| `afk-normal-1` | `--difficulties normal --runs 2 --equip --afk` | 14 |
| `afk-normal-2` … `-5` | the same `--afk --from-act 2` … `5` (`normal-kite`'s checkpoints) | 4 × 14 |
| `afk-hard-1`, `-3`, `-5` | `--difficulties nightmare,hell --runs 2 --equip --carry modest --afk`, and `--from-act 3`, `5` (`hard-kite`'s) | 3 × 28 |
| `afk-cont6` | `--difficulties normal --runs 2 --equip --from-act 5 --continue 2 --minutes 150 --afk-from 6` | 14 |
| `afk-cont11` | the same with `--afk-from 11` (kites Nightmare, stands in Hell) | 14 |
| `cont-kite` | `--difficulties normal --runs 2 --equip --from-act 5 --continue 2 --minutes 150` | 14 |

- **Read with** `node tools/harness/pacing.ts --dir <dirs> --builds smart [--split] [--minutes] [--levels] [--build]
  [--life] [--hits] [--afk] [--chests]`. The level over the field for older runs' Nightmare and Hell, the gear and the
  field tables came from scratch scripts on the same records (D2's area levels from `items.ts AREA_LEVELS`).
- **Columns:** P/T as the pacing review defines it (`2026-10-16-pacing.md`): her damage a second (overkill included)
  times her effective life over the field's arriving life a second times its average hit, against fresh Normal's Act
  I (kiting, 16.7 raw). Lives a minute: damage taken over her average maximum life. Clear: her damage a second over
  the field's arriving life a second. Elite: a champion's or unique's seconds from arrival to death.
- **Caveat:** the AFK and continued runs from checkpoints warn "STALE for class changes": the driver changed after
  `normal-kite` saved them, in its tallies only, so the heroes they hold are what that driver built.

## Part 1: the systems sheet

All as on main today. Lines are `src/game/` unless said.

### Experience

| Rule | Value | Where |
|---|---|---|
| A level's cost | `round((5 + 4·(L−1)^1.35) · 1.1^max(0, L−25))`: 5 to reach 2, 71 to reach 11, 203 to 21, 534 to 31, 2,081 to 41, 7,380 to 51, 24,677 to 61, 79,258 to 71 | `experience.ts:8` |
| In all, from level 1 | 304 to level 10, 1,713 to 20, 4,997 to 30, 17,270 to 40, 62,075 to 50, 0.71 M to 70 | |
| Cap | 99; experience stops there | `config.ts:20`, `experience.ts:17-32` |
| ExpRatio | every gain from level 70 × 976/1024, falling to 5/1024 at 99, level by level | `experience.ts:48`, `:79-81` |
| A kill | its monstats Exp / 18, × its share of D2's jump on Nightmare and Hell; champion ×10, unique ×20, act boss ×4 | `bestiary.ts:234`, `:846`; `enemies.ts:34-37` |
| Level-difference penalty | `above = hero level − LEVEL_LEAD (18) − monster level`: full to 5 above, then 207, 159, 110, 61, 13 / 256 at 6-10+. It starts 24 levels over the monster | `experience.ts:52-61`, `:109-112` |
| The penalty's monster level | Normal: monstats Level, +2 a champion, +3 a unique or its minion; an act boss its own (12, 22, 26, 40, 60). Fresh Nightmare and Hell: **Normal's** even climb by world time, 1 → 43 over 30 minutes | `experience.ts:69`, `:89-93`; `items.ts:968-1002` |
| Continued Nightmare and Hell | the difficulty's own area level along its acts' clock (Nightmare 36 → 66, Hell 67 → 85), act bosses at their levels there | `experience.ts:101-106`; `items.ts:968-979` |
| Share of D2's jump, fresh | `TAKEN`: life 0.25, damage 0.25, experience 0.25 | `difficulty.ts:54` |
| Share of D2's jump, continued | `CONTINUED_TAKEN`: life 1 (Nightmare) and 0.9 (Hell), damage 1, experience 1 | `difficulty.ts:73-79` |
| Gems | a kill's experience lies as a gem; it flies to her within 70 px (×1.4 a Telekinesis level, and gear's pickup radius); what's left at the act's end is swept into her experience | `combat.ts:409`; `player.ts:28`; `pickups.ts:394`, `:427-443` |

A kill's worth, the spawn mix's average by act (the bestiary on the catalog, before elites):

| | I | II | III | IV | V |
|---|---|---|---|---|---|
| Normal | 3.4 | 11.2 | 20.2 | 41.2 | 141 |
| Nightmare, fresh | 8.7 | 24.9 | 42.9 | 84.6 | 225 |
| Hell, fresh | 15.4 | 42.2 | 67.8 | 126 | 309 |
| Nightmare, continued | 152 | 290 | 424 | 763 | 1,060 |
| Hell, continued | 1,558 | 2,379 | 2,675 | 3,759 | 3,844 |

Level 2 is two Act I kills and level 10 about ninety. A fresh Hell Act I kill is worth 4.5 Normal ones, and its penalty
reads it as level 1-10: a fresh Hell hero is level 30 at 2:29, a Normal one at 5:56.

### Level-ups, slots and the build

| Rule | Value | Where |
|---|---|---|
| Cards a level-up | 3 | `upgrades.ts:290` |
| Rerolls, skips, banishes | 2 each a run, +1 a Charsi rank (3 ranks of each) | `upgrades.ts:202-215`; `meta.ts:157-183` |
| What a card is | a new skill (a free slot, its required level reached), a skill +1, a new passive, a passive +1. A pending catalyst is 4 times as likely, a skill that evolves 2 (4 once its catalyst is held); the last free passive slots are kept for pending catalysts | `upgrades.ts:290-344`, `:867-911` |
| Required levels (HOR-119) | D2's tiers 1, 6, 12, 18, 24, 30; the shared passives at 1; our evolutions a tier above their base | `classes/reqLevels.ts:1-8` |
| Skill level cap | `min(max, character level − required level + 1)` | `upgrades.ts:859-861` |
| Slots | 6 skills, 6 passives; +2/+2 each difficulty continued past Baal (8/8, 10/10), the new ones offered at once | `config.ts:10-17`; `upgrades.ts:194-195`, `:287-298` |
| Max levels | skills 8, passives 5 (Telekinesis 3), evolutions 1 | the kits; `upgrades.ts:48-55` |
| Once nothing levels | +5 points of an attribute (a hand of only those banks them, no pause) or +1 to a tree (3 a tree); a potion or gold once those are banished | `upgrades.ts:58-113`, `:301-311`, `:353-361` |
| Respec | with the skill slots full, a late skill (required 18+) in place of an early one of its tree, keeping its levels | `upgrades.ts:914-954` |
| Evolution | the base at its max, its catalyst passive held, the character at both required levels: the next chest evolves it | `upgrades.ts:774-784`, `:459-469` |
| A chest | an evolution if one is ready, else a level-up; an act boss's 1, 3 or 5 (85/12/3%: 1.36 on average) | `upgrades.ts:459-493` |
| Who drops one | the last of each champion pack (Normal's three an act, at 1:30, 3:00 and 4:30; Nightmare's and Hell's extra packs none), every super unique and quest unique (no random unique), every act boss | `combat.ts:80-92`, `:409-414`; `acts/index.ts:15-27`; `stage.ts:530-549`, `:754-770` |
| Build full | every slot filled and at its max (`buildComplete`), noted as `buildFullAt` | `upgrades.ts:642-649`; `Game.ts:1621-1625` |

Super and quest uniques a run meets, each a chest when it falls: Act I 10, II 10, III 11, IV 5, V 19 (the acts' event
lists, `acts/act1.ts`-`act5.ts`). Chests a fresh Normal run opened (`normal-kite`, medians; a chest left on the floor
opens in the next act):

| | I | II | III | IV | V | Run |
|---|---|---|---|---|---|---|
| Chests | 8 | 13 | 10 | 9 | 22 | 64 |
| Level-ups in them | 6 | 12 | 9 | 8 | 22 | 59 |
| Evolutions | 2 | 2 | 0 | 0 | 0 | 4 |

Nightmare and Hell open about as many (9-13 an act, 21-22 in Act V). A run's experience level-ups: 65 (the gearless
run 60, with 47 chests).

### A skill's power by level

D2 puts 20 hard points in a skill; a card level here stands for 2.5 of them (`gearHooks.ts:14-24`). Synergies are D2's
percentages × 0.5 a level (`classes/kit.ts:149`), from learned levels only (`skills.ts:105-118`); an evolution keeps its
base's synergies and counts its base at its max. Gear's +skills add card levels one for one (`skills.ts:14-17`,
`items.ts:3380-3390`): +1 to all skills is an eighth of a skill's range, where D2's is a twentieth. An evolution has one
level and grows with +skills as its base would past its max, at least +15% a level (`classes/kit.ts:255-269`,
`skills.ts:121-168`).

What the character screen shows a second (`skillDamage.ts shownDamage`, a plain hero: no gear, passives or attributes;
an area skill counts 3 monsters round its target):

| Skill | L1 | L4 | L8 | L8, synergies maxed | L8 +1 / +3 / +6 skills | Evolved (base maxed) | Evolved +1 / +3 / +6 |
|---|---|---|---|---|---|---|---|
| Fire Bolt → Fire Ball (Warmth) → Meteor (Enchant); `sorceress.ts:85-88`, `:478`, `:810`, `:838` | 25 | 100 | 413 | (none) | 607 / 991 / 1,777 | Fire Ball 1,030 (+56% from Fire Bolt); Meteor 2,394 (+98%) | Fire Ball 1,513 / 2,469 / 4,427; Meteor 3,519 / 5,742 / 10,295 |
| Blessed Hammer → Hammer of Zakarum (Concentration); `paladin.ts:1098`, `:1314` | 9 | 45 | 199 | (its synergies are passives) | 295 / 483 / 863 | 291; 495 with Blessed Aim and Vigor at 5 | 430 / 705 / 1,259 |
| Magic Arrow (D2's columns at 2.5 points a level); `amazon.ts:81-90`, `:249` | 19 | 106 | 496 | (none) | 739 / 1,223 / 2,206 | (no evolution) | |
| Multiple Shot → Strafe (Critical Strike); `amazon.ts:349`, `:577` | 37 | 175 | 613 | (none) | 787 / 1,240 / 2,251 | 660 | 847 / 1,334 / 2,422 |
| Teeth → Bone Spear (Bone Wall) → Bone Spirit (Bone Armor); `necromancer.ts:283`, `:534`, `:572` | 41 | 242 | 886 | 1,453 (+64%) | 1,231 / 1,792 / 3,053 | Bone Spear 303 (422 with its synergies); Bone Spirit 635 (830) | Bone Spirit 883 / 1,285 / 2,189 |
| Raise Skeleton (2 → 6 skeletons) | 53 | 331 | 944 | | 1,056 / 1,493 / 2,424 | | |
| Double Swing → Frenzy (Increased Speed) | 37 | 106 | 248 | 347 (+40% from Bash) | 295 / 408 / 630 | 216 (321 with its synergies) | 257 / 355 / 548 |

A skill's eight levels multiply what it deals by 7 to 22 (more missiles, each harder, sooner): Fire Bolt goes from one
bolt of 21 every 0.85 s to four of 49 every 0.48 s. An evolution adds ×2.5 for a fire Sorceress (Fire Ball on a maxed
Fire Bolt) and ×5.8 by Meteor, less or nothing elsewhere (Strafe ×1.1, Hammer of Zakarum ×1.5, Bone Spear ×0.3 on one
target next to a maxed Teeth). Masteries, attributes and gear multiply all of it on top. Typical gear carries +0 to
+3 skills (the gear table below): a maxed base at +3 deals 2-2.4 times its +0.

### Passives

| Passive | A level | At max | Where |
|---|---|---|---|
| Vitality (shared) | +20 maximum life | +100 | `upgrades.ts:15-23` |
| Faster Cast Rate (shared) | skills recharge 8% faster (×0.92) | ×0.66 | `upgrades.ts:24-31` |
| Faster Run/Walk (shared) | +10% speed (×1.1) | ×1.61 | `upgrades.ts:32-39` |
| Replenish Life (shared) | +1 life a second | +5/s | `upgrades.ts:40-47` |
| Telekinesis (shared) | pickup radius ×1.4 | ×2.74 (3 levels) | `upgrades.ts:48-55` |
| Masteries (Sorceress; Necromancer's Bone Wall and Lower Resist; Druid's Fire Claws and Cyclone Armor) | +10% to an element | +50% | class kits |
| Damage taken (Energy Shield, Bone Armor 8%; Iron Skin 7%; Fade, Defiance 6%; Cyclone Armor 5%; Natural Resistance 4%) | × (1 − share) | ×0.66 (8%) to ×0.82 (4%) | class kits |
| Weapon masteries (Barbarian, Assassin) | +6-12% physical, +1.5-3% crit | +30-60%, +7.5-15% | `barbarian.ts`, `assassin.ts` |
| Amazon | crit +6%, damage +8%, pierce +12%, Dodge/Avoid/Evade +5-7% | 30-60% | `amazon.ts` |
| Paladin's 20 auras | +10% an element or physical, a resistance +85% and +4% to its max, Prayer 5 life a second (25), Thorns, Conviction, Vigor +25-43% speed | | `paladin.ts` |

Gear's +all, +tree and +one-skill raise a class passive past its max (HOR-386, `upgrades.ts:129-157`); the shared five
take none.

### Gear

- **No requirements:** no item asks a level, Strength or Dexterity (README). Any gear the class can use goes on from the
  first minute, and a drop can be any unique its item level reaches.
- **Drops:** a champion's a third of the time, a super unique's half, the horde's 3% a kill (more as its level rises)
  at most once every 3 minutes, an act boss's two rare or better (`combat.ts:34-40`, `:414-450`).
- **What it adds:** Damage Reduction to a cap of 50% (`items.ts:2536`, `:3380-3412`), resistances (cap 75%), life,
  Faster Cast Rate, Attack Damage, +skills, attributes. What the `--equip` heroes wore as each act began (hor414 and
  hor383-continued, medians):

| Segment | Act start | Items | Rares / uniques | Damage Reduction % | +all/class skills | +tree skills | FCR % | +Life | Avg resist % |
|---|---|---|---|---|---|---|---|---|---|
| Normal | II / III / IV / V | 6 / 8 / 9 / 9 | 2/1, 4/2, 4/2, 4/3 | 18 / 23 / 26 / 32 | 0 | 0 / 1 / 1 / 2 | 2 / 7 / 10 / 12 | 0 / 10 / 16 / 20 | 6 / 21 / 29 / 30 |
| Nightmare, fresh (modest kit) | I / III / V | 7 / 9 / 9 | 0/0, 4/2, 4/4 | 22 / 45 / 49 | 0 / 0 / 1 | 0 / 2 / 2.5 | 4 / 20 / 30 | 4 / 25 / 48 | 6 / 26 / 27 |
| Hell, fresh (modest kit) | I / III / V | 7 / 10 / 10 | 0/0, 3/3, 4/5 | 26 / 50 / 50 | 0 / 1 / 3 | 0 / 4 / 2.5 | 0 / 25 / 43 | 7 / 27 / 27 | 9 / 29 / 32 |
| Nightmare, continued | I / V | 10 / 10 | 5/3, 4/5 | 36 / 50 | 1 / 1 | 3 / 2 | 14 / 38 | 21 / 29 | 27 / 25 |
| Hell, continued | I / V | 10 / 10 | 4/5, 2/7 | 50 / 50 | 2 / 2 | 2 / 3 | 38 / 43 | 45 / 25 | 24 / 27 |

Damage Reduction does most of it: gear halves every hit from Hell's Act II and Nightmare's Act IV on.

### Charsi's ranks (`meta.ts:100-200`)

| Rank | Each | Ranks | All of them | Cost of all |
|---|---|---|---|---|
| Strength / Dexterity / Vitality / Energy | +5 points: +5% physical / +1% crit and +3% Attack Damage / +20-40 life / +5% spell damage | 10 each | +50% physical or spell, +200-400 life | 14,260 each |
| Gold Find / Magic Find | +10% / +10 | 10 each | +100% / +100 | 14,260 / 21,390 |
| Damage Reduced | 2% less damage a rank (× (1 − 0.02 · rank)) | 5 | 10% less | 7,060 |
| Replenish Life | +0.5 life a second | 5 | +2.5/s | 4,230 |
| Rerolls / Skips / Banishes | +1 a run | 3 each | +3 each | 2,710 / 1,810 / 2,710 |
| Resurrect | back at half life once more a run | 2 | 2 | 3,830 |

Rank n costs `base · n^1.5`, rounded to 10 (`meta.ts:230-231`): 115,040 gold for every rank, about 18 full Normal runs
(a Normal clear banks 6,000-6,800). Past its last rank an endless one is worth 0.2/√k of a rank (`meta.ts:233-262`).
The harness's modest kit (`carryOver.ts:84-93`) carries into Nightmare 4 ranks of each attribute (+20% physical or
spell, +80-160 life), 2 of Damage Reduced and 3 of Replenish; into Hell 6 of each attribute, 3, 4 and one Resurrect.

### The field

| Rule | Value | Where |
|---|---|---|
| Density | a floor of 25 + 13 a minute of the act's clock (90 at 5:00, 390 at most), topped up 8 a frame; on top, a batch every second of 1 + ⌊minute / 3⌋; never past 450 alive. An act boss's lair keeps 25 and sends no batches | `field.ts:22-44`; `stage.ts:253-297`; `config.ts:8` |
| Ranged cap | the kinds that fight from afar stop coming at a third of the floor, at least 30 | `field.ts:46-68` |
| Toughening | life × (1 + act seconds / 200): ×2.8 at 6:00, from ×1 again each act | `enemies.ts:402`; `difficulty.ts:247-249` |
| Life | monstats HP × 4 × the difficulty's share × toughening | `bestiary.ts:226`, `:876` |
| Hit | monstats damage × 3 × `monsterHitShare(level)`: 1 up to Normal level 10, then a D2 character's Vitality life at 10 over at its level (0.8 at 14, 0.6 at 21, 0.5 at 24-27, 0.4 at 39). Fresh Nightmare/Hell: × D2's jump^0.25, and the same share by its Normal level. Continued: D2's jump in full, no share | `bestiary.ts:227`, `:762-790`; `difficulty.ts:275-290`; `enemies.ts:462-486` |
| Monster level | Normal: monstats Level, the spawn mix's average 5 / 16 / 23 / 28 / 37 by act. Nightmare and Hell: D2's area levels (Nightmare 36-68, Hell 67-87) | `items.ts:1017-1066` |
| Champions | a pack of 2-3 of one kind and flavour (Champion 60%, Fanatic 15%, Berserker 15%, Ghostly 10%; Hell: Possessed 15%): life ×8 (Nightmare ×6.7, Hell ×5.3), hit ×1.5, speed ×1.15, experience ×10. Every 90 s of an act on Normal; every 30 s on Nightmare and 18 s in Hell, the extra packs four in five a random unique (2 random mods on Nightmare, 3 in Hell, 3-6 minions) and no chest | `enemies.ts:27-37`, `:362-376`; `difficulty.ts:153-217`; `stage.ts:530-600`, `:754-770`; `randomUniques.ts:10-80` |
| Super uniques | scripted (10, 10, 11, 5, 19 by act): life ×12 (Nightmare ×9, Hell ×6; D2's quest bosses ×3), hit ×1.25, experience ×20, minions' life ×2; +1 random mod on Nightmare, +2 in Hell | `enemies.ts:35-49`, `:416-460`; `difficulty.ts:144-148` |
| Act bosses | life 2048 · √(its life / 4096) × its gain × the act's (Andariel ×3, Duriel ×2, Mephisto ×1.5, Diablo ×1.25, Baal ×2) × toughening at arrival (×2.8 to ×10); ×4 continued. Hit: D2's share of a D2 character's life at its level | `enemies.ts:42-47`, `:428-438`; `acts/act1-5.ts`; `difficulty.ts:297-316` |
| The doom | after 60 s (65 on Nightmare, 70 in Hell; +30 s continued) the boss takes twice the damage every 10 s and its life ebbs (cubic) to nothing by 2:20 (2:30, 2:40) | `stage.ts:64-72`, `:366-404`; `difficulty.ts:87`, `:160-217` |

The act bosses' life as they arrive:

| | Andariel | Duriel | Mephisto | Diablo | Baal |
|---|---|---|---|---|---|
| Normal | 17,203 | 37,216 | 47,734 | 77,113 | 208,306 |
| Nightmare, fresh | 38,163 | 71,945 | 89,484 | 123,446 | 302,381 |
| Hell, fresh | 47,602 | 79,816 | 94,905 | 130,636 | 432,834 |
| Nightmare, continued | 1.67 M | 2.08 M | 2.36 M | 2.03 M | 3.70 M |
| Hell, continued | 2.68 M | 2.32 M | 2.27 M | 2.06 M | 11.6 M |

The field as the runs met it (kiting, `--equip`; the ordinary monsters on the field each minute; hor414 for fresh,
hor383-continued for continued), life / hit:

| | I | II | III | IV | V |
|---|---|---|---|---|---|
| Normal | 181 / 11 | 546 / 21 | 877 / 21 | 1,563 / 26 | 6,172 / 18 |
| Nightmare, fresh | 380 / 17 | 1,029 / 28 | 1,607 / 28 | 2,718 / 34 | 9,031 / 25 |
| Hell, fresh | 633 / 22 | 1,599 / 35 | 2,385 / 34 | 3,982 / 40 | 12,508 / 29 |
| Nightmare, continued | 4,614 / 77 | 7,455 / 90 | 10,390 / 100 | 15,412 / 139 | 35,601 / 143 |
| Hell, continued | 17,737 / 194 | 27,617 / 208 | 34,892 / 211 | 50,906 / 278 | 111,805 / 280 |

A fresh run's monsters hit for 11-40 on every difficulty and act: the hit share and the fresh 0.25 of D2's jump keep
the hit flat while her life and mitigation climb.

### Sustain and defence

| Rule | Value | Where |
|---|---|---|
| Life | (charstats Vitality + 30) × 2 at level 1 (Sorceress 80, Necromancer 90, Amazon and Assassin 100, Barbarian, Paladin and Druid 110), + LifePerLevel × 2 a level (Sorceress 2 to Barbarian 4), + 4-8 a point of Vitality. A level adds its life, no refill | `life.ts:19-53` |
| Potions | barrels and urns (10 kept just off screen): 32% a healing potion (+30 life), 4% a rejuvenation (full), 6% a scroll. A potion picked up is drunk at once unless she's at full life, then it goes in the belt; the belt drinks only on 1-4 (no auto-use). The Barbarian's Find Potion: 1% a kill a level | `pickups.ts:360-366`, `:465-500`; `belt.ts:9-41`; `stage.ts:23`, `:618-626` |
| The potion card | Full Rejuvenation, once every card is maxed or banished | `upgrades.ts:296`, `:444-446` |
| Regeneration | Replenish Life +1/s a level (5), Charsi +0.5/s a rank (2.5), gear ⅓ a point, Prayer 5-25/s | `upgrades.ts:40-47`; `meta.ts:143-152`; `items.ts:3362` |
| Leech | gear's Life Stolen × the monster's Drain (100 Normal, 75 Nightmare, 50 Hell; 0 for skeletons) ÷ 1 / 2 / 3 by difficulty × 0.5, of the life the blow took | `strikes.ts:98-100`, `:192-206` |
| Defence | no Defense and no chance to be missed: every blow and missile lands unless avoided (the Amazon's Dodge, Avoid and Evade, the Assassin's Weapon Block, the Sorceress's armors) or blocked (D2's shield formula, 75% at most, a third of it while moving); Iron Maiden and Spirit of Barbs strike back but stop nothing | `combat.ts:319-357`; `enemies.ts:997-1013`; `monsterMissiles.ts:144-158`; `necromancer.ts:1220-1245`; `druid.ts:1020-1035` |
| Damage taken | × `damageTaken` (gear's Damage Reduction to 50%, passives, Charsi), × resistance for an element (cap 75%; Nightmare −40, Hell −100), then Absorb (cap 40%) | `combat.ts:243-297`; `items.ts:2536`; `difficulty.ts:189`, `:212` |
| Revives | none on a fresh profile; Charsi's Resurrect, 2 at most, at half life | `meta.ts:184-193`; `Game.ts onLifeGone` |

## Part 2: the curves today

### By act

Kiting, smart builds, `--equip`, medians. Fresh: hor414 (14 runs a difficulty; Nightmare and Hell with the modest
kit). Continued: hor383-continued (12-14 runs). Over field: her level minus the field's monster level over the act's
minutes and as it ended. Lowest: the median run's lowest share of life in the act, then the worst run's (0: she died
there; 5-second samples).

| Segment | Act | Level | Over field (mid, end) | Kills/min | Clear | P/T | Lives/min | Taken/min | Lowest (median, worst) | Elite s | Boss s | Deaths |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Normal | I | 30 | +14, +18 | 254 | 1.1 | 1.0 | 0.16 | 28 | 0.56, 0.38 | 16 | 45 | |
| | II | 45 | +23, +24 | 445 | 1.2 | 1.1 | 0.07 | 18 | 0.77, 0.30 | 9 | 18 | |
| | III | 51 | +25, +26 | 527 | 1.2 | 2.1 | 0.08 | 28 | 0.85, 0.41 | 11 | 14 | |
| | IV | 57 | +28, +28 | 519 | 1.2 | 2.2 | 0.26 | 91 | 0.73, 0 | 9 | 10 | 3 |
| | V | 70 | +24, +13 | 465 | 1.1 | 5.2 | 0.07 | 31 | 0.95, 0.73 | 7 | 18 | |
| Nightmare, fresh | I | 37 | −8, −6 | 321 | 1.2 | 1.8 | 0.18 | 49 | 0.87, 0.04 | 16 | 35 | |
| | II | 46 | −3, −3 | 428 | 1.1 | 1.4 | 0.05 | 16 | 0.89, 0.39 | 12 | 17 | |
| | III | 54 | −1, −1 | 555 | 1.1 | 3.4 | 0.05 | 25 | 0.90, 0.41 | 9 | 14 | |
| | IV | 62 | +3, +4 | 571 | 1.2 | 4.4 | 0.08 | 75 | 0.93, 0.51 | 8 | 11 | |
| | V | 71 | +5, +4 | 483 | 1.1 | 7.1 | 0.05 | 44 | 0.96, 0.38 | 5 | 17 | |
| Hell, fresh | I | 38 | −36, −35 | 258 | 1.1 | 1.9 | 0.22 | 76 | 0.81, 0 | 15 | 48 | 1 |
| | II | 47 | −34, −33 | 335 | 1.3 | 1.8 | 0.05 | 28 | 0.91, 0.37 | 9 | 10 | |
| | III | 55 | −29, −28 | 535 | 1.4 | 3.0 | 0.06 | 40 | 0.90, 0.54 | 7 | 9 | |
| | IV | 63 | −24, −23 | 499 | 1.4 | 4.6 | 0.08 | 57 | 0.95, 0.40 | 5 | 8 | |
| | V | 72 | −16, −14 | 418 | 1.2 | 8.9 | 0.06 | 49 | 0.97, 0 | 5 | 12 | 1 |
| Nightmare, continued | I | 72 | +33, +30 | 505 | 1.3 | 2.0 | 0.05 | 42 | 0.95, 0.06 | 8 | 97 | |
| | II | 74 | +27, +25 | 460 | 1.1 | 1.4 | 0.05 | 39 | 0.97, 0.37 | 9 | 64 | |
| | III | 79 | +25, +24 | 560 | 1.2 | 2.2 | 0.08 | 60 | 0.95, 0.25 | 10 | 44 | |
| | IV | 82 | +24, +24 | 463 | 1.2 | 1.9 | 0.13 | 188 | 0.93, 0 | 10 | 36 | 1 |
| | V | 85 | +20, +19 | 430 | 1.1 | 1.9 | 0.11 | 173 | 0.91, 0.12 | 5 | 61 | |
| Hell, continued | I | 87 | +18, +15 | 453 | 1.3 | 1.7 | 0.19 | 186 | 0.86, 0 | 6 | 40 | 1 |
| | II | 89 | +12, +9 | 418 | 1.1 | 1.1 | 0.14 | 249 | 0.68, 0.10 | 8 | 20 | |
| | III | 90 | +9, +7 | 503 | 1.2 | 1.5 | 0.09 | 151 | 0.95, 0.12 | 9 | 30 | |
| | IV | 91 | +6, +6 | 394 | 1.1 | 1.0 | 0.14 | 300 | 0.87, 0 | 13 | 15 | 1 |
| | V | 91 | +7, +6 | 370 | 1.1 | 1.3 | 0.14 | 227 | 0.98, 0.29 | 6 | 126 | |

- **God mode's P/T** (against god's own Normal Act I): fresh Normal 1.0 / 0.8 / 1.3 / 1.7 / 2.6, Nightmare 1.5 / 1.2 /
  2.5 / 2.7 / 4.9, Hell 1.4 / 1.3 / 2.6 / 3.4 / 5.9; continued Nightmare 1.6 to 1.3, Hell 1.3 to 0.8.
- **Today's main** (`normal-kite`, `hard-kite`, `cont-kite`; P/T against their own Normal Act I) reads the same within
  the spread: Normal level 31 / 44 / 51 / 56 / 67, kills 309 / 421 / 473 / 492 / 399, lives 0.14 / 0.05 / 0.05 / 0.19 /
  0.14, P/T 1.0 / 0.9 / 1.5 / 2.1 / 4.1, deaths 3 of 21 (two Sorceresses in Act I, a Paladin in IV). Nightmare P/T 1.6 /
  1.1 / 2.8 / 4.5 / 7.8 (1 death in 14), Hell 1.6 / 1.1 / 2.4 / 3.1 / 6.9 (none). Continued, with the driver's slot fix
  (below): no death in 14, lives 0.02-0.11 a minute, P/T 1.2-2.0 on Nightmare and 0.8-1.7 in Hell, her level +28 over
  the field into Nightmare and +16 into Hell.
- **Life back** (regeneration, leech, potions; today's runs): 0.06-0.17 lives a minute on Normal, 0.05-0.13 on Nightmare
  and Hell, 0.02-0.10 continued: about what she loses. **Belt drinks: none** (the driver drinks below 40% of her life; a
  potion picked up while hurt is drunk at once and counts as life back).

On Normal she stands 24-28 levels over the field from Act II on, just past the 23 the level-difference penalty lets
through, so the penalty is what holds her level there. On fresh Nightmare and Hell she stays under D2's area level all
run (Hell by 14-36), yet loses 0.05-0.08 lives a minute from Act II on with 0.9 of her life at its lowest: the monsters
are scaled to her, not to their D2 level. A continued hero comes into Nightmare 30 levels over its monsters.

### By minute

Fresh Normal, kiting, today's main (`normal-kite`, 21 runs; each minute's median; lowest: the minute's lowest share,
by the frame; life back in lives):

| Minute | Act | Level | Over field | Kills | Lives | Lowest | Life back | Alive |
|---|---|---|---|---|---|---|---|---|
| 1 | I | 7 | +6 | - | 0.04 | 0.96 | 0.00 | 66 |
| 2 | I | 12 | +11 | 277 | 0.06 | 0.94 | 0.00 | 53 |
| 3 | I | 17 | +12 | 333 | 0.13 | 0.81 | 0.00 | 65 |
| 4 | I | 20 | +15 | 293 | 0.27 | 0.74 | 0.18 | 77 |
| 5 | I | 24 | +15 | 427 | 0.16 | 0.74 | 0.16 | 92 |
| 6 | I | 29 | +19 | 389 | 0.15 | 0.80 | 0.19 | 81 |
| 7 | II | 33 | +20 | 198 | 0.15 | 0.83 | 0.13 | 25 |
| 8 | II | 36 | +22 | 298 | 0.02 | 0.88 | 0.06 | 39 |
| 9 | II | 37 | +23 | 398 | 0.05 | 0.95 | 0.10 | 52 |
| 10 | II | 40 | +24 | 450 | 0.05 | 0.96 | 0.06 | 64 |
| 12 | II | 43 | +25 | 538 | 0.06 | 0.93 | 0.06 | 90 |
| 14 | III | 46 | +24 | 344 | 0.02 | 0.97 | 0.03 | 38 |
| 16 | III | 47 | +26 | 527 | 0.05 | 0.96 | 0.08 | 64 |
| 18 | III | 49 | +26 | 508 | 0.06 | 0.97 | 0.06 | 90 |
| 20 | IV | 51 | +26 | 387 | 0.13 | 0.94 | 0.12 | 26 |
| 22 | IV | 54 | +28 | 559 | 0.14 | 0.94 | 0.10 | 51 |
| 24 | IV | 55 | +28 | 471 | 0.25 | 0.89 | 0.18 | 60 |
| 26 | V | 57 | +26 | 314 | 0.11 | 0.93 | 0.15 | 29 |
| 28 | V | 60 | +23 | 412 | 0.16 | 0.96 | 0.20 | 51 |
| 30 | V | 63 | +24 | 514 | 0.13 | 0.97 | 0.16 | 46 |
| 32 | V | 66 | +22 | 464 | 0.06 | 0.97 | 0.05 | 33 |

The other segments, every third minute (hor414 and hor383; lowest from 5-second samples; a continued segment counts
from its own Act I):

| Minute | 1 | 3 | 6 | 9 | 12 | 15 | 18 | 21 | 24 | 27 | 30 | 33 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Nightmare, fresh: level / over field | 11 / −25 | 27 / −10 | 37 / −6 | 41 / −4 | 45 / −3 | 49 / −1 | 53 / 0 | 58 / +2 | 61 / +3 | 64 / +5 | 68 / +3 | - |
| kills / lives / lowest | - / 0.05 / 0.98 | 392 / 0.13 / 0.96 | 407 / 0.13 / 0.97 | 424 / 0.04 / 0.99 | 615 / 0.07 / 0.98 | 451 / 0.05 / 0.98 | 675 / 0.03 / 1.00 | 545 / 0.03 / 1.00 | 617 / 0.12 / 0.98 | 445 / 0.05 / 1.00 | 669 / 0.05 / 0.97 | |
| Hell, fresh: level / over field | 9 / −59 | 32 / −37 | 37 / −35 | 42 / −34 | 46 / −33 | 49 / −31 | 54 / −28 | 59 / −24 | 62 / −23 | 65 / −16 | 69 / −15 | 71 / −14 |
| kills / lives / lowest | - / 0.03 / 0.99 | 336 / 0.20 / 0.91 | 295 / 0.15 / 0.94 | 316 / 0.04 / 1.00 | 408 / 0.06 / 1.00 | 394 / 0.02 / 0.99 | 677 / 0.13 / 1.00 | 502 / 0.05 / 1.00 | 607 / 0.09 / 0.99 | 422 / 0.07 / 1.00 | 573 / 0.05 / 0.99 | 424 / 0.02 / 1.00 |
| Nightmare, continued: level / over field | 71 / +35 | 72 / +35 | 72 / +30 | 72 / +28 | 73 / +27 | 75 / +26 | 76 / +25 | 78 / +24 | 80 / +24 | 82 / +24 | 83 / +23 | 84 / +19 |
| kills / lives / lowest | 365 / 0.05 / 0.98 | 527 / 0.12 / 0.98 | 799 / 0.09 / 1.00 | 328 / 0.01 / 1.00 | 588 / 0.08 / 1.00 | 312 / 0.02 / 1.00 | 643 / 0.03 / 1.00 | 415 / 0.11 / 0.98 | 500 / 0.05 / 1.00 | 426 / 0.11 / 0.98 | 374 / 0.05 / 0.99 | 483 / 0.08 / 0.94 |
| Hell, continued: level / over field | 86 / +19 | 86 / +18 | 87 / +15 | 88 / +12 | 88 / +10 | 89 / +9 | 89 / +8 | 90 / +7 | 90 / +6 | 91 / +10 | 91 / +6 | 90 / +6 |
| kills / lives / lowest | 315 / 0.03 / 0.98 | 459 / 0.07 / 0.98 | 468 / 0.09 / 0.97 | 396 / 0.08 / 1.00 | 545 / 0.33 / 0.99 | 339 / 0.01 / 1.00 | 628 / 0.03 / 1.00 | 412 / 0.04 / 0.99 | 468 / 0.11 / 0.99 | 371 / 0.05 / 0.99 | 475 / 0.13 / 0.98 | 169 / 0.04 / 1.00 |

From Nightmare's and Hell's Act II on, the median minute's lowest life is 0.97-1.00 on the fresh difficulties (0.94-1.00
continued): "full health the whole time" is what the numbers say too. Past minute 33 a continued Hell slows to 2-170 kills a minute: its Baal (11.6 M life) and his doom.

### When it came

Each level (the level-up screens' world time; median, then the range of the classes' medians), hor414, 28 runs a
difficulty (kite and god):

| Level | 2 | 5 | 10 | 15 | 20 | 25 | 30 | 40 | 50 | 60 |
|---|---|---|---|---|---|---|---|---|---|---|
| Normal | 0:12 | 0:37 | 1:29 | 2:33 | 3:46 | 4:53 | 5:56 | 9:46 | 18:41 | 28:08 |
| classes | 0:06-0:24 | 0:21-1:06 | 1:15-2:12 | 2:19-3:18 | 3:22-4:45 | 4:11-5:52 | 5:30-6:45 | 9:11-10:47 | 17:18-20:28 | 27:27-32:03 |
| Nightmare, fresh | 0:13 | 0:24 | 0:48 | 1:14 | 1:54 | 2:36 | 3:16 | 8:00 | 15:56 | 23:07 |
| classes | 0:05-0:23 | 0:10-0:58 | 0:35-1:25 | 1:06-2:09 | 1:44-2:39 | 2:27-3:02 | 2:57-4:25 | 7:47-8:24 | 15:48-16:39 | 22:50-23:41 |
| Hell, fresh | 0:17 | 0:30 | 0:58 | 1:18 | 1:32 | 1:53 | 2:29 | 7:17 | 15:16 | 22:01 |
| classes | 0:05-0:23 | 0:09-0:53 | 0:27-1:50 | 0:43-3:11 | 1:05-3:49 | 1:34-5:35 | 2:08-6:46 | 6:51-8:01 | 14:07-15:46 | 21:06-22:59 |

Today's Normal (42 runs, with and without gear): 0:14, 0:34, 1:29, 2:39, 4:04, 5:08, 6:22, 10:08, 19:20, 28:29. Andariel
comes at 6:00-6:30 at level 29-31, Baal falls at 31-33 minutes at level 67-72. A continued run comes into Nightmare at
64-74, into Hell at 82-89, and ends near 91 (ExpRatio).

The slots, the build and the evolutions, fresh (the minute the six skills and six passives first filled, the build
first full, the evolutions; medians; hor414 by each minute's build, today's by the slot and chest logs):

| | Skills 6/6 | Passives 6/6 | Both (level) | Build full (level, act) | Not filled | Evolutions | First / last |
|---|---|---|---|---|---|---|---|
| Normal (hor414) | 14:30 | 7:30 | 14:30 (47) | 19:21 (50, III) | 1 of 28 | 4 | 4:00 / 9:00 |
| Normal (today, `--equip`) | 14:49 | 8:56 | 14:49 (47) | 19:18 (50, III) | 2 of 21 | 4 | 4:09 / 10:41 |
| Normal (today, gearless) | 14:37 | 6:38 | 16:09 (47) | 20:01 (51, IV) | 4 of 21 | 4 | 4:35 / 8:29 |
| Nightmare, fresh (hor414) | 13:30 | 6:00 | 14:00 (48) | 18:09 (52, III) | 0 of 28 | 5 | 3:00 / 10:00 |
| Hell, fresh (hor414) | 13:00 | 7:30 | 13:00 (48) | 16:58 (52, III) | 0 of 28 | 5 | 2:30 / 8:30 |

By class, the build filled (hor414 Normal): Barbarian 17:40, Sorceress 17:41, Amazon 19:12, Necromancer 19:28, Druid
20:04, Assassin 20:06, Paladin 21:53; their skill slots from 9:00 (Barbarian, Sorceress) to 18:30 (Druid, Paladin).
The runs not filled died first. A continued run's new slots fill in its first level-ups.

### The classes' spread

The range of the classes' medians, kiting (hor414 and hor383), and the outliers past twice or half the median class:

| Segment | Act | Level | Kills/min | Lives/min | P/T | Outliers |
|---|---|---|---|---|---|---|
| Normal | I | 23-32 | 122-366 | 0.12-0.41 | 0.7-1.7 | Sorceress loses 0.41 lives a minute (Dark Rangers' arrows) |
| | II | 41-45 | 293-598 | 0.03-0.11 | 0.7-2.5 | Barbarian P/T 2.5 |
| | III | 48-52 | 286-689 | 0.03-0.16 | 1.3-3.5 | |
| | IV | 54-58 | 282-733 | 0.06-0.35 | 1.3-6.9 | Barbarian P/T 6.9, Paladin 1.3 |
| | V | 67-72 | 236-615 | 0.01-0.17 | 3.4-16.6 | Barbarian P/T 16.6 |
| Nightmare, fresh | I | 37-38 | 213-566 | 0.06-0.30 | 1.3-3.1 | Sorceress 0.30 lives |
| | III | 54-56 | 338-816 | 0.03-0.11 | 1.8-4.7 | |
| | V | 71-72 | 244-852 | 0.01-0.13 | 4.9-16.7 | Barbarian P/T 16.7 |
| Hell, fresh | I | 32-39 | 63-601 | 0.08-0.45 | 0.6-4.4 | Druid 63 kills a minute (P/T 0.6), Amazon 528, Sorceress 601; Barbarian 0.45 lives |
| | III | 55-57 | 287-1,381 | 0.02-0.22 | 1.3-5.4 | Amazon 1,381 kills |
| | V | 72-73 | 350-1,171 | 0.00-0.17 | 2.3-10.4 | Amazon 1,171 kills; Paladin P/T 2.3 |
| Nightmare, continued | I | 70-74 | 319-992 | 0.01-0.35 | 0.9-3.5 | Paladin 0.35 lives, P/T 0.9 |
| | V | 84-87 | 168-1,009 | 0.02-0.42 | 0.9-5.5 | Amazon 1,009 kills, Assassin 168, Paladin 184 |
| Hell, continued | I | 85-89 | 205-1,148 | 0.02-0.57 | 0.9-4.8 | Paladin 0.57 lives; Amazon 1,148 kills |
| | V | 89-93 | 60-1,204 | 0.00-0.41 | 0.7-4.0 | Assassin 60 kills; Druid 0.41 lives |

The bow Amazon and the Barbarian are the strong outliers on every difficulty: the Amazon kills 2-4 times the median
class from Hell's Act II, and the Barbarian's P/T reaches 17 in Act V (his life and Iron Skin). The Paladin is the weak
one continued, and the Sorceress loses the most life in Act I.

### The hero against the field

Kiting, `--equip` (hor414 and hor383; her pace from today's runs: Normal's gearless, the others' kiting): her maximum
life, the share of a hit that reaches her, the field's ordinary monsters' life and hit, how many average hits would
kill her, and her walking pace against the field's.

| Segment | Act | Max life | Of a hit she takes | Monster life | Monster hit | Hits to kill her | Alive | Arriving a minute | Her pace | Field's pace | As fast as her |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Normal | I | 158 | 0.93 | 181 | 11 | 16 | 74 | 298 | 155 | 88 | 0% |
| | II | 237 | 0.77 | 546 | 21 | 15 | 58 | 476 | 188 | 90 | 1% |
| | III | 305 | 0.50 | 877 | 21 | 29 | 58 | 564 | 237 | 120 | 0% |
| | IV | 355 | 0.43 | 1,563 | 26 | 32 | 47 | 561 | 242 | 134 | 0% |
| | V | 567 | 0.32 | 6,172 | 18 | 96 | 54 | 503 | 242 | 108 | 0% |
| Nightmare, fresh | I | 322 | 0.69 | 380 | 17 | 27 | 73 | 354 | 154 | 88 | 0% |
| | III | 459 | 0.39 | 1,607 | 28 | 42 | 58 | 589 | 239 | 120 | 0% |
| | V | 868 | 0.31 | 9,031 | 25 | 112 | 52 | 525 | 265 | 108 | 0% |
| Hell, fresh | I | 378 | 0.68 | 633 | 22 | 25 | 82 | 290 | 195 | 89 | 0% |
| | III | 582 | 0.47 | 2,385 | 34 | 37 | 58 | 574 | 387 | 124 | 0% |
| | V | 982 | 0.33 | 12,508 | 29 | 105 | 53 | 477 | 401 | 109 | 0% |
| Nightmare, continued | I | 830 | 0.35 | 4,614 | 77 | 30 | 51 | 530 | 216 | 92 | 0% |
| | V | 1,278 | 0.27 | 35,601 | 143 | 33 | 50 | 487 | 296 | 117 | 0% |
| Hell, continued | I | 1,376 | 0.31 | 17,737 | 194 | 23 | 53 | 456 | 313 | 91 | 0% |
| | V | 1,647 | 0.29 | 111,805 | 280 | 20 | 53 | 402 | 314 | 121 | 0% |

On a fresh difficulty the field's hit stays at 11-40 while her life grows 6-7 times and her mitigation takes two thirds
off: 16 hits kill her in Normal's Act I, 96-112 in Act V on every difficulty. A continued difficulty holds her at 20-34.
Without gear (the gearless runs) she takes 1.00 → 0.71 of each hit and 15 / 13 / 17 / 19 / 39 hits kill her.

## The hero's pace, and what hits her

### Pace

The hero walks at 150 world units a second (`player.ts:9`), × 1.1 a level of Faster Run/Walk, × gear's FRW, and more
from Increased Speed (+8% a level), Burst of Speed (+7%), Vigor (+25-43%) or a werewolf's run. A monster walks at 20 + 14 × its D2 approach
velocity: its Velocity, or the average of Velocity and Run for an AI that runs up some of the time (`bestiary.ts:232-233`,
`:541-571`, `:834-878`); a champion ×1.15, Extra Fast ×1.4, Fanatic ×1.2, Ghostly ×0.8 (`enemies.ts:362-376`, `:479`).
Act bosses and super uniques (not random uniques) keep pace: at least 0.9 of her speed, 1.2 off screen
(`enemies.ts:350-351`, `:778-801`).

| Act (Normal) | Spawn mix's average pace | As fast as 150 | as 165 (FRW 1) | as 200 | The fast ones |
|---|---|---|---|---|---|
| I | 89 | 4% | 0% | 0% | Black Rogue 153 |
| II | 98 | 10% | 8% | 0% | Sand Leaper 160, Saber Cat 167, Night Tiger 192 |
| III | 121 | 12% | 7% | 2% | Sucker 188, Gloam 230, Slime Prince 174, Undead Stygian Doll 160 |
| IV | 141 | 43% | 7% | 4% | Doom Caster, Venom Lord, Pit Lord, Storm Caster 160; Dark Familiar 188, Burning Soul 230 |
| V | 109 | 13% | 4% | 1% | Stygian Harlot 188, Hell Temptress 202, Frenzied Ice Spawn, Council Member, Venom Lord 160 |

Nightmare and Hell walk the same (Act V's Nightmare roster: 22% as fast as 150, 10% as 165, 4% as 200). The fodder walks
at 32-60% of her base pace: Fallen and Dark Hunters 90, Dark Rangers and Fallen Shamans 76, Quill Rats and Skeletons
62, Zombies 48. (The earlier doc's Fallen 72 and Quill Rat 112 are the stand-ins' numbers, `bestiary.ts:256-257`, not
the catalog's.) Measured on the field each minute, her pace against its average: Normal (gearless) 155 → 242 against
88-134; fresh Nightmare 154 → 265 against 88-132; fresh Hell 195 → 401 against 89-129; continued 216-314 against
89-132. **No act has more than 3% of its field walking as fast as she does** (0-1% in all but fresh Nightmare's Act
II). Per class she ranges from 150 (no FRW) to 600-700 (a Barbarian with Faster Run/Walk 5, Increased Speed 5 and gear).

What catches her anyway:

- **Chargers** (Claw Vipers, Salamanders, Duriel, Siege Beasts, the Reanimated Horde): at least 1.5 times her speed for
  0.8-1.2 s, every 3-7.5 s, from 70-460 units (`enemies.ts:86-96`, `:1150-1160`).
- **Leapers** (Sand and Cave Leapers, Tomb Creepers, Tree and Cliff Lurkers): at least 1.1 times her speed from 60-250
  units, every 2.5-4.5 s (`enemies.ts:80-84`, `:1980-1990`).
- **Teleports:** the Teleportation mod (uniques), imps' blinks, Baal's teleport (`enemies.ts`, the `teleport` mod,
  `imp`, `baal`).
- **Missiles** (below).

### What hits her

Shares of the monsters' damage (summed over the runs; her own Sacrifice left out), kiting, today's main (`normal-kite`,
`gearless`, `hard-kite`, `cont-kite`); where she stood as a blow or missile landed (`driver.ts hitContext`: chip is a
missile with no monster within 60 units of her, pressed one with some, surrounded 3+ within 60 on 3+ sides, caught a
blow while walking away or across, into a blow while walking at its striker):

| Segment | Act | Melee | Missile | Burst | Poison | Elites and bosses | While cursed | Chip | Pressed | Surrounded | Caught | Into |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Normal | I | 11% | 78% | 2% | 9% | 15% | 0% | 58% | 23% | 12% | 7% | 1% |
| | II | 19% | 69% | 1% | 11% | 17% | 0% | 52% | 22% | 9% | 17% | 0% |
| | III | 13% | 85% | 0% | 2% | 13% | 0% | 64% | 17% | 14% | 5% | 1% |
| | IV | 3% | 94% | 0% | 3% | 11% | 56% | 71% | 22% | 4% | 2% | 0% |
| | V | 14% | 84% | 2% | 0% | 6% | 42% | 70% | 14% | 7% | 7% | 1% |
| Nightmare, fresh | I | 2% | 85% | 5% | 8% | 12% | 0% | 64% | 26% | 9% | 1% | 0% |
| | III | 2% | 94% | 3% | 1% | 17% | 1% | 82% | 14% | 2% | 2% | 0% |
| | V | 7% | 92% | 1% | 0% | 4% | 28% | 81% | 10% | 6% | 3% | 0% |
| Hell, fresh | I | 5% | 74% | 11% | 11% | 12% | 1% | 60% | 27% | 10% | 3% | 0% |
| | III | 0% | 90% | 3% | 7% | 16% | 0% | 80% | 17% | 3% | 0% | 0% |
| | V | 1% | 92% | 5% | 1% | 6% | 18% | 88% | 11% | 1% | 1% | 0% |
| Nightmare, continued | I | 4% | 87% | 2% | 7% | 1% | 0% | 67% | 19% | 12% | 1% | 0% |
| | V | 13% | 85% | 2% | 0% | 5% | 24% | 65% | 18% | 5% | 10% | 1% |
| Hell, continued | I | 0% | 95% | 2% | 3% | 10% | 0% | 77% | 19% | 3% | 0% | 0% |
| | V | 5% | 91% | 3% | 0% | 8% | 17% | 80% | 13% | 2% | 4% | 0% |

The baselines' probe labels give the same split (hor414 fresh: missiles 59-96%, melee 0-20%; hor383 continued: missiles
56-96%, melee 0-10%). Act IV's curses are the Oblivion Knights' Decrepify, Act V's the Vile Witches' and Stygian Furies'
Amplify Damage. The Paladin's own Sacrifice is left out, as the probe leaves it out of lives a minute.

- **Kiting erases the walkers.** They walk at half her pace or less, so a blow reaches her mostly when she walks into a
  pack or a charge or leap closes the gap: melee is 0-19% of her damage. She is surrounded for 1-14% of it.
- **What's left is ranged chip:** 52-94% of the blows' and missiles' damage lands with no monster within 60 units. It
  rises as the acts go on (Normal 58% → 70%, Hell 60% → 88%).
- **Standing still changes the size, not the kind.** The AFK heroes take 0.5-4.4 lives a minute (kiting: 0.02-0.26), and
  still 82-97% of it from missiles and 2-16% from blows (Normal Acts II-V, continued Nightmare): her skills kill the
  walkers as they arrive. A missile lands the killing blow on 124 of the 146 heroes who died standing, a blow on 21.

## Part 3: new measurements on today's main

### The AFK test

The hero stands still from an act's start (`matrix.ts --afk`, `--afk-from`): no steering, no belt, no walk into the
portal (it takes her after its 90 s wait). Her cards are still picked smart, her points still spent, and she wears what
she carries. 2 runs a class.

| Stood still from | Runs | Level then | Stood to the end | Minutes standing: median (range) | Lives taken / back a minute | Who stood (minutes) | Killed by (most) |
|---|---|---|---|---|---|---|---|
| Normal, Act I | 14 | 1 | 0 | 0.3 (0.2-0.6) | 3.68 / 0.00 | - | Quill Rats' spikes 10, Fallen 4 |
| Normal, Act II | 14 | 34 | 0 | 0.8 (0.3-4.9) | 1.84 / 0.00 | - | Slingers' javelins 8, Unravelers' bolts 2, a unique 2 |
| Normal, Act III | 14 | 45 | 0 | 1.9 (1.1-21.4) | 1.03 / 0.55 | - (a Druid lasted 21) | Swamp Dwellers' fire 5, Flayers' darts 4, Zakarum priests' lightning 3 |
| Normal, Act IV | 14 | 51 | 4 | 1.8 (0.3-14.2) | 1.86 / 0.36 | Amazon 14, Barbarian 12, Necromancer 14, Paladin 13 | Venom Lords' inferno 4, Doom Casters 2 |
| Normal, Act V | 14 | 57 | 5 | 3.4 (0.2-6.4) | 1.25 / 0.42 | Barbarian, Druid, Necromancer, 2 Paladins (6 each) | Death Maulers 3, Succubi 2 |
| Nightmare fresh, Act I | 14 | 1 | 0 | 0.4 (0.2-0.9) | 3.16 / 0.00 | - | Quill Rats' spikes 12 |
| Nightmare fresh, Act III | 14 | 48 | 1 | 2.2 (1.9-21.6) | 1.03 / 0.49 | Paladin 22 | Swamp Dwellers' fire 8, Gloams 2 |
| Nightmare fresh, Act V | 14 | 63 | 6 | 5.9 (2.5-6.3) | 0.71 / 0.38 | 2 Amazons, Barbarian, Necromancer, 2 Paladins (6) | Succubi 4, Death Maulers 3 |
| Hell fresh, Act I | 14 | 1 | 0 | 0.4 (0.3-1.9) | 4.39 / 0.00 | - | Quill Rats' spikes 9, Fallen 4 |
| Hell fresh, Act III | 14 | 47 | 5 | 7.3 (1.3-21.8) | 0.92 / 0.49 | Amazon 21, Barbarian 19, Druid 22, 2 Paladins 20 | Swamp Dwellers' fire 3, Zakarum priests' lightning 2, the Lords' fire heads 2 |
| Hell fresh, Act V | 14 | 64 | **10** | 6.1 (1.2-6.3) | 0.49 / 0.20 | 2 each of Amazon, Barbarian, Paladin, Sorceress; Druid, Necromancer (6) | one each |
| Nightmare continued, Act I | 14 | 68 | 1 | 3.5 (1.9-73.0) | 0.56 / 0.18 | Barbarian 73 (through Nightmare and Hell, Baal dead) | Misshapens' orbs 5, Skeleton Archers 2, Dark Rangers 2 |
| Hell continued, Act I (kited Nightmare) | 14 | 85 | **4** | 9.9 (3.2-37.3) | 0.61 / 0.45 | Amazon 37, Barbarian 36, 2 Druids 37 (all of Hell, Baal dead) | Spear Cats' pots 2, Misshapens 2, a Cold Enchanted unique 2 |

"Stood to the end": no life lost from the act she stood from to the run's end (Baal's death), the portals' waits
included. A missile lands the killing blow on 124 of the 146 heroes who died standing, a blow on 21.

- **Standing still kills on Normal** until Act IV, and kills a fresh Nightmare or Hell hero in Act I in 0.2-1.9 minutes.
  Claim 7 of the player feedback doc found the same for Normal's Act III.
- **Hell is the safest place to stand.** From Act III's start a third of the fresh Hell heroes stand to Baal (none on
  Normal), and from Act V's start 10 of 14 (Normal 5). The modest Hell kit's Charsi ranks (+30% physical or spell,
  +120-240 life, a Resurrect), gear near the 50% Damage Reduction cap from Act II and a field that hits for 22-40 make
  a fresh Hell softer than Normal for a hero who isn't moving.
- **A continued Hell lets 4 of 14 stand through it whole**, at level 85-94 (an Amazon, a Barbarian, two Druids). The
  Barbarian is run 2's hero, who also stood through all of a continued Nightmare and Hell (73 minutes): Whirlwind and
  Leap carry him on their own, he wears 16% life leech and has Find Potion, and he got back 75-90% of what he took each
  act. In a continued Nightmare the other 13 died in 2-6 minutes, in its Act I.
- **What keeps a standing hero alive is what comes back to her:** the 36 who stood to the end took 0.04-3.7 lives a
  minute and got half to all of it back (0.03-3.2): Prayer, leech, Find Potion, regeneration, vines. The Amazons,
  Barbarians and Sorceresses who stood through a fresh Nightmare's or Hell's Act V barely needed it: they took 0.04-0.4
  lives a minute.

### A gearless first run

Normal, smart, kiting, no `--equip` and no Charsi ranks (`gearless`, 21 runs: a new player's first run):

| Act | Level at its end | Kills/min | Lives/min | P/T | Lowest life (median run, worst) | Life back/min | Deaths | Boss s |
|---|---|---|---|---|---|---|---|---|
| I | 30 | 228 | 0.18 | 1.0 | 0.51, 0 | 0.12 | 1 (Sorceress, 3:00, Quill Rat spikes) | 35 |
| II | 44 | 391 | 0.10 | 0.8 | 0.65, 0.12 | 0.09 | | 24 |
| III | 50 | 347 | 0.15 | 1.0 | 0.70, 0 | 0.15 | 1 (Sorceress, 19:00, Zakarum lightning) | 41 |
| IV | 55 | 324 | 0.36 | 1.0 | 0.28, 0 | 0.30 | **7** (3 Paladins, 2 Necromancers, Amazon, Barbarian at 23-27 minutes, level 54: Bone Spirits 3, Venom Lord inferno, Diablo's fire, corpse, poison) | 26 |
| V | 66 | 319 | 0.28 | 2.1 | 0.73, 0 | 0.29 | 1 (Barbarian, 30:00, Death Mauler) | 39 |

Its level by the minute (median): 7, 12, 16, 19, 24, 28 (Andariel), 32, 36, 38, 39, 41, 42 (12:00), 44, 46, 46, 47, 48,
49 (18:00), 49, 50, 51, 54, 54, 54 (24:00), 55, 56, 57, 58, 60, 61 (30:00). Level 10 at 1:28, 15 at 2:38, 20 at 4:15,
30 at 6:32, 40 at 10:22. 11 of 21 kill Baal (Druids and Assassins 3 of 3, Amazons 2, Barbarians, Necromancers and
Sorceresses 1, Paladins 0). Its build still fills at 20:01 (level 51, Act IV) and its four evolutions
come by 8:29.

Act IV is the first run's wall: without gear she keeps 0.71-1.00 of every hit, 19 average hits kill her there, and the
Chaos Sanctuary's Oblivion Knights (Bone Spirits that seek her), Venom Lords and Diablo kill a third of the runs.
Acts I-III are easy for every class but the Sorceress.

### The first run's timeline

The gearless Barbarian (`gearless/barbarian-smart-normal-kite-2`, the class's run that killed Baal; 32.5 minutes,
level 67, 12,701 kills). Gear: none worn (the gearless run equips nothing). The field is the census nearest the minute
(alive, of which in view and ranged; its five most common).

| Time | Level | Skills (slots) | Passives (slots) | Kills | Chests (evolutions) | Lives taken so far | Lowest life | The field |
|---|---|---|---|---|---|---|---|---|
| 0:00 | 1 | Double Swing 1 (1/6) | - (0/6) | 0 | 0 | 0 | 1.00 | 9 (0 in view): Quill Rats, Zombies, Fallen 3 each |
| 1:00 | 8 | Double Swing 5, Bash 3 (2/6) | Axe Mastery 1 (1/6) | 141 | 1 | 0.13 | 0.86 | 64 (17, 9 ranged): Fallen 52, Quill Rats 8 |
| 3:00 | 13 | Double Swing 7, Bash 4 (2/6) | Axe Mastery 3, Replenish Life 1 (2/6) | 496 | 2 | 0.16 | 0.86 | 69 (46, 32): Carvers 14, Foul Crows 13, Quill Rats, Spike Fiends, Dark Rangers 10 |
| 6:00 (Andariel) | 26 | Double Swing 8, Bash 8, Double Throw 6 (3/6) | Axe Mastery 4, Replenish 1, Mace Mastery 2, Throwing Mastery 1, Pole Arm Mastery 1 (5/6) | 1,182 | 5 | 0.81 | 0.71 | 76 (39, 15): Ghouls 23, Dark Lancers 16, Black Archers 15, Death Clan 13 |
| 12:00 | 43 | Frenzy, Concentrate, Lacerator (evolved), Leap 8, Stun 4 (5/6) | Axe 5, Replenish 3, Mace 3, Throwing 3, Pole Arm 3, Increased Speed 5 (6/6) | 3,929 | 18 (3) | 1.30 | 0.71 | 90 (40, 19): Hell Clan 37, Specters 34, Ghoul Lords 18, the Summoner |
| 18:00 | 50 | Frenzy, Concentrate, Lacerator, Leap 8, Stun 8, Whirlwind 6 (6/6) | Axe 5, Replenish 4, Mace 5, Throwing 5, Pole Arm 4, Increased Speed 5 | 6,953 | 26 (3) | 1.94 | 0.71 | 111 (69, 29): Undead Stygian Dolls 45, Cadavers 34, Dark Lords 16 |
| 24:00 | 55 | Whirlwind 8 (build full at 19:18) | all at 5 | 9,864 | 34 (3) | 6.16 | 0.24 | 48 (24, 25): Storm Casters 19, Doom Knights 17, Oblivion Knights 6, Venom Lords 6 |
| 30:00 | 63 | (full) | (full) | 12,205 | 51 (3) | 9.35 | 0.24 | 77 (34, 16): Defiled Warriors 28, Greater Hell Spawn 14, Doom Knights 11, Stygian Furies 11 |

No life lost (no death; a fresh profile has no Resurrect). Two more for comparison:

- **The same class with gear** (`normal-kite/barbarian-smart-normal-kite-1-equip`): level 9 at 1:00, 17 at 3:00 (a rare
  helm, a magic buckler and gloves on), 27 at 6:00 with Leap Attack evolved, 43 at 12:00 with 6/6 and 6/6 and five
  evolutions (Frenzy, Berserk via Concentrate, Leap Attack, Lacerator), a unique shield and ring. Build full at 20:18,
  ten items worn by 18:00 (rares, Pelta Lunata, Nagelring), 4.77 lives taken by 30:00, lowest life 0.45.
- **The gearless Sorceress** (`gearless/sorceress-smart-normal-kite-3`, her class's one run of three that lived): Fire
  Ball at 3:00 (level 15), **Meteor and Blizzard by Andariel** (6:00, level 28: four evolutions), 6/6 and 6/6 at 12:00
  (level 44), every passive maxed at 24:00; 6.55 lives taken in all, lowest life 0.40 (in Act I).

## Harness additions (this branch)

- **`matrix.ts --afk`, `--afk-from N`** and `DriverOptions.afkFrom`: stands still from the run's act N (1-15) on: no
  steering, no belt, no portal walk; picks and points as before. Its files end in `-afk` or `-afk<N>`; it loads the
  kiting runs' checkpoints and saves none. `pacing.ts` reads such runs as mode `afk`; the report groups them apart.
- **Per minute** (`driver.ts sample`): the lowest share of life (by the frame), life back, belt drinks, skills and
  passives held and the slots, the field's experience level, D2's own level for it on the difficulty (`d2Level`), her
  pace, the field's and the share as fast as her.
- **Per run:** each chest opened and its haul (`chests`), each change in the skills and passives held (`slots`), and
  by run act the hits she took by kind, rank and situation (`hits`, `driver.ts hitContext`), while cursed and from an
  Aura Enchanted monster. The probe hands its `onTaken` listener the monster that dealt a hit (`balanceProbe.ts`).
- **`pacing.ts --life --hits --afk --chests --builds`**, on `tools/harness/curves.ts`'s pure measures; its clock no
  longer prints 18:60.
- **Fixed:** the driver counted free slots against 6, so in a continued run the smart pick skipped (and banished) the
  new-slot skill hands: 20 of hor383-continued's 28 runs spent skips on them as Nightmare began. It counts the build's
  own slots now. The continued baselines carry the old behaviour; `cont-kite` has the fix.
- Tests: `tests/harnessCurves.test.ts`.
