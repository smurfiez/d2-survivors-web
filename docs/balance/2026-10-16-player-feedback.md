# Player feedback, checked (build 20261016.12)

2026-10-16, on main ca61aea (build 20261016.12). A player sent seven claims. Each is checked here against the code and
measured, and none is taken for granted. This is verification only: no game code changed. The harness runs used two
throwaway barbarian plans in `tools/harness/builds.ts` (`wwleapfp`: Whirlwind, Leap, Find Potion first, then D2's WW
helpers; `wwleapnofp`: the same with Axe Mastery in Find Potion's slot). The damage tables, chest screenshots and idle
runs used scratch scripts. None of these were committed. The new matrices, all on ca61aea with 4 workers and 0
errors, were:

- Claim 6: `--classes sorceress,amazon --builds meteor,blizzard,bowazon --modes kite,god --difficulties
  nightmare,hell --runs 3 --equip --carry modest` (36 runs).
- Claim 7: `--classes barbarian --builds wwleapfp,wwleapnofp --modes kite,god --difficulties normal,hell --runs 3
  --equip --carry modest` (24 runs), and `--classes barbarian,paladin --builds frenzy,zealot --modes kite --runs 3
  --equip --to-act 3` (6 runs, for Act III checkpoints).

Baselines reused: `final-02bbdae` and `hor364-after/full`.

| # | Claim | Verdict |
|---|---|---|
| 1 | +skills on gear don't reach the Amazon's passives | **True**, and for every class |
| 2 | Unevolved skills out-damage their evolutions | **Partly**: about even with no +skills, then the base skill pulls away as +skills grow |
| 3 | An evolution should keep its base skill's +8 | **Partly**: it keeps gear's +skills and the synergies, but not the 8 learned levels |
| 4 | Auto level-up once only passives or attributes are left | **Partly**: no auto-pick exists; 7-11% of all level-up screens offer no real choice |
| 5 | The reward chest is hard to see; use the golden chest | **True**: it is drawn under everything; D2's sparkly chest exists but isn't used |
| 6 | Fire and cold Sorceresses deal almost nothing next to a bow Amazon in NM/Hell | **Partly**: not "almost 0" (5 of 6 Hell kiting runs killed Baal), but the Amazon kills 3-6x more in Hell, mostly through her gear's Attack Damage |
| 7 | Find Potion makes a WW/Leap Barbarian unkillable | **False** for Find Potion (it makes no difference); the Barbarian is very safe kiting, and WW/Leap do fight on their own, but he dies when idle like everyone else |

## 1. +skills don't reach passives: true, for every class

**What the code does.** Gear's +skills reach a skill only through `skillLevelBonus` (`src/game/skills.ts:12-15`):
+all, +element, +tree and +one-skill levels, added to the level a `SkillDef` is cast at (`skills.ts:35`) and shown at
(`skillDamage.ts:47`). Passives are `PassiveDef`s (`classes/kit.ts:131-143`). A passive's `apply(player)` runs once
for each level picked (`upgrades.ts:311`, `resume.ts:195`), and nothing ever applies it again for gear:

- `applyGear` (`src/game/items.ts:3382-3390`) adds +all skills and +tree skills to `player.allSkills` and
  `player.treeSkills`. Only `skillLevelBonus` reads those, and it only looks at skills.
- Single-skill mods like "+3 to Critical Strike" map to a game id only when that id is in `SKILLS`
  (`itemStats.ts:186-190`, `236-240`). Passive ids aren't there, so the mod has no effect and shows greyed. No
  unique or affix in the extracted tables rolls one for an Amazon passive anyway.
- The one exception is the Paladin's auras. `paladin.ts:375-385` adds "+N to <aura> (Paladin Only)", but **not**
  +all skills or +Offensive/Defensive Auras.

**How big it is.** The level-up tree holds the skills and passives below. A passive takes nothing from +skills:

| Class | Tree(s) gear's +tree affixes raise | Skills on it | Passives (no +skills) |
|---|---|---|---|
| Amazon | Passive and Magic Skills (Acrobat's, Gymnast's, Athlete's) | Valkyrie only | Critical Strike, Penetrate, Pierce, Dodge, Avoid, Evade, Decoy, Inner Sight, Slow Missiles |
| Barbarian | Masteries | **none** | all six masteries, Iron Skin, Increased Stamina/Speed, Natural Resistance, Find Potion/Item |
| Paladin | Offensive Auras, Defensive Auras | **none** | all 20 auras (only single-aura mods reach them) |
| Sorceress | - | - | Fire/Cold/Lightning Mastery, Warmth, Enchant, Energy Shield |
| Necromancer | - | - | Bone Armor, Bone Wall, Lower Resist, Skeleton/Golem Mastery, Summon Resist |
| Druid | - | - | Lycanthropy, Feral Rage, Rabies, Hunger, Fire Claws, Cyclone Armor, Raven, Spirit |
| Assassin | - | - | Claw Mastery, Weapon Block, Quickness, Fade, Venom |

So "+3 to Masteries" does nothing at all for a Barbarian, and neither do "+3 Offensive Auras" or "+3 Defensive Auras"
for a Paladin. "+3 Passive and Magic Skills" raises only the Amazon's Valkyrie. On top of that, the character screen
tells the player the opposite. Each tree's line reads "+N" with the hint "Levels gear adds to every … skill"
(`heroStats.ts:96-103`), so a Barbarian wearing +3 Masteries sees "Masteries +3".

**Recommendation (D2: +skills raise passives too, past their max).** Count each passive's level as learned plus
`allSkills`, plus `treeSkills[tree - 1]`, plus `skillLevels[id]`. Then re-run its effect when gear changes: make
`apply` level-based and idempotent (`apply(player, level)` from a clean base), or keep a per-passive "gear levels
applied" count and apply the difference. This needs each passive to know its D2 tree (most passives have no `tree`
today) and the chance-based ones to keep their caps (`MOST_EVASION` already caps Dodge/Avoid/Evade). Paladin auras:
add `allSkills + treeSkills` in `auraLevels`. **Size: M** (one mechanism in upgrades/items, about 70 passives given a
`tree`, idempotent applies). Quick win, **S**: make the character screen's tree hint true by counting only what it
raises, or naming passives as excluded.

## 2. Unevolved skills out-damage their evolutions: partly true

**Why.** An evolution is one level (`maxLevel: 1`). A chest sets it to level 1 in place of its maxed base
(`upgrades.ts:349-350`). Gear's +skills raise an evolution by `evolvedBoost(l) = 1 + 0.15 (l - 1)`
(`classes/kit.ts:214-215`), which is linear, +15% a level. A base skill past its max keeps growing on all its axes
at once, for example Multiple Shot: arrows `3 + l` (`amazon.ts:50`), damage `12 + 5 (l - 1)` (`:51`), cooldown
`1.3 × 0.94^(l-1)` (`:343`). That's about +25-35% a level, compounding (the comment at `kit.ts:123-124` says as much:
"its own 8 levels already multiply what it deals many times over"). The evolutions' flat numbers were tuned to match a
maxed base with no +skills, so the two cross as soon as gear adds levels.

**Measured** (`tests/castWorld.ts`: one cast through `updateSkills` against still dummies, divided by the cooldown. Each
evolution is at level 1 with its base's synergies, and each base at 8, both with +0/+3/+6 to all skills). "Shown" is
the character screen's per second (`skillDamage.ts`). "Crowd" is 81 dummies 30 px apart in front of her:

| Base (8) → evolution (1) | shown +0 | shown +3 | shown +6 | crowd +0 | crowd +3 | crowd +6 |
|---|---|---|---|---|---|---|
| Multiple Shot → Strafe | 0.98x | 0.70x | 0.51x | 0.98x | 0.70x | 0.51x |
| Lightning Bolt → Lightning Fury | 0.76x | 0.52x | 0.36x | 0.68x | 0.53x | 0.41x |
| Cold Arrow → Ice Arrow | 0.97x | 0.57x | 0.42x | 0.97x | 0.57x | 0.42x |
| Exploding Arrow → Immolation Arrow | 1.19x | 0.80x | 0.54x | 1.78x | 0.88x | 0.50x |
| Guided Arrow → Widowmaker | 1.05x | 0.72x | 0.51x | 6.0x | 4.2x | 2.9x |
| Jab → Fend | 0.33x | 0.29x | 0.24x | 3.3x | 2.9x | 2.4x |
| Power Strike → Charged Strike | 1.10x | 0.98x | 0.83x | 5.0x | 3.9x | 3.8x |
| Poison Javelin → Plague Javelin | 1.47x | 1.00x | 0.69x | 8.0x | 7.0x | 5.9x |
| Ice Arrow → Freezing Arrow (both evolved) | 0.59x | 0.59x | 0.59x | 13.9x | 13.9x | 13.9x |

Absolute, crowd, +6: Multiple Shot 2,251/s against Strafe 1,140/s, and Lightning Bolt 10,542/s against Fury 4,309/s.

So it holds for the bow and lightning lines that a bow Amazon plays: Strafe, Lightning Fury and Ice Arrow lose to
their own base once she has +3, and lose by half at +6. Fury loses even at +0 in a crowd: Lightning Bolt pierces
everything in its line (`pierce: 99`) and fires 3 javelins at level 8. With the three +1 tree picks a full build gets
(`upgrades.ts:113`) and her gear, +3 to +6 is ordinary late: claim 6's Hell Amazons wore +5 to all skills and
+2 to a tree by Act V. The evolutions with area damage
(Plague, Freezing Arrow, Widowmaker, Charged Strike, Fend) still win in a crowd. But the character screen counts only
the main hit for all of them, so it shows them losing from +3 on, which is what a player reads. Other classes, single
target at +6: Teeth → Bone Spear 0.38x, Ice Blast → Glacial Spike 0.22x, Twister → Tornado 0.74x. Most others hold.

The chest evolves a ready skill without asking (`upgrades.ts:342-350`). A geared player loses damage on a "reward" and
can't refuse it, except by never taking the catalyst passive.

**Recommendation.** Give the evolution its base's growth: scale an evolution at level `1 + b` by its base's growth
from `maxLevel` to `maxLevel + b`. That is, `evoHit(l) = evoFlat × baseRate(maxLevel + l - 1) / baseRate(maxLevel)`,
with `baseRate` the base's per-second damage curve at a fixed hero. Then an evolution never falls behind what it
replaced, whatever the gear. That's the design's own rule ("the evolution never deals less than what it replaces",
`amazon.ts:102-104`). A kit helper `evolvesLike(baseId)` in place of `evolvedBoost` keeps it to one line per
evolution. Also count the area parts in the screen's numbers (`damage().hits` for forks, chains and bursts) so that
"Per second" isn't misleading. **Size: M** (helper plus about 40 evolutions across 7 classes, `castWorld` tests per
class, a balance matrix after).

## 3. Should an evolution keep the base's +8? Partly

What an evolution keeps now:

- **Gear's +skills:** yes. `skillLevelBonus` is added to its level 1 (`skills.ts:35`). But at +15% a level, as above,
  not at its base's rate.
- **Synergies:** yes. `listSynergies` copies the base's synergy sources onto the evolution, at the evolution's own
  per-level rate (`skills.ts:80-92`). Lightning Fury takes Lightning Bolt's sources at Fury's 1%, not Bolt's 3%. The
  evolved base still counts as `maxLevel` hard points for other skills' synergies (`hardLevel`, `skills.ts:98-104`).
- **The +1 tree picks:** yes (they are `treeSkills`).
- **The base's 8 learned levels:** no. The chest resets the slot to level 1 (`upgrades.ts:350`). Those levels only
  live on as the evolution's flat numbers, which were tuned to equal a maxed base at +0.

D2 has no evolutions. Its nearest analogue is a tree's next skill with synergies from the earlier one, and there every
skill gets every +skill at its own full per-level rate. The design's stated rule is that an evolution never deals
less than what it replaces. So "transfer the +8" is the wrong mechanism (an evolution at level 9 would double count,
since its flat numbers already stand for the 8 levels). The right fix is claim 2's: grow with +skills at the base's
rate. **Size: same change as 2.**

## 4. Auto level-up once only passives or attributes are left: partly true

**What happens now.** Every level gained pauses the run on a three-card screen (`Game.ts:1509-1551`); nothing is ever
picked for the player. When the pool of skills and passives is empty, `rollChoices` fills the hand from `sinkChoices`
(`upgrades.ts:243-264`): +5 to one of the four attributes, or +1 to a held tree (at most 3 per tree, `MAX_TREE_PICKS`).
Once the tree picks run out, every screen is 3 of the 4 attributes. HOR-352's header says "Build complete" over them.

**How often** (`picks` in the matrix records, one screen per level; `final-02bbdae`: 42 Normal full runs, and
`hor364-after/full`: 48 Nightmare/Hell full runs):

| | screens/run | with a new or levelled skill | passives and sinks only | attributes/trees only | attributes only |
|---|---|---|---|---|---|
| Normal (final-02bbdae) | 58 | 84% | 9% | 7% | 6% |
| NM/Hell (hor364-after) | 61 | 79% | 10% | 11% | 9% |

Once the first sink-only screen comes (median minute 26 on Normal, 20 on NM/Hell, in runs that end around minute
34), **every** later screen is one (median share 1.00). That's about 1-1.2 screens a minute of the late game. By
class: Druid 23-25% of all his screens, Assassin 12-21%, Amazon 4-9%, Barbarian 6%. The Necromancer, Paladin and
Sorceress almost never fill their build within a run. A continued run (HOR-375) adds slots, which restarts the pool.

**Recommendation (D2-faithful).** D2 doesn't pause on a level-up. It banks stat points, and the player spends them
when he likes (the "Level Up" button). So don't pause for a hand that holds only attributes (and trees): bank the
pick, as an unspent point the player spends from the character screen or a HUD button. Optionally add an "auto-assign"
setting that puts it on the build's last-picked attribute. Keep the screen for anything with a skill or passive in it.
**Size: S** (a branch in `offerLevelUp` and a counter, a button on the character screen, `runSave`/`resume` keeping
the count).

## 5. The reward chest is hard to find; use the golden chest: true

**How chests look now.** Every chest (champion pack, super unique, act boss: `combat.ts:401-404`) is D2's Large Chest,
objects.txt `L1`, extracted as `items/chest-NU` (`tools/extract-items.ts:21`), and drawn by `floorLook`
(`pickups.ts:116-119`). It has no light, no glow, no label and no animation until it opens. It lies at
`GROUND_Z + 10` (`pickups.ts:207`), under every unit, corpse and skill effect. D2 itself sorts objects with units by
their feet. Its only aid is an orange square on the automap (`automap.ts:147`). The act boss's chest looks the same
as a champion's.

**Does a golden chest exist?** In D2, yes; in this game, no. D2 1.14's objects.txt has a **sparkly chest**, `yf`
(row 397, "sparklychest"). It's the only chest with a light, `Lit0=12`, and it
plays a 4-frame operate sequence. There's also a "specialchest", `6u` (row 455). Both have their NU/OP/ON COFs in the
MPQs. Nothing extracts or uses them.

**Measured** (scratch script: a god Sorceress at level 1 with Nova and Frost Nova at 8, the horde left to pile up for
20 s, three chests dropped 90-280 px from her, the screen at 1280x720 res 1). Visible share is the chest's pixels that
show in the busy frame, against its silhouette with the field hidden. Colour gap is the RGB distance between the
chest's shown pixels and a 30 px ring round it:

| Scene | Monsters on screen | Visible share (3 chests) | Colour gap |
|---|---|---|---|
| Act V, Arreat Plateau (snow) | about 20 | 0.93, 0.38, 1.00 | 185-208 |
| Act III, Lower Kurast | 54 | 0.73, 1.00, 0.74 | 15-30 |
| Act IV, City of the Damned | 68 | **0.25, 0.48, 0.84** | **10-52** |

On a dark floor (Acts II-IV, the cellars and tombs) the brown chest is within 10-50 RGB of the ground round it. In a
crowd, monsters and their corpses cover half to three quarters of it, because everything draws over it. On snow it
stands out, even when covered. The player's "2 novas" case matches the Act IV row: the rings and bolt flashes sit on
top of it.

**Recommendation.** (a) Extract D2's sparkly chest (`yf`, with its light radius) and use it for the act boss's chest,
or for all of them. That's D2's own "this one is special" chest. (b) Whatever the art, draw chests as D2 draws
objects: sorted by y with the units (`zIndex` by y), not under the floor layer. Also give a chest the light D2 gives
`yf` (`lighting.ts`). (c) Optional: a small label or minimap mark brighter than orange. **Size: S** for (b) and the
light; **S-M** for (a) (one more object in `OBJECTS`, its OP/ON sequence, a re-extract, nothing committed from
Blizzard).


## 6. Fire and cold Sorceress against a bow Amazon in Nightmare and Hell: partly true

**Measured.** I ran a fresh matrix: `matrix.ts --classes sorceress,amazon --builds meteor,blizzard,bowazon --modes
kite,god --difficulties nightmare,hell --runs 3 --equip --carry modest` (36 runs, 0 errors, full runs). The hero wears
what she finds, starting from the modest carried kit. Kills a minute, median of 3 runs per act:

| Build | Mode | NM I-V | Hell I-V | Hell Baal | Hell's main damage |
|---|---|---|---|---|---|
| Amazon bowazon | kite | 331 / 726 / 954 / 985 / 937 | **434 / 732 / 943 / 1105 / 1115** | 3/3, ~32 min | Widowmaker 43%, Magic Arrow 20%, Freezing Arrow 18%, Strafe 11% |
| Amazon bowazon | god | 83 / 580 / 816 / 909 / 808 | 448 / 708 / 833 / 859 / 743 | 3/3 | |
| Sorceress meteor (fire) | kite | 346 / 381 / 516 / 380 / 337 | **139 / 231 / 325 / 296 / 183** | 3/3, 34-38 min | Meteor 38%, Chain Lightning 22%, Static Field 12%, Inferno 10% |
| Sorceress meteor (fire) | god | 426 / 503 / 490 / 445 / 444 | 124 / 324 / 371 / 314 / 189 | 3/3 | |
| Sorceress blizzard (cold) | kite | 292 / 321 / 443 / 389 / 342 | **45 / 226 / 191 / 327 / 190** | 2/3 (one died in Act III) | Blizzard 36%, Frost Nova 17%, Chain Lightning 16%, Meteor 12% |
| Sorceress blizzard (cold) | god | 292 / 364 / 535 / 455 / 353 | 249 / 250 / 365 / 377 / 210 | 3/3 | |

So it's not "almost 0": every fire and cold run but one killed Baal in Hell. But the gap is large and it grows with
the difficulty and the act. On Nightmare the Amazon kills 1.3-2.8x what the Sorceress kills. In Hell it's 3-6x (Act
V: 1,115 against 183-190 a minute), and she reaches Baal 3-6 minutes sooner. Even with "pure" plans, a third to a half
of the Sorceress's Hell damage comes from lightning she filled in (Chain Lightning, Static Field), because her own
element stalls.

**Why: three causes, biggest first.**

1. **Gear scales attacks far more than spells.** `attackPower = power × weaponDamage` (`combat.ts:109-111`). Attack
   Damage from all worn items is summed (`items.ts:3226-3230`), and the sum multiplies every weapon skill
   (`items.ts:3392`). It comes from the weapon's own damage (`6√avg`, `items.ts:383-392`), its Enhanced Damage, and
   flat added damage on any slot, through the same square root (`items.ts:3243-3266`). In Act V of Hell, the kiting
   Amazon in run 2 wore a unique Phase Blade (+172%), two rings (+32.9% each), an amulet (+36%) and boots (+26.8%):
   **+301%, x4.0 on every arrow**, evolutions included, plus +5 all skills and +2 to a tree. Run 3 had +252% (x3.5)
   and run 1 had +64%. The Sorceresses wore a caster weapon (+19-26% damage), +2 to +5 skills, Energy (+1% a point)
   and Faster Cast Rate. All told that's roughly x2 on her nukes, against the Amazon's x4 before her own +skills. For comparison, take the same
   difficulties without `--equip` (`hor364-after/full`: smart, modest kit). There, Hell kiting Amazon ran 446 / 470 /
   525 / 412 / 337 and Sorceress 203 / 273 / 285 / 230 / 158. Wearing what she finds lifted the Amazon's Acts III-V
   1.8-3.3x and the Sorceress's 1.1-1.2x. (The builds differ between the two matrices: bowazon/meteor/blizzard here,
   smart there.)
2. **Her nukes are evolutions, so +skills barely move them.** Meteor (Fire Bolt → Fire Ball → Meteor) and Blizzard
   (Ice Blast → Glacial Spike → Blizzard) take +15% a +skill (claim 2). Her +3 is about x1.45, against the Amazon's x4.
3. **Hell's immunities fall on her elements** (catalog Hell resist 100 or more, by Hell variants of each act's roster):
   fire 18-28%, cold 19-31%, physical 0-7%. That's why both stall in Hell's Act I (45-139 a minute against the
   Amazon's 434). D2 gives casters the same problem, which is why D2 sorceresses play two elements.

The difficulty's ResistPenalty (`difficulty.ts:153`, `176`: -40, -100) lowers the **hero's** resistances
(`combat.ts:237`). It costs the Sorceress survival (her deaths: 4 in 3 Hell blizzard kiting runs, 0 for the Amazon),
not damage.

**Recommendation (D2).** D2 balances casters' gear with +skills that raise a spell's damage at its full per-level
rate (a D2 Meteor gains about 8% a level), plus -enemy resistance. Do two things. (a) Claim 2's fix: evolutions grow
with +skills as their base does. That alone gives a +3 Sorceress roughly x2 on Meteor and Blizzard, and it's the fix
that matters. (b) Leave Attack Damage as it is: flat damage on jewellery is D2's, and the square root already tames it.
Leave the immunities too: they're D2's, and the plans already make her play a second element. After (a), re-run this
matrix. If Hell fire and cold still trail the bow Amazon by more than about 2x, tune the evolutions' flat numbers.
**Size: M**, already counted in claim 2, plus one matrix.

## 7. Find Potion makes a WW/Leap Barbarian unkillable: false for Find Potion; the Barbarian is tanky, and WW/Leap do move him on their own

**Find Potion's numbers.** Here it's a passive: every slain monster has a 1% chance a level, so 5% at its max of 5,
to leave a healing potion. No more than 4 lie about at once (`barbarian.ts:177-179`, `989-992`). A potion heals a
flat 30 life (`belt.ts:9`, `pickups.ts:453`). At full life it goes into the belt instead. D2 1.14 (skills.txt Find
Potion, `dm12` from Param2 = 100) is an *active* skill used on one corpse at a time, at the cost of an attack and 2
mana. Its chance is 15% at level 1, 50% at 5 and 85% at 20, with a 10% chance of a rejuvenation (Param4), and the
potion grows with the character's level. So here it fires far less often a corpse than D2's, but on every kill and
for free. On Normal's Act III a WW Barbarian kills 280-450 a minute, which is at most 14-22 potions, 420-675 life a
minute if he picks all of them up. That's about 5% of his Act III life (520-690) a potion, and about 1.4% of his Hell
life (2,100-2,300).

**Measured, kiting** (`matrix.ts --classes barbarian --builds wwleapfp,wwleapnofp --modes kite,god --difficulties
normal,hell --runs 3 --equip --carry modest`, 24 full runs, 0 errors). The two plans are the same Whirlwind + Leap
plan, one with Find Potion and one with Axe Mastery in its place:

| | Baal kills (kite) | deaths | lives/min I-V (kite, median) | k/min I-V (kite) | belt drinks |
|---|---|---|---|---|---|
| WW/Leap + Find Potion, Normal | 3/3 | 0 | 0.12 / 0.07 / 0.05 / 0.14 / 0.05 | 142 / 278 / 357 / 306 / 254 | 0 |
| WW/Leap, no Find Potion, Normal | 3/3 | 0 | 0.11 / 0.05 / 0.04 / 0.14 / 0.07 | 224 / 309 / 396 / 385 / 303 | 0 |
| WW/Leap + Find Potion, Hell | 3/3 | 0 | 0.39 / 0.07 / 0.03 / 0.05 / 0.03 | 143 / 336 / 444 / 364 / 276 | 0 |
| WW/Leap, no Find Potion, Hell | 3/3 | 0 | 0.31 / 0.09 / 0.06 / 0.09 / 0.10 | 171 / 291 / 573 / 457 / 369 | 1 |

God mode: 12/12 Baal kills for both. Without Find Potion he dies no more often, takes no more, and kills 10-30% more
(Axe Mastery in its slot). His safety is the class, not the potion. In Hell he carries **2,100-2,300 maximum life
against the Amazon's 940-990 and the Sorceress's 620-750** (claim 6's matrix), and lives/min stays at 0.03-0.10 late.
On Normal's Act III (this matrix and the controls below) he has 520-690 life, a Frenzy Barbarian 550-680, and a
Zealot Paladin 300-350. So he takes D2's Barbarian share of life (Vitality, Iron Skin, Battle Orders), and 0 deaths
in 12 kiting runs for him matches what HOR-384 measured for melee at a keep of 40.

**Auto-play.** HOR-372 (4e72d80) made steering always win. But standing still, Whirlwind still carries him through
the toughest monster within 320 and 90 past it (`whirlCourse`, `barbarian.ts:611-625`). A standing Leap jumps him
onto the nearest pack, and Leap Attack onto the toughest monster (`leapSpot`'s `standing`, `barbarian.ts:705-710`).
Both happen only while monsters are near. So yes, an idle WW/Leap Barbarian fights and moves on his own, by design.
Is he unkillable that way? I took the matrix's Normal Act III checkpoints and played Act III only with the steering
frozen at zero (`kite.ts --from-act 3 --to-act 3 --equip --init` freezing `input.moveVector`, scratch): **no**.

| Idle from Act III's start (Normal) | survived Act III | died after (min) | kills/min |
|---|---|---|---|
| WW/Leap + Find Potion (6 runs) | 2/6 | 2.4, 2.8, 4.2, 2.3 | 219-458 |
| WW/Leap, no Find Potion (6 runs) | 0/6 | 0.5, 0.5, 2.5, 3.0, 2.2, 2.4 | 115-290 |
| Frenzy Barbarian (3) | 1/3 | 1.2, 2.2 | 189-458 |
| Zealot Paladin (3) | 1/3 | 0.6, 4.6 | 234-470 |

The Find Potion idle runs did better, but they started from better-geared checkpoints (worth 286-428 against
119-215), and the two that lived are both run 1's, the best-geared. Survival here follows gear, not Find Potion.
Every class's idle hero dies within minutes. Caveat: restoring a Barbarian checkpoint loses about 30% of his life and
his masteries ("restored stats differ: maxLife 533 → 366, damageTaken 0.40 → 0.65, mastery.physical 2.16 → 1.43").
The Paladin's restore is exact. So every idle Barbarian run here starts weaker than the run it came from. That's a
harness or restore bug worth its own look, and it may touch resumed saves (`resume.ts`), which share the replay.

**Recommendation.** No change to Find Potion's power is needed. To be closer to D2: keep the passive form, which suits
a survivors game, but make the potion D2's, its size by character level as D2's Find Potion picks it, with a 10%
chance of a rejuvenation. That makes it *stronger* late, not weaker, so do it only with a matrix to check. **Size: S.**
Separately, look into the Barbarian checkpoint restore that loses life and masteries. **Size: S-M** (investigate
first).

## What to do, in order

1. **Evolutions grow with +skills at their base's rate** (claims 2, 3, 6). This is the one change behind three
   claims, and the design's own rule. **M.**
2. **+skills reach passives**, with Paladin auras also taking +all and +tree, and the character screen's tree lines
   telling the truth meanwhile (claim 1). **M** (the screen text alone: **S**).
3. **Chests drawn with the units and lit; D2's sparkly chest for the act boss's** (claim 5). **S** to **S-M**.
4. **Don't pause on attribute-only level-ups**: bank them as D2's stat points (claim 4). **S.**
5. **Barbarian checkpoint restore** loses about 30% of his life and his masteries: investigate (found while checking
   claim 7). **S-M.**
6. Find Potion: no change needed. If wanted, use D2's potion tiers. **S.**
