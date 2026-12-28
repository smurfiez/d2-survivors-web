# Weapon skills by D2's recipe: the spec, 2026-11-04 (HOR-6337)

The owner's direction, 4 Nov: the weapon is part of the formula for every skill that hits with it in D2, as D2 has it, done properly; synergies too. No tuned factor. After a first prototype added too much at once (HOR-6337's comments: several rules together, approximated tables, a weak measure), the owner asked to step back. This record is the spec to review before any code: what D2 1.14d does, read from its own code; each weapon skill's numbers; what this game keeps of its own; and how each step is validated.

Sources: D2 1.14d's code in the main checkout's reference/ folder (redivivus: `D2Game/UNIT/SUnitDmg.cpp` and the `D2Game/SKILLS` handlers), and the owner's install's skills.txt, missiles.txt and itemstatcost.txt. Described in words, never copied.

## 1. How D2 builds a weapon skill's hit

### A melee hit

1. **Base:** the weapon's minimum and maximum damage. The weapon's own Enhanced Damage raises them first: itemstatcost's op 13 applies `item_min/maxdamage_percent` to the base of the item that carries it. Every item's +minimum and +maximum damage is added.
2. **One sum of percentages:** Strength × the weapon's StrBonus / 100, Dexterity × its DexBonus / 100, the weapon mastery's damage, `damagepercent` (Might, Concentration and other auras), Enhanced Damage worn anywhere but the weapon, +% against demons and undead (+50% for a blunt weapon against undead), and the skill's own percentage (`dwEnDmgPct`, usually skills.txt `calc1`, its physical synergies inside the calc). Floored at −90%.
3. **Roll:** minimum × (1 + sum) to maximum × (1 + sum). Enhanced Damage's minimum and maximum stats each go on their own end.
4. **The skill's own flat physical damage** (MinDam/MaxDam, with DmgSymPerCalc) is added after the sum, not multiplied by it.
5. **× SrcDam / 128:** the share of the weapon a hit carries (128 is all of it; Multiple Shot and Strafe 96, Blade Fury 96, Blade Sentinel 48, Blade Shield 32, Shock Wave and Charged Strike's bolts 0).
6. **Critical hits:** the mastery's critical strike, Critical Strike, then Deadly Strike, rolled in turn. Any one doubles the physical part. Elements never.
7. **Elements:** gear's fire, cold, lightning and magic, plus the skill's own (EMin/EMax at its level, with EDmgSymPerCalc), times that element's mastery. The physical sum never touches them.
8. **Conversion** last: a share of the physical moved to an element (Berserk's magic, Fire Arrow's fire, Fists of Fire's fire).

### A missile hit (arrows, bolts, javelins, thrown axes)

The minimum and maximum are the weapon's × SrcDam / 128 plus the skill's flat damage, and the percentage sum applies at impact to both parts, with the missile's own damage percentage. Gear's elements are scaled by SrcDam. A missile whose SrcDam is 0 carries no weapon and no gear damage (Lightning Fury's forks, Charged Strike's bolts).

### Hits that never critically strike

Impale, Sacrifice, Vengeance, Smite and every kick (Dragon Talon, Tail and Flight): their handlers deal their own physical and skip the critical roll.

## 2. Each weapon skill (D2 1.14d)

The skill's own percentage at levels 1, 10 and 20 (no synergies), its synergies, its own element, its weapon share (SrcDam) and its rules. The full rows are in HOR-6248's data folder (`d2tables/weapon-skills.json`). Game ids in brackets; the game's own evolutions in section 4.

### Barbarian

| Skill | Own % (1 / 10 / 20) | Synergies | SrcDam | Rule |
|---|---|---|---|---|
| Bash (`bash`) | 50 / 95 / 145 | Stun 5% | 128 | +1 damage a level after resistances |
| Double Swing (`doubleSwing`) | 0 | Bash 10% | 128 | 2 swings |
| Stun (`stun`) | 0 | Bash 8% | 128 | stun 30 / 75 / 113 frames |
| Double Throw (`doubleThrow`) | 0 | Double Swing 8% | 128 | 2 thrown weapons |
| Leap Attack (`leapAttack`) | 100 / 370 / 670 | Leap 10% | 128 | 1 hit on landing |
| Concentrate (`concentrate`) | 70 / 115 / 165 | Bash 5%, Battle Orders 10% | 128 | Berserk's levels % to magic |
| Frenzy (`frenzy`) | 90 / 135 / 185 | Double Swing, Taunt 8% | 128 | 2 hits; Berserk's levels % to magic |
| Whirlwind (`whirlwind`) | −50 / 22 / 102 | none | 128 | 1 target a strike (2 with two weapons), every 4-16 frames by the weapon's speed |
| Berserk (`berserk`) | 150 / 285 / 435 | Howl, Shout 10% | 128 | all to magic, after the critical roll |

### Paladin

| Skill | Own % | Synergies | SrcDam | Rule |
|---|---|---|---|---|
| Zeal (`zeal`) | 0 / 36 / 96 | Sacrifice 12% | 128 | min(level + 1, 5) hits |
| Charge (`charge`) | 100 / 325 / 575 | Vigor, Might 20% | 128 | 1 hit on arrival |
| Sacrifice (`sacrifice`) | 180 / 315 / 465 | Redemption 15%, Fanaticism 5% | 128 | no critical strike; 8% of it hurts him |
| Smite (`smite`) | 15 / 150 / 300 | none | none | the shield's damage, with Holy Shield's 3-6 / 23-26 / 57-60; no weapon, critical strike, gear element or leech |
| Vengeance (`vengeance`) | 0 | Resist Fire, Cold, Lightning 10%, Salvation 2% | 128 | a weapon blow, and fire, cold and lightning each 70 / 124 / 184% of another weapon roll, each raised by its mastery; no critical strike |
| Conversion (`conversion`) | 7 / 34 / 42 | none | 128 | D2 reads its conversion chance as the percentage too |

### Druid

| Skill | Own % | Element | SrcDam | Rule |
|---|---|---|---|---|
| Werewolf (`wearwolf`) | none | | | the form: attack rate 10-80%, Attack Rating, life |
| Werebear (`wearbear`) | +55 / 127 / 207% damage in the form | | | on every physical hit while in the form |
| Feral Rage | 50 / 95 / 145 | | 128 | charges level / 2 + 3: speed, 4% Life Stolen a charge |
| Maul (`maul`) | +20% a charge | | 128 | 3 / 8 / 13 charges |
| Rabies | 0 | poison 19-44 / 261-309 / 924-997 | | a weapon hit and a poison that spreads; Plague Poppy 18% |
| Fire Claws | 0 | fire 15-20 / 95-100 / 247-260 | 128 | Firestorm, Molten Boulder, Volcano, Fissure 22% |
| Hunger | the hit's physical × 0.25 | | 128 | +72 / 152 / 176% life and mana stolen |
| Shock Wave (`shockWave`) | none | physical 10-20 / 41-51 / 99-109 | 0 | 5 missiles; Maul 5%; stun 40 / 175 / 325 frames |
| Fury (`fury`) | 100 / 253 / 423 | | 128 | min(level + 1, 5) hits |

In the game Feral Rage, Rabies, Fire Claws and Hunger are passives, not skills cast.

### Assassin

| Skill | Own % | Element | SrcDam | Rule |
|---|---|---|---|---|
| Tiger Strike (`tigerStrike`) | +100 / 280 / 480 a charge, 1-3 | | 128 | the charge goes on the finisher |
| Cobra Strike (`cobraStrike`) | | | 128 | Life and Mana Stolen 40 / 85 / 135% a charge |
| Fists of Fire (`fistsOfFire`) | | fire 6-10 / 61-67 / 201-221 | 128 | level × 3% of the physical to fire |
| Claws of Thunder (`clawsOfThunder`) | | lightning 1-80 / 1-300 / 1-780 | 128 | |
| Blades of Ice (`bladesOfIce`) | | cold 15-35 / 91-111 / 231-259 | 128 | |
| Phoenix Strike (`royalStrike`) | | its releases' own missiles | 128 | |
| Dragon Talon (`dragonTalon`) | 5 / 68 / 138 | | kick | 1 / 2 / 4 kicks; a kick is (Strength + Dexterity − 20) / 4 to / 3 plus the boots' kick damage, no weapon |
| Dragon Claw (`dragonClaw`) | 50 / 95 / 145 | | 128 | 2 hits; Claw Mastery 4% |
| Dragon Tail (`dragonTail`) | 0 on the kick | fire 50 / 140 / 240% of the kick's physical | kick | |
| Dragon Flight (`dragonFlight`) | 100 / 325 / 575 | | kick | 1 kick |
| Blade Sentinel, Fury, Shield (`bladeSentinel`, `bladeFury`, `bladeShield`) | her damage % | physical 6-10 / 8-10 / 1-30 at 1 | 48 / 96 / 32 | |

The charge-ups' hits are plain weapon hits; their effects land on the next finisher or Attack, then release.

### Amazon

| Skill | Own % | Element | SrcDam | Rule |
|---|---|---|---|---|
| Magic Arrow (`magicArrow`) | | +1 / 10 / 20 magic | 128 | level % of the physical to magic |
| Fire Arrow (`fireArrow`) | | fire 1-4 / 21-24 / 63-70 | 128 | 3 / 21 / 41% to fire; Exploding Arrow 12% |
| Cold Arrow (`coldArrow`) | | cold 3-4 / 22-23 / 53-56 | 128 | 3 / 21 / 41% to cold |
| Exploding Arrow (`explodingArrow`) | | fire 2-6 / 51-57 / 129-149 | 128 | the arrow the physical; the blast the skill's and gear's fire |
| Ice Arrow (`iceArrow`) | | cold 6-10 / 72-78 / 216-232 | 128 | freezes |
| Freezing Arrow (`freezingArrow`) | | cold 40-50 / 140-150 / 310-320 | 128 | a freezing burst |
| Immolation Arrow (`immolationArrow`) | | fire 12-23 / 142-153 / 416-427 | 128 | a burst and burning ground |
| Multiple Shot (`multipleShot`) | | | 96 | 2 / 11 / 21 arrows |
| Guided Arrow (`guidedArrow`) | 0 / 45 / 95 | | 128 | 1 arrow |
| Strafe (`strafe`) | 5 / 50 / 100 | | 96 | an arrow a target, 2 + level / 4 to min(level + 3, 10) |
| Jab (`jab`) | −15 / 12 / 42 | | 128 | |
| Power Strike (`powerStrike`) | 0 | lightning 1-16 / 1-214 / 1-646 | 128 | |
| Impale (`impale`) | 300 / 525 / 775 | | 128 | no critical strike |
| Fend (`fend`) | 70 / 160 / 260 | | 128 | each monster beside her, up to 12 |
| Charged Strike (`chargedStrike`) | 3 / 5 / 7 | lightning 1-30 / 1-146 / 1-322 on the thrust and each bolt | 0 for the bolts | 3 / 5 / 7 bolts; D2 reads the bolt count as the percentage too |
| Lightning Strike (`lightningStrike`) | 20 | lightning 1-25 / 1-125 / 1-295 | 0 for the chain | 2 / 11 / 21 jumps |
| Lightning Fury (`lightningFury`) | | lightning 1-40 / 1-240 / 1-580 | 128 the javelin, 0 the forks | 2 / 11 / 21 forks |
| Poison Javelin (`poisonJavelin`) | | poison 25-38 at 1 | 128 | clouds carry no weapon |
| Plague Javelin (`plagueJavelin`) | | poison 23-38 at 1 | 128 | |

### Not settled in D2's code

Jab's hits a use (the player's sequence table), Blade Sentinel's missile, whether Immolation Arrow's target takes its fire twice, kick damage with boots worn, Smite's forced hit against a block, Dragon Tail's blast before or after the first target's resistance, Fists of Fire's charging hits with one claw. Each is checked before its class is built.

## 3. What this game keeps of its own

These are the survivors loop's, and the recipe goes inside them:

- **Recharges on a timer, auto-cast.** D2's attack frames decide a weapon skill's pace (step C), the timer's length otherwise.
- **The crowd.** A swing that cleaves through the monsters beside its target (`CLEAVE`), a whirl that strikes everything in its circle: each struck monster takes the skill's hit, or its stated share.
- **Card levels as D2's.** A card of 8 levels stands for D2's 20 points (`gearHooks.ts` `d2Level`); an evolution is D2's 20.
- **Monsters' life is 4 times D2's** (`bestiary.ts` `LIFE_PER_HP`), so a hit is D2's damage × 4, as the plain Attack's and the mercenary's are now. One unit for the whole game, never tuned.

## 4. The game's own evolutions

Seven weapon evolutions have no D2 skill. Proposed rule: each takes the D2 skill it evolves from at 20 points (its own percentage, synergies, SrcDam, element), and keeps only its own shape: how many hits, where, and what else it does. No percentage of its own.

| Evolution | From | Its own shape (its card) |
|---|---|---|
| Lacerator (`whirlingAxes`) | Double Throw | 6 axes at the monsters round him, each passing through 3 |
| Passion (`fanaticZeal`) | Zeal | 6 blows at the toughest in a wide reach until it falls, each sweeping a share through those beside it |
| Herald of Zakarum (`holyCharge`) | Charge | 3 charges along his path, a holy burst at each stop |
| Rusthandle (`rusthandle`) | Vengeance | up to a few monsters in reach, the thickest packs first, half to those beside |
| Alma Negra (`almaNegra`) | Smite | a stunning bash and a shockwave round it for a share of it |
| Bloodrise (`bloodrise`) | Sacrifice | a heavy blow sweeping a share through those beside it, at a cost of life |
| Widowmaker (`seekerArrow`) | Guided Arrow | several guided arrows, each hunting through monsters |

Exile, Holy Shield's evolution, deals a holy blast, not a weapon hit, and stays as it is.

## 5. Decisions for the owner

The owner agreed to all five as proposed, 4 Nov ("agree").

1. **D2's quirks.** Conversion's and Charged Strike's percentage read off another column, kicks with boots counted twice, Hunger's ×0.25. Proposed: take D2's behaviour where it's a rule (no critical strike on Impale), leave out what reads as a bug in D2.
2. **The Druid's passives** (Feral Rage, Rabies, Fire Claws, Hunger) are passives here, skills in D2. Proposed: keep them passives, with D2's effects on his hits.
3. **The Assassin's kicks** strike with Strength, Dexterity and the boots in D2, no weapon. Proposed: as D2.
4. **Synergies for spells and elements** (`kit.ts` `SYNERGY_SCALE`, half since HOR-121; the Barbarian's and Amazon's counted a level a point). A weapon skill's physical synergies are part of its percentage in step A, at D2's value. The rest is step D.
5. **What a +skill is worth.** Today 2.5 of D2's levels (4 for the casters' spells), and 4 for an aura (the Paladin's +17 Offensive Auras put Holy Fire and Holy Shock at D2's level 88). D2's is one. Not part of this ticket; it moves every class, and it would be its own decision with its own numbers.

## 6. How it's built and validated

**One rule at a time, each from main, each measured alone, then together:**

- **A. The weapon as the base, one sum.** Section 1's melee and missile hit for every skill in section 2, physical only. Elements, speed, the spells' synergies and +skills' worth as today.

**Where it stands (4 Nov).** A and B were first built together. On the wall test against live code (four deepest heroes a class from the boards, at their best tier and above, two seeds) that put the Amazon at ×0.97, the Barbarian ×0.90, the Assassin ×1.14, the Druid ×1.30 and the Paladin ×0.35: about 94% of the Paladin's damage is weapon hits, and on live his holy auras' fire and lightning ride his whole aura pool and Attack Damage. The owner's call: the goal is physical and weapons that matter, with no class nerfed, so A is built alone, as listed: the physical part takes the recipe, and each element gear and auras add is its share of the skill's blow before the recipe (`weaponRecipe.ts` `WeaponPart.old`), as today. Each weapon skill keeps its old level curve (`SkillDef.growth`), which gear's +skills grow its other parts by, as decision 5 keeps a +skill's worth. B waits.

**C, the owner's version (4 Nov):** weapon speed, weapon damage and Increased Attack Speed matter for what D2 counts as weapon attacks. A weapon attack takes the weapon's speed (WSM) and gear's Increased Attack Speed whole, with the game's own hastes (the speed card, mana hastes, Meditation, the class hastes); gear's own Faster Cast Rate speeds spells alone, as D2's; every class's weapon attacks take the casters' soft cap (200, half past it, 250). D2's strict rule (no speed card on attacks, the cap of 175) slowed every weapon class 5-25%, as today's heroes are fast through the card and gear's cast rate.

**Kicks and Smite keep today's blow** (the owner, on the recommendation): D2's strike with Strength, Dexterity and the boots, or the shield, never the weapon, and this game's line sends a claw build on to kicks (HOR-6430 holds what's left of it). Decision 3 is set aside for them; decision 1's no-crit stays.

**Measured, A with C, against live code:** the wall test, Amazon ×0.96, Assassin ×1.09, Barbarian ×1.05, Druid ×1.19, Paladin ×1.01, deaths about level; the release balance check passes (20261104.1), a new hero's level after 12 minutes ×0.94 over every class (the Assassin ×0.79: D2's starting Katar is small).
- **B. Gear's and auras' elements flat** (section 1, step 7): not multiplied by the physical sum.
- **C. Weapon speed and Increased Attack Speed** from D2's attack frames (read from D2's code first, breakpoints included).
- **D. Synergies** for spells and elements (decision 4).

**Correctness before balance.** Unit tests that work as a D2 calculator: a named hero, weapon, skill and level; D2's damage worked out by hand from section 1; the game's hit must match it × 4. At least one case a class: a Berserker Axe of +350% Enhanced Damage with 545 Strength and level-20 Frenzy; a Heaven's Light Zeal under Fanaticism; a crossbow Fury; a Tiger Strike finisher; a Faith Strafe. Plus the rules: a crit doubles the physical alone, elements stay out of the sum, off-weapon Enhanced Damage goes in it.

**Balance by `docs/working.md` "Class balance".** The wall test from the live boards (`tools/harness/live-heroes.ts --pick --deep`, from the public board when the backup isn't at hand): four heroes a class, at their best tier and above, monsters hitting back, two seeds, a `livecode` label beside each arm. Classes compared by predicted live speed and deaths, never one hero's raw replay. The immortal-monster arena only as a unit check, with Crushing Blow and life-share procs off.

**What's reported:** a few numbers a class and a step, as the owner asked.
