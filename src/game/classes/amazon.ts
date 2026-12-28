// The Amazon: bows, javelins and a warrior's reflexes. Shaped like classes/sorceress.ts (docs/reference/adding-a-class.md).
//
//  - Her arrows and javelins fly through strikes.ts fire(): every hit can be a Critical Strike (a gold glint on the
//    monster) and, with Pierce, fly on. Exploding, Freezing and Immolation Arrow, Lightning Fury and Plague Javelin
//    burst in onHit; Ice Arrow freezes what it hits solid for a moment. Gear's Fires Magic Arrows and Fires
//    Explosive Arrows go on the plain Attack's arrow alone, as D2's (arrowModifier, attack.ts).
//  - She shoots with her bow's attack (A1). The Javelin and Spear tree takes up her javelin-and-buckler loadout: its
//    thrusts (Jab, Fend, Impale, Power Strike and its lightning) play that loadout's attack ('1HT-A1'), its throws
//    its throw ('1HT-TH').
//  - The Valkyrie (companions.ts spawnAlly) wears the Amazon's javelin-and-buckler look recoloured as gold plate: her
//    own D2 sheets (monsters\VK) hold nothing but the spear salute she arrives with, played backwards. The Decoy
//    (spawnLure) is the Amazon's double, as in D2.
//  - Dodge, Avoid and Evade slip monster hits (Player.avoidHit) with her sidestep (S1) and D2's dodge sound, by D2's
//    rules: attacking or standing, Dodge a blow and Avoid a missile; on the move between attacks, Evade either, and only
//    Evade (HOR-1268). Missiles are rolled for as they reach her, so one she slips flies on past. Slow Missiles and Inner Sight work on what's around her from her field's per-frame upkeep.
//  - Poison and Inner Sight's lowered guard are afflictions.ts poison() and curse(), run out in her update().
//  - Synergies are D2 1.14's own (HOR-133, as the Sorceress's in HOR-121): skills.txt EDmgSymPerCalc's par8, and
//    Immolation Arrow's +5% a level of Fire Arrow from its skilldesc, every source in her kit. Those that aren't
//    damage stay out: Ice Arrow's and Freezing Arrow's freeze length from each other, and the Valkyrie's life from
//    Decoy and attack rating from Penetrate.
//  - Numbers are tuned for a survivors pace, not taken from skills.txt, but for how Fire and Cold Arrow stand to Magic
//    Arrow: D2's, at each level (HOR-205, "D2's bow shots" below).
import { sumState } from '../checksum.ts';
import { SimMath } from '../simMath.ts';
import { simRandom } from '../simRandom.ts';
import { TERROR_CAPS, terrorCaps } from '../terrorCaps.ts';
import { castShare } from '../fcr.ts';
import { ColorMatrixFilter, Sprite } from 'pixi.js';
import { curse, freezeUntil, poison, POISON_TINT, updateAfflictions } from '../afflictions.ts';
import { loadSounds, play, soundKeys } from '../audio.ts';
import { attackPower, coldLengthOn, dealAs, enemiesWithin, isImmune, nearestEnemies, power, shrugsOff, splitHit, splitWhile, type Caster } from '../combat.ts';
import { chillLength, freezeLength } from '../difficulty.ts';
import { allySpot, everyFrame, facing, spawnAlly, spawnLure, type Ally, type AllyLook } from '../companions.ts';
import { GROUND_Z } from '../config.ts';
import { drawBolt, flash, rotateVelocity, schedule, shoot, spawnLightning, spawnMissile, spawnZone, ZONE_TICK } from '../effects.ts';
import { cardShare, d2Recipe, d2SkillLevel, lnShare, weaponBonus, weaponHit } from '../weaponRecipe.ts';
import { castingFromCharge, castingFromGear, D2_LEVELS, d2Level, gameLevel, gearD2Level } from '../gearHooks.ts';
import { RUN_STRIDE } from '../heroView.ts';
import { LIFE_SCALE } from '../life.ts';
import { summonClimb } from '../summonBodies.ts';
import { missileDirection } from '../missiles.ts';
import { areaRadius, castOption, modOf } from '../skillMods.ts';
import { animFrame, loadAnim, type Anim } from '../sprites.ts';
import { fire, strike, strikeArea, strikeStats, summonStrike, type FireOptions } from '../strikes.ts';
import type { Element, Enemy, EnemyRank, HostileMissile, Player, Projectile, World } from '../types.ts';
import { classLook, classManifest } from './art.ts';
import { lockstepTimed } from '../timings.ts';
import { d2Average, d2SkillDamage } from './d2Damage.ts';
import { addResist, agree, aimAngle, alongLine, angleTo, AROUND, chainNext, decay, defineClass, dmShare, evolvedScale, linear, plural, TARGET_RANGE, toughestOf, volley } from './kit.ts';
import { lureAt, lureReach } from './lure.ts';
import { keepPlainOffHero } from '../offHero.ts';
import { summonOpacity } from '../unitFade.ts';

const CAST_TIME = 0.36;

const magicArrowCount = (l: number) => 1 + Math.floor((l - 1) / 2);
export const magicArrowDamage = linear(14, 6);
const fireArrowCount = (l: number) => 1 + Math.floor((l - 1) / 3);
const coldArrowCount = (l: number) => 1 + Math.floor((l - 1) / 2);
const coldArrowChill = linear(1.2, 0.1);
const explodingArrowCount = (l: number) => 1 + Math.floor((l - 1) / 3);
const explodingArrowDamage = linear(20, 9);
const explodingArrowRadius = linear(56, 5);
const multipleShotCount = (l: number) => 3 + l;
const multipleShotDamage = linear(12, 5);
const guidedArrowCount = (l: number) => 1 + Math.floor((l - 1) / 3);
/**
 * Guided Arrow's arrow (HOR-1210): D2's is the bow's whole shot (skills.txt SrcDam 128, Multiple Shot's 96) and +5%
 * damage a point past the first (calc1 ln34, Param4), +95% at 20. So it's 4/3 of Multiple Shot's arrow, twice over at
 * 20 points: 2.6 of it (122 at level 8), where 24 + 9 a level was 1.85 (87 against 47). Past D2's 20 points the ratio
 * holds at 20's, as the bow shots' does (likeMagicArrow), and it never deals less than the 24 + 9 a level it was.
 */
const guidedArrowDamage = (l: number) => {
  const d2 = d2Level(Math.min(l, 8), 8);
  return Math.max(24 + 9 * (l - 1), Math.round(multipleShotDamage(l) * (128 / 96) * (1 + 0.05 * (d2 - 1))));
};
const jabDamage = linear(9, 4);
const powerStrikeDamage = linear(28, 11);
const poisonJavelinCount = (l: number) => 1 + Math.floor((l - 1) / 3);
const poisonJavelinDamage = linear(10, 4);
const poisonJavelinPoison = linear(12, 6);
const impaleDamage = linear(50, 20);
const lightningBoltCount = (l: number) => 1 + Math.floor((l - 1) / 3);
const lightningBoltDamage = linear(24, 10);
const valkyrieDamage = linear(22, 9);
const valkyrieAttack = decay(0.8, 0.95);

// ——— D2's bow shots (HOR-205) ———
// D2's Magic, Fire and Cold Arrow are each the bow's own shot (skills.txt SrcDam 128: all of the bow's damage) with
// something added: Magic Arrow 1 magic damage a level (MinDam and MaxDam 1, +1 a level), Fire Arrow 1-4 fire and Cold
// Arrow 3-4 cold (EMin and EMax), rising by their EMinLev and EMaxLev columns. All three loose at her bow's attack rate
// (UseAttackRate, the A1 draw), so Fire and Cold Arrow out-damage Magic Arrow at every level: with her first bow, at the
// D2 level a level here is worth (gearHooks.ts d2Level), Fire Arrow 1.6 to 3 times and Cold Arrow 1.7 to 2.5 times.
// Here they dealt about what Magic Arrow does (16-58 and 14-49 against its 14-56) and drew half again as slowly (as
// every class's later skills do against its first): the bow's shot was there, their fire and cold weren't. They now
// deal Magic Arrow's damage times D2's ratio at each level. Their draw stays, and so do Magic Arrow's numbers (its 4
// times from level 1 to 8 is about D2's 3.8 from 3 to 20 points).

/** Her first bow's shot: a Short Bow (weapons.txt sbw, 1-4) and her 25 Dexterity's +25% (DexBonus 100, charstats). */
const SHORT_BOW_SHOT = 2.5 * 1.25;
/** Her bow skills' maxLevel here, which d2Level counts D2's 20 points over. */
const BOW_LEVELS = 8;

const D2_MAGIC_ARROW = d2Average(1, [1, 1, 1, 1, 1], 1, [1, 1, 1, 1, 1], 8);
const D2_FIRE_ARROW = d2Average(1, [2, 3, 6, 12, 24], 4, [2, 3, 7, 14, 27], 8);
const D2_COLD_ARROW = d2Average(6, [4, 5, 8, 16, 42], 8, [4, 5, 9, 17, 44], 7);

/**
 * A bow skill's shot at level `l`: Magic Arrow's damage, times what D2's shot deals against Magic Arrow's at that D2
 * level. Past the 20 points D2 takes (+skills from gear) the ratio holds at 20's, and the shot grows with Magic Arrow.
 */
const likeMagicArrow = (added: (level: number) => number) => (l: number) => {
  const d2 = d2Level(Math.min(l, BOW_LEVELS), BOW_LEVELS);
  return Math.round((magicArrowDamage(l) * (SHORT_BOW_SHOT + added(d2))) / (SHORT_BOW_SHOT + D2_MAGIC_ARROW(d2)));
};
export const fireArrowDamage = likeMagicArrow(D2_FIRE_ARROW);
export const coldArrowDamage = likeMagicArrow(D2_COLD_ARROW);
/**
 * The bow's shot's share of a Fire Arrow's or Cold Arrow's hit at level `l` (HOR-555): physical, as D2's (skills.txt
 * SrcDam 128), the rest the fire or cold it adds (combat.ts splitHit): Fire Arrow's 0.32 at level 1, 0.23 at 2 and 0.04 at
 * 8, as its fire grows past a Short Bow's shot.
 */
export const shotShare = (added: (level: number) => number) => (l: number) => {
  const d2 = d2Level(Math.min(l, BOW_LEVELS), BOW_LEVELS);
  return SHORT_BOW_SHOT / (SHORT_BOW_SHOT + added(d2));
};
export const fireArrowShot = shotShare(D2_FIRE_ARROW);
export const coldArrowShot = shotShare(D2_COLD_ARROW);

// ——— D2's spear thrusts (HOR-1524) ———
// D2's Power Strike, Charged Strike and Lightning Strike thrust with her weapon (skills.txt SrcDam 128, or blank, which
// D2 takes as 128) and add their lightning (EMin and EMax) to the blow. So a lightning immune takes the weapon's part,
// and a critical strike doubles that part alone. Charged Strike's bolts and Lightning Strike's chain are lightning
// alone. Each thrust keeps its number here; D2's physical share of it at the skill's level, with the worn weapon's
// blow, takes her physical scaling, and the rest her lightning scaling, as Fire Arrow's bow shot is split (shotShare).

/** Each thrust's lightning, D2's average at a D2 level (skills.txt EMin, EMax and their Lev columns, HitShift 8). */
const D2_POWER_STRIKE = d2Average(1, [0, 0, 0, 0, 0], 16, [18, 36, 54, 72, 90], 8);
const D2_CHARGED_STRIKE = d2Average(1, [0, 0, 0, 0, 0], 30, [12, 16, 20, 24, 28], 8);
const D2_LIGHTNING_STRIKE = d2Average(1, [0, 0, 0, 0, 0], 25, [10, 15, 20, 25, 30], 8);
/** Her first javelin's blow in D2's points (weapons.txt jav, 1-5): what a thrust carries with no weapon worn. */
const JAVELIN_BLOW = 3;

/**
 * The share of a thrust that is her weapon's physical blow (HOR-1524): the worn weapon's D2 average with its Enhanced
 * Damage and flat damage (Player.blow), raised by the skill's own +% damage (`enhanced`), against that and the skill's
 * `lightning`. A Matriarchal Javelin of +175% (115) is 26% of a Power Strike at 20 points.
 */
export function thrustShare(player: Player, lightning: number, enhanced = 0) {
  const blow = (player.blow?.physical || JAVELIN_BLOW) * (1 + enhanced / 100);
  return blow / (blow + lightning);
}

// Past the skill's top level (gear's +skills) the share holds at the top's, as the bow shots' does (shotShare), so
// gear's +skills grow the thrust as they did (skills.ts softScale), and its evolutions' bolts and chain with it.
export const powerStrikeShare = (player: Player, l: number) => thrustShare(player, D2_POWER_STRIKE(d2Level(Math.min(l, 8), 8)));
/** An evolution's one level stands for D2's 20 points; Charged Strike's +% damage is skills.txt calc1's 3 + 20 / 5. */
export const chargedStrikeShare = (player: Player) => thrustShare(player, D2_CHARGED_STRIKE(D2_LEVELS), 3 + D2_LEVELS / 5);
/** Lightning Strike's +% damage is skills.txt calc1's 20. */
export const lightningStrikeShare = (player: Player) => thrustShare(player, D2_LIGHTNING_STRIKE(D2_LEVELS), 20);

const STRAFE_ARROWS = 12;
/**
 * Strafe's arrow (HOR-1209): D2's is Multiple Shot's (skills.txt SrcDam 96 on both: three quarters of the bow's damage)
 * with Strafe's +5% damage a level on top (Param1 and Param2, calc2 ln12), +100% at the 20 points an evolution's one level
 * stands for. So it's twice a maxed Multiple Shot's arrow, 94. It was 44, 0.94 of one: Strafe as a whole matched a
 * maxed Multiple Shot (HOR-387), not its arrow twice over.
 */
const STRAFE_DAMAGE = 2 * multipleShotDamage(BOW_LEVELS);
const FURY_BOLTS = 10;
const FURY_REACH = 250;
const FURY_JAVELINS = 3;
/** Its javelin and each fork: 70 dealt 0.7-0.8 of a maxed Lightning Bolt, piercing its line (HOR-387). */
const FURY_DAMAGE = 100;
const SEEKERS = 4;
/**
 * Each Widowmaker arrow hunts through 9 monsters and no more (HOR-3382, the user's exception to buffs-only for this
 * skill). It went through 6, then on with her Pierce (85% maxed, and every Widowmaker Amazon holds it) at every hit
 * after; D2's guidedarrow never rolls Pierce (missiles.txt). On the live Terror boards (26 Oct) 620 of 631 Amazons ran
 * it and cleared tiers 1-15 in 2:18 against 3:08 for her Lightning Fury and 4:10-5:25 for the other classes. Through 9
 * with no Pierce it deals half its horde damage in the skill ladder's Terror 1 and 4: 377k a second where it dealt 753k.
 */
const SEEKER_PIERCE = 8;
/**
 * Widowmaker's arrow: 65 was 0.75 of a maxed Guided Arrow's 87 (HOR-387), so its 4 arrows matched Guided Arrow's 3 on
 * one monster. It keeps that share of Guided Arrow's arrow on D2's ratio (HOR-1210), so the evolution still never deals
 * less than what it replaces.
 */
const SEEKER_DAMAGE = Math.round((65 * guidedArrowDamage(BOW_LEVELS)) / 87);
// Ice Arrow: arrows a volley, and seconds what they hit stays frozen solid. Each is a maxed Cold Arrow's shot: D2's Ice
// Arrow is the bow's shot plus more cold than Cold Arrow's at the same points (6-10 against 3-4, rising 6 a level against
// 2), so the evolution never deals less than what it replaces (HOR-205).
const ICE_ARROWS = 4;
const ICE_FREEZE = 1.2;
export const ICE_ARROW_DAMAGE = coldArrowDamage(BOW_LEVELS);
// Freezing and Immolation Arrow: arrows a volley; Freezing Arrow's burst reaches this far.
const BURST_ARROWS = 3;
const FREEZE_RADIUS = 110;
/** How much of a freeze holds, by rank: bosses shake it off sooner. */
const FREEZE_BY_RANK: Record<EnemyRank, number> = { normal: 1, champion: 0.7, boss: 0.4, actBoss: 0.2, breakable: 0 };
/** D2's frozen blue, deeper than a chill's. */
const FROZEN_TINT = 0x5a8cff;
// How far her spear reaches past her own body and the monster's (a spear outreaches an axe).
const REACH = 58;
const JAB_THRUSTS = 3;
// Fend thrusts at everything this close, at most this many.
const FEND_REACH = REACH + 26;
/**
 * Fend's thrusts, one at each monster around: D2's SrvSt09 counts those within weapon range + 4 and caps the count at
 * calc1 12 (HOR-1259).
 */
export const FEND_MOST = 12;
const CHARGED_BOLTS = 7;
// Lightning Strike's lightning jumps this many times, this far each.
const STRIKE_CHAIN = 8;
const STRIKE_CHAIN_REACH = 170;
// Poison: how long a dose lasts, and the clouds the javelins leave every CLOUD_EVERY seconds of their flight.
const POISON_TIME = 3;
const CLOUD_RADIUS = 28;
const CLOUD_TIME = 1.6;
const CLOUD_EVERY = 0.07;
const CLOUD_TICK = 0.2;
const MAX_CLOUDS = 150;
// Plague Javelin's burst: its poison per second, and clouds spreading this far out at this speed.
const PLAGUE_POISON = 80;
const PLAGUE_RADIUS = 120;
const PLAGUE_SPEED = 220;
const PLAGUE_CLOUDS = 12;
const PLAGUE_JAVELINS = 3;
/** Impale's heavy thrust hits bosses (super uniques, act bosses) this many times as hard. */
const IMPALE_BOSS = 2.5;

// ——— Skill modifiers (HOR-2581, skillModTable.ts): what her options' own code reads ———
/** The option the hero has on for `skill`, if any. */
// A proc or a charge casts with none of her options (HOR-5261), a "+N" line of her own skill with hers (HOR-9296, castOption).
const option = (world: World, skill: string) => castOption(world, skill);
/** Magic Arrow's Lance: the volley fused into one arrow dealing their total times this; Volley's arrows more. */
const LANCE = 0.9;
const VOLLEY_MORE = 2;
/**
 * Fire Arrow's Trail and Cold Arrow's Rime Trail: a patch of ground every so often of the flight, its reach, how long it
 * stays and a tick's share of the arrow's hit. Rime's patches chill as long as the arrow's own chill (HOR-3517): a second's
 * chill, a quarter second in Hell, held nothing, and it measured 0.86 of the skill without an option.
 */
const TRAIL_EVERY = 0.06;
const TRAIL_RADIUS = 18;
const TRAIL_TIME = 1;
const TRAIL_TICK = 0.18;
const RIME_TICK = 0.03;
/** Fire Arrow's Kindle and Power Strike's Overcharge: each hit on a monster within RAMP_TIME adds a step to the next, up to RAMP_MOST. */
const KINDLE = 0.1;
const OVERCHARGE = 0.1;
const RAMP_MOST = 0.5;
const RAMP_TIME = 2;
/** Cold Arrow's Frostbite: at a chilled monster, and at the rest. */
const FROSTBITE = 1.4;
const FROSTBITE_REST = 0.8;
/** Exploding Arrow's Cluster: its blast, and the bomblets it throws, their share, reach and fuse. */
const CLUSTER_BLAST = 0.8;
const CLUSTER_BOMBS = 3;
const CLUSTER_SHARE = 0.45;
const CLUSTER_RADIUS = 30;
const CLUSTER_DELAY = 0.4;
/** Multiple Shot's Narrow fan; Return's turn, seconds out at the soonest, and how far past her target it flies first. */
const NARROW = 0.3;
const RETURN_AT = 0.45;
const RETURN_PAST = 30;
/** Jab's Cleave: its share on the monsters beside the mark, how far either side of it; Heavy's thrusts. */
const CLEAVE = 0.2;
const CLEAVE_CONE = 0.35;
const HEAVY_THRUSTS = 2;
/** Power Strike's Arc and Charged Strike's: the thrust, the charge leaping on to the nearest others, their reach and share. */
const ARC = 0.75;
const ARC_LEAPS = 1;
const ARC_SHARE = 0.5;
const ARC_REACH = 160;
const STRIKE_ARC_LEAPS = 2;
const STRIKE_ARC_SHARE = 0.3;
/** Poison Javelin's Lob and Venom Tip; Blight's and Plague Javelin's Pyre's burning ground against the poison it replaces. */
const LOB_RADIUS = 3;
const LOB_TIME = 3;
const LOB_POISON = 1.3;
const VENOM_TIP = 1.4;
const BLIGHT = 0.05;
const PYRE_BURN = 0.08;
/** Impale's Skewer and Slayer. */
const SKEWER = 0.06;
const SKEWER_LENGTH = 70;
const SKEWER_WIDTH = 14;
const SLAYER = 1.4;
const SLAYER_REST = 0.7;
/** Lightning Bolt's Fork and Thunderbolt. */
const BOLT_FORKS = 3;
const BOLT_FORK_SHARE = 0.25;
const BOLT_FORK_ANGLE = 0.5;
const THUNDERBOLT = 1.3;
const THUNDERBOLT_RADIUS = 40;
/** The Valkyrie's Shieldmaidens. */
const MAIDENS = 3;
/** Ice Arrow's Shatter, Deep Freeze and Frostburn. */
const SHATTER_FREEZE = 2 / 3;
const SHATTER_SHARDS = 4;
const SHATTER_SHARE = 0.38;
const DEEP_FREEZE = 2;
const FROSTBURN_FREEZE = 0.6;
/** Fend's Spearwind and Onslaught. */
const SPEARWIND = 0.75;
const SPEARWIND_SHARE = 0.07;
const SPEARWIND_LENGTH = 70;
const ONSLAUGHT = 1;
const ONSLAUGHT_REST = 0.9;
/** Charged Strike's Grounded: its mark struck again by the bolts' share, a moment later. */
const GROUNDED = 0.12;
const GROUNDED_AGAIN = 0.5;
/** Lightning Strike's Branching and Grounding. */
const BRANCH_DEPTH = 3;
const BRANCH_SHARE = 0.6;
const GROUNDING_PULSES = 3;
const GROUNDING_SHARE = 0.12;
/** Plague Javelin's Lingering and Concentrated. */
const LINGERING_TIME = 4;
const LINGERING = 1.3;
const CONCENTRATED = 1.8;
const CONCENTRATED_RADIUS = 60;
/** Lightning Fury's Chain and Thunderstrike: its forks fewer, its javelin heavier. */
const FURY_CHAIN_REACH = 170;
const THUNDERSTRIKE = 1.5;
const THUNDERSTRIKE_FORKS = 5;
/** Freezing Arrow's Focused: freezes solid what its burst reaches; Frost Field: the frost its burst leaves, its reach, time and tick. */
const FOCUSED_FREEZE = 1;
const FROST_FIELD = 0.6;
const FROST_FIELD_TIME = 2;
const FROST_FIELD_TICK = 0.1;
/**
 * Immolation Arrow's Firestorm and Pyre. Firestorm's blast at 0.55 lost 7% on the boss for its wider, longer ground
 * (HOR-3517); at 0.7 it breaks even there.
 */
const FIRESTORM_BLAST = 0.7;
const FIRESTORM_TIME = 4;
const FIRESTORM_AREA = 2;
const PYRE_RADIUS = 22;
const PYRE = 0.25;
/** Widowmaker's Swarm and Fixation; Strafe's Hail and Guided Arrow's Flock: more arrows, each less. */
const SWARM = 8;
const SWARM_SHARE = 0.57;
const HAIL_ARROWS = 18;
const FLOCK_MORE = 3;
const FIXATION_RETURNS = 1;

// Passives, per level.
/** skills.txt's dm at the D2 level (HOR-745): 5 → 80%. */
const CRIT_CHANCE = dmShare(5, 80);
/** skills.txt's dm at the D2 level (HOR-745): 10 → 100%. */
const PIERCE_CHANCE = dmShare(10, 100);
/** skills.txt's dm at the D2 level (HOR-745): 10 → 65%. */
const DODGE_CHANCE = dmShare(10, 65);
/** skills.txt's dm at the D2 level (HOR-745): 15 → 75%. */
const AVOID_CHANCE = dmShare(15, 75);
/** skills.txt's dm at the D2 level (HOR-745): 10 → 65%. */
const EVADE_CHANCE = dmShare(10, 65);
/** The three on a Terror tier (terrorCaps.ts, HOR-5902): the same curves, their tops at Terror's 82.5% and 87.5%. */
const TERROR_DODGE = dmShare(10, TERROR_CAPS.dodge);
const TERROR_AVOID = dmShare(15, TERROR_CAPS.avoid);
const TERROR_EVADE = dmShare(10, TERROR_CAPS.dodge);
/** A chance as her skill text prints it: 65, or Terror's 82.5 (HOR-8195). */
const percent = (chance: number) => +(chance * 100).toFixed(1);
const PENETRATE = 0.08;
/** Inner Sight: monsters this close to her take this much more damage a level (a Rogue Scout's too, merc.ts). */
export const INNER_SIGHT = 0.08;
/**
 * And how far: D2's, skills.txt aurarangecalc ln56 (Param5 20, no Param6), 20 subtiles at every level, Conviction's
 * reach (HOR-5220). It was a made-up 260, a bit over half of it.
 */
export const INNER_SIGHT_RADIUS = 20 * 16 * Math.SQRT2;
/** Slow Missiles: monster missiles fly this much slower a level, to at most MOST_SLOW past its 5 (gear's +skills, HOR-386). */
const SLOW_MISSILES = 0.1;
const MOST_SLOW = 0.7;
/**
 * An item's Slow Missiles (Peace's level 5, Sanctuary's 12, a mercenary's Peace), D2's at every level (HOR-5261): its
 * missiles fly at skill_handofathena's 33% of their speed (skills.txt Param1 33, Param2 0; D2MOO Missiles.cpp), 67%
 * slower. It slowed them 10% a level of the item's share of 5, 10% from Peace.
 */
export const GEAR_SLOW = 1 - 33 / 100;
/**
 * What an item's Plague Javelin (Gargoyle's Bite's level 11) poisons, of the evolution's at D2's 20 (HOR-5261):
 * skills.txt's poison EMin/EMax (10-16, 6/12/20/40/60 more a level each) times its length, ELen 75 frames and 10 more a
 * level, at the item's level. 0.26 at 11. It poisoned the evolution's whatever the item's level.
 */
export const plagueGearShare = (d2: number) => plaguePoison(d2) / plaguePoison(20);
const plaguePoison = (d2: number) => d2SkillDamage(26, [12, 24, 40, 80, 120], 8, Math.max(1, d2)) * (75 + 10 * (Math.max(1, d2) - 1));
/**
 * What an item's Immolation Arrow (Hellrack's level 18, Kuko Shakaku's +3) blasts and burns, of the evolution's at D2's
 * 20 (HOR-5261): skills.txt's fire EMin/EMax (12-23, 12/23/34/36/38 more a level each) at the item's level. Its arrow is
 * the bow's shot (SrcDam), the same at any level. It blasted the evolution's whatever the item's level.
 */
export const immolationGearShare = (d2: number) => d2SkillDamage(35, [24, 46, 68, 72, 76], 8, Math.max(1, d2)) / d2SkillDamage(35, [24, 46, 68, 72, 76], 8, 20);
/** Every element her skills deal; Penetrate raises them all. */
const HER_ELEMENTS: Element[] = ['physical', 'magic', 'fire', 'cold', 'lightning', 'poison'];
/**
 * The Valkyrie's resistances (HOR-5086), D2 1.14's skills.txt Valkyrie (aurastat3-6: min((lvl + Decoy's hard points) ×
 * Param7 2, 85) to fire, cold, lightning and poison), at its D2 level, gear's +skills in. D2 gives them to the Valkyrie;
 * here she lends them to the Amazon too, while the skill is held. Her Dodge, Avoid and Evade slip D2's blows and missiles
 * and nothing else, so a Terror unique's Holy Freeze, Holy Shock and Holy Fire (57% of what the Javazon took at tier 100)
 * and the death bursts reached her whole at −76: she died 4 times as often as the median build (HOR-4942's baseline), where
 * the Paladin's auras, the Barbarian's life and the casters' armors carry the others. Monsters didn't attack the Valkyrie
 * then; since HOR-5200 they do, D2's way, a Valkyrie who takes the blows (valkyrieLife).
 */
export const valkyrieResist = (d2: number, decoy = 0) => (d2 > 0 ? Math.min((d2 + decoy) * 2, 85) : 0);
const VALKYRIE_RESISTS: readonly Element[] = ['fire', 'cold', 'lightning', 'poison'];
/**
 * The Valkyrie's life (HOR-5200), monsters going for her as for the hero: D2 1.14's monstats valkyrie (400-480, 440
 * between, on every difficulty) raised by her skill's calc1, 20% a D2 level past the first and 20% a hard point of
 * Decoy (Param1, Param8), at the hero's scale (LIFE_SCALE), and the Terror tier's climb on top as every summon's
 * (summonBodies.ts summonClimb). Shieldmaidens' three each have it.
 */
export const valkyrieLife = (d2: number, decoy = 0) => (d2 > 0 ? 440 * (1 + 0.2 * (d2 - 1) + 0.2 * decoy) * LIFE_SCALE : 0);
/**
 * The Decoy's life (HOR-5200): D2's is half the caster's (skills.txt Dopplezon calc3, Param3 50) and 10% more of it a
 * level (calc1, Param4 10), so it lasts as long as a blow would leave her.
 */
export const decoyLife = (heroLife: number, d2: number) => heroLife * 0.5 * (1 + 0.1 * d2);
/** A Decoy every so often, sooner a level: never more often than one every 4 s, however far +skills take it. */
const decoyInterval = (l: number) => Math.max(4, 12 - 1.2 * (l - 1));
const decoyDuration = (l: number) => 4 + 0.6 * (l - 1);
const DECOY_RADIUS = 260;
/** She drops it this far off, toward the nearest monsters, so it pulls them away from her. */
const DECOY_OFFSET = 110;

// ——— A hit of each skill (HOR-222) ———
// What one hit deals as cast() hands it on, read by cast() and by the skill's `damage` for the character screen alike.
// Her arrows, javelins and thrusts land through strikes.ts fire() and strike(), so they can crit; their poison and the
// ground Immolation Arrow leaves burning never do. Gear's Fires Magic Arrows and Fires Explosive Arrows never reach
// these: they go on the plain Attack's arrow (arrowModifier).
const magicArrowHit = (w: Caster, l: number) => magicArrowDamage(l) * attackPower(w, 'magic');
const fireArrowHit = (w: Caster, l: number) => fireArrowDamage(l) * attackPower(w, 'fire');
const coldArrowHit = (w: Caster, l: number) => coldArrowDamage(l) * attackPower(w, 'cold');
const explodingArrowHit = (w: Caster) => 4 * attackPower(w, 'fire');
const explodingArrowBlast = (w: Caster, l: number) => explodingArrowDamage(l) * attackPower(w, 'fire');
// Her shots and thrusts strike with D2's recipe (HOR-6337, weaponRecipe.ts): her weapon on one percentage sum, each
// skill's own +% at its D2 level from skills.txt (Guided Arrow 0 +5, Jab −15 +3, Impale 300 +25, Strafe 5 +5, Fend 70
// +10; Multiple Shot's and Strafe's arrows three quarters of the weapon, SrcDam 96). A javelin's and a thrust's
// synergies are D2's elemental ones (poison, lightning): their weapon blow takes none. The elements gear adds ride each
// shot's blow before the recipe, as today (WeaponPart.old). The arrows' elements, Lightning Fury's forks, the bursts and
// the javelins' poison keep their own model.
const at = (w: Caster, l: number, maxLevel: number) => d2SkillLevel(w, l, maxLevel);
const multipleShotHit = (w: Caster, l: number) => weaponHit(w, { percent: 0, srcDam: 96, old: multipleShotDamage(l) });
const guidedArrowHit = (w: Caster, l: number) => weaponHit(w, { percent: lnShare(0, 5, at(w, l, BOW_LEVELS)), old: guidedArrowDamage(l) });
const jabHit = (w: Caster, l: number) =>
  d2Recipe(w.player) ? weaponHit(w, { percent: lnShare(-15, 3, at(w, l, BOW_LEVELS)), old: jabDamage(l) }) : jabDamage(l) * attackPower(w, 'physical');
/**
 * A thrust's hit (HOR-1524, HOR-6337): her weapon's blow by D2's recipe, its `physical` share of `number` (its card's)
 * carrying gear's elements as today, and the skill's lightning at the rest, at her lightning's power as before.
 */
const thrustBlow = (w: Caster, number: number, physical: number) => weaponHit(w, { percent: 0, synergy: 0, old: number * physical });
const thrustHit = (w: Caster, number: number, physical: number) => thrustBlow(w, number, physical) + number * (1 - physical) * attackPower(w, 'lightning');
/** The physical part of a thrust's hit as dealt (HOR-1524): its weapon blow, of the whole. */
const thrustPhysical = (w: Caster, number: number, physical: number) => {
  const whole = thrustHit(w, number, physical);
  return whole > 0 ? thrustBlow(w, number, physical) / whole : 0;
};
const powerStrikeHit = (w: Caster, l: number) => thrustHit(w, powerStrikeDamage(l), powerStrikeShare(w.player, l));
/** Power Strike's thrust as lightning alone, as it was before HOR-1524: what Arc's leaps deal half of. */
const powerStrikeCharge = (w: Caster, l: number) => powerStrikeDamage(l) * attackPower(w, 'lightning');
const poisonJavelinHit = (w: Caster, l: number) => weaponHit(w, { percent: 0, synergy: 0, old: poisonJavelinDamage(l) });
/** Poison Javelin's poison a second, on what it strikes and in its clouds. */
const poisonJavelinDps = (w: Caster, l: number) => poisonJavelinPoison(l) * attackPower(w, 'poison');
/** Impale's thrust; a boss takes IMPALE_BOSS times it. */
const impaleHit = (w: Caster, l: number) => weaponHit(w, { percent: lnShare(300, 25, at(w, l, BOW_LEVELS)), old: impaleDamage(l) });
const lightningBoltHit = (w: Caster, l: number) => lightningBoltDamage(l) * attackPower(w, 'lightning');
/** The Valkyrie's spear thrust: a summon's, so plain `power`, no Attack Damage. */
export const valkyrieHit = (w: Caster, l: number) => valkyrieDamage(l) * power(w, 'physical');
const iceArrowHit = (w: Caster, l: number) => ICE_ARROW_DAMAGE * attackPower(w, 'cold') * evolvedScale('iceArrow', l);
const strafeHit = (w: Caster, l: number) => weaponHit(w, { percent: lnShare(5, 5, at(w, l, 1)), srcDam: 96, old: STRAFE_DAMAGE * evolvedScale('strafe', l) });
const fendHit = (w: Caster, l: number) => weaponHit(w, { percent: lnShare(70, 10, at(w, l, 1)), old: 60 * evolvedScale('fend', l) });
/** Charged Strike's lightning multiplier: each bolt is 50 times it. */
const chargedStrikePower = (w: Caster, l: number) => attackPower(w, 'lightning') * evolvedScale('chargedStrike', l);
/** Charged Strike's thrust: 100, her weapon's blow and its lightning (HOR-1524). */
const chargedStrikeThrust = (w: Caster, l: number) => thrustHit(w, 100 * evolvedScale('chargedStrike', l), chargedStrikeShare(w.player));
/** Lightning Strike's lightning multiplier: each jump of its lightning is 110 times it. */
const lightningStrikePower = (w: Caster, l: number) => attackPower(w, 'lightning') * evolvedScale('lightningStrike', l);
/** Lightning Strike's thrust: 120, her weapon's blow and its lightning (HOR-1524). */
const lightningStrikeThrust = (w: Caster, l: number) => thrustHit(w, 120 * evolvedScale('lightningStrike', l), lightningStrikeShare(w.player));
const plagueJavelinHit = (w: Caster, l: number) => weaponHit(w, { percent: 0, synergy: 0, old: 40 * evolvedScale('plagueJavelin', l) });
/** Plague Javelin's trail of poison a second. */
const plagueTrailDps = (w: Caster, l: number) => 25 * attackPower(w, 'poison') * evolvedScale('plagueJavelin', l);
/** Plague Javelin's burst of poison a second. */
const plagueBurstDps = (w: Caster, l: number) => PLAGUE_POISON * attackPower(w, 'poison') * evolvedScale('plagueJavelin', l);
/** Lightning Fury's multiplier: its javelin and each fork of its lightning are FURY_DAMAGE times it. */
const furyPower = (w: Caster, l: number) => attackPower(w, 'lightning') * evolvedScale('lightningFury', l);
/** Freezing Arrow's multiplier: its arrow is 15 times it, its burst 90. */
const freezingArrowPower = (w: Caster, l: number) => attackPower(w, 'cold') * evolvedScale('freezingArrow', l);
/** Immolation Arrow's multiplier: its arrow is 10 times it, its blast 90, the ground it leaves burning 18 a tick. */
const immolationArrowPower = (w: Caster, l: number) => attackPower(w, 'fire') * evolvedScale('immolationArrow', l);
/** Widowmaker, the game's evolution of Guided Arrow (no D2 skill): each arrow Guided Arrow's at 20 points, +95%. */
const seekerArrowHit = (w: Caster, l: number) => weaponHit(w, { percent: lnShare(0, 5, at(w, l, 1)), old: SEEKER_DAMAGE * evolvedScale('seekerArrow', l) });
/** Two different hits a cast hands on, as the character screen's lowest and highest. */
const either = (a: number, b: number) => ({ min: Math.min(a, b), max: Math.max(a, b) });

export const amazon = defineClass({
  id: 'amazon',
  name: 'Amazon',
  token: 'AM',
  // A short bow, as every Amazon starts; the Javelin and Spear skills use her javelin-and-buckler loadout ('1HT').
  weaponClass: 'BOW',
  modes: { idle: 'NU', run: 'RN', cast: 'A1', death: 'DT' },
  // Her Dodge, Avoid and Evade sidestep, played by the passives rather than a skill.
  extraModes: ['S1'],
  castTime: CAST_TIME,
  // Her thrusts spill the Paladin's blood, and Fire Arrow bursts in fireexplode (the Fire Golem's too) where its own
  // arrow's art has no explosion: no Amazon skill names either.
  missiles: ['blood1', 'fireexplode'],
  soundRules: {
    'magicArrow.travel': { duration: 0.6 },
    'fireArrow.travel': { duration: 0.7 },
    'coldArrow.travel': { duration: 0.7 },
    'iceArrow.travel': { duration: 0.8 },
    'explodingArrow.travel': { duration: 0.8 },
    'guidedArrow.travel': { duration: 1 },
    'freezingArrow.travel': { duration: 0.8 },
    'immolationArrow.travel': { duration: 0.8 },
    'poisonJavelin.travel': { duration: 0.9 },
    'plagueJavelin.travel': { duration: 0.9 },
    'strafe.travel': { max: 3, gap: 0.05 },
    'lightningStrike.travel': { max: 1, gap: 0.1 },
    'dodge.cast': { max: 1, gap: 0.4 },
    'avoid.cast': { max: 1, gap: 0.4 },
    'evade.cast': { max: 1, gap: 0.4 },
    'dopplezon.cast': { max: 1, jitter: 0 },
    'valkyrie.cast': { max: 1, jitter: 0 },
  },

  skills: {
    // Her first skill: D2's magicarrow bursts into its teethexplode sparkle on a hit.
    magicArrow: {
      name: 'Magic Arrow',
      element: 'magic',
      tree: 1,
      maxLevel: 8,
      cooldown: decay(0.75, 0.93),
      describe: (l, c = l) => `Creates ${plural(magicArrowCount(c), 'magic arrow')} of ${magicArrowDamage(l)} damage.`,
      // Her Pierce carries an arrow on, which Ricochet gives up (HOR-9416): the sheet weighs both (skillDamage.ts pieces).
      damage: (w, l) => ({ min: magicArrowHit(w, l), hits: magicArrowCount(l), per: 'an arrow', crits: true, pierces: true }),
      cast(world, l) {
        field(world);
        const mod = option(world, 'magicArrow');
        const damage = magicArrowHit(world, l);
        // Lance (HOR-2581): the volley as one big arrow at the toughest in range.
        if (mod === 'lance') {
          const t = toughestOf(nearestEnemies(world, 60, TARGET_RANGE));
          if (!t) return false;
          arrow(world, 'magicArrow', angleTo(world.player, t), 560, { damage: damage * magicArrowCount(l) * LANCE, life: 1, radius: 10, missile: 'magicarrow' });
          return true;
        }
        // Volley: more arrows, each less.
        const count = magicArrowCount(l) + (mod === 'volley' ? VOLLEY_MORE : 0);
        const targets = volley(nearestEnemies(world, count, TARGET_RANGE), count);
        for (const t of targets) arrow(world, 'magicArrow', angleTo(world.player, t), 560, { damage, life: 1, radius: 5, missile: 'magicarrow' });
        return targets.length > 0;
      },
    },
    // D2's firearrow: the bow's shot and its fire, bursting into flame (fireexplode) where it strikes. The burst is a
    // sight: missiles.txt gives it no damage, so Fire Arrow hits one monster, as D2's does (HOR-205; it splashed 60% of
    // its hit around while it dealt no more than Magic Arrow). Only Pierce lets it fly on.
    fireArrow: {
      name: 'Fire Arrow',
      element: 'fire',
      tree: 1,
      maxLevel: 8,
      synergies: [{ from: 'explodingArrow', perLevel: 12 }],
      cooldown: decay(1.1, 0.93),
      describe: (l, c = l) =>
        `Fires ${plural(fireArrowCount(c), 'arrow')} of ${fireArrowDamage(l)} fire damage.`,
      // Its split noted as its hover reads it too, so the hover counts crits on the bow's shot alone before the first cast
      // as after it (HOR-5391: it counted them on the whole arrow until then).
      damage: (w, l) => {
        splitHit(w, 'fireArrow', { physical: fireArrowShot(l) });
        return { min: fireArrowHit(w, l), hits: fireArrowCount(l), per: 'an arrow', crits: true };
      },
      cast(world, l) {
        splitHit(world, 'fireArrow', { physical: fireArrowShot(l) });
        const targets = volley(nearestEnemies(world, fireArrowCount(l), TARGET_RANGE), fireArrowCount(l));
        const damage = fireArrowHit(world, l);
        const mod = option(world, 'fireArrow');
        for (const t of targets) {
          arrow(world, 'fireArrow', angleTo(world.player, t), 520, {
            damage,
            life: 1,
            radius: 5,
            missile: 'firearrow',
            // Kindle (HOR-2581): each hit on a monster adds to the next; Trail: burning ground along its flight.
            onHit: mod === 'kindle' ? kindle : fireBurst,
            ...(mod === 'trail' && { onFly: (w: World, p: Projectile) => groundTrail(w, p, 0, TRAIL_TICK) }),
          });
        }
        return targets.length > 0;
      },
    },
    coldArrow: {
      name: 'Cold Arrow',
      element: 'cold',
      tree: 1,
      maxLevel: 8,
      synergies: [{ from: 'iceArrow', perLevel: 12 }],
      evolution: { passive: 'dodge', into: 'iceArrow' },
      cooldown: decay(1.1, 0.93),
      describe: (l, c = l) => `Fires ${plural(coldArrowCount(c), 'arrow')} of ${coldArrowDamage(l)} damage that ${agree(coldArrowCount(c), 'chills', 'chill')} for ${coldArrowChill(c).toFixed(1)}s.`,
      // Its split noted as its hover reads it too, so the hover counts crits on the bow's shot alone before the first cast
      // as after it (HOR-5391: it counted them on the whole arrow until then).
      damage: (w, l) => {
        splitHit(w, 'coldArrow', { physical: coldArrowShot(l) });
        // Her Pierce carries an arrow on, which Split gives up for its shards (HOR-9416, skillDamage.ts pieces).
        return { min: coldArrowHit(w, l), hits: coldArrowCount(l), per: 'an arrow', crits: true, pierces: true };
      },
      cast(world, l) {
        splitHit(world, 'coldArrow', { physical: coldArrowShot(l) });
        const targets = volley(nearestEnemies(world, coldArrowCount(l), TARGET_RANGE), coldArrowCount(l));
        const damage = coldArrowHit(world, l);
        const mod = option(world, 'coldArrow');
        for (const t of targets) {
          // Frostbite (HOR-2581): more at a monster already chilled when the arrow reaches it, less at the rest
          // (frostbite); Rime Trail: frost along its flight.
          arrow(world, 'coldArrow', angleTo(world.player, t), 480, {
            damage: mod === 'frostbite' ? damage * FROSTBITE_REST : damage,
            life: 1.1,
            radius: 5,
            chill: coldArrowChill(l),
            missile: 'coldarrow',
            ...(mod === 'frostbite' && { onFly: frostbite(damage) }),
            ...(mod === 'rimeTrail' && { onFly: (w: World, p: Projectile) => groundTrail(w, p, coldArrowChill(l), RIME_TICK) }),
          });
        }
        return targets.length > 0;
      },
    },
    // The arrow's own explosion art (explodingarrowexp) plays on the hit; onHit does the blast's damage.
    explodingArrow: {
      name: 'Exploding Arrow',
      element: 'fire',
      tree: 1,
      maxLevel: 8,
      synergies: [{ from: 'fireArrow', perLevel: 12 }],
      evolution: { passive: 'dopplezon', into: 'immolationArrow' },
      cooldown: decay(1.6, 0.93),
      describe: (l, c = l) =>
        `${plural(explodingArrowCount(c), 'arrow')} ${agree(explodingArrowCount(c), 'explodes', 'explode')} for ${explodingArrowDamage(l)} damage around what ${agree(explodingArrowCount(c), 'it hits', 'they hit')}.`,
      // What an arrow strikes takes the arrow and its blast; the blast takes AROUND others besides (HOR-387).
      damage: (w, l) => ({
        ...either(explodingArrowHit(w), explodingArrowBlast(w, l)),
        hits: 2 * explodingArrowCount(l),
        per: 'an arrow or its blast',
        crits: true,
        around: explodingArrowCount(l) * AROUND * explodingArrowBlast(w, l),
      }),
      cast(world, l) {
        const targets = volley(nearestEnemies(world, explodingArrowCount(l), TARGET_RANGE), explodingArrowCount(l));
        const radius = explodingArrowRadius(l);
        const cluster = option(world, 'explodingArrow') === 'cluster';
        for (const t of targets) {
          arrow(world, 'explodingArrow', angleTo(world.player, t), 460, {
            damage: explodingArrowHit(world),
            childDamage: explodingArrowBlast(world, l),
            life: 1.2,
            radius: 6,
            missile: 'explodingarrow',
            hitSound: 'fireArrow.hit',
            onHit: (w, shot) => (cluster ? clusterBlast(w, shot, radius) : strikeArea(w, shot.x, shot.y, radius, shot.childDamage)),
          });
        }
        return targets.length > 0;
      },
    },
    multipleShot: {
      growth: multipleShotDamage,
      name: 'Multiple Shot',
      element: 'physical',
      tree: 1,
      maxLevel: 8,
      evolution: { passive: 'criticalStrike', into: 'strafe' },
      cooldown: decay(1.3, 0.94),
      describe: (_l, c = _l) => `Splits one arrow into a fan of ${multipleShotCount(c)}, each with three quarters of your weapon's damage.`,
      damage: (w, l) => ({ min: multipleShotHit(w, l), hits: multipleShotCount(l), per: 'an arrow', crits: true }),
      cast(world, l) {
        const [target] = nearestEnemies(world, 1, TARGET_RANGE);
        if (!target) return false;
        const n = multipleShotCount(l);
        // Ring (HOR-2581): all round her; Narrow: a tight fan on the target; Return: out and back.
        const mod = option(world, 'multipleShot');
        const spread = mod === 'narrow' ? NARROW : Math.min(1.5, 0.15 * (n - 1));
        const aim = angleTo(world.player, target);
        const damage = multipleShotHit(world, l);
        // Return's arrows turn past the target, however far it stands (HOR-3490).
        const turn = Math.max(RETURN_AT, (SimMath.hypot(target.x - world.player.x, target.y - world.player.y) + target.radius + RETURN_PAST) / 540);
        for (let i = 0; i < n; i++) {
          const angle = mod === 'ring' ? aim + (2 * Math.PI * i) / n : aim - spread / 2 + (spread * i) / (n - 1);
          // Return's arrows pass through all they meet, out and back (comeBack).
          arrow(world, 'multipleShot', angle, 540, { damage, life: 0.9, radius: 5, missile: 'multipleshotarrow', ...(mod === 'return' && { onFly: comeBack(turn), pierce: Infinity }) });
        }
        return true;
      },
    },
    guidedArrow: {
      growth: guidedArrowDamage,
      name: 'Guided Arrow',
      element: 'physical',
      tree: 1,
      maxLevel: 8,
      evolution: { passive: 'pierce', into: 'seekerArrow' },
      cooldown: decay(1.3, 0.94),
      describe: (l, c = l) =>
        `Fires ${plural(guidedArrowCount(c), 'arrow')} of ${weaponBonus(cardShare(0, 5, l, BOW_LEVELS))} weapon damage that ${agree(guidedArrowCount(c), 'hunts down its', 'hunt down their')} target.`,
      damage: (w, l) => ({ min: guidedArrowHit(w, l), hits: guidedArrowCount(l), per: 'an arrow', crits: true }),
      cast(world, l) {
        // Bounty (HOR-2581): the toughest in sight first; Flock: more arrows, each less.
        const mod = option(world, 'guidedArrow');
        const count = guidedArrowCount(l) + (mod === 'flock' ? FLOCK_MORE : 0);
        const pool = mod === 'bounty' ? toughestFirst(nearestEnemies(world, 60, TARGET_RANGE)).slice(0, count) : nearestEnemies(world, count, TARGET_RANGE);
        const targets = volley(pool, count);
        const damage = guidedArrowHit(world, l);
        for (const t of targets) {
          arrow(world, 'guidedArrow', angleTo(world.player, t), 380, { damage, life: 2.2, radius: 6, missile: 'guidedarrow', onFly: homing(t, 8) });
        }
        return targets.length > 0;
      },
    },
    // Quick thrusts of her javelin at the nearest monster in reach (D2's Jab is a sequence over the attack).
    jab: {
      growth: jabDamage,
      name: 'Jab',
      element: 'physical',
      tree: 3,
      maxLevel: 8,
      mode: '1HT-A1',
      evolution: { passive: 'evade', into: 'fend' },
      cooldown: decay(0.8, 0.93),
      describe: (l) => `Attacks the nearest monster in reach with ${JAB_THRUSTS} rapid thrusts of ${weaponBonus(cardShare(-15, 3, l, BOW_LEVELS))} weapon damage.`,
      damage: (w, l) => ({ min: jabHit(w, l), hits: JAB_THRUSTS, per: 'a thrust', crits: true }),
      cast(world, l) {
        const [target] = inReach(world);
        if (!target) return false;
        const damage = jabHit(world, l);
        const time = thrustTime(world);
        // Heavy (HOR-2581): fewer thrusts, each more; Cleave: each also cuts the monsters beside the mark.
        const mod = option(world, 'jab');
        const thrusts = mod === 'heavy' ? HEAVY_THRUSTS : JAB_THRUSTS;
        const then = mod === 'cleave' ? (w: World, e: Enemy) => cleave(w, e, damage * CLEAVE) : undefined;
        for (let i = 1; i <= thrusts; i++) thrust(world, target, damage, (time * i) / (thrusts + 1), then);
        return true;
      },
    },
    // One thrust at the toughest monster in reach, charged with lightning (D2 adds it to the blow).
    powerStrike: {
      growth: powerStrikeDamage,
      name: 'Power Strike',
      element: 'lightning',
      tree: 3,
      maxLevel: 8,
      synergies: [
        { from: 'lightningBolt', perLevel: 10 },
        { from: 'chargedStrike', perLevel: 10 },
        { from: 'lightningStrike', perLevel: 10 },
        { from: 'lightningFury', perLevel: 10 },
      ],
      mode: '1HT-A1',
      evolution: { passive: 'innerSight', into: 'chargedStrike' },
      cooldown: decay(1.1, 0.93),
      describe: () => "Adds lightning to a thrust of your weapon at the toughest monster in reach.",
      // A critical strike doubles the thrust's weapon blow alone (HOR-1524).
      damage: (w, l) => ({ min: powerStrikeHit(w, l), per: 'a thrust', crits: true, critPart: thrustPhysical(w, powerStrikeDamage(l), powerStrikeShare(w.player, l)) }),
      cast(world, l) {
        const physical = thrustPhysical(world, powerStrikeDamage(l), powerStrikeShare(world.player, l));
        const target = toughest(thrustReach(world, physical));
        if (!target) return false;
        const damage = powerStrikeHit(world, l);
        const mod = option(world, 'powerStrike');
        // Arc (HOR-2581): its charge leaps on to the nearest other, lightning alone.
        if (mod === 'arc') {
          const leap = powerStrikeCharge(world, l) * ARC_SHARE;
          thrust(world, target, damage * ARC, thrustTime(world) / 2, (w, e) => {
            charge(w, e);
            arc(w, e, ARC_LEAPS, leap);
          }, physical);
          return true;
        }
        // Overcharge: each strike on a monster adds to the next.
        const then = mod === 'overcharge' ? (w: World, e: Enemy) => {
          charge(w, e);
          const bonus = ramp(w, 'powerStrike', e, OVERCHARGE);
          if (bonus > 0) strike(w, e, damage * bonus);
        } : charge;
        thrust(world, target, damage, thrustTime(world) / 2, then, physical);
        return true;
      },
    },
    // D2's poisonjav: it leaves clouds of poison (poisonjavcloud) along its flight and where it strikes, and poisons
    // what it hits.
    poisonJavelin: {
      growth: poisonJavelinDamage,
      name: 'Poison Javelin',
      element: 'poison',
      tree: 3,
      maxLevel: 8,
      synergies: [{ from: 'plagueJavelin', perLevel: 12 }],
      mode: '1HT-TH',
      evolution: { passive: 'avoid', into: 'plagueJavelin' },
      cooldown: decay(1.5, 0.94),
      describe: (l, c = l) =>
        `Throws ${plural(poisonJavelinCount(c), 'javelin')} of your weapon's damage trailing poison clouds that deal ${poisonJavelinPoison(l) * POISON_TIME} over ${POISON_TIME}s.`,
      // What a javelin strikes takes it, and its poison a second: each cast renews the dose before it runs out, and a
      // new dose renews the last rather than adding to it (HOR-1098). A monster that stays in its clouds is kept
      // poisoned longer, on top. Plain damage never crits, so no crits are counted.
      damage: (w, l) => ({
        min: poisonJavelinHit(w, l),
        hits: poisonJavelinCount(l),
        per: 'a javelin',
        lasting: poisonJavelinCount(l) * poisonJavelinDps(w, l),
      }),
      cast(world, l) {
        const targets = volley(nearestEnemies(world, poisonJavelinCount(l), TARGET_RANGE), poisonJavelinCount(l));
        const damage = poisonJavelinHit(world, l);
        const dps = poisonJavelinDps(world, l);
        // Lob (HOR-2581): no trail, one big cloud where it lands; Venom Tip: no trail, more poison on what it strikes.
        const mod = option(world, 'poisonJavelin');
        const lob = mod === 'lob';
        const landing = (w: World, x: number, y: number) => (lob ? poisonCloud(w, x, y, CLOUD_RADIUS * LOB_RADIUS, dps * LOB_POISON, LOB_TIME) : poisonCloud(w, x, y, CLOUD_RADIUS, dps, CLOUD_TIME));
        for (const t of targets) {
          // The javelin is her weapon's throw, physical (skills.txt SrcDam 128), its poison its own (HOR-1031).
          const javelin = dealAs(world, 'physical', () => arrow(world, 'poisonJavelin', angleTo(world.player, t), 440, {
            damage,
            childDamage: dps * (mod === 'venomTip' ? VENOM_TIP : 1),
            life: 1,
            radius: 8,
            missile: 'poisonjav',
            ...(!lob && mod !== 'venomTip' && { onFly: trail }),
            // What it strikes is poisoned, and a cloud is left there too.
            onHit: (w, shot, e) => {
              poison(w, e, shot.childDamage, POISON_TIME);
              if (shot.hits.size === 1) landing(w, shot.x, shot.y);
            },
            ...(lob && { onExpire: (w: World, shot: Projectile) => shot.hits.size === 0 && landing(w, shot.x, shot.y) }),
          }));
          // Its first cloud a little way out, not at her feet.
          javelin.timer = CLOUD_EVERY;
        }
        return targets.length > 0;
      },
    },
    // D2's Impale: one slow, heavy thrust of her spear at the toughest monster in reach, with D2's impale sound.
    impale: {
      growth: impaleDamage,
      name: 'Impale',
      element: 'physical',
      tree: 3,
      maxLevel: 8,
      mode: '1HT-A1',
      cooldown: decay(2, 0.94),
      describe: (l) =>
        `Thrusts hard at the toughest monster in reach for ${weaponBonus(cardShare(300, 25, l, BOW_LEVELS))} weapon damage, ${IMPALE_BOSS} times that to a boss.`,
      // A thrust at a monster that isn't a boss; a boss takes IMPALE_BOSS times it.
      damage: (w, l) => ({ min: impaleHit(w, l), per: 'a thrust', crits: true }),
      cast(world, l) {
        const target = toughest(inReach(world));
        if (!target) return false;
        const boss = target.rank === 'boss' || target.rank === 'actBoss';
        const mod = option(world, 'impale');
        // Slayer (HOR-2581): more to an elite or a boss, less to the rest; Skewer: on into the monsters behind.
        const slayer = mod === 'slayer' ? (target.rank === 'normal' ? SLAYER_REST : SLAYER) : 1;
        const damage = impaleHit(world, l) * (boss ? IMPALE_BOSS : 1) * slayer;
        const behind = impaleHit(world, l) * SKEWER;
        thrust(world, target, damage, thrustTime(world) / 2, mod === 'skewer' ? (w, e) => through(w, e, SKEWER_LENGTH, SKEWER_WIDTH, behind) : undefined);
        return true;
      },
    },
    // A javelin thrown from her javelin loadout; D2's Lightning Bolt passes through everything in its path.
    lightningBolt: {
      name: 'Lightning Bolt',
      element: 'lightning',
      tree: 3,
      maxLevel: 8,
      synergies: [
        { from: 'powerStrike', perLevel: 3 },
        { from: 'chargedStrike', perLevel: 3 },
        { from: 'lightningStrike', perLevel: 3 },
        { from: 'lightningFury', perLevel: 3 },
      ],
      mode: '1HT-TH',
      evolution: { passive: 'penetrate', into: 'lightningFury' },
      cooldown: decay(1.6, 0.94),
      describe: (l, c = l) => `Throws ${plural(lightningBoltCount(c), 'javelin')} of ${lightningBoltDamage(l)} damage through every monster in line.`,
      // A javelin at each mark, and AROUND of the monsters behind it in line (HOR-387).
      damage: (w, l) => ({ min: lightningBoltHit(w, l), hits: lightningBoltCount(l), per: 'a javelin', crits: true, around: lightningBoltCount(l) * AROUND * lightningBoltHit(w, l) }),
      cast(world, l) {
        const damage = lightningBoltHit(world, l);
        const mod = option(world, 'lightningBolt');
        // Thunderbolt (HOR-2581): from the sky on the toughest in range, no line.
        if (mod === 'thunderbolt') {
          const marks = volley(toughestFirst(nearestEnemies(world, 60, TARGET_RANGE)).slice(0, lightningBoltCount(l)), lightningBoltCount(l));
          marks.forEach((t, i) =>
            schedule(world, i * 0.08, () => {
              if (t.dead) return;
              if (!spawnLightning(world, t.x, t.y - 320, t.x, t.y)) flash(world, 0.18, 0, 0, (g) => drawBolt(g, t.x, t.y - 320, t.x, t.y));
              strikeArea(world, t.x, t.y, THUNDERBOLT_RADIUS, damage * THUNDERBOLT);
            }),
          );
          return marks.length > 0;
        }
        const targets = volley(nearestEnemies(world, lightningBoltCount(l), TARGET_RANGE), lightningBoltCount(l));
        for (const t of targets) {
          // Fork: at the first monster it strikes, three bolts fan on from it.
          arrow(world, 'lightningBolt', angleTo(world.player, t), 620, { damage, life: 0.9, radius: 10, pierce: 99, missile: 'lightningjavelin', ...(mod === 'fork' && { onHit: forkBolt }) });
        }
        return targets.length > 0;
      },
    },
    // Summoned once; she then fights until the run ends. cast() keeps her level current and reports false while she's
    // out, so the summon (SC, D2's valkyrie cast sound) only plays when she arrives.
    valkyrie: {
      name: 'Valkyrie',
      element: 'physical',
      tree: 2,
      maxLevel: 8,
      mode: 'SC',
      cooldown: () => 2,
      describe: (l) => `Summons a Valkyrie whose spear thrusts deal ${valkyrieDamage(l)} damage. The Valkyrie lends you +${valkyrieResist(d2Level(l, 8))}% to all resistances.`,
      // She thrusts on her own clock (summonValkyrie's attackTime), one thrust after another while a monster is by her.
      damage: (w, l) => ({ min: valkyrieHit(w, l), rate: 1 / (valkyrieAttack(l) * castShare(w.player)), per: 'a spear thrust', crits: true }),
      cast(world, l, gear = l) {
        const f = field(world);
        f.valkyrieLevel = l;
        // Her resistances, at the level gear's +skills raise her to (cast()'s `gear`), as D2's soft points raise them.
        lendResist(world, gear);
        // Her thrusts come on her own clock, after the cast has put world.synergy back: they keep its scale, so gear's
        // +skills raise them as D2's soft points raise a summon's damage (HOR-1033).
        f.valkyrieScale = world.synergy ?? 1;
        const art = looksNow();
        if (!art) return false;
        // Her modifier (HOR-2581) shapes who comes out, so one turned on in the skill window since sends them back for
        // new ones, as the window says a change is hers at once: Shieldmaidens' three, each weaker; Huntress's pick.
        const mod = option(world, 'valkyrie');
        // One fallen to the horde (HOR-5200) is gone: the next cast brings her back, each of Shieldmaidens' three as she
        // falls (HOR-5655: they came back only once all three had, so the Amazon fought on with two or one).
        f.valkyries = f.valkyries.filter((v) => !v.sprite.destroyed);
        // Lure (the class balance of 26 Nov, in Huntress's place): the monsters around her are drawn in to her, as a Grim
        // Ward's Lure (lure.ts) at her level, gear's +skills in, renewed each recharge while she stands (a cast that brings none tries again
        // each frame: once a recharge is enough).
        if (mod === 'lure' && !castingFromGear(world) && world.time >= f.lureUntil) {
          f.lureUntil = world.time + VALKYRIE_LURE;
          lureAt(world, () => f.valkyries.find((v) => !v.sprite.destroyed && v.life > 0) ?? null, lureReach(gear), VALKYRIE_LURE);
        }
        // An item's cast (Peace's Level 15 Valkyrie) brings one back only when none stands, as D2 keeps one Valkyrie out
        // (HOR-8250). It has none of her options (HOR-5261), so it sent hers back for a plain one, and her own next cast
        // sent that one back for hers: a new arrival every couple of seconds for the whole run.
        if (castingFromGear(world) && f.valkyries.length > 0) return false;
        const count = mod === 'shieldmaidens' ? MAIDENS : 1;
        if (f.valkyrieMod === mod && f.valkyries.length >= count) return false;
        if (f.valkyrieMod !== mod) {
          for (const valkyrie of f.valkyries) valkyrie.sprite.destroy();
          f.valkyries = [];
          f.valkyrieMod = mod;
        }
        for (let i = f.valkyries.length; i < count; i++) summonValkyrie(world, f, art);
        return true;
      },
    },

    // Evolutions: one level, replace their base skill when a chest evolves it.
    // D2's icearrow, between Cold Arrow and Freezing Arrow: what it hits freezes solid, held where it stands.
    iceArrow: {
      name: 'Ice Arrow',
      element: 'cold',
      tree: 1,
      maxLevel: 1,
      synergies: [{ from: 'coldArrow', perLevel: 8 }],
      evolved: true,
      evolution: { passive: 'slowMissiles', into: 'freezingArrow' },
      // HOR-387: 0.9 dealt 0.97 of a maxed Cold Arrow (with its synergy) in a crowd; an evolution never deals less.
      cooldown: () => 0.85,
      describe: () => `Fires ${ICE_ARROWS} arrows of ${ICE_ARROW_DAMAGE} damage that freeze what they hit for ${ICE_FREEZE}s.`,
      damage: (w, l) => ({ min: iceArrowHit(w, l), hits: ICE_ARROWS, per: 'an arrow', crits: true }),
      cast(world, l) {
        // Deep Freeze (HOR-2581): the toughest first, held longer; Shatter: what dies frozen bursts; Frostburn: half fire.
        const mod = option(world, 'iceArrow');
        const pool = mod === 'deepFreeze' ? toughestFirst(nearestEnemies(world, 60, TARGET_RANGE)).slice(0, ICE_ARROWS) : nearestEnemies(world, ICE_ARROWS, TARGET_RANGE);
        const targets = volley(pool, ICE_ARROWS);
        const damage = iceArrowHit(world, l);
        const hold = ICE_FREEZE * (mod === 'deepFreeze' ? DEEP_FREEZE : mod === 'shatter' ? SHATTER_FREEZE : mod === 'frostburn' ? FROSTBURN_FREEZE : 1);
        const shards = mod === 'shatter' ? damage * SHATTER_SHARE : 0;
        for (const t of targets) {
          arrow(world, 'iceArrow', angleTo(world.player, t), 500, {
            damage,
            life: 1.1,
            radius: 5,
            // A chill as it thaws.
            chill: hold + 1,
            missile: 'icearrow',
            // Shatter: one it kills bursts at once, and only then (shatterKilled); one that dies frozen later bursts
            // then (holdFrozen).
            onHit: (w, _shot, e) => (e.dead && shards > 0 ? shatterKilled(w, e, shards) : freezeSolid(w, e, hold, shards)),
          });
        }
        return targets.length > 0;
      },
    },
    strafe: {
      growth: (l) => evolvedScale('strafe', l),
      name: 'Strafe',
      element: 'physical',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      cooldown: () => 0.8,
      describe: () => `Splits one arrow into ${STRAFE_ARROWS} at the monsters around you, each with three quarters of your weapon's damage at ${weaponBonus(lnShare(5, 5, 20))}.`,
      damage: (w, l) => ({ min: strafeHit(w, l), hits: STRAFE_ARROWS, per: 'an arrow', crits: true }),
      cast(world, l) {
        // Hail (HOR-2581): more arrows, each less; Bullseye: all of them at an elite or a boss in range, when there's one.
        const mod = option(world, 'strafe');
        const arrows = mod === 'hail' ? HAIL_ARROWS : STRAFE_ARROWS;
        let targets = volley(nearestEnemies(world, arrows, TARGET_RANGE), arrows);
        if (targets.length === 0) return false;
        if (mod === 'bullseye') {
          const t = toughestOf(nearestEnemies(world, 60, TARGET_RANGE));
          if (t && t.rank !== 'normal') targets = [t];
        }
        const damage = strafeHit(world, l);
        for (let i = 0; i < arrows; i++) {
          const t = targets[i % targets.length];
          schedule(world, i * 0.045, () => {
            arrow(world, 'strafe', angleTo(world.player, t), 680, { damage, life: 0.9, radius: 5, missile: 'strafearrow' });
            play('strafe.travel');
          });
        }
        return true;
      },
    },
    // D2's Fend: a thrust at every monster around her, one after another.
    fend: {
      growth: (l) => evolvedScale('fend', l),
      name: 'Fend',
      element: 'physical',
      tree: 3,
      maxLevel: 1,
      evolved: true,
      mode: '1HT-A1',
      cooldown: () => 0.8,
      describe: () => `Attacks every monster around you in turn, up to ${FEND_MOST}, for ${weaponBonus(lnShare(70, 10, 20))} weapon damage each.`,
      // A thrust at each monster around her (up to FEND_MOST), counted on one and AROUND others (HOR-387).
      damage: (w, l) => ({ min: fendHit(w, l), hits: Math.min(FEND_MOST, 1 + AROUND), per: 'a thrust', crits: true }),
      cast(world, l) {
        const around = inReach(world, FEND_REACH).slice(0, FEND_MOST);
        if (around.length === 0) return false;
        const mod = option(world, 'fend');
        // Spearwind (HOR-2581): each thrust gusts on through the monsters behind; Onslaught: one more into the toughest.
        const damage = fendHit(world, l) * (mod === 'spearwind' ? SPEARWIND : mod === 'onslaught' ? ONSLAUGHT_REST : 1);
        const gust = fendHit(world, l) * SPEARWIND_SHARE;
        const then = mod === 'spearwind' ? (w: World, e: Enemy) => through(w, e, SPEARWIND_LENGTH, SKEWER_WIDTH, gust) : undefined;
        const gap = Math.min(0.05, thrustTime(world) / around.length);
        // A thrust whose monster has fallen or left her reach goes to one in reach not yet struck, as D2's SrvDo013
        // searches again (HOR-1259); with none, it isn't thrust.
        const struck = new Set<Enemy>();
        around.forEach((e, i) =>
          schedule(world, 0.05 + i * gap, () => {
            const live = inReach(world, FEND_REACH);
            const t = !e.dead && live.includes(e) ? e : live.find((o) => !struck.has(o) && !around.slice(i + 1).includes(o));
            if (!t) return;
            struck.add(t);
            thrustNow(world, t, damage, then);
          }),
        );
        if (mod === 'onslaught') {
          schedule(world, 0.05 + around.length * gap, () => {
            const t = toughest(inReach(world, FEND_REACH));
            if (t) thrustNow(world, t, fendHit(world, l) * ONSLAUGHT);
          });
        }
        return true;
      },
    },
    // D2's Charged Strike: the thrust lets loose charged bolts (chargedstrikebolt) that crackle on from what it hit.
    chargedStrike: {
      growth: (l) => evolvedScale('chargedStrike', l),
      name: 'Charged Strike',
      element: 'lightning',
      tree: 3,
      maxLevel: 1,
      synergies: [
        { from: 'powerStrike', perLevel: 10 },
        { from: 'lightningBolt', perLevel: 10 },
        { from: 'lightningStrike', perLevel: 10 },
        { from: 'lightningFury', perLevel: 10 },
      ],
      evolved: true,
      mode: '1HT-A1',
      evolution: { passive: 'penetrate', into: 'lightningStrike' },
      cooldown: () => 0.8,
      describe: () => `Thrusts at the toughest monster in reach with your weapon, releasing ${CHARGED_BOLTS} charged bolts of 50.`,
      // The thrust and a bolt on the monster struck; its other bolts, which strike it too, and the bolts flying on
      // into AROUND of the monsters behind come on top. Only the thrust's weapon blow can crit (HOR-1524): its share of
      // the two hits.
      damage: (w, l) => {
        const bolt = 50 * chargedStrikePower(w, l);
        const thrust = chargedStrikeThrust(w, l);
        return {
          ...either(bolt, thrust),
          hits: 2,
          // The thrust and every bolt land on a lone mark (HOR-1237), so the hover says so (HOR-6121).
          landed: 1 + CHARGED_BOLTS,
          per: 'the thrust or a bolt',
          crits: true,
          critPart: (thrustPhysical(w, 100 * evolvedScale('chargedStrike', l), chargedStrikeShare(w.player)) * thrust) / (thrust + bolt),
          around: (CHARGED_BOLTS - 1 + Math.min(CHARGED_BOLTS, AROUND)) * bolt,
        };
      },
      cast(world, l) {
        const physical = thrustPhysical(world, 100 * evolvedScale('chargedStrike', l), chargedStrikeShare(world.player));
        const target = toughest(thrustReach(world, physical));
        if (!target) return false;
        const p = chargedStrikePower(world, l);
        const mod = option(world, 'chargedStrike');
        thrust(world, target, chargedStrikeThrust(world, l), thrustTime(world) / 2, (w, e) => {
          charge(w, e);
          // Grounded (HOR-2581): the bolts' charge strikes what she struck again a moment later.
          if (mod === 'grounded') {
            schedule(w, GROUNDED_AGAIN, () => {
              if (e.dead) return;
              charge(w, e);
              strike(w, e, 50 * p * CHARGED_BOLTS * GROUNDED);
            });
          }
          // Arc: its charge leaps on to the nearest others too.
          if (mod === 'arc') arc(w, e, STRIKE_ARC_LEAPS, 100 * p * STRIKE_ARC_SHARE);
          const away = angleTo(w.player, e);
          for (let i = 0; i < CHARGED_BOLTS; i++) {
            // They crackle out of the monster struck and strike it too, as D2's do (chargedstrikebolt), then fly on into
            // the monsters behind (HOR-1237): its first hit doesn't spend a bolt. They left it out, so a lone boss
            // took none of them.
            shoot(w, 'chargedStrike', e.x, e.y, away + (simRandom() - 0.5) * 2.4, 240, {
              damage: 50 * p,
              life: 0.9,
              radius: 5,
              pierce: 1,
              missile: 'chargedstrikebolt',
              onFly: jitter,
            });
          }
        }, physical);
        return true;
      },
    },
    // D2's Lightning Strike: the thrust's lightning chains from what it hit through the monsters around (lightningstrike).
    lightningStrike: {
      growth: (l) => evolvedScale('lightningStrike', l),
      name: 'Lightning Strike',
      element: 'lightning',
      tree: 3,
      maxLevel: 1,
      synergies: [
        { from: 'powerStrike', perLevel: 8 },
        { from: 'lightningBolt', perLevel: 8 },
        { from: 'chargedStrike', perLevel: 8 },
        { from: 'lightningFury', perLevel: 8 },
      ],
      evolved: true,
      mode: '1HT-A1',
      cooldown: () => 0.75,
      describe: () => `Thrusts at the toughest monster in reach with your weapon, and chain lightning jumps ${STRIKE_CHAIN} times for 110.`,
      // The thrust; its lightning's jumps come on top, every one of them among the monster struck and AROUND others,
      // as it bounces back and forth between them (chainNext).
      damage: (w, l) => ({
        min: lightningStrikeThrust(w, l),
        per: 'a thrust',
        crits: true,
        critPart: thrustPhysical(w, 120 * evolvedScale('lightningStrike', l), lightningStrikeShare(w.player)),
        around: STRIKE_CHAIN * 110 * lightningStrikePower(w, l),
      }),
      cast(world, l) {
        const physical = thrustPhysical(world, 120 * evolvedScale('lightningStrike', l), lightningStrikeShare(world.player));
        const target = toughest(thrustReach(world, physical));
        if (!target) return false;
        const p = lightningStrikePower(world, l);
        // Branching (HOR-2581): each jump splits in two; Grounding: with nothing to jump to, it pulses into its mark.
        const mod = option(world, 'lightningStrike');
        const then = (w: World, e: Enemy) => (mod === 'branching' ? branch(w, e, 110 * p * BRANCH_SHARE) : chain(w, e, 110 * p, mod === 'grounding'));
        thrust(world, target, lightningStrikeThrust(world, l), thrustTime(world) / 2, then, physical);
        return true;
      },
    },
    // D2's Plague Javelin: Poison Javelin's trail, and where it strikes (or comes down) a cloud of poison spreads out.
    plagueJavelin: {
      growth: (l) => evolvedScale('plagueJavelin', l),
      name: 'Plague Javelin',
      element: 'poison',
      tree: 3,
      maxLevel: 1,
      synergies: [{ from: 'poisonJavelin', perLevel: 10 }],
      evolved: true,
      mode: '1HT-TH',
      cooldown: () => 1.3,
      describe: () =>
        `Throws ${PLAGUE_JAVELINS} javelins trailing poison that release an expanding cloud of ${PLAGUE_POISON * POISON_TIME} poison over ${POISON_TIME}s.`,
      // An item's at its D2 level (HOR-5261): Gargoyle's Bite's 11.
      gearDescribe: (d2) =>
        `Throws ${PLAGUE_JAVELINS} javelins trailing poison that release an expanding cloud of ${Math.round(PLAGUE_POISON * POISON_TIME * plagueGearShare(d2))} poison over ${POISON_TIME}s.`,
      // What a javelin strikes takes it, and its burst's poison a second on it and AROUND others besides (HOR-387):
      // each cast renews the doses before they run out, rather than adding to them (HOR-1098). The clouds keep a
      // monster in them poisoned longer, on top. Plain damage never crits, so no crits are counted.
      damage: (w, l) => ({
        min: plagueJavelinHit(w, l),
        hits: PLAGUE_JAVELINS,
        per: 'a javelin',
        lasting: PLAGUE_JAVELINS * (1 + AROUND) * plagueBurstDps(w, l),
      }),
      cast(world, l, raised = l) {
        const targets = volley(nearestEnemies(world, PLAGUE_JAVELINS, TARGET_RANGE), PLAGUE_JAVELINS);
        // Concentrated (HOR-2581): no trail, a tighter burst of more poison.
        const concentrated = option(world, 'plagueJavelin') === 'concentrated';
        // An item's proc or charge poisons D2's at its level (HOR-5261), a "+N" line's as hers at that level (HOR-5884);
        // the javelin is the weapon's throw, the same at any level.
        const share = castingFromCharge(world) ? plagueGearShare(gearD2Level(world, raised)) : 1;
        const burst = plagueBurstDps(world, l) * (concentrated ? CONCENTRATED : 1) * share;
        for (const t of targets) {
          // The javelin physical, as Poison Javelin's (HOR-1031); its trail and burst poison.
          const javelin = dealAs(world, 'physical', () => arrow(world, 'plagueJavelin', angleTo(world.player, t), 460, {
            damage: plagueJavelinHit(world, l),
            childDamage: plagueTrailDps(world, l) * share,
            life: 1,
            radius: 8,
            missile: 'plaguejavelin',
            ...(!concentrated && { onFly: trail }),
            onHit: (w, shot) => {
              if (shot.hits.size === 1) plague(w, shot.x, shot.y, burst);
            },
            onExpire: (w, shot) => {
              if (shot.hits.size === 0) plague(w, shot.x, shot.y, burst);
            },
          }));
          javelin.timer = CLOUD_EVERY;
        }
        return targets.length > 0;
      },
    },
    // The javelin bursts on its first hit into lightning that forks to the monsters around (D2's furylightning).
    lightningFury: {
      name: 'Lightning Fury',
      element: 'lightning',
      tree: 3,
      maxLevel: 1,
      synergies: [
        { from: 'powerStrike', perLevel: 1 },
        { from: 'lightningBolt', perLevel: 1 },
        { from: 'chargedStrike', perLevel: 1 },
        { from: 'lightningStrike', perLevel: 1 },
      ],
      evolved: true,
      mode: '1HT-TH',
      cooldown: () => 1.1,
      describe: () => `Throws ${FURY_JAVELINS} javelins that split into lightning on ${FURY_BOLTS} monsters for ${FURY_DAMAGE} damage each.`,
      // A javelin at each mark, and its lightning forking on to AROUND of the monsters around (HOR-387).
      damage: (w, l) => ({
        min: FURY_DAMAGE * furyPower(w, l),
        hits: FURY_JAVELINS,
        per: 'a javelin',
        crits: true,
        around: FURY_JAVELINS * Math.min(FURY_BOLTS, AROUND) * FURY_DAMAGE * furyPower(w, l),
      }),
      cast(world, l) {
        const targets = volley(nearestEnemies(world, FURY_JAVELINS, TARGET_RANGE), FURY_JAVELINS);
        const p = furyPower(world, l);
        // Thunderstrike (HOR-2581): fewer forks, a heavier javelin; Chain: from monster to monster instead.
        const mod = option(world, 'lightningFury');
        for (const t of targets) {
          arrow(world, 'lightningFury', angleTo(world.player, t), 640, {
            damage: FURY_DAMAGE * p * (mod === 'thunderstrike' ? THUNDERSTRIKE : 1),
            childDamage: FURY_DAMAGE * p,
            life: 0.9,
            radius: 10,
            missile: 'lightningfury',
            onHit: mod === 'chain' ? furyChain : fork,
          });
        }
        return targets.length > 0;
      },
    },
    freezingArrow: {
      name: 'Freezing Arrow',
      element: 'cold',
      tree: 1,
      maxLevel: 1,
      synergies: [{ from: 'coldArrow', perLevel: 12 }],
      evolved: true,
      cooldown: () => 1,
      describe: () => `Fires ${BURST_ARROWS} arrows that burst into freezing ice for 90 damage and a 3s chill.`,
      // What an arrow strikes takes the arrow and its burst; the burst takes AROUND others besides (HOR-387).
      damage: (w, l) => ({
        ...either(15 * freezingArrowPower(w, l), 90 * freezingArrowPower(w, l)),
        hits: 2 * BURST_ARROWS,
        per: 'an arrow or its burst',
        crits: true,
        around: BURST_ARROWS * AROUND * 90 * freezingArrowPower(w, l),
      }),
      cast(world, l) {
        const targets = volley(nearestEnemies(world, BURST_ARROWS, TARGET_RANGE), BURST_ARROWS);
        const p = freezingArrowPower(world, l);
        for (const t of targets) {
          arrow(world, 'freezingArrow', angleTo(world.player, t), 500, {
            damage: 15 * p,
            childDamage: 90 * p,
            life: 1.2,
            radius: 6,
            chill: 3,
            missile: 'freezingarrow',
            onHit: freeze,
          });
        }
        return targets.length > 0;
      },
    },
    immolationArrow: {
      name: 'Immolation Arrow',
      element: 'fire',
      tree: 1,
      maxLevel: 1,
      synergies: [{ from: 'explodingArrow', perLevel: 10 }, { from: 'fireArrow', perLevel: 5 }],
      evolved: true,
      cooldown: () => 1.3,
      describe: () => `Fires ${BURST_ARROWS} arrows that explode for 90 damage and leave a pyre burning for 3s.`,
      // An item's at its D2 level (HOR-5261): Hellrack's 18.
      gearDescribe: (d2) => `Fires ${BURST_ARROWS} arrows that explode for ${Math.round(90 * immolationGearShare(d2))} damage and leave a pyre burning for 3s.`,
      // What an arrow strikes takes the arrow and its blast; the blast takes AROUND others besides (HOR-387). The ground
      // it leaves burning comes on top.
      damage: (w, l) => ({
        ...either(10 * immolationArrowPower(w, l), 90 * immolationArrowPower(w, l)),
        hits: 2 * BURST_ARROWS,
        per: 'an arrow or its blast',
        crits: true,
        around: BURST_ARROWS * AROUND * 90 * immolationArrowPower(w, l),
      }),
      cast(world, l, raised = l) {
        const targets = volley(nearestEnemies(world, BURST_ARROWS, TARGET_RANGE), BURST_ARROWS);
        const p = immolationArrowPower(world, l);
        // An item's proc or charge blasts and burns D2's at its level (HOR-5261), a "+N" line's as hers at that level
        // (HOR-5884); the arrow is the bow's shot, the same at any level.
        const blast = castingFromCharge(world) ? immolationGearShare(gearD2Level(world, raised)) : 1;
        // Exploding Arrow's blast past its maximum, as gear's +skills take it (HOR-387).
        const radius = explodingArrowRadius(BOW_LEVELS + l - 1);
        for (const t of targets) {
          arrow(world, 'immolationArrow', angleTo(world.player, t), 480, {
            damage: 10 * p,
            childDamage: 90 * p * blast,
            life: 1.2,
            radius: 6,
            missile: 'immolationarrow',
            onHit: (w, shot, e) => immolate(w, shot, radius, e),
          });
        }
        return targets.length > 0;
      },
    },
    // Guided Arrow with Pierce. D2 has no skill above Guided Arrow, so it takes the name of Widowmaker, D2's unique
    // Ward Bow that grants Guided Arrow. Its arrows hunt from monster to monster, with Guided Arrow's sounds.
    seekerArrow: {
      growth: (l) => evolvedScale('seekerArrow', l),
      name: 'Widowmaker',
      element: 'physical',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      sound: 'guidedArrow',
      cooldown: () => 0.8,
      describe: () => `Fires ${SEEKERS} guided arrows that each hunt through ${SEEKER_PIERCE + 1} monsters, dealing ${weaponBonus(lnShare(0, 5, 20))} weapon damage to each.`,
      // An arrow at each mark, and AROUND of the monsters it hunts through after (HOR-387).
      damage: (w, l) => ({ min: seekerArrowHit(w, l), hits: SEEKERS, per: 'an arrow', crits: true, around: SEEKERS * Math.min(SEEKER_PIERCE, AROUND) * seekerArrowHit(w, l) }),
      cast(world, l) {
        // Swarm (HOR-2581): more arrows, each less, through as many monsters (HOR-3382: 8 × 9 hits at 57%, 1.14 times
        // the 4 × 9, as 8 × 6 was of 4 × 6); Fixation: back to its first mark again and again.
        const mod = option(world, 'seekerArrow');
        const count = mod === 'swarm' ? SWARM : SEEKERS;
        const targets = volley(nearestEnemies(world, count, TARGET_RANGE), count);
        const damage = seekerArrowHit(world, l) * (mod === 'swarm' ? SWARM_SHARE : 1);
        for (const t of targets) {
          arrow(world, 'seekerArrow', angleTo(world.player, t), 460, {
            damage,
            life: 2.4,
            radius: 6,
            pierce: SEEKER_PIERCE,
            heroPierce: false,
            missile: 'guidedarrow',
            sound: 'guidedArrow',
            ...(mod === 'fixation' ? fixation(t, 12) : { onFly: homing(t, 12) }),
          });
        }
        return targets.length > 0;
      },
    },
  },

  // Her own passives (D2's Passive and Magic tree); Vitality, Faster Cast Rate, Faster Run/Walk, Replenish Life and
  // Telekinesis are shared.
  passives: {
    criticalStrike: {
      name: 'Critical Strike',
      tree: 2,
      maxLevel: 5,
      describe: `Your attacks and the Valkyrie's have a ${Math.round(CRIT_CHANCE(1) * 100)}% chance to do double damage.`,
      at: (l) => `Your attacks and the Valkyrie's have a ${Math.round(CRIT_CHANCE(l) * 100)}% chance to do double damage.`,
      apply: (p, to, from) => {
        strikeStats(p).crit += CRIT_CHANCE(to) - CRIT_CHANCE(from);
      },
    },
    penetrate: {
      name: 'Penetrate',
      tree: 2,
      maxLevel: 5,
      describe: `Your attacks deal ${PENETRATE * 100}% more damage.`,
      at: (l) => `Your attacks deal ${Math.round(PENETRATE * 100 * l)}% more damage.`,
      apply: (p, to, from) => {
        for (const element of HER_ELEMENTS) p.mastery[element] += PENETRATE * (to - from);
      },
    },
    pierce: {
      name: 'Pierce',
      tree: 2,
      maxLevel: 5,
      describe: `Your arrows and javelins have a ${Math.round(PIERCE_CHANCE(1) * 100)}% chance to pass through the monsters they hit.`,
      at: (l) => `Your arrows and javelins have a ${Math.round(PIERCE_CHANCE(l) * 100)}% chance to pass through the monsters they hit.`,
      apply: (p, to, from) => {
        strikeStats(p).pierce += PIERCE_CHANCE(to) - PIERCE_CHANCE(from);
      },
    },
    // One of Dodge, Avoid and Evade rolls for each hit, as D2's (evasion): slipHit, slipMissiles.
    dodge: {
      name: 'Dodge',
      tree: 2,
      maxLevel: 5,
      describe: `You have a ${Math.round(DODGE_CHANCE(1) * 100)}% chance to dodge a melee attack when attacking or standing still.`,
      at: (l, terror) => `You have a ${percent((terror ? TERROR_DODGE : DODGE_CHANCE)(l))}% chance to dodge a melee attack when attacking or standing still.`,
      apply: (p, to, from) => {
        her(p).dodge += DODGE_CHANCE(to) - DODGE_CHANCE(from);
        her(p).terror.dodge += TERROR_DODGE(to) - TERROR_DODGE(from);
        hookSlip(p);
      },
    },
    avoid: {
      name: 'Avoid',
      tree: 2,
      maxLevel: 5,
      describe: `You have a ${Math.round(AVOID_CHANCE(1) * 100)}% chance to dodge monster missiles when attacking or standing still.`,
      at: (l, terror) => `You have a ${percent((terror ? TERROR_AVOID : AVOID_CHANCE)(l))}% chance to dodge monster missiles when attacking or standing still.`,
      apply: (p, to, from) => {
        her(p).avoid += AVOID_CHANCE(to) - AVOID_CHANCE(from);
        her(p).terror.avoid += TERROR_AVOID(to) - TERROR_AVOID(from);
        hookSlip(p);
      },
    },
    evade: {
      name: 'Evade',
      tree: 2,
      maxLevel: 5,
      describe: `You have a ${Math.round(EVADE_CHANCE(1) * 100)}% chance to dodge a melee or missile attack when walking or running.`,
      at: (l, terror) => `You have a ${percent((terror ? TERROR_EVADE : EVADE_CHANCE)(l))}% chance to dodge a melee or missile attack when walking or running.`,
      apply: (p, to, from) => {
        her(p).evade += EVADE_CHANCE(to) - EVADE_CHANCE(from);
        her(p).terror.evade += TERROR_EVADE(to) - TERROR_EVADE(from);
        hookSlip(p);
      },
    },
    // skills.txt calls Decoy Dopplezon.
    dopplezon: {
      name: 'Decoy',
      tree: 2,
      maxLevel: 5,
      describe: 'A duplicate of you appears every few seconds to draw monsters, more often and longer by level.',
      apply: (p, to, from) => {
        her(p).decoy += to - from;
      },
    },
    // D2's Inner Sight lowers the defense of the monsters around her: here they take more of everything.
    innerSight: {
      name: 'Inner Sight',
      tree: 2,
      maxLevel: 5,
      describe: `Nearby monsters take ${Math.round(INNER_SIGHT * 100)}% more damage. It breaks no immunity.`,
      at: (l) => `Nearby monsters take ${Math.round(INNER_SIGHT * l * 100)}% more damage. It breaks no immunity.`,
      apply: (p, to, from) => {
        her(p).sight += to - from;
      },
    },
    slowMissiles: {
      name: 'Slow Missiles',
      tree: 2,
      maxLevel: 5,
      describe: `Monsters' missiles fly ${Math.round(SLOW_MISSILES * 100)}% slower.`,
      at: (l) => `Monsters' missiles fly ${Math.round(Math.min(MOST_SLOW, SLOW_MISSILES * l) * 100)}% slower.`,
      apply: (p, to, from) => {
        const h = her(p);
        h.slow += to - from;
        if (to === 0) h.slowOwn = 0;
      },
      // Her own level (HOR-5261): an item's above it slows them D2's way, GEAR_SLOW (slowMissiles).
      refresh: (p, _to, own) => {
        her(p).slowOwn = own;
      },
    },
  },

  // Poison, and Inner Sight's lowered guard, run out here after everything that can kill. Ice Arrow's frozen are held
  // after them, so their frozen blue shows over poison's green.
  // Her field (Decoy clock, Dodge sounds, Inner Sight and Slow Missiles) from the run's first frame, as a run starts with
  // no skill to start it (HOR-420): her first pick can be a passive.
  update(world, dt) {
    updateAfflictions(world, dt);
    holdFrozen(world, field(world));
  },
});

// ——— Her state ———

/** Passive levels that aren't plain Player stats. A new Player each run starts from none. */
interface Her {
  dodge: number;
  avoid: number;
  evade: number;
  decoy: number;
  sight: number;
  slow: number;
  /** Her own Slow Missiles' level (PassiveDef.refresh's `own`), where `slow` counts an item's too (HOR-5261). */
  slowOwn: number;
  /** The resistances the Valkyrie lends her now (valkyrieResist), so a new level moves them by the difference. */
  lent: number;
  /** Dodge's, Avoid's and Evade's chances on Terror's curves, for a tier run (HOR-5902). */
  terror: { dodge: number; avoid: number; evade: number };
}
const hers = new WeakMap<Player, Her>();
// Kept and put back around a gear preview (offHero.ts, HOR-8019): its passives' counts, which the preview's syncs move.
keepPlainOffHero('amazon', hers);
function her(player: Player) {
  let h = hers.get(player);
  if (!h) hers.set(player, (h = { dodge: 0, avoid: 0, evade: 0, decoy: 0, sight: 0, slow: 0, slowOwn: 0, lent: 0, terror: { dodge: 0, avoid: 0, evade: 0 } }));
  return h;
}

/**
 * What she has out on the field this run (her Valkyrie, the Decoy's clock, frozen monsters, poison clouds) and what
 * her passives watch (whether she's running, Inner Sight's clock), with its per-frame upkeep.
 */
interface Field {
  /** Her Valkyries out: one, or Shieldmaidens' three (HOR-2581). */
  valkyries: Ally[];
  /** The Valkyrie's modifier they came out under: another turned on since sends them back for new ones. */
  valkyrieMod: string | undefined;
  valkyrieLevel: number;
  /** Until when her Lure's pulses are set (the class balance of 26 Nov). */
  lureUntil: number;
  /** Her cast's world.synergy: gear's +skills on her (softScale, HOR-901) and her synergies, for the thrusts she deals later (HOR-1033). */
  valkyrieScale: number;
  decoyIn: number;
  lastX: number;
  lastY: number;
  moving: boolean;
  sightIn: number;
  /** Monsters Ice Arrow froze, held where they were struck until then; `shards`, what Shatter bursts into if it dies so. */
  frozen: Map<Enemy, { x: number; y: number; animTime: number; until: number; shards?: number }>;
  clouds: Cloud[];
  /** Kindle's and Overcharge's count on each monster, by skill (HOR-2581, ramp). */
  ramps: Record<string, WeakMap<Enemy, { stacks: number; until: number }>>;
}
const fields = new WeakMap<World, Field>();
// The checksum's (HOR-7090): her skills' own state, which plays (a buff's length, its stacks, what it holds).
sumState('amazon', (world) => fields.get(world));

/** A cloud of poison on the ground, poisoning every monster in it until it clears. */
interface Cloud {
  x: number;
  y: number;
  radius: number;
  dps: number;
  until: number;
  tick: number;
  /** The javelin's skill (World.source), whose poison its ticks are: not her upkeep's (HOR-2583). */
  source: string | null | undefined;
}

/** The Valkyries she has out (HOR-3187, petPortraits.ts): none before her field starts, which this never starts. */
export function valkyriesOut(world: World): number {
  return fields.get(world)?.valkyries.length ?? 0;
}

/**
 * The Valkyries standing now, with their life and whole life, for the bars under their portraits (petPortraits.ts,
 * HOR-7678): each is a body monsters strike since HOR-5200. One that has fallen is left out, though the field keeps her
 * till the skill's next cast.
 */
export function valkyriesStanding(world: World): { life: number; maxLife: number }[] {
  return (fields.get(world)?.valkyries ?? []).filter((v) => !v.sprite.destroyed && v.life > 0).map(({ life, maxLife }) => ({ life, maxLife }));
}

/** This run's field; the first call (Magic Arrow's first try) starts its clock and loads what Valkyrie and the passives need. */
function field(world: World) {
  let f = fields.get(world);
  if (f) return f;
  const { player } = world;
  const created: Field = {
    valkyries: [],
    valkyrieMod: undefined,
    valkyrieLevel: 1,
    lureUntil: 0,
    valkyrieScale: 1,
    decoyIn: 0,
    lastX: player.x,
    lastY: player.y,
    moving: false,
    sightIn: 0,
    frozen: new Map(),
    clouds: [],
    ramps: {},
  };
  fields.set(world, created);
  // Dodge, Avoid, Evade and Decoy sounds belong to no skill of hers, so they don't load with the class.
  loadSounds((key) => ['dodge.', 'avoid.', 'evade.', 'dopplezon.'].some((prefix) => key.startsWith(prefix)));
  void loadLooks();
  everyFrame(world, (dt) => {
    tickDecoy(world, created, dt);
    upkeep(world, created, dt);
    return true;
  });
  return created;
}

/**
 * Every frame, after the monsters and their missiles have moved: whether she's on the run (Evade), Slow Missiles and
 * Avoid on the missiles in flight, Inner Sight on the monsters near her and the poison clouds.
 */
function upkeep(world: World, f: Field, dt: number) {
  const { player } = world;
  f.moving = SimMath.hypot(player.x - f.lastX, player.y - f.lastY) > 0.01;
  f.lastX = player.x;
  f.lastY = player.y;
  slowMissiles(world);
  slipMissiles(world, dt);
  innerSight(world, f, dt);
  poisonClouds(world, f, dt);
}

// ——— Shots ———

/**
 * One arrow or javelin from where she stands: her skill's own blow (FireOptions.blow), so Fire Arrow's arrow or
 * Lightning Bolt's javelin rolls gear's Crushing Blow, Life Stolen and procs on striking as a plain arrow does
 * (HOR-4074). What flies off it (Forked's bolts, Shatter's shards) fires without.
 */
function arrow(world: World, kind: string, angle: number, speed: number, o: FireOptions) {
  o = { ...o, blow: true };
  // Her field is hers: a Rogue Scout's arrow (merc.ts) starts none, nor loads the Valkyrie's look for another class.
  if (!world.player.hireling) field(world);
  // A bow shot flies as long as D2's (HOR-1230): its missile's Range in frames at 25 a second (missiles.txt), our
  // speeds being about D2's Vel 24 a frame. They flew 0.9-1.2 s, under half of D2's 1.6-2 s, short of the monsters
  // behind the first that Pierce sends them on to; Guided Arrow's 2.2 s against D2's 5.1, so a hunting arrow fell
  // before it reached its mark. Never shorter than they were.
  const d2 = D2_ARROW_FRAMES[kind];
  if (d2 && o.life) o = { ...o, life: Math.max(o.life, d2 / D2_FPS) };
  return fire(world, kind, world.player.x, world.player.y, angle, speed, o);
}

/** D2 plays its missiles at 25 frames a second. */
const D2_FPS = 25;
/**
 * D2's flight of her bow shots, in frames (missiles.txt Range): Multiple Shot's and Strafe's arrows 50, Guided Arrow's
 * 128, Cold Arrow's 20, the rest 40.
 */
const D2_ARROW_FRAMES: Record<string, number> = {
  magicArrow: 40,
  fireArrow: 40,
  // D2's coldarrow flies 20 frames, 0.8 s, half its Fire Arrow's (HOR-3917): ours keeps its longer 1.1 s, never shorter.
  coldArrow: 20,
  iceArrow: 40,
  explodingArrow: 40,
  freezingArrow: 40,
  immolationArrow: 40,
  multipleShot: 50,
  strafe: 50,
  // D2's guided arrow flies 128 frames hunting its mark (guidedarrow); Widowmaker's hunt as it does.
  guidedArrow: 128,
  seekerArrow: 128,
};

/**
 * Gear's Fires Magic Arrows and Fires Explosive Arrows (HOR-171) on the plain Attack's arrow (attack.ts), as D2 1.14d
 * has them (HOR-5935): its Attack with a bow looses a Magic Arrow at the item's level of it in place of its arrow, or,
 * with none, an Exploding Arrow, which bursts in Exploding Arrow's fire on a hit. Magic Arrows win when gear gives both.
 * No Bow and Crossbow Skill's shot carries either; until HOR-5935 every hit of every one of them burst, so a Widowmaker
 * volley piercing a pack blasted dozens of times. Each is its own skill (skills.txt item_magicarrow,
 * item_explosivearrow), HOR-1043: dealt as it, so no skill's option or split reaches it.
 */
export function arrowModifier(world: World, o: FireOptions): FireOptions {
  const s = strikeStats(world.player);
  const magic = s.magicArrows > 0;
  if (!magic && s.explosiveArrows <= 0) return o;
  const level = gameLevel(magic ? s.magicArrows : s.explosiveArrows, MAX_ARROW_LEVEL);
  const damage = magic ? magicArrowHit(world, level) : explodingArrowBlast(world, level);
  const radius = explodingArrowRadius(level);
  const { onHit } = o;
  return {
    ...o,
    missile: magic ? 'magicarrow' : 'explodingarrow',
    onHit: (w, shot, e) => {
      onHit?.(w, shot, e);
      const { source } = w;
      if (magic) {
        w.source = GEAR_MAGIC_ARROWS;
        dealAs(w, 'magic', () => strike(w, e, damage));
      } else {
        w.source = GEAR_EXPLOSIVE_ARROWS;
        dealAs(w, 'fire', () => strikeArea(w, shot.x, shot.y, radius, damage));
        spawnMissile(w, 'explodingarrowexp', shot.x, shot.y);
      }
      w.source = source;
    },
  };
}
/**
 * What gear's procs deal as (World.source): skills.txt's own names for them, not Magic Arrow's and Exploding Arrow's
 * ids, so the hero's option on those skills (Volley's -30%, Focused's tighter blast, Frostfire's cold) never reaches
 * them (HOR-2581).
 */
const GEAR_MAGIC_ARROWS = 'item_magicarrow';
const GEAR_EXPLOSIVE_ARROWS = 'item_explosivearrow';
// Magic Arrow's and Exploding Arrow's maxLevel, which an item's D2 level counts its share of.
const MAX_ARROW_LEVEL = 8;

/** Guided Arrow: steers toward its mark at up to `turn` radians a second; once that's hit or dead, the nearest other. */
function homing(first: Enemy, turn: number) {
  let target: Enemy | null = first;
  return (world: World, p: Projectile, dt: number) => {
    if (!target || target.dead || p.hits.has(target)) target = nearestEnemies(world, 1, 360, p, p.hits)[0] ?? null;
    if (target) steer(p, target, turn * dt);
  };
}

/** Turns `p` toward `target` by `max` radians at most. */
function steer(p: Projectile, target: Enemy, max: number) {
  let delta = SimMath.atan2(target.y - p.y, target.x - p.x) - SimMath.atan2(p.vy, p.vx);
  delta = SimMath.atan2(SimMath.sin(delta), SimMath.cos(delta));
  rotateVelocity(p, Math.max(-max, Math.min(max, delta)));
}

// ——— Skill modifiers' own (HOR-2581) ———

/** `list` toughest first (act boss, unique, champion, the rest), nearest first among equals as it came. */
const toughestFirst = (list: Enemy[]) => [...list].sort((a, b) => toughness(b) - toughness(a));

/**
 * Kindle and Overcharge: what the hits of `skill` on `e` within RAMP_TIME before add to this one, `step` each up to
 * RAMP_MOST; this hit counts for the next.
 */
function ramp(world: World, skill: string, e: Enemy, step: number) {
  const ramps = (field(world).ramps[skill] ??= new WeakMap());
  const was = ramps.get(e);
  const stacks = was && was.until > world.time ? was.stacks : 0;
  ramps.set(e, { stacks: Math.min(stacks + 1, Math.round(RAMP_MOST / step)), until: world.time + RAMP_TIME });
  return Math.min(RAMP_MOST, stacks * step);
}

/** Fire Arrow's Kindle: its burst, and the hits before on the same monster added to this one. */
function kindle(world: World, shot: Projectile, e: Enemy) {
  fireBurst(world, shot);
  const bonus = ramp(world, 'fireArrow', e, KINDLE);
  if (bonus > 0) strike(world, e, (shot.strike ?? 0) * bonus);
}

/**
 * Cold Arrow's Frostbite: the arrow's hit (`hit`, worked out at the cast), set each frame by the monster it's about to
 * strike, as strikes.ts hitTest finds it right after: more if that one is chilled then, before the arrow's own chill
 * lands, less if not.
 */
function frostbite(hit: number) {
  return (world: World, p: Projectile) => {
    const e = enemiesWithin(world, p.x, p.y, p.radius).find((o) => !p.hits.has(o));
    if (e) p.strike = hit * (e.chilledFor > 0 ? FROSTBITE : FROSTBITE_REST);
  };
}

/** Rime Trail's touch: the chill alone, no hit (no flash, sound or stagger at each patch); as combat.ts damageEnemy chills. */
function rime(world: World, e: Enemy, seconds: number) {
  if (!isImmune(world, e, 'cold')) e.chilledFor = Math.max(e.chilledFor, chillLength(world.difficulty, seconds) * coldLengthOn(world, e));
}

/** Fire Arrow's Trail and Cold Arrow's Rime Trail: ground along the arrow's flight, burning, or chilling as it's crossed. */
function groundTrail(world: World, shot: Projectile, chill: number, tick: number) {
  if (shot.timer > 0) return;
  shot.timer = TRAIL_EVERY;
  // The burning strip in D2's small fires; the frost in Blades of Ice's cubes, lying on the ground.
  if (chill > 0) spawnZone(world, shot.x, shot.y, TRAIL_RADIUS, 0, TRAIL_TIME, 'bladesoficecubes', { fit: 1.2, flat: true, touch: (w: World, e: Enemy) => rime(w, e, chill) });
  else spawnZone(world, shot.x, shot.y, TRAIL_RADIUS, (shot.strike ?? 0) * tick, TRAIL_TIME, 'firesmall');
}

/** Exploding Arrow's Cluster: a weaker blast, and bomblets thrown round it that burst a moment later. */
function clusterBlast(world: World, shot: Projectile, radius: number) {
  const { x, y } = shot;
  strikeArea(world, x, y, radius, shot.childDamage * CLUSTER_BLAST);
  const damage = shot.childDamage * CLUSTER_SHARE;
  for (let i = 0; i < CLUSTER_BOMBS; i++) {
    const angle = (i / CLUSTER_BOMBS + simRandom() * 0.2) * 2 * Math.PI;
    const reach = radius * (0.6 + 0.4 * simRandom());
    const bx = x + SimMath.cos(angle) * reach;
    const by = y + SimMath.sin(angle) * reach;
    schedule(world, CLUSTER_DELAY, () => {
      strikeArea(world, bx, by, CLUSTER_RADIUS, damage);
      spawnMissile(world, 'explodingarrowexp', bx, by);
    });
  }
}

/**
 * Multiple Shot's Return: it flies out through all it meets, and `turn` seconds out turns back along its way, as far as
 * it came, through all it meets again (HOR-3490).
 */
function comeBack(turn: number) {
  return (_world: World, p: Projectile) => {
    if (p.age < turn || p.timer === -Infinity) return;
    p.vx = -p.vx;
    p.vy = -p.vy;
    p.hits.clear();
    p.life = p.age;
    p.timer = -Infinity;
  };
}

/** Jab's Cleave: the monsters in reach beside the one her thrust struck. */
function cleave(world: World, e: Enemy, damage: number) {
  const aim = angleTo(world.player, e);
  for (const o of inReach(world, REACH + 20)) {
    const off = angleTo(world.player, o) - aim;
    if (o !== e && Math.abs(SimMath.atan2(SimMath.sin(off), SimMath.cos(off))) < CLEAVE_CONE) strike(world, o, damage);
  }
}

/** Power Strike's and Charged Strike's Arc: the charge leaps from the monster struck to the `leaps` nearest others. */
function arc(world: World, e: Enemy, leaps: number, damage: number) {
  for (const o of nearestEnemies(world, leaps, ARC_REACH, e, new Set([e]))) {
    const { x, y } = e;
    if (spawnLightning(world, x, y, o.x, o.y)) spawnMissile(world, 'lightning', o.x, o.y, { follow: o });
    else flash(world, 0.15, 0, 0, (g) => drawBolt(g, x, y, o.x, o.y));
    strike(world, o, damage);
  }
}

/** Impale's Skewer and Fend's Spearwind: on from the monster struck, away from her, into those behind it. */
function through(world: World, e: Enemy, length: number, width: number, damage: number) {
  const aim = angleTo(world.player, e);
  const to = { x: e.x + SimMath.cos(aim) * length, y: e.y + SimMath.sin(aim) * length };
  for (const o of alongLine(world, e, to, width)) if (o !== e) strike(world, o, damage);
}

/** Lightning Bolt's Fork: at the first monster it strikes, bolts fan on from it. */
function forkBolt(world: World, shot: Projectile) {
  if (shot.hits.size !== 1) return;
  const heading = SimMath.atan2(shot.vy, shot.vx);
  for (let i = 0; i < BOLT_FORKS; i++) {
    fire(world, 'lightningBolt', shot.x, shot.y, heading + (i - (BOLT_FORKS - 1) / 2) * BOLT_FORK_ANGLE, 620, {
      damage: (shot.strike ?? 0) * BOLT_FORK_SHARE,
      life: 0.35,
      radius: 10,
      pierce: 99,
      missile: 'lightningjavelin',
    }).hits.add([...shot.hits][0]);
  }
}

/** Lightning Fury's Chain: from the javelin's mark on through the monsters round it, as Lightning Strike's lightning. */
function furyChain(world: World, javelin: Projectile, mark: Enemy) {
  const hit = new Set<Enemy>([mark]);
  let on = mark;
  for (let jump = 0; jump < FURY_BOLTS; jump++) {
    const next = chainNext(world, on, FURY_CHAIN_REACH, hit, on);
    if (!next) break;
    hit.add(next);
    const { x, y } = on;
    if (spawnLightning(world, x, y, next.x, next.y, jump * 0.03)) spawnMissile(world, 'lightning', next.x, next.y, { follow: next });
    else flash(world, 0.18, 0, 0, (g) => drawBolt(g, x, y, next.x, next.y));
    strike(world, next, javelin.childDamage);
    on = next;
  }
}

/** Lightning Strike's Branching: from the monster struck, lightning to the two nearest it hasn't struck, and on from each. */
function branch(world: World, from: Enemy, damage: number) {
  const hit = new Set<Enemy>([from]);
  let level = [from];
  play('lightningStrike.travel');
  for (let depth = 0; depth < BRANCH_DEPTH && level.length; depth++) {
    const next: Enemy[] = [];
    for (const at of level) {
      for (const e of nearestEnemies(world, 2, STRIKE_CHAIN_REACH, at, hit)) {
        hit.add(e);
        next.push(e);
        const { x, y } = at;
        if (spawnLightning(world, x, y, e.x, e.y, depth * 0.05, 'lightningstrike') || spawnLightning(world, x, y, e.x, e.y, depth * 0.05)) spawnMissile(world, 'lightning', e.x, e.y, { follow: e });
        else flash(world, 0.18, 0, 0, (g) => drawBolt(g, x, y, e.x, e.y));
        strike(world, e, damage);
      }
    }
    level = next;
  }
}

/** Widowmaker's Fixation: back round to its first mark after hitting it, FIXATION_RETURNS times, then on as before. */
function fixation(mark: Enemy, turn: number): Pick<FireOptions, 'onFly' | 'onHit'> {
  let returns = 0;
  const hunt = homing(mark, turn);
  return {
    onFly: (w, p, dt) => (mark.dead || returns > FIXATION_RETURNS ? hunt(w, p, dt) : steer(p, mark, 1.5 * turn * dt)),
    onHit: (w, p, e) => {
      if (e !== mark || returns++ >= FIXATION_RETURNS) return;
      // It may strike its mark again once it has flown past and round, with one more pass for it: with no Pierce
      // chance, the pack it crossed on the way round could spend it before it came back (HOR-3382).
      p.pierce++;
      schedule(w, 0.3, () => p.hits.delete(mark));
    },
  };
}

/** Fire Arrow's burst of flame where it strikes. The arrow's own ExplosionMissile plays on every hit (fire()); without one, the Fire Golem's burst stands in. */
function fireBurst(world: World, shot: Projectile) {
  if (!shot.anim?.explosion) spawnMissile(world, 'fireexplode', shot.x, shot.y);
}

/** Lightning Fury: lightning forks from the javelin's mark to the monsters around it. */
function fork(world: World, javelin: Projectile, mark: Enemy) {
  const bolts = nearestEnemies(world, option(world, 'lightningFury') === 'thunderstrike' ? THUNDERSTRIKE_FORKS : FURY_BOLTS, FURY_REACH, mark, new Set([mark]));
  bolts.forEach((e, i) => {
    const { x: fx, y: fy } = mark;
    if (spawnLightning(world, fx, fy, e.x, e.y, i * 0.02)) spawnMissile(world, 'lightning', e.x, e.y, { follow: e });
    else flash(world, 0.18, 0, 0, (g) => drawBolt(g, fx, fy, e.x, e.y));
    strike(world, e, javelin.childDamage);
  });
}

/** Freezing Arrow: D2's freezing burst (a centre and eight clouds of ice flying out) chills everything around. */
function freeze(world: World, shot: Projectile) {
  const { x, y } = shot;
  strikeArea(world, x, y, FREEZE_RADIUS, shot.childDamage, 3);
  // Focused (HOR-2581): what its tighter burst reaches freezes solid, as far as strikeArea's burst reached (its option's
  // area); Frost Field: frost stays where it burst.
  const mod = option(world, 'freezingArrow');
  const reach = FREEZE_RADIUS * areaRadius(modOf(world.player, 'freezingArrow')?.effects ?? null);
  if (mod === 'focused') for (const e of enemiesWithin(world, x, y, reach)) freezeSolid(world, e, FOCUSED_FREEZE);
  if (mod === 'frostField') spawnZone(world, x, y, FREEZE_RADIUS * FROST_FIELD, shot.childDamage * FROST_FIELD_TICK, FROST_FIELD_TIME, 'holyfreeze', { fit: 1, flat: true });
  if (spawnMissile(world, 'freezingarrowexp1', x, y)) {
    for (let d = 0; d < 8; d++) spawnMissile(world, 'freezingarrowexp2', x, y, { direction: d });
  } else {
    flash(world, 0.3, x, y, (g) => g.circle(0, 0, reach).fill({ color: 0x9fd8ff, alpha: 0.4 }));
  }
}

/** Immolation Arrow: Exploding Arrow's blast, then a patch of D2's big ground fire. */
function immolate(world: World, shot: Projectile, radius: number, e: Enemy) {
  const { x, y } = shot;
  // Firestorm (HOR-2581): a weaker blast, more ground burning longer; Pyre: the fire clings to what it struck.
  const mod = option(world, 'immolationArrow');
  const storm = mod === 'firestorm';
  strikeArea(world, x, y, radius, shot.childDamage * (storm ? FIRESTORM_BLAST : 1));
  spawnMissile(world, 'explodingarrowexp', x, y);
  play('immolationArrow.hit');
  spawnZone(world, x, y, 44 * (storm ? Math.sqrt(FIRESTORM_AREA) : 1), shot.childDamage / 5, storm ? FIRESTORM_TIME : 3, 'immolationfire');
  if (mod === 'pyre' && !e.dead) spawnZone(world, e.x, e.y, PYRE_RADIUS, (shot.childDamage / 5) * PYRE, 3, 'immolationfire', { follow: e });
}

// ——— Ice Arrow's freeze ———

/**
 * Freezes a monster solid for `seconds` (less for bosses): it stands where it was struck and doesn't attack. Half and a
 * quarter as long on Nightmare and Hell (HOR-448, difficulty.ts freezeDivisor).
 */
function freezeSolid(world: World, e: Enemy, seconds: number, shards = 0) {
  // Its cold resistance shortens it (combat.ts coldLengthOn, HOR-1059).
  const time = freezeLength(world.difficulty, seconds * FREEZE_BY_RANK[e.rank]) * coldLengthOn(world, e);
  if (e.dead || time <= 0 || isImmune(world, e, 'cold')) return;
  // An act boss's isn't renewed, and waits for it to stand free a while, as every class's freeze (HOR-1482, HOR-3904).
  const until = freezeUntil(world, e, world.time + time);
  if (until === null) return;
  const f = field(world);
  const held = f.frozen.get(e);
  if (held) held.until = Math.max(held.until, until);
  else f.frozen.set(e, { x: e.x, y: e.y, animTime: e.animTime, until });
  if (shards > 0) f.frozen.get(e)!.shards = Math.max(f.frozen.get(e)!.shards ?? 0, shards);
}

/**
 * Ice Arrow's frozen stand where they were struck, on the frame they froze on (HOR-3004: they walked in place, cows
 * and all; D2 stops a frozen monster's animation), blue, their attacks held (from update(), after the afflictions).
 */
function holdFrozen(world: World, f: Field) {
  for (const [e, held] of f.frozen) {
    if (e.dead || world.time >= held.until) {
      // Shatter (HOR-2581): one that died frozen bursts into ice shards, while Shatter is still her option.
      if (e.dead && held.shards && option(world, 'iceArrow') === 'shatter') shatter(world, e, held.shards);
      f.frozen.delete(e);
      continue;
    }
    e.x = held.x;
    e.y = held.y;
    e.animTime = held.animTime;
    e.attackCooldown = Math.max(e.attackCooldown, 0.25);
    e.skillCooldown = Math.max(e.skillCooldown, 0.25);
    e.sprite.position.set(e.x, e.y);
    if (e.hitFlash <= 0) e.sprite.tint = FROZEN_TINT;
  }
}

/**
 * Shatter on a monster an Ice Arrow just killed: it bursts now, once. Its hold, if an arrow froze it before, goes with
 * it, or holdFrozen would burst it again next frame.
 */
function shatterKilled(world: World, e: Enemy, damage: number) {
  const f = field(world);
  const held = f.frozen.get(e);
  f.frozen.delete(e);
  shatter(world, e, Math.max(damage, held?.shards ?? 0));
}

/** Ice Arrow's Shatter: shards of ice flying out of a monster that died frozen. */
function shatter(world: World, e: Enemy, damage: number) {
  const { source, element } = world;
  world.source = 'iceArrow';
  world.element = 'cold';
  const turn = simRandom() * 2 * Math.PI;
  for (let i = 0; i < SHATTER_SHARDS; i++) {
    fire(world, 'iceArrow', e.x, e.y, turn + (i / SHATTER_SHARDS) * 2 * Math.PI, 420, { damage, life: 0.35, radius: 5, chill: 1, missile: 'icearrow' });
  }
  world.source = source;
  world.element = element;
}

// ——— The Javelin and Spear tree ———

/**
 * Monsters within her spear's reach her thrust can hurt, nearest first: she thrusts past what shrugs off the casting
 * skill's blow (its element, its gear's added elements, its option's conversion: combat.ts shrugsOff), as a cast aims
 * past what's immune to it (combat.ts nearestEnemies, HOR-1031). Power Strike spent its cast on a lightning-immune
 * champion beside the pack and dealt it nothing (HOR-3916).
 */
function inReach(world: World, reach = REACH) {
  const { player } = world;
  const d2 = (e: Enemy) => (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
  return enemiesWithin(world, player.x, player.y, player.radius + reach)
    .filter((e) => !shrugsOff(world, e))
    .sort((a, b) => d2(a) - d2(b));
}

/**
 * Runs `run` with the casting skill's hit `physical` of her weapon's blow, the rest its lightning (combat.ts splitWhile,
 * HOR-1524): a Power Strike's, Charged Strike's or Lightning Strike's thrust, not its bolts, chain or arc.
 */
const asThrust = <T>(world: World, physical: number, run: () => T) => splitWhile(world, world.source ?? '', { physical }, run);

/** The monsters in reach such a thrust can hurt (inReach): a lightning immune takes its weapon blow. */
const thrustReach = (world: World, physical: number) => asThrust(world, physical, () => inReach(world));

/** Act boss, super unique, champion, then the rest. */
const toughness = (e: Enemy) => (e.rank === 'actBoss' ? 3 : e.rank === 'boss' ? 2 : e.rank === 'champion' ? 1 : 0);

/** The toughest of `list`, nearest first among equals (lists come nearest first). */
function toughest(list: Enemy[]) {
  return list.reduce<Enemy | null>((best, e) => (!best || toughness(e) > toughness(best) ? e : best), null);
}

/** Seconds her thrust animation takes. */
const thrustTime = (world: World) => CAST_TIME * castShare(world.player);

/**
 * A spear thrust landing on `e` after `delay`: she turns to it, strikes (Critical Strike can double it) and D2's blood
 * spurts from it; `then` runs on what it hit (Power Strike's charge, Lightning Strike's chain). `physical`: the share of
 * a lightning thrust that is her weapon's blow (asThrust, HOR-1524).
 */
function thrust(world: World, e: Enemy, damage: number, delay: number, then?: (world: World, e: Enemy) => void, physical?: number) {
  field(world);
  schedule(world, delay, () => thrustNow(world, e, damage, then, physical));
}

/** The thrust landing: her spear at the monster, unless it has fallen meanwhile. */
function thrustNow(world: World, e: Enemy, damage: number, then?: (world: World, e: Enemy) => void, physical?: number) {
  if (e.dead) return;
  const { player } = world;
  const d = SimMath.hypot(e.x - player.x, e.y - player.y) || 1;
  player.facingX = (e.x - player.x) / d;
  player.facingY = (e.y - player.y) / d;
  // Her spear's blow, of whatever element her skill adds (strikes.ts strike's `blow`, HOR-4074); a lightning thrust's
  // weapon part physical (HOR-1524), what follows it (`then`) its lightning alone.
  const blow = () => strike(world, e, damage, 0, false, true);
  if (physical === undefined) blow();
  else asThrust(world, physical, blow);
  // Its blood is the monster's own, as any hit's (cosmetics.ts bleed, HOR-4952); with no art, a streak of the thrust.
  if (!world.art.missiles.blood1) {
    const { x, y } = player;
    flash(world, 0.12, 0, 0, (g) => g.moveTo(x, y).lineTo(e.x, e.y).stroke({ width: 2, color: 0xe8e0c8 }));
  }
  then?.(world, e);
}

/** Power Strike's lightning crackling over what it hit: D2's lightning overlay, or a bolt from her spear without it. */
function charge(world: World, e: Enemy) {
  if (spawnMissile(world, 'lightning', e.x, e.y, { follow: e })) return;
  const { x, y } = world.player;
  flash(world, 0.15, 0, 0, (g) => drawBolt(g, x, y, e.x, e.y));
}

/** Charged Strike's bolts wander like D2's: every 0.08s each veers a little. */
function jitter(_world: World, p: Projectile) {
  if (p.timer > 0) return;
  p.timer = 0.08;
  rotateVelocity(p, (simRandom() - 0.5) * 1.0);
}

/**
 * Lightning Strike: lightning jumps from the monster her thrust hit to the nearest other, and on, the ones it hasn't
 * struck first, then back and forth between those it has, as D2's does (kit.ts chainNext).
 */
function chain(world: World, from: Enemy, damage: number, pulse = false) {
  const hit = new Set<Enemy>([from]);
  let at = { x: from.x, y: from.y };
  let on = from;
  play('lightningStrike.travel');
  for (let jump = 0; jump < STRIKE_CHAIN; jump++) {
    const next = chainNext(world, at, STRIKE_CHAIN_REACH, hit, on);
    // Grounding (HOR-2581): with nothing to jump to, it pulses into the monster struck.
    if (!next && jump === 0 && pulse) {
      for (let i = 1; i <= GROUNDING_PULSES; i++) {
        schedule(world, 0.15 * i, () => {
          if (from.dead) return;
          charge(world, from);
          strike(world, from, damage * GROUNDING_SHARE);
        });
      }
    }
    if (!next) break;
    hit.add(next);
    const { x, y } = at;
    // Lightning Strike's own bolt, else Chain Lightning's (loaded for every class), else a drawn one.
    const drawn = spawnLightning(world, x, y, next.x, next.y, jump * 0.03, 'lightningstrike') || spawnLightning(world, x, y, next.x, next.y, jump * 0.03);
    if (drawn) spawnMissile(world, 'lightning', next.x, next.y, { follow: next });
    else flash(world, 0.18, 0, 0, (g) => drawBolt(g, x, y, next.x, next.y));
    strike(world, next, damage);
    at = { x: next.x, y: next.y };
    on = next;
  }
}

/** Poison Javelin: a cloud of poison every CLOUD_EVERY seconds of its flight. */
function trail(world: World, javelin: Projectile) {
  if (javelin.timer > 0) return;
  javelin.timer = CLOUD_EVERY;
  poisonCloud(world, javelin.x, javelin.y, CLOUD_RADIUS, javelin.childDamage, CLOUD_TIME);
}

/** A cloud of D2's poisonjavcloud on the ground for `time` seconds; a green haze without the art. */
function poisonCloud(world: World, x: number, y: number, radius: number, dps: number, time: number) {
  // Blight and Pyre (HOR-2581): burning ground in its place.
  const mod = option(world, world.source ?? '');
  if ((world.source === 'poisonJavelin' && mod === 'blight') || (world.source === 'plagueJavelin' && mod === 'pyre')) {
    dealAs(world, 'fire', () => spawnZone(world, x, y, radius, dps * ZONE_TICK * (mod === 'blight' ? BLIGHT : PYRE_BURN), time, 'immolationfire'));
    return;
  }
  const f = field(world);
  if (f.clouds.length >= MAX_CLOUDS) return;
  f.clouds.push({ x, y, radius, dps, until: world.time + time, tick: 0, source: world.source });
  if (!spawnMissile(world, 'poisonjavcloud', x, y, { duration: time })) {
    flash(world, time, x, y, (g) => g.circle(0, 0, radius).fill({ color: POISON_TINT, alpha: 0.25 }), GROUND_Z + 1);
  }
}

function poisonClouds(world: World, f: Field, dt: number) {
  if (f.clouds.length === 0) return;
  for (const c of f.clouds) {
    c.tick -= dt;
    if (c.tick > 0) continue;
    c.tick = CLOUD_TICK;
    const source = world.source;
    world.source = c.source;
    for (const e of enemiesWithin(world, c.x, c.y, c.radius)) poison(world, e, c.dps, POISON_TIME);
    world.source = source;
  }
  f.clouds = f.clouds.filter((c) => c.until > world.time);
}

/**
 * Plague Javelin's burst: poison clouds drift out from (x, y), poisoning each monster as they reach it, and a smaller
 * cloud hangs where it burst. The javelin's own explosion (its ExplosionMissile) plays on the hit already.
 */
function plague(world: World, x: number, y: number, dps: number) {
  // Concentrated (HOR-2581): a tighter burst; Lingering: a wide cloud stays; Pyre: it burns.
  const mod = option(world, 'plagueJavelin');
  const reach = mod === 'concentrated' ? CONCENTRATED_RADIUS : PLAGUE_RADIUS;
  if (mod === 'pyre') {
    poisonCloud(world, x, y, reach, dps, POISON_TIME);
    return;
  }
  const spread = reach / PLAGUE_SPEED;
  if (world.art.missiles.poisonjavcloud) {
    for (let i = 0; i < PLAGUE_CLOUDS; i++) {
      const angle = (i / PLAGUE_CLOUDS) * Math.PI * 2;
      spawnMissile(world, 'poisonjavcloud', x, y, { vx: SimMath.cos(angle) * PLAGUE_SPEED, vy: SimMath.sin(angle) * PLAGUE_SPEED, duration: spread * 1.2 });
    }
  } else {
    flash(world, spread + 0.4, x, y, (g) => g.circle(0, 0, reach).fill({ color: POISON_TINT, alpha: 0.22 }), GROUND_Z + 1);
  }
  for (const e of enemiesWithin(world, x, y, reach)) {
    schedule(world, SimMath.hypot(e.x - x, e.y - y) / PLAGUE_SPEED, () => poison(world, e, dps, POISON_TIME));
  }
  if (mod === 'lingering') poisonCloud(world, x, y, reach, dps * LINGERING, LINGERING_TIME);
  else poisonCloud(world, x, y, reach / 2, dps / 2, 2);
}

// ——— Inner Sight and Slow Missiles ———

/** Inner Sight: the monsters near her take more damage, refreshed a few times a second while they stay near. */
function innerSight(world: World, f: Field, dt: number) {
  const level = her(world.player).sight;
  if (level === 0) return;
  f.sightIn -= dt;
  if (f.sightIn > 0) return;
  f.sightIn = 0.25;
  innerSightAround(world, world.player.x, world.player.y, level, 0.5);
}

/**
 * Inner Sight at `level` on the monsters round (x, y) for `seconds`: her field's, refreshed while she has it, and a Rogue
 * Scout's cast (merc.ts, HOR-1680), which shows `overlay` over each (HOR-8980). D2's lowers defense, not resistances: it
 * breaks no immunity (combat.ts resistance, HOR-449), so it holds the immune ones too, which take more of what they
 * don't resist.
 */
export function innerSightAround(world: World, x: number, y: number, level: number, seconds: number, overlay?: string) {
  for (const e of enemiesWithin(world, x, y, INNER_SIGHT_RADIUS)) curse(world, e, INNER_SIGHT * level, seconds, overlay, 'innerSight');
}

const slowed = new WeakSet<HostileMissile>();

/**
 * Slow Missiles: each monster missile slows down once, keeping its range. Bolts drawn whole as they're fired are left
 * alone. A monster her gear's Slow Missiles cursed as it came off (Enemy.missilesSlowed, HOR-8237) fires them slowed as
 * they were while she wore it, to the curse's end.
 */
function slowMissiles(world: World) {
  const { slow: level, slowOwn: own } = her(world.player);
  // Her own at her level; an item's (its level above hers) D2's at any (HOR-5261): the slower holds.
  const mine = Math.max(Math.min(MOST_SLOW, SLOW_MISSILES * own), level > own ? GEAR_SLOW : 0);
  for (const m of world.hostiles) {
    if (m.dead || slowed.has(m) || !m.sprite.visible) continue;
    const cursed = m.shooter?.missilesSlowed;
    const share = cursed && world.time < cursed.until && cursed.level > own ? Math.max(mine, GEAR_SLOW) : mine;
    if (share === 0) continue;
    const pace = 1 - share;
    slowed.add(m);
    m.vx *= pace;
    m.vy *= pace;
    m.life /= pace;
  }
}

// ——— Dodge, Avoid and Evade ———

/** Each monster missile's one roll to slip it: true if she did. */
const rolls = new WeakMap<HostileMissile, boolean>();

/**
 * Her chance to slip a hit, by D2's rules (HOR-419): walking or running Evade's, a blow or a missile alike; attacking
 * or standing, Dodge's against a blow and Avoid's against a missile. D2 rolls the one that applies, never the three
 * together (they used to add up here, to 75% of every missile while she kited with five levels of each). However many
 * levels gear's +skills add, each stops at its curve's top (dmShare): Dodge's and Evade's 65%, Avoid's 75%; in a Terror
 * tier 82.5% and 87.5% (terrorCaps.ts, HOR-5902).
 */
function evasion(world: World, missile: boolean) {
  const h = her(world.player);
  // A Terror tier's tops (HOR-5902): the same curves, reaching 82.5% and 87.5%.
  const chances = terrorCaps(world) ? h.terror : h;
  return evader(world, missile) === 'evade' ? chances.evade : missile ? chances.avoid : chances.dodge;
}

/**
 * Which of her passives rolls for a hit (HOR-1268): Evade while she walks or runs, else Avoid against a missile and
 * Dodge against a blow. D2's skill text says Dodge and Avoid work "when attacking or standing still" and Evade "when
 * walking or running", and its code (D2MOO SUNITDMG_ApplyDodge) rolls Evade only in the walk and run modes: an attack
 * or a cast is a mode of its own. D2 plants her to attack; here she attacks on the run, so it's her attack or cast
 * animation playing over the run (Player.action's `cast`, Game.ts animateCast) that counts as attacking, as the mode
 * she shows: Dodge and Avoid then, Evade between attacks. Her flinch, block and sidestep don't.
 */
export function evader(world: World, missile: boolean): 'dodge' | 'avoid' | 'evade' {
  const walking = fields.get(world)?.moving && !world.player.action?.cast;
  return walking ? 'evade' : missile ? 'avoid' : 'dodge';
}

/**
 * Avoid (and Dodge, and Evade on the run): each monster missile about to reach her gets its one roll here, a frame
 * ahead, so one she slips flies on past her rather than bursting on her.
 */
function slipMissiles(world: World, dt: number) {
  const chance = evasion(world, true);
  if (chance <= 0) return;
  const { player } = world;
  // How far she and a missile can get by the next frame.
  const ahead = Math.max(dt, 1 / 60) * 1.5;
  const reach = player.radius + player.speed * ahead;
  for (const m of world.hostiles) {
    if (m.dead || rolls.has(m)) continue;
    const speed = SimMath.hypot(m.vx, m.vy) || 1;
    const dx = player.x - m.x;
    const dy = player.y - m.y;
    const r = m.radius + reach;
    // Near enough, not flying past her, and not already behind her.
    if (SimMath.hypot(dx, dy) > r + speed * ahead) continue;
    if (Math.abs(dx * m.vy - dy * m.vx) / speed > r || (dx * m.vx + dy * m.vy) / speed < -r) continue;
    const slipped = simRandom() < chance;
    rolls.set(m, slipped);
    if (slipped) slip(world, m);
  }
}

/** A missile she slipped: out of the fight, its art flying on past her a moment. */
function slip(world: World, m: HostileMissile) {
  const shown = m.sprite.visible && m.anim;
  m.dead = true;
  m.sprite.destroy();
  if (shown) spawnMissile(world, m.name, m.x, m.y, { vx: m.vx, vy: m.vy, direction: missileDirection(m.vx, m.vy, shown.directions), duration: Math.min(m.life, 0.6) });
  sidestep(world, true);
}

/**
 * Hooks slipHit in front of the hits she takes, once, behind whatever was hooked before it (HOR-6514): Dodge, Avoid and
 * Evade took the hook's place, so gear's Spirit of Barbs or an armor hooked before the passive was lost.
 */
const slipping = new WeakSet<Player>();
function hookSlip(p: Player) {
  if (slipping.has(p)) return;
  slipping.add(p);
  const before = p.avoidHit;
  p.avoidHit = (world, damage, melee) => !!before?.(world, damage, melee) || slipHit(world);
}

/**
 * Player.avoidHit: the hit misses on her chance, and she sidesteps. A missile that reached her without its roll (fired
 * from right beside her) rolls here, once for all the damage it does.
 */
function slipHit(world: World) {
  const { player } = world;
  const missile = world.hostiles.find((m) => !m.dead && (m.x - player.x) ** 2 + (m.y - player.y) ** 2 <= (m.radius + player.radius) ** 2);
  const rolled = missile && rolls.get(missile);
  if (rolled !== undefined) return rolled;
  const slipped = simRandom() < evasion(world, !!missile);
  if (missile) rolls.set(missile, slipped);
  if (slipped) sidestep(world, !!missile);
  return slipped;
}

/** The sounds Avoid and Evade play, which borrow Dodge's where D2 names none of their own. */
const sidestepSounds = new Map<string, string>();

/** Her sidestep (S1), with the sound of the passive that slipped the hit. */
function sidestep(world: World, missile: boolean) {
  const { player } = world;
  const passive = evader(world, missile);
  let sound = sidestepSounds.get(passive);
  if (!sound) {
    sound = soundKeys(`${passive}.cast`).length ? `${passive}.cast` : 'dodge.cast';
    sidestepSounds.set(passive, sound);
  }
  play(sound);
  if (player.action?.mode !== 'S1') player.action = { mode: 'S1', time: 0, duration: 0.3 };
}

// ——— The Valkyrie and the Decoy ———

interface Looks {
  valkyrie: AllyLook | null;
  /** D2's Valkyrie raising her spear (its DT sheet); played backwards, she lowers it as she arrives. */
  arrival: Anim | null;
  /** The Amazon herself standing with her bow, for the Decoy. */
  decoy: Anim | null;
}
let looks: Looks | null = null;
let loading: Promise<void> | null = null;

function loadLooks() {
  loading ??= classManifest().then(async (manifest) => {
    const sheet = (unit: string, key: string) => {
      const info = manifest?.[unit]?.[key];
      return info ? loadAnim(info).catch(() => null) : Promise.resolve(null);
    };
    const [idle, run, attack, arrival, decoy] = await Promise.all([
      sheet('amazon', '1HT-NU'),
      sheet('amazon', '1HT-RN'),
      sheet('amazon', '1HT-A1'),
      sheet('valkyrie', 'DT'),
      sheet('amazon', 'BOW-NU'),
    ]);
    looks = {
      // Her run is the Amazon's, so it keeps the Amazon's stride.
      valkyrie: idle && run && attack ? { idle, run, attack, stride: RUN_STRIDE.amazon, scale: 1.12, filters: [gilded()] } : null,
      arrival,
      decoy,
    };
  });
  return loading;
}

/** Her sheets the Valkyrie and the Decoy are drawn with (loadLooks), by classes.json key: each a lockstep look's key too. */
const LOOK_SHEETS = { idle: '1HT-NU', run: '1HT-RN', attack: '1HT-A1', decoy: 'BOW-NU' };
const SALUTE_SHEETS = { arrival: 'DT' };
/** The gold a lockstep Valkyrie is drawn in, made once. */
let timedGold: ColorMatrixFilter[] | null = null;

/**
 * The Valkyrie's and the Decoy's looks as what plays reads them (HOR-7457): in a lockstep run (an online one and its
 * replay) by classes.json's numbers from the first cast, drawn with her art once it's in (classes/art.ts classLook), as
 * the Assassin's shadows are; outside lockstep her art itself, null till it's in. Waiting on the art, the Valkyrie came
 * at the first cast on a page that had it already (a second run, or after the Training Ground) and later on her
 * replay's fresh page, and the run parted from its replay at once.
 */
function looksNow(): Looks | null {
  if (!lockstepTimed()) return looks;
  const own = classLook(LOOK_SHEETS, 'amazon', LOOK_SHEETS, () => looks && { ...(looks.valkyrie && { idle: looks.valkyrie.idle, run: looks.valkyrie.run, attack: looks.valkyrie.attack }), ...(looks.decoy && { decoy: looks.decoy }) });
  if (!own) return null;
  const salute = classLook(SALUTE_SHEETS, 'valkyrie', SALUTE_SHEETS, () => (looks?.arrival ? { arrival: looks.arrival } : null));
  return {
    valkyrie: own.idle && own.run && own.attack ? { idle: own.idle, run: own.run, attack: own.attack, stride: RUN_STRIDE.amazon, scale: 1.12, filters: (timedGold ??= [gilded()]) } : null,
    arrival: salute?.arrival ?? null,
    decoy: own.decoy ?? null,
  };
}

const VALKYRIE_GOLD = 0xffe6a8;

/** The Amazon's leathers redone as the Valkyrie's gold plate: her brightness mapped from dark bronze to pale gold. */
function gilded() {
  const dark = [0.16, 0.1, 0.03];
  const light = [1, 0.9, 0.62];
  // Lifts D2's dark sprites so the gold reads; a little of the original colour stays.
  const gain = 1.6;
  const keep = 0.15;
  const row = (c: number): [number, number, number, number, number] => {
    const span = (light[c] - dark[c]) * gain * (1 - keep);
    const own = (i: number) => (i === c ? keep : 0);
    return [0.3 * span + own(0), 0.59 * span + own(1), 0.11 * span + own(2), 0, dark[c] * (1 - keep)];
  };
  const filter = new ColorMatrixFilter();
  filter.matrix = [...row(0), ...row(1), ...row(2), 0, 0, 0, 1, 0];
  return filter;
}

/** How long each of the Valkyrie's Lure's renewals holds: her recharge. */
const VALKYRIE_LURE = 2;

function summonValkyrie(world: World, f: Field, art: Looks) {
  const { player } = world;
  // Each on a spot of her own round the hero, as a D2 pet stands round its owner (companions.ts allySpot, HOR-1310):
  // 40 behind her, she stayed on her back.
  const spot = allySpot();
  const x = player.x + spot.x;
  const y = player.y + spot.y;
  // Without her art (nothing extracted) she's the placeholder hero shape.
  const dot: Anim = { frames: [[world.art.player]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 0.5 };
  const look = art.valkyrie ?? { idle: dot, run: dot, attack: dot, tint: VALKYRIE_GOLD };
  const valkyrie = spawnAlly(world, x, y, {
    look,
    speed: 190,
    reach: 26,
    attackTime: () => valkyrieAttack(f.valkyrieLevel) * castShare(world.player),
    // Her own unit's thrust (HOR-1035): her crit, none of the hero's on-hit gear. It's the Valkyrie's, so her skill's
    // modifier reaches it (HOR-2581).
    hit: (w, target) => {
      const was = w.source;
      w.source = 'valkyrie';
      summonStrike(w, target, valkyrieHit({ player: w.player, synergy: f.valkyrieScale }, f.valkyrieLevel));
      w.source = was;
    },
    life: valkyrieLife(d2Level(f.valkyrieLevel, 8), decoyPoints(player)) * summonClimb(world),
    sound: 'valkyrie',
  });
  f.valkyries.push(valkyrie);
  if (art.arrival) arrive(world, valkyrie, art.arrival);
}

/** The Valkyrie's resistances on the Amazon at its level `l` (valkyrieResist), Decoy's hard points in. */
function lendResist(world: World, l: number) {
  const p = world.player;
  const h = her(p);
  const resist = valkyrieResist(d2Level(l, 8), decoyPoints(p));
  if (resist === h.lent) return;
  addResist(p, VALKYRIE_RESISTS, resist - h.lent);
  h.lent = resist;
}

/** Decoy's hard points at their D2 level (gear's +skills left out), for the Valkyrie's synergies. */
function decoyPoints(p: Player) {
  const bonus = p.allSkills + p.treeSkills[1] + (p.skillLevels?.dopplezon ?? 0);
  return d2Level(Math.max(0, (p.passiveLevels?.dopplezon ?? 0) - bonus), 5);
}

/** Hides the Valkyrie while D2's salute plays backwards where she stands, then lets her fight. */
function arrive(world: World, ally: Ally, anim: Anim) {
  const { sprite } = ally;
  const duration = anim.framesPerDirection / 25;
  const shown = new Sprite(anim.frames[0][0]);
  shown.anchor.set(anim.anchorX, anim.anchorY);
  shown.position.set(ally.x, ally.y);
  shown.zIndex = ally.y;
  world.layer.addChild(shown);
  sprite.visible = false;
  ally.hold = duration;
  const direction = facing(anim, world.player.x - ally.x, world.player.y - ally.y);
  let age = 0;
  everyFrame(world, (dt) => {
    age += dt;
    if (shown.destroyed) return false;
    if (age >= duration) {
      shown.destroy();
      sprite.visible = true;
      return false;
    }
    shown.texture = animFrame(anim, direction, duration - age, 25, false);
    shown.alpha = Math.min(1, age / 0.3) * summonOpacity();
    return true;
  });
}

/** Decoy: on its clock, a double appears near her, toward the nearest monsters, and holds the ones around it. */
function tickDecoy(world: World, f: Field, dt: number) {
  const level = her(world.player).decoy;
  // A copy of her as she's drawn (HOR-6149): her idle in the layers she wears, as D2's Dopplezon is; the plain class
  // sheet only where she has none (a class not extracted in layers). Asked each frame (companions.ts spawnLure), so a
  // weapon swap while it stands dresses it too. Waits for a look the first time, while it loads; a lockstep run's comes
  // at once (looksNow), and only that decides it there, so a replay's Decoy comes when the run's did.
  const worn = () => world.player.sprite?.worn?.anims.NU ?? null;
  const art = looksNow();
  if (level === 0 || (!art && (lockstepTimed() || !worn()))) return;
  f.decoyIn -= dt;
  if (f.decoyIn > 0) return;
  f.decoyIn = decoyInterval(level);
  const aim = aimAngle(world);
  const x = world.player.x + SimMath.cos(aim) * DECOY_OFFSET;
  const y = world.player.y + SimMath.sin(aim) * DECOY_OFFSET;
  const look = art?.decoy ?? null;
  spawnLure(world, x, y, { look, worn, duration: decoyDuration(level), radius: DECOY_RADIUS, alpha: 0.75, life: decoyLife(world.player.maxLife, d2Level(level, 5)) });
  play('dopplezon.cast');
  if (!look && !worn()) flash(world, decoyDuration(level), x, y, (g) => g.circle(0, 0, 12).fill({ color: 0xd8c8f0, alpha: 0.6 }));
}
