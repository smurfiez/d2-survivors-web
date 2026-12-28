// The Barbarian: weapon skills that auto-cast with his own D2 attack animations, and his warcries as timed buffs and
// debuffs with their D2 overlays. Shaped like classes/paladin.ts (docs/reference/adding-a-class.md).
//
// What's his own:
//  - He starts with two hand axes (classes.json's 1SS loadout) and swings at whatever is in reach: Double Swing plays
//    his A1 then his A2, Bash, Stun and Bash's evolutions A1, Double Throw his throw (TH), Leap his S1 jump. Every blow
//    goes through strikes.ts strike(), so his masteries' critical strikes apply, and spills the monster's own blood as any
//    hit does (cosmetics.ts bleed).
//  - Melee lives on reach, so his single-target blows (Bash, Stun, Concentrate, Berserk, Leap Attack, Double Swing's
//    first swing) go for the toughest monster in reach: act boss, super unique, champion, then the rest. That keeps his
//    damage on a boss while the horde crowds him.
//  - Whirlwind and Leap move him: an upkeep (classes/upkeep.ts) carries him along the spin or the jump, as the
//    Paladin's Charge does. Whirlwind is D2's sequence over his A1: the attack frames replayed while he turns through
//    every direction, with D2's whirlwind overlay on him. Both go the way the player steers him, never back into the
//    horde he's leaving; only standing does he leap or whirl at the monsters near him (HOR-136). Steering always wins
//    (HOR-372): walking, he whirls where he walks at his own pace, a leap goes no farther than a click walks him nor
//    past a chest or an item in his way, and either lets go of him the moment he steers off it. A whirl lets go of
//    whoever wears it too once a skill relocates them (kit.ts relocate), as Dragon Flight beside a gear Whirlwind
//    (HOR-5463).
//  - Warcries: Howl and Grim Ward (a skill of its own, level 24 as in D2) put monsters to flight (D2's terror overlay
//    over their heads), Shout and its evolutions Battle Orders and Battle Command are buffs on him (their overlays ride
//    on him), Battle Cry is a curse (afflictions.ts curse(), its overlay over their heads) and War Cry hurts and stuns
//    (D2's stun overlay). Each one sends out D2's yell shockwave. Taunt calls one monster out: the toughest near him comes at him whatever it would
//    rather do (a shooter stops shooting and walks up), hitting softer, under D2's taunt overlay.
//  - Find Potion and Find Item are passives: his update() looks over the monsters slain each frame, as the
//    Necromancer's does for corpses, and drops a potion, gold or now and then an item where one fell (pickups.ts).
//  - Dual wielding (HOR-374): as in D2 he can hold a second one-handed weapon (a two-handed sword too) in his shield's
//    place, and each hand's blows strike with its own weapon's damage (combat.ts leftHand) and its other damage-related
//    stats, its crits, leech, elements, poison and procs (strikes.ts asLeftHand, HOR-4644). Double Swing and Frenzy
//    swing right then left (A1, then D2's left-hand swing S3), Double Throw and Lacerator throw from both hands in
//    turn (TH, then D2's left-hand throw S4), as D2's weapsel 3 skills do, and each of Whirlwind's hits strikes with
//    both, as D2's does with two melee weapons; his other blows are the right hand's. D2 greys out Double Swing, Frenzy and Double Throw without two weapons
//    (skills.txt itypeb1). Here they work with one weapon or none, its blows all the right hand's (A1 then A2, and one
//    throw), as before: Double Swing is his first skill and a run starts him at level 1 with what he owns, often
//    nothing in his left hand, so needing a second weapon would leave him nothing to open with.
//  - Axe, Sword, Mace, Pole Arm and Spear Mastery are D2's (HOR-1102): one calc, each counting only with its own kind
//    of weapon (skills.txt passiveitype axe, swor, blun, pole, spea, through itemtypes.txt's Equiv: a throwing axe is
//    an axe, a scepter a blunt weapon, a javelin a spear), so only the mastery of the weapon in hand counts. The weapon
//    is the one his blows strike with (items.ts heldType), his starting Hand Axe while he holds none.
//  - Evolutions follow D2's prerequisites and synergies: Bash → Concentrate → Berserk, Double Swing → Frenzy, Leap →
//    Leap Attack, Shout → Battle Orders → Battle Command. D2 has nothing above Double Throw, so its evolution takes
//    the name of Lacerator, D2's unique throwing axe. Howl's line in D2 runs through Taunt and Battle Cry, all skills
//    here, so Howl has no evolution.
//  - Synergies are D2 1.14's own (HOR-133, as the Sorceress's in HOR-121). His are physical, so skills.txt keeps
//    them outside EDmgSymPerCalc: each skill's damage calc (its par8, par7 for Concentrate's Battle Orders) and War
//    Cry's DmgSymPerCalc, as skilldesc lists them; every source in his kit. Those that aren't damage stay out:
//    Concentrate's attack rating for Bash and Stun, War Cry's stun length for Stun, Berserk's share of magic damage
//    for Concentrate and Frenzy, and the warcries' lengths from each other.
//  - Numbers are tuned for a survivors pace, not taken from skills.txt, but for Whirlwind's (HOR-207): a hit is his
//    blow at D2's percent ("D2's Whirlwind", below).
import { swayed } from '../enemies.ts';
import { keepOffHero } from '../offHero.ts';
import { sumState } from '../checksum.ts';
import { SimMath } from '../simMath.ts';
import { cosmeticRandom } from '../cosmeticRandom.ts';
import { simRandom } from '../simRandom.ts';
import { asReduced } from '../defense.ts';
import { castShare } from '../fcr.ts';
import { GROUND_Z } from '../config.ts';
import { Graphics, Sprite } from 'pixi.js';
import { play } from '../audio.ts';
import { attackPower, damageArea, damageEnemy, dealAs, dualWielding, enemiesWithin, leftHand, nearestEnemies, power, pull, shove, shrugsOff, type Caster } from '../combat.ts';
import { effectAlpha, flash, schedule, spawnMissile, spawnZone, ZONE_TICK } from '../effects.ts';
import { BLUNT_FLOOR, bluntBlows, curse, headingBack, updateAfflictions } from '../afflictions.ts';
import { lastWaveElite } from '../field.ts';
import { missileDirection, missileFrame, type MissileAnim } from '../missiles.ts';
import { addVelocity } from '../frw.ts';
import { castingFromCharge, castingFromGear, d2Level, gearD2Level } from '../gearHooks.ts';
import { cardShare, d2Recipe, d2SkillLevel, lnShare, weaponBonus, weaponHit } from '../weaponRecipe.ts';
import { lendLife, lendMana } from '../life.ts';
import { dropItem, spawnPickup } from '../pickups.ts';
import { pitTier } from '../pit.ts';
import { animFrame, d2Direction } from '../sprites.ts';
import { asLeftHand, fire, strike, strikeStats } from '../strikes.ts';
import { heldType, isItemType } from '../items.ts';
import { castOption } from '../skillMods.ts';
import type { Blow, Enemy, EnemyRank, Player, Projectile, World } from '../types.ts';
import { addResist, alongLine, angleTo, decay, defenseReduced, defineClass, diminishing, dmShare, evolvedScale, heading, inPath, linear, ln, PACK_CANDIDATES, PACK_RADIUS, plural, reachAhead, relocated, steeredOff, steering, TARGET_RANGE, thickest, toughestOf } from './kit.ts';
import { everyFrame, RidingOverlay } from './upkeep.ts';
import { GEAR_D2_LEVELS } from './d2Damage.ts';
import { missileLook } from './art.ts';

const CAST_TIME = 0.36;
// How far his axes reach past his own body and the monster's.
const REACH = 48;
// Double Swing and Frenzy sweep through the monsters beside their target for this share of the blow.
const CLEAVE = 0.5;
// Whirlwind: how fast he spins along his path, a full turn every SPIN seconds, and how often it can hit one monster.
const WHIRL_SPEED = 300;
const WHIRL_RADIUS = 70;
const WHIRL_EVERY = 0.2;
const SPIN = 0.5;
// Standing, he whirls into the middle of the monsters within this of the toughest near him (HOR-1188).
const WHIRL_PACK = 120;
// Seconds he keeps spinning on a boss he whirled onto.
const BOSS_WHIRL = 1.2;
// Leap: seconds in the air (his S1 jump), and how far off he looks for a pack.
const LEAP_TIME = 0.6;
const LEAP_RANGE = 280;
// The shortest leap along his run: a monster right in front of him is cleared, not jumped onto in place.
const LEAP_MIN = 90;
// Berserk: D2's berserk state drops his Defense to nothing (skills.txt armor_override_percent -100) until this long
// after his last blow; here he takes this much more meanwhile.
export const BERSERK_TIME = 1;
export const BERSERK_EXPOSED = 1.3;
// Frenzy: stacks from hits, each lasting this long, at most this many.
const FRENZY_TIME = 3;
const FRENZY_MAX = 10;
/** Each stack's run speed, in velocity points (it was +4% multiplied on): ten stacks are +40%, short of D2's Frenzy at its 1 (dm34 20-200: 47%). */
const FRENZY_VELOCITY = 4;
// Warcries' yell shockwave: missiles flying out in a ring.
const SHOCKWAVE_MISSILES = 16;
const SHOCKWAVE_SPEED = 260;
// Most terror, stun and hit overlays on monsters per cry, so a packed screen doesn't drown in them.
const MAX_MARKS = 30;
// Howl waits until this many monsters are this close, and only when he's in trouble (HOR-373): under HOWL_LIFE of his
// life, or having lost HOWL_HURT of it lately (what he lost, fading over HURT_MEMORY seconds). A healthy Barbarian in a
// crowd cuts it down rather than scattering it.
const HOWL_CROWD = 8;
const HOWL_CROWD_RADIUS = 100;
const HOWL_LIFE = 0.5;
const HOWL_HURT = 0.15;
const HURT_MEMORY = 3;
// How long fear and stuns hold, by rank: bosses shake them off sooner, act bosses can't be put to flight at all.
const FEAR: Record<EnemyRank, number> = { normal: 1, champion: 0.6, boss: 0.3, actBoss: 0, breakable: 0 };
const STUN_BY_RANK: Record<EnemyRank, number> = { normal: 1, champion: 0.7, boss: 0.4, actBoss: 0.2, breakable: 0 };
// Taunt draws monsters, champions and super uniques to him; an act boss comes at him anyway, so it only hits softer.
const DRAWN: Record<EnemyRank, boolean> = { normal: true, champion: true, boss: true, actBoss: false, breakable: false };
// Nor are monsters that never walk drawn (nests, eggs, the Bone Prison, Baal's tentacles).
const ROOTED = new Set(['nest', 'egg', 'prison', 'tentacle']);
// A drawn monster comes this close past his body and its own: inside its swing (enemies.ts gives monsters 6).
const TAUNT_CLOSE = 4;
// Monsters' pace while chilled and their walk cycle, as enemies.ts has them.
const CHILL_SLOW = 0.5;
const WALK_FPS = 14;

// ——— Numbers by level ———

/** Double Swing's blow: D2's is one plain weapon blow a swing (skills.txt SrcDam 128, no damage percent of its own). */
export const doubleSwingDamage = linear(14, 6);
const bashDamage = linear(40, 18);
const stunDamage = linear(22, 8);
const stunTime = linear(1.2, 0.2);
const leapDamage = linear(14, 6);
const leapRadius = linear(80, 5);
const throwDamage = linear(16, 6);
const throwPierce = (l: number) => 1 + Math.floor(l / 3);
// D2's Whirlwind (HOR-207): each hit is his weapon blow at -50% damage, +8% a level (skills.txt Whirlwind calc1
// ln12, Param1 -50, Param2 8, SrcDam 128): 0.66 of a blow at 3 points, 1.06 at 8 and 2.02 at 20. A blow here is
// Double Swing's (above), at the D2 level a level here is worth (gearHooks.ts d2Level): 9 at level 1 to 113 at 8.
// Before, it was 12-47, 0.84-0.86 of a Double Swing blow at every level, and Whirlwind dealt 11-17% of its own
// build's damage (HOR-193). How often it hits a monster stays: every 0.2 s, where D2's strikes every 4 to 8 frames by
// the weapon's speed. Its recharge stays too, for the mana a gearless Barbarian lacks: a whirl costs 12.5 mana, +0.5 a
// level (skills.txt mana 25, manashift 7), against his 50-odd mana at level 40 and no leech to keep D2's whirling going.
const WHIRL_LEVELS = 8;
/** skills.txt Whirlwind's damage percent at D2 level `d2`. */
export const whirlPercent = (d2: number) => -50 + 8 * (d2 - 1);
/** A whirl's hit at level `l`; past 8 (+skills from gear) the percent holds at 8's and the blow grows. */
export const whirlDamage = (l: number) =>
  Math.round(doubleSwingDamage(l) * (1 + whirlPercent(d2Level(Math.min(l, WHIRL_LEVELS), WHIRL_LEVELS)) / 100));
/** A maxed Double Swing's blow, a plain weapon blow (D2's has no damage percent of its own): the evolutions' yardstick. */
const MAXED_BLOW = doubleSwingDamage(8);
/** A D2 skill's percentage bonus at D2 level `d2` (skills.txt ln12: Param1, plus Param2 a level past the first). */
const d2Percent = (base: number, perLevel: number, d2: number) => (base + perLevel * (d2 - 1)) / 100;
/**
 * Frenzy's blow (HOR-1186): D2's Frenzy adds +90% damage, +5% a level (skills.txt Frenzy calc1 ln12, Param1 90, Param2
 * 5), +185% at 20 points, to a weapon blow: 2.85 of a maxed Double Swing's. It was 45, under Double Swing's own 56.
 */
export const FRENZY_BLOW = Math.round(MAXED_BLOW * (1 + d2Percent(90, 5, 20)));
/**
 * What an item's Frenzy at D2 level `d2` deals against the evolution's one level, D2's 20 (HOR-5261: Fury's +5 Frenzy):
 * its weapon blow with D2's calc1 at `d2` (+90%, +5% a level) over with it at 20, +185%. Our Frenzy has no skills.txt
 * damage columns (d2Damage.ts d2LevelScale), so the kit reads the item's level itself.
 */
export const gearFrenzyShare = (d2: number) => (1 + d2Percent(90, 5, Math.max(1, d2))) / (1 + d2Percent(90, 5, 20));
/**
 * D2's Berserk at D2 level `d2` (skills.txt): its weapon blow's +% (calc1 ln12, 150 +15 a level; an item's takes no
 * Howl or Shout synergy), and how long its berserk state, his Defense at nothing, holds: auralencalc par4 −
 * min(110·lvl/(lvl + 6)·(par4 − par3)/100, par4 − par3) frames, 75 and 25, D2's whole-number sums: 68 frames at 1, 33 at 20.
 */
const berserkPercent = (d2: number) => 150 + 15 * (Math.max(1, d2) - 1);
const berserkFrames = (d2: number) => {
  const l = Math.max(1, d2);
  return 75 - Math.min(Math.floor((Math.floor((110 * l) / (l + 6)) * 50) / 100), 50);
};
/**
 * An item's Berserk at D2 level `d2` against the evolution's one level, D2's 20 (HOR-5261: Passion's +1 Berserk): its
 * blow's share of 420, D2's weapon blow +% at `d2` over at 20 (+250% against +435% at 1), and how long his guard is
 * down after it, BERSERK_TIME as D2's state at `d2` stands to it at 20 (2.1 s at 1).
 */
export const gearBerserk = (d2: number) => ({
  damage: (100 + berserkPercent(d2)) / (100 + berserkPercent(20)),
  time: (BERSERK_TIME * berserkFrames(d2)) / berserkFrames(20),
});
const whirlLength = linear(200, 20);
const howlRadius = linear(150, 12);
const howlTime = linear(3, 0.4);
const shoutTime = linear(8, 1);
const shoutGuard = linear(0.15, 0.02);
/** Shout's +% Defense (HOR-5089, defense.ts): skills.txt's skill_armor_percent, ln12 100 +10, at its D2 level. */
const shoutDefense = (l: number) => ln(100, 10, d2Level(l, 8));
const battleCryRadius = linear(170, 10);
export const battleCryAmp = linear(0.15, 0.04);
export const battleCryTime = linear(4, 0.5);
/**
 * How long a warcry an item casts lasts, at the item's D2 level (HOR-5845, the owner, 3 Nov): D2 1.14d's skills.txt
 * auralencalc, ln12 in frames of 25. Battle Orders 30 s and 10 s a level, Battle Command 5 s and 10 s a level, Battle
 * Cry's curse 12 s and 2.4 s a level, so a Call to Arms in the set put away keeps them after the swap back, as D2's does.
 * His own last his autocast's rhythm (Battle Orders 13 s, renewed every 12), or with Call to Arms worn its length
 * where longer (ownOrdersTime, HOR-6271). D2's 5 s more for each hard point in Shout or the other Orders is left out: an item's skill is that skill alone (HOR-5261).
 */
export const GEAR_WARCRY_TIME = {
  battleOrders: (d2: number) => ln(750, 250, Math.max(1, d2)) / 25,
  battleCommand: (d2: number) => ln(125, 250, Math.max(1, d2)) / 25,
  battleCry: (d2: number) => ln(300, 60, Math.max(1, d2)) / 25,
};
/** How long his own Orders (Battle Orders, Battle Command) last: his autocast's rhythm, renewed every 12 s. */
const OWN_ORDERS_TIME = 13;

/**
 * How long his own Orders cast now last (HOR-6271): his rhythm's 13 s, or where longer D2's Battle Orders length at a
 * worn oskill "+N to Battle Orders" line's level (Call to Arms', Player.gearSkills) with his +all skills, as the item's
 * own cast lasts on any other class (HOR-5845). On him the line is levels on his own Orders, so the item never cast it:
 * his 13 s wore off about 10 s after the swap back. A Barbarian-only line (a class helm's) is his own levels and keeps
 * the 13 s.
 */
function ownOrdersTime(world: World) {
  const line = world.player.gearSkills?.['oskill:battleOrders'] ?? 0;
  if (line <= 0) return OWN_ORDERS_TIME;
  return Math.max(OWN_ORDERS_TIME, GEAR_WARCRY_TIME.battleOrders(line + Math.max(0, world.player.allSkills)));
}

const battleCryText = (l: number, time: number) =>
  `Monsters around you, bosses too, take ${Math.round(battleCryAmp(l) * 100)}% more damage for ${time.toFixed(1)}s.`;
const warCryRadius = linear(150, 10);
const warCryDamage = linear(28, 11);
const warCryStun = linear(1, 0.15);
const tauntRange = linear(220, 15);
const tauntTime = linear(4, 0.5);
// Taunt's cut on its blows grows a level, as D2's does (skills.txt Taunt: −5% damage and −2% a level), to D2's floor
// (afflictions.ts BLUNT_FLOOR, HOR-3357): past 27 levels it took more than all of them.
const tauntWeaken = (l: number) => Math.min(1 - BLUNT_FLOOR, 0.2 + 0.03 * (l - 1));
/**
 * An item's Taunt at D2 level `d2` (HOR-5884: Myth's level 1 on striking): skills.txt Taunt's aurastats, −5% damage and
 * −5% attack rating, −2% more each a level (Param1 to Param4), as shares, to D2's floor; its blows lost our 20%.
 */
export const gearTaunt = (d2: number) => Math.min(1 - BLUNT_FLOOR, ln(5, 2, Math.max(1, d2)) / 100);
// Grim Ward's totem stands this long and scares this far, more a level. It stands once a cast: nothing raises it again.
const wardTime = linear(5, 0.5);
const wardRadius = linear(110, 6);
/** A D2 subtile on the floor, in world units (paladin.ts, monsterAuras.ts). */
const SUBTILE = 16 * Math.SQRT2;
/**
 * An item's Grim Ward at D2 level `d2` (HOR-5884: Blackhand Key's level 13 charges, Heart Carver's +4): D2's stands 40 s
 * at every level (skills.txt calc1 ln34, 1000 frames) and scares within 3 subtiles and 1 more a level (Param1, Param2;
 * D2MOO MISSMODE_SrvHit28_GrimWardScare), where it stood our 7 s within 140.
 */
export const gearWard = (d2: number) => ({ time: 1000 / 25, radius: ln(3, 1, Math.max(1, d2)) * SUBTILE });

// Passives, per level.
/**
 * A weapon mastery's and Throwing Mastery's damage at D2 level `d2` (HOR-8656): D2 1.14d's skills.txt passivecalc2 ln34,
 * Param3 28 and Param4 5 more a level (+28% at 1, +123% at 20 hard points), for every mastery of his. It was 12% a level
 * of this game's (15% for Throwing), +60% at the card's 5, half of D2's at 20.
 */
const MASTERY_DAMAGE = (d2: number) => lnShare(28, 5, Math.max(1, d2));
/**
 * A mastery's D2 level at its level `l` (gear's +skills in): its card's share of D2's 20 points (gearHooks.ts d2Level) and
 * each of gear's levels past it at GEAR_D2_LEVELS, as his weapon skills' +% counts its card (weaponRecipe.ts
 * d2SkillLevel). His masteries are his tree 2's (Combat Masteries), so gear's +skills to it count (upgrades.ts
 * passiveBonus's terms).
 */
const masteryD2 = (p: Player, id: Mastery | 'throwingMastery', l: number) => {
  const gear = Math.min(Math.max(0, p.allSkills + (p.treeSkills[1] ?? 0) + (p.skillLevels?.[id] ?? 0)), Math.max(0, l - 1));
  const card = Math.min(5, l - gear);
  return d2Level(card, 5) + (l - card) * GEAR_D2_LEVELS;
};
/** Axe Mastery's critical strike, passive_mastery_melee_crit dm 0 → 35 at the D2 level (HOR-745). */
const AXE_CRIT = dmShare(0, 35);
/** Throwing Mastery's pierce, on its crit's dm 0 → 35 at the D2 level (HOR-745). */
const THROW_PIERCE = dmShare(0, 35);
/** Iron Skin's +% Defense at `l` (HOR-5089, defense.ts): skills.txt's skill_armor_percent, ln12 30 +10, at its D2 level. */
export const ironSkinDefense = (l: number) => (l > 0 ? ln(30, 10, d2Level(l, 5)) : 0);
/** Iron Skin's Damage Reduced at `l`: its +% Defense as points (kit.ts defenseReduced). */
export const ironSkin = (l: number) => defenseReduced(ironSkinDefense(l));
/** Natural Resistance: fire, cold, lightning and poison resistance, dm 0 → 80 at the D2 level (HOR-745). */
const NATURAL_RESIST = dmShare(0, 80);
/** Natural Resistance: poison and chill on him wear off this much faster a level. */
const NATURAL_RECOVERY = 0.25;
/** Increased Speed at its curve's top, where gear's +skills take it (its card's "up to"). */
const INCREASED_MOST = 50;
/**
 * Increased Speed: D2's velocitypercent dm(7, 50) (skills.txt), at the D2 level a level here is worth (gearHooks.ts
 * d2Level, 4 points a level), so gear's +skills raise it as D2's raise it, levelling off by +50% (HOR-682,
 * HOR-732): +25% at level 1, +43% at 5, +47% at 10. It multiplied her speed by 1.08 a level, and a first point with
 * +6 from gear made her run 71% faster at once.
 */
const increasedSpeed = (l: number) => (l > 0 ? diminishing(7, INCREASED_MOST, d2Level(l, 5)) : 0);
/** The weapon masteries and the D2 item type each counts with (skills.txt passiveitype, HOR-1102). */
const MASTERY_WEAPON = { axeMastery: 'axe', swordMastery: 'swor', maceMastery: 'blun', poleArmMastery: 'pole', spearMastery: 'spea' } as const;
type Mastery = keyof typeof MASTERY_WEAPON;
/**
 * His Strength (HOR-144): D2's Barbarian starts on 30 (charstats.txt) and puts at least one of each level's five stat
 * points in it for his gear, and every point is +1% to his weapon's damage (as the Strength attribute pick's +5% for
 * five is here). A run hands out no stat points until the build is full (HOR-120), and his damage is all weapon blows,
 * so without them he alone fell behind: a half to a tenth of the other classes' kills over a run, stalling from Act II
 * on. Two a level put him past every class but the Necromancer over god runs; one keeps him among them. It counts in
 * with his masteries (Player.mastery.physical), as D2 adds Strength's bonus to theirs.
 */
const STRENGTH_AT_1 = 30;
const STRENGTH_PER_LEVEL = 1;
/**
 * Increased Stamina's life regeneration (keepStamina, HOR-5223): a share of his maximum life a second, on a dm 0 → 2% at
 * the D2 level. D2's raises his stamina, which the game doesn't have; from HOR-108 (13 Oct) to HOR-5223 (31 Oct) it was
 * +73% of his own life, and the deepest Barbarians on the live boards stood on 43,000 life (23,000 without it).
 */
const STAMINA = dmShare(0, 2);
/** Increased Stamina's share at `level`, in the percents (one decimal) its card and hover print. */
const staminaPercent = (level: number) => Math.round(STAMINA(level) * 1000) / 10;
/**
 * Find Potion: chance a slain monster leaves a healing potion; no more than MAX_POTIONS lie in view at once. Those he
 * has left behind don't count (HOR-1490): the floor keeps them all act long (pickups.ts), so four passed by, a
 * monster's drops among them, turned the passive off a couple of minutes into an act.
 */
const FIND_POTION = 0.01;
const MAX_POTIONS = 4;
/** Find Item: chance a slain monster leaves gold or an item, by rank; bosses drop their own. */
const FIND_ITEM: Partial<Record<EnemyRank, { gold: number; item: number }>> = {
  normal: { gold: 0.01, item: 0.0001 },
  champion: { gold: 0.1, item: 0.03 },
};

// ——— His passive levels ———

/** Passive levels that aren't plain Player stats. A new Player each run starts from none. */
interface Him {
  throwing: number;
  natural: number;
  potion: number;
  find: number;
  /** The life Increased Stamina gives him now. */
  stamina: number;
  /** What each weapon mastery gives him now, for the weapon he holds (keepMastery). */
  masteries: Partial<Record<Mastery, { damage: number; crit: number }>>;
}
const hims = new WeakMap<Player, Him>();
function him(player: Player) {
  let h = hims.get(player);
  if (!h) hims.set(player, (h = { throwing: 0, natural: 0, potion: 0, find: 0, stamina: 0, masteries: {} }));
  return h;
}

/**
 * What he keeps off the hero as it stands, and a call that puts it back (offHero.ts, for heroStats.ts withGear,
 * HOR-8092): a preview syncs his passives, and Increased Stamina's count (`stamina`) is taken at his maximum life of
 * that moment, which Battle Orders moves between syncs. Put back with the hero's fields, nothing the preview did stays.
 */
function keepHim(player: Player): () => void {
  const h = hims.get(player);
  const copy = h && { ...h, masteries: Object.fromEntries(Object.entries(h.masteries).map(([k, v]) => [k, { ...v }])) };
  return () => {
    if (copy) hims.set(player, copy);
    else hims.delete(player);
  };
}
keepOffHero(keepHim);

// ——— A hit of each skill (HOR-222) ———
// What one hit deals as cast() hands it on, read by cast() and by the skill's `damage` for the character screen alike.
// His weapon skills strike with D2's recipe (HOR-6337, weaponRecipe.ts): his weapon's damage on one percentage sum, each
// skill's own +% at its D2 level from skills.txt's calc1 (Bash 50 +5, Frenzy 90 +5, Concentrate 70 +5, Berserk 150 +15,
// Leap Attack 100 +30, Whirlwind −50 +8; Double Swing, Stun and Double Throw none), its synergies at D2's value. A card's
// level no longer grows the physical blow itself: D2's skill levels raise its percentage alone. The elements gear and
// auras add ride the skill's blow before the recipe, as today (WeaponPart.old). His blows go through strike()
// (blow(), War Cry) or fire() (his thrown axes), so they roll his critical strike. The Act 5 hireling's Bash, Stun and
// Frenzy keep their old blow (weaponRecipe.ts d2Recipe).
const at = (w: Caster, l: number, maxLevel: number) => d2SkillLevel(w, l, maxLevel);
const doubleSwingHit = (w: Caster, l: number) => weaponHit(w, { percent: 0, old: doubleSwingDamage(l) });
/** Bash: +50%, +5% a level, and D2's +1 damage a level after the sum (skills.txt calc2). */
const bashHit = (w: Caster, l: number) =>
  d2Recipe(w.player) ? weaponHit(w, { percent: lnShare(50, 5, at(w, l, BASE_LEVELS)), flat: at(w, l, BASE_LEVELS), old: bashDamage(l) }) : bashDamage(l) * attackPower(w, 'physical');
const stunHit = (w: Caster, l: number) => (d2Recipe(w.player) ? weaponHit(w, { percent: 0, old: stunDamage(l) }) : stunDamage(l) * attackPower(w, 'physical'));
const leapHit = (w: Caster, l: number) => leapDamage(l) * power(w, 'physical');
/** Throwing Mastery's +% on a thrown axe, in the sum as D2's passive_mastery_throw_dmg is. */
const throwMastery = (player: Player) => him(player).throwing;
/** Throwing Mastery's share on a thrown axe's blow before the recipe (WeaponPart.old). */
const thrown = (player: Player) => 1 + throwMastery(player);
const doubleThrowHit = (w: Caster, l: number) => weaponHit(w, { percent: throwMastery(w.player), old: throwDamage(l) * thrown(w.player) });
const whirlwindHit = (w: Caster, l: number) => weaponHit(w, { percent: whirlPercent(at(w, l, WHIRL_LEVELS)) / 100, old: whirlDamage(l) });
/**
 * War Cry's blow on each monster round him (HOR-8669, the owner, 26 Nov: the skills players skip made wanted): under D2's
 * recipe a share of his weapon, +50% and 5% a D2 level as Frenzy's slope, gear's +skills at his weapon rate, its
 * synergies (Howl, Taunt, Battle Cry) in the sum. D2's War Cry is a flat 10-20 +4-8 a level, ours 28 + 11 a level on
 * his pool: live's T10 board took it in 46% of Barbarian runs, its T100 in 4%. A hireling's or another class's cast of
 * it (an item's) keeps the flat blow.
 */
const warCryHit = (w: Caster, l: number) =>
  d2Recipe(w.player) ? weaponHit(w, { percent: lnShare(50, 5, at(w, l, 8)), old: warCryDamage(l) }) : warCryDamage(l) * power(w, 'physical');
const frenzyHit = (w: Caster, l: number) =>
  d2Recipe(w.player)
    ? weaponHit(w, { percent: lnShare(90, 5, at(w, l, 1)), old: FRENZY_BLOW * evolvedScale('frenzy', l) })
    : FRENZY_BLOW * attackPower(w, 'physical') * evolvedScale('frenzy', l);
const concentrateHit = (w: Caster, l: number) => weaponHit(w, { percent: lnShare(70, 5, at(w, l, 1)), old: 200 * evolvedScale('concentrate', l) });
/** Concentrate's splash round its target: the share of the blow it had (60 of 200). */
const concentrateSplash = (w: Caster, l: number) => concentrateHit(w, l) * CONCENTRATE_SPLASH;
/** His weapon's blow turned to magic after the critical roll, as D2's Berserk. */
const berserkHit = (w: Caster, l: number) => weaponHit(w, { percent: lnShare(150, 15, at(w, l, 1)), old: 420 * evolvedScale('berserk', l) });
const leapAttackHit = (w: Caster, l: number) => weaponHit(w, { percent: lnShare(100, 30, at(w, l, 1)), old: 320 * evolvedScale('leapAttack', l) });
/** Leap Attack's landing round him: the share of its strike it had (100 of 320). */
const leapAttackLanding = (w: Caster, l: number) => leapAttackHit(w, l) * LEAP_LANDING;
/** Lacerator, the game's evolution of Double Throw (no D2 skill): each axe Double Throw's at 20 points, no % of its own. */
const laceratorHit = (w: Caster, l: number) => weaponHit(w, { percent: throwMastery(w.player), old: 55 * evolvedScale('whirlingAxes', l) * thrown(w.player) });
/** A base skill's card levels (D2's 20 points at 8). */
const BASE_LEVELS = 8;
const CONCENTRATE_SPLASH = 60 / 200;
const LEAP_LANDING = 100 / 320;
/** How far round where he lands Leap Attack strikes (HOR-8669: every monster in it, the whole strike). */
const LEAP_REACH = 90;
/** Whirlwind's hits on a monster he whirls straight through: one every WHIRL_EVERY while it's within his spin. */
const WHIRL_HITS = Math.ceil((2 * WHIRL_RADIUS) / WHIRL_SPEED / WHIRL_EVERY);

// ——— Overlays on monsters ———

/** Looping D2 overlays over monsters (terror, stun) for a while; one per monster per kind, the later end wins. */
class Marks {
  private marks = new Map<Enemy, { sprite: Sprite; anim: MissileAnim; until: number; age: number }>();
  private world: World;
  private name: string;

  constructor(world: World, name: string) {
    this.world = world;
    this.name = name;
  }

  put(e: Enemy, until: number) {
    const mark = this.marks.get(e);
    if (mark) {
      mark.until = Math.max(mark.until, until);
      return;
    }
    const anim = this.world.art.missiles[this.name];
    if (!anim || this.marks.size >= MAX_MARKS * 3) return;
    const sprite = new Sprite(anim.frames[0][0]);
    sprite.anchor.set(anim.anchorX, anim.anchorY);
    sprite.blendMode = anim.blend;
    sprite.alpha = effectAlpha(this.world, 'hero');
    this.world.layer.addChild(sprite);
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
      m.sprite.zIndex = e.y + 2;
    }
  }
}

// ——— The upkeep: what runs every frame for the run ———

interface Whirl {
  x: number;
  y: number;
  dx: number;
  dy: number;
  length: number;
  /**
   * Whether the whirl carries him along its path: only one he stood for, and only until the player steers (HOR-372)
   * or a skill relocates him (kit.ts relocate, HOR-5463). Walking, he whirls along on his own feet.
   */
  carry: boolean;
  /** His relocations when it set off (kit.ts relocated). */
  moves: number;
  /** Seconds to cover the path; past it he spins where he stands (on a boss) until `duration`. */
  travel: number;
  time: number;
  duration: number;
  damage: number;
  /** Its reach (Cyclone's wider, HOR-2581), and whether its path burns (Blazing Path). */
  radius: number;
  blaze: boolean;
  trail: number;
  /** When each monster it hit can be hit again. */
  next: Map<Enemy, number>;
  spin: number;
}

interface Leap {
  x: number;
  y: number;
  tx: number;
  ty: number;
  /** Set off along the player's steering, rather than standing (kit.ts steeredOff, HOR-372). */
  steered: boolean;
  time: number;
  duration: number;
  onLand: (world: World) => void;
  /**
   * The skill that leapt (World.source), whose blows his upkeep deals as it (HOR-1039): Leap Attack's strike is its
   * weapon blow, which carries the weapon's added elements (combat.ts hitShare), where 'leap' never read attackPower.
   */
  source: string;
}

interface Terror {
  until: number;
  /** Where it runs from: him (Howl) or a Grim Ward. */
  from: { x: number; y: number };
  /** Where it runs to instead (HOR-8669): a Grim Ward's Lure standing as Howl frightens it, the pile it feeds. */
  to?: { x: number; y: number };
  heading: { x: number; y: number } | null;
  /** It runs from a Grim Ward's totem (HOR-8715): no other totem sends it a new way till this flight ends. */
  ward?: true;
}

interface Taunted {
  until: number;
  /** Who called it out: him, or a Barbarian mercenary (HOR-1685), whom it comes at. */
  by: Player;
  /** The share its blows lose (its might, and its damage to anything else), given back when the taunt runs out. */
  weaken: number;
  /** The share of its attack rating an item's Taunt takes (Enemy.aimKept, HOR-5884), given back with it. */
  aim: number;
  /** Where it stood last frame, to tell how far it came at him of its own accord. */
  x: number;
  y: number;
}

interface Ward {
  x: number;
  y: number;
  until: number;
  radius: number;
  fear: number;
  pulse: number;
  /** Its skill modifier (HOR-2581): Lure, Dread Ward or Martyr Totem, and Martyr's burst. */
  mod?: string;
  burst?: number;
}

/** A warcry's slot on him (HOR-2252): Shout's, and the Orders' that Battle Orders and Battle Command share. */
type BuffSlot = 'shout' | 'orders';
const slotOf = (skill: Buff['skill']): BuffSlot => (skill === 'shout' ? 'shout' : 'orders');
/** Whether his own Battle Command holds the Orders' slot now: an item's Battle Command raises no buff, only its +1. */
const ownCommandUp = (world: World, f: Field) => f.buffs.orders?.skill === 'battleCommand' && f.buffs.orders.until > world.time;

/** A buff on him (Shout, Battle Orders, Battle Command): until when, and what it gives. */
interface Buff {
  until: number;
  guard: number;
  /** Its +% Defense, which monsters' attack rating rolls against (Shout's, HOR-5089). */
  defense?: number;
  life: number;
  overlay: string;
  /** The skill that raised it, and that skill's modifier (HOR-2581): Last Stand, Rally, Spikes; War Banner, Bloodlust, Second Wind. */
  skill: 'shout' | 'battleOrders' | 'battleCommand';
  mod?: string;
}

interface Field {
  whirl: Whirl | null;
  leap: Leap | null;
  /** The movement skills refused while a whirl or a leap had him, and the one that last took its turn (waitsTurn). */
  moves: { queued: Map<string, number>; last: string | null };
  frenzy: { stacks: number; until: number };
  /**
   * The warcries on him, each in its own slot as D2's states are (HOR-2252): Shout's, and the Orders' (Battle Orders,
   * or Battle Command once it has evolved from them). A Shout cast while the Orders are up no longer takes their life.
   */
  buffs: Partial<Record<BuffSlot, Buff>>;
  /** Battle Command's +1 to all skills, once it's his. */
  command: boolean;
  /** Until when an item's Battle Command gives its +1 (HOR-5845): D2's length, where his own is his for good. */
  commandUntil: number;
  /** What the upkeep has added to his stats, so it can take it back when it runs out (his life: life.ts lendLife). */
  applied: { guard: number; defense: number; haste: number; exposed: number; leech: number; command: number };
  terror: Map<Enemy, Terror>;
  stunned: Map<Enemy, { x: number; y: number; until: number }>;
  taunted: Map<Enemy, Taunted>;
  wards: Ward[];
  terrorMarks: Marks;
  stunMarks: Marks;
  tauntMarks: Marks;
  /** On him: the whirlwind, the buff, frenzy and berserk. */
  overlays: RidingOverlay[];
  berserkUntil: number;
  /** The life he has lost lately, fading over HURT_MEMORY seconds, and his life last frame: Howl's trouble (HOR-373). */
  hurt: number;
  lastLife: number;
  /** Skill modifiers' own (HOR-2581): Earthsplit's swing count, Fixation's mark and its stacks, Battle Cry's Contagion, War Banner's spot. */
  swings: number;
  fixation: { target: Enemy | null; stacks: number };
  contagion: Map<Enemy, { amp: number; until: number }>;
  banner: { x: number; y: number } | null;
  /** War Banner's reach drawn on the floor round its spot while the buff holds (bannerMark, HOR-3480). */
  bannerRing: Graphics | null;
}

const fields = new WeakMap<World, Field>();
/** His Grim Wards standing, each where and its option: for the tests (HOR-8669). */
export const wardsOf = (world: World): readonly { x: number; y: number; mod?: string }[] => fields.get(world)?.wards ?? [];
// The checksum's (HOR-7090): her skills' own state, which plays (a buff's length, its stacks, what it holds).
sumState('barbarian', (world) => fields.get(world));
/** The run being played, for cooldowns (which get no world): Frenzy's quickens with its stacks. */
let current: Field | null = null;

/**
 * When the warcries gear cast put on the hero run out (HOR-6746, autoSwap.ts): Battle Orders' buff in the Orders' slot,
 * an item's Battle Command's +1, and Shout's; -Infinity for none. Read, never made: the state is in the world's checksum.
 */
export function gearWarcryEnds(world: World): { battleOrders: number; battleCommand: number; shout: number } {
  const f = fields.get(world);
  const orders = f?.buffs.orders;
  return { battleOrders: orders?.skill === 'battleOrders' ? orders.until : -Infinity, battleCommand: f?.commandUntil ?? -Infinity, shout: f?.buffs.shout?.until ?? -Infinity };
}

/**
 * The warcries on the hero now and until when (HOR-8235, the HUD's buff row): the Orders' slot (Battle Orders, or his
 * own Battle Command), an item's Battle Command's +1 while his own isn't up, and Shout's. His own and gear's share each
 * slot, as D2's states do. Read, never made.
 */
export function heroWarcries(world: World): { id: 'battleOrders' | 'battleCommand' | 'shout'; until: number }[] {
  const f = fields.get(world);
  if (!f) return [];
  const out: { id: 'battleOrders' | 'battleCommand' | 'shout'; until: number }[] = [];
  const { orders, shout } = f.buffs;
  if (orders && orders.until > world.time) out.push({ id: orders.skill === 'shout' ? 'battleOrders' : orders.skill, until: orders.until });
  if (f.commandUntil > world.time && !ownCommandUp(world, f)) out.push({ id: 'battleCommand', until: f.commandUntil });
  if (shout && shout.until > world.time) out.push({ id: 'shout', until: shout.until });
  return out;
}

/** Battle Cry's reach at its first level (HOR-6746): a monster this near and not under its curse wants it cast again. */
export const BATTLE_CRY_REACH = battleCryRadius(1);

/** The run's Barbarian state; starts the upkeep the first time any of his skills is cast. */
function field(world: World): Field {
  let f = fields.get(world);
  if (!f) {
    f = {
      whirl: null,
      leap: null,
      moves: { queued: new Map(), last: null },
      frenzy: { stacks: 0, until: 0 },
      buffs: {},
      command: false,
      commandUntil: -Infinity,
      applied: { guard: 0, defense: 0, haste: 0, exposed: 1, leech: 0, command: 0 },
      terror: new Map(),
      stunned: new Map(),
      taunted: new Map(),
      wards: [],
      terrorMarks: new Marks(world, 'curseterror'),
      stunMarks: new Marks(world, 'stun'),
      // states.txt's taunt state, drawn over the monster while it lasts.
      tauntMarks: new Marks(world, 'taunt'),
      overlays: [0, 1, 2, 3, 4].map(() => new RidingOverlay(world)),
      berserkUntil: -Infinity,
      hurt: 0,
      lastLife: world.player.life,
      swings: 0,
      fixation: { target: null, stacks: 0 },
      contagion: new Map(),
      banner: null,
      bannerRing: null,
    };
    fields.set(world, f);
    everyFrame(world, 'barbarian', upkeep);
  }
  current = f;
  return f;
}

function upkeep(world: World, dt: number) {
  const f = field(world);
  const { player } = world;
  f.hurt = f.hurt * SimMath.exp(-dt / HURT_MEMORY) + Math.max(0, f.lastLife - player.life);
  f.lastLife = player.life;
  // Whirlwind's and Leap Attack's blows are weapon blows (skills.txt SrcDam 128), physical: his upkeep's tick no longer
  // carries the element of whichever cast started it (HOR-1029).
  world.source = 'whirlwind';
  if (f.whirl) dealAs(world, 'physical', () => whirlOn(world, f, f.whirl!, dt));
  world.source = f.leap?.source ?? 'leap';
  if (f.leap) dealAs(world, 'physical', () => leapOn(world, f, f.leap!, dt));
  world.source = 'grimWard';
  if (f.frenzy.stacks && world.time > f.frenzy.until) f.frenzy.stacks = 0;
  keepBuffs(world, f);
  recover(world, dt);
  for (const ward of f.wards) wardOn(world, f, ward, dt);
  f.wards = f.wards.filter((w) => w.until > world.time);
  spread(world, f);
  world.source = 'barbarian upkeep';
  scare(world, f);
  // A stunned monster stays put even if it's taunted: drawn in first, held after.
  drawIn(world, f, dt);
  holdStunned(world, f);
  f.terrorMarks.update(dt);
  f.stunMarks.update(dt);
  f.tauntMarks.update(dt);
  drawOverlays(world, f, dt);
}

/** The warcries up on him now (HOR-2252), each slot's; one run out is dropped. */
function buffsUp(world: World, f: Field) {
  const up: Buff[] = [];
  for (const slot of ['shout', 'orders'] as const) {
    const buff = f.buffs[slot];
    if (buff && buff.until > world.time) up.push(buff);
    else delete f.buffs[slot];
  }
  return up;
}

/**
 * Battle Orders' share of his life and mana taken again now, where his field is up in `world` (Kit.keepLife, HOR-6244):
 * those alone, as the rest of keepBuffs (an option changed, Frenzy's speed, Battle Command's skills) waits for his next
 * frame, which in the camp never comes.
 */
function keepLife(world: World) {
  const f = fields.get(world);
  if (!f) return;
  const up = buffsUp(world, f);
  lendOrdersLife(world, f, up, !up.some((b) => b.mod === 'warBanner'));
}

/**
 * Of his own life, beside what an Oak Sage lends (HOR-479): each warcry up's share, by its skill modifier's (HOR-2581),
 * and the same share of his maximum mana (HOR-6031: D2's Battle Orders gives item_maxmana_percent at its life's calc).
 */
function lendOrdersLife(world: World, f: Field, up: Buff[], fill: boolean) {
  let life = 0;
  for (const buff of up) life += buff.life * buffScale(world, f, buff).life;
  lendLife(world.player, 'barbarian', life, fill);
  lendMana(world.player, 'barbarian', life);
}

/**
 * Buffs as stat changes that come and go: Shout and the Orders (Battle Orders or Battle Command) stand side by side, as
 * D2's states do (HOR-2252: the newer replaced the older, so a Shout took the Orders' life). The stronger guard cuts the
 * damage he takes, the Orders raise his life, and Frenzy's stacks quicken him. Each is applied as the change from last
 * frame, so passives that scale the same stats in between keep their share.
 */
function keepBuffs(world: World, f: Field) {
  const { player } = world;
  const up = buffsUp(world, f);
  // An option changed while it's up takes over at once (HOR-2581): War Banner plants where he stands, Spikes answers.
  let changed = false;
  for (const buff of up) {
    const mod = option(world, buff.skill);
    if (mod !== buff.mod) {
      changed = true;
      if (mod) buff.mod = mod;
      else delete buff.mod;
      if (mod === 'warBanner') f.banner = { x: player.x, y: player.y };
    }
    if (mod === 'spikes') (player.onStruck ??= {}).barbarianSpikes = spikes;
  }
  // Each one's skill modifier's share of its guard, and the life its blows steal (HOR-2581).
  let guard = 0;
  let defense = 0;
  let leech = 0;
  for (const buff of up) {
    const scale = buffScale(world, f, buff);
    // Its guard is Defense (Shout's skill_armor_percent): Damage Reduced's points, physical (combat.ts physicalTaken,
    // HOR-747). The stronger of the two counts, as one buff's did.
    guard = Math.max(guard, 100 * buff.guard * scale.guard);
    defense = Math.max(defense, (buff.defense ?? 0) * scale.guard);
    leech += scale.leech;
  }
  // Once Defense is its own stat (HOR-5089), none of it: Shout's Defense goes to the roll, and the battle orders' guard,
  // which D2's don't give, goes.
  guard = asReduced(guard);
  player.damageReduced = (player.damageReduced ?? 0) + guard - f.applied.guard;
  f.applied.guard = guard;
  player.defensePercent = (player.defensePercent ?? 0) + defense - f.applied.defense;
  f.applied.defense = defense;
  // Battle Orders fills the life it adds, as D2's does. War Banner's comes and goes as he steps in and out of its reach,
  // unfilled, or each step back in would heal him; nor does an option changed while it's up fill what it gives back.
  lendOrdersLife(world, f, up, !changed && !up.some((b) => b.mod === 'warBanner'));
  bannerMark(world, f, up.some((b) => b.mod === 'warBanner'));
  strikeStats(player).lifeLeech += leech - f.applied.leech;
  f.applied.leech = leech;
  // Frenzy's stacks' speed: velocity points into his one speed pool, as D2's Frenzy's velocitypercent (frw.ts, HOR-588).
  const haste = FRENZY_VELOCITY * f.frenzy.stacks;
  addVelocity(player, haste - f.applied.haste);
  f.applied.haste = haste;
  // Berserk's guard drop is D2's berserk state (skills.txt aurastate): each blow sets it up anew, never on top of the
  // last one's (HOR-384: each blow multiplied what he took by 1.3 for a second, and with a blow every 0.6 s or less he
  // took 1.69× most of the time he fought). D2's sets his Defense to 0, which only physical attacks roll against, so
  // it exposes him to physical hits alone (HOR-1101: it took fire, cold and lightning too, while his warcries guard
  // physical hits only). Not as Damage Reduced's negative points: D2's Berserk leaves that stat alone.
  const exposed = world.time < f.berserkUntil ? BERSERK_EXPOSED : 1;
  if (exposed !== f.applied.exposed) player.physicalExposed = ((player.physicalExposed ?? 1) * exposed) / f.applied.exposed;
  f.applied.exposed = exposed;
  keepCommand(world, f);
}

/**
 * Battle Command's +1 to all skills: his own for good once cast, an item's while its length lasts (HOR-5845: an item's
 * gave it for good, so one cast from the set put away kept it after the swap back). The two never add up to +2.
 */
function keepCommand(world: World, f: Field) {
  const command = f.command || world.time < f.commandUntil ? 1 : 0;
  world.player.allSkills += command - f.applied.command;
  f.applied.command = command;
}

/** Natural Resistance: what monsters left on him wears off faster. */
function recover(world: World, dt: number) {
  const level = him(world.player).natural;
  if (!level) return;
  const a = world.afflictions;
  const extra = dt * NATURAL_RECOVERY * level;
  if (a.poison.left > 0) a.poison.left = Math.max(0, a.poison.left - extra);
  if (a.chill > 0) a.chill = Math.max(0, a.chill - extra);
}

/** What rides on him: Whirlwind's overlay, Berserk's, the buff he has up and Frenzy's, with their D2 art. */
function drawOverlays(world: World, f: Field, dt: number) {
  const { player } = world;
  const dead = player.life <= 0 && player.revives === 0;
  const shown: { name: string; behind: boolean }[] = [];
  if (!dead) {
    if (f.whirl) shown.push({ name: 'whirlwind', behind: false });
    if (world.time < f.berserkUntil) shown.push({ name: 'berserkfront', behind: false });
    for (const buff of Object.values(f.buffs)) shown.push({ name: buff.overlay, behind: false });
    if (f.frenzy.stacks > 0) shown.push({ name: 'frenzy', behind: false });
  }
  f.overlays.forEach((slot, i) => {
    const layer = shown[i];
    slot.update(layer?.name ?? null, player.x, player.y, dt, layer?.behind ?? false);
  });
}

// ——— Melee helpers ———

/**
 * Monsters within his reach his blow can hurt, nearest first: he swings past what shrugs off the casting skill's blow
 * (its element, his gear's added elements, its option's conversion: combat.ts shrugsOff), as a cast aims past what's
 * immune to it (combat.ts nearestEnemies, HOR-1031). Berserk spent its cast on a magic-immune champion and dealt it
 * nothing (HOR-3916).
 */
function inReach(world: World, reach = REACH) {
  const { player } = world;
  const d2 = (e: Enemy) => (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
  return enemiesWithin(world, player.x, player.y, player.radius + reach)
    .filter((e) => !shrugsOff(world, e))
    .sort((a, b) => d2(a) - d2(b));
}

/** Act boss, super unique, champion, then the rest. */
const toughness = (e: Enemy) => (e.rank === 'actBoss' ? 3 : e.rank === 'boss' ? 2 : e.rank === 'champion' ? 1 : 0);

/** The toughest of `list`, nearest first among equals (lists come nearest first). */
function toughest(list: Enemy[]) {
  return list.reduce<Enemy | null>((best, e) => (!best || toughness(e) > toughness(best) ? e : best), null);
}

/** toughest(), but among equals one not `marked` yet (stunned, taunted), so Stun and Taunt spread over a pack. */
function toughestFree(list: Enemy[], marked: Map<Enemy, unknown>) {
  const score = (e: Enemy) => toughness(e) * 2 + (marked.has(e) ? 0 : 1);
  return list.reduce<Enemy | null>((best, e) => (!best || score(e) > score(best) ? e : best), null);
}

/** Bosses barely budge; act bosses not at all. */
const steadiness = (e: Enemy) => (e.rank === 'actBoss' ? 0 : e.rank === 'boss' ? 0.3 : e.rank === 'breakable' ? 0 : 1);

function knockBack(world: World, e: Enemy, from: { x: number; y: number }, distance: number) {
  // Only as far as it can stand: a wall or a blocking prop stops it (combat.ts shove, HOR-2160).
  shove(world, e, from, distance * steadiness(e));
}

/** An axe blow: a strike (Axe Mastery's critical strike can double it), D2's blood spurt away from him, and a shove. */
function blow(world: World, e: Enemy, damage: number, knock = 0, overlay?: string) {
  if (e.dead) return;
  const { player } = world;
  // His weapon's blow, Berserk's magic one too (strikes.ts strike's `blow`, HOR-4074).
  // Its blood is the monster's own, as any hit's (cosmetics.ts bleed, HOR-4952).
  strike(world, e, damage, 0, false, true);
  if (overlay) spawnMissile(world, overlay, e.x, e.y, { follow: e });
  if (knock) knockBack(world, e, player, knock);
}

/** Faces him toward a monster, as D2 turns a hero to what he swings at. */
function face(world: World, e: { x: number; y: number }) {
  const { player } = world;
  const d = SimMath.hypot(e.x - player.x, e.y - player.y);
  if (d < 1) return;
  player.facingX = (e.x - player.x) / d;
  player.facingY = (e.y - player.y) / d;
}

/** Whether he's in trouble, for Howl (HOR-373): low on life, or losing it fast. */
export function inTrouble(world: World, f: { hurt: number }) {
  const { player } = world;
  return player.life < HOWL_LIFE * player.maxLife || f.hurt >= HOWL_HURT * player.maxLife;
}

/** Whether a whirl or a leap has him: his other attacks still land, but don't take over his animation. */
const busy = (f: Field) => !!(f.whirl || f.leap);

/** Seconds a movement skill refused mid-move still waits its turn without asking again (waitsTurn): a few frames. */
const WAIT_ASKED = 0.2;

/**
 * Whether movement skill `id` (Leap, Leap Attack, Whirlwind) waits its turn (HOR-6418): while a whirl or a leap has him,
 * and once it ends, while another refused meanwhile waits and `id` took the last turn. Each fires on its own timer, as
 * the auto-cast's rule has it (HOR-3151); before, the first in his list always won the frame a move ended, and with a
 * fast cast rate a Whirlwind ready again by the end of each spin kept Leap Attack from ever leaping. A try that gets its
 * turn takes it, whether or not it finds somewhere to go. One waits only while it still asks (WAIT_ASKED): a charge's or a
 * proc's try that never comes again holds nothing up.
 */
function waitsTurn(world: World, f: Field, id: string) {
  const { moves } = f;
  if (busy(f)) {
    moves.queued.set(id, world.time);
    return true;
  }
  for (const [other, at] of moves.queued) if (world.time - at > WAIT_ASKED) moves.queued.delete(other);
  if (moves.last === id && [...moves.queued.keys()].some((other) => other !== id)) return true;
  moves.queued.delete(id);
  moves.last = id;
  return false;
}

/** Plays a mode for one swing, unless he's whirling or in the air. */
function animate(world: World, f: Field, mode: 'A1' | 'A2' | 'TH' | 'S1' | 'S3' | 'S4', duration: number) {
  if (busy(f)) return;
  world.player.action = { mode, time: 0, duration };
}

/**
 * One sweep of an axe: a full blow at `target`, and a share of it to the others in reach on that side of him (a
 * survivors cleave; D2's blows stop at one monster). No knockback, as D2's Double Swing and Frenzy have none (HOR-1187):
 * its nudges pushed the pack out of his reach.
 */
function sweep(world: World, target: Enemy, damage: number, reach: number, cleave = CLEAVE, round = false, scale?: (e: Enemy) => number) {
  const { player } = world;
  const ax = target.x - player.x;
  const ay = target.y - player.y;
  const a = SimMath.hypot(ax, ay) || 1;
  blow(world, target, damage * (scale?.(target) ?? 1));
  for (const e of inReach(world, reach)) {
    if (e === target) continue;
    const bx = e.x - player.x;
    const by = e.y - player.y;
    // Within 60° either side of the swing (Round Swing, HOR-2581: all round him).
    if (round || (ax * bx + ay * by) / (a * (SimMath.hypot(bx, by) || 1)) >= 0.5) blow(world, e, damage * cleave * (scale?.(e) ?? 1));
  }
}

/** What a skill modifier asks of swingTwice (HOR-2581). */
interface Swing {
  /** After each blow that lands (Frenzy's stacks). */
  onHit?: () => void;
  /** Once a cast, as its first blow lands (Earthsplit's count). */
  landed?: () => void;
  /** The cleave's share, and whether it goes all round him (Round Swing). */
  cleave?: number;
  round?: boolean;
  /** × each blow by the monster it lands on, the cleave's too (Headsman, Fixation). */
  scale?: (e: Enemy) => number;
}

/**
 * Two blows, A1 then A2: the first at the toughest monster in reach, the second at another one, unless the first is a
 * boss (D2's Double Swing and Frenzy hit two targets, or one twice). With a weapon in each hand (HOR-374) the second is
 * the left hand's, D2's S3 swing with its own damage; `damage` is the right hand's.
 */
function swingTwice(world: World, f: Field, damage: number, reach: number, o: Swing = {}) {
  const first = toughest(inReach(world, reach));
  if (!first) return false;
  face(world, first);
  const half = (CAST_TIME * castShare(world.player)) / 2;
  animate(world, f, 'A1', half);
  let landed = false;
  const swing = (e: Enemy, hit: number) => {
    sweep(world, e, hit, reach, o.cleave ?? CLEAVE, o.round, o.scale);
    o.onHit?.();
    if (landed) return;
    landed = true;
    o.landed?.();
  };
  schedule(world, half * 0.6, () => {
    if (first.dead) return;
    swing(first, damage);
  });
  schedule(world, half, () => {
    const now = inReach(world, reach);
    const again = toughness(first) >= 2 && !first.dead && now.includes(first);
    const second = again ? first : (now.find((e) => e !== first) ?? now[0]);
    if (!second) return;
    face(world, second);
    animate(world, f, dualWielding(world) ? 'S3' : 'A2', half);
    schedule(world, half * 0.6, () => {
      if (second.dead) return;
      asLeftHand(world, () => swing(second, damage * leftHand(world)));
    });
  });
  return true;
}

// ——— Whirlwind ———

/**
 * Where a whirl goes. Running, with monsters in his way: he whirls along on his own feet, wherever and as fast as the
 * player steers him (HOR-372; never back into what he's leaving, HOR-136), for as long as the whirl would have taken
 * him down that path. Standing: into the middle of the thickest pack near him (HOR-1188, HOR-3411), as a D2 whirlwinder
 * clicks into a pack's thick; onto a boss, and spinning on him. It cut through the toughest and 90 px on, and ended each
 * whirl at the pack's far edge or past it, for the pack to walk back to him.
 */
function whirlCourse(world: World, length: number, dervish = false) {
  const { player } = world;
  const dir = heading(player);
  // Dervish (HOR-2581): onto the toughest near him, spinning there.
  if (dervish) {
    const target = toughest(nearestEnemies(world, 12, Math.min(length, 320)));
    if (!target) return null;
    const d = SimMath.hypot(target.x - player.x, target.y - player.y) || 1;
    return { dx: (target.x - player.x) / d, dy: (target.y - player.y) / d, length: Math.max(0, d - target.radius), hold: DERVISH, carry: true };
  }
  if (dir) {
    if (!inPath(world, dir, length, WHIRL_RADIUS).length) return null;
    return { dx: dir.x, dy: dir.y, length: 0, hold: length / WHIRL_SPEED, carry: false };
  }
  // A boss near him, else the monster with the most round it (HOR-3411): the toughest went for a champion or the
  // nearest, a stray one as soon as a thicker pack.
  const near = nearestEnemies(world, PACK_CANDIDATES, Math.min(length, 320));
  const target = toughest(near.filter((e) => toughness(e) >= 2)) ?? thickest(world, near, player, WHIRL_PACK);
  if (!target) return null;
  const d = SimMath.hypot(target.x - player.x, target.y - player.y) || 1;
  // A boss he whirls onto and keeps spinning on.
  if (toughness(target) >= 2) return { dx: (target.x - player.x) / d, dy: (target.y - player.y) / d, length: Math.max(0, d - target.radius), hold: BOSS_WHIRL, carry: true };
  // Anything else: the middle of its pack, the monsters within WHIRL_PACK of it. The pack is the frame's grid's, which
  // a monster spawned since it was built (a breeder's young, one raised) isn't in yet: the target is always in it
  // (HOR-1398). An empty pack's middle was NaN, and so was the whirl, his place, and every frame drawn after it.
  const pack = enemiesWithin(world, target.x, target.y, WHIRL_PACK);
  if (!pack.includes(target)) pack.push(target);
  const cx = pack.reduce((n, e) => n + e.x, 0) / pack.length;
  const cy = pack.reduce((n, e) => n + e.y, 0) / pack.length;
  const dc = SimMath.hypot(cx - player.x, cy - player.y);
  const [dx, dy] = dc >= 1 ? [(cx - player.x) / dc, (cy - player.y) / dc] : [(target.x - player.x) / d, (target.y - player.y) / d];
  return { dx, dy, length: Math.min(length, dc), hold: Math.max(0, length - dc) / WHIRL_SPEED, carry: true };
}

function startWhirl(world: World, f: Field, course: { dx: number; dy: number; length: number; hold?: number; carry: boolean }, damage: number, radius = WHIRL_RADIUS, blaze = false) {
  const { player } = world;
  const travel = course.length / WHIRL_SPEED;
  const duration = Math.max(0.6, travel + (course.hold ?? 0));
  f.whirl = {
    x: player.x,
    y: player.y,
    dx: course.dx,
    dy: course.dy,
    length: course.length,
    carry: course.carry,
    moves: relocated(player),
    travel: Math.max(travel, 0.01),
    time: 0,
    duration,
    damage,
    radius,
    blaze,
    trail: 0,
    next: new Map(),
    spin: SimMath.atan2(course.dy, course.dx),
  };
  player.action = { mode: 'A1', time: 0, duration };
}

function whirlOn(world: World, f: Field, w: Whirl, dt: number) {
  const { player } = world;
  w.time += dt;
  // The player steers: the whirl lets go of him there and then, and he whirls on where he walks (HOR-372). So does a
  // skill that relocates him, an Assassin's Dragon Flight beside Chaos's Whirlwind: setting him back on the whirl's path
  // each frame undid her flight (HOR-5463). A nudge, scenery pushing him out, is undone as before.
  if (w.carry && (player.stillFor === 0 || relocated(player) !== w.moves)) w.carry = false;
  if (w.carry) {
    const t = Math.min(1, w.time / w.travel);
    player.x = w.x + w.dx * w.length * t;
    player.y = w.y + w.dy * w.length * t;
  }
  // D2's Whirlwind turns him through every direction while his attack frames replay: the swing's middle, over and over.
  w.spin += (dt * Math.PI * 2) / SPIN;
  player.facingX = SimMath.cos(w.spin);
  player.facingY = SimMath.sin(w.spin);
  const swing = 0.4 + 0.3 * ((w.time / 0.2) % 1);
  player.action = { mode: 'A1', time: swing * w.duration, duration: w.duration };
  // Blazing Path (HOR-2581): the ground he passes burns a moment.
  if (w.blaze && (w.trail -= dt) <= 0) {
    w.trail = BLAZE_EVERY;
    dealAs(world, 'fire', () => spawnZone(world, player.x, player.y, w.radius * 0.6, w.damage * BLAZE_TICK, 1.5, 'firesmall'));
  }
  for (const e of enemiesWithin(world, player.x, player.y, w.radius)) {
    if ((w.next.get(e) ?? 0) > w.time) continue;
    w.next.set(e, w.time + WHIRL_EVERY);
    // With a weapon in each hand, each hit strikes with both, the right then the left, as D2's Whirlwind with two melee
    // weapons does (HOR-4644).
    blow(world, e, w.damage);
    if (dualWielding(world) && !e.dead) asLeftHand(world, () => blow(world, e, w.damage * leftHand(world)));
  }
  if (w.time < w.duration) return;
  f.whirl = null;
  player.action = null;
}

// ——— Leap ———

/** The middle of the nearest pack within `range`, or null. */
function packCentre(world: World, range: number) {
  const near = nearestEnemies(world, 8, range);
  if (!near.length) return null;
  const x = near.reduce((s, e) => s + e.x, 0) / near.length;
  const y = near.reduce((s, e) => s + e.y, 0) / near.length;
  return { x, y };
}

/**
 * Where a leap he stands for comes down (HOR-3411): the middle of the thickest pack in reach, the monsters within
 * PACK_RADIUS of the one with the most round it, no further than LEAP_RANGE. The middle of the nearest eight came down
 * between a stray one and the pack past it.
 */
function packLanding(world: World) {
  const { player } = world;
  const target = thickest(world, nearestEnemies(world, PACK_CANDIDATES, LEAP_RANGE));
  if (!target) return null;
  // The frame's grid may not hold a monster spawned since it was built: the target is always in its pack (HOR-1398).
  const pack = enemiesWithin(world, target.x, target.y, PACK_RADIUS);
  if (!pack.includes(target)) pack.push(target);
  const x = pack.reduce((s, e) => s + e.x, 0) / pack.length - player.x;
  const y = pack.reduce((s, e) => s + e.y, 0) / pack.length - player.y;
  const d = SimMath.hypot(x, y);
  const k = d > LEAP_RANGE ? LEAP_RANGE / d : 1;
  return { x: player.x + x * k, y: player.y + y * k };
}

/**
 * Where a leap along his run comes down (HOR-136): just short of the first monster in his way, else LEAP_RANGE on. Only
 * with monsters near him: it's a fighting leap, not a way to travel. Never past where a click walks him nor past a
 * chest or an item in his way (HOR-372): with less room than LEAP_MIN, he walks.
 */
function leapAhead(world: World, dir: { x: number; y: number }) {
  const { player } = world;
  if (!nearestEnemies(world, 1, LEAP_RANGE).length) return null;
  const [first] = inPath(world, dir, LEAP_RANGE, 30);
  const along = first ? (first.x - player.x) * dir.x + (first.y - player.y) * dir.y - first.radius - player.radius : LEAP_RANGE;
  const length = Math.min(LEAP_RANGE, Math.max(LEAP_MIN, along), reachAhead(world, dir, LEAP_RANGE));
  if (length < LEAP_MIN) return null;
  return { x: player.x + dir.x * length, y: player.y + dir.y * length };
}

/**
 * Where a leap or Leap Attack along his run comes down, or null: none in heading()'s grace after a let-go, when the
 * player isn't steering him anywhere yet (HOR-372). `standing` is for when he stands.
 */
function leapSpot(world: World, standing: () => { x: number; y: number } | null) {
  const { player } = world;
  const dir = heading(player);
  if (!dir) return standing();
  return steering(player) ? leapAhead(world, dir) : null;
}

function startLeap(world: World, f: Field, tx: number, ty: number, onLand: Leap['onLand']) {
  const { player } = world;
  f.leap = { x: player.x, y: player.y, tx, ty, steered: !!steering(player), time: 0, duration: LEAP_TIME, onLand, source: world.source ?? 'leap' };
  face(world, { x: tx, y: ty });
  // His S1 is D2's leap: crouch, up and over, land.
  player.action = { mode: 'S1', time: 0, duration: LEAP_TIME };
}

function leapOn(world: World, f: Field, leap: Leap, dt: number) {
  const { player } = world;
  leap.time += dt;
  const d = SimMath.hypot(leap.tx - leap.x, leap.ty - leap.y);
  // Steered off it, he comes down where he is and walks on (HOR-372).
  if (d > 1 && steeredOff(player, { x: (leap.tx - leap.x) / d, y: (leap.ty - leap.y) / d }, leap.steered)) {
    f.leap = null;
    player.action = null;
    leap.onLand(world);
    return;
  }
  // Off the ground after the crouch, down before the landing frames.
  const t = Math.min(1, Math.max(0, (leap.time / leap.duration - 0.2) / 0.6));
  player.x = leap.x + (leap.tx - leap.x) * t;
  player.y = leap.y + (leap.ty - leap.y) * t;
  if (leap.time < leap.duration * 0.8) return;
  f.leap = null;
  leap.onLand(world);
}

/**
 * Leap's landing: monsters around are hurt and thrown back (D2's leapknockback); `knock` false for Leap Attack's, whose
 * D2 strike throws nothing back (HOR-1187). No `damage` (an item's Leap), no blow.
 */
function landing(world: World, radius: number, damage: number, knock = true) {
  const { player } = world;
  for (const e of enemiesWithin(world, player.x, player.y, radius)) {
    if (damage > 0) blow(world, e, damage);
    if (knock) knockBack(world, e, player, 60);
  }
}

// ——— Double Throw ———

/** One thrown axe: it spins through what it hits on the Pierce chance (Throwing Mastery). */
function throwAxe(world: World, angle: number, damage: number, pierce: number, onFly?: (w: World, p: Projectile) => void, knock = 0, leftHand = false) {
  const { player } = world;
  fire(world, 'doubleThrow', player.x, player.y, angle, 480, {
    damage,
    leftHand,
    life: 0.9,
    radius: knock ? 10 : 7,
    pierce,
    missile: 'throwaxe',
    ...(onFly && { onFly }),
    onHit: (w, _axe, e) => {
      // Great Axe (HOR-2581): it throws back what it strikes.
      if (knock) knockBack(w, e, w.player, knock);
    },
  });
}

/**
 * Axes at `count` monsters, the toughest first, from both hands in turn (his throw, TH); `damage` is an axe's, Throwing
 * Mastery in. With a weapon in each hand (HOR-374), the right hand's half go in his TH and the left hand's after them in
 * D2's left-hand throw (S4), with the left weapon's damage; with one, every axe is the right hand's, in one throw.
 */
function throwAxes(world: World, f: Field, count: number, damage: number, pierce: number, onFly?: (w: World, p: Projectile) => void, knock = 0, at?: Enemy) {
  const near = nearestEnemies(world, Math.max(count, 8), TARGET_RANGE);
  if (!near.length) return false;
  const first = at ?? toughest(near)!;
  // Bullseye (HOR-2581): every axe at the one.
  const targets = at ? [at] : [first, ...near.filter((e) => e !== first)].slice(0, count);
  const time = CAST_TIME * castShare(world.player);
  face(world, first);
  const volley = (from: number, to: number, start: number, length: number, hit: number, left = false) => {
    for (let i = from; i < to; i++) {
      const t = targets[i % targets.length];
      // One axe a throw leaves as the throw does (D2's TH lets go at its middle); more, spread over it.
      const at = to - from === 1 ? 0.5 : 0.35 + (0.3 * (i - from)) / (to - from - 1);
      schedule(world, start + length * at, () => {
        const spread = count > 2 ? (simRandom() - 0.5) * 0.12 : 0;
        throwAxe(world, angleTo(world.player, t) + spread, hit, pierce, onFly, knock, left);
      });
    }
  };
  if (!dualWielding(world)) {
    animate(world, f, 'TH', time);
    volley(0, count, 0, time, damage);
    return true;
  }
  const half = time / 2;
  const right = Math.ceil(count / 2);
  animate(world, f, 'TH', half);
  volley(0, right, 0, half, damage);
  schedule(world, half, () => animate(world, f, 'S4', half));
  volley(right, count, half, half, damage * leftHand(world), true);
  return true;
}

// ——— Warcries ———

/** D2's yell: its shockwave missiles flying out in a ring around him. */
function shockwave(world: World, missile: string) {
  const { player } = world;
  const anim = world.art.missiles[missile];
  if (!anim) return;
  for (let i = 0; i < SHOCKWAVE_MISSILES; i++) {
    const a = (i / SHOCKWAVE_MISSILES) * Math.PI * 2;
    const dx = SimMath.cos(a);
    const dy = SimMath.sin(a) * 0.5;
    spawnMissile(world, missile, player.x + dx * 10, player.y + dy * 10, {
      direction: missileDirection(dx, dy, anim.directions),
      vx: dx * SHOCKWAVE_SPEED,
      vy: dy * SHOCKWAVE_SPEED,
    });
  }
}

/**
 * Puts monsters to flight from `from` for `duration` seconds (less for bosses; never act bosses).
 *
 * Overlapping Grim Wards act as one (HOR-8715, the owner, 28 Nov): one fleeing a totem isn't scared by another till that
 * flight ends, while the totem it flees keeps it running as before. At high Faster Cast Rate three or four stood at once,
 * and each one's half-second scare turned it to run from that one, so it zigzagged among them, its flight never ending.
 */
function terrify(world: World, f: Field, list: Enemy[], from: { x: number; y: number }, duration: number, to?: { x: number; y: number }) {
  const ward = f.wards.some((w) => w === from);
  for (const e of list) {
    // None on a monster D2 never frightens: an act boss, a Prime Evil, the Clone (HOR-9561, enemies.ts swayed).
    const time = swayed(e) ? duration * FEAR[e.rank] : 0;
    if (time <= 0) continue;
    const until = world.time + time;
    const t = f.terror.get(e);
    if (ward && t?.ward && t.from !== from && world.time < t.until) continue;
    if (t) {
      t.until = Math.max(t.until, until);
      t.from = from;
      t.to = to;
      if (ward) t.ward = true;
      else delete t.ward;
    } else f.terror.set(e, { until, from, heading: e.heading, ...(to && { to }), ...(ward && { ward: true as const }) });
    f.terrorMarks.put(e, until);
  }
}

/** Frightened monsters run from what scared them and don't attack until it wears off. */
function scare(world: World, f: Field) {
  for (const [e, t] of f.terror) {
    if (e.dead || world.time >= t.until) {
      // Where it was going, unless that was gear's flee run out meanwhile (HOR-1040).
      if (!e.dead) e.heading = headingBack(world, e, t.heading);
      f.terror.delete(e);
      continue;
    }
    // In a tier's last wave a champion or a unique keeps coming at him, its fear held for when it ends (HOR-9420).
    if (lastWaveElite(world, e)) {
      e.heading = headingBack(world, e, t.heading);
      continue;
    }
    // Toward the Lure it was sent to (HOR-8669), else away from what scared it.
    const dx = t.to ? t.to.x - e.x : e.x - t.from.x;
    const dy = t.to ? t.to.y - e.y : e.y - t.from.y;
    const d = SimMath.hypot(dx, dy) || 1;
    // Walking monsters follow a heading; ranged ones hold their distance anyway, and none of them strike.
    e.heading = { x: dx / d, y: dy / d };
    e.attackCooldown = Math.max(e.attackCooldown, 0.25);
    e.skillCooldown = Math.max(e.skillCooldown, 0.25);
  }
}

/** Stuns a monster for `duration` seconds, less by its rank (`byRank`: Howl's Cower holds as fear does). */
function stun(world: World, f: Field, e: Enemy, duration: number, byRank: Record<EnemyRank, number> = STUN_BY_RANK) {
  const time = duration * byRank[e.rank];
  if (time <= 0) return;
  const until = world.time + time;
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

/**
 * Taunts a monster for `duration` seconds: its blows lose `weaken` of their damage, its attack rating `aim` of it (an
 * item's, HOR-5884), and (most) come at him.
 */
function taunt(world: World, f: Field, e: Enemy, duration: number, weaken: number, aim = 0) {
  const until = world.time + duration;
  const t = f.taunted.get(e);
  // The latest taunt calls it out: to him, or to the mercenary casting it (world.player while he acts).
  e.tauntedBy = world.player;
  if (t) {
    t.by = world.player;
    t.until = Math.max(t.until, until);
    if (weaken > t.weaken) {
      bluntBlows(e, (1 - weaken) / (1 - t.weaken));
      t.weaken = weaken;
    }
    if (aim > t.aim) {
      e.aimKept = ((e.aimKept ?? 1) * (1 - aim)) / (1 - t.aim);
      t.aim = aim;
    }
  } else {
    bluntBlows(e, 1 - weaken);
    if (aim) e.aimKept = (e.aimKept ?? 1) * (1 - aim);
    f.taunted.set(e, { until, weaken, aim, by: world.player, x: e.x, y: e.y });
  }
  f.tauntMarks.put(e, until);
  // No D2 art: a red mark over its head as it's called out.
  if (!world.art.missiles.taunt) flash(world, 0.5, e.x, e.y - e.radius - 20, (g) => g.circle(0, 0, 7).fill({ color: 0xd02a1a, alpha: 0.9 }));
}

/**
 * Taunted monsters come at whoever called them out (him, or a Barbarian mercenary) at their walking pace at least,
 * whatever they'd rather do: what they came at him of their own accord this frame is topped up to a step (a shooter
 * holding its distance or backing off is walked in, and holds its fire until it's in reach). A swing or a recoil plays out where it is; a shove from his blows mostly stands.
 */
function drawIn(world: World, f: Field, dt: number) {
  for (const [e, t] of f.taunted) {
    // A mercenary's taunt ends as he falls (HOR-1685).
    if (e.dead || world.time >= t.until || (t.by.hireling && t.by.life <= 0)) {
      if (!e.dead) {
        bluntBlows(e, 1 / (1 - t.weaken));
        if (t.aim) e.aimKept = (e.aimKept ?? 1) / (1 - t.aim);
      }
      e.tauntedBy = undefined;
      f.taunted.delete(e);
      continue;
    }
    const player = t.by;
    const dx = player.x - e.x;
    const dy = player.y - e.y;
    const d = SimMath.hypot(dx, dy) || 1;
    const close = e.radius + player.radius + TAUNT_CLOSE;
    if (DRAWN[e.rank] && !ROOTED.has(e.type.behaviour) && !e.anim && !e.retiring && !e.dummy && d > close) {
      const pace = e.speed * (e.chilledFor > 0 ? CHILL_SLOW : 1) * dt;
      const came = ((e.x - t.x) * dx + (e.y - t.y) * dy) / d;
      const step = Math.min(d - close, Math.max(0, pace - came), 2 * pace);
      if (step > 0) {
        e.x += (dx / d) * step;
        e.y += (dy / d) * step;
        e.sprite.position.set(e.x, e.y);
        e.sprite.zIndex = e.y;
        // Walking at him, whatever it was doing.
        const walk = e.anims?.WL;
        if (walk) {
          e.direction = d2Direction(dx, dy, walk.directions);
          e.sprite.texture = animFrame(walk, e.direction, e.animTime, walk.fps ? Math.min(walk.fps, WALK_FPS * 1.5) : WALK_FPS);
        }
      }
      e.skillCooldown = Math.max(e.skillCooldown, 0.25);
    }
    t.x = e.x;
    t.y = e.y;
  }
}

/** A Grim Ward scares whatever comes near it, every half second while it stands. */
function wardOn(world: World, f: Field, ward: Ward, dt: number) {
  // Martyr Totem (HOR-2581): it bursts as it falls, out to twice its radius, where its fear has sent them (HOR-3487).
  if (ward.burst && ward.until <= world.time) {
    const burst = ward.burst;
    const reach = ward.radius * MARTYR_REACH;
    ward.burst = 0;
    dealAs(world, 'physical', () => damageArea(world, ward.x, ward.y, reach, burst));
    flash(world, 0.3, ward.x, ward.y, (g) => g.circle(0, 0, reach).fill({ color: 0x8a2a1a, alpha: 0.4 }));
  }
  ward.pulse -= dt;
  if (ward.pulse > 0 || ward.until <= world.time) return;
  ward.pulse = 0.5;
  // Lure: drawn in to mill round it; Dread Ward: no fear, they take more within it.
  if (ward.mod === 'lure') for (const e of enemiesWithin(world, ward.x, ward.y, ward.radius * 1.5)) pull(world, e, ward, LURE_PULL);
  else if (ward.mod === 'dreadWard') for (const e of enemiesWithin(world, ward.x, ward.y, ward.radius)) curse(world, e, DREAD, 0.6, undefined, 'dreadWard');
  else terrify(world, f, enemiesWithin(world, ward.x, ward.y, ward.radius), ward, ward.fear);
}

/**
 * Shout, Battle Orders and Battle Command: each renews its own slot (HOR-2252), as D2's states do; Shout and the Orders
 * stand together, and Battle Command takes Battle Orders' slot.
 */
function raiseBuff(world: World, f: Field, buff: Buff, cast: string) {
  const slot = slotOf(buff.skill);
  const was = f.buffs[slot];
  const fresh = !was || was.overlay !== buff.overlay;
  f.buffs[slot] = buff;
  if (fresh || cosmeticRandom() < 0.5) spawnMissile(world, cast, world.player.x, world.player.y, { follow: world.player });
}

// ——— Passives that do more than raise a stat ———

/**
 * A weapon mastery at `level`, brought up to date with the weapon he holds (HOR-1102): Axe Mastery's damage and
 * critical strike while it's of the mastery's kind, nothing otherwise. syncPassives runs it on every sync (refresh), so
 * a weapon put on or taken off moves it at once; apply() runs it as the level changes, to 0 as the passive goes.
 */
function keepMastery(p: Player, id: Mastery, level: number) {
  const h = him(p);
  const was = h.masteries[id] ?? { damage: 0, crit: 0 };
  const fits = level > 0 && isItemType(heldType(p), MASTERY_WEAPON[id]);
  const now = fits ? { damage: MASTERY_DAMAGE(masteryD2(p, id, level)), crit: AXE_CRIT(level) } : { damage: 0, crit: 0 };
  if (now.damage === was.damage && now.crit === was.crit) return;
  p.mastery.physical += now.damage - was.damage;
  strikeStats(p).crit += now.crit - was.crit;
  h.masteries[id] = now;
}

/** A weapon mastery's damage and critical strike at its card's `l` (no gear), in whole percents. */
const masteryDamage = (l: number) => Math.round(MASTERY_DAMAGE(d2Level(Math.min(5, l), 5) + Math.max(0, l - 5) * GEAR_D2_LEVELS) * 100);
const masteryCrit = (l: number) => Math.round(AXE_CRIT(l) * 100);

/** A weapon mastery's passive, its card (`text`) naming its weapon and saying what it gives at each level (HOR-1100). */
function weaponMastery(id: Mastery, name: string, text: (l: number) => string) {
  return {
    name,
    tree: 2,
    maxLevel: 5,
    weapon: MASTERY_WEAPON[id],
    describe: text(1),
    at: text,
    apply: (p: Player, to: number) => keepMastery(p, id, to),
    refresh: (p: Player, level: number) => keepMastery(p, id, level),
  } as const;
}
/**
 * Increased Stamina at `level` (HOR-5223): life a second, a share of his maximum life as it is now (Battle Orders' and an
 * Oak Sage's in), on Player.regen beside gear's Replenish Life and Charsi's. Taken again whenever his life changes.
 */
function keepStamina(p: Player, level: number) {
  const h = him(p);
  const given = p.maxLife * STAMINA(level);
  if (given === h.stamina) return;
  p.regen += given - h.stamina;
  h.stamina = given;
}


/**
 * The physical damage his Strength gives at his level, kept in his masteries as he levels. His alone, as the stat
 * points it stands in for are (HOR-1036): a skill of his lent by gear to another class (Blackhand Key's Grim Ward
 * charges, gearSkills.ts borrowed) runs his update on her, and gave her +30% and 1% a level for good.
 */
const strengthGiven = new WeakMap<Player, number>();
function keepStrength(p: Player) {
  if (p.cls !== 'barbarian') return;
  const bonus = (STRENGTH_AT_1 + STRENGTH_PER_LEVEL * (p.level - 1)) / 100;
  const given = strengthGiven.get(p) ?? 0;
  if (bonus === given) return;
  p.mastery.physical += bonus - given;
  // Strength's, so a weapon blow takes it by the weapon (combat.ts physicalPool, HOR-1068): none with a bow.
  p.strDamage = (p.strDamage ?? 0) + bonus - given;
  strengthGiven.set(p, bonus);
}

/**
 * Find Potion and Find Item: what the monsters slain this frame leave him. The kit's update runs after everything that
 * can kill and before the game sweeps the dead away, so each is seen once. Slain, not just gone: a monster that left
 * (its area behind him, a hatched egg) still has its life. Baal's summons leave nothing, as they leave no gold, and
 * nor does one gear laid to rest (Slain Monsters Rest in Peace): D2 finds on corpses.
 */
function findOnTheSlain(world: World) {
  const h = him(world.player);
  if (!h.potion && !h.find) return;
  // Nor once Tools of the Trade's run is won (HOR-8942): nothing drops after The Smith's fall, as nothing is picked up.
  if (world.craft?.won) return;
  for (const e of world.enemies) {
    if (!e.dead || e.life > 0 || e.summoned || e.rank === 'breakable' || e.restInPeace) continue;
    if (h.potion && simRandom() < FIND_POTION * h.potion && potionsAbout(world) < MAX_POTIONS) {
      spawnPickup(world, 'potion', e.x - 10, e.y - 4, 0);
      play('findPotion.cast');
    }
    const odds = FIND_ITEM[e.rank];
    // In the Pit a corpse holds no gold or item (HOR-8179, pit.ts pitTier): Find Potion alone.
    if (!h.find || !odds || pitTier(world)) continue;
    if (simRandom() < odds.gold * h.find) {
      // A pile like the ones monsters drop, a champion's bigger.
      const gold = e.rank === 'champion' ? 5 + Math.floor(simRandom() * 10) : 1 + Math.floor(simRandom() * 3);
      spawnPickup(world, 'gold', e.x + 10, e.y - 6, gold);
      play('findItem.cast');
    }
    if (simRandom() < odds.item * h.find) {
      dropItem(world, e.x + 4, e.y - 12);
      play('findItem.cast');
    }
  }
}

/** The healing potions lying in view (HOR-1490), whoever left them. */
function potionsAbout(world: World) {
  const { player, view } = world;
  let n = 0;
  for (const p of world.pickups) if (p.kind === 'potion' && !p.dead && Math.abs(p.x - player.x) <= view.halfW && Math.abs(p.y - player.y) <= view.halfH) n++;
  return n;
}

// ——— Skill modifiers (HOR-2581, skillModTable.ts): what his options' own code reads ———

/** The option the hero has on for `skill`, if any. */
// A proc or a charge casts with none of her options (HOR-5261), a "+N" line of her own skill with hers (HOR-9296, castOption).
const option = (world: World, skill: string) => castOption(world, skill);

/** Double Swing's Earthsplit, Twin Fang; Frenzy's Round Swing and Fixation; the element options' cost. */
const EARTHSPLIT_EVERY = 3;
const EARTHSPLIT = 1;
const EARTHSPLIT_MOST = 4;
const EARTHSPLIT_LENGTH = 220;
const EARTHSPLIT_BLOWS = 0.85;
const HEADSMAN = 1.35;
const HEADSMAN_REST = 0.75;
/** Headsman's share on `e`: more on a champion, a super unique or an act boss, less on the rest. */
const headsman = (e: Enemy) => (toughness(e) >= 1 ? HEADSMAN : HEADSMAN_REST);
const ROUND_SWING = 0.25;
const ROUND_SWING_BLOWS = 0.85;
/** Fixation: FIXATION_STEP stacks a swing at the same mark, each FIXATION more, FIXATION_MOST at most: +4% a swing, up to +20%. */
const FIXATION = 0.02;
const FIXATION_STEP = 2;
const FIXATION_MOST = 10;
const ELEMENT = 1.35;
/** Bash's Hurl and Pin. */
const HURL = 1;
const HURL_KNOCK = 4;
const HURL_CRASH = 0.6;
const HURL_MOST = 3;
const PIN = 0.85;
const PIN_TAKEN = 0.2;
const PIN_TIME = 3;
/** Stun's Concussion, Crack and Aftershock. */
const CONCUSSION = 0.8;
const CONCUSSION_SHARE = 0.4;
const CONCUSSION_MOST = 3;
const CONCUSSION_REACH = 70;
const CRACK = 0.12;
const CRACK_STUN = 0.6;
const AFTERSHOCK_STUN = 0.75;
const AFTERSHOCK = 0.08;
const AFTERSHOCK_MOST = 4;
const AFTERSHOCK_REACH = 60;
/** Leap's Gather, Earthshaker and Hammerfall. */
const GATHER = 0.95;
const GATHER_REACH = 1.5;
const RUMBLE = 0.5;
const RUMBLE_AGAIN = 0.4;
const HAMMERFALL_REACH = 0.5;
const HAMMERFALL = 1.5;
const HAMMERFALL_STUN = 0.5;
/** Double Throw's and Lacerator's Return; Great Axe; Bullseye. */
const THROW_RETURN = 0.4;
const LACERATOR_RETURN = 0.42;
const RETURN_AT = 0.3;
const GREAT_AXE = 2.2;
const VENOM = 1.4;
const BULLSEYE = 1.12;
/** Whirlwind's Cyclone, Dervish and Blazing Path. */
const CYCLONE_RADIUS = 120;
const CYCLONE = 0.72;
const DERVISH = 2;
const DERVISH_DAMAGE = 0.93;
const BLAZING = 1.1;
const BLAZE_EVERY = 0.1;
const BLAZE_TICK = 0.1;
/** War Cry's Roar and Bellow. */
const ROAR = 0.5;
const ROAR_STUN = 0.5;
const ROAR_AGAIN = 0.5;
const THUNDER_CRY = 1.4;
const BELLOW_REACH = 1.6;
const BELLOW = 1.7;
const BELLOW_STUN = 1.5;
const BELLOW_CONE = Math.PI / 4;
/** Concentrate's Shatter, Crush and Storm Blow. */
const SHATTER = 0.8;
const SHATTER_SPLASH = 100 / 60;
const CRUSH = 0.045;
const CRUSH_MOST = 5;
const CRUSH_TIME = 3;
const STORM_ARCS = 3;
const STORM_REACH = 120;
/** Berserk's Gore, Overhead and Blood Rage. */
const GORE = 0.85;
const GORE_BURST = 0.3;
const GORE_MOST = 4;
const GORE_REACH = 70;
const OVERHEAD = 1.9;
const OVERHEAD_STUN = 0.6;
const BLOOD_RAGE = 1.5;
// Above 40% it cost 15%, so it paid only if he spent 23% of his time below: 5% breaks even at 9% (HOR-3519).
const BLOOD_RAGE_REST = 0.95;
const BLOOD_RAGE_LIFE = 0.4;
/** Leap Attack's Quake and Hammerfall. */
const QUAKE_STRIKE = 0.75;
const QUAKE = 0.08;
const QUAKE_TIME = 2;
const LEAP_HAMMER = 1.3;
const LEAP_HAMMER_STUN = 1;
/** Howl's Cower, Echo and War Howl; Taunt's Rabble and Challenge; Battle Cry's Mark, Rolling Cry and Contagion. */
const COWER = 0.5;
const ECHO_DELAY = 2;
const WAR_HOWL = 0.5;
const RABBLE = 5;
const CHALLENGE = 0.2;
const MARK = 2;
const MARK_TIME = 1.5;
const ROLLING_REACH = 1.8;
// A melee Barbarian hits only what the plain reach already holds: 40% less on all of it never paid (HOR-3519).
const ROLLING = 0.85;
const CONTAGION_REACH = 0.6;
const CONTAGION_SPREAD = 80;
/** Grim Ward's Lure, Dread Ward and Martyr Totem; Shout's Last Stand, Rally and Spikes; the Orders' three. */
const LURE_TIME = 0.7;
const LURE_PULL = 30;
const DREAD = 0.25;
const MARTYR_TIME = 0.6;
const MARTYR_BLOWS = 3;
const MARTYR_REACH = 2;
const LAST_STAND_LIFE = 0.4;
const RALLY_REACH = 150;
const RALLY_SWARM = 10;
const SPIKES = 0.5;
export const BANNER_REACH = 220;
const BANNER = 1.5;
/** War Banner's ring on the floor (bannerMark): D2's gold. */
const BANNER_COLOR = 0xc7b377;
const BLOODLUST = 0.04;
const SECOND_WIND = 0.25;

/** Damage of his on `e` that isn't a weapon blow: no crit, Crushing Blow or procs (what a modifier spills onto others). */
const spill = (world: World, e: Enemy, damage: number) => dealAs(world, 'physical', () => damageEnemy(world, e, damage));

/** Up to `most` monsters within `reach` of `e`, nearest first, never `e`. */
const besides = (world: World, e: { x: number; y: number }, most: number, reach: number, not?: Enemy) => nearestEnemies(world, most, reach, e, new Set(not ? [not] : []));

/** A mark that stacks (Concentrate's Crush): its mark takes `step` more a blow within `time`, up to `most`. */
const stacks = new WeakMap<Enemy, { n: number; until: number }>();
function stackMark(world: World, e: Enemy, key: string, step: number, most: number, time: number) {
  const was = stacks.get(e);
  const n = Math.min(most, (was && was.until > world.time ? was.n : 0) + 1);
  stacks.set(e, { n, until: world.time + time });
  curse(world, e, step * n, time, undefined, key);
}

/** Shout's and the Orders' modifiers (HOR-2581): what share of the buff's guard and life holds now, and what his blows steal. */
function buffScale(world: World, f: Field, buff: Buff) {
  const { player } = world;
  switch (buff.mod) {
    case 'lastStand':
      return { guard: player.life < LAST_STAND_LIFE * player.maxLife ? 2 : 0.5, life: 1, leech: 0 };
    case 'rally':
      return { guard: 0.5 + Math.min(1, enemiesWithin(world, player.x, player.y, RALLY_REACH).length / RALLY_SWARM), life: 1, leech: 0 };
    case 'spikes':
      return { guard: SPIKES, life: 1, leech: 0 };
    case 'warBanner': {
      const near = f.banner && SimMath.hypot(player.x - f.banner.x, player.y - f.banner.y) <= BANNER_REACH;
      return near ? { guard: BANNER, life: BANNER, leech: 0 } : { guard: 0, life: 0, leech: 0 };
    }
    case 'bloodlust':
      return { guard: 1, life: 0, leech: BLOODLUST };
    // Its full guard (HOR-3519): halving it as well cost more blows taken than its heal gave back.
    case 'secondWind':
      return { guard: 1, life: 0.5, leech: 0 };
  }
  return { guard: 1, life: 1, leech: 0 };
}

/**
 * War Banner's reach on the floor (HOR-3480): a plain ring of BANNER_REACH round where it was cast, while the buff holds.
 * Its guard and life hold only inside it, and with nothing to show where that was, they read as vanishing as he walked or
 * whirled out of it. D2 has no ground mark for Battle Orders (its art is an overlay on him), so the ring is a plain one.
 */
function bannerMark(world: World, f: Field, up: boolean) {
  const ring = f.bannerRing;
  if (!up || !f.banner) {
    if (ring && !ring.destroyed) ring.destroy();
    f.bannerRing = null;
    return;
  }
  if (!ring || ring.destroyed || ring.parent !== world.layer) {
    const g = new Graphics()
      .circle(0, 0, BANNER_REACH)
      .fill({ color: BANNER_COLOR, alpha: 0.05 })
      .circle(0, 0, BANNER_REACH)
      .stroke({ width: 2, color: BANNER_COLOR, alpha: 0.45 });
    g.label = 'war banner';
    // Flat on the floor, under every unit (effects.ts spawnZone's flat ground).
    g.zIndex = GROUND_Z + 1;
    world.layer.addChild(g);
    f.bannerRing = g;
  }
  f.bannerRing!.position.set(f.banner.x, f.banner.y);
}

/**
 * Gear's Battle Orders (Call to Arms) at the item's D2 level `d2` (HOR-5261): D2 1.14's +35% maximum life and 3% a
 * level, and nothing more, where ours, Shout's evolution, carries Shout's guard (up to half the damage taken) and grows
 * by evolvedScale with the line's levels.
 */
export const gearOrdersLife = (d2: number) => (35 + 3 * (Math.max(1, d2) - 1)) / 100;

/** Battle Orders' and Command's casts (HOR-2581): War Banner plants where he stands; Second Wind heals. */
function orders(world: World, f: Field, mod: string | undefined) {
  const { player } = world;
  if (mod === 'warBanner') f.banner = { x: player.x, y: player.y };
  if (mod === 'secondWind') player.life = Math.min(player.maxLife, player.life + SECOND_WIND * player.maxLife);
}

/**
 * Shout's Spikes (HOR-2581, Player.onStruck): while it's up, a melee blow on him strikes back once for a maxed Double
 * Swing's, whatever it hit for (the design's cap of about two maxed blows, under it). Not a missile, an aura's tick nor a
 * blow's other parts (its element, an Enchanted share: types.ts Blow).
 */
function spikes(world: World, _taken: number, _element: unknown, by: Enemy | null, struck: Blow | null) {
  if (struck?.kind !== 'melee' || !struck.first) return;
  const f = fields.get(world);
  const shout = f?.buffs.shout;
  if (!shout || shout.until <= world.time || shout.mod !== 'spikes' || !by || by.dead) return;
  spill(world, by, MAXED_BLOW * attackPower(world, 'physical'));
}

/** Battle Cry's Contagion (HOR-2581): a cursed monster that dies passes the curse to all near it, for what's left of it. */
function spread(world: World, f: Field) {
  for (const [e, c] of f.contagion) {
    if (c.until <= world.time) {
      f.contagion.delete(e);
      continue;
    }
    if (!e.dead) continue;
    f.contagion.delete(e);
    for (const o of enemiesWithin(world, e.x, e.y, CONTAGION_SPREAD)) {
      if (o.dead || f.contagion.has(o)) continue;
      curse(world, o, c.amp, c.until - world.time, 'battlecry');
      f.contagion.set(o, { ...c });
    }
  }
}

/** Double Swing's Earthsplit: the ground cracks ahead of him, striking the nearest along the crack. */
function earthsplit(world: World, damage: number) {
  const { player } = world;
  const to = { x: player.x + player.facingX * EARTHSPLIT_LENGTH, y: player.y + player.facingY * EARTHSPLIT_LENGTH };
  const along = alongLine(world, player, to, 20).sort((a, b) => SimMath.hypot(a.x - player.x, a.y - player.y) - SimMath.hypot(b.x - player.x, b.y - player.y));
  for (const e of along.slice(0, EARTHSPLIT_MOST)) blow(world, e, damage);
  const { x, y } = player;
  flash(world, 0.3, 0, 0, (g) => g.moveTo(x, y).lineTo(to.x, to.y).stroke({ width: 4, color: 0x8a6a40, alpha: 0.7 }));
}

/**
 * Throws' Return: on its way out it passes through all it meets (a hit that spends it, strikes.ts hitTest, would end it
 * before it turned), and at RETURN_AT it turns back along its way, as far as it came, hitting again with the pierce it
 * was thrown with (Double Throw's), or through all it meets on the way back too (Lacerator's, `comeBackThrough`).
 */
const thrownPierce = new WeakMap<Projectile, number>();
const OUTBOUND = 1e6;
function comeBack(world: World, p: Projectile) {
  turnBack(world, p, false);
}

/**
 * Lacerator's Return (HOR-3183): its axes turn about 144 px out, inside the pack they were thrown at, so the way back
 * with the throw's pierce of 3 was spent on the first monsters it met there and no axe came home (the axe goes out and doesn't come back). Its way back passes through all it meets, as Multiple Shot's Return does, as its card says.
 */
function comeBackThrough(world: World, p: Projectile) {
  turnBack(world, p, true);
}

function turnBack(_world: World, p: Projectile, through: boolean) {
  if (p.timer === -Infinity) return;
  if (!thrownPierce.has(p)) {
    thrownPierce.set(p, p.pierce);
    p.pierce = OUTBOUND;
  }
  if (p.age < RETURN_AT) return;
  p.vx = -p.vx;
  p.vy = -p.vy;
  p.hits.clear();
  p.pierce = through ? OUTBOUND : thrownPierce.get(p)!;
  p.life = Math.min(p.life, RETURN_AT);
  p.timer = -Infinity;
}

// ——— The class ———

export const barbarian = defineClass({
  id: 'barbarian',
  name: 'Barbarian',
  token: 'BA',
  // A hand axe in each hand (classes.json's 1SS loadout): Double Swing, Frenzy and Double Throw are two-weapon skills.
  weaponClass: '1SS',
  modes: { idle: 'NU', run: 'RN', cast: 'SC', death: 'DT' },
  // Double Swing's second blow (A2) and Double Throw's throw (TH); Whirlwind replays A1, Leap is S1.
  extraModes: ['A2', 'TH'],
  // A weapon in each hand (HOR-374): his left hand's swing (S3) and throw (S4).
  dualModes: ['S3', 'S4'],
  castTime: CAST_TIME,
  soundRules: {
    'whirlwind.cast': { max: 1, gap: 0.3, jitter: 0, duration: 1.4 },
    'leap.cast': { max: 1, gap: 0.3 },
    'leapAttack.cast': { max: 1, gap: 0.3 },
    'bash.cast': { max: 1, gap: 0.5 },
    'concentrate.cast': { max: 1, gap: 0.5 },
    'berserk.cast': { max: 1, gap: 0.5 },
    'howl.cast': { max: 1, jitter: 0 },
    'shout.cast': { max: 1, jitter: 0 },
    'battleCry.cast': { max: 1, jitter: 0 },
    'warCry.cast': { max: 1, jitter: 0 },
    'stun.cast': { max: 1, gap: 0.5 },
    'taunt.cast': { max: 1, jitter: 0 },
    // Find Potion and Find Item sound as they find something, now and then.
    'findPotion.cast': { max: 1, gap: 4, jitter: 0 },
    'findItem.cast': { max: 1, gap: 4, jitter: 0 },
    'battleOrders.cast': { max: 1, jitter: 0 },
    'battleCommand.cast': { max: 1, jitter: 0 },
    'grimWard.cast': { max: 1, jitter: 0 },
  },

  skills: {
    // Two blows at what's in reach, A1 then A2: the toughest monster first.
    doubleSwing: {
      growth: doubleSwingDamage,
      name: 'Double Swing',
      element: 'physical',
      tree: 1,
      maxLevel: 8,
      synergies: [{ from: 'bash', perLevel: 10 }],
      mode: 'A1',
      evolution: { passive: 'increasedSpeed', into: 'frenzy' },
      cooldown: decay(0.75, 0.93),
      describe: () => `Attacks two monsters in reach, or one twice, with your weapon's damage each time.`,
      // Its two blows; the share each sweeps through the monsters beside its target comes on top.
      damage: (w, l) => ({ min: doubleSwingHit(w, l), hits: 2, per: 'a blow', crits: true }),
      cast(world, l) {
        const f = field(world);
        // Headsman (HOR-2581): harder on an elite or a boss, softer on the rest, by the monster each blow lands on;
        // Earthsplit: every third swing that lands cracks the ground ahead, once; Storm Edge: half lightning, more for
        // what he loses with it.
        const mod = option(world, 'doubleSwing');
        const hit = doubleSwingHit(world, l);
        const damage = hit * (mod === 'earthsplit' ? EARTHSPLIT_BLOWS : mod === 'stormEdge' ? ELEMENT : 1);
        // The crack's blow as he casts, his synergies in (World.synergy is the cast's alone).
        const crack = hit * EARTHSPLIT;
        const landed = () => {
          if (++f.swings % EARTHSPLIT_EVERY === 0) earthsplit(world, crack);
        };
        return swingTwice(world, f, damage, REACH, {
          ...(mod === 'headsman' && { scale: headsman }),
          ...(mod === 'earthsplit' && { landed }),
        });
      },
    },
    // One heavy blow at the toughest monster in reach, knocking it back.
    bash: {
      growth: bashDamage,
      name: 'Bash',
      element: 'physical',
      tree: 1,
      maxLevel: 8,
      synergies: [{ from: 'stun', perLevel: 5 }],
      mode: 'A1',
      evolution: { passive: 'axeMastery', into: 'concentrate' },
      cooldown: decay(1.4, 0.93),
      describe: (l) => `Strikes the toughest monster in reach for ${weaponBonus(cardShare(50, 5, l, BASE_LEVELS))} weapon damage and knocks it back.`,
      damage: (w, l) => ({ min: bashHit(w, l), per: 'a blow', crits: true }),
      cast(world, l) {
        const f = field(world);
        const target = toughest(inReach(world, REACH + 6));
        if (!target) return false;
        face(world, target);
        animate(world, f, 'A1', CAST_TIME * castShare(world.player));
        // Hurl (HOR-2581): thrown far, crashing into others; Pin: no knockback, it takes more; Charged Blow: half lightning.
        const mod = option(world, 'bash');
        const damage = bashHit(world, l) * (mod === 'hurl' ? HURL : mod === 'pin' ? PIN : mod === 'chargedBlow' ? ELEMENT : 1);
        schedule(world, CAST_TIME * castShare(world.player) * 0.5, () => {
          blow(world, target, damage, mod === 'pin' ? 0 : mod === 'hurl' ? 45 * HURL_KNOCK : 45);
          if (mod === 'pin' && !target.dead) curse(world, target, PIN_TAKEN, PIN_TIME, undefined, 'pin');
          if (mod === 'hurl' && !target.dead) for (const e of besides(world, target, HURL_MOST, 40, target)) blow(world, e, damage * HURL_CRASH);
        });
        return true;
      },
    },
    // A blow that stuns the toughest monster in reach (D2's stun overlay over it): it stands where it was struck and
    // can't attack. Among equals it picks one not stunned yet, so it works through a pack.
    stun: {
      growth: stunDamage,
      name: 'Stun',
      element: 'physical',
      tree: 1,
      maxLevel: 8,
      synergies: [{ from: 'bash', perLevel: 8 }],
      mode: 'A1',
      cooldown: decay(1.8, 0.93),
      describe: (l, c = l) =>
        `Strikes the toughest monster in reach with your weapon's damage and stuns it for ${stunTime(c).toFixed(1)} seconds, bosses for less.`,
      damage: (w, l) => ({ min: stunHit(w, l), per: 'a blow', crits: true }),
      cast(world, l) {
        const f = field(world);
        const target = toughestFree(inReach(world, REACH + 6), f.stunned);
        if (!target) return false;
        face(world, target);
        const time = CAST_TIME * castShare(world.player);
        animate(world, f, 'A1', time);
        // Concussion (HOR-2581): the 3 nearest too, stunned half as long; Crack: it takes more while stunned and after;
        // Aftershock: a burst as the stun ends.
        const mod = option(world, 'stun');
        const damage = stunHit(world, l) * (mod === 'concussion' ? CONCUSSION : 1);
        const time2 = stunTime(l) * (mod === 'crack' ? CRACK_STUN : mod === 'aftershock' ? AFTERSHOCK_STUN : 1);
        schedule(world, time * 0.5, () => {
          blow(world, target, damage);
          // Round its mark, a killing blow too.
          if (mod === 'concussion') {
            for (const e of besides(world, target, CONCUSSION_MOST, CONCUSSION_REACH, target)) {
              spill(world, e, damage * CONCUSSION_SHARE);
              if (!e.dead) stun(world, f, e, time2 / 2);
            }
          }
          if (target.dead) return;
          stun(world, f, target, time2);
          if (mod === 'crack') curse(world, target, CRACK, time2 * STUN_BY_RANK[target.rank] + 2, undefined, 'crack');
          if (mod === 'aftershock') {
            schedule(world, time2 * STUN_BY_RANK[target.rank], () => {
              for (const e of besides(world, target, AFTERSHOCK_MOST, AFTERSHOCK_REACH, target)) spill(world, e, damage * AFTERSHOCK);
              flash(world, 0.25, target.x, target.y, (g) => g.circle(0, 0, AFTERSHOCK_REACH).stroke({ width: 3, color: 0xd8c090 }));
            });
          }
        });
        return true;
      },
    },
    // Up and over (his S1 jump) along his run, or into the nearest pack when he stands; the landing throws them back.
    leap: {
      name: 'Leap',
      element: 'physical',
      tree: 1,
      maxLevel: 8,
      mode: 'S1',
      evolution: { passive: 'frw', into: 'leapAttack' },
      cooldown: decay(5, 0.93),
      describe: (l) => `Leaps where you run, or into a pack when still. The landing knocks back for ${leapDamage(l)} damage.`,
      gearDescribe: () => 'Leaps where you run, or into a pack when still. The landing knocks back.',
      // The landing's blow on each monster around where he comes down.
      damage: (w, l) => ({ min: leapHit(w, l), per: 'a monster at the landing', crits: true }),
      cast(world, l) {
        const f = field(world);
        if (waitsTurn(world, f, 'leap')) return false;
        const centre = leapSpot(world, () => packLanding(world));
        if (!centre) return false;
        // Gather (HOR-2581): the landing draws them in; Rumble: it lands again, each weaker; Hammerfall: tighter,
        // harder, stunning.
        const mod = option(world, 'leap');
        // An item's proc or charge lands as D2's (HOR-5884): skills.txt Leap deals nothing, its leapknockback only throws
        // them back. A "+N" line's lands as his own at that level.
        const damage = castingFromCharge(world) ? 0 : leapHit(world, l) * (mod === 'gather' ? GATHER : mod === 'rumble' ? RUMBLE : mod === 'hammerfall' ? HAMMERFALL : 1);
        const radius = leapRadius(l) * (mod === 'hammerfall' ? HAMMERFALL_REACH : 1);
        // Gather draws them in and Hammerfall holds them: those two throw nothing back. Rumble's second landing does, and
        // its first leaves them standing for it (HOR-3485).
        const knock = mod !== 'gather' && mod !== 'hammerfall';
        startLeap(world, f, centre.x, centre.y, (w) => {
          landing(w, radius, damage, knock && mod !== 'rumble');
          if (mod === 'rumble') schedule(w, RUMBLE_AGAIN, () => landing(w, radius, damage, knock));
          const { player } = w;
          if (mod === 'gather') for (const e of enemiesWithin(w, player.x, player.y, radius * GATHER_REACH)) pull(w, e, player, 60);
          if (mod === 'hammerfall') for (const e of enemiesWithin(w, player.x, player.y, radius)) stun(w, f, e, HAMMERFALL_STUN);
        });
        return true;
      },
    },
    // Axes from both hands at two monsters (D2's thrown hand axe, missiles.txt throwaxe).
    doubleThrow: {
      growth: throwDamage,
      name: 'Double Throw',
      element: 'physical',
      tree: 1,
      maxLevel: 8,
      synergies: [{ from: 'doubleSwing', perLevel: 8 }],
      mode: 'TH',
      evolution: { passive: 'throwingMastery', into: 'whirlingAxes' },
      cooldown: decay(1, 0.93),
      describe: (l, c = l) =>
        `Throws an axe from each hand with your weapon's damage${throwPierce(c) ? `, passing through ${plural(throwPierce(c), 'monster')}` : ''}.`,
      // fire(): its axes can crit. The monsters an axe spins on through come on top.
      damage: (w, l) => ({ min: doubleThrowHit(w, l), hits: 2, per: 'an axe', crits: true }),
      cast(world, l) {
        const f = field(world);
        // Return (HOR-2581): out and back, less; Great Axe: one heavy axe, no pierce.
        const mod = option(world, 'doubleThrow');
        if (mod === 'greatAxe') return throwAxes(world, f, 1, doubleThrowHit(world, l) * GREAT_AXE, 2, undefined, 40);
        return throwAxes(world, f, 2, doubleThrowHit(world, l) * (mod === 'return' ? THROW_RETURN : mod === 'venom' ? VENOM : 1), throwPierce(l), mod === 'return' ? comeBack : undefined);
      },
    },
    // He spins through the horde along his run (or through the toughest monster near him), hitting all he passes.
    whirlwind: {
      growth: whirlDamage,
      name: 'Whirlwind',
      element: 'physical',
      tree: 1,
      maxLevel: 8,
      mode: 'A1',
      cooldown: decay(4, 0.93),
      describe: (l, c = l) =>
        `Whirls ${Math.round(whirlLength(c))} yards through your enemies, hitting each 5 times a second for ${weaponBonus(whirlPercent(d2Level(Math.min(l, WHIRL_LEVELS), WHIRL_LEVELS)) / 100)} weapon damage.`,
      // A monster he whirls straight through; one he spins on (a boss) takes more, and every monster in his path as many.
      damage: (w, l) => ({ min: whirlwindHit(w, l), hits: WHIRL_HITS, per: 'a hit of your spin', crits: true }),
      cast(world, l) {
        const f = field(world);
        if (waitsTurn(world, f, 'whirlwind')) return false;
        // Cyclone (HOR-2581): a wider spin, weaker; Dervish: on the toughest, longer; Blazing Path: half fire, his path burning.
        const mod = option(world, 'whirlwind');
        const course = whirlCourse(world, whirlLength(l), mod === 'dervish');
        if (!course) return false;
        const damage = whirlwindHit(world, l) * (mod === 'cyclone' ? CYCLONE : mod === 'blazingPath' ? BLAZING : mod === 'dervish' ? DERVISH_DAMAGE : 1);
        startWhirl(world, f, course, damage, mod === 'cyclone' ? CYCLONE_RADIUS : WHIRL_RADIUS, mod === 'blazingPath');
        return true;
      },
    },
    // Warcries: no `mode`, so they play his cast (SC), as D2's do. Howl, Taunt, Shout, Battle Cry and Grim Ward (as
    // Battle Orders and Battle Command) deal no damage of their own, so they have no `damage`; War Cry does.
    howl: {
      name: 'Howl',
      element: 'physical',
      tree: 3,
      maxLevel: 8,
      cooldown: decay(10, 0.95),
      describe: (l) => `Crowded while hurt, you send monsters fleeing for ${howlTime(l).toFixed(1)}s, to your Lure if one stands. Bosses flee less, act bosses never.`,
      cast(world, l) {
        const f = field(world);
        const { player } = world;
        // Cower (HOR-2581): they stand frozen, not fleeing; Echo: a second howl; War Howl: the crowd alone, shorter.
        const mod = option(world, 'howl');
        // A howl is for when he's surrounded; otherwise it would only scatter what he means to cut down. An item's casts as
        // D2's does, whenever it's set off (HOR-5261: Myth's "when struck"), crowded or not, hurt or not.
        if (!castingFromGear(world)) {
          if (enemiesWithin(world, player.x, player.y, HOWL_CROWD_RADIUS).length < HOWL_CROWD) return false;
          if (mod !== 'warHowl' && !inTrouble(world, f)) return false;
        }
        const time = howlTime(l) * (mod === 'cower' ? COWER : mod === 'warHowl' ? WAR_HOWL : 1);
        const howl = () => {
          shockwave(world, 'howl');
          const victims = enemiesWithin(world, player.x, player.y, howlRadius(l));
          // Frozen by fear: as long as fear holds each rank, an act boss never (FEAR).
          if (mod === 'cower') for (const e of victims.filter(swayed)) stun(world, f, e, time, FEAR);
          // With his Grim Ward's Lure standing, they run to its totem, into the pile his throws cut (HOR-8669, the owner,
          // 26 Nov: the skills players skip made wanted; live's T100 board took Howl in 9% of runs). Fled from him, they
          // scattered out of what his Lure gathered.
          else terrify(world, f, victims, player, time, f.wards.find((w) => w.mod === 'lure' && w.until > world.time));
        };
        howl();
        // Echo: the second at full length, so it holds them past the first at any level (HOR-3486).
        if (mod === 'echo') schedule(world, ECHO_DELAY, howl);
        return true;
      },
    },
    // Calls out the toughest monster near him: it comes at him (a shooter walks up and holds its fire) and hits softer.
    taunt: {
      name: 'Taunt',
      element: 'physical',
      tree: 3,
      maxLevel: 8,
      cooldown: decay(6, 0.95),
      describe: (l) =>
        `Enrages the toughest monster nearby to charge you for ${tauntTime(l).toFixed(1)} seconds, its blows ${Math.round(tauntWeaken(l) * 100)}% weaker.`,
      cast(world, l, raised) {
        const f = field(world);
        // An item's proc or charge is D2's (HOR-5884): on the monster its proc rolled on (Myth's on striking: the one
        // struck), else the toughest near, its blows and its attack rating D2's share lower at the item's level
        // (gearTaunt). A "+N" line's is his own at that level, with no option.
        if (castingFromCharge(world)) {
          const on = world.procTarget;
          const near = dealAs(world, null, () => nearestEnemies(world, Infinity, tauntRange(l))).filter((e) => !e.retiring);
          const target = on && !on.dead && !on.retiring ? on : toughestFree(near, f.taunted);
          if (!target) return false;
          const cut = gearTaunt(gearD2Level(world, raised ?? l));
          taunt(world, f, target, tauntTime(l), cut, cut);
          return true;
        }
        // Rabble (HOR-2581): the 5 toughest, each half; Challenge: elites and bosses only, taking more.
        const mod = option(world, 'taunt');
        // Not one on its way out: its area is behind him. Of no element: a taunt deals nothing, so it calls out what his
        // blows can't hurt too, a physical immune (HOR-3916).
        const near = dealAs(world, null, () => nearestEnemies(world, Infinity, tauntRange(l))).filter((e) => !e.retiring && (mod !== 'challenge' || e.rank !== 'normal'));
        if (mod === 'rabble') {
          const picks = [...near].sort((a, b) => toughness(b) - toughness(a)).slice(0, RABBLE);
          for (const e of picks) taunt(world, f, e, tauntTime(l) / 2, tauntWeaken(l) / 2);
          return picks.length > 0;
        }
        const target = toughestFree(near, f.taunted);
        if (!target) return false;
        taunt(world, f, target, tauntTime(l), tauntWeaken(l));
        if (mod === 'challenge') curse(world, target, CHALLENGE, tauntTime(l), undefined, 'challenge');
        return true;
      },
    },
    // A buff on him: he takes less damage while it lasts.
    shout: {
      name: 'Shout',
      element: 'physical',
      tree: 3,
      maxLevel: 8,
      evolution: { passive: 'vitality', into: 'battleOrders', keeps: true },
      cooldown: (l) => shoutTime(l) + 2,
      describe: (l) => `For ${shoutTime(l)} seconds your Defense is ${shoutDefense(l)}% higher, so monsters' blows and arrows miss you more.`,
      cast(world, l) {
        const f = field(world);
        if (!enemiesWithin(world, world.player.x, world.player.y, TARGET_RANGE).length) return false;
        shockwave(world, 'shout');
        const mod = option(world, 'shout');
        // Spikes (HOR-2581): a melee blow landing on him while it's up strikes back (keepBuffs hooks it on).
        raiseBuff(world, f, { until: world.time + shoutTime(l), guard: shoutGuard(l), defense: shoutDefense(l), life: 0, overlay: 'shout', skill: 'shout', ...(mod && { mod }) }, 'shoutstart');
        return true;
      },
    },
    // A curse on the monsters around him: they take more damage from everything (D2's lowers their defence).
    battleCry: {
      name: 'Battle Cry',
      element: 'physical',
      tree: 3,
      maxLevel: 8,
      cooldown: decay(9, 0.95),
      describe: (l) => battleCryText(l, battleCryTime(l)),
      // An item's lasts D2's length at its level (HOR-5845).
      gearDescribe: (d2, l = d2) => battleCryText(l, GEAR_WARCRY_TIME.battleCry(d2)),
      lineDescribe: (l) => battleCryText(l, GEAR_WARCRY_TIME.battleCry(l)),
      cast(world, l) {
        const f = field(world);
        const { player } = world;
        // Mark (HOR-2581): the toughest alone, harder, longer; Rolling Cry: further, weaker; Contagion: nearer, but it
        // spreads from the dead.
        const mod = option(world, 'battleCry');
        const reach = battleCryRadius(l) * (mod === 'rollingCry' ? ROLLING_REACH : mod === 'contagion' ? CONTAGION_REACH : 1);
        const around = enemiesWithin(world, player.x, player.y, reach);
        const victims = mod === 'mark' ? around.filter((e) => e === toughest(around)) : around;
        if (!victims.length) return false;
        shockwave(world, 'battlecry');
        const amp = battleCryAmp(l) * (mod === 'mark' ? MARK : mod === 'rollingCry' ? ROLLING : 1);
        const own = castingFromGear(world) ? GEAR_WARCRY_TIME.battleCry(gearD2Level(world, l)) : battleCryTime(l);
        const time = own * (mod === 'mark' ? MARK_TIME : 1);
        for (const e of victims) {
          curse(world, e, amp, time, 'battlecry');
          if (mod === 'contagion') f.contagion.set(e, { amp, until: world.time + time });
        }
        return true;
      },
    },
    // A yell that hurts and stuns everything around him. As skills.txt has it: WarcryHit, its castoverlay, flares on him
    // as he casts, and its missile (warcry, keyed warcryshockwave in missiles.json) rings out from him.
    warCry: {
      name: 'War Cry',
      element: 'physical',
      tree: 3,
      maxLevel: 8,
      castOverlay: 'warcry',
      synergies: [{ from: 'howl', perLevel: 6 }, { from: 'taunt', perLevel: 6 }, { from: 'battleCry', perLevel: 6 }],
      cooldown: decay(6, 0.94),
      growth: warCryDamage,
      describe: (l, c = l) => `Strikes all nearby monsters for ${weaponBonus(cardShare(50, 5, l, 8))} weapon damage and stuns them for ${warCryStun(c).toFixed(1)} seconds.`,
      // strike(): its hit can crit.
      damage: (w, l) => ({ min: warCryHit(w, l), per: 'a monster around you', crits: true }),
      cast(world, l) {
        const f = field(world);
        const { player } = world;
        // Roar (HOR-2581): further, weaker, shorter; Bellow: a cone at the toughest, further, harder, longer.
        const mod = option(world, 'warCry');
        const reach = warCryRadius(l) * (mod === 'bellow' ? BELLOW_REACH : 1);
        let victims = enemiesWithin(world, player.x, player.y, reach);
        if (mod === 'bellow') {
          const t = toughest(victims);
          if (!t) return false;
          const aim = angleTo(player, t);
          victims = victims.filter((e) => {
            const off = angleTo(player, e) - aim;
            return Math.abs(SimMath.atan2(SimMath.sin(off), SimMath.cos(off))) <= BELLOW_CONE;
          });
        }
        if (!victims.length) return false;
        // An extract from before HOR-199 has only the other yells' shockwave.
        shockwave(world, world.art.missiles.warcryshockwave ? 'warcryshockwave' : 'howl');
        const damage = warCryHit(world, l) * (mod === 'roar' ? ROAR : mod === 'bellow' ? BELLOW : mod === 'thunderCry' ? THUNDER_CRY : 1);
        const time = warCryStun(l) * (mod === 'roar' ? ROAR_STUN : mod === 'bellow' ? BELLOW_STUN : 1);
        for (const e of victims) {
          strike(world, e, damage);
          stun(world, f, e, time);
        }
        // Roar: it rings again a moment later, as hard and stunning as long as the first.
        if (mod === 'roar') {
          schedule(world, ROAR_AGAIN, () => {
            shockwave(world, world.art.missiles.warcryshockwave ? 'warcryshockwave' : 'howl');
            for (const e of enemiesWithin(world, player.x, player.y, reach)) {
              strike(world, e, damage);
              if (!e.dead) stun(world, f, e, time);
            }
          });
        }
        return true;
      },
    },
    // D2's Grim Ward (level 24, after Find Item): a totem planted among the nearest pack (D2 raises it from a corpse)
    // that scares away what comes near it, and a howl as it goes up.
    grimWard: {
      name: 'Grim Ward',
      element: 'physical',
      tree: 3,
      maxLevel: 8,
      cooldown: decay(11, 0.95),
      describe: (l) => `Creates a frightening totem in the nearest pack. Monsters within ${wardRadius(l)} of it flee for ${wardTime(l).toFixed(1)} seconds.`,
      gearDescribe: (d2) => `Creates a frightening totem in the nearest pack. Monsters within ${Math.round(gearWard(d2).radius)} of it flee for ${gearWard(d2).time} seconds.`,
      cast(world, l, raised) {
        const f = field(world);
        const centre = packCentre(world, 200);
        if (!centre) return false;
        const { player } = world;
        // Lure (HOR-2581): it draws them in, shorter; Dread Ward: no fear, they take more; Martyr Totem: it bursts as it falls, shorter.
        const mod = option(world, 'grimWard');
        shockwave(world, 'howl');
        if (mod !== 'lure' && mod !== 'dreadWard') terrify(world, f, enemiesWithin(world, player.x, player.y, 140), player, 2);
        const { x, y } = centre;
        // An item's proc or charge is D2's at the item's level (gearWard, HOR-5884); a "+N" line's his own at that level.
        // D2 raises it from a corpse; the Barbarian here keeps none (his finds roll on every kill), so his and an item's go
        // up in the pack.
        const gear = castingFromCharge(world) ? gearWard(gearD2Level(world, raised ?? l)) : null;
        const until = world.time + (gear?.time ?? wardTime(l) * (mod === 'lure' ? LURE_TIME : mod === 'martyrTotem' ? MARTYR_TIME : 1));
        const direction = Math.floor(cosmeticRandom() * 4);
        spawnMissile(world, 'grimwardmediumstart', x, y, { direction });
        // Its rise as what plays reads it (art.ts missileLook, HOR-7987): in a lockstep run by missiles.json's numbers
        // whatever art has loaded, since the ward starts to work as it has risen (its `pulse`). Read from the art, a page
        // whose rise hadn't loaded had the ward work at once, and parted from its replay.
        const rise = missileLook(world, { rise: 'grimwardmediumstart' })?.rise;
        const risen = rise?.fps ? rise.framesPerDirection / rise.fps : 0;
        spawnMissile(world, 'grimwardmedium', x, y, { direction, delay: risen, duration: until - world.time - risen });
        spawnMissile(world, 'grimwardmediumstop', x, y, { direction, delay: until - world.time });
        f.wards.push({ x, y, until, radius: gear?.radius ?? wardRadius(l), fear: 2, pulse: risen, ...(mod && { mod }), ...(mod === 'martyrTotem' && { burst: MAXED_BLOW * attackPower(world, 'physical') * MARTYR_BLOWS }) });
        return true;
      },
    },

    // Evolutions: one level, replace their base skill when a chest evolves it.
    // D2's Frenzy: each hit quickens him and the next blows; the stacks fade unless he keeps hitting.
    frenzy: {
      growth: (l) => evolvedScale('frenzy', l),
      name: 'Frenzy',
      element: 'physical',
      tree: 1,
      maxLevel: 1,
      synergies: [{ from: 'doubleSwing', perLevel: 8 }, { from: 'taunt', perLevel: 8 }],
      evolved: true,
      mode: 'A1',
      cooldown: () => 0.55 / (1 + 0.1 * (current?.frenzy.stacks ?? 0)),
      describe: () => `Swings twice in a wide reach for ${weaponBonus(lnShare(90, 5, 20))} weapon damage each. Each hit makes you faster, up to ${FRENZY_MAX} times.`,
      gearDescribe: (d2) => `Swings twice in a wide reach for ${weaponBonus(lnShare(90, 5, d2))} weapon damage each. Each hit makes you faster, up to ${FRENZY_MAX} times.`,
      // Its stacks quicken his swings (its cooldown, at the run's stacks), not a blow; the cleave comes on top.
      damage: (w, l) => ({ min: frenzyHit(w, l), hits: 2, per: 'a blow', crits: true }),
      cast(world, l, raised) {
        const f = field(world);
        // Round Swing (HOR-2581): the cleave all round, weaker; Fixation: no cleave, each blow on one monster harder;
        // Flame Edge: half fire, less.
        const mod = option(world, 'frenzy');
        // An item's proc or charge is D2's Frenzy at the item's level (HOR-5261), not the evolution's one, D2's 20; a "+N"
        // line's (Fury's +5) his own at that level (HOR-5884, the owner: "+N" is N of his levels).
        // Under D2's recipe the charge's own level is in the hit already (weaponRecipe.ts d2SkillLevel).
        const share = castingFromCharge(world) && !d2Recipe(world.player) ? gearFrenzyShare(gearD2Level(world, raised ?? l)) : 1;
        const damage = frenzyHit(world, l) * share * (mod === 'roundSwing' ? ROUND_SWING_BLOWS : mod === 'flameEdge' ? ELEMENT : 1);
        // Fixation's mark and its bonus as he casts: on the mark alone, not the cleave nor a second blow on another. A
        // try that finds no one leaves the mark be.
        let scale: ((e: Enemy) => number) | undefined;
        const first = mod === 'fixation' ? toughest(inReach(world, REACH + 18)) : null;
        if (first) {
          if (first === f.fixation.target) f.fixation.stacks = Math.min(FIXATION_MOST, f.fixation.stacks + FIXATION_STEP);
          else f.fixation = { target: first, stacks: 0 };
          const bonus = 1 + FIXATION * f.fixation.stacks;
          scale = (e) => (e === first ? bonus : 1);
        }
        const quicken = () => {
          f.frenzy.stacks = Math.min(FRENZY_MAX, f.frenzy.stacks + 1);
          f.frenzy.until = world.time + FRENZY_TIME;
        };
        return swingTwice(world, f, damage, REACH + 18, {
          onHit: quicken,
          ...(mod === 'roundSwing' && { cleave: ROUND_SWING, round: true }),
          ...(scale && { scale }),
        });
      },
    },
    // D2's Concentrate: an unbroken blow at the toughest monster in reach (its doubledamage1 overlay). D2's also raises
    // his Defense while he swings; here he takes no less.
    concentrate: {
      growth: (l) => evolvedScale('concentrate', l),
      name: 'Concentrate',
      element: 'physical',
      tree: 1,
      maxLevel: 1,
      synergies: [{ from: 'bash', perLevel: 5 }, { from: 'battleOrders', perLevel: 10 }],
      evolved: true,
      mode: 'A1',
      evolution: { passive: 'ironSkin', into: 'berserk' },
      cooldown: () => 0.7,
      describe: () =>
        `Strikes the toughest monster in reach for ${weaponBonus(lnShare(70, 5, 20))} weapon damage, splashing ${Math.round(CONCENTRATE_SPLASH * 100)}% of it on those beside it.`,
      // The blow; its splash on those beside it comes on top.
      damage: (w, l) => ({ min: concentrateHit(w, l), per: 'a blow', crits: true }),
      cast(world, l) {
        const f = field(world);
        const target = toughest(inReach(world, REACH + 10));
        if (!target) return false;
        face(world, target);
        const time = CAST_TIME * castShare(world.player);
        animate(world, f, 'A1', time);
        // Shatter (HOR-2581): a harder splash, a softer blow; Crush: its mark takes more with each blow, the splash as
        // ever; Storm Blow: half lightning, the splash arcing on.
        const mod = option(world, 'concentrate');
        const hit = concentrateHit(world, l) * (mod === 'shatter' ? SHATTER : mod === 'stormBlow' ? ELEMENT : 1);
        const splash = concentrateSplash(world, l) * (mod === 'shatter' ? SHATTER_SPLASH : mod === 'stormBlow' ? ELEMENT : 1);
        schedule(world, time * 0.5, () => {
          blow(world, target, hit, 0, 'doubledamage1');
          if (mod === 'crush' && !target.dead) stackMark(world, target, 'crush', CRUSH, CRUSH_MOST, CRUSH_TIME);
          for (const e of enemiesWithin(world, target.x, target.y, 45)) if (e !== target) blow(world, e, splash);
          if (mod === 'stormBlow') {
            for (const e of besides(world, target, STORM_ARCS, STORM_REACH, target)) {
              if (e.x === target.x && e.y === target.y) continue;
              spill(world, e, splash);
              flash(world, 0.15, 0, 0, (g) => g.moveTo(target.x, target.y).lineTo(e.x, e.y).stroke({ width: 2, color: 0xcfe0ff }));
            }
          }
        });
        return true;
      },
    },
    // D2's Berserk: all his weapon's damage as magic in one reckless blow (its overlay on him); his guard drops a moment.
    berserk: {
      growth: (l) => evolvedScale('berserk', l),
      name: 'Berserk',
      element: 'magic',
      tree: 1,
      maxLevel: 1,
      synergies: [{ from: 'howl', perLevel: 10 }, { from: 'shout', perLevel: 10 }],
      evolved: true,
      mode: 'A1',
      cooldown: () => 0.6,
      describe: () =>
        `Strikes the toughest monster in reach for ${weaponBonus(lnShare(150, 15, 20))} weapon damage as magic. You take ${Math.round((BERSERK_EXPOSED - 1) * 100)}% more physical damage for 1 second after.`,
      gearDescribe: (d2) =>
        `Strikes the toughest monster in reach for ${weaponBonus(lnShare(150, 15, Math.max(1, d2)))} weapon damage as magic. You take ${Math.round((BERSERK_EXPOSED - 1) * 100)}% more physical damage for ${gearBerserk(d2).time.toFixed(1)} seconds after.`,
      damage: (w, l) => ({ min: berserkHit(w, l), per: 'a blow', crits: true }),
      cast(world, l, raised) {
        const f = field(world);
        const target = toughest(inReach(world, REACH + 10));
        if (!target) return false;
        face(world, target);
        const time = CAST_TIME * castShare(world.player);
        animate(world, f, 'A1', time);
        // Gore (HOR-2581): a kill bursts the body; Overhead: harder, slower, stunning; Blood Rage: harder when he's low.
        const mod = option(world, 'berserk');
        const low = world.player.life < BLOOD_RAGE_LIFE * world.player.maxLife;
        // An item's proc or charge is D2's Berserk at the item's level (HOR-5261): its blow and how long his guard is down,
        // not the evolution's one level, D2's 20. A "+N" line's (Passion's +1) is his own at that level (HOR-5884).
        const gear = castingFromCharge(world) ? gearBerserk(gearD2Level(world, raised ?? l)) : null;
        // Under D2's recipe the charge's own level is in the hit already (weaponRecipe.ts d2SkillLevel).
        const damage = berserkHit(world, l) * (d2Recipe(world.player) ? 1 : (gear?.damage ?? 1)) * (mod === 'gore' ? GORE : mod === 'overhead' ? OVERHEAD : mod === 'bloodRage' ? (low ? BLOOD_RAGE : BLOOD_RAGE_REST) : 1);
        // His guard is down while D2's berserk state lasts (keepBuffs).
        f.berserkUntil = world.time + (gear?.time ?? BERSERK_TIME);
        schedule(world, time * 0.5, () => {
          blow(world, target, damage);
          if (mod === 'overhead' && !target.dead) stun(world, f, target, OVERHEAD_STUN);
          if (mod === 'gore' && target.dead) {
            dealAs(world, 'magic', () => {
              for (const e of besides(world, target, GORE_MOST, GORE_REACH, target)) damageEnemy(world, e, damage * GORE_BURST);
            });
            spawnMissile(world, 'blood1', target.x, target.y);
          }
        });
        return true;
      },
    },
    // D2's Leap Attack: he leaps along his run, onto the first monster in his way (standing, onto the toughest near him),
    // and strikes the toughest beside him as he lands (its bash overlay).
    leapAttack: {
      growth: (l) => evolvedScale('leapAttack', l),
      name: 'Leap Attack',
      element: 'physical',
      tree: 1,
      maxLevel: 1,
      synergies: [{ from: 'leap', perLevel: 10 }],
      evolved: true,
      mode: 'S1',
      cooldown: () => 2,
      describe: () => `Leaps into the thickest pack, or at a boss, striking every monster where it lands for ${weaponBonus(lnShare(100, 30, 20))} weapon damage.`,
      // Every monster in the landing takes the whole strike (HOR-8669): it struck one for it and the rest for 31%.
      damage: (w, l) => ({ min: leapAttackHit(w, l), per: 'a monster where it lands', crits: true }),
      cast(world, l) {
        const f = field(world);
        if (waitsTurn(world, f, 'leapAttack')) return false;
        const { player } = world;
        const spot = leapSpot(world, () => {
          // A boss near him, else the monster with the most round it (HOR-3411), not the toughest: a champion or the
          // nearest stray one.
          const near = nearestEnemies(world, PACK_CANDIDATES, LEAP_RANGE + 60);
          const target = toughest(near.filter((e) => toughness(e) >= 2)) ?? thickest(world, near);
          if (!target) return null;
          const d = SimMath.hypot(target.x - player.x, target.y - player.y) || 1;
          const stop = Math.max(0, d - target.radius - player.radius);
          return { x: player.x + ((target.x - player.x) / d) * stop, y: player.y + ((target.y - player.y) / d) * stop };
        });
        if (!spot) return false;
        // Quake (HOR-2581): the ground cracks round the landing a while, the strike softer; Hammerfall: the strike
        // harder and stunning, the landing's blow as ever; Storm Landing: half lightning.
        const mod = option(world, 'leapAttack');
        const hit = leapAttackHit(world, l) * (mod === 'quake' ? QUAKE_STRIKE : mod === 'hammerfall' ? LEAP_HAMMER : mod === 'stormLanding' ? ELEMENT : 1);
        // Quake's cracks burn at the old landing's share, as before.
        const around = leapAttackLanding(world, l) * (mod === 'stormLanding' ? ELEMENT : 1);
        startLeap(world, f, spot.x, spot.y, (w) => {
          // The strike goes to the toughest he lands beside, wherever that is.
          const target = toughest(inReach(w, REACH + 10));
          if (target) face(w, target);
          w.player.action = { mode: 'A1', time: 0.3 * CAST_TIME, duration: CAST_TIME };
          // The whole strike on every monster where he lands (HOR-8669), the one beside him with its blow's look.
          if (target && !target.dead) blow(w, target, hit, 0, 'bash');
          for (const e of enemiesWithin(w, w.player.x, w.player.y, LEAP_REACH)) if (e !== target) blow(w, e, hit);
          if (mod === 'quake') spawnZone(w, w.player.x, w.player.y, LEAP_REACH, around * QUAKE * (ZONE_TICK / 0.5), QUAKE_TIME, 'erruption crack 1', { flat: true });
          if (target && !target.dead && mod === 'hammerfall') stun(w, f, target, LEAP_HAMMER_STUN);
          play('leapAttack.cast');
        });
        return true;
      },
    },
    // D2 has no skill above Double Throw, so it takes the name of Lacerator, D2's unique Winged Axe (a throwing axe).
    // Axes from both hands at six monsters, spinning through three each.
    whirlingAxes: {
      growth: (l) => evolvedScale('whirlingAxes', l),
      name: 'Lacerator',
      element: 'physical',
      tree: 1,
      maxLevel: 1,
      evolved: true,
      mode: 'TH',
      sound: 'doubleThrow',
      cooldown: () => 0.8,
      describe: () => "Throws 6 axes at the monsters around you with your weapon's damage each, passing through 3.",
      // fire(): its axes can crit. The monsters an axe spins on through come on top.
      damage: (w, l) => ({ min: laceratorHit(w, l), hits: 6, per: 'an axe', crits: true }),
      cast(world, l) {
        const f = field(world);
        // Return (HOR-2581): out and back, less; Bullseye: all at an elite or a boss; Storm Axes: half lightning.
        const mod = option(world, 'whirlingAxes');
        const damage = laceratorHit(world, l) * (mod === 'return' ? LACERATOR_RETURN : mod === 'bullseye' ? BULLSEYE : mod === 'stormAxes' ? ELEMENT : 1);
        const at = mod === 'bullseye' ? toughestOf(nearestEnemies(world, 60, TARGET_RANGE)) : null;
        return throwAxes(world, f, 6, damage, 3, mod === 'return' ? comeBackThrough : undefined, 0, at && at.rank !== 'normal' ? at : undefined);
      },
    },
    // D2's Battle Orders: Shout's guard and more life and mana for as long as he keeps it up.
    battleOrders: {
      name: 'Battle Orders',
      element: 'physical',
      tree: 3,
      maxLevel: 1,
      evolved: true,
      evolution: { passive: 'findItem', into: 'battleCommand' },
      cooldown: () => 12,
      describe: () => 'You have 35% more life and mana, renewed every 12 seconds.',
      gearDescribe: (d2) => `You have ${Math.round(gearOrdersLife(d2) * 100)}% more life and mana for ${GEAR_WARCRY_TIME.battleOrders(d2)} seconds.`,
      lineDescribe: (l) => `You have ${Math.round(0.35 * evolvedScale('battleOrders', l) * 100)}% more life and mana for ${GEAR_WARCRY_TIME.battleOrders(l)} seconds.`,
      cast(world, l) {
        const f = field(world);
        // Gear's Battle Orders (Call to Arms' +N, a charge, a proc) leaves his own Battle Command alone (HOR-9111): since
        // HOR-9058 it casts beside the evolution, and the slot they share here would trade his guard, life and option
        // (War Banner) for the item's. D2 keeps the two as states of their own.
        if (castingFromGear(world) && ownCommandUp(world, f)) return true;
        shockwave(world, 'battleorders');
        // From gear, Battle Orders and nothing more (HOR-5261): its life and mana (HOR-6031), none of Shout's guard that
        // ours carries. A proc's or a charge's at D2's level; a "+N" line's (Call to Arms') his own life at that level
        // (HOR-5884, the owner).
        // Either lasts D2's length at the item's level (HOR-5845), so it outlasts a swap back.
        if (castingFromGear(world)) {
          const d2 = gearD2Level(world, l);
          const life = castingFromCharge(world) ? gearOrdersLife(d2) : 0.35 * evolvedScale('battleOrders', l);
          const until = world.time + GEAR_WARCRY_TIME.battleOrders(d2);
          raiseBuff(world, f, { until, guard: 0, life, overlay: 'battleorders', skill: 'battleOrders' }, 'battleorderscast');
          return true;
        }
        const boost = evolvedScale('battleOrders', l);
        const mod = option(world, 'battleOrders');
        orders(world, f, mod);
        raiseBuff(world, f, { until: world.time + ownOrdersTime(world), guard: Math.min(0.5, 0.3 * boost), life: 0.35 * boost, overlay: 'battleorders', skill: 'battleOrders', ...(mod && { mod }) }, 'battleorderscast');
        return true;
      },
    },
    // D2's Battle Command: Battle Orders, plus a level to all his skills.
    battleCommand: {
      name: 'Battle Command',
      element: 'physical',
      tree: 3,
      maxLevel: 1,
      evolved: true,
      cooldown: () => 12,
      describe: () => 'Gives Battle Orders and +1 to all your skills.',
      lineDescribe: (l) => `Gives +1 to all your skills for ${GEAR_WARCRY_TIME.battleCommand(l)} seconds.`,
      gearDescribe: (d2) => `Gives +1 to all your skills for ${GEAR_WARCRY_TIME.battleCommand(d2)} seconds.`,
      cast(world, l) {
        const f = field(world);
        shockwave(world, 'battlecommand');
        // From gear (Call to Arms), D2's Battle Command and nothing more (HOR-5261): its +1 to all skills for D2's length
        // at the item's level (HOR-5845), none of the Battle Orders ours carries. His own +1 is his for good.
        if (castingFromGear(world)) f.commandUntil = world.time + GEAR_WARCRY_TIME.battleCommand(gearD2Level(world, l));
        else {
          const boost = evolvedScale('battleCommand', l);
          const mod = option(world, 'battleCommand');
          orders(world, f, mod);
          raiseBuff(world, f, { until: world.time + ownOrdersTime(world), guard: Math.min(0.5, 0.3 * boost), life: 0.35 * boost, overlay: 'battlecommand', skill: 'battleCommand', ...(mod && { mod }) }, 'battlecommandcast');
          f.command = true;
        }
        keepCommand(world, f);
        return true;
      },
    },
  },

  // His Masteries tree; Vitality, Faster Cast Rate, Faster Run/Walk, Replenish Life and Telekinesis are shared.
  passives: {
    // D2's weapon masteries, each for its own kind of weapon (HOR-1102, see the top).
    axeMastery: weaponMastery('axeMastery', 'Axe Mastery', (l) => `An axe gives +${masteryDamage(l)}% physical damage and +${masteryCrit(l)}% chance of a critical strike.`),
    swordMastery: weaponMastery('swordMastery', 'Sword Mastery', (l) => `A sword gives +${masteryDamage(l)}% physical damage and +${masteryCrit(l)}% chance of a critical strike.`),
    maceMastery: weaponMastery('maceMastery', 'Mace Mastery', (l) => `A blunt weapon gives +${masteryDamage(l)}% physical damage and +${masteryCrit(l)}% chance of a critical strike.`),
    poleArmMastery: weaponMastery('poleArmMastery', 'Pole Arm Mastery', (l) => `A polearm gives +${masteryDamage(l)}% physical damage and +${masteryCrit(l)}% chance of a critical strike.`),
    spearMastery: weaponMastery('spearMastery', 'Spear Mastery', (l) => `A spear or javelin gives +${masteryDamage(l)}% physical damage and +${masteryCrit(l)}% chance of a critical strike.`),
    throwingMastery: {
      name: 'Throwing Mastery',
      tree: 2,
      maxLevel: 5,
      describe: `Thrown axes deal ${masteryDamage(1)}% more damage and have +${Math.round(THROW_PIERCE(1) * 100)}% chance to pierce what they hit.`,
      at: (l) => `Thrown axes deal ${masteryDamage(l)}% more damage and have +${Math.round(THROW_PIERCE(l) * 100)}% chance to pierce what they hit.`,
      apply: (p, to, from) => {
        // D2's ln34 at its D2 level, as the weapon masteries (HOR-8656), set whole at each level it's taken to.
        him(p).throwing = to > 0 ? MASTERY_DAMAGE(masteryD2(p, 'throwingMastery', to)) : 0;
        strikeStats(p).pierce += THROW_PIERCE(to) - THROW_PIERCE(from);
      },
    },
    ironSkin: {
      name: 'Iron Skin',
      tree: 2,
      maxLevel: 5,
      describe: "Improves Defense, so monsters' blows and arrows miss you more.",
      // D2's skill_armor_percent ln12 30 +10 at the D2 level (HOR-745), as Damage Reduced's points (HOR-747).
      apply: (p, to, from) => {
        p.damageReduced = (p.damageReduced ?? 0) + asReduced(ironSkin(to) - ironSkin(from));
        p.defensePercent = (p.defensePercent ?? 0) + ironSkinDefense(to) - ironSkinDefense(from);
      },
    },
    // D2's raises his stamina, which the game doesn't have: here, life regeneration (HOR-5223).
    increasedStamina: {
      name: 'Increased Stamina',
      tree: 2,
      maxLevel: 5,
      describe: `Regenerates ${staminaPercent(1)}% of maximum life per second`,
      at: (l) => `Regenerates ${staminaPercent(l)}% of maximum life per second`,
      // Its share flattens, and gear's +skills put him far up it: the card says what this level adds (HOR-2105).
      card: (to, from) =>
        from
          ? `Regenerates ${staminaPercent(to)}% of maximum life per second (+${Math.round((staminaPercent(to) - staminaPercent(from)) * 10) / 10}%)`
          : `Regenerates ${staminaPercent(to)}% of maximum life per second`,
      apply: (p, to) => keepStamina(p, to),
      // Of his maximum life as it is now: Battle Orders', gear's, the levels', Vitality's.
      refresh: keepStamina,
    },
    naturalResistance: {
      name: 'Natural Resistance',
      tree: 2,
      maxLevel: 5,
      describe: `+${Math.round(NATURAL_RESIST(1) * 100)}% to all resistances. Poison and chill wear off ${NATURAL_RECOVERY * 100}% faster.`,
      at: (l) => `+${Math.round(NATURAL_RESIST(l) * 100)}% to all resistances. Poison and chill wear off ${Math.round(NATURAL_RECOVERY * 100 * l)}% faster.`,
      apply: (p, to, from) => {
        // D2's Resist All, not a cut to every hit (HOR-745).
        addResist(p, ['fire', 'cold', 'lightning', 'poison'], 100 * (NATURAL_RESIST(to) - NATURAL_RESIST(from)));
        him(p).natural += to - from;
      },
    },
    increasedSpeed: {
      name: 'Increased Speed',
      tree: 2,
      maxLevel: 5,
      describe: `+${increasedSpeed(1)}% movement speed, up to +${INCREASED_MOST}%`,
      at: (l) => `+${increasedSpeed(l)}% movement speed, up to +${INCREASED_MOST}%`,
      apply: (p, to, from) => {
        // D2's velocitypercent, into her one speed pool beside FRW's (frw.ts, HOR-588).
        addVelocity(p, increasedSpeed(to) - increasedSpeed(from));
      },
    },
    // His Warcries' two finds. D2 uses them on a corpse with his warcry; here every monster he slays has the chance.
    findPotion: {
      name: 'Find Potion',
      tree: 3,
      maxLevel: 5,
      describe: `Slain monsters have a ${FIND_POTION * 100}% chance to leave a healing potion`,
      at: (l) => `Slain monsters have a ${Math.round(FIND_POTION * 100 * l)}% chance to leave a healing potion`,
      apply: (p, to, from) => {
        him(p).potion += to - from;
      },
    },
    findItem: {
      name: 'Find Item',
      tree: 3,
      maxLevel: 5,
      describe: `Slain monsters have a ${FIND_ITEM.normal!.gold * 100}% chance to leave gold, champions ${FIND_ITEM.champion!.gold * 100}%, and a small chance of an item.`,
      at: (l) => `Slain monsters have a ${Math.round(FIND_ITEM.normal!.gold * 100 * l)}% chance to leave gold, champions ${Math.round(FIND_ITEM.champion!.gold * 100 * l)}%, and a small chance of an item.`,
      apply: (p, to, from) => {
        him(p).find += to - from;
      },
    },
  },

  // After everything that can kill: Battle Cry's curse runs out (and its overlay goes), and the slain leave their finds.
  // His Strength keeps up with his level. Lent to another class by gear (gearSkills.ts), it gives her nothing of his
  // own (HOR-1036): his finds and Strength are his passives' and his class's, and what his skills cast (wards, buffs)
  // runs out on its own clock in his field's upkeep, so nothing needs taking back when the gear comes off.
  update: (world, dt) => {
    updateAfflictions(world, dt);
    findOnTheSlain(world);
    keepStrength(world.player);
  },
  // And a restored hero has his Strength as he's restored (HOR-385).
  setUp: (world) => keepStrength(world.player),
  keepLife,
});

// ——— A hireling's blows (HOR-1685) ———

/**
 * The Barbarian mercenary's blows (mercBarbarian.ts), landed on his own swing's frame rather than cast: as him (merc.ts
 * actAs, world.player is him), at his level, through the hero's own numbers. Bash knocks back; Stun holds what it
 * strikes (the run's stunned monsters, whoever stunned them); Frenzy sweeps with either hand, `left` his left hand's
 * (combat.ts leftHand); his plain blow is his own damage, with D2's blood; his Battle Cry curses at a share of the
 * hero's.
 */
export const hirelingBlows = {
  bash: (world: World, e: Enemy, l: number) => blow(world, e, bashHit(world, l), 45),
  stun(world: World, e: Enemy, l: number) {
    blow(world, e, stunHit(world, l));
    if (!e.dead) stun(world, field(world), e, stunTime(l));
  },
  frenzy: (world: World, e: Enemy, l: number, left: boolean) =>
    left ? asLeftHand(world, () => sweep(world, e, frenzyHit(world, l) * leftHand(world), REACH + 18)) : sweep(world, e, frenzyHit(world, l), REACH + 18),
  attack: (world: World, e: Enemy, damage: number) => blow(world, e, damage),
  /** Battle Cry's curse round him at `share` of its strength (his multiplier pick's knob); false with none in reach. */
  battleCry(world: World, l: number, share: number) {
    const { player } = world;
    const victims = enemiesWithin(world, player.x, player.y, battleCryRadius(l));
    if (!victims.length) return false;
    shockwave(world, 'battlecry');
    for (const e of victims) curse(world, e, battleCryAmp(l) * share, battleCryTime(l), 'battlecry');
    return true;
  },
};

/** Frenzy's stacks: each hit adds one, lasting FRENZY_TIME, FRENZY_MAX at most; each quickens his swings a tenth. */
export const FRENZY_STACKS = { time: FRENZY_TIME, max: FRENZY_MAX };
