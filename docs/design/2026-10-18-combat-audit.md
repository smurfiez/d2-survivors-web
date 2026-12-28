# The combat maths against D2 1.14, an audit (HOR-732)

2026-10-18, audited on main `fccf189`. The user asked for "a full audit on damage output, calculations, breakpoints,
stats and modifiers like IAS, FCR, FHR, etc. Like basically the whole thing." This is the inventory: one row per stat or
modifier the game reads, with D2's formula and its source, ours with file:line, and a verdict. The rows the audit found
wrong are pinned by `test.fails` tests (`tests/combatAudit.test.ts`, `tests/combatAuditPassives.test.ts`) until fixed;
the fixes, their balance measures and what is held for the combat batch (HOR-745 to HOR-748) are at the end.

**The north star** is D2 LoD 1.14's maths, except where the survivors twist needs a translation that is written down
(mana → Faster Cast Rate, [2026-10-18-mana.md](2026-10-18-mana.md); every blow lands; armour defense → Damage
Reduction, [../items/2026-10-15-bases.md](../items/2026-10-15-bases.md); a cooldown in place of a cast; 5 card levels for
D2's 20 points). Faster Cast Rate is audited as it stands on main with `?mana` off (HOR-570 changes it behind the flag).

## How to read it

- **MATCHES:** D2's formula, allowing the documented scales: the hero's life is `LIFE_SCALE` = 2× D2's (life.ts:19),
  a monster's `LIFE_PER_HP` = 4× (bestiary.ts), and a card level stands for 4 of D2's (`d2Level(L, 5)`, gearHooks.ts:22).
- **TRANSLATED:** deliberately not D2's, for a reason the code or a doc gives (quoted).
- **WRONG:** not D2's and no reason given, or the code's own comment claims D2's rule and doesn't follow it. The impact
  is given in numbers.

**Sources.** D2 1.14d's tables as JSON (blizzhackers/d2data, branch `1.14d`, `json/`: skills, charstats,
difficultylevels, ItemStatCost, weapons; [../cloud.md](../cloud.md#d2s-data-tables-without-the-mpqs)), read into a
scratch folder outside the repo. D2MOO's source (ThePhrozenKeep/D2MOO, master): D2Game `SUnitDmg.cpp`
(`sgDamageStatTable`, `SUNITDMG_ApplyResistancesAndAbsorb`, `SUNITDMG_ExecuteEvents`), `SkillItem.cpp`
(`SKILLITEM_EventFunc15_OpenWounds`, `SKILLITEM_EventFunc16_CrushingBlow`), `PlrModes.cpp` (regeneration), and D2Common
`Units.cpp` (each mode's animation rate: `gaAnimModeStatBasePercentage` 120 for IAS, FHR, FCR and FBR, 150 for FRW).
The Arreat Summit (AS) for the breakpoint tables, quoted from memory and checked against the Units.cpp formula where a
test reproduces them. A row's `ref/…` or bare `SUnitDmg.cpp:NNN` cites those copies (D2MOO master, 18 Oct), and
`skills.json` row numbers are the 1.14d table's.

**Counts** (rows; one row may cover a group): see each section's verdicts. In all, **MATCHES 85, TRANSLATED 109,
WRONG 73** rows. Many WRONG rows share a root cause seen from two or three sides (the passives' compounding, the
stacking of `damageTaken`, `castSpeed` and `speed`), so the summary below groups them: 17 causes, 3 more owned by other
branches.

## What's wrong, and what happens to it

The WRONG rows by root cause, most impact first. **Fixed** here (one commit each, HOR-732), **held** for the combat
batch (decided 18 Oct: all four D2-faithful and to be done, but together on their own integration branch cut from main
after phase-2 lands, measured and re-tuned as one batch: HOR-745 to HOR-748, sub-issues of HOR-732), **filed**, or
**owned** by another branch.

| # | Root cause | Rows | Impact | Disposition |
| --- | --- | --- | --- | --- |
| 1 | **Passives compound or never cap**, and gear's +skills (HOR-386) push them past the 5 levels they were tuned for: Increased Speed, Burst of Speed, Iron Skin, Defiance, Fanaticism, Meditation, Warmth, Increased Stamina, the Sorceress's Telekinesis; Critical Strike, Pierce, Axe/Claw/Throwing Mastery's crit and pierce, Summon Resist uncapped | Passives | Increased Speed at effective level 10: +116% run speed, D2 +36% (HOR-682). Iron Skin at 20: 77% less damage. Critical Strike crits every hit from level 17 | Increased Speed and Burst of Speed **fixed** (D2's dm curves at the 4L scale, HOR-682). The rest **held** for the combat batch: **HOR-745** (every passive on its D2 curve) |
| 2 | **Faster Cast Rate has no diminishing and every source multiplies** (gear, IAS at half, the mana stats, the FCR card, Warmth, Meditation, Fanaticism) | Speeds | Gear 200% FCR: cooldowns ×0.33; D2's cast rate caps at 1.75× (×0.57) | **Held** for the combat batch: **HOR-746** (with HOR-742's overdrive mana) |
| 3 | **Gear's Damage Reduction cuts every element, and the `damageTaken` products escape D2's 50% cap** | Defense | A Barbarian with 50% gear DR, Charsi's 5 ranks, Iron Skin 5, Natural Resistance 5 and BO takes 18% of every hit, fire and poison included; D2: 50% of physical, elements by resistance | **Held** for the combat batch: **HOR-747** |
| 4 | **Damage sources multiply where D2 adds them** (Strength × Attack Damage × Dexterity's 1.03^n × +% vs Undead/Demons × Combat Shrine) | Damage, stacking | +100 Dexterity: +80.6% Attack Damage where the screen says +60% | **Held** for the combat batch: **HOR-748** |
| 5 | **Gear's +Life, Life per Level and Life after each Kill are D2's points on a hero of twice D2's life** | Life | "of the Colosuss" +60 is +7.3% of a level-30 Barbarian's life here, +14.5% in D2 | **Fixed** (462b0a0, on main; measured in band after the harness fix, §9) |
| 6 | **Magic Damage Reduced**: magic hits only, after resistance; D2 takes it off fire, lightning, cold and magic before resistance | Defense | MDR 3 vs a 30-point fire hit at 75%: D2 6.75, ours 15 (in D2's points) | **Fixed** |
| 7 | **Faster Block Rate** on a base of 100; D2's block plays at (50 + EFBR)% | Speeds | Sorceress at 48% FBR: 6.7 frames, D2 5 (Arreat Summit) | **Fixed** |
| 8 | **Deadly Strike** added to the crit chance; D2 rolls it after Critical Strike fails | Damage | 30% CS + 33% DS: 63% here, 53.1% in D2 | **Fixed** |
| 9 | **Life leech** off the blow before the monster's physical resistance, Crushing Blow's chunk included | Damage | A 50% physical-resistant monster gives twice D2's leech; a physical immune gives full leech; a Crushing Blow on a boss leeches hundreds | **Fixed** |
| 10 | **-% to Enemy Resistance** (passive_*_pierce) as +% damage | Damage | Griffon's Eye's -20% lightning on a 50% monster: 60% here, 70% in D2 | **Fixed** |
| 11 | **Open Wounds** past level 60, and halved on act bosses instead of champions and uniques | Damage | Level 70: 1741 a frame here, 1831 in D2 | **Fixed** |
| 12 | **Crushing Blow** takes an eighth of a random unique's life; D2 an eighth of act bosses' and super uniques' only | Damage | Half the effect on random uniques | **Fixed** |
| 13 | **Dodge, Avoid, Evade, Weapon Block** linear to a cap; D2 diminishes (dm12) | Passives | Level 1 Dodge: 6% here, 34% at D2's 4L | **Held** with #1 (HOR-745) |
| 14 | Grey item stats that have a counterpart: Damage +N (item_normaldamage) | Items | The Redeemer and Astreon's Iron Ward lose their +40-120 damage | **Fixed** (the same stat as +min and +max) |
| 15 | Other grey stats with a counterpart (item_nonclassskill, item_healafterdemonkill, item_damagetargetac, item_halffreezeduration) | Items | Dragonscale's +10 Hydra, Heaven's Light, Woestave, Undead Crown | **Fixed**: HOR-754 (tests/greyUniques.test.ts) |
| 16 | The mana orb's +% Maximum Mana also multiplies gear's +Mana (op 11 is of the base) | Life/mana | Shown 303 where D2 shows 291 | **Fixed** (a wrong number on screen) |
| 17 | Low, unconfirmed against D2's tables here: Battle Orders' % life counts gear +Life; Combat Shrine multiplies damage; the Resist auras' +max resist from +skills (D2: hard points) | Life, passives | small | **Fixed**: HOR-755 (tests/stackingAudit.test.ts) |
| — | A weapon's added elements dealt as physical, so a physical immune shrugs off Lightsabre's magic | Damage | HOR-631 | **Owned** by HOR-693 (`claude/hor-693-plausible-bugs`) |
| — | Item Faster Run/Walk without D2's 150·x/(150+x) | Speeds | Boots 40 + the FRW card 5: ×2.25 run speed, D2 ×1.56 | **Owned** by phase-2 (HOR-458, `frw.ts`) |
| — | Magic Resistant and Stone Skin cut every element (a damage multiplier) where D2 raises resistances | Monsters | | **Owned** by phase-2 (HOR-455, `modResists`) |

## 1. Damage

What a hit deals: a skill's own number at its level (`def.damage`, `def.cast`), times `power()` = Strength's and the
masteries' `mastery[element]` × gear's +% Damage (`might`) × its synergies (combat.ts:102-104), times the weapon's Attack
Damage for a weapon skill (`attackPower`, combat.ts:110-112), then the monster's resistance (combat.ts:185-200).

| Stat | D2 (source) | Ours (file:line) | Worked example D2 vs ours | Verdict | Impact / reason |
|---|---|---|---|---|---|
| Weapon base damage | weapons.txt mindam-maxdam (2handmindam for two-handers), rolled per blow | A base's average becomes Attack Damage `6·√avg` % (items.ts:386-395), multiplying every weapon skill (combat.ts:110-112) | Phase Blade 31-35: D2 33 a blow; ours +34.5% weapon skills | TRANSLATED | HOR-164/HOR-220: the weapon scales the class's own skill numbers, so a Short Sword and a Phase Blade differ by √ of their damage (items.ts:3382-3387) |
| D2's Attack (the left button) | the starting weapon's damage × (1 + Str·StrBonus + Dex·DexBonus)/100, at the WSM's pace | attack.ts:84-115, the charstats attributes, weapons.txt StrBonus/DexBonus, LIFE_PER_HP | Druid's Club 1-6, Str 15: 3.5 × 1.15 = 4.0 in both (×4 here) | MATCHES | HOR-420 |
| Strength bonus | Str% × StrBonus/100 of physical weapon damage (bows: none), added to the skill's and off-weapon +% damage | +1% `mastery.physical` a point past the class's (items.ts:3531; a pick +5%, upgrades.ts:77-81), on every physical hit, bows too | +50 Str, a sword: +50% in both; a bow: D2 0, ours +50% | TRANSLATED | upgrades.ts:79 "+5% physical damage"; barbarian.ts:166-172. StrBonus per weapon isn't modelled |
| Dexterity | +5 Attack Rating a point, Defense +Dex/4, +Dex% of bow damage | +0.2% crit and ×1.03^(1/5) Attack Damage a point (items.ts:3532-3533; a pick +1% and ×1.03, upgrades.ts:84-93) | see §6 for how it compounds | TRANSLATED | heroStats.ts:62 "Every blow lands here: Attack Rating is critical strike chance instead" |
| Enhanced Damage (weapon) | +% to the weapon's own min and max | 0.4% Attack Damage a percent (items.ts:3375, 3477) | +100% ED on a Phase Blade: D2 ×2 its 33; ours +40% Attack Damage | TRANSLATED | HOR-164's tuning, items.ts:3473-3477 |
| +Min / +Max damage, Damage +N | added to the blow's min and max | their average on the weapon's average, through the same √ (items.ts:3376, 3387, 3396-3399) | +10 max on a Short Sword (2-7) vs a Phase Blade: +58% vs +14% of the blow in D2; ours +3.2 and +0.9 Attack Damage points | TRANSLATED | items.ts:3382-3387 |
| Added fire/cold/lightning damage on gear | each its own damage type, resisted on its own | its average added to flat physical damage (items.ts:3376) | a Lightsabre's magic on a physical immune: D2 deals it; main deals nothing | WRONG (owned) | HOR-693 (`claude/hor-693-plausible-bugs`) keeps each element's share of the blow and resists it on its own (`weaponElements`, `hitShare`) |
| Skill damage at a level | skills.txt EMin/EMax with EMinLev1-5 per level bracket, HitShift | each class's numbers, D2's where the class's comment says so (classes/d2Damage.ts:7-17), otherwise tuned for a survivors pace (classes/*.ts headers) | Fire Bolt 1: D2 3-6 fire | TRANSLATED / MATCHES by class | per class header (amazon.ts:21-22, paladin.ts:30-31); the class tests pin them (tests/skillDamage.*.test.ts) |
| +skills past the maximum | +skills raise the level a skill is cast at, past 20 | `skillLevelBonus` (skills.ts:14-17), cast at learned + bonus (skills.ts:37) | | MATCHES | |
| Synergies | +% per hard point (blvl) of the source, added together, on the skill's damage | `synergyBonus` adds each source's per-level % × its learned level (skills.ts:117-133), never gear's +skills; scaled to 8 card levels (`SYNERGY_SCALE`, `D2_LEVELS / maxLevel`, skills.ts:100-112) | | MATCHES (hard points) / TRANSLATED (scale) | HOR-392 |
| Elemental masteries | passive_*_mastery: +% of the element's damage, multiplying the synergised damage | `mastery[element]` × synergy (combat.ts:102-104) | Fire Mastery +50% on a 100% synergised Fireball: 1 × 2 × 1.5 in both | MATCHES | the per-level numbers are tuned (passives table, §4) |
| Energy → spell damage | Energy is mana | +1% fire/cold/lightning/poison/magic a point (items.ts:3534, upgrades.ts:102-108) | | TRANSLATED | upgrades.ts:104; 2026-10-18-mana.md |
| -% to Enemy Resistance (passive_*_pierce) | subtracted from the monster's resistance unless it is 100 or more (SUnitDmg.cpp `nPierceStatId`, `nResValue < 100`) | added to the element's mastery as +% damage (itemStats.ts:314-317) | Griffon's Eye -20% lightning, a 50% monster: D2 70%, ours 60% | **WRONG** | itemStats.ts:309 says "as much more damage to a monster that has none", which is only true at 0%. Fixed: a `pierce` the resistance reads (combat.ts `resistance`) |
| Attack Rating vs Defense (to-hit) | 2·AR/(AR+Def)·alvl/(alvl+dlvl), 5-95% | every blow lands; AR becomes crit chance: a point 0.25% "Attack Rating" (itemStats.ts:202), 75% of it 6% crit (items.ts:3560) | +100 AR: +2% crit | TRANSLATED | attack.ts:13-15, strikes.ts:109-115, heroStats.ts:62. HOR-701 answered below |
| Ignore Target's Defense, -% Target Defense | the 95% to-hit on normal monsters; -% defense, half on bosses | the blows the missing defense would have landed, as more damage at a 75% par (strikes.ts:109-124) | | TRANSLATED | strikes.ts:109-115 |
| Critical Strike (and its translated sources) | passive_critical_strike, weapon masteries' crit: double physical damage | one crit chance: the Amazon's passive, masteries, Dexterity, Attack Rating, Blessed Aim; doubles the whole hit of the skills that crit (strikes.ts:86-91) | | TRANSLATED | HOR-528: which skills crit is written on the screen (upgrades.ts:57-63) |
| Deadly Strike | rolled only when Critical Strike didn't: 1 − (1 − CS)(1 − DS) of blows double (SUnitDmg.cpp, the crit roll) | added to the crit chance (items.ts:3628) | 30% CS, 33% DS: D2 53.1%, ours 63%; 60% + 50%: D2 80%, ours every blow | **WRONG** | Fixed: Deadly Strike is its own roll after the crit's |
| Crushing Blow | current life / 4, / 8 for an act boss (monstats boss) or a super unique, doubled from a missile; taken through physical resistance (SkillItem.cpp:1372-1450) | strikes.ts:96, 184-190, the divisor by rank, physical resistance through `damageEnemy` | 4000 life left: 1000, a boss 500, a missile 500 in both | MATCHES, but | a random unique (rank 'boss') takes the boss's eighth (strikes.ts:212): **WRONG**, fixed |
| Open Wounds | 200 frames of −(9·(L−1) …, slopes 9/18/27/36/45 at 15/30/45/60, + 40) life a frame, halved on champions and uniques (type flags 0xC) (SkillItem.cpp:1296-1370) | strikes.ts:218-243 | Levels 10, 20, 40, 50: 121, 256, 706, 1021 in both | MATCHES to level 60 | past 60 it keeps the 36 slope (level 70: 1741, D2 1831), and it halves on act bosses but not on champions: **WRONG**, fixed |
| +% Damage to Undead / Demons | added to the +% damage pool (SUnitDmg.cpp:274-297); blunt weapons +50% vs undead | multiplies the physical blow (strikes.ts:94) | +100% vs demons on a +200% weapon: D2 ×4/3, ours ×2 | WRONG (held, §6) | the stacking question, #4 |
| Monster resistances | (100 − res)%, none at 100+, floor −100 (SUnitDmg.cpp) | combat.ts:143-182 | Hell Fallen: 85% physical, 60% cold, 0 fire in both | MATCHES | HOR-449; tests/resistances.test.ts |
| Breaking immunities | a curse's or aura's lowering at a fifth on a monster at 100+ (SkillNec.cpp, SkillPal.cpp) | combat.ts:161-173 | Lower Resist −62 on 110 fire: 98 in both | MATCHES | HOR-449 |
| Physical resistance (monster) | ResDm, as any resistance | combat.ts:147-149 | | MATCHES | |
| Magic Resistant, Stone Skin, the Enchanteds | raise the monster's resistances (+40 elemental, +50 physical…) | a damage multiplier on everything (`Enemy.resist`, enemies.ts:360-375, 489) | | WRONG (owned) | phase-2 HOR-455 (`modResists`) |
| Damage-type order | each type resisted and absorbed on its own, then summed | a skill deals its one element; a weapon blow's added elements go by HOR-693 | | MATCHES (a skill is one element) | |
| Life Stolen | off the **physical damage after resistance**, capped at the monster's life; × Drain/100 ÷ LifeStealDivisor (1/2/3) (SUnitDmg.cpp:1150-1232); Crushing Blow is its own event and leeches nothing | strikes.ts:98-100, 191-206: the divisor and Drain right, but off the blow **before** physical resistance and **with** Crushing Blow's chunk | 50% physical resist, a 1000 blow, 10%: D2 50, ours 100; a physical immune: D2 0, ours 100 | **WRONG** | strikes.ts:98 says "D2 leeches off what the blow takes". Fixed |
| Mana Stolen | the same, into mana | Faster Cast Rate 1% a point (items.ts:3377) | | TRANSLATED | itemStats.ts:376-389, HOR-520 |
| Life after each Kill | +N life a kill (D2 points) | `player.life + lifeAfterKill` (combat.ts:463), not × LIFE_SCALE | +7: 1.7% of a 413-life hero in D2, 0.85% here | **WRONG** | life.ts:11 "Every number is LIFE_SCALE times D2's". Fixed with #5 |
| Attacker Takes Damage | N points back to a melee attacker, by element | strikes.ts:245-261, × LIFE_PER_HP | | MATCHES | |

## 2. Speeds and breakpoints

D2 plays every animation at a rate in 256ths a frame; a stat adds its effective percentage to the mode's rate: IAS
120·x/(120+x), FCR (capped at a rate of 175), FHR and FBR the same 120, FRW 150·x/(150+x) (Units.cpp:1232-1238,
1340-1561, 1678-1702). A mode then takes ⌈256·N/rate⌉ − 1 frames: the breakpoints. Here a skill casts on a cooldown,
not an animation, and a cooldown has no frames to break at, so breakpoints become a smooth share.

| Stat | D2 (source) | Ours (file:line) | Worked example D2 vs ours | Verdict | Impact / reason |
|---|---|---|---|---|---|
| A skill's pace | its animation's frames at the FCR breakpoint (casts) or IAS (attacks) | a cooldown per skill (`def.cooldown(level)`) × `castSpeed` (skills.ts:50) | | TRANSLATED | 2026-10-18-mana.md: "a cooldown already stands in for mana" |
| Weapon speed (WSM), animation frames | EIAS = 120·IAS/(120+IAS) − WSM + SIAS; frames ⌈256·N/⌊256·(100+EIAS)/100⌋⌉ − 1 | Attack: frames / (fps · (1 − WSM/100)) (attack.ts:120-124), no quantising | Druid's Club: 19 frames at 1.1× | MATCHES (smooth) | the breakpoints are smoothed, as every cooldown is |
| Increased Attack Speed | its own 120 curve, on attacks | half as much Faster Cast Rate (items.ts:3377, 3490) | +40% IAS: −17% cooldowns | TRANSLATED | items.ts:3473-3476 "attacks here are skills on the same cooldowns as spells"; the missing curve is #2 |
| Faster Cast Rate | rate 100 + 120·FCR/(120+FCR), at most 175; Sorceress breakpoints 9/20/37/63/105/200 for 12/11/10/9/8/7 frames of 13 | `castSpeed *= 1/(1 + fcr/100)` (items.ts:3538); the FCR card ×0.92^L (upgrades.ts:29); Warmth, Meditation, Fanaticism, Burst of Speed, mana per level multiply on (§4) | 20%: 0.83 here, 0.85 in D2 (11/13 frames); 105%: 0.49 vs 0.62 (8/13); 200%: 0.33 vs 0.54 (7/13) | **WRONG** (held) | close at low FCR, three times D2's best past 150%; no diminishing and no cap, and the mana stats pour into it. #2 |
| Faster Hit Recovery | GH at (50 + 120·FHR/(120+FHR))% (Units.cpp:1548-1561) | inert (greyed); the flinch is D2's 0% FHR, 2·frames − 1 (combat.ts:345-362) | Sorceress: 15 frames in both | TRANSLATED | combat.ts:351-352 "which has no counterpart here": the flinch never holds her |
| Faster Block Rate | BL at (50 + 120·FBR/(120+FBR))%, (100 + …) under Holy Shield (Units.cpp:1450-1470); Sorceress 0/7/15/27/48/86/200% → 9/8/7/6/5/4/3 frames (AS, reproduced by tests/combatAudit.test.ts) | `(2·frames − 1)/25 × 100/(100 + EFBR)` (combat.ts:394-401) | 48%: 5 frames in D2, 6.7 here; 200%: 3 vs 5.1 | **WRONG** | combat.ts:392 says "by D2's diminishing": the curve is D2's, the base isn't. Fixed |
| Block chance | (shield + class BlockFactor + ICB) × (Dex − 15)/(2·clvl), at most 75, a third while moving (AS) | combat.ts:374-388 | Targe in a level-5 Paladin's hands, Dex 20: 20% in both | MATCHES | tests/block.test.ts |
| Faster Run/Walk (items) | 150·FRW/(150+FRW), added to skills' velocity% (Units.cpp:1678-1702) | `speed *= 1 + frw/100` (items.ts:3539), the FRW card ×1.1^L (upgrades.ts:36) | boots 40: ×1.40 here, ×1.31 in D2 | WRONG (owned) | phase-2's frw.ts (HOR-458) |
| Skill velocity (Increased Speed, Burst of Speed, Vigor, Frenzy) | velocitypercent, dm curves, added to the FRW pool | multiplied on (§4) | Increased Speed 10: +116% here, +47% at D2's 4L | **FIXED** | HOR-682 the curves; HOR-588 adds Increased Speed, Burst of Speed, Vigor, Frenzy and Feral Rage to the FRW pool (frw.ts addVelocity) |
| Monster speed (FRW-independent) | | act bosses keep pace with the hero's base walk | | (owned) | HOR-693 (HOR-627) |

## 3. Life, mana, attributes, defense, avoidance, resistances, leech

The worked hero in this section is a level-30 Barbarian with 100 Vitality (75 above the class's 25): D2 25 + 30 + 29×2 + 75×4 = 413 life, ours 826 (= LIFE_SCALE × 413).

### 3.1 Life

| Stat | D2 (source) | Ours (file:line) | Worked example D2 vs ours | Verdict | Impact / reason |
|---|---|---|---|---|---|
| Class base life | vit + hpadd. charstats: Barbarian vit 25, hpadd 30; Sorceress 10+30; Amazon 20+30 | `life.ts:22-30` table, `life.ts:33` `(vit+hpadd)×LIFE_SCALE`; set at `player.ts:24-25` | Barbarian 55 vs 110; Sorceress 40 vs 80 | MATCHES | All seven rows of `life.ts:23-29` equal charstats.json's vit/hpadd/LifePerLevel/LifePerVitality |
| Life per level | LifePerLevel in fourths (Barbarian 8 = 2/level, Sorceress 4 = 1, Druid/Necromancer 6 = 1.5) | `life.ts:36`, applied on each level by `gainLevelLife` (`life.ts:42-46`) from `Game.ts:1759` (and `resume.ts:205` on replay) | 29 levels: 58 vs 116 | MATCHES | Raises the maximum and the current life together, as D2 does |
| Life per Vitality | LifePerVitality in fourths (Barbarian 16 = 4, Amazon/Assassin/Paladin 12 = 3, others 8 = 2), only on points above the class's start | `life.ts:39`; `gainVitality` `life.ts:49-53`; the attribute pick `upgrades.ts:96-101` (5 points a pick, `ATTRIBUTE_POINTS` `upgrades.ts:69`); Charsi's ranks the same way (`meta.ts:215-218`) | 75 points: 300 vs 600. Total **413 vs 826** | MATCHES | |
| LIFE_SCALE = 2 | none (survivors scale) | `life.ts:11-19` | ×2 | MATCHES | Documented: "twice D2's keeps that the average over the seven classes ... keeps D2's differences between them" (`life.ts:11-14`) |
| Stat points per level | 5 per level (charstats StatPerLevel 5) | No points until the build is full; then attribute picks (`upgrades.ts:66-70`) plus Charsi's starting ranks | A D2 Barbarian at level 30 has 145 points to spend; a run has none until its slots are full | TRANSLATED | "D2 gives five stat points a level as well, which a run doesn't until the build is full; monsters past Act I's levels on Normal stand in for the Vitality they would buy by hitting for less" (`life.ts:16-17`; `difficulty.ts:355-372` `monsterHitShare`) |
| **+Life on gear (maxhp)** | maxhp adds its points as they are, in a pool where everything else is D2 points too (ItemStatCost maxhp ValShift 8, no op) | `itemStats.ts:266` → `items.ts:3535` `p.maxLife += sign * t.life`: **not ×LIFE_SCALE** | "of the Colosuss" +60: D2 413→473 (+14.5%); ours 826→886 (+7.3%). D2-faithful would be 946 | **WRONG** | Contradicts "Every number is LIFE_SCALE times D2's" (`life.ts:11`). `life.ts:8` only says "Gear's +Life adds as it is", with no reason given. Gear Vitality *is* scaled (row below), so a +Life item is worth half of what the same D2 item is worth relative to the hero's pool. The balance docs tabulate +Life (`docs/balance/2026-10-17-pacing-today.md:205`) without giving a reason either |
| **Life per level on gear (item_hp_perlevel)** | op 2, param 3: value×clvl/8 added to maxhp (ItemStatCost item_hp_perlevel) | `itemStats.ts:267`; `items.ts:3619` `perLevel(t.lifePerLevel, p.level)` and `items.ts:3712` on level-up: eighths match D2, **not ×LIFE_SCALE** | Harlequin Crest's 12 eighths at clvl 30: D2 +45 (10.9% of 413); ours +45 (5.4% of 826), where it should be +90 | **WRONG** | Same root cause as +Life |
| +Vitality on gear | vitality op 9 → maxhp at LifePerVitality | `items.ts:3619` `t.vitality * lifePerVitality(p.cls)`, per-level Vitality `items.ts:3712` | +20 Vitality: D2 +80; ours +160 | MATCHES | ×LIFE_SCALE through `lifePerVitality` |
| Shared 'Vitality' passive | none: D2 has no such skill. `upgrades.ts:120-123` calls it "a D2 item stat" | `upgrades.ts:15-22`: +20 maximum life a level (flat, every class), filled | 5 levels: +100 (= 50 D2 life, i.e. 12.5 Barbarian Vitality or 25 Sorceress Vitality) | TRANSLATED | "the Vitality passive's flat +20 a level comes in as Life" (`life.ts:8-9`) |
| Battle Orders / Battle Command, % max life | skills.txt Battle Orders aurastat2 item_maxhp_percent ln34: Param3 35 + Param4 3 a level; % life sources add | `barbarian.ts:1465-1481` buff life 0.35×evolvedScale; lent through `life.ts:76-87` (`lendLife`, a share of own life, lent sources side by side) | Level 1: +35% in both | MATCHES (life share) | The added 30% "guard" on damage taken is TRANSLATED: "D2's Battle Orders: Shout's guard and more life" (`barbarian.ts:1465`). D2's Shout is +Defense, so this follows the defense→DR translation (section 4). Its stacking is in section 8 |
| BO's base (what the % multiplies) | item_maxhp_percent is op 11, a % of the character's base maxhp (levels and Vitality), not of item +Life (ItemStatCost item_maxhp_percent op 11) | `life.ts:80` `(player.maxLife - lentTotal(player)) * share`, which includes gear +Life | Worked hero + 60 gear life: ours 0.35×886 = 310; base-only would be 0.35×826 = 289 (+7%) | WRONG (low; verify op 11's base) | Small. If gear +Life is put on LIFE_SCALE (fix 1), the gap doubles |
| Increased Stamina | stamina%, ln12 30+15/level (skills.json) | `barbarian.ts:1566-1575`, `keepStamina` `barbarian.ts:966-972`: life ×1.1^level | Level 5: +61% life | TRANSLATED | "D2's raises his stamina, which the game doesn't have: here, his life" (`barbarian.ts:1566`). It compounds (1.1^n) rather than adding; see section 8 |

### 3.2 Mana and Energy

| Stat | D2 (source) | Ours (file:line) | Worked example D2 vs ours | Verdict | Impact / reason |
|---|---|---|---|---|---|
| Starting mana | class Energy (int) | `mana.ts:114-116` (`start = CLASS_ATTRIBUTES[cls].energy`, `upgrades.ts:111-119`) | Barbarian 10 vs 10; Sorceress 35 vs 35 | MATCHES | Shown only in the globe (`d2hud.ts:390`) |
| ManaPerLevel | fourths: Ama/Asn/Pal 6, Barbarian 4, Druid/Necromancer/Sorceress 8 (charstats) | `mana.ts:102-110`, `mana.ts:116` | Barbarian at level 30 with 10 Energy: 10+29 = **39 vs 39** | MATCHES | |
| ManaPerMagic | fourths: Assassin 7, Barbarian 4, Ama/Pal 6, Dru/Nec/Sor 8, on Energy above the class's | `mana.ts:116` `max(0, energy-start)*manaPerMagic/4` | Sorceress at level 30 with 85 Energy: 35+58+100 = **193 vs 193** | MATCHES | |
| +Mana / Increase Maximum Mana % | maxmana adds flat; item_maxmana_percent is op 11, a % of base mana only | `mana.ts:117` `floor((own + gear.mana) * (1 + percent/100))` | Sorceress 193, +60 Mana, +20%: D2 floor(193×1.2)+60 = **291**; ours floor(253×1.2) = **303** | WRONG (low, display only) | The % also scales gear's flat Mana, against op 11. Only the blue globe shows it |
| Energy's effect | mana (op 8 → maxmana) | `upgrades.ts:102-108` +1% fire/cold/lightning/poison/magic damage a point (5% a pick); gear's `items.ts:3534` | +50 Energy: D2 +100 mana (Sorceress); ours +50% spell-element damage | TRANSLATED | "D2's Energy is mana, which there's none of here: it powers the spells' elements instead" (`upgrades.ts:104`); `docs/design/2026-10-18-mana.md:19,74` ("Its spell damage stays") |
| Gear mana stats → Faster Cast Rate | mana pool | `items.ts:3377` (`mana×MANA_POOL 0.25`, leech×1, IAS×0.5), `items.ts:3594-3612` | +40 Mana → 10% FCR here | TRANSLATED | `items.ts:111-112`, `heroStats.ts:64`; HOR-540 design doc |

### 3.3 Strength and Dexterity

| Stat | D2 (source) | Ours (file:line) | Worked example D2 vs ours | Verdict | Impact / reason |
|---|---|---|---|---|---|
| Strength → damage | Str% × StrBonus/100 of physical weapon damage, added to off-weapon/skill ED. weapons.json StrBonus: 100 for axes, swords, maces, polearms, spears, staves, wands, orbs; 110 for some hammers; 75 for claws, throwing knives/axes and javelins; 80 for Amazon spears and javelins; **none for bows and crossbows** | Pick: `upgrades.ts:77-81` `mastery.physical += 0.05`. Gear: `items.ts:3531` +1%/point. Both reach every physical skill through `power()` (`combat.ts:102-104`) | +50 Strength: sword D2 +50%, ours +50%. Bow: **D2 +0%**, ours +50% | TRANSLATED | ATTRIBUTE_DEFS text "+5% physical damage" (`upgrades.ts:79`); "every point is +1% to his weapon's damage ... It counts in with his masteries" (`barbarian.ts:166-172`). Weapon-type StrBonus/DexBonus are not modelled: bows gain from Strength, and claws/javelins gain 100% where D2 gives 75-80% |
| Dexterity → hit | +5 AR a point (AR = 5×(Dex−7) + ToHitFactor), Defense +Dex/4, bow/xbow damage +Dex% (DexBonus 100), 75% for claws/throwing | Pick: `upgrades.ts:84-93` +1% crit and ×1.03 Attack Damage. Gear: `items.ts:3532-3533` +0.2% crit/point and ×1.03^(dex/5) | +5 Dexterity: D2 +25 AR (and +5% damage with a bow); ours +1% crit, ×1.03 weapon damage | TRANSLATED | "Every blow lands here: Attack Rating is critical strike chance instead" (`heroStats.ts:62`). Inconsistent with gear AR, though: 25 AR points → 6.25% "attackRating" (`itemStats.ts:202`) → 0.5% crit (`items.ts:3560`). A Dexterity pick gives twice the crit of the AR it stands for. Its compounding is in section 8 |
| Dexterity → block | (Dex − 15) in the block formula | `combat.ts:381-388` uses `player.dexterity` (class start `player.ts:51` + picks + gear `items.ts:3660`) | see section 5 | MATCHES | |
| Dexterity → Defense | Dex/4 Defense | none | | TRANSLATED | There is no Defense stat (section 4) |

### 3.4 Defense and damage reduction

| Stat | D2 (source) | Ours (file:line) | Worked example D2 vs ours | Verdict | Impact / reason |
|---|---|---|---|---|---|
| Does Defense make monsters miss? | Monster chance to hit = 2·AR/(AR+Def) · alvl/(alvl+dlvl), clamped 5-95%. A miss voids the whole blow, its elemental parts included | **No.** A melee blow only checks `avoidHit` (Amazon/Assassin passives) and `blockHit` (`enemies.ts:1035-1038`); missiles go through `hurtPlayer` → `avoidHit` (`combat.ts:277-281`, `monsterMissiles.ts:155`). Nothing reads a defense | A level-30 hero with 1000 Defense vs a level-30 monster with 300 AR: D2 hit chance 2·300/1300·0.5 = 23%; ours 100% | TRANSLATED | Every hit lands both ways (`strikes.ts:108-112` for the hero's blows). Armour's defense becomes Damage Reduction instead: "An armour's Damage Reduction is its defense on HOR-220's curve for its slot" (`docs/items/2026-10-15-bases.md:182`) |
| Base armour defense → DR% | Defense (to-hit only) | `items.ts:403-404` implicit `dr(reduction)` per base (e.g. Archon Plate 11, `items.ts:778`) | | TRANSLATED | as above |
| +Defense on uniques (armorclass), Defense per level | to-hit only | `itemStats.ts:282` armorclass/60 → DR; `items.ts:3422` defensePerLevel/60 | +300 Defense → 5% DR | TRANSLATED | `items.ts:3405` "Iron Pelt's Defense (Damage Reduction, ÷60 as armorclass's)"; `docs/items/2026-10-15-armour-affixes.md:418` |
| Enhanced Defense | multiplies the item's defense (op 13) | `items.ts:3496-3506`, `items.ts:3365`: 15·ln(1+ED/100) per item | 100% ED → 10.4 DR; 200% → 16.5 | TRANSLATED | "this game's Damage Reduction goes with the log of an armour's defense ... a share more defense is a fixed amount more Damage Reduction" (`items.ts:3496-3501`; armour-affixes.md:102) |
| Damage Reduced % (damageresist) and its cap | STAT_DAMAGERESIST on physical damage only (`SUnitDmg.cpp:764`), player cap 50 (`SUnitDmg.cpp:986-991`) | `itemStats.ts:283` → `damageReduction`; summed with armour's DR, capped at `MAX_DAMAGE_REDUCTION = 50` (`items.ts:2574`, `items.ts:3575`) | Cap 50 in both | MATCHES (cap) | |
| Damage Reduced by N (flat, normal_damage_reduction) | N points off each physical hit **before** the % (`SUnitDmg.cpp:800-805`, `1017`) | `itemStats.ts:284` → `items.ts:3379` 1/3% DR a point (`items.ts:3491-3493`) | "of Life Everlasting" 20: D2 −20 points per physical hit (most of an Act I hit); ours −6.7% | TRANSLATED | "HOR-164's tuning of a unique's normal_damage_reduction ... a point of Damage Reduced is a third of a percent of Damage Reduction" (`items.ts:3491-3492`; armour-affixes.md:462) |
| **% DR applied to elemental, poison and magic hits** | DAMAGERESIST is the physical row only (`SUnitDmg.cpp:764`). Fire/light/cold/magic take MDR and resist; poison takes resist only | `combat.ts:291` `raw = amount * player.damageTaken` for **every** element; poison ticks too (`Game.ts:1188-1189` `poison * player.damageTaken`); enchanted and elemental parts of blows (`enemies.ts:1041-1044`) | Hell fire hit of 200 (our units) at 75% fire resist with 30% gear DR: D2-faithful 50; **ours 35** (−30%). Poison 100/s at 75% resist, DR 50: faithful 25/s, ours 12.5/s | **WRONG** | The behaviour is documented only as "Less damage from every hit taken" (`heroStats.ts:147`) and "Multiplies incoming damage" (`types.ts:67`), with no reason given. Spells, auras, poison clouds and death blasts are never stopped by D2's Defense, so even the defense→DR translation does not cover them. Gear DR double-dips with resistances |
| **Magic Damage Reduced (MDR)** | `nDamageReduction[2]` is subtracted from fire, lightning, cold **and** magic damage (DAMAGE_REDUCTION_MAGICAL, `SUnitDmg.cpp:765-768`), **before** resistance (`SUnitDmg.cpp:1017-1024`) | `combat.ts:294`: only `element === 'magic'`, **after** resistance (`combat.ts:292`), ×LIFE_SCALE | MDR 3 vs a 30-point (D2) fire hit at 75% resist: D2 (30−3)×0.25 = 6.75 (13.5 ours-scale); ours 60×0.25 = 15. Magic hit, 0 resist: equal (54) | **WRONG** | No reason given; `combat.ts:285-286` simply calls it "a magic hit" |
| Defense vs missiles (armorclass_vs_missile) | to-hit vs missiles | `itemStats.ts:358` /60 → `items.ts:3673` `missileTaken`, used for non-magic missiles (`monsterMissiles.ts:155`) | | TRANSLATED | Same ÷60 rule as armorclass |
| Absorb (% then flat) | % capped 40, then flat, after resist (`SUnitDmg.cpp:1036-1056`) | `combat.ts:330-343`, flat ×LIFE_SCALE | 40% cap in both | MATCHES | |

### 3.5 Dodge, Avoid, Evade, Weapon Block, shield block, FBR, FHR

| Stat | D2 (source) | Ours (file:line) | Worked example D2 vs ours | Verdict | Impact / reason |
|---|---|---|---|---|---|
| Which of Dodge/Avoid/Evade rolls | Dodge vs melee and Avoid vs missiles while standing or attacking; Evade while moving; one roll | `amazon.ts:1366-1375` (`evader`), `slipHit` `amazon.ts:1413-1425`, missiles a frame ahead `amazon.ts:1378-1400` | | MATCHES | HOR-419 (`amazon.ts:1366-1368`) |
| Dodge/Avoid/Evade chance | skills.json dm12 (min + (max−min)·⌊110·l/(l+6)⌋/100): Dodge 10→65, Avoid 15→75, Evade 10→65 | Linear 6/7/5% a level (`amazon.ts:148-150`), cap 75 for all (`amazon.ts:152-153`, `1371`) | Level 1: D2 18/24/18 vs ours 6/7/5. Level 5: 37/45/37 vs 30/35/25. Level 10 (5 + gear +skills, HOR-386): 47/55/47 vs **60/70/50**. Asymptote 65/75/65 vs 75/75/75 | WRONG (low) | Not documented: the comment at `amazon.ts:152` only names the cap. Weaker than D2 at 5 levels, stronger past about 7. The repo has D2's curve at `druid.ts:128-129` (`d2Diminishing`) |
| Weapon Block | skills.json dm12 20→65 (level 1 26%, level 5 42%), `passiveitype h2h`: needs claws in both hands. AS: it also passes through the Dexterity/level block formula (verify) | `assassin.ts:261` 6%/level, `assassin.ts:2010-2018`, roll `assassin.ts:2086-2091` (cap at 2088) capped at 50%, no claw or Dexterity check | Level 5: D2 42% (before Dexterity) vs ours 30% with any weapon | WRONG (low) | Not documented |
| Shield block chance | AS: Total Blocking = (ShieldBlock + ClassBlockFactor + ICB) × (Dex−15)/(clvl×2), max 75%. charstats BlockFactor: Ama/Asn/Bar 25, Pal 30, Dru/Nec/Sor 20. Running cuts it to 1/3 | `combat.ts:374-388`; class factor `itemStats.ts:117-119`; shield sum `items.ts:3663`, `items.ts:3388-3392`; Holy Shield adds before weighting | Paladin, block 50 (shield 20 + factor 30), clvl 30, Dex 20: D2 and ours both ⌊50·5/60⌋ = 4%, 1% running | MATCHES | Formula is faithful. In practice a run hands out no Dexterity, so block falls toward 0 as level rises: a D2 Paladin with 75 Dex would have ⌊50·60/60⌋ = 50%. This follows from the HOR-120 translation (section 1) |
| **Faster Block Rate** | Block animation rate ⌊256·(**50**+EFBR)/100⌋, EFBR = ⌊120·FBR/(120+FBR)⌋; frames = ⌈256·n/rate⌉ − 1. Reproduces AS's Sorceress table (n = 5): 0%→9, 7%→8, 15%→7, 27%→6, 48%→5, 86%→4, 200%→3 | `combat.ts:398-400`: `(2n−1)/25 × 100/(100+EFBR)`, which scales the FBR against a base of **100** | Sorceress at 48% FBR: D2 5 frames (0.20 s) vs ours 9×100/134 = 6.7 (0.27 s). At 86%: 4 vs 6.0. At 200%: 3 vs 5.1 (0.12 s vs 0.21 s) | **WRONG** | Correct at 0% FBR only. Its own comment says the block plays "at half speed" (`combat.ts:369-370`), yet FBR adds to 100. FBR does about 40-60% of what it does in D2 |
| Hit recovery (flinch) | Get-hit on a hit ≥ 1/12 of max life; at 0% FHR, 2·frames − 1 at 25 fps (Sorceress 15, Barbarian 9) | `combat.ts:345-362` | Sorceress 15/25 s in both | MATCHES | |
| Faster Hit Recovery on items | item_fastergethitrate shortens the GH | No mapping in `itemStats.ts` EFFECTS; shown greyed (`items.ts:2041` "Faster Hit Recovery ... has no counterpart and reads greyed") | 0 effect | TRANSLATED | Documented as inert (`combat.ts:351-352`). The flinch does now cut plain casts short (`combat.ts:353-355`), so FHR would have something to work on (same formula as FBR, base 50) |

### 3.6 Resistances

| Stat | D2 (source) | Ours (file:line) | Worked example D2 vs ours | Verdict | Impact / reason |
|---|---|---|---|---|---|
| Cap 75 + max resist, hard cap 95, floor −100 | `SUnitDmg.cpp:986-999`: 75 + MaxRes stat, min 95; clamp −100 | `combat.ts:308-328` | Fire 120 raw, +5 max, Hell: min(20, 80) = 20% in both | MATCHES | |
| Difficulty penalty | LoD: dwResistPenalty added to every resist except DAMAGERESIST and MAGICRESIST (`SUnitDmg.cpp:966-971`); difficultylevels.json −40 Nightmare, −100 Hell. Poison is penalized | `combat.ts:313-314` `PENALIZED` = fire/cold/lightning/poison; penalty added before the cap `combat.ts:326`; `DIFFICULTY[...].resistPenalty` (`combat.ts:292`) | Hell, 80 raw: −20% in both | MATCHES | |
| Magic resist cap | 75 + maxmagicresist | Same path (`combat.ts:325`), no penalty | | MATCHES | |
| Character screen | penalty shown | `heroStats.ts:149-157` (`resisted` with the penalty) | | MATCHES | |

### 3.7 Leech, life after kill, Replenish Life

| Stat | D2 (source) | Ours (file:line) | Worked example D2 vs ours | Verdict | Impact / reason |
|---|---|---|---|---|---|
| Life Stolen × Drain / LifeStealDivisor | `SUnitDmg.cpp:1154-1230`: leech% / LifeStealDivisor (difficultylevels 1/2/3) × monstats Drain(difficulty)% | `strikes.ts:194-206` `drain/100/STEAL_DIVISOR` | Hell zombie (Drain 50): 1/6 in both | MATCHES | |
| Leech scale | share of the hero's life | `strikes.ts:191-193` LEECH_SCALE = 2/4; `strikes.ts:214-216` | keeps D2's share | MATCHES | |
| **Leech base (which damage)** | the physical damage **after** the defender's resistances (`SUNITDMG_ApplyResistancesAndAbsorb` at `SUnitDmg.cpp:927` runs first), capped at the monster's hit points (`SUnitDmg.cpp:1150`) | `strikes.ts:100` `Math.min(damage, e.life)`, with `damage` taken **before** `damageEnemy` applies the monster's physical resistance (`combat.ts:190-195`); leeches even when the monster is physically immune (`combat.ts:190-191` returns later) | Hell monster with 50% physical resist, a 1000-point blow, 10% leech: D2 base 500, ours 1000 (**2×**). Physically immune: D2 0, ours full | **WRONG** | Contradicts its own comment "D2 leeches off what the blow takes" (`strikes.ts:98-99`) |
| **Life after each Kill** | item_healafterkill: N life a kill (ItemStatCost, no op) | `items.ts:3638`, `combat.ts:461-463` `player.life + player.lifeAfterKill`: **not ×LIFE_SCALE** | +7: D2 7/413 = 1.7% a kill; ours 7/826 = 0.85% | **WRONG** | Same LIFE_SCALE inconsistency as +Life. Absorb and MDR use LIFE_SCALE (`combat.ts:294`, `341`) |
| Replenish Life on gear (hpregen) | hpregen is added to hitpoints (256ths, ValShift 8) every frame (`PlrModes.cpp:1087-1110`, StatRegen every frame `PlrModes.cpp:1250-1263`): N×25/256 ≈ **0.098 life/s a point** | `itemStats.ts:270` → `items.ts:3380` ×1/3 (`items.ts:3494`) | +15 (of Revivification): D2 1.46/s (0.35% of 413/s); faithful-scaled 2.93/s; ours **5/s** (0.61% of 826/s, 1.7× D2's share) | TRANSLATED | "HOR-164's tuning of a unique's ... hpregen ... a point of Replenish Life a third of a life a second" (`items.ts:3491-3492`; armour-affixes.md:462) |
| Shared 'Replenish Life' passive | (a D2 item stat, `upgrades.ts:120-123`) | `upgrades.ts:40-47` +1 life/s a level | 5 levels: 5/s | TRANSLATED | A game card with no D2 skill behind it |
| Charsi's Replenish Life | none | `meta.ts:145-155` +0.5/s a rank | 5 ranks: 2.5/s | TRANSLATED | Charsi's wares are this game's own (`meta.ts:100-101`) |


## 4. Passives

**Ground rules used below**

- D2 calcs: `ln(a,b,L) = a + b(L-1)`; `dm(a,b,L) = a + floor((b-a)·floor(110L/(L+6))/100)` (druid.ts:129 `d2Diminishing`, paladin.ts:157-158 `dm`, necromancer.ts:140 `dm56`). The values come from skills.txt 1.14d (`ref/skills.json`), computed in python.
- **Effective level.** A class passive's `to` is learned + `allSkills` + its tree's + its own (upgrades.ts:143-148, applied by `syncPassives` upgrades.ts:155-166). The shared Vitality/FCR/FRW/Replenish get no bonus; Telekinesis gets one only for the Sorceress (`passiveTree` upgrades.ts:133-137, pinned by tests/passiveGear.test.ts:94-106). Every class passive below has a `tree`, so +skills reach it, past `maxLevel` 5.
- **Scale.** Our `maxLevel` 5 stands in for D2's 20 hard points. Paladin's defensive auras, the Druid's Lycanthropy/Feral Rage and Lower Resist say so outright: they call `d2Level(L,5) = round(4L)` (gearHooks.ts:22-24; paladin.ts:150-153, druid.ts:115-122, necromancer.ts:136-138). Those rows show "D2@4L" too. A dm curve then saturates, so a +skill (worth 4 D2 levels) can't blow it up.
- README.md:210 sets the house rule for apply(): "write its effect as a function of the level (`p.mastery.fire += 0.1 * (to - from)`, `p.damageTaken *= 0.92 ** (to - from)`), and **cap what a chance or an interval can reach**". Per-class numbers are "tuned for a survivors pace, not taken from skills.txt" (amazon.ts:21-22, paladin.ts:30-31). I count that as a documented reason for the per-level values. It doesn't cover growth that explodes once +skills (HOR-386, which came later) push the level past 5.
- **Stacking.** Ours multiplies every speed source: `p.speed *=` FRW card 1.1^L (upgrades.ts:36), gear `(1+frw/100)` with no diminishing (items.ts:3539), Increased Speed 1.08^L, Burst 1.07^L, Vigor's ratio (paladin.ts:1585). D2 adds them all into one pool: `base × (100 + Σ skill velocitypercent + 150·FRW/(150+FRW))/100` (ref Units.cpp:1237, 1250, 1680-1702). Cast speed is multiplied the same way (`castSpeed *=` in upgrades.ts:28, items.ts:3538, Warmth, Meditation, Fanaticism, Burst). `damageTaken` is a product of every DR source with no cap (combat.ts:291, items.ts:3528); D2 caps a player's physical damage-resist at 50% (ref SUnitDmg.cpp:989-991). Crit chance is summed (strikes.ts:89), where D2 rolls mastery crit, then Critical Strike, then Deadly Strike in turn (ref SUnitDmg.cpp:322-345), i.e. 1-(1-m)(1-c)(1-d). Crit and Pierce chance have no cap (strikes.ts:89, :315).

| Class | Passive | D2 (skills.txt calc, source) | Ours (file:line) | L1 / L5 / L10 / L20 D2 vs ours | Verdict | Impact / reason |
|---|---|---|---|---|---|---|
| Shared | Vitality | Not a D2 skill (item +Life) | +20 max life/L, upgrades.ts:19-22 | ours +20/+100 (max 5, no +skills) | TRANSLATED | A survivors card (passiveTree null, upgrades.ts:129-132). Capped at 5, adds to gear's life. |
| Shared | Faster Cast Rate | Not a D2 skill (item FCR, breakpoints) | castSpeed ×0.92^L, upgrades.ts:28 | ours −8/−34% cooldown (max 5) | TRANSLATED | Card. No +skills reach it. Multiplies with gear FCR (items.ts:3538), Warmth, Meditation, Fanaticism and Burst; D2 has one FCR pool with breakpoints. See docs/design/2026-10-18-mana.md. |
| Shared | Faster Run/Walk | Not a D2 skill (item FRW, diminished 150·F/(150+F)) | speed ×1.1^L, upgrades.ts:36 | ours +10/+61% (max 5); as D2 item FRW +61 → +43% | TRANSLATED | Card, no +skills. **Stacking is wrong**: it multiplies with gear FRW (items.ts:3539, not diminished) and with every skill speed. D2 adds them into one pool. docs/design/2026-10-17-pacing-review.md:305 already proposes the diminishing. |
| Shared | Replenish Life | Not a D2 skill (item regen) | regen +1/s per L, upgrades.ts:44 | ours 1/5 life/s | TRANSLATED | Card, no +skills, additive with gear regen (items.ts:3537). |
| Shared | Telekinesis | Sorc active skill: range par1 = 25, flat; nothing like a pickup radius (row 43) | pickupRadius ×1.4^L, upgrades.ts:52 | ours ×1.4/×5.4/×28.9/×837 | WRONG (Sorceress only) | For other classes it's a card capped at 3 (×2.74). For the Sorceress `passiveTree` returns 2 (upgrades.ts:134), so +skills reach it and it **compounds**: 3 learned + 3 all + 3 Lightning = L9 → ×20.7 radius, pulling in the whole screen. Gear `pickup` also multiplies (items.ts:3542). |
| Amazon | Critical Strike | passive_critical_strike dm(5,80) (row 9) | crit +6%/L linear, amazon.ts:147, :882 | D2 16/42/56/68 (@4L 38/68/76/81) · ours 6/30/60/120 | WRONG | No diminishing and no cap (strikes.ts:89): every hit crits from L17. At L10 it's 60 (D2@4L 76, so fine), but at L20 it's 120. Summed with Dex, gear and Valkyrie crit, where D2 rolls each separately. |
| Amazon | Penetrate | item_tohit_percent ln(35,10) AR (row 23) | +8%/L to all 6 elements, amazon.ts:154, :891 | D2 AR 35/75/125/225 · ours dmg 8/40/80/160 | TRANSLATED | No AR here ("every blow lands", docs/balance/2026-10-17-pacing-today.md:279), so it's linear like ln. Inconsistent with the house AR→crit map (75% AR = 6% crit, druid.ts:100, items.ts CRIT_PER_ATTACK_RATING), which gives a D2 L20 0.18 crit. Ours also lifts spells. |
| Amazon | Pierce | skill_pierce dm(10,100) (row 33) | pierce +12%/L, amazon.ts:148, :900 | D2 23/55/71/85 · ours 12/60/120/240 | WRONG | No cap (strikes.ts:315), so from L9 every arrow and javelin pierces everything. Breaks README:210's "cap a chance". |
| Amazon | Dodge | passive_dodge dm(10,65) (row 13) | +6%/L, cap 0.75, amazon.ts:149, :153, :910, :1371 | D2 18/37/47/56 · ours 6/30/60/75 | WRONG (minor) | Linear up to a cap above D2's asymptote (~65): at L10 60 vs 47, at L20 75 vs 56. One roll per hit as D2's (HOR-419, amazon.ts:1365-1372) ✓. |
| Amazon | Avoid | passive_avoid dm(15,75) (row 18) | +7%/L, cap 0.75, amazon.ts:150, :920 | D2 24/45/55/65 · ours 7/35/70/75 | WRONG (minor) | Same shape problem; cap 75 against D2's ~75 asymptote, reached at L11 rather than never. |
| Amazon | Evade | passive_evade dm(10,65) (row 29) | +5%/L, cap 0.75, amazon.ts:151, :930 | D2 18/37/47/56 · ours 5/25/50/75 | WRONG (minor) | Same as Dodge. Ours is lower than D2 to L10 and higher at L15+. |
| Amazon | Decoy (Dopplezon) | Active: duration lvl·par4 = 10L s, life ln12 (row 28) | every max(4, 12−1.2(L−1)) s for 4+0.6(L−1) s, amazon.ts:164-165, :941 | ours every 12/7.2/4/4 s, lasts 4/6.4/9.4/15.4 s | TRANSLATED | Auto-decoy. Interval capped "never more often than one every 4 s, however far +skills take it" (amazon.ts:163). Duration has no cap: from L11 the decoy outlasts the interval, so 2-4 are up at once. |
| Amazon | Inner Sight | Active: armorclass −edmn (40, +25/L…), flat −defense (row 8) | monsters near take +8%/L, amazon.ts:156, :951, :1340 | D2 −40/−140/−265/−… def · ours +8/40/80/160% dmg | TRANSLATED | "lowers defense… here they take more of everything" (amazon.ts:944). Linear and uncapped: at L20 it's +160%, above Amplify Damage's +100%. Worth a cap. |
| Amazon | Slow Missiles | Active: skill_handofathena ln(33,0), a flat 33 at every level (missiles at 1/3 speed); level grows only radius and duration (row 17) | 10%/L slower, cap 70%, amazon.ts:159-160, :1349 | D2 67/67/67/67% slower · ours 10/50/70/70 | WRONG (minor) | Undocumented ramp. D2 slows missiles to 1/3 from level 1. Ours is weaker until L7 and is capped. |
| Assassin | Claw Mastery | th ln(30,10); dmg ln(35,4); crit dm(0,25) (row 252) | phys +12%/L, crit +3%/L, assassin.ts:259-260, :2006-2007 | dmg D2 35/51/71/111 · ours 12/60/120/240; crit D2 3/12/17/21 · ours 3/15/30/60 | WRONG | Crit lacks dm: at L20 60 vs 21. Damage grows 12/L against D2's 4/L. It also raises every physical hit (`mastery.physical`), where D2 limits it to claws (passiveitype h2h). |
| Assassin | Weapon Block | passive_weaponblock dm(20,65); needs two claws and doesn't roll while moving (row 263; ref SUnitDmg.cpp:2740-2772) | +6%/L, cap 0.5, assassin.ts:261, :2016, :2085 | D2 26/42/50/57 · ours 6/30/50/50 | WRONG (minor) | Linear, below D2 to L10, and capped at 50 under D2's ~65. Rolls while moving and with any weapon. |
| Assassin | Burst of Speed (Quickness) | velocitypercent dm(15,70); attackrate dm(15,60) (row 258) | speed ×1.07^L, castSpeed ×0.96^L, assassin.ts:262-263, :2028-2029 | run D2 23/42/52/61 (@4L 39/61/67/71) · ours +7/+40/+97/+287; IAS D2 21/37/45/52 · ours cd −4/−19/−34/−56 | WRONG (major) | Compounds like Increased Speed: at L10 +97% vs 52, at L20 +287% vs 61. Multiplied with FRW and gear rather than added. |
| Assassin | Fade | resists dm(10,75) ×4; curse res dm(40,90); damageresist ln(1,1) (row 267) | damageTaken ×0.94^L on all damage; poison/chill wear off 20%/L faster, assassin.ts:264-266, :2039, :561-568 | res D2 19/42/54/64, PDR 1/5/10/20 · ours −6/−27/−46/−71% all damage | WRONG | `Player.resist` exists (types.ts:107-110) and the Paladin's auras use it D2-style (paladin.ts:612-625), but Fade turns resists into a compounding cut to physical damage as well. At L20 that's 71% off physical, against D2's 20% (cap 50). EHP ×3.4. |
| Assassin | Venom | Active: poison 24-32 +6..14/L bracketed (row 278) | 8·L poison/s for 2 s on claw hits, assassin.ts:268-269, :2048, :636-637 | ours 16/80/160/320 per hit | TRANSLATED | An active skill used as a passive (assassin.ts:27-28). Linear, which is slower than D2's bracketed growth. Nothing explodes. |
| Barbarian | Axe Mastery | th ln(28,8); dmg ln(28,5); crit dm(0,35) (row 128) | phys +12%/L, crit +3%/L, barbarian.ts:154-155, :1514-1515 | dmg D2 28/48/73/123 · ours 12/60/120/240; crit D2 5/17/23/29 · ours 3/15/30/60 | WRONG | Double the Sword/Mace rate, with no dm: at L20 crit is 60 vs 29 and damage 240 vs 123. Raises all physical (D2: axes only). |
| Barbarian | Sword / Mace / Pole Arm / Spear Mastery | Same calcs (rows 127, 129, 134, 136) | phys +6%/L, crit +1.5%/L, barbarian.ts:163-165, :957-960 | dmg D2 28/48/73/123 · ours 6/30/60/120; crit D2 5/17/23/29 · ours 1.5/7.5/15/30 | TRANSLATED | "half Axe Mastery's, as they count whatever he wields" (barbarian.ts:163). Linear, and it lands on D2's L20 values (120/30 vs 123/29). Low early. |
| Barbarian | Throwing Mastery | throw th ln(30,8); dmg ln(28,5); crit dm(0,35) (row 135) | thrown dmg +15%/L, pierce +6%/L, barbarian.ts:156-157, :213, :1553-1554 | dmg D2 28/48/73/123 · ours 15/75/150/300; D2 crit 5/17/23/29 · ours pierce 6/30/60/120 | WRONG | Pierce isn't in D2's skill, and it has no cap: from L17 every axe pierces everything. Damage is 2.4× D2's at L20. D2's crit is dropped. |
| Barbarian | Iron Skin | skill_armor_percent ln(30,10) (row 145) | damageTaken ×0.93^L, barbarian.ts:158, :1563 | def% D2 30/70/120/220 (≈1/2/3/5.5% DR at the house's 40%-per-1% map, paladin.ts:170) · ours −7/−30/−52/−77% | WRONG (major) | EHP grows exponentially (×2.1 at L10, ×4.3 at L20) and multiplies with every other DR. D2's is defense, and the 50% DR cap would apply. |
| Barbarian | Increased Stamina | skill_passive_staminapercent ln(30,15) (row 141) | max life ×1.1^L of his own life, barbarian.ts:177, :966-974, :1572-1574 | D2 has no life from it · ours +10/+61/+159/+573% life | WRONG (major) | The life stand-in is documented (barbarian.ts:1566), but it **compounds** ("+10% a level, compounding", barbarian.ts:962). At L13 (5 learned + 3 all + 3 tree + 2 single) that's ×3.45 life. |
| Barbarian | Natural Resistance | fire/light/cold/poison resist dm(0,80) (row 153) | damageTaken ×0.96^L on all damage; poison/chill +25%/L recovery, barbarian.ts:159-161, :1582-1583, :453-460 | D2 res 12/40/54/67 · ours −4/−19/−34/−56% all damage | WRONG | D2's is elemental resistance, which `Player.resist` models (combat.ts:323-328, the Paladin uses it). Ours cuts physical too, compounds and ignores the 75% resist cap. At L5 ours is −19% to everything, against D2's +40 resist (≈ −40% elemental, 0 physical). |
| Barbarian | Increased Speed | velocitypercent dm(7,50) (row 148) | speed ×1.08^L, barbarian.ts:162, :1592 | D2 13/28/36/43 (@4L 25/43/47/50) · ours +8/+47/+116/+366 | WRONG (major) | HOR-682. **At effective L10 ours is +116% run speed, D2's +36%** (+47% at 4L). It multiplies with the FRW card (×1.61) and gear FRW. Example: FRW card 5, gear 40% FRW, IS L10 gives ours ×4.87 (+387%); D2's pool gives 36 + 150·101/251 = +96%. "A lot at level 1 and then nothing": the first point lands at 1 + gear bonus (+6 → L7 = +71% at once), and each later point adds 8% on top of that. |
| Barbarian | Find Potion | Warcry on a corpse: chance dm(0,100) (row 131) | 1%/L per kill, ≤4 lying about, barbarian.ts:179-180, :999 | D2 15/50/68/84 per corpse · ours 1/5/10/20 per kill | TRANSLATED | "D2 uses them on a corpse with his warcry; here every monster he slays has the chance" (barbarian.ts:1594). Linear, bounded by MAX_POTIONS. |
| Barbarian | Find Item | Warcry on a corpse: dm(5,60) (row 142) | gold 1%/L (champion 10%/L), item 0.01%/L (champion 3%/L), barbarian.ts:182-185, :1005-1011 | D2 13/32/42/51 · ours normal gold 1/5/10/20 | TRANSLATED | Same reason. Champion gold saturates (100%) at L10. Harmless. |
| Druid | Lycanthropy (Shape Shifting) | form duration +ln(1000,500) frames; life ln(20,5) (row 224) | d2Level(L) into ln, druid.ts:121, :185-187, :2299 | life D2 20/40/65/115 · ours (=D2@4L) 35/115/215/415 | MATCHES | D2's calcs at the 5→20 mapping (druid.ts:90-96). Linear in D2 too, so each +skill adds 4 D2 levels (+20% form life). |
| Druid | Feral Rage | velocitypercent dm34(10,70) at charges = lvl/2+3 (row 232) | +8%/L phys (no D2 basis); wolf run dm(10,70, ⌊4L/2⌋+3), druid.ts:191, :353, :2309-2310, :949 | speed D2 31/40/47/55 · ours 40/55/62/67; phys ours 8/40/80/160 | TRANSLATED | The speed is D2's dm, saturating. The +8% physical is an undocumented card bonus but linear (like a mastery). The wolf's speed multiplies p.speed (druid.ts:949), where D2 adds it. |
| Druid | Rabies | Active: poison 6-14 +4..16/L over 100 frames (row 238) | 8·L poison/s for 4 s, druid.ts:356-357, :768 | ours 32/160/320/640 per bite | TRANSLATED | A D2 skill used as a passive (druid.ts:31-33). Linear, below D2's growth. |
| Druid | Hunger | Active: fixed life steal (skilldesc), dmg dm(50,200) (row 242) | leech 4%/L of wereform blows, druid.ts:362, :773 | ours 4/20/40/80% | TRANSLATED | "Feral Rage's 2% life drink, moved here and for both forms" (druid.ts:361). Uncapped, but passes D2's flat ~50% only around L13. |
| Druid | Fire Claws | Active: fire 15-20 +8..34/L (row 239) | fire +10%/L, druid.ts:363, :2339 | ours 10/50/100/200 | TRANSLATED | A D2 skill used as a passive (druid.ts:31). Linear, a mastery's rate. |
| Druid | Cyclone Armor | Active: absorbs ln(40,12) fire/cold/light points (row 235) | cold +10%/L and damageTaken ×0.95^L, druid.ts:364-365, :2348-2349 | D2 absorb 40/88/148/268 pts (elemental only) · ours −5/−23/−40/−64% all | WRONG (minor) | A compounding cut to all damage, physical included, where D2 absorbs an elemental pool. EHP exponential (×2.8 at L20). |
| Druid | Ravenlore | Not a skill: the +7 Raven pelt (HOR-153) | beasts +15%/L life & dmg, druid.ts:366, :1133 | ours 15/75/150/300 | TRANSLATED | Documented (druid.ts:2353-2355). Linear. |
| Druid | Spirit Keeper | Not a skill: a pelt (HOR-153) | spirits/vines +12%/L, druid.ts:367, :1016 | ours 12/60/120/240 | TRANSLATED | Same reason. |
| Necromancer | Bone Armor | Active: absorbs ln(20,10) physical points + 15/L synergies (row 68) | damageTaken ×0.92^L, necromancer.ts:786-787 | D2 absorb 20/60/110/210 pts · ours −8/−34/−57/−81% all | WRONG (minor) | A compounding cut to all damage, uncapped. At L20 that's −81% (D2 cap 50% PDR), EHP ×5.3. README:210 uses 0.92^L as its example, so the shape is "house", but the +skills growth isn't addressed. |
| Necromancer | Bone Wall | Active wall; bone synergy (row 78) | magic +10%/L, necromancer.ts:796-797 | ours 10/50/100/200 | TRANSLATED | "D2 has no bone mastery: Bone Wall is the synergy every bone spell gets" (necromancer.ts:790). Linear like D2's synergies. |
| Necromancer | Lower Resist | −dm56(25,70) to fire/light/cold/poison resist (row 91) | dm56(25,70,d2Level(L)), necromancer.ts:139-141, :807 | D2 31/47/55/62 · ours (=D2@4L) 44/62/67/70 | MATCHES | Documented (necromancer.ts:136-138). Saturates. |
| Necromancer | Skeleton Mastery | Hardcoded flat life/dmg per level (row 69) | skeletons +20%/L life & dmg, necromancer.ts:214, :816 | ours 20/100/200/400 | TRANSLATED | Linear like D2's flat bonus; per-level values tuned. |
| Necromancer | Golem Mastery | life +20%/L; velocity dm(0,40) (row 79) | life +25%/L, dmg +10%/L, speed +8%/L, necromancer.ts:825, :1552-1555 | speed D2 6/20/27/33 · ours 8/40/80/160; life D2 20/100/200/400 · ours 25/125/250/500 | WRONG (minor) | Golem speed should be dm. At L20 ours is +160% speed, against D2's 33. |
| Necromancer | Summon Resist | passive_summon_resist dm(20,75) (row 89) | 12%/L of elemental damage given back, min(1), necromancer.ts:185, :835, :1293 | D2 28/47/57/66 · ours 12/60/100/100 | WRONG | Summons become fully immune to elemental and poison hits from L9. D2's resist approaches 75 and never gets there. |
| Paladin | Might | damagepercent ln(40,10) (row 98) | phys +10%/L, paladin.ts:1499-1501 | D2 40/80/130/230 (@4L 70/230/430/830) · ours 10/50/100/200 | TRANSLATED | "Numbers are tuned for a survivors pace" (paladin.ts:30). Linear like ln. |
| Paladin | Holy Fire | fire enms·par5/256, pulse every 50 frames (row 102) | linear(6,4) dmg, radius 110+15(L−1), paladin.ts:141-142, :1509 | ours 6/22/42/82 per s | TRANSLATED | Tuned (paladin.ts:30). Radius grows linearly with no cap (395 at L20). |
| Paladin | Holy Freeze | −dm34(25,60) velocity/attack; cold enms (row 114) | slow fixed 50%, linear(3,3) dmg, paladin.ts:143-144, :1517 | slow D2 33/46/53/58 · ours 50 flat | TRANSLATED | Tuned. The slow doesn't scale. |
| Paladin | Holy Shock | light 1-exms (row 118) | linear(5,5), paladin.ts:145-146, :1525 | ours 5/25/50/100 | TRANSLATED | Tuned. |
| Paladin | Concentration | damagepercent ln(60,15) (row 113) | magic +10%/L, paladin.ts:1533-1535 | D2 60/120/195/345 · ours 10/50/100/200 | TRANSLATED | Tuned, linear. |
| Paladin | Fanaticism | attackrate dm(10,40); damagepercent ln(50,17) (row 122) | castSpeed ×0.95^L, phys +4%/L, paladin.ts:1543-1546 | IAS D2 14/25/30/35 · ours cd −5/−23/−40/−64; dmg D2 50/118/203/373 · ours 4/20/40/80 | WRONG (major) | Already flagged: "D2 caps it at 40%, but here it compounds without limit" (docs/balance/2026-10-16-paladin-minions.md:59). At L20 the recharge is ×0.36, a 2.8× cast rate. |
| Paladin | Conviction | −min(ln(30,5),150) fire/cold/light resist (row 123) | min(150, ln(30,5,d2Level(L))), paladin.ts:187, :1554 | D2 30/50/75/125 · ours (=D2@4L) 45/125/150/150 | MATCHES | Documented (paladin.ts:181-186, HOR-449). D2's 150 cap is honoured. |
| Paladin | Thorns | thorns_percent ln(250,40) (row 103) | share linear(0.6,0.4), paladin.ts:148, :1561-1564 | D2 250/410/610/1010% · ours 60/220/420/820% | TRANSLATED | Tuned. Linear like ln. |
| Paladin | Blessed Aim | item_tohit_percent ln(75,15) (row 108) | crit +6%/L, paladin.ts:213, :1572-1575 | AR→crit (75% = 6%): D2 6/11/17/29 (@4L 10/29/53/101) · ours 6/30/60/120 | TRANSLATED | "D2's attack rating, here a surer blow" (paladin.ts:1566). ≈ D2@4L through the house AR→crit map. Crit has no cap (README:210 asks for one). |
| Paladin | Vigor | velocitypercent dm56(7,50) (row 115) | dm(7,50,d2Level(L)), paladin.ts:210, :1582-1585 | D2 13/28/36/43 · ours (=D2@4L) +25/+43/+47/+50 | MATCHES | Documented (paladin.ts:150-153, :209). **Stacking**: `speed *= (100+v)/(100+v₀)` multiplies with FRW and gear, where D2 adds it to the pool. |
| Paladin | Defiance | skill_armor_percent ln(70,10) (row 104) | damageTaken ×0.94^L, paladin.ts:1592-1595 | def% D2 70/110/160/260 (≈2/3/4/6.5% DR at 40%/1%) · ours −6/−27/−46/−71% | WRONG (major) | Same as Iron Skin. The house's own ED map (paladin.ts:165-170, used for Holy Shield) would give a few %. EHP ×3.4 at L20. |
| Paladin | Prayer | hitpoints edns (2, +1/+1/+2/+2/+3) every 50 frames (row 99) | prayerHeal(d2Level(L))·LIFE_SCALE/2 s, paladin.ts:197-208, :1602-1605 | D2 2/6/11/25 per 2 s · ours (=D2@4L ×LIFE_SCALE) 5/25/77/197 life/s | MATCHES | Documented (paladin.ts:192-196). D2's edns grows by brackets, so it isn't diminishing in D2 either. |
| Paladin | Resist Fire / Cold / Lightning | res dm34(35,150); max res = blvl (aura) + blvl/2 (passive) (rows 100, 105, 110) | dm(35,150,d2Level(L)); maxRes = d2Level(L), paladin.ts:179-180, :612-625 | res D2 52/92/113/131 · ours (=D2@4L) 85/131/144/152; maxRes ours +4/+20/+40/+80 | MATCHES (minor caveat) | Additive into Player.resist with gear, under D2's cap (combat.ts:323-328, HARD_MAX 95) ✓. Caveat: D2's max-resist uses **blvl** (hard points only), so +skills shouldn't raise it. Ours uses the effective level. |
| Paladin | Salvation | res dm34(50,120) ×3 (row 125) | dm(50,120,d2Level(L)), paladin.ts:191, :1633 | D2 60/85/97/108 · ours 80/108/116/121 | MATCHES | Documented (paladin.ts:188-191). Additive with gear resists. |
| Paladin | Cleansing | poison length −dm34(30,90)%, + Prayer heal (row 109) | poison/chill wear off 30%/L faster, paladin.ts:215, :594 | D2 −39/−60/−70/−80% length · ours ×1.3/×2.5/×4/×7 rate (−23/−60/−75/−86%) | TRANSLATED | Tuned. Close to D2 at L5. |
| Paladin | Meditation | manarecoverybonus ln(300,25) (row 120) | castSpeed ×0.93^L, paladin.ts:218, :1647-1650 | D2 mana regen · ours cd −7/−30/−52/−77% | WRONG (major) | The mana→recharge stand-in is plain ("plain stats", paladin.ts:12), but it **compounds**: a 4.3× cast rate at L20 and 2.1× at L10, on top of Fanaticism, gear FCR and the FCR card. |
| Paladin | Redemption | chance dm(10,100); heals ln(25,5) (row 124) | 20%/L chance, 3 life, paladin.ts:221-222, :658 | D2 23/55/71/85% · ours 20/100/100/100% | TRANSLATED | Tuned. The chance saturates at L5, but the effect is tiny (3 life). |
| Paladin | Sanctuary | magic edmn 8-16 +4..7/L (row 119) | 5+3L dmg every 0.5 s, radius 65+5L, paladin.ts:73-74, :1665 | ours 8/20/35/65 | TRANSLATED | Tuned, linear. |
| Sorceress | Energy Shield | Active: absorbs min(edmn,95)% of damage into mana (20, +5/+2/+1…) (row 58) | damageTaken ×0.92^L, sorceress.ts:1093-1095 | D2 absorb 20/40/59/75% · ours −8/−34/−57/−81% | MATCHES (approx.) | Compounding, but within a few points of D2's absorb % from L5 on (above it from L13). No mana cost. Multiplies with gear DR. |
| Sorceress | Fire Mastery | passive_fire_mastery ln(30,7) (row 61) | fire +10%/L, sorceress.ts:1102-1104 | D2 30/58/93/163 · ours 10/50/100/200 | TRANSLATED | Linear like ln; README:210 uses it as the example. A little above D2 from L8. |
| Sorceress | Lightning Mastery | passive_ltng_mastery ln(50,12) (row 63) | lightning +10%/L, sorceress.ts:1120-1122 | D2 50/98/158/278 · ours 10/50/100/200 | TRANSLATED | Linear, tuned below D2. |
| Sorceress | Cold Mastery | passive_cold_pierce ln(20,5): −enemy cold resist (row 65) | cold +10%/L damage, sorceress.ts:1111-1113 | D2 −20/−40/−65/−115 res · ours +10/50/100/200% dmg | WRONG (minor) | D2's is resist pierce, and Player.lowerResist / HOR-449 can already model it (necromancer.ts:807). Ours does nothing to cold immunes, where D2 breaks them by a fifth. |
| Sorceress | Warmth | manarecoverybonus ln(30,12) (row 37) | castSpeed ×0.94^L, sorceress.ts:305, :1130-1132 | D2 mana regen · ours cd −6/−27/−46/−71% | WRONG (major) | "D2's Warmth is mana regeneration: here… recharge" (sorceress.ts:1124), but it compounds. +3 all +3 Fire gives L11, recharge ×0.51. Tests/passiveGear.test.ts:178 pins that +Fire reaches it. |
| Sorceress | Enchant | Active: fire to weapon damage (row 52) | fire skills +8%/L (Hydra +16%/L), sorceress.ts:306, :333, :1140 | ours 8/40/80/160 | TRANSLATED | Documented (sorceress.ts:27-28). Linear. |


## 5. Item properties (itemStats.ts EFFECTS, the affixes, and the grey ones)

How a stat reaches play: `EFFECTS` (itemStats.ts:244) → `Mod`s → `handTotals` (items.ts:3358-3394) → `levelledTotals` (items.ts:3409-3428) → `applyGear` (items.ts:3512-3543) → `applyUniqueStats` (items.ts:3617-3646) → `applyGearProperties` (items.ts:3659-3697). From there they are read as Player fields and `strikeStats` fields in combat.ts, strikes.ts, attack.ts, gearSkills.ts, skills.ts and playerAfflictions.ts.

Scales the verdicts allow: monster life is `LIFE_PER_HP` = 4× D2's (bestiary.ts) and hero life is `LIFE_SCALE` = 2× D2's (life.ts:19).

### 5.1 Damage

| D2 stat (itemstatcost) | D2 effect (source) | Ours: what it does (file:line) | Verdict | Impact / reason |
|---|---|---|---|---|
| item_maxdamage_percent + item_mindamage_percent ("+N% Enhanced Damage") | +N% to the weapon's min and max physical damage. Off a weapon, it adds to all physical damage (`dwEnDmgPct`; SUnitDmg `SUNITDMG_ApplyDamageBonuses` ~line 312) | `enhancedDamage` (itemStats.ts:319). Nothing on a caster's weapon (itemStats.ts:319, items.ts:3033-3035). ×0.4 into `attackDamage` (items.ts:3375, `ENHANCED_ATTACK_DAMAGE` items.ts:3477), which goes to `p.weaponDamage` (items.ts:3524). That is read by `attackPower` (combat.ts:110-112), so it raises weapon skills only. item_mindamage_percent has no EFFECTS key: it is folded into the same line, and so isn't greyed (itemStats.ts:588-590) | TRANSLATED | HOR-164/HOR-227: "Enhanced Damage is 0.4× Attack Damage, as the affixes' Damage is tuned" (items.ts:3472-3476; docs/items/2026-10-15-weapon-affixes.md:63). |
| mindamage / maxdamage ("+N to Min/Max Damage") | Adds to the weapon's physical min/max (AS) | `minDamage`/`maxDamage` (itemStats.ts:228-237, 321). Half of each goes to `flatDamage` (items.ts:3376), then into `attackDamage` through `6·√avg` on the worn weapon's average (items.ts:3387, 393-395, 3397-3399) | TRANSLATED | HOR-227: flat damage is "its average on the weapon's own, through the same square root" (items.ts:3384-3386). Only that hand's blows get it (HAND_STATS items.ts:3489). |
| firemindam/firemaxdam, lightmindam/lightmaxdam, coldmindam/coldmaxdam | Added elemental damage on every attack, resisted as its element. Fire/lightning/cold mastery raise it (SUnitDmg ~350-420) | As mindamage: the average goes to flat damage, which becomes `attackDamage` (items.ts:3376, 3387). The element is lost: it is resisted as the skill's element, and an element-immune monster still takes it | TRANSLATED | Documented: "flat damage of any element ... adds its average to the weapon's" (items.ts:2028-2029). coldlength is dropped: "a cold row's length does nothing here" (items.ts:1443). |
| magicmindam / magicmaxdam | Added magic damage (SUnitDmg ~465-480) | `flatDamage` += value/2 each (itemStats.ts:238, 322), then into `attackDamage` | TRANSLATED | itemStats.ts:224-226. |
| poisonmindam / poisonmaxdam (+ poisonlength) | Poison in 256ths a frame over poisonlength frames. Several sources are averaged by poison_count (AS) | Summed the D2 way (`poisonOf` items.ts:2600). The dose's average goes to flat damage (items.ts:3369-3376), so it is no damage over time | TRANSLATED | HOR-235 (itemStats.ts:323-325; items.ts:121-124). |
| item_maxdamage_perlevel | (v·clvl)>>3 to maxdamage (ISC op 4, param 3) | `maxDamagePerLevel` (itemStats.ts:350). At the hero's level, ⌊v·L/8⌋ (items.ts:3578) of it goes as half to flatDamage → attackDamage (items.ts:3416-3421) | TRANSLATED | Same as maxdamage. The eighths match D2 (HOR-365, items.ts:3401-3408). |
| passive_fire/cold_ltng/pois_mastery | +N% to that element's skill damage (SUnitDmg: `nMastery` in `SUNITDMG_RollDamageValueInRange`) | `p.mastery[element]` += N/100 (itemStats.ts:310-313, items.ts:3625). It multiplies every skill of that element (combat.ts:102-104) | MATCHES | Additive with Energy's +1%/pt (items.ts:3534), which is Energy's own translation. |
| passive_fire/cold/ltng/pois_pierce ("-N% to Enemy X Resistance") | Subtracted from the monster's resistance when it is below 100 (SUnitDmg 935-943) | Added to the same mastery as +N% damage (itemStats.ts:314-317) | TRANSLATED | Documented: "as much more damage to a monster that has none" (itemStats.ts:309). It is weaker than D2 against resistant monsters: −20 on a 50%-resist monster is +40% in D2 and +20% here. Immunes match (no effect). combat.ts:161-171 already subtracts `player.lowerResist` the D2 way, so a faithful route exists. |
| item_undeaddamage_percent / item_demondamage_percent | Added to `dwEnDmgPct`, the same pool as Enhanced Damage, on physical damage (SUnitDmg 274-297). D2 also adds +50% vs undead for blunt weapons (SUnitDmg 286-290) | `strikes.undead/demon` (items.ts:3632-3633). It multiplies the physical blow by (1+x) on top of everything (strikes.ts:94) | WRONG (low) | Not additive with Enhanced Damage, and no reason is written down. It overstates: with ED +125% (AD +50% here), +100% vs undead gives ×2.0 here against ×1.44 in D2 (3.25/2.25). The blunt +50% vs undead is absent. |
| item_damage_demon_perlevel | (v·clvl)>>3 to item_demondamage_percent (ISC op 2) | `demonDamagePerLevel` → `demonDamage` at the hero's level (itemStats.ts:353, items.ts:3424, 3723) | WRONG (low) | The eighths are right. It inherits the row above. |
| item_deadlystrike | Rolled only if Critical Strike (or weapon-mastery crit) fails: P = 1−(1−CS)(1−DS). It doubles **physical** damage only (SUnitDmg 324-348) | Added straight into `strikes.crit` with every other crit source (items.ts:3626-3628). strikes.ts:89 makes a single roll on the sum, and a crit doubles the whole blow of any element (strikes.ts:91) | WRONG | Additive, not exclusive. A 50% CS Amazon with 30% DS crits 80% here against 65% in D2, and the sum can reach 100%. DS also doubles fire/cold/lightning blows (e.g. elemental arrows through `fire()`). The comment "Deadly Strike is double damage, as this game's critical strike is" (items.ts:3627) documents the doubling, not the stacking. |
| item_deadlystrike_perlevel | (v·clvl)>>3 to item_deadlystrike (ISC op 2, param 3) | ⌊v·L/8⌋ into crit (items.ts:3628). Kept up on level-up (items.ts:3716) | WRONG | Per-level maths matches. It inherits the stacking issue. |
| tohit ("+N to Attack Rating") | Chance to hit, 2·AR/(AR+Def)·alvl/(alvl+dlvl), 5-95% (AS) | `attackRatingPoints` (itemStats.ts:307) ×0.25 → % AR (items.ts:3381, `AR_PER_POINT` itemStats.ts:202) ×0.06/75 → crit (items.ts:3560, 3628). So +100 AR is +2% crit | TRANSLATED | "Every blow lands here: Attack Rating is critical strike chance instead" (heroStats.ts:62; Blessed Aim's 75% = 6%, itemStats.ts:197-202). **HOR-701:** the character screen lists only the flat points, "Attack Rating +N" (items.ts:3454), with that hint, and never the crit it makes. The crit shows only in skill hovers (d2hud.ts:1883, skillDamage.ts:62), and +100 AR is just +2%. So "does nothing" is a fair reading. |
| item_tohit_percent ("+N% Bonus to Attack Rating") | +N% AR (AS) | `attackRating` (itemStats.ts:308) → crit at 0.06/75 a percent (items.ts:3628) | TRANSLATED | As tohit. It is never listed on the character screen: `gearProperties` reads only `attackRatingPoints` (items.ts:3454). |
| item_undead_tohit / item_demon_tohit | +N AR vs undead / demons (AS) | ×AR_PER_POINT (itemStats.ts:371-372) → `undeadCrit`/`demonCrit` (items.ts:3685-3686). Rolled with crit against that type (strikes.ts:89) | TRANSLATED | itemStats.ts:370. Also not on the screen. |
| item_crushingblow | Current life / 4, / 8 for a boss or superunique, divisor ×2 from a missile. Cut by physical resist (SkillItem 1372-1456) | Chance per physical blow: `e.life / (4 or 8) / (2 if missile)` (strikes.ts:96, 188-190), then through `damageEnemy`'s resist share (combat.ts:191-195) | MATCHES | `isBoss` covers every 'boss' rank (strikes.ts:212). D2 uses /4 on random uniques, if any spawn as 'boss'. CB inflates leech: see lifedrainmindam. |
| item_openwounds | 200-frame bleed of −hpregen. 9·(L−1)+40 to L15, then the 18/27/36/**45** slopes past L60. Halved on champions and uniques (MonTypeFlag 0xC) (SkillItem 1296-1370) | 8 s bleed, LIFE_PER_HP scaled (strikes.ts:222-233). The formula stops at the 36·L−779 branch (strikes.ts:238-243), and it halves on 'boss' and 'actBoss' (strikes.ts:226) | WRONG (low) | MAX_LEVEL is 99 (config.ts:20). Past 60 the bleed is low: at L80, 2101 here against 2281/256 a frame in D2 (−8%). It halves act bosses, which D2 does not, and doesn't halve champions, which D2 does. |
| item_pierce | % chance a missile flies on after a hit (AS) | `strikes.pierce` (items.ts:3634). Rolled in `fire()`'s hit test (strikes.ts:314-315) | MATCHES | |
| item_ignoretargetac / item_fractionaltargetac | Defense 0 / −N% defense, which raises chance to hit. ITD is for normal monsters and minions only (AS) | Turned into the extra damage the misses would have been, at 75% hit at par (strikes.ts:109-124, applied 94) | TRANSLATED | "Every blow here lands" (strikes.ts:110-114). |
| *(affix/base only)* `damage` (caster weapon's implicit "+N% Damage") | None. D2 orbs, wands and staves add no spell damage | `p.might` ×(1+N/100) on every skill (items.ts:379, 397-399, 3523; combat.ts:102-104) | TRANSLATED | This game's own caster stat (items.ts:397). |
| *(base only)* `attackDamage` (weapon implicit) | The weapon's damage drives its attacks | `6·√avg(D2 damage)` (items.ts:381-395) → `p.weaponDamage` (items.ts:3524) | TRANSLATED | "square-rooted so D2's wide spread ... stays in a survivors range" (items.ts:381-385). |

### 5.2 Speed

| D2 stat | D2 effect (source) | Ours (file:line) | Verdict | Impact / reason |
|---|---|---|---|---|
| item_fastercastrate | EFCR = ⌊120·x/(120+x)⌋. Cast rate 100+EFCR, at most 175 (Units 1510-1527) | `fcr`. Cooldowns ×1/(1+fcr/100), linear and uncapped (itemStats.ts:271, items.ts:3538). Read by skills.ts:50, attack.ts:129, gearSkills.ts:194 | WRONG (medium) | Cooldowns standing for cast speed is documented (itemStats.ts:376-379; docs/design/2026-10-18-mana.md). Dropping D2's diminishing curve and its cap is not. FCR 20: ×0.83 here against D2's EFCR 17 (×0.85). FCR 100: ×0.50 here against EFCR 54 (×0.65). It is unbounded as the mana stats pile into the same `fcr` (items.ts:3377). |
| item_fasterattackrate (IAS) | EIAS = 120·x/(120+x) on attack speed (Units 1366) | `attackSpeed` ×0.5 into fcr (itemStats.ts:273, items.ts:3377, 3490) | TRANSLATED | "attacks here are skills on the same cooldowns as spells" (itemStats.ts:272; weapon-affixes.md:65). It inherits FCR's missing curve. |
| item_fastermovevelocity (FRW) | EFRW = 150·x/(150+x), **added** to skill velocity%: (100+EFRW+vel%)/100 (Units 1237, 1678-1702) | `p.speed` ×(1+frw/100), linear and multiplicative with skill speed (items.ts:3539; read Game.ts:1176) | WRONG (low) | The docs say "Faster Run/Walk: As it is" (armour-affixes.md table), but D2's curve is gone. FRW 30: +30% here against D2's +25%. FRW 60: +60% against +42%. |
| item_fasterblockrate (FBR) | BL anim speed = base·(50+EFBR)/100, EFBR = 120·x/(120+x) (Units 1450-1470). Sorceress breakpoints: 0:9, 7:8, 15:7, 27:6, 48:5 frames | `p.fasterBlock` (items.ts:3664). Block lasts (2f−1)/25 · 100/(100+EFBR) (combat.ts:398-400) | WRONG (medium) | The base sits on the half-speed denominator, so FBR has about half its D2 effect. Sorceress at FBR 48 (EFBR 34): 9·100/134 = 6.7 frames here against D2's 5. The comment claims "D2's diminishing 120·FBR/(120+FBR)" (combat.ts:392). The curve is there, but it is applied to the wrong base. |

### 5.3 Defense

Cross-cutting: every gear Damage Reduction goes into `p.damageTaken` (items.ts:3528, `damageTakenBy` items.ts:3575). That covers armour defense ÷60, Enhanced Defense, damageresist, Damage Reduced by N, and Defense per level. `takeHit` multiplies **every** hit by it, fire/cold/lightning/poison/magic included (combat.ts:291). D2 applies damageresist and normal_damage_reduction to physical only (`DAMAGE_REDUCTION_PHYSICAL`, SUnitDmg 764), and defense only affects being hit by attacks. Its 50% cap is on damageresist alone (SUnitDmg 986-992). No code comment or doc gives a reason for elemental hits taking gear DR. pacing-today.md:213 only observes that "gear halves every hit".

| D2 stat | D2 effect (source) | Ours (file:line) | Verdict | Impact / reason |
|---|---|---|---|---|
| armorclass ("+N Defense") | Lowers monsters' chance to hit (AS). No damage cut | ÷60 → `damageReduction` (itemStats.ts:282) → `p.damageTaken`, capped 50 with the rest (items.ts:2574, 3575, 3528) | TRANSLATED | The bases' DR is "its defense on HOR-220's curve for its slot" (docs/items/2026-10-15-bases.md:182). It also cuts elemental and magic hits (see the note above), where D2's defense does nothing against spells. |
| item_armor_percent ("+N% Enhanced Defense") | ×(1+N/100) on the item's defense (AS) | `enhancedDefense` (itemStats.ts:279) → 15·ln(1+ED/100) DR per item (items.ts:3365, 3503-3506) | TRANSLATED | HOR-258/HOR-312 (armour-affixes.md:102-110). Stale comment: items.ts:2030 still says "Enhanced Defense ÷40". |
| item_armor_perlevel | (v·clvl)>>3 Defense (ISC op 4) | ⌊v·L/8⌋/60 DR (itemStats.ts:351, items.ts:3422, 3721) | TRANSLATED | As armorclass (HOR-365). |
| damageresist ("Damage Reduced by N%") | Physical only. Player cap 50% (SUnitDmg 764, 986-992) | `damageReduction` as is (itemStats.ts:283) → `p.damageTaken` on every hit (items.ts:3528, combat.ts:291). Capped 50 **together with** the armour's defense-DR, ED and DR-points (items.ts:3575) | WRONG (high) | It cuts fire/cold/lightning/poison/magic too: Harlequin Crest, Leviathan and Crown of Ages also shrink every elemental hit by up to 50%. In the other direction, the shared cap means a body armour's implicit DR uses up room D2 reserves for DR%. |
| normal_damage_reduction ("Damage Reduced by N") | Flat N (<<8) off **physical** damage, before resistance (SUnitDmg 800-805, 764, 1004-1006) | `damageReduced` (itemStats.ts:284) ×1/3 → % DR (items.ts:3379, 3493) | WRONG | The conversion to a percent is documented as HOR-164/HOR-313 tuning (items.ts:3491-3492, armour-affixes.md:462). Applying it to elemental hits is not (cross-cutting note). |
| magic_damage_reduction ("Magic Damage Reduced by N") | Flat N off **fire, lightning, cold and magic**, before resistance (`DAMAGE_REDUCTION_MAGICAL`, SUnitDmg 765-768, 807-812, 1004-1006) | `p.magicReduced` (items.ts:3672). Subtracted ×LIFE_SCALE from `element === 'magic'` hits only, **after** resistance and gear DR (combat.ts:291-294) | WRONG | Nagelring, Stormguild, Skin of the Vipermagi and of Warding … of Negation (items.ts:1805) do nothing against fire, cold and lightning, which are most of the elemental damage monsters deal. The comment at combat.ts:284-285 states the magic-only rule but gives no reason. Order: D2 cuts (d−mdr)·(1−r), we cut d·(1−r)−mdr. |
| armorclass_vs_missile | Defense vs missile attacks only (AS) | ÷60 → `p.missileTaken`, its own 50 cap (itemStats.ts:358, items.ts:3673). Applied to non-magic missiles (monsterMissiles.ts:155) | TRANSLATED | Mirrors armorclass (itemStats.ts:357). It stacks with `damageTaken`, so a missile can lose 75%. |
| fireresist / coldresist / lightresist / poisonresist | Capped at 75 + max-resist, never past 95. Floor −100. Difficulty ResistPenalty applied before the cap (SUnitDmg 945-999) | `p.resist` (itemStats.ts:285-288, items.ts:3622) → `resisted` (combat.ts:323-328) with the penalty (combat.ts:292) | MATCHES | |
| maxfireresist / maxcoldresist / maxlightresist / maxpoisonresist | +N to the 75 cap, at most 95 (SUnitDmg 996) | `p.maxResist` (items.ts:3623, combat.ts:325) | MATCHES | |
| item_resist_ltng_perlevel | (v·clvl)>>3 lightresist (ISC op 2) | items.ts:3425, 3724 | MATCHES | |
| item_absorbfire/cold/light_percent | After resist: min(40, %) of the hit becomes life (SUnitDmg 1007-1016) | `absorb.percent` (itemStats.ts:338-340, items.ts:3665-3671). combat.ts:337-343 caps it at 40, after `resisted`. The absorbed part heals (combat.ts:299-300) | MATCHES | |
| item_absorbfire/cold/light (flat) | Then N (<<8) of what's left becomes life (SUnitDmg 1018-1025) | `absorb.flat` ×LIFE_SCALE (combat.ts:341-342) | MATCHES | |
| item_absorb_fire/cold/ltng_perlevel | (v·clvl)>>3 to the flat absorb (ISC op 2) | `absorb.perLevel`, ⌊v·L/8⌋ ×LIFE_SCALE (combat.ts:341) | MATCHES | |
| toblock ("N% Increased Chance of Blocking") | Adds to the shield's ToBlock. Block = (Block·(Dex−15))/(clvl·2), at most 75, a third while moving (AS) | `block` + shield + class BlockFactor (itemStats.ts:335; items.ts:3389-3392, 3663) → `blockChance` (combat.ts:381-388) | MATCHES | |
| item_poisonlengthresist | Cuts poison length by %. Player cap 75 (SUnitDmg 771, 986-999: no max stat → 75) | ×(1−min(N,75)/100) (items.ts:3640, 3562) → playerAfflictions.ts:50 | MATCHES | |
| item_cannotbefrozen | No freeze and no chill (AS) | playerAfflictions.ts:60, 91 | MATCHES | |
| item_attackertakesdamage | N physical to a melee attacker, through its resistances (SkillItem 1009-1027) | `thorns.physical` (items.ts:3636) → ×LIFE_PER_HP on melee strikes (strikes.ts:246-261, enemies.ts:1047) | MATCHES | |
| item_attackertakeslightdamage | N lightning to a melee attacker (SkillItem 1030-1048) | `thorns.lightning` (items.ts:3637), same path | MATCHES | |
| item_thorns_perlevel | (v·clvl)>>3 to attackertakesdamage (ISC op 2) | items.ts:3426, 3725 | MATCHES | |
| *(base only)* `damageReduction` (armour implicit) | D2 armour has defense, not DR | `dr()` (items.ts:378) → `damageTaken` | TRANSLATED | bases.md:182. It gets the elemental caveat above. |

### 5.4 Life and mana

| D2 stat | D2 effect (source) | Ours (file:line) | Verdict | Impact / reason |
|---|---|---|---|---|
| maxhp ("+N to Life") | +N life on D2's scale (ISC ValShift 8) | `p.maxLife` += N, unscaled (itemStats.ts:266, items.ts:3535) | WRONG (medium) | The hero has 2× D2's life (life.ts:11-19) and Vitality is scaled ×2 (life.ts:39). +Life is not, so it is worth half its D2 share. life.ts:8 states "Gear's +Life adds as it is" but gives no reason. It is also inconsistent with absorb, MDR and leech, which all scale. |
| item_hp_perlevel | (v·clvl)>>3 to maxhp (ISC op 2, param 3) | ⌊v·L/8⌋ unscaled (items.ts:3619, 3713) | WRONG (medium) | Same as maxhp: Harlequin Crest's 1.5/level is half its D2 share. |
| vitality | LifePerVitality/4 a point (charstats) | `lifePerVitality` (×LIFE_SCALE) a point (items.ts:3619, life.ts:39) | MATCHES | |
| item_vitality_perlevel | (v·clvl)>>3 vitality (ISC op 2) | items.ts:3415, 3712 | MATCHES | |
| hpregen ("Replenish Life +N") | Life regeneration (AS; the exact rate is not in the fetched sources) | `replenishLife` ×1/3 → `p.regen` life/s (itemStats.ts:270, items.ts:3380, 3537; Game.ts:1186) | TRANSLATED | HOR-164/HOR-313 tuning (items.ts:3491-3494). |
| strength | Physical damage +1%/pt (melee), plus requirements (AS) | `p.mastery.physical` +1%/pt, so physical spells too (items.ts:3531) | TRANSLATED | A fifth of a level-up pick a point (items.ts:49; heroStats.ts:116). |
| dexterity | AR, defense, block, bow damage (AS) | +0.2% crit and +0.6% Attack Damage a point (items.ts:3532-3533). Block uses it (items.ts:3660, combat.ts:384) | TRANSLATED | heroStats.ts:117. |
| energy | Mana (charstats) | +1% to fire/cold/lightning/poison/magic damage a point (items.ts:3534) | TRANSLATED | heroStats.ts:118; mana.md:20. |
| maxmana / item_maxmana_percent / item_mana_perlevel / manarecoverybonus / item_damagetomana | Mana pool, its refill, damage taken → mana (SkillItem 1205-1235) | Faster Cast Rate at 0.25%/pt (`MANA_POOL`): itemStats.ts:381-386, 404-418; items.ts:3377, 3675 | TRANSLATED | Skills have no mana pool. The user decided on 17 Oct to keep this (mana.md:6-20, HOR-541). |
| manadrainmindam / item_manaafterkill | Leech % of physical (SUnitDmg 1210-1220) / N mana a kill (SkillItem 1458-1489) | FCR at 1%/pt (`MANA_INCOME`): itemStats.ts:388-389; items.ts:3377 | TRANSLATED | Same decision (mana.md). |
| lifedrainmindam ("N% Life Stolen") | N% of the **physical damage after resistance** (`dwPhysDamage` capped at hit points), ×Drain/100, ÷LifeStealDivisor (SUnitDmg 1150-1232). Crushing Blow is a separate event and is not leeched | `min(damage, e.life)·N·drain/div·½` (strikes.ts:100, 193-206, 214-216). `damage` already holds the **Crushing Blow** chunk (strikes.ts:96) and is taken **before** resistance (combat.ts:191-195) | WRONG (medium) | (1) CB inflates leech: a 5% leecher's CB on a boss with 40,000 life leeches up to 40000/8·0.05·½ = 125 life in one hit. (2) Leech is taken on full damage against a physical-resistant or immune monster (D2 gives 0 on an immune). The drain, divisor and scale are right (HOR-234). |
| item_healafterkill | +N life (<<8) a kill (SkillItem 1491-1522) | +N life, unscaled (items.ts:3638, combat.ts:463) | WRONG (low) | It does not get LIFE_SCALE, so it is half its D2 share, inconsistent with MDR and absorb (combat.ts:294, 341). No reason is written down. |
| *(affix only)* `regen` | none | Life a second (items.ts:54, 3537) | TRANSLATED | Legacy of the game's own Regeneration affixes, kept for old saves (items.ts:117-119). |

### 5.5 On-hit (what a blow does to the monster)

| D2 stat | D2 effect (source) | Ours (file:line) | Verdict | Impact / reason |
|---|---|---|---|---|
| item_stupidity ("Hit Blinds Target") | Chance 5·(alvl+4v−dlvl+6), ⅓ from a missile. Dim Vision at level (chance−roll)/5+1 (SkillItem 1156-1203) | `takes` = 30+20v at par (strikes.ts:127-130, 160-167) | MATCHES | Normal monsters only, and alvl = dlvl is assumed (documented, strikes.ts:127-129). The missile ⅓ is ignored. |
| item_freeze | Chance 5·(4(v−1)−dlvl+alvl+10). Length 2·(chance−roll)+25 frames (SkillItem 1237-1290) | strikes.ts:151-159, ÷difficulty divisor | MATCHES | |
| item_slow | −N% velocity for 750 frames. Capped 50 on champions, uniques and bosses, 75 on superuniques, 90 on normal (SkillItem 1557-1630) | 30 s (strikes.ts:135, 168). Capped `MAX_SLOW` / `MAX_SLOW_ELITE` (afflictions.ts:142-152) | MATCHES | |
| item_howl | (rand & 127) < v, never on uniques or champions (SkillItem 1140-1154) | v·100/128 (itemStats.ts:364). Normal monsters only (strikes.ts:169) | MATCHES | The flee length (75 frames, strikes.ts:137) was not checked against `ApplyTerrorCurseState`. |
| item_knockback | 64/128, 32 if large, 128 if small (SkillItem 1106-1137) | 1, ½ or ¼ by monster size, never act bosses (strikes.ts:138-141, 170-172) | MATCHES | |
| item_preventheal | Monster can't heal | `e.noHeal` (strikes.ts:101). Shamans skip it (enemies.ts:1350, 1461) | MATCHES | |
| item_restinpeace | Slain monster leaves no corpse (SkillItem 1750+) | combat.ts:448-450 | MATCHES | |

### 5.6 Skills

| D2 stat | D2 effect (source) | Ours (file:line) | Verdict | Impact / reason |
|---|---|---|---|---|
| item_allskills | +N to every skill | `p.allSkills` (items.ts:3514; skills.ts:15-16) | MATCHES | |
| item_elemskill | +N to that element's skills (param 1 fire, 2 lightning, 4 cold) | `elementSkills` (itemStats.ts:247-250, items.ts:3515-3518) | MATCHES | Other params (poison 5, magic 3) give nothing. No unique here rolls them. |
| item_addclassskills | +N to the class's skills, own class only | treeSkills of the hero's class only (itemStats.ts:251, items.ts:3519-3522) | MATCHES | |
| item_addskill_tab | +N to one tab, own class only | itemStats.ts:252-255, items.ts:3522 | MATCHES | |
| item_singleskill | +N to one skill (own class) | `skill:<id>` → `p.skillLevels` (itemStats.ts:257-261, items.ts:3642-3645; skills.ts:15) | MATCHES | Inert where the kit lacks the skill (itemStats.ts:206-211). |
| item_magicarrow / item_explosivearrow | Any bow or crossbow shot carries the skill (AS) | The Amazon's bow shots only (itemStats.ts:373-375, items.ts:3687-3688; classes/amazon.ts:1094-1096) | TRANSLATED | itemStats.ts:373. |

### 5.7 Procs, charges, auras

| D2 stat | D2 effect (source) | Ours (file:line) | Verdict | Impact / reason |
|---|---|---|---|---|
| item_skillonhit / item_skillonattack | % to cast the skill at its level on hit / on attack (SkillItem 1632-1681) | One roll on a **physical** blow that lands (strikes.ts:104-106), at most every 0.35 s (gearSkills.ts:58, 143-154). The level is scaled from D2's 20 to the skill's maxLevel (gearHooks.ts:16-19) | TRANSLATED | gearSkills.ts:1-16 and 54-57: "a hit here can be one of dozens a second". |
| item_skillongethit | % to cast when struck (SkillItem 1683-1714) | `rollProcs('struck')` on each part of a hit (combat.ts:305), same rest | TRANSLATED | Same. |
| item_charged_skill | N charges, recharged by the player | Cast on its cooldown, or 60 s / charges if that is longer, ×castSpeed (gearSkills.ts:190-195) | TRANSLATED | gearSkills.ts:7-9. |
| item_aura | Aura at level N | Only the auras in `GEAR_AURAS` (gearHooks.ts:7-11), at the D2 level's share (gearSkills.ts:84-85). Others are inert | TRANSLATED | gearHooks.ts:7-9. |

### 5.8 Utility

| D2 stat | D2 effect (source) | Ours (file:line) | Verdict | Impact / reason |
|---|---|---|---|---|
| item_lightradius | ±N light radius | lighting.ts:128 (items.ts:3661) | MATCHES | |
| item_magicbonus / item_find_magic_perlevel | MF. Diminishing for rare (600) and unique (250) (AS) | `p.magicFind` (items.ts:3541, 3423) → `rollRarity` effective(250/600) (items.ts:3728-3731) | MATCHES | |
| item_goldbonus | +N% gold | `p.goldGain` (items.ts:3540; pickups.ts:436) | MATCHES | |
| *(affix only)* `pickup` (of Attraction) | D2's "of Attraction" is a charged skill | +N% pickup radius (items.ts:1373, 3542; pickups.ts:394) | TRANSLATED | "this game's pickup radius under D2's name" (items.ts:1366-1367). |

### 5.9 Inert (greyed: no EFFECTS key, itemStats.ts:240-243, 456-464)

Counts are uniques in public/d2/itemstats.json (189) that roll the stat.

| D2 stat | D2 effect (source) | Ours | Verdict | Impact / reason |
|---|---|---|---|---|
| item_fastergethitrate (FHR), 22 uniques | GH anim speed = base·(50+EFHR)/100 (Units 1548-1561) | Greyed. The flinch always plays at 0% FHR (combat.ts:350-362) | TRANSLATED | Documented: "which has no counterpart here" (combat.ts:352-353; items.ts:2041; armour-affixes.md:161). The flinch never holds her and skills fire under it, so FHR would only shorten an animation. A faithful version would be `duration = (ceil(frames·100/(50+EFHR)) − 1)/25` at combat.ts:360. |
| item_nonclassskill ("+N to <other class's skill>"), 4 | Gives any class that skill (ISC descfunc 28) | Greyed, yet `skillLevelReq` already reads it (itemStats.ts:96-106) | FIXED (HOR-754) | Dragonscale's +10 Hydra is lost even for a Sorceress, and Wolfhowl's +3-6 Werewolf/Lycanthropy/Feral Rage even for a Druid (druid.ts has them). No reason is written down. Since HOR-1056 its own class takes at most +3 of the gear's, as D2Skills.cpp SKILLS_GetBonusSkillLevel holds it. |
| item_normaldamage ("Damage +N"), 2 | +N to min and max physical damage (AS) | Greyed | WRONG | The Redeemer (+60-120) and Astreon's Iron Ward (+40-85) lose their flat damage. The same stat as mindamage and maxdamage together would carry it. |
| item_healafterdemonkill, 1 | +N life after killing a demon (SkillItem 1524-1555) | Greyed | FIXED (HOR-754) | Heaven's Light's 15-20. `item_healafterkill` works and `e.type.demon` exists (strikes.ts:89). Not in the documented leftovers (items.ts:2041). |
| item_damagetargetac ("−N to Monster Defense per hit"), 1 | Lowers the target's AC each hit (SUnitDmg 266-271) | Greyed | FIXED (HOR-754) | Woestave's −50. It could feed `targetDefense` (strikes.ts:118-124). |
| item_halffreezeduration, 2 | Freeze/chill length on the hero halved (AS) | Greyed | FIXED (HOR-754) | Undead Crown, Nightwing's Veil. armour-affixes.md:161 says "no counterpart", but the hero's chill exists (playerAfflictions.ts:60) and so does Cannot Be Frozen, so the stated reason is wrong. |
| coldlength, 10 | Chill length of added cold | Greyed (unshown, grouped with cold damage, itemStats.ts:596-597) | TRANSLATED | Added cold is turned into Attack Damage. items.ts:1443. |
| poisonlength, 7 | Poison length | Not greyed: grouped into the poison line (itemStats.ts:600-607). Read through poisonmindam's mod (itemStats.ts:326-329) | TRANSLATED | HOR-235. |
| item_req_percent, 6 | ±% item requirements | Greyed | TRANSLATED | No Str/Dex requirements here, only a level requirement (items.ts:2804). items.ts:2041 "requirements". |
| maxdurability (16), item_replenish_durability (1), item_indesctructible | Durability | Greyed | TRANSLATED | No durability (items.ts:2041). |
| item_numsockets, 4 | Sockets | Greyed | TRANSLATED | armour-affixes.md:161. |
| maxstamina (4), staminarecoverybonus (2), item_staminadrainpct (2) | Stamina | Greyed | TRANSLATED | No stamina (items.ts:2041). |
| item_replenish_quantity (4), item_extra_stack (1) | Throwing quantity | Greyed | TRANSLATED | "quantity" (items.ts:2041). |
| item_skillondeath, 1 | Cast on the wearer's death (Medusa's Gaze) | Greyed | TRANSLATED* | Not in the documented list. Moot if death ends the run. |
| item_extrablood, 1 | Cosmetic blood | Greyed | TRANSLATED* | Cosmetic. Not documented. |
| item_kickdamage, magicresist, item_absorbmagic(_percent), item_levelreq, the *_perlevel/*_bytime rows not in EFFECTS (e.g. item_crushingblow_perlevel), item_pierce_cold/fire/ltng/pois, item_skillonlevelup | Various | Greyed | — | No unique, magic affix or automagic row here rolls them, so they have no effect in practice. Kick exists (kick.ts), so item_kickdamage would have a counterpart if one ever appears. |
| item_strength_perlevel, item_dexterity_perlevel, item_maxdamage_percent_perlevel, item_tohit_undead_perlevel, item_damage_undead_perlevel, item_tohit_demon_perlevel, item_find_gold_perlevel, item_maxhp_percent, item_addexperience, armorclass_vs_hth, item_skillonkill | Since HOR-866's uniques roll them (Hellslayer, Doombringer, Ondal's Wisdom...) | Their counterparts since HOR-1019 (itemStats.ts EFFECTS) | MATCHES | Per level on their op stat1 at the hero's level (items.ts levelledTotals); Enhanced Maximum Damage as the Enhanced Damage it makes of a blow; +% Life a share of her own life (life.ts keepGearLife); experience beside the Experience Shrine's; Defense vs. Melee ÷60 on melee blows; a proc on a kill. |
| item_reanimate, 1 | Tomb Reaver's Reanimate As: Returned | No line, no effect | — | Since HOR-866 a unique rolls it: HOR-1064. |


## 6. Stacking: Charsi's ranks, level-up cards, passives, shrines and gear

D2 sums every source of a stat, then applies breakpoints: IAS/FCR/FHR/FBR use 120·x/(120+x), item FRW uses 150·x/(150+x), MF diminishes for rare/set/unique. Skill and item +% damage add together.

| Stat (Player field) | Sources and how they stack here (file:line) | D2 would | Worked example | Verdict | Impact / reason |
|---|---|---|---|---|---|
| maxLife (flat) | class + levels + Vitality (picks, Charsi `meta.ts:215-218`, gear `items.ts:3619`) + gear Life `items.ts:3535` + Vitality passive `upgrades.ts:20`: **added** | add | — | MATCHES | Gear +Life's scale is wrong (section 1) |
| % max life | BO/BC, Oak Sage: **added**, each of own life (`life.ts:55-87`). Increased Stamina ×1.1^level (`barbarian.ts:966-972`) | add | IS 5: +61% vs +50% if added | TRANSLATED | `life.ts:55-61` documents HOR-479's side-by-side lending |
| regen | gear `items.ts:3537`, passive `upgrades.ts:45`, Charsi `meta.ts:153`, Prayer `paladin.ts:208`: **added** | add | | MATCHES | |
| magicFind | gear `items.ts:3541`, Charsi `meta.ts:130`: **added**; rare/unique diminished 600/250 (`items.ts:3728-3733`) | add, then diminish 600 rare / 500 set / 250 unique | MF 300: unique ×(1+136/100) in both | MATCHES | |
| goldGain | gear `items.ts:3540`, Charsi `meta.ts:119`: **added** | add | | MATCHES | |
| mastery.physical | Strength (pick `upgrades.ts:81`, Charsi, gear `items.ts:3531`) + class masteries: **added** | add (Str bonus + skill ED) | | MATCHES | |
| mastery (spell elements) | Energy (`upgrades.ts:108`, `items.ts:3534`) + elemental masteries: **added** | n/a (Energy is mana) | | TRANSLATED | `upgrades.ts:104` |
| crit | Dexterity (`upgrades.ts:90`, `items.ts:3532`), Deadly Strike, AR (`items.ts:3628`), passives: **added** | add | | MATCHES | |
| **weaponDamage** | gear Attack Damage `items.ts:3524` (on-weapon ED ×0.4 + flat damage) **×** Dexterity `1.03^picks` (`upgrades.ts:91`) and `1.03^(dex/5)` (`items.ts:3533`), Charsi's Dexterity the same | Dex's +% (bows) adds with Str and skill ED; only on-weapon ED multiplies the base | +100 Dexterity: ours ×1.806 (+80.6%), but the screen says "+0.6% Attack Damage" a point, i.e. +60% (`heroStats.ts:117`). +200 Dexterity: +226% vs +120% | **WRONG** | Dexterity compounds without end ("stacking without end", `upgrades.ts:70-72`). That contradicts the screen's per-point hint, and D2 adds |
| might | gear "+% Damage" `items.ts:3523` **×** Combat Shrine ×2 (`shrines.ts:44-45`, `273`) | Combat Shrine's +% damage adds with other ED | Shrine on a hero with +100% mastery: ours 2×2 = 4×; added: 1+1+1 = 3× (if shrine = +100%) | WRONG (low) | `shrines.ts:43` only says "Combat Shrine: damage ×". D2's shrine magnitudes (Combat +200%, Armor +100% Defense, Skill +2) are not in the ref folder; verify against shrines.txt |
| **damageTaken** | gear DR (capped 50, `items.ts:3528`) **×** Charsi's Damage Reduced (1−0.02·rank, `meta.ts:141-143`) **×** Iron Skin 0.93^n (`barbarian.ts:1563`) **×** Natural Resistance 0.96^n (`barbarian.ts:1582`) **×** Shout/BO/BC guard (`barbarian.ts:436-437`) **×** Berserk 1.3 (`barbarian.ts:81`) **×** Energy Shield **×** Armor Shrine 0.6 (`shrines.ts:270`); 15 `damageTaken *=` sites | One capped Damage Reduced % (50) on physical; Iron Skin is Defense, Natural Resistance is resists, BO is life, Shout is Defense | Barbarian, 50% gear DR, Charsi 5 ranks, Iron Skin 5, Nat. Res 5, BO: 0.5×0.9×0.696×0.815×0.7 = **0.179 (82% less damage, on every element)**; with Armor Shrine 0.107 (89%). D2 cap: 50% of physical | **WRONG** | Charsi's ware is documented as "D2's resistances and Damage Reduced in one" (`meta.ts:135`), but nothing documents that the products escape MAX_DAMAGE_REDUCTION. The screen's "Damage Reduced" shows the product (`heroStats.ts:147`) |
| **castSpeed** | gear `1/(1+FCR/100)` (FCR includes IAS×0.5 and the mana stats, `items.ts:3377`, `3538`) **×** FCR passive 0.92^n (`upgrades.ts:29`) **×** Mana-per-level haste (`items.ts:3656`, `3675`) **×** Burst of Speed (`assassin.ts:2029`) **×** Warmth | Sum FCR from all sources, then EFCR = 120·F/(120+F) | Gear FCR 100: ours ×0.50, D2-shaped ×1/(1+54/100) = 0.65. Gear 200: ×0.33 vs ×0.57. Plus passive 5: ×0.33·0.659 = 0.22 | **WRONG** | No diminishing anywhere, and the sources multiply. The cooldown translation itself is documented ("Every skill recharges in N of its time", `heroStats.ts:144`), the missing diminishing is not |
| **speed** | gear `(1+FRW/100)` (`items.ts:3539`) **×** FRW passive 1.1^n (`upgrades.ts:37`) **×** Increased Speed 1.08^n (`barbarian.ts:1592`) **×** Frenzy 1+0.04·stacks (`barbarian.ts:441-443`) **×** Burst of Speed | item FRW summed then 150·F/(150+F); skill velocity added | Boots 40: ours 1.40 vs D2 1.316. Boots 40 + passive 5 (+50 as an item stat): ours 2.25× vs D2 1+56/100 = 1.56× | **WRONG** | Against the repo's own plan: "Item Faster Run/Walk follows D2's diminishing returns ... 150 × FRW / (150 + FRW)" (`docs/design/2026-10-17-pacing-review.md:305-306`, decision 8). `upgrades.ts:120-123` also calls the FRW/FCR passives "D2 item stats", which D2 would add to gear's |
| block, fasterBlock | `items.ts:3663-3664`: **added**; block max 75 (`combat.ts:365`) | add | | MATCHES | FBR's frame formula is wrong (section 5) |
| resist | gear + auras + penalty **added**, capped (`combat.ts:323-328`, `items.ts:3621-3622`) | add | | MATCHES | |
| allSkills / treeSkills | gear `items.ts:3514-3521`, +tree card, Skill Shrine +1 (`shrines.ts:276`): **added** | add | | MATCHES | |
| pickupRadius | Telekinesis 1.4^n × gear `items.ts:3542` | n/a | | TRANSLATED | A game stat with no D2 counterpart |
| Charsi "+N past maximum" (HOR-380) | the extra ranks' worth (0.2/√k each, `meta.ts:242-259`) goes into the same apply as whole ranks (`meta.ts:215-218`, `288-289`) | n/a | 999 extra ranks ≈ 12.4 ranks of worth | MATCHES (internally consistent) | Each ware inherits its stat's stacking rule above: extra Dexterity compounds, extra Damage Reduced multiplies |
| Level-up attribute cards / Charsi attribute ranks | the same `ATTRIBUTE_DEFS.apply` (`upgrades.ts:74-109`, `meta.ts:201-224`) | add | | MATCHES | Except Dexterity's ×1.03 (above) |

---


## 7. The players' reports

- **HOR-701, Attack Rating seems to do nothing: translated, and small.**
  Every blow lands here, so Attack Rating is critical strike chance instead (attack.ts:13-15, heroStats.ts:62): a point
  is 0.25% "Attack Rating" (itemStats.ts:202) and 75% of that is 6% crit, as Blessed Aim's +75% is (items.ts:3560). The
  reporter's +AR was worth about 2% crit a hundred points, which the skills' damage a second counts, rounded; the
  screen's Attack Rating line shows the raw "+N" and never the crit it makes. Nothing in it is a wrong number, so the
  screen is unchanged; showing the crit beside it would be new UI, left for the user.
- **HOR-682, Increased Speed gives far too much: wrong, fixed.** It multiplied
  her speed by 1.08 a level, and gear's +skills (HOR-386) reach it: the first point landed at 1 + the gear's levels (+6
  from gear: +71% at once), each later point 8% more on top. D2's is velocitypercent dm(7, 50): it gives a lot early and
  less later, but never past +50%. Now D2's curve at the 4L scale (+25/+43/+47/+50% at levels 1/5/10/20), and so is
  the Assassin's Burst of Speed (dm(15, 70)). The rest of that report (which skills evolve into which, Iron Skin against
  Natural Resistance) is design, not maths; Natural Resistance's compounding is held with the passives (#1, HOR-745).
- **HOR-693 / HOR-631, Lightsabre's magic against physical immunes: owned by HOR-693**, which keeps a weapon's added
  elements as their own damage types (`weaponElements`, `hitShare`). Not fixed twice here.
- **HOR-520, mana leech seeming to do nothing: translated.** Mana Stolen is 1% Faster Cast Rate a point
  (`MANA_INCOME`, itemStats.ts:405-406), the decision of 17 October; HOR-570's overdrive mana (behind `?mana`) gives it
  D2's job back. The audit adds one thing: that FCR has no diminishing (#2), so a point of it is worth more the more
  there is, the reverse of D2.

## 8. The character screen

What it shows that changes with the fixes made here (heroStats.ts, d2hud.ts). None is new UI: each is a number that was
wrong and is now right.

| Fix | Number on the screen |
| --- | --- |
| Gear +Life, Life per Level on LIFE_SCALE (#5) | **Life** (heroStats.ts:120) and the life globe: a level-30 Barbarian with "of the Colosuss" +60 goes from 886 to 946 |
| Increased Speed, Burst of Speed on D2's curves (#1) | **Faster Run/Walk** (heroStats.ts:146) and the passives' card text ("+25% movement speed" at level 1, "+43%" at 5) |
| Deadly Strike after Critical Strike (#8) | each weapon skill's **crit chance** in its hover (d2hud.ts:1883) and the damage a second (skillDamage.ts:62) |
| -% Enemy Resistance (#10) | the element's damage shown no longer counts it as +% damage (it lowers the monster's resistance, which the screen doesn't model) |
| Damage +N (#14) | the gear's **Minimum/Maximum Damage** lines (items.ts gearProperties) and **Attack Damage** |
| Mana % of the base (#16) | the mana globe's **Mana** (d2hud.ts:390) |
| MDR, FBR, leech, Open Wounds, Crushing Blow | nothing on the screen (item hovers keep D2's words) |

The held fixes would change more: **Faster Cast Rate** ("N% shorter cooldowns", and every skill's damage a second),
**Damage Reduced** (and its hint "Less damage from every hit taken" would say physical), **Attack Damage** (Dexterity),
and every passive's card text. Listed for the combat batch, not done here.

## 9. The fixes and their balance

Each fix is its own commit (HOR-732), its test turned from `test.fails` to a plain test.

| # | Fix | Commit | Test | Moves balance? |
| --- | --- | --- | --- | --- |
| 7 | Faster Block Rate on D2's base of 50 (100 under Holy Shield) | 9fb9644 | combatAudit: FBR | barely (blocks are rare: a run hands out no Dexterity) |
| 6 | Magic Damage Reduced on fire, lightning, cold and magic, before resistance | 01b4c7b | combatAudit: MDR | slightly, for MDR gear (1-6 points, few items) |
| 8 | Deadly Strike after the crit | 78c356f | combatAudit: Critical Strike and Deadly Strike | a little less crit for Deadly Strike gear |
| 9 | Life Stolen after physical resistance, never off Crushing Blow | a8ff9b3 | combatAudit: Life Stolen | less leech in Nightmare and Hell (their monsters resist physical) |
| 10 | -% to Enemy Resistance lowers the resistance | 0ff6952 | combatAudit: passive_*_pierce | a few uniques |
| 11 | Open Wounds past 60, halved on champions and uniques | 9fbb9df | combatAudit: Open Wounds | barely |
| 12 | Crushing Blow: a quarter of a random unique's life | b6dcdf8 | combatAudit: Crushing Blow | barely |
| 14 | Damage +N | 1d9a677 | combatAuditPassives: Damage +N | two uniques |
| 16 | The mana globe's +% of her own mana | bec1565 | combatAuditPassives, mana.test | none (display) |
| 1 | Increased Speed and Burst of Speed on D2's curves (HOR-682) | d240a18 | combatAuditPassives: run speed | yes: Barbarian and Assassin pace |
| 5 | Gear +Life, Life per Level, Life after each Kill at LIFE_SCALE | 462b0a0 | combatAuditPassives: life from gear | yes: geared heroes' life (in band, below) |

**The cloud session's own measures are superseded.** It measured on `a77a367` plus this branch, before main's harness
fix `36d35bd`: until then every monster's sheets index failed in Node (HOR-698), so those runs mis-measured, the veteran
arms' Hell Act I/II dip and the gear-Life fix's apparent overshoot (which had it reverted for a while, fdf9bfd, undone
on merging main) included. They are not kept here. The veteran arms and the re-tune belong to the balance batch on
phase-2 (HOR-745, HOR-747, HOR-748 and phase-2's own, tuned together): docs/balance/2026-10-18-balance-batch.md there.

Measured on 18 Oct by the local session, after main's harness fix (`36d35bd`, HOR-698's comment). The pacing check's
fresh, continued and gearless arms at 2 runs a class (`--arms fresh,continued,gearless --runs 2`, Node): main `105c3f7`
against main plus this branch. At 2 runs a class, a few points either way are noise.

| Measure | main | + HOR-732 | Target |
| --- | --- | --- | --- |
| Fresh: runs that die, with gear | 43% (6 of 14) | 36% (5 of 14) | 10%-30% |
| Gearless: runs that die | 71% (10 of 14) | 71% (10 of 14) | 30%-50% |
| Continued: runs that die past Normal | 0% (0 of 14) | 21% (3 of 14) | 10%-25% |
| Fresh: level at Andariel | 18 | 19 | 18-22 |
| Fresh: power over threat, Acts I-V | 0.71, 0.74, 1.38, 1.78, 3.87 | 0.79, 0.80, 1.66, 2.07, 3.67 | 0.8-2.0 |
| Continued Nightmare: power over threat, Acts I-V | 1.63, 1.10, 1.83, 1.54, 1.72 | 1.31, 1.39, 1.52, 1.34, 1.93 | 1.0-1.6 |
| Continued Hell: power over threat, Acts I-V | 1.60, 0.81, 1.23, 1.19, 1.35 | 1.50, 0.82, 1.46, 1.38, 1.56 | 1.0-1.6 |
| Fresh: kills a minute, Acts I-V | 134, 285, 357, 375, 330 | 170, 290, 480, 436, 362 | 200-800 |

Nothing moves out of its band. The continued arm comes into its 10-25% deaths band for the first time; geared veterans
now take gear's +Life at D2's share and lose a little of Increased Speed's runaway pace. Fresh Normal's deaths sit high
on main and here alike: `a77a367`, before today's merges, measures the same (36%, level 19 at Andariel). That is the
pacing overhaul's harder start against an old baseline (`3b4b4f1`, before it). It's phase-2's to tune (HOR-446), and
HOR-569 re-baselines.

## 10. For the merge

- **What's on main:** every fix in §9's table, gear Life included (merged as 5361346, on main's 99fae6e of this branch),
  and the balance table above (b7b00e0). This branch past that adds the doc's last edits only: no game code differs
  from main.
- **What isn't:** the held fixes, HOR-745 (passives on D2's curves), HOR-746 (FCR), HOR-747 (Damage Reduced physical
  only), HOR-748 (damage bonuses in one pool), all for the balance batch on phase-2; HOR-792 (gear Life, filed while
  the pre-`36d35bd` numbers said it overshot) is on main already and measured in band, so it's the parent's to close or
  re-scope. The filed leftovers: HOR-754 (grey stats with a counterpart), HOR-755 (three small stacking questions).
- **HOR-693** (`claude/hor-693-plausible-bugs`) changes `combat.ts damageEnemy` (`hitShare`), `strikes.ts`'s caller
  `attack.ts`, and `items.ts gearTotals` (magic damage, `weaponElements`). This branch touches `damageEnemy`'s
  neighbours (`resistance`, `takeHit`, `blockHit`) and `strike()`'s leech line. Merge HOR-693 first; the conflicts, if
  any, are in `strike()` (the leech now reads the share the monster takes, which after HOR-693 is `hitShare`) and in
  itemStats.ts's ADDED_DAMAGE (Damage +N, `item_normaldamage`).
- **phase-2** owns item FRW (`frw.ts`) and the monster mods' resistances. This branch's Increased Speed and Burst of
  Speed keep multiplying `p.speed` by their own ratio as Vigor does, beside phase-2's `addFrw`; D2 adds skill velocity to
  the FRW pool, which is the one place the two meet (noted, not done: phase-2 is being re-tuned). No monster-side code
  changes here.
- **HOR-570** (`?mana`) reworks Faster Cast Rate; the FCR curve (#2) is HOR-746, built with HOR-742's overdrive mana.
- Hands off, as asked: the act's end, the portal, the smith and stage.ts.

## Appendix: the auditors' proposed formulas for each WRONG row

Kept for the combat batch (HOR-745 to HOR-748): each names the D2 formula and the line it would change.

### Passives


Use the house convention already in paladin.ts, druid.ts and necromancer.ts: the D2 level is `d2Level(L, 5) = round(4L)` (gearHooks.ts:22), fed into D2's own calc (`d2Diminishing`, druid.ts:129). Make each apply **set** the stat from `to` (the way lowerResist does, necromancer.ts:807, or with an `of(to) − of(from)` delta, paladin.ts:621), not compound it.

1. **One velocity pool** (Increased Speed, Burst, Vigor, Feral Rage's wolf run, FRW card, gear FRW). Add `Player.velocity` (additive %) and derive `speed = BASE × (100 + velocity + 150·frw/(150+frw)) / 100`, as D2 does (Units.cpp:1237-1250, 1680-1702). Then:
   - Increased Speed: `velocity += dm(7,50,d2Level(to,5)) − dm(7,50,d2Level(from,5))`, giving 25/43/47/50.
   - Burst: `dm(15,70,·)`, giving 39/61/67/71.
   - Vigor: its existing dm, added rather than multiplied (paladin.ts:1585).
   - FRW card: count it as item FRW points (10/L) into `frw`.
   - Gear FRW (items.ts:3539) goes into `frw` too.
   - Tests: new `tests/passiveCurves.test.ts` pinning IS at L1/5/10/20 = +25/+43/+47/+50, and that IS 10 + gear FRW 40 ≈ base × 1.96 (not ×4.87). Extend tests/passiveGear.test.ts with "Increased Speed at 5 + 8 levels from gear stays ≤ +50%".
2. **One cast-rate pool** (FCR card, gear FCR, Warmth, Meditation, Fanaticism, Burst IAS). Sum to `fcr%`, then `castSpeed = 120/(120+fcr)` (D2's 120 base, Units.cpp:1232-1235). Warmth and Meditation get a dm (or a cap) instead of `0.94^L` / `0.93^L`. Fanaticism: `dm(10,40,d2Level)`, which honours the 40% cap from paladin-minions.md:59. Tests: Fanaticism at L20 ≤ 40% faster; Warmth at L11 ≥ ×0.7.
3. **Chances on dm, capped**:
   - Critical Strike `dm(5,80,4L)`.
   - Pierce `dm(10,100,4L)` capped < 1.
   - Dodge `dm(10,65)`, Avoid `dm(15,75)`, Evade `dm(10,65)` at 4L. That's 38/56/… instead of 6L. Keep MOST_EVASION.
   - Weapon Block `dm(20,65,4L)`, no roll while moving (SUnitDmg.cpp:2740).
   - Claw/Axe crit `dm(0,25)` / `dm(0,35)` at 4L.
   - Throwing Mastery crit `dm(0,35)` in place of the uncapped pierce.
   - Summon Resist `dm(20,75,4L)/100`.
   - Golem Mastery speed `dm(0,40,4L)`.
   - Combine crits as D2 does, 1−Π(1−c) (SUnitDmg.cpp:322-345), in strikes.ts:89.
   - Tests: crit and pierce chances < 1 at L20 for every kit (loop over `PASSIVES`, the same pattern as tests/passiveGear.test.ts:202).
4. **Resists into Player.resist**:
   - Natural Resistance `+dm(0,80,4L)` to fire/cold/light/poison.
   - Fade `+dm(10,75,4L)` to the same, plus `min(L,…)` physical DR.
   - Both via the paladin `resist()` helper (paladin.ts:612-625).
   - Drop the `damageTaken` multiplier.
   - Cold Mastery: `lowerResist`-style cold pierce `ln(20,5,4L)` instead of +damage.
   - Test: Natural Resistance 5 leaves physical hits unchanged and fire hits × (1−0.67·capped).
5. **Defense-type DR** (Iron Skin, Defiance; Bone Armor, Cyclone Armor, Energy Shield too, to bound EHP):
   - Iron Skin and Defiance get the house ED map, `ln(a,b,4L)/DEFENSE_PER_REDUCED` % (paladin.ts:165-170).
   - Or, keeping the tuned shares, sum the passives' DR additively and cap the total at D2's 50% (SUnitDmg.cpp:989-991) in one `damageReduced` stat.
   - Test: every kit's damageTaken ≥ 0.5 from passives at L20.
6. **Increased Stamina**: additive `own × 0.10 × L` (or ln(30,15)/… if it stays life) instead of `1.1^L` (barbarian.ts:969). Adjust the tests/passiveGear.test.ts:119-150 expectations.
7. **Telekinesis (Sorceress)**: `pickupRadius × (1 + 0.4·min(L,3))`, or radius from `ln`, never `1.4^L`. Test: Sorceress TK 3 + 6 levels ≤ ×2.74 (or a set cap).
8. **Slow Missiles**: D2's flat ×1/3 speed from L1 (`pace = 1/3`), with level growing only radius. Or document the ramp.
9. **Resist auras' max-resist**: compute from the learned level (blvl), not `to` (paladin.ts:180). Test: +3 all doesn't raise maxResist.

### Life and defense


1. **+Life, Life per level and Life after kill on LIFE_SCALE.**
   - `items.ts:3535`: `p.maxLife += sign * t.life * LIFE_SCALE`.
   - `items.ts:3619`: `perLevel(t.lifePerLevel, p.level) * LIFE_SCALE`.
   - `items.ts:3712`: `gained(t.lifePerLevel) * LIFE_SCALE`.
   - `combat.ts:463`: `player.lifeAfterKill * LIFE_SCALE`.
   - Reword `life.ts:8`. Item hover text stays in D2's numbers.
   - Re-run `matrix.ts` and the pacing check: gear life doubles.
2. **% Damage Reduction on physical only.** Split `Player.damageTaken`:
   - gear DR + damageresist + Charsi's Damage Reduced go into a capped `physicalTaken = 1 − min(sum, 50)/100`, applied in `takeHit` only when `physical` (`combat.ts:291`) and to non-magic missiles.
   - Keep `damageTaken` for the game's own translated multipliers (Energy Shield and similar).
   - Take gear DR out of the poison tick at `Game.ts:1189`.
3. **MDR as D2.** In `takeHit` (`combat.ts:291-294`), for fire, cold, lightning and magic subtract `magicReduced × LIFE_SCALE` from `raw` first, then apply `resisted(...)` (`SUnitDmg.cpp:1017-1024`).
4. **Leech after the monster's resistance.** `strikes.ts:100`: `const taken = damage * damageShare(world, e, 'physical') * e.resist * (e.damageTaken ?? 1) * (e.doom ?? 1)`, then `leech(player, Math.min(taken, e.life) * s.lifeLeech * stolen(world, e))`. This is 0 on a physical immune. Or move the leech into `damageEnemy`, after `amount` is final.
5. **FBR on D2's base of 50.** `combat.ts:398-400`: `const efbr = Math.floor(120*fbr/(120+fbr)); const rate = Math.floor(256*(50+efbr)/100); const frames = Math.ceil(256*n/rate) - 1; time = frames / D2_FPS`, with `n = player.blockFrames ?? BL_FRAMES`. Holy Shield's Paladin table should be checked separately.
6. **Dodge/Avoid/Evade/Weapon Block on dm12.**
   - Use `d2Diminishing(min, max, level)` (`druid.ts:129`) with skills.txt's Param1/Param2: Dodge 10/65, Avoid 15/75, Evade 10/65, Weapon Block 20/65 (`amazon.ts:148-153`, `assassin.ts:261`, `assassin.ts:2088`).
   - Weapon Block works only with claws in both hands (and, if verified, through the Dexterity/level block formula).
   - If 5-level cards need D2's level 1-20 range, map card levels to skill levels explicitly and document it.
7. **FCR: sum, then diminish.**
   - Collect gear FCR, the FCR passive (as FCR points) and mana-per-level haste into one FCR total.
   - Apply `EFCR = 120·F/(120+F)` and `castSpeed = 100/(100+EFCR)` in one place (`items.ts:3538`, `upgrades.ts:29`, `items.ts:3675`).
   - Skill hastes (Burst of Speed, Warmth) can stay separate as translations, documented.
8. **FRW: item FRW diminished, skills added.**
   - Sum gear FRW and the FRW passive (it is "a D2 item stat", `upgrades.ts:120-123`) and take `150·F/(150+F)`.
   - Add Increased Speed, Burst of Speed and Frenzy as skill velocity %: `speed = BASE_SPEED × (1 + (EFRW + skill%)/100)` (`items.ts:3539`, `upgrades.ts:37`, `barbarian.ts:1592`, `barbarian.ts:441-443`). This is pacing-review decision 8.
9. **Damage taken: one capped pool.** Charsi's Damage Reduced (`meta.ts:141-143`) adds its 2%/rank into the gear DR sum under the 50 cap. Class "take N% less" passives (Iron Skin, Natural Resistance, Energy Shield, BO guard) should either:
   - become their D2 stats (Iron Skin → DR via the defense curve, Natural Resistance → +resist), or
   - be documented as translations with an overall cap on `damageTaken`.
10. **Dexterity's Attack Damage additive.** Replace `Math.pow(1.03, …)` (`upgrades.ts:91`, `items.ts:3533`) with an additive `p.dexDamage += 0.006 × points` folded into `weaponDamage = (1 + gearAD) × (1 + dexDamage)`. Better, add it into the same additive pool as `mastery.physical` for weapon skills, as D2 adds Dex% to Str%/skill ED.
11. **Mana %, base only.** `mana.ts:117`: `Math.floor(own * (1 + gear.percent / 100)) + gear.mana`.
12. **BO's base life.** `life.ts:80`: lend `share` of the hero's base life (levels and Vitality, without gear +Life) once op 11 is confirmed. That needs a `baseLife` field kept by `gainLevelLife`/`gainVitality`/gear Vitality.
13. **Combat Shrine additive** (low). Add the shrine's % into the might/mastery pool instead of `might *= 2` (`shrines.ts:273`), after confirming shrines.txt values.


### Item properties


1. **Gear Damage Reduction only on physical hits.** Covers damageresist, normal_damage_reduction and the armour/defense DR.
   - Change: items.ts:3528 (and :3721) to `p.physicalTaken *= …` instead of `p.damageTaken`.
   - Change: combat.ts:291 to `raw = amount * player.damageTaken * (physical ? (player.physicalTaken ?? 1) * amplified(world) : 1)`.
   - D2 (SUnitDmg 764): physical damage = (phys − flatDR)·(1 − min(DR%, 50)/100). Keep the translated %-of-defense, but on physical only.
   - Optional, closer to D2: cap only the damageresist part at 50 and keep the armour part separate (items.ts:3575).
   - Big balance shift: pacing-today.md:213 says gear halves every hit, so harness re-tuning is needed.
2. **Magic Damage Reduced on fire, lightning, cold and magic, before resistance.** At combat.ts:291-294:
   ```ts
   const MDR: Element[] = ['fire', 'lightning', 'cold', 'magic'];
   let pre = raw;
   if (element && MDR.includes(element) && player.magicReduced) pre = Math.max(0, pre - player.magicReduced * LIFE_SCALE);
   let dealt = pre * resisted(player, element, penalty);
   ```
   D2: (d − MDR)·(1 − res) (SUnitDmg 765-768, 1004-1011). Update the comment at combat.ts:284-285.
3. **Deadly Strike rolled after Critical Strike, physical only.**
   - Change: add `deadly` to `StrikeStats` (strikes.ts:20-55, 70).
   - Change: put DS into `strikes.deadly`, not `crit`, at items.ts:3628 and :3716. Leave AR in `crit`, as translated.
   - Change: at strikes.ts:89, `const crit = Math.random() < critChance || (world.element === 'physical' && Math.random() < s.deadly)`.
   - Result: P = 1 − (1 − CS)(1 − DS), as SUnitDmg 324-348.
   - Also show it in skillDamage.ts:62 and d2hud.ts:1883.
4. **Faster Block Rate.** combat.ts:399-400:
   ```ts
   const efbr = Math.floor((120 * fbr) / (120 + fbr));
   const time = (Math.ceil(((player.blockFrames ?? BL_FRAMES) * 100) / (50 + efbr)) - 1) / D2_FPS;
   ```
   This reproduces D2's Sorceress breakpoints 9/8/7/6/5 at FBR 0/7/15/27/48 (Units 1450-1470).
5. **Faster Cast Rate curve.** items.ts:3538:
   ```ts
   p.castSpeed *= Math.pow(100 / (100 + Math.min(75, Math.floor((120 * t.fcr) / (120 + t.fcr)))), sign);
   ```
   - This applies Units 1510-1527 to the gear total.
   - Design call: run only real FCR, IAS and leech through the curve, or the mana-derived FCR too (items.ts:3377, 3675; mana.md plan (b)).
6. **Faster Run/Walk curve.** items.ts:3539:
   ```ts
   p.speed *= Math.pow(1 + Math.floor((150 * t.frw) / (150 + t.frw)) / 100, sign);
   ```
   This applies Units 1237 and 1678-1702 to the gear total. D2 adds it to skills' velocity%; ours multiplies.
7. **Life leech: before Crushing Blow and after resistance.** At strikes.ts:94-100:
   - Compute `const dealt = damage * damageShare(world, e, 'physical') * e.resist * (e.damageTaken ?? 1)` **before** adding CB.
   - Leech `min(dealt, e.life)`.
   - D2: leech off dwPhysDamage after resistance; CB is a separate event (SUnitDmg 1150-1232, SkillItem 1372).
8. **+Life, Life per Level, Life after each Kill on LIFE_SCALE.**
   - items.ts:3535: `sign * t.life * LIFE_SCALE`.
   - items.ts:3619 and :3713: `perLevel(t.lifePerLevel, …) * LIFE_SCALE`.
   - items.ts:3638 or combat.ts:463: `lifeAfterKill * LIFE_SCALE`.
   - The alternative is to document why gear life is half-strength (life.ts:8). This is a balance shift: life suffixes double.
9. **+% Damage to Undead/Demons.** Add it to the Enhanced Damage pool at its rate, not on top. At strikes.ts:94, replace `(1 + undead + demon)` with `1 + ENHANCED_ATTACK_DAMAGE · (undead + demon) / player.weaponDamage`, i.e. as +0.4% Attack Damage a percent, as Enhanced Damage is. Optionally add D2's +50% vs undead for blunt weapons (SUnitDmg 286-290).
10. **Open Wounds.**
    - strikes.ts:238-243: add `if (clvl > 60) return 45 * clvl - 1319;`.
    - strikes.ts:226: halve on champions and uniques (`e.rank === 'champion' || e.rank === 'boss'`), not act bosses. This follows SkillItem 1296-1352 (MonTypeFlag 0xC).
11. **item_nonclassskill.** In itemStats.ts after line 261, add `item_nonclassskill: (s) => EFFECTS.item_singleskill(s, …)`: the same mapping to `skill:<id>`, for whichever class's kit has the skill. If other classes should get it as an oskill, route it through gearSkills.ts like a charge.
12. **item_normaldamage.** In itemStats.ts after line 321, add `item_normaldamage: (s) => [m('minDamage', s.value), m('maxDamage', s.value)]`. That adds +N to both, as D2's "Damage +N".
13. **item_healafterdemonkill.** Add an EFFECTS key → new `lifeAfterDemonKill`. At combat.ts:463, add it when `e.type.demon`, ×LIFE_SCALE.
14. **item_damagetargetac.** Map it to `targetDefense` at a fitting rate, e.g. as −% of a par monster's defense, in itemStats.ts near line 367. Or document it as inert.
15. **item_halffreezeduration.** Add an EFFECTS key that halves chill and freeze length on the hero (playerAfflictions.ts:60, beside cannotBeFrozen). Fix armour-affixes.md:161.

Stale docs seen on the way:
- items.ts:2030: "Enhanced Defense ÷40" is now 15·ln (items.ts:3365).
- armour-affixes.md:113: says a unique keeps ÷40. Superseded by HOR-312.
- combat.ts:392: says FBR is D2's, but see fix 4.
