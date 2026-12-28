# D2's armour and jewellery affixes, and Fine to King's as D2's, 2026-10-15 (HOR-258, HOR-232)

HOR-220 made each difficulty's drops a step up the D2 way, but from Nightmare's Act V to Hell's Act I helms, gloves,
belts and rings stayed level: their affixes were all open by Nightmare (this game's own by item level 37, most of
HOR-227's and HOR-230's D2 rows by affix level 45), elite armour adds 0 to 1 point of Damage Reduction over
exceptional, and an elite base lowers the affix level by half its qlvl. D2's own growth for these slots comes from
affix families the game hadn't got. HOR-258 adds them, D2's rows with D2's numbers, as `weaponAffixes()` does for
weapons (HOR-227, HOR-230; [2026-10-15-weapon-affixes.md](2026-10-15-weapon-affixes.md)).

HOR-232, done with it: this game's Fine, Warrior's, Master's and King's rolled its own "+N% Damage" to every skill,
but D2's are magicprefix.txt group 111, Attack Rating with Enhanced Damage. They are D2's now, Sharp to Grandmaster's.

The user delegated the calls ("I trust your decisions"); each is below with its reason. That Normal's armour and
jewellery drops change is intended: D2's Normal armour carries the low tiers, and the high tiers only reach Nightmare
and Hell.

## Sources

D2 1.14d's tables: magicprefix.txt and magicsuffix.txt (Name, version, spawnable, rare, level, maxlevel, frequency,
group, mod1code to mod3code with their param, min and max, itype1-7, etype1-5), Properties.txt (what a mod code sets:
res-all is fireresist with lightresist, coldresist and poisonresist on func 3, the same roll), ItemStatCost.txt
(descpriority, descstrpos), itemtypes.txt (Equiv1-2). Read from a public JSON copy, not kept in the repo. Every row
below is an expansion row (version 1 or 100) with spawnable 1.

## What is added (`armourAffixes()` in `src/game/items.ts`)

Each row keeps its D2 Name, level, maxlevel, frequency, group, rare column (blank: magic only), itype/etype and
mod1min-mod1max. Where a row also takes weapons or orbs (Azure on `weap`, of Strength on clubs and hammers, of Energy on
wands, staves and orbs, Lizard's on rods), those roll it too, as in D2. "Rows" gives Name level (maxlevel) frequency
values; "mo" is a blank rare column.

| Table, group (mod code) | Rows | Item types | Stat |
|---|---|---|---|
| magicprefix 101 (`ac%`) | Sturdy 1 f9 10-20, Sturdy 4 f9 21-30, Strong 9 f8 31-40, Glorious 19 f8 41-50, Blessed 25 f7 51-65, Saintly 31 f7 66-80, Holy 36 f6 81-100, Godly 45 f3 101-200 mo, Godly 50 f1 101-200 | armo | +N% Enhanced Defense |
| magicprefix 115 (`mana`) | Lizard's 1 (2) f4 1-2, Lizard's 3 f4 3-5 | armo,ring,amul,rod,orb -boot,glov | +N to Mana |
| | Snake's 6 f4 5-10, Serpent's 14 f3 11-20 | shld,rod,belt,ring,amul,circ | |
| | Serpent's 37 f2 11-20 | tors,boot,glov,weap,orb -rod | |
| | Drake's 20 f2 21-30, Dragon's 24 f2 31-40, Wyrm's 30 f2 41-60, Great Wyrm's 37 f2 61-90, Bahamut's 45 f2 91-120 mo | rod,ring,amul,orb,circ | |
| | Dragon's 52 f2 31-40 | tors,boot,glov | |
| magicprefix 116 (`res-all`) | Shimmering 6 f5 3-7, Rainbow 18 f5 8-11, Scintillating 28 f5 12-15, Prismatic 39 f4 16-20, Chromatic 50 f4 21-30 mo | shld | All Resistances +N |
| | Shimmering 8 f5, Rainbow 21 f5, Scintillating 34 f5, Prismatic 42 f4, Chromatic 55 f3 mo | amul,circ | |
| | Shimmering 45 f3 3-7, Rainbow 56 f2 8-11, Scintillating 67 f2 12-15 mo | ring | |
| magicprefix 117 (`res-cold`) | Azure 1 (4) f3 5, Azure 5 f2 5-10 (and weap), Lapis 12 f4 11-20, Cobalt 18 f3 21-30 | armo,ring,amul,orb,circ | Cold Resist +N% |
| | Sapphire 25 f3 31-40 | rod,boot,amul,orb,circ | |
| | Lapis 35 f2 11-20, Cobalt 55 f2 21-30 | weap -orb | |
| magicprefix 118 (`res-fire`) | Crimson 1 (4) f3 5, Crimson 5 f4 5-10 (and weap), Russet 12 f4, Garnet 18 f3; Ruby 25 f3 31-40; Russet 35 f1, Garnet 55 f1 on weap -orb | as 117 | Fire Resist +N% |
| magicprefix 119 (`res-ltng`) | Tangerine 1 (4) f3 5, Tangerine 5 f4 (and weap), Ocher 12 f4, Coral 18 f3; Amber 25 f3; Ocher 35 f1, Coral 55 f1 on weap -orb | as 117 | Lightning Resist +N% |
| magicprefix 120 (`res-pois`) | Beryl 1 (4) f3 5, Beryl 5 f4 (and weap), Viridian 12 f4, Jade 18 f3; Emerald 25 f3; Viridian 35 f1, Jade 55 f1 on weap -orb | as 117 | Poison Resist +N% |
| magicsuffix 31 (`str`) | of Strength 1 f4 1-2, of Might 10 f3 3-5, of the Ox 26 f3 6-9, of the Giant 42 f3 10-15, of the Titan 58 f3 16-20, of Atlus 71 f3 21-30 | amul,belt,club,hamm,circ | +N to Strength |
| | of Strength 5, of Might 21, of the Ox 38, of the Giant 55, of the Titan 74 | ring,scep,mace,tors | |
| | of Strength 12, of Might 33, of the Ox 45; of the Giant 59 without the shields | mele,glov,shld -blun | |
| | of Strength 1 (11) f4 1 on glov; 1 (4) f4 1 on ring | | |
| magicsuffix 17 (`dex`) | of Dexterity 1 f4 1-2, of Skill 11 f3 3-5, of Accuracy 27 f3 6-9, of Precision 43 f3 10-15, of Perfection 59 f3 16-20, of Nirvana 72 f3 21-30 mo | amul,miss,circ | +N to Dexterity |
| | of Dexterity 6, of Skill 22, of Accuracy 39, of Precision 56, of Perfection 75 mo | ring,glov | |
| | of Dexterity 13 f3 2-3, of Skill 34 4-5, of Accuracy 46 6-9, of Precision 60 10-15 mo | tors,boot -glov | |
| | of Dexterity 1 (12) f4 1 on boot,glov; 1 (5) f4 1 on ring | | |
| magicsuffix 23 (`enr`) | of Energy 1 f4 1-3, of the Mind 7 f4 4-6, of Brilliance 13 f3 7-10, of Sorcery 21 f3 11-15, of Wizardry 31 f3 16-20, of Enlightenment 41 f3 21-30 mo | amul,orb,circ,wand,staf | +N to Energy |
| | of Energy 7 f4, of the Mind 13, of Brilliance 21, of Sorcery 31, of Wizardry 41 mo | ring | |
| | of Energy 4 f3, of the Mind 10, of Brilliance 16, of Sorcery 26 mo | helm,scep | |
| | of Energy 1 (4) f4 1 | amul,orb,circ,wand,staf,helm,ring | |
| magicsuffix 26 (`hp`) | of the Jackal 1 1-5, of the Fox 7 6-10, of the Wolf 15 11-20, of the Tiger 20 21-30, of the Mammoth 25 31-40, of the Colosuss 30 41-60, of the Squid 40 61-80 mo, of the Whale 50 81-100 mo; all f3 | tors,belt,amul,phlm,circ | +N to Life |
| | Jackal 4, Fox 11, Wolf 27, Tiger 43, Mammoth 59, Colosuss 75 mo | shld,pelt | |
| | Jackal 8, Fox 17, Wolf 34, Tiger 51, Mammoth 68 | club,hamm,mace,ring,helm | |
| magicsuffix 35 (`move1-3`) | of Pacing 12 f3 10, of Haste 22 f4 20, of Speed 37 f4 30 | boot,circ | +N% Faster Run/Walk |
| | of Acceleration 51 f4 40 mo, of Traveling 65 f4 30 mo (its stamdrain does nothing here) | boot | |
| magicprefix 111 (`att`, `dmg%`), HOR-232 | Sharp 5 f9 10-20 / 10-20%, Fine 12 f9 21-40 / 21-30%, Warrior's 19 f8 41-60 / 31-40%, Soldier's 27 f8 61-80 / 41-50%, Knight's 38 f7 81-100 / 51-65%, Lord's 47 f6 101-120 / 66-80%, King's 56 f5 121-150 / 81-100%, Master's 56 f5 151-250 / 101-150%, Grandmaster's 69 f4 251-300 / 151-200% mo | weap -staf,wand,orb | +N to Attack Rating, +N% Enhanced Damage (each rolled on its own) |

"of the Colosuss" is D2's own spelling, as "Corosive" (HOR-230).

**Replaced** (their D2 group now has every row): this game's Fine, Warrior's, Master's and King's (+10-65% Damage),
Strong, Glorious and Blessed (Damage Reduced by 2-8%), its six life tiers of the Jackal to of the Whale (5-90 Life) and
of Pacing, of Haste and of Speed. They went by the item level of a Normal run's minute and took one of their three
strongest tiers then; D2's go by the affix level and their frequency.

## How they roll

As HOR-227's (affix level, maxlevel, rare column, group, frequency; [2026-10-15-weapon-affixes.md](2026-10-15-weapon-affixes.md)):

- **res-all** is one roll set on all four resistances (Properties.txt res-all, func 3: the same value), so it reads
  "All Resistances +N". A rare can have it beside a single element's prefix: they are D2's groups 116 and 117-120.
- **The four resistances and res-all are one family** in the stat-first choice, as the elements' added damage is
  (HOR-227), so five resistance groups don't crowd out everything else.
- **Groups 111 and 101 take the place of the stats they replaced** (`D2Affix.heir`): group 111 is picked as the "+%
  Damage" family was and group 101 as "Damage Reduction" was, and both count as this game's own in HOR-281's share of
  the class's +skills (1 / (1 + this game's own prefix families)). So a weapon's +skills are still a half of its
  prefixes and a circlet's a third, as `tests/classSkillShare.test.ts` holds. Without it, a sword's every prefix would
  be its class's +skills once +% Damage was gone.

## What they do here, and the calls

| D2 property | Does here | Why |
|---|---|---|
| Resistances | The hero's resistance of that element, one point a point | As a unique's (HOR-164). The game already has D2's model: 75% at most, raised by +% to Maximum Resist, Nightmare's -40 and Hell's -100 (combat.ts `resisted`, HOR-178). So D2's numbers mean what they mean in D2. |
| Strength, Dexterity, Energy | The attribute points of the same name, a fifth of a level-up's pick a point (upgrades.ts) | They are this game's own `strength`, `dexterity` and `energy`, which uniques already used. |
| Enhanced Defense | Damage Reduction, each armour's own: 15 × ln(1 + ED / 100) | See below. |
| Life | Life, one a point | As a unique's maxhp. |
| Mana | Faster Cast Rate, a quarter of a percent a point (`MANA_POOL`) | As a unique's mana always did (itemStats.ts). The stat is `mana` now, "+N to Mana": a unique's maxmana and an orb's automagic mana land on it too, doing exactly what they did. |
| Faster Run/Walk | As it is | Unchanged. |
| Attack Rating (group 111) | Crit, as gear's Attack Rating: a quarter of a percent a point (`AR_PER_POINT`), 0.06 / 75 crit a percent | As a unique's `tohit` and HOR-230's Bronze to Weird. |
| Enhanced Damage (group 111) | 0.4× as much Attack Damage | As HOR-227's Jagged to Cruel. Weapon skills only, not spells. |

**1. Enhanced Defense: 15 × ln(1 + ED / 100) Damage Reduction, each armour's own.** D2's Enhanced Defense multiplies
the item's defense. This game's Damage Reduction goes with the log of an armour's defense (HOR-220's slot curves:
helms 0.46 + 1.35 ln, body 0.09 + 1.70 ln and so on), so more defense by a share is a fixed amount more Damage
Reduction, whatever the base: k × ln(1 + ED%). The slot curves' own k (0.25 to 1.70) would make Blessed worth half a
point; this game tuned its Strong to Blessed far above that (2-8 points). k = 15 keeps that tuning: D2's Blessed
(51-65%) is 6.2-7.5, where this game's Blessed (6-8) was. Sturdy's 10-20% is 1.4-2.7, Holy's 81-100% 8.9-10.4, Godly's
101-200% 10.5-16.5. The log keeps Godly from doubling Blessed (a straight line through Blessed would give Godly up to 25
points). The hero's total stays within this game's 50% (`MAX_DAMAGE_REDUCTION`). The hover box shows the D2 line, "+75%
Enhanced Defense"; the character screen counts it in Damage Reduced.

- A unique's Enhanced Defense (item_armor_percent) keeps HOR-164's ÷40 (+40% is 1 point). The two scales differ, as
  they already did (a magic Blessed's 6-8 points beside a unique's 1-2 for the same 51-65%). Bringing uniques onto this
  curve would change every unique armour's worth; filed in Backlog (HOR-312).
- What Strong to Blessed did by item level, D2's rows do by affix level and frequency. The mean Damage Reduction of an
  Enhanced Defense prefix: affix level 21 (Normal Act V, Nightmare Act I) 3.9 against this game's 4.7 by then; 40
  (Nightmare Act V, Hell Act I) 5.5; 50 and up 6.0.

**2. Life: D2's eight tiers in the place of this game's six.** This game's life suffixes carried D2's names on D2's
numbers shifted a name down (its Jackal 5-10 is D2's Fox, its Mammoth 41-60 D2's Colossus, its Whale 61-90 between D2's
Squid and Whale), by the minute and the three strongest tiers. D2's group 26 has three sets of rows by item type, and
its helm, ring and mace row stops at of the Mammoth (31-40) at level 68. Adding of the Colosuss and of the Squid beside
this game's tiers would have put two of the Mammoth and two of the Whale with different numbers on one item type, so
the group is D2's, every row. A unique's Life is D2's maxhp one for one, so D2's numbers are on this game's life scale.

- **Cost:** a life suffix is worth less. A body armour's life suffix averaged 37 life at Normal's Act V and 54 from
  Nightmare on; D2's averages 13 at affix level 21, 30 at 40 and 37 (magic) from 50, as every tier in reach is as likely
  as the next (frequency 3 each). A helm's or ring's is 37 then against D2's 6, 9 and 13 (at 21, 40 and 51). This is
  most of why the ladder's worth falls below (and the gear the harness's hero wears, below).
- It is D2: Normal's helms roll of the Jackal and of the Fox, Hell's armour of the Squid and of the Whale.

**3. Vitality: none.** D2 1.14 has no magic affix of Vitality: no `vit` mod code in magicprefix.txt or magicsuffix.txt
(only jewels' and charms' tables have it). So none is added; the issue's "Vitality likewise" has no D2 row.

**4. This game's own Replenish Life, Faster Cast Rate, gold, Magic Find and pickup suffixes stay.** Of Regeneration to
of Revivification are this game's regen in life a second (a unique's Replenish Life ÷3); D2's group 19 rows top out by
affix level 55 and would not move the Hell-over-Nightmare step. They, of the Apprentice, of the Magus, of Greed, of
Wealth, of Luck, of Fortune, Fortuitous and of Attraction keep their numbers and minutes. Bringing them onto D2's rows is
filed in Backlog (HOR-313).

**5. Faster Run/Walk: group 35 in full.** Of Pacing, of Haste and of Speed are D2's numbers already (10, 20, 30); they
now go by D2's levels (12, 22, 37) beside of Acceleration (40%, 51, magic boots) and of Traveling (30%, 65). So a
Normal boot rolls of Pacing and of Haste, and of Speed comes from Nightmare's affix levels.

**6. HOR-232: Fine to King's.** This game's +% Damage raised every skill, spells too. D2's group 111 raises weapon
skills only (Enhanced Damage through Attack Damage) and crits (Attack Rating). Fine to King's never rolled on a staff, a
wand or an orb, so a caster lost it only on a sword, a mace or a dagger she wore for it. The harness check below looks
at it. A save's item rolled with this game's King's keeps its +N% Damage and does what it did; only new drops roll D2's.

**7. Left out:**

- **magicsuffix groups 1 and 2** (Damage Reduced by N: of Health to of Anima; Magic Damage Reduced by N: of Warding to
  of Negation), **6** (thorns: of Thorns to of Swords), **8** (of Blocking, of Deflecting), **25** (of Light, of
  Radiance, of the Sun), **29** (poison length: of Remedy to of Defiance), magicprefix **112** (Glimmering, Glowing:
  light radius): each has a counterpart here (a unique's damageresist ÷3, magicReduced, thorns, block, lightRadius,
  poisonLength) but not in the issue's list, and only of Negation (41) opens between the affix levels Nightmare's Act
  V and Hell's Act I reach on armour (about 37 and 40). Filed in Backlog with the rest (HOR-313).
- **Per-level rows.** Paleocene (ac/lvl) and Visionary (att%/lvl) were left out: no stat here took defense or Attack
  Rating per level. Since HOR-1023 both roll, with Gritty, Trump and Hawkeye (`defensePerLevel`, `maxDamagePerLevel`,
  and the Attack Ratings a level in halves, `attackRatingPerLevel` and `attackRatingPercentPerLevel`). Mnemonic (mana/lvl), of the Kraken (hp/lvl), of Memory (mana/lvl) and of the Elephant would have
  `lifePerLevel` and `manaPerLevel`; they don't grow with the affix level, so they wait with the rest (HOR-313).
- **Charged and proc skills** (group 44), **stamina, Faster Hit Recovery** (of Balance to of Stability), **durability**,
  **sockets**: no counterpart here. **Half freeze** has one since HOR-754 (the hero's chill and freeze, on uniques); its affix waits with HOR-313's rest.

## Where it shows

- **Hover box.** D2's words and descpriority order: "+N% Enhanced Defense" (74), "+N to Strength" (67), "+N to
  Dexterity" (65), "+N to Energy" (61), "+N to Life" (59), "+N to Mana" (55), "Cold Resist +N%" (40), "Lightning Resist
  +N%" (38), "Fire Resist +N%" (36), "Poison Resist +N%" (34), or "All Resistances +N" when the four are alike; a
  group 111 weapon "+N% Enhanced Damage" then "+N to Attack Rating".
- **Character screen.** Strength, Dexterity and Energy already add the gear's points; Damage Reduced counts Enhanced
  Defense. New: D2's four resistance lines ("Fire Resistance 35%"), the hero's after the difficulty's penalty and
  within the cap, as D2's screen shows them; and among gear's properties "Enhanced Defense" and "Mana" summed (with what
  they do here on hover).

## Saves

`readItem` takes `enhancedDefense` and `mana` as any known stat, and only as whole numbers from 0 to 1,000 (D2's
item_armor_percent and maxmana have no fraction, and an Enhanced Defense below -100% would make its log no number;
`enhancedDefenseReduction` takes nothing from a negative one besides). No other field is new. A save's items rolled with
this game's old Fine to King's, Strong to Blessed, life tiers or of Speed keep their mods and do what they did.

## The ladder, before → after

Re-run as HOR-220's (`LOOT_LADDER=2000 npx vitest run tests/lootLadder.test.ts --silent=false`, seed 220, 2,000 items
a cell, uniques with D2's tables). Before is `4dd5307` (main). Item level, affix level and base qlvl are the same on
both (this changes no base or level); a cell's worth averages the nine item types, circlets in with the helms as
before. The second table is each act's drops by slot (`mixScore`), one seed; after, the helms and circlets apart.

| Act | Source | ilvl | affix lvl | base qlvl | magic worth | rare worth |
|---|---|---|---|---|---|---|
| N I | plain | 5 | 5 | 3 | 15 → 12 | 24 → 21 |
| N I | champion | 7 | 6 | 4 | 16 → 13 | 25 → 23 |
| N I | superUnique | 8 | 7 | 4 | 16 → 13 | 27 → 24 |
| N I | actBoss | 12 | 10 | 7 | - → - | 29 → 26 |
| N I | gamble | 11 | 9 | 7 | 17 → 14 | 30 → 27 |
| N I | charsi | 11 | 9 | 7 | 17 → 14 | 27 → 26 |
| N II | plain | 15 | 12 | 9 | 20 → 18 | 33 → 30 |
| N II | champion | 17 | 13 | 12 | 22 → 19 | 36 → 33 |
| N II | superUnique | 18 | 14 | 13 | 22 → 19 | 36 → 33 |
| N II | actBoss | 22 | 18 | 12 | - → - | 40 → 35 |
| N II | gamble | 13 | 11 | 9 | 19 → 16 | 31 → 28 |
| N II | charsi | 14 | 11 | 8 | 18 → 16 | 30 → 28 |
| N III | plain | 22 | 17 | 16 | 24 → 21 | 41 → 36 |
| N III | champion | 24 | 19 | 17 | 25 → 22 | 41 → 37 |
| N III | superUnique | 25 | 20 | 17 | 25 → 22 | 42 → 38 |
| N III | actBoss | 26 | 21 | 15 | - → - | 41 → 39 |
| N III | gamble | 25 | 20 | 16 | 25 → 23 | 42 → 41 |
| N III | charsi | 25 | 20 | 15 | 25 → 22 | 43 → 39 |
| N IV | plain | 27 | 21 | 19 | 26 → 23 | 43 → 38 |
| N IV | champion | 29 | 21 | 25 | 27 → 24 | 45 → 40 |
| N IV | superUnique | 30 | 21 | 27 | 28 → 24 | 47 → 40 |
| N IV | actBoss | 40 | 31 | 24 | - → - | 51 → 44 |
| N IV | gamble | 28 | 22 | 18 | 27 → 23 | 48 → 39 |
| N IV | charsi | 28 | 22 | 18 | 25 → 23 | 44 → 41 |
| N V | plain | 34 | 23 | 30 | 30 → 24 | 48 → 42 |
| N V | champion | 36 | 25 | 30 | 29 → 25 | 49 → 41 |
| N V | superUnique | 37 | 25 | 31 | 31 → 25 | 50 → 45 |
| N V | actBoss | 60 | 49 | 31 | - → - | 53 → 48 |
| N V | gamble | 42 | 28 | 39 | 31 → 27 | 53 → 48 |
| N V | charsi | 43 | 28 | 39 | 31 → 27 | 51 → 46 |
| NM I | plain | 38 | 24 | 35 | 30 → 26 | 51 → 44 |
| NM I | champion | 40 | 26 | 35 | 32 → 27 | 51 → 43 |
| NM I | superUnique | 41 | 27 | 35 | 32 → 27 | 53 → 45 |
| NM I | actBoss | 49 | 37 | 32 | - → - | 53 → 48 |
| NM I | gamble | 41 | 28 | 39 | 32 → 27 | 53 → 47 |
| NM I | charsi | 42 | 27 | 39 | 32 → 26 | 54 → 45 |
| NM II | plain | 46 | 30 | 39 | 32 → 28 | 55 → 48 |
| NM II | champion | 47 | 32 | 40 | 33 → 28 | 54 → 47 |
| NM II | superUnique | 48 | 33 | 39 | 33 → 29 | 53 → 48 |
| NM II | actBoss | 55 | 40 | 39 | - → - | 55 → 49 |
| NM II | gamble | 48 | 32 | 40 | 33 → 28 | 55 → 49 |
| NM II | charsi | 48 | 33 | 39 | 33 → 29 | 55 → 48 |
| NM III | plain | 51 | 34 | 44 | 33 → 29 | 53 → 48 |
| NM III | champion | 53 | 36 | 45 | 34 → 31 | 55 → 50 |
| NM III | superUnique | 54 | 37 | 44 | 34 → 30 | 54 → 50 |
| NM III | actBoss | 59 | 45 | 40 | - → - | 55 → 52 |
| NM III | gamble | 54 | 38 | 45 | 34 → 30 | 56 → 51 |
| NM III | charsi | 55 | 38 | 45 | 33 → 30 | 55 → 51 |
| NM IV | plain | 57 | 39 | 46 | 35 → 31 | 56 → 50 |
| NM IV | champion | 59 | 41 | 47 | 34 → 32 | 56 → 51 |
| NM IV | superUnique | 60 | 43 | 46 | 33 → 32 | 56 → 51 |
| NM IV | actBoss | 62 | 46 | 44 | - → - | 57 → 52 |
| NM IV | gamble | 57 | 41 | 47 | 33 → 30 | 56 → 52 |
| NM IV | charsi | 58 | 40 | 46 | 34 → 31 | 58 → 53 |
| NM V | plain | 63 | 42 | 52 | 35 → 32 | 55 → 52 |
| NM V | champion | 65 | 44 | 53 | 36 → 32 | 57 → 51 |
| NM V | superUnique | 66 | 45 | 53 | 36 → 31 | 57 → 53 |
| NM V | actBoss | 75 | 59 | 51 | - → - | 57 → 52 |
| NM V | gamble | 65 | 43 | 58 | 35 → 32 | 55 → 52 |
| NM V | charsi | 66 | 42 | 58 | 34 → 30 | 54 → 52 |
| H I | plain | 69 | 45 | 58 | 36 → 32 | 58 → 52 |
| H I | champion | 71 | 48 | 59 | 35 → 34 | 56 → 51 |
| H I | superUnique | 72 | 50 | 58 | 35 → 33 | 58 → 54 |
| H I | actBoss | 75 | 59 | 54 | - → - | 57 → 54 |
| H I | gamble | 71 | 50 | 60 | 35 → 32 | 61 → 53 |
| H I | charsi | 72 | 50 | 61 | 35 → 32 | 55 → 54 |
| H II | plain | 77 | 60 | 65 | 37 → 34 | 57 → 55 |
| H II | champion | 79 | 64 | 66 | 37 → 34 | 58 → 55 |
| H II | superUnique | 80 | 66 | 66 | 37 → 35 | 61 → 56 |
| H II | actBoss | 88 | 81 | 55 | - → - | 59 → 56 |
| H II | gamble | 78 | 64 | 66 | 35 → 34 | 60 → 56 |
| H II | charsi | 79 | 64 | 65 | 35 → 34 | 59 → 58 |
| H III | plain | 81 | 66 | 68 | 37 → 34 | 60 → 56 |
| H III | champion | 83 | 70 | 70 | 37 → 36 | 57 → 57 |
| H III | superUnique | 84 | 73 | 72 | 37 → 35 | 57 → 56 |
| H III | actBoss | 87 | 79 | 60 | - → - | 58 → 56 |
| H III | gamble | 82 | 72 | 74 | 36 → 34 | 56 → 57 |
| H III | charsi | 83 | 71 | 74 | 35 → 35 | 59 → 56 |
| H IV | plain | 84 | 72 | 75 | 37 → 36 | 57 → 57 |
| H IV | champion | 86 | 76 | 76 | 38 → 36 | 60 → 58 |
| H IV | superUnique | 87 | 78 | 74 | 37 → 36 | 58 → 56 |
| H IV | actBoss | 94 | 91 | 65 | - → - | 58 → 57 |
| H IV | gamble | 84 | 75 | 76 | 36 → 36 | 58 → 58 |
| H IV | charsi | 85 | 75 | 75 | 36 → 34 | 57 → 57 |
| H V | plain | 84 | 72 | 73 | 36 → 34 | 60 → 59 |
| H V | champion | 85 | 75 | 75 | 36 → 36 | 59 → 57 |
| H V | superUnique | 86 | 77 | 74 | 37 → 38 | 59 → 56 |
| H V | actBoss | 99 | 99 | 66 | - → - | 59 → 57 |
| H V | gamble | 84 | 75 | 76 | 36 → 35 | 62 → 58 |
| H V | charsi | 85 | 75 | 75 | 36 → 34 | 59 → 57 |

| Slot, rarity | N V | NM I | NM V | H I | H V |
|---|---|---|---|---|---|
| weapon, magic | 97 → 84 | 103 → 91 | 124 → 115 | 126 → 114 | 135 → 132 |
| head (helms after), magic | 27 → 18 | 29 → 19 | 32 → 21 | 30 → 24 | 31 → 25 |
| circlet, magic | (in head) → 27 | (in head) → - | (in head) → 33 | (in head) → - | (in head) → 32 |
| body, magic | 28 → 20 | 30 → 20 | 32 → 26 | 33 → 27 | 34 → 31 |
| shield, magic | 45 → 37 | 45 → 41 | 52 → 47 | 52 → 47 | 50 → 50 |
| gloves, magic | 14 → 13 | 14 → 14 | 14 → 14 | 14 → 14 | 14 → 16 |
| belt, magic | 18 → 14 | 21 → 15 | 21 → 16 | 21 → 18 | 20 → 18 |
| boots, magic | 17 → 14 | 16 → 15 | 17 → 16 | 17 → 17 | 18 → 21 |
| ring, magic | 8 → 9 | 9 → 8 | 10 → 11 | 10 → 11 | 11 → 13 |
| amulet, magic | 18 → 17 | 16 → 18 | 18 → 17 | 18 → 24 | 17 → 23 |
| weapon, rare | 145 → 120 | 154 → 123 | 187 → 146 | 182 → 155 | 195 → 167 |
| head (helms after), rare | 44 → 31 | 42 → 33 | 45 → 36 | 44 → 36 | 52 → 38 |
| circlet, rare | (in head) → 44 | (in head) → - | (in head) → 85 | (in head) → - | (in head) → 64 |
| body, rare | 45 → 33 | 48 → 34 | 50 → 40 | 54 → 44 | 51 → 47 |
| shield, rare | 66 → 54 | 65 → 53 | 70 → 66 | 65 → 65 | 67 → 66 |
| gloves, rare | 27 → 27 | 28 → 27 | 27 → 30 | 27 → 30 | 29 → 33 |
| belt, rare | 36 → 28 | 37 → 30 | 36 → 34 | 36 → 35 | 33 → 35 |
| boots, rare | 27 → 32 | 28 → 32 | 28 → 37 | 28 → 36 | 29 → 39 |
| ring, rare | 18 → 24 | 18 → 22 | 23 → 25 | 21 → 27 | 22 → 28 |
| amulet, rare | 45 → 51 | 52 → 54 | 49 → 54 | 57 → 53 | 55 → 51 |
| weapon, unique | 188 → 184 | 183 → 185 | 253 → 250 | 269 → 258 | 292 → 279 |
| head (helms after), unique | 56 → 54 | 55 → 56 | 119 → 106 | 110 → 106 | 106 → 91 |
| circlet, unique | (in head) → - | (in head) → - | (in head) → - | (in head) → - | (in head) → 132 |
| body, unique | 77 → 72 | 89 → 78 | 84 → 90 | 97 → 86 | 91 → 105 |
| shield, unique | 58 → 58 | 59 → 59 | 95 → 120 | 125 → 122 | 125 → 133 |
| gloves, unique | 37 → 35 | 40 → 40 | 37 → 35 | 33 → 37 | 35 → 34 |
| belt, unique | 24 → 24 | 24 → 24 | 23 → 24 | 25 → 24 | 49 → 48 |
| boots, unique | 39 → 39 | 39 → 39 | 92 → 90 | 86 → 95 | 68 → 56 |
| ring, unique | 50 → 45 | 35 → 32 | 50 → 55 | 61 → 57 | 33 → 33 |
| amulet, unique | 104 → 88 | 94 → 91 | 100 → 108 | 103 → 102 | 104 → 107 |

**The bar** (`tests/lootLadder.test.ts`), each act's mean worth by slot, four seeds (220 to 223) of 4,000 items a cell.
Since HOR-258 the ladder keeps **circlets apart from the other helms**: a circlet is D2's own item type with its own
magic lvl, and drops only where one is among the head kind's two highest bases in reach (`pickBase`). Normal's Act V
and Nightmare's Act V drop some; Nightmare's Act I and Hell's Act I none, so in one row the head slot's worth went with
that window (a rare circlet is worth about twice a rare helm). Before is the head with circlets in.

| Slot, rarity | N V | NM I | NM V | H I |
|---|---|---|---|---|
| weapon, magic | 97.0 → 85.9 | 102.1 → 89.9 | 125.6 → 112.4 | 127.7 → 115.4 |
| helms (before: head), magic | 27.1 → 18.5 | 28.7 → 18.8 | 30.7 → 22.4 | 30.0 → 22.7 |
| circlets (before: in head), magic | in head → 24.7 | in head → - | in head → 33.3 | in head → - |
| body, magic | 29.0 → 20.2 | 30.6 → 20.7 | 32.6 → 24.6 | 34.2 → 26.9 |
| shield, magic | 38.4 → 32.6 | 41.4 → 33.7 | 43.8 → 38.2 | 42.9 → 38.7 |
| gloves, magic | 13.7 → 12.9 | 14.2 → 13.7 | 13.4 → 14.0 | 13.3 → 14.5 |
| belt, magic | 19.1 → 14.2 | 20.6 → 14.2 | 20.4 → 16.1 | 20.5 → 16.7 |
| boots, magic | 16.4 → 14.6 | 16.9 → 14.8 | 17.2 → 16.6 | 16.7 → 17.0 |
| ring, magic | 8.0 → 8.7 | 7.8 → 8.8 | 9.4 → 11.2 | 9.2 → 11.7 |
| amulet, magic | 14.4 → 16.5 | 16.1 → 17.8 | 17.3 → 20.5 | 17.5 → 21.1 |
| **mean, magic** | 29.2 → 24.9 | 30.9 → 25.8 | 34.5 → 30.7 | 34.7 → 31.6 |
| weapon, rare | 148.4 → 118.7 | 155.3 → 122.4 | 179.1 → 148.8 | 183.5 → 151.6 |
| helms (before: head), rare | 43.0 → 31.5 | 42.9 → 32.2 | 46.1 → 35.2 | 44.2 → 35.6 |
| circlets (before: in head), rare | in head → 53.7 | in head → - | in head → 65.3 | in head → - |
| body, rare | 45.1 → 34.3 | 48.1 → 34.4 | 50.0 → 40.7 | 52.3 → 43.1 |
| shield, rare | 56.5 → 47.2 | 60.2 → 49.2 | 62.3 → 52.7 | 57.3 → 55.2 |
| gloves, rare | 27.4 → 27.5 | 28.5 → 28.0 | 27.3 → 29.5 | 27.1 → 29.4 |
| belt, rare | 34.9 → 31.2 | 37.2 → 31.5 | 36.6 → 34.1 | 37.2 → 34.3 |
| boots, rare | 26.6 → 32.1 | 27.2 → 32.3 | 27.6 → 35.6 | 28.2 → 35.7 |
| ring, rare | 18.7 → 22.6 | 19.1 → 22.4 | 21.0 → 26.5 | 21.4 → 26.1 |
| amulet, rare | 47.6 → 46.8 | 51.0 → 48.5 | 51.5 → 52.8 | 49.9 → 52.4 |
| **mean, rare** | 49.8 → 43.5 | 52.2 → 44.5 | 55.7 → 50.7 | 55.7 → 51.5 |

- **Hell's Act I over Nightmare's Act V** (HOR-258's bar): before, helms, shields, gloves, boots, rings and amulets were
  level or down (rare shields 5 points down, rare helms 2). After, every slot is up or level within the sampling (at
  most 0.4 down: rare gloves, rings and amulets), and on the whole up: magic 30.7 → 31.6, rare 50.7 → 51.5. The test
  asserts each slot above Nightmare V less 1, weapons and body armour strictly up, and the slot average 1.5% up.
- **Why only a little.** D2's own tables add little between the affix levels these acts reach: about 37 and 40 on
  armour, where this game's pick of a kind's two highest bases gives elite bases whose qlvl halves Hell's higher item
  level (D2's rule), and 63 and 69 on jewellery. Between those levels D2 opens Prismatic on shields, of the Ox and of
  Accuracy, of Speed, Serpent's on body armour, boots and gloves, of the Squid, and on jewellery Scintillating and of the
  Titan. The big tiers (Godly, of the Whale, Chromatic, of Atlus, of Nirvana, Bahamut's) need affix levels Hell's later
  acts reach. Helms gain least: D2 has no helm row between Holy (36) and Godly (45).
- **Nightmare's Act I over Normal's Act V** still holds slot for slot within the noise (1.5), weapons and body armour
  up, on the whole up 3.6% (magic) and 2.3% (rare). Its whole-ladder bar is 2% now, from 3%: this game's own prefixes
  and life went by the item level, which rises from Normal's Act V to Nightmare's Act I; D2's go by the affix level,
  which Nightmare's exceptional bases halve back to Normal Act V's (about 21 to 24 on both). The rest of that step is
  the bases'.
- **Worth is lower everywhere**, Normal's most: magic N V 29.2 → 24.9 and rare 49.8 → 43.5 (helms only after), Hell I
  34.7 → 31.6 and 55.7 → 51.5. Life (decision 2) and group 111 in the place of +% Damage (decision 6) are most of it;
  rings, amulets, boots and gloves gain (resistances, attributes, mana).

## Harness check (casters, HOR-232's balance note)

The old +% Damage raised spells; D2's Enhanced Damage raises weapon skills only. Fine to King's never rolled on a
staff, a wand or an orb, so a caster had it only from a sword, an axe or a mace she wore for it. The harness's --equip
hero counts +% Damage for a caster (only attack stats are left out for her, `tools/harness/gear.ts`), so she did wear
such weapons.

**Runs.** `node tools/harness/matrix.ts --classes sorceress,necromancer --builds smart --modes kite --difficulties
normal --runs 4 --minutes 60 --workers 1 --equip`, full Normal runs (Act I to Baal), on main (`4dd5307`) and on this
branch side by side, each on its own Vite, on a 4-CPU VM shared with other work. 16 runs, 18 minutes of wall time.
Medians over a class's runs; damage dealt and taken are per minute of the act, Act V's with Baal in it.

| Class, arm | Runs | Victories | Deaths (act) | Act I-V seconds | Damage dealt a minute, Acts I-V | Taken a minute, Acts I-V | Gear worth worn at Act V |
|---|---|---|---|---|---|---|---|
| Sorceress, main | 4 | 2 | I, I | 426 / 411 / 418 / 408 / 411 | 36k / 266k / 539k / 820k / 2.39M | 49 / 16 / 37 / 63 / 33 | 285 |
| Sorceress, branch | 4 | 3 | I | 438 / 409 / 405 / 395 / 378 | 51k / 214k / 501k / 805k / 3.42M | 41 / 17 / 33 / 81 / 54 | 330 |
| Necromancer, main | 4 | 4 | - | 401 / 393 / 397 / 389 / 389 | 43k / 169k / 356k / 537k / 1.84M | 19 / 34 / 40 / 197 / 115 | 379 |
| Necromancer, branch | 4 | 4 | - | 401 / 393 / 397 / 393 / 404 | 52k / 178k / 315k / 469k / 0.88M | 25 / 45 / 35 / 177 / 137 | 278 |

- **The Sorceress is no worse.** Three victories against two (each arm's deaths are Act I's first minutes, as the
  driver's Act I deaths have been), Acts III to V a little quicker, her damage within the runs' spread.
- **The Necromancer wins every run on both arms, but deals less from Act III on** (Act V's median 0.88M a minute
  against 1.84M, Act V 15 s slower, ending at level 57-65 against 67-69). Four runs can't tell why apart from the luck
  of which weapons dropped: on main three of his four runs wore a +skills wand from Act II or IV (Bone Wand, Yew Wands,
  Gravenspine), on the branch one did (Torch of Iro), the others a Double Axe of Regeneration, Blood Crescent or
  Bladebone. HOR-232's own loss shows once: main's second run wore a rare Hand Axe for its +16% Damage through Act V.
- **Noise.** Four runs an arm, and a run's Act V damage a minute moves by 2× from run to run on one arm (1.46M-2.32M
  main, 0.38M-1.20M branch). The verdict is: no sign casters fall behind on Normal's clear; a possible loss of the
  Necromancer's late damage worth a longer run (10 or more an arm, or `--from-act 4` from the same checkpoints) before
  any retune.

## Tests

- **`tests/armourAffixes.test.ts`** (new): levels (of the Squid at 40 and of the Whale at 50 on body armour, helms'
  life to of the Mammoth, Godly at 45 magic and 50 rare, of Acceleration at 51 and of Traveling at 65 on boots),
  maxlevels (Azure's 5 to level 4), frequencies (Sturdy against Godly), item types and etypes (a shield's Strength to of
  the Ox, gloves' to of the Giant; Energy on helms, never on body armour; a resistance's 31-40 on boots, not body
  armour), no Vitality, one affix of a group at most, res-all's one roll and line, the families on an amulet; HOR-232's
  rows, values and levels, no +% Damage from any roll, its hover lines, an old King's save; the hover box's words and
  order; Enhanced Defense's Damage Reduction, each armour's own; Mana as Faster Cast Rate, a unique's too; what they do
  worn; the character screen's sums and resistances after Hell's penalty; saves round-trip, and `enhancedDefense` and
  `mana` only whole and from 0 to 1,000; old items' mods kept.
- **`tests/lootLadder.test.ts`**: the bar above (four seeds; Hell I over Nightmare V for every slot); King's at affix
  level 56 whatever the minute; +3 to a tree still by the minute's item level.
- **`tests/itemBases.test.ts`, `tests/items.test.ts`**: the new rows' item types and ranges; an affix's mods
  (`tests/affixMods.ts`: res-all's four, group 111's two, an element's two) as one affix.
- **`tests/classSkillShare.test.ts`**: the class's +skills share unchanged, with group 111 in the place of +% Damage.
- **`tests/weaponAffixes.test.ts`**: larger samples where D2's new families thin the weapon rows' share.

## Filed in Backlog

- **HOR-311:** circlets drop only where one is among the head kind's two highest bases (none in Nightmare I or Hell
  I), and the same pick's elite bases keep the affix level from stepping up between difficulties.
- **HOR-312:** a unique's Enhanced Defense is ÷40 Damage Reduction, a magic armour's 15 × ln(1 + ED%).
- **HOR-313:** the rest of D2's armour and jewellery groups (Damage Reduced, Magic Damage Reduced, thorns, block, light,
  poison length), and this game's own regen, cast rate, gold and Magic Find suffixes as D2's rows.

## Since: HOR-311, HOR-312, HOR-313 and HOR-329

They are done; the notes above that say "keeps", "left out" or "filed" for them are history.

**HOR-311: circlets a kind of their own, at D2's rarity.** `pickBase` (items.ts) keyed circlets with the plain helms,
so a circlet dropped only where one was among that kind's two highest bases in reach. They are their own kind now
(`CIRCLET_KIND`), picked beside the helms' kind at `CIRCLET_WEIGHT` = 4 / 81: armor.txt's rarity, 1 for each circlet
against 4 for most helms, 4 in all against the helms' 81. Within the kind, the two highest circlets in reach, as any
kind. Measured: about 2 heads in a hundred are circlets in every act (1.7 to 2.5, by class and act), where they were 11
(Normal V), 14 (Nightmare V) or none (Nightmare I, Hell I). D2's own share over armor.txt is about 3. The ladder puts
circlets back in the head row (`tools/loot-ladder.ts` SLOTS): it kept them apart only for that window. Left: the pick's
other half, the elite bases' qlvl halving the affix level so it barely steps between difficulties (HOR-330).

**HOR-312: a unique's Enhanced Defense as a magic armour's.** `item_armor_percent` is the `enhancedDefense` stat now,
so `gearTotals` makes each item's its own Damage Reduction, 15 × ln(1 + ED / 100), whatever its rarity. Ormus' Robes'
75% is 8.4 points where ÷40 made it 1.9; a 150% one 13.7 where it was 3.8. Bringing the magic one down instead would
have undone HOR-258's tuning of Strong to Blessed. The hero's total stays within 50%. A saved unique takes it on load
(its mods follow from its stats). The Paladin's Holy Shield and Defiance keep their ÷40 (`DEFENSE_PER_REDUCED`): they
raise every piece's defense at once, which no one item's curve stands for.

**HOR-313: the rest of the groups, and this game's own as D2's rows** (`moreArmourAffixes()` in items.ts), D2 1.14's
rows read from the tables (expansion rows, spawnable; no jewels or charms):

| Table, group (mod code) | Rows | Stat |
|---|---|---|
| magicprefix 112 (`light`) | Glimmering 1 f1 1, Glowing 6 f1 2 (armo,wand,staf,ring,amul,orb) | Light Radius |
| magicprefix 114 (`mag%`) | Felicitous 5 f4 5-10, Fortuitous 12 f4 11-15 mo (ring,amul,circ); in the place of this game's Fortuitous (heir) | Magic Find |
| magicprefix 115 (`mana/lvl`) | Mnemonic 25 f1 6 (helm), picked with the group's mana | mana a level |
| magicsuffix 1 (`red-dmg`) | of Health 7 1, of Protection 18 2, of Absorption 26 3, of Life 35 4, of Life Everlasting 45 10-25 mo (jewellery, circlets); of Protection 24, of Absorption 32, of Life 41 4-7, of Anima 51 8-15 mo (tors,shld,circ); all f4 | Damage Reduced by N (new `damageReduced`) |
| magicsuffix 2 (`red-mag`) | of Warding 7 1 to of Negation 42 4-6 mo; body armour's and shields' from 24 to 41; all f4 | Magic Damage Reduced |
| magicsuffix 6 (`thorns`) | of Thorns 1 (13) 1, of Thorns 14 1-3, of Spikes 21 4-6, of Razors 34 7-9, of Swords 47 10-20 mo | Attacker Takes Damage |
| magicsuffix 8 (`block`, `block2`) | of Blocking 1 f7 10 / 15, of Deflecting 11 f6 20 / 30 (shld) | Increased Chance of Blocking, Faster Block Rate |
| magicsuffix 9 (`cast1`, `cast3`) | of the Apprentice 5 f6 10, of the Magus 29 f5 20 | Faster Cast Rate |
| magicsuffix 19 (`regen`) | of Regeneration 1 (9) 2 (amul,circ), 10 3-5 (jewellery, belts, sceptres), 40 (shields, gloves), 70 (body armour, weapons, boots); of Regrowth 17 6-10, 55 6-9; of Revivification 38 11-15 mo | Replenish Life (new `replenishLife`) |
| magicsuffix 21 (`gold%`) | of Greed 1 25-40, of Wealth 17 41-80 | Extra Gold |
| magicsuffix 22 (`mag%`) | of Chance 12 5-15, of Fortune 16 16-25 (and 42 mo on rings), of Luck 26 26-35 mo | Magic Find |
| magicsuffix 25 (`light`, `att`/`att%`) | of Light 1 (5) f4 1 / 10 (ring,amul), of Light 6 f1 1 / 15, of Radiance 15 f1 3 / 30, of the Sun 17 f1 5 / 5% | Light Radius with Attack Rating |
| magicsuffix 29 (`res-pois-len`) | of Remedy 7 f3 25, of Amelioration 18 f3 50, of Defiance 25 f2 75 | Poison Length Reduced |
| magicsuffix 41 (`hp/lvl`, `mana/lvl`) | of the Kraken 20 f1 6, of Memory 20 f1 6, of the Elephant 37 f2 4 and 2, all mo; one family | life and mana a level |

- **One rule each, a unique's too.** Damage Reduced by N is a third of a percent of Damage Reduction a point and
  Replenish Life a third of a life a second, HOR-164's tuning of a unique's `normal_damage_reduction` and `hpregen`,
  which now land on the same stats (`damageReduced`, `replenishLife`) a magic affix rolls. The rest are the stats
  uniques already had (HOR-171).
- **Replaced:** this game's of Regeneration, of Regrowth and of Revivification (1-6 life a second by the minute), of
  the Apprentice and of the Magus, of Greed and of Wealth, of Luck, of Fortune and Fortuitous. A save's item rolled
  with them keeps its mods (`regen` is still a stat) and does what it did. Only of Attraction is still this game's own.
- **Hover box.** D2's words and descpriority: "Damage Reduced by 4", "Replenish Life +5", "+15 to Life (Based on
  Character Level)" at the hero's level (descfunc 6), "Magic Damage Reduced by 3", "Attacker Takes Damage of 5",
  "20% Increased Chance of Blocking", "+30% Faster Block Rate", "+3 to Light Radius". The character screen already
  counts them in Damage Reduced and Replenish Life.
- **Ladder weights** (`tools/loot-ladder.ts` WEIGHTS): Magic Damage Reduced 0.5 a point, thorns 0.05, Light Radius 0.2,
  Faster Block Rate and Poison Length Reduced 0.05 a percent, life and mana a level at a level-30 hero (1.9 and 1.1 an
  eighth).

**HOR-329: D2's rows by their frequency alone.** `pickAffix` picked a family first (a stat, the elements' damage as
one, the resistances as one), each as likely as the next, then a row of it by frequency; so with HOR-313's groups a
frequency-1 row weighed as much as life (a body armour at affix level 39: Glimmering or Glowing a quarter of its
prefixes, of Light and of the Kraken a ninth of its suffixes each). D2 picks among every row that fits (level, maxlevel,
item type, rare column) by frequency alone, and so does the game now: Glimmering and Glowing (1 each) beside Sturdy to
Holy (54), the mana rows and the resistances' are about 2 prefixes in a hundred; each element's rows and each resistance's by their own frequency. Families stay
only where this game's own need them:

- **The class's +skills** keep HOR-281's share, 1 / (1 + this game's own prefix stats the base takes), a D2 group in
  the place of one (groups 111, 101, 114) counting as it. Measured, 4,000 magic rolls each against 0.67 / (1 + own):
  an orb, staff or wand 0.67-0.68 (0.67), a sceptre, sword, katar or amulet 0.32-0.34 (0.335), a circlet 0.22-0.23
  (0.223), at item levels 20 and 60.
- **A rare's second prefix (HOR-353).** A rare's first prefix from one of D2's families without an heir (a
  resistance, mana, Attack Rating, an element, Enhanced Damage) now counts against this game's own families, as an own
  prefix in its place would have (`pickAffix`, `used`). Before, it left an own family free, so the second prefix was a
  coin toss for the class. Normal Act IV (item levels 26, 28, 40), the Necromancer playing, 3 seeds, rolls with any
  +skills, main → fix: rare Necromancer heads 84.0% → 100% (135,000 rolls), rare amulets 75.9% → 100% (27,000), rare
  circlets 58.3% → 66.7% (27,000; 1/3 + 2/3 × 1/2 with two own families), rare Long Swords and Sceptres (their classes)
  80% → 100%. Magic heads (33.4%), magic amulets (34.0%), magic wands (67.1%) and rare wands (100%) are the same rolls
  as before: a magic item has one prefix, and a wand no own family. `tests/classSkillShare.test.ts` holds the rares.
- **Of Attraction**, this game's own pickup radius, keeps the share one family had: 1 / the families the old rule
  counts on the roll.
- **Bases with a magic lvl (HOR-1021).** "By frequency alone" is D2's rule for most bases, not all. On a base with a
  weapons.txt or armor.txt magic lvl (the orbs, the staves, the Normal and Exceptional wands, the circlets), D2 weighs
  each row by its level × its frequency (D2MOO ItemsMagic.cpp `ComputeAffixFrequency`), so their higher rows come
  about twice as often: a Swirling Crystal's of the Magus, a Grave Wand's of the Vampire, a Diadem's Saintly. The
  game does too (`rowWeight`), and rolls automagic the same way: by the affix level, not the item level, and without
  automagic.txt's blank-rare rows (Archer's, of the Colossus, Chromatic, of Anthrax) on a rare. The Elite wands have
  no magic lvl in 1.14, so their affix level takes half their qlvl off.

Weapons change too: their elements, Enhanced Damage, leech and the rest by D2's frequencies (`tests/affixFrequency.test.ts`
holds every row's share to D2's on body armour, shields, gloves, boots, axes, bows and swords).

**The ladder** (`LOOT_LADDER=2000`, seed 220, each act's drops by slot): before HOR-311 to HOR-313 (this note's HOR-258
"after", whose head row is helms only) / HOR-311 to HOR-313 with the families / with HOR-329.

| Slot, rarity | N V | NM I | NM V | H I | H V |
|---|---|---|---|---|---|
| weapon, magic | 84 / 85 / 86 | 91 / 89 / 89 | 115 / 112 / 116 | 114 / 113 / 117 | 132 / 127 / 132 |
| head, magic | 18 / 16 / 17 | 19 / 16 / 19 | 21 / 19 / 22 | 24 / 20 / 22 | 25 / 21 / 24 |
| body, magic | 20 / 16 / 18 | 20 / 17 / 19 | 26 / 21 / 22 | 27 / 22 / 25 | 31 / 24 / 26 |
| shield, magic | 37 / 34 / 36 | 41 / 36 / 38 | 47 / 44 / 46 | 47 / 46 / 46 | 50 / 46 / 48 |
| gloves, magic | 13 / 11 / 12 | 14 / 11 / 12 | 14 / 12 / 13 | 14 / 12 / 14 | 16 / 14 / 17 |
| belt, magic | 14 / 9 / 11 | 15 / 9 / 11 | 16 / 10 / 14 | 18 / 11 / 15 | 18 / 14 / 18 |
| boots, magic | 14 / 10 / 12 | 15 / 11 / 13 | 16 / 12 / 16 | 17 / 13 / 17 | 21 / 16 / 21 |
| ring, magic | 9 / 6 / 8 | 8 / 7 / 8 | 11 / 8 / 10 | 11 / 8 / 10 | 13 / 9 / 12 |
| amulet, magic | 17 / 12 / 16 | 18 / 17 / 18 | 17 / 19 / 20 | 24 / 20 / 20 | 23 / 18 / 21 |
| weapon, rare | 120 / 116 / 121 | 123 / 118 / 124 | 146 / 140 / 146 | 155 / 149 / 158 | 167 / 166 / 172 |
| head, rare | 31 / 27 / 33 | 33 / 27 / 31 | 36 / 28 / 35 | 36 / 29 / 36 | 38 / 32 / 39 |
| body, rare | 33 / 24 / 31 | 34 / 24 / 31 | 40 / 28 / 36 | 44 / 31 / 38 | 47 / 35 / 41 |
| shield, rare | 54 / 44 / 50 | 53 / 46 / 53 | 66 / 54 / 60 | 65 / 56 / 59 | 66 / 59 / 64 |
| gloves, rare | 27 / 22 / 25 | 27 / 21 / 26 | 30 / 23 / 30 | 30 / 26 / 32 | 33 / 29 / 35 |
| belt, rare | 28 / 19 / 26 | 30 / 20 / 26 | 34 / 21 / 29 | 35 / 22 / 30 | 35 / 24 / 34 |
| boots, rare | 32 / 23 / 29 | 32 / 23 / 29 | 37 / 26 / 35 | 36 / 26 / 36 | 39 / 30 / 39 |
| ring, rare | 24 / 16 / 20 | 22 / 16 / 20 | 25 / 20 / 26 | 27 / 16 / 24 | 28 / 20 / 28 |
| amulet, rare | 51 / 42 / 47 | 54 / 41 / 51 | 54 / 41 / 52 | 53 / 46 / 51 | 51 / 45 / 48 |
| head, unique | 54 / 56 / 62 | 56 / 61 / 60 | 106 / 109 / 102 | 106 / 128 / 124 | 91 / 116 / 120 |
| body, unique | 72 / 77 / 80 | 78 / 97 / 82 | 90 / 111 / 105 | 86 / 101 / 105 | 105 / 109 / 110 |
| shield, unique | 58 / 72 / 67 | 59 / 67 / 69 | 120 / 124 / 117 | 122 / 119 / 131 | 133 / 130 / 126 |
| boots, unique | 39 / 42 / 43 | 39 / 43 / 43 | 90 / 93 / 94 | 95 / 104 / 95 | 56 / 98 / 60 |

Mean over the nine slots, magic: N V 25.1 / 22.1 / 24.0, NM I 26.8 / 23.7 / 25.2, NM V 31.4 / 28.6 / 31.0, H I 32.9 /
29.4 / 31.8, H V 36.6 / 32.1 / 35.4. Rare: 44.4 / 37.0 / 42.4, 45.3 / 37.3 / 43.4, 52.0 / 42.3 / 49.9, 53.4 / 44.6 /
51.6, 56.0 / 48.9 / 55.6.

- **The worth comes back**: most of HOR-313's loss was the families. What is left, 1 to 6% on the whole and most on
  Normal's and Nightmare's first acts' body armour, belts and rings, is Replenish Life at D2's levels (body armour,
  boots and weapons from 70, shields and gloves from 40), worth 10 a life a second, where this game's rolled on all of
  them from the start. Hell's Act V is level with before.
- **Uniques' armour is worth more** (HOR-312), most where Enhanced Defense is big: Hell's helms, Nightmare's body armour.
- **The bar still holds** (`tests/lootLadder.test.ts`): each slot of Nightmare I over Normal V and of Hell I over
  Nightmare V, now with circlets in the head row in all four acts.

**Tests:** `tests/circlets.test.ts` (HOR-311), `tests/itemStats.test.ts` "HOR-312", `tests/moreArmourAffixes.test.ts`
(HOR-313), `tests/affixFrequency.test.ts` (HOR-329); `tests/affixMods.ts` takes the new two-mod rows as one affix; the item-type and range tables in
`tests/itemBases.test.ts` have the new rows.
