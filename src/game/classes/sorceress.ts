// The Sorceress: the template for every class module. docs/reference/adding-a-class.md walks through the steps.
//
// A class module exports one defineClass({...}) and nothing the rest of the game has to know about:
//  - Skill ids are the camelCased skills.txt names (Fire Bolt → fireBolt). tools/extract-audio.ts keys every class
//    skill's D2 sounds that way, so skillCast(id) finds `${id}.cast`, `.do`, `.travel` and `.hit` with no extra wiring.
//  - Art comes from D2 missiles by their missiles.txt (or overlay.txt) name: pass `missile` to shoot() for projectiles,
//    or call spawnMissile() for explosions, overlays and anything that's only for show. tools/extract-missiles.ts
//    extracts every missile a class's skills.txt rows reach and tags it with the class, so it loads with the class.
//    Each helper returns false (or falls back to a shape) when the art isn't extracted, so the game still runs.
//  - Evolutions are skills with `evolved: true` and one level; a base skill's `evolution` names the passive that,
//    owned alongside the maxed skill, makes a chest turn it into the evolution. An evolution can evolve again.
//  - Numbers are tuned for a survivors pace, not taken from skills.txt, but for the Cold tree's (HOR-207) and Lightning's
//    and Nova's (HOR-217): they stand to Fire Bolt as D2's do ("The Cold tree by D2 1.14's skills.txt", below). The
//    evolutions are on a compressed scale of their own, on purpose ("The evolutions' compression (HOR-217)", below).
//
// What's her own beyond the bolts and novas:
//  - The Hydra stands where it's cast, a turret like the Assassin's sentries: D2's three heads (HOR-1284: monstats
//    hydra1, hydra2 and hydra3, classes.json units hydra, hydra2 and hydra3) where D2 raises them, rising out of the
//    ground (S2, skills.txt summode, HOR-1299), each spitting its fire bolts (missiles.txt hydra) in turn, then sinking
//    (DT). Six casts stand at once, as many as D2's timers let stand; a seventh replaces the oldest (HOR-787).
//  - Ice Blast and Glacial Spike freeze: the monster stands still, can't attack and turns blue until it thaws into
//    a chill. Bosses shake it off sooner.
//  - The armors are buffs she casts on herself, with D2's state overlay on her while they last. They hook in front of
//    each hit (Player.avoidHit runs before a hit lands, as Spirit of Barbs does): a blow or a missile may miss (D2's
//    armors raise her defence, which arrows roll against as blows do), a blow from beside her chills its monster;
//    Shiver Armor also hurts it, and Chilling Armor answers a monster's missile with an ice bolt at whoever shot it.
//  - Teleport blinks her away from a crowd closing in, to where monsters are fewest. Another class's hero, who casts it
//    from gear (Enigma's), it carries to the thickest pack instead, the monsters she fights (HOR-4539).
//  - Warmth (D2's mana regeneration) makes skills recharge faster; Enchant makes her fire skills burn harder, and the
//    Hydra's bolts twice as much.
//  - Evolutions follow D2's prerequisites: Fire Bolt → Fire Ball → Meteor, Ice Blast → Glacial Spike → Blizzard,
//    Frozen Armor → Shiver Armor → Chilling Armor. Which passive unlocks each is ours, one evolution a passive but the
//    Cold tree's mastery, and the first of each tree doesn't wait on a level-30 mastery (HOR-125): Fire Bolt + Warmth
//    (Fire Ball at 12), Charged Bolt + Energy Shield (Chain Lightning at 24), Glacial Spike + Replenish Life (Blizzard
//    at 24). Lightning Mastery waits with Thunder Storm (Nova), Cold Mastery with Frozen Orb and Chilling Armor (the
//    top of the Cold tree, HOR-153); Fire Mastery is no catalyst.
//  - Synergies are D2 1.14's own (skills.txt EDmgSymPerCalc, its par8, par7 for Blaze's and Fire Wall's second
//    source), every source that is in her kit: each hard level of one raises the skill's damage (HOR-121, skills.ts).
//    A source that is one of the skill's own evolutions counts a level once the base is learned again beside it
//    (HOR-4340: Fire Bolt beside Fire Ball), and D2's synergies that aren't damage stay out (Ice Blast's freeze
//    length from Glacial Spike). D2's Enchant takes +9% a level of Warmth, but Enchant is a passive here, so that one
//    has no skill to go on.
//  - Meteor and Blizzard count their synergies' sources as D2's points (HOR-392, kit.ts d2Synergies). They're the top
//    of their trees, and their sources are the skills they evolved from: counted a level each, Fire Ball's one level
//    gave Meteor 3% where D2's 20 points of it give 100%, and the two nukes had +27% and +51% where D2's have +200% and
//    +300%. Now they have half of D2's, as every synergy here is (SYNERGY_SCALE): +98% and +146%.
import { sumState } from '../checksum.ts';
import { summonLook } from './art.ts';
import { SimMath } from '../simMath.ts';
import { cosmeticRandom } from '../cosmeticRandom.ts';
import { simRandom } from '../simRandom.ts';
import { TERROR_CAPS, terrorCaps } from '../terrorCaps.ts';
import { Graphics, Sprite } from 'pixi.js';
import { play } from '../audio.ts';
import { freezeUntil } from '../afflictions.ts';
import { coldLengthOn, damageArea, damageEnemy, dealAs, enemiesWithin, isImmune, nearestEnemies, power, randomEnemies, staticFieldLowest, type Caster } from '../combat.ts';
import { ENERGY_DAMAGE, GROUND_Z, TELEKINESIS_MAX } from '../config.ts';
import { chillLength, DIFFICULTY, freezeLength } from '../difficulty.ts';
import {
  drawBolt,
  flash,
  flashOnce,
  rotateVelocity,
  schedule,
  shoot,
  spawnLightning,
  spawnMeteor,
  spawnMissile,
  spawnRing,
  spawnThunderbolt,
  spawnZone,
  ZONE_TICK,
} from '../effects.ts';
import { animFrame, d2Direction, type Anim, type AnimSet } from '../sprites.ts';
import { fire } from '../strikes.ts';
import type { Blow, Enemy, EnemyRank, HostileMissile, Player, Projectile, Ring, World } from '../types.ts';
import { castingFromCharge, castingFromGear, D2_LEVELS, d2Level, gearD2Level } from '../gearHooks.ts';
import { agree, alongLine, angleTo, AROUND, chainNext, decay, defineClass, diminishing, evolvedScale, heading, inPath, linear, ln, PACK_CANDIDATES, plural, reachAhead, relocate, TARGET_RANGE, thickest, toughestOf, volley } from './kit.ts';
import { lureAt, lureReach, lureTime } from './lure.ts';
import { casterPace, d2Average, d2LevelScale, d2SkillDamage } from './d2Damage.ts';
import { LIFE_SCALE } from '../life.ts';
import { setAbsorb } from '../absorbs.ts';
import { MANA_REGEN, WARMTH_LEVELS, WARMTH_REGEN } from '../overdrive.ts';
import { RidingOverlay } from './upkeep.ts';
import { actingMod, areaRadius, castOption } from '../skillMods.ts';
import { keepPlainOffHero } from '../offHero.ts';
import { summonOpacity } from '../unitFade.ts';

// Blaze's client missiles (skills.txt cltmissile, cltmissileb, cltmissilec): its trail mixes flame sizes.
const BLAZE_FLAMES = ['blaze', 'firemedium', 'firesmall'];
// Inferno's server and client flames; whichever are extracted take turns in the jet.
const INFERNO_FLAMES = ['infernoflame1', 'infernoflame2'];
// Blizzard's shards, as blizzardcenter drops them (enemies.ts's Mephisto drops the same).
const BLIZZARD_SHARDS = ['blizzard1', 'blizzard1', 'blizzard4'];
// D2 plays units at 25 frames a second.
const D2_FPS = 25;

// Her three level-1 bolts start harder and grow less a level, to about the same at level 8 (HOR-144): a bolt each
// is all she has while the run's first monsters toughen, with no damage passive before Enchant at 18 (the Amazon has
// Critical Strike and Inner Sight from level 1), and at 14, 10 and 7 a bolt she killed a third as fast as the other
// classes in Act I and stalled there short of experience. Each level still adds a fixed few points, as D2's do; level 8
// now deals 2.3 to 2.8 times level 1 rather than 3.5 to 4.
const fireBoltCount = (l: number) => 1 + Math.floor((l - 1) / 2);
/** Her Fire Bolt a bolt; the Assassin's Fire Blast stands to it as D2's does (assassin.ts, HOR-204). */
export const fireBoltDamage = linear(21, 4);
const fireBoltCooldown = decay(0.85, 0.92);
/** A Fire Bolt's flight here: D2's (missiles.txt firebolt Vel 20, Range 50 frames) is what Charged Bolt's is set against. */
export const FIRE_BOLT_SPEED = 420;

// ——— Skill modifiers (HOR-2581, skillModTable.ts): what each of hers does past the shared effects ———

/** The option the hero has on for `skill`, its id, if any (skillMods.ts). */
// A proc or a charge casts with none of her options (HOR-5261), a "+N" line of her own skill with hers (HOR-9296, castOption).
const option = (world: World, skill: string) => castOption(world, skill);
/** Fire Bolt's Heavy: its bolts fused into one this slow, dealing their total times HEAVY. */
const HEAVY_SPEED = 0.6;
const HEAVY = 1.15;
/** Ice Bolt's Return: turns back this far into its flight at the soonest, and this far past its target. */
const RETURN_AT = 0.7;
const RETURN_PAST = 30;
/** Ice Bolt's Frost Lance: its hit, and how long it freezes. */
const FROST_LANCE = 1.1;
const FROST_LANCE_FREEZE = 0.6;
/** Ice Bolt's Shatter: the shards each monster it hits sheds, and their share. */
const SHATTER_SHARDS = 3;
const SHATTER_SHARE = 0.1;
/** Ice Blast's Glacier: its bolts fused into one this slow, their total times GLACIER, freezing twice as long. */
const GLACIER = 1.15;
/** Lightning's Fork: the two branches' angle either side, their reach and share. */
const FORK_ANGLE = 0.6;
const FORK_REACH = 220;
const FORK_SHARE = 0.45;
/** Lightning's Thunderbolt: its hit and burst. */
const THUNDERBOLT = 1.15;
const THUNDERBOLT_RADIUS = 35;
/** Inferno's Fan: the cone its flames spread over (about 85°). */
const INFERNO_FAN = 1.5;
/** Inferno's Napalm: the patch each flame leaves where it ends, a tick's share of a flame and how long it burns. */
const NAPALM_RADIUS = 22;
const NAPALM_SHARE = 0.1;
const NAPALM_TIME = 1.5;
/** Charged Bolt's Orbit: the sparks circle her this far out, this long, then fly off. */
const ORBIT_RADIUS = 70;
const ORBIT_TIME = 1.5;
/** Nova's and Frost Nova's Echo: a second ring this long after, this share of the first. */
const ECHO_DELAY = 0.8;
const ECHO_SHARE = 0.6;
/**
 * Frost Nova's Deep Freeze: its ring freezes for this share of its chill, in place of the chill. A freeze of 0.6s, under
 * Nightmare's and Hell's divisors as every freeze is, held a Terror pack 0.15s where the chill held it 1s: she took
 * twice the damage beside plain Frost Nova (HOR-2581, tried in the game); half the chill still left her a quarter short.
 */
const DEEP_FREEZE = 1;
/** Fire Ball's Cluster: its bomblets, how far they scatter, their burst and share; its burst's own share. */
const CLUSTER_BOMBS = 3;
const CLUSTER_SCATTER = 140;
const CLUSTER_RADIUS = 30;
const CLUSTER_SHARE = 0.45;
const CLUSTER_BURST = 0.8;
/** Fire Ball's Great Ball: one slow ball, the three balls' damage times GREAT_BALL, in a burst as wide as one ball's. */
const GREAT_BALL = 1.15;
const GREAT_BALL_RADIUS = 50;
/** Meteor's Shower: more, smaller meteors, each this share. */
const SHOWER_METEORS = 12;
const SHOWER_RADIUS = 50;
const SHOWER_SHARE = 0.62;
/** Meteor's Comet: all three on the toughest, this far apart in time, each crash this share. */
const COMET_GAP = 0.2;
const COMET_SHARE = 0.55;
/** Comet's crash, wider than a meteor's 60: three on one monster would barely touch the pack round it. */
const COMET_RADIUS = 80;
/** Frozen Orb's Return: it turns back at this much of its life left. */
const ORB_RETURN_AT = 0.9;
/** Chain Lightning's Storm Chain: its bolts' jumps and reach, never the same monster twice. */
const STORM_JUMPS = 16;
const STORM_REACH = 260;
/** Chain Lightning's Tether: strikes on the toughest monster, their gap, and the chain each sends on from it. */
const TETHER_STRIKES = 5;
const TETHER_GAP = 0.1;
const TETHER_JUMPS = 4;
/** Fire Wall's Pyre: a short wall on the toughest monster near her. */
const PYRE_HALF = 2;
/** Blizzard's Hailstorm and Mantle: their radius. */
const HAILSTORM_RADIUS = 80;
const MANTLE_RADIUS = 90;
/** Hydra's Legion and Champion: hydras a cast and how many may stand. */
const LEGION_HYDRAS = 10;
const LEGION_SHARE = 0.5;
const CHAMPION_HYDRAS = 3;
const CHAMPION_SHARE = 1.7;
/** Glacial Spike's burst, before its option's area (Icicle's narrower). */
const GLACIAL_BURST = 60;
/** Glacial Spike's Avalanche: the ice shards its burst throws from its edge, and their share; the burst's own. */
const AVALANCHE_SHARDS = 8;
const AVALANCHE_SHARE = 0.6;
const AVALANCHE_BURST = 1;
/** Static Field's Wider: its radius; Bane: an elite's and a normal monster's share of the field's. */
const STATIC_WIDER = 1.6;
const BANE_ELITE = 2 / 3;
const BANE_NORMAL = 0.5;
/** Blaze's Mantle: the ring of fire that rides on her. */
const MANTLE_FIRE = 45;
/**
 * Hydra's Tri Hydra: each head's element and bolt, in turn, and its share: the cold and lightning heads harder, as her
 * fire mastery and gear's fire pierce don't reach them (they measured 0.6 of a fire head).
 */
const TRI_HYDRA = [
  { element: 'fire', missile: 'hydra', share: 1 },
  { element: 'cold', missile: 'icebolt', share: 1.65 },
  { element: 'lightning', missile: 'chargedbolt', share: 1.65 },
] as const;
/** Fire Wall's Crossfire: a second wall across the first, each this share. At half it measured exactly the plain wall (HOR-3517). */
const CROSSFIRE_SHARE = 0.55;
/** Static Field's Static Ground: how long the field stays. */
const STATIC_GROUND_TIME = 3;
/** Teleport's Ride the Bolt: how wide the path that strikes. */
const RIDE_WIDTH = 20;
/** The armors' Reactive: the nova's reach and how often; Frozen Armor's freeze in it. */
const REACTIVE_RADIUS = 90;
const REACTIVE_REST: Record<ArmorKind, number> = { frozenArmor: 3, shiverArmor: 1.5, chillingArmor: 1.5 };
const REACTIVE_FREEZE = 0.5;
/**
 * Shiver Armor's Reactive nova: this share of its blow back to each it reaches. Its whole blow back to all round her,
 * every 1.5s, dealt 6.7 times plain Shiver Armor's in a Terror pack (HOR-2581, tried in the game).
 */
const REACTIVE_SHARE = 0.2;
/** Last Stand: below this share of her life, the miss chance this many times over; above it, none. */
const LAST_STAND_LIFE = 0.35;
const LAST_STAND = 3;
/** Brittle: what a monster Frozen Armor froze takes more while frozen. */
const BRITTLE = 1.25;
/** Duel: the blow back against an elite or a boss, and against the rest. */
const DUEL_ELITE = 2.5;
const DUEL_REST = 0.5;
/** Chilling Armor's Frost Barrage: its bolts back, their fan and share. */
const BARRAGE_BOLTS = 3;
const BARRAGE_FAN = 0.25;
const BARRAGE_SHARE = 0.45;
/** Teleport's Arrival Nova: its radius; Frost Step: the burst she leaves, and how long it freezes. */
const ARRIVAL_RADIUS = 100;
const FROST_STEP_RADIUS = 90;
const FROST_STEP_FREEZE = 1;

/**
 * Ice Bolt's Return: `turn` seconds out it turns back along its way, as far as it came, and may hit again what it hit
 * going out.
 */
function turnBack(turn: number) {
  return (_world: World, p: Projectile) => {
    if (p.age < turn || p.timer === -Infinity) return;
    p.vx = -p.vx;
    p.vy = -p.vy;
    p.hits.clear();
    p.life = p.age;
    p.timer = -Infinity;
  };
}
export const FIRE_BOLT_LIFE = 1.4;
const iceBoltCount = (l: number) => 1 + Math.floor((l - 1) / 3);
const iceBoltPierce = (l: number) => 1 + Math.floor(l / 4);

// ——— The Cold tree by D2 1.14's skills.txt (HOR-207) ———
// D2's cold skills all cast in her 13-frame SC, as Fire Bolt does, and their damage stands to Fire Bolt's at the same
// skill level as below (EMin/EMax and EMinLev1-5/EMaxLev1-5; HitShift 7 for all but Blizzard's 8 and Meteor's 8):
//   Ice Bolt 0.87 times at 3 points, 0.83 at 20; Frost Nova 1.0 to 1.17 (on everything around her); Ice Blast 3.3 to
//   4.9 times (10-20 cold at 3 points, 253-266 at 20, against Fire Bolt's 6-9 and 45.5-60.5).
// Here the three were tuned for a survivors pace: Ice Blast dealt 16-58 against Fire Bolt's 21-49 (1.0-1.2 times), and
// Frost Nova 8-36 (0.4-0.7 times). A Blizzard Sorceress has nothing else before Glacial Spike opens at 18, so she
// killed 18-46 monsters a minute in Acts I-II against a Meteor Sorceress's 179-323 (HOR-193's report). Each now deals
// Fire Bolt's bolt here times D2's ratio at the D2 level a level here is worth (gearHooks.ts d2Level), as the
// Assassin's Fire Blast does (HOR-204). How many bolts and how often stay ours: their recharges stand to Fire Bolt's
// about as D2's mana costs do (Ice Bolt 3 a cast, Ice Blast 7 to 15.5, Frost Nova 11 to 28, Fire Bolt 2.5).
// The evolutions stand to the fire line's evolutions as D2's do at 20 points: Glacial Spike to Fire Ball (1.10) and
// Blizzard's shard to Meteor (0.66), both HitShift 7 and 8 alike. Taking them from the maxed Ice Blast instead (as
// HOR-204/205/206 took theirs from the base skill) would make a Blizzard shard 549, six times a Meteor: this game's
// fire evolutions deal 1.1 and 1.8 times Fire Bolt where D2's deal 4 and 17 times (HOR-217, below).
//
// ——— Lightning and Nova by D2 1.14's skills.txt (HOR-217) ———
// The same check on the Lightning tree: D2's Lightning deals 3.8 times a Fire Bolt at 3 points and 2.6 at 20 (1-40
// lightning, +8 to +36 a level on the max, HitShift 8), Nova 3.0 to 4.0 times (1-20, HitShift 8, on everything around
// her). Here they dealt 0.7-1.1 and 0.5-1.1 times, as the cold skills did before HOR-207, and the Lightning
// Sorceress, who has Charged Bolt alone until Nova and Lightning open at 12, killed 71-88 monsters a minute in Act I
// against the Meteor Sorceress's 190-223. Both now hit as Ice Blast does: Fire Bolt's bolt times D2's ratio. Charged
// Bolt was left then (a cast dealt 0.5-0.9 of D2's ratio, with 3-10 sparks to D2's 5-22), and HOR-224 brought it to
// D2's (below). So were Blaze (0.6-0.8 of D2's ratio a second), the Hydra (a spit is 0.5-0.8 of a Fire Bolt
// to D2's 3.1-3.9, but a hydra spits every 0.4 s, where D2's thinks every 15 frames and spits in 12, about 1.1 s: a
// second, 0.55-0.6 of D2's ratio). Inferno is 0.25-0.5 of D2's ratio a second if every frame of D2's stream lands
// its skills.txt damage (HitShift 2), but its jet here (6 flames, each burning a monster once) is a different
// mechanism, and how often D2's stream lands on one monster is not settled here, so it was left for a check of its own.

/** Her base skills' maxLevel here, which d2Level counts D2's 20 points over. */
const SKILL_LEVELS = 8;
/** D2's average a hit at a D2 skill level, from skills.txt (d2Damage.ts). */
export const D2_FIRE_BOLT = d2Average(6, [3, 4, 8, 18, 54], 12, [3, 6, 10, 20, 56], 7);
export const D2_ICE_BOLT = d2Average(6, [2, 4, 6, 8, 10], 10, [3, 5, 7, 9, 11], 7);
export const D2_FROST_NOVA = d2Average(4, [4, 6, 8, 10, 12], 8, [5, 7, 9, 11, 13], 7);
export const D2_ICE_BLAST = d2Average(16, [14, 28, 42, 56, 70], 24, [15, 29, 43, 57, 71], 7);
export const D2_CHARGED_BOLT = d2Average(4, [1, 1, 2, 3, 4], 8, [1, 1, 2, 3, 4], 7);
export const D2_LIGHTNING = d2Average(1, [0, 0, 0, 0, 0], 40, [8, 12, 20, 28, 36], 8);
export const D2_NOVA = d2Average(1, [6, 7, 8, 9, 10], 20, [8, 9, 10, 11, 12], 8);
export const D2_HYDRA = d2Average(28, [11, 15, 19, 23, 27], 39, [13, 17, 21, 25, 29], 7);
export const D2_FIRE_BALL = d2Average(12, [13, 23, 28, 33, 38], 28, [15, 25, 30, 35, 40], 7);
export const D2_GLACIAL_SPIKE = d2Average(32, [14, 26, 28, 30, 32], 48, [15, 27, 29, 31, 33], 7);
export const D2_METEOR = d2Average(80, [23, 39, 79, 81, 83], 100, [25, 41, 81, 83, 85], 8);
export const D2_BLIZZARD = d2Average(45, [15, 30, 45, 55, 65], 75, [16, 31, 46, 56, 66], 8);
export const D2_CHAIN_LIGHTNING = d2Average(1, [0, 0, 0, 0, 0], 40, [11, 13, 15, 15, 15], 8);
export const D2_THUNDER_STORM = d2Average(1, [10, 10, 11, 11, 11], 100, [10, 10, 11, 11, 11], 8);
export const D2_FROZEN_ORB = d2Average(80, [20, 24, 28, 29, 30], 90, [21, 25, 29, 30, 31], 7);
/** Fire Wall's burn a second (HitShift 4 a frame, 25 frames a second). */
export const D2_FIRE_WALL = (d2: number) => D2_FPS * d2Average(15, [9, 14, 21, 21, 21], 20, [9, 14, 21, 21, 21], 4)(d2);
/**
 * A skill's hit at level `l`: Fire Bolt's bolt here times D2's `skill` against Fire Bolt at that D2 level. Past 8
 * (+skills from gear) the ratio holds at 8's, and the hit grows with Fire Bolt. A level never deals less than the one
 * before: Nova's ratio falls as Fire Bolt's climbs from 17 points, and its 7th level would otherwise lose a point.
 */
export const asFireBolt = (skill: (d2: number) => number) => (l: number) => {
  let hit = 0;
  for (let k = 1; k <= l; k++) {
    const d2 = d2Level(Math.min(k, SKILL_LEVELS), SKILL_LEVELS);
    hit = Math.max(hit, Math.round((fireBoltDamage(k) * skill(d2)) / D2_FIRE_BOLT(d2)));
  }
  // A level between hers: an item's "+N to <skill>" line casts the skill alone at N of D2's levels, N's share of her 8
  // (gearSkills.ts castAt, HOR-5884: Spire of Lazarus's +2 Lightning is 0.8 here), which dealt nothing under 1. It
  // deals Fire Bolt's at that level times D2's ratio at its D2 level.
  if (l > 0 && !Number.isInteger(l)) {
    const d2 = Math.max(1, (Math.min(l, SKILL_LEVELS) * D2_LEVELS) / SKILL_LEVELS);
    hit = Math.max(hit, Math.round((fireBoltDamage(l) * skill(d2)) / D2_FIRE_BOLT(d2)));
  }
  return hit;
};
export const iceBoltDamage = asFireBolt(D2_ICE_BOLT);
export const frostNovaDamage = asFireBolt(D2_FROST_NOVA);
export const iceBlastDamage = asFireBolt(D2_ICE_BLAST);
export const lightningDamage = asFireBolt(D2_LIGHTNING);
export const novaDamage = asFireBolt(D2_NOVA);

// ——— Charged Bolt by D2 1.14's skills.txt and missiles.txt (HOR-224) ———
// The Lightning Sorceress fights Act I with it alone until Nova and Lightning open at 12, and after HOR-217 she still
// killed 53-75 monsters a minute there against the Meteor Sorceress's 250: its sparks were at D2's ratio to Fire Bolt or
// over, but a cast threw 3-10 (D2: 5-22 at the same D2 levels), so a cast dealt 0.5-0.9 of D2's ratio. Now:
//  - Sparks a cast: calc1 min(24, ln12), Param1 3 and Param2 1 a level more, at the D2 level a level here is worth: 5 at
//    level 1, 22 at 8, at most 24 with +skills.
//  - A spark: Fire Bolt's bolt here times D2's ratio (EMin 4-8, +1/1/2/3/4 a level, HitShift 7, against Fire Bolt's), as
//    the Cold tree's and Lightning's are. A cast then stands to a Fire Bolt as D2's does: 2.6 times at level 1, 5.8 at 8
//    (D2: 2.7 and 6.0).
//  - Its flight: missiles.txt chargedbolt flies at Vel 12 for Range 98 frames where firebolt flies at 20 for 50, so a
//    spark flies at 0.6 of a Fire Bolt's speed here and for twice as long (it was 230 for 1.1 s, shorter than a Fire
//    Bolt's 1.4). Each is a missile of its own that dies on its first hit (CollideKill), so a monster in front of her
//    can take several sparks of one cast, as in D2 (each projectile keeps its own hits). How wide the fan opens and how
//    the sparks wander is in srvdofunc 17's code, not the tables: those stay ours (a 70° fan, a veer every 0.08 s).
//  - Its recharge: D2 casts it in the same 13-frame SC as Fire Bolt, so what tells them apart is mana: 3 + 0.5 a level
//    (mana 24, lvlmana 4, manashift 5), 4 at 3 points and 12.5 at 20, against Fire Bolt's 2.5. As the cold skills'
//    recharges do, Charged Bolt's stands to Fire Bolt's as its mana does to the mana of the bolts a Fire Bolt cast
//    throws here (1 at level 1, 4 at 8): 1.36 s at level 1 (was 1.6) to 0.59 s at 8 (was 0.96), so a second of Charged
//    Bolt deals about what D2's deals a point of mana against Fire Bolt's: 1.6 times at level 1, 1.15 at 8 (D2: 1.67,
//    1.20). It casts only with a monster in reach (it threw its sparks at nothing before).
/** D2's Charged Bolt and Fire Bolt mana a cast at D2 skill level `d2` (skills.txt mana, lvlmana, manashift). */
export const D2_CHARGED_BOLT_MANA = (d2: number) => ((24 + 4 * (d2 - 1)) * 2 ** 5) / 256;
export const D2_FIRE_BOLT_MANA = (5 * 2 ** 7) / 256;
/** Sparks a cast, D2's calc1 min(24, ln12). */
export const chargedBoltCount = (l: number) => Math.min(24, 3 + (d2Level(l, SKILL_LEVELS) - 1));
export const chargedBoltDamage = asFireBolt(D2_CHARGED_BOLT);
/**
 * A recharge that stands to Fire Bolt's as a skill's D2 mana a cast (`mana`, at a D2 skill level) stands to the mana of
 * the bolts a Fire Bolt cast throws here, at level 1 and maxed, and shrinks evenly between (Charged Bolt; the
 * Necromancer's Teeth, whose mana is the same, HOR-264).
 */
export function manaRecharge(mana: (d2: number) => number) {
  const first = (fireBoltCooldown(1) * mana(d2Level(1, SKILL_LEVELS))) / D2_FIRE_BOLT_MANA;
  const maxed = (fireBoltCooldown(SKILL_LEVELS) / fireBoltCount(SKILL_LEVELS)) * (mana(20) / D2_FIRE_BOLT_MANA);
  return decay(first, SimMath.pow(maxed / first, 1 / (SKILL_LEVELS - 1)));
}
export const chargedBoltCooldown = manaRecharge(D2_CHARGED_BOLT_MANA);
/** A spark's speed and life: a Fire Bolt's here by missiles.txt's Vel (12 to 20) and Range (98 frames to 50). */
export const CHARGED_BOLT_SPEED = (FIRE_BOLT_SPEED * 12) / 20;
export const CHARGED_BOLT_LIFE = (FIRE_BOLT_LIFE * 98) / 50;
/** Its fan, either side of the monster it's cast at (radians), and how far a spark veers every 0.08 s. */
const CHARGED_BOLT_FAN = 0.6;
const CHARGED_BOLT_VEER = 0.5;

// ——— The evolutions' compression (HOR-217) ———
// Her evolutions hit far below D2's ratios to Fire Bolt, on purpose. Counted as 20 points against a maxed Fire Bolt
// (49 here, D2's 53), D2's Fire Ball deals 4.0 times, Meteor 16.9, Chain Lightning 2.7, Thunder Storm 4.6, Glacial
// Spike 4.4, Blizzard 11.2, Frozen Orb 5.1 (a hit each) and Fire Wall 4.2 (its burn a second against Fire Bolt's casts a
// second). Here they deal 1.1, 1.8, 0.9, 1.4, 1.2, 1.2, 0.45 and 0.5: 2.9 to 11 times less. Restoring D2's would make
// Fire Ball 197, Meteor 830, Chain Lightning 130, Thunder Storm 226, Glacial Spike 216, Blizzard 550, a Frozen Orb shard
// 249 and Fire Wall 110 a tick. Weighed by what each build's damage came from (HOR-207's runs), that multiplies the
// Sorceress's damage 3.4-6.8 times by build: her smart build from 550k a minute in god mode, already beside the
// Amazon's 590k, the Assassin's 520k and the Druid's 605k, to about 3M. Kills a minute wouldn't show it (her packs
// already die as fast as they come in Acts II-IV), but bosses and the Act IV wall would melt. The other classes'
// evolutions are on the same survivors scale: the Necromancer's Bone Spirit is 3.8 times a maxed Teeth where D2's is 13,
// the Paladin's Fist of the Heavens 2.3 times a Holy Bolt where D2's is 3.4. And how many each casts and how often are
// ours, as for every class: Fire Ball throws 3 a second where D2's throws one every 13 frames, Meteor drops 3 every 1.3 s
// (D2: one every 30 frames), Thunder Storm strikes every 0.35 s, Fire Bolt itself fires 4 bolts. So the evolutions keep
// their numbers, and D2's ratios hold between a cold evolution and the fire one it answers (HOR-207, above). Chain
// Lightning has since left the compression (HOR-2962, CHAIN_LIGHTNING): D2's is a Lightning bolt a hit, not a nuke.
//
// HOR-392 moved Meteor's crash, and with it Blizzard's shard, within that compression. The fire line's evolutions
// didn't stand to each other as D2's do a second: D2's Fire Ball bursts every 13 frames (its SC) and Meteor crashes
// every 30 (its delay), so a second of Meteor deals 1.83 times a second of Fire Ball; here (3 balls a second, 3
// meteors every 1.3 s) it dealt 1.26 times. Meteor is now set by that ratio: 131, was 90 (9.2 times under D2's ratio to
// Fire Bolt a hit, now 6.3: still the most compressed of her evolutions but Frozen Orb's and Fire Wall's). A Hell
// Meteor or Blizzard Sorceress trailed the bow Amazon 2.4-3.4 times in Acts III-V; with D2's synergies (skills.ts,
// d2Synergies) this is what closes it to about 2. Hell's fire and cold immunes stay D2's: she kills those with her
// second element, as a D2 Sorceress does.
/** The fire line's evolutions here: a Fire Ball's burst and a Meteor's crash. */
export const FIRE_BALL = 55;
/** Seconds between Fire Ball's and Meteor's casts here (3 of each a cast). */
export const FIRE_BALL_RECHARGE = 1;
export const METEOR_RECHARGE = 1.3;
/** D2's frames between casts: Fire Ball in her 13-frame SC, Meteor on skills.txt's delay of 30. */
const D2_FIRE_BALL_FRAMES = 13;
const D2_METEOR_FRAMES = 30;
/** Meteor's crash: a second of Meteor against a second of Fire Ball, as D2's at 20 points (HOR-392). */
export const METEOR = Math.round(
  ((FIRE_BALL / FIRE_BALL_RECHARGE) * (D2_METEOR(20) / D2_METEOR_FRAMES)) / (D2_FIRE_BALL(20) / D2_FIRE_BALL_FRAMES) * METEOR_RECHARGE,
);
/**
 * A Chain Lightning hit: a maxed Lightning's bolt times D2's Chain Lightning against Lightning at 20 points, 1.03
 * (HOR-2962; was 45). D2 requires Lightning before it and gives both 1-40 a hit plus a little more a level, so a chain's
 * every hit is a Lightning bolt's. Compressed as the other evolutions against Fire Bolt, it hit a third of the Lightning
 * below it in its own tree, and stood at 0.38 of the median skill on the ladder, the weakest of the skills her Hell
 * clears hold (90% of them); at a Lightning bolt's it's at the median (0.99-1.09 by stage).
 */
export const CHAIN_LIGHTNING = Math.round((lightningDamage(SKILL_LEVELS) * D2_CHAIN_LIGHTNING(20)) / D2_LIGHTNING(20));
/** A Thunder Storm strike. */
export const THUNDER_STORM = 70;
/**
 * The monsters Thunder Storm strikes at a time, each its own bolt (HOR-1094). D2's storm strikes one, a support skill
 * beside Nova; here it's Nova's evolution and takes its slot, so it clears a horde at least as Nova 8's ring does (the
 * skills audit's arena: one a cast dealt 0.61 of it, two 1.12, three 1.46). A monster alone takes both (HOR-1374), as
 * Lightning's and Chain Lightning's bolts all go at the one there is (kit.ts volley): D2's storm strikes a monster in
 * reach each time, so a lone boss takes every strike; here he took half the storm.
 */
export const THUNDER_STRIKES = 2;
/** Fire Wall's burn a tick (4 a second). */
export const FIRE_WALL = 14;
/**
 * A Frozen Orb shard (HOR-1095; was 22). Compressed against D2's orb bolt as the other evolutions are against theirs,
 * 2.6 times (they're 2.9-6.3; 22 was 11.3), so the orb clears a horde at least as the Ice Bolt it evolves from does:
 * its shards stop at their first hit, and most fly past one monster (the skills audit's arena: 1.16 of Ice Bolt 8).
 */
export const FROZEN_ORB_SHARD = 95;
/** A Glacial Spike's burst: Fire Ball's times D2's Glacial Spike against Fire Ball at 20 points (was 70). */
export const GLACIAL_SPIKE = Math.round((FIRE_BALL * D2_GLACIAL_SPIKE(20)) / D2_FIRE_BALL(20));
/** A Blizzard shard: Meteor's crash times D2's Blizzard against Meteor at 20 points (was 50; 60 before HOR-392). */
export const BLIZZARD_SHARD = Math.round((METEOR * D2_BLIZZARD(20)) / D2_METEOR(20));
/** Blizzard's recharge: skills.txt's delay, 45 frames (was 2.2 s). Meteor's 1.3 s here is D2's 30 frames and a little. */
export const BLIZZARD_DELAY = 45 / D2_FPS;
/**
 * Frozen Orb's recharge: D2's, skills.txt delay 25 frames (HOR-4195; Blizzard's 45 since HOR-2962, 2.2 s before). It
 * waited on Blizzard's because at 1 s the orb's shards out-damaged Blizzard on a boss (HOR-1095), and bare, with no
 * +skills, they still do. With a hero's +skills Blizzard grows faster (its D2 curve is steeper) and stays ahead, as D2's
 * does with its synergies: on the ladder's boss the orb deals 0.94-0.97 of it from Nightmare to Terror, and a fifth of
 * it in a horde, where at Blizzard's recharge it stood at the ladder's foot, 0.3 of the median skill.
 */
export const FROZEN_ORB_DELAY = 25 / D2_FPS;
/**
 * What her Lightning bolt and her Chain Lightning hit deal past D2's ratio (HOR-4195): their lean's damage over the
 * Terror tiers' monster life trailed Static Field's (0.78 and 0.76 of it on the 28 Oct boards), and Chain Lightning,
 * which in D2 clears a pack better than Lightning, cleared about half as much as it alone in the ladder's arena. A chain's
 * hit is a Lightning bolt's times its own.
 */
export const LIGHTNING_PACE = 1.25;
export const CHAIN_PACE = 1.2;
/** Lightning's bolt at level `l`, and a Chain Lightning hit, as her hover reads them: D2's ratio times their pace (HOR-4195). */
export const lightningHitAt = (l: number) => Math.round(lightningDamage(l) * LIGHTNING_PACE);
export const CHAIN_HIT = Math.round(CHAIN_LIGHTNING * LIGHTNING_PACE * CHAIN_PACE);
const novaRadius = linear(140, 15);
const blazeDuration = linear(1, 0.5);
const blazeDamage = linear(4, 2);
export const staticRadius = linear(160, 10);
export const staticShare = linear(0.15, 0.02);
/**
 * What Static Field takes off `e`: `share` of its life, at least `minimum`. It never kills: D2 1.14d leaves a monster 1
 * life on Normal (HOR-5308), and on Nightmare and Hell (HOR-271) no lower than difficultylevels.txt's StaticFieldMin of
 * its life (`floor`, a third and a half), and takes nothing once it's there.
 */
export function staticFieldDamage(e: Pick<Enemy, 'life' | 'maxLife'>, share: number, minimum: number, floor: number) {
  return Math.max(0, Math.min(Math.max(minimum, e.life * share), e.life - staticFieldLowest(e, floor)));
}
// Inferno: flames in one jet, a little apart, each burning everything in its path.
const INFERNO_JET = 6;
const infernoDamage = linear(4, 2);
export const infernoReach = linear(140, 10);
// Hydra: how many stand at once, how far from her it's cast, how far and how often its heads spit (one at a time).
// D2 caps none (skills.txt Hydra petmax 99): what holds the count is its timers, a hydra lasting 10 s (Param1 250
// frames, Param2 none a level) and its cooldown 1.6 s (delay 40 frames), so six stand (HOR-787). Here Faster Cast Rate
// and Warmth shorten the recharge, which D2's delay never is, so D2's six is the cap: below it each cast adds a hydra.
// With three, a fast-casting Sorceress (a 1.7 s recharge in HOR-787's report) sank one with each cast. Both timers are
// D2's since HOR-5258: it recharged in 6 s, 5% less a level (4.2 s at level 8), and lasted 6 s and 0.5 s more a level,
// so about two stood where D2's six do.
export const MAX_HYDRAS = Math.floor(250 / 40);
/** Hydra's recharge, D2's delay (40 frames, HOR-5258). */
export const HYDRA_DELAY = 40 / D2_FPS;
/** How long a hydra stands, D2's Param1 (250 frames, none more a level, HOR-5258). */
export const HYDRA_LIFE = 250 / D2_FPS;
const HYDRA_THROW = 300;
const HYDRA_RANGE = 360;
/** A cast spits this often, its heads in turn: each of the three every 1.2 s (D2's spit about every 1.1 s, above). */
export const HYDRA_SPIT = 0.4;
const HYDRA_LEASH = 900;
/**
 * A cast's three heads (HOR-1284): D2's cast raises three monsters (D2MOO SkillSor.cpp SKILLS_SrvDo144_Hydra, hcIdx
 * summon + 0, 1, 2: monstats hydra1, hydra2 and hydra3, each its own art), at (-1, -1), (0, 0) and (1, -1) subtiles
 * from its target: on screen one behind, one on the spot and one to its right (bonePrison.ts's floor axes). Their
 * classes.json units; the first keeps the name it had alone.
 */
export const HYDRA_HEADS = [
  { unit: 'hydra', at: [-1, -1] },
  { unit: 'hydra2', at: [0, 0] },
  { unit: 'hydra3', at: [1, -1] },
] as const;
/** A subtile along either floor axis: 16 px across the screen and 8 down (bonePrison.ts, sprites.ts SUBTILE_AXIS). */
const SUBTILE_AXIS = 16;
/** How far over its spot a head's bolt leaves it: about its mouth's height, as D2's heads stand. */
export const HYDRA_MOUTH = 48;
/**
 * A head without its rise (an extraction with no S2, or the drawn shape) fades in out of the ground over this long, and
 * its cast spits once it has. With D2's S2 it rises instead (raiseHydra, HOR-1299).
 */
export const HYDRA_FADE = 0.3;
const hydraDamage = linear(10, 4);
// Lightning: how far the bolt reaches past its target, and how wide it hits.
const LIGHTNING_LENGTH = 420;
const LIGHTNING_WIDTH = 14;
const lightningBolts = (l: number) => 1 + Math.floor((l - 1) / 4);
// Teleport: this many monsters this close make her blink (or one elite), this far.
const TELEPORT_CROWD = 3;
const TELEPORT_CLOSE = 70;
const TELEPORT_DISTANCE = 190;
// Another class's Teleport: how far it looks for a pack, and how wide her way is, running (Dragon Flight's).
const TELEPORT_REACH = 280;
const TELEPORT_LANE = 40;
const teleportCooldown = decay(8, 0.88);
const frostNovaRadius = linear(130, 12);
const frostNovaChill = linear(2, 0.3);
const iceBlastCount = (l: number) => 1 + Math.floor((l - 1) / 4);
const iceBlastFreeze = linear(1, 0.2);
export const frozenArmorTime = linear(9, 1);
/** How long an evolved armor lasts, Shiver Armor's and Chilling Armor's. */
export const EVOLVED_ARMOR_TIME = 15;
// ——— Her armors by D2 1.14's skills.txt (HOR-2281) ———
// D2's Frozen Armor freezes the monster whose blow lands on her (auraevent1 damagedinmelee) for calc1 frames: ln56,
// Param5 30 and Param6 3 more a level (1.2 s at 1, 3.48 s at 20). Here it chilled it 1.5-3.25 s. It now freezes it for
// D2's length at the D2 level a level here is worth (1.44 s at 1, 3.48 s at 8), through freeze(): less for elites and
// bosses, a half and a quarter on Nightmare and Hell, its cold resistance's share, none on a cold immune. Shiver Armor
// (attackedinmelee) and Chilling Armor (hitbymissile) chill as D2's do, with their damage back; Chilling Armor answers
// blows too, this game's choice, so evolving is never a step down. Their miss chance (D2's raised Defense) was fixed at
// 12% and 14% while Frozen Armor's grew with gear's +skills past its 11% at 8: it now grows as their damage does
// (evolvedScale), and never falls below Frozen Armor's at the same +skills. They cast at their card's level 1, as a
// skill that deals damage does (HOR-901), so it reads cast()'s `gear`, the level with gear's +skills (HOR-3915).
/** Seconds Frozen Armor at level `l` freezes a melee attacker before freeze()'s cuts: D2's calc1 at the D2 level. */
export const frozenArmorFreeze = (l: number) => (30 + 3 * (d2Level(l, SKILL_LEVELS) - 1)) / D2_FPS;
export const frozenArmorMiss = linear(0.04, 0.01);
/** The evolved armors' own miss chance at their one level. */
const ARMOR_MISS = { shiverArmor: 0.12, chillingArmor: 0.14 } as const;
/** The most their miss chance grows to, Last Stand's cap: about +25 skills would near every blow missing (the owner, 28 Oct). */
export const EVOLVED_ARMOR_MISS_MOST = 0.75;
/**
 * Evolved armor `id`'s miss chance at `level` (1 plus gear's +skills): its own, grown as its damage grows, never below
 * Frozen Armor's maxed with the same +skills, up to EVOLVED_ARMOR_MISS_MOST.
 */
export function evolvedArmorMiss(id: keyof typeof ARMOR_MISS, level: number) {
  return Math.min(EVOLVED_ARMOR_MISS_MOST, Math.max(ARMOR_MISS[id] * evolvedScale(id, level), frozenArmorMiss(SKILL_LEVELS + level - 1)));
}

// ——— Her skills an item casts, D2's at the item's level (HOR-5261, HOR-5884) ———
// An evolution has one level here, a maxed base's, D2's 20 points. What D2's skills.txt grows with the level besides its
// damage (gearSkills.ts castAt scales that) is D2's own at the item's level (the owner, HOR-5884: "for consistency
// players can understand"): Chain Lightning's hits, Meteor's burning ground, Glacial Spike's and Ice Blast's freeze,
// Static Field's reach; the armors' Defense still by D2's at the item's level against at 20. What it fires a cast is hers
// at the level it casts at, with her casters' pace (the owner, HOR-5884, 2 Nov: D2's one missile and no pace made items
// weaker): Fire Bolt's, Lightning's and Ice Blast's bolts, Fire Ball's 3, Meteor's 3, Chain Lightning's 2 bolts (each
// hitting D2's count), Glacial Spike's 2.
/** The D2 level an item casts this at (gearHooks.ts gearD2Level: a proc's, a charge's, a line's with her +all skills). */
const itemD2 = (world: World, gear: number) => Math.max(1, gearD2Level(world, gear));
/**
 * A base skill's item hover (SkillDef.gearDescribe, HOR-5884): the level here it casts at (`level`, the skill strip's),
 * else a "+N to <skill>" line's at D2 level `d2`, its share of her 8 (gearSkills.ts castAt); and what D2's columns past
 * 20 add to what it deals, as castAt's synergy does.
 */
const gearCard = (d2: number, level?: number) => level ?? Math.min(SKILL_LEVELS, Math.max(1, (d2 * SKILL_LEVELS) / D2_LEVELS));
/**
 * What an item's cast at D2 level `d2` deals past its card's (gearSkills.ts castAt): D2's columns past 20, or under the
 * D2 level of its first (a line's D2 1 and 2, under the 2.5 its level 1 stands for); 1 between.
 */
const pastTwenty = (id: string, d2: number) =>
  d2 > D2_LEVELS ? d2LevelScale(id, d2) : d2 < D2_LEVELS / SKILL_LEVELS ? d2LevelScale(id, d2, D2_LEVELS / SKILL_LEVELS) : 1;
/** D2's Chain Lightning's hits at D2 level `d2`: calc1, ln34 / 5 (Param3 26 fifths and Param4 1 more a level). */
const d2ChainHits = (d2: number) => Math.floor(ln(26, 1, d2) / 5);
/** An item's Chain Lightning's hits a bolt at D2 level `d2`: D2's own (5 at 1, 6 at 7, 9 at 20, 13 at 44). */
export const gearChainJumps = (d2: number) => d2ChainHits(Math.max(1, d2));
/**
 * Her own Chain Lightning's hits a bolt when gear's +skills add `bonus` levels to it (HOR-9192; the owner, 6 Dec: "go
 * ahead"): D2's (d2ChainHits: skills.txt calc1 ln34 / 5, SkillSor.cpp's Skills_SrvDoFunc_026_ChainLighting sets the
 * bolt's count from it) at D2's level 20, which her card stands for, and gear's +skills on it as D2's soft points: 9,
 * then one more for every 5 levels. It held 8 at every level: at the deep heroes' 150-210 levels her bolts reached a
 * few monsters while Fire Ball's and Meteor's blasts reached the pile. Nothing in it grows with the tier.
 */
export const chainJumps = (bonus: number) => d2ChainHits(D2_LEVELS + Math.max(0, bonus));
/** The levels gear's +skills add to her Chain Lightning (skills.ts skillLevelBonus, read here as Telekinesis's is). */
const chainBonus = (p: Player) => p.allSkills + p.elementSkills.lightning + p.treeSkills[1] + (p.skillLevels?.chainLightning ?? 0);
/** Seconds Meteor's burning ground lasts here, standing for D2's at level 20. */
const METEOR_FIRE_TIME = 3;
/** D2's meteorfire: missiles.txt EMin 15 and EMax 25, each 4, 5, 6, 6, 6 more a level (summed, as d2LevelScale reads). */
const meteorFire = (d2: number) => d2SkillDamage(40, [8, 10, 12, 12, 12], 8, d2);
/**
 * An item's Meteor's burning ground at D2 level `d2`: how long it burns, D2's own, skills.txt Param3 30 frames and Param4
 * 15 more a level (ln34; 3 s at 4, 27.6 s at 45; HOR-5884, where HOR-5261 had it a share of our 3 s), and what it deals
 * a tick against what the cast's scale gives it (the crash's, d2LevelScale): D2's meteorfire grows on its own columns,
 * not the crash's (HOR-5261).
 */
export function gearMeteorFire(d2: number) {
  return { time: ln(30, 15, d2) / D2_FPS, share: meteorFire(d2) / meteorFire(20) / d2LevelScale('meteor', d2) };
}
/** Seconds Glacial Spike freezes what its burst reaches, standing for D2's at level 20. */
const GLACIAL_FREEZE = 1.5;
/**
 * An item's Glacial Spike's freeze at D2 level `d2`: D2's own, auralencalc ln34, Param3 50 frames and Param4 3 more a
 * level (2.24 s at 3, 4.04 s at 18; HOR-5884, where HOR-5261 had it a share of our 1.5 s).
 */
export const gearSpikeFreeze = (d2: number) => ln(50, 3, Math.max(1, d2)) / D2_FPS;
/** D2's evolved armors' Defense % (aurastatcalc1 ln12): Shiver Armor's 45 and 6 more a level, Chilling Armor's 45 and 5. */
const ARMOR_DEFENSE = { shiverArmor: [45, 6], chillingArmor: [45, 5] } as const;
/**
 * An item's evolved armor's miss chance at D2 level `d2`: its own (D2's raised Defense at 20) times D2's Defense at
 * the item's level against at 20. None of her +skills' growth past its one level, nor Frozen Armor's floor.
 */
export function gearArmorMiss(id: keyof typeof ARMOR_MISS, d2: number) {
  const [base, perLevel] = ARMOR_DEFENSE[id];
  return (ARMOR_MISS[id] * ln(base, perLevel, d2)) / ln(base, perLevel, 20);
}
// HOR-5884, the owner (2 Nov): what an item casts reads D2 1.14d's own numbers at the item's level, "for consistency
// players can understand", not a share of ours. Her own casts keep theirs.
/**
 * D2's cold length in seconds at D2 level `d2`: skills.txt ELen, then ELevLen1 a level to 8, ELevLen2 to 16 and ELevLen3
 * on (D2Common Skills.cpp SERVER_Synergy1, without the synergies an item's cast has none of). Its missiles (frozenorbbolt,
 * chillingarmorbolt, blizzard1, frostnova) take their skill's.
 */
const d2ColdLength = (frames: number, [to8, to16, past]: readonly [number, number, number], d2: number) =>
  (frames + to8 * (Math.min(d2, 8) - 1) + to16 * Math.max(0, Math.min(d2, 16) - 8) + past * Math.max(0, d2 - 16)) / D2_FPS;
/** Seconds an item's Frozen Orb's shards and Frost Nova's ring chill at D2 level `d2`: ELen 200, 25 more a level (8 s at 1, 27 s at 20). */
export const gearOrbChill = (d2: number) => d2ColdLength(200, [25, 25, 25], d2);
export const gearFrostNovaChill = gearOrbChill;
/** Seconds an item's Blizzard's shards chill: ELen 100 at every level. */
export const GEAR_BLIZZARD_CHILL = d2ColdLength(100, [0, 0, 0], 1);
/** Seconds an item's Chilling Armor's bolt chills at D2 level `d2`: ELen 100, then none a level to 8 and 25 on (4 s to 8, 11 s at 15). */
export const gearArmorBoltChill = (d2: number) => d2ColdLength(100, [0, 25, 25], d2);
/**
 * Seconds an item's Glacial Spike chills what its burst reaches at D2 level `d2`: it has no cold length of its own, and D2
 * chills what it can't freeze (a boss) for its freeze (SUnitDmg.cpp DAMAGE_ApplyFreeze, gearSpikeFreeze).
 */
export const gearSpikeChill = (d2: number) => gearSpikeFreeze(d2);
/** Seconds an item's Ice Blast freezes at D2 level `d2`: its ELen 75 and ELevLen 5 a level (3.4 s at 3, 4.8 s at 10, 6.8 s at 20). */
export const gearIceBlastFreeze = (d2: number) => d2ColdLength(75, [5, 5, 5], d2);
/** A D2 subtile on the floor, in world units (classes/paladin.ts, monsterAuras.ts). */
const SUBTILE = 16 * Math.SQRT2;
/** An item's Static Field's reach at D2 level `d2`: aurarangecalc ln12, Param1 5 subtiles and Param2 1 more a level. */
export const gearStaticRadius = (d2: number) => ln(5, 1, Math.max(1, d2)) * SUBTILE;
/** Seconds an item's Chilling Armor lasts at D2 level `d2`: auralencalc ln34, 3600 frames and 150 more a level (144 s at 1, 228 s at 15). */
export const gearChillingArmorTime = (d2: number) => ln(3600, 150, d2) / D2_FPS;
/**
 * The share of a monster's life an item's Static Field takes: D2's calc1 (Param4 25) at every level, on every monster
 * whatever its rank, with no least (calc2, Param3, is empty). D2's floors stand, as for hers: 1 life on Normal (HOR-5308),
 * difficultylevels.txt's StaticFieldMin on Nightmare and Hell.
 */
export const GEAR_STATIC_SHARE = 0.25;
/** The chill an item's Frozen Orb's shards carry, by orb. */
const orbChills = new WeakMap<Projectile, number>();

// Passives, per level.
/** Warmth's cooldowns' haste (HOR-745): its mana recovery as a dm 0 → 43 at the D2 level, 1.36 times as often at level 5. */
const warmth = (l: number) => (l > 0 ? 1 + diminishing(0, 43, d2Level(l, 5)) / 100 : 1);
// ——— Energy Shield by D2 1.14's skills.txt (HOR-2255) ———
// D2's shield takes its share of every hit (calc1 min(edmn, 95): EMin 20, then 5, 2, 1, 1 and 1 more a level) from her
// mana instead of her life, at calc2's price: Param5 32 less Telekinesis's hard points, in sixteenths of a mana a point
// (2 with none, 0.75 with 20). Here it was a share off every hit, dm 0 → 43 (HOR-745), with no mana behind it: 18% at
// level 1 and 36% at 5, where D2's takes 35% and 75% at those D2 levels; Energy, Warmth and Telekinesis meant nothing
// to it. Now it takes D2's share from a pool of her D2 mana (all her maximum, gear's mana lines in, HOR-2962), which
// refills as D2's does (the whole pool in 120 seconds, faster by Warmth's mana recovery and gear's Regenerate Mana, and
// by gear's Mana Stolen Per Hit and Mana After Each Kill, HOR-4932: overdrive.ts gainMana) and, once dry, lets hits
// through to her life until it refills. A point of her life is LIFE_SCALE's share of a D2 point (life.ts), so a point
// it takes costs that share of D2's price. Gear's mana lines are her cast rate as well (items.ts MANA_POOL); with ?mana
// (HOR-570) it spends the one pool her casts do (overdrive.ts). Poison, which wears her down as a state, goes past it
// (Game.ts).
// A hit costs it SHIELD_HIT_MOST at most (HOR-4164): at D2's price alone it soaked about one Hell hit, 1,000-1,900 of
// her life, against a pool of a few hundred to 1,500, and less every Terror tier, while her mana stays where her level
// and gear put it. D2's Sorceress keeps hers up with potions and leech; here it holds a share of every hit, at every
// difficulty and tier, for as many hits as her mana pays for, more with more mana. A small hit still costs D2's price.
/** Energy Shield's most share of a hit: D2's 95%, Terror's 97.5% in a tier run (terrorCaps.ts, HOR-5902). */
const shieldTop = (terror: boolean) => (terror ? TERROR_CAPS.energyShield : 95);
/** Energy Shield's share of a hit at level `l`: D2's calc1 at the D2 level, up to its top (`terror`: Terror's). */
export const energyShieldShare = (l: number, terror = false) => (l > 0 ? Math.min(shieldTop(terror), d2SkillDamage(20, [5, 2, 1, 1, 1], 8, d2Level(l, 5))) / 100 : 0);
/** D2 mana a D2 point of damage costs it, with `telekinesis` hard points of Telekinesis (calc2, in sixteenths). */
export const energyShieldCost = (telekinesis: number) => (32 - telekinesis) / 16;
/** The most D2 mana a hit costs it with no Telekinesis (HOR-4164); Telekinesis cuts it as it cuts the price. */
export const SHIELD_HIT_MOST = 400;
/** The most D2 mana a hit costs it with `telekinesis` hard points. */
export const shieldHitMost = (telekinesis: number) => (SHIELD_HIT_MOST * energyShieldCost(telekinesis)) / energyShieldCost(0);
/** charstats.txt: her starting Energy (and mana), and ManaPerLevel and ManaPerMagic in whole points (8 fourths each). */
const START_ENERGY = 35;
const MANA_PER = 2;
/**
 * The D2 mana her shield spends: all of her maximum, as D2's draws on (HOR-2962), the globe's (Player.manaMax: gear's
 * +Mana, Mana per Level and Increase Maximum Mana in). Without it (a hero outside a run), her own as mana.ts's maxMana
 * counts it: her level's, and her Energy's past the class's (Player.energyDamage counts a point of it, the picks',
 * Charsi's, gear's and the Tomes', as ENERGY_DAMAGE). It used to be her own alone, gear's mana lines being her cast rate: a Hell
 * Sorceress's shield spent about 400 where her globe showed half as much again or more (a Harlequin Crest's 130, a
 * Stone of Jordan's 20%).
 */
export function shieldMana(p: Pick<Player, 'level' | 'energyDamage' | 'manaMax'>) {
  return p.manaMax ?? START_ENERGY + MANA_PER * (p.level - 1) + MANA_PER * Math.max(0, Math.round((p.energyDamage ?? 0) / ENERGY_DAMAGE.sorceress));
}
/** Telekinesis's hard points, D2's blvl: its own levels here (gear's +skills left out), as D2's 20 at its max (HOR-6654). */
function telekinesisPoints(p: Player) {
  const bonus = p.allSkills + p.elementSkills.lightning + p.treeSkills[1] + (p.skillLevels?.telekinesis ?? 0);
  const own = Math.max(0, (p.passiveLevels?.telekinesis ?? 0) - bonus);
  return d2Level(Math.min(own, TELEKINESIS_MAX), TELEKINESIS_MAX);
}
const ENCHANT = 0.08;

/** How long a freeze holds, by rank: bosses shake it off sooner, act bosses all but at once. */
export const FREEZE: Record<EnemyRank, number> = { normal: 1, champion: 0.6, boss: 0.35, actBoss: 0.15, breakable: 0 };
// D2's frozen blue, deeper than a chill's.
const FROZEN_TINT = 0x5a8cff;
// A monster beside her counts as having struck her from this far past both bodies (enemies.ts's reach and slack).
const MELEE_REACH = 24;
// Shiver Armor hurts one monster at most this often; Chilling Armor's bolts fly at most this often.
const SHIVER_REST = 0.4;
const BOLT_REST = 0.2;

// ——— Her passive levels ———

/** Passive levels that aren't plain Player stats. A new Player each run starts from none. */
interface Her {
  enchant: number;
  /** Cold Mastery's and Lightning Mastery's levels, gear's +skills in: each multiplies its tree as Enchant does fire. */
  coldMastery: number;
  lightningMastery: number;
  /** Energy Shield's level, gear's +skills in (Player.passiveLevels). */
  energyShield: number;
}
const hers = new WeakMap<Player, Her>();
// Kept and put back around a gear preview (offHero.ts, HOR-8019): its passives' counts, which the preview's syncs move.
keepPlainOffHero('sorceress', hers);
function her(player: Player) {
  let h = hers.get(player);
  if (!h) hers.set(player, (h = { enchant: 0, coldMastery: 0, lightningMastery: 0, energyShield: 0 }));
  return h;
}

/** The mana Energy Shield spends: ?mana's pool, else her own (World.shield), full the first time it's asked for. */
function shieldPool(world: World) {
  if (world.mana) return world.mana;
  return (world.shield ??= { mana: shieldMana(world.player), max: shieldMana(world.player) });
}

/**
 * Energy Shield's share of `damage` (what's through her resistances; absorbs.ts), as much of it as her mana pays for,
 * the mana spent: D2's price, up to shieldHitMost a hit. What it takes never reaches her life.
 */
function shieldHit(world: World, damage: number) {
  const { player } = world;
  const share = energyShieldShare(her(player).energyShield, terrorCaps(world));
  if (!share || damage <= 0 || player.hireling) return 0;
  const pool = shieldPool(world);
  const telekinesis = telekinesisPoints(player);
  const want = damage * share;
  // D2 mana a point of her life costs: D2's price for the share of a D2 point it is.
  const cost = Math.min((want * energyShieldCost(telekinesis)) / LIFE_SCALE, shieldHitMost(telekinesis));
  const mana = Math.max(0, pool.mana);
  const taken = mana >= cost ? want : (want * mana) / cost;
  pool.mana = mana - Math.min(mana, cost);
  return taken;
}

/**
 * Her own pool's frame (?mana's refills in overdrive.ts): its maximum as her level and Energy make it, and D2's refill,
 * raised by Warmth's mana recovery and her gear's Regenerate Mana (Player.manaFuel, HOR-4932) as D2's add up.
 */
function refillShield(world: World, dt: number) {
  const pool = world.shield;
  if (!pool || world.mana) return;
  const p = world.player;
  pool.max = shieldMana(p);
  const bonus = WARMTH_REGEN(d2Level(p.passiveLevels?.warmth ?? 0, WARMTH_LEVELS)) + (p.manaFuel?.regen ?? 0);
  pool.mana = Math.min(pool.max, pool.mana + (pool.max / MANA_REGEN) * (1 + bonus / 100) * dt);
}

/** Damage multiplier for her fire skills: `power` and Enchant, which burns twice as hard on the Hydra's bolts. */
function firePower(world: Caster, hydra = false) {
  return power(world, 'fire') * (1 + ENCHANT * her(world.player).enchant * (hydra ? 2 : 1));
}
/**
 * Damage multipliers for her cold and lightning skills: `power` and the tree's mastery, ENCHANT a level as Enchant is
 * fire's (HOR-9182, the owner, 6 Dec: "Build S1"). Enchant took her fire ×20 at the deepest live Sorceress's 239 levels
 * while her cold and lightning had only their masteries' 1/20 of D2's curve, so all 8 deepest were fire: respecced on
 * her own gear, her Chain Lightning dealt 1/27 of her Fire Ball and her Blizzard 1/60. D2's masteries are each tree's
 * multiplier. Their levels grow with +skills, as Enchant's do; nothing grows with the tier. Static Field takes a share
 * of a monster's life and stays out, as D2's Lightning Mastery leaves it.
 */
const coldPower = (world: Caster) => power(world, 'cold') * (1 + ENCHANT * her(world.player).coldMastery);
const lightningPower = (world: Caster) => power(world, 'lightning') * (1 + ENCHANT * her(world.player).lightningMastery);

// ——— A hit of each skill (HOR-222) ———
// What one hit deals as cast() hands it on, read by cast() and by the skill's `damage` for the character screen alike.
const fireBoltHit = (w: Caster, l: number) => fireBoltDamage(l) * firePower(w);
const iceBoltHit = (w: Caster, l: number) => iceBoltDamage(l) * coldPower(w);
const chargedBoltHit = (w: Caster, l: number) => chargedBoltDamage(l) * lightningPower(w);
const novaHit = (w: Caster, l: number) => novaDamage(l) * lightningPower(w);
const blazeHit = (w: Caster, l: number) => blazeDamage(l) * firePower(w);
const infernoHit = (w: Caster, l: number) => infernoDamage(l) * firePower(w);
const hydraHit = (w: Caster, l: number) => hydraDamage(l) * firePower(w, true);
// Her lightning's pace past D2's (HOR-4195), an item's casts of it too (HOR-5884, the owner: as her own skill's).
const lightningHit = (w: Caster, l: number) => lightningDamage(l) * casterPace(w.player, LIGHTNING_PACE) * lightningPower(w);
const frostNovaHit = (w: Caster, l: number) => frostNovaDamage(l) * coldPower(w);
const iceBlastHit = (w: Caster, l: number) => iceBlastDamage(l) * coldPower(w);
const fireBallHit = (w: Caster, l: number) => FIRE_BALL * firePower(w) * evolvedScale('fireBall', l);
/** Meteor's multiplier: its crash is METEOR times it, the ground it leaves burning 10 times it a tick. */
const meteorPower = (w: Caster, l: number) => firePower(w) * evolvedScale('meteor', l);
const frozenOrbShard = (w: Caster, l: number) => FROZEN_ORB_SHARD * coldPower(w) * evolvedScale('frozenOrb', l);
const chainLightningHit = (w: Caster, l: number) => CHAIN_LIGHTNING * casterPace(w.player, LIGHTNING_PACE * CHAIN_PACE) * lightningPower(w) * evolvedScale('chainLightning', l);
const thunderStormHit = (w: Caster, l: number) => THUNDER_STORM * lightningPower(w) * evolvedScale('thunderStorm', l);
/** A Meteor's crash and its burning ground reach this far round where it falls. */
const METEOR_RADIUS = 60;

/**
 * Where Meteor's `n` fall (HOR-2086), as Fire Wall goes where it stands in the most (fireWallSpot, HOR-788), where they
 * fell on monsters picked at random: on the monster in reach with the most round it within a crash, then the one with
 * the most past that crash, and so on. With fewer packs than meteors the rest fall on other monsters it hasn't marked,
 * one a monster as before, so a single tight pack still takes all three; a lone boss takes one.
 */
export function meteorMarks(world: World, n: number, radius: number): Enemy[] {
  const near = nearestEnemies(world, PACK_CANDIDATES, TARGET_RANGE);
  const marks: Enemy[] = [];
  let open = near;
  while (marks.length < n && open.length) {
    const best = thickest(world, open, world.player, radius);
    if (!best) break;
    marks.push(best);
    open = open.filter((e) => e !== best && SimMath.hypot(e.x - best.x, e.y - best.y) > radius);
  }
  for (const e of near) if (marks.length < n && !marks.includes(e)) marks.push(e);
  return marks;
}

/** Fire Wall's flames: 11 of radius 20, 22 apart, so a wall 260 long. */
const FIRE_WALL_HALF = 5;
const FIRE_WALL_STEP = 22;
const FIRE_WALL_FLAME = 20;

/**
 * Where Fire Wall goes (HOR-788): across a monster near her, square to her line to it, as a D2 player casts it at the
 * cursor over a pack. Of the nearest monsters in range, the one whose wall would stand in the most of them; the nearest
 * of equals, so a lone monster on her (one hitting her in melee) gets it too. Null with none in range. Laid ahead of her
 * as before, the wall stood where the monsters weren't and missed what was hitting her.
 */
export function fireWallSpot(world: World): { x: number; y: number; aim: number } | null {
  const { player } = world;
  const half = FIRE_WALL_HALF * FIRE_WALL_STEP + FIRE_WALL_FLAME;
  let best: { x: number; y: number; aim: number } | null = null;
  let most = 0;
  for (const c of nearestEnemies(world, 12, TARGET_RANGE)) {
    const aim = angleTo(player, c);
    const ux = SimMath.cos(aim);
    const uy = SimMath.sin(aim);
    let n = 0;
    for (const e of enemiesWithin(world, c.x, c.y, half)) {
      const dx = e.x - c.x;
      const dy = e.y - c.y;
      if (Math.abs(dx * ux + dy * uy) <= FIRE_WALL_FLAME + e.radius && Math.abs(dy * ux - dx * uy) <= half + e.radius) n++;
    }
    if (n > most) {
      best = { x: c.x, y: c.y, aim };
      most = n;
    }
  }
  return best;
}

const fireWallHit = (w: Caster, l: number) => FIRE_WALL * firePower(w) * evolvedScale('fireWall', l);
const glacialSpikeHit = (w: Caster, l: number) => GLACIAL_SPIKE * coldPower(w) * evolvedScale('glacialSpike', l);
const blizzardShard = (w: Caster, l: number) => BLIZZARD_SHARD * coldPower(w) * evolvedScale('blizzard', l);
/** The armors' multiplier: Shiver Armor's 55 cold back and Chilling Armor's 70, and its 60 ice bolt, times it. */
const armorPower = (w: Caster, l: number) => coldPower(w) * evolvedScale('shiverArmor', l);
/** Frozen Orb's shards: one every 0.06 s of its 1.8 s flight, and a last ring of 10. */
/**
 * The shards of a Frozen Orb's 40 that reach one monster (HOR-1098): those it sprays while it flies over the monster it
 * was aimed at, and the few that sweep round toward it. 7-8 on a common monster, 10 on an act boss at 160 (the orb's
 * path, its sweep and burst against a body of 16 or 24). In a pack about as many land as on a lone boss: the rest fly
 * off between monsters (the skills audit's arena, docs/audits/2026-10-19-skills.md: 143 a second against 127).
 */
const FROZEN_ORB_REACH = 10;
/** A burning zone's ticks on a monster standing in it for `seconds`. */
const ticks = (seconds: number) => Math.round(seconds / ZONE_TICK);

// ——— What she has out on the field this run ———

type HydraMode = 'S2' | 'NU' | 'A1' | 'DT';

/** One of a cast's heads (HYDRA_HEADS), D2's monster of its own: its own sprite in its own modes. */
interface HydraHead {
  x: number;
  y: number;
  /** Its D2 art when extracted, else a head drawn as a shape. */
  sprite: Sprite | null;
  shape: Graphics | null;
  anims: AnimSet | null;
  mode: HydraMode;
  modeTime: number;
  direction: number;
}

/** A Hydra cast: its three heads rise together (S2), spit in turn and sink together. */
interface Hydra {
  /** Where it was cast: its middle head's spot. */
  x: number;
  y: number;
  heads: HydraHead[];
  age: number;
  /** World time it sinks. */
  until: number;
  /** Seconds to the next spit, and whose turn it is. */
  next: number;
  turn: number;
  damage: number;
  /** Its heads spit at the toughest monster in reach, not the nearest (Hydra's Champion, HOR-2581). */
  toughest?: boolean;
  dying: boolean;
  dead: boolean;
}

type ArmorKind = 'frozenArmor' | 'shiverArmor' | 'chillingArmor';

interface Armor {
  kind: ArmorKind;
  until: number;
  /** Seconds a monster that strikes her is chilled (Shiver and Chilling Armor). */
  chill: number;
  /** Seconds a monster whose blow lands on her is frozen, before freeze()'s cuts (Frozen Armor). */
  freeze: number;
  /** Chance a monster's blow misses her. */
  miss: number;
  /** Cold damage back to what strikes her (Shiver Armor), and Chilling Armor's bolt at what shoots her. */
  damage: number;
  bolt: number;
  /** Seconds Chilling Armor's bolt chills what it hits: 2 of hers, an item's D2's (gearArmorBoltChill, HOR-5884). */
  boltChill?: number;
}

interface Field {
  /** Frozen monsters: where they stand, their walk cycle's frame, and until when. */
  /**
   * Each frozen monster's hold. Brittle's is the guard it set (Enemy.damageTaken), so a curse that resets the guard
   * meanwhile is met again, and the thaw takes off only its own (holdFrozen).
   */
  frozen: Map<Enemy, { x: number; y: number; animTime: number; until: number; brittle?: number }>;
  hydras: Hydra[];
  /** Frost Novas still spreading, and who each has chilled. */
  /** `freeze`: Frost Nova's Deep Freeze (HOR-2581), a freeze of that long in place of the chill. */
  novas: { ring: Ring; chill: number; chilled: Set<Enemy>; freeze?: number }[];
  /**
   * The armor each wearer has on: hers, and an Iron Wolf's on himself (HOR-1684), each answering only the blows on its
   * wearer.
   */
  armors: Map<Player, Armor>;
  /** One roll for the several hurts one blow brings (its element, an enchantment), and whether it missed. */
  roll: { time: number; missed: boolean };
  /** When Shiver Armor can hurt each monster again, and when Chilling Armor can fire again. */
  shivered: WeakMap<Enemy, number>;
  nextBolt: number;
  /** When her armor's Reactive nova may go off again (HOR-2581). */
  nextReactive: number;
  /** Each wearer's armor's D2 overlay, on him while it lasts. */
  overlays: Map<Player, RidingOverlay>;
}

const fields = new WeakMap<World, Field>();
// The checksum's (HOR-7090): her skills' own state, which plays (a buff's length, its stacks, what it holds).
sumState('sorceress', (world) => fields.get(world));

/** The run's Sorceress state; the first cast that needs it creates it. */
function field(world: World): Field {
  let f = fields.get(world);
  if (!f) {
    f = {
      frozen: new Map(),
      hydras: [],
      novas: [],
      armors: new Map(),
      roll: { time: -1, missed: false },
      shivered: new WeakMap(),
      nextBolt: 0,
      nextReactive: 0,
      overlays: new Map(),
    };
    fields.set(world, f);
  }
  return f;
}

/**
 * Her three masteries are -% to Enemy Resistance of their element (the user, 22 Oct, HOR-2408), on MASTERY_SHARE of
 * Cold Mastery's D2 curve (skills.txt passive_cold_pierce, ln12 20 and 5): -9% at level 1 (D2 level 4), -29% at 5 (D2
 * level 20), -49% at 9 with gear's +4. It goes on Player.pierce, the stat gear's -% to Enemy Resistance is, and breaks an
 * immunity by a fifth of it, as every -% to an element does here (combat.ts heroLowered). D2's Cold Mastery is this at
 * D2's whole curve (HOR-1014); D2's Fire and Lightning Mastery are +% damage (passive_fire_mastery, passive_ltng_mastery),
 * which they were here (HOR-1178, HOR-1229) until the user made them the cold one's, so each takes its element through
 * an immunity. The share, measured on the ladder (Node, Terror 1, Nightmare, Hell): at D2's whole curve or half of it,
 * gear's +skills take her masteries past 100 and a monster of no resistance to D2's -100 floor, and the Meteor and
 * Lightning Sorceresses' kills went from about the median to 2.3-3.1× it, past the band. At a quarter they're 1.2-2.0× in
 * Terror 1 and Hell (Nightmare 2.5-2.7×, where the Bowazon is 3.7×), the Lightning Sorceress's boss damage 0.42-0.62×,
 * about where her +278% lightning damage left it before (0.47-0.52×), and the Blizzard's 0.84-0.94×.
 */
const MASTERY_SHARE = 0.25;
const masteryPierce = (l: number) => (l > 0 ? Math.round(MASTERY_SHARE * ln(20, 5, d2Level(l, 5))) : 0);
/**
 * Her masteries' +% damage to their element (HOR-7534), beside their -% to Enemy Resistance: D2's Fire and Lightning
 * Mastery (skills.txt passive_fire_mastery ln12 30 and 7, passive_ltng_mastery 50 and 12), and Cold Mastery on Fire's
 * curve (D2's lowers resistance alone). At her deep tiers her gear already takes every monster to the -100 floor (the
 * deep live Sorceresses' -275% to -470%), so a mastery's -% did nothing there but break immunities. The +% goes in the
 * element's own pool with gear's +% skill damage (combat.ts elementPool), so it grows with her +skills and multiplies
 * with her gear, at MASTERY_DAMAGE_SHARE of D2's curve. Measured on the deepest live Sorceress with every item at 20
 * tempers (live-heroes.ts, 4 seeds): kills a minute at Terror 400 and 600 ×1.40 and ×1.60 with none of it, ×1.58 and
 * ×1.76 at 1/40, ×1.63 and ×1.86 at 1/20; in the arena ladder's Terror 1 (mid gear), where her Meteor was already 1.90×
 * the median kills, 2.11× at 1/40 and 2.32× at 1/20. The owner chose 1/20 (10 Nov): +8% fire and cold, +14% lightning
 * at level 5.
 */
export const MASTERY_DAMAGE_SHARE = 0.05;
const MASTERY_CURVES = { fire: [30, 7], cold: [30, 7], lightning: [50, 12] } as const;
export const masteryDamage = (element: 'fire' | 'cold' | 'lightning', l: number) =>
  l > 0 ? Math.round(MASTERY_DAMAGE_SHARE * ln(MASTERY_CURVES[element][0], MASTERY_CURVES[element][1], d2Level(l, 5))) : 0;
/** A mastery of `element` going from level `from` to `to`: its -% to Enemy Resistance and +% damage of that element. */
function lowerBy(p: Player, element: 'fire' | 'cold' | 'lightning', to: number, from: number) {
  const pierce = (p.pierce ??= {});
  pierce[element] = (pierce[element] ?? 0) + masteryPierce(to) - masteryPierce(from);
  const more = (masteryDamage(element, to) - masteryDamage(element, from)) / 100;
  p.mastery[element] += more;
  (p.elementOwn ??= {})[element] = (p.elementOwn[element] ?? 0) + more;
}
/** What Cold and Lightning Mastery at level `l` multiply their tree by, % more, as Enchant does fire (HOR-9182). */
export const masteryMore = (l: number) => Math.round(ENCHANT * 100 * l);
/**
 * A mastery's line: its +% damage, Cold's and Lightning's % more to their tree (masteryMore), then its -% to Enemy
 * Resistance. Each whole, as the Korean reads them.
 */
const masteryLine = (element: 'fire' | 'cold' | 'lightning', l: number) => {
  const [d, p] = [masteryDamage(element, l), masteryPierce(l)];
  if (element === 'fire') return `+${d}% fire damage. Lowers enemy fire resistance ${p}%, a fifth of that if immune.`;
  const more = masteryMore(l);
  if (element === 'cold') return `+${d}% cold damage, then ${more}% more. Lowers enemy cold resistance ${p}%, a fifth of that if immune.`;
  return `+${d}% lightning damage, then ${more}% more. Lowers enemy lightning resistance ${p}%, a fifth of that if immune.`;
};

export const sorceress = defineClass({
  id: 'sorceress',
  name: 'Sorceress',
  token: 'SO',
  // She holds a short staff, the way every Sorceress starts the game; classes.json has her in STF and HTH.
  weaponClass: 'STF',
  modes: { idle: 'NU', run: 'RN', cast: 'SC', death: 'DT' },
  castTime: 0.4,
  // Frozen Orb's last burst: no skills.txt column links it, so it's named here to load with her.
  missiles: ['frozenorbexplode'],
  // D2's Hydra, which she summons: its three heads (monstats hydra1, hydra2, hydra3; HYDRA_HEADS).
  units: HYDRA_HEADS.map((head) => head.unit),
  soundRules: {
    // Travel sounds cut off where the missile would land or fade.
    'fireBolt.travel': { duration: 0.9 },
    'iceBolt.travel': { duration: 1 },
    'chargedBolt.travel': { duration: 0.9 },
    'chainLightning.travel': { duration: 0.6 },
    'frozenOrb.travel': { duration: 1.8 },
    'blaze.travel': { max: 2, duration: 2 },
    'fireWall.travel': { max: 2, duration: 4 },
    // Thunder Storm "casts" every strike; its D2 cast sound is the storm rolling in, so only now and then.
    'thunderStorm.cast': { max: 1, gap: 6 },
    // Inferno's D2 roar is a loop held while she channels; the jet lasts about half a second.
    'inferno.cast': { max: 1, duration: 0.6 },
    'inferno.travel': { max: 1, duration: 0.6 },
    'fireBall.travel': { duration: 0.9 },
    'iceBlast.travel': { duration: 1 },
    'glacialSpike.travel': { duration: 1 },
    'blizzard.travel': { max: 1, duration: 2.4 },
  },

  skills: {
    // A plain projectile: shoot() flies D2's 'firebolt' missile, which bursts into its ExplosionMissile on a hit and
    // plays fireBolt.hit. The cast and travel sounds play from updateSkills (skillCast) once cast() returns true.
    fireBolt: {
      name: 'Fire Bolt',
      castOverlay: 'fire_cast_1',
      element: 'fire',
      tree: 1,
      maxLevel: 8,
      synergies: [{ from: 'fireBall', perLevel: 16 }, { from: 'meteor', perLevel: 16 }],
      evolution: { passive: 'warmth', into: 'fireBall' },
      cooldown: fireBoltCooldown,
      describe: (l, c = l) => `Fires ${plural(fireBoltCount(c), 'bolt')} at the nearest monsters for ${fireBoltDamage(l)} damage.`,
      // An item's fires her count at the level it casts at (HOR-5884), what D2's columns add past it on its damage.
      gearDescribe: (d2, l) =>
        `Fires ${plural(fireBoltCount(gearCard(d2, l)), 'bolt')} at the nearest monsters for ${Math.round(fireBoltDamage(gearCard(d2, l)) * pastTwenty('fireBolt', d2))} damage.`,
      damage: (w, l) => ({ min: fireBoltHit(w, l), hits: fireBoltCount(l), per: 'a bolt' }),
      cast(world, l) {
        const { player } = world;
        const targets = volley(nearestEnemies(world, fireBoltCount(l), TARGET_RANGE), fireBoltCount(l));
        const damage = fireBoltHit(world, l);
        // Heavy (HOR-2581): one slow bolt at the first, all of them in it.
        if (option(world, 'fireBolt') === 'heavy' && targets.length) {
          const speed = FIRE_BOLT_SPEED * HEAVY_SPEED;
          shoot(world, 'fireBolt', player.x, player.y, angleTo(player, targets[0]), speed, { damage: damage * targets.length * HEAVY, life: FIRE_BOLT_LIFE / HEAVY_SPEED, radius: 9, missile: 'firebolt' });
          return true;
        }
        for (const t of targets) {
          shoot(world, 'fireBolt', player.x, player.y, angleTo(player, t), FIRE_BOLT_SPEED, { damage, life: FIRE_BOLT_LIFE, radius: 5, missile: 'firebolt' });
        }
        return targets.length > 0;
      },
    },
    iceBolt: {
      name: 'Ice Bolt',
      castOverlay: 'ice_cast_1',
      element: 'cold',
      tree: 3,
      maxLevel: 8,
      synergies: [
        { from: 'frostNova', perLevel: 15 },
        { from: 'iceBlast', perLevel: 15 },
        { from: 'glacialSpike', perLevel: 15 },
        { from: 'blizzard', perLevel: 15 },
        { from: 'frozenOrb', perLevel: 15 },
      ],
      evolution: { passive: 'coldMastery', into: 'frozenOrb' },
      cooldown: decay(1.2, 0.93),
      describe: (l, c = l) => `Fires ${plural(iceBoltCount(c), 'bolt')} of ice that ${agree(iceBoltCount(c), 'pierces', 'pierce')} ${iceBoltPierce(c)} and ${agree(iceBoltCount(c), 'chills', 'chill')}, for ${iceBoltDamage(l)} damage.`,
      damage: (w, l) => ({ min: iceBoltHit(w, l), hits: iceBoltCount(l), per: 'a bolt' }),
      cast(world, l) {
        const { player } = world;
        const targets = volley(nearestEnemies(world, iceBoltCount(l), TARGET_RANGE), iceBoltCount(l));
        const damage = iceBoltHit(world, l);
        const mod = option(world, 'iceBolt');
        const f = field(world);
        for (const t of targets) {
          const aim = angleTo(player, t);
          // Frost Lance (HOR-2581): no pierce, a freeze for the chill; Shatter: what it hits sheds shards. Each deals its
          // own hits (ownHits), as a plain bolt's: no crit, no Pierce chance.
          if (mod === 'frostLance') {
            const lance = ownHits(() => damage * FROST_LANCE, 0, 0, (w, _p, e) => freeze(w, f, e, FROST_LANCE_FREEZE));
            shoot(world, 'iceBolt', player.x, player.y, aim, 320, { damage: 0, life: 1.4, radius: 5, missile: 'icebolt', onFly: lance });
            continue;
          }
          if (mod === 'shatter') {
            // Each monster it hits sheds shards from its edge, on round it.
            const shatter = ownHits(() => damage, 1.2, iceBoltPierce(l), (w, _p, e) => {
              for (let i = 0; i < SHATTER_SHARDS; i++) {
                const a = (i / SHATTER_SHARDS) * Math.PI * 2 + aim;
                const out = e.radius + 6;
                shoot(w, 'iceShard', e.x + SimMath.cos(a) * out, e.y + SimMath.sin(a) * out, a, 260, { damage: damage * SHATTER_SHARE, life: 0.4, radius: 3, chill: 1.2, missile: 'frozenorbbolt' });
              }
            });
            shoot(world, 'iceBolt', player.x, player.y, aim, 320, { damage: 0, life: 1.4, radius: 5, missile: 'icebolt', onFly: shatter });
            continue;
          }
          // Return (HOR-2581): through everything, out and back, turning past its target however far it stands (HOR-3490).
          const turn = Math.max(RETURN_AT, (SimMath.hypot(t.x - player.x, t.y - player.y) + t.radius + RETURN_PAST) / 320);
          shoot(world, 'iceBolt', player.x, player.y, aim, 320, {
            damage,
            life: mod === 'return' ? Math.max(1.4, turn + 0.1) : 1.4,
            radius: 5,
            pierce: mod === 'return' ? 99 : iceBoltPierce(l),
            chill: 1.2,
            missile: 'icebolt',
            ...(mod === 'return' && { onFly: turnBack(turn) }),
          });
        }
        return targets.length > 0;
      },
    },
    // onFly steers a projectile every frame: Charged Bolt's sparks wander like D2's. Its numbers are D2's (HOR-224, above).
    chargedBolt: {
      name: 'Charged Bolt',
      castOverlay: 'light_cast_1',
      element: 'lightning',
      tree: 2,
      maxLevel: 8,
      synergies: [{ from: 'lightning', perLevel: 6 }],
      evolution: { passive: 'energyShield', into: 'chainLightning' },
      cooldown: chargedBoltCooldown,
      describe: (l, c = l) => `Fires ${plural(chargedBoltCount(c), 'spark')} of lightning for ${chargedBoltDamage(l)} damage each.`,
      damage: (w, l) => ({ min: chargedBoltHit(w, l), hits: chargedBoltCount(l), per: 'a spark' }),
      cast(world, l) {
        const { player } = world;
        const [target] = nearestEnemies(world, 1, TARGET_RANGE);
        if (!target) return false;
        const aim = angleTo(player, target);
        const damage = chargedBoltHit(world, l);
        const mod = option(world, 'chargedBolt');
        const count = chargedBoltCount(l);
        for (let i = 0; i < count; i++) {
          // Lance (HOR-2581): a tight line that doesn't wander; Orbit: round her a while.
          const angle = mod === 'lance' ? aim + (i - (count - 1) / 2) * 0.03 : mod === 'orbit' ? (i / count) * Math.PI * 2 : aim + (simRandom() - 0.5) * 2 * CHARGED_BOLT_FAN;
          shoot(world, 'chargedBolt', player.x, player.y, angle, CHARGED_BOLT_SPEED, {
            damage,
            life: mod === 'orbit' ? ORBIT_TIME + CHARGED_BOLT_LIFE : CHARGED_BOLT_LIFE,
            radius: 4,
            missile: 'chargedbolt',
            ...(mod === 'orbit' ? { onFly: orbit } : mod !== 'lance' && { onFly: jitter }),
          });
        }
        return true;
      },
    },
    nova: {
      name: 'Nova',
      castOverlay: 'light_cast_1',
      element: 'lightning',
      tree: 2,
      maxLevel: 8,
      evolution: { passive: 'lightningMastery', into: 'thunderStorm' },
      cooldown: decay(2.8, 0.93),
      describe: (l, c = l) => `A ring of lightning deals ${novaDamage(l)} damage to all within ${novaRadius(c)}.`,
      // A monster in the ring, and AROUND others it reaches with it, as a burst's are counted (HOR-387, HOR-1098).
      damage: (w, l) => ({ min: novaHit(w, l), per: 'a monster in the ring', around: AROUND * novaHit(w, l) }),
      cast(world, l) {
        const { player } = world;
        if (nearestEnemies(world, 1, novaRadius(l)).length === 0) return false;
        // A ring of D2 'nova' missiles; each monster it reaches gets the missile's hit overlay.
        spawnRing(world, player.x, player.y, novaRadius(l), novaHit(world, l), 0xb9a8ff, 'nova');
        // Echo (HOR-2581): a second ring from where she stands then, its hit taken now, with the cast's synergies.
        if (option(world, 'nova') === 'echo') {
          const echo = novaHit(world, l) * ECHO_SHARE;
          schedule(world, ECHO_DELAY, () => spawnRing(world, world.player.x, world.player.y, novaRadius(l), echo, 0xb9a8ff, 'nova'));
        }
        return true;
      },
    },
    blaze: {
      name: 'Blaze',
      castOverlay: 'fire_cast_2',
      element: 'fire',
      tree: 1,
      maxLevel: 8,
      synergies: [{ from: 'warmth', perLevel: 4 }, { from: 'fireWall', perLevel: 1 }],
      evolution: { passive: 'frw', into: 'fireWall' },
      cooldown: decay(4, 0.94),
      describe: (l, c = l) => `Fire trails you for ${blazeDuration(c)}s, dealing ${blazeDamage(l)} damage 4 times a second.`,
      // A monster standing in one of its fires, burning the 2 s each lasts.
      damage: (w, l) => ({ min: blazeHit(w, l), hits: ticks(2), per: 'a hit' }),
      cast(world, l) {
        const damage = blazeHit(world, l);
        // Mantle (HOR-2581): no trail; one ring of fire rides on her for the time.
        if (option(world, 'blaze') === 'mantle') {
          spawnZone(world, world.player.x, world.player.y, MANTLE_FIRE, damage, blazeDuration(l), BLAZE_FLAMES[0], { follow: world.player });
          return true;
        }
        // Drops land only where the Sorceress has moved, so standing still doesn't stack fire.
        let last = { x: Infinity, y: Infinity };
        for (let i = 0; i < blazeDuration(l) / 0.1; i++) {
          schedule(world, i * 0.1, () => {
            const { x, y } = world.player;
            if (SimMath.hypot(x - last.x, y - last.y) < 14) return;
            last = { x, y };
            spawnZone(world, x, y, 18, damage, 2, BLAZE_FLAMES[Math.floor(cosmeticRandom() * BLAZE_FLAMES.length)]);
          });
        }
        return true;
      },
    },
    // No projectile at all: damage straight away, and spawnMissile for the show. 'lightning' is an overlay that
    // rides along on each monster it hits ({ follow }); 'light_cast_1' is the skill's skills.txt castoverlay.
    staticField: {
      name: 'Static Field',
      element: 'lightning',
      tree: 2,
      maxLevel: 8,
      cooldown: decay(3, 0.93),
      describe: (l) => `Monsters within ${staticRadius(l)} lose ${Math.round(staticShare(l) * 100)}% of their life, and elites and bosses a third of that.`,
      // An item's is D2's at every level (HOR-5884): its share on every monster.
      gearDescribe: (d2) => `Monsters within ${Math.round(gearStaticRadius(d2))} lose ${GEAR_STATIC_SHARE * 100}% of their life, elites and bosses too.`,
      cast(world, l) {
        const { player } = world;
        const mod = option(world, 'staticField');
        // An item's proc or charge takes D2's share of every monster's life at any level, elites and bosses alike, with no
        // least, within D2's reach at its level (GEAR_STATIC_SHARE, gearStaticRadius, HOR-5884); D2's floor holds as for
        // hers. A "+N" line's is hers at that level, with no option.
        const item = castingFromCharge(world);
        // Wider (HOR-2581): further, two thirds of the share; Bane: elites lose twice their third, normal ones half.
        const radius = item ? gearStaticRadius(gearD2Level(world, l)) : staticRadius(l) * (mod === 'wider' ? STATIC_WIDER : 1);
        const victims = enemiesWithin(world, player.x, player.y, radius);
        if (victims.length === 0) return false;
        const minimum = item ? 0 : 5 * power(world, 'lightning');
        const floor = DIFFICULTY[world.difficulty].staticFieldMin;
        // A share of the monster's life, not damage, as Crushing Blow's is (strikes.ts). Its procs off gear (Stormlash, Schaefer's Hammer) cast this same skill. damageEnemy holds the floor after every
        // share (HOR-3360's review).
        const share = item ? GEAR_STATIC_SHARE : staticShare(l) * (mod === 'wider' ? 2 / 3 : 1);
        for (const e of victims) {
          const normal = e.rank === 'normal';
          const of = item ? 1 : mod === 'bane' ? (normal ? BANE_NORMAL : BANE_ELITE) : normal ? 1 : 1 / 3;
          const damage = staticFieldDamage(e, share * of, minimum, floor);
          if (damage <= 0) continue;
          // No shock of its own on each (HOR-7351): D2 1.14d's Static Field has no missile to leave one, and draws a
          // victim's lightning hit only as it flinches (combat.ts damageEnemy, cosmetics.ts hitOverlay). One on every
          // monster in reach at each cast, lit white, washed a fight white once an item's line cast it several times
          // a second (HOR-9296).
          damageEnemy(world, e, damage, 0, floor);
        }
        // Static Ground (HOR-2581): the field stays a while on her, and takes its share of each monster that walks in, once.
        // Left where she cast it, she walked out of it before most monsters walked in (HOR-3517).
        if (mod === 'staticGround') {
          const ground = spawnZone(world, player.x, player.y, radius, 0, STATIC_GROUND_TIME, 'shock field on ground', {
            fit: 1,
            flat: true,
            follow: player,
            touch: (w, e) => {
              const damage = staticFieldDamage(e, e.rank === 'normal' ? share : share / 3, minimum, floor);
              if (damage > 0) damageEnemy(w, e, damage, 0, floor);
            },
          });
          for (const e of victims) ground.touch?.touched.add(e);
        }
        // D2 gives Static Field no missile, only its cast overlay; the circle still shows its reach, one at a time
        // (HOR-7351: a gear line cast it several times a second, disc over disc, and the screen went white).
        spawnMissile(world, 'light_cast_1', player.x, player.y, { follow: player });
        flashOnce(world, 'staticField', 0.3, player.x, player.y, (g) =>
          g.circle(0, 0, radius).fill({ color: 0x9fd3ff, alpha: 0.12 }).stroke({ width: 2, color: 0x9fd3ff }),
        );
        return true;
      },
    },
    // A jet of D2's inferno flames: projectiles a few hundredths of a second apart, each burning all in its path.
    inferno: {
      name: 'Inferno',
      element: 'fire',
      tree: 1,
      maxLevel: 8,
      synergies: [{ from: 'warmth', perLevel: 13 }],
      cooldown: decay(1.5, 0.94),
      describe: (l, c = l) =>
        `A jet of ${INFERNO_JET} flames at the nearest monster within ${infernoReach(c)} burns all in its path for ${infernoDamage(l)} damage each.`,
      damage: (w, l) => ({ min: infernoHit(w, l), hits: INFERNO_JET, per: 'a flame' }),
      cast(world, l) {
        const reach = infernoReach(l);
        const [target] = nearestEnemies(world, 1, reach);
        if (!target) return false;
        const damage = infernoHit(world, l);
        const flames = INFERNO_FLAMES.filter((name) => world.art.missiles[name]);
        const mod = option(world, 'inferno');
        let aim = angleTo(world.player, target);
        for (let i = 0; i < INFERNO_JET; i++) {
          schedule(world, i * 0.07, () => {
            const { player } = world;
            // The jet follows its monster while it lives, then keeps the way it was going.
            if (!target.dead) aim = angleTo(player, target);
            // Fan (HOR-2581): the flames sweep a cone; Napalm: each leaves a burning patch where it ends.
            const spread = mod === 'fan' ? (i / (INFERNO_JET - 1) - 0.5) * INFERNO_FAN : (simRandom() - 0.5) * 0.15;
            shoot(world, 'fireBolt', player.x, player.y, aim + spread, 360, {
              damage,
              life: reach / 360,
              radius: 14,
              pierce: 99,
              missile: flames.length ? flames[i % flames.length] : undefined,
              sound: 'inferno',
              ...(mod === 'napalm' && { onExpire: (w: World, p: Projectile) => spawnZone(w, p.x, p.y, NAPALM_RADIUS, damage * NAPALM_SHARE, NAPALM_TIME, 'firesmall') }),
            });
          });
        }
        return true;
      },
    },
    // A turret: D2's hydra stands near the nearest pack and spits fire bolts until it sinks (see Hydra above).
    hydra: {
      name: 'Hydra',
      castOverlay: 'fire_cast_2',
      element: 'fire',
      tree: 1,
      maxLevel: 8,
      synergies: [{ from: 'fireBolt', perLevel: 3 }, { from: 'fireBall', perLevel: 3 }],
      cooldown: () => HYDRA_DELAY,
      describe: (l) => `Summons a hydra by the nearest pack for ${HYDRA_LIFE}s that spits ${hydraDamage(l)} damage fire bolts.`,
      // A spit every HYDRA_SPIT for as long as it stands, and no more than MAX_HYDRAS spitting at once.
      damage: (w, l) => ({ min: hydraHit(w, l), hits: Math.floor(HYDRA_LIFE / HYDRA_SPIT), per: 'a bolt', most: MAX_HYDRAS / HYDRA_SPIT }),
      cast(world, l) {
        const f = field(world);
        const spot = hydraSpot(world, f);
        if (!spot) return false;
        const mod = option(world, 'hydra');
        // Legion (HOR-2581): two a cast and more may stand, each weaker; Champion: fewer, much stronger, at the toughest.
        if (mod === 'legion') {
          raiseHydra(world, f, spot.x, spot.y, hydraHit(world, l) * LEGION_SHARE, HYDRA_LIFE, LEGION_HYDRAS);
          const other = hydraSpot(world, f);
          if (other) raiseHydra(world, f, other.x, other.y, hydraHit(world, l) * LEGION_SHARE, HYDRA_LIFE, LEGION_HYDRAS);
        } else if (mod === 'champion') raiseHydra(world, f, spot.x, spot.y, hydraHit(world, l) * CHAMPION_SHARE, HYDRA_LIFE, CHAMPION_HYDRAS, true);
        else raiseHydra(world, f, spot.x, spot.y, hydraHit(world, l), HYDRA_LIFE);
        return true;
      },
    },
    // D2's Lightning: a bolt straight through everything in line, drawn in its own art piece by piece.
    lightning: {
      name: 'Lightning',
      castOverlay: 'light_cast_1',
      element: 'lightning',
      tree: 2,
      maxLevel: 8,
      synergies: [{ from: 'chargedBolt', perLevel: 8 }, { from: 'chainLightning', perLevel: 8 }, { from: 'nova', perLevel: 8 }],
      // Its sources count as D2's points too (HOR-1228): with Chain Lightning, the lightning tree's damage, which has no
      // third skill of its own for the rule to sit on as Meteor and Blizzard top theirs.
      d2Synergies: true,
      // 1.2 s at level 1 (HOR-2962; was 1.5): on one monster a second of D2's Lightning deals 0.98 of a second of its
      // Meteor at 20 points, synergies and masteries in, where hers dealt 0.78 (HOR-1374's measure); this closes that.
      // Its mana would recharge it slower still (D2's 17.5 against Fire Bolt's 2.5): the Lightning Sorceress's cast
      // rate is the departure, her damage a hit stays D2's ratio to Fire Bolt.
      cooldown: decay(1.2, 0.93),
      describe: (l, c = l) => `Fires ${plural(lightningBolts(c), 'bolt')} of lightning through all in line for ${lightningHitAt(l)} damage.`,
      // An item's fires her count at the level it casts at, with her pace, as describe reads (HOR-5884).
      gearDescribe: (d2, l) =>
        `Fires ${plural(lightningBolts(gearCard(d2, l)), 'bolt')} of lightning through all in line for ${Math.round(lightningDamage(gearCard(d2, l)) * LIGHTNING_PACE * pastTwenty('lightning', d2))} damage.`,
      damage: (w, l) => ({ min: lightningHit(w, l), hits: lightningBolts(l), per: 'a bolt' }),
      cast(world, l) {
        const damage = lightningHit(world, l);
        const mod = option(world, 'lightning');
        // An item's fires her count at the level it casts at (HOR-5884, the owner), as her own.
        const bolts = lightningBolts(l);
        // Thunderbolt (HOR-2581): from the sky onto the toughest in reach, no line.
        if (mod === 'thunderbolt') {
          const target = toughestOf(nearestEnemies(world, Infinity, TARGET_RANGE));
          if (!target) return false;
          for (let i = 0; i < bolts; i++) {
            damageArea(world, target.x, target.y, THUNDERBOLT_RADIUS, damage * THUNDERBOLT);
            if (!spawnThunderbolt(world, target.x, target.y)) flash(world, 0.2, 0, 0, (g) => drawBolt(g, target.x, target.y - 420, target.x, target.y));
          }
          return true;
        }
        const targets = volley(nearestEnemies(world, bolts, TARGET_RANGE), bolts);
        for (const t of targets) {
          lightningBolt(world, t, damage);
          // Fork: at its target it forks in two.
          if (mod === 'fork') forkAt(world, t, damage * FORK_SHARE);
        }
        return targets.length > 0;
      },
    },
    // Waits for a crowd, then blinks her clear of it; its level shortens the wait between blinks.
    teleport: {
      name: 'Teleport',
      element: 'lightning',
      tree: 2,
      maxLevel: 8,
      cooldown: teleportCooldown,
      describe: (l) => `When monsters close in, you blink ahead where they are fewest. It recharges in ${teleportCooldown(l).toFixed(1)}s.`,
      lentDescribe: (l) => `With no monster beside you, you blink to the nearby pack. It recharges in ${teleportCooldown(l).toFixed(1)}s.`,
      cast(world, l) {
        const { player } = world;
        const close = enemiesWithin(world, player.x, player.y, TELEPORT_CLOSE);
        // Another class's hero casts it from gear, as D2's melee Enigma does: to reach monsters, never to flee the ones
        // she's fighting (HOR-4539).
        const lent = player.cls !== 'sorceress';
        if (lent ? close.length > 0 : close.length < TELEPORT_CROWD && !close.some((e) => e.rank !== 'normal')) return false;
        const to = lent ? packSpot(world) : clearSpot(world, TELEPORT_DISTANCE);
        if (!to) return false;
        const mod = option(world, 'teleport');
        // Frost Step (HOR-2581): the spot she leaves freezes all near it.
        if (mod === 'frostStep') {
          const f = field(world);
          dealAs(world, 'cold', () => {
            for (const e of enemiesWithin(world, player.x, player.y, FROST_STEP_RADIUS)) freeze(world, f, e, FROST_STEP_FREEZE);
          });
          spawnMissile(world, 'frostnova', player.x, player.y);
        }
        const from = { x: player.x, y: player.y };
        blink(world, to.x, to.y);
        // Ride the Bolt: what stood along her way takes a Lightning's hit at Teleport's level.
        if (mod === 'rideTheBolt') {
          if (!spawnLightning(world, from.x, from.y, to.x, to.y)) flash(world, 0.18, 0, 0, (g) => drawBolt(g, from.x, from.y, to.x, to.y));
          for (const e of alongLine(world, from, to, RIDE_WIDTH)) damageEnemy(world, e, lightningHit(world, l));
        }
        // Arrival Nova: a ring of lightning where she lands, a Nova's at Teleport's level.
        if (mod === 'arrivalNova') dealAs(world, 'lightning', () => spawnRing(world, to.x, to.y, ARRIVAL_RADIUS, novaHit(world, l), 0xb9a8ff, 'nova'));
        return true;
      },
    },
    // A ring of D2's frostnova missiles (spawnRing); the upkeep chills whatever the ring has reached.
    frostNova: {
      name: 'Frost Nova',
      castOverlay: 'ice_cast_2',
      element: 'cold',
      tree: 3,
      maxLevel: 8,
      synergies: [{ from: 'blizzard', perLevel: 10 }, { from: 'frozenOrb', perLevel: 10 }],
      // Its sources count as D2's points (HOR-2962), as Lightning's and Chain Lightning's do: both are evolutions, a
      // level each here, so they gave it +5% each where D2's 20 points of each give +200% (+100% at SYNERGY_SCALE). D2's
      // Frost Nova is a weak ring alone and grows with the cold nukes beside it; here it stayed weak (0.16 of the median
      // skill alone) beside the Blizzard and Frozen Orb most of her Hell clears hold.
      d2Synergies: true,
      cooldown: decay(3, 0.93),
      describe: (l, c = l) =>
        `A ring of ice within ${frostNovaRadius(c)} deals ${frostNovaDamage(l)} damage and chills all it reaches for ${frostNovaChill(c).toFixed(1)} seconds.`,
      // An item's chills D2's length at its level (HOR-5884).
      gearDescribe: (d2, l) => {
        const card = gearCard(d2, l);
        return `A ring of ice within ${Math.round(frostNovaRadius(card))} deals ${Math.round(frostNovaDamage(card) * pastTwenty('frostNova', d2))} damage and chills all it reaches for ${gearFrostNovaChill(d2).toFixed(1)} seconds.`;
      },
      // A monster in the ring, and AROUND others it reaches with it, as a burst's are counted (HOR-387, HOR-1098).
      damage: (w, l) => ({ min: frostNovaHit(w, l), per: 'a monster in the ring', around: AROUND * frostNovaHit(w, l) }),
      cast(world, l, raised = l) {
        const { player } = world;
        if (nearestEnemies(world, 1, frostNovaRadius(l)).length === 0) return false;
        const f = field(world);
        const mod = option(world, 'frostNova');
        // An item's chills D2's length at its level (HOR-5884).
        const chill = castingFromCharge(world) ? gearFrostNovaChill(itemD2(world, raised)) : frostNovaChill(l);
        const ringAt = (x: number, y: number, damage: number) => {
          spawnRing(world, x, y, frostNovaRadius(l), damage, 0x9fe0ff, 'frostnova');
          const ring = world.rings.at(-1);
          // Deep Freeze (HOR-2581): it freezes what it reaches, in place of the chill.
          if (ring) f.novas.push({ ring, chill, chilled: new Set(), ...(mod === 'deepFreeze' && { freeze: chill * DEEP_FREEZE }) });
        };
        ringAt(player.x, player.y, frostNovaHit(world, l));
        // Echo: a second ring from where she stands then, chilling again, its hit taken now, as Nova's.
        if (mod === 'echo') {
          const echo = frostNovaHit(world, l) * ECHO_SHARE;
          schedule(world, ECHO_DELAY, () => ringAt(world.player.x, world.player.y, echo));
        }
        return true;
      },
    },
    // fire() from strikes.ts is shoot() with an onHit: each monster the bolt hits is frozen.
    iceBlast: {
      name: 'Ice Blast',
      castOverlay: 'ice_cast_1',
      element: 'cold',
      tree: 3,
      maxLevel: 8,
      synergies: [{ from: 'iceBolt', perLevel: 8 }, { from: 'blizzard', perLevel: 8 }, { from: 'frozenOrb', perLevel: 8 }],
      evolution: { passive: 'fcr', into: 'glacialSpike' },
      cooldown: decay(1.6, 0.93),
      describe: (l, c = l) =>
        `${plural(iceBlastCount(c), 'bolt')} of ${iceBlastDamage(l)} damage ${iceBlastCount(c) === 1 ? 'freezes what it hits' : 'freeze what they hit'} for ${iceBlastFreeze(c).toFixed(1)}s.`,
      // An item's fires her count at the level it casts at, freezing D2's length at its level (HOR-5884).
      gearDescribe: (d2, l) => {
        const n = iceBlastCount(gearCard(d2, l));
        return `${plural(n, 'bolt')} of ${Math.round(iceBlastDamage(gearCard(d2, l)) * pastTwenty('iceBlast', d2))} damage ${n === 1 ? 'freezes what it hits' : 'freeze what they hit'} for ${gearIceBlastFreeze(d2).toFixed(1)}s.`;
      },
      // fire(): its bolts can crit, and gear's Pierce carries them on, which Ricochet gives up (HOR-9416, skillDamage.ts pieces).
      damage: (w, l) => ({ min: iceBlastHit(w, l), hits: iceBlastCount(l), per: 'a bolt', crits: true, pierces: true }),
      cast(world, l, raised = l) {
        const f = field(world);
        const { player } = world;
        // An item's fires her count; a proc's or a charge's freezes D2's length at its level (HOR-5884).
        const item = castingFromCharge(world);
        const count = iceBlastCount(l);
        const targets = volley(nearestEnemies(world, count, TARGET_RANGE), count);
        const damage = iceBlastHit(world, l);
        const hold = item ? gearIceBlastFreeze(itemD2(world, raised)) : iceBlastFreeze(l);
        // Glacier (HOR-2581): one slow bolt, all of them in it, freezing twice as long.
        if (option(world, 'iceBlast') === 'glacier' && targets.length) {
          fire(world, 'iceBolt', player.x, player.y, angleTo(player, targets[0]), 360 * HEAVY_SPEED, {
            damage: damage * targets.length * GLACIER,
            life: 1.4 / HEAVY_SPEED,
            radius: 9,
            missile: 'iceblast',
            sound: 'iceBlast',
            onHit: (w, _p, e) => freeze(w, f, e, hold * 2),
          });
          return true;
        }
        for (const t of targets) {
          fire(world, 'iceBolt', player.x, player.y, angleTo(player, t), 360, {
            damage,
            life: 1.4,
            radius: 6,
            missile: 'iceblast',
            sound: 'iceBlast',
            onHit: (w, _p, e) => freeze(w, f, e, hold),
          });
        }
        return targets.length > 0;
      },
    },
    // A buff: while it lasts, blows and missiles may miss her, and a blow from beside her that lands freezes its monster (armorHit).
    frozenArmor: {
      name: 'Frozen Armor',
      castOverlay: 'ice_cast_1',
      element: 'cold',
      tree: 3,
      maxLevel: 8,
      evolution: { passive: 'vitality', into: 'shiverArmor', keeps: true },
      cooldown: decay(13, 0.96),
      describe: (l) =>
        `For ${frozenArmorTime(l)}s, melee attackers freeze for ${frozenArmorFreeze(l).toFixed(1)}s, and ${Math.round(frozenArmorMiss(l) * 100)}% of blows and missiles miss you.`,
      cast(world, l) {
        putOnArmor(world, {
          kind: 'frozenArmor',
          until: world.time + frozenArmorTime(l),
          chill: 0,
          freeze: frozenArmorFreeze(l),
          miss: frozenArmorMiss(l),
          damage: 0,
          bolt: 0,
        });
        return true;
      },
    },

    // Evolutions: one level, replace their base skill when a chest evolves it.
    // A missile that bursts where it hits (bursting(), below): D2's Fire Ball and its fireballexplode.
    fireBall: {
      name: 'Fire Ball',
      castOverlay: 'fire_cast_2',
      element: 'fire',
      tree: 1,
      maxLevel: 1,
      synergies: [{ from: 'fireBolt', perLevel: 14 }, { from: 'meteor', perLevel: 14 }],
      evolved: true,
      evolution: { passive: 'enchant', into: 'meteor' },
      cooldown: () => FIRE_BALL_RECHARGE,
      describe: () => `Fires 3 fire balls at the nearest monsters that burst on impact for ${FIRE_BALL} damage.`,
      gearDescribe: (d2) => `Fires 3 fire balls at the nearest monsters that burst on impact for ${Math.round(FIRE_BALL * d2LevelScale('fireBall', d2))} damage.`,
      // Each ball's burst takes AROUND others besides what it strikes (HOR-387).
      damage: (w, l) => ({ min: fireBallHit(w, l), hits: 3, per: 'a fire ball', around: 3 * AROUND * fireBallHit(w, l) }),
      cast(world, l) {
        const { player } = world;
        const targets = volley(nearestEnemies(world, 3, TARGET_RANGE), 3);
        const damage = fireBallHit(world, l);
        const mod = option(world, 'fireBall');
        // Great Ball (HOR-2581): one slow ball with all three in it.
        if (mod === 'greatBall' && targets.length) {
          bursting(world, 'fireBolt', angleTo(player, targets[0]), 380 * HEAVY_SPEED, 'fireball', 'fireBall', (x, y) => {
            damageArea(world, x, y, GREAT_BALL_RADIUS, damage * targets.length * GREAT_BALL);
            play('fireBall.hit');
          });
          return true;
        }
        for (const t of targets) {
          bursting(world, 'fireBolt', angleTo(player, t), 380, 'fireball', 'fireBall', (x, y) => {
            // Cluster: a smaller burst, and bomblets thrown round it.
            damageArea(world, x, y, 50, mod === 'cluster' ? damage * CLUSTER_BURST : damage);
            play('fireBall.hit');
            if (mod === 'cluster') clusterBombs(world, x, y, damage * CLUSTER_SHARE);
          });
        }
        return targets.length > 0;
      },
    },
    // Meteor shows the pattern for anything that lands later: draw the warning now, schedule() the hit. schedule runs
    // on game time, so it pauses with the game. Its hit sound has no projectile to play it, so it plays here.
    meteor: {
      name: 'Meteor',
      castOverlay: 'fire_cast_2',
      element: 'fire',
      tree: 1,
      maxLevel: 1,
      // D2's 5% a point of Fire Bolt and Fire Ball, counted as D2's points (HOR-392): +98% with both maxed.
      synergies: [{ from: 'fireBolt', perLevel: 5 }, { from: 'fireBall', perLevel: 5 }],
      d2Synergies: true,
      evolved: true,
      cooldown: () => METEOR_RECHARGE,
      describe: () => `3 meteors crash onto monsters nearby for ${METEOR} damage each and leave the ground burning.`,
      gearDescribe: (d2) => `3 meteors crash onto monsters nearby for ${Math.round(METEOR * d2LevelScale('meteor', d2))} damage each and leave the ground burning.`,
      // The crash; the ground it leaves burning comes on top.
      // Each impact takes AROUND others besides what it strikes (HOR-387); the burning ground comes on top.
      damage: (w, l) => ({ min: METEOR * meteorPower(w, l), hits: 3, per: 'a meteor', around: 3 * AROUND * METEOR * meteorPower(w, l) }),
      cast(world, l, gear = l) {
        const p = meteorPower(world, l);
        const mod = option(world, 'meteor');
        // An item's burns D2's length at its level, and deals by D2's meteorfire (HOR-5261).
        const burn = castingFromCharge(world) ? gearMeteorFire(itemD2(world, gear)) : { time: METEOR_FIRE_TIME, share: 1 };
        // Shower (HOR-2581): more, smaller meteors on random monsters; Comet: all three on the toughest, one after
        // another.
        let falls: { x: number; y: number; delay: number; share: number; radius: number }[];
        if (mod === 'comet') {
          const target = toughestOf(nearestEnemies(world, Infinity, TARGET_RANGE));
          falls = target ? [0, 1, 2].map((i) => ({ x: target.x, y: target.y, delay: i * COMET_GAP, share: COMET_SHARE, radius: COMET_RADIUS })) : [];
        } else if (mod === 'shower') {
          // One on each of up to 12 monsters, as Meteor's three fall one a monster: all twelve round a lone boss read
          // 4.85 times on him in the ladder, a pack option the best at bosses.
          falls = randomEnemies(world, SHOWER_METEORS, TARGET_RANGE).map(({ x, y }) => ({ x, y, delay: 0, share: SHOWER_SHARE, radius: SHOWER_RADIUS }));
        } else {
          falls = meteorMarks(world, 3, METEOR_RADIUS).map(({ x, y }) => ({ x, y, delay: 0, share: 1, radius: METEOR_RADIUS }));
        }
        for (const { x, y, delay, share, radius } of falls) {
          schedule(world, delay, () => {
            if (!spawnMeteor(world, x, y, 0.6)) {
              flash(world, 0.6, x, y, (g) => g.circle(0, 0, radius).stroke({ width: 2, color: 0xff8a3a }), GROUND_Z + 3);
            }
          });
          schedule(world, delay + 0.6, () => {
            play('meteor.hit');
            damageArea(world, x, y, radius, METEOR * p * share);
            spawnZone(world, x, y, radius * 0.8, 10 * p * share * burn.share, burn.time, 'meteorfire');
            if (!spawnMissile(world, 'meteorexplode', x, y)) {
              flash(world, 0.3, x, y, (g) => g.circle(0, 0, radius).fill({ color: 0xffb04a, alpha: 0.6 }));
            }
          });
        }
        return falls.length > 0;
      },
    },
    // A projectile that does no damage itself (damage 0) and spawns others: onFly sprays shards, onExpire bursts.
    frozenOrb: {
      name: 'Frozen Orb',
      castOverlay: 'ice_cast_3',
      element: 'cold',
      tree: 3,
      maxLevel: 1,
      synergies: [{ from: 'iceBolt', perLevel: 2 }],
      evolved: true,
      // Its source counts as D2's points, as Blizzard's and Chain Lightning's do (HOR-392, HOR-4195): the cold tree's top.
      d2Synergies: true,
      // Its shards each stop at their first hit, as D2's frozenorbbolt does (CollideKill), and nearly all of them land
      // in a horde: what it clears is how often it's cast (FROZEN_ORB_DELAY, HOR-2962).
      cooldown: () => FROZEN_ORB_DELAY,
      describe: () => `Creates an orb that sprays chilling ice shards in every direction for ${FROZEN_ORB_SHARD} damage each.`,
      gearDescribe: (d2) => `Creates an orb that sprays chilling ice shards in every direction for ${Math.round(FROZEN_ORB_SHARD * d2LevelScale('frozenOrb', d2))} damage each.`,
      // The shards that reach one monster, not all 40 (HOR-1098); the rest fly off past it.
      damage: (w, l) => ({ min: frozenOrbShard(w, l), hits: FROZEN_ORB_REACH, per: 'a shard' }),
      cast(world, l, gear = l) {
        const { player } = world;
        // Aimed at the nearest monster, as the bolts are; with none in reach it waits (HOR-1225), where it threw orbs
        // along her facing at an emptied field forever.
        const [target] = nearestEnemies(world, 1, TARGET_RANGE);
        if (!target) return false;
        const mod = option(world, 'frozenOrb');
        const orb = shoot(world, 'frozenOrb', player.x, player.y, angleTo(player, target), 130, {
          damage: 0,
          life: 1.8,
          radius: 0,
          childDamage: frozenOrbShard(world, l),
          missile: 'frozenorb',
          // Return (HOR-2581): it comes back to her.
          onFly: mod === 'return' ? returnOrb : sprayShards,
          onExpire: burstOrb,
        });
        // An item's shards chill D2's length at its level (HOR-5884).
        if (castingFromCharge(world)) orbChills.set(orb, gearOrbChill(itemD2(world, gear)));
        return true;
      },
    },
    chainLightning: {
      name: 'Chain Lightning',
      castOverlay: 'light_cast_1',
      element: 'lightning',
      tree: 2,
      maxLevel: 1,
      synergies: [{ from: 'chargedBolt', perLevel: 4 }, { from: 'lightning', perLevel: 4 }, { from: 'nova', perLevel: 4 }],
      evolved: true,
      // Its sources count as D2's points, as Meteor's and Blizzard's do (HOR-392, HOR-1227): the top of the lightning tree.
      d2Synergies: true,
      cooldown: () => 0.9,
      describe: () => `2 bolts jump between up to ${chainJumps(0)} monsters for ${CHAIN_HIT} damage each, 1 more every 5 levels items add.`,
      // An item's 2 bolts each hit D2's count at its level, with her pace (HOR-5884).
      gearDescribe: (d2) => `2 bolts jump between up to ${gearChainJumps(d2)} monsters for ${Math.round(CHAIN_HIT * d2LevelScale('chainLightning', d2))} damage each.`,
      // The two bolts' first hits; each bolt's jumps on (chainJumps less its first) come on top, every one of them among
      // its first monster and AROUND others as it bounces back and forth between them (kit.ts chainNext).
      damage: (w, l) => ({ min: chainLightningHit(w, l), hits: 2, per: 'a bolt', around: 2 * (chainJumps(chainBonus(w.player)) - 1) * chainLightningHit(w, l) }),
      cast(world, l, gear = l) {
        const damage = chainLightningHit(world, l);
        const mod = option(world, 'chainLightning');
        // An item's bolt hits as many as D2's at its level (HOR-5261); hers, one more each 5 levels gear adds (HOR-9192).
        const jumps = castingFromCharge(world) ? gearChainJumps(itemD2(world, gear)) : chainJumps(gear - l);
        // Tether (HOR-2581): one bolt holds the toughest in reach, struck again and again, each arcing to a neighbour.
        if (mod === 'tether') return tether(world, damage);
        // Storm Chain: more jumps further, never the same monster twice.
        const storm = mod === 'stormChain';
        const starts = volley(nearestEnemies(world, 2, TARGET_RANGE), 2);
        for (const start of starts) {
          const hit = new Set<Enemy>();
          let from = { x: world.player.x, y: world.player.y };
          let target: Enemy | undefined = start;
          for (let jump = 0; target && jump < (storm ? STORM_JUMPS : jumps); jump++) {
            const t: Enemy = target;
            const { x: fx, y: fy } = from;
            hit.add(t);
            if (spawnLightning(world, fx, fy, t.x, t.y, jump * 0.03)) spawnMissile(world, 'lightning', t.x, t.y, { follow: t });
            else flash(world, 0.18, 0, 0, (g) => drawBolt(g, fx, fy, t.x, t.y));
            damageEnemy(world, t, damage);
            from = { x: t.x, y: t.y };
            target = storm ? nearestEnemies(world, 1, STORM_REACH, from, hit)[0] : chainNext(world, from, 170, hit, t);
          }
        }
        return starts.length > 0;
      },
    },
    thunderStorm: {
      name: 'Thunder Storm',
      castOverlay: 'light_cast_2',
      element: 'lightning',
      tree: 2,
      maxLevel: 1,
      evolved: true,
      cooldown: () => 0.35,
      describe: () => `Lightning strikes ${THUNDER_STRIKES} monsters at a time around you for ${THUNDER_STORM} damage.`,
      // A strike on one monster, and the others a cast strikes at once (HOR-1094, HOR-1098).
      damage: (w, l) => ({ min: thunderStormHit(w, l), per: 'a strike', around: (THUNDER_STRIKES - 1) * thunderStormHit(w, l) }),
      cast(world, l) {
        // Wrath (HOR-2581): its first strike always on the toughest in reach, in a tighter burst.
        const wrath = option(world, 'thunderStorm') === 'wrath';
        const toughest = wrath ? toughestOf(nearestEnemies(world, Infinity, TARGET_RANGE)) : null;
        const targets = volley(randomEnemies(world, THUNDER_STRIKES, TARGET_RANGE), THUNDER_STRIKES);
        if (toughest && targets.length) targets[0] = toughest;
        if (!targets.length) return false;
        const damage = thunderStormHit(world, l);
        for (const { x, y } of targets) {
          damageArea(world, x, y, wrath ? 25 : 40, damage);
          if (!spawnThunderbolt(world, x, y)) {
            flash(world, 0.2, 0, 0, (g) => {
              drawBolt(g, x + (cosmeticRandom() - 0.5) * 60, y - 420, x, y);
              g.circle(x, y, 40).stroke({ width: 2, color: 0xcfe8ff });
            });
          }
        }
        return true;
      },
    },
    fireWall: {
      name: 'Fire Wall',
      castOverlay: 'fire_cast_2',
      element: 'fire',
      tree: 1,
      maxLevel: 1,
      synergies: [{ from: 'warmth', perLevel: 4 }, { from: 'inferno', perLevel: 1 }],
      evolved: true,
      cooldown: () => 2.6,
      describe: () => 'Creates a wall of flame across the monsters nearby that burns them for 4 seconds.',
      // A monster in the wall, burning the 4 s it lasts.
      damage: (w, l) => ({ min: fireWallHit(w, l), hits: ticks(4), per: 'a hit' }),
      cast(world, l) {
        // Pyre (HOR-2581): a short wall right on the toughest monster near her.
        const pyre = option(world, 'fireWall') === 'pyre';
        const mark = pyre ? toughestOf(nearestEnemies(world, 8, TARGET_RANGE)) : null;
        const spot = pyre ? (mark && { x: mark.x, y: mark.y, aim: angleTo(world.player, mark) }) : fireWallSpot(world);
        if (!spot) return false;
        const { x: cx, y: cy, aim } = spot;
        const damage = fireWallHit(world, l);
        const half = pyre ? PYRE_HALF : FIRE_WALL_HALF;
        // Crossfire (HOR-2581): a second wall across the first, each weaker.
        const cross = option(world, 'fireWall') === 'crossfire';
        for (const turn of cross ? [0, Math.PI / 2] : [0]) {
          const a = aim + turn;
          for (let i = -half; i <= half; i++) {
            spawnZone(world, cx - SimMath.sin(a) * i * FIRE_WALL_STEP, cy + SimMath.cos(a) * i * FIRE_WALL_STEP, FIRE_WALL_FLAME, cross ? damage * CROSSFIRE_SHARE : damage, 4, 'firewall');
          }
        }
        return true;
      },
    },
    // D2's Glacial Spike: Ice Blast's bolt bursting where it hits, freezing everything around.
    glacialSpike: {
      name: 'Glacial Spike',
      castOverlay: 'ice_cast_2',
      element: 'cold',
      tree: 3,
      maxLevel: 1,
      synergies: [{ from: 'iceBolt', perLevel: 5 }, { from: 'iceBlast', perLevel: 5 }, { from: 'frozenOrb', perLevel: 5 }],
      evolved: true,
      evolution: { passive: 'replenish', into: 'blizzard' },
      cooldown: () => 1.1,
      describe: () => `Fires 2 ice spikes that burst for ${GLACIAL_SPIKE} damage and freeze all in the burst for ${GLACIAL_FREEZE} seconds.`,
      gearDescribe: (d2) =>
        `Fires 2 ice spikes that burst for ${Math.round(GLACIAL_SPIKE * d2LevelScale('glacialSpike', d2))} damage and freeze all in the burst for ${gearSpikeFreeze(d2).toFixed(1)} seconds.`,
      // Each spike's burst takes AROUND others besides what it strikes (HOR-387).
      damage: (w, l) => ({ min: glacialSpikeHit(w, l), hits: 2, per: 'a spike', around: 2 * AROUND * glacialSpikeHit(w, l) }),
      cast(world, l, gear = l) {
        const f = field(world);
        const { player } = world;
        // An item's proc or charge freezes D2's length at its level (HOR-5261) and chills what it can't freeze for D2's
        // freeze (gearSpikeChill, HOR-5884).
        const item = castingFromCharge(world);
        const targets = volley(nearestEnemies(world, 2, TARGET_RANGE), 2);
        const damage = glacialSpikeHit(world, l);
        const hold = item ? gearSpikeFreeze(itemD2(world, gear)) : GLACIAL_FREEZE;
        const chill = item ? gearSpikeChill(itemD2(world, gear)) : 2;
        // Icicle (HOR-2581): its area's option narrows the burst (skillMods.ts area).
        const reach = GLACIAL_BURST * areaRadius(actingMod(world));
        for (const t of targets) {
          const avalanche = option(world, 'glacialSpike') === 'avalanche';
          bursting(world, 'iceBolt', angleTo(player, t), 360, 'glacialspike', 'glacialSpike', (x, y) => {
            for (const e of enemiesWithin(world, x, y, reach)) {
              damageEnemy(world, e, avalanche ? damage * AVALANCHE_BURST : damage, chill);
              freeze(world, f, e, hold);
            }
            play('glacialSpike.hit');
            // Avalanche (HOR-2581): the burst throws ice shards on round it.
            if (avalanche) {
              for (let i = 0; i < AVALANCHE_SHARDS; i++) {
                const a = (i / AVALANCHE_SHARDS) * Math.PI * 2 + simRandom();
                shoot(world, 'iceShard', x + SimMath.cos(a) * reach, y + SimMath.sin(a) * reach, a, 260, { damage: damage * AVALANCHE_SHARE, life: 0.6, radius: 4, chill: 1.5, missile: 'frozenorbbolt' });
              }
            }
          });
        }
        return targets.length > 0;
      },
    },
    // D2's Blizzard: shards fall over the nearest pack one after another, where it stood as she cast.
    blizzard: {
      name: 'Blizzard',
      castOverlay: 'ice_cast_3',
      element: 'cold',
      tree: 3,
      maxLevel: 1,
      // D2's 5% a point of Ice Bolt, Ice Blast and Glacial Spike, counted as D2's points (HOR-392): +146% with all maxed.
      synergies: [{ from: 'iceBolt', perLevel: 5 }, { from: 'iceBlast', perLevel: 5 }, { from: 'glacialSpike', perLevel: 5 }],
      d2Synergies: true,
      evolved: true,
      cooldown: () => BLIZZARD_DELAY,
      describe: () => `24 ice shards rain on the nearest pack over 2.4 seconds, each dealing ${BLIZZARD_SHARD} damage and chilling.`,
      gearDescribe: (d2) => `24 ice shards rain on the nearest pack over 2.4 seconds, each dealing ${Math.round(BLIZZARD_SHARD * d2LevelScale('blizzard', d2))} damage and chilling.`,
      damage: (w, l) => ({ min: blizzardShard(w, l), hits: 24, per: 'a shard' }),
      cast(world, l, raised = l) {
        const centre = packCentre(world, TARGET_RANGE);
        if (!centre) return false;
        const mod = option(world, 'blizzard');
        // Mantle's storm falls round her alone (HOR-3495): it waits for a monster inside it.
        if (mod === 'mantle' && enemiesWithin(world, world.player.x, world.player.y, MANTLE_RADIUS).length === 0) return false;
        const damage = blizzardShard(world, l);
        // An item's shards chill D2's length (HOR-5884).
        const chill = castingFromCharge(world) ? GEAR_BLIZZARD_CHILL : 2.5;
        // Hailstorm (HOR-2581): it follows the toughest of the pack, tighter; Mantle: it stays on her as she moves.
        const followed = mod === 'hailstorm' ? toughestOf(nearestEnemies(world, 8, TARGET_RANGE)) : null;
        const radius = mod === 'hailstorm' ? HAILSTORM_RADIUS : mod === 'mantle' ? MANTLE_RADIUS : 110;
        // Vortex (HOR-2581; the class balance of 26 Nov): the storm's middle draws the monsters around it in, as a Grim
        // Ward's Lure (lure.ts) at Blizzard's level, gear's +skills in, one storm's at a time. Its shards drew what each hit 14 toward it, a pack's edge at most.
        if (mod === 'vortex') lureAt(world, { x: centre.x, y: centre.y }, lureReach(raised), lureTime(raised), undefined, 'blizzard');
        for (let i = 0; i < 24; i++) {
          schedule(world, i * 0.1, () => {
            if (mod === 'mantle') ({ x: centre.x, y: centre.y } = world.player);
            else if (followed && !followed.dead) ({ x: centre.x, y: centre.y } = followed);
            const r = Math.sqrt(simRandom()) * radius;
            const a = simRandom() * Math.PI * 2;
            const x = centre.x + SimMath.cos(a) * r;
            const y = centre.y + SimMath.sin(a) * r * 0.75;
            if (!spawnMissile(world, BLIZZARD_SHARDS[i % BLIZZARD_SHARDS.length], x, y)) {
              flash(world, 0.3, x, y, (g) =>
                g.moveTo(-10, -60).lineTo(0, 0).stroke({ width: 3, color: 0xcfeaff }).circle(0, 0, 30).stroke({ width: 2, color: 0x9fd8ff }),
              );
            }
            // It hits as it shatters on the ground.
            schedule(world, 0.2, () => {
              damageArea(world, x, y, 32, damage, chill);
              play('missile.blizzard1.hit');
            });
          });
        }
        return true;
      },
    },
    // Frozen Armor's evolutions: the same buff, with cold damage back (Shiver), and bolts at what shoots her (Chilling).
    shiverArmor: {
      name: 'Shiver Armor',
      castOverlay: 'ice_cast_2',
      element: 'cold',
      tree: 3,
      maxLevel: 1,
      synergies: [{ from: 'frozenArmor', perLevel: 9 }, { from: 'chillingArmor', perLevel: 9 }],
      evolved: true,
      evolution: { passive: 'coldMastery', into: 'chillingArmor' },
      cooldown: () => 12,
      describe: (l) =>
        `For 15 seconds, melee attackers take 55 cold damage and a 2.5 second chill, and ${Math.round(evolvedArmorMiss('shiverArmor', l) * 100)}% of blows and missiles miss you.`,
      damage: (w, l) => ({ min: 55 * armorPower(w, l), per: 'a melee attacker', struck: true }),
      // Its miss chance grows with gear's +skills (`gear`), as its hover says; its damage by softScale (HOR-3915).
      cast(world, l, gear = l) {
        const damage = 55 * armorPower(world, l);
        // An item's proc or charge misses by D2's Defense at its level, not her +skills (HOR-5261).
        const miss = castingFromCharge(world) ? gearArmorMiss('shiverArmor', itemD2(world, gear)) : evolvedArmorMiss('shiverArmor', gear);
        putOnArmor(world, { kind: 'shiverArmor', until: world.time + EVOLVED_ARMOR_TIME, chill: 2.5, freeze: 0, miss, damage, bolt: 0 });
        return true;
      },
    },
    chillingArmor: {
      name: 'Chilling Armor',
      castOverlay: 'ice_cast_3',
      element: 'cold',
      tree: 3,
      maxLevel: 1,
      synergies: [{ from: 'frozenArmor', perLevel: 7 }, { from: 'shiverArmor', perLevel: 7 }],
      evolved: true,
      cooldown: () => 12,
      describe: (l) =>
        `For 15s, melee attackers take 70 cold damage and a 3s chill, ranged ones a 60 ice bolt. ${Math.round(evolvedArmorMiss('chillingArmor', l) * 100)}% miss.`,
      gearDescribe: (d2) =>
        `For ${Math.round(gearChillingArmorTime(d2))}s, a monster that shoots you takes a ${Math.round(60 * d2LevelScale('chillingArmor', d2))} ice bolt that chills it for ${+gearArmorBoltChill(d2).toFixed(1)}s, and ${Math.round(gearArmorMiss('chillingArmor', d2) * 100)}% of blows and missiles miss you.`,
      damage: (w, l) => ({ min: 60 * armorPower(w, l), max: 70 * armorPower(w, l), per: 'an attacker', struck: true }),
      lineDescribe: (l) =>
        `For ${EVOLVED_ARMOR_TIME}s, a monster that shoots you takes a 60 ice bolt, and ${Math.round(evolvedArmorMiss('chillingArmor', l) * 100)}% of blows and missiles miss you.`,
      cast(world, l, gear = l) {
        const p = armorPower(world, l);
        // An item's is D2's Chilling Armor (HOR-5261): its bolt at what shoots her, and its Defense at the item's level as
        // its miss chance, none of the blow back and chill on what strikes her that ours keeps from Shiver Armor. It lasts
        // D2's length at the item's level, and its bolt chills D2's (HOR-5884): a charge's recast on its 12 s recharge
        // finds it still on, and puts it on afresh. A "+N" line's misses, lasts and chills as hers at that level, still
        // without Shiver Armor's answer to blows.
        if (castingFromGear(world)) {
          if (!castingFromCharge(world)) {
            putOnArmor(world, { kind: 'chillingArmor', until: world.time + EVOLVED_ARMOR_TIME, chill: 0, freeze: 0, miss: evolvedArmorMiss('chillingArmor', gear), damage: 0, bolt: 60 * p });
            return true;
          }
          const d2 = itemD2(world, gear);
          const miss = gearArmorMiss('chillingArmor', d2);
          putOnArmor(world, { kind: 'chillingArmor', until: world.time + gearChillingArmorTime(d2), chill: 0, freeze: 0, miss, damage: 0, bolt: 60 * p, boltChill: gearArmorBoltChill(d2) });
          return true;
        }
        const miss = evolvedArmorMiss('chillingArmor', gear);
        putOnArmor(world, { kind: 'chillingArmor', until: world.time + EVOLVED_ARMOR_TIME, chill: 3, freeze: 0, miss, damage: 70 * p, bolt: 60 * p });
        return true;
      },
    },
  },

  // Her own passives; Vitality, Faster Cast Rate, Faster Run/Walk, Replenish Life and Telekinesis are shared.
  passives: {
    energyShield: {
      name: 'Energy Shield',
      tree: 2,
      maxLevel: 5,
      describe: `Your mana takes ${Math.round(energyShieldShare(1) * 100)}% of every hit instead of your life, at most ${SHIELD_HIT_MOST} mana a hit.`,
      at: (l) => `Your mana takes ${Math.round(energyShieldShare(l) * 100)}% of every hit instead of your life, at most ${SHIELD_HIT_MOST} mana a hit.`,
      apply: (p, to) => {
        her(p).energyShield = to;
        setAbsorb(p, 'energyShield', to > 0 ? shieldHit : undefined);
      },
    },
    fireMastery: {
      name: 'Fire Mastery',
      tree: 1,
      element: 'fire',
      maxLevel: 5,
      describe: masteryLine('fire', 1),
      at: (l) => masteryLine('fire', l),
      apply: (p, to, from) => lowerBy(p, 'fire', to, from),
    },
    coldMastery: {
      name: 'Cold Mastery',
      tree: 3,
      maxLevel: 5,
      describe: masteryLine('cold', 1),
      at: (l) => masteryLine('cold', l),
      apply: (p, to, from) => {
        lowerBy(p, 'cold', to, from);
        her(p).coldMastery = to;
      },
    },
    lightningMastery: {
      name: 'Lightning Mastery',
      tree: 2,
      maxLevel: 5,
      describe: masteryLine('lightning', 1),
      at: (l) => masteryLine('lightning', l),
      apply: (p, to, from) => {
        lowerBy(p, 'lightning', to, from);
        her(p).lightningMastery = to;
      },
    },
    // D2's Warmth is mana regeneration: here, what keeps her casting is her skills' recharge.
    warmth: {
      name: 'Warmth',
      tree: 1,
      element: 'fire',
      maxLevel: 5,
      describe: `Skills recharge ${Math.round((1 - 1 / warmth(1)) * 100)}% faster`,
      at: (l) => `Skills recharge ${Math.round((1 - 1 / warmth(l)) * 100)}% faster`,
      apply: (p, to, from) => {
        p.castSpeed *= warmth(from) / warmth(to);
      },
    },
    enchant: {
      name: 'Enchant',
      tree: 1,
      element: 'fire',
      maxLevel: 5,
      describe: `Fire skills deal ${Math.round(ENCHANT * 100)}% more, the Hydra's bolts ${Math.round(ENCHANT * 200)}% more.`,
      at: (l) => `Fire skills deal ${Math.round(ENCHANT * 100 * l)}% more, the Hydra's bolts ${Math.round(ENCHANT * 200 * l)}% more.`,
      apply: (p, to) => {
        her(p).enchant = to;
      },
      // Her own level alone while an item's proc or charge of it runs (Player.gearPassiveD2 names those, HOR-5884): an
      // item's Enchant is D2's, fire on her attacks (gearSkills.ts attackPassives), none of her fire skills' +%. Her
      // class's "+N to Enchant" she hasn't learned (HOR-4537) is her passive at those levels still.
      refresh: (p, to, own) => {
        her(p).enchant = p.gearPassiveD2?.enchant ? own : to;
      },
    },
  },

  // Hydras, frozen monsters, Frost Novas and her armor run here, after everything that can kill.
  update(world, dt) {
    const f = fields.get(world);
    if (f) upkeep(world, f, dt);
    refillShield(world, dt);
    wearShield(world, dt);
  },
});

/** Runs every frame after everything that can kill (ClassDef.update). */
function upkeep(world: World, f: Field, dt: number) {
  holdFrozen(world, f);
  chillNovas(world, f);
  world.source = 'hydra';
  // A Hydra's bolts are its own, not hers (World.ally, HOR-1196): D2's Hydra is a unit of its own, so what it kills
  // doesn't fire her gear's kill events.
  const was = world.ally;
  world.ally = true;
  updateHydras(world, f, dt);
  world.ally = was;
  world.source = 'sorceress upkeep';
  wearArmor(world, f, dt);
}

/** Charged Bolt: every 0.08s each spark veers a little. */
function jitter(_world: World, p: Projectile) {
  if (p.timer > 0) return;
  p.timer = 0.08;
  rotateVelocity(p, (simRandom() - 0.5) * 2 * CHARGED_BOLT_VEER);
}

/**
 * Charged Bolt's Orbit (HOR-2581): for ORBIT_TIME a spark circles her at ORBIT_RADIUS, steered onto the circle each
 * frame; then it flies off the way it was going, wandering as any spark does. It may hit a monster again each lap.
 */
function orbit(world: World, p: Projectile, dt: number) {
  if (p.age >= ORBIT_TIME) return jitter(world, p);
  const { player } = world;
  const speed = CHARGED_BOLT_SPEED;
  const a = SimMath.atan2(p.y - player.y, p.x - player.x) + (speed / ORBIT_RADIUS) * dt;
  const r = Math.min(ORBIT_RADIUS, SimMath.hypot(p.x - player.x, p.y - player.y) + speed * dt);
  const step = Math.max(dt, 1e-3);
  p.vx = (player.x + SimMath.cos(a) * r - p.x) / step;
  p.vy = (player.y + SimMath.sin(a) * r - p.y) / step;
  if (p.timer <= 0) {
    p.timer = 0.5;
    p.hits.clear();
  }
}

/** Frozen Orb: a shard every 0.06s, sweeping round as the orb flies. */
function sprayShards(world: World, orb: Projectile) {
  if (orb.timer > 0) return;
  orb.timer = 0.06;
  shard(world, orb, orb.life * 11);
}

/** Frozen Orb's Return (HOR-2581): with ORB_RETURN_AT of its life left it heads back to her, spraying all the way. */
function returnOrb(world: World, orb: Projectile) {
  if (orb.life <= ORB_RETURN_AT) {
    const { player } = world;
    const speed = SimMath.hypot(orb.vx, orb.vy) || 130;
    const a = SimMath.atan2(player.y - orb.y, player.x - orb.x);
    orb.vx = SimMath.cos(a) * speed;
    orb.vy = SimMath.sin(a) * speed;
  }
  sprayShards(world, orb);
}

/**
 * Fire Ball's Cluster (HOR-2581): bomblets thrown from a burst at the monsters round it, past its own reach, each
 * bursting a moment later: the pack beside pays, not the one it struck.
 */
function clusterBombs(world: World, x: number, y: number, damage: number) {
  const round = enemiesWithin(world, x, y, CLUSTER_SCATTER).filter((e) => SimMath.hypot(e.x - x, e.y - y) > 50 + e.radius);
  for (const e of round.slice(0, CLUSTER_BOMBS)) {
    const { x: bx, y: by } = e;
    schedule(world, 0.25, () => {
      damageArea(world, bx, by, CLUSTER_RADIUS, damage);
      if (!spawnMissile(world, 'fireballexplode', bx, by)) flash(world, 0.25, bx, by, (g) => g.circle(0, 0, CLUSTER_RADIUS).fill({ color: 0xffa040, alpha: 0.45 }));
    });
  }
}

/** Frozen Orb: a last ring of shards and D2's burst as it runs out. */
function burstOrb(world: World, orb: Projectile) {
  for (let i = 0; i < 10; i++) shard(world, orb, (i / 10) * Math.PI * 2);
  spawnMissile(world, 'frozenorbexplode', orb.x, orb.y);
}

/**
 * Its shards are D2's frozenorbbolt missiles, at missiles.txt's Vel 18 for its Range 25 frames on Fire Bolt's scale (Vel
 * 20, Range 50: FIRE_BOLT_SPEED, FIRE_BOLT_LIFE), about 265 px (HOR-5258). They flew 260 for 0.55 s, 143 px, the orb
 * sweeping about a third of D2's.
 */
export const FROZEN_ORB_BOLT_SPEED = (FIRE_BOLT_SPEED * 18) / 20;
export const FROZEN_ORB_BOLT_LIFE = (FIRE_BOLT_LIFE * 25) / 50;
function shard(world: World, orb: Projectile, angle: number) {
  const chill = orbChills.get(orb) ?? 1.5;
  shoot(world, 'iceShard', orb.x, orb.y, angle, FROZEN_ORB_BOLT_SPEED, { damage: orb.childDamage, life: FROZEN_ORB_BOLT_LIFE, radius: 3, chill, missile: 'frozenorbbolt' });
}

// ——— Targets ———

/** The middle of the nearest pack within `range` of `from`, or null. */
function packCentre(world: World, range: number, from: { x: number; y: number } = world.player) {
  const near = nearestEnemies(world, 8, range, from);
  if (!near.length) return null;
  return { x: near.reduce((s, e) => s + e.x, 0) / near.length, y: near.reduce((s, e) => s + e.y, 0) / near.length };
}

// ——— Missiles ———

/**
 * What a bursting missile with no ExplosionMissile shows where it hits: missiles.txt's CltHitSubMissile1, D2's own
 * burst (HOR-7351: Glacial Spike's freezingarrowexp1, where a pale disc stood in for it at every hit).
 */
const BURST_HITS: Readonly<Record<string, string>> = { glacialspike: 'freezingarrowexp1' };

/**
 * A missile that bursts on the first monster it touches, D2's ExplosionMissile and all (Fire Ball, Glacial Spike).
 * It deals no damage itself (damage 0, like Frozen Orb): `burst` does, where it hit. Running out, it just fades.
 */
function bursting(world: World, kind: string, angle: number, speed: number, missile: string, sound: string, burst: (x: number, y: number) => void) {
  const { player } = world;
  shoot(world, kind, player.x, player.y, angle, speed, {
    damage: 0,
    life: 1.4,
    radius: 6,
    missile,
    sound,
    onFly: (w, p) => {
      if (enemiesWithin(w, p.x, p.y, p.radius).length === 0) return;
      const hit = BURST_HITS[missile];
      const shown = (p.anim?.explosion && spawnMissile(w, p.anim.explosion, p.x, p.y)) || (hit && spawnMissile(w, hit, p.x, p.y));
      if (!shown) {
        const color = kind === 'iceBolt' ? 0x9fd8ff : 0xffa040;
        flash(w, 0.3, p.x, p.y, (g) => g.circle(0, 0, 50).fill({ color, alpha: 0.45 }));
      }
      burst(p.x, p.y);
      // updateProjectiles takes it away this frame; it hit something, so no onExpire.
      p.onExpire = null;
      p.life = 0;
    },
  });
}

/**
 * A shoot()n bolt's own hits, as its onFly (its damage 0, so shoot's hit test leaves it alone), for an option that
 * needs to know what it hit (HOR-2581): each monster it touches takes `damage(e)` and `chill` as shoot()'s hit deals
 * them, with no crit and no Pierce chance (strikes.ts fire's), then `onHit`; it passes through `pierce` of them.
 */
function ownHits(damage: (w: World, e: Enemy) => number, chill: number, pierce: number, onHit?: (w: World, p: Projectile, e: Enemy) => void): NonNullable<Projectile['onFly']> {
  let left = pierce;
  return (w, p) => {
    if (p.life <= 0) return;
    for (const e of enemiesWithin(w, p.x, p.y, p.radius)) {
      if (p.hits.has(e)) continue;
      p.hits.add(e);
      damageEnemy(w, e, damage(w, e), chill);
      if (p.anim?.explosion) spawnMissile(w, p.anim.explosion, p.x, p.y);
      if (p.anim?.overlay) spawnMissile(w, p.anim.overlay, e.x, e.y, { follow: e });
      play(`${p.sound}.hit`);
      onHit?.(w, p, e);
      if (left-- > 0) continue;
      // updateProjectiles takes it away this frame; it hit something, so no onExpire.
      p.onExpire = null;
      p.life = 0;
      return;
    }
  };
}

/**
 * Lightning: from her through `target` and on, hitting every monster in line. D2's lightningbolt missile has no cel
 * file (the game draws it from code), so it's drawn from Chain Lightning's pieces, the same LightningStrike art.
 */
function lightningBolt(world: World, target: Enemy, damage: number) {
  const { player } = world;
  const from = { x: player.x, y: player.y };
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const d = SimMath.hypot(dx, dy) || 1;
  const length = Math.max(d + 40, LIGHTNING_LENGTH);
  const to = { x: from.x + (dx / d) * length, y: from.y + (dy / d) * length };
  if (!spawnLightning(world, from.x, from.y, to.x, to.y)) {
    flash(world, 0.18, 0, 0, (g) => drawBolt(g, from.x, from.y, to.x, to.y));
  }
  const hit = alongLine(world, from, to, LIGHTNING_WIDTH);
  for (const e of hit) {
    damageEnemy(world, e, damage);
    spawnMissile(world, 'lightning', e.x, e.y, { follow: e });
  }
}

/** Lightning's Fork (HOR-2581): two branches from `target` on, either side of the bolt's way, hitting all in each. */
function forkAt(world: World, target: Enemy, damage: number) {
  const { player } = world;
  const way = SimMath.atan2(target.y - player.y, target.x - player.x);
  for (const side of [-1, 1]) {
    const a = way + side * FORK_ANGLE;
    const to = { x: target.x + SimMath.cos(a) * FORK_REACH, y: target.y + SimMath.sin(a) * FORK_REACH };
    if (!spawnLightning(world, target.x, target.y, to.x, to.y)) flash(world, 0.18, 0, 0, (g) => drawBolt(g, target.x, target.y, to.x, to.y));
    for (const e of alongLine(world, target, to, LIGHTNING_WIDTH)) {
      if (e === target) continue;
      damageEnemy(world, e, damage);
      spawnMissile(world, 'lightning', e.x, e.y, { follow: e });
    }
  }
}

/**
 * Chain Lightning's Tether (HOR-2581): TETHER_STRIKES on the toughest monster in reach, each sending a short chain on
 * from it (TETHER_JUMPS, never back to it): the held monster takes every strike, those round it a chain's. When it
 * dies the strikes left go on to the toughest still in reach (HOR-3489).
 */
function tether(world: World, damage: number) {
  const toughest = () => toughestOf(nearestEnemies(world, Infinity, TARGET_RANGE));
  let held = toughest();
  if (!held) return false;
  for (let i = 0; i < TETHER_STRIKES; i++) {
    schedule(world, i * TETHER_GAP, () => {
      if (!held || held.dead) held = toughest();
      if (!held) return;
      const first = held;
      const { player } = world;
      if (!spawnLightning(world, player.x, player.y, first.x, first.y)) flash(world, 0.12, 0, 0, (g) => drawBolt(g, player.x, player.y, first.x, first.y));
      damageEnemy(world, first, damage);
      const hit = new Set<Enemy>([first]);
      let from: Enemy = first;
      for (let jump = 0; jump < TETHER_JUMPS; jump++) {
        const [next] = nearestEnemies(world, 1, 170, from, hit);
        if (!next) break;
        spawnLightning(world, from.x, from.y, next.x, next.y);
        damageEnemy(world, next, damage);
        hit.add(next);
        from = next;
      }
    });
  }
  return true;
}

// ——— Teleport ———

/**
 * Where she'd be clearest of monsters `distance` away, round her in every direction. Running, a spot counts as more
 * crowded the further it turns from her way, so she blinks on ahead rather than back toward what she's leaving
 * (HOR-136), unless monsters block the way on.
 */
function clearSpot(world: World, distance: number) {
  const { player } = world;
  const dir = heading(player);
  let best = { x: player.x, y: player.y };
  let bestCrowd = Infinity;
  const turn = simRandom() * Math.PI * 2;
  for (let i = 0; i < 16; i++) {
    const a = turn + (i / 16) * Math.PI * 2;
    const x = player.x + SimMath.cos(a) * distance;
    const y = player.y + SimMath.sin(a) * distance;
    // Monsters near the spot count the more the closer they stand.
    const crowd =
      enemiesWithin(world, x, y, 200).reduce((s, e) => s + 1 - SimMath.hypot(e.x - x, e.y - y) / 220, 0) +
      (dir ? 2 * (1 - (SimMath.cos(a) * dir.x + SimMath.sin(a) * dir.y)) : 0);
    if (crowd < bestCrowd) {
      bestCrowd = crowd;
      best = { x, y };
    }
  }
  return best;
}

/**
 * Where another class's hero blinks to (HOR-4539): on her side of the thickest pack in reach, just beside it, as Dragon
 * Flight lands (HOR-3411). Running, only a pack ahead of her, short of a click's spot or a chest or an item in her way
 * (HOR-372); none there, she stays. Any monster counts, whatever it's immune to: Teleport deals nothing.
 */
function packSpot(world: World) {
  const { player } = world;
  const dir = heading(player);
  const target = dealAs(world, null, () =>
    thickest(
      world,
      dir
        ? inPath(world, dir, reachAhead(world, dir, TELEPORT_REACH), TELEPORT_LANE).slice(0, PACK_CANDIDATES)
        : nearestEnemies(world, PACK_CANDIDATES, TELEPORT_REACH),
    ),
  );
  if (!target) return null;
  const d = SimMath.hypot(target.x - player.x, target.y - player.y) || 1;
  const stop = target.radius + player.radius + 4;
  return { x: target.x - ((target.x - player.x) / d) * stop, y: target.y - ((target.y - player.y) / d) * stop };
}

/** Moves her to (x, y) in D2's teleport flash, at both ends. */
function blink(world: World, x: number, y: number) {
  const { player } = world;
  for (const at of [player, { x, y }]) {
    if (!spawnMissile(world, 'teleport', at.x, at.y)) {
      flash(world, 0.35, at.x, at.y, (g) => g.circle(0, -20, 26).fill({ color: 0x8fb8ff, alpha: 0.5 }).stroke({ width: 2, color: 0xe0ecff }));
    }
  }
  relocate(player, x, y);
}

// ——— Freezing ———

/** Freezes a monster for `seconds` (less for bosses): it stands still and can't attack, then thaws into a chill. */
function freeze(world: World, f: Field, e: Enemy, seconds: number, brittle = false) {
  // What shrugs off cold isn't frozen, as in D2.
  if (e.dead || isImmune(world, e, 'cold')) return;
  // Half and a quarter as long on Nightmare and Hell, its thaw too (HOR-448, difficulty.ts freezeDivisor), and its cold
  // resistance's share of it (combat.ts coldLengthOn, HOR-1059).
  const share = coldLengthOn(world, e);
  const time = freezeLength(world.difficulty, seconds * FREEZE[e.rank]) * share;
  if (time <= 0) return;
  // An act boss's isn't renewed, and waits for it to stand free a while (HOR-1482); its chill still comes.
  const until = freezeUntil(world, e, world.time + time);
  e.chilledFor = Math.max(e.chilledFor, time + chillLength(world.difficulty, 1) * share);
  if (until === null) return;
  let held = f.frozen.get(e);
  if (held) held.until = Math.max(held.until, until);
  else f.frozen.set(e, (held = { x: e.x, y: e.y, animTime: e.animTime, until }));
  // Frozen Armor's Brittle (HOR-2581): it takes more while it stays frozen.
  if (brittle && held.brittle === undefined) held.brittle = e.damageTaken = (e.damageTaken ?? 1) * BRITTLE;
}

/**
 * Frozen monsters stay where they froze, on the frame they froze on, and don't attack; a swing already under way
 * finishes. Runs after updateEnemies has moved them, so it undoes the move.
 */
function holdFrozen(world: World, f: Field) {
  for (const [e, held] of f.frozen) {
    if (e.dead || world.time >= held.until) {
      // Brittle's thaw: its own share off, unless a curse has set the guard since (afflictions.ts), without it.
      if (held.brittle !== undefined && e.damageTaken === held.brittle) e.damageTaken = held.brittle / BRITTLE;
      f.frozen.delete(e);
      continue;
    }
    // A curse laid or lifted while it's frozen sets its guard afresh, without Brittle's: Brittle's goes back on.
    if (held.brittle !== undefined && e.damageTaken !== held.brittle) held.brittle = e.damageTaken = (e.damageTaken ?? 1) * BRITTLE;
    e.x = held.x;
    e.y = held.y;
    e.animTime = held.animTime;
    e.attackCooldown = Math.max(e.attackCooldown, 0.25);
    e.skillCooldown = Math.max(e.skillCooldown, 0.25);
    e.sprite.position.set(e.x, e.y);
    if (e.hitFlash <= 0) e.sprite.tint = FROZEN_TINT;
  }
}

/** Frost Nova: what each spreading ring has reached is chilled (immunes aside), once, for the difficulty's share (HOR-448). */
function chillNovas(world: World, f: Field) {
  for (const nova of f.novas) {
    for (const e of nova.ring.hits) {
      if (nova.chilled.has(e)) continue;
      nova.chilled.add(e);
      if (nova.freeze) freeze(world, f, e, nova.freeze);
      else if (!e.dead && !isImmune(world, e, 'cold')) e.chilledFor = Math.max(e.chilledFor, chillLength(world.difficulty, nova.chill) * coldLengthOn(world, e));
    }
  }
  // A ring's last reach is in its hits by the frame it's done, so a done ring is let go after this pass.
  if (f.novas.some((n) => n.ring.dead)) f.novas = f.novas.filter((n) => !n.ring.dead);
}

// ——— The Hydra ———

/** Where a hydra goes: most of the way to the nearest pack's middle, apart from the hydras standing. */
function hydraSpot(world: World, f: Field) {
  const centre = packCentre(world, HYDRA_THROW);
  if (!centre) return null;
  const { player } = world;
  let x = player.x + (centre.x - player.x) * 0.7 + (simRandom() - 0.5) * 40;
  let y = player.y + (centre.y - player.y) * 0.7 + (simRandom() - 0.5) * 40;
  for (const h of f.hydras) {
    if (h.dying || SimMath.hypot(h.x - x, h.y - y) >= 50) continue;
    const a = simRandom() * Math.PI * 2;
    x += SimMath.cos(a) * 60;
    y += SimMath.sin(a) * 60;
  }
  return { x, y };
}

/** The Hydra casts standing (not sinking): for the tests. */
export function standingHydras(world: World) {
  return fields.get(world)?.hydras.filter((h) => !h.dying).length ?? 0;
}

/**
 * Every cast up, sinking ones too, how long it's been up, and its heads: where each stands, what it's drawn with and in
 * what mode. For the tests.
 */
export function hydraHeads(world: World) {
  return (fields.get(world)?.hydras ?? []).map((h) => ({
    x: h.x,
    y: h.y,
    age: h.age,
    dying: h.dying,
    heads: h.heads.map(({ x, y, sprite, shape, anims, mode }) => ({ x, y, view: sprite ?? shape, anims, mode })),
  }));
}

/**
 * A cast rises round (x, y) for `time` seconds, its three heads where D2 raises them (HYDRA_HEADS), each in its own art;
 * the oldest cast sinks if MAX_HYDRAS stand already.
 *
 * Each head rises in its S2 (HOR-1299): skills.txt Hydra's summode is S2, the mode D2 raises its summon in, and the
 * heads' S2 sheets are their rise out of the ground, 12 frames at 25 a second. It stands (NU) once that has played. Its
 * cast's first spit waits for the rise, as D2's AI does for its mode to end. Without S2 a head fades in over HYDRA_FADE
 * as before. The spits and the sinking come as much later as the rise outlasts that fade (0.48 s to 0.3 s), so a cast
 * spits as many times as before (tests/hydraHeads.test.ts).
 */
function raiseHydra(world: World, f: Field, x: number, y: number, damage: number, time: number, most = MAX_HYDRAS, toughest = false) {
  const standing = f.hydras.filter((h) => !h.dying);
  while (standing.length >= most) sink(standing.shift()!);
  const { player } = world;
  const heads = HYDRA_HEADS.map(({ unit, at: [fx, fy] }): HydraHead => {
    // An extraction from before HOR-1284 has only the first head's art: the other two wear it.
    const anims = summonLook(world, unit) ?? summonLook(world, 'hydra');
    const pose = anims?.S2 ?? anims?.NU ?? null;
    const hx = x + (fx - fy) * SUBTILE_AXIS;
    const hy = y + ((fx + fy) * SUBTILE_AXIS) / 2;
    let sprite: Sprite | null = null;
    let shape: Graphics | null = null;
    if (pose) {
      sprite = new Sprite(pose.frames[0][0]);
      sprite.anchor.set(pose.anchorX, pose.anchorY);
      sprite.position.set(hx, hy);
      world.layer.addChild(sprite);
    } else {
      shape = hydraShape();
      shape.position.set(hx, hy);
      world.layer.addChild(shape);
    }
    const mode = anims?.S2 ? 'S2' : 'NU';
    return { x: hx, y: hy, sprite, shape, anims, mode, modeTime: 0, direction: d2Direction(hx - player.x, hy - player.y, pose?.directions ?? 8) };
  });
  // Up once its last head is: its rise, or the fade without one.
  const up = Math.max(...heads.map((head) => (head.mode === 'S2' ? seconds(head.anims?.S2) : HYDRA_FADE)));
  const late = up - HYDRA_FADE;
  f.hydras.push({ x, y, heads, age: 0, until: world.time + time + late, next: up, turn: 0, damage, ...(toughest && { toughest }), dying: false, dead: false });
}

/** Without D2's art: a fiery head on its neck over a burning mound, each of a cast's three. */
function hydraShape() {
  const g = new Graphics();
  g.ellipse(0, 0, 11, 5).fill({ color: 0x7a2a10, alpha: 0.9 });
  g.moveTo(0, -3).lineTo(2, -HYDRA_MOUTH).stroke({ width: 5, color: 0xa8401a });
  g.circle(2, -HYDRA_MOUTH, 6).fill(0xff8a2a);
  return g;
}

const viewOf = (head: HydraHead) => head.sprite ?? head.shape;

/** It sinks: each head's D2 death (DT) plays and the cast is gone. */
function sink(h: Hydra) {
  if (h.dying) return;
  h.dying = true;
  for (const head of h.heads) setHydraMode(head, 'DT');
}

function setHydraMode(head: HydraHead, mode: HydraMode) {
  head.mode = mode;
  head.modeTime = 0;
}

/** A head's spit: its attack, A1 (monstats Sk1mode). Its S2 is its rise, not a spit (HOR-1299). */
function spitAnim(head: HydraHead) {
  return head.anims?.A1;
}

/** What a head plays now: its rise (S2), its spit (A1) or its stand (NU). */
function modeAnim(head: HydraHead) {
  if (head.mode === 'S2') return head.anims?.S2;
  return head.mode === 'A1' ? spitAnim(head) : head.anims?.NU;
}

function seconds(anim: Anim | undefined) {
  return anim ? anim.framesPerDirection / (anim.fps ?? D2_FPS) : 0;
}

function updateHydras(world: World, f: Field, dt: number) {
  const { player } = world;
  for (const h of f.hydras) {
    h.age += dt;
    for (const head of h.heads) head.modeTime += dt;
    // Gone with the layer they stood in: the cast goes with them.
    if (h.heads.some((head) => viewOf(head)?.destroyed !== false)) {
      for (const head of h.heads) if (viewOf(head)?.destroyed === false) viewOf(head)!.destroy();
      h.dead = true;
      continue;
    }
    if (h.dying) {
      // Each head's death plays out, and the cast goes with the longest.
      const left = Math.max(...h.heads.map((head) => Math.max(seconds(head.anims?.DT), 0.4) - head.modeTime));
      if (left <= 0) {
        h.dead = true;
        for (const head of h.heads) viewOf(head)!.destroy();
        continue;
      }
      for (const head of h.heads) {
        drawHydra(head, head.anims?.DT, false);
        viewOf(head)!.alpha = Math.min(1, left / 0.3) * summonOpacity();
      }
      continue;
    }
    if (world.time >= h.until || SimMath.hypot(player.x - h.x, player.y - h.y) > HYDRA_LEASH) {
      sink(h);
      continue;
    }
    for (const head of h.heads) {
      // Risen, it stands; and it stands again once it has spat.
      if (head.mode === 'S2' && head.modeTime >= seconds(head.anims?.S2)) setHydraMode(head, 'NU');
      if (head.mode === 'A1' && head.modeTime >= Math.max(0.3, seconds(spitAnim(head)))) setHydraMode(head, 'NU');
    }
    h.next -= dt;
    if (h.next <= 0) spitInTurn(world, h);
    for (const head of h.heads) {
      drawHydra(head, modeAnim(head), head.mode === 'NU');
      // Without its rise (S2), it fades in out of the ground; VIDEO OPTIONS' SUMMONS fades it as her other summons (HOR-8666).
      viewOf(head)!.alpha = (head.anims?.S2 ? 1 : Math.min(1, h.age / HYDRA_FADE)) * summonOpacity();
    }
  }
  if (f.hydras.some((h) => h.dead)) f.hydras = f.hydras.filter((h) => !h.dead);
}

/**
 * The cast's spit: its heads take turns, the next with a monster in reach spitting at its nearest, so a cast spits every
 * HYDRA_SPIT as one hydra did, each head every three of them.
 */
function spitInTurn(world: World, h: Hydra) {
  for (let i = 0; i < h.heads.length; i++) {
    const at = (h.turn + i) % h.heads.length;
    const head = h.heads[at];
    const target = h.toughest ? toughestOf(nearestEnemies(world, Infinity, HYDRA_RANGE, head)) : nearestEnemies(world, 1, HYDRA_RANGE, head)[0];
    if (!target) continue;
    h.turn += i + 1;
    h.next = HYDRA_SPIT;
    // Tri Hydra (HOR-2581): its heads spit fire, cold and lightning, each its own.
    const tri = option(world, 'hydra') === 'triHydra' ? TRI_HYDRA[at % TRI_HYDRA.length] : null;
    spit(world, head, h.damage * (tri?.share ?? 1), target, tri);
    return;
  }
}

/** A head spits a D2 hydra bolt from its mouth at the monster, turning to it. */
function spit(world: World, head: HydraHead, damage: number, target: Enemy, tri: (typeof TRI_HYDRA)[number] | null = null) {
  const x = head.x;
  const y = head.y - HYDRA_MOUTH;
  const anim = spitAnim(head) ?? head.anims?.NU;
  if (anim) head.direction = d2Direction(target.x - head.x, target.y - head.y, anim.directions);
  setHydraMode(head, 'A1');
  // Its bolts are fire: what's immune to fire shrugs them off (combat.ts), so they're shot as a fire skill's, and as
  // Hydra's, whose modifier they carry (HOR-2581: Frost Hydra's cold).
  const before = world.element;
  const source = world.source;
  world.element = tri?.element ?? 'fire';
  world.source = 'hydra';
  shoot(world, 'fireBolt', x, y, angleTo({ x, y }, target), 380, {
    damage,
    life: HYDRA_RANGE / 380 + 0.2,
    radius: 5,
    missile: tri?.missile ?? 'hydra',
    sound: 'fireBolt',
    ...(tri?.element === 'cold' && { chill: 1 }),
  });
  world.element = before;
  world.source = source;
  // D2's hydra bolt sounds as a fire bolt (monster_firebolt_1 out, sorceress_firebolt_impact_1 on the hit).
  play('fireBolt.travel');
}

function drawHydra(head: HydraHead, anim: Anim | undefined, loop: boolean) {
  const { sprite } = head;
  if (!sprite || !anim) {
    if (head.shape) head.shape.zIndex = head.y;
    return;
  }
  const direction = anim.directions === 1 ? 0 : head.direction % anim.directions;
  sprite.texture = animFrame(anim, direction, head.modeTime, anim.fps ?? D2_FPS, loop);
  sprite.anchor.set(anim.anchorX, anim.anchorY);
  sprite.zIndex = head.y;
}

// ——— The armors ———

/**
 * Casts an armor on whoever casts it, world.player: her, or an Iron Wolf on himself (HOR-1684), replacing the one he
 * wears, and hooks it in front of the hits he takes.
 */
function putOnArmor(world: World, armor: Armor) {
  const f = field(world);
  f.armors.set(world.player, armor);
  guard(world.player);
  // Reactive (HOR-2581): a blow landing sets off a frost nova round her, now and then (Player.onStruck).
  (world.player.onStruck ??= {}).sorceressArmor = reactive;
}

/** Her armor's miss chance now: Reactive's half, Last Stand's three times at low life and none above it (HOR-2581). */
function missOf(world: World, armor: Armor) {
  const mod = option(world, armor.kind);
  const { player } = world;
  if (mod === 'reactive') return armor.miss / 2;
  if (mod === 'lastStand') return player.life < player.maxLife * LAST_STAND_LIFE ? Math.min(EVOLVED_ARMOR_MISS_MOST, armor.miss * LAST_STAND) : 0;
  return armor.miss;
}

/** Duel (HOR-2581): her armor's blow back, more on an elite or a boss, less on the rest. */
const duel = (world: World, kind: ArmorKind, e: Enemy | undefined) => (option(world, kind) === 'duel' && e ? (e.rank === 'normal' ? DUEL_REST : DUEL_ELITE) : 1);

/**
 * Reactive (HOR-2581, Player.onStruck): a blow landing on her while her armor is on, a monster's swing or missile,
 * sets off a frost nova round her, once a blow and no more often than REACTIVE_REST: Frozen Armor's freezes what it
 * reaches, Shiver Armor's deals its blow back to each. An aura's tick or a death blast is no blow, and sets off none.
 */
function reactive(world: World, _taken: number, _element: unknown, _by: unknown, blow: Blow | null) {
  if (!blow?.first) return;
  const f = fields.get(world);
  const armor = f?.armors.get(world.player);
  if (!f || !armor || armor.until <= world.time || option(world, armor.kind) !== 'reactive' || world.time < f.nextReactive) return;
  f.nextReactive = world.time + REACTIVE_REST[armor.kind];
  const { player } = world;
  if (!spawnMissile(world, 'frostnova', player.x, player.y)) flash(world, 0.3, player.x, player.y, (g) => g.circle(0, 0, REACTIVE_RADIUS).stroke({ width: 2, color: 0x9fe0ff }));
  const before = world.source;
  world.source = armor.kind;
  dealAs(world, 'cold', () => {
    for (const e of enemiesWithin(world, player.x, player.y, REACTIVE_RADIUS)) {
      if (armor.damage > 0) damageEnemy(world, e, armor.damage * REACTIVE_SHARE, armor.chill);
      else freeze(world, f, e, REACTIVE_FREEZE);
    }
  });
  world.source = before;
}

/** Whether `wearer` has an armor of hers on now (an Iron Wolf recasts his as it runs out, HOR-1684). */
/** When `wearer`'s armor (Frozen, Shiver or Chilling) runs out, -Infinity for none (HOR-6746: AUTO SWAP). Read, never made. */
export const armorEnds = (world: World, wearer: Player): number => fields.get(world)?.armors.get(wearer)?.until ?? -Infinity;
/** `wearer`'s armor on now (HOR-8235, the HUD's buff row): which one and until when; null for none. Read, never made. */
export function armorOn(world: World, wearer: Player): { kind: ArmorKind; until: number } | null {
  const armor = fields.get(world)?.armors.get(wearer);
  return armor && armor.until > world.time ? { kind: armor.kind, until: armor.until } : null;
}

export function wearsArmor(world: World, wearer: Player) {
  const armor = fields.get(world)?.armors.get(wearer);
  return !!armor && armor.until > world.time;
}

const guarded = new WeakSet<Player>();

/** Player.avoidHit: whatever ran before it (a run's first armor finds none) and then her armor. */
function guard(player: Player) {
  if (guarded.has(player)) return;
  guarded.add(player);
  const before = player.avoidHit;
  // The striker passes through (`melee`): gear's Spirit of Barbs before it answers a melee blow by it alone (HOR-6514).
  player.avoidHit = (world, damage, melee) => !!before?.(world, damage, melee) || armorHit(world);
}

/**
 * Her armor as a hit lands: a monster's missile over her may miss, and is answered with Chilling Armor's bolt; a blow
 * from a monster beside her may miss, and otherwise Frozen Armor freezes it, as D2's does (HOR-2281), and Shiver and
 * Chilling Armor hurt and chill it. Hurts with no monster behind them (a Fire Enchanted death blast) go through
 * untouched.
 */
function armorHit(world: World) {
  const f = fields.get(world);
  const armor = f?.armors.get(world.player);
  if (!f || !armor || armor.until <= world.time) return false;
  const { player } = world;
  // monsterMissiles.ts hurts her before it bursts the missile, so the one hitting her is still over her.
  const shot = world.hostiles.find((m) => !m.dead && SimMath.hypot(m.x - player.x, m.y - player.y) <= m.radius + player.radius);
  if (shot) {
    if (armor.bolt > 0) retaliate(world, f, armor, shot);
    // D2's armors raise her Defense, which an arrow rolls against as a blow does (HOR-430): it may miss too.
    if (f.roll.time !== world.time) f.roll = { time: world.time, missed: simRandom() < missOf(world, armor) };
    return f.roll.missed;
  }
  const strikers = attackers(world);
  if (!strikers.length) return false;
  // One blow can hurt her several times at once (its element, an enchantment): one roll for them all.
  if (f.roll.time !== world.time) f.roll = { time: world.time, missed: simRandom() < missOf(world, armor) };
  if (f.roll.missed) return true;
  const before = world.element;
  const source = world.source;
  world.element = 'cold';
  world.source = armor.kind;
  const mod = option(world, armor.kind);
  for (const e of strikers) {
    // Shiver Armor's Reactive answers with its nova in place of each blow back (reactive).
    if (armor.damage > 0 && mod !== 'reactive' && (f.shivered.get(e) ?? 0) <= world.time) {
      f.shivered.set(e, world.time + SHIVER_REST);
      damageEnemy(world, e, armor.damage * duel(world, armor.kind, e), armor.chill);
    } else if (armor.freeze > 0) {
      // Brittle: frozen half as long, but taking more while it lasts.
      if (mod === 'brittle') freeze(world, f, e, armor.freeze / 2, true);
      else freeze(world, f, e, armor.freeze);
    } else if (!isImmune(world, e, 'cold')) {
      e.chilledFor = Math.max(e.chilledFor, chillLength(world.difficulty, armor.chill) * coldLengthOn(world, e));
    }
  }
  world.element = before;
  world.source = source;
  return false;
}

/** The monsters whose blow is landing: those beside her mid-swing, else (fallback art swings unseen) the nearest. */
function attackers(world: World) {
  const { player } = world;
  const d2 = (e: Enemy) => (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
  const beside = enemiesWithin(world, player.x, player.y, player.radius + MELEE_REACH).sort((a, b) => d2(a) - d2(b));
  const swinging = beside.filter((e) => e.mode === 'attack' && e.attack && !e.attack.missile);
  return (swinging.length ? swinging : beside).slice(0, 3);
}

/** Chilling Armor: an ice bolt back at whoever shot her, the nearest monster the way the missile came from. */
function retaliate(world: World, f: Field, armor: Armor, shot: HostileMissile) {
  if (world.time < f.nextBolt) return;
  f.nextBolt = world.time + BOLT_REST;
  const { player } = world;
  const back = SimMath.atan2(-shot.vy, -shot.vx);
  const ahead = nearestEnemies(world, 12, TARGET_RANGE).find((e) => {
    const off = SimMath.atan2(e.y - player.y, e.x - player.x) - back;
    return Math.abs(SimMath.atan2(SimMath.sin(off), SimMath.cos(off))) < 0.5;
  });
  const before = world.element;
  const source = world.source;
  world.element = 'cold';
  world.source = armor.kind;
  // Duel (HOR-2581): more on an elite or a boss, by the one it hits (ownHits); Frost Barrage: three bolts in a fan,
  // each less.
  const mod = option(world, armor.kind);
  const barrage = mod === 'frostBarrage';
  const aim = ahead ? angleTo(player, ahead) : back;
  const damage = armor.bolt * (barrage ? BARRAGE_SHARE : 1);
  for (let i = 0; i < (barrage ? BARRAGE_BOLTS : 1); i++) {
    shoot(world, 'iceBolt', player.x, player.y, aim + (i - (barrage ? (BARRAGE_BOLTS - 1) / 2 : 0)) * BARRAGE_FAN, 420, {
      damage: mod === 'duel' ? 0 : damage,
      life: 1.2,
      radius: 6,
      chill: armor.boltChill ?? 2,
      missile: 'chillingarmorbolt',
      sound: 'iceBolt',
      ...(mod === 'duel' && { onFly: ownHits((w, e) => damage * duel(w, armor.kind, e), 2, 0) }),
    });
  }
  world.element = before;
  world.source = source;
}

/**
 * Energy Shield's states.txt overlay (state energyshield: overlay.txt's energyshield, ManaShieldBall, the orb D2 floats
 * over her head while it's up) on her while she has it (HOR-7962): it had none, so nothing showed it was there. Drawn
 * only: its slot is kept apart from the run's checksummed state, and her level is read without making her any.
 */
const shieldOrbs = new WeakMap<World, RidingOverlay>();
function wearShield(world: World, dt: number) {
  const { player } = world;
  const up = (hers.get(player)?.energyShield ?? 0) > 0 && player.life > 0;
  let orb = shieldOrbs.get(world);
  if (!orb) {
    if (!up) return;
    shieldOrbs.set(world, (orb = new RidingOverlay(world)));
  }
  orb.update(up ? 'energyshield' : null, player.x, player.y, dt, false);
}

/** Each armor's states.txt overlay (Chilling Armor's state is chillingarmor, its overlay chillarmor). */
const ARMOR_OVERLAYS: Record<Armor['kind'], string> = { frozenArmor: 'frozenarmor', shiverArmor: 'shiverarmor', chillingArmor: 'chillarmor' };

/** Each wearer's armor's D2 overlay on him while it lasts; a run-out armor goes once its overlay is hidden. */
function wearArmor(world: World, f: Field, dt: number) {
  for (const [wearer, armor] of f.armors) {
    let overlay = f.overlays.get(wearer);
    if (!overlay) f.overlays.set(wearer, (overlay = new RidingOverlay(world)));
    const up = armor.until > world.time && wearer.life > 0;
    overlay.update(up ? ARMOR_OVERLAYS[armor.kind] : null, wearer.x, wearer.y, dt, false, 0.8);
    if (!up) f.armors.delete(wearer);
  }
}
