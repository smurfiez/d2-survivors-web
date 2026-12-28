// The Assassin: traps that fire on their own, martial arts that charge up and release, and shadow disciplines. Shaped
// like classes/barbarian.ts (docs/reference/adding-a-class.md).
//
// What's her own:
//  - Traps (her Traps tree) are D2's sentries: she throws one (her S2) into the thickest pack and it stands there, a
//    turret with its own D2 art (classes.json units chargeBoltSentry, wakeOfDestruction, bladeCreeper: the sentries'
//    DCC monsters), rising (S1), idling (NU), firing (S2) a set number of shots, then dying (DT). Five stand at once, as
//    in D2; a sixth of a deeper evolution takes the shallowest one's place, and one no deeper waits (trapRoom).
//    Charged Bolt Sentry fires D2's sentry charged bolts, Lightning Sentry and Death Sentry its lightning through a
//    line of monsters, Death Sentry also blows up the corpses around it, Wake of Fire sends out a wave of fire and Wake
//    of Inferno its flamethrower. Blade Sentinel's spinning blade shuttles between her and the pack. Fire Blast and Shock Web are thrown: the bomb bursts, the caltrops become a web of sparks.
//  - Martial arts: the charge-ups (Tiger Strike, Cobra Strike, Fists of Fire, Claws of Thunder, Blades of Ice, Phoenix
//    Strike) are claw blows at whatever is in reach (A1, A2 in turn), each one adding a charge, shown with D2's
//    progressive overlays orbiting her (one, two, three). Simplified for auto-cast: with three charges up, her next
//    blow of that skill releases them (fire burst, thunder nova, ice shatter, Cobra Strike's life steal...). The
//    finishers (Dragon Talon's kicks, Dragon Claw, Dragon Tail, Dragon Flight) release whatever charges she holds,
//    every skill's, onto what they hit, as in D2. Dragon Flight first takes her to the toughest monster nearby, as
//    D2's teleports her: one ahead of her while she runs, never back into the horde (HOR-136).
//  - Dual wielding (HOR-374): as in D2 she can wear a second claw in her shield's place, beside a claw, and each claw's
//    blows strike with its own damage (combat.ts leftHand) and its other damage-related stats, its crits, leech,
//    elements, poison and procs (strikes.ts asLeftHand, HOR-4644). Fists of Fire, Claws of Thunder and Blades of Ice alternate
//    claws (skills.txt weapsel 3: A1 the right, A2 the left) and Dragon Claw's second blow (S4) is the left claw's; the
//    rest are the right claw's. D2's Dragon Claw needs two claws (itypeb1); here it works with one, both blows the
//    right claw's, as the Barbarian's two-weapon skills do (classes/barbarian.ts).
//  - Shadow disciplines: Psychic Hammer and Mind Blast are mind attacks (Mind Blast stuns; D2's chance to convert
//    monsters is left out), Cloak of Shadows blinds the monsters around her (D2's cloaked overlay over them: they lose
//    her, wander and take more damage, D2's lowered defence), and the Shadow Warrior and Shadow Master are minions
//    (minions.ts) wearing her own D2 art, darkened, the way the Amazon's Decoy wears hers. Burst of Speed, Fade, Venom,
//    Claw Mastery and Weapon Block are passives; Burst of Speed and Fade ride on her as their D2 state overlays.
//  - Evolutions follow D2's prerequisites: Fire Blast → Wake of Fire → Wake of Inferno, Charged Bolt Sentry → Lightning
//    Sentry → Death Sentry, Blade Sentinel → Blade Fury → Blade Shield, Fists of Fire → Claws of Thunder → Blades of
//    Ice, Tiger Strike → Phoenix Strike (D2 has Cobra Strike between; ours is a base skill of its own, with no
//    evolution), Dragon Talon → Dragon Claw → Dragon Tail → Dragon Flight, Psychic Hammer → Mind Blast (Cloak of
//    Shadows between) and Shadow Warrior → Shadow Master. Every skill is one of D2's; which passive unlocks each
//    evolution is ours, with a D2 reason (HOR-153): the sentries come with Faster Cast Rate (D2 lays traps at her cast
//    rate) and Wake of Inferno with Fade (the trapper's discipline), the claw charge-ups with Claw Mastery and Weapon
//    Block (D2's claw-only passives). skills.txt names some skills by older names: Fire Trauma is Fire Blast, Shock
//    Field Shock Web, Quickness Burst of Speed, Wake of Fire Sentry and Inferno Sentry the two Wakes, Royal Strike
//    Phoenix Strike.
//  - Synergies are D2 1.14's own (HOR-133, as the Sorceress's in HOR-121): skills.txt EDmgSymPerCalc (its par8, par7
//    for Wake of Inferno's Fire Blast and Death Sentry), plus what skilldesc lists outside it, Phoenix Strike's from
//    the three charge-ups and Dragon Claw's from Claw Mastery; every source in her kit. Those that aren't damage stay
//    out: Fire Blast's extra Shock Web caltrops and Death Sentry shots, Shock Web's and Lightning Sentry's extra
//    Charged Bolt Sentry bolts and shots, and Wake of Fire's reach for Wake of Inferno.
//  - Numbers are tuned for a survivors pace, not taken from skills.txt, but for how Fire Blast stands to the
//    Sorceress's Fire Bolt, Wake of Fire to Fire Blast, the martial arts' elements to Fire Blast and their blows to
//    her claw's: D2's, at each level (HOR-204, "D2's Fire Blast and Wake of Fire" and "D2's martial arts" below), and
//    so is how the sentries' shots stand to Fire Blast, with D2's shots a trap and rate (HOR-209, "D2's sentries").
import { sumState } from '../checksum.ts';
import { mill, newMill, type Mill } from '../mill.ts';
import { SimMath } from '../simMath.ts';
import { cosmeticRandom } from '../cosmeticRandom.ts';
import { simRandom } from '../simRandom.ts';
import { castShare } from '../fcr.ts';
import { Container, Sprite } from 'pixi.js';
import { play } from '../audio.ts';
import { curse, freeze, headingBack, poison, updateAfflictions } from '../afflictions.ts';
import { lastWaveElite } from '../field.ts';
import { attackPower, coldLengthOn, damageArea, damageEnemy, dealAs, enemiesWithin, gearPart, isImmune, leftHand, nearestEnemies, partSynergy, physicalPool, power, shove, shrugsOff, spellPower, weaponBlockChance, type Caster } from '../combat.ts';
import { GROUND_Z } from '../config.ts';
import { drawBolt, effectAlpha, flash, fresh, rotateVelocity, schedule, shoot, spawnLightning, spawnMissile, spawnRing, spawnZone, spendRemains, ZONE_TICK } from '../effects.ts';
import { addVelocity } from '../frw.ts';
import { chillLength, freezeLength } from '../difficulty.ts';
import { d2SkillLevel, lnShare, weaponBonus, weaponHit } from '../weaponRecipe.ts';
import { castingFromCharge, castingFromGear, d2Level, gearD2Level, isGearCast, VENOM_SECONDS, venomDose } from '../gearHooks.ts';
import { LIFE_PER_HP } from '../bestiary.ts';
import { itemLevelAt } from '../items.ts';
import { monLvl } from '../monlvl.ts';
import { RUN_STRIDE } from '../heroView.ts';
import { minionsOf, refreshMinion, retireStale, spawnMinion, updateMinions, type Minion, type MinionDef } from '../minions.ts';
import { castOption, MOD_SOURCES } from '../skillMods.ts';
import { missileFrame, type MissileAnim } from '../missiles.ts';
import { animFrame, d2Direction, loadAnim, type Anim, type AnimSet } from '../sprites.ts';
import { asLeftHand, fire, strike, strikeStats } from '../strikes.ts';
import type { Corpse, Element, Enemy, EnemyRank, Player, Projectile, World, Zone } from '../types.ts';
import { classLook, classManifest, summonLook } from './art.ts';
import { lockstepTimed } from '../timings.ts';
import { casterPace, d2Average } from './d2Damage.ts';
import { addResist, AROUND, decay, defineClass, diminishing, dmShare, evolvedScale, heading, inPath, linear, PACK_CANDIDATES, PACK_RADIUS, plural, reachAhead, relocate, TARGET_RANGE, thickest, toughestOf, volley } from './kit.ts';
import { lureAt, lureReach, lureTime } from './lure.ts';
import { ceBase, ceRadius, ceShare } from './necromancer.ts';
import { CHARGED_BOLT_LIFE, CHARGED_BOLT_SPEED, fireBoltDamage, FREEZE } from './sorceress.ts';
import { RidingOverlay } from './upkeep.ts';
import { keepPlainOffHero } from '../offHero.ts';
import { summonOpacity } from '../unitFade.ts';

const CAST_TIME = 0.36;
// How far her claws and kicks reach past her own body and the monster's.
const REACH = 46;
// D2 plays units at 25 frames a second.
const D2_FPS = 25;

// Traps: how many stand at once (skills.txt petmax), how far from her she throws them, and how far they shoot.
const MAX_TRAPS = 5;
const THROW_RANGE = 300;
const TRAP_RANGE = 340;
// A trap left this far behind as she runs on falls apart, freeing its place.
const TRAP_LEASH = 900;
const TRAP_TIME = 25;

// Most stun and blindness overlays on monsters at once, so a packed screen doesn't drown in them.
const MAX_MARKS = 40;
// How long blindness and stuns hold, by rank: bosses shake them off sooner, act bosses aren't blinded.
const BLIND: Record<EnemyRank, number> = { normal: 1, champion: 0.7, boss: 0.4, actBoss: 0, breakable: 0 };
const STUN: Record<EnemyRank, number> = { normal: 1, champion: 0.7, boss: 0.4, actBoss: 0.2, breakable: 0 };
// Cloak of Shadows waits until this many monsters are this close.
const CLOAK_CROWD = 6;
const CLOAK_CROWD_RADIUS = 120;

// Corpses Death Sentry can blow up: monsters slain in the last few seconds.
const CORPSE_LIFE = 3;

// Dragon Flight: how far off she looks for the toughest monster to fly to (within the screen's nearest edge).
const FLIGHT_RANGE = 280;

// ——— Numbers by level ———

// ——— D2's Fire Blast and Wake of Fire (HOR-204) ———
// D2 1.14's Fire Blast (skills.txt Fire Trauma) throws one bomb ('bomb in air') at her attack rate (UseAttackRate, her
// S2 throw), bursting where it lands ('bomb on ground', server hit function 3) over everything within 5 subtiles
// (Param1 by aurarangecalc, no per-level column): 3-4 fire at level 1 (EMin 6, EMax 8, HitShift 7), rising 1.5-2.5 a
// level to 8, 4-5.5 to 16, 10-12 to 22. That's about the Sorceress's Fire Bolt a hit at low levels (3-6, rising 1.5,
// 2-3, 4-5) and 1.9 times it at 20 points. Here it threw up to three bombs a cast, each over a radius growing from 52
// to 73, for 15-53 a bomb: three bombs, everything in a widening circle, so it dealt 2-3 times the other classes'
// first skills (HOR-193's report). It now throws one bomb over D2's fixed radius (level 1's 52: Meteor's 6 subtiles are
// 60 here), dealing Fire Bolt's bolt here times D2's Fire Blast against Fire Bolt at the D2 level a level here is worth
// (gearHooks.ts d2Level): 21 to 92. Its rate stays: 1 s to 0.6 s against Fire Bolt's 0.85 to 0.48, as D2's 15-frame
// throw with her katar (animdata AIS2HT1 8 frames at speed 128, Katar WSM -10) stands to the Sorceress's 13-frame cast.
//
// Wake of Fire (skills.txt Wake of Fire Sentry) fires 5 waves (Param1) of 5-10 fire at level 1 (HitShift 8), rising 2
// a level, 63-72 at 20 points: 0.68 times Fire Blast's at 20, which is what a level-1 evolution deals here against a
// maxed Fire Blast. A wave is one wall of fire ('wake of destruction maker' trailing 'wake of destruction') and burns a
// monster once. Here it fired 6, and its 7 flames each burnt what they passed: 2 to 5 of them on a monster near the trap.

/** Her base skills' maxLevel here, which d2Level counts D2's 20 points over. */
const SKILL_LEVELS = 8;
/** Charged Bolt Sentry's recharge, 3.2 s less 7% a level. */
const chargedSentryCooldown = decay(3.2, 0.93);
/**
 * Lightning and Death Sentry's recharge (HOR-7534): Charged Bolt Sentry's at its top, 1.92 s, as an evolution never
 * does less than the base it replaces (HOR-387). They were a flat 3 s, slower than the sentry they evolve from, so a
 * Lightning Sentry of 12 s kept 4 standing where she had places for 6 or 7. D2's sentries have no delay at all.
 */
const EVOLVED_SENTRY_COOLDOWN = chargedSentryCooldown(SKILL_LEVELS);
/**
 * What her trap evolutions deal past D2's ratio to a maxed Fire Blast (HOR-2964): Wake of Fire's waves, Wake of
 * Inferno's flames, Lightning and Death Sentry's shots, and Death Sentry's corpse blasts (past D2's to Corpse Explosion). Priced off a base skill of the Sorceress's (Fire Bolt) at
 * D2's ratios, a trapper's five sentries killed a third of the stage's median build in Hell and Terror's arena, and her
 * bot cleared a Terror tier in 9 minutes where the other classes took 6 and a half.
 */
export const TRAP_PACE = 1.5;
/**
 * What every one of her traps' hits deals past its D2 ratio (HOR-4195), the evolutions' TRAP_PACE on top: Fire Blast,
 * Shock Web and the five sentries alike, so an evolution never deals less than its base (HOR-391). With D2's shots
 * and flames from her other traps' hard points in (below), the Trapsin's kills still sat under half the ladder's
 * three best builds' in Terror once HOR-4161 took the crit doubling off her lightning: ×1.2 brought her to 0.53 of
 * them, and with every class branch merged, the casters' cast rate (HOR-4166) lifting the top, ×1.5 to 0.52.
 */
export const TRAP_BOOST = 1.5;
/** A trap's hit as her hover reads it, its pace in (HOR-4195). */
const trapPaced = (n: number) => Math.round(n * TRAP_BOOST);
/**
 * What her fire traps' hits deal past the rest of her traps' (HOR-9425, the owner's 14 Dec call on players' ask for
 * 20-30%): Fire Blast's bomb, Wake of Fire's waves and Wake of Inferno's flames. Alone, each dealt a third to a half of
 * the martial art beside it in Terror's arena (Fire Blast 0.33× Fists of Fire, Wake of Fire 0.36× Claws of Thunder, Wake
 * of Inferno 0.49× Blades of Ice at T30), while the Trapsin's kills a minute in the depth test's bot runs already stood
 * at 0.88-1.5× the Martial Arts Assassin's: the ask's low end, so the build stays within her other builds' range.
 */
export const FIRE_TRAP_BOOST = 1.2;
/** A fire trap's hit as her hover reads it, both paces in. */
const firePaced = (n: number) => Math.round(n * TRAP_BOOST * FIRE_TRAP_BOOST);
const D2_FIRE_BOLT = d2Average(6, [3, 4, 8, 18, 54], 12, [3, 6, 10, 20, 56], 7);
const D2_FIRE_BLAST = d2Average(6, [3, 8, 20, 38, 58], 8, [5, 11, 24, 44, 66], 7);
const D2_WAKE_OF_FIRE = d2Average(5, [2, 3, 5, 7, 9], 10, [2, 3, 6, 8, 10], 8);
/**
 * Fire Blast's bomb at level `l`: the Sorceress's Fire Bolt here times D2's Fire Blast against its Fire Bolt at that
 * D2 level. Past 8 (+skills from gear) the ratio holds at 8's, and the bomb grows with Fire Bolt.
 */
export const blastDamage = (l: number) => {
  const d2 = d2Level(Math.min(l, SKILL_LEVELS), SKILL_LEVELS);
  return Math.round((fireBoltDamage(l) * D2_FIRE_BLAST(d2)) / D2_FIRE_BOLT(d2));
};
/** D2's 5 subtiles, whatever the level. */
const BLAST_RADIUS = 52;
/** Wake of Fire's wave: a maxed Fire Blast's bomb times D2's Wake of Fire against Fire Blast at 20 points. */
export const WAKE_DAMAGE = Math.round((blastDamage(SKILL_LEVELS) * TRAP_PACE * D2_WAKE_OF_FIRE(20)) / D2_FIRE_BLAST(20));
/** Waves a Wake of Fire sends out: skills.txt Wake of Fire Sentry Param1, shots fired. */
export const WAKE_SHOTS = 5;
const WAKE_FLAMES = 7;
/** A Wake of Fire wave's and a Wake of Inferno flame's speed and seconds aloft. */
const WAKE_SPEED = 210;
const WAKE_LIFE = 1.3;
const INFERNO_SPEED = 320;
const INFERNO_LIFE = 0.75;

// ——— D2's sentries (HOR-209) ———
// Each sentry is a monster (monstats chargeboltsentry, lightningsentry, deathsentry, wakeofdestruction,
// infernosentry), and fires its shot, then waits aidel 15 frames. Its shot plays a sequence: seq_chargesentry 15
// frames (Charged Bolt, Lightning and Death Sentry), seq_infernosentry 14, or the Wake's S2, 2 frames at speed 256
// (animdata E9S2HTH). So D2's Wake of Fire fires every 17 frames (0.68 s), Wake of Inferno every 29 (1.16 s) and the
// others every 30 (1.2 s), at 25 frames a second, the time the Assassin's other delays here are D2's in. Here the
// sentries fired every 0.7-0.9 s and the Wake every second. With five traps standing (petmax), that's what a trapper
// deals a second.
//
// What a shot deals stands to a maxed Fire Blast (20 points) as D2's at 20 points does, as Wake of Fire's wave does
// (HOR-204). Charged Bolt Sentry is a base skill, so its bolt stands to Fire Blast's bomb at each level:
//  - Charged Bolt Sentry: 5 bolts a shot (BoltSentry Param1, nothing a level), 5 shots (Param1), each count more with
//    Shock Web's and Lightning Sentry's hard points (below, HOR-4195), 1-7 lightning a bolt
//    at level 1 (EMin 2, EMax 14, HitShift 7), 0.93 times Fire Blast at 3 points and 0.43 at 20: 20 to 39 here. Here
//    it was 3-5 bolts of 8-29, 5-7 times.
//  - Lightning Sentry: 10 shots (Param1) of 1-314 at 20 points (HitShift 8), through every monster in line: 146 here
//    (was 110).
//  - Death Sentry: 5 shots (Param1, and 1 more a 3 of Fire Blast's points since HOR-4195, below) of
//    1-306 lightning at 20 points: 142 here (was 110, 12 shots). Each shot also blows up a corpse ('mon death
//    sentry', calc4 the same 5 shots) for 40-80% of its life (Param1, Param2) over 10 half-squares and 1 more a level
//    (Param3, Param4). D2's Corpse Explosion takes 70-120% over 8 and 1 a level, so a blast is the Necromancer's maxed
//    Corpse Explosion here times 60/95 (its share of the D2 life and its flat damage) and 29/27 (its radius). Here it
//    took 40 and 30% of the corpse's life with the run's toughening on it (up to 2.8 times its D2 life by an act's
//    end), which Corpse Explosion leaves out (HOR-159).
//  - Wake of Inferno: 10 shots (Param1). Its damage is a frame's (EMin 20, EMax 50 at HitShift 4: 1.25-3.1 at level 1,
//    25.7-29.9 at 20 points), and it lays a flame every 3 frames ('mon inferno sentry' calc3, density 3: its skilldesc
//    shows edns*25/768 a second) for 15 frames (calc2, Param1; and 1 more a point of Wake of Fire, HOR-4195, below).
//    So a shot with no Wake of Fire is 5 flames of 27.8 at 20 points, each
//    burning every monster it passes ('inferno sentry 1' has no CollideKill): 26 a flame here, 130 a shot to a monster
//    in the stream. Here it was 8 flames of 45, each burning what it passed: 360 a shot, 2.8 times D2's.
const D2_CHARGED_BOLT_SENTRY = d2Average(2, [0, 0, 0, 0, 0], 14, [6, 8, 12, 14, 16], 7);
const D2_LIGHTNING_SENTRY = d2Average(1, [0, 0, 0, 0, 0], 20, [10, 16, 24, 34, 44], 8);
const D2_DEATH_SENTRY = d2Average(1, [0, 0, 0, 0, 0], 50, [8, 14, 22, 28, 34], 8);
/** Wake of Inferno's damage a frame, which each flame deals (skills.txt Inferno Sentry, HitShift 4). */
const D2_INFERNO_SENTRY = d2Average(20, [17, 21, 26, 32, 39], 50, [19, 23, 28, 34, 41], 4);
/** D2's time from one shot to the next, in seconds: the shot's sequence and aidel 15, at 25 frames a second. */
export const WAKE_EVERY = (2 + 15) / D2_FPS;
export const INFERNO_EVERY = (14 + 15) / D2_FPS;
export const SENTRY_EVERY = (15 + 15) / D2_FPS;
/** A maxed Fire Blast's bomb, the yardstick of the trap evolutions. */
const MAXED_BLAST = blastDamage(SKILL_LEVELS);
const asMaxedBlast = (d2: number) => Math.round((MAXED_BLAST * TRAP_PACE * d2) / D2_FIRE_BLAST(20));
/** Charged Bolt Sentry's bolt: Fire Blast's bomb times D2's Charged Bolt Sentry against Fire Blast at that D2 level. */
export const boltSentryDamage = (l: number) => {
  const d2 = d2Level(Math.min(l, SKILL_LEVELS), SKILL_LEVELS);
  return Math.round((blastDamage(l) * D2_CHARGED_BOLT_SENTRY(d2)) / D2_FIRE_BLAST(d2));
};
export const BOLT_SENTRY_BOLTS = 5;
export const BOLT_SENTRY_SHOTS = 5;
export const LIGHTNING_SENTRY = asMaxedBlast(D2_LIGHTNING_SENTRY(20));
export const LIGHTNING_SENTRY_SHOTS = 10;
/**
 * Death Sentry's bolt: D2's (1-306 at 20 points), never under Lightning Sentry's it evolves from (1-314, HOR-391). With
 * her weapon in her traps (HOR-7534) the corpse blasts' share of life, which takes none of it, no longer made up the
 * difference, and in a fight it dealt 0.9995 of Lightning Sentry at +6.
 */
export const DEATH_SENTRY = Math.max(asMaxedBlast(D2_DEATH_SENTRY(20)), asMaxedBlast(D2_LIGHTNING_SENTRY(20)));
export const DEATH_SENTRY_SHOTS = 5;
/** Death Sentry's corpse blast: D2's 40-80% of the corpse's life against Corpse Explosion's 70-120%. */
const DEATH_VS_CE = (40 + 80) / (70 + 120);
export const DEATH_CORPSE_SHARE = Math.round(ceShare(SKILL_LEVELS) * DEATH_VS_CE * TRAP_PACE * 100) / 100;
export const DEATH_CORPSE_BASE = Math.round(ceBase(SKILL_LEVELS) * DEATH_VS_CE * TRAP_PACE);
/** D2's 10 half-squares and 1 a level (29 at 20 points) against Corpse Explosion's 8 and 1 (27). */
export const DEATH_CORPSE_RADIUS = Math.round((ceRadius(SKILL_LEVELS) * (10 + 19)) / (8 + 19));
export const INFERNO_FLAME = asMaxedBlast(D2_INFERNO_SENTRY(20));
/** Flames a shot: D2's 15 frames of fire, one flame every 3. */
export const INFERNO_FLAMES = 15 / 3;
export const INFERNO_SHOTS = 10;

// ——— What her other traps' hard points add to a sentry (HOR-4195) ———
// D2 1.14d gives a sentry its owner's hard points in the skills it lists (skills.txt sumskill2-5, each skill('…'.blvl)),
// and its own skill's calcs read them: a sentry fires as many shots as its calc4 says (the AI counts them down,
// AI_Summon_CheckSkillCooldownTimer), and the Wake of Inferno's stream lasts its calc2 frames, each flame flying its
// calc1. So Death Sentry shoots 5 and 1 more a 3 points of Fire Blast ('mon death sentry' calc4), Charged Bolt Sentry
// 5 bursts and 1 more a 4 points of Lightning Sentry (calc4), each of 5 bolts and 1 more a 3 points of Shock Web
// ('BoltSentry' calc1), and Wake of Inferno breathes 15 frames and flies 20, each 1 more a point of Wake of Fire ('mon
// inferno sentry' calc2, calc1). They were the counts at none.

/**
 * D2's hard points of her skill `id` (D2's blvl, skills.ts hardLevel): the level she learned it to as D2's 20, or its
 * whole 20 when it has evolved into a skill she holds.
 */
function hardPoints(world: Pick<World, 'held'>, id: AssassinSkill) {
  const def = assassin.skills[id];
  let level = world.held?.find((s) => s.id === id)?.level ?? 0;
  for (let into = def.evolution?.into as AssassinSkill | undefined, n = 0; into && n < 4; into = assassin.skills[into].evolution?.into as AssassinSkill | undefined, n++) {
    if (world.held?.some((s) => s.id === into)) level = def.maxLevel;
  }
  return d2Level(level, def.maxLevel);
}
type AssassinSkill = keyof typeof assassin.skills;

/** Death Sentry's shots: 5 and 1 more a 3 of Fire Blast's points. */
export const deathSentryShots = (world: Pick<World, 'held'>) => DEATH_SENTRY_SHOTS + Math.floor(hardPoints(world, 'fireTrauma') / 3);
/** Charged Bolt Sentry's bursts: 5 and 1 more a 4 of Lightning Sentry's points. */
export const boltSentryShots = (world: Pick<World, 'held'>) => BOLT_SENTRY_SHOTS + Math.floor(hardPoints(world, 'lightningSentry') / 4);
/** Charged Bolt Sentry's bolts a burst: 5 and 1 more a 3 of Shock Web's points. */
export const boltSentryBolts = (world: Pick<World, 'held'>) => BOLT_SENTRY_BOLTS + Math.floor(hardPoints(world, 'shockField') / 3);
/** Wake of Inferno's frames of fire a shot: 15 and 1 more a point of Wake of Fire, a flame every 3. */
export const infernoFlames = (world: Pick<World, 'held'>) => Math.floor((15 + hardPoints(world, 'wakeOfFireSentry')) / 3);
/** How far a Wake of Inferno flame flies, as its seconds aloft: D2's 20 frames and 1 more a point of Wake of Fire. */
export const infernoLife = (world: Pick<World, 'held'>) => (INFERNO_LIFE * (20 + hardPoints(world, 'wakeOfFireSentry'))) / 20;

const webCount = (l: number) => 2 + Math.floor(l / 3);
const webDamage = linear(5, 2);
const webTime = linear(3, 0.25);
const sentinelDamage = linear(9, 3.5);
const sentinelTime = linear(4, 0.4);
const cobraDrain = linear(20, 7);
/**
 * Cobra Strike: the share of what the blow letting three charges go deals that comes back to her as life. It's past
 * D2's in Hell already: D2's 40% and 5% a level (135% at 20 points) is a leech, cut as Life Stolen is (strikes.ts
 * stolen: a Hell monster's Drain over the difficulty's divisor, and LEECH_SCALE), about 11% of the blow there.
 */
const cobraSteal = linear(0.2, 0.03);
const fistsDamage = linear(9, 3.5);
const fistsCooldown = decay(0.7, 0.94);

// ——— D2's martial arts (HOR-204) ———
// Her claws and kicks are weapon blows (skills.txt SrcDam 128, UseAttackRate), so they take her weapon's Attack
// Damage (combat.ts attackPower) as the Barbarian's swings do. Tiger Strike's blow (her claw's own, no bonus in D2) is
// the yardstick of the blows: D2's finishers deal a percentage more than it, by skills.txt's ln12 (Param1, plus Param2
// a level), at the D2 level a level here is worth (an evolution's level 1 being a maxed base skill's 20 points):
//  - Tiger Strike's charges each add +100%, +20% a level (0.8-1.3 blows a charge here, D2's 1.4-4.8).
//  - Dragon Talon: lvl/6+1 kicks (calc1), each +5%, +7% a level (1-3 kicks of 1.7-1.5 blows here, D2's 1-4 of 1.2-2.4).
//  - Dragon Claw: two blows, each +50%, +5% a level, 2.45 blows at 20 points (here 1.06).
//  - Dragon Tail: a kick (one blow) and fire around it, +50%, +10% a level of the kick: 2.4 blows (here 2 and 1.7).
//  - Dragon Flight: +100%, +25% a level, 6.75 blows (here 7.7), every second (skills.txt delay 25 frames; here 2).
//    Its kick carries Dragon Tail's fire too (HOR-4210), which D2's doesn't: here it replaces Dragon Tail, and its kick
//    alone dealt a thirteenth of Dragon Tail's kick and fire in a pack (DRAGON_FLIGHT_FIRE).
// The charge-ups' elements are skill damage (EMin/EMax, HitShift 8) and stand to Fire Blast as D2's do: Fists of
// Fire's 2.1-2.4 times its fire at the same points (here 0.85-1), Claws of Thunder's lightning 1.85 times a maxed
// Fists of Fire's (here 0.92) and Blades of Ice's cold 1.16 times (here 1.35).
const punchDamage = linear(12, 5);
/** A D2 skill's percentage bonus at D2 level `d2` (skills.txt ln12: Param1, plus Param2 a level past the first). */
const d2Percent = (base: number, perLevel: number, d2: number) => (base + perLevel * (d2 - 1)) / 100;
const martialLevel = (l: number) => d2Level(l, SKILL_LEVELS);
/** Tiger Strike: what each charge adds to the blow letting them go, in blows. */
export const tigerCharge = (l: number) => d2Percent(100, 20, martialLevel(l));
/**
 * Cobra Strike's blow: her claw's, as Tiger Strike's is (skills.txt SrcDam 128, and no damage bonus in either), HOR-2964.
 * It was 10 plus 4 a level, under the plain blow it stands beside.
 */
const cobraDamage = (l: number) => punchDamage(l);
export const talonDamage = (l: number) => Math.round(punchDamage(l) * (1 + d2Percent(5, 7, martialLevel(l))));
export const talonKicks = (l: number) => Math.floor(martialLevel(l) / 6) + 1;
/** A maxed Tiger Strike's blow: the evolutions' yardstick. */
const MAXED_BLOW = punchDamage(SKILL_LEVELS);
export const DRAGON_CLAW = Math.round(MAXED_BLOW * (1 + d2Percent(50, 5, 20)));
export const DRAGON_TAIL_KICK = MAXED_BLOW;
export const DRAGON_TAIL_FIRE = Math.round(MAXED_BLOW * d2Percent(50, 10, 20));
export const DRAGON_FLIGHT = Math.round(MAXED_BLOW * (1 + d2Percent(100, 25, 20)));
/** Dragon Tail's recharge, and Dragon Flight's: D2's one second (skills.txt delay 25 frames, HOR-204). */
const DRAGON_TAIL_DELAY = 0.75;
const DRAGON_FLIGHT_DELAY = 1;
/**
 * The fire round Dragon Flight's kick (HOR-4210): Dragon Tail's, as much a second at its slower pace, and a fifth more.
 * Its bursts land a third less often, so each is a third bigger and more of it is lost past a monster's death: at Dragon
 * Tail's a second alone it cleared the walking horde (tests/hordeArena.ts) 4% slower than Dragon Tail, and with the
 * fifth 10-13% faster (8 seeds, +0 to +6 to all skills).
 */
const FLIGHT_FIRE_MORE = 1.2;
export const DRAGON_FLIGHT_FIRE = Math.round(((DRAGON_TAIL_FIRE * DRAGON_FLIGHT_DELAY) / DRAGON_TAIL_DELAY) * FLIGHT_FIRE_MORE);
const D2_FISTS_OF_FIRE = d2Average(6, [5, 10, 20, 30, 40], 10, [5, 11, 22, 33, 44], 8);
const D2_CLAWS_OF_THUNDER = d2Average(1, [0, 0, 0, 0, 0], 80, [20, 40, 60, 80, 100], 8);
/** Fists of Fire's burst: Fire Blast's bomb here times D2's Fists of Fire against Fire Blast at that D2 level. */
export const fistsBurst = (l: number) => {
  const d2 = d2Level(Math.min(l, SKILL_LEVELS), SKILL_LEVELS);
  return Math.round((blastDamage(l) * D2_FISTS_OF_FIRE(d2)) / D2_FIRE_BLAST(d2));
};
export const THUNDER_NOVA = Math.round((fistsBurst(SKILL_LEVELS) * D2_CLAWS_OF_THUNDER(20)) / D2_FISTS_OF_FIRE(20));
/**
 * Claws of Thunder's release by D2's (HOR-1259): the skill's lightning on the blow letting it go (THUNDER_NOVA, priced
 * on that hit), with two charges a nova (missiles.txt clawsofthundernova) and with three 16 charged bolts
 * (clawsofthunderbolt), at what D2's missiles deal against that hit at 20 points: 238 and 370 against 390.
 */
const D2_THUNDER_NOVA = d2Average(1, [0, 0, 0, 0, 0], 30, [15, 25, 35, 45, 65], 8);
const D2_THUNDER_BOLT = d2Average(1, [0, 0, 0, 0, 0], 40, [20, 40, 60, 80, 100], 8);
export const THUNDER_NOVA_SHARE = D2_THUNDER_NOVA(20) / D2_CLAWS_OF_THUNDER(20);
export const THUNDER_BOLT_SHARE = D2_THUNDER_BOLT(20) / D2_CLAWS_OF_THUNDER(20);
/** Its bolts: 16, D2's 64-missile ring at stride Param1 4. */
export const THUNDER_BOLTS = 16;
/** The nova's reach: D2's Nova row (Vel 24, Range 13) at the game's missile scale (sorceress.ts Fire Bolt), ≈183 px. */
export const THUNDER_NOVA_REACH = 185;
/**
 * Phoenix Strike's charges (HOR-1156), priced off Claws of Thunder's as its siblings are: D2's royalstrike missiles at
 * 20 points (missiles.txt EMin/Emax: the meteor 384, the chain lightning 371 a monster, a chaos ice bolt 166) against
 * Claws of Thunder's 391. They were HOR-65's first guess, 55, 33 and 22: a seventh of D2's, so the finisher every
 * martial artist ends on dealt less than the Claws of Thunder it grows past.
 */
const D2_PHOENIX_METEOR = d2Average(20, [10, 19, 29, 38, 46], 40, [10, 21, 33, 42, 50], 8);
const D2_PHOENIX_LIGHTNING = d2Average(1, [0, 0, 0, 0, 0], 40, [20, 40, 60, 80, 100], 8);
const D2_PHOENIX_ICE = d2Average(16, [4, 8, 12, 20, 28], 32, [4, 8, 13, 21, 29], 8);
export const PHOENIX_METEOR = Math.round((THUNDER_NOVA * D2_PHOENIX_METEOR(20)) / D2_CLAWS_OF_THUNDER(20));
/**
 * What Phoenix Strike's claw blow and its charges deal past D2's (HOR-3525): the Assassin's Terror clears are her kill
 * rate, and her kills a minute at tiers 11-25 were 885 against the 1,100 the class shares were sized to, (1,100 / 885)²
 * ≈ ×1.55 at the square-root rule. Phoenix Strike carries 519 of her 568 runs at tiers 26-80 (docs/balance/
 * 2026-10-28-clear-times.md, docs/balance/2026-10-28-caster-damage.md).
 */
export const PHOENIX_PACE = 1.5;
/**
 * Her elemental charge-ups' pace: Phoenix Strike's, on Fists of Fire's, Claws of Thunder's and Blades of Ice's blows
 * and releases too (HOR-5354), so they stand to it as D2's do. Phoenix Strike alone took it, and carried 51% of her
 * deepest heroes' damage, its siblings at two thirds of D2's ratio to it.
 */
const CLAW_PACE = PHOENIX_PACE;
/** A charge-up's numbers as its card reads them, its pace in. */
const phoenixPaced = (n: number) => Math.round(n * CLAW_PACE);
/** Its chain lightning's and a chaos ice bolt's damage, as shares of the meteor's. */
export const PHOENIX_LIGHTNING = D2_PHOENIX_LIGHTNING(20) / D2_PHOENIX_METEOR(20);
export const PHOENIX_ICE = D2_PHOENIX_ICE(20) / D2_PHOENIX_METEOR(20);
/**
 * Its effects at D2's sizes (HOR-1259; skills.txt Royal Strike, missiles.txt royalstrike*), a subtile 16 px and
 * missiles at the game's Fire Bolt scale (sorceress.ts: Vel 20 is 420 px/s, 50 frames 1.4 s):
 *  - the meteor's fire on all within sHitPar1 6 subtiles;
 *  - 7 chain lightning bolts (the ring at stride Param6 10), Vel 30 for 60 frames, each striking calc1 = Param2 6
 *    more after its first, a jump within aurarangecalc = Param1 8 subtiles;
 *  - Param5 16 chaos ice bolts, Vel 16 for 40 frames, freezing what they hit for the cold length (dParam1 100%:
 *    ELen 100 frames, ELevLen 10/15/20, at 20 points 370 frames).
 */
export const PHOENIX_METEOR_REACH = 96;
export const PHOENIX_CHAINS = 7;
export const PHOENIX_CHAIN_HITS = 7;
export const PHOENIX_CHAIN_JUMP = 128;
export const PHOENIX_CHAIN_SPEED = (420 * 30) / 20;
export const PHOENIX_CHAIN_LIFE = (1.4 * 60) / 50;
export const PHOENIX_SHARDS = 16;
export const PHOENIX_ICE_SPEED = (420 * 16) / 20;
export const PHOENIX_ICE_LIFE = (1.4 * 40) / 50;
export const PHOENIX_FREEZE = 370 / 25;
/**
 * Blades of Ice's shatter, on all around: priced off the release it replaces (HOR-1092), what Claws of Thunder's nova
 * and a bolt deal a monster around the one it struck (HOR-1259). D2's three claws are siblings, its Blades of Ice's
 * release 0.63 of Claws of Thunder's at 20 points (as this was, off Fists of Fire); here it's Claws of Thunder's
 * evolution, so it never deals less.
 */
export const ICE_SHATTER = Math.round(THUNDER_NOVA * (THUNDER_NOVA_SHARE + THUNDER_BOLT_SHARE));
/** The shatter's reach (D2's is prgcalc2 = Param1 6 subtiles, 96 px; here past it, as a horde's). */
const ICE_REACH = 150;
/**
 * Its third charge (HOR-1259): D2's srvprgfunc3 scatters bladesoficecubes at up to prgcalc3² = 9 random points of the
 * square round the monster, keeping those inside prgcalc3 = Param2 3 subtiles (48 px), about 7. Each lasts its Range
 * of 30 frames and freezes what it touches (EType frze, damage 1) for the skill's cold length: ELen 100 frames and
 * ELevLen 10 a level, 290 at 20 points. Crowd control, not damage.
 */
export const ICE_CUBE_TRIES = 9;
export const ICE_CUBE_REACH = 48;
export const ICE_CUBE_LIFE = 30 / 25;
export const ICE_FREEZE = (100 + 19 * 10) / 25;
/** A cube's touch: Size 1, half a subtile either side. */
const ICE_CUBE_SIZE = 8;
const hammerCount = (l: number) => 1 + Math.floor((l - 1) / 3);
const hammerDamage = linear(20, 8);
const hammerCooldown = decay(1.2, 0.93);
/**
 * Mind Blast, by D2's (HOR-2964). D2 1.14's deals 10-20 physical at level 1 (MinDam, MaxDam, HitShift 8), 96-106 at
 * 20 points, 1.5 times a Psychic Hammer's 28-40 physical and 28-40 magic (HitShift 7), and both cast at her cast rate,
 * neither with a delay. Here it dealt 90, 1.2 times a maxed hammer, every 1.8 s against the hammer's 0.72: a monster in
 * the blast took 0.47 of what the hammer deals one it strikes in that time (HOR-391: an evolution never deals less). It
 * keeps its 1.8 s, the stun's pace (2 s), and deals what D2's would in it: the maxed hammer's blow times D2's ratio, for
 * every hammer's recharge in its own.
 */
const D2_PSYCHIC_HAMMER = (d2: number) => 2 * d2Average(2, [2, 3, 4, 5, 6], 6, [3, 4, 5, 6, 7], 7)(d2);
const D2_MIND_BLAST = d2Average(10, [2, 5, 8, 8, 8], 20, [2, 5, 8, 8, 8], 8);
const MIND_BLAST_COOLDOWN = 1.8;
/**
 * An item's Mind Blast (Delirium's level 14 when struck) stuns D2's at its level (HOR-5261): skills.txt's ELen 50 frames
 * and 5 more a level, of the evolution's 2 s at D2's 20, 1.6 s at 14. It stunned the evolution's whatever the item's level.
 */
export const mindBlastGearStun = (d2: number) => (50 + 5 * (Math.max(1, d2) - 1)) / (50 + 5 * 19);
export const MIND_BLAST = Math.round(
  (hammerDamage(SKILL_LEVELS) * D2_MIND_BLAST(20) * MIND_BLAST_COOLDOWN) / D2_PSYCHIC_HAMMER(20) / hammerCooldown(SKILL_LEVELS),
);
const cloakRadius = linear(160, 10);
const cloakTime = linear(3, 0.35);
/**
 * An item's Cloak of Shadows' length at D2 level `d2` (HOR-5884: Darksight Helm's level 5 charges, Nadir's 13): skills.txt
 * auralencalc ln34, 200 frames and 25 more a level, 12 s at 5 and 20 s at 13, where it blinded for our 3.4 s and 4.8 s.
 */
export const gearCloakTime = (d2: number) => (200 + 25 * (Math.max(1, d2) - 1)) / 25;
/**
 * An item's Cloak of Shadows (HOR-5884), as D2's: it reaches skills.txt aurarangecalc dm12's 30 subtiles at every level
 * (about 680) and cuts the Defense of what it covers by -min(ln56, 95)% (skill_armor_percent: 15% and 3% a level, 27%
 * at 5, 51% at 13: Enemy.defenseCut), where ours makes them take more from everything. D2 casts it whatever stands near.
 */
export const GEAR_CLOAK_REACH = 30 * 16 * Math.SQRT2;
/** The darkness Cloak of Shadows lays over the ground about her (Shroud's riding on her, HOR-7351). */
const CLOAK_DARK = 0x100818;
export const gearCloakDefense = (d2: number) => Math.min(95, 15 + 3 * (Math.max(1, d2) - 1)) / 100;
const cloakAmp = linear(0.15, 0.03);
/**
 * Her shadows' life, as D2's (HOR-5212): monstats.txt's 376% (shadowwarrior and shadowmaster alike) of monlvl.txt's
 * life (L-HP, Normal's) at her level, as the Druid's summons take theirs (druid.ts petLife at petLevel, not imported:
 * druid.ts's imports come back round to the kits), and 15% more a D2 level past the first (skills.txt Param1, D2MOO
 * SkillAss.cpp SKILLS_SrvDo049_ShadowWarrior_Master): the Warrior's at its own, the Master's at a maxed Warrior's 20. It
 * was 140 +45 a level and the Master's 700, which one Terror blow took.
 */
const SHADOW_HP = 376;
const SHADOW_LIFE = 0.15;
const MASTER_D2_LEVEL = 20;
/** A summon's D2 level, as druid.ts petLevel: hers, never under the monsters' around her. */
const petLevel = (world: World) => Math.max(1, itemLevelAt(world.time / 60), world.player.level);
export const shadowLife = (heroLevel: number, d2: number) =>
  (SHADOW_HP / 100) * monLvl('normal', 'hp', Math.min(heroLevel, 99)) * LIFE_PER_HP * (1 + SHADOW_LIFE * (d2 - 1));
const warriorLife = (heroLevel: number, l: number) => shadowLife(heroLevel, d2Level(l, WARRIOR_LEVELS));
export const masterLife = (heroLevel: number) => shadowLife(heroLevel, MASTER_D2_LEVEL);
/** Shadow Warrior's levels (its maxLevel). */
const WARRIOR_LEVELS = 8;
/** A level-99 hero's, for the skill's card, which knows no hero. */
const CARD_LEVEL = 99;
const warriorDamage = linear(16, 7);

// Passives, per level.
/**
 * Claw Mastery's +% damage, D2's passive_mastery_melee_dmg ln34 (skills.txt Param3 35, Param4 4) at the D2 level
 * (HOR-5249): +47% at level 1, +111% at 5. It gave 12% a level, half of D2's at the top.
 */
const clawShare = (l: number) => (l > 0 ? (35 + 4 * (d2Level(l, 5) - 1)) / 100 : 0);
/** Claw Mastery's critical strike, passive_mastery_melee_crit dm 0 → 25 at the D2 level (HOR-745). */
const CLAW_CRIT = dmShare(0, 25);
/** Weapon Block's passive_weaponblock, dm 20 → 65 at the D2 level (HOR-745). */
const BLOCK_CHANCE = dmShare(20, 65);
/** Burst of Speed's run at its curve's top, where gear's +skills take it (its card's "up to"). */
const QUICK_MOST = 70;
/**
 * Burst of Speed's run: D2's velocitypercent dm(15, 70) (skills.txt Quickness) at the D2 level a level here is worth
 * (gearHooks.ts d2Level), levelling off by +70% (HOR-732): +39% at level 1, +61% at 5. It compounded 7% a level.
 */
const quickSpeed = (l: number) => (l > 0 ? diminishing(15, QUICK_MOST, d2Level(l, 5)) : 0);
/**
 * Burst of Speed's attack rate, dm 15 → 60 at the D2 level (HOR-745), at half as her cooldowns' haste: 1.23 times as
 * often at level 5, as its 0.96 a level gave, and no further than 1.30.
 */
const quickCast = (l: number) => (l > 0 ? 1 + diminishing(15, 60, d2Level(l, 5)) / 200 : 1);
/** Fade's fire, cold, lightning and poison resistance, dm 10 → 75 at the D2 level, and its damageresist ln78 1 +1 (HOR-745). */
const FADE_RESIST = dmShare(10, 75);
/** Fade's curse_resistance, dm34 40 → 90 at the D2 level (HOR-5213): a monster's curse on her lasts that much less. */
const FADE_CURSE = dmShare(40, 90);
const fadeReduced = (l: number) => (l > 0 ? d2Level(l, 5) : 0);
/** Fade: poison and chill on her wear off this much faster a level. */
const FADE_RECOVERY = 0.2;
/** How much shorter poison and chill on her last, worn off that much faster (1 + 0.2 a level times as fast). */
const fadeShorter = (l: number) => 1 - 1 / (1 + FADE_RECOVERY * l);
/**
 * Venom's poison on each claw or blade blow (HOR-4942): D2's dose at the passive's D2 level (gearHooks.ts venomDose:
 * skills.txt 24-32 and 6-14 more a level, HitShift 6, over its 10 frames), 435 at 20 points, as gear's Venom leaves.
 * It was 8 a second a level for 2 s, 80 at level 5, under the 232 Arachnid Mesh's level 11 charge gives anyone.
 */
const venomOf = (l: number) => venomDose(d2Level(l, 5));

// ——— A hit of each skill (HOR-222) ———
// What one hit deals as cast() hands it on, read by cast() and by the skill's `damage` for the character screen alike.
// Her claws, kicks, Psychic Hammer, Mind Blast, Blade Sentinel's and Blade Shield's cuts, Lightning and Death Sentry's
// bolts and her shadows' blows land through strikes.ts strike(), so they can crit; her bombs, webs, waves, flames,
// thrown blades and charged bolts never do. Venom's poison on her blows comes on top.
const blastHit = (w: Caster, l: number) => blastDamage(l) * FIRE_TRAP_BOOST * casterPace(w.player, TRAP_BOOST) * trapPower(w, 'fire');
const webHit = (w: Caster, l: number) => webDamage(l) * casterPace(w.player, TRAP_BOOST) * trapPower(w, 'lightning');
const boltSentryHit = (w: Caster, l: number) => boltSentryDamage(l) * casterPace(w.player, TRAP_BOOST) * trapPower(w, 'lightning');
/**
 * D2's blades carry a share of her weapon's damage (skills.txt SrcDam, in 128ths: Blade Sentinel 48, Blade Fury 96,
 * Blade Shield 32), HOR-1155: here that share of her weapon's Attack Damage (combat.ts attackPower) on their own blow.
 * They took none of it, so a Blade Fury Assassin's weapon did nothing for her blades.
 */
const bladePower = (w: Caster, srcDam: number) => power(w, 'physical') * (1 + (srcDam / 128) * (w.player.weaponDamage - 1));
const sentinelHit = (w: Caster, l: number) => sentinelDamage(l) * bladePower(w, 48);
/** How fast Blade Sentinel's blade flies. */
const SENTINEL_SPEED = 230;
/**
 * Blade Sentinel's round trip, out to a pack halfway across her throwing range and back to her: a monster in the pack
 * it turns at is cut once a trip (its 0.35 s rest outlasts the turn).
 */
const SENTINEL_TRIP = THROW_RANGE / SENTINEL_SPEED;
// Her claws strike with D2's recipe (HOR-6337, weaponRecipe.ts): her claw on one percentage sum, each skill's own +% at
// its D2 level from skills.txt (Dragon Claw 50 +5; the charge-ups' blows none). Her kicks keep today's blow: D2's strike
// with Strength, Dexterity and the boots, never the weapon, and this game's line sends a claw build on to them (the
// owner, 4 Nov). The charge-ups' synergies are D2's elemental ones (EDmgSymPerCalc): they raise their elements
// (martialPower), never the claw's blow, so their blows take none. The elements gear adds ride each blow before the
// recipe, as today (WeaponPart.old). The casters' pace stays a multiplier (HOR-4195).
const at = (w: Caster, l: number, maxLevel: number) => d2SkillLevel(w, l, maxLevel);
/** A charge-up's claw blow: a plain weapon blow, its synergies its elements'. */
const chargeBlow = (w: Caster, old: number) => weaponHit(w, { percent: 0, synergy: 0, old });
const tigerHit = (w: Caster, l: number) => chargeBlow(w, punchDamage(l));
/**
 * Tiger Strike's charge at her D2 level, gear's +skills in it (HOR-7534), as Dragon Claw's +% reads it: D2's charges
 * grow with soft points (skills.txt Param1 100, +20 a level). Read at the card's level, gear's +skills grew it none.
 */
const tigerChargeAt = (w: Caster, l: number) => d2Percent(100, 20, at(w, l, SKILL_LEVELS));
/** Cobra Strike's multiplier: its blow is cobraDamage times it, its drain cobraDrain times it. */
const cobraPower = (w: Caster, l: number) => chargeBlow(w, cobraDamage(l)) / cobraDamage(l);
const fistsHit = (w: Caster, l: number) => casterPace(w.player, CLAW_PACE) * chargeBlow(w, fistsDamage(l));
/** The kicks keep today's blow (the owner, 4 Nov): D2's strike with Strength, Dexterity and the boots, never the weapon. */
const talonHit = (w: Caster, l: number) => talonDamage(l) * attackPower(w, 'physical');
const hammerHit = (w: Caster, l: number) => hammerDamage(l) * power(w, 'magic');
/**
 * Her shadows' blows: a summon's `spellPower`, her Energy in it as the Necromancer's summons take his (HOR-5354), times
 * her weapon's Attack Damage (HOR-2964). D2 1.14d arms a shadow from
 * monequip.txt, whose blank item code gives it her own weapon's base, rolled at the shadow's item level (skills.txt
 * Param5, plus Param6 a level), so its claw strikes as hers does. They took plain `power` alone, so from Normal to
 * Terror her shadow hit as it did with no weapon, a tenth of her own claw in Hell.
 */
const shadowPower = (w: Caster) => spellPower(w, 'physical') * w.player.weaponDamage;
export const warriorHit = (w: Caster, l: number) => warriorDamage(l) * shadowPower(w);
/** Seconds between her shadows' attacks (minions.ts attackRate); every third is a kick that strikes twice. */
const WARRIOR_ATTACK = 0.6;
const MASTER_ATTACK = 0.45;
/**
 * The Shadow Master's blow: a maxed Shadow Warrior's a second at its quicker attacks, so it never deals less than the
 * shadow it replaces (HOR-391; it was 42, 0.86 of it); its kicks' fire, lightning and ice and its life (masterLife) come on top.
 */
export const MASTER_BLOW = Math.ceil((warriorDamage(SKILL_LEVELS) * MASTER_ATTACK) / WARRIOR_ATTACK);
export const masterHit = (w: Caster, l: number) => MASTER_BLOW * shadowPower(w) * evolvedScale('shadowMaster', l);
const SHADOW_BLOWS = 4 / 3;
const wakeHit = (w: Caster, l: number) => WAKE_DAMAGE * FIRE_TRAP_BOOST * casterPace(w.player, TRAP_BOOST) * trapPower(w, 'fire') * evolvedScale('wakeOfFireSentry', l);
const infernoHit = (w: Caster, l: number) => INFERNO_FLAME * FIRE_TRAP_BOOST * casterPace(w.player, TRAP_BOOST) * trapPower(w, 'fire') * evolvedScale('infernoSentry', l);
const lightningSentryHit = (w: Caster, l: number) => LIGHTNING_SENTRY * casterPace(w.player, TRAP_BOOST) * trapPower(w, 'lightning') * evolvedScale('lightningSentry', l);
const deathSentryHit = (w: Caster, l: number) => DEATH_SENTRY * casterPace(w.player, TRAP_BOOST) * trapPower(w, 'lightning') * evolvedScale('deathSentry', l);
const bladeFuryHit = (w: Caster, l: number) => bladeHit(w, BLADE_FURY, 96) * casterPace(w.player, BLADE_PACE) * evolvedScale('bladeFury', l);
/**
 * Blade Fury's blade and Blade Shield's cut, as D2 deals them (HOR-1231): the skill's own damage (skills.txt MinDam and
 * MaxDam at 20 points, Blade Fury 101-103 and Blade Shield 112-141) plus its share of her weapon blow (SrcDam: 96 and 32
 * of 128). The skill's damage is priced as her other skills' damage of their own are, off a maxed Fire Blast's bomb at
 * D2's ratio (the sentries, the charge-ups' elements), and the weapon's share is of a maxed Tiger Strike's blow (her
 * plain weapon blow, the martial evolutions' yardstick) on her Attack Damage. They were 36 and 45 times her physical
 * power and the weapon share, a seventh of a Dragon Claw blow where D2's blade is about half of one: the blade
 * Assassin killed a sixth of what her sister builds did.
 */
const D2_BLADE_FURY = d2Average(8, [3, 5, 8, 8, 8], 10, [3, 5, 8, 8, 8], 8);
const D2_BLADE_SHIELD = d2Average(1, [5, 6, 7, 7, 7], 30, [5, 6, 7, 7, 7], 8);
export const BLADE_FURY = Math.round((blastDamage(SKILL_LEVELS) * D2_BLADE_FURY(20)) / D2_FIRE_BLAST(20));
export const SHIELD_CUT = Math.round((blastDamage(SKILL_LEVELS) * D2_BLADE_SHIELD(20)) / D2_FIRE_BLAST(20));
/**
 * What Blade Fury's blades and Blade Shield's cuts deal past D2's (HOR-4195), both their own damage and their weapon's
 * share, so the evolution still never deals less than its base (HOR-391): the Blade Fury Assassin's damage over the
 * Terror tiers' monster life trailed the Phoenix Strike Assassin's (0.76 of it on the 28 Oct boards).
 */
export const BLADE_PACE = 1.5;
/**
 * The blades' synergies with each other (HOR-9425): D2's percent a point, which her skills count at D2's points (skills.ts
 * synergiesOf: 2.5 a level of Blade Sentinel, 20 for an evolution) at half (SYNERGY_SCALE), so 5% a level of Blade
 * Sentinel and 40% for Blade Fury or Blade Shield learned. Players asked for 5-10%; D2's blades have none. Alone in
 * Terror's arena each blade dealt 0.5-0.6× the martial art beside it (Blade Fury 0.47× Claws of Thunder, Blade Shield
 * 0.59× Blades of Ice at T30), and the Blade Fury Assassin's kills a minute in the depth test's bot runs 0.72-0.78× the
 * Martial Arts Assassin's at T30 and T60.
 */
export const BLADE_SYNERGY = 4;
/** What a hover reads for a blade's own damage and its weapon's share, its pace in (HOR-4195). */
const paced = (n: number) => Math.round(n * BLADE_PACE);
/** A blade Blade Shield throws off: its cut's share as before (28 of 45), the weapon's share alike. */
export const SHIELD_THROWN = Math.round((SHIELD_CUT * 28) / 45);
/** A blade skill's hit: `own` of its damage on her physical power, and `srcDam` 128ths of her weapon blow. */
const bladeHit = (w: Caster, own: number, srcDam: number) => own * power(w, 'physical') + (srcDam / 128) * MAXED_BLOW * attackPower(w, 'physical');
/**
 * Blade Shield's share of her weapon: Blade Fury's (96 of 128), not D2's own 32, as it's Blade Fury's evolution here
 * and an evolution never deals less than its base (HOR-391). D2's Blade Shield is a skill of its own beside Blade Fury.
 */
const SHIELD_WEAPON = 96;
const shieldSpinHit = (w: Caster, l: number) => bladeHit(w, SHIELD_CUT, SHIELD_WEAPON) * casterPace(w.player, BLADE_PACE) * evolvedScale('bladeShield', l);
const shieldThrowHit = (w: Caster, l: number) => bladeHit(w, SHIELD_THROWN, SHIELD_WEAPON) * casterPace(w.player, BLADE_PACE) * evolvedScale('bladeShield', l);
/** Blade Shield's clocks: its spin cuts all beside her every SHIELD_SPIN seconds, and it throws a blade every SHIELD_THROW. */
const SHIELD_SPIN = 0.3;
const SHIELD_THROW = 0.18;
const phoenixHit = (w: Caster, l: number) => casterPace(w.player, PHOENIX_PACE) * chargeBlow(w, 36 * evolvedScale('royalStrike', l));
/**
 * Claws of Thunder's blow: a maxed Fists of Fire's, at its pace (HOR-391). D2's charge-ups are one claw's blow, its
 * weapon's at its attack speed, and differ in what their charges add; here it was 32 every 0.5 s, 0.87 of the blows it
 * replaced.
 */
export const THUNDER_BLOW = fistsDamage(SKILL_LEVELS);
const THUNDER_COOLDOWN = fistsCooldown(SKILL_LEVELS);
const thunderHit = (w: Caster, l: number) => casterPace(w.player, CLAW_PACE) * chargeBlow(w, THUNDER_BLOW * evolvedScale('clawsOfThunder', l));
const iceHit = (w: Caster, l: number) => casterPace(w.player, CLAW_PACE) * chargeBlow(w, 36 * evolvedScale('bladesOfIce', l));
const dragonClawHit = (w: Caster, l: number) => weaponHit(w, { percent: lnShare(50, 5, at(w, l, 1)), old: DRAGON_CLAW * evolvedScale('dragonClaw', l) });
const dragonTailKick = (w: Caster, l: number) => DRAGON_TAIL_KICK * attackPower(w, 'physical') * evolvedScale('dragonTail', l);
/**
 * What her charge-ups' elements take (HOR-1156): the element's power, plus her claws' physical pool past its base (her
 * Strength and Dexterity by her claws' share, her masteries and gear's +% damage). D2 adds a charge's element to the
 * claw's blow, as a weapon's +fire, and here a blow's added elements take its pool (combat.ts hitShare): they took
 * Energy alone, which a martial artist, played on Strength, never has.
 */
export const martialPower = (w: Caster, element: 'fire' | 'cold' | 'lightning') => (power(w, element) + (physicalPool(w.player) - 1) * (w.synergy ?? 1)) * weaponReach(w);
/**
 * Her weapon's part in her elements, past D2 (the owner, 10 Nov, HOR-7534): her charge-ups' releases and her traps
 * take her weapon's Attack Damage (Player.weaponDamage) past its base, at this share, as her blades already take theirs
 * (bladePower, D2's SrcDam). In D2 they take none of it, and so her gear multiplied her least of every class: the
 * deepest live Assassins' own gear ×12 against the Barbarian's ×1,617, her Forge ×1.4 against the others' ×3-5, as
 * its tempers raise weapon and physical lines her elements never read. With the Forge maxed she dealt a third to two
 * fifths of the other classes' damage at Terror 400-600, and a trapsin a twentieth of that again
 * (docs/balance/2026-11-09-gear-scaling.md).
 */
export const ELEMENT_WEAPON_SHARE = 1;
/** The Assassin's weapon factor on her elements (ELEMENT_WEAPON_SHARE); 1 for anyone else an item casts them for. */
const weaponReach = (w: Caster) => (w.player.cls === 'assassin' ? 1 + ELEMENT_WEAPON_SHARE * Math.max(0, w.player.weaponDamage - 1) : 1);
/**
 * What her traps' elements take (HOR-7534, past D2): her charge-ups' (martialPower), her physical pool and her weapon
 * on her elemental power, so a trapper's Strength, Dexterity and weapon count as a martial artist's. Anyone else's
 * (an item's sentry) takes the element's power alone, as before.
 */
const trapPower = (w: Caster, element: 'fire' | 'cold' | 'lightning') => (w.player.cls === 'assassin' ? martialPower(w, element) : power(w, element));
/**
 * Dragon Tail's fire: D2's is a share of the kick (skills.txt ln12, +50% and +10% a level of the kick's damage, as
 * fire), so it takes the kick's multiplier, as the kick does (HOR-1156): it took Energy's, which a kicker never has.
 * The skill's own fire keeps today's model (HOR-6337 step A: the physical alone takes D2's recipe).
 */
const dragonTailFire = (w: Caster, l: number) => DRAGON_TAIL_FIRE * attackPower(w, 'physical') * evolvedScale('dragonTail', l);
const dragonFlightHit = (w: Caster, l: number) => DRAGON_FLIGHT * attackPower(w, 'physical') * evolvedScale('dragonFlight', l);
/** Dragon Flight's fire: Dragon Tail's, taking the kick's multiplier as it does, today's model as Dragon Tail's. */
const dragonFlightFire = (w: Caster, l: number) => DRAGON_FLIGHT_FIRE * attackPower(w, 'physical') * evolvedScale('dragonFlight', l);
const mindBlastHit = (w: Caster, l: number) => MIND_BLAST * power(w, 'magic') * evolvedScale('mindBlast', l);
/** Two different hits a cast hands on, as the character screen's lowest and highest. */
const either = (a: number, b: number) => ({ min: Math.min(a, b), max: Math.max(a, b) });

// ——— Her passive levels ———

/** Passive levels that aren't plain Player stats. A new Player each run starts from none. */
interface Her {
  quickness: number;
  fade: number;
  venom: number;
}
const hers = new WeakMap<Player, Her>();
// Kept and put back around a gear preview (offHero.ts, HOR-8019): its passives' counts, which the preview's syncs move.
keepPlainOffHero('assassin', hers);
function her(player: Player) {
  let h = hers.get(player);
  if (!h) hers.set(player, (h = { quickness: 0, fade: 0, venom: 0 }));
  return h;
}

// ——— Overlays on monsters ———

/**
 * Where the marks draw: one container over the units (HOR-919). D2's overlays are additive, so each one sorted among
 * the monsters it marks split Pixi's batch of their sprites in two: a Cloak of Shadows over 40 monsters added about
 * 40 draw calls a frame, a third of her whole frame's on a phone. Together they draw in a batch or two, over the units
 * rather than at each one's depth (they're translucent glows over the monster's body), under the top effects (TOP_Z).
 */
const MARKS_Z = 99_999;

/** Looping D2 overlays over monsters (blindness, stun) for a while; one per monster per kind, the later end wins. */
class Marks {
  private marks = new Map<Enemy, { sprite: Sprite; anim: MissileAnim; until: number; age: number }>();
  private world: World;
  private name: string;
  private layer: Container;

  constructor(world: World, name: string, layer: Container) {
    this.world = world;
    this.name = name;
    this.layer = layer;
  }

  put(e: Enemy, until: number) {
    const mark = this.marks.get(e);
    if (mark) {
      mark.until = Math.max(mark.until, until);
      return;
    }
    const anim = this.world.art.missiles[this.name];
    if (!anim || this.marks.size >= MAX_MARKS) return;
    const sprite = new Sprite(anim.frames[0][0]);
    sprite.anchor.set(anim.anchorX, anim.anchorY);
    sprite.blendMode = anim.blend;
    sprite.alpha = effectAlpha(this.world, 'hero');
    this.layer.addChild(sprite);
    this.marks.set(e, { sprite, anim, until, age: 0 });
  }

  update(dt: number) {
    for (const [e, m] of this.marks) {
      m.age += dt;
      if (e.dead || this.world.time >= m.until || m.sprite.destroyed) {
        m.sprite.destroy();
        this.marks.delete(e);
        continue;
      }
      // D2 plays these once; loop them for as long as they last.
      m.sprite.texture = missileFrame(m.anim, 0, m.age % (m.anim.framesPerDirection / m.anim.fps));
      m.sprite.position.set(e.x, e.y);
    }
  }
}

// ——— Charge-ups ———

/** Her charge-up skills, each with D2's progressive overlay set (progressive_<overlay>_1..3). */
type ChargeKind = 'tiger' | 'cobra' | 'fire' | 'thunder' | 'ice' | 'phoenix';
const CHARGE_OVERLAY: Record<ChargeKind, string> = {
  tiger: 'damage',
  cobra: 'steal',
  fire: 'fire',
  thunder: 'lightning',
  ice: 'cold',
  phoenix: 'other',
};

interface Charge {
  count: number;
  /**
   * Lets the charges go on `target`: what the skill's release does at the level it was last cast at. `dealt` is what
   * the blow letting them go dealt (Cobra Strike steals life from it).
   */
  release: (world: World, target: Enemy, charges: number, dealt: number) => void;
}

// ——— Traps ———

/** Charged Bolt Sentry's bolts: px a second, seconds they fly and their size (boltSentryShot); 312 px at most. */
export const SENTRY_BOLT_SPEED = 240;
export const SENTRY_BOLT_LIFE = 1.3;
const SENTRY_BOLT_RADIUS = 6;
/** How far above a sentry's feet its shots leave (muzzle). */
const MUZZLE_RISE = 24;

export type TrapKind = 'chargedBolt' | 'lightning' | 'death' | 'wake' | 'inferno' | 'blade';

/**
 * How near a monster must be for each trap to fire at it (HOR-2964). D2 1.14d's sentries fire only at a target inside
 * their monstats aip4 (the AssassinSentry and DeathSentry AIs' active distance, in subtiles of 16 px here): Wake of Fire
 * 15, Wake of Inferno 13, Charged Bolt and Lightning Sentry 25, Death Sentry 16; past it they stand idle, their shots
 * kept. Here every trap fired at whatever stood within 340 px, so the Wakes spent their shots on monsters their fire
 * never reached (a wave's 273 px, an inferno flame's 240) whenever she kited a pack away from them. The Wakes now fire
 * as far as their fire reaches, past D2's 240 and 208; the sentries' lines as far as D2's 400, Death Sentry's as far
 * as the Lightning Sentry it evolves from (HOR-391), past D2's 256. Charged Bolt Sentry's as far as its bolts reach
 * from its top, and a monster's half-width past it (HOR-2988): at D2's 400 it fired at what they ran out short of.
 */
export const SENTRY_RANGE: Record<TrapKind, number> = {
  chargedBolt: Math.round(SENTRY_BOLT_SPEED * SENTRY_BOLT_LIFE + MUZZLE_RISE + SENTRY_BOLT_RADIUS + 16),
  lightning: 400,
  death: 400,
  wake: Math.round(WAKE_SPEED * WAKE_LIFE + 16),
  inferno: Math.round(INFERNO_SPEED * INFERNO_LIFE + 16),
  blade: TRAP_RANGE,
};

/** The classes.json unit each trap wears: Lightning and Death Sentry share Charged Bolt Sentry's, the Wakes theirs. */
const TRAP_UNIT: Record<TrapKind, string> = {
  chargedBolt: 'chargeBoltSentry',
  lightning: 'chargeBoltSentry',
  death: 'chargeBoltSentry',
  wake: 'wakeOfDestruction',
  inferno: 'wakeOfDestruction',
  blade: 'bladeCreeper',
};

/**
 * What each trap deals, by its skill (skills.txt EType; Blade Sentinel's SrcDam 48 a weapon blow), resisted as such
 * from her upkeep as when cast (HOR-1029). Death Sentry's corpse blast is fire (deathSentryBlast).
 */
const TRAP_ELEMENT: Record<TrapKind, Element> = {
  chargedBolt: 'lightning',
  lightning: 'lightning',
  death: 'lightning',
  wake: 'fire',
  inferno: 'fire',
  blade: 'physical',
};

type TrapMode = 'S1' | 'NU' | 'S2' | 'DT';

interface Trap {
  kind: TrapKind;
  x: number;
  y: number;
  sprite: Sprite;
  anims: AnimSet | null;
  mode: TrapMode;
  modeTime: number;
  direction: number;
  /** Shots left; a Blade Sentinel counts seconds instead. */
  shots: number;
  /** Seconds to the next shot. */
  next: number;
  every: number;
  shoot: (world: World, trap: Trap, target: Enemy) => void;
  born: number;
  dying: boolean;
  dead: boolean;
  blade: Blade | null;
  /** Wake of Inferno's Brazier (HOR-2581): it rides at her shoulder. */
  ride?: boolean;
  /** Laid by her gear (gearSkills.ts), never in a trap of hers' place (trapRoom). */
  gear?: boolean;
  /**
   * What it lets go as it falls, however it falls (a skill modifier's Overload and Pyre, HOR-2581): its last shot, its
   * time or her leash run out, or a deeper trap taking its place (trapRoom). Once, as its death starts (updateTraps).
   */
  fall?: (world: World, trap: Trap) => void;
}

/** Blade Sentinel's blade: it shuttles between her and the spot it was thrown at, cutting what it passes. */
interface Blade {
  tx: number;
  ty: number;
  outward: boolean;
  speed: number;
  damage: number;
  /** When each monster it cut can be cut again. */
  next: Map<Enemy, number>;
  /** A skill modifier's (HOR-2581): Twin's turn off the pack's middle, Orbit's circling her, Keen Edge's. */
  turn?: number;
  orbit?: number;
  keen?: boolean;
}

// ——— What she has out on the field this run ———

interface Fallen {
  x: number;
  y: number;
  /** Its D2 life: its maxLife without the run's toughening (Enemy.toughness), as Corpse Explosion takes it. */
  life: number;
  at: number;
  body: Corpse | null;
}

interface Field {
  charges: Map<ChargeKind, Charge>;
  /** Which arm the next claw blow comes from: her A1 and A2 in turn. */
  punch: number;
  traps: Trap[];
  blind: Map<Enemy, { until: number; heading: { x: number; y: number } | null; mill: Mill }>;
  stunned: Map<Enemy, { x: number; y: number; until: number }>;
  blindMarks: Marks;
  stunMarks: Marks;
  /** Blade Shield: until when it spins, how hard, and its clocks; its skill modifier's reach, aim and last burst (HOR-2581). */
  shield: { until: number; damage: number; tick: number; throwIn: number; throwDamage: number; reach: number; hunt: boolean; burst: boolean } | null;
  fallen: Fallen[];
  counted: WeakSet<Enemy>;
  /** On her: Burst of Speed and Fade (behind), Blade Shield and her charges (in front). */
  overlays: RidingOverlay[];
  /** What her own casts of D2's shadow skills last dealt, and when, for her shadows to fight with (shadowStrike). */
  kit: Partial<Record<ShadowSkill, { damage: number; at: number }>>;
}

const fields = new WeakMap<World, Field>();
// The checksum's (HOR-7090): her skills' own state, which plays (a buff's length, its stacks, what it holds).
sumState('assassin', (world) => fields.get(world));

/** When her Blade Shield runs out (HOR-8235, the HUD's buff row), -Infinity for none. Read, never made. */
export const bladeShieldEnds = (world: World): number => fields.get(world)?.shield?.until ?? -Infinity;

/** Her traps, each its kind, where it stands, the shots it has left and whether it's falling apart: for the tests (HOR-5412). */
export const trapsOf = (world: World): readonly { kind: TrapKind; x: number; y: number; shots: number; dying: boolean }[] => fields.get(world)?.traps ?? [];

/** The run's Assassin state, from the run's first frame (her update). */
function field(world: World): Field {
  let f = fields.get(world);
  if (!f) {
    const marks = new Container();
    marks.zIndex = MARKS_Z;
    world.layer.addChild(marks);
    f = {
      charges: new Map(),
      punch: 0,
      traps: [],
      blind: new Map(),
      stunned: new Map(),
      blindMarks: new Marks(world, 'cloaked', marks),
      stunMarks: new Marks(world, 'stun', marks),
      shield: null,
      fallen: [],
      counted: new WeakSet(),
      overlays: [0, 1, 2, 3, 4, 5].map(() => new RidingOverlay(world)),
      kit: {},
    };
    fields.set(world, f);
    void loadShadowLook();
  }
  return f;
}

/** Runs every frame after everything that can kill (ClassDef.update). */
function upkeep(world: World, f: Field, dt: number) {
  collectCorpses(world, f);
  updateTraps(world, f, dt);
  world.source = 'bladeShield';
  blinded(world, f);
  holdStunned(world, f);
  // Blade Shield's blades are a weapon blow (skills.txt SrcDam 32), physical (HOR-1029).
  dealAs(world, 'physical', () => bladeShieldOn(world, f, dt));
  world.source = 'assassin upkeep';
  recover(world, dt);
  f.blindMarks.update(dt);
  f.stunMarks.update(dt);
  drawOverlays(world, f, dt);
}

/** What rides on her: Burst of Speed's and Fade's D2 state overlays under her, Blade Shield and her charges over her. */
function drawOverlays(world: World, f: Field, dt: number) {
  const { player } = world;
  const dead = player.life <= 0 && player.revives === 0;
  const h = her(player);
  const shown: { name: string; behind: boolean; alpha: number }[] = [];
  if (!dead) {
    if (h.quickness) shown.push({ name: 'quickness', behind: true, alpha: 0.7 });
    if (h.fade) shown.push({ name: 'fade', behind: true, alpha: 0.6 });
    if (f.shield && f.shield.until > world.time) shown.push({ name: 'bladeshield', behind: false, alpha: 1 });
    for (const [kind, charge] of f.charges) {
      if (charge.count > 0) shown.push({ name: `progressive_${CHARGE_OVERLAY[kind]}_${Math.min(3, charge.count)}`, behind: false, alpha: 1 });
    }
  }
  f.overlays.forEach((slot, i) => {
    const layer = shown[i];
    slot.update(layer?.name ?? null, player.x, player.y, dt, layer?.behind ?? false, layer?.alpha ?? 1);
  });
}

/** Fade: what monsters left on her wears off faster. */
function recover(world: World, dt: number) {
  const level = her(world.player).fade;
  if (!level) return;
  const a = world.afflictions;
  const extra = dt * FADE_RECOVERY * level;
  if (a.poison.left > 0) a.poison.left = Math.max(0, a.poison.left - extra);
  if (a.chill > 0) a.chill = Math.max(0, a.chill - extra);
}

// ——— Targets ———

/**
 * Monsters within her reach her blows can hurt, nearest first: her claws and kicks are weapon blows, physical with
 * what her gear adds (blow()), so she strikes past what shrugs that off, as a cast aims past what's immune to it
 * (combat.ts nearestEnemies, HOR-1031). She swung at a fire-immune champion with Fists of Fire and dealt it nothing.
 * `charges`: what the blow lets go on the monster it strikes (a charge-up's own release, a finisher's every charge
 * held), so a monster their element hurts is in reach too (HOR-4138: a physical immune left alone in a Terror wave was
 * never struck, though Claws of Thunder's lightning would have killed it).
 */
function inReach(world: World, reach = REACH, charges: readonly ChargeKind[] = []) {
  const { player } = world;
  const d2 = (e: Enemy) => (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
  const near = enemiesWithin(world, player.x, player.y, player.radius + reach);
  const hurts = (e: Enemy) => dealAs(world, 'physical', () => !shrugsOff(world, e)) || charges.some((kind) => chargeHurts(world, kind, e));
  return near.filter(hurts).sort((a, b) => d2(a) - d2(b));
}

/** Whether charge `kind`'s release hurts `e`: dealt as its skill's, of any element it lets go (Phoenix Strike's three). */
function chargeHurts(world: World, kind: ChargeKind, e: Enemy) {
  const dealer = world.source;
  world.source = CHARGE_SKILL[kind];
  const hurt = CHARGE_HURTS[kind].some((element) => dealAs(world, element, () => !shrugsOff(world, e)));
  world.source = dealer;
  return hurt;
}

/** The charges she holds now, which a finisher lets go. */
const heldCharges = (world: World) => [...field(world).charges].filter(([, c]) => c.count > 0).map(([kind]) => kind);

/** Act boss, super unique, champion, then the rest. */
const toughness = (e: Enemy) => (e.rank === 'actBoss' ? 3 : e.rank === 'boss' ? 2 : e.rank === 'champion' ? 1 : 0);

/** The toughest of `list`, nearest first among equals (lists come nearest first). */
function toughest(list: Enemy[]) {
  return list.reduce<Enemy | null>((best, e) => (!best || toughness(e) > toughness(best) ? e : best), null);
}

/** Bosses barely budge; act bosses not at all. */
const steadiness = (e: Enemy) => (e.rank === 'actBoss' || e.rank === 'breakable' ? 0 : e.rank === 'boss' ? 0.3 : 1);

function knockBack(world: World, e: Enemy, from: { x: number; y: number }, distance: number) {
  // Only as far as it can stand: a wall or a blocking prop stops it (combat.ts shove, HOR-2160).
  shove(world, e, from, distance * steadiness(e));
}

/** Faces her toward a monster, as D2 turns a hero to what she strikes. */
function face(world: World, e: { x: number; y: number }) {
  const { player } = world;
  const d = SimMath.hypot(e.x - player.x, e.y - player.y);
  if (d < 1) return;
  player.facingX = (e.x - player.x) / d;
  player.facingY = (e.y - player.y) / d;
}

/** The middle of the nearest pack within `range` of `from`, or null. */
function packCentre(world: World, range: number, from: { x: number; y: number } = world.player) {
  const near = nearestEnemies(world, 8, range, from);
  if (!near.length) return null;
  return { x: near.reduce((s, e) => s + e.x, 0) / near.length, y: near.reduce((s, e) => s + e.y, 0) / near.length };
}

/**
 * A Creeping web (HOR-2581) crawls onto the monster nearest it, steered afresh every CREEP_STEER, and sits on it: it
 * stays in the pack as the pack walks, where a fixed heading crossed its first mark and left the pack (HOR-3488).
 */
function creep(world: World, web: Zone) {
  if (web.dead) return;
  const [near] = nearestEnemies(world, 1, THROW_RANGE, web);
  const d = near ? SimMath.hypot(near.x - web.x, near.y - web.y) : 0;
  const speed = near && d > CREEP_SPEED * CREEP_STEER ? CREEP_SPEED / d : 0;
  web.vx = near ? (near.x - web.x) * speed : 0;
  web.vy = near ? (near.y - web.y) * speed : 0;
  schedule(world, CREEP_STEER, () => creep(world, web));
}

// ——— Martial arts ———

/**
 * One claw blow or kick: a strike (Claw Mastery's critical strike can double it), Venom's poison and D2's blood.
 * Returns what it dealt: none past the monster's life, nor to one immune to it. The blow is her weapon's, physical
 * whatever skill throws it (skills.txt SrcDam 128; D2MOO SkillAss.cpp makes the claw blow with nSrcDam), HOR-1031:
 * Fists of Fire's, Claws of Thunder's, Blades of Ice's and Phoenix Strike's claws and Dragon Tail's kick were dealt as
 * their skill's element, so an immune took none of them. Their element is in what they let go.
 */
function blow(world: World, e: Enemy, damage: number, o: { kick?: boolean; knock?: number; overlay?: string } = {}) {
  if (e.dead) return 0;
  const { player } = world;
  const life = e.life;
  dealAs(world, 'physical', () => strike(world, e, damage));
  envenom(world, e);
  if (o.overlay) spawnMissile(world, o.overlay, e.x, e.y, { follow: e });
  if (o.knock) knockBack(world, e, player, o.knock);
  play(o.kick ? 'assassin.kick' : 'assassin.claw');
  return life - Math.max(0, e.life);
}

/**
 * Venom: her claws and blades leave D2's poison, in this game's monster life as gear's poison is (strikes.ts gearPoison:
 * LIFE_PER_HP times D2's points), over its 0.4 s. A blow on a poisoned monster starts it again, the stronger staying.
 */
function envenom(world: World, e: Enemy) {
  const level = her(world.player).venom;
  if (level) poison(world, e, (venomOf(level) * LIFE_PER_HP) / VENOM_SECONDS, VENOM_SECONDS);
}

/** Plays one of her moves for one blow. */
function animate(world: World, mode: 'A1' | 'A2' | 'KK' | 'S4', duration: number) {
  world.player.action = { mode, time: 0, duration };
}

/** The charge-ups that alternate claws with one in each hand (skills.txt weapsel 3, HOR-374); the strikes are the right claw's. */
const BOTH_CLAWS = new Set<ChargeKind>(['fire', 'thunder', 'ice']);

/**
 * A charge-up skill's blow: a claw strike at the toughest monster in reach (A1 and A2 in turn), adding a charge; with
 * three up, this blow releases them instead (D2 releases them with a finisher; auto-cast lets the fourth blow do it).
 */
function chargeUp(world: World, kind: ChargeKind, damage: number, release: Charge['release'], onBlow?: (target: Enemy, charges: number) => void, most = 3) {
  const f = field(world);
  const target = toughest(inReach(world, REACH, [kind]));
  if (!target) return false;
  let charge = f.charges.get(kind);
  if (!charge) f.charges.set(kind, (charge = { count: 0, release }));
  charge.release = release;
  face(world, target);
  const time = CAST_TIME * castShare(world.player);
  const second = f.punch++ % 2 === 1;
  animate(world, second ? 'A2' : 'A1', time);
  // With a claw in each hand (HOR-374), D2's weapsel 3 charge-ups strike with the left one in A2, with its stats (HOR-4644).
  const left = second && BOTH_CLAWS.has(kind);
  const hit = left ? damage * leftHand(world) : damage;
  const c = charge;
  schedule(world, time * 0.5, () => {
    if (target.dead) return;
    const dealt = left ? asLeftHand(world, () => blow(world, target, hit)) : blow(world, target, hit);
    // Patience and Quick Drain (HOR-2581) hold more or fewer.
    if (c.count >= most) {
      if (!keepsCharges(world)) c.count = 0;
      release(world, target, most, dealt);
      return;
    }
    c.count++;
    onBlow?.(target, c.count);
    if (kind === 'tiger') play('tigerStrike.charge');
    // royalStrike.charge is D2's Cobra Strike charge-up sound (Phoenix Strike borrows it).
    else if (kind === 'phoenix' || kind === 'cobra') play('royalStrike.charge');
  });
  return true;
}

/**
 * A charge-up's release as the character screen counts it with each blow (HOR-1098): every fourth blow lets three
 * charges go (chargeUp), so a quarter of what the release deals, on the monster and on what its area reaches (AROUND
 * others, kit.ts). `onTarget` and `others` are what one release of three charges deals each. A release that keeps its
 * charges at `keep`% (keepsCharges, HOR-7670: Mosaic) comes again on the next blow: 1 in 1 + 3 × (1 - keep) blows.
 */
const releaseShare = (onTarget: number, others = 0, keep = 0) => (onTarget + AROUND * others) / (1 + 3 * (1 - Math.min(keep, 100) / 100));
/** Fists of Fire's burning ground, a release's burst a tick (fistsReleaseOf): 10 ticks of an eighth on what it struck. */
const FISTS_GROUND = 2.5 / ZONE_TICK / 8;
/**
 * Phoenix Strike's effects, four blows' worth over each blow (HOR-1098, HOR-1259): the three charging blows' meteor,
 * chain lightning and chaos ice, and the fourth's chaos ice again. The meteor on what it struck and around; the
 * lightning and the ice around, none on the one struck.
 */
const phoenixShare = (p: PhoenixParts) => releaseShare(p.meteor * (1 + METEOR_GROUND), p.meteor + p.lightning + 2 * p.ice);
/**
 * Phoenix Strike's three releases at a cast: the meteor's, a chain lightning bolt's and a chaos ice bolt's damage. Each
 * takes its own synergy, as D2's missiles do (HOR-5256, missiles.txt EDmgSymPerCalc: the meteor Fists of Fire's, the
 * lightning Claws of Thunder's, the ice Blades of Ice's; the claw blow none), where all three took the three, and its
 * own growth with gear's +skills (its royalstrike* columns, SkillDef.partColumns).
 */
interface PhoenixParts {
  meteor: number;
  lightning: number;
  ice: number;
}
function phoenixParts(w: Caster, l: number): PhoenixParts {
  const at = PHOENIX_METEOR * casterPace(w.player, PHOENIX_PACE) * Math.max(martialPower(w, 'fire'), martialPower(w, 'lightning'), martialPower(w, 'cold')) * evolvedScale('royalStrike', l);
  return {
    meteor: at * partSynergy(w, 'fire') * gearPart(w, 'fire'),
    lightning: at * PHOENIX_LIGHTNING * partSynergy(w, 'lightning') * gearPart(w, 'lightning'),
    ice: at * PHOENIX_ICE * partSynergy(w, 'cold') * gearPart(w, 'cold'),
  };
}
const scaleParts = (p: PhoenixParts, k: number): PhoenixParts => ({ meteor: p.meteor * k, lightning: p.lightning * k, ice: p.ice * k });
/** Phoenix Strike's meteor fire (phoenixMeteor): 8 ticks of a tenth on what it struck. */
const METEOR_GROUND = 2 / ZONE_TICK / 10;

/**
 * A finisher landing: every charge she holds is let go on what it hit, as D2's Dragon kicks do. `dealt` is what its
 * blow dealt.
 */
function finish(world: World, target: Enemy, dealt: number) {
  const f = field(world);
  const finisher = world.source;
  for (const [kind, charge] of f.charges) {
    if (charge.count <= 0) continue;
    const n = charge.count;
    if (!keepsCharges(world)) charge.count = 0;
    // Each release is its own skill's, as when its own fourth blow lets it go: of its element, and with its option's
    // conversion and none of the finisher's (HOR-2581). They were the finisher's: Ember Heel turned half of a Blades of
    // Ice release to fire, Frostfire's was lost, and a Dragon Talon let Fists of Fire's burst go as physical.
    world.source = CHARGE_SKILL[kind];
    dealAs(world, CHARGE_ELEMENT[kind], () => charge.release(world, target, n, dealt));
  }
  world.source = finisher;
}

/**
 * Whether a release keeps its charges (HOR-7670): D2R's "chance for finishing moves to not consume charges", Mosaic's
 * 50%, rolled for each skill's charges a finisher lets go. Here a charge-up's own fourth blow releases them too, in the
 * finisher's place (chargeUp), so it rolls as well: a kept three let go again on the next blow, as D2R's finishers
 * spend none.
 */
// Drawn from the simulation's own numbers (simRandom): an online run's replay rolls the same keeps (HOR-7090).
const keepsCharges = (world: World) => simRandom() * 100 < (world.player.chargeKeep ?? 0);

/** The skill each charge is (finish). */
const CHARGE_SKILL: Record<ChargeKind, string> = {
  tiger: 'tigerStrike',
  cobra: 'cobraStrike',
  fire: 'fistsOfFire',
  thunder: 'clawsOfThunder',
  ice: 'bladesOfIce',
  phoenix: 'royalStrike',
};
/** The elements each charge's release deals (inReach): Phoenix Strike's meteor, chain lightning and chaos ice. */
const CHARGE_HURTS: Record<ChargeKind, readonly Element[]> = {
  tiger: ['physical'],
  cobra: ['physical'],
  fire: ['fire'],
  thunder: ['lightning'],
  ice: ['cold'],
  phoenix: ['fire', 'lightning', 'cold'],
};
/** What each charge's skill deals as when it casts (its `element`), so a finisher lets it go as such. */
const CHARGE_ELEMENT: Record<ChargeKind, Element> = {
  tiger: 'physical',
  cobra: 'physical',
  fire: 'fire',
  thunder: 'lightning',
  ice: 'cold',
  phoenix: 'fire',
};

/** Tiger Strike's release: the blow hits again for what each charge adds (assassinfootimpact over the monster). */
const tigerReleaseOf = (perCharge: number, mod?: string) => (world: World, target: Enemy, charges: number) => {
  if (target.dead) return;
  // Shockwave (HOR-2581): less on the mark, and the monsters round it struck too (`mod` as it was cast).
  const wave = mod === 'shockwave';
  const others = wave ? besides(world, target, SHOCKWAVE_MOST, SHOCKWAVE_REACH) : [];
  blow(world, target, perCharge * charges * (wave ? SHOCKWAVE_MARK : 1), { knock: 30, overlay: 'assassinfootimpact' });
  for (const e of others) spill(world, e, perCharge * charges * SHOCKWAVE);
};

/**
 * Cobra Strike's release: the blow letting the charges go drains the monster for more, harder for each charge, and
 * she steals life from all it dealt, a bigger share for each charge (D2's life steal; its mana steal is left out).
 * As in D2 the killing blow steals too, but what a blow can't deal (an immune monster, life it hasn't got) heals
 * nothing.
 */
const cobraReleaseOf =
  (damage: number, steal: number, mod?: string) =>
  (world: World, target: Enemy, charges: number, dealt: number) => {
    const { player } = world;
    // `mod` as it was cast (HOR-2581). Fang (HOR-2581): the drain bites an elite or a boss harder, the rest softer; Spit: the drain on the monsters round
    // its mark too; Quick Drain: more often, each drain a full one (HOR-3518: at a third less each, it drained and
    // healed less than none).
    const full = charges / (mod === 'quickDrain' ? QUICK_DRAIN_CHARGES : 3);
    const fang = mod === 'fang' ? (target.rank === 'normal' ? FANG_REST : FANG) : 1;
    const others = mod === 'spit' ? besides(world, target, SPIT_MOST, SPIT_REACH) : [];
    const drained = dealt + blow(world, target, damage * full * fang, { overlay: 'assassinfistimpact' });
    for (const e of others) spill(world, e, damage * (charges / 3) * SPIT);
    if (drained > 0 && player.life > 0) {
      player.life = Math.min(player.maxLife, player.life + drained * steal * full);
    }
  };

/**
 * Fists of Fire's release: a fire burst around the monster and the ground burning under it. `mod` is Fists of Fire's
 * option as it was cast (HOR-2581), none for the Shadow Master's kicks, which are her own and not the skill's.
 */
const fistsReleaseOf = (damage: number, mod?: string) => (world: World, target: Enemy, charges: number) => {
  const { x, y } = target;
  const d = damage * (charges / 3);
  // Flare (HOR-2581): a wider burst, no ground; Sear: no burst, the ground under it burning harder; Embers: its bursts
  // let go blow by blow (fistsOfFire's cast), and only the ground here (HOR-3518: with none, it lost to Flare on the
  // boss, 0.90 to 0.97).
  if (mod === 'embers') {
    if (charges >= 3) spawnZone(world, x, y, 40, d / 8, 2.5, 'fistsoffirefirewall');
    return;
  }
  if (mod === 'sear') {
    spawnZone(world, x, y, 40, (d / 8) * SEAR, 2.5, 'fistsoffirefirewall');
    return;
  }
  const reach = mod === 'flare' ? FLARE_RADIUS : 80;
  damageArea(world, x, y, reach, d * (mod === 'flare' ? FLARE : 1));
  if (!spawnMissile(world, 'fistsoffireexplode', x, y)) flash(world, 0.3, x, y, (g) => g.circle(0, 0, reach).fill({ color: 0xff7020, alpha: 0.4 }));
  play('fistsOfFire.hit');
  if (charges >= 3) spawnZone(world, x, y, 40, d / 8, 2.5, 'fistsoffirefirewall');
};

/**
 * Claws of Thunder's release, D2's cumulative charges (prgstack, HOR-1259): the skill's lightning on the monster, with
 * two charges a nova out of it at full strength, and with three 16 charged bolts out of it that fly as far as her
 * Charged Bolt's and wander as they do. The monster it struck takes the lightning and the nova but no bolt: D2's
 * bolts and nova share a NextDelay of 4 frames, so the struck monster takes only the nova (the Amazon Basin).
 * One release can go more than once (a finisher letting kept charges go, Mosaic's, HOR-7670), so each takes `cast`
 * afresh: Thunderclap's doubling went onto `cast` itself, and the finishers between two casts went 2, 4, 8... times
 * (HOR-9417, about 1e24 on the training dummy).
 */
const thunderReleaseOf = (cast: number, mod?: string) => (world: World, target: Enemy, charges: number) => {
  const { x, y } = target;
  // Thunderclap (HOR-2581): all of it on the mark; Chain: arcs on in place of the nova; Static: less, its zaps let go
  // blow by blow. `mod` as it was cast; none for the Shadow Master's kicks (fistsReleaseOf).
  const damage = cast * (mod === 'thunderclap' ? THUNDERCLAP : mod === 'static' ? STATIC_RELEASE : 1);
  const nova = mod === 'chain' ? CHAIN_NOVA : mod === 'thunderclap' ? CLAP_NOVA / THUNDERCLAP : 1;
  if (!target.dead) damageEnemy(world, target, damage);
  if (mod === 'chain') {
    let at: { x: number; y: number } = target;
    for (const e of besides(world, target, CLAW_CHAIN_MOST, CLAW_CHAIN_REACH)) {
      const from = at;
      if (!spawnLightning(world, from.x, from.y, e.x, e.y)) flash(world, 0.15, 0, 0, (g) => drawBolt(g, from.x, from.y, e.x, e.y));
      damageEnemy(world, e, damage * CLAW_CHAIN);
      at = e;
    }
  }
  if (charges < 2) return;
  // Chain and Thunderclap: a weaker nova.
  spawnRing(world, x, y, THUNDER_NOVA_REACH, damage * THUNDER_NOVA_SHARE * nova, 0xcfe8ff, 'clawsofthundernova');
  if (charges < 3) return;
  for (let i = 0; i < THUNDER_BOLTS; i++) {
    const bolt = shoot(world, 'clawsOfThunder', x, y, (i / THUNDER_BOLTS) * Math.PI * 2, CHARGED_BOLT_SPEED, {
      damage: damage * THUNDER_BOLT_SHARE,
      life: CHARGED_BOLT_LIFE,
      radius: 4,
      missile: 'clawsofthunderbolt',
      onFly: jitter,
    });
    bolt.hits.add(target);
  }
};

/**
 * Blades of Ice' release, D2's cumulative charges (prgstack, HOR-1259): the skill's cold on the monster, with two
 * charges the shatter, its cold on all around, and with three ice cubes scattered round it that freeze what they
 * touch.
 */
const iceReleaseOf = (damage: number, mod?: string) => (world: World, target: Enemy, charges: number) => {
  const { x, y } = target;
  // Deep Cold (HOR-2581): all of it on the mark; Shards: ice flying out of it as well. `mod` as it was cast; none for
  // the Shadow Master's kicks (fistsReleaseOf).
  if (mod === 'deepCold') {
    if (!target.dead) damageEnemy(world, target, damage * DEEP_COLD, 1 + charges);
    spawnMissile(world, 'bladesoficeexplode', x, y);
    play('bladesOfIce.hit');
    if (charges >= 2) damageArea(world, x, y, ICE_REACH, damage * DEEP_COLD_SHATTER, 1 + charges);
    return;
  }
  // Shards: ice flying out of it, unchilling, as well.
  if (mod === 'shards') {
    for (let i = 0; i < ICE_SHARDS; i++) {
      // Shards of ice, not cold: the cold immunes about her stand in the pack it's for.
      const shard = dealAs(world, 'physical', () => shoot(world, 'bladesOfIce', x, y, (i / ICE_SHARDS) * Math.PI * 2, 420, { damage: damage * ICE_SHARD, life: 0.45, radius: 6, missile: 'royalstrikechaosice' }));
      shard.hits.add(target);
    }
  }
  if (!target.dead) damageEnemy(world, target, damage, 1 + charges);
  spawnMissile(world, 'bladesoficeexplode', x, y);
  play('bladesOfIce.hit');
  if (charges < 2) return;
  damageArea(world, x, y, ICE_REACH, damage, 1 + charges);
  if (charges < 3) return;
  for (let i = 0; i < ICE_CUBE_TRIES; i++) {
    const cx = (simRandom() * 2 - 1) * ICE_CUBE_REACH;
    const cy = (simRandom() * 2 - 1) * ICE_CUBE_REACH;
    if (cx * cx + cy * cy > ICE_CUBE_REACH * ICE_CUBE_REACH) continue;
    iceCube(world, x + cx, y + cy);
  }
};

/** One of its cubes: for its life, everything that touches it is frozen. */
function iceCube(world: World, x: number, y: number) {
  spawnMissile(world, 'bladesoficecubes', x, y, { delay: cosmeticRandom() * 0.15 });
  const until = world.time + ICE_CUBE_LIFE;
  const touch = () => {
    for (const e of enemiesWithin(world, x, y, ICE_CUBE_SIZE)) freezeMonster(world, e, ICE_FREEZE);
    if (world.time + 0.1 < until) schedule(world, 0.1, touch);
  };
  touch();
}

/**
 * Phoenix Strike's three charges, each its own: a meteor, chain lightning and chaos ice. As in D2 (no prgstack) a
 * release lets only the last charge's go (HOR-1259). A D2 player lets each go with a plain attack in turn; with no
 * plain attack to cast, each charging blow does it here (the cast).
 */
function phoenixMeteor(world: World, target: { x: number; y: number }, damage: number) {
  const { x, y } = target;
  const fall = 0.5;
  spawnMissile(world, 'royalstrikemeteorcenter', x, y);
  const drop = { x: 140, y: 400 };
  for (const name of ['royalstrikemeteortail', 'royalstrikemeteor']) {
    spawnMissile(world, name, x - drop.x, y + 44 - drop.y, { duration: fall, vx: drop.x / fall, vy: drop.y / fall, z: 100_000 });
  }
  schedule(world, fall, () => {
    damageArea(world, x, y, PHOENIX_METEOR_REACH, damage);
    if (!spawnMissile(world, 'royalstrikemeteorexplode', x, y)) {
      flash(world, 0.3, x, y, (g) => g.circle(0, 0, PHOENIX_METEOR_REACH).fill({ color: 0xff7020, alpha: 0.4 }));
    }
    play('royalStrike.travel');
    spawnZone(world, x, y, 34, damage / 10, 2, 'royalstrikemeteorfire');
  });
}

/** Its chain lightning: bolts out of the monster in a ring, each jumping on from the first monster it meets. */
function phoenixLightning(world: World, from: Enemy, damage: number) {
  for (let i = 0; i < PHOENIX_CHAINS; i++) {
    const bolt = shoot(world, 'royalStrike', from.x, from.y, (i / PHOENIX_CHAINS) * Math.PI * 2, PHOENIX_CHAIN_SPEED, {
      damage: 0,
      life: PHOENIX_CHAIN_LIFE,
      radius: 8,
      missile: 'royalstrikechainlightning',
      onFly: (w, p) => {
        const first = enemiesWithin(w, p.x, p.y, p.radius).find((e) => !p.hits.has(e));
        if (!first) return;
        p.life = 0;
        chainFrom(w, p, first, damage);
      },
    });
    // The monster it came out of takes none of them (NextDelay 4, as Claws of Thunder's bolts).
    bolt.hits.add(from);
  }
}

/** One bolt's chain: the monster it met, then on to the nearest not yet struck within its jump. */
function chainFrom(world: World, p: Projectile, first: Enemy, damage: number) {
  const hit = new Set<Enemy>(p.hits);
  let at: { x: number; y: number } = p;
  let next: Enemy | undefined = first;
  for (let i = 0; i < PHOENIX_CHAIN_HITS && next; i++) {
    const e = next;
    hit.add(e);
    const { x, y } = at;
    if (!spawnLightning(world, x, y, e.x, e.y, i * 0.05, 'royalstrikechainlightning')) flash(world, 0.18, 0, 0, (g) => drawBolt(g, x, y, e.x, e.y));
    schedule(world, i * 0.05, () => strike(world, e, damage));
    at = e;
    [next] = nearestEnemies(world, 1, PHOENIX_CHAIN_JUMP, e, hit);
  }
}

/** Its chaos ice: bolts out of the monster that swerve as they fly, freezing what they hit. */
function phoenixIce(world: World, target: Enemy, damage: number, freezeFor: number) {
  for (let i = 0; i < PHOENIX_SHARDS; i++) {
    const shard = fire(world, 'royalStrike', target.x, target.y, (i / PHOENIX_SHARDS) * Math.PI * 2, PHOENIX_ICE_SPEED, {
      damage,
      life: PHOENIX_ICE_LIFE,
      radius: 6,
      missile: 'royalstrikechaosice',
      onFly: swerve,
      onHit: (w, _p, e) => freezeMonster(w, e, freezeFor),
    });
    shard.hits.add(target);
  }
}

/** D2's chaos ice repaths every 3 frames: a new heading every 0.12 s, a little off the last. */
function swerve(_world: World, p: Projectile) {
  if (p.age < SWERVE_EVERY || p.timer > 0) return;
  p.timer = SWERVE_EVERY;
  rotateVelocity(p, (simRandom() - 0.5) * 0.5);
}
const SWERVE_EVERY = 0.12;

/**
 * A skill's freeze on a monster (missiles.txt EType frze, or cold length turned freeze): it stands frozen, a champion
 * or a boss less long (sorceress.ts FREEZE), over the difficulty's divisor, and thaws into a chill. Not a cold immune.
 */
function freezeMonster(world: World, e: Enemy, seconds: number) {
  if (e.dead || isImmune(world, e, 'cold')) return;
  // Its cold resistance shortens the freeze and the chill after (combat.ts coldLengthOn, HOR-1059).
  const held = coldLengthOn(world, e);
  const time = freezeLength(world.difficulty, seconds * FREEZE[e.rank]) * held;
  if (time <= 0) return;
  freeze(world, e, time);
  e.chilledFor = Math.max(e.chilledFor, time + chillLength(world.difficulty, 1) * held);
}

/**
 * A chill of `seconds` on a monster with no hit (Shock Web's Snare, HOR-2581), as a cold hit's (combat.ts damageEnemy):
 * shortened by the difficulty and its cold resistance, none on a cold immune.
 */
function chill(world: World, e: Enemy, seconds: number) {
  if (e.dead || isImmune(world, e, 'cold')) return;
  e.chilledFor = Math.max(e.chilledFor, chillLength(world.difficulty, seconds) * coldLengthOn(world, e));
}

/** Phoenix Strike's release: only its last charge's effect, as D2's. */
const phoenixReleaseOf = (parts: PhoenixParts, mod?: string) => (world: World, target: Enemy, charges: number) => {
  // Ember (HOR-2581): every charge a meteor (`mod` as it was cast).
  if (mod === 'ember') phoenixMeteor(world, target, parts.meteor * EMBER);
  else if (charges <= 1) phoenixMeteor(world, target, parts.meteor);
  else if (charges === 2) phoenixLightning(world, target, parts.lightning);
  else phoenixIce(world, target, parts.ice, PHOENIX_FREEZE);
};

/**
 * Phoenix Strike's Rebirth (HOR-2581): the release lets go at once what each charge it holds brings: the meteor with
 * one, the chain lightning with two, the chaos ice with three, and then the release's own, the last one's again. The
 * fourth blow lets go all four the plain skill's four blows would; a finisher with fewer up, only theirs. Without the
 * release's own (HOR-3518) a finisher with one charge up let go half the plain skill's.
 */
const rebirthOf = (parts: PhoenixParts) => (world: World, target: Enemy, charges: number) => {
  phoenixMeteor(world, target, parts.meteor * REBIRTH);
  if (charges >= 2 && !target.dead) phoenixLightning(world, target, parts.lightning * REBIRTH);
  if (charges >= 3) phoenixIce(world, target, parts.ice * REBIRTH, PHOENIX_FREEZE);
  phoenixReleaseOf(scaleParts(parts, REBIRTH))(world, target, charges);
};

/** Dragon Talon and Dragon Tail: her kick (KK) at the toughest monster in reach, `kicks` times in a row. */
function kick(world: World, kicks: number, damage: number, onLand?: (target: Enemy) => void, each?: (target: Enemy) => void) {
  const target = toughest(inReach(world, REACH + 4, heldCharges(world)));
  if (!target) return false;
  face(world, target);
  const time = CAST_TIME * 1.2 * castShare(world.player);
  for (let i = 0; i < kicks; i++) {
    schedule(world, i * time, () => {
      const t = target.dead ? toughest(inReach(world, REACH + 4, heldCharges(world))) : target;
      if (!t) return;
      face(world, t);
      animate(world, 'KK', time);
      schedule(world, time * 0.45, () => {
        if (t.dead) return;
        const dealt = blow(world, t, damage, { kick: true, knock: 18, overlay: 'assassinfootimpact' });
        each?.(t);
        // The last kick of the flurry lets her charges go.
        if (i === kicks - 1) {
          onLand?.(t);
          finish(world, t, dealt);
        }
      });
    });
  }
  return true;
}

/**
 * Dragon Flight: she is gone and at a boss nearby in a blink, else at the monster with the most round it (HOR-3411),
 * with D2's dragonflight overlay on it (skills.txt tgtoverlay; a shade where she stood without it), kicking it (KK) and
 * letting go every charge she holds, and Dragon Tail's fire bursts round it (HOR-4210). Already in reach, she just
 * kicks. Running, she only flies to one in her way, never back into the horde she's leaving (HOR-136), nor past where a
 * click walks her or a chest or an item in her way (HOR-372); with none there she kicks the toughest in reach, or waits.
 */
function flight(world: World, damage: number, fire: number, mod?: string) {
  const { player } = world;
  const dir = heading(player);
  // Hunter (HOR-2581): a boss or a champion out to further first, harder; at the rest, softer.
  const quarry = mod === 'hunter' ? toughestOf(nearestEnemies(world, Infinity, FLIGHT_HUNTER_RANGE).filter((e) => e.rank !== 'normal')) : null;
  // A boss, else the monster with the most round it (HOR-3411): the toughest sent her at a champion or the nearest
  // stray one, a pack of twenty beside it.
  const pick = (near: Enemy[]) => toughest(near.filter((e) => toughness(e) >= 2)) ?? thickest(world, near);
  const target =
    quarry ??
    (dir
      ? (pick(inPath(world, dir, reachAhead(world, dir, FLIGHT_RANGE), 40).slice(0, PACK_CANDIDATES)) ?? toughest(inReach(world, REACH + 4, heldCharges(world))))
      : pick(nearestEnemies(world, PACK_CANDIDATES, FLIGHT_RANGE)));
  if (!target) return false;
  if (mod === 'hunter') damage *= quarry ? FLIGHT_HUNTER : FLIGHT_HUNTER_REST;
  else if (mod === 'arrival') damage *= ARRIVAL_KICK;
  else if (mod === 'twinKick') damage *= TWIN_KICK;
  if (!inReach(world, REACH + 4, heldCharges(world)).includes(target)) {
    const { x, y } = player;
    const d = SimMath.hypot(target.x - x, target.y - y) || 1;
    // She lands on her side of it, just within reach.
    const stop = target.radius + player.radius + 4;
    relocate(player, target.x - ((target.x - x) / d) * stop, target.y - ((target.y - y) / d) * stop);
    if (!spawnMissile(world, 'dragonflight', target.x, target.y, { follow: target })) {
      flash(world, 0.3, x, y, (g) => g.ellipse(0, -28, 11, 30).fill({ color: 0x2a1c3a, alpha: 0.55 }));
    }
  }
  face(world, target);
  const time = CAST_TIME * 1.2 * castShare(player);
  animate(world, 'KK', time);
  schedule(world, time * 0.45, () => {
    // Struck down meanwhile: the kick goes to the toughest one beside her instead.
    const t = target.dead ? toughest(inReach(world, REACH + 4, heldCharges(world))) : target;
    if (!t) return;
    face(world, t);
    const dealt = blow(world, t, damage, { kick: true, knock: 18, overlay: 'assassinfootimpact' });
    // Dragon Tail's fire round it, as its base's kick lets it go (D2's Dragon Tail explosion, its radius).
    dealAs(world, 'fire', () => damageArea(world, t.x, t.y, DRAGON_TAIL_RADIUS, fire));
    spawnMissile(world, 'dragontail missile', t.x, t.y);
    play('fistsOfFire.hit');
    finish(world, t, dealt);
    // Arrival (HOR-2581): a shockwave round where she landed; Shadow Step: back where she flew from.
    if (mod === 'arrival') {
      const { x, y } = player;
      for (const e of besides(world, t, ARRIVAL_MOST, ARRIVAL_RADIUS)) spill(world, e, damage * (ARRIVAL / ARRIVAL_KICK));
      flash(world, 0.25, x, y, (g) => g.circle(0, 0, ARRIVAL_RADIUS).stroke({ width: 3, color: 0xc8b8ff }));
    }
    // Twin Kick: a second kick at it a moment later.
    if (mod === 'twinKick') schedule(world, time * 0.6, () => !t.dead && blow(world, t, damage, { kick: true, overlay: 'assassinfootimpact' }));
  });
  return true;
}

// ——— Traps ———

/**
 * How deep in its tree each trap's skill evolves (HOR-1213): Charged Bolt Sentry → Lightning Sentry → Death Sentry,
 * Fire Blast → Wake of Fire → Wake of Inferno, and Blade Sentinel the first of its own. Lightning Sentry stands with
 * Death Sentry at the top (HOR-5412): Death Sentry isn't a stronger Lightning Sentry but a sentry of its own beside it,
 * with half its shots (skills.txt Param1 5 against 10), about its bolt at 20 points (1-306 against 1-314) and one
 * synergy to its three (EDmgSymPerCalc), its worth in the corpses it blows up, and D2's trappers keep Lightning
 * Sentries up beside it. A rank below, every Death Sentry cast took a Lightning Sentry's place, and at Terror 100 it
 * fired 3 of its 10 shots and dealt 5% of the Trapsin's damage.
 */
const TRAP_RANK: Record<TrapKind, number> = { chargedBolt: 1, blade: 1, lightning: 3, wake: 2, death: 3, inferno: 3 };

/**
 * Whether a trap of `kind` may stand: five stand at once, as D2's (skills.txt petmax), and every trap skill she holds
 * casts on its own here, where a D2 Assassin throws only the traps she wants up. So with five standing, a trap of a
 * deeper evolution takes the place of the shallowest one standing (of those, the nearest spent), and a trap no deeper
 * than any standing waits for a free place (HOR-1213). The oldest gave way before: with her five trap skills each
 * casting every 3 s, a trap stood 3 s of its 12, and 75% of Lightning Sentry's shots were never fired.
 *
 * Every trap skill she holds has a place of its own (HOR-2661): with Faster Cast Rate, Wake of Inferno, picked before
 * Death Sentry, recharged faster than its traps spent themselves and took every place that came free (the skills cast
 * in the order they were picked), so Death Sentry beside it, as deep, cast twice a minute and Lightning Sentry once.
 * Each kind standing past the first adds a place to the five (trapPlaces), and a kind with none standing may always set
 * one down.
 *
 * Her gear lays traps on its own (gearSkills.ts: its charges, and a "+N to <skill>" of a trap she doesn't hold), so what
 * it lays (`gear`) only takes a free place, and her own takes a gear trap's place first, as gear's golems give way to
 * hers (necromancer.ts raise, HOR-3341). With HOR-4537 the Blade Fury build's +2 Inferno Sentry took her Lightning
 * Sentries' places.
 *
 * A trap goes down only where the places hold it once its displaced trap has gone (HOR-5412): the last trap of a kind
 * takes its kind's own place with it, so displacing it makes no room, and the next of the shallower rank is tried, else
 * it waits. It counted the places before the displacement, and the trap set down past them: 29 stood at once at Terror
 * 100 once placeTrap stopped retiring a second (below).
 */
function trapRoom(f: Field, kind: TrapKind, gear = false) {
  const standing = f.traps.filter((t) => !t.dying);
  // A gear trap takes a place that's free without its kind's; her own has its kind's place (HOR-2661).
  if (gear) return standing.length < trapPlaces(standing);
  const fits = (rest: readonly Trap[]) => rest.length < trapPlaces(rest, kind);
  if (fits(standing)) return true;
  const rank = TRAP_RANK[kind];
  const victims = [
    ...standing.filter((t) => t.gear),
    ...standing.filter((t) => !t.gear && TRAP_RANK[t.kind] < rank).sort((a, b) => TRAP_RANK[a.kind] - TRAP_RANK[b.kind] || a.shots - b.shots),
  ];
  const victim = victims.find((v) => fits(standing.filter((t) => t !== v)));
  if (!victim) return false;
  retire(victim);
  return true;
}

/**
 * The places traps have (HOR-2661): the five, and one more for each kind standing past the first, `incoming`'s
 * counted as standing.
 */
function trapPlaces(standing: readonly Trap[], incoming?: TrapKind) {
  const kinds = new Set(standing.map((t) => t.kind));
  if (incoming) kinds.add(incoming);
  return MAX_TRAPS + Math.max(0, kinds.size - 1);
}

/**
 * The middle of the thickest pack within THROW_RANGE (HOR-8669, the owner, 26 Nov: the skills players skip made wanted),
 * where her traps go: the pile her Mind Blast's Compel or anything else drew together, else the densest knot of the
 * field (kit.ts thickest). They went three quarters of the way to the nearest pack's middle, so a sentry's bolts and
 * a wake's waves struck the edge of whatever stood nearest, and live's T100 board took every trap skill in 0-4% of
 * runs.
 */
function pileCentre(world: World) {
  const at = thickest(world, nearestEnemies(world, PACK_CANDIDATES, THROW_RANGE));
  if (!at) return null;
  const pack = enemiesWithin(world, at.x, at.y, PACK_RADIUS);
  return { x: pack.reduce((s, e) => s + e.x, 0) / pack.length, y: pack.reduce((s, e) => s + e.y, 0) / pack.length };
}

function trapSpot(world: World, f: Field, kind: TrapKind) {
  const centre = pileCentre(world);
  if (!centre) return null;
  if (!trapRoom(f, kind, isGearCast(world.source))) return null;
  let x = centre.x + (simRandom() - 0.5) * 40;
  let y = centre.y + (simRandom() - 0.5) * 40;
  for (const t of f.traps) {
    if (t.dying || t.kind === 'blade') continue;
    const d = SimMath.hypot(t.x - x, t.y - y);
    if (d < 34) {
      const a = simRandom() * Math.PI * 2;
      x += SimMath.cos(a) * 40;
      y += SimMath.sin(a) * 40;
    }
  }
  return { x, y };
}

/**
 * Sets a trap down at (x, y): it rises (S1) and starts firing when it's up. trapRoom has made it a place, and it takes
 * nothing else's (HOR-5412). It retired the oldest standing trap of any kind on top whenever the places still read
 * full, and they did after every displacement: the shallow trap it took the place of was the last of its kind, so the
 * kinds' places (trapPlaces) shrank by one as it went. The next cast of that kind set one down again (a kind with none
 * standing has a place of its own), so the two chased each other: at Terror 100 not one trap of the 2,600 a Trapsin
 * laid in 10 minutes fired all its shots, Lightning Sentry 1.8 of its 10 and Death Sentry 2.6 of its 11. D2's sentries
 * fire every shot their skill gives them (skills.txt Param1), the trapper laying more as they're spent.
 * `tint` tells apart the sentries that share one D2 look (ours: D2 draws Lightning and Death Sentry alike).
 */
function placeTrap(world: World, f: Field, kind: TrapKind, x: number, y: number, o: Pick<Trap, 'shots' | 'every' | 'shoot'> & { tint?: number }) {
  const anims = summonLook(world, TRAP_UNIT[kind]);
  const pose = anims?.S1 ?? anims?.NU ?? null;
  const sprite = new Sprite(pose ? pose.frames[0][0] : world.art.projectiles.default);
  if (pose) sprite.anchor.set(pose.anchorX, pose.anchorY);
  else sprite.anchor.set(0.5);
  sprite.position.set(x, y);
  sprite.zIndex = y;
  sprite.tint = o.tint ?? 0xffffff;
  world.layer.addChild(sprite);
  const { player } = world;
  const trap: Trap = {
    kind,
    x,
    y,
    sprite,
    anims,
    mode: anims?.S1 ? 'S1' : 'NU',
    modeTime: 0,
    direction: d2Direction(x - player.x, y - player.y, 16),
    shots: o.shots,
    next: anims?.S1 ? duration(anims.S1) : 0.2,
    every: o.every,
    shoot: o.shoot,
    born: world.time,
    dying: false,
    dead: false,
    blade: null,
    ...(isGearCast(world.source) && { gear: true }),
  };
  f.traps.push(trap);
  return trap;
}

function duration(anim: Anim | undefined) {
  return anim ? anim.framesPerDirection / D2_FPS : 0;
}

/** A trap falls apart: its death (DT) plays, then it's gone. */
function retire(trap: Trap) {
  if (trap.dying) return;
  trap.dying = true;
  setTrapMode(trap, 'DT');
}

function setTrapMode(trap: Trap, mode: TrapMode) {
  trap.mode = mode;
  trap.modeTime = 0;
}

function updateTraps(world: World, f: Field, dt: number) {
  const { player } = world;
  // A trap is a unit of its own, as D2's (skills.txt summon, pettype assassintrap), Blade Sentinel's too: what it kills
  // is its kill, not hers, and doesn't fire her gear's kill events (World.ally, HOR-1196).
  const was = world.ally;
  world.ally = true;
  for (const trap of f.traps) {
    world.source = `${trap.kind} trap`;
    trap.modeTime += dt;
    if (trap.dying) {
      if (trap.fall) {
        const fall = trap.fall;
        trap.fall = undefined;
        dealAs(world, TRAP_ELEMENT[trap.kind], () => fall(world, trap));
      }
      const anim = trap.anims?.DT;
      const left = duration(anim) - trap.modeTime;
      if (left <= 0 || trap.sprite.destroyed) {
        trap.dead = true;
        trap.sprite.destroy();
        continue;
      }
      drawTrap(trap, anim, false);
      trap.sprite.alpha = Math.min(1, left / 0.3) * summonOpacity();
      continue;
    }
    const far = SimMath.hypot(player.x - trap.x, player.y - trap.y) > TRAP_LEASH;
    if (far || world.time - trap.born > TRAP_TIME) {
      retire(trap);
      continue;
    }
    if (trap.blade) {
      dealAs(world, TRAP_ELEMENT[trap.kind], () => bladeOn(world, trap, trap.blade!, dt));
      continue;
    }
    // Brazier (HOR-2581): at her shoulder wherever she goes.
    if (trap.ride) {
      trap.x = player.x + 22;
      trap.y = player.y - 6;
      trap.sprite.position.set(trap.x, trap.y);
    }
    if (trap.mode === 'S1' && trap.modeTime >= duration(trap.anims?.S1)) setTrapMode(trap, 'NU');
    if (trap.mode === 'S2' && trap.modeTime >= Math.max(0.3, duration(trap.anims?.S2))) setTrapMode(trap, 'NU');
    trap.next -= dt;
    if (trap.next <= 0 && trap.mode !== 'S1') {
      // It aims past what's immune to it, as a cast does (combat.ts nearestEnemies), and shoots as its element.
      dealAs(world, TRAP_ELEMENT[trap.kind], () => {
        const [target] = nearestEnemies(world, 1, SENTRY_RANGE[trap.kind], trap);
        if (!target) return;
        trap.next = trap.every;
        trap.direction = d2Direction(target.x - trap.x, target.y - trap.y, 16);
        setTrapMode(trap, 'S2');
        trap.shoot(world, trap, target);
        if (--trap.shots <= 0) retire(trap);
      });
    }
    const anim = trap.anims?.[trap.mode] ?? trap.anims?.NU;
    drawTrap(trap, anim, trap.mode === 'NU');
  }
  world.ally = was;
  if (f.traps.some((t) => t.dead)) f.traps = f.traps.filter((t) => !t.dead);
}

function drawTrap(trap: Trap, anim: Anim | undefined, loop: boolean) {
  if (trap.sprite.destroyed) return;
  // VIDEO OPTIONS' SUMMONS (HOR-8666): her sentries fade with her summons.
  trap.sprite.alpha = summonOpacity();
  if (!anim) return;
  const direction = anim.directions === 1 ? 0 : trap.direction % anim.directions;
  trap.sprite.texture = animFrame(anim, direction, trap.modeTime, D2_FPS, loop);
  trap.sprite.anchor.set(anim.anchorX, anim.anchorY);
  trap.sprite.zIndex = trap.y;
}

/** Where a sentry's shot leaves from: its top, not its feet. */
const muzzle = (trap: Trap) => ({ x: trap.x, y: trap.y - MUZZLE_RISE });

/** Charged Bolt Sentry: a burst of D2's sentry charged bolts at the monster, wandering as they go. */
function boltSentryShot(bolts: number, damage: number) {
  return (world: World, trap: Trap, target: Enemy) => {
    const from = muzzle(trap);
    const aim = SimMath.atan2(target.y - from.y, target.x - from.x);
    for (let i = 0; i < bolts; i++) {
      shoot(world, 'chargedBoltSentry', from.x, from.y, aim + (simRandom() - 0.5) * 0.9, SENTRY_BOLT_SPEED, {
        damage,
        life: SENTRY_BOLT_LIFE,
        radius: SENTRY_BOLT_RADIUS,
        missile: 'sentrychargedbolt',
        sound: 'chargedBolt',
        onFly: jitter,
      });
    }
    play('chargedBoltSentry.fire');
  };
}

/** Charged bolts veer a little every 0.08s, like D2's. */
function jitter(_world: World, p: Projectile) {
  if (p.timer > 0) return;
  p.timer = 0.08;
  rotateVelocity(p, (simRandom() - 0.5) * 1.0);
}

/** Lightning Sentry and Death Sentry: a bolt through every monster in line toward the target, out to its range. */
function lightningShot(damage: number, sound: string, turns = [0]) {
  return (world: World, trap: Trap, target: Enemy) => {
    for (const turn of turns) boltLine(world, trap, turnAbout(muzzle(trap), target, turn), damage);
    play(sound);
  };
}

/** One of a sentry's lines of lightning, toward `target`: through every monster in line, out to its range. */
function boltLine(world: World, trap: Trap, target: { x: number; y: number }, damage: number) {
  const from = muzzle(trap);
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const d = SimMath.hypot(dx, dy) || 1;
  const length = Math.max(d + 40, 260);
  const to = { x: from.x + (dx / d) * length, y: from.y + (dy / d) * length };
  if (!spawnLightning(world, from.x, from.y, to.x, to.y, 0, 'sentrylightninghit')) {
    flash(world, 0.18, 0, 0, (g) => drawBolt(g, from.x, from.y, to.x, to.y));
  }
  for (const e of enemiesWithin(world, (from.x + to.x) / 2, (from.y + to.y) / 2, length / 2 + 10)) {
    // Distance from the bolt's line.
    const t = Math.max(0, Math.min(1, ((e.x - from.x) * (to.x - from.x) + (e.y - from.y) * (to.y - from.y)) / (length * length)));
    const px = from.x + (to.x - from.x) * t;
    const py = from.y + (to.y - from.y) * t;
    if (SimMath.hypot(e.x - px, e.y - py) <= e.radius + 14) {
      strike(world, e, damage);
      spawnMissile(world, 'lightning', e.x, e.y, { follow: e });
    }
  }
}

/** Lightning Sentry's Hunter and Death Sentry's Overcharge (HOR-2581): its line at the toughest in its range. */
function aimedShot(damage: number, sound: string) {
  return (world: World, trap: Trap, nearest: Enemy) => {
    boltLine(world, trap, toughestOf(nearestEnemies(world, 60, TRAP_RANGE, trap)) ?? nearest, damage);
    play(sound);
  };
}

/** Charged Bolt Sentry's Lance (HOR-2581): one bolt straight at the monster. */
function lanceShot(damage: number) {
  return (world: World, trap: Trap, target: Enemy) => {
    const from = muzzle(trap);
    shoot(world, 'chargedBoltSentry', from.x, from.y, SimMath.atan2(target.y - from.y, target.x - from.x), 300, { damage, life: 1.3, radius: 8, missile: 'sentrychargedbolt', sound: 'chargedBolt' });
    play('chargedBoltSentry.fire');
  };
}

/** Charged Bolt Sentry's Overload (HOR-2581): a ring of charged bolts out of it as it falls. */
function boltRing(world: World, trap: Trap, damage: number) {
  const from = muzzle(trap);
  for (let i = 0; i < OVERLOAD_RING; i++) {
    shoot(world, 'chargedBoltSentry', from.x, from.y, (i / OVERLOAD_RING) * Math.PI * 2, 240, { damage, life: 1.3, radius: 6, missile: 'sentrychargedbolt', sound: 'chargedBolt', onFly: jitter });
  }
}

/** `to` turned `turn` radians about `from` (Blade Sentinel's Twin, Lightning Sentry's Fork). */
function turnAbout(from: { x: number; y: number }, to: { x: number; y: number }, turn: number) {
  if (!turn) return to;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return { x: from.x + dx * SimMath.cos(turn) - dy * SimMath.sin(turn), y: from.y + dx * SimMath.sin(turn) + dy * SimMath.cos(turn) };
}

/**
 * Wake of Fire: a wave of D2's ground fire rolling out in an arc toward the monster, burning what it passes. Its
 * flames are one wave and share what they've burnt, so a monster burns once a wave, as in D2 (HOR-204).
 */
function wakeShot(damage: number, flames: number, arc = 1.4, shared = true) {
  return (world: World, trap: Trap, target: Enemy) => {
    const aim = SimMath.atan2(target.y - trap.y, target.x - trap.x);
    const burnt = new Set<Enemy>();
    // A full circle (Ring, HOR-2581) spaces its flames all round; an arc from edge to edge.
    const full = arc >= 2 * Math.PI;
    for (let i = 0; i < flames; i++) {
      const angle = aim + (full ? i / flames : i / (flames - 1) - 0.5) * arc;
      const flame = shoot(world, 'wakeOfFireSentry', trap.x, trap.y, angle, WAKE_SPEED, { damage, life: WAKE_LIFE, radius: 16, pierce: 99, missile: 'wake of destruction' });
      if (shared) flame.hits = burnt;
    }
    play('fireTrauma.hit');
  };
}

/**
 * Wake of Inferno: D2's flamethrower, a stream of fire at the monster for 15 frames, a flame every 3. Each flame
 * deals D2's damage a frame to every monster it passes (HOR-209).
 */
function infernoShot(damage: number, sweep = 0, life = INFERNO_LIFE, turns = [0], flames = INFERNO_FLAMES) {
  return (world: World, trap: Trap, target: Enemy) => {
    const from = muzzle(trap);
    for (let i = 0; i < flames; i++) {
      schedule(world, (i * 3) / D2_FPS, () => {
        // Sweep (HOR-2581): flame by flame across the arc.
        const swing = sweep * (i / (flames - 1) - 0.5);
        const aim = SimMath.atan2(target.y - from.y, target.x - from.x) + swing + (simRandom() - 0.5) * 0.15;
        // Fan (HOR-2581): a stream either side too.
        for (const turn of turns) shoot(world, 'infernoSentry', from.x, from.y, aim + turn, INFERNO_SPEED, { damage, life, radius: 16, pierce: 99, missile: i % 2 ? 'inferno sentry 2' : 'inferno sentry 1' });
      });
    }
    play('infernoSentry.fire');
  };
}

/** Blade Sentinel: out to the pack and back to her, over and over, cutting what it passes. */
function bladeOn(world: World, trap: Trap, blade: Blade, dt: number) {
  const { player } = world;
  if (trap.mode === 'S1' && trap.modeTime < duration(trap.anims?.S1)) {
    drawTrap(trap, trap.anims?.S1, false);
    return;
  }
  if (trap.mode === 'S1') setTrapMode(trap, 'NU');
  // Orbit (HOR-2581): round her.
  const goal = blade.outward ? { x: blade.tx, y: blade.ty } : player;
  const dx = goal.x - trap.x;
  const dy = goal.y - trap.y;
  const d = SimMath.hypot(dx, dy);
  const step = blade.speed * dt;
  if (blade.orbit !== undefined) {
    blade.orbit += (blade.speed / ORBIT_RADIUS) * dt;
    trap.x = player.x + SimMath.cos(blade.orbit) * ORBIT_RADIUS;
    trap.y = player.y + SimMath.sin(blade.orbit) * ORBIT_RADIUS * 0.6;
  } else if (d <= step + 4) {
    blade.outward = !blade.outward;
    // Back at her: off again toward the nearest pack (Twin's to its side of it).
    if (blade.outward) {
      const centre = packCentre(world, THROW_RANGE);
      if (centre) {
        const to = turnAbout(player, centre, blade.turn ?? 0);
        blade.tx = to.x;
        blade.ty = to.y;
      }
    }
  } else {
    trap.x += (dx / d) * step;
    trap.y += (dy / d) * step;
  }
  trap.sprite.position.set(trap.x, trap.y);
  for (const e of enemiesWithin(world, trap.x, trap.y, 22)) {
    if ((blade.next.get(e) ?? 0) > world.time) continue;
    blade.next.set(e, world.time + 0.35);
    // Keen Edge (HOR-2581): harder on an elite or a boss, softer on the rest.
    strike(world, e, blade.damage * (blade.keen ? (e.rank === 'normal' ? SLAYER_REST : SLAYER) : 1));
    envenom(world, e);
  }
  trap.shots -= dt;
  if (trap.shots <= 0) retire(trap);
  drawTrap(trap, trap.anims?.NU, true);
}

// ——— Corpses (Death Sentry) ———

/** Notes every monster slain this frame (before the game sweeps them away) and forgets bodies that have faded. */
function collectCorpses(world: World, f: Field) {
  for (const e of world.enemies) {
    if (!e.dead || e.life > 0 || e.rank === 'breakable' || e.restInPeace || f.counted.has(e)) continue;
    f.counted.add(e);
    let body: Corpse | null = null;
    for (let i = world.corpses.length - 1; i >= 0 && i >= world.corpses.length - 40; i--) {
      const c = world.corpses[i];
      if (!c.dead && c.sprite.x === e.x && c.sprite.y === e.y) {
        body = c;
        break;
      }
    }
    f.fallen.push({ x: e.x, y: e.y, life: e.maxLife / e.toughness, at: world.time, body });
  }
  if (f.fallen.length) f.fallen = f.fallen.filter((c) => world.time - c.at < CORPSE_LIFE && (!c.body || fresh(c.body)));
}

/**
 * Death Sentry: blows up the corpse near it with the most monsters around it, for a share of the dead monster's D2
 * life (HOR-209). The probe counts its blasts apart from its bolts.
 */
function deathSentryBlast(world: World, f: Field, trap: Trap, base: number, share = 1) {
  let best: Fallen | null = null;
  let crowd = 0;
  for (const c of f.fallen) {
    if (SimMath.hypot(c.x - trap.x, c.y - trap.y) > TRAP_RANGE * 0.6) continue;
    const n = enemiesWithin(world, c.x, c.y, DEATH_CORPSE_RADIUS).length;
    if (n > crowd) {
      best = c;
      crowd = n;
    }
  }
  if (!best) return;
  const c = best;
  f.fallen.splice(f.fallen.indexOf(c), 1);
  if (c.body && !c.body.dead) {
    c.body.sprite.visible = false;
    c.body.time = Infinity;
  }
  // Nor can a Fallen Shaman raise it now (HOR-1044).
  spendRemains(world, c);
  spawnMissile(world, 'death_sentry', trap.x, trap.y, { follow: trap });
  const dealer = world.source;
  world.source = 'death trap corpse';
  // Its flat part takes what her traps' fire does (trapPower, HOR-7534), as its bolts do; its share of the corpse's life
  // the element's power alone, as Corpse Explosion's.
  dealAs(world, 'fire', () => damageArea(world, c.x, c.y, DEATH_CORPSE_RADIUS, (base * trapPower(world, 'fire') + c.life * DEATH_CORPSE_SHARE * power(world, 'fire')) * share));
  world.source = dealer;
  play('deathSentry.hit');
  const shown = spawnMissile(world, 'corpseexplosion', c.x, c.y, { direction: Math.floor(cosmeticRandom() * 4) });
  spawnMissile(world, 'deathsentryexplode', c.x, c.y, { z: c.y + 2 });
  if (!shown) flash(world, 0.3, c.x, c.y, (g) => g.circle(0, 0, DEATH_CORPSE_RADIUS).fill({ color: 0xc8401a, alpha: 0.5 }));
}

// ——— Shadow disciplines ———

/**
 * Cloak of Shadows: blinded monsters lose her: they mill about where they were blinded, as D2's Dim Vision AI has them
 * (HOR-8995, mill.ts), and don't attack until it wears off.
 */
function blind(world: World, f: Field, e: Enemy, time: number) {
  const t = time * BLIND[e.rank];
  if (t <= 0) return;
  const until = world.time + t;
  const b = f.blind.get(e);
  if (b) b.until = Math.max(b.until, until);
  else f.blind.set(e, { until, heading: e.heading, mill: newMill(world.time) });
  f.blindMarks.put(e, until);
}

function blinded(world: World, f: Field) {
  for (const [e, b] of f.blind) {
    if (e.dead || world.time >= b.until) {
      // Where it was going, unless that was gear's flee or blindness run out meanwhile (HOR-1040).
      if (!e.dead) e.heading = headingBack(world, e, b.heading);
      f.blind.delete(e);
      continue;
    }
    // In a tier's last wave a champion or a unique sees her all the same and comes at her; her cloak's Defense cut
    // holds (HOR-9420).
    if (lastWaveElite(world, e)) {
      e.heading = headingBack(world, e, b.heading);
      continue;
    }
    e.heading = mill(b.mill, e, world.time);
    e.attackCooldown = Math.max(e.attackCooldown, 0.25);
    e.skillCooldown = Math.max(e.skillCooldown, 0.25);
  }
}

function stun(world: World, f: Field, e: Enemy, time: number) {
  const t = time * STUN[e.rank];
  if (t <= 0) return;
  const until = world.time + t;
  const s = f.stunned.get(e);
  if (s) s.until = Math.max(s.until, until);
  else f.stunned.set(e, { x: e.x, y: e.y, until });
  f.stunMarks.put(e, until);
}

/** Stunned monsters stand where they were struck and don't attack. */
function holdStunned(world: World, f: Field) {
  for (const [e, s] of f.stunned) {
    if (e.dead || world.time >= s.until) {
      f.stunned.delete(e);
      continue;
    }
    e.x = s.x;
    e.y = s.y;
    e.attackCooldown = Math.max(e.attackCooldown, 0.25);
    e.skillCooldown = Math.max(e.skillCooldown, 0.25);
  }
}

/** Blade Shield: blades spin around her, cutting what comes close, and fly off at the monsters around. */
function bladeShieldOn(world: World, f: Field, dt: number) {
  const s = f.shield;
  const { player } = world;
  // Burst (HOR-2581): its blades fly out in a ring as it ends.
  if (s?.burst && s.until <= world.time) {
    s.burst = false;
    bladeRing(world, player.x, player.y, BURST_BLADES, s.throwDamage * BURST, 3);
  }
  if (!s || s.until <= world.time) return;
  s.tick -= dt;
  if (s.tick <= 0 && s.damage > 0) {
    s.tick = SHIELD_SPIN;
    for (const e of enemiesWithin(world, player.x, player.y, s.reach)) {
      strike(world, e, s.damage);
      envenom(world, e);
    }
  }
  s.throwIn -= dt;
  if (s.throwIn > 0) return;
  s.throwIn = SHIELD_THROW;
  // Hunt: at the toughest in range.
  const [t] = s.hunt ? [toughestNear(world, 300)].filter((e): e is Enemy => !!e) : nearestEnemies(world, 1, 300);
  if (!t) return;
  const angle = SimMath.atan2(t.y - (player.y - BLADE_HEIGHT), t.x - player.x) + (simRandom() - 0.5) * 0.3;
  // A strike as Blade Fury's are (HOR-2176), as its spin's cuts already were.
  fire(world, 'bladeFury', player.x, player.y - BLADE_HEIGHT, angle, 520, {
    damage: s.throwDamage,
    life: 0.7,
    radius: 6,
    // Through three, as Blade Fury's (HOR-1232).
    pierce: 3,
    missile: 'blade shield missile',
  });
}

/**
 * How far above her feet the blades leave her hands. They're aimed from there (HOR-890): aimed from her feet, a blade
 * flew this far above the line to its monster, past a small one (a Fallen's 14 and the blade's 6 just reach it) about
 * half the time.
 */
const BLADE_HEIGHT = 20;

/** Blade Fury: blades thrown one after another at the monsters around her. */
function throwBlades(world: World, count: number, damage: number, pierce: number, onFly?: (world: World, p: Projectile) => void, at?: Enemy) {
  const targets = at ? [at] : volley(nearestEnemies(world, count, TARGET_RANGE), count);
  if (!targets.length) return false;
  face(world, targets[0]);
  for (let i = 0; i < count; i++) {
    const t = targets[i % targets.length];
    schedule(world, i * 0.07, () => {
      const { player } = world;
      const aim = SimMath.atan2(t.y - (player.y - BLADE_HEIGHT), t.x - player.x) + (simRandom() - 0.5) * 0.08;
      // A weapon blow as a missile (HOR-2176): through strike(), so it crits, leeches and rolls "on striking" as
      // her arrows' kin do (strikes.ts fire), where shoot()'s plain hit took none of it.
      fire(world, 'bladeFury', player.x, player.y - BLADE_HEIGHT, aim, 560, { damage, life: 0.8, radius: 6, pierce, missile: 'bladefragment1', ...(onFly && { onFly }) });
    });
  }
  return true;
}

// ——— The Shadow Warrior and Shadow Master ———

/** Her own D2 art (classes.json, her katar loadout) for the shadows; null until loaded or if not extracted. */
let shadowLook: AnimSet | null = null;
let shadowLoading: Promise<void> | null = null;

function loadShadowLook() {
  shadowLoading ??= classManifest().then(async (manifest) => {
    const sheets = manifest?.assassin;
    if (!sheets) return;
    const sheet = (key: string) => (sheets[key] ? loadAnim(sheets[key]).catch(() => null) : Promise.resolve(null));
    const [NU, WL, A1, DT] = await Promise.all([sheet('HT1-NU'), sheet('HT1-RN'), sheet('HT1-A1'), sheet('DT')]);
    if (NU && WL && A1) shadowLook = { NU, WL, A1, ...(DT ? { DT } : {}) };
  });
  return shadowLoading;
}

/** Her sheets the shadows play (classes.json), by the mode a minion plays: as loadShadowLook takes them. */
const SHADOW_SHEETS = { NU: 'HT1-NU', WL: 'HT1-RN', A1: 'HT1-A1', DT: 'DT' };

/**
 * The shadows' look as what plays reads it: in a lockstep run her sheets' numbers whatever has loaded yet, drawn with her
 * art once it's in (classes/art.ts classLook, HOR-7090); elsewhere her art (shadowLook). Null without the three it walks,
 * stands and strikes in.
 */
function shadowAnims(): AnimSet | null {
  const look = classLook(SHADOW_SHEETS, 'assassin', SHADOW_SHEETS, () => shadowLook);
  return look?.NU && look.WL && look.A1 ? look : null;
}

/** Her shadow's colours: D2 draws the Shadow Warrior dark and smoky over her own sprites. */
const SHADOW_TINT = 0x6a5c8c;
const MASTER_TINT = 0x9a7cc0;

const SHADOW_BURSTS: Element[] = ['fire', 'lightning', 'cold'];

/**
 * D2's shadows fight with the Assassin's skills (HOR-7534): monstats.txt gives the Shadow Warrior and the Shadow Master
 * the same list, Fists of Fire, Claws of Thunder, Blades of Ice, Dragon Claw, Dragon Flight and Blade Fury, which D2's
 * Warrior uses as she has learned them. Here both use those of the list she uses, at what her own last cast of each
 * dealt (Field.kit: her levels, +skills, synergies and gear in it), the Warrior a share of it and the Master all of it.
 * They threw their own claw, every third blow a kick, the Master's kick bursting fire, lightning or ice off its blow:
 * 0.02× and 0.36× the median skill alone at Terror 1.
 */
type ShadowSkill = 'fire' | 'thunder' | 'ice' | 'claw' | 'flight' | 'flightFire' | 'blades';
/** Her cast of one of D2's shadow skills, what it deals now (shadowStrike). Not an item's, which casts with none of hers. */
function keepKit(world: World, skill: ShadowSkill, damage: number) {
  if (!castingFromGear(world)) field(world).kit[skill] = { damage, at: world.time };
}
/** Seconds a cast of hers stays in her shadows' kit: past it she no longer uses the skill. */
const KIT_FRESH = 10;
/** The share of her own skills' damage each shadow fights with. */
export const WARRIOR_SKILL_SHARE = 0.5;
export const MASTER_SKILL_SHARE = 1;
/** Her charge-ups' releases and their elements, in the order a shadow takes them in turn. */
const SHADOW_CHARGES = [
  { skill: 'fire', element: 'fire', release: fistsReleaseOf },
  { skill: 'thunder', element: 'lightning', release: thunderReleaseOf },
  { skill: 'ice', element: 'cold', release: iceReleaseOf },
] as const;
/** The blades a shadow's Blade Fury volley throws. */
const SHADOW_BLADES = 3;

/**
 * A shadow's attack. With her kit: three claw blows charging up (its own blow, D2's charge-ups' claw), then a finisher
 * of hers (Dragon Claw's two blows, or Dragon Flight's leap, kick and fire; with none its fourth blow) letting the
 * charges go as one of her charge-ups lets them go, each in turn; then, if she throws Blade Fury, a volley of its
 * blades. With none of the list (a trapper's), its own claw, every third blow a kick, the Master's bursting.
 */
function shadowStrike(master: boolean) {
  let blows = 0;
  let held = 0;
  let turn = 0;
  let volley = false;
  return (world: World, m: Minion, target: Enemy) => {
    blows++;
    const kit = field(world).kit;
    const fresh = (k: ShadowSkill) => {
      const e = kit[k];
      return e && world.time - e.at <= KIT_FRESH ? e.damage : 0;
    };
    const share = master ? MASTER_SKILL_SHARE : WARRIOR_SKILL_SHARE;
    const charges = SHADOW_CHARGES.filter((c) => fresh(c.skill) > 0);
    const finishers = (['claw', 'flight'] as const).filter((k) => fresh(k) > 0);
    const blades = fresh('blades');
    if (!charges.length && !finishers.length && !blades) {
      strike(world, target, m.damage);
      if (blows % 3 !== 0) return;
      strike(world, target, m.damage);
      spawnMissile(world, 'assassinfootimpact', target.x, target.y, { follow: target });
      if (!master) return;
      const i = (blows / 3) % 3;
      const burst = [fistsReleaseOf, thunderReleaseOf, iceReleaseOf][i];
      // Each the charge skill's element: Fists of Fire's, Claws of Thunder's, Blades of Ice's (HOR-1029). Her own, with
      // none of those skills' options (HOR-2581): Embers left her fire kick nothing.
      dealAs(world, SHADOW_BURSTS[i], () => burst(m.damage * 2)(world, target, 3));
      return;
    }
    if (volley) {
      volley = false;
      const aim = SimMath.atan2(target.y - (m.y - BLADE_HEIGHT), target.x - m.x);
      for (let i = 0; i < SHADOW_BLADES; i++) {
        const turned = aim + (i - (SHADOW_BLADES - 1) / 2) * 0.12;
        dealAs(world, 'physical', () => fire(world, 'bladeFury', m.x, m.y - BLADE_HEIGHT, turned, 560, { damage: blades * share, life: 0.8, radius: 6, pierce: 3, missile: 'bladefragment1' }));
      }
      return;
    }
    if (charges.length && held < 3) {
      dealAs(world, 'physical', () => strike(world, target, m.damage));
      held++;
      return;
    }
    const finisher = finishers.length ? finishers[turn % finishers.length] : null;
    if (finisher === 'claw') {
      dealAs(world, 'physical', () => strike(world, target, fresh('claw') * share));
      dealAs(world, 'physical', () => strike(world, target, fresh('claw') * share));
    } else if (finisher === 'flight') {
      // It leaps to its side of the monster, as her flight lands her.
      const d = SimMath.hypot(target.x - m.x, target.y - m.y) || 1;
      const stop = target.radius + m.def.radius + 4;
      m.x = target.x - ((target.x - m.x) / d) * stop;
      m.y = target.y - ((target.y - m.y) / d) * stop;
      dealAs(world, 'physical', () => strike(world, target, fresh('flight') * share));
      dealAs(world, 'fire', () => damageArea(world, target.x, target.y, DRAGON_TAIL_RADIUS, fresh('flightFire') * share));
      spawnMissile(world, 'dragontail missile', target.x, target.y);
    } else dealAs(world, 'physical', () => strike(world, target, m.damage));
    if (held > 0 && charges.length) {
      const c = charges[turn % charges.length];
      const n = held;
      dealAs(world, c.element, () => c.release(fresh(c.skill) * share)(world, target, n));
    }
    held = 0;
    turn++;
    volley = blades > 0;
  };
}

function shadowDef(world: World, level: number, master: boolean): MinionDef {
  const boost = master ? evolvedScale('shadowMaster', level) : 1;
  // Legion (HOR-2581): two, each weaker; Martyr: bursting as it falls; Stalker: after the toughest, harder.
  const mod = option(world, master ? 'shadowMaster' : 'shadowWarrior');
  const damage = mod === 'legion' ? SHADOW_LEGION : mod === 'stalker' ? STALKER : 1;
  // The Master's Martyr keeps all its life (HOR-3518): frailer, it fought less for a burst it lets go only as it falls.
  const life = mod === 'legion' ? (master ? MASTER_LEGION_LIFE : WARRIOR_LEGION_LIFE) : mod === 'martyr' && !master ? MARTYR_LIFE : 1;
  const def = shadowBase(world, level, master, boost);
  return {
    ...def,
    // What it does is fixed as it rises: a change of option sends it back for the next cast to raise anew (shadow).
    mod: mod ?? null,
    life: def.life * life,
    damage: def.damage * damage,
    // Stalker: the toughest it can hurt, passing by what's immune to its blows as the nearest is (minions.ts pickTarget).
    ...(mod === 'stalker' && { pick: (w: World) => toughestOf(enemiesWithin(w, w.player.x, w.player.y, STALKER_REACH).filter((e) => !isImmune(w, e, 'physical'))) }),
    ...(mod === 'martyr' && { onDeath: (w: World, m: Minion) => martyr(w, m, master) }),
  };
}

/** A shadow as its skill makes it, before a modifier. */
function shadowBase(world: World, level: number, master: boolean, boost: number): MinionDef {
  return {
    group: 'shadow',
    anims: shadowAnims(),
    // Her own run is its walk (shadowLook): it keeps her stride.
    stride: RUN_STRIDE.assassin,
    life: (master ? masterLife(petLevel(world)) : warriorLife(petLevel(world), level)) * boost,
    speed: master ? 260 : 230,
    radius: 12,
    damage: master ? masterHit(world, level) : warriorHit(world, level),
    attackRate: master ? MASTER_ATTACK : WARRIOR_ATTACK,
    reach: 26,
    strike: shadowStrike(master),
    tint: master ? MASTER_TINT : SHADOW_TINT,
    // Smoky, a little see-through, drawn so each frame under VIDEO OPTIONS' SUMMONS (minions.ts show, HOR-8666).
    alpha: 0.85,
    sound: 'shadowWarrior',
    passesHero: true,
  };
}

/**
 * Summons her shadow if none stands, or keeps the one standing up to date. True when one appeared. In a page it waits
 * for her art (shadowLook), which it walks in; with no page (the balance harness in Node, the archetype ladder) no art
 * ever comes, so it stands without, as every other summon does there (HOR-1174: no shadow ever stood in Node, so the
 * harness and the ladder counted none of an Assassin's Shadow Warrior or Shadow Master).
 */
function shadow(world: World, level: number, master: boolean) {
  field(world);
  // A lockstep run's shadow stands by her sheets' numbers from the first cast: waiting on her art, it stood a tick sooner
  // or later where the art was in sooner or later (a page that had played an Assassin before), and the run parted from
  // its replay (HOR-7090).
  if (lockstepTimed() ? !shadowAnims() : !shadowLook && typeof document !== 'undefined') return false;
  const def = shadowDef(world, level, master);
  // A shadow keeps the option it rose under (its Stalker's hunt, its Martyr's burst, Legion's share): those raised under
  // another than the one on now go, and this cast raises the first of the new (HOR-2581).
  retireStale(world, 'shadow', def.mod);
  const standing = minionsOf(world, 'shadow');
  const same = standing.filter((m) => m.def.tint === def.tint);
  for (const m of same) refreshMinion(m, { life: def.life, damage: def.damage });
  // Legion (HOR-2581): two stand, one more each cast till they do.
  if (same.length >= (def.mod === 'legion' ? 2 : 1)) return false;
  // The Master takes the Warrior's place.
  for (const m of standing) if (m.def.tint !== def.tint) m.left = 0;
  const { player } = world;
  const x = player.x - player.facingX * 40;
  const y = player.y - player.facingY * 40;
  const m = spawnMinion(world, def, x, y);
  m.sprite.alpha = (def.alpha ?? 1) * summonOpacity();
  spawnMissile(world, 'shadowwarriorappear', x, y);
  return true;
}

// ——— Skill modifiers (HOR-2581, skillModTable.ts): what her options' own code reads ———

/** The option the hero has on for `skill`, if any. */
// A proc or a charge casts with none of her options (HOR-5261), a "+N" line of her own skill with hers (HOR-9296, castOption).
const option = (world: World, skill: string) => castOption(world, skill);

// Her traps deal as '<kind> trap' (updateTraps), Death Sentry's corpses as 'death trap corpse': each its skill's.
const TRAP_SKILL: Record<TrapKind, string> = {
  chargedBolt: 'chargedBoltSentry',
  lightning: 'lightningSentry',
  death: 'deathSentry',
  wake: 'wakeOfFireSentry',
  inferno: 'infernoSentry',
  blade: 'bladeSentinel',
};
for (const [kind, skill] of Object.entries(TRAP_SKILL)) MOD_SOURCES[`${kind} trap`] = skill;
MOD_SOURCES['death trap corpse'] = 'deathSentry';

/** Fire Blast's Cluster, Napalm and Sticky. */
const CLUSTER_BLAST = 0.7;
const CLUSTER_BOMBS = 3;
const CLUSTER_SHARE = 0.45;
const CLUSTER_RADIUS = 30;
const CLUSTER_REACH = 70;
const NAPALM_BLAST = 0.6;
const NAPALM = 0.5;
const NAPALM_TIME = 2;
const STICKY = 2;
const STICKY_RADIUS = BLAST_RADIUS;
const STICKY_FUSE = 0.8;
/** Shock Web's Wide Net, Creeping and Snare. */
const WIDE_NET_MORE = 2;
const WIDE_NET = 0.8;
const WIDE_NET_SPREAD = 1.3;
const CREEP_SPEED = 30;
const CREEP_STEER = 0.1;
// 1.5 while a web drifted off the pack; on it all its life, 1.5 played 1.35 times the skill alone on the mods ladder.
const CREEP = 1.2;
const SNARE = 1.1;
const SNARE_RADIUS = 40;
const SNARE_CHILL = 1;
/** Charged Bolt Sentry's Legion, Overload and Lance. */
const LEGION_SHARE = 0.8;
const OVERLOAD_BURSTS = 5;
const OVERLOAD_RING = 16;
const OVERLOAD_RING_SHARE = 0.1;
const LANCE = 4;
/** Blade Sentinel's Twin, Orbit and Keen Edge: Twin's second blade flies this far (radians) off the first's line. */
const TWIN_TURN = 0.5;
const TWIN = 0.95;
const ORBIT_RADIUS = 80;
const ORBIT = 1.2;
/** Tiger Strike's Shockwave, Pounce and Patience; Cobra Strike's Spit, Quick Drain and Fang. */
const SHOCKWAVE_MARK = 0.7;
const SHOCKWAVE = 0.42;
const SHOCKWAVE_MOST = 4;
const SHOCKWAVE_REACH = 90;
const POUNCE = 0.78;
const PATIENCE = 6;
const SPIT = 0.25;
const SPIT_MOST = 4;
const SPIT_REACH = 80;
/** Quick Drain's charges: it drains every third blow. */
const QUICK_DRAIN_CHARGES = 2;
const FANG = 1.8;
const FANG_REST = 0.6;
/** Fists of Fire's Flare, Embers and Sear. */
const FLARE_RADIUS = 160;
const FLARE = 0.8;
const EMBERS = 0.35;
const SEAR = 2.6;
/** Dragon Talon's Sweep, Frost Heel and Crack; Dragon Claw's Cleave and Slayer. */
const SWEEP = 0.12;
const EMBER_HEEL = 0.75;
const CRACK_KICK = 0.85;
const CRACK = 0.08;
const CRACK_MOST = 5;
const CRACK_TIME = 4;
const CLAW_CLEAVE = 0.015;
const STORM_CLAW = 0.75;
const SLAYER = 1.2;
const SLAYER_REST = 0.6;
/** Psychic Hammer's Quake, Echo and Maul. */
const QUAKE = 0.15;
const QUAKE_RADIUS = 60;
const ECHO = 0.7;
const ECHO_AGAIN = 0.4;
const ECHO_DELAY = 0.4;
const MAUL = 1.1;
/** Cloak of Shadows' Night and Mark. */
const NIGHT_REACH = 1.6;
const NIGHT_TIME = 0.6;
const MARK = 2;
/** The shadows' Legion, Martyr and Stalker. */
const SHADOW_LEGION = 0.6;
const WARRIOR_LEGION_LIFE = 0.6;
const MASTER_LEGION_LIFE = 0.5;
const MARTYR_LIFE = 0.7;
const MARTYR_BLOWS = 4;
const MARTYR_RADIUS = 90;
const STALKER = 1.35;
const STALKER_REACH = 400;
/** Wake of Fire's Ring, Overload and Tight Wave. */
const RING_FLAMES = 14;
const RING = 0.65;
const WAKE_OVERLOAD_WAVES = 4;
const WAKE_NOVA = 0.5;
const NOVA_RADIUS = 150;
const TIGHT = 0.45;
const TIGHT_SPREAD = 0.12;
/** Wake of Inferno's Sweep, Brazier and Blowtorch. */
const INFERNO_FAN = 0.37;
const FAN_TURNS = [-0.2, 0, 0.2];
const BRAZIER = 1;
const BLOWTORCH = 1;
const BLOWTORCH_LIFE = 0.4;
/** Lightning Sentry's Fork, Overload and Hunter; Death Sentry's Chain Blast, Pyre and Overcharge. */
const SENTRY_FORK = 0.31;
const SENTRY_FORK_ANGLE = 0.35;
const LIGHTNING_OVERLOAD_SHOTS = 10;
const LIGHTNING_NOVA = 0.3;
const HUNTER = 0.95;
const CHAIN_BLAST = 0.6;
const PYRE_SHOTS = 4;
const PYRE = 0.6;
const OVERCHARGE = 1.15;
/** Blade Fury's Fan, Return and Cleaver; Blade Shield's Storm, Burst and Hunt. */
const HAIL_BLADES = 10;
const HAIL = 0.62;
/** Blade Fury's Return: each hit's share of the blade, Lacerator's Return's (barbarian.ts LACERATOR_RETURN). */
const RETURN = 0.42;
const RETURN_AT = 0.3;
const BULLSEYE = 1.12;
const STORM = 0.55;
const STORM_REACH = 128;
const BURST_TIME = 7;
const BURST_BLADES = 24;
const BURST = 1.2;
const HUNT = 1.2;
/** Phoenix Strike's Tempest, Rebirth and Ember. */
const TEMPEST = 0.85;
const REBIRTH = 1.1;
const EMBER = 0.4;
/** Claws of Thunder's Chain, Static and Thunderclap. */
const CLAW_CHAIN = 0.9;
const CLAW_CHAIN_MOST = 6;
const CLAW_CHAIN_REACH = 200;
const STATIC_ZAP = 0.2;
// HOR-3518: 0.9 lost in packs and on one monster alike (0.95-0.97 on the mods ladder).
const STATIC_RELEASE = 1;
const STATIC_REACH = 160;
const THUNDERCLAP = 2;
const CHAIN_NOVA = 0.8;
const CLAP_NOVA = 0.5;
/** Blades of Ice's Frost Nova and Deep Freeze. */
const ICE_SHARDS = 8;
const ICE_SHARD = 0.7;
const DEEP_COLD = 1.8;
const DEEP_COLD_SHATTER = 0.65;
const ICE_FROSTFIRE = 0.9;
/** Dragon Tail's Wide Tail, Launch and Focused Tail. */
const WIDE_TAIL_RADIUS = 162;
const WIDE_TAIL = 0.95;
// HOR-3518: its burst was 0.7 and its burn 0.6, a weaker Focused Tail (0.82-0.88 on the horde, 1.15 on the boss).
const SEARING_FIRE = 1;
const SEARING = 0.25;
const SEARING_RADIUS = 30;
const SEARING_TIME = 2;
const FOCUSED_TAIL_RADIUS = 45;
const FOCUSED_TAIL = 1.7;
/** Dragon Tail's fire's reach round its mark, and Dragon Flight's. */
const DRAGON_TAIL_RADIUS = 90;
/** Dragon Flight's Arrival, Shadow Step and Hunter. */
const ARRIVAL_KICK = 0.8;
const ARRIVAL = 0.09;
const ARRIVAL_RADIUS = 100;
const ARRIVAL_MOST = 4;
// HOR-3518: 0.49 a kick was one kick in two halves, nothing gained.
const TWIN_KICK = 0.55;
const FLIGHT_HUNTER = 1.3;
const FLIGHT_HUNTER_REST = 0.9;
const FLIGHT_HUNTER_RANGE = 450;
/** Mind Blast's Wide Mind, Echo and Focus. */
/** Mind Blast's Compel: its blast's share. */
const COMPEL = 0.75;
const MIND_ECHO = 0.66;
const MIND_ECHO_AGAIN = 0.5;
const FOCUS_RADIUS = 55;
const FOCUS = 1.7;

/** The toughest monster within `range` of her, if any. */
const toughestNear = (world: World, range: number) => toughestOf(nearestEnemies(world, 60, range));

/** Up to `most` monsters within `reach` of `e`, nearest first, never `e`. */
const besides = (world: World, e: Enemy, most: number, reach: number) => nearestEnemies(world, most, reach, e, new Set([e]));

/**
 * The BESIDE nearest monsters to the one she struck, in reach of her (Sweep, Cleave): so few that a pack round a
 * single-target blow can't make it an area skill.
 */
const beside = (world: World, e: Enemy) => besides(world, e, BESIDE, REACH + 30);
const BESIDE = 2;

/**
 * Physical damage of hers on `e` that isn't a weapon blow: what a modifier spills onto the others. No crit, Crushing
 * Blow, Open Wounds or procs (strikes.ts strike): a share of each monster's life on every spill made a few percent of a
 * claw blow an area skill.
 */
const spill = (world: World, e: Enemy, damage: number) => dealAs(world, 'physical', () => damageEnemy(world, e, damage));

/** Dragon Talon's Crack: its mark takes CRACK more for each kick within CRACK_TIME, up to CRACK_MOST. */
const cracks = new WeakMap<Enemy, { stacks: number; until: number }>();
function crack(world: World, e: Enemy) {
  const was = cracks.get(e);
  const stacks = Math.min(CRACK_MOST, (was && was.until > world.time ? was.stacks : 0) + 1);
  cracks.set(e, { stacks, until: world.time + CRACK_TIME });
  curse(world, e, CRACK * stacks, CRACK_TIME, undefined, 'crack');
}

/** A ring of `count` blades out of (x, y) (Blade Fury's Fan, Blade Shield's Burst). */
function bladeRing(world: World, x: number, y: number, count: number, damage: number, pierce: number) {
  for (let i = 0; i < count; i++) {
    fire(world, 'bladeFury', x, y - BLADE_HEIGHT, (i / count) * Math.PI * 2, 560, { damage, life: 0.8, radius: 6, pierce, missile: 'bladefragment1' });
  }
}

/** Blade Fury's Return: out a third as far, then back, through every monster both ways, as Lacerator's axes go. */
function comeBackThrough(_world: World, p: Projectile) {
  if (p.timer === -Infinity || p.age < RETURN_AT) return;
  p.vx = -p.vx;
  p.vy = -p.vy;
  p.hits.clear();
  p.life = Math.min(p.life, p.age);
  p.timer = -Infinity;
}

/** A nova of `element` round (x, y) as a trap falls (Overload): `damage` to all within NOVA_RADIUS. */
function trapNova(world: World, x: number, y: number, damage: number, color: number) {
  damageArea(world, x, y, NOVA_RADIUS, damage);
  flash(world, 0.3, x, y, (g) => g.circle(0, 0, NOVA_RADIUS).stroke({ width: 3, color }));
}

/** Martyr (HOR-2581): a shadow slain bursts: the Warrior's blows on all round it, the Master's three bursts at once. */
function martyr(world: World, m: Minion, master: boolean) {
  const [near] = nearestEnemies(world, 1, MARTYR_RADIUS, m);
  if (!master) {
    for (const e of enemiesWithin(world, m.x, m.y, MARTYR_RADIUS)) spill(world, e, m.damage * MARTYR_BLOWS);
    spawnMissile(world, 'assassinfootimpact', m.x, m.y);
    return;
  }
  if (!near) return;
  // Her own bursts, with none of the charge skills' options (shadowStrike).
  [fistsReleaseOf, thunderReleaseOf, iceReleaseOf].forEach((burst, i) => dealAs(world, SHADOW_BURSTS[i], () => burst(m.damage * 2)(world, near, 3)));
}

// ——— The class ———

export const assassin = defineClass({
  id: 'assassin',
  name: 'Assassin',
  token: 'AI',
  // Her katar (classes.json's HT1 loadout), as every Assassin starts.
  weaponClass: 'HT1',
  modes: { idle: 'NU', run: 'RN', cast: 'SC', death: 'DT' },
  // Her second claw blow (A2), Dragon Claw's swipe (S4) and Weapon Block's parry (BL); kicks (KK) and trap throws (S2)
  // come with their skills.
  extraModes: ['A2', 'S4', 'BL'],
  castTime: CAST_TIME,
  units: ['chargeBoltSentry', 'wakeOfDestruction', 'bladeCreeper'],
  soundRules: {
    'assassin.claw': { max: 2, gap: 0.08 },
    'assassin.kick': { max: 2, gap: 0.08 },
    'tigerStrike.charge': { max: 1, gap: 0.2 },
    'royalStrike.charge': { max: 1, gap: 0.2 },
    'chargedBoltSentry.fire': { max: 2, gap: 0.2, duration: 0.9 },
    'lightningSentry.fire': { max: 2, gap: 0.15, duration: 0.6 },
    'deathSentry.fire': { max: 2, gap: 0.15, duration: 0.6 },
    'deathSentry.hit': { max: 2, gap: 0.1 },
    'infernoSentry.fire': { max: 2, gap: 0.2, duration: 0.6 },
    'bladeSentinel.travel': { max: 1, duration: 1.5 },
    'shockField.travel': { max: 1, duration: 1.2 },
    'bladeFury.travel': { max: 2, gap: 0.08 },
    'bladeFury.hit': { max: 2, gap: 0.1 },
    'fireTrauma.hit': { max: 2, gap: 0.1 },
    'fistsOfFire.hit': { max: 1, gap: 0.15 },
    'bladesOfIce.hit': { max: 1, gap: 0.15 },
    'chargeBoltSentry.death': { max: 1, gap: 0.3 },
    'bladeCreeper.death': { max: 1, gap: 0.3 },
    'shadowWarrior.attack': { max: 1, gap: 0.2 },
    'shadowWarrior.hit': { max: 1, gap: 0.4 },
    'cloakOfShadows.cast': { max: 1, jitter: 0 },
    'mindBlast.cast': { max: 1, jitter: 0 },
  },

  skills: {
    // ——— Traps ———
    // skills.txt's Fire Trauma: bombs lobbed into the packs (D2's 'bomb in air'), bursting as they land.
    fireTrauma: {
      name: 'Fire Blast',
      element: 'fire',
      tree: 1,
      maxLevel: 8,
      synergies: [
        { from: 'shockField', perLevel: 9 },
        { from: 'chargedBoltSentry', perLevel: 9 },
        { from: 'wakeOfFireSentry', perLevel: 9 },
        { from: 'lightningSentry', perLevel: 9 },
        { from: 'infernoSentry', perLevel: 9 },
        { from: 'deathSentry', perLevel: 9 },
      ],
      mode: 'S2',
      evolution: { passive: 'fcr', into: 'wakeOfFireSentry' },
      cooldown: decay(1, 0.93),
      describe: (l) => `Throws a fire bomb at the nearest monster. It bursts for ${firePaced(blastDamage(l))} fire damage around it.`,
      // A bomb at the nearest monster; the others in its burst come on top.
      damage: (w, l) => ({ min: blastHit(w, l), per: 'a bomb' }),
      cast(world, l) {
        field(world);
        // Sticky (HOR-2581): at the toughest in range, bursting on it a moment later; Cluster: bomblets round the
        // burst; Napalm: burning ground where it lands.
        const mod = option(world, 'fireTrauma');
        const t = mod === 'sticky' ? toughestNear(world, TARGET_RANGE) : nearestEnemies(world, 1, TARGET_RANGE)[0];
        if (!t) return false;
        const damage = blastHit(world, l);
        const burst = (x: number, y: number, radius: number, dealt: number) => {
          damageArea(world, x, y, radius, dealt);
          if (!spawnMissile(world, 'bomb explosion', x, y)) flash(world, 0.3, x, y, (g) => g.circle(0, 0, radius).fill({ color: 0xff7020, alpha: 0.4 }));
          play('fireTrauma.hit');
        };
        if (mod === 'sticky') {
          // Slain meanwhile, it bursts where its mark fell: the recharge it costs is paid either way.
          lob(world, t.x, t.y, 'bomb in air', () => schedule(world, STICKY_FUSE, () => burst(t.x, t.y, STICKY_RADIUS, damage * STICKY)));
          return true;
        }
        lob(world, t.x + (simRandom() - 0.5) * 20, t.y + (simRandom() - 0.5) * 20, 'bomb in air', (x, y) => {
          burst(x, y, BLAST_RADIUS, damage * (mod === 'cluster' ? CLUSTER_BLAST : mod === 'napalm' ? NAPALM_BLAST : 1));
          if (mod === 'napalm') spawnZone(world, x, y, BLAST_RADIUS * 0.8, (damage * NAPALM * ZONE_TICK) / NAPALM_TIME, NAPALM_TIME, 'fistsoffirefirewall');
          if (mod === 'cluster') {
            for (let i = 0; i < CLUSTER_BOMBS; i++) {
              const a = (i / CLUSTER_BOMBS + simRandom() * 0.2) * Math.PI * 2;
              const bx = x + SimMath.cos(a) * CLUSTER_REACH;
              const by = y + SimMath.sin(a) * CLUSTER_REACH;
              schedule(world, 0.3, () => burst(bx, by, CLUSTER_RADIUS, damage * CLUSTER_SHARE));
            }
          }
        });
        return true;
      },
    },
    // skills.txt's Shock Field: caltrops thrown in a spread over the nearest pack, each a web of sparks for a while.
    shockField: {
      name: 'Shock Web',
      element: 'lightning',
      tree: 1,
      maxLevel: 8,
      synergies: [
        { from: 'chargedBoltSentry', perLevel: 11 },
        { from: 'lightningSentry', perLevel: 11 },
        { from: 'deathSentry', perLevel: 11 },
      ],
      mode: 'S2',
      cooldown: decay(3.2, 0.94),
      describe: (l, c = l) => `${plural(webCount(c), 'web')} of lightning shock the thickest pack for ${trapPaced(webDamage(l))} damage 4 times a second for ${webTime(c).toFixed(1)}s.`,
      // A monster standing in one of its webs, sparked for as long as it lasts.
      damage: (w, l) => ({ min: webHit(w, l), hits: Math.round(webTime(l) / ZONE_TICK), per: 'a hit of a web' }),
      cast(world, l) {
        // Snare (HOR-2581): one wider web under the toughest; Wide Net: more webs, wider, each less; Creeping: they
        // crawl toward the nearest monster.
        const mod = option(world, 'shockField');
        const damage = webHit(world, l);
        if (mod === 'snare') {
          const t = toughestNear(world, THROW_RANGE);
          if (!t) return false;
          lob(world, t.x, t.y, 'shock field in air', (x, y) => {
            const web = spawnZone(world, x, y, SNARE_RADIUS, damage * webCount(l) * SNARE, webTime(l), 'shock field on ground');
            // Chilling all it holds for as long as they stand in it, not only as each walks in.
            const hold = () => {
              if (web.dead) return;
              for (const e of enemiesWithin(world, web.x, web.y, web.radius)) chill(world, e, SNARE_CHILL);
              schedule(world, ZONE_TICK, hold);
            };
            hold();
          });
          return true;
        }
        // Over the thickest pack in reach, as her traps go (HOR-8669, pileCentre).
        const centre = pileCentre(world);
        if (!centre) return false;
        const wide = mod === 'wideNet';
        const n = webCount(l) + (wide ? WIDE_NET_MORE : 0);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + simRandom();
          const r = n === 1 ? 0 : (36 + simRandom() * 20) * (wide ? WIDE_NET_SPREAD : 1);
          lob(world, centre.x + SimMath.cos(a) * r, centre.y + SimMath.sin(a) * r * 0.6, 'shock field in air', (x, y) => {
            const web = spawnZone(world, x, y, 28, damage * (wide ? WIDE_NET : mod === 'creeping' ? CREEP : 1), webTime(l), 'shock field on ground');
            if (mod === 'creeping') creep(world, web);
          });
        }
        return true;
      },
    },
    // A sentry that fires bursts of charged bolts at whatever comes near, a set number of times.
    chargedBoltSentry: {
      name: 'Charged Bolt Sentry',
      element: 'lightning',
      tree: 1,
      maxLevel: 8,
      synergies: [
        { from: 'fireTrauma', perLevel: 6 },
        { from: 'lightningSentry', perLevel: 6 },
        { from: 'deathSentry', perLevel: 6 },
      ],
      mode: 'S2',
      evolution: { passive: 'fcr', into: 'lightningSentry' },
      cooldown: chargedSentryCooldown,
      describe: (l) =>
        `A sentry in the thickest pack fires ${BOLT_SENTRY_SHOTS} or more bursts of ${BOLT_SENTRY_BOLTS} or more bolts of ${trapPaced(boltSentryDamage(l))} damage.`,
      // Every bolt of its bursts, and no more than MAX_TRAPS sentries firing at once.
      damage: (w, l) => ({
        min: boltSentryHit(w, l),
        hits: BOLT_SENTRY_SHOTS * BOLT_SENTRY_BOLTS,
        per: 'a bolt',
        most: (MAX_TRAPS * BOLT_SENTRY_BOLTS) / SENTRY_EVERY,
      }),
      cast(world, l) {
        const f = field(world);
        const spot = trapSpot(world, f, 'chargedBolt');
        if (!spot) return false;
        const damage = boltSentryHit(world, l);
        // Legion (HOR-2581): two sentries, each weaker; Overload: fewer bursts, then a ring as it falls; Lance: one
        // straight bolt a burst.
        const mod = option(world, 'chargedBoltSentry');
        const shoot = mod === 'lance' ? lanceShot(damage * LANCE) : boltSentryShot(boltSentryBolts(world), damage * (mod === 'legion' ? LEGION_SHARE : 1));
        // Lightning Sentry's points add bursts, Shock Web's bolts (HOR-4195); Overload's as many, then its ring.
        const shots = boltSentryShots(world) + (mod === 'overload' ? OVERLOAD_BURSTS - BOLT_SENTRY_SHOTS : 0);
        const trap = placeTrap(world, f, 'chargedBolt', spot.x, spot.y, { shots, every: SENTRY_EVERY, shoot });
        if (mod === 'overload') trap.fall = (w, t) => boltRing(w, t, damage * OVERLOAD_RING_SHARE);
        const second = mod === 'legion' ? trapSpot(world, f, 'chargedBolt') : null;
        if (second) placeTrap(world, f, 'chargedBolt', second.x, second.y, { shots, every: SENTRY_EVERY, shoot });
        return true;
      },
    },
    // D2's blade creeper: a spinning blade that shuttles between her and the pack for a while.
    bladeSentinel: {
      name: 'Blade Sentinel',
      element: 'physical',
      tree: 1,
      maxLevel: 8,
      // D2's blades have none (HOR-9425, players' ask, the owner's 14 Dec call): each blade grows with the other two, at
      // BLADE_SYNERGY of D2's percent a point, as her sentries do with theirs.
      synergies: [
        { from: 'bladeFury', perLevel: BLADE_SYNERGY },
        { from: 'bladeShield', perLevel: BLADE_SYNERGY },
      ],
      mode: 'S2',
      evolution: { passive: 'quickness', into: 'bladeFury' },
      cooldown: decay(3, 0.94),
      describe: (l, c = l) => `A spinning blade patrols between you and the nearest pack for ${sentinelTime(c).toFixed(1)}s, ${sentinelDamage(l)} damage a cut.`,
      // A cut each round trip to the pack for as long as it lasts, and no more than MAX_TRAPS blades out at once.
      damage: (w, l) => ({
        min: sentinelHit(w, l),
        hits: Math.max(1, Math.round(sentinelTime(l) / SENTINEL_TRIP)),
        per: 'a cut',
        crits: true,
        most: MAX_TRAPS / SENTINEL_TRIP,
      }),
      cast(world, l) {
        const f = field(world);
        if (!trapRoom(f, 'blade', isGearCast(world.source))) return false;
        const centre = packCentre(world, THROW_RANGE);
        if (!centre) return false;
        const { player } = world;
        // Twin (HOR-2581): two blades, each less; Orbit: round her; Keen Edge: harder on elites and bosses.
        const mod = option(world, 'bladeSentinel');
        const share = mod === 'twin' ? TWIN : mod === 'orbit' ? ORBIT : 1;
        for (const [i, turn] of (mod === 'twin' ? [0, TWIN_TURN] : [0]).entries()) {
          // The second takes a trap's place as the first did, or waits with it (trapRoom): never a deeper trap's.
          if (i > 0 && !trapRoom(f, 'blade', isGearCast(world.source))) break;
          const to = turnAbout(player, centre, turn);
          const trap = placeTrap(world, f, 'blade', player.x, player.y, { shots: sentinelTime(l), every: 1, shoot: () => {} });
          trap.blade = { tx: to.x, ty: to.y, outward: true, speed: SENTINEL_SPEED, damage: sentinelHit(world, l) * share, next: new Map(), turn, ...(mod === 'orbit' && { orbit: 0 }), ...(mod === 'keenEdge' && { keen: true }) };
        }
        return true;
      },
    },

    // ——— Martial arts ———
    // Claw blows that charge up; the release hits the monster again, up to three times as hard.
    tigerStrike: {
      growth: punchDamage,
      name: 'Tiger Strike',
      element: 'physical',
      tree: 3,
      maxLevel: 8,
      mode: 'A1',
      evolution: { passive: 'venom', into: 'royalStrike' },
      cooldown: decay(0.7, 0.94),
      describe: (l, c = l) =>
        `Claws the toughest in reach with your weapon. Every fourth blow releases 3 charges of +${Math.round(tigerCharge(c) * 100)}%.`,
      // The blow, and a quarter of the release every fourth one lets go (HOR-1098).
      damage: (w, l) => ({ min: tigerHit(w, l), per: 'a blow', crits: true, around: releaseShare(3 * tigerHit(w, l) * tigerChargeAt(w, l), 0, w.player.chargeKeep) }),
      cast(world, l) {
        // Pounce (HOR-2581): half lightning, at less, which still deals the boss 1.03-1.06 times the plain skill's on the
        // mods ladder (HOR-3518); Patience: more charges held.
        const mod = option(world, 'tigerStrike');
        const damage = tigerHit(world, l) * (mod === 'pounce' ? POUNCE : 1);
        return chargeUp(world, 'tiger', damage, tigerReleaseOf(damage * tigerChargeAt(world, l), mod), undefined, mod === 'patience' ? PATIENCE : 3);
      },
    },
    // Claw blows that charge up; the blow letting them go drains the monster and heals her for part of it (life steal).
    cobraStrike: {
      growth: cobraDamage,
      name: 'Cobra Strike',
      element: 'physical',
      tree: 3,
      maxLevel: 8,
      mode: 'A1',
      cooldown: decay(0.7, 0.94),
      describe: (l, c = l) =>
        `Claws the toughest in reach with your weapon. Every fourth blow drains ${Math.round((cobraDrain(l) / cobraDamage(l)) * 100)}% of it more, healing ${Math.round(cobraSteal(c) * 100)}%.`,
      // The blow, and a quarter of the drain every fourth one lets go (HOR-1098).
      damage: (w, l) => ({ min: cobraDamage(l) * cobraPower(w, l), per: 'a blow', crits: true, around: releaseShare(cobraDrain(l) * cobraPower(w, l), 0, w.player.chargeKeep) }),
      cast(world, l) {
        const p = cobraPower(world, l);
        const mod = option(world, 'cobraStrike');
        return chargeUp(world, 'cobra', cobraDamage(l) * p, cobraReleaseOf(cobraDrain(l) * p, cobraSteal(l), mod), undefined, mod === 'quickDrain' ? QUICK_DRAIN_CHARGES : 3);
      },
    },
    // Claw blows that charge up with fire; the release bursts in flame and sets the ground burning.
    fistsOfFire: {
      growth: fistsDamage,
      name: 'Fists of Fire',
      element: 'fire',
      tree: 3,
      maxLevel: 8,
      synergies: [{ from: 'royalStrike', perLevel: 12 }],
      partColumns: { fire: 'fistsOfFire.release' },
      mode: 'A1',
      evolution: { passive: 'clawMastery', into: 'clawsOfThunder' },
      cooldown: fistsCooldown,
      describe: (l) =>
        `Claws the toughest in reach with your weapon. Every fourth blow bursts in fire for ${phoenixPaced(fistsBurst(l))} around it.`,
      // The blow, and a quarter of the burst of fire every fourth one lets go, its burning ground on what it struck
      // (HOR-1098).
      damage: (w, l) => {
        const burst = fistsBurst(l) * casterPace(w.player, CLAW_PACE) * martialPower(w, 'fire') * gearPart(w, 'fire');
        return { min: fistsHit(w, l), per: 'a blow', crits: true, around: releaseShare(burst * (1 + FISTS_GROUND), burst, w.player.chargeKeep) };
      },
      cast(world, l) {
        const damage = fistsHit(world, l);
        const burst = fistsBurst(l) * casterPace(world.player, CLAW_PACE) * martialPower(world, 'fire') * gearPart(world, 'fire');
        keepKit(world, 'fire', burst);
        // Embers (HOR-2581): each charging blow a small burst of its own.
        const mod = option(world, 'fistsOfFire');
        const embers =
          mod === 'embers'
            ? (t: Enemy) => {
                damageArea(world, t.x, t.y, 80, burst * EMBERS);
                spawnMissile(world, 'fistsoffireexplode', t.x, t.y);
              }
            : undefined;
        return chargeUp(world, 'fire', damage, fistsReleaseOf(burst, mod), embers);
      },
    },
    // Her kick (KK): one or more at the toughest monster in reach, letting go every charge she holds.
    dragonTalon: {
      growth: talonDamage,
      name: 'Dragon Talon',
      element: 'physical',
      tree: 3,
      maxLevel: 8,
      mode: 'KK',
      evolution: { passive: 'frw', into: 'dragonClaw' },
      // Room for the whole flurry before the next.
      cooldown: (l) => 0.4 + 0.5 * talonKicks(l),
      describe: (l, c = l) => `Delivers ${plural(talonKicks(c), 'kick')} of ${talonDamage(l)} damage to the toughest in reach. The last releases all charges.`,
      damage: (w, l) => ({ min: talonHit(w, l), hits: talonKicks(l), per: 'a kick', crits: true }),
      cast(world, l) {
        // Sweep (HOR-2581): each kick strikes those beside too; Crack: each makes its mark take more; Ember Heel: half fire.
        const mod = option(world, 'dragonTalon');
        const damage = talonHit(world, l) * (mod === 'crack' ? CRACK_KICK : mod === 'emberHeel' ? EMBER_HEEL : 1);
        const each = mod === 'sweep' ? (t: Enemy) => beside(world, t).forEach((e) => spill(world, e, damage * SWEEP)) : mod === 'crack' ? (t: Enemy) => crack(world, t) : undefined;
        return kick(world, talonKicks(l), damage, undefined, each);
      },
    },

    // ——— Shadow disciplines ———
    // A blow of the mind at the nearest monsters (psychic_hammer_hit over them), knocking them back.
    psychicHammer: {
      name: 'Psychic Hammer',
      element: 'magic',
      tree: 2,
      maxLevel: 8,
      evolution: { passive: 'fade', into: 'mindBlast' },
      cooldown: hammerCooldown,
      describe: (l, c = l) => `Crushes ${plural(hammerCount(c), 'monster')} for ${hammerDamage(l)} damage and knocks them back.`,
      damage: (w, l) => ({ min: hammerHit(w, l), hits: hammerCount(l), per: 'a blow of the mind', crits: true }),
      cast(world, l) {
        // Maul (HOR-2581): one blow at the toughest for them all; Quake: each splashes round its mark; Echo: each
        // lands again a moment later.
        const mod = option(world, 'psychicHammer');
        const maul = mod === 'maul' ? toughestNear(world, TARGET_RANGE) : null;
        const targets = maul ? [maul] : volley(nearestEnemies(world, hammerCount(l), TARGET_RANGE), hammerCount(l));
        if (!targets.length) return false;
        const { player } = world;
        const damage = hammerHit(world, l) * (maul ? hammerCount(l) * MAUL : mod === 'echo' ? ECHO : 1);
        spawnMissile(world, 'psychic_hammer_curse', player.x, player.y, { follow: player });
        const hammer = (t: Enemy, dealt: number, knock: boolean) => {
          if (t.dead) return;
          strike(world, t, dealt);
          if (knock) knockBack(world, t, player, 30);
          spawnMissile(world, 'psychic_hammer_hit', t.x, t.y, { follow: t });
          play('psychicHammer.hit');
        };
        targets.forEach((t, i) => {
          schedule(world, 0.1 + i * 0.05, () => {
            if (t.dead) return;
            const others = mod === 'quake' ? besides(world, t, BESIDE, QUAKE_RADIUS) : [];
            hammer(t, damage, !maul);
            for (const e of others) strike(world, e, damage * QUAKE);
            if (mod === 'echo') schedule(world, ECHO_DELAY, () => hammer(t, damage * ECHO_AGAIN, false));
          });
        });
        return true;
      },
    },
    // When monsters crowd her, those around her are blinded: they lose her and wander, and don't attack.
    cloakOfShadows: {
      name: 'Cloak of Shadows',
      element: 'magic',
      tree: 2,
      maxLevel: 8,
      cooldown: decay(9, 0.95),
      // No `damage`: it blinds and curses, dealing none of its own.
      describe: (l) =>
        `Near a crowd or boss, blinds all but act bosses around you for ${cloakTime(l).toFixed(1)}s. They take ${Math.round(cloakAmp(l) * 100)}% more damage.`,
      gearDescribe: (d2) =>
        `Blinds all but act bosses within ${Math.round(GEAR_CLOAK_REACH)} of you for ${gearCloakTime(d2).toFixed(1)}s, their Defense ${Math.round(gearCloakDefense(d2) * 100)}% lower.`,
      cast(world, l, raised) {
        const f = field(world);
        const { player } = world;
        // An item's proc or charge is D2's at its level (HOR-5884): its reach, length and Defense cut, on whatever is
        // near. A "+N" line's is hers at that level, with no option.
        if (castingFromCharge(world)) {
          const d2 = gearD2Level(world, raised ?? l);
          const time = gearCloakTime(d2);
          const until = world.time + time;
          const by = gearCloakDefense(d2);
          const around = enemiesWithin(world, player.x, player.y, GEAR_CLOAK_REACH);
          if (!around.length) return false;
          for (const e of around) {
            blind(world, f, e, time);
            const held = e.defenseCut && world.time < e.defenseCut.until ? e.defenseCut : null;
            e.defenseCut = { by: Math.max(by, held?.by ?? 0), until: Math.max(until, held?.until ?? 0) };
          }
          flash(world, 0.6, player.x, player.y, (g) => g.circle(0, 0, GEAR_CLOAK_REACH).fill({ color: CLOAK_DARK, alpha: 0.5 }), GROUND_Z + 2);
          return true;
        }
        // Night (HOR-2581): further, briefer; Shroud: the darkness rides on her; Mark: the toughest alone, harder.
        const mod = option(world, 'cloakOfShadows');
        const reach = cloakRadius(l) * (mod === 'night' ? NIGHT_REACH : mod === 'shroud' ? 0.5 : 1);
        const time = cloakTime(l) * (mod === 'night' ? NIGHT_TIME : mod === 'mark' ? MARK : 1);
        const amp = cloakAmp(l) * (mod === 'mark' ? MARK : 1);
        const around = enemiesWithin(world, player.x, player.y, reach);
        const boss = around.some((e) => e.rank === 'boss' || e.rank === 'actBoss');
        if (!boss && enemiesWithin(world, player.x, player.y, CLOAK_CROWD_RADIUS).length < CLOAK_CROWD) return false;
        const cloak = (e: Enemy) => {
          blind(world, f, e, time);
          // D2's cloak also lowers their defence: here, they take more from everything (afflictions.ts curse()).
          curse(world, e, amp, time, undefined, 'cloakOfShadows');
        };
        const marked = mod === 'mark' ? toughestOf(around) : null;
        for (const e of marked ? [marked] : around) cloak(e);
        // Shroud's darkness is the cast's own, riding on her (HOR-7351): Fade's art, a small glow at her feet, stretched
        // over the ground showed its frame's square edges and pixels, a bright smear about her.
        if (mod === 'shroud') spawnZone(world, player.x, player.y, reach, 0, time, undefined, { follow: player, color: CLOAK_DARK, touch: (_w, e) => cloak(e) });
        // D2's cloak is a darkness spreading from her over the ground.
        else flash(world, 0.6, player.x, player.y, (g) => g.circle(0, 0, reach).fill({ color: CLOAK_DARK, alpha: 0.5 }), GROUND_Z + 2);
        return true;
      },
    },
    // Her shadow fights beside her, in her own likeness.
    shadowWarrior: {
      name: 'Shadow Warrior',
      element: 'physical',
      tree: 2,
      maxLevel: 8,
      evolution: { passive: 'weaponBlock', into: 'shadowMaster', keeps: true },
      cooldown: () => 3,
      describe: (l, c = l) =>
        `Summons a shadow that mimics your skills at ${Math.round(WARRIOR_SKILL_SHARE * 100)}% damage. ${Math.round(warriorLife(CARD_LEVEL, c))} life at level ${CARD_LEVEL}.`,
      // It attacks on its own clock, every third attack a kick that strikes twice.
      damage: (w, l) => ({ min: warriorHit(w, l), rate: SHADOW_BLOWS / WARRIOR_ATTACK, per: 'a blow', crits: true }),
      cast(world, l) {
        return shadow(world, l, false);
      },
    },

    // ——— Evolutions: one level, they replace their base skill when a chest evolves it ———
    // D2's Wake of Fire Sentry: a trap sending out waves of fire.
    wakeOfFireSentry: {
      name: 'Wake of Fire',
      element: 'fire',
      tree: 1,
      maxLevel: 1,
      synergies: [{ from: 'fireTrauma', perLevel: 8 }, { from: 'infernoSentry', perLevel: 8 }],
      evolved: true,
      // Its sources count as D2's points, as its sibling sentries' do (HOR-1155, HOR-1212): a maxed Fire Blast is D2's 20.
      d2Synergies: true,
      mode: 'S2',
      evolution: { passive: 'fade', into: 'infernoSentry' },
      cooldown: () => 3,
      describe: () => `A trap in the thickest pack emits ${WAKE_SHOTS} waves of fire that burn all they pass for ${firePaced(WAKE_DAMAGE)}.`,
      // A wave burns a monster once; no more than MAX_TRAPS traps sending them out at once.
      damage: (w, l) => ({ min: wakeHit(w, l), hits: WAKE_SHOTS, per: 'a wave', most: MAX_TRAPS / WAKE_EVERY }),
      cast(world, l) {
        const f = field(world);
        const spot = trapSpot(world, f, 'wake');
        if (!spot) return false;
        const damage = wakeHit(world, l);
        // Ring (HOR-2581): a full circle each wave; Tight Wave: a narrow line whose flames each burn; Overload:
        // fewer waves, then a nova as it falls.
        const mod = option(world, 'wakeOfFireSentry');
        const shoot = mod === 'ring' ? wakeShot(damage * RING, RING_FLAMES, 2 * Math.PI) : mod === 'tightWave' ? wakeShot(damage * TIGHT, 3, TIGHT_SPREAD, false) : wakeShot(damage, WAKE_FLAMES);
        const trap = placeTrap(world, f, 'wake', spot.x, spot.y, { shots: mod === 'overload' ? WAKE_OVERLOAD_WAVES : WAKE_SHOTS, every: WAKE_EVERY, shoot });
        if (mod === 'overload') trap.fall = (w, t) => trapNova(w, t.x, t.y, damage * WAKE_NOVA, 0xff8040);
        return true;
      },
    },
    // D2's Inferno Sentry (Wake of Inferno): a trap with a flamethrower.
    infernoSentry: {
      name: 'Wake of Inferno',
      element: 'fire',
      tree: 1,
      maxLevel: 1,
      synergies: [
        { from: 'fireTrauma', perLevel: 10 },
        { from: 'deathSentry', perLevel: 10 },
        { from: 'wakeOfFireSentry', perLevel: 7 },
      ],
      evolved: true,
      // Its sources count as D2's points, as Meteor's and Blizzard's do (HOR-392, HOR-1155): the tree it tops.
      d2Synergies: true,
      mode: 'S2',
      cooldown: () => 3,
      describe: () =>
        `A trap in the thickest pack sprays fire ${INFERNO_SHOTS} times, each ${INFERNO_FLAMES} flames that deal ${firePaced(INFERNO_FLAME)} to all in their path, longer and further with Wake of Fire.`,
      // Every flame of its streams burns a monster in their path; no more than MAX_TRAPS traps breathing at once.
      damage: (w, l) => ({
        min: infernoHit(w, l),
        hits: INFERNO_SHOTS * INFERNO_FLAMES,
        per: 'a flame',
        most: (MAX_TRAPS * INFERNO_FLAMES) / INFERNO_EVERY,
      }),
      cast(world, l) {
        const f = field(world);
        // Blowtorch (HOR-2581): at the toughest's feet, a short stream; Brazier: at her shoulder; Fan: three streams.
        const mod = option(world, 'infernoSentry');
        const t = mod === 'blowtorch' ? toughestNear(world, THROW_RANGE) : null;
        const spot = t ? (trapRoom(f, 'inferno', isGearCast(world.source)) ? { x: t.x - 24, y: t.y + 12 } : null) : trapSpot(world, f, 'inferno');
        if (!spot) return false;
        const damage = infernoHit(world, l);
        // Wake of Fire's points lengthen its stream and its reach (HOR-4195); Blowtorch's reaches half as far.
        const [flames, life] = [infernoFlames(world), infernoLife(world)];
        const shoot =
          mod === 'fan'
            ? infernoShot(damage * INFERNO_FAN, 0, life, FAN_TURNS, flames)
            : mod === 'blowtorch'
              ? infernoShot(damage * BLOWTORCH, 0, (life * BLOWTORCH_LIFE) / INFERNO_LIFE, [0], flames)
              : infernoShot(damage * (mod === 'brazier' ? BRAZIER : 1), 0, life, [0], flames);
        const trap = placeTrap(world, f, 'inferno', spot.x, spot.y, { shots: INFERNO_SHOTS, every: INFERNO_EVERY, shoot, tint: 0xffc0a0 });
        if (mod === 'brazier') trap.ride = true;
        return true;
      },
    },
    // D2's Lightning Sentry: lightning through a line of monsters.
    lightningSentry: {
      name: 'Lightning Sentry',
      element: 'lightning',
      tree: 1,
      maxLevel: 1,
      synergies: [
        { from: 'shockField', perLevel: 12 },
        { from: 'chargedBoltSentry', perLevel: 12 },
        { from: 'deathSentry', perLevel: 12 },
      ],
      evolved: true,
      // Its sources count as D2's points, as Meteor's and Blizzard's do (HOR-392, HOR-1155): the tree it tops.
      d2Synergies: true,
      mode: 'S2',
      evolution: { passive: 'fcr', into: 'deathSentry' },
      cooldown: () => EVOLVED_SENTRY_COOLDOWN,
      describe: () => `A sentry in the thickest pack shoots lightning ${LIGHTNING_SENTRY_SHOTS} times for ${trapPaced(LIGHTNING_SENTRY)} damage through all in line.`,
      // A bolt at its mark each shot (the others in line come on top); no more than MAX_TRAPS sentries at once.
      damage: (w, l) => ({ min: lightningSentryHit(w, l), hits: LIGHTNING_SENTRY_SHOTS, per: 'a bolt', crits: true, most: MAX_TRAPS / SENTRY_EVERY }),
      cast(world, l) {
        const f = field(world);
        const spot = trapSpot(world, f, 'lightning');
        if (!spot) return false;
        const damage = lightningSentryHit(world, l);
        // Fork (HOR-2581): three lines, each less; Hunter: the toughest alone; Overload: fewer shots, then a nova.
        const mod = option(world, 'lightningSentry');
        const bolt =
          mod === 'fork'
            ? lightningShot(damage * SENTRY_FORK, 'lightningSentry.fire', [-SENTRY_FORK_ANGLE, 0, SENTRY_FORK_ANGLE])
            : mod === 'hunter'
              ? aimedShot(damage * HUNTER, 'lightningSentry.fire')
              : lightningShot(damage, 'lightningSentry.fire');
        const trap = placeTrap(world, f, 'lightning', spot.x, spot.y, { shots: mod === 'overload' ? LIGHTNING_OVERLOAD_SHOTS : LIGHTNING_SENTRY_SHOTS, every: SENTRY_EVERY, shoot: bolt, tint: 0xd8e8ff });
        if (mod === 'overload') trap.fall = (w, t) => trapNova(w, t.x, t.y, damage * LIGHTNING_NOVA, 0xd8e8ff);
        return true;
      },
    },
    // D2's Death Sentry: Lightning Sentry's bolts, and it blows up the corpses around it.
    deathSentry: {
      name: 'Death Sentry',
      element: 'lightning',
      tree: 1,
      maxLevel: 1,
      synergies: [{ from: 'lightningSentry', perLevel: 12 }],
      evolved: true,
      // Its sources count as D2's points, as Meteor's and Blizzard's do (HOR-392, HOR-1155): the tree it tops.
      d2Synergies: true,
      mode: 'S2',
      cooldown: () => EVOLVED_SENTRY_COOLDOWN,
      describe: () =>
        `A sentry shoots lightning ${DEATH_SENTRY_SHOTS} times, more with Fire Blast, for ${trapPaced(DEATH_SENTRY)} damage, each shot exploding a nearby corpse for ${DEATH_CORPSE_BASE} plus ${Math.round(DEATH_CORPSE_SHARE * 100)}% of its life.`,
      // Its bolts; the corpses it blows up, a share of each one's life, come on top.
      damage: (w, l) => ({ min: deathSentryHit(w, l), hits: DEATH_SENTRY_SHOTS, per: 'a bolt', crits: true, most: MAX_TRAPS / SENTRY_EVERY }),
      cast(world, l) {
        const f = field(world);
        const spot = trapSpot(world, f, 'death');
        if (!spot) return false;
        // The corpse blast's flat part as its bolts are priced, at the cast: its synergies and gear's +skills
        // (world.synergy, skills.ts updateSkills). The blast goes off later, when the trap shoots, where neither is in
        // the world any more (HOR-4044: it was evolvedScale at the card's level 1, so 1). Its share of the corpse's
        // life takes neither, as D2's.
        const boost = evolvedScale('deathSentry', l) * (world.synergy ?? 1);
        // Overcharge (HOR-2581): no corpses, its bolt on the toughest alone; Chain Blast: two corpses a shot, each
        // less; Pyre: fewer shots, then it bursts as two corpses.
        const mod = option(world, 'deathSentry');
        const damage = deathSentryHit(world, l);
        const bolt = mod === 'overcharge' ? aimedShot(damage * OVERCHARGE, 'deathSentry.fire') : lightningShot(damage, 'deathSentry.fire');
        const blasts = mod === 'chainBlast' ? 2 : mod === 'overcharge' ? 0 : 1;
        const share = mod === 'chainBlast' ? CHAIN_BLAST : 1;
        // Fire Blast's points add shots (HOR-4195); Pyre fires one fewer.
        const shots = deathSentryShots(world) - (mod === 'pyre' ? DEATH_SENTRY_SHOTS - PYRE_SHOTS : 0);
        const trap = placeTrap(world, f, 'death', spot.x, spot.y, {
          shots,
          every: SENTRY_EVERY,
          tint: 0xffb0b0,
          shoot: (w, trap, target) => {
            bolt(w, trap, target);
            for (let i = 0; i < blasts; i++) deathSentryBlast(w, f, trap, DEATH_CORPSE_BASE * boost, share);
          },
        });
        // Its nova's worth as cast, with the synergies the cast had, as its bolts'. It blows up the corpse its fifth shot
        // would have too (HOR-3518): without it, Pyre gave up a fifth of the corpses for its nova.
        if (mod === 'pyre') {
          trap.fall = (w, t) => {
            trapNova(w, t.x, t.y, damage * PYRE, 0xff8060);
            deathSentryBlast(w, f, t, DEATH_CORPSE_BASE * boost);
          };
        }
        return true;
      },
    },
    // D2's Blade Fury: blades thrown one after another. skills.txt plays it as sequence 23 over her attack (anim SQ,
    // seqtrans A1): her A1, as Jab's sequence plays the Amazon's (it was her trap-laying S2 before HOR-199).
    bladeFury: {
      name: 'Blade Fury',
      element: 'physical',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      synergies: [
        { from: 'bladeSentinel', perLevel: BLADE_SYNERGY },
        { from: 'bladeShield', perLevel: BLADE_SYNERGY },
      ],
      mode: 'A1',
      evolution: { passive: 'vitality', into: 'bladeShield' },
      cooldown: () => 0.8,
      describe: () => `Throws 6 spinning blades at the monsters around you. Each deals ${paced(BLADE_FURY)} plus ${paced(75)}% of your weapon's and pierces three.`,
      // Each blade at a mark; the ones it passes through come on top.
      damage: (w, l) => ({ min: bladeFuryHit(w, l), hits: 6, per: 'a blade', crits: true }),
      cast(world, l) {
        // Through three monsters (HOR-1232), where D2's blade stops at its first (missiles.txt CollideKill): one a mark
        // can't keep up with a pack of hundreds, and more than three added nothing measured.
        const damage = bladeFuryHit(world, l);
        keepKit(world, 'blades', damage);
        // Fan (HOR-2581): a ring of blades, each less; Return: fewer, out and back; Cleaver: one heavy blade at the toughest.
        const mod = option(world, 'bladeFury');
        if (mod === 'hail') return throwBlades(world, HAIL_BLADES, damage * HAIL, 3);
        if (mod === 'bullseye') {
          const t = toughestNear(world, TARGET_RANGE);
          if (t && t.rank !== 'normal') return throwBlades(world, 6, damage * BULLSEYE, 3, undefined, t);
        }
        // Return (the class balance of 26 Nov): Lacerator's, 6 blades a third as far, through every monster both ways, each
        // hit RETURN of the blade (comeBackThrough). It threw 4 through three each way for 82%, where the Barbarian's axes
        // went through all of a gathered pack.
        return mod === 'return' ? throwBlades(world, 6, damage * RETURN, Infinity, comeBackThrough) : throwBlades(world, 6, damage * (mod === 'bullseye' ? BULLSEYE : 1), 3);
      },
    },
    // D2's Blade Shield: blades spin around her, cutting what comes close; ours, they also fly off at monsters.
    bladeShield: {
      name: 'Blade Shield',
      element: 'physical',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      synergies: [
        { from: 'bladeSentinel', perLevel: BLADE_SYNERGY },
        { from: 'bladeFury', perLevel: BLADE_SYNERGY },
      ],
      cooldown: () => 10,
      describe: () => `Spinning blades slice all beside you for ${paced(SHIELD_CUT)} plus ${paced(75)}% of your weapon's 3 times a second and fly off at monsters for ${paced(SHIELD_THROWN)}.`,
      // What the nearest monster beside her takes: the spin's cuts (which can crit) and every blade thrown, which go
      // to the nearest. Their average stands for both, a little over what they deal (the throws come more often), and
      // crits are counted on the throws too.
      damage: (w, l) => ({
        ...either(shieldThrowHit(w, l), shieldSpinHit(w, l)),
        rate: 1 / SHIELD_SPIN + 1 / SHIELD_THROW,
        per: 'a cut or a thrown blade',
        crits: true,
      }),
      cast(world, l) {
        const f = field(world);
        // Storm (HOR-2581): a wider spin, each cut less; Burst: shorter, ending in a ring of blades (recast before it
        // ends, too); Hunt: its thrown blades at the toughest.
        const mod = option(world, 'bladeShield');
        if (f.shield?.burst && f.shield.until > world.time) bladeRing(world, world.player.x, world.player.y, BURST_BLADES, f.shield.throwDamage * BURST, 3);
        f.shield = {
          until: world.time + (mod === 'burst' ? BURST_TIME : 10.5),
          damage: shieldSpinHit(world, l) * (mod === 'storm' ? STORM : 1),
          tick: 0,
          throwIn: 0,
          throwDamage: shieldThrowHit(world, l) * (mod === 'hunt' ? HUNT : 1),
          reach: mod === 'storm' ? STORM_REACH : 64,
          hunt: mod === 'hunt',
          burst: mod === 'burst',
        };
        spawnMissile(world, 'bladeshield', world.player.x, world.player.y, { follow: world.player });
        return true;
      },
    },
    // skills.txt's Royal Strike: each charge its own (a meteor, chain lightning, chaos ice), the release all three.
    royalStrike: {
      growth: (l) => evolvedScale('royalStrike', l),
      name: 'Phoenix Strike',
      element: 'fire',
      tree: 3,
      maxLevel: 1,
      // Each of D2's raises its own missile (HOR-5256): the meteor, the chain lightning, the chaos ice.
      synergies: [
        { from: 'fistsOfFire', perLevel: 10, part: 'fire' },
        { from: 'clawsOfThunder', perLevel: 13, part: 'lightning' },
        { from: 'bladesOfIce', perLevel: 10, part: 'cold' },
      ],
      evolved: true,
      // Its sources count as D2's points, as Meteor's and the traps' do (HOR-392, HOR-1155, HOR-1156): the tree it tops.
      d2Synergies: true,
      partColumns: { fire: 'royalstrikemeteor', lightning: 'royalstrikechainlightning', cold: 'royalstrikechaosice' },
      mode: 'A1',
      cooldown: () => 0.55,
      describe: () =>
        `Claws with your weapon, letting go a meteor (${phoenixPaced(PHOENIX_METEOR)}), chain lightning (${phoenixPaced(PHOENIX_METEOR * PHOENIX_LIGHTNING)}), chaos ice (${phoenixPaced(PHOENIX_METEOR * PHOENIX_ICE)}), then the ice again.`,
      // The blow, and a quarter of the meteor, lightning and ice the charges bring and of the release of all three
      // (HOR-1098).
      damage: (w, l) => ({
        min: phoenixHit(w, l),
        per: 'a blow',
        crits: true,
        around: phoenixShare(phoenixParts(w, l)),
      }),
      cast(world, l) {
        const damage = phoenixHit(world, l);
        const parts = phoenixParts(world, l);
        // Each charging blow lets its own charge's effect go, as a D2 player releases each one in turn (auto-cast
        // has no plain attack to do it); the fourth, or a finisher, lets go the last one's alone.
        // Rebirth (HOR-2581): the charging blows let nothing go, the release all three; Tempest: the charging blows
        // lightning and ice in turn, the release a meteor.
        const mod = option(world, 'royalStrike');
        if (mod === 'rebirth') return chargeUp(world, 'phoenix', damage, rebirthOf(parts));
        if (mod === 'tempest') {
          const tempest = (target: Enemy, n: number) =>
            n % 2 ? phoenixLightning(world, target, parts.lightning * TEMPEST) : phoenixIce(world, target, parts.ice * TEMPEST, PHOENIX_FREEZE);
          return chargeUp(world, 'phoenix', damage, (w, target) => phoenixMeteor(w, target, parts.meteor * TEMPEST), tempest);
        }
        const release = phoenixReleaseOf(parts, mod);
        return chargeUp(world, 'phoenix', damage, release, (target, n) => release(world, target, n));
      },
    },
    // D2's Claws of Thunder: the release is an electric nova and charged bolts.
    clawsOfThunder: {
      growth: (l) => evolvedScale('clawsOfThunder', l),
      name: 'Claws of Thunder',
      element: 'lightning',
      tree: 3,
      maxLevel: 1,
      synergies: [{ from: 'royalStrike', perLevel: 8 }],
      evolved: true,
      partColumns: { lightning: 'clawsOfThunder.release' },
      mode: 'A1',
      evolution: { passive: 'weaponBlock', into: 'bladesOfIce' },
      cooldown: () => THUNDER_COOLDOWN,
      describe: () =>
        `Claws with your weapon. Every fourth blow deals ${phoenixPaced(THUNDER_NOVA)} lightning, a nova of ${phoenixPaced(THUNDER_NOVA * THUNDER_NOVA_SHARE)} and ${THUNDER_BOLTS} charged bolts of ${phoenixPaced(THUNDER_NOVA * THUNDER_BOLT_SHARE)}.`,
      // The blow, and a quarter of what every fourth one lets go (HOR-1098): the lightning and the nova on what it
      // struck, the nova around it, and the bolts flying on into the pack (HOR-1259).
      damage: (w, l) => {
        const release = THUNDER_NOVA * casterPace(w.player, CLAW_PACE) * martialPower(w, 'lightning') * gearPart(w, 'lightning') * evolvedScale('clawsOfThunder', l);
        return { min: thunderHit(w, l), per: 'a blow', crits: true, around: releaseShare(release * (1 + THUNDER_NOVA_SHARE), release * (THUNDER_NOVA_SHARE + THUNDER_BOLT_SHARE), w.player.chargeKeep) };
      },
      cast(world, l) {
        const boost = evolvedScale('clawsOfThunder', l);
        const release = THUNDER_NOVA * casterPace(world.player, CLAW_PACE) * martialPower(world, 'lightning') * gearPart(world, 'lightning') * boost;
        keepKit(world, 'thunder', release);
        // Static (HOR-2581): each charging blow zaps the nearest other.
        const mod = option(world, 'clawsOfThunder');
        const zap =
          mod === 'static'
            ? (t: Enemy) => {
                const [e] = besides(world, t, 1, STATIC_REACH);
                if (!e) return;
                if (!spawnLightning(world, t.x, t.y, e.x, e.y)) flash(world, 0.15, 0, 0, (g) => drawBolt(g, t.x, t.y, e.x, e.y));
                damageEnemy(world, e, release * STATIC_ZAP);
              }
            : undefined;
        return chargeUp(world, 'thunder', thunderHit(world, l), thunderReleaseOf(release, mod), zap);
      },
    },
    // D2's Blades of Ice: the release shatters the monster in ice, chilling everything around.
    bladesOfIce: {
      growth: (l) => evolvedScale('bladesOfIce', l),
      name: 'Blades of Ice',
      element: 'cold',
      tree: 3,
      maxLevel: 1,
      synergies: [{ from: 'royalStrike', perLevel: 8 }],
      evolved: true,
      partColumns: { cold: 'bladesOfIce.release' },
      mode: 'A1',
      cooldown: () => 0.45,
      describe: () => `Claws with your weapon. Every fourth blow deals ${phoenixPaced(ICE_SHATTER)} cold, shatters ice for as much around and leaves freezing cubes.`,
      // The blow, and a quarter of what every fourth one lets go (HOR-1098): its cold and the shatter on what it
      // struck, the shatter around it (HOR-1259); its cubes freeze, dealing nothing.
      damage: (w, l) => {
        const shatter = ICE_SHATTER * casterPace(w.player, CLAW_PACE) * martialPower(w, 'cold') * gearPart(w, 'cold') * evolvedScale('bladesOfIce', l);
        return { min: iceHit(w, l), per: 'a blow', crits: true, around: releaseShare(shatter * 2, shatter, w.player.chargeKeep) };
      },
      cast(world, l) {
        // Frostfire (HOR-2581): half fire, at less for the cold her boss resists more.
        const mod = option(world, 'bladesOfIce');
        const frostfire = mod === 'frostfire' ? ICE_FROSTFIRE : 1;
        const boost = evolvedScale('bladesOfIce', l) * frostfire;
        keepKit(world, 'ice', (ICE_SHATTER * casterPace(world.player, CLAW_PACE) * martialPower(world, 'cold') * gearPart(world, 'cold') * boost) / frostfire);
        return chargeUp(world, 'ice', iceHit(world, l) * frostfire, iceReleaseOf(ICE_SHATTER * casterPace(world.player, CLAW_PACE) * martialPower(world, 'cold') * gearPart(world, 'cold') * boost, mod));
      },
    },
    // D2's Dragon Claw: both claws (A1, then her S4 swipe) at the toughest monster in reach, letting her charges go.
    dragonClaw: {
      growth: (l) => evolvedScale('dragonClaw', l),
      name: 'Dragon Claw',
      element: 'physical',
      tree: 3,
      maxLevel: 1,
      synergies: [{ from: 'clawMastery', perLevel: 4 }],
      evolved: true,
      mode: 'A1',
      evolution: { passive: 'clawMastery', into: 'dragonTail' },
      cooldown: () => 0.6,
      describe: () => `Both claws slice the toughest in reach for ${weaponBonus(lnShare(50, 5, 20))} weapon damage each, releasing all charges.`,
      damage: (w, l) => ({ min: dragonClawHit(w, l), hits: 2, per: 'a claw blow', crits: true }),
      cast(world, l) {
        const target = toughest(inReach(world, REACH, heldCharges(world)));
        if (!target) return false;
        face(world, target);
        // Cleave (HOR-2581): both blows strike those beside too; Slayer: harder on an elite or a boss, softer on the rest.
        const mod = option(world, 'dragonClaw');
        keepKit(world, 'claw', dragonClawHit(world, l));
        const damage = dragonClawHit(world, l) * (mod === 'slayer' ? (target.rank === 'normal' ? SLAYER_REST : SLAYER) : mod === 'stormClaw' ? STORM_CLAW : 1);
        const cleave = () => mod === 'cleave' && beside(world, target).forEach((e) => spill(world, e, damage * CLAW_CLEAVE));
        const half = (CAST_TIME * castShare(world.player)) / 2;
        animate(world, 'A1', half);
        schedule(world, half * 0.6, () => {
          blow(world, target, damage);
          cleave();
        });
        schedule(world, half, () => {
          if (target.dead) return;
          animate(world, 'S4', half);
          schedule(world, half * 0.6, () => {
            if (target.dead) return;
            // The left claw's, with one in each hand (HOR-374), with its stats (HOR-4644).
            const dealt = asLeftHand(world, () => {
              const dealt = blow(world, target, damage * leftHand(world), { overlay: 'assassinfistimpact' });
              cleave();
              return dealt;
            });
            finish(world, target, dealt);
          });
        });
        return true;
      },
    },
    // D2's Dragon Tail: a kick that explodes in fire around what it hits (dragontail missile), letting her charges go.
    dragonTail: {
      growth: (l) => evolvedScale('dragonTail', l),
      name: 'Dragon Tail',
      element: 'fire',
      tree: 3,
      maxLevel: 1,
      evolved: true,
      mode: 'KK',
      evolution: { passive: 'quickness', into: 'dragonFlight' },
      cooldown: () => DRAGON_TAIL_DELAY,
      describe: () => `Kicks the toughest in reach for ${DRAGON_TAIL_KICK} damage and explodes in fire for ${DRAGON_TAIL_FIRE} around, releasing all charges.`,
      // What it kicks takes the kick and its fire, and the fire's AROUND others around come on top, as every burst's
      // are counted (HOR-1098; HOR-4151: left out, its card read 0.56 of the Dragon Claw it replaces, which it outdeals
      // tenfold in a pack). Only the kick can crit, but crits are counted on both.
      damage: (w, l) => ({ ...either(dragonTailKick(w, l), dragonTailFire(w, l)), hits: 2, per: 'a kick or its fire', crits: true, around: AROUND * dragonTailFire(w, l) }),
      cast(world, l) {
        const fire = dragonTailFire(world, l);
        // Wide Tail (HOR-2581): a wider, weaker fire; Focused Tail: tighter, harder; Launch: its mark flies, the fire where it lands.
        const mod = option(world, 'dragonTail');
        const radius = mod === 'wideTail' ? WIDE_TAIL_RADIUS : mod === 'focusedTail' ? FOCUSED_TAIL_RADIUS : DRAGON_TAIL_RADIUS;
        const share = mod === 'wideTail' ? WIDE_TAIL : mod === 'focusedTail' ? FOCUSED_TAIL : mod === 'searing' ? SEARING_FIRE : 1;
        return kick(world, 1, dragonTailKick(world, l), (t) => {
          damageArea(world, t.x, t.y, radius, fire * share);
          // Searing: the fire rides on its mark a while.
          if (mod === 'searing' && !t.dead) spawnZone(world, t.x, t.y, SEARING_RADIUS, (fire * SEARING * ZONE_TICK) / SEARING_TIME, SEARING_TIME, 'fistsoffirefirewall', { follow: t });
          spawnMissile(world, 'dragontail missile', t.x, t.y);
          play('fistsOfFire.hit');
        });
      },
    },
    // D2's Dragon Flight: she is at the toughest monster nearby (ahead, while she runs) in a blink and kicks it,
    // letting her charges go.
    dragonFlight: {
      growth: (l) => evolvedScale('dragonFlight', l),
      name: 'Dragon Flight',
      element: 'physical',
      tree: 3,
      maxLevel: 1,
      evolved: true,
      mode: 'KK',
      // D2's delay: skills.txt's 25 frames, one second (HOR-204; it was two).
      cooldown: () => DRAGON_FLIGHT_DELAY,
      describe: () =>
        `Teleports to the toughest ahead and kicks it for ${DRAGON_FLIGHT} damage, exploding in fire for ${DRAGON_FLIGHT_FIRE} around, releasing all charges.`,
      // Counted as Dragon Tail's are (HOR-4151): the kick and its fire on what it kicks, the fire's AROUND others on top.
      damage: (w, l) => ({ ...either(dragonFlightHit(w, l), dragonFlightFire(w, l)), hits: 2, per: 'a kick or its fire', crits: true, around: AROUND * dragonFlightFire(w, l) }),
      cast(world, l) {
        keepKit(world, 'flight', dragonFlightHit(world, l));
        keepKit(world, 'flightFire', dragonFlightFire(world, l));
        return flight(world, dragonFlightHit(world, l), dragonFlightFire(world, l), option(world, 'dragonFlight'));
      },
    },
    // D2's Mind Blast: a blast of the mind over the nearest pack that stuns it (D2's stun over their heads).
    mindBlast: {
      name: 'Mind Blast',
      element: 'magic',
      tree: 2,
      maxLevel: 1,
      evolved: true,
      cooldown: () => MIND_BLAST_COOLDOWN,
      describe: () => `Stuns the nearest pack for 2 seconds and deals ${MIND_BLAST} damage to each monster in it.`,
      damage: (w, l) => ({ min: mindBlastHit(w, l), per: 'a monster in the blast', crits: true }),
      cast(world, l, raised = l) {
        const f = field(world);
        // Compel (the class balance of 26 Nov, in Wide Mind's place): weaker, no stun, and it draws the monsters around her
        // in to her as a Lure (lure.ts) at Mind Blast's level, as Hurricane's Eye Wall does; Focus: tight on the toughest,
        // harder, longer; Echo: twice.
        const mod = option(world, 'mindBlast');
        const focus = mod === 'focus' ? toughestNear(world, TARGET_RANGE) : null;
        const centre = focus ?? packCentre(world, TARGET_RANGE);
        if (!centre) return false;
        const damage = mindBlastHit(world, l) * (mod === 'compel' ? COMPEL : mod === 'focus' ? FOCUS : mod === 'echo' ? MIND_ECHO : 1);
        const radius = mod === 'focus' ? FOCUS_RADIUS : 110;
        const stunFor = (mod === 'compel' ? 0 : mod === 'focus' ? 3 : mod ? 1 : 2) * (castingFromCharge(world) ? mindBlastGearStun(gearD2Level(world, raised)) : 1);
        const { x, y } = centre;
        const blast = (dealt: number) => {
          spawnMissile(world, 'mindblast center', x, y);
          enemiesWithin(world, x, y, radius).forEach((e, i) => {
            schedule(world, 0.1 + Math.min(i, 20) * 0.015, () => {
              if (e.dead) return;
              strike(world, e, dealt);
              if (stunFor > 0) stun(world, f, e, stunFor);
              if (i < 16) spawnMissile(world, 'mindblast hit', e.x, e.y, { follow: e });
            });
          });
        };
        spawnMissile(world, 'fist_will_cast', world.player.x, world.player.y, { follow: world.player });
        blast(damage);
        if (mod === 'echo') schedule(world, 1, () => blast(damage * MIND_ECHO_AGAIN));
        // HOR-8994: to her, not the blast's middle. That is the nearest eight within 450 (Grim Ward's totem takes them
        // within 200), so a pile drawn there gathered between her few nearest and a pack beyond, away from her blows.
        if (mod === 'compel') lureAt(world, () => (world.player.life > 0 ? world.player : null), lureReach(raised), lureTime(raised), undefined, 'mindBlast');
        return true;
      },
    },
    // D2's Shadow Master: a stronger shadow whose kicks burst in fire, lightning and ice in turn.
    shadowMaster: {
      name: 'Shadow Master',
      element: 'physical',
      tree: 2,
      maxLevel: 1,
      evolved: true,
      sound: 'shadowMaster',
      cooldown: () => 3,
      describe: () =>
        `Summons a powerful shadow that mimics your skills at ${Math.round(MASTER_SKILL_SHARE * 100)}% damage. ${Math.round(masterLife(CARD_LEVEL))} life at level ${CARD_LEVEL}.`,
      // It attacks on its own clock, every third attack a kick that strikes twice; its kicks' bursts come on top.
      damage: (w, l) => ({ min: masterHit(w, l), rate: SHADOW_BLOWS / MASTER_ATTACK, per: 'a blow', crits: true }),
      cast(world, l) {
        return shadow(world, l, true);
      },
    },
  },

  // Her Shadow Disciplines' passives and buffs; Vitality, Faster Cast Rate, Faster Run/Walk, Replenish Life and
  // Telekinesis are shared.
  passives: {
    clawMastery: {
      name: 'Claw Mastery',
      tree: 2,
      maxLevel: 5,
      describe: `+${Math.round(clawShare(1) * 100)}% physical damage and +${Math.round(CLAW_CRIT(1) * 100)}% chance of a critical strike`,
      at: (l) => `+${Math.round(clawShare(l) * 100)}% physical damage and +${Math.round(CLAW_CRIT(l) * 100)}% chance of a critical strike`,
      apply: (p, to, from) => {
        p.mastery.physical += clawShare(to) - clawShare(from);
        strikeStats(p).crit += CLAW_CRIT(to) - CLAW_CRIT(from);
      },
    },
    weaponBlock: {
      name: 'Weapon Block',
      tree: 2,
      maxLevel: 5,
      describe: `+${Math.round(BLOCK_CHANCE(1) * 100)}% chance to block a monster's hit`,
      at: (l) => `+${Math.round(BLOCK_CHANCE(l) * 100)}% chance to block a monster's hit`,
      apply: (p, to, from) => {
        p.weaponBlock = (p.weaponBlock ?? 0) + BLOCK_CHANCE(to) - BLOCK_CHANCE(from);
        hookBlock(p);
      },
    },
    // skills.txt's Quickness.
    quickness: {
      name: 'Burst of Speed',
      tree: 2,
      maxLevel: 5,
      describe: `+${quickSpeed(1)}% movement speed (up to +${QUICK_MOST}%) and ${Math.round((1 - 1 / quickCast(1)) * 100)}% shorter recharge`,
      at: (l) => `+${quickSpeed(l)}% movement speed (up to +${QUICK_MOST}%) and ${Math.round((1 - 1 / quickCast(l)) * 100)}% shorter recharge`,
      apply: (p, to, from) => {
        her(p).quickness += to - from;
        // D2's velocitypercent, into her one speed pool beside FRW's (frw.ts, HOR-588).
        addVelocity(p, quickSpeed(to) - quickSpeed(from));
        p.castSpeed *= quickCast(from) / quickCast(to);
      },
    },
    fade: {
      name: 'Fade',
      tree: 2,
      maxLevel: 5,
      describe: `+${Math.round(FADE_RESIST(1) * 100)}% to all resistances, ${fadeReduced(1)}% Damage Reduced. Curses ${Math.round(FADE_CURSE(1) * 100)}% shorter, poison and chill ${Math.round(fadeShorter(1) * 100)}%.`,
      at: (l) =>
        `+${Math.round(FADE_RESIST(l) * 100)}% to all resistances, ${fadeReduced(l)}% Damage Reduced. Curses ${Math.round(FADE_CURSE(l) * 100)}% shorter, poison and chill ${Math.round(fadeShorter(l) * 100)}%.`,
      apply: (p, to, from) => {
        her(p).fade += to - from;
        // D2's: resistances and Damage Reduced's points (HOR-745, HOR-747), not a cut to every hit.
        addResist(p, ['fire', 'cold', 'lightning', 'poison'], 100 * (FADE_RESIST(to) - FADE_RESIST(from)));
        p.damageReduced = (p.damageReduced ?? 0) + fadeReduced(to) - fadeReduced(from);
        // Whole points, as D2's stat is: no rounding left over when she unlearns it.
        p.curseResist = (p.curseResist ?? 0) + Math.round(100 * FADE_CURSE(to)) - Math.round(100 * FADE_CURSE(from));
      },
    },
    venom: {
      name: 'Venom',
      tree: 2,
      element: 'poison',
      maxLevel: 5,
      describe: `Claws and blades poison each monster struck for ${Math.round(venomOf(1))} damage over ${VENOM_SECONDS}s.`,
      at: (l) => `Claws and blades poison each monster struck for ${Math.round(venomOf(l))} damage over ${VENOM_SECONDS}s.`,
      apply: (p, to, from) => {
        her(p).venom += to - from;
      },
    },
  },

  // Summons, poison and stuns run out here, after everything that can kill, and so does everything she has out.
  // Her field from the run's first frame, as a run starts with no skill to start it (HOR-420): her first pick can be
  // Claw Mastery, and Burst of Speed's and Fade's overlays ride on it.
  update(world, dt) {
    updateAfflictions(world, dt);
    updateMinions(world, dt);
    upkeep(world, field(world), dt);
  },
});

// ——— Thrown things ———

/**
 * Lobs `missile` from her hand to (x, y) in an arc and runs `land` where it comes down: Fire Blast's bomb and Shock
 * Web's caltrops (missiles.txt 'bomb in air', 'shock field in air').
 */
function lob(world: World, x: number, y: number, missile: string, land: (x: number, y: number) => void) {
  const { player } = world;
  const d = SimMath.hypot(x - player.x, y - player.y);
  const time = 0.25 + d / 900;
  const sx = player.x;
  const sy = player.y - 30;
  const vx = (x - sx) / time;
  const vy = (y - sy) / time;
  if (!spawnMissile(world, missile, sx, sy, { duration: time, vx, vy })) {
    flash(world, time, x, y, (g) => g.circle(0, 0, 6).fill({ color: 0xffc040, alpha: 0.8 }));
  }
  schedule(world, time, () => land(x, y));
}

// ——— Weapon Block ———

/**
 * Hooks Weapon Block's roll in front of the hits she takes, once, behind whatever was hooked before it (HOR-6514): it
 * took the hook's place, so gear's Spirit of Barbs or an armor hooked before the passive was lost.
 */
const blocking = new WeakSet<Player>();
function hookBlock(p: Player) {
  if (blocking.has(p)) return;
  blocking.add(p);
  const before = p.avoidHit;
  p.avoidHit = (world, damage, melee) => !!before?.(world, damage, melee) || block(world);
}

/**
 * Player.avoidHit: the hit is turned aside on her Weapon Block chance, and she parries (BL). With any weapon or none:
 * D2's needs a claw in each hand, a departure in her favour, kept (HOR-3920).
 */
function block(world: World) {
  const { player } = world;
  if (simRandom() >= weaponBlockChance(player)) return false;
  if (player.action?.mode !== 'BL') player.action = { mode: 'BL', time: 0, duration: 0.2 };
  return true;
}
