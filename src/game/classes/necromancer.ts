// The Necromancer: bone, poison, curses and the raised dead. Built like classes/sorceress.ts; docs/reference/adding-a-class.md.
//
// His three D2 trees, auto-cast:
//  - Poison and Bone: Teeth evolves into Bone Spear (with Bone Wall, D2's bone synergy) and Bone Spear into Bone
//    Spirit (with Bone Armor), the tree's own prerequisite chain. Corpse Explosion blows up the monsters that just
//    died, one a cast and for a share of their life like in D2. Poison Dagger evolves into Poison Explosion (with
//    Faster Cast Rate: the dagger becomes a spell), which bursts a corpse into a cloud of poison, and that into Poison Nova (with Lower
//    Resist, the curse D2's Poison Nova builds lean on; both level 30, so neither waits on the other), D2's own
//    order and D2's own synergies (each of the three raises the other two). Bone Prison
//    raises D2's four pieces of bone wall (classes.json units bonePrison1–4, the monsters Diablo's prison is made of)
//    round the toughest monsters near him, elites and bosses too, and holds them there.
//  - Curses: each lands on a pack (the act boss or a super unique first, for those worth hanging on one) with its
//    states.txt overlay over their heads (afflictions.ts draws them, each held one's in turn, HOR-5980; what they do is
//    kept here). Each of his different curses holds on a monster at once, where D2 holds one (HOR-1110, the user's call), but Amplify Damage and
//    Decrepify, one line, are one or the other. Amplify Damage takes D2's 100% off their physical resistance and evolves into Decrepify (with Faster
//    Run/Walk: 50% off, and slowed and weakened too); Lower Resist, a passive, D2's off every monster's fire, cold,
//    lightning and poison (combat.ts resistance: a fifth of either on an immune, HOR-449). Weaken blunts their blows,
//    Iron Maiden turns their blows back on them, Life Tap heals him from what he and his summons take out of them, and
//    Dim Vision blinds them to him past arm's reach. Terror puts them to flight. Dim Vision evolves into Confuse (with
//    Telekinesis: they fight each other) and Confuse into Attract (with Vitality: the pack turns on one of its own),
//    D2's own Dim Vision → Confuse → Attract line. The ones that move
//    monsters steer them as the Barbarian's Howl and the Assassin's Cloak of Shadows do (Enemy.heading; archers and
//    casters keep their distance anyway).
//  - Summoning: Raise Skeleton and Raise Skeletal Mage raise his classes.json summons (from fresh corpses when there
//    are some, as D2 needs), capped by level; Skeleton Mastery evolves the skeletons into Revive, an army that also
//    raises the slain monsters themselves. Clay Golem evolves into Blood Golem (with Golem Mastery: its blows heal him),
//    Blood Golem into Iron Golem (with Summon Resist: D2's makes it from an item and gives it Thorns, so what strikes
//    it is hurt back) and Iron Golem into Fire Golem (with Golem Mastery again), D2's four golems in D2's order.
//    Summon Resist is a passive: his summons shrug off part of what elemental and poisonous blows do to them.
//  - Synergies are D2 1.14's own (HOR-133, as the Sorceress's in HOR-121): skills.txt EDmgSymPerCalc's par8 for the
//    bone and poison spells, every source in his kit, Bone Wall's passive levels too. Corpse Explosion has none in
//    D2. Those that aren't damage stay out: Bone Armor's absorb and Bone Wall's and Bone Prison's life from each
//    other, and the golems' life, attack rating and defence from each other. The one golem damage synergy, Fire
//    Golem's for Clay and Blood Golem, comes from their own evolution, and isn't listed.
// Summons live in minions.ts and poison and curses in afflictions.ts; his update() runs both every frame, keeps track of
// the corpses the fighting leaves, and runs what his curses and bone prisons do.
import { sumState } from '../checksum.ts';
import { monsterLook, summonLook } from './art.ts';
import { turnedShare } from '../summonBodies.ts';
import { d2Petmax, lifeShare } from '../summonCount.ts';
import { modeAnim, swayed } from '../enemies.ts';
import { mill, newMill, type Mill } from '../mill.ts';
import { SimMath } from '../simMath.ts';
import { cosmeticRandom } from '../cosmeticRandom.ts';
import { simRandom } from '../simRandom.ts';
import { Graphics, Sprite } from 'pixi.js';
import { play } from '../audio.ts';
import { BLUNT_FLOOR, bluntBlows, poison, curse, uncurse, updateAfflictions } from '../afflictions.ts';
import { lastWaveElite } from '../field.ts';
import { DAMAGE_PER_D2, LIFE_PER_HP, type Attack, type MonsterType } from '../bestiary.ts';
import { damageArea, damageEnemy, damageShare, dealAs, enemiesWithin, isTarget, nearestEnemies, noteLowering, power, spellPower, splitHit, type Caster } from '../combat.ts';
import { GROUND_Z, MAX_RADIUS } from '../config.ts';
import { aiCurseLength, type Difficulty } from '../difficulty.ts';
import { flash, fresh, rotateVelocity, schedule, shoot, spawnMissile, spawnZone, spendRemains } from '../effects.ts';
import { castOption } from '../skillMods.ts';
import { killMinion, minionsOf, refreshMinion, retireStale, spawnMinion, updateMinions, type Minion, type MinionDef } from '../minions.ts';
import { missileDirection } from '../missiles.ts';
import { auraBlow } from '../monsterAuras.ts';
import { animFrame, d2Direction, type Anim, type AnimSet } from '../sprites.ts';
import type { Blow, Corpse, Element, Enemy, EnemyKind, EnemyRank, Player, Projectile, World } from '../types.ts';
import { castingFromCharge, castingFromGear, d2Level, gearD2Level, isGearCast } from '../gearHooks.ts';
import { absorbLayers, layered, setAbsorb } from '../absorbs.ts';
import { LIFE_SCALE } from '../life.ts';
import { prisonSpots } from '../bonePrison.ts';
import { monsterLevel } from '../experience.ts';
import { tierBossLevel } from '../terror.ts';
import { agree, angleTo, AROUND, decay, defineClass, diminishing, dmShare, evolvedScale, linear, plural, TARGET_RANGE, toughestOf, upTo, volley } from './kit.ts';
import { lureAt, lureReach, lureTime } from './lure.ts';
import { d2Average, d2LevelScale, gearD2Levels } from './d2Damage.ts';
import { asFireBolt, FIRE_BOLT_LIFE, FIRE_BOLT_SPEED, manaRecharge } from './sorceress.ts';
import { kept } from '../monsterBank.ts';
import { keepPlainOffHero } from '../offHero.ts';

// ——— Teeth by D2 1.14's skills.txt and missiles.txt (HOR-264) ———
// D2's Teeth is the Necromancer's Charged Bolt: the same 13-frame SC cast, the same mana (6, +1 a level, manashift 7:
// 3 + 0.5 a level, as Charged Bolt's 24, +4, manashift 5), a fan of missiles that each die on their first hit
// (missiles.txt teeth CollideKill). Here it was tuned for a survivors pace: 1 + l teeth (2 at level 1, 9 at 8) of 12 to
// 33 damage, where D2's throws 2, +1 a level, of 4-8 magic (+2..5 and +2..6 a level, HitShift 7). At the D2 level a
// level here is worth (gearHooks.ts d2Level) that is 4 teeth at level 1 and 21 at 8, each at D2's ratio to Fire Bolt
// (0.67 times at 3 points, 0.51 at 20). A cast dealt 0.43 of D2's ratio at level 1 and 0.57 at 8, and the bone
// Necromancer, who has Teeth alone until Bone Spear, killed 51-91 monsters a minute in Act I in god mode, where the median
// class kills 167 (HOR-216's matrix). Now, as Charged Bolt (sorceress.ts, HOR-224):
//  - Teeth a cast: calc1 min(ln12, 24), Param1 2 and Param2 1 a level more: 4 at level 1, 21 at 8, at most 24.
//  - A tooth: Fire Bolt's bolt here times D2's Teeth against Fire Bolt at that D2 level: 14 at level 1, 25 at 8.
//  - Its recharge: Fire Bolt's by the two skills' mana, as Charged Bolt's (same mana, same recharge): 1.36 s at level 1
//    to 0.59 s at 8 (was 1 s to 0.6 s).
//  - Its flight: missiles.txt teeth flies at Vel 16 for Range 50 frames, firebolt at 20 for 50: 0.8 of a Fire Bolt's speed
//    for as long (was 380 for 1.15 s).
/** His base skills' maxLevel, which d2Level counts D2's 20 points over (as the Sorceress's). */
const SKILL_LEVELS = 8;
/** Bone Armor's Damage Reduced at `l` (HOR-745): its physical absorb as a share, dm 0 → 40 at its D2 level. */
export const boneArmor = (l: number) => (l > 0 ? diminishing(0, 40, d2Level(l, 5)) : 0);
// Bone Armor's bone (HOR-4164, HOR-5201): D2's absorb too, on top of the share it takes off physical blows. It soaks
// all of a physical hit, as D2's (its bonearmor stat takes physical damage alone), until the D2 points skills.txt's
// Bone Armor gives it are spent: aurastatcalc1, ln12 (Param1 20, Param2 10 a level) and Param8 15 a hard point of Bone
// Wall and of Bone Prison, as D2's synergies count no +skills, in his life's points (LIFE_SCALE). It grows back whole
// in BONE_REGROW seconds, as an auto-cast game recasts it. From HOR-4164 to HOR-5201 it soaked half of every hit of any
// element instead, its synergy +15% a level of Bone Wall's: against Terror's 1,000-5,900 blows it did little.
/** The D2 points Bone Armor's bone soaks at D2 level `d2`, with `synergy` D2 levels of Bone Wall's and Bone Prison's hard points. */
export const boneArmorAbsorb = (d2: number, synergy = 0) => (d2 > 0 ? 20 + 10 * (d2 - 1) + 15 * synergy : 0);
/** Seconds Bone Armor's bone takes to grow back whole. */
export const BONE_REGROW = 30;
/** Bone Armor's bone at its level `l`, in his life's points, without Bone Wall: the card's number. */
const boneLife = (l: number) => Math.round(boneArmorAbsorb(d2Level(l, 5)) * LIFE_SCALE);
export const D2_TEETH = d2Average(4, [2, 2, 3, 4, 5], 8, [2, 3, 4, 5, 6], 7);
/** D2's Teeth mana a cast at D2 skill level `d2` (skills.txt mana 6, lvlmana 1, manashift 7). */
export const D2_TEETH_MANA = (d2: number) => ((6 + (d2 - 1)) * 2 ** 7) / 256;
export const teethCount = (l: number) => Math.min(24, 2 + (d2Level(l, SKILL_LEVELS) - 1));
export const teethDamage = asFireBolt(D2_TEETH);
export const teethCooldown = manaRecharge(D2_TEETH_MANA);
const TEETH_SPEED = (FIRE_BOLT_SPEED * 16) / 20;
const TEETH_LIFE = FIRE_BOLT_LIFE;

// ——— Numbers (tuned for a survivors pace, not skills.txt) ———

// Corpse Explosion's radius, share of the corpse's D2 life and flat damage before HOR-5259 (ceReach, CE_MIN, CE_MAX),
// which the Assassin's Death Sentry still sizes its own blast from (assassin.ts, HOR-209).
export const ceRadius = linear(60, 4);
/** A subtile across the screen. */
const SUBTILE = 16;
/**
 * Its reach, D2's (HOR-5259): skills.txt aurarangecalc ln34 (Param3 8, Param4 1 a level) halved, in subtiles of 16 px,
 * at the D2 level its level is worth: 13.5 subtiles, 216, at its 8th, D2's 20 points. It was 60 + 4 a level, 88 at its
 * 8th, a third of D2's ground.
 */
export const ceReach = (l: number) => (SUBTILE * (8 + d2Level(l, SKILL_LEVELS) - 1)) / 2;
export const ceShare = linear(0.25, 0.03);
export const ceBase = linear(8, 4);
/** The physical share of its blast: D2's half (skills.txt Corpse Explosion calc3, Param5 50). */
const CE_PHYSICAL = 0.5;
/**
 * Its blast, D2 1.14d's (HOR-5259; Skills_SrvDoFunc_055_CorpseExplosion): 70% to 120% of the corpse's D2 life at its
 * level (skills.txt calc1 and calc2, Param1 and Param2), cut by her level over its own when it outlevels her, as D2's
 * herLevel / corpseLevel (×0.48 on a tier 121 corpse at her 99). It was 8 + 4 a level and 25% + 3% a level of its life
 * with its rank's and mods' (46% at level 8), uncut: past D2's on a Terror elite, short of it on a plain corpse. Energy
 * still raises it, the owner's call (Energy stays spell damage), where D2's takes none.
 */
export const CE_MIN = 0.7;
export const CE_MAX = 1.2;
const daggerCount = (l: number) => 1 + Math.floor(l / 2);
const daggerDamage = linear(10, 5);
const daggerPoison = linear(12, 10);
const DAGGER_REACH = 110;
/** Poison Dagger's card levels: D2's 20 hard points (d2Level). */
const DAGGER_LEVELS = 8;
const POISON_TIME = 3;
const NOVA_POISON = 60;
/**
 * Poison Nova's ring (HOR-5412): D2's poisonnova missiles fly at missiles.txt Vel 12 for Range 30 frames, on the game's
 * missile scale (sorceress.ts: a Fire Bolt's Vel 20 is FIRE_BOLT_SPEED, 25 frames a second) 252 px a second for 1.2 s,
 * out to 302 px. It reached 230 at 320 px a second: 0.76 of D2's reach and 0.58 of its ground, so the poison
 * Necromancer's ring missed the back of every pack his kiting held at bay, and Poison Nova dealt 13% of his damage at
 * Terror 100.
 */
export const NOVA_SPEED = Math.round((FIRE_BOLT_SPEED * 12) / 20);
export const NOVA_REACH = Math.round((NOVA_SPEED * 30) / 25);
// ——— His army by D2 1.14's skills.txt (HOR-1267) ———
// Raise Skeleton's and Raise Skeletal Mage's petmax is `(lvl < 4) ? lvl : 2 + lvl/3`, at the D2 level the card's level
// is worth (d2Level): 3 at level 1, 5 at 4, 8 at 8 (D2's 20 points). Gear's +skills raise what each deals, not how many
// come (HOR-901: a skill's count is the card's, as its recharge is). Here they were 2 + l/2 skeletons and 1 + l/2 mages,
// 6 and 5 at 8, against D2's 8 and 8. Each is weaker by as much as there are more, level by level (ARMY_BEFORE): the
// army's blows and life together stay where they were at every level, in more bodies, as the player asked (Discord,
// 20 Oct: "a literal army"), so the Summoner clears as he did and Normal gets no easier.
/** D2's petmax for Raise Skeleton and Raise Skeletal Mage at D2 level `d2`. */
export { d2Petmax } from '../summonCount.ts';
export const skeletonCap = (l: number) => d2Petmax(d2Level(l, SKILL_LEVELS));
export const mageCap = (l: number) => d2Petmax(d2Level(l, SKILL_LEVELS));
/**
 * His skeletons or mages with `gear` levels of gear's +skills on the card's `l` (HOR-8773): D2's petmax at the card's D2
 * level and gear's levels on it, no top: 8 on a maxed card alone, 18 at +30, 88 at +240. They stopped at the card's 8,
 * gear's levels all in their blows (HOR-901).
 */
export const armyCapWith = (l: number, gear: number) => d2Petmax(d2Level(Math.min(l, SKILL_LEVELS), SKILL_LEVELS) + Math.max(0, gear));
/** Each one's share of the army's life and blow as gear raises more of them (HOR-8773): the whole stays, spread out. */
export const armySpread = (l: number, gear: number) => skeletonCap(Math.min(l, SKILL_LEVELS)) / armyCapWith(l, gear);
/** The counts before HOR-1267, whose blows and life the army keeps: a minion's share is these over D2's. */
const ARMY_BEFORE = { skeleton: (l: number) => 2 + Math.floor(l / 2), mage: (l: number) => 1 + Math.floor(l / 2) };
/**
 * Its skeletons and mages at level `l`: the petmax, and past the card's 8 (gear's +skills, Revive's ARMY_LEVEL) the
 * 8 a maxed card keeps, so a +skill's count folds into their blows (each deals the army before's at that level over 8)
 * rather than raising more of them (HOR-901).
 */
const skeletonCount = (l: number) => (l > SKILL_LEVELS ? ARMY_SKELETONS : skeletonCap(l));
const mageCount = (l: number) => (l > SKILL_LEVELS ? mageCap(SKILL_LEVELS) : mageCap(l));
const skeletonShare = (l: number) => ARMY_BEFORE.skeleton(l) / skeletonCount(l);
const mageShare = (l: number) => ARMY_BEFORE.mage(l) / mageCount(l);
/** One skeleton's life and blow, one mage's: the army's before (80 +40, 20 +14; 50 +20, 20 +14) shared out. */
const skeletonLife = (l: number) => linear(80, 40)(l) * skeletonShare(l);
export const skeletonDamage = (l: number) => linear(20, 14)(l) * skeletonShare(l);
const mageLife = (l: number) => linear(50, 20)(l) * mageShare(l);
export const mageDamage = (l: number) => linear(20, 14)(l) * mageShare(l);
const golemLife = linear(200, 80);
const golemDamage = linear(45, 24);
// Golems smash the ground: everything this close to what they hit takes the blow too.
const GOLEM_SMASH = 60;
// Seconds between a skeleton's, a mage's and a golem's attacks (minions.ts attackRate).
const SKELETON_ATTACK = 0.75;
const MAGE_ATTACK = 0.9;
const GOLEM_ATTACK = 1;

// Curses: the monsters within curseRadius of their mark, for curseTime (Dim Vision reaches farther, Terror is shorter).
const curseRadius = linear(80, 10);
const curseTime = linear(4, 0.5);
const curseCooldown = decay(5, 0.93);
// Amplify Damage and Decrepify as D2's (skills.txt aurastat damageresist, -Param5): -100% and -50% physical resistance
// at every level, a fifth of it on a physical immune (combat.ts resistance, HOR-449); his levels lengthen and widen
// them. They took 25% (+3% a level) and 50% more of every damage, and broke every immunity.
const AMPLIFY_RESIST = 100;
/** A D2 subtile across the floor, in world units, as the Paladin's auras' and Inner Sight's reach read it. */
const FLOOR_SUBTILE = 16 * Math.SQRT2;
/**
 * The D2 level a curse of his casts at: an item's charge or proc at its own (gearD2Level), else his card's share of D2's
 * 20 hard points (d2Level) and each of gear's +skills past it as his class's D2 levels (gearD2Levels), as his own
 * poison's length counts them (ownPoisonTime). A curse deals no damage, so skills.ts casts it at its card and gear's
 * levels together (`l`), with those gear levels in World.skillBonus.
 */
export const curseD2Level = (world: World, l: number, maxLevel: number) => {
  if (castingFromCharge(world)) return gearD2Level(world, l);
  const card = Math.max(1, Math.min(maxLevel, l - (world.skillBonus ?? 0)));
  return d2Level(card, maxLevel) + gearD2Levels('necromancer') * Math.max(0, l - card);
};
/**
 * Amplify Damage's reach and length at D2 level `d2` (HOR-8038), D2 1.14d's: skills.txt aurarangecalc ln12 (Param1 3
 * subtiles, Param2 1 more a level) and auralencalc ln34 (Param3 200 frames, Param4 75 more a level, at 25 a second). At
 * his card's first level (D2's 3 points) 113 px and 14 s, at its 8th (D2's 20) 498 px and 65 s; it reached 80 px + 10 a
 * level and held 4 s + 0.5 a level of this game's levels (150 px and 7.5 s at 8), a third of D2's ground and an eighth
 * of its time, so a summoner's army and his Corpse Explosion struck most of a pack unamplified.
 */
export const amplifyRadius = (d2: number) => FLOOR_SUBTILE * (3 + (Math.max(1, d2) - 1));
export const amplifyTime = (d2: number) => (200 + 75 * (Math.max(1, d2) - 1)) / D2_FPS;
// Weaken: 20% off a monster's blows at level 1 and 3% more a level, gear's +skills' levels too, up to WEAKEN_MOST, the
// 75% D2 caps the hero's resistances at, from level 20 on (the owner, 26 Oct: no exploit, and no huge nerf). D2's own
// Weaken is a flat 33%, kept above it by the owner's no-nerf call on the D2 audits (24 Oct). Without a cap, past 27
// levels it took more than all of them and monsters dealt nothing (HOR-3357).
export const WEAKEN_MOST = 0.75;
export const weakenShare = (l: number) => Math.min(WEAKEN_MOST, 0.2 + 0.03 * (l - 1));
// Iron Maiden's damage returned, skills.txt ln56 200% +25% a level at the D2 level (HOR-5249): 675% at level 8. It read
// the card's levels, 100% +25% a level, a third of D2's at the top.
const maidenShare = (l: number) => (200 + 25 * (d2Level(l, 8) - 1)) / 100;
const tapShare = linear(0.03, 0.004);
const dimRadius = linear(100, 12);
const terrorRadius = linear(90, 10);
const terrorTime = linear(3, 0.4);
// Curses deal no damage, and six of them would crowd his level-ups: each is offered at this weight against 1 for the
// rest (HOR-114), so a build that takes what comes still finds Teeth, Corpse Explosion or his summons.
const CURSE_OFFER = 0.4;
// Curses that move monsters about look for a pack this close to him; the rest as far as he aims.
const CURSE_RANGE = 300;
// How long Terror, Dim Vision and Confuse hold, by rank: bosses shake them off sooner, act bosses not at all (as the
// Barbarian's Howl). The other curses hold every rank alike.
const SWAYED: Record<EnemyRank, number> = { normal: 1, champion: 0.6, boss: 0.3, actBoss: 0, breakable: 0 };
// Dim Vision: a cursed monster still sees him this far past its own body and his.
const SIGHT = 50;
// Iron Maiden: how close a monster must stand to have struck him, and the least a blow sends back.
const MAIDEN_REACH = 30;
const MAIDEN_MIN = 8;
// Decrepify: slowed (walk and attacks) to this, its blows to this, and the extra damage it takes, around its mark.
// Its blows to half, D2's (skills.txt aurastat2 damagepercent, Param5 -50; HOR-8038), where they kept 0.6.
const DECREPIFY = { radius: 170, resist: 50, blunt: 0.5, slow: 0.5 };
/** Decrepify's length in D2's frames at D2 level `d2` (skills.txt auralencalc ln34: 100, +15 a level). */
const decrepifyFrames = (d2: number) => 100 + 15 * (d2 - 1);
/**
 * Seconds a Decrepify at D2 level `d2` holds: D2's own length, 100 frames and 15 more a level at 25 a second (4 s at 1,
 * 12.4 s at 15, 15.4 s at 20). An item's at its level (HOR-5884, the owner: an item's skill reads D2's numbers at its
 * level), where every item's held the evolution's 7 s (HOR-5261); his own at his D2 level since HOR-8038 (curseD2Level:
 * the evolution's 20 points, and gear's +skills), where it held 7 s at every level, under half of D2's at 20.
 */
export const gearDecrepifyTime = (d2: number) => decrepifyFrames(Math.max(1, d2)) / D2_FPS;
// Lower Resist as D2's (skills.txt aurastatcalc -dm56, Param5 25 to Param6 70): 31% off fire, cold, lightning and
// poison resistance at 1 point, 62% at 20, a fifth of it on an immune (HOR-449). Here a passive, at the D2 level his
// level is worth (gearHooks.ts d2Level: 4 to 20 points, 44% to 62%), on every monster; it was +10% poison damage a level.
const LOWER_RESIST_LEVELS = 5;
const dm56 = (min: number, max: number, level: number) => min + Math.floor(((max - min) * Math.floor((110 * level) / (level + 6))) / 100);
export const lowerResistOf = (l: number) => (l > 0 ? lowerResistD2(d2Level(l, LOWER_RESIST_LEVELS)) : 0);
/** Lower Resist at D2 level `d2`, as a mercenary's gear casts it (gearSkills.ts, HOR-4025: Medusa's Gaze's 7, 51%). */
export const lowerResistD2 = (d2: number) => dm56(25, 70, d2);
/**
 * Lower Resist's reach at D2 level `d2`, as a mercenary's gear casts it on the monsters around the one struck or striking
 * (gearSkills.ts mercPassive, HOR-9193): skills.txt aurarangecalc ln12 (Param1 7 subtiles, Param2 1 more a level), D2's
 * curse cast on every monster within it of its target (srvdofunc 30). 158 px at D2 level 1, 475 at Krampus's Hide's 15.
 */
export const lowerResistRadius = (d2: number) => FLOOR_SUBTILE * (7 + (Math.max(1, d2) - 1));

// Confuse and Attract: monsters strike their own with their own blows, as D2's do; they struck for three times them
// (HOR-168). D2's hold 10 s at level 1 and 2 s more a level (Confuse), 12 s and 3.6 s more (Attract), where they were
// 6 s and 8 s; +skills lengthen them as D2's levels do, and no longer harden the blows. Attract marks the toughest of
// the pack within PACK of the nearest monster, and draws in everything within its radius of the mark.
const CONFUSE = { radius: 180, time: linear(10, 2) };
const ATTRACT = { radius: 220, time: linear(12, 3.6) };
const PACK = 140;
// Monsters turned on their own: how close they swing, how far archers shoot, how often, how far they look for a fight.
const BRAWL_REACH = 10;
const BRAWL_SHOT = 260;
const BRAWL_REST = 1;
const BRAWL_RANGE = 200;
// The blow lands this far into the swing.
const BRAWL_IMPACT = 0.25;

// Bone Prison: how many it cages, for how long (an act boss half as long), and how far off it looks for them.
const cageCount = (l: number) => 1 + Math.floor((l - 1) / 3);
const cageTime = linear(2.5, 0.35);
const CAGE_RANGE = 350;
const CAGED: Record<EnemyRank, number> = { normal: 1, champion: 1, boss: 1, actBoss: 0.5, breakable: 0 };
// D2's four pieces of a Bone Prison (monstats boneprison1–4), as classes.json units.
const PRISON_UNITS = ['bonePrison1', 'bonePrison2', 'bonePrison3', 'bonePrison4'];
// A monster this wide fits D2's prison as a hero does; a bigger one gets its pieces that much further apart.
const PRISON_HERO_RADIUS = 16;
// D2 plays units at 25 frames a second; bones without their crumbling (DT) art fade this fast.
const D2_FPS = 25;
const CRUMBLE = 0.3;

// Poison Explosion: D2's bursts one corpse a cast, the one nearest where it's aimed, into a gas that poisons what it
// reaches for D2's length at his D2 level (ownPoisonTime). Its poison a second is Poison Nova's times D2's ratio of the
// two at level 1 (28-86 against Poison Nova's 52-93, both over 2 s): 0.79. It burst three corpses a cast, each cloud
// hanging 1.5 s to poison again what walked in, for 9.4M damage in a late Act V test (HOR-168).
const PE = { radius: 100, poison: Math.round(NOVA_POISON * 0.79) };
/**
 * Poison Explosion's and Poison Dagger's poison length in D2's frames at D2 level `d2`: both skills.txt ELen 50 and
 * ELevLen 10 a level, at every level (2 s at 1, 9.6 s at 20).
 */
const peFrames = (d2: number) => 50 + 10 * (d2 - 1);
/**
 * Seconds an item's Poison Explosion or Poison Dagger at D2 level `d2` poisons for: D2's own length (4 s at 6, 7.6 s at
 * 15; HOR-5884, the owner: an item's skill reads D2's numbers at its level, where HOR-5261 had it a share of the
 * evolution's 2 s). d2LevelScale scales its poison a second by D2's columns (HOR-5261).
 */
export const gearPoisonExplosionTime = (d2: number) => peFrames(Math.max(1, d2)) / D2_FPS;
/**
 * Seconds his own Poison Explosion or Poison Dagger poisons for (HOR-7947): D2's length (peFrames) at the D2 level his
 * points stand for, as an item's has since HOR-5884. The card's `level` is D2's hard points (d2Level: a skill's 8 levels
 * are 20, an evolution's one is 20), and each of gear's +skills that `raised` it past the card is the caster's D2 levels
 * (gearD2Levels), as his damage grows by them (d2GearGrowth). His own poisoned for 2 s and 3 s at every level: a maxed
 * Poison Dagger a third of D2's 9.6 s, and Poison Explosion, whose 0.4 s a level read the card's one, a fifth.
 */
export const ownPoisonTime = (level: number, raised: number, maxLevel: number) => {
  const card = Math.min(level, maxLevel);
  return peFrames(d2Level(card, maxLevel) + gearD2Levels('necromancer') * Math.max(0, raised - card)) / D2_FPS;
};
/** What Poison Dagger's stab poisons for: an item's at its own D2 level, else his own at his. */
const daggerTime = (world: World, l: number, raised: number) => (castingFromCharge(world) ? gearPoisonExplosionTime(gearD2Level(world, raised)) : ownPoisonTime(l, raised, DAGGER_LEVELS));
// How long its green cloud shows where the art for its burst isn't extracted.
const CLOUD_SHOWN = 0.6;

// Blood Golem: its life and blows, and the share of each blow it lands that heals him.
const BLOOD_GOLEM = { life: 1400, damage: 280, heal: 0.1 };
// Iron Golem: its life and blows, and the share of what the horde deals it that its Thorns sends back. It strikes as
// hard as the Blood Golem it replaces (HOR-391; it was 260, 0.93 of it), trading the healing for Thorns and more life.
// Its Thorns, skills.txt ln12 150% +15% a level at the evolution's D2 20 (HOR-5249): 435%. It returned 200%.
const IRON_GOLEM = { life: 1700, damage: BLOOD_GOLEM.damage, thorns: 4.35 };
/**
 * An item's Blood Golem's blow at D2 level `d2` over the evolution's (HOR-5261): D2's grows +35% a level (skills.txt
 * BloodGolem damagepercent, Param4 35), its life none, and the evolution stands for its 20 points. Every item's struck as
 * the evolution: Bloodmoon's level 15 as Death's 22.
 */
export const gearBloodGolemBlow = (d2: number) => (1 + 0.35 * (d2 - 1)) / (1 + 0.35 * 19);
/**
 * An item's Iron Golem's Thorns at D2 level `d2` (HOR-5261): skills.txt IronGolem thorns_percent ln12, 150% +15% a level,
 * IRON_GOLEM.thorns at 20. Every item's returned the evolution's 435%: Oath's level 17 as Metalgrid's 22.
 */
export const gearIronGolemThorns = (d2: number) => (150 + 15 * (d2 - 1)) / 100;
/** What each Iron Golem an item raised sends back (gearIronGolemThorns), by its def; his own send IRON_GOLEM.thorns. */
const golemThorns = new WeakMap<MinionDef, number>();
// Fire Golem: its life and blows; Holy Fire burns everything near it for half a blow a second.
const FIRE_GOLEM = { life: 1800, damage: 300 };
// His summons' life on each difficulty, as D2 1.14d's: monstats marks them NoRatio, so each takes its own Nightmare and
// Hell life from its row (MinHP: a skeleton's 21, 30 and 42, a mage's 61, 88 and 123, the golems' 100-313 on Normal to
// 275-1013 on Hell), never the monster level's. Here a share of their Normal life, which was theirs on every difficulty
// while the horde's blows grew some fifteen-fold to Hell, and a Hell crowd felled a skeleton in about a second and a
// half (HOR-2963). A Terror tier is Hell's.
const SUMMON_LIFE: Record<string, Record<Difficulty, number>> = {
  skeleton: { normal: 1, nightmare: 30 / 21, hell: 42 / 21 },
  mage: { normal: 1, nightmare: 88 / 61, hell: 123 / 61 },
  clayGolem: { normal: 1, nightmare: 175 / 100, hell: 275 / 100 },
  bloodGolem: { normal: 1, nightmare: 388 / 201, hell: 637 / 201 },
  ironGolem: { normal: 1, nightmare: 595 / 306, hell: 980 / 306 },
  fireGolem: { normal: 1, nightmare: 613 / 313, hell: 1013 / 313 },
};
/** The share of its Normal life summon `unit` stands with on the world's difficulty. */
const lifeHere = (world: World, unit: keyof typeof SUMMON_LIFE) => SUMMON_LIFE[unit][world.difficulty] ?? 1;
// His golems' blows on each difficulty, as D2 1.14d's (HOR-5259): monstats' A1MinD and A1MaxD and their (N) and (H)
// columns, the middle of each over Normal's (a Clay Golem's 2-5, 2-6 and 3-7; a Fire Golem's 10-27, 15-39 and 18-47).
// They took Hell's life (SUMMON_LIFE) but Normal's blows. A Terror tier is Hell's. His skeletons' and mages' rows are
// alike on every difficulty (1-2).
const GOLEM_DAMAGE: Record<string, Record<Difficulty, number>> = {
  clayGolem: { normal: 1, nightmare: 4 / 3.5, hell: 5 / 3.5 },
  bloodGolem: { normal: 1, nightmare: 16 / 11, hell: 18.5 / 11 },
  ironGolem: { normal: 1, nightmare: 20.5 / 13, hell: 22.5 / 13 },
  fireGolem: { normal: 1, nightmare: 27 / 18.5, hell: 32.5 / 18.5 },
};
/** The share of its Normal blow golem `unit` strikes with on the world's difficulty. */
const damageHere = (world: World, unit: keyof typeof GOLEM_DAMAGE) => GOLEM_DAMAGE[unit][world.difficulty] ?? 1;
// Summon Resist: the share of elemental and poisonous blows his summons shrug off, a level.
/** Summon Resist's passive_summon_resist, dm 20 → 75 at the D2 level (HOR-745). */
const SUMMON_RESIST = dmShare(20, 75);

// Revive: the army. Skeletons of Raise Skeleton's at level 10, as many as a maxed Raise Skeleton keeps (D2's petmax at
// 20 points, 8: Revive keeps Raise Skeleton, an evolution counting its chain at 20), and the slain rising beside them
// as in D2: Revive's petmax is lvl, 20 at its 20 points, for 180 s, with their own blows. It was ten skeletons and six
// revives of 30 s with three times their blows (HOR-159): with the act boss the skeletons' first target, act bosses
// fell in 20 to 45 s where the other classes mostly take 75 to 125; then 7 skeletons and 10 revives with twice their
// life. HOR-1267: 8 skeletons, each 7/8 of one before (skeletonShare), and twice the revives, each with half: their
// own life and half again (D2's +200% halved, HOR-2852) and half their blow, so the revived together stand and strike
// as the ten did. Ten skeletons (D2's at 25 points) crowded the act boss: fewer reached him, and his damage fell 9%.
// HOR-5342: each revived monster has D2's whole +200% life and its own whole blow again. The halving kept the army of
// a class ten times the others' pace (HOR-159); he's since the slowest class, at 0.58 of his live heroes' pace, and
// Revive was the one skill of his under D2's.
const ARMY_LEVEL = 10;
export const ARMY_SKELETONS = skeletonCap(SKILL_LEVELS);
export const REVIVES = 20;
/**
 * How many Revive raises with `gear` levels of gear's +skills on it: `base` (REVIVES, Legion's, Champion's) at its 20
 * hard points, one more in 20 for each level gear adds, as D2's petmax lvl counts a skill's soft points with its hard
 * ones (HOR-8664: the owner, 26 Nov). HOR-901 kept a summon's count at its card's and grew its blows instead; Revive's
 * revived monsters still strike harder with gear's levels (evolvedScale), and now rise in D2's numbers too.
 */
export const reviveCount = (base: number, gear: number) => Math.round((base * (20 + Math.max(0, gear))) / 20);
/**
 * How many Revive keeps with `gear` levels of gear's +skills (HOR-8773, the owner, 29 Nov: "A feels better but A still
 * ends with 200+ revives"): it gains what Raise Skeleton gains, one more every three levels (summonGrowth on a skeleton's
 * 8), Legion's and Champion's in the same share: 20, 30 at +30, 100 at +240. It took one more a level with no top
 * (HOR-8664: 261 seen on the beta).
 */
export const reviveCap = (base: number, gear: number) => Math.round(base * (1 + (d2Petmax(20 + Math.max(0, gear)) - d2Petmax(20)) / REVIVES));
/**
 * What each revive carries of the count it no longer raises (HOR-8773): the count it took before (reviveCount, one a
 * level) over the count kept, in its blow and its life, so the army's whole is what it was, with fewer bodies.
 */
export const reviveFold = (base: number, gear: number) => reviveCount(base, gear) / reviveCap(base, gear);
/** A revived monster's life over its own: D2's +200% (skills.txt Revive Param1), three times it (HOR-2852). */
export const REVIVE_LIFE = 3;
const REVIVE_TIME = 180;
/** A revived monster's walk over its own: D2's +50% (skills.txt Revive Param5, velocitypercent). */
export const REVIVE_VELOCITY = 1.5;
/** Seconds ahead the monster bank keeps a revived monster's look, renewed each frame while it stands (keepRevived). */
const REVIVE_HOLD = 3;
// D2's revived monsters are drawn pale (states.txt revive colorshift).
const REVIVE_TINT = 0xc6d2ff;

// Bone Spirit: how many fly a cast, one after each of the nearest monsters, and what each does. D2's does about 1.9
// times Bone Spear's damage level for level from level 5 on (skills.txt: 94-109 against 51-59 at level 5, 185-207
// against 96-104 at 10, 380-413 against 205-218 at 20), so 1.9 times its 65 here, and hits its one monster: no burst
// around it, and never a pierce. It was four a cast at random monsters for 170 and 40% of that to all within 55, for
// 6.8M damage in a late Act V test (HOR-168); then three, as Bone Spear's spears, which left it clearing a horde at half
// the spears' pace, as each spear pierces about five monsters (HOR-1072). Eight clear a mid-run field 1.3 times as
// fast as Bone Spear (tests/boneSpiritClear.test.ts). With fewer monsters near than spirits they go round them again
// (kit.ts volley), so on one monster all eight fly at it: 8 times 125 against Bone Spear's three 65s, about 5 times.
// D2's casts one spirit a cast; eight at a lone monster is a departure in his favour, kept (HOR-3920).
const SPIRITS = 8;
const SPIRIT_DAMAGE = 125;
/** Bone Spear's three spears, each this much. */
const BONE_SPEARS = 3;
const BONE_SPEAR = 65;
const BONE_SPEAR_SPEED = 560;

// Monsters just slain: what Corpse Explosion, Raise Skeleton and Revive work with. Bodies stay this long (effects.ts).
const CORPSE_LIFE = 3;
/**
 * How far from him Raise Skeleton, Raise Skeletal Mage and Revive take a corpse: the reach of his other skills (HOR-4942).
 * D2's are cast on any corpse his cursor reaches. At 220 a hireling who drew the pack onto himself (HOR-5200) left the
 * bodies out of it: a summoner with one dealt half what he did alone at Terror 200 on the DPS test.
 */
const RAISE_RANGE = TARGET_RANGE;

// Skeleton Mastery: the life and damage it adds his skeletons, mages and revives, a level.
const SKELETON_MASTERY = 0.2;

// ——— His own masteries for summons (Skeleton Mastery, Golem Mastery, Summon Resist), kept per hero ———

const summonMastery = new WeakMap<Player, { skeleton: number; golem: number; resist: number }>();
// Kept and put back around a gear preview (offHero.ts, HOR-8019): its passives' counts, which the preview's syncs move.
keepPlainOffHero('necromancer', summonMastery);
function masteryOf(p: Player) {
  let m = summonMastery.get(p);
  if (!m) summonMastery.set(p, (m = { skeleton: 0, golem: 0, resist: 0 }));
  return m;
}

/**
 * Bone Wall and Lower Resist as his spell trees' masteries (HOR-9238; the owner, 8 Dec, on 20%: "then do that"): Teeth,
 * Bone Spear and Bone Spirit deal 20% more a level of Bone Wall, and Poison Dagger's poison, Poison Explosion and Poison
 * Nova 20% more a level of Lower Resist, gear's +skills in, as Skeleton Mastery multiplies his summons. Ours, not D2's:
 * D2 has no bone or poison mastery, and with only their synergies and Bone Wall's +% his Poison and Bone spells walled
 * some 880 tiers before the Summoner (docs/balance/2026-12-08-necromancer-masteries.md). The share is Skeleton
 * Mastery's own, so his three trees have masteries of one size. Poison Dagger's stab stays physical and out of it.
 * Nothing grows with the tier.
 */
export const SPELL_MASTERY = SKELETON_MASTERY;
/** The % more Bone Wall or Lower Resist at level `l` gives its tree's spells, as their cards say it. */
export const spellMastery = (l: number) => Math.round(SPELL_MASTERY * 100 * l);
const boneMore = (w: Caster) => 1 + SPELL_MASTERY * (w.player.passiveLevels?.boneWall ?? 0);
const poisonMore = (w: Caster) => 1 + SPELL_MASTERY * (w.player.passiveLevels?.lowerResist ?? 0);

// ——— A hit of each skill (HOR-222) ———
// What one hit deals as cast() (or the summon) hands it on, read by the skill and by its `damage` for the character
// screen alike.
const teethHit = (w: Caster, l: number) => teethDamage(l) * power(w, 'magic') * boneMore(w);
const boneSpearHit = (w: Caster, l: number) => BONE_SPEAR * power(w, 'magic') * evolvedScale('boneSpear', l) * boneMore(w);
const boneSpiritHit = (w: Caster, l: number) => SPIRIT_DAMAGE * power(w, 'magic') * evolvedScale('boneSpirit', l) * boneMore(w);
/** Poison Dagger's stab, and its poison a second. */
const daggerHit = (w: Caster, l: number) => daggerDamage(l) * power(w, 'physical');
const daggerDps = (w: Caster, l: number) => daggerPoison(l) * power(w, 'poison') * poisonMore(w);
const poisonExplosionDps = (w: Caster, l: number) => PE.poison * power(w, 'poison') * evolvedScale('poisonExplosion', l) * poisonMore(w);
const poisonNovaDps = (w: Caster, l: number) => NOVA_POISON * power(w, 'poison') * evolvedScale('poisonNova', l) * poisonMore(w);
// His summons are his spells, as D2's Raise Skeleton and golems are: a physical one's blow takes his Energy as his bone
// and poison spells do, his Strength on top (combat.ts spellPower, HOR-1179's rule for a physical spell). On his physical
// pool alone, his skeletons, revives and three of his golems took none of the Energy his mages, his Fire Golem and the
// rest of his kit fight with, so a summoner's army split over two stats: at Hell a third of each half's damage on
// either (HOR-2963).
/** A skeleton's blow at Raise Skeleton's level `l` (Revive's at ARMY_LEVEL, `boost` its +skills), Skeleton Mastery on it. */
const skeletonHit = (w: Caster, l: number, boost = 1) => skeletonDamage(l) * (1 + masteryOf(w.player).skeleton) * boost * spellPower(w, 'physical');
/** A skeletal mage's blow (Minion.damage), and its bolt of `element` as mageBolt() casts it. */
const mageBlow = (w: Caster, l: number) => mageDamage(l) * (1 + masteryOf(w.player).skeleton);
const mageHit = (w: Caster, l: number, element: Element) => mageBlow(w, l) * power(w, element);
/** A golem's blow from its `base` (with `boost`, an evolution's +skills): Golem Mastery and his spell power on it. */
const golemHit = (w: Caster, base: number, element: Element, boost = 1) => base * golemBonus(w).damage * boost * spellPower(w, element);

export const necromancer = defineClass({
  id: 'necromancer',
  name: 'Necromancer',
  token: 'NE',
  // He holds a wand, the way every Necromancer starts the game; classes.json also has him with a bone staff (STF).
  weaponClass: '1HS',
  modes: { idle: 'NU', run: 'RN', cast: 'SC', death: 'DT' },
  castTime: 0.45,
  // Fire Golem burns with Holy Fire, the Paladin's aura art.
  missiles: ['aura_holyfire_front', 'aura_holyfire_back'],
  units: ['skeleton', 'skeletalMage', 'clayGolem', 'bloodGolem', 'ironGolem', 'fireGolem', ...PRISON_UNITS],
  soundRules: {
    'teeth.travel': { max: 2, duration: 0.5 },
    'boneSpear.travel': { max: 2, duration: 0.8 },
    'boneSpirit.travel': { max: 2, duration: 1.6 },
    'poisonNova.travel': { max: 1, duration: 1.4 },
    'corpseExplosion.hit': { max: 3, gap: 0.06 },
    'poisonDagger.hit': { max: 2, gap: 0.1 },
    'skeleton.attack': { max: 2, gap: 0.12 },
    'skeleton.spawn': { max: 1, gap: 0.3 },
    'skeletalMage.attack': { max: 2, gap: 0.15 },
    'skeletalMage.hit': { max: 1, gap: 0.3 },
    'clayGolem.attack': { max: 1 },
    'clayGolem.hit': { max: 1, gap: 0.5 },
    'bloodGolem.attack': { max: 1 },
    'bloodGolem.hit': { max: 1, gap: 0.5 },
    'ironGolem.attack': { max: 1 },
    'ironGolem.hit': { max: 1, gap: 0.5 },
    'fireGolem.attack': { max: 1 },
    'fireGolem.hit': { max: 1, gap: 0.5 },
  },

  update(world, dt) {
    const f = field(world);
    updateAfflictions(world, dt);
    keepRevived(world);
    updateMinions(world, dt);
    endTaunts(world, f);
    guardLife(world);
    collectCorpses(world);
    world.source = 'curses';
    curseUpkeep(world, f, dt);
    world.source = 'bonePrison';
    updateCages(world, f, dt);
    updateTotems(world, f, dt);
  },
  // A restored hero has Iron Maiden hooked as he's restored, as his field makes it (HOR-385).
  setUp: (world) => void field(world),
  // Another class's hero took off the gear that lent his curses (Weaken, Decrepify, Terror, Dim Vision, Confuse, Iron
  // Maiden) or Bone Prison: they run out on their own clocks, as D2's states do, where they held for the rest of the
  // run once his upkeep stopped (HOR-1037).
  windDown(world, dt) {
    const f = field(world);
    curseUpkeep(world, f, dt);
    updateCages(world, f, dt);
    updateTotems(world, f, dt);
    endTaunts(world, f);
    // What a gear's Revive raised (Blood Raven's Charge) keeps its art held while it stands (HOR-3588).
    keepRevived(world);
    return f.hexes.size > 0 || f.drawn.size > 0 || f.cages.length > 0 || f.totems.length > 0 || f.taunted.size > 0 || minionsOf(world, 'revive').length > 0;
  },

  skills: {
    // A fan of teeth at the nearest monster: D2's 'teeth' missile, bursting into 'teethexplode'.
    teeth: {
      name: 'Teeth',
      element: 'magic',
      tree: 2,
      maxLevel: 8,
      synergies: [
        { from: 'boneWall', perLevel: 15 },
        { from: 'boneSpear', perLevel: 15 },
        { from: 'bonePrison', perLevel: 15 },
        { from: 'boneSpirit', perLevel: 15 },
      ],
      evolution: { passive: 'boneWall', into: 'boneSpear' },
      cooldown: teethCooldown,
      describe: (l, c = l) => `Fires ${teethCount(c)} teeth at the nearest monster for ${teethDamage(l)} damage each.`,
      damage: (w, l) => ({ min: teethHit(w, l), hits: teethCount(l), per: 'a tooth' }),
      cast(world, l) {
        const [target] = nearestEnemies(world, 1, TARGET_RANGE);
        if (!target) return false;
        const { player } = world;
        const n = teethCount(l);
        // Clench (HOR-2581): one tight jaw.
        const mod = option(world, 'teeth');
        const spread = mod === 'clench' ? CLENCH_SPREAD : Math.min(1.1, 0.13 * (n - 1));
        const aim = angleTo(player, target);
        const damage = teethHit(world, l) * (mod === 'clench' ? CLENCH : 1);
        for (let i = 0; i < n; i++) {
          const angle = aim + (n === 1 ? 0 : -spread / 2 + (spread * i) / (n - 1));
          shoot(world, 'teeth', player.x, player.y, angle, TEETH_SPEED, { damage, life: TEETH_LIFE, radius: 5, missile: 'teeth' });
        }
        return true;
      },
    },
    // D2's Corpse Explosion: one corpse a cast, the most crowded. Its damage is a share of the dead monster's life, so
    // it never falls behind the acts as other spells do. Once its blasts whose dead fed the next ran on by themselves,
    // for ten times the kills of any other class (HOR-134), and from then its own kills left nothing for it to blow up.
    // With D2's share and D2's cut for a corpse above his level (HOR-5259), they leave a corpse as D2's do again (the
    // owner's call, HOR-4942): one corpse a cast still, a blast every second or two. The share is of the corpse's D2
    // life (its monstats life at its level), not the run's toughening on top (Enemy.toughness: then up to 2.8 times by
    // an act's end, since HOR-453 its act's `/players`, up to 3.5 times): no other skill keeps pace with that, and on
    // it Corpse Explosion dealt 40 to 70% of his damage from Act III on, hitting 20 to 35 monsters a blast, for four to
    // five times the median class's kills (HOR-159).
    corpseExplosion: {
      name: 'Corpse Explosion',
      element: 'fire',
      tree: 2,
      maxLevel: 8,
      cooldown: decay(2.4, 0.95),
      describe: (l) =>
        `A corpse explodes, dealing ${CE_MIN * 100}-${CE_MAX * 100}% of its life within ${ceReach(l)}.`,
      // Left out: its blast is mostly a share of the corpse's life, which only the corpse knows.
      cast(world, l) {
        const radius = ceReach(l);
        const [c] = corpsesNearMonsters(world, radius);
        if (!c) return false;
        const p = power(world, 'fire');
        // Chain (HOR-4942): of the corpses its blast leaves, the most crowded blows up at once, at less; Grave Chill: its
        // fire half cold. It turned the physical half, the half Amplify Damage doubles, so under that curse it dealt
        // two thirds (HOR-3519).
        const mod = option(world, 'corpseExplosion');
        // Half fire and half physical, as D2's (skills.txt calc3 = Param5 50: SKILLS_SrvDo055 puts that share of the
        // blast in fire and the rest in physical, HOR-1034): a fire immune takes the physical half, a physical immune
        // the fire half, each half cut by its own resistance.
        splitHit(world, 'corpseExplosion', mod === 'graveChill' ? { physical: CE_PHYSICAL, cold: 1 - CE_PHYSICAL } : { physical: CE_PHYSICAL });
        const slain = explodeCorpse(world, c, radius, p, mod === 'graveChill');
        if (mod === 'chain' && slain.length) {
          // His upkeep notes this frame's dead after the cast: note them now, so a body of the blast's is there to take.
          collectCorpses(world);
          const at = (f: Fallen) => slain.some((e) => e.x === f.x && e.y === f.y);
          const [next] = corpsesNearMonsters(world, radius, at);
          if (next) explodeCorpse(world, next, radius, p * CHAIN_SHARE, false);
        }
        return true;
      },
    },
    // A melee stab (skills.txt anim A1), so he swings his wand; the poison does the work.
    poisonDagger: {
      name: 'Poison Dagger',
      element: 'poison',
      tree: 2,
      maxLevel: DAGGER_LEVELS,
      synergies: [{ from: 'poisonExplosion', perLevel: 20 }, { from: 'poisonNova', perLevel: 20 }],
      mode: 'A1',
      evolution: { passive: 'fcr', into: 'poisonExplosion' },
      cooldown: decay(0.9, 0.94),
      describe: (l, c = l) =>
        `Stabs ${plural(daggerCount(c), 'monster')} for ${daggerDamage(l)} damage and ${Math.round(daggerPoison(l) * ownPoisonTime(c, l, DAGGER_LEVELS))} poison over ${+ownPoisonTime(c, l, DAGGER_LEVELS).toFixed(1)} seconds.`,
      // Its poison, which does the work: a second of it on a monster it stabs, for D2's length (ownPoisonTime). A stab
      // renews it long before it runs out and poison doesn't stack, so each of the daggerCount it stabs takes a second of
      // it a second. The stabs themselves (daggerHit, plain damageEnemy) come on top.
      damage: (w, l) => ({ min: daggerDps(w, l), hits: daggerCount(l) * ownPoisonTime(l, l, DAGGER_LEVELS), per: 'a second of its poison', rate: daggerCount(l) }),
      cast(world, l, raised = l) {
        const { player } = world;
        // Thrown (HOR-2581): further; Gut: the toughest harder, the rest less; Venom Puff: puffs on those round each.
        const mod = option(world, 'poisonDagger');
        const victims = nearestEnemies(world, daggerCount(l), mod === 'thrown' ? THROWN_REACH : DAGGER_REACH);
        if (victims.length === 0) return false;
        const hit = daggerHit(world, l) * (mod === 'thrown' ? THROWN : 1);
        const dps = daggerDps(world, l) * (mod === 'thrown' ? THROWN : 1);
        const top = mod === 'gut' ? toughestOf(victims) : null;
        const time = daggerTime(world, l, raised);
        for (const e of victims) {
          poison(world, e, dps * (top ? (e === top ? GUT : GUT_REST) : mod === 'venomPuff' ? PUFF_STAB : 1), time);
          if (mod === 'venomPuff') for (const o of nearestEnemies(world, PUFF_MOST, PUFF_REACH, e, new Set(victims))) poison(world, o, dps * PUFF, time);
          // The stab is physical (skills.txt SrcDam 128), its poison its own (HOR-1031).
          dealAs(world, 'physical', () => damageEnemy(world, e, hit));
          spawnMissile(world, 'poisonpuff', e.x, e.y, { direction: Math.floor(cosmeticRandom() * 4), z: e.y + 2 });
        }
        play('poisonDagger.hit');
        // He turns to stab, even on the run.
        const d = SimMath.hypot(victims[0].x - player.x, victims[0].y - player.y) || 1;
        player.facingX = (victims[0].x - player.x) / d;
        player.facingY = (victims[0].y - player.y) / d;
        return true;
      },
    },
    // Walls of bone rise round the toughest monsters near him and hold them where they stand.
    bonePrison: {
      name: 'Bone Prison',
      element: 'magic',
      tree: 2,
      maxLevel: 8,
      cooldown: decay(8, 0.93),
      describe: (l) =>
        `Bone walls cage the ${cageCount(l) === 1 ? 'toughest monster' : `${cageCount(l)} toughest monsters`} near you for ${cageTime(l).toFixed(1)} seconds (act bosses half as long).`,
      // No damage: it holds them.
      cast(world, l) {
        const f = field(world);
        const caged = new Set(f.cages.filter((c) => !c.crumbling).map((c) => c.e));
        // Pen (HOR-2581): up to PEN_MOST of the nearest pack, each in its own cage, briefer; Crushing: briefer, bursting as it falls; Bulwark: round him.
        const mod = option(world, 'bonePrison');
        const near = nearestEnemies(world, Infinity, CAGE_RANGE).filter((e) => !caged.has(e));
        if (near.length === 0) return false;
        if (mod === 'bulwark') {
          // It waits for a monster near enough to reach the walls while they stand (HOR-3519).
          if (SimMath.hypot(near[0].x - world.player.x, near[0].y - world.player.y) > BULWARK_WAIT) return false;
          f.bulwark = world.time + BULWARK_TIME;
          const { x, y } = world.player;
          flash(world, BULWARK_TIME, x, y, (g) => g.circle(0, 0, BULWARK_RADIUS).stroke({ width: 4, color: 0xe6dcc0, alpha: 0.8 }));
          return true;
        }
        const picks = mod === 'pen' ? enemiesWithin(world, near[0].x, near[0].y, PEN_RADIUS).filter((e) => !caged.has(e)).slice(0, PEN_MOST) : [...near].sort((a, b) => b.maxLife - a.maxLife).slice(0, cageCount(l));
        const time = cageTime(l) * (mod === 'pen' ? PEN_TIME : mod === 'crushing' ? CRUSHING_TIME : 1);
        const burst = mod === 'crushing' ? boneSpearHit(world, 1) : 0;
        for (const e of picks) cage(world, f, e, time * CAGED[e.rank], burst);
        return true;
      },
    },
    // Curses everything around a monster (the act boss or a super unique first): its overlay over their heads.
    amplifyDamage: {
      name: 'Amplify Damage',
      element: 'magic',
      offerWeight: CURSE_OFFER,
      tree: 1,
      maxLevel: 8,
      evolution: { passive: 'frw', into: 'decrepify', keeps: true },
      cooldown: curseCooldown,
      describe: (l) =>
        `Monsters within ${Math.round(amplifyRadius(d2Level(l, 8)))} of a target lose ${AMPLIFY_RESIST}% physical resistance for ${Math.round(amplifyTime(d2Level(l, 8)))} seconds (a fifth if immune).`,
      // An item's at its own D2 level (HOR-5884), as Decrepify's.
      gearDescribe: (d2) =>
        `Monsters within ${Math.round(amplifyRadius(d2))} of a target lose ${AMPLIFY_RESIST}% physical resistance for ${Math.round(amplifyTime(d2))} seconds (a fifth if immune).`,
      // Curses deal no damage of their own (Iron Maiden's and Confuse's are the monsters' own blows). D2's reach and length
      // at his D2 level (HOR-8038, amplifyRadius).
      cast: (world, l) => {
        const d2 = curseD2Level(world, l, 8);
        return curseWith(world, 'amplifyDamage', { range: TARGET_RANGE, bossFirst: true, radius: amplifyRadius(d2), time: amplifyTime(d2) }, { physical: AMPLIFY_RESIST });
      },
    },
    // D2's Weaken: their blows (and the missiles they loose meanwhile) do less.
    weaken: {
      name: 'Weaken',
      element: 'magic',
      offerWeight: CURSE_OFFER,
      tree: 1,
      maxLevel: 8,
      cooldown: curseCooldown,
      describe: (l) =>
        `Monsters within ${curseRadius(l)} of a target deal ${Math.round(weakenShare(l) * 100)}% less damage for ${curseTime(l)}s.`,
      cast: (world, l) =>
        curseWith(world, 'weaken', { range: TARGET_RANGE, bossFirst: true, radius: curseRadius(l), time: curseTime(l) }, { blunt: 1 - weakenShare(l) }),
    },
    // D2's Dim Vision blinds monsters to anything farther than a yard: archers and casters first, who then can't shoot.
    dimVision: {
      name: 'Dim Vision',
      element: 'magic',
      offerWeight: CURSE_OFFER,
      tree: 1,
      maxLevel: 8,
      evolution: { passive: 'telekinesis', into: 'confuse', keeps: true },
      cooldown: decay(6, 0.93),
      describe: (l) =>
        `Monsters within ${dimRadius(l)} of a target, ranged first, see you only up close for ${curseTime(l)}s (not act bosses).`,
      cast: (world, l) =>
        curseWith(world, 'dimVision', {
          range: TARGET_RANGE,
          prefer: (e) => e.type.ranged.length > 0,
          radius: dimRadius(l),
          time: curseTime(l),
        }),
    },
    // D2's Iron Maiden: what they deal in melee comes back on them, to him or to his summons. On the pack closest to
    // him, the one striking.
    ironMaiden: {
      name: 'Iron Maiden',
      element: 'magic',
      offerWeight: CURSE_OFFER,
      tree: 1,
      maxLevel: 8,
      cooldown: curseCooldown,
      describe: (l) =>
        `For ${curseTime(l)}s, monsters within ${curseRadius(l)} of the nearest take back ${Math.round(maidenShare(l) * 100)}% of their blows on you and summons.`,
      cast: (world, l) => curseWith(world, 'ironMaiden', { range: TARGET_RANGE, radius: curseRadius(l), time: curseTime(l) }, { share: maidenShare(l) }),
    },
    // Monsters near him flee from him, as from the Barbarian's Howl, with D2's terror overlay.
    terror: {
      name: 'Terror',
      element: 'magic',
      offerWeight: CURSE_OFFER,
      tree: 1,
      maxLevel: 8,
      cooldown: decay(6, 0.93),
      describe: (l) =>
        `Monsters within ${terrorRadius(l)} of the nearest flee for ${terrorTime(l).toFixed(1)}s, to your Lure if one stands, and don't attack (not act bosses).`,
      cast(world, l) {
        // Horror (HOR-2581): it casts itself only as he's struck (struck()).
        const f = field(world);
        f.horror.level = option(world, 'terror') === 'horror' ? l : 0;
        if (f.horror.level) return false;
        return curseWith(world, 'terror', { range: CURSE_RANGE, radius: terrorRadius(l), time: terrorTime(l) });
      },
    },
    // D2's Life Tap heals melee hits; with his spells and summons doing the hitting, theirs heal him too. On the pack
    // closest to him, where his blows land.
    lifeTap: {
      name: 'Life Tap',
      element: 'magic',
      offerWeight: CURSE_OFFER,
      tree: 1,
      maxLevel: 8,
      cooldown: curseCooldown,
      describe: (l) =>
        `For ${curseTime(l)}s, ${(tapShare(l) * 100).toFixed(1)}% of the damage you and summons deal monsters within ${curseRadius(l)} of the nearest heals you.`,
      cast: (world, l) => curseWith(world, 'lifeTap', { range: TARGET_RANGE, radius: curseRadius(l), time: curseTime(l) }, { share: tapShare(l) }),
    },
    raiseSkeleton: {
      name: 'Raise Skeleton',
      element: 'physical',
      tree: 3,
      maxLevel: 8,
      evolution: { passive: 'skeletonMastery', into: 'revive', keeps: true },
      cooldown: decay(2.2, 0.94),
      describe: (l, c = l) =>
        `Up to ${plural(armyCapWith(c, l - c), 'skeleton')} of ${Math.round(skeletonLife(c) * armySpread(c, l - c))} life and ${Math.round(skeletonDamage(l) * armySpread(c, l - c))} damage fight for you.`,
      // A skeleton's blow (minions.ts: plain damage, no crits); a second, the skeletonCap it keeps up each striking every
      // SKELETON_ATTACK.
      // Gear's levels (w.skillBonus) raise more of them, each its share of the whole (HOR-8773): as many as cast.
      damage: (w, l) => ({ min: skeletonHit(w, l) * armySpread(l, w.skillBonus ?? 0), per: "a skeleton's blow", rate: armyCapWith(l, w.skillBonus ?? 0) / SKELETON_ATTACK }),
      // Gear's levels raise more of them on D2's curve, each a share of the army's whole (HOR-8773).
      cast: (world, l, raised = l) =>
        raiseArmy(world, 'skeleton', armyCap(world, 'raiseSkeleton', armyCapWith(l, raised - l)), ARMY_BEFORE.skeleton(l), () => skeleton(world, l, 1, option(world, 'raiseSkeleton'), armySpread(l, raised - l))),
    },
    raiseSkeletalMage: {
      name: 'Raise Skeletal Mage',
      element: 'magic',
      tree: 3,
      maxLevel: 8,
      cooldown: decay(2.6, 0.94),
      describe: (l, c = l) =>
        `${upTo(armyCapWith(c, l - c), 'skeletal mage')} ${agree(armyCapWith(c, l - c), 'casts', 'cast')} fire, cold, lightning or poison bolts for ${Math.round(mageDamage(l) * armySpread(c, l - c))} damage each.`,
      // A mage's bolt, by the element it was raised with (a poison bolt's: a second of its poison, renewed by the next);
      // a second, the mageCap it keeps up each casting every MAGE_ATTACK.
      damage: (w, l) => {
        const spread = armySpread(l, w.skillBonus ?? 0);
        const bolts = MAGE_BOLTS.map((b) => mageHit(w, l, b.element) * spread);
        return { min: Math.min(...bolts), max: Math.max(...bolts), per: "a mage's bolt", rate: armyCapWith(l, w.skillBonus ?? 0) / MAGE_ATTACK };
      },
      cast: (world, l, raised = l) => raiseArmy(world, 'mage', armyCap(world, 'raiseSkeletalMage', armyCapWith(l, raised - l)), ARMY_BEFORE.mage(l), () => mage(world, l, armySpread(l, raised - l))),
    },
    clayGolem: {
      name: 'Clay Golem',
      element: 'physical',
      tree: 3,
      maxLevel: 8,
      evolution: { passive: 'golemMastery', into: 'bloodGolem', keeps: true },
      cooldown: decay(6, 0.93),
      describe: (l, c = l) => `A golem of clay with ${Math.round(golemLife(c))} life and ${Math.round(golemDamage(l))} damage fights for you and slows what it hits.`,
      // Its blow on its target, every GOLEM_ATTACK (smash(): plain damage); the GOLEM_SMASH splash comes on top.
      damage: (w, l) => ({ min: golemHit(w, golemDamage(l), 'physical'), per: "the golem's blow", rate: 1 / GOLEM_ATTACK }),
      cast: (world, l) => raise(world, 'golem', golems(world, 'clayGolem'), () => clayGolem(world, l), false),
    },

    // ——— Evolutions ———

    // Spears that pierce everything in a line, leaving D2's bone trail.
    boneSpear: {
      name: 'Bone Spear',
      element: 'magic',
      tree: 2,
      maxLevel: 1,
      synergies: [
        { from: 'teeth', perLevel: 7 },
        { from: 'boneWall', perLevel: 7 },
        { from: 'bonePrison', perLevel: 7 },
        { from: 'boneSpirit', perLevel: 7 },
      ],
      evolved: true,
      // Its sources count as D2's points (HOR-4195), as the tops of the Sorceress's trees do (HOR-392): Bone Spirit's one
      // level gave it 4% where D2's 20 points of it give 70% at the synergies' half.
      d2Synergies: true,
      evolution: { passive: 'boneArmor', into: 'boneSpirit' },
      cooldown: () => 0.85,
      describe: () => `${BONE_SPEARS} bone spears pierce every monster in their path for ${BONE_SPEAR} damage.`,
      // An item's deals D2's at its level (HOR-5261, gearSkills.ts castAt).
      gearDescribe: (d2) => `${BONE_SPEARS} bone spears pierce every monster in their path for ${Math.round(BONE_SPEAR * d2LevelScale('boneSpear', d2))} damage.`,
      // A hit a spear; the other monsters it pierces come on top.
      damage: (w, l) => ({ min: boneSpearHit(w, l), hits: BONE_SPEARS, per: 'a spear' }),
      cast(world, l) {
        // Impaler (HOR-2581): one thick spear for them all; Boomerang: back along its line; Ossuary: its trail cuts.
        const mod = option(world, 'boneSpear');
        const count = mod === 'impaler' ? 1 : BONE_SPEARS;
        const targets = volley(nearestEnemies(world, count, TARGET_RANGE), count);
        if (targets.length === 0) return false;
        const { player } = world;
        const damage = boneSpearHit(world, l) * (mod === 'impaler' ? IMPALER : 1);
        const onFly = mod === 'boomerang' ? (w: World, p: Projectile) => (boneTrail(w, p), comeBack(w, p)) : mod === 'ossuary' ? ossuary : boneTrail;
        for (const [i, t] of targets.entries()) {
          schedule(world, i * 0.07, () => {
            const p = shoot(world, 'boneSpear', player.x, player.y, angleTo(player, t), BONE_SPEAR_SPEED, {
              damage,
              life: 1,
              radius: mod === 'impaler' ? IMPALER_RADIUS : 8,
              pierce: 99,
              missile: 'bonespear',
              onFly,
            });
            // Boomerang: it flies its full reach, past any mark within his aim, then turns (a turn at its mark cut its line short:
            // 0.67 times the horde in the ladder).
            if (mod === 'boomerang') turnAt.set(p, (TARGET_RANGE + RETURN_PAST) / BONE_SPEAR_SPEED);
          });
        }
        return true;
      },
    },
    // D2's Bone Spirit: a spirit that tracks one monster down and hits it, and no other.
    boneSpirit: {
      name: 'Bone Spirit',
      element: 'magic',
      tree: 2,
      maxLevel: 1,
      synergies: [
        { from: 'teeth', perLevel: 6 },
        { from: 'boneWall', perLevel: 6 },
        { from: 'boneSpear', perLevel: 6 },
        { from: 'bonePrison', perLevel: 6 },
      ],
      evolved: true,
      // Its sources count as D2's points, as Bone Spear's do (HOR-4195).
      d2Synergies: true,
      cooldown: () => 0.75,
      describe: () => `${SPIRITS} bone spirits each track down one of the nearest monsters for ${SPIRIT_DAMAGE} damage.`,
      // An item's sends his count (HOR-5884, the owner).
      gearDescribe: (d2) => `${SPIRITS} bone spirits each track down one of the nearest monsters for ${Math.round(SPIRIT_DAMAGE * d2LevelScale('boneSpirit', d2))} damage.`,
      damage: (w, l) => ({ min: boneSpiritHit(w, l), hits: SPIRITS, per: 'a spirit' }),
      cast(world, l) {
        const targets = volley(nearestEnemies(world, SPIRITS, TARGET_RANGE), SPIRITS);
        if (targets.length === 0) return false;
        const { player } = world;
        for (const t of targets) {
          // Its hit is its own (seek), so damage 0 keeps shoot() from colliding; childDamage carries the real figure.
          const p = shoot(world, 'boneSpirit', player.x, player.y, angleTo(player, t) + (simRandom() - 0.5) * 1.6, 280, {
            damage: 0,
            childDamage: boneSpiritHit(world, l),
            life: 3,
            radius: 0,
            missile: 'bonespirit',
            onFly: seek,
          });
          quarry.set(p, t);
        }
        return true;
      },
    },
    // D2's Poison Explosion: the fresh corpse nearest the nearest monster bursts into a cloud of poison gas.
    poisonExplosion: {
      name: 'Poison Explosion',
      element: 'poison',
      tree: 2,
      maxLevel: 1,
      synergies: [{ from: 'poisonDagger', perLevel: 15 }, { from: 'poisonNova', perLevel: 15 }],
      evolved: true,
      evolution: { passive: 'lowerResist', into: 'poisonNova' },
      cooldown: () => 1,
      describe: (l, c = l) =>
        `A corpse by the nearest monster bursts and poisons all within ${PE.radius} for ${Math.round(PE.poison * ownPoisonTime(c, l, 1))} over ${+ownPoisonTime(c, l, 1).toFixed(1)}s.`,
      // A second of its poison on a monster in the cloud, for D2's length (ownPoisonTime); a burst a second (as corpses
      // come) keeps a monster by them poisoned, and AROUND others in the cloud with it (HOR-934: it was counted on one
      // monster alone).
      damage: (w, l) => ({ min: poisonExplosionDps(w, l), hits: ownPoisonTime(l, l, 1), per: 'a second of its poison', rate: 1, around: AROUND * poisonExplosionDps(w, l) }),
      // An item's at its D2 level (HOR-5261): its poison a second by D2's columns (gearSkills.ts castAt), and its length.
      gearDescribe: (d2) => {
        const time = gearPoisonExplosionTime(d2);
        return `A corpse by the nearest monster bursts and poisons all within ${PE.radius} for ${Math.round(PE.poison * d2LevelScale('poisonExplosion', d2) * time)} over ${+time.toFixed(1)}s.`;
      },
      cast(world, l, raised = l) {
        // Miasma (HOR-2581): the cloud hangs, weaker; Vile Burst: tighter, harder; Fester: from the toughest living
        // monster when there's no corpse, weaker.
        const mod = option(world, 'poisonExplosion');
        const radius = mod === 'vileBurst' ? VILE_RADIUS : PE.radius;
        const dps = poisonExplosionDps(world, l) * (mod === 'miasma' ? MIASMA : mod === 'vileBurst' ? VILE : mod === 'fester' ? FESTER : 1);
        const c = corpseByTarget(world, radius);
        const at = c ?? (mod === 'fester' ? toughestOf(nearestEnemies(world, 12, TARGET_RANGE)) : null);
        if (!at) return false;
        if (c) takeCorpse(world, c);
        const time = castingFromCharge(world) ? gearPoisonExplosionTime(gearD2Level(world, raised)) : ownPoisonTime(l, raised, 1);
        poisonCloud(world, at.x, at.y, dps, time, radius);
        if (mod === 'miasma') {
          spawnZone(world, at.x, at.y, radius, 0, MIASMA_TIME, 'poisonexplosioncloud', { touch: (w, e) => poison(w, e, dps, time) });
        }
        return true;
      },
    },
    // D2's Poison Nova: a ring of 'poisonnova' missiles, poisoning everything it passes.
    poisonNova: {
      name: 'Poison Nova',
      element: 'poison',
      tree: 2,
      maxLevel: 1,
      synergies: [{ from: 'poisonDagger', perLevel: 10 }, { from: 'poisonExplosion', perLevel: 10 }],
      evolved: true,
      cooldown: () => 2,
      describe: () => `An expanding ring of poison deals ${NOVA_POISON * POISON_TIME} poison damage over ${POISON_TIME} seconds to all it touches.`,
      gearDescribe: (d2) => `An expanding ring of poison deals ${Math.round(NOVA_POISON * POISON_TIME * d2LevelScale('poisonNova', d2))} poison damage over ${POISON_TIME} seconds to all it touches.`,
      // A second of its poison on a monster in the ring, for POISON_TIME; cast again before it runs out, a monster in
      // reach stays poisoned, and AROUND others in the ring with it (HOR-934: the character screen counted the ring on one
      // monster, 87 a second at level 1 beside Bone Spirit's 635 for its three spirits, where in a crowd it deals more).
      damage: (w, l) => ({ min: poisonNovaDps(w, l), hits: POISON_TIME, per: 'a second of its poison', rate: 1, around: AROUND * poisonNovaDps(w, l) }),
      cast(world, l) {
        const { player } = world;
        // Plague Wave (HOR-2581): further, weaker; Venom Ring: nearer, harder; Bone Nova: half of it a hit of magic now.
        const mod = option(world, 'poisonNova');
        const wave = mod === 'plagueWave' ? PLAGUE_WAVE : mod === 'venomRing' ? VENOM_RING : null;
        const radius = wave?.radius ?? NOVA_REACH;
        const victims = enemiesWithin(world, player.x, player.y, radius);
        if (victims.length === 0) return false;
        const dps = poisonNovaDps(world, l) * (wave?.share ?? (mod === 'boneNova' ? BONE_NOVA : 1));
        const bone = mod === 'boneNova' ? poisonNovaDps(world, l) * POISON_TIME * BONE_NOVA_HIT : 0;
        const speed = NOVA_SPEED;
        for (let i = 0; i < 32; i++) {
          const angle = (i / 32) * Math.PI * 2;
          const vx = SimMath.cos(angle) * speed;
          const vy = SimMath.sin(angle) * speed;
          spawnMissile(world, 'poisonnova', player.x, player.y, { direction: missileDirection(vx, vy, 32), vx, vy, duration: radius / speed });
        }
        for (const e of victims) {
          schedule(world, SimMath.hypot(e.x - player.x, e.y - player.y) / speed, () => {
            poison(world, e, dps, POISON_TIME);
            if (bone) dealAs(world, 'magic', () => damageEnemy(world, e, bone));
          });
        }
        return true;
      },
    },
    // D2's Decrepify: Amplify Damage's curse, and slowed and weakened besides.
    decrepify: {
      name: 'Decrepify',
      element: 'magic',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      cooldown: () => 3,
      describe: (l) =>
        `For ${+gearDecrepifyTime(d2Level(l, 1)).toFixed(1)}s, monsters within ${DECREPIFY.radius} of a target slow by half, deal ${Math.round((1 - DECREPIFY.blunt) * 100)}% less damage and lose ${DECREPIFY.resist}% physical resistance (a fifth if immune).`,
      // An item's holds D2's length at its level (HOR-5261).
      gearDescribe: (d2) =>
        `For ${+gearDecrepifyTime(d2).toFixed(1)}s, monsters within ${DECREPIFY.radius} of a target slow by half, deal ${Math.round((1 - DECREPIFY.blunt) * 100)}% less damage and lose ${DECREPIFY.resist}% physical resistance (a fifth if immune).`,
      // A curse: no damage of its own.
      cast: (world, l) =>
        curseWith(
          world,
          'decrepify',
          { range: TARGET_RANGE, bossFirst: true, radius: DECREPIFY.radius, time: gearDecrepifyTime(curseD2Level(world, l, 1)) },
          { physical: DECREPIFY.resist, blunt: DECREPIFY.blunt, slow: DECREPIFY.slow },
        ),
    },
    // D2's Confuse: the cursed attack whatever monster is nearest, with their own blows.
    confuse: {
      name: 'Confuse',
      element: 'magic',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      evolution: { passive: 'vitality', into: 'attract' },
      cooldown: () => 4,
      describe: (l) =>
        `Monsters within ${CONFUSE.radius} of the nearest attack each other with their own blows for ${+CONFUSE.time(l).toFixed(1)} seconds (not act bosses).`,
      // An item's holds D2's length at its D2 level (HOR-5261), as his own does at his: Delirium's level 18 held level 1's.
      cast: (world, l) =>
        curseWith(world, 'confuse', { range: CURSE_RANGE, radius: CONFUSE.radius, time: CONFUSE.time(castingFromCharge(world) ? gearD2Level(world, l) : l) }, { brawl: true }),
    },
    // D2's Attract: one monster is cursed, and the monsters around it make it their target.
    attract: {
      name: 'Attract',
      element: 'magic',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      cooldown: () => 3,
      describe: (l) =>
        `Monsters within ${ATTRACT.radius} attack the toughest of the nearest pack for ${+ATTRACT.time(l).toFixed(1)}s, then the next when it dies.`,
      // An item's holds D2's length at its D2 level (HOR-5261), as his own does at his: Delirium's level 17 held level 1's.
      gearDescribe: (d2) => `Monsters within ${ATTRACT.radius} attack the toughest of the nearest pack for ${+ATTRACT.time(d2).toFixed(1)}s, then the next when it dies.`,
      cast: (world, l) => attract(world, castingFromCharge(world) ? gearD2Level(world, l) : l),
    },
    // The army: skeletons as if at level 10, plus the monsters just slain rising pale beside them.
    revive: {
      name: 'Revive',
      element: 'physical',
      tree: 3,
      maxLevel: 1,
      evolved: true,
      cooldown: () => 1.1,
      describe: (l, c = l) => `Up to ${reviveCap(REVIVES, l - c)} slain monsters rise for ${REVIVE_TIME}s to fight for you, beside up to ${ARMY_SKELETONS} skeletons.`,
      // Its skeletons' blows, ARMY_SKELETONS striking every SKELETON_ATTACK; the revived monsters' own blows (each its
      // corpse's) come on top.
      damage: (w, l) => ({ min: skeletonHit(w, ARMY_LEVEL, evolvedScale('revive', l)), per: "a skeleton's blow", rate: ARMY_SKELETONS / SKELETON_ATTACK }),
      // From gear (Eternity, Harmony, Blood Raven's Charge) the slain monsters alone rise, D2's Revive and nothing more
      // (HOR-5261): none of the Raise Skeleton army ours carries.
      // D2's raises as many as its level (skills.txt petmax lvl): Blood Raven's Charge's level 5 five, Eternity's 8 eight.
      gearDescribe: (d2) => `Up to ${d2} slain monsters rise for ${REVIVE_TIME}s to fight for you.`,
      cast(world, l, raised = l) {
        // A proc's or a charge's raises D2's count at its level; a "+N" line's his own count (HOR-5884).
        if (castingFromGear(world)) return reviveOne(world, l, castingFromCharge(world) ? gearD2Level(world, raised) : undefined);
        // Two skeletons a cast, so the army fills fast and refills as it falls. They're Raise Skeleton's pack carried on
        // (its evolution `keeps`), so they take its option still (HOR-3333, the owner's call): Legion's half again as
        // many, Champion's three, Burning Dead's fire. Revive's own options are its revived monsters'.
        const mod = option(world, 'raiseSkeleton');
        const make = () => skeleton(world, ARMY_LEVEL, evolvedScale('revive', l), mod);
        const cap = armyCap(world, 'raiseSkeleton', ARMY_SKELETONS);
        const army = [raise(world, 'skeleton', cap, make), raise(world, 'skeleton', cap, make)];
        return reviveOne(world, l, REVIVES, raised - l) || army.some(Boolean);
      },
    },
    // D2's Blood Golem shares its life with him; here, every blow it lands heals him.
    bloodGolem: {
      name: 'Blood Golem',
      element: 'physical',
      tree: 3,
      maxLevel: 1,
      evolved: true,
      evolution: { passive: 'summonResist', into: 'ironGolem' },
      cooldown: () => 5,
      describe: () =>
        `A golem of blood with ${BLOOD_GOLEM.life} life and ${BLOOD_GOLEM.damage} damage heals you ${Math.round(BLOOD_GOLEM.heal * 100)}% of each blow it lands.`,
      damage: (w, l) => ({ min: golemHit(w, BLOOD_GOLEM.damage, 'physical', evolvedScale('bloodGolem', l)), per: "the golem's blow", rate: 1 / GOLEM_ATTACK }),
      // An item's strikes as D2's at its level (HOR-5261, gearBloodGolemBlow).
      gearDescribe: (d2) =>
        `A golem of blood with ${BLOOD_GOLEM.life} life and ${Math.round(BLOOD_GOLEM.damage * gearBloodGolemBlow(d2))} damage heals you ${Math.round(BLOOD_GOLEM.heal * 100)}% of each blow it lands.`,
      cast: (world, l, raised = l) => raise(world, 'golem', golems(world, 'bloodGolem'), () => bloodGolem(world, l, castingFromCharge(world) ? gearBloodGolemBlow(gearD2Level(world, raised)) : 1), false),
    },
    // D2's Iron Golem, made from an item there, comes with Thorns: monsters that strike it take back part of the blow.
    ironGolem: {
      name: 'Iron Golem',
      element: 'physical',
      tree: 3,
      maxLevel: 1,
      evolved: true,
      evolution: { passive: 'golemMastery', into: 'fireGolem' },
      cooldown: () => 5,
      describe: () =>
        `Creates a golem of iron with ${IRON_GOLEM.life} life and ${IRON_GOLEM.damage} damage. Its Thorns aura returns ${Math.round(IRON_GOLEM.thorns * 100)}% of each blow to its striker.`,
      // Its blow; its Thorns (a share of what monsters deal it) comes on top.
      damage: (w, l) => ({ min: golemHit(w, IRON_GOLEM.damage, 'physical', evolvedScale('ironGolem', l)), per: "the golem's blow", rate: 1 / GOLEM_ATTACK }),
      // An item's Thorns are D2's at its level (HOR-5261, gearIronGolemThorns).
      gearDescribe: (d2) =>
        `Creates a golem of iron with ${IRON_GOLEM.life} life and ${IRON_GOLEM.damage} damage. Its Thorns aura returns ${Math.round(gearIronGolemThorns(d2) * 100)}% of each blow to its striker.`,
      cast: (world, l, raised = l) => raise(world, 'golem', 1, () => ironGolem(world, l, castingFromCharge(world) ? gearIronGolemThorns(gearD2Level(world, raised)) : IRON_GOLEM.thorns), false),
    },
    // D2's last golem: Holy Fire burns everything around it.
    fireGolem: {
      name: 'Fire Golem',
      element: 'fire',
      tree: 3,
      maxLevel: 1,
      evolved: true,
      cooldown: () => 4,
      describe: () => `A golem of fire with ${FIRE_GOLEM.life} life and ${FIRE_GOLEM.damage} damage burns all near it with Holy Fire.`,
      // Its blow; Holy Fire's half-blow a second on all near it comes on top.
      damage: (w, l) => ({ min: golemHit(w, FIRE_GOLEM.damage, 'fire', evolvedScale('fireGolem', l)), per: "the golem's blow", rate: 1 / GOLEM_ATTACK }),
      cast: (world, l) => raise(world, 'golem', 1, () => fireGolem(world, l), false),
    },
  },

  // His own passives; Vitality, Faster Cast Rate, Faster Run/Walk, Replenish Life and Telekinesis are shared.
  passives: {
    boneArmor: {
      name: 'Bone Armor',
      tree: 2,
      maxLevel: 5,
      describe: `Bone takes all physical damage, up to ${boneLife(1)}, regrowing in ${BONE_REGROW}s. ${boneArmor(1)}% less physical damage`,
      at: (l) => `Bone takes all physical damage, up to ${boneLife(l)}, regrowing in ${BONE_REGROW}s. ${boneArmor(l)}% less physical damage`,
      // D2's absorbs physical damage only (skills.txt Bone Armor): a share of physical hits on a dm 0 → 40 at the D2 level
      // (HOR-745), Damage Reduced's points in her one pool (HOR-747); and its bone, D2's absorb (boneHit).
      apply: (p, to, from) => {
        p.damageReduced = (p.damageReduced ?? 0) + boneArmor(to) - boneArmor(from);
        setAbsorb(p, 'boneArmor', to > 0 ? boneHit : undefined);
      },
    },
    // D2 has no bone mastery: Bone Wall is the synergy every bone spell gets. Here it is their mastery too, 20% more a
    // level on Teeth, Bone Spear and Bone Spirit (boneMore, HOR-9238), beside its +% magic damage.
    boneWall: {
      name: 'Bone Wall',
      tree: 2,
      maxLevel: 5,
      describe: `+10% magic damage. Teeth, Bone Spear and Bone Spirit deal ${spellMastery(1)}% more.`,
      at: (l) => `+${10 * l}% magic damage. Teeth, Bone Spear and Bone Spirit deal ${spellMastery(l)}% more.`,
      apply: (p, to, from) => {
        p.mastery.magic += 0.1 * (to - from);
      },
    },
    // The poison Necromancer's curse of choice: monsters resist fire, cold, lightning and poison less, D2's (HOR-449).
    // Here it is his poison spells' mastery too, 20% more a level (poisonMore, HOR-9238).
    lowerResist: {
      name: 'Lower Resist',
      tree: 1,
      maxLevel: LOWER_RESIST_LEVELS,
      describe: `Lowers every monster's fire, cold, lightning and poison resistance by ${lowerResistOf(1)}%, up to ${lowerResistOf(LOWER_RESIST_LEVELS)}% (a fifth if immune). Poison spells deal ${spellMastery(1)}% more.`,
      at: (l) => `Lowers every monster's fire, cold, lightning and poison resistance by ${lowerResistOf(l)}%, up to ${lowerResistOf(LOWER_RESIST_LEVELS)}% (a fifth if immune). Poison spells deal ${spellMastery(l)}% more.`,
      apply: (p, to) => {
        p.lowerResist = lowerResistOf(to);
      },
      // An item's proc or charge of it is D2's at the item's level (Player.gearPassiveD2, HOR-5884): Pus Spitter's level
      // 1 31%, where its share of 5 here read 44%. His own level holds where it's higher.
      refresh: (p, to, own) => {
        const d2 = p.gearPassiveD2?.lowerResist;
        p.lowerResist = d2 ? Math.max(lowerResistOf(own), lowerResistD2(d2)) : lowerResistOf(to);
      },
    },
    skeletonMastery: {
      name: 'Skeleton Mastery',
      tree: 3,
      maxLevel: 5,
      describe: `Skeletons, mages and revives get +${SKELETON_MASTERY * 100}% life and damage`,
      at: (l) => `Skeletons, mages and revives get +${Math.round(SKELETON_MASTERY * 100 * l)}% life and damage`,
      apply: (p, to, from) => {
        masteryOf(p).skeleton += SKELETON_MASTERY * (to - from);
      },
    },
    golemMastery: {
      name: 'Golem Mastery',
      tree: 3,
      maxLevel: 5,
      describe: `Golems get +25% life, +10% damage and +${diminishing(0, 40, d2Level(1, 5))}% speed`,
      at: (l) => `Golems get +${25 * l}% life, +${10 * l}% damage and +${diminishing(0, 40, d2Level(l, 5))}% speed`,
      apply: (p, to, from) => {
        masteryOf(p).golem += to - from;
      },
    },
    // D2's Summon Resist raises his summons' fire, cold, lightning and poison resistances.
    summonResist: {
      name: 'Summon Resist',
      tree: 3,
      maxLevel: 5,
      describe: `Summons take ${Math.round(SUMMON_RESIST(1) * 100)}% less fire, cold, lightning and poison damage`,
      at: (l) => `Summons take ${Math.round(SUMMON_RESIST(l) * 100)}% less fire, cold, lightning and poison damage`,
      apply: (p, to, from) => {
        masteryOf(p).resist += SUMMON_RESIST(to) - SUMMON_RESIST(from);
      },
    },
  },
});

// ——— Skill modifiers (HOR-2581, skillModTable.ts): what his options' own code reads ———

/** The option the hero has on for `skill`, if any. */
// A proc or a charge casts with none of her options (HOR-5261), a "+N" line of her own skill with hers (HOR-9296, castOption).
const option = (world: World, skill: string) => castOption(world, skill);

/** Teeth's Clench. */
const CLENCH_SPREAD = 0.12;
const CLENCH = 1.12;
/** Corpse Explosion's Chain: the corpse of its blast's it blows up at once takes this share. */
const CHAIN_SHARE = 0.5;
/** Poison Dagger's Venom Puff, Gut and Thrown. */
const PUFF = 0.5;
const PUFF_STAB = 0.7;
const PUFF_MOST = 3;
const PUFF_REACH = 40;
const GUT = 1.15;
const GUT_REST = 0.9;
const THROWN_REACH = 260;
const THROWN = 0.95;
/** Bone Prison's Pen, Crushing and Bulwark. */
const PEN_RADIUS = 70;
const PEN_MOST = 8;
const PEN_TIME = 0.5;
const CRUSHING_TIME = 0.7;
// 1.5 seconds at a 50% longer recharge stood 12-21% of the time, and cast on monsters still 350 away (HOR-3519).
const BULWARK_TIME = 2;
const BULWARK_RADIUS = 60;
const BULWARK_WAIT = 2 * BULWARK_RADIUS;
/** The curses' Contagion, Cursed Ground and the rest. */
const CONTAGION_TIME = 0.6;
const CONTAGION_REACH = 80;
const GROUND_REACH = 0.6;
const GROUND_TIME = 4;
const MARK_TIME = 3;
/** Siphon heals this share of what Weaken took off a blow, on top of the full cut (HOR-3493). */
const SIPHON = 0.25;
const SHROUD_RADIUS = 120;
const SPITE = 0.6;
const JUDAS = 2.5;
const COWER_TIME = 0.7;
const HORROR_REACH = 1.5;
const HORROR_REST = 4;
const BLOOD_PACT = 2;
const FEAST = 0.06;
const LEECH = 3;
// At 100, a third of Decrepify's area, its ground never made up for it: 145 holds three quarters (HOR-3519).
const WITHERING = { radius: 145, time: 6 };
const DOOM = { slow: 0.3, blunt: 0.4 };
const MADDING = { radius: 110, time: 4 };
const BEDLAM_RADIUS = 130;
// Lure's totem stands at a monster this far from him at least, in curse range (HOR-3551): at the nearest one it drew
// the pack in onto him.
const LURE_FROM = 200;
const SACRIFICE = 0.25;
const REGICIDE = 0.4;
const REGICIDE_CAP = 0.01;
/** The skeletons' and mages' Legion and Champion, Burning Dead and Attuned. */
const LEGION_MORE = 1.5;
const LEGION = 0.7;
const CHAMPIONS = 3;
const MAGE_CHAMPION = 2.85;
const MAGE_LEGION = 0.66;
const BONE_NOVA_HIT = 0.35;
const FORGE_FIRE = 0.5;
const IMPALER_RADIUS = 8;
const CHAMPION = 3;
const BURNING = 0.92;
const ATTUNED = 0.92;
/** The golems'. */
const TWINS = 0.55;
const MIRE = 0.95;
const HULK = 1.25;
const HULK_LIFE = 1.5;
const GRAPPLE = 1.15;
const GRAPPLE_TIME = 1;
const GRAPPLE_REST = 1;
const TAUNT_REACH = 150;
const TAUNT = 0.95;
const CHARGED_IRON = 0.9;
const ANVIL_RATE = 1.6;
const ANVIL = 1.9;
const ANVIL_STUN = 0.5;
const INFERNO_FIRE = 1.53;
const INFERNO = 0.55;
const FORGE = 1.5;
const STORM_GOLEM = 1;
/** Bone Spear's Boomerang (how far past its mark it flies before it turns), Impaler and Ossuary; Bone Spirit's Reaper. */
const RETURN_PAST = 20;
const IMPALER = 3.4;
const OSSUARY_EVERY = 0.06;
const OSSUARY_TIME = 1.5;
const OSSUARY_TICK = 0.04;
const OSSUARY_RADIUS = 14;
const REAPER = 1.3;
const REAPER_REST = 0.75;
/** Poison Explosion's Miasma, Vile Burst and Fester; Poison Nova's three. */
const MIASMA = 0.6;
const MIASMA_TIME = 3;
const VILE_RADIUS = 50;
const VILE = 1.6;
const FESTER = 0.7;
// Plague Wave's and Venom Ring's reach keep their share of the ring's own (340 and 140 of its 230 before HOR-5412).
const PLAGUE_WAVE = { radius: Math.round((NOVA_REACH * 340) / 230), share: 0.95 };
const VENOM_RING = { radius: Math.round((NOVA_REACH * 140) / 230), share: 1.13 };
const BONE_NOVA = 0.5;
/** Revive's Legion, Champion and Martyr. */
const REVIVE_LEGION = 30;
const REVIVE_CHAMPIONS = 8;
const REVIVE_CHAMPION = 2.2;
const MARTYR = 0.15;
const MARTYR_BLOWS = 0.8;
const MARTYR_MOST = 4;
const MARTYR_REACH = 70;

/**
 * A curse's cast with its modifier (HOR-2581): Contagion, its ground, its toughest alone, round him; what it's laid
 * with otherwise as `castCurse`.
 */
function curseWith(world: World, kind: CurseKind, c: CurseCast, laid: HexOptions = {}) {
  const mod = option(world, kind) ?? null;
  // The option it's laid under goes with it, so a renewal under another takes that one's (hex()).
  const o: HexOptions = { ...laid, mod };
  switch (mod) {
    case 'contagion':
      return castCurse(world, kind, { ...c, time: c.time * CONTAGION_TIME }, { ...o, contagion: true });
    case 'cursedGround':
      return castCurse(world, kind, { ...c, radius: c.radius * GROUND_REACH, ground: GROUND_TIME }, o);
    case 'fog':
      return castCurse(world, kind, { ...c, ground: GROUND_TIME }, o);
    case 'witheringGround':
      return castCurse(world, kind, { ...c, radius: WITHERING.radius, ground: WITHERING.time }, o);
    case 'maddingGround':
      return castCurse(world, kind, { ...c, radius: MADDING.radius, ground: MADDING.time }, o);
    case 'huntersMark':
      return castCurse(world, kind, { ...c, single: true, time: c.time * MARK_TIME }, o);
    case 'judas':
      return castCurse(world, kind, { ...c, single: true }, { ...o, share: (o.share ?? 0) * JUDAS });
    case 'leech':
      return castCurse(world, kind, { ...c, single: true }, { ...o, share: (o.share ?? 0) * LEECH });
    case 'doom':
      return castCurse(world, kind, { ...c, single: true }, { ...o, slow: DOOM.slow, blunt: DOOM.blunt });
    case 'shroud':
      return castCurse(world, kind, { ...c, onHim: true, radius: SHROUD_RADIUS }, o);
    case 'bedlam':
      return castCurse(world, kind, { ...c, onHim: true, radius: BEDLAM_RADIUS }, o);
    case 'siphon':
      return castCurse(world, kind, c, { ...o, siphon: true });
    case 'spite':
      return castCurse(world, kind, c, { ...o, spite: true });
    case 'cower':
      return castCurse(world, kind, { ...c, time: c.time * COWER_TIME }, { ...o, cower: true });
    case 'bloodPact':
      return castCurse(world, kind, c, { ...o, share: (o.share ?? 0) * BLOOD_PACT, pact: true });
    case 'feast':
      return castCurse(world, kind, c, { ...o, share: 0, feast: true });
  }
  return castCurse(world, kind, c, o);
}

/**
 * A cursed monster's death (HOR-2581): Contagion passes its curse to those near it for what's left of it; Feast heals
 * him a share of its life; an Attract mark's Sacrifice bursts on those it drew in.
 */
function passedOn(world: World, f: Field, e: Enemy, h: Hex) {
  if (h.options.contagion) {
    for (const o of enemiesWithin(world, e.x, e.y, CONTAGION_REACH)) {
      if (o !== e && !hexOf(f, o, h.kind) && takes(world, f, o, h.kind)) hex(world, o, h.kind, h.until - world.time, h.options);
    }
  }
  // Its life as it stood (Sacrifice's and Martyr's too): at FEAST it heals what a maxed Life Tap's share of the blows
  // that felled it would have.
  if (h.options.feast) heal(world, e.maxLife * FEAST);
  if (h.options.sacrifice) {
    const burst = e.maxLife * SACRIFICE;
    for (const [o, b] of f.drawn) if (b.victim === e && !o.dead) dealAs(world, 'magic', () => damageEnemy(world, o, burst));
  }
}

/**
 * A hit landing on him (Player.onStruck, HOR-2581): Weaken's Siphon heals a share of what it took off a blow, Iron Maiden's Spite
 * sends back a missile's share, and Terror's Horror casts itself round him. Only a monster's blow (`blow`, a melee
 * swing's parts or a missile's) answers Siphon and Spite: an aura's tick is none, and nothing Weaken cuts.
 */
function struck(world: World, taken: number, element: Element | null, by: Enemy | null, blow: Blow | null) {
  const f = fields.get(world);
  if (!f) return;
  // What Weaken left of the part (its blunt, Decrepify's apart): the rest is what it cut. Not the part a swing's aura
  // adds (monsterAuras.ts auraBlow), which its might doesn't carry, so Weaken doesn't cut.
  const siphon = blow && by && hexOf(f, by, 'weaken');
  const aura = blow?.kind === 'melee' && by?.aura ? auraBlow(by.aura) : null;
  if (siphon?.options.siphon && siphon.blunt < 1 && element !== aura?.element) heal(world, ((taken * (1 - siphon.blunt)) / siphon.blunt) * SIPHON);
  const maiden = blow?.kind === 'missile' && by ? hexOf(f, by, 'ironMaiden') : undefined;
  const reach = by ? SimMath.hypot(by.x - world.player.x, by.y - world.player.y) - by.radius - world.player.radius : 0;
  // The missile as it flew at him, as Iron Maiden's own reflect takes a blow: not what his resistances left of it.
  if (by && maiden?.options.spite && reach > MAIDEN_REACH) reflect(world, by, f.raw, maiden.share * SPITE);
  if (f.horror.level && world.time >= f.horror.next) {
    const l = f.horror.level;
    if (castCurse(world, 'terror', { range: CURSE_RANGE, onHim: true, radius: terrorRadius(l) * HORROR_REACH, time: terrorTime(l) }, { mod: 'horror' })) f.horror.next = world.time + HORROR_REST;
  }
}

/**
 * Blood Golem's Bloodbond (HOR-2581): half of what a hit would take of his life goes to the golem raised under it
 * instead, as much as it has, before his life is touched, so a blow that would have killed him is halved too. While
 * that golem stands it goes in front of the layers that take a share first (absorbs.ts: his Bone Armor, the Sorceress's
 * Energy Shield from gear), checked every frame; what they took comes off first. Without the golem the layers are back
 * as Player.absorbHit, as a restored run's hero has them.
 */
function guardLife(world: World) {
  const player = world.player;
  const bonded = !!bondedGolem(world);
  if (bonded === (player.absorbHit === bloodbond)) return;
  player.absorbHit = bonded ? bloodbond : layered(player);
}

/** Each run's bone (boneHit), the hero's and her mercenary's (HOR-4479): what's left of it, and when it was last grown back. */
const bones = new WeakMap<World | Player, { bone: number; at: number }>();
// The checksum's (HOR-7090): a pool that takes hits for her life, as Energy Shield's mana does.
sumState('bone', (world) => (bones.has(world) || (world.merc && bones.has(world.merc.player)) ? { hero: bones.get(world), merc: world.merc && bones.get(world.merc.player) } : undefined));

/**
 * Bone Armor's bone (absorbs.ts): all of a physical hit (what's through his Damage Reduced) as far as it reaches, grown
 * back since the last hit at its whole in BONE_REGROW seconds; none of a fire, cold, lightning, poison or magic one.
 * Its size is its level's now, gear's +skills in, and Bone Wall's and Bone Prison's hard points', so gear that casts it
 * on another class gives her the bone too.
 */
function boneHit(world: World, damage: number, element?: Element | null) {
  if ((element && element !== 'physical') || damage <= 0) return 0;
  const p = world.player;
  const levels = p.passiveLevels ?? {};
  const most = boneArmorAbsorb(d2Level(levels.boneArmor ?? 0, 5), boneSynergy(world, p)) * LIFE_SCALE;
  if (!most) return 0;
  // The mercenary's is his own (a new run brings a new one), his gear's proc's (gearSkills.ts mercBody).
  const owner = p.hireling ? p : world;
  let b = bones.get(owner);
  if (!b) bones.set(owner, (b = { bone: most, at: world.time }));
  b.bone = Math.min(most, b.bone + (most * (world.time - b.at)) / BONE_REGROW);
  b.at = world.time;
  const taken = Math.min(damage, b.bone);
  b.bone -= taken;
  return taken;
}

/**
 * Bone Armor's synergies at their D2 levels: Bone Wall's hard points and Bone Prison's (skills.txt Param8, 15 points a
 * level of each). Bone Prison is a skill he holds, its level his own; a mercenary's bone has neither.
 */
function boneSynergy(world: World, p: Player) {
  if (p.hireling) return 0;
  const prison = world.held?.find((s) => s.id === 'bonePrison')?.level ?? 0;
  return d2Level(boneWallPoints(p), 5) + d2Level(prison, necromancer.skills.bonePrison.maxLevel);
}

/** Bone Wall's hard points, its levels learned (gear's +skills left out), for Bone Armor's synergy. */
function boneWallPoints(p: Player) {
  const bonus = p.allSkills + p.treeSkills[1] + (p.skillLevels?.boneWall ?? 0);
  return Math.max(0, (p.passiveLevels?.boneWall ?? 0) - bonus);
}

/** The Blood Golem raised under Bloodbond, if it stands. */
const bondedGolem = (world: World) => minionsOf(world, 'golem').find((m) => m.def.mod === 'bloodbond' && m.def.sound === 'bloodGolem');

function bloodbond(world: World, damage: number, element?: Element | null) {
  const taken = absorbLayers(world, damage, element);
  const golem = bondedGolem(world);
  if (!golem) return taken;
  const share = Math.min((damage - taken) / 2, Math.max(0, golem.life));
  golem.life -= share;
  return taken + share;
}

/**
 * Monsters a golem's blow pins (Grapple, Anvil, HOR-2581): held where they were struck, their blows held, until their
 * pin runs out; then free until it can take another (pin()).
 */
function holdPinned(world: World, f: Field) {
  for (const [e, p] of f.pinned) {
    if (e.dead || world.time >= p.again) {
      f.pinned.delete(e);
      continue;
    }
    if (world.time >= p.until) continue;
    e.x = p.x;
    e.y = p.y;
    e.sprite.position.set(e.x, e.y);
    hold(e);
  }
}

/** Bone Prison's Bulwark (HOR-2581): while it stands nothing comes within its reach of him. */
function holdBulwark(world: World, f: Field) {
  if (world.time >= f.bulwark) return;
  const { player } = world;
  for (const e of enemiesWithin(world, player.x, player.y, BULWARK_RADIUS)) {
    const d = SimMath.hypot(e.x - player.x, e.y - player.y) || 1;
    const out = BULWARK_RADIUS + e.radius;
    if (d >= out) continue;
    e.x = player.x + ((e.x - player.x) / d) * out;
    e.y = player.y + ((e.y - player.y) / d) * out;
    e.sprite.position.set(e.x, e.y);
  }
}

/**
 * Bone Spear's Boomerang (HOR-2581): once past its mark (turnAt, the seconds that takes) it turns back along its way, as
 * far as it came, piercing all it passes again as it did going out.
 */
const turnAt = new WeakMap<Projectile, number>();
function comeBack(_world: World, p: Projectile) {
  const at = turnAt.get(p);
  if (at === undefined || p.age < at) return;
  turnAt.delete(p);
  p.vx = -p.vx;
  p.vy = -p.vy;
  p.hits.clear();
  p.life = p.age;
}

// ——— What he has out on the field this run ———

interface Field {
  /** His curses on monsters, each of his different ones at once (HOR-1110). */
  hexes: Map<Enemy, Map<CurseKind, Hex>>;
  /** Monsters an Attract mark has drawn in. */
  drawn: Map<Enemy, Brawl>;
  /** The headings of the monsters his curses steer (a swarm's flight, or none), to give back when they lift. */
  headings: Map<Enemy, Enemy['heading']>;
  cages: Cage[];
  /** Lure's totems (HOR-6231). */
  totems: Totem[];
  /** Where Attract's Lures stand and until when, drawn or not: where Terror's frightened run (HOR-8669). */
  lures: { x: number; y: number; until: number }[];
  /**
   * Skill modifiers' own (HOR-2581): Bulwark's walls; monsters a golem pins, held until `until` and not pinned again
   * before `again`; Horror's level and its next; the monsters an Iron Golem's Taunt turned this frame (by the time).
   */
  bulwark: number;
  pinned: Map<Enemy, { x: number; y: number; until: number; again: number }>;
  horror: { level: number; next: number };
  taunted: Map<Enemy, number>;
  /** The hit about to land on him as its avoid roll saw it (ironMaiden): before his resistances, for Spite (HOR-3494). */
  raw: number;
}

const fields = new WeakMap<World, Field>();
/** Where his Attract's Lures stand: for the tests (HOR-8669). */
export const luresOf = (world: World): readonly { x: number; y: number; until: number }[] => fields.get(world)?.lures ?? [];
// The checksum's (HOR-7090): her skills' own state, which plays (a buff's length, its stacks, what it holds).
sumState('necromancer', (world) => fields.get(world));

/** The run's Necromancer state; his update() creates it on the run's first frame. */
function field(world: World): Field {
  let f = fields.get(world);
  if (!f) {
    f = { hexes: new Map(), drawn: new Map(), headings: new Map(), cages: [], totems: [], lures: [], bulwark: 0, pinned: new Map(), horror: { level: 0, next: 0 }, taunted: new Map(), raw: 0 };
    fields.set(world, f);
    ironMaiden(world);
    // His options that answer a hit on him (HOR-2581): Siphon, Spite, Horror. Bloodbond goes before it (guardLife).
    (world.player.onStruck ??= {}).necromancer = struck;
  }
  return f;
}

// ——— Curses ———

type CurseKind = 'amplifyDamage' | 'weaken' | 'dimVision' | 'ironMaiden' | 'terror' | 'lifeTap' | 'decrepify' | 'confuse' | 'attract';

/**
 * Each curse's overlay over the monsters' heads (overlay.txt, through its states.txt state), the colour of the ring
 * drawn where its cast art isn't extracted, and how long it holds each rank (all alike when absent).
 */
const CURSES: Record<CurseKind, { overlay: string; color: number; ranks?: Record<EnemyRank, number> }> = {
  amplifyDamage: { overlay: 'curseamplifydamage', color: 0xb0302a },
  weaken: { overlay: 'curseweaken', color: 0xb06a2a },
  dimVision: { overlay: 'cursedimvision', color: 0x4a5ab8, ranks: SWAYED },
  ironMaiden: { overlay: 'curseironmaiden', color: 0x9a2020 },
  terror: { overlay: 'curseterror', color: 0x7a3aa8, ranks: SWAYED },
  lifeTap: { overlay: 'cursereversevampire', color: 0xd02a5a },
  decrepify: { overlay: 'cursedecrepify', color: 0x8a9a3a },
  confuse: { overlay: 'curseconfuse', color: 0x8a5ac8, ranks: SWAYED },
  attract: { overlay: 'curseattract', color: 0xc84aa8 },
};

/**
 * Curses that take over where a monster goes: D2's AI curses, which last half and a quarter as long on Nightmare and
 * Hell (HOR-448, difficulty.ts curseDivisor). His others last in full, as D2's do.
 */
const STEERING = new Set<CurseKind>(['dimVision', 'terror', 'confuse', 'attract']);

/**
 * Which of his steering curses on one monster takes it where it goes, the first it holds: one at a time, as they'd
 * fight over its heading. Terror first, then Dim Vision, then a brawl (Attract's mark, Confuse), as their order was.
 */
const STEERS: CurseKind[] = ['terror', 'dimVision', 'attract', 'confuse'];

/**
 * His steering curses that let a last wave's champion or unique walk up to him all the same (HOR-9420, the owner, 14 Dec:
 * "Yes, (a)"; field.ts lastWaveElite). Attract isn't one: its mark draws them to the pile he means to blow up.
 */
const LET_GO = new Set<CurseKind>(['terror', 'dimVision', 'confuse']);

/** One line, one or the other on a monster (HOR-1110): Decrepify evolves from Amplify Damage, and replaces it. */
const LINE: Partial<Record<CurseKind, CurseKind>> = { amplifyDamage: 'decrepify', decrepify: 'amplifyDamage' };

/** His curse `kind` on a monster, if it holds it. */
const hexOf = (f: Field, e: Enemy, kind: CurseKind) => f.hexes.get(e)?.get(kind);

/** Every curse of his on every monster. */
function* allHexes(f: Field): Generator<[Enemy, Hex]> {
  for (const [e, held] of f.hexes) for (const h of held.values()) yield [e, h];
}

/** One of his curses on a monster. */
interface Hex {
  kind: CurseKind;
  until: number;
  /** Amplify Damage, Decrepify: the physical resistance it takes off, in D2's percent (combat.ts resistance). */
  physical: number;
  /** Weaken, Decrepify: what its blows are multiplied by, and (Decrepify) its walk and attacks, until it lifts. */
  blunt: number;
  slow: number;
  /** Iron Maiden: the share of its blows it takes back. Life Tap: the share of what it loses that heals him. */
  share: number;
  /** Where it wanders when it finds no one to fight (Confuse). */
  wander: { x: number; y: number };
  /** Dim Vision's: how it mills about while it can't see him (HOR-8995, mill.ts), from the first frame it can't. */
  mill?: Mill;
  /** Confuse, and the monster an Attract marks: it fights the monsters around it. */
  brawl: Brawl | null;
  /** Life Tap: its life when last looked at. */
  life: number;
  /** Skill modifiers' (HOR-2581): Contagion passes it on as it dies, with what it was laid with; Siphon, Spite, Cower, Feast, Sacrifice. */
  options: HexOptions;
}

/** A monster fighting its own: whom it's after, and when it can strike again. */
interface Brawl {
  victim: Enemy | null;
  /** Drawn in by an Attract: it goes for the mark and no one else. */
  fixed: boolean;
  retarget: number;
  next: number;
  /** Drawn in: until when, unless the mark is still close. */
  until: number;
}

interface HexOptions {
  physical?: number;
  blunt?: number;
  slow?: number;
  share?: number;
  /** Confuse, Attract: they fight their own. */
  brawl?: boolean;
  /**
   * The skill modifier option it was laid under (HOR-2581), null for none: a renewal under another replaces what this
   * one set (hex()). A curse Contagion passes on goes with the option it had.
   */
  mod?: string | null;
  /** Skill modifiers (HOR-2581): it passes on as it dies; Weaken heals him; Iron Maiden sends back missiles; Terror holds them still; Life Tap heals on death, or heals his summons; Attract's mark bursts. */
  contagion?: boolean;
  siphon?: boolean;
  spite?: boolean;
  cower?: boolean;
  feast?: boolean;
  pact?: boolean;
  sacrifice?: boolean;
}

interface CurseCast {
  /** How far from him it looks for its mark. */
  range: number;
  radius: number;
  time: number;
  /** The act boss or a super unique in range first. */
  bossFirst?: boolean;
  /** Marks it would rather land on (Dim Vision's archers and casters). */
  prefer?: (e: Enemy) => boolean;
  /** Skill modifiers (HOR-2581): round him, not a mark; the toughest in range alone; on the ground this long after. */
  onHim?: boolean;
  single?: boolean;
  ground?: number;
}

/**
 * Curses the monsters around a mark, with D2's curse cast where it lands and its hit over each. Each of his curses holds
 * beside his others (HOR-1110), so every curse he has goes for the nearest pack: the nearest without it first
 * (HOR-3040), so a cast lands on one whose curse ran out rather than renewing the pack by him over and over. The act
 * boss or a super unique still comes first, cursed or not.
 */
function castCurse(world: World, kind: CurseKind, c: CurseCast, o: HexOptions = {}) {
  const f = field(world);
  const fits = (e: Enemy) => takes(world, f, e, kind);
  const { player } = world;
  let center: { x: number; y: number } | null = null;
  // An item's proc casts on the monster it rolled on (World.procTarget), as D2's: the one struck, or the one that struck
  // her (HOR-6139: Brand's Amplify Damage when struck).
  const on = world.procTarget;
  if (on && !c.onHim && isTarget(on) && fits(on)) center = on;
  else if (c.single) center = toughestOf(nearestEnemies(world, Infinity, c.range).filter(fits));
  else if (c.onHim) center = enemiesWithin(world, player.x, player.y, c.radius).some(fits) ? player : null;
  if (!center && c.bossFirst) {
    center = [world.actBoss, world.boss].find((b) => b && isTarget(b) && fits(b) && SimMath.hypot(b.x - player.x, b.y - player.y) < c.range) ?? null;
  }
  if (!center && !c.onHim && !c.single) {
    const near = nearestEnemies(world, Infinity, c.range).filter(fits);
    const bare = near.filter((e) => !cursedWith(world, f, e, kind));
    center = (c.prefer && bare.find(c.prefer)) || bare[0] || (c.prefer && near.find(c.prefer)) || near[0] || null;
  }
  if (!center) return false;
  const time = STEERING.has(kind) ? aiCurseLength(world.difficulty, c.time) : c.time;
  const victims = c.single ? [center as Enemy] : enemiesWithin(world, center.x, center.y, c.radius);
  for (const e of victims) {
    if (fits(e) && hex(world, e, kind, time, o)) spawnMissile(world, 'curse_hit', e.x, e.y, { follow: e });
  }
  // Cursed Ground and its kin (HOR-2581): it stays on the ground and takes whoever walks in.
  if (c.ground) {
    const lay = (w: World, e: Enemy) => fits(e) && hex(w, e, kind, time, o);
    spawnZone(world, center.x, center.y, c.radius, 0, c.ground, 'cursecast', { fit: 1, flat: true, touch: lay });
  }
  if (!spawnMissile(world, 'cursecast', center.x, center.y)) {
    flash(world, 0.4, center.x, center.y, (g) => g.circle(0, 0, c.radius).stroke({ width: 2, color: CURSES[kind].color }));
  }
  return true;
}

/** Whether a monster holds his curse `kind` now, not run out (HOR-3040). */
function cursedWith(world: World, f: Field, e: Enemy, kind: CurseKind) {
  const h = hexOf(f, e, kind);
  return !!h && h.until > world.time;
}

/** Whether curse `kind` can take a monster: a rank it holds. His other curses on it don't stand in its way (HOR-1110). */
function takes(_world: World, _f: Field, e: Enemy, kind: CurseKind) {
  return rankShare(e, kind) > 0;
}

/** How long curse `kind` holds on `e`, a share of its time: by its rank, and none on a monster D2 never sways (HOR-9561). */
const rankShare = (e: Enemy, kind: CurseKind) => (CURSES[kind].ranks && !swayed(e) ? 0 : (CURSES[kind].ranks?.[e.rank] ?? 1));

/**
 * Lays curse `kind` on a monster for `time` seconds (less on ranks it holds less), with its overlay over the monster's
 * head (afflictions.ts curse()). It holds beside his other curses on it (HOR-1110), the same one again renewing it;
 * Amplify Damage and Decrepify, one line, replace each other.
 */
function hex(world: World, e: Enemy, kind: CurseKind, time: number, o: HexOptions = {}) {
  const t = time * rankShare(e, kind);
  // A Possessed champion takes it as any (HOR-9019).
  if (t <= 0 || !isTarget(e)) return false;
  const f = field(world);
  let held = f.hexes.get(e);
  if (!held) f.hexes.set(e, (held = new Map()));
  let h = held.get(kind);
  if (!h) {
    const other = LINE[kind] && held.get(LINE[kind]);
    if (other) {
      lift(f, e, other);
      uncurse(world, e, CURSES[other.kind].overlay);
      if (!f.hexes.has(e)) f.hexes.set(e, held);
    }
    const a = simRandom() * Math.PI * 2;
    h = { kind, until: 0, physical: 0, blunt: 1, slow: 1, share: 0, wander: { x: SimMath.cos(a) * 0.4, y: SimMath.sin(a) * 0.4 }, brawl: null, life: e.life, options: o };
    held.set(kind, h);
    if (STEERING.has(kind)) {
      f.drawn.delete(e);
      steer(f, e);
    }
  }
  h.until = Math.max(h.until, world.time + t);
  // Renewed under another option than it holds (HOR-2581): it's that one's now, what it sets replaced, not the larger
  // kept (Feast's no share over Life Tap's, Siphon's lighter Weaken over the plain one).
  const changed = o.mod !== undefined && o.mod !== (h.options.mod ?? null);
  if (changed) h.options = o;
  h.physical = changed ? (o.physical ?? 0) : Math.max(h.physical, o.physical ?? 0);
  h.share = changed ? (o.share ?? 0) : Math.max(h.share, o.share ?? 0);
  const blunt = changed ? (o.blunt ?? 1) : Math.min(h.blunt, o.blunt ?? 1);
  if (blunt !== h.blunt) {
    bluntBlows(e, blunt / h.blunt);
    h.blunt = blunt;
  }
  const slow = changed ? (o.slow ?? 1) : Math.min(h.slow, o.slow ?? 1);
  if (slow !== h.slow) {
    e.speed *= slow / h.slow;
    e.haste *= slow / h.slow;
    h.slow = slow;
  }
  if (o.brawl) h.brawl ??= { victim: null, fixed: false, retarget: 0, next: 0, until: Infinity };
  // His curses lower no guard (curse()'s amplify is 0): Amplify Damage and Decrepify lower its physical resistance
  // instead, which breaks only as D2's do (HOR-449).
  curse(world, e, 0, t, CURSES[kind].overlay);
  if (h.physical > 0) {
    const lowering = { by: { physical: h.physical }, until: h.until };
    (e.lowered ??= {}).curse = lowering;
    // What a Terror tier's boss reads of the elites she can hurt (HOR-3409, combat.ts canHurt).
    noteLowering(world, 'curse', lowering.by);
  }
  return true;
}

/**
 * Lifts a curse: gives the monster back its blows and its pace, and where it was going once no other of his curses
 * steers it.
 */
function lift(f: Field, e: Enemy, h: Hex) {
  const held = f.hexes.get(e);
  held?.delete(h.kind);
  if (!held?.size) f.hexes.delete(e);
  if (h.physical > 0 && e.lowered) e.lowered.curse = undefined;
  bluntBlows(e, 1 / h.blunt);
  e.speed /= h.slow;
  e.haste /= h.slow;
  if (STEERING.has(h.kind) && !STEERS.some((k) => held?.has(k))) release(f, e);
}

/** Takes over where a monster goes (Enemy.heading, which walking monsters follow), keeping its own to give back. */
function steer(f: Field, e: Enemy) {
  if (!f.headings.has(e)) f.headings.set(e, e.heading);
}

function release(f: Field, e: Enemy) {
  if (!f.headings.has(e)) return;
  if (!e.dead) e.heading = f.headings.get(e) ?? null;
  f.headings.delete(e);
}

/** Keeps a monster from striking or shooting at him this frame. */
function hold(e: Enemy) {
  e.attackCooldown = Math.max(e.attackCooldown, 0.25);
  e.skillCooldown = Math.max(e.skillCooldown, 0.25);
}

/** What his curses make their monsters do every frame, and their end. */
function curseUpkeep(world: World, f: Field, dt: number) {
  for (const [e, held] of f.hexes) {
    for (const h of [...held.values()]) {
      if (h.kind === 'lifeTap') tap(world, e, h);
      if (e.dead || world.time >= h.until) {
        lift(f, e, h);
        if (e.dead && world.time < h.until) passedOn(world, f, e, h);
        if (h.kind === 'attract' && e.dead && world.time < h.until && !h.options.sacrifice) passMark(world, f, e, h);
      }
    }
    if (!held.size) continue;
    // One of his steering curses takes it where it goes (STEERS). In a tier's last wave Terror, Dim Vision and Confuse
    // leave a champion or a unique walking up to him, their other effects kept (HOR-9420, field.ts lastWaveElite).
    const free = lastWaveElite(world, e);
    const steer = STEERS.map((k) => held.get(k)).find((h) => !!h && !(free && LET_GO.has(h.kind)));
    if (!steer && free && STEERS.some((k) => held.has(k))) e.heading = f.headings.get(e) ?? null;
    if (steer?.kind === 'terror' && steer.options.cower) {
      e.heading = STILL;
      hold(e);
    } else if (steer?.kind === 'terror') flee(world, e);
    else if (steer?.kind === 'dimVision') dim(world, f, e, steer);
    else if (steer?.brawl) fight(world, e, steer.brawl, steer.wander, dt);
    if (held.has('attract')) drawIn(world, f, e);
  }
  for (const [e, b] of f.drawn) {
    if (e.dead || world.time >= b.until || !b.victim || !hexOf(f, b.victim, 'attract')) {
      f.drawn.delete(e);
      release(f, e);
      continue;
    }
    fight(world, e, b, STILL, dt);
  }
}

/** Terror: it runs from him and doesn't attack; archers and casters keep their distance anyway (enemies.ts). */
function flee(world: World, e: Enemy) {
  // To his Attract's Lure while one stands (HOR-8669, the owner, 26 Nov: the skills players skip made wanted; live's
  // T100 board took Terror in 4% of runs): fled from him, they ran out of his Corpse Explosion's reach.
  const lure = field(world).lures.find((s) => s.until > world.time);
  const dx = lure ? lure.x - e.x : e.x - world.player.x;
  const dy = lure ? lure.y - e.y : e.y - world.player.y;
  const d = SimMath.hypot(dx, dy) || 1;
  e.heading = { x: dx / d, y: dy / d };
  hold(e);
}

/**
 * Dim Vision: it sees him only when he's beside it; farther off it mills about where it was cursed, as D2's Dim Vision AI
 * has it (HOR-8995, mill.ts: a short walk one think in five, else it stands), and holds its blows and shots.
 */
function dim(world: World, f: Field, e: Enemy, h: Hex) {
  const { player } = world;
  if (SimMath.hypot(player.x - e.x, player.y - e.y) < SIGHT + e.radius + player.radius) {
    e.heading = f.headings.get(e) ?? null;
    return;
  }
  e.heading = mill((h.mill ??= newMill(world.time)), e, world.time);
  hold(e);
}

/** Life Tap: what the monster lost since last frame, to him, his summons or anything else of his, heals him in part. */
function tap(world: World, e: Enemy, h: Hex) {
  const life = Math.max(0, e.life);
  const lost = h.life - life;
  h.life = life;
  // Not on a NaN (HOR-5930): a monster whose life went NaN healed the hero NaN, a life that never falls to 0.
  if (!(lost > 0)) return;
  // Blood Pact (HOR-2581): his summons take it instead, shared out.
  if (h.options.pact) {
    const minions = minionsOf(world).filter((m) => !m.dying);
    for (const m of minions) m.life = Math.min(m.maxLife, m.life + (lost * h.share) / minions.length);
  } else heal(world, lost * h.share);
}

function heal(world: World, amount: number) {
  const { player } = world;
  if (player.life > 0) player.life = Math.min(player.maxLife, player.life + amount);
}

/** A heading too short to move a monster: it stands its ground, still facing where it pointed. */
const STILL = { x: 0, y: 0 };

/**
 * A monster turned on its own (Confuse, Attract): it walks up to its victim and strikes it with its own blow, or an
 * archer or caster looses its own missile at it from where it stands. Never at him meanwhile.
 */
function fight(world: World, e: Enemy, b: Brawl, wander: { x: number; y: number }, dt: number) {
  hold(e);
  b.retarget -= dt;
  if (!b.fixed && (b.retarget <= 0 || !b.victim || b.victim.dead)) {
    b.victim = nearestOther(world, e, BRAWL_RANGE);
    b.retarget = 0.5;
  }
  const v = b.victim;
  if (!v || v.dead) {
    e.heading = wander;
    return;
  }
  const dx = v.x - e.x;
  const dy = v.y - e.y;
  const d = SimMath.hypot(dx, dy) || 1;
  // Its own blow, as D2's confused monsters strike: his Strength and Bone Wall don't add to it. On an act boss (Regicide,
  // HOR-2581) no more than a sliver of his life.
  const blow = v && v.rank === 'actBoss' ? Math.min(e.damage, v.maxLife * REGICIDE_CAP) : e.damage;
  const shot = e.type.melee.length ? null : e.type.ranged[0];
  if (shot) {
    if (d < BRAWL_SHOT && world.time >= b.next && !e.anim) {
      b.next = world.time + BRAWL_REST / e.haste;
      loose(world, e, v, shot, blow);
    }
    return;
  }
  const reach = e.radius + v.radius + BRAWL_REACH;
  e.heading = d > reach ? { x: dx / d, y: dy / d } : { x: (dx / d) * 0.01, y: (dy / d) * 0.01 };
  if (d > reach || world.time < b.next || e.anim) return;
  b.next = world.time + BRAWL_REST / e.haste;
  swing(e, e.type.melee[0], dx, dy);
  schedule(world, BRAWL_IMPACT, () => {
    if (!e.dead && SimMath.hypot(v.x - e.x, v.y - e.y) <= reach + 20) damageEnemy(world, v, blow);
  });
}

/**
 * Plays a monster's own attack animation at another monster. Its `attack` stays null, so enemies.ts lands nothing on
 * him when the swing's hit frame comes; the blow is dealt here. A suicide minion's swing is its blast, so it doesn't.
 */
function swing(e: Enemy, attack: Attack | undefined, dx: number, dy: number) {
  // Its swing as what plays reads it (enemies.ts modeAnim, HOR-7987): in a lockstep run timed by the extraction's timings
  // whatever this machine's bank holds. Read from the bank, a monster turned on its own swung only where its art was in.
  const anim = attack && modeAnim(e, attack.mode);
  if (!anim || e.type.behaviour === 'suicide') return;
  e.mode = 'attack';
  e.anim = anim;
  e.modeTime = 0;
  e.frame = -1;
  e.attack = null;
  e.skill = null;
  e.direction = d2Direction(dx, dy, anim.directions);
}

/** An archer or caster turned on its own looses its missile at it: one of his projectiles, so it hits monsters. */
function loose(world: World, e: Enemy, v: Enemy, attack: Attack, blow: number) {
  const angle = SimMath.atan2(v.y - e.y, v.x - e.x);
  // From clear of its own body, so it doesn't hit itself.
  const out = e.radius + 10;
  shoot(world, 'brawl', e.x + SimMath.cos(angle) * out, e.y + SimMath.sin(angle) * out, angle, 360, {
    damage: blow,
    life: BRAWL_SHOT / 360,
    radius: 6,
    missile: attack.missile ?? undefined,
  });
  swing(e, attack, v.x - e.x, v.y - e.y);
}

/** The nearest monster to `e` other than itself, within `range`. */
function nearestOther(world: World, e: Enemy, range: number) {
  let best: Enemy | null = null;
  let bestD = range * range;
  world.grid.query(e.x, e.y, range, (o) => {
    if (o === e || !isTarget(o)) return;
    const d = (o.x - e.x) ** 2 + (o.y - e.y) ** 2;
    if (d < bestD) {
      best = o;
      bestD = d;
    }
  });
  return best as Enemy | null;
}

/** Attract: marks the toughest monster of the nearest pack that has no mark yet. */
function attract(world: World, l: number) {
  const f = field(world);
  const marks = [...allHexes(f)].filter(([, h]) => h.kind === 'attract').map(([e]) => e);
  const unmarked = (e: Enemy) => marks.every((m) => SimMath.hypot(m.x - e.x, m.y - e.y) > ATTRACT.radius);
  const candidates = nearestEnemies(world, Infinity, CURSE_RANGE).filter(unmarked);
  const [near] = candidates;
  if (!near) return false;
  // Lure (HOR-2581): a totem of bone on the ground the pack crowds round, at the nearest monster LURE_FROM off or more,
  // else the plain mark (HOR-3551); Sacrifice: the mark bursts as it falls; Regicide: it can mark an act boss, briefer.
  const mod = option(world, 'attract');
  if (mod === 'lure') {
    const { x, y } = world.player;
    const far = candidates.find((e) => SimMath.hypot(e.x - x, e.y - y) >= LURE_FROM);
    if (far) return lure(world, far, l);
  }
  const regicide = mod === 'regicide';
  const time = aiCurseLength(world.difficulty, ATTRACT.time(l)) * (regicide && world.actBoss && SimMath.hypot(world.actBoss.x - near.x, world.actBoss.y - near.y) < PACK ? REGICIDE : 1);
  return setMark(world, toughest(world, f, near, PACK, regicide), time, mod === 'lure' ? null : (mod ?? null));
}

/**
 * Attract's Lure (HOR-2581): a totem of bone where a pack off from him stands, drawing it in round it for a while. The
 * totem is a piece of D2's bone wall, Bone Prison's first (HOR-6231: a flat rectangle stood for it in every game); the
 * rectangle only where that art isn't extracted. In a lockstep run the piece goes by classes.json's numbers whatever art
 * has loaded (summonLook, HOR-7987): the totem stands and crumbles on one clock on the page and in its replay.
 */
function lure(world: World, near: Enemy, l: number) {
  const { x, y } = near;
  // Its reach and time grow with Attract's level by Grim Ward's law (lure.ts, the class balance of 26 Nov): they stood at
  // 220 and 4 s at every level, where the Barbarian's Lure drew half the screen at his.
  const time = lureTime(l);
  const anims = summonLook(world, PRISON_UNITS[0]) ?? undefined;
  const look = anims?.S1 ?? anims?.NU;
  if (anims && look) {
    const sprite = new Sprite(look.frames[0][0]);
    sprite.position.set(x, y);
    sprite.zIndex = y;
    world.layer.addChild(sprite);
    field(world).totems.push({ until: world.time + time, time: 0, crumbling: false, done: false, piece: { sprite, anims } });
  } else {
    flash(world, time, x, y, (g) => g.roundRect(-5, -34, 10, 34, 3).fill({ color: 0xe6dcc0 }).stroke({ width: 1, color: 0x6a604a }));
  }
  // Every monster in reach, uniques and their minions too, as Grim Ward's Lure draws (HOR-9165, the owner, 14 Dec): it
  // drew only normal monsters and champions, and a unique's pack held its ground. An act boss holds his (combat.ts pull).
  lureAt(world, { x, y }, Math.max(ATTRACT.radius, lureReach(l)), time);
  const f = field(world);
  f.lures = f.lures.filter((s) => s.until > world.time);
  f.lures.push({ x, y, until: world.time + time });
  return true;
}

/** Attract: when its mark falls, the curse passes to the toughest monster left around it, for the time it had left. */
function passMark(world: World, f: Field, fallen: Enemy, h: Hex) {
  setMark(world, toughest(world, f, fallen, ATTRACT.radius), h.until - world.time, h.options.mod);
}

/** The toughest monster within `radius` of `around` that Attract can mark: never an act boss. */
function toughest(world: World, f: Field, around: Enemy, radius: number, regicide = false) {
  const pack = enemiesWithin(world, around.x, around.y, radius).filter((e) => (regicide || e.rank !== 'actBoss') && takes(world, f, e, 'attract'));
  return pack.sort((a, b) => b.maxLife - a.maxLife)[0] ?? null;
}

/** Lays Attract on `e` for `time` seconds under option `mod` (HOR-2581), with D2's curse cast over it. */
function setMark(world: World, e: Enemy | null, time: number, mod: string | null | undefined) {
  if (!e || !hex(world, e, 'attract', time, { brawl: true, mod, ...(mod === 'sacrifice' && { sacrifice: true }) })) return false;
  spawnMissile(world, 'curse_hit', e.x, e.y, { follow: e });
  if (!spawnMissile(world, 'cursecast', e.x, e.y)) {
    flash(world, 0.4, e.x, e.y, (g) => g.circle(0, 0, ATTRACT.radius).stroke({ width: 2, color: CURSES.attract.color }));
  }
  return true;
}

/**
 * The monsters around an Attract's mark turn on it, for as long as they're near it: uniques and super uniques too, as
 * D2's Attract turns every monster round its mark (HOR-3061: only normal monsters and champions turned). Act bosses
 * don't, nor monsters another of his curses is already steering.
 */
function drawIn(world: World, f: Field, mark: Enemy) {
  for (const e of enemiesWithin(world, mark.x, mark.y, ATTRACT.radius)) {
    if (e === mark || e.rank === 'actBoss' || e.rank === 'breakable') continue;
    if (STEERS.some((k) => hexOf(f, e, k))) continue;
    const until = world.time + 0.5;
    const b = f.drawn.get(e);
    if (b) {
      b.victim = mark;
      b.until = until;
      continue;
    }
    steer(f, e);
    f.drawn.set(e, { victim: mark, fixed: true, retarget: 0, next: 0, until });
  }
}

/**
 * Iron Maiden: a cursed monster's blow on him comes back on it. Hooked in front of the hit (Player.avoidHit runs before
 * each one lands, as the Druid's Spirit of Barbs is), so it never stops a hit. The blow is the one of a cursed monster in
 * reach that is swinging, as D2's returns melee damage alone: missiles and spells don't come back. Swinging is what plays
 * (its mode, timed by the extraction's timings in an online run), never whether its art is loaded (HOR-8130): one with
 * none loaded, as in every replay, sent a blow back whatever it was doing, and a Demon casting Inferno was paid back in
 * the replay and not on the page.
 */
function ironMaiden(world: World) {
  const { player } = world;
  const before = player.avoidHit;
  // The striker passes through (`melee`): gear's Spirit of Barbs before it answers a melee blow by it alone (HOR-6514).
  player.avoidHit = (w, damage, melee) => {
    if (before?.(w, damage, melee)) return true;
    const f = fields.get(w);
    if (!f) return false;
    f.raw = damage;
    let striker: Hex | null = null;
    let by: Enemy | null = null;
    let nearest = MAIDEN_REACH;
    for (const [e, h] of allHexes(f)) {
      // One run out and not yet lifted sends nothing back (HOR-1037).
      if (h.kind !== 'ironMaiden' || e.dead || w.time >= h.until || e.mode !== 'attack') continue;
      const gap = SimMath.hypot(e.x - w.player.x, e.y - w.player.y) - e.radius - w.player.radius;
      if (gap < nearest) {
        striker = h;
        by = e;
        nearest = gap;
      }
    }
    if (striker && by) reflect(w, by, damage, striker.share);
    return false;
  };
}

/**
 * Iron Maiden's returned blow: D2 returns its physical damage (SkillNec.cpp, dwPhysDamage), resisted as such (HOR-1029),
 * bare: the blow's share in D2's points (DAMAGE_PER_D2 times them here) against monster life, as Spirit of Barbs's
 * thorns (HOR-4942). It took his magic power on top, his Energy and masteries (about 8.8 times on a deep hero).
 */
function reflect(world: World, e: Enemy, blow: number, share: number) {
  dealAs(world, 'physical', () => damageEnemy(world, e, Math.max(MAIDEN_MIN, blow * share) * (LIFE_PER_HP / DAMAGE_PER_D2)));
}

/** The elements Summon Resist gives his summons resistance to (D2's: fire, cold, lightning and poison, not magic). */
const SUMMON_RESISTED: readonly Element[] = ['fire', 'cold', 'lightning', 'poison'];

/**
 * A blow landing on one of his summons (minions.ts MinionDef.struck, HOR-5200), with him in world.player: Summon Resist
 * takes its share of a fire, cold, lightning or poison part, Iron Maiden sends a cursed striker's melee blow back at it,
 * and the Iron Golem's Thorns sends its share back. Returns what the summon's life takes. Till HOR-5200 these answered
 * the crowd's chip (minions.ts crowd), a whole blow resisted when the monster's carried any element.
 */
function guardSummon(world: World, m: Minion, damage: number, element: Element | null, by: Enemy | null, kind: Blow['kind'] | null) {
  const f = field(world);
  world.source = 'summon guard';
  if (by && kind === 'melee' && !by.dead) {
    const h = hexOf(f, by, 'ironMaiden');
    if (h) reflect(world, by, damage, h.share);
    // The Iron Golem's Thorns: the striker takes back its share of the blow.
    if (m.def.sound === 'ironGolem') {
      const back = damage * (golemThorns.get(m.def) ?? IRON_GOLEM.thorns) * spellPower(world, 'physical');
      dealAs(world, 'physical', () => damageEnemy(world, by, back));
    }
  }
  return element && SUMMON_RESISTED.includes(element) ? damage * (1 - Math.min(1, masteryOf(world.player).resist)) : damage;
}

// ——— Bone Prison ———

/** A Bone Prison standing round a monster: D2's four pieces of bone wall rising (S1), standing (NU), crumbling (DT). */
interface Cage {
  e: Enemy;
  x: number;
  y: number;
  until: number;
  /** Seconds since the bones rose, or since they began to crumble. */
  time: number;
  crumbling: boolean;
  done: boolean;
  pieces: { sprite: Sprite; anims: AnimSet }[];
  /** Drawn instead of the pieces where their art isn't extracted. */
  shape: Graphics | null;
  /** Crushing (HOR-2581): what its walls burst for on the caged as it crumbles. */
  burst: number;
}

/** Raises a Bone Prison round a monster, holding it there for `time` seconds. */
function cage(world: World, f: Field, e: Enemy, time: number, burst = 0) {
  // The pieces stand where D2 raises Diablo's round the hero (bonePrison.ts, HOR-920), further apart round a big one.
  const around = prisonSpots(e.x, e.y, Math.max(1, e.radius / PRISON_HERO_RADIUS));
  // Its pieces as what plays reads them (summonLook, HOR-7987): in a lockstep run by classes.json's numbers whatever art
  // has loaded, so the cage stands and crumbles (its DT) on one clock on the page and in its replay. Read from the art,
  // a page whose bone art hadn't come raised the plain shape and crumbled it at CRUMBLE, and parted from its replay.
  const spots = PRISON_UNITS.map((unit, i) => ({ anims: summonLook(world, unit) ?? undefined, ...around[i] }));
  const pieces: Cage['pieces'] = [];
  let shape: Graphics | null = null;
  if (spots.every((s) => s.anims && (s.anims.S1 ?? s.anims.NU))) {
    for (const s of spots) {
      const anims = s.anims!;
      const sprite = new Sprite((anims.S1 ?? anims.NU)!.frames[0][0]);
      sprite.position.set(s.x, s.y);
      sprite.zIndex = s.y;
      world.layer.addChild(sprite);
      pieces.push({ sprite, anims });
    }
  } else {
    shape = new Graphics();
    for (const s of spots) shape.roundRect(s.x - e.x - 4, s.y - e.y - 26, 8, 26, 3).fill({ color: 0xe6dcc0 }).stroke({ width: 1, color: 0x6a604a });
    shape.position.set(e.x, e.y);
    shape.zIndex = e.y + 1;
    world.layer.addChild(shape);
  }
  f.cages.push({ e, x: e.x, y: e.y, until: world.time + time, time: 0, crumbling: false, done: false, pieces, shape, burst });
}

/**
 * Holds caged monsters where the bones rose (they can't walk out, nor swing, shoot or cast through them) and plays the
 * bones. D2 1.14d's Bone Prison raises a ring of bone wall right round its target (skills.txt summon bonewall): units
 * on the Necromancer's side that a monster's missile strikes and stops on, as Bone Wall's do, so a caged archer's
 * arrows and a caster's bolts hit the bone. Here there are no walls to hit, so its shots and spells wait
 * while it's caged, as its blows do. They flew out before (HOR-4074). An act boss's still fly: its cage comes back
 * nearly as soon as it falls, and with them held too the boss would do nothing all fight (the owner, 28 Oct).
 */
function updateCages(world: World, f: Field, dt: number) {
  holdPinned(world, f);
  holdBulwark(world, f);
  for (const c of f.cages) {
    c.time += dt;
    if (!c.crumbling && (c.e.dead || world.time >= c.until)) {
      c.crumbling = true;
      c.time = 0;
      if (c.burst && !c.e.dead) dealAs(world, 'magic', () => damageEnemy(world, c.e, c.burst));
    }
    if (!c.crumbling) {
      c.e.x = c.x;
      c.e.y = c.y;
      c.e.sprite.position.set(c.x, c.y);
      c.e.attackCooldown = Math.max(c.e.attackCooldown, 0.25);
      if (c.e.rank !== 'actBoss') c.e.skillCooldown = Math.max(c.e.skillCooldown, 0.25);
    }
    const crumble = Math.max(CRUMBLE, ...c.pieces.map((p) => span(p.anims.DT)));
    if (c.crumbling && c.time >= crumble) {
      c.done = true;
      for (const p of c.pieces) p.sprite.destroy();
      c.shape?.destroy();
      continue;
    }
    for (const p of c.pieces) drawPiece(p, c);
    if (c.shape) c.shape.alpha = c.crumbling ? 1 - c.time / CRUMBLE : 1;
  }
  if (f.cages.some((c) => c.done)) f.cages = f.cages.filter((c) => !c.done);
}

/** Lure's totem (HOR-6231): one piece of bone wall, standing until `until`, as a Bone Prison's pieces do. */
interface Totem {
  until: number;
  /** Seconds since the bone rose, or since it began to crumble. */
  time: number;
  crumbling: boolean;
  done: boolean;
  piece: Cage['pieces'][number];
}

/** Plays Lure's totems: risen, standing for the Lure's time, then crumbling away. */
function updateTotems(world: World, f: Field, dt: number) {
  for (const t of f.totems) {
    t.time += dt;
    if (!t.crumbling && world.time >= t.until) {
      t.crumbling = true;
      t.time = 0;
    }
    if (t.crumbling && t.time >= Math.max(CRUMBLE, span(t.piece.anims.DT))) {
      t.done = true;
      t.piece.sprite.destroy();
      continue;
    }
    drawPiece(t.piece, t);
  }
  if (f.totems.some((t) => t.done)) f.totems = f.totems.filter((t) => !t.done);
}

/** One piece of bone: rising once, then standing, then crumbling once (or fading, without the art for it). */
function drawPiece(p: Cage['pieces'][number], c: { time: number; crumbling: boolean }) {
  const { S1: rise, NU: stand, DT: crumble } = p.anims;
  let anim: Anim | undefined;
  let time = c.time;
  let loop = false;
  if (c.crumbling) {
    anim = crumble ?? stand ?? rise;
    if (!crumble) p.sprite.alpha = Math.max(0, 1 - c.time / CRUMBLE);
  } else if (rise && c.time < span(rise)) {
    anim = rise;
  } else {
    anim = stand ?? rise;
    time = c.time - span(rise);
    loop = !!stand;
  }
  if (!anim) return;
  p.sprite.texture = animFrame(anim, 0, time, D2_FPS, loop);
  p.sprite.anchor.set(anim.anchorX, anim.anchorY);
}

/** Seconds a unit's animation takes to play through once. */
function span(anim: Anim | undefined) {
  return anim ? anim.framesPerDirection / D2_FPS : 0;
}

// ——— Poison Explosion ———

/** A corpse bursts into a cloud of poison gas that poisons everything it reaches, once, for `time` seconds. */
function poisonCloud(world: World, x: number, y: number, dps: number, time: number, radius = PE.radius) {
  for (const e of enemiesWithin(world, x, y, radius)) poison(world, e, dps, time);
  // Its burst, else Poison Nova's gas spreading from the body, else a green cloud.
  if (!spawnMissile(world, 'poisoncorpseexplosion', x, y) && !gasRing(world, x, y)) {
    flash(world, CLOUD_SHOWN, x, y, (g) => g.circle(0, 0, PE.radius).fill({ color: 0x5ac83a, alpha: 0.35 }), GROUND_Z + 2);
  }
}

/** Poison Nova's 'poisonnova' gas, spreading in a little ring out to the cloud's edge. */
function gasRing(world: World, x: number, y: number) {
  const anim = world.art.missiles.poisonnova;
  if (!anim) return false;
  const time = 0.45;
  const speed = PE.radius / time;
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    const vx = SimMath.cos(angle) * speed;
    const vy = SimMath.sin(angle) * speed;
    spawnMissile(world, 'poisonnova', x, y, { direction: missileDirection(vx, vy, anim.directions), vx, vy, duration: time });
  }
  return true;
}

// ——— Summons ———

/** A summon's stats now, so ones already raised keep up with skill and mastery levels. */
interface Stats {
  life: number;
  damage: number;
  speed?: number;
}

/**
 * Raises one more of `group` if there's room, from the nearest fresh corpse when `fromCorpse` (D2 needs one; here the
 * ground serves when there's none). Brings those already up to date either way. False when the group is full.
 */
function raise(world: World, group: string, cap: number, make: () => { def: MinionDef; stats: Stats }, fromCorpse = true): boolean {
  // Gear's charges and procs cast on their own (gearSkills.ts), so what they raise never takes the place of what his own
  // skill raised, nor brings it to the item's level (HOR-3341: Metalgrid's Iron Golem charge kept replacing his Fire
  // Golem, and his next cast the charge's). His own cast takes the gear's place, as a new golem does in D2.
  const gear = isGearCast(world.source);
  if (gear && minionsOf(world, group).some((m) => !m.def.gear)) return false;
  if (!gear) for (const m of minionsOf(world, group)) if (m.def.gear) killMinion(m);
  const { def, stats } = make();
  if (gear) def.gear = true;
  // What a summon's option does is fixed as it rises (HOR-2581): those raised under another go back, so a change in the
  // skill window reaches the group at its next cast, and the option's count holds (Legion's twelve don't stay at
  // Champion's blows, nor Twins' pair beside a lone golem).
  retireStale(world, group, def.mod);
  // A different summon of the same group takes over, as a new golem does in D2 (a Clay Golem gives way to a Fire Golem).
  for (const m of minionsOf(world, group)) if (m.def.sound !== def.sound) killMinion(m);
  const raised = minionsOf(world, group);
  for (const m of raised) refreshMinion(m, stats);
  if (raised.length >= cap) return false;
  const { player } = world;
  const corpse = fromCorpse ? nearestCorpse(world, player, RAISE_RANGE) : null;
  let x: number;
  let y: number;
  if (corpse) {
    takeCorpse(world, corpse);
    ({ x, y } = corpse);
  } else {
    const angle = simRandom() * Math.PI * 2;
    x = player.x + SimMath.cos(angle) * 50;
    y = player.y + SimMath.sin(angle) * 32;
  }
  const m = spawnMinion(world, def, x, y);
  refreshMinion(m, stats);
  m.life = m.maxLife;
  return true;
}

/** What each world's Raise Skeleton and Raise Skeletal Mage have raised toward their next body (raiseArmy). */
const armyCredit = new WeakMap<World, Record<string, number>>();

/**
 * Raise Skeleton's and Raise Skeletal Mage's cast (HOR-1267): `cap` over `before` bodies a cast on the average, so D2's
 * counts fill in as many casts as the counts before them did (8 skeletons at level 8 in six casts, as the six were)
 * and the army stands as soon. One a cast, D2's, left the boss fight with two fewer for its first seconds.
 */
function raiseArmy(world: World, group: string, cap: number, before: number, make: () => { def: MinionDef; stats: Stats }) {
  let credits = armyCredit.get(world);
  if (!credits) armyCredit.set(world, (credits = {}));
  let credit = (credits[group] ?? 0) + cap / before;
  let raised = false;
  while (credit >= 1) {
    if (!raise(world, group, cap, make)) {
      credit = 0;
      break;
    }
    raised = true;
    credit -= 1;
  }
  credits[group] = credit;
  return raised;
}

// His skeletons, mages and golems go for the act boss whenever it's near him (bossFirst), as a D2 summoner sends his
// army at it; left to the nearest of the horde they'd never reach it. Revived monsters fight what's nearest.
function skeleton(world: World, level: number, boost = 1, mod?: string, spread = 1): { def: MinionDef; stats: Stats } {
  const bonus = 1 + masteryOf(world.player).skeleton;
  // Legion (HOR-2581): more, each weaker; Champion: fewer, each stronger; Burning Dead: half their blow fire.
  const share = mod === 'legion' ? LEGION : mod === 'champion' ? CHAMPION : mod === 'burningDead' ? BURNING : 1;
  const stats = {
    life: skeletonLife(level) * bonus * boost * (mod === 'burningDead' ? 1 : share) * lifeHere(world, 'skeleton') * lifeShare(spread),
    damage: skeletonHit(world, level, boost) * share * spread,
  };
  const def: MinionDef = {
    group: 'skeleton',
    struck: guardSummon,
    mod: mod ?? null,
    anims: summonLook(world, 'skeleton'),
    life: stats.life,
    damage: stats.damage,
    speed: 170,
    radius: 11,
    attackRate: SKELETON_ATTACK,
    reach: 8,
    sound: 'skeleton',
    bossFirst: true,
    ...(mod === 'burningDead' && {
      strike: (w: World, m: Minion, t: Enemy) => {
        dealAs(w, 'physical', () => damageEnemy(w, t, m.damage / 2));
        dealAs(w, 'fire', () => damageEnemy(w, t, m.damage / 2));
      },
    }),
  };
  return { def, stats };
}

/** How many of an army stand with `skill`'s modifier (HOR-2581): Legion half again as many, Champion three. */
function armyCap(world: World, skill: string, cap: number) {
  const mod = option(world, skill);
  return mod === 'legion' ? Math.round(cap * LEGION_MORE) : mod === 'champion' ? Math.min(cap, CHAMPIONS) : cap;
}

// D2's skeletal mages each get one element: their missiles are NecroMage1–4, drawn as these, and each wears its element
// on its hands (HOR-879): classes.json's look of it (tools/extract-classes.ts SUMMON_ELEMENTS), MAGE_LOOKS.
const MAGE_BOLTS: { element: Element; missile: string; look: string; chill?: number }[] = [
  { element: 'fire', missile: 'firebolt', look: 'skeletalMageFire' },
  { element: 'cold', missile: 'icebolt', look: 'skeletalMageCold', chill: 1.2 },
  { element: 'lightning', missile: 'chargedbolt', look: 'skeletalMageLightning' },
  { element: 'poison', missile: 'poisonnova', look: 'skeletalMagePoison' },
];
/** The mages' four looks, one an element (classes/skillArt.ts loads them with Raise Skeletal Mage). */
export const MAGE_LOOKS = MAGE_BOLTS.map((b) => b.look);

function mage(world: World, level: number, spread = 1): { def: MinionDef; stats: Stats } {
  const bonus = 1 + masteryOf(world.player).skeleton;
  const bolt = MAGE_BOLTS[Math.floor(simRandom() * MAGE_BOLTS.length)];
  // Legion (HOR-2581): more, each weaker; Champion: fewer, each stronger; Attuned: each bolt the element its target
  // resists least, weaker.
  const mod = option(world, 'raiseSkeletalMage');
  const share = mod === 'legion' ? MAGE_LEGION : mod === 'champion' ? MAGE_CHAMPION : mod === 'attuned' ? ATTUNED : 1;
  // Its bolts come on its own clock, after the cast has put world.synergy back: its blow keeps the cast's (gear's
  // +skills by softScale, HOR-901), as D2's soft points raise a summon's damage (HOR-1033), and mageBolt prices the bolt
  // on synergy 1.
  // Its share of the army's whole as gear raises more of them (HOR-8773, armySpread).
  const stats = { life: mageLife(level) * bonus * (mod === 'attuned' ? 1 : share) * lifeHere(world, 'mage') * lifeShare(spread), damage: mageBlow(world, level) * (world.synergy ?? 1) * share * spread };
  const def: MinionDef = {
    group: 'mage',
    struck: guardSummon,
    mod: mod ?? null,
    // Its element's look; an extraction from before HOR-879 has only the one, with no element.
    anims: summonLook(world, bolt.look) ?? summonLook(world, 'skeletalMage'),
    life: stats.life,
    damage: stats.damage,
    speed: 160,
    radius: 10,
    attackRate: MAGE_ATTACK,
    reach: 230,
    sound: 'skeletalMage',
    bossFirst: true,
    // Its bolt is missiles.txt necromage1-4's element (HOR-1029).
    element: bolt.element,
    strike: (w, m, t) => mageBolt(w, m, t, mod === 'attuned' ? attuned(w, t) : bolt),
  };
  return { def, stats };
}

/** Attuned (HOR-2581): the bolt of the element `t` resists least, of fire, cold and lightning. */
function attuned(world: World, t: Enemy) {
  const bolts = MAGE_BOLTS.filter((b) => b.element !== 'poison');
  return bolts.reduce((best, b) => (damageShare(world, t, b.element) > damageShare(world, t, best.element) ? b : best), bolts[0]);
}

function mageBolt(world: World, m: Minion, t: Enemy, bolt: (typeof MAGE_BOLTS)[number]) {
  // Its own element's, whatever it was raised with (Attuned).
  const element = bolt.element;
  return dealAs(world, element, () => mageBoltAs(world, m, t, bolt));
}

function mageBoltAs(world: World, m: Minion, t: Enemy, bolt: (typeof MAGE_BOLTS)[number]) {
  // m.damage is mageBlow() at the cast's synergy (mage()): its bolt is mageHit().
  const damage = m.damage * power({ player: world.player, synergy: 1 }, bolt.element);
  const angle = angleTo(m, t);
  // Mages cast from about chest height.
  const y = m.y - 20;
  if (bolt.element === 'poison') {
    // A poison bolt poisons rather than hits, so it finds its own victim.
    shoot(world, 'mageBolt', m.x, y, angle, 300, {
      damage: 0,
      life: 1.1,
      radius: 0,
      missile: bolt.missile,
      onFly: (w, p) => {
        const [e] = touching(w, p.x, p.y + 20, 8);
        if (!e) return;
        poison(w, e, damage, POISON_TIME);
        p.life = 0;
      },
    });
    return;
  }
  shoot(world, 'mageBolt', m.x, y, angle, 330, { damage, life: 1.1, radius: 6, chill: bolt.chill, missile: bolt.missile });
}

function golemBonus(world: Caster) {
  const level = masteryOf(world.player).golem;
  // Its velocity is D2's dm 0 → 40 at the D2 level (HOR-745); its life and damage go up a share a level, as D2's ln.
  return { life: 1 + 0.25 * level, damage: 1 + 0.1 * level, speed: 1 + (level > 0 ? diminishing(0, 40, d2Level(level, 5)) : 0) / 100 };
}

/** How many golems of `skill` stand (HOR-2581): Twins two. */
const golems = (world: World, skill: string) => (option(world, skill) === 'twins' ? 2 : 1);

function clayGolem(world: World, level: number): { def: MinionDef; stats: Stats } {
  const bonus = golemBonus(world);
  // Twins (HOR-2581): two, each weaker; Mire: its splash slows too; Hulk: harder on its target (its splash as before)
  // and tougher.
  const mod = option(world, 'clayGolem');
  const share = mod === 'twins' ? TWINS : mod === 'mire' ? MIRE : mod === 'hulk' ? HULK : 1;
  const stats = {
    life: golemLife(level) * bonus.life * (mod === 'twins' ? TWINS : mod === 'hulk' ? HULK_LIFE : 1) * lifeHere(world, 'clayGolem'),
    damage: golemHit(world, golemDamage(level), 'physical') * share * damageHere(world, 'clayGolem'),
    speed: 125 * bonus.speed,
  };
  const def: MinionDef = {
    group: 'golem',
    meter: 'clayGolem',
    struck: guardSummon,
    mod: mod ?? null,
    anims: summonLook(world, 'clayGolem'),
    ...stats,
    radius: 16,
    attackRate: GOLEM_ATTACK,
    reach: 10,
    sound: 'clayGolem',
    bossFirst: true,
    // D2's Clay Golem slows what it hits.
    strike: (w, m, t) => smash(w, m, t, 1.5, mod === 'hulk' ? 0.6 / share : 0.6, mod === 'mire' ? 1.5 : 0),
  };
  return { def, stats };
}

/** A Blood Golem at its level `l`, `blow` its blow's share (an item's, gearBloodGolemBlow). */
function bloodGolem(world: World, l: number, blow = 1): { def: MinionDef; stats: Stats } {
  const bonus = golemBonus(world);
  const boost = evolvedScale('bloodGolem', l);
  // Twins (HOR-2581): two, each weaker; Bloodbond: no healing (bloodbond()); Grapple: harder on its target (its splash
  // as before), pinning it.
  const mod = option(world, 'bloodGolem');
  const share = mod === 'twins' ? TWINS : mod === 'grapple' ? GRAPPLE : 1;
  const stats = {
    life: BLOOD_GOLEM.life * bonus.life * boost * (mod === 'twins' ? TWINS : 1) * lifeHere(world, 'bloodGolem'),
    damage: golemHit(world, BLOOD_GOLEM.damage, 'physical', boost) * blow * share * damageHere(world, 'bloodGolem'),
    speed: 130 * bonus.speed,
  };
  const def: MinionDef = {
    group: 'golem',
    meter: 'bloodGolem',
    struck: guardSummon,
    mod: mod ?? null,
    anims: summonLook(world, 'bloodGolem'),
    ...stats,
    radius: 17,
    attackRate: GOLEM_ATTACK,
    reach: 10,
    sound: 'bloodGolem',
    bossFirst: true,
    strike: (w, m, t) => {
      smash(w, m, t, 0, mod === 'grapple' ? 0.6 / share : 0.6);
      if (mod === 'grapple') pin(w, t, GRAPPLE_TIME, GRAPPLE_REST);
      if (mod !== 'bloodbond') heal(w, m.damage * BLOOD_GOLEM.heal);
    },
  };
  return { def, stats };
}

/** An Iron Golem at its level `l`, sending back `thorns` of each blow (an item's, gearIronGolemThorns). */
function ironGolem(world: World, l: number, thorns = IRON_GOLEM.thorns): { def: MinionDef; stats: Stats } {
  const bonus = golemBonus(world);
  const boost = evolvedScale('ironGolem', l);
  // Taunt (HOR-2581): the monsters round it go for it, its blow weaker; Charged Iron: half lightning; Anvil: slower,
  // harder blows that stun (its splash as before).
  const mod = option(world, 'ironGolem');
  const share = mod === 'taunt' ? TAUNT : mod === 'anvil' ? ANVIL : mod === 'chargedIron' ? CHARGED_IRON : 1;
  const stats = {
    life: IRON_GOLEM.life * bonus.life * boost * lifeHere(world, 'ironGolem'),
    damage: golemHit(world, IRON_GOLEM.damage, 'physical', boost) * share * damageHere(world, 'ironGolem'),
    speed: 125 * bonus.speed,
  };
  const def: MinionDef = {
    group: 'golem',
    meter: 'ironGolem',
    struck: guardSummon,
    mod: mod ?? null,
    anims: summonLook(world, 'ironGolem'),
    ...stats,
    radius: 18,
    attackRate: mod === 'anvil' ? ANVIL_RATE : GOLEM_ATTACK,
    reach: 10,
    sound: 'ironGolem',
    bossFirst: true,
    strike: (w, m, t) => {
      if (mod === 'chargedIron') smash(w, m, t, 0, 0.6, 0, 'lightning');
      else smash(w, m, t, 0, mod === 'anvil' ? 0.6 / share : 0.6);
      if (mod === 'anvil') pin(w, t, ANVIL_STUN);
    },
    ...(mod === 'taunt' && { aura: (w: World, m: Minion) => taunting(w, m) }),
  };
  golemThorns.set(def, thorns);
  return { def, stats };
}

const HOLY_FIRE = { radius: 110, every: 1, loop: 12 / 25 };

function fireGolem(world: World, l: number): { def: MinionDef; stats: Stats } {
  const bonus = golemBonus(world);
  const boost = evolvedScale('fireGolem', l);
  // Inferno (HOR-2581): its Holy Fire harder, its blow weaker; Forge: half the Holy Fire, a harder blow; Storm Golem:
  // half its blow lightning.
  const mod = option(world, 'fireGolem');
  const share = mod === 'inferno' ? INFERNO : mod === 'forge' ? FORGE : mod === 'stormGolem' ? STORM_GOLEM : 1;
  const stats = {
    life: FIRE_GOLEM.life * bonus.life * boost * lifeHere(world, 'fireGolem'),
    damage: golemHit(world, FIRE_GOLEM.damage, 'fire', boost) * share * damageHere(world, 'fireGolem'),
    speed: 135 * bonus.speed,
  };
  const def: MinionDef = {
    group: 'golem',
    meter: 'fireGolem',
    struck: guardSummon,
    mod: mod ?? null,
    anims: summonLook(world, 'fireGolem'),
    ...stats,
    radius: 18,
    attackRate: GOLEM_ATTACK,
    reach: 10,
    sound: 'fireGolem',
    bossFirst: true,
    // monstats firegolem: its blow and its Holy Fire are fire (HOR-1029).
    element: 'fire',
    strike: (w, m, t) => {
      smash(w, m, t, 0, 0.6, 0, mod === 'stormGolem' ? 'lightning' : undefined);
      spawnMissile(w, 'fireexplode', t.x, t.y - 20);
    },
    aura: (w: World, m: Minion) => holyFire(w, m, mod === 'inferno' ? INFERNO_FIRE / INFERNO : mod === 'forge' ? FORGE_FIRE / FORGE : 1),
  };
  return { def, stats };
}

/**
 * A golem's blow lands on its target and on whatever crowds it, `splash` of it (Hulk, Grapple and Anvil keep the splash
 * a blow without them would have, HOR-2581); Mire's splash slows too, and Charged Iron's and Storm Golem's blows are
 * half `half`.
 */
function smash(world: World, m: Minion, t: Enemy, chill = 0, splash = 0.6, splashChill = 0, half?: Element) {
  const land = (e: Enemy, dealt: number, cold: number) => {
    if (!half) return damageEnemy(world, e, dealt, cold);
    damageEnemy(world, e, dealt / 2, cold);
    dealAs(world, half, () => damageEnemy(world, e, dealt / 2));
  };
  land(t, m.damage, chill);
  if (splash) for (const e of enemiesWithin(world, t.x, t.y, GOLEM_SMASH)) if (e !== t) land(e, m.damage * splash, splashChill);
}

/**
 * Grapple and Anvil (HOR-2581): the monster a golem struck is held where it stands `time`, its blows with it, and can't
 * be pinned again for `rest` after: Grapple's golem swings as often as its pin lasts, which would hold its target for
 * good. Never an act boss, which no golem holds (as Terror and Confuse don't sway one).
 */
function pin(world: World, e: Enemy, time: number, rest = 0) {
  if (e.dead || e.rank === 'actBoss') return;
  const f = field(world);
  const held = f.pinned.get(e);
  if (held && world.time < held.again) return;
  f.pinned.set(e, { x: e.x, y: e.y, until: world.time + time, again: world.time + time + rest });
}

/**
 * Iron Golem's Taunt (HOR-2581): the monsters round it turn on it, not him, their own heading kept to give back as his
 * curses keep it (steer()); endTaunts() gives it back once it's out of reach, or the golem is gone.
 */
function taunting(world: World, m: Minion) {
  const f = field(world);
  for (const e of enemiesWithin(world, m.x, m.y, TAUNT_REACH)) {
    if (e.rank === 'actBoss') continue;
    steer(f, e);
    f.taunted.set(e, world.time);
    const d = SimMath.hypot(m.x - e.x, m.y - e.y) || 1;
    e.heading = { x: (m.x - e.x) / d, y: (m.y - e.y) / d };
  }
}

/**
 * Lets go of the monsters no Taunt turned this frame (out of its reach, the golem slain or sent back for another
 * option): each goes back to where it was going, chasing him, unless a curse of his is steering it.
 */
function endTaunts(world: World, f: Field) {
  for (const [e, at] of f.taunted) {
    if (at === world.time && !e.dead) continue;
    f.taunted.delete(e);
    if (!f.drawn.has(e) && !STEERS.some((k) => hexOf(f, e, k))) release(f, e);
  }
}

/** Fire Golem's Holy Fire: burns everything near it every second, its flames looping round it. */
function holyFire(world: World, m: Minion, share = 1) {
  if (m.timer < HOLY_FIRE.loop) return;
  m.timer = 0;
  spawnMissile(world, 'aura_holyfire_back', m.x, m.y, { follow: m });
  spawnMissile(world, 'aura_holyfire_front', m.x, m.y, { follow: m });
  // Two loops of the flames make a second.
  if (simRandom() < HOLY_FIRE.loop / HOLY_FIRE.every) {
    damageArea(world, m.x, m.y, HOLY_FIRE.radius, m.damage * 0.5 * share);
  }
}

/** The look each revived monster wears, the act's (MonsterBank), held while it stands (keepRevived). */
const revivedLooks = new WeakMap<Minion, string | null>();

/**
 * Keeps his revived monsters' looks in the monster bank a few seconds at a time while they stand. While the bank waits
 * for room for what the act must have (on a phone a tier's boss, monsterBank.ts fitPhone), one whose look the act no
 * longer asks for falls, as the field's monsters of that look give way: held for its whole 180 s, the boss waited on
 * them (HOR-3588, as Conversion's did, HOR-3435).
 */
function keepRevived(world: World) {
  for (const m of minionsOf(world, 'revive')) {
    const look = revivedLooks.get(m);
    if (!look) continue;
    if (world.monsters.waiting && !kept(world, look)) killMinion(m);
    else world.monsters.hold(look, world.time + REVIVE_HOLD);
  }
}

/**
 * Revive: the freshest slain monster nearby rises, pale, to fight for a while with its own D2 art, up to `most` (an
 * item's: its D2 level, D2's petmax, HOR-5261; every item's raised his 20).
 */
function reviveOne(world: World, l: number, most = REVIVES, gear = 0) {
  // Legion (HOR-2581): more, each weaker; Champion: fewer, stronger, champions first; Martyr: they burst as they fall.
  // Each grows by gear's levels on his own cast, as D2's count does (reviveCount); an item's raises its own D2 count.
  const mod = option(world, 'revive');
  const base = mod === 'legion' ? REVIVE_LEGION : mod === 'champion' ? REVIVE_CHAMPIONS : most;
  // Gear's levels raise the count at Raise Skeleton's pace, the rest in each one's blow and life (HOR-8773).
  const cap = reviveCap(base, gear);
  const fold = reviveFold(base, gear);
  // Those risen under another option go back (raise()): the cap and what each does are the option's on now. Gear's,
  // which takes no option (HOR-5261), leaves his own be.
  if (!castingFromGear(world)) retireStale(world, 'revive', mod ?? null);
  if (minionsOf(world, 'revive').length >= cap) return false;
  // Only of a look still asked for: one on its way out keeps just what its bodies and stragglers play (MonsterBank).
  // Nor of what never walks (HOR-881): a piece of Diablo's Bone Prison, a nest, an egg, a tentacle rose and slid round
  // after him on its standing frame, with no walk or blow to play; D2's Revive raises none of them.
  const fits = (c: Fallen) => (c.rank === 'normal' || c.rank === 'champion') && c.type.speed > 0 && kept(world, c.look);
  const corpse =
    (mod === 'champion' ? nearestCorpse(world, world.player, RAISE_RANGE, (c) => fits(c) && c.rank === 'champion') : null) ?? nearestCorpse(world, world.player, RAISE_RANGE, fits);
  if (!corpse) return false;
  takeCorpse(world, corpse);
  const kind = corpse.type;
  const hit = kind.melee[0]?.damage ?? kind.ranged[0]?.damage ?? 10;
  // Its art is the act's (MonsterBank): keep that look loaded while it fights and falls, a few seconds at a time
  // (keepRevived), so one that gives way doesn't keep it for its whole time (HOR-3588).
  world.monsters.hold(corpse.look, world.time + REVIVE_HOLD);
  const share = mod === 'legion' ? LEGION : mod === 'champion' ? REVIVE_CHAMPION : 1;
  const bonus = (1 + masteryOf(world.player).skeleton) * evolvedScale('revive', l) * share * fold;
  const turned = turnedShare(world);
  const def: MinionDef = {
    group: 'revive',
    struck: guardSummon,
    // Its life is the run's monster's, the tier's in it (MinionDef.ownLife).
    ownLife: true,
    mod: mod ?? null,
    // By its kind's look where the monster fell before its own art came (HOR-7987): with no look, monsterLook went by
    // the bank's art, so a page that had it raised it rising (S1) and one that hadn't struck at once. Drawn with what
    // the bank holds of its look now, never the art the body fell in, which may have been freed since (HOR-6939).
    anims: monsterLook(corpse.look ?? corpse.type.look, world.monsters.raisedArt(corpse.look)),
    // D2's revived walk half again as fast (skills.txt Revive passivestat1 velocitypercent, Param5 50; HOR-8038): it
    // reaches the pack sooner, its walk played as fast. It walked at its own pace, 130 at least.
    velocity: kind.velocity && kind.velocity * REVIVE_VELOCITY,
    // D2's revived monsters have +200% life, three times their own (SKILLNEC_ApplySummonBuffs raises it by Revive's
    // calc1, Param1 200: HOR-2852, where it read twice), and strike with their own blows at their own level, the
    // difficulty's and the tier's climb in them (Fallen.might, HOR-5249: they struck as their Normal selves); never
    // under that, where a Normal act's hit share is less. Skeleton Mastery raises both.
    // Past TURNED_CEILING_TIER both hold at that tier's (HOR-8672, summonBodies.ts turnedShare): his dead hit as his skill
    // does, never as the tier.
    life: (corpse.maxLife * REVIVE_LIFE + 60) * bonus * turned.life,
    damage: hit * Math.max(1, corpse.might) * bonus * spellPower(world, 'physical') * (mod === 'martyr' ? MARTYR_BLOWS : 1) * turned.blow,
    speed: Math.max(kind.speed * REVIVE_VELOCITY, 130),
    radius: kind.radius * (corpse.rank === 'champion' ? 1.35 : 1),
    scale: corpse.rank === 'champion' ? 1.35 : 1,
    attackRate: 1,
    reach: 8,
    lifetime: REVIVE_TIME,
    tint: REVIVE_TINT,
    sound: kind.sound ? `mon.${kind.sound}` : kind.art,
    ...(mod === 'martyr' && { onDeath: martyr }),
  };
  revivedLooks.set(spawnMinion(world, def, corpse.x, corpse.y), corpse.look ?? null);
  const size = kind.radius >= 18 ? 'revivelarge' : kind.radius >= 12 ? 'revivemedium' : 'revivesmall';
  spawnMissile(world, size, corpse.x, corpse.y);
  return true;
}

/** Revive's Martyr (HOR-2581): a revived monster that falls bursts on the nearest round it for a share of its life. */
function martyr(world: World, m: Minion) {
  const burst = m.maxLife * MARTYR;
  dealAs(world, 'physical', () => {
    for (const e of nearestEnemies(world, MARTYR_MOST, MARTYR_REACH, m)) damageEnemy(world, e, burst);
  });
  spawnMissile(world, 'corpseexplosion', m.x, m.y, { direction: Math.floor(cosmeticRandom() * 4) });
}

// ——— Missile behaviour ———

/** Bone Spear's trail of bone shards. */
function boneTrail(world: World, p: Projectile) {
  if (p.timer > 0) return;
  p.timer = 0.035;
  spawnMissile(world, 'bonespeartrail', p.x, p.y, { direction: missileDirection(p.vx, p.vy, 32) });
}

/** Bone Spear's Ossuary (HOR-2581): its trail of bone stays a while, cutting what walks through. */
function ossuary(world: World, p: Projectile) {
  if (p.timer > 0) return;
  boneTrail(world, p);
  p.timer = OSSUARY_EVERY;
  spawnZone(world, p.x, p.y, OSSUARY_RADIUS, p.damage * OSSUARY_TICK, OSSUARY_TIME, 'bonespeartrail', { flat: true });
}

/** Which monster each Bone Spirit is after. */
const quarry = new WeakMap<Projectile, Enemy>();

/**
 * Bone Spirit: turns toward its monster, faster the longer it flies, and bursts on the first monster it touches. When
 * its monster falls first it flies on as it was going: D2's spirits don't look for another (Arreat Summit: a second
 * cast at a monster the first killed is wasted).
 */
function seek(world: World, p: Projectile, dt: number) {
  const [hit] = touching(world, p.x, p.y, 10);
  // Reaper (HOR-2581): harder on an elite or a boss, softer on the rest; Restless: a fallen mark's spirit hunts on.
  const mod = option(world, 'boneSpirit');
  if (hit) {
    damageEnemy(world, hit, p.childDamage * (mod === 'reaper' ? (hit.rank === 'normal' ? REAPER_REST : REAPER) : 1));
    spawnMissile(world, 'bonespiritexplode', p.x, p.y);
    play('boneSpirit.hit');
    p.life = 0;
    return;
  }
  let t = quarry.get(p);
  if (mod === 'restless' && (!t || !isTarget(t))) {
    t = nearestEnemies(world, 1, TARGET_RANGE, p)[0];
    if (t) quarry.set(p, t);
  }
  if (!t || !isTarget(t)) return;
  const want = angleTo(p, t);
  const heading = SimMath.atan2(p.vy, p.vx);
  let turn = want - heading;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  const rate = (3 + p.age * 4) * dt;
  rotateVelocity(p, Math.max(-rate, Math.min(rate, turn)));
}

/** Monsters whose bodies touch a circle, nearest first. */
function touching(world: World, x: number, y: number, radius: number) {
  const found: Enemy[] = [];
  world.grid.query(x, y, radius + MAX_RADIUS, (e) => {
    if (!isTarget(e)) return;
    const r = radius + e.radius;
    if ((e.x - x) ** 2 + (e.y - y) ** 2 <= r * r) found.push(e);
  });
  return found.sort((a, b) => (a.x - x) ** 2 + (a.y - y) ** 2 - ((b.x - x) ** 2 + (b.y - y) ** 2));
}

// ——— Corpses ———

/** A monster slain in the last few seconds: where it lies, what it was, and its body on the floor (effects.ts). */
interface Fallen {
  x: number;
  y: number;
  kind: EnemyKind;
  type: MonsterType;
  /** Its animations and the act look they come from, for Revive. */
  anims: AnimSet | null;
  look: string | null;
  rank: EnemyRank;
  /**
   * What its blows were raised by as it fell, for Revive (HOR-5249): its difficulty's damage, a Terror tier's climb, its
   * elite's own and D2's /players (Enemy.might), without what it stood in or was cursed with (an aura's or a mod's +%
   * damage, a curse's cut). D2 raises the same monster, at its own level.
   */
  might: number;
  maxLife: number;
  /** Its D2 life: its maxLife without the run's toughening (Enemy.toughness). */
  life: number;
  /** Its D2 life at its level, none of its rank's or mods' (Enemy.d2Life): what Corpse Explosion blows up (HOR-5259). */
  d2Life: number;
  /** Its D2 level, for Corpse Explosion's cut when it outlevels her: a Terror tier's monster level, else monsterLevel's. */
  level: number;
  at: number;
  body: Corpse | null;
}

const fallen = new WeakMap<World, Fallen[]>();
const counted = new WeakSet<Enemy>();

function corpsesOf(world: World) {
  let list = fallen.get(world);
  if (!list) fallen.set(world, (list = []));
  return list;
}

/** Notes every monster slain this frame (before the game sweeps them away) and forgets bodies that have faded. */
function collectCorpses(world: World) {
  const list = corpsesOf(world);
  for (const e of world.enemies) {
    if (!e.dead || e.life > 0 || e.rank === 'breakable' || e.restInPeace || counted.has(e)) continue;
    counted.add(e);
    let body: Corpse | null = null;
    for (let i = world.corpses.length - 1; i >= 0 && i >= world.corpses.length - 40; i--) {
      const c = world.corpses[i];
      if (!c.dead && c.sprite.x === e.x && c.sprite.y === e.y) {
        body = c;
        break;
      }
    }
    const d2Life = e.d2Life ?? e.maxLife / e.toughness;
    const level = world.terror ? (e.rank === 'actBoss' ? tierBossLevel(world.terror.tier) : world.terror.level) : monsterLevel(world, e);
    list.push({ x: e.x, y: e.y, kind: e.kind, type: e.type, anims: e.anims, look: e.look, rank: e.rank, might: e.might / Math.max(BLUNT_FLOOR, e.blunted ?? 1) / (e.boost ?? 1), maxLife: e.maxLife, life: e.maxLife / e.toughness, d2Life, level, at: world.time, body });
  }
  let kept = 0;
  for (const c of list) if (world.time - c.at < CORPSE_LIFE && (!c.body || fresh(c.body))) list[kept++] = c;
  list.length = kept;
}

/** The fresh corpse nearest to `from` within `range`, optionally only those `fits` allows. */
function nearestCorpse(world: World, from: { x: number; y: number }, range: number, fits?: (c: Fallen) => boolean) {
  let best: Fallen | null = null;
  let bestD = range * range;
  for (const c of corpsesOf(world)) {
    const d = (c.x - from.x) ** 2 + (c.y - from.y) ** 2;
    if (d < bestD && (!fits || fits(c))) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

/**
 * Where a corpse spell is aimed: the nearest monster with a fresh corpse within `radius`, and that corpse, the one
 * nearest it, as D2's Poison Explosion bursts the corpse nearest where it's cast.
 */
function corpseByTarget(world: World, radius: number) {
  if (corpsesOf(world).length === 0) return null;
  for (const e of nearestEnemies(world, Infinity, TARGET_RANGE)) {
    const c = nearestCorpse(world, e, radius);
    if (c) return c;
  }
  return null;
}

/** Fresh corpses in range of the hero with monsters within `radius`, the most crowded first; only those `fits` allows. */
function corpsesNearMonsters(world: World, radius: number, fits?: (c: Fallen) => boolean) {
  const { player } = world;
  const scored: { c: Fallen; n: number }[] = [];
  for (const c of corpsesOf(world)) {
    if (fits && !fits(c)) continue;
    if ((c.x - player.x) ** 2 + (c.y - player.y) ** 2 > TARGET_RANGE * TARGET_RANGE) continue;
    const n = enemiesWithin(world, c.x, c.y, radius).length;
    if (n > 0) scored.push({ c, n: n + c.maxLife / 1000 });
  }
  scored.sort((a, b) => b.n - a.n);
  // Corpses lying together would blow up the same monsters; spread the picks out.
  const picks: Fallen[] = [];
  for (const { c } of scored) {
    if (picks.every((p) => (p.x - c.x) ** 2 + (p.y - c.y) ** 2 > radius * radius)) picks.push(c);
  }
  return picks;
}

/** Uses a corpse up: it's gone from the floor (its body fades out at once), and no monster raises it (HOR-1044). */
function takeCorpse(world: World, c: Fallen) {
  const list = corpsesOf(world);
  const i = list.indexOf(c);
  if (i >= 0) list.splice(i, 1);
  if (c.body && !c.body.dead) {
    c.body.sprite.visible = false;
    c.body.time = Infinity;
  }
  spendRemains(world, c);
}

/**
 * Blows up `c` (Corpse Explosion's blast, its split already set): D2's 70-120% of its D2 life, cut by his level over a
 * higher corpse's, times `p`, on every monster within `radius`. The monsters it slew.
 */
function explodeCorpse(world: World, c: Fallen, radius: number, p: number, chill: boolean): Enemy[] {
  takeCorpse(world, c);
  const near = enemiesWithin(world, c.x, c.y, radius);
  const blast = c.d2Life * (CE_MIN + simRandom() * (CE_MAX - CE_MIN)) * Math.min(1, world.player.level / c.level);
  damageArea(world, c.x, c.y, radius, blast * p, chill ? 1 : 0);
  play('corpseExplosion.hit');
  const shown = spawnMissile(world, 'corpseexplosion', c.x, c.y, { direction: Math.floor(cosmeticRandom() * 4) });
  spawnMissile(world, 'explodingarrowexp', c.x, c.y, { z: c.y + 2 });
  if (!shown) flash(world, 0.3, c.x, c.y, (g) => g.circle(0, 0, radius).fill({ color: 0xc8401a, alpha: 0.5 }));
  return near.filter((e) => e.dead);
}
