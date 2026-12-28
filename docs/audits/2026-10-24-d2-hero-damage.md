# Audit: how the hero deals damage, against D2 1.14d, 2026-10-24

Audited on main `e6b4846e`, after the skill modifiers (HOR-2581) were merged. The area is the hero's damage:

- weapon damage, and Strength and Dexterity by weapon kind;
- the strike stats (Critical and Deadly Strike, Crushing Blow, Open Wounds, leech, Ignore Target's Defense, damage against undead and demons);
- skill damage, synergies, masteries and summons;
- damage over time;
- curses and auras on monsters;
- speed;
- the character screen against what combat deals.

Monsters, items and loot, and life and progression were audited apart the same day.

D2's behaviour comes from its 1.14d tables, read from the owner's install: skills.txt, missiles.txt, weapons.txt, itemtypes.txt and the rest. Where the tables don't say, it comes from D2's own code in the git-ignored reference/ folder: redivivus first, then D2MOO. Both are described here in words only.

The shared code (`strikes.ts`, `combat.ts`, `afflictions.ts`, `items.ts`, `attack.ts`, `fcr.ts`, `skills.ts`, `skillDamage.ts`) was read for this record. The seven kits were split among four read-only helpers:

- the Sorceress and the Necromancer;
- the Amazon and the Assassin;
- the Barbarian and the Paladin;
- the Druid.

Their top findings were checked again against the tables and the code before they went in here.

**What isn't a finding.** These are intended:

- the departures in `docs/working.md`: stacking curses, every Paladin aura at once, -% resistance breaking immunity at a fifth, the Sorceress's masteries;
- the survivors loop: cooldowns not frames, scaled numbers, evolutions;
- this game's own damage model (HOR-164, HOR-748): Attack Damage as a multiplier, Strength +1% physical a point, Dexterity as critical strike chance, every blow landing, Increased Attack Speed as half its Faster Cast Rate, gear's poison dealt as part of the blow;
- anything a comment ties to a ticket with a reason.

A likely bug is a departure with no reason: a wrong column, an element that differs from EType, a bonus counted twice, a missing factor, a misread percentage.

**How sure.**
- *Tested*: a throwaway vitest probe against the game's own modules, not committed.
- *Table*: checked against the 1.14d table.
- *Read*: read in our code and D2's.

## The likely bugs, worst first

| # | Finding | Who | How much | Sure | Issue |
|---|---|---|---|---|---|
| 1 | Phoenix Strike puts all three of its synergies on every part, the claw blow included | Martial Assassin | blow ×4.34 (D2 ×1), each element about 2× D2's split | Tested | HOR-2840 |
| 2 | `martialPower` counts gear's +% Damage twice | Martial Assassin | +60% gear is +120% on every charge release | Tested | HOR-2841 |
| 3 | Molten Boulder, Volcano and Armageddon are all fire; D2's are half, half and a fifth physical | Fire Druid | nothing on fire immunes where D2 lands 50%/50%/22% | Table | HOR-2842 |
| 4 | Blessed Hammer (and Hammer of Zakarum) never get D2's +50% against undead and demons | Hammerdin | −33% against every undead and demon | Table, read | HOR-2843 |
| 5 | A weaker, longer poison stretches a stronger dose to its own length | Every poison build | 4× in the probe (810 where D2 deals 200) | Tested | HOR-2844 |
| 6 | Crushing Blow is raised by Amplify Damage and Decrepify | Crushing Blow builds beside curses | 2× and 1.5× the share D2 takes | Tested | HOR-2845 |
| 7 | Thorns is multiplied by the Paladin's whole physical power (Might, Concentration, Fanaticism, Strength, gear) | Paladin | about 5.7× its share with the three at 5 | Read | HOR-2846 |
| 8 | Double Throw and Lacerator stack the melee mastery with Throwing Mastery, and multiply it | Throw Barbarian | about 1.6× D2's shape | Calculated | HOR-2847 |
| 9 | Mind Blast is magic (D2: physical), Psychic Hammer all magic (D2: half physical) | Assassin | pass through physical immunes | Table | HOR-2848 |
| 10 | Static Field takes 15-29% (and more with +skills) where D2's is 25% at every level | Sorceress | 39% at +5 skills, 49% at +10 | Table | HOR-2849 |
| 11 | Meteor's burning ground takes Fire Bolt's and Fire Ball's synergy, not D2's Inferno ×3 | Fire Sorceress | about +30% on Meteor in all | Table | HOR-2850 |
| 12 | A Barbarian's two-handed sword beside a shield or a second weapon keeps its two-hand damage | Barbarian | +6-11% on every weapon blow (Colossus Blade: Attack Damage 56 for 40) | Tested | HOR-2851 |
| 13 | Revive reads D2's +200% life as twice the monster's, where it's three times | Necromancer | revived monsters at two thirds of their intended life | Read | HOR-2852 |
| 14 | Tornado rolls Crushing Blow, Open Wounds, leech and on-hit procs; D2's tornado missile skips them | Wind Druid | a share of a boss's life a tornado with Crushing Blow gear | Read | — |
| 15 | Spirit of Barbs' returned damage goes through `strike()`: it crits, crushes, leeches and procs | Druid | inconsistent with Thorns and gear's thorns | Read | — |
| 16 | Immolation Arrow puts both its synergies on both parts | Fire Amazon | blast +17%, ground +32% | Tested | — |
| 17 | Ignore Target's Defense skips champions; D2 skips only uniques, super uniques and bosses | ITD gear | −21% against champions | Read | — |
| 18 | A critical strike doubles a weapon blow's added elements too; D2's double the physical part | Elemental weapons, the holy auras' added damage | up to +15% at a 30% crit on a half-elemental blow | Read | — |
| 19 | Smaller ones (below) | | | | — |

Findings 1-13 are filed in Linear as bugs, each with its evidence. The rest are listed for the owner. Findings 14 and 15 are read-only; 16 is small. Findings 17 and 18 touch this game's own crit model.

## Findings

### 1. Phoenix Strike's synergies raise every part of it

- **D2.** missiles.txt gives each of Phoenix Strike's missiles its own synergy. The meteor (royalstrikemeteor) takes Fists of Fire at 10% a point. The chain lightning (royalstrikechainlightning) takes Claws of Thunder at 13%. The chaos ice (royalstrikechaosice) takes Blades of Ice at 10%. The claw blow is Royal Strike's weapon damage (skills.txt SrcDam 128) and takes none.
- **Ours.** `classes/assassin.ts:2752-2756` lists all three on the skill, as D2's points (`d2Synergies`). `skills.ts` adds them into one `world.synergy`. That multiplies the claw blow (`phoenixHit`, through `attackPower`) and all three elements alike (`assassin.ts:2775`).
- **Why a bug.** HOR-1173 made the sources count as D2's points and said nothing about where each one goes. The engine has per-part synergies (`Synergy.part`, HOR-1041), and Vengeance and Fist of the Heavens use them.
- **Sure.** Tested. `synergiesOf('royalStrike')` gives Fists of Fire 13 a level, Claws of Thunder 130 and Blades of Ice 100. With Fists of Fire at 8 and both evolutions held, that's +334%.
- **Impact.** Every martial Assassin who reaches Phoenix Strike, the line's top. The blow is ×4.34 where D2's is ×1. Each element is ×4.34 where its own source alone gives about ×2.0-2.3 at this game's synergy scale. Fixing it cuts the line hard; HOR-1172 and HOR-1173's tuning may lean on it.

### 2. Charge-up releases count gear's +% Damage twice

- **D2.** A charge's element is added to the claw blow as a weapon's +fire is. HOR-1172 made it "the element's power, plus her claws' physical pool past its base".
- **Ours.** `classes/assassin.ts:440` `martialPower` is `power(w, element) + (physicalPool(player) - 1) * synergy`. `power()` already multiplies by `Player.might`, gear's +% Damage (`combat.ts:172`). `physicalPool` adds `might - 1` again (`combat.ts:192`).
- **Sure.** Tested. On a plain Assassin, martialPower(fire) is 1.00 at might 1, 2.20 at might 1.6 and 3.00 at 2. `power` and `attackPower` give 1.60 and 2.00 at the same might.
- **Impact.** Every release and Phoenix Strike's elements:
  - Fists of Fire's burst;
  - Claws of Thunder's nova and bolts;
  - Blades of Ice's shatter;
  - Phoenix Strike's meteor, lightning and ice (`assassin.ts:2398`, `:2403`, `:2770`, `:2775`, `:2807`, `:2812`, `:2841`, `:2849`).

  Each +X% of gear adds X% again on top. The screen shows the same inflated number, so it and combat still agree.

### 3. The Druid's fire spells have no physical part

- **D2.** skills.txt gives Molten Boulder, Volcano and Armageddon physical damage (MinDam/MaxDam) beside their fire (EMin/EMax):
  - Molten Boulder: 6-12 physical and 6-12 fire at level 1, half physical.
  - Volcano: 8-10 and 8-10, half physical.
  - Armageddon: 4-16 physical against 25-75 fire, about a fifth physical.

  DmgSymPerCalc raises the physical part, EDmgSymPerCalc the fire.
- **Ours.**
  - `classes/druid.ts:2181-2184` prices all three by `power(w, 'fire')`.
  - `druid.ts:2422-2424` deals Volcano and Armageddon under `dealAs('fire')`.
  - Nothing calls `splitHit` for them, as Corpse Explosion now does (`necromancer.ts:407`, HOR-1034, the same bug).
- **Sure.** Table, and the code read.
- **Impact.** A fire Druid in Hell or a Terror tier does nothing with these three to a fire immune, where D2's land half (Boulder, Volcano) or a fifth (Armageddon).

### 4. Blessed Hammer has no bonus against undead and demons

- **D2.** missiles.txt `blessedhammer` has damage function 5 with dParam1 50 and dParam2 50. In redivivus MissilesMode.cpp, that function (the elemental bonus against undead and demons) adds 50% of the hammer's magic damage against an undead, and 50% against a demon.
- **Ours.** `classes/paladin.ts:394` `hammerHit` (with `hammerPower`, `:359`) and the hammers' flight (`spiralFly`, `:1479`) have no undead or demon factor. Neither has Hammer of Zakarum (`zakarumHit`, `:428`). Holy Bolt's double on the undead (`:1583`, HOR-1032) shows the pattern.
- **Sure.** Table and D2's code read; our code read: there's no undead or demon check on the hammer path.
- **Impact.** The Hammerdin deals two thirds of D2's share to the undead and demons, the bulk of Acts I, II and IV and the Chaos Sanctuary.

### 5. A weaker poison stretches a stronger one

- **D2.** redivivus SUnitDmg.cpp, DAMAGE_ApplyPoison: a monster already poisoned takes a new dose only if its rate is at least the old one's. Then the new rate and the new end replace the old. A weaker dose does nothing.
- **Ours.** `afflictions.ts:87-95` keeps the stronger dose and the longer timer of the two (`left: Math.max(...)`), so a weak, long dose holds a strong, short one's rate for its whole length. Each weak re-application renews that.
- **Sure.** Tested.
  - A 100-a-second dose for 2 s, then a 10-a-second dose for 8 s: 810 dealt over 10 s.
  - D2's rule gives 200.
- **Impact.** Any build that lays a strong short poison and a weak long one on the same monsters. Examples are Poison Nova or Poison Explosion beside Poison Dagger, a creeper or a weapon's poison, Plague Javelin's burst and its trail, and Rabies.

### 6. Crushing Blow grows under Amplify Damage and Decrepify

- **D2.** redivivus SkillItem.cpp, ITEMEVENT_CrushingBlow. It takes the monster's current life over its divisor, less that share's physical resistance when the resistance is 1 to 100. A resistance under 1 changes nothing: a curse that takes it below zero never raises Crushing Blow.
- **Ours.** `strikes.ts:129` adds the crush to the blow. `damageEnemy` (`combat.ts:448`) then multiplies all of it by the blow's share, which is 2 under Amplify Damage's −100% and 1.5 under Decrepify's −50%.
- **Sure.** Tested. Crushing Blow on a normal monster at 4,000 of 8,000 life takes:

  | Curse | Ours | D2 |
  |---|---|---|
  | None | 1,000 | 1,000 |
  | Decrepify | 1,500 | 1,000 |
  | Amplify Damage | 2,000 | 1,000 |
- **Impact.** Any Crushing Blow build with a Necromancer's curses, gear's Amplify Damage procs and charges, or the mercenary's. On a boss it's an eighth of its life a crush instead of a sixteenth.

### 7. Thorns takes the Paladin's whole physical power

- **D2.** Thorns' aurastat is thorns_percent (skills.txt ln34): a percent of the melee damage he takes, sent back. Might, Strength and Enhanced Damage don't raise it.
- **Ours.**
  - `classes/paladin.ts:1148` multiplies the returned share by `power(world, 'physical')`.
  - That is `mastery.physical`, which holds Strength and his offensive auras' damage (Might, Concentration, Fanaticism: `:2920`, `:2959`, `:2971`), plus gear's +% Damage.
  - Spite (`:2250`) does the same.
  - All his auras are on at once by design, so the offensive ones always raise it.
- **Sure.** Read.
- **Impact.** With Might, Concentration and Fanaticism at 5, Thorns returns about 5.7 times its stated share before gear.

### 8. Throws stack two masteries, one multiplied

- **D2.** D2Common's item bonus damage reads the throwing skill's mastery alone for a throw with a throwing weapon (Throwing Mastery), never the melee one. It adds into the same damage pool as Strength and +% damage.
- **Ours.**
  - `classes/barbarian.ts:251` (`doubleThrowHit`) and `:261` (`laceratorHit`) multiply `attackPower` by `thrown()` (`:250`, Throwing Mastery's 15% a level).
  - `attackPower`'s pool already has the held weapon's mastery (`keepMastery`, `:1117`).
  - A held axe, or no weapon (his Hand Axe), counts Axe Mastery.
  - HOR-748's rule is that bonuses add into one pool.
- **Sure.** Calculated.
  - With Axe Mastery and Throwing Mastery at 5 and +69% from Strength: (1 + 0.69 + 0.60) × 1.75 = 4.0×.
  - D2's shape gives 1 + 0.69 + 0.75 = 2.44×.
- **Impact.** Double Throw and Lacerator deal about 1.6 times D2's shape.

### 9. Mind Blast and Psychic Hammer are all magic

- **D2.** skills.txt:
  - Mind Blast's damage is MinDam/MaxDam, physical, with EType stun (a stun's length, no elemental damage). redivivus' Mind Blast function adds only that.
  - Psychic Hammer has a physical part (MinDam 2-6) and a magic part (EMin 2-6, mag) alike.
- **Ours.** `classes/assassin.ts:378` (`hammerHit`) and `:448` (`mindBlastHit`) are `power(w, 'magic')`, and both skills are `element: 'magic'`.
- **Sure.** Table.
- **Impact.** Both pass through physical immunes untouched, which in Hell are common. They should be resisted as physical, Mind Blast wholly and the Hammer by half. HOR-1179's `spellPower('physical')` would keep their Energy scaling.

### 10. Static Field's share grows, and grows with +skills

- **D2.** skills.txt Static Field takes calc1 = Param4 = 25% of a monster's current life at every level. Only its radius grows. Its least is Param3 = 0. Nightmare's and Hell's StaticFieldMin floor applies.
- **Ours.** `classes/sorceress.ts:420` `staticShare = linear(0.15, 0.02)` is 15% at level 1 and 29% at 8. It has no `damage` hook, so `skills.ts` casts it at the card level plus gear's +skills: 39% at +5, 49% at +10. Elites take a third. Its least is 5 × lightning power and can kill. All of it dates from the first Sorceress (b4fafbad), with no ticket.
- **Sure.** Table and code.
- **Impact.** The Sorceress's normal monsters lose up to twice D2's share at high +skills.
- **Possibly intended.** The elites' third and the minimum may be wanted. The share's growth with level and +skills has no reason given.

### 11. Meteor's burning ground takes the wrong synergy

- **D2.** missiles.txt `meteorfire` has its own fire (EMin 15, HitShift 3) and its own synergy, Inferno at 3% a point. skilldesc lists it apart from Fire Bolt's and Fire Ball's, which raise the crash.
- **Ours.** `classes/sorceress.ts:1371` burns for `10 * p` a tick. Here `p` is `meteorPower` (`:616`), which carries Meteor's whole `world.synergy`, Fire Bolt's and Fire Ball's. Inferno gives it nothing.
- **Sure.** Table and code.
- **Impact.** With Meteor's synergies full, about 30% more Meteor than D2's rule gives on a monster that stands in it, and more on bosses and slow monsters.

### 12. A Barbarian's two-handed sword held one-handed

- **D2.** D2Common Inventory.cpp works out which of a weapon's damages a hand uses. A sword the Barbarian may hold in one or two hands (weapons.txt 1or2handed) strikes with its one-hand damage when the other hand holds a shield or a weapon, and with its two-hand damage only alone.
- **Ours.** A base's Attack Damage comes from its two-hand damage whenever it has one (`items.ts:446`, `damage.two ?? damage.one`). `gearTotals` uses the same. Held beside a shield or a second weapon (`canDualWield`, `isTwoHanded` let him), it keeps that.
- **Sure.** Tested: `gearTotals` alone and beside a Large Shield.

  | Sword | Ours, alone and beside a shield | D2's one-hand damage would give |
  |---|---|---|
  | Colossus Blade | 56 | 40 |
  | Great Sword | 35 | 24 |
  | Bastard Sword | 29 | 22 |
  | Claymore | 28 | 18 |

  Through the square root that is 6-11% more on every weapon blow.
- **Impact.** A Barbarian with a two-handed sword and a shield, or two of them.

### 13. Revive's life is twice the monster's, not three times

- **D2.** redivivus SkillNec.cpp, SKILLNEC_ApplySummonBuffs, raises a summon's maximum life by calc1 percent of it. Revive's calc1 is Param1 200 (plus Skeleton Mastery's), so 300% of its life.
- **Ours.** `classes/necromancer.ts:2352` says "D2's revived monsters have twice their life" and uses `corpse.maxLife * 2 + 60`. REVIVE_SHARE then halves "D2's 200%".
- **Sure.** Read in redivivus and ours.
- **Impact.** Revived monsters have two thirds of the life their own design meant.

### 14-18. Listed, not filed

- **14. Tornado rolls the hero's on-hit gear.**
  - D2: missiles.txt gives `tornado` HitFlags 2, as `fireball` and `moltenboulder` have. In redivivus SUnitDmg.cpp that flag skips the attacker's offensive pass, which sets leech and lets the item events (Crushing Blow, Open Wounds) run. Twister has no flag.
  - Ours: Tornado is `fire()` → `strike()` with physical (`strikes.ts:115-138`): Crushing Blow at the missile's rate, Open Wounds, leech, hit effects and procs.
  - Read; the missile's hit path in D2 wasn't traced end to end.
- **15. Spirit of Barbs' returned damage goes through `strike()`.**
  - `classes/druid.ts:1458-1460`: so it crits, crushes, wounds, leeches and procs.
  - Thorns (`paladin.ts:1148`) and gear's thorns (`strikes.ts:332`) use `damageEnemy`.
  - It also sets no `World.source`, so the meter puts it down to whatever was acting.
  - Read.
- **16. Immolation Arrow's synergies.**
  - D2: Exploding Arrow raises the arrow and blast; `immolationfire` has its own, Fire Arrow at 5%.
  - Ours: `classes/amazon.ts:1116` lists both for all of it. The ground is `childDamage / 5` (`:1714`), so it takes Exploding Arrow's too.
  - With both full, the blast is ×1.64 for D2's ×1.40 at this game's scale, and the ground ×1.64 for ×1.24.
  - Tested (the list).
- **17. Ignore Target's Defense and champions.**
  - D2: redivivus SUnitDmg.cpp, DAMAGE_ApplyIgnoreAndFractionalAC, zeroes the Defense of any monster but a unique, a super unique (monster type flags 0x0A), a boss or a mercenary. Champions are included.
  - Ours: `strikes.ts:169` takes `e.rank === 'normal'` alone, and the comment says D2's skips champions.
  - Likewise, D2 halves -% Target Defense on bosses and super uniques, not random uniques. `strikes.ts:170` halves it on every unique.
  - Impact: −21% against champions with ITD gear; small.
  - Read.
- **18. Critical strikes double a blow's added elements.**
  - D2: redivivus SUnitDmg.cpp doubles the physical damage alone on a Critical or Deadly Strike.
  - Ours: `strikes.ts:143-145` doubles the whole amount, including the gear's added fire, cold, lightning, magic and poison (`Player.weaponElements`), the holy auras' added damage (HOR-1138) and Enchant's fire.
  - At a 30% crit on a half-elemental blow, that is 1.30 against D2's 1.15.
  - This game's crit is its own (HOR-164, HOR-528), so it's the owner's call.
  - Read.

### Smaller ones and calls for the owner

These are all read or calculated, and none is filed.

- **The holy auras' synergies skip SYNERGY_SCALE.**
  - `classes/paladin.ts:198` `holySynergy` gives D2's full percent a point. Vengeance's resist synergies go through `skills.ts` at 0.5.
  - With the matching Resist aura and Salvation at 5: Holy Fire ×5.8 (×3.4 at the scale), Holy Freeze ×5.4 (×3.2), Holy Shock ×4.2 (×2.6), on the pulses and what they add to his blows.
  - HOR-2068 doesn't say why. It may be deliberate.
- **Hurricane and Armageddon take synergies the Druid's own header says stay out.** The header (`classes/druid.ts:39-41`) leaves out Armageddon's length from Fissure and Hurricane's from Cyclone Armor. Tested lists:
  - Hurricane takes Cyclone Armor 18 a level, about +32% at Cyclone Armor 5.
  - Armageddon takes Fissure 7, about +23% on its own chain.
  - Volcano takes Firestorm 6; Molten Boulder takes Fissure 4.

  These come from `skills.ts` `listSynergies` copying a base's synergies onto its evolution, a documented rule. Either the header or the lists is wrong.
- **Sanctuary has no Cleansing synergy** (skills.txt: Cleansing ×7). Its +150% damage against undead on his attacks isn't there either (`classes/paladin.ts:384`).
- **War Cry and Leap's landing take the weapon mastery.**
  - `classes/barbarian.ts:248` and `:253` use `power(w, 'physical')`, whose `mastery.physical` holds Axe, Sword and the other masteries (+60% at 5).
  - D2's War Cry has no weapon damage, so no mastery applies.
- **Fist of the Heavens' holy bolts.** D2's (missiles.txt `fistoftheheavensbolt`, hit function 7) hurt only the undead. Ours (`classes/paladin.ts:432`) hit everything at full and never double on the undead, as Holy Bolt does.
- **Summons' life never grows with gear's +skills.**
  - D2's summon buffs take the skill level, soft points too: Raise Skeleton +50% a level past 3, Clay Golem's, Dire Wolf's.
  - Ours casts damage skills at the card level (HOR-901), so only their damage grows (`classes/necromancer.ts:123-127`, Druid's beasts alike).
  - HOR-901 speaks of damage only.
- **The Druid's comment on +skills is stale.** `classes/druid.ts:123-126` says +skills give a Raven more pecks, life and swing. Under HOR-901 they raise only its damage.
- **Gear's Fires Magic Arrows and Fires Explosive Arrows price the proc** by the casting bow skill's synergy (`classes/amazon.ts:1446-1453`). D2 casts the item's own skill with its own.
- **HOR-1031 is still true on the Amazon's lightning thrusts.**
  - Power Strike, Charged Strike and Lightning Strike deal the whole thrust as lightning (`classes/amazon.ts:335`, `:348`, `:350`).
  - The 4-damage arrow of Exploding, Freezing and Immolation Arrow is fire or cold, not physical.
  - The Assassin's blows were fixed this way (`assassin.ts:773`); these weren't.
- **The Necromancer's numbers.**
  - Decrepify cuts monster damage to 0.6 (`classes/necromancer.ts:164`); D2's is −50%.
  - Weaken grows to 41% at card 8; D2's is a flat −33%.
  - Golem Mastery's life is +25% a passive level, not converted to D2 points, and it adds +10% damage D2's lacks (`:2122`).
  - Poison Explosion's ratio to Poison Nova is 0.79 from mis-cited numbers; D2's is 0.71 (`:204`).
- **Evolution synergies count one level except where `d2Synergies` is set.**
  - Ice Arrow gives Cold Arrow 6%, where D2's 20 points would give 120% at the scale.
  - Frost Nova's Blizzard and Frozen Orb give 5% each, against 100%.
  - HOR-392 named only the tops of the trees.
- **Poison ticks skip parts of damageEnemy.** `afflictions.ts:333-345` skip the Ancients' Shout (`e.resist`) and a Split's or Ricochet's share. Only the killing tick goes through `damageEnemy`.
- **Tornado and Twister take Strength and Energy both** (`combat.ts:181`). HOR-1179 kept Strength so nothing would lose, so it is intended.
- **The character screen.**
  - No class's `damage` hook reads its skill modifier (HOR-2581), so the screen shows a skill without its option's ×0.65 to ×4.6.
  - Fire Wall's and Blaze's overlapping flames each tick on a monster that stands in several, which the screen counts once (about 2.7× under).
  - Blizzard's screen counts all 24 shards on one monster (about 3-5× over).

  These are leftovers of HOR-1098.
- **Dual wielding.** The mastery goes by the right hand's weapon (`heldType`), so the left hand's blows take it too, where D2 reads each hand's.

## What matches D2

- **Weapons.**
  - weapons.txt StrBonus and DexBonus by type (`items.ts` WEAPON_BONUS), every row checked: bows and crossbows Dexterity alone; claws, daggers, javelins and throwing weapons 75/75; Amazon spears and javelins 80/50; hammers 110; the rest Strength alone.
  - Ethereal's 3/2 damage, rounded down.
  - The starting weapons' damage and speed.
- **Open Wounds.** D2's damage a frame by level (40, then +9/18/27/36/45 a level by tier) matches `strikes.ts` `bleedPerFrame`. Its 200 frames, half on champions and uniques, no resistance.
- **Crushing Blow** without curses: a quarter, an eighth of a boss or super unique, halved from a missile, after positive physical resistance.
- **Leech.** It comes off the physical part after resistance, capped at the life left. It's cut by monstats Drain and the difficulty's LifeStealDivisor.
- **Critical then Deadly Strike** rolled in turn.
- **+% Damage to Undead and Demons** joins the blow's pool.
- **Resistances.** Curses' and auras' lowering at a fifth on an immune (integer division), floored at −100. Amplify Damage −100% and Decrepify −50% physical. Chill and freeze lengths cut by cold resistance.
- **Skill numbers.**
  - Every `d2SkillDamage`/`d2Average` call checked against skills.txt's EMin/EMax, Lev1-5 brackets and HitShift, in all seven kits.
  - The synergy sources and percentages, apart from the findings above.
  - The elements, apart from 3 and 9.
  - The summon damage columns, counts and petmax.
  - The aura curves (Might, Concentration, Fanaticism, Conviction).
- **The character screen** uses each skill's own hit helper and the same synergy and softScale as the cast, so beyond the area skills and the modifiers above it shows what combat deals.

## For the other audits

- **Monsters:** reflected damage (Iron Maiden, Iron Golem's Thorns) is priced in hero or minion life points against monsters' 4× life, and the two scales are never reconciled.
- **Items:** Vengeance is tagged fire for +elemental skills; skills.txt's EType is cold (HOR-1062).

## How it was checked

- A throwaway vitest file imported the game's own modules: `strike`, `gearTotals`, `poison` and `updateAfflictions`, `martialPower`, and `synergiesOf`. It printed the numbers above and was removed before this commit.
- The helpers' scripts stayed in the session's scratchpad.
- Nothing in the game was changed.
