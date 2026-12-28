# What gear gives each class's damage at depth (9 Nov)

HOR-7534. The stats page on 9 Nov: the furthest Terror tier by class is Barbarian 709, Druid 634, Paladin 470, Amazon 418, Sorceress 257, Necromancer 249, Assassin 183. The owner asked why the Sorceress, the Necromancer and the Assassin stop so far below, and how their damage could scale with gear, without shortcuts and without anything growing with the tier. Nothing in the game was changed.

## How it was measured

- **The heroes:** each class's four deepest live heroes (one per player), taken off the public leaderboard on 9 Nov: `live-heroes.ts --pick --deep 4 --steps 1 --api` (`liveApi.ts`). Each run's record is the hero the database tools read, so no backup was needed. All 28 were on 20261105.3, apart from one Assassin on 20261104.1.
- **The gear kits:** `live-heroes.ts --kits own,noforge,nogear,bare`. Each hero as she wore her gear, without Charsi's Forge (tempers, Hellforge and upgrade taken off), with nothing worn (charms kept), and bare. Her points, Charsi's ranks, Cain's gifts and her mercenary are the same in every kit.
- **The read:** `hero-damage.ts --read` on main (becf55ef) for each kit. It gives each skill's damage per second as her character screen works it out, on a monster that resists nothing, and her offensive totals (`heroDamage.ts` `Totals`, new here). Each hero's ratio between two kits is the geometric mean of her skills' ratios, weighed by each skill's share of her live damage. A static read has no monsters and no tier. It leaves out what the screen doesn't price: Crushing Blow, gear procs, Corpse Explosion, Static Field and Revive's monsters. These are 50-75% of the Sorceress's and the Necromancer's live damage, and 11-40% of the Barbarian's.

## What the tiers cost

On main, a monster's life grows with the tier twice over. Its level is 85 + the tier, and each level past 109 adds a fixed step (`monlvl.ts`). Its /players is the tier + 7 (`difficulty.ts`). So life grows about as the tier squared. Against tier 250:

| Tier | 183 | 300 | 418 | 470 | 634 | 709 |
| -- | --: | --: | --: | --: | --: | --: |
| Monster life | ×0.58 | ×1.39 | ×2.56 | ×3.19 | ×5.63 | ×6.98 |
| Monster damage | ×0.60 | ×1.37 | ×2.46 | ×3.05 | ×5.29 | ×6.53 |

From the Sorceress's 257 to the Barbarian's 709 takes ×6.6 her damage, and standing up to ×6.2 the blows.

## Damage, not survival, sets the tier

Each hero's live damage a second over her tier's monster life (×1,000), and her live kills a minute:

| Class | Tier | Damage per monster life | Kills a minute |
| -- | -- | --: | --: |
| Amazon | 321-418 | 101-114 | 1,076-1,676 |
| Barbarian | 653-709 | 83-111 | 1,479-2,701 |
| Druid | 288-634 | 43-69 | 1,019-1,530 |
| Necromancer | 229-249 | 44-74 | 833-1,382 |
| Paladin | 309-470 | 40-67 | 807-1,492 |
| Assassin | 158-183 | 48-58 | 619-827 |
| Sorceress | 190-257 | 45-54 | 1,156-1,571 |

At their own tiers, the casters kill about as well as the Paladin and the Druid do at theirs. Players climb until their kill pace drops, so a class's furthest tier follows its absolute damage. The Sorceress deals 104-395M a second; the Barbarian deals 2.4-3.1B.

## What gear gives each class

Each class's skill damage in each kit, the median of its four heroes:

| Class | Tier | Live damage/s | Own gear / bare | Own gear / without the Forge | Own gear / nothing worn |
| -- | --: | --: | --: | --: | --: |
| Barbarian | 666 | 2,552M | ×1,617 | ×4.9 | ×74 |
| Druid | 313 | 521M | ×405 | ×2.9 | ×30 |
| Amazon | 340 | 843M | ×373 | ×3.8 | ×103 |
| Paladin | 315 | 264M | ×289 | ×3.9 | ×101 |
| Necromancer | 234 | 174M | ×43 | ×3.7 | ×14 |
| Sorceress | 209 | 148M | ×36 | ×2.9 | ×15 |
| Assassin | 171 | 112M | ×12 | ×1.4 | ×9 |

- **The Forge multiplies every class about alike** (×3-5), and the casters' +skills lines rise a level per temper just as the attackers' do. With the same spend, the classes still part: the deepest Barbarian, Paladin and Sorceress have each maxed the Forge (200 tempers, all 10 items Hellforged) and reach 709, 470 and 257.
- **Where the gap is:** an attacker's gear multiplies his skills 10-40× more than a caster's gear multiplies hers. Taking his gear off shows why.
  - The Barbarian (709) loses ×3.1 from his physical pool (4.7 → 14.5), ×3.2 from his weapon's damage, ×1.1 from Deadly Strike and 56 skill levels. Each is a separate factor, and each multiplies the others.
  - The Paladin (315) has a physical pool of 85 and weapon damage of 64 (×3.4 and ×8.8 over nothing worn).
  - The Sorceress (257) gains from gear what her +skills give (Meteor ×29 from +73 levels), and her spell bucket goes only from 7.1 to 10.0 (×1.4). Bare, that bucket is already 6.8, filled by Energy's +1% a point and her masteries. So gear's "+% to Fire Skill Damage", Eschuta's tempered or a Jewel of the Phoenix, adds into a bucket that's mostly full.
- **-% to Enemy Resistance runs to waste:** the four Sorceresses hold -275% to -470% fire, cold and lightning pierce. Monster resistance floors at -100 (`combat.ts` `heroLowered`, as in D2), so past the monster's own resistance plus 100, every point does nothing.
- **The Necromancer's damage is mostly Corpse Explosion (49-65%) and Revive (22-37%).** Both already grow with the monsters, as in D2: the blast is a share of the corpse's life, and a revived monster has three times its own life and strikes with its own blow at its own level (`necromancer.ts` reviveOne). Gear can't raise either, and in D2 it doesn't. What gear raises are the skills that make the first corpses.
- **The Assassin is the least geared and the least repaid by gear.** Her heroes hold 0-78 tempers and 0-2 Hellforged items, against 148-200 and 7-10 for the Barbarians. Her Forge is worth ×1.4 against everyone else's ×3-5. Her damage is mostly Phoenix Strike's blow (40-56%), whose weapon factor is 3.3-4.4 (claws) against the Paladin's 61-88.

## What would make casters scale with gear (D2's own rules)

Estimates from these 28 heroes, none of them built or played:

1. **Gear's +% skill damage as its own factor, apart from Energy.** In D2, a skill's mastery and an item's "+% to Fire Skill Damage" add together, and Energy adds no spell damage at all. Here Energy's +1% a point (HOR-1179) shares their bucket and dilutes them. Energy kept, as its own factor:
   - the Sorceress's fire spells ×2.2-2.9, lightning ×1.6-1.9, cold ×1.5-1.8;
   - the Necromancer's magic ×3.6-3.9, poison and fire ×1.4-2.1;
   - the Druid's elements ×1.8-2.1;
   - the Assassin's elements ×1.1-1.8 (most of her damage isn't elemental).

   It grows with the gear and is small in Normal, where gear's +% is small. (Estimate: everything gear adds to the bucket, Energy on items too, taken as the new factor.)
2. **The Assassin as D2's weapon class.** Find why her claws' blows carry so little of her gear: weapon factor, the finishers' elements, Claw Mastery. Find too why her players temper so little.
3. **The Necromancer:** his two engines already grow with the monsters. His gear's part is the kill that starts the chain, and his survival. Measure those before touching his damage.
4. **Not proposed:** anything that grows with the tier (the owner, 9 Nov, and HOR-5902), a flat class multiplier, or a share of monster life added to a spell.

## How sure

- Four heroes a class, one player each, all at the top: one dedicated player can move a row. The class split (attackers ×290-1,600, casters ×12-43) is far wider than the spread within a class.
- The read is static, with no monsters, mercenary auras or Terror's caps. Its ratios between kits are what it gives; its absolute damage isn't comparable across skills.
- The split in "What would make casters scale" is arithmetic on the bucket's totals, not a read of the changed code. A played wall test would size it.

## The changes, and what they did (9-10 Nov)

The owner, 9 Nov: the Sorceress, the Necromancer and the Assassin, organically, with gear and the skill trees. On `claude/hor-7534-gear-scaling`:

- **D2's skill-damage pool, multiplied apart** (`combat.ts` `elementPool`, `Player.elementOwn`): for the Sorceress, the Necromancer, the Druid and the Assassin, gear's "+% to <Element> Skill Damage" and the Sorceress's masteries' +% damage, which D2 adds together. They now multiply the rest of the element's bonus (Energy and the other passives, one sum as before). A hero with none of those lines deals as she did. A first version also split Energy from the other passives (Bone Wall, the Druid's): it lifted the mid-gear ladder's Bone to 2.66× and the elemental Druid ×1.4, the base rather than the scaling, and was dropped.
- **The Sorceress's masteries** keep their -% to Enemy Resistance (HOR-2408) and add +% damage on D2's curves (Fire 30 and 7 a D2 level, Lightning 50 and 12, Cold on Fire's), at 1/40 overnight and 1/20 since the owner's word on 10 Nov (+8% fire and cold, +14% lightning at level 5).
- **An evolution with no D2 columns of its own grows at least as its base's row** (`skills.ts` evolvedScaleOf): Revive grew ×4 at +10 where Raise Skeleton grew ×10.
- **The Assassin:** Tiger Strike's charges read her D2 level with gear's +skills, as Dragon Claw's +% does. Lightning and Death Sentry recharge as Charged Bolt Sentry does at its top (1.92 s, was a flat 3 s).

### Every class with the Forge maxed

Each class's deepest live hero, her own tempers kept and every worn item (hers and her mercenary's) filled to 20 with lines drawn at random as the Forge draws them (`LIVE_HEROES_TEMPER=20 LIVE_HEROES_TEMPER_FILL=1`). Played at Terror 250, 400 and 600, main against the branch. Kills a minute (the bot's), 2 seeds:

| Class | T250 main | T400 main | T600 main | Branch, T250 / T400 / T600 |
| -- | --: | --: | --: | -- |
| Barbarian | 2,639 | 2,238 | 1,738 | unchanged |
| Amazon | 1,297 | 1,147 | 1,073 | unchanged |
| Druid | 1,315 | 810 | 912 | within the seeds' noise |
| Paladin | 974 | 691 | 727 | unchanged (17 deaths at T400 and T600) |
| Necromancer | 1,332 | 758 | 646 | ×0.97 / ×0.99 / ×0.95 (6 seeds): unchanged |
| Sorceress | 1,012 | 731 | 475 | ×1.42 / ×1.58 / ×1.76 (1/40, 4 seeds at T400-600); clears T600 2 of 2 |
| Assassin | 461 | 272 | 280 | noise (×0.68-1.03), never clears T250 |

- **The Sorceress, by her masteries' share** (4 seeds): T400 ×1.40 / ×1.58 / ×1.63 and T600 ×1.60 / ×1.76 / ×1.86 at none, 1/40 and 1/20. At T600 she goes from last (475) to the Paladin's and the Druid's (813). In the arena ladder's Terror 1, with mid gear, her Meteor goes from 1.90× the median kills to 2.11× at 1/40 (2.32× at 1/20), pinned in `tests/ladder.test.ts` OPEN with the Javazon's and Poison Nova's boss damage, which the median's rise put under half.
- **The Necromancer doesn't move:** his deep damage is Corpse Explosion (a share of the corpse's life) and Revive (the monster's own blow), which gear doesn't raise in D2 either. Revive's fix holds him at T600 (×0.95 against ×0.84 without it, 6 seeds). He dies 4 times a run at T600: his limit there is survival more than damage.
- **The Assassin is the class that fails:** with the same Forge she kills 230-460 a minute at every tier and clears none. At T250 she deals as much as the Sorceress and the Necromancer (137B against 170-176B in 24 minutes), but on few monsters: her blows go to the toughest in reach. The bot also plays her at 0.5-0.7 of her live players' pace. None of the branch's changes reach her martial build. Open: kicks from the boots' kick damage (HOR-7541, which needs armor.txt's kick columns in the extraction), Phoenix Strike's growth and the charge-ups' flat ×1.5 pace against D2's full synergies, and trap bases beside their evolutions (HOR-7542).

## The Necromancer and the Assassin, measured (10 Nov)

The owner, 10 Nov: the masteries at 1/20, then the Necromancer and the Assassin. Read on the max-Forge heroes (`hero-damage.ts`), the arena's skill ladder at Terror 1 (`balance:ladder -- skills`) and each skill's growth with gear's +skills (`skills.ts` softScale and partGrowthOf, a plain hero):

| Skill | ×, +10 | ×, +20 | ×, +40 |
| -- | --: | --: | --: |
| Meteor | 4.7 | 8.5 | 15.9 |
| Poison Nova | 5.6 | 10.3 | 19.8 |
| Bone Spirit, Bone Spear, Teeth | 3.3 | 5.6 | 10.2 |
| Revive, Raise Skeleton | 10.4 | 20.4 | 40.4 |
| Raise Skeletal Mage | 4.4 | 10.1 | 28.7 |
| Fire Golem | 3.5 | 6.0 | 11.0 |
| Clay Golem (before) | 2.1 | 3.3 | 5.5 |
| Phoenix Strike's blow (its three charges) | 2.5 (5.8-7.4) | 4.0 (10.8-14.3) | 7.0 (20.8-28.0) |
| Claws of Thunder's, Blades of Ice's release | 5.9-7.3 | 11.0-14.0 | 21.2-27.4 |
| Dragon Talon, Claw, Tail, Flight | 3.6 | 7.7 | 20.7 |
| Lightning and Death Sentry | 5.2 | 9.7 | 18.5 |
| Blade Fury, Blade Shield | 3.2 | 5.4 | 9.9 |
| Fanatic Zeal, Frenzy | 2.5 | 4.0 | 7.0 |

- **The Necromancer needs no more damage.** With the Forge maxed he kills 1,230-1,480 a minute at Terror 250, more than the Paladin and the Sorceress, and 550-720 at Terror 600, the Paladin's 727. At Terror 1 with mid gear his three builds already top the ladder (2.0-2.2× the median). His bone spells grow slowest of his skills with +skills (×5.6 at +20), but that's D2's own curve (skills.txt Bone Spear 40, +16 to +49 a level). His live gap is his players' gear (the deepest four hold +11 to +39 all skills, 4-31 a tree, against the Sorceresses' +20 to +63) and his survival: one-shots of 30,000 against 7,400 life at Terror 400-600.
- **Changed: Clay, Blood and Iron Golem on D2's curve** (HOR-7543, `d2Damage.ts` D2_DAMAGE_COLUMNS): Clay Golem's skills.txt damagepercent, +35% a level, so it grows ×4.7 at +20 where its card's line gave ×3.3. Blood and Iron Golem evolve from it and grow as its row does.
- **The Assassin's skills are D2's, and grow with gear.** Her kicks grow ×7.7 at +20, Phoenix Strike's charges ×11-14, her sentries ×9.7, as much as the Sorceress's spells. At Terror 1 Phoenix Strike alone deals 0.37 of Meteor alone, near D2's 0.43 between their missiles' columns at 20 points (768 against 1,796). Her gap at depth is what her gear multiplies: her charges take her elemental power plus her physical pool, never her weapon (as in D2), and the deepest Assassins hold -10 to -50% enemy resistance where the Sorceresses hold -275 to -470%. With the Forge maxed she still deals a third to two fifths of the other classes' damage at Terror 400-600 (162-309B a run against 420-1,060B), and seldom dies.
- **Her traps, the owner's questions:** evolving doesn't lose power. A Death Sentry deals at least what a Lightning Sentry does (468k against 424k a second at Terror 1, and its corpse blasts, a share of the corpse's life, grow with the tier), and the evolution keeps its base's synergy at full. Keeping Lightning Sentry beside it (HOR-7542) adds nothing: the five traps are shared, so a Lightning Sentry takes a Death Sentry's place. Five is D2's limit, and since 9 Nov the evolved sentries are laid as often as Charged Bolt Sentry at its top, shortened by her cast rate.
- **Open, for the owner:** what would lift her within the rules isn't a fix of something broken. The candidates are the Shadow Master fighting with her own skills as D2's does (a second body that grows with her +skills and gear), and the kicks on the boots' kick damage (HOR-7541, against the 4 Nov call to keep them on the claw's).

### A max-Forge trapsin (10 Nov)

The deepest live Assassin's max-Forge hero with the ladder's trap build (Death, Lightning and Charged Bolt Sentry, both Wakes, Fire Blast, Shock Web, Shadow Master, Mind Blast, Cloak of Shadows; her ten passives as they were) and her 305 Strength points put in Energy, which her traps' elements take. Once on her own gear, whose skill-tree lines raise her martial arts (traps at levels 32-39), and once with those lines moved to the Traps tree (levels 56-63). Kills a minute (two seeds, the bot):

| Tier | Martial (her build) | Trapsin, her gear | Trapsin, trap gear | Sorceress (max Forge) |
| -- | --: | --: | --: | --: |
| 250 | 263 | 34 | 54 | 511 |
| 400 | 232 | 14 | 24 | 558 |
| 600 | 195 | 5 | 9 | 608 |

- **Traps aren't her deep build:** a fifth to a twentieth of her martial kills, and she seldom dies either way. In the mid-gear ladder the two are even (Trapsin 0.91-1.0× the median, Martial 1.0-1.07×, Hell to Terror 60): the gap is all deep gear.
- **Why:** five sentries fire at most 4.2 shots a second together, D2's own pace (monstats trap-lightning aidel 15 and the shot's 15 frames), whatever her cast rate or gear. A shot takes her elemental power, which for a trapsin is Energy alone (+3 from 305 points; the Assassin has no elemental masteries in D2), with her own gear's -10% enemy resistance. Her martial charges take her physical pool besides (about 16), and her kicks her weapon. A Lightning Sentry's bolt at level 56 is 212k, a Sorceress's Lightning bolt at 84 is 509k with her masteries and -470% resistance behind it.
- **Death Sentry's corpse blasts don't carry her** as Corpse Explosion carries the Necromancer: 1-4% of her damage, as she kills too few to feed them.

### Past D2: her weapon in her elements, and her shadows with her skills (10 Nov)

The owner, 10 Nov: the Shadow Master rework, and "go past D2" for what her elements multiply with.

- **Her elements take her weapon** (`assassin.ts` ELEMENT_WEAPON_SHARE, 1): her charge-ups' releases and her traps multiply by her weapon's Attack Damage past its base (Player.weaponDamage), as her blades already take their share. Her traps also take her physical pool beside their elemental power, as her charge releases have since HOR-1156 (`trapPower`). Only the Assassin's: an item's sentry on anyone else deals as before.
- **Her shadows fight with her skills** (`shadowStrike`): D2's monstats list for both shadows (Fists of Fire, Claws of Thunder, Blades of Ice, Dragon Claw, Dragon Flight, Blade Fury), those of it she uses, at what her own last cast of each dealt: three claw blows charging, a finisher of hers (or the fourth blow) letting them go as one of her charge-ups does, then a volley of Blade Fury's blades. The Warrior at half, the Master at all of it (WARRIOR_SKILL_SHARE, MASTER_SKILL_SHARE). With none of the list (a trapper's) they fight as before.

The same max-Forge heroes, kills a minute (two seeds a tier, the bot). "ED tempered" puts each of her weapon's and shield's 20 tempers on their Enhanced Damage line, as the deepest Paladin's player did on Heaven's Light: the deepest Assassin never tempered her weapon, which did nothing for her charges. Her weapon's Attack Damage goes from ×5.1 to ×14.7 with it, the Paladin's ×88.

| Tier | Main | Weapon factor | + ED tempered | + Shadow Master | Trapsin, ED tempered | Others, max Forge (this branch) |
| -- | --: | --: | --: | --: | --: | -- |
| 250 | 315 | 464 | 860 | 1,083 | 599 | Paladin 974, Necromancer 1,270, Sorceress 1,437 |
| 400 | 279 | 514 | 752 | 823 | 351 | Paladin 690, Necromancer 737, Sorceress 1,258 |
| 600 | 234 | 289 | 332 | 747 | 373 | Paladin 727, Necromancer 616, Sorceress 877 |

- **The martial Assassin with her weapon tempered and her Shadow Master sits among the others** at every tier. The trapsin, at a fifth to a twentieth of her martial kills before, is now half to two thirds of them. The Shadow Master is worth ×1.1-2.2 to a martial build (the T600 pair is wide: 608 and 885). Two seeds a tier: read the ranges, not the means.
- **The mid-gear ladder** (Hell, Terror 1, Terror 60): Trapsin kills 0.91-1.00× → 1.45-1.49× the median, Martial 1.00-1.07× → 1.12-1.26×, Blade Fury 0.51-0.59× → 1.04-1.08×, all in the band. Her boss damage went over it (Martial 2.48-2.81×, Trapsin 2.02-2.10×), pinned in `tests/ladder.test.ts` OPEN as the melee Paladins' 4.5-5×.
- **Kept: an evolution never deals less than its base** (HOR-391). With the weapon in her traps, Death Sentry's corpse blasts (a share of the corpse's life, which takes none of it) no longer made up for its bolt, D2's 213 against Lightning Sentry's 218: its bolt now takes Lightning Sentry's, and the blasts' flat part takes her traps' power. Blades of Ice against Claws of Thunder is measured in a horde nine times tougher (was three), so it measures damage and not how far Claws of Thunder's bolts fly. A trapper's AUTO STATS now spends on Strength, which raises her traps through her physical pool.
