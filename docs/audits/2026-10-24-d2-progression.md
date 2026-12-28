# Audit: life, progression and survival against D2 1.14d, 2026-10-24

What the hero and her mercenary survive on, against what Diablo II 1.14d's own code and tables do: experience,
life and mana by class, regeneration, potions, resistances, the mercenary's rows, shrines, stat points and speed.
One of four audits run together; the monsters, the hero's damage and skills, and items and loot have their own records.

Code audited at batch/next `e6b4846e`. Every finding below is also live on main (`ac8c83e9`, build 20261023.3);
where main's line differs it's given too. D2's behaviour comes from the owner's reference/ folder (redivivus first,
D2MOO second) and blizzhackers/d2data's 1.14d tables (charstats, hireling, experience, MonLvl, monstats, misc, shrines,
skills, difficultylevels, TreasureClassEx). It's described in words here; none of that code is in the repo.

This builds on [2026-10-19-progression.md](2026-10-19-progression.md) (experience, the level penalty, ExpRatio, the
death penalty, HOR-1008) and [2026-10-19-stats.md](2026-10-19-stats.md) (resistance caps, the difficulty penalty on
hits, FRW, FHR, FBR, Damage Reduced, the Skill Shrine). What they found isn't repeated.

## Likely bugs, worst first

| # | Finding | How sure | Impact |
|---|---|---|---|
| 1 | Healing potions heal D2's points against a life pool at LIFE_SCALE, with none of D2's class multiplier: a half to a quarter of D2's share | High (tested) | Every class, every run; worst for the Barbarian |
| 2 | Act bosses give 4 times their experience, a leftover from before D2's numbers, with no reason written | Medium | Pacing: an act boss is worth 1-4 levels where D2's share would be a quarter of that |
| 3 | A rejuvenation heals all her life; the Rejuvenation Potion barrels drop in D2 heals 35% | Medium (tested) | Each rejuvenation is nearly 3 times D2's |
| 4 | The Iron Wolf's resistances grow 7 quarters a level past 79, where hireling.txt's row has 6 (Fire) or 4 (Cold, Lightning) | High (tested) | Small: 5-14 points more resistance at 80-98 |

### 1. Healing potions heal D2's points against twice D2's life, and the same for every class

**D2.** A healing potion (misc.txt hp1-hp5: 30, 60, 100, 180, 320, over `len` frames) heals its points as life
regeneration for its length. Before that, D2 scales the points by the drinker's class: half again for the Amazon, the
Paladin and the Assassin, double for the Barbarian, as written for the Sorceress, the Necromancer and the Druid, and
double for a hireling (anything not a player). D2 also doubles a drink now and then, on a chance from Vitality.

**Ours.** `src/game/pickups.ts:813-814` (main 767-768) adds `healingPotion(...).life` (`src/game/belt.ts:14`) to her
life as it is. Her life is LIFE_SCALE (2) times D2's (`src/game/life.ts`), and nothing scales the potion by class.

**Why it's a bug.** A unit mix-up and a missing column. Every other source of D2 life points here goes through
LIFE_SCALE: gear's +Life and Life per Level (HOR-792), Life after each Kill (`items.ts:4552`), Absorb's flat points and
Magic Damage Reduced (`combat.ts`), Prayer (`paladin.ts prayerRegen`), Cain's Potion of Life (`cainRewards.ts:224`).
HOR-894 set the potions to D2's points by act and its docs say they heal "what D2's potions of the act heal"; neither
it nor HOR-792 mentions the scale or the class.

**Verified** (scratch vitest, not committed): a Sorceress, an Amazon and a Barbarian on Hell, each at 2,000 life,
each heal exactly 320 from a potion. D2's share would be 640, 960 and 1,280 here.

**Impact.** A potion heals half D2's share for the Sorceress, Necromancer and Druid, a third for the Amazon, Paladin
and Assassin, a quarter for the Barbarian. A Super Healing Potion is 16% of a 2,000-life Barbarian; D2's is 64%. Her
mercenary drinks the same share of his life (`pickups.ts:818`), so his is short by the same factor, where D2 gives a
hireling double. Players have said it twice (HOR-684, HOR-1275). A fix makes heroes sturdier, which sits against
the game being found too easy and HOR-1319's AFK heals; the owner weighs that (a potion is drunk only when walked onto,
or from the belt).

### 2. Act bosses give 4 times their experience

**D2.** An act boss (Andariel to Baal) is a plain monster with monstats.txt's boss flag: no unique modifiers, so its
experience is its monstats Exp share of monlvl.txt's at its level, by /players. D2's ×5 is for uniques and their
minions (the level-bonus modifier), ×3 for champions (the champion modifier takes two fifths back).

**Ours.** `src/game/enemies.ts:68`, `ELITE.d2.actBoss.xp = 4`, multiplies every catalog act boss's experience
(`enemies.ts:643`). The champion's 3 and the unique's 5 beside it are D2's, set by HOR-455 with D2MOO cited; the act
boss's 4 is the first build's (`18f603f2`, 13 Oct, before D2's experience), and no comment, doc or ticket gives a
reason. `docs/reference/runs.md`'s experience section says an act boss counts "at his own level", nothing of a ×4.

**How sure.** Medium. It's a multiplier with no reason, which the rules call a likely bug, but the pacing bands
(about 19 at Andariel, 60 at Baal) were measured with it in, so it may be load-bearing.

**Calculation** (monstats Exp × MonLvl L-XP / 100, then `bestiary.ts` EXP_PER_XP 18, before the level penalty):
Andariel 71 game xp, 285 with ×4, against 160 for level 16; Duriel 334 → 1,335 against 345 for level 26; Mephisto
596 → 2,382 against 615 for level 30; Diablo 2,495 → 9,978 against 3,954 for level 44; Baal 12,048 → 48,192 against
44,412 for level 64. So each act boss is worth one to four levels where D2's share would be a quarter of that.

**Impact.** Pacing on every run, the Terror tiers' bosses too (`experienceLevel` gives them the tier's level, the ×4
stays). A fix moves the level curve; it wants the pacing check after it.

### 3. A rejuvenation heals all her life

**D2.** misc.txt's Rejuvenation Potion (rvs) heals 35% of life and mana at once; the Full Rejuvenation Potion (rvl)
100%. TreasureClassEx's potion classes (Hpotion 1-6), the junk barrels and urns drop, hold rvs; rvl comes from Hell's
special chests (Cpot) and a few others.

**Ours.** `src/game/pickups.ts:814` heals `player.maxLife` for a `rejuvenation`, and barrels drop one in a tenth of
their junk rolls (`pickups.ts:506`, main 466) on every difficulty. `belt.ts:11` and `docs/reference/runs.md` say "a
rejuvenation all her life", with no ticket or reason.

**How sure.** Medium: D2's barrels drop the 35% one; a full heal may have been chosen, but nothing says so.

**Verified** (scratch vitest): a rejuvenation at 1 of 1,000 life leaves her at 1,000.

**Impact.** Each rejuvenation is about 2.9 times D2's, her mercenary's too (the same share). Like #1 it's a heal, so
fixing it makes the game a little harder, which fits the game being found too easy.

### 4. The Iron Wolf's resistances grow by the wrong column past level 79

**D2.** hireling.txt version 100, the Eastern Sorceror's Normal rows: at level 79 Resist 138 and Resist/Lvl 6 for the
Fire row, 4 for the Cold and the Lightning rows (in quarters of a point a level).

**Ours.** `src/game/mercs/ironWolf.ts:122`, the level-79 row, says its row is Fire - Normal, and has `[138, 7]`: 7 is
the level-49 row's Resist/Lvl. Every other column of all four types' rows matches the table (compared by script).

**Verified** (scratch vitest): `mercStats('ironWolf', 98).resist` is 171; D2's Fire row gives 166, the Cold and
Lightning rows 157.

**Impact.** Small: from level 80, 5 more points of every resistance than the Fire row at 98 (14 more than the other
two), so about 71% after Hell's -100 against D2's 66% (57%). It's under the 75 cap only on Hell and the Terror tiers.

## Matches D2 (checked, nothing to file)

| Area | D2 | Ours |
|---|---|---|
| Life by class | charstats vit + hpadd, LifePerLevel and LifePerVitality in fourths | `life.ts CHARSTATS`, all seven rows match, at LIFE_SCALE |
| Mana by class | starting Energy, ManaPerLevel and ManaPerMagic in fourths | `mana.ts CHARSTATS`, all seven match; Assassin 7 |
| Starting attributes, stat points | charstats str/dex/int/vit, StatPerLevel 5 | `upgrades.ts CLASS_ATTRIBUTES`, 5 a pick |
| Mana regeneration | whole pool in 25 × ManaRegen (120) frames, +% Regenerate Mana | `overdrive.ts MANA_REGEN` 120 s; Warmth ln12 30 +12; Meditation ln34 300 +25 |
| Monster levels | MonLvl.txt L-HP, L-DM, L-XP and their (N), (H) | `monlvl.ts MONLVL`, all 111 rows × 9 columns match (script) |
| Elite experience | unique and minions ×5, +3 levels; champion ×3, +2 levels | `enemies.ts ELITE.d2`, `experience.ts ELITE_LEVELS` |
| Death penalty | DeathExpPenalty 10 on Hell, a share of the level's span | `terror.ts TIER_DEATH_XP` 0.1 (HOR-1008, fixed) |
| Experience Shrine and gear | one stat, item_addexperience, added | `experience.ts experienceGained` |
| Hirelings' rows | hireling.txt version 100, Normal | all four types' levels, life, defence, Str, Dex, damage, resist and skill columns, but #4 |
| Hireling regeneration | monstats DamageRegen (4, 10) 4096ths of max life a frame | `merc.ts:260`, `mercs/*.ts regen` |
| Hireling resistances | the difficulty's penalty and the 75 (+max, 95) cap, as a player's (hirelings aren't "monsters" for it) | `combat.ts takeHit` treats him as her |
| Resurrection price | 7.5 × level², at most 50,000 | `hire.ts resurrectPrice`, at a tenth (documented) |
| Resist auras, Salvation | dm34 35-150 and 50-120; max resist +1 a hard point | `paladin.ts resistOf`, `salvationOf`, `maxResistOf` |
| Prayer | edns every 50 frames | `paladin.ts prayerHeal`, at LIFE_SCALE |
| Shrines | durations 2,400 and 3,600 frames; Combat +200%, Skill +2, Experience +50% | `shrines.ts`, at a third of the length (documented) |
| Belts | belts.txt rows by base | `belt.ts ROWS` |
| Faster Run/Walk | 150·x/(150+x) beside velocitypercent | `frw.ts` (the 25% floor is HOR-1060) |

## Documented departures (not findings)

- Gear's Replenish Life is a third of a life a second a point (HOR-313); D2's rate at LIFE_SCALE would be about 0.2.
- Potions heal at once, not over their `len`; a potion walked onto below full life is drunk (HOR-142, HOR-2510).
- The Armor Shrine is 40 points of Damage Reduced (HOR-747), D2's +100% Defense.
- The merc's life on Normal is half his row's (HOR-1686), his damage a share of the hero's (HOR-2224), his level hers
  from his hire level, his rows Normal's on every difficulty (D2R 2.4), his Defense a sixtieth of a point of Damage
  Reduced, his picks waiting for their skill's required level (design §2).
- Charsi's merc wares (HOR-2544), the level-up cards and chests' levels (HOR-120, HOR-389, HOR-416), the experience
  curve (HOR-117, HOR-951), Cain's gifts.
- Battle Orders is an evolution at a fixed 35% (and Battle Command's), Oak Sage's life its own (druid.ts), Cleansing a
  flat 30% faster recovery: translations in the skills' own design.

## Minor, not filed

- D2 doubles a potion on a Vitality-based chance; ours never does. Small next to #1, and part of its fix if wanted.
- The merc's regeneration is a share of his row's life with Charsi's +% (`merc.ts:260`), not of his gear's +Life; D2's
  recomputes it from his whole maximum. A few percent of a few life a second.

## Seen outside this area

- **Hero's skills:** Cleansing is a flat 30% faster poison recovery (`paladin.ts CLEANSING`) where skills.txt's
  scales with level (dm34 30-90); a translation, but unscaled.
- **Monsters:** #2 touches the act bosses' numbers; the monster audit may want to see it beside their life and damage.

## How it was checked

- D2's rules read in reference/: the potion item spell and the class's life bonus (D2Common's items, D2Game's item
  skills), regeneration for players and monsters (D2Game's player and monster modes), the resistance roll and who
  counts as a monster for it (SUnitDmg), the unique and champion modifiers, the resurrection cost.
- Tables compared by script (scratchpad, not committed): charstats, hireling (version 100), MonLvl against
  `monlvl.ts`, monstats DamageRegen and boss Exp, misc.txt's potions, shrines.txt, skills.txt's auras.
- One scratch vitest (`tests/zz-audit/`, removed before the commit) drove the real `drink` and `mercStats`, for #1, #3
  and #4. #2 is from the code and the calculation above.
- Dupe check in Linear (open, done and canceled): HOR-894, HOR-792, HOR-684, HOR-1275, HOR-1319, HOR-455, HOR-2224,
  HOR-2250, HOR-2544. None covers these four.
- No harness, no browser, no fixes.
