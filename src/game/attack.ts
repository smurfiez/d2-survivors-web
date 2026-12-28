import { installedClasses } from './classes/warlockInstalled.ts';
// D2's Attack (HOR-420): the left button's basic attack with the weapon in hand, which every D2 character starts a game
// with before a skill point is spent. It isn't learned and takes no skill slot, and here no card ever offers it: a run
// starts with it alone, its first card at once (upgrades.ts firstChoices), so all of the hero's slots are her own.
//
//  - Her starting weapon, as D2's charstats.txt gives each class and this game draws her holding it with no gear on
//    (tools/extract-classes.ts CLASSES, its first loadout): the Sorceress's Short Staff, the Necromancer's Wand, the
//    Paladin's Short Sword, the Druid's Club, the Barbarian's Hand Axe, the Assassin's Katar, and the Amazon's Short Bow,
//    whose shot her Magic Arrow builds on (amazon.ts SHORT_BOW_SHOT). D2 starts the Amazon with javelins; here her
//    Javelin and Spear tree takes up that loadout, and she is drawn with the bow.
//  - At D2's numbers: the weapon's weapons.txt damage (two-handed for the staff and the bow), with D2's Strength and
//    Dexterity bonus on it (StrBonus and DexBonus, per cent a point, at the class's charstats.txt attributes), and
//    LIFE_PER_HP times D2's points, as monsters have LIFE_PER_HP times D2's life (bestiary.ts): a blow takes the share of
//    a monster's life D2's does. Gear, Strength, Dexterity and masteries raise it as they raise every weapon skill here
//    (combat.ts attackPower). Every blow lands, as every weapon skill's does here (strikes.ts LANDS): D2's Attack Rating
//    is the hero's Dexterity (Attack Damage, critical strike), as anywhere in this game.
//  - At D2's pace: one blow each time her attack animation plays through, its frames (classes.json, from D2's COF and
//    animdata) at D2's rate and the weapon's speed (weapons.txt `speed`, the WSM: -10 is 10% quicker), with Faster
//    Cast Rate on top as on every skill (Increased Attack Speed is half of it here, items.ts).
//  - A swing in reach (a melee class's, the harness's builds.ts KEEP), or for the bow an arrow at the nearest monster
//    in range, past what is immune to physical damage as every skill aims (combat.ts nearestEnemies).
//  - The bow's arrow is the one gear's Fires Magic Arrows and Fires Explosive Arrows turn into a Magic Arrow or an
//    Exploding Arrow, as D2's Attack alone does (amazon.ts arrowModifier, HOR-5935).
//
// Out of the way once she has a skill: Attack swings only while none of the build's skills is at work (skills.ts
// skillsHoldAttack): before the first pick takes one (or with only a curse, a cry, an aura or a mastery picked), while
// all her skills are rested, when what she can reach is out of their range or immune to them, or between the casts of
// skills that recharge slowly, from AT_WORK (1.5 s) after each (HOR-2161: Leap's 5 s kept him from ever swinging).
// D2's left button keeps Attack for ever, and so does she, but a survivors hero casts on her own and shouldn't stop
// casting to swing a staff: with a skill at work it never fires, and it never slows her (Game.animateCast plays a blow
// over her run).
// skills.ts first, as the game loads it: the class modules (amazon.ts) wait on it.
import { sumState } from './checksum.ts';
import { SimMath } from './simMath.ts';
import { skillsHoldAttack } from './skills.ts';
import { weaponHitClass } from './audio.ts';
import { arrowModifier } from './classes/amazon.ts';
import { castShare } from './fcr.ts';
import { LIFE_PER_HP } from './bestiary.ts';
import type { ClassName, PlayerMode } from './classes/kit.ts';
import { attackPower, enemiesWithin, nearestEnemies, shrugsOff, type Caster } from './combat.ts';
import { schedule } from './effects.ts';
import type { HitClass } from './hitClass.ts';
import { artBase, offhandWeapon, type EquipSlot, type Item } from './items.ts';
import { fire, strike } from './strikes.ts';
import type { Enemy, SkillState, World } from './types.ts';
import { CLASS_ATTRIBUTES } from './upgrades.ts';

/** A class's starting weapon, as D2's tables have it, and the class's attack with it. */
export interface StartingWeapon {
  /** weapons.txt code. */
  code: string;
  /** weapons.txt mindam-maxdam, or 2handmindam-2handmaxdam for a two-handed weapon. */
  damage: [number, number];
  /** weapons.txt StrBonus and DexBonus: per cent of damage a point of Strength or Dexterity adds, a hundredth each. */
  strBonus: number;
  dexBonus: number;
  /** weapons.txt speed (WSM): -10 swings 10% quicker. */
  speed: number;
  /** The class's attack animation with it (classes.json A1 framesPerDirection) and its D2 rate (animdata, fps). */
  frames: number;
  fps: number;
  /** A bow's: the missiles.json arrow it shoots. */
  arrow?: string;
  /** weapons.txt hit class: how its blow sounds (hitClass.ts, HOR-768). */
  hitClass: HitClass;
}

/**
 * Each class's (charstats.txt item1-10, as CLASSES draws them; weapons.txt 1.14d rows, their hit class too; classes.json frames). The
 * Barbarian is drawn with an axe in each hand (barbarian.ts weaponClass 1SS), and D2's Attack strikes with one at a time.
 */
export const STARTING_WEAPONS = installedClasses<Record<ClassName, StartingWeapon>>({
  warlock: { code: 'dgr', damage: [1, 4], strBonus: 75, dexBonus: 75, speed: -20, frames: 15, fps: 25, hitClass: '1hss' },
  amazon: { code: 'sbw', damage: [1, 4], strBonus: 0, dexBonus: 100, speed: 5, frames: 14, fps: 25, arrow: 'multipleshotarrow', hitClass: 'bow' },
  assassin: { code: 'ktr', damage: [4, 7], strBonus: 75, dexBonus: 75, speed: -10, frames: 11, fps: 20.3125, hitClass: '1hsl' },
  barbarian: { code: 'hax', damage: [3, 6], strBonus: 100, dexBonus: 0, speed: 0, frames: 16, fps: 25, hitClass: '1hsl' },
  druid: { code: 'clb', damage: [1, 6], strBonus: 100, dexBonus: 0, speed: -10, frames: 19, fps: 25, hitClass: 'club' },
  necromancer: { code: 'wnd', damage: [2, 4], strBonus: 100, dexBonus: 0, speed: 0, frames: 19, fps: 25, hitClass: '1hss' },
  paladin: { code: 'ssd', damage: [2, 7], strBonus: 100, dexBonus: 0, speed: 0, frames: 15, fps: 25, hitClass: '1hsl' },
  sorceress: { code: 'sst', damage: [1, 5], strBonus: 100, dexBonus: 0, speed: -10, frames: 18, fps: 25, hitClass: 'club' },
});

/**
 * The hit class her blows sound by (blowSounds.ts, HOR-768): the weapon in her hand's (the right hand's, or the left's
 * alone), else her starting weapon's, which she holds then.
 */
export function heroHitClass(cls: ClassName, equipped: Partial<Record<EquipSlot, Item>>): HitClass {
  const weapon = equipped.weapon ?? offhandWeapon(equipped);
  return (weapon && (weaponHitClass(weapon.base) ?? weaponHitClass(artBase(weapon.base)))) || STARTING_WEAPONS[cls].hitClass;
}

/** How far past her body and the monster's a blow reaches: a melee class's (barbarian.ts REACH, builds.ts KEEP). */
export const ATTACK_REACH = 44;
/** Her arrow's flight, as Magic Arrow's. */
const ARROW_SPEED = 560;
const ARROW_LIFE = 1;
/** How far she looks for a monster to shoot at: as her skills do (kit.ts TARGET_RANGE). */
const ARROW_RANGE = 450;
/** Where in the blow it lands: halfway through the swing, as the Barbarian's Bash does. */
const LANDS_AT = 0.5;

/** What the hero plays as she attacks: her weapon's attack (Game.animateCast), the bow's shot for the Amazon. */
export const ATTACK_CAST: { mode: PlayerMode; castOverlay?: string } = { mode: 'A1' };

/**
 * D2's average blow with the class's starting weapon, in D2's points: its damage and the Strength and Dexterity bonus.
 * `strength`: with the Strength bonus (false: Dexterity's alone).
 */
export function d2AttackDamage(cls: ClassName, strength = true) {
  const w = STARTING_WEAPONS[cls];
  const points = CLASS_ATTRIBUTES[cls];
  const bonus = (strength ? points.strength * w.strBonus : 0) + points.dexterity * w.dexBonus;
  return ((w.damage[0] + w.damage[1]) / 2) * (1 + bonus / 10_000);
}

/**
 * The classes whose D2 Strength the game already gives as physical damage, which attackPower has: the Barbarian's
 * (barbarian.ts keepStrength, HOR-144: his charstats 30 and one a level, in his masteries).
 */
const STRENGTH_GIVEN = new Set<ClassName>(['barbarian']);

/** A blow here: D2's in this game's life (LIFE_PER_HP), raised as every weapon skill is (attackPower). */
export function attackHit(hero: Caster) {
  const { cls } = hero.player;
  return d2AttackDamage(cls, !STRENGTH_GIVEN.has(cls)) * LIFE_PER_HP * attackPower(hero, 'physical');
}

/** Seconds a blow takes before Faster Cast Rate: the attack's frames at D2's rate and the weapon's speed. */
export function attackTime(cls: ClassName) {
  const w = STARTING_WEAPONS[cls];
  return w.frames / (w.fps * (1 - w.speed / 100));
}

/** Seconds to her next blow, a run's own. */
const recharge = new WeakMap<World, number>();
sumState('attack', (world) => recharge.get(world));

/**
 * Attack's frame (Game.update, after the skills cast): a blow, or the bow's arrow, when it has recharged, none of the
 * build's skills is at work (skillsHoldAttack: one cast within AT_WORK seconds) and something is in reach. Returns
 * ATTACK_CAST when it attacked, for the hero's animation, else null.
 */
export function updateAttack(world: World, skills: readonly SkillState[], dt: number) {
  const left = (recharge.get(world) ?? 0) - dt;
  recharge.set(world, left);
  if (left > 0 || skillsHoldAttack(skills)) return null;
  world.element = 'physical';
  world.source = 'attack';
  world.synergy = 1;
  const attacked = attack(world);
  world.element = null;
  world.source = null;
  if (!attacked) return null;
  recharge.set(world, attackTime(world.player.cls) * castShare(world.player));
  return ATTACK_CAST;
}

/** One blow at the nearest monster in reach, or one arrow at the nearest in range; false with none there. */
function attack(world: World): boolean {
  const { player } = world;
  const weapon = STARTING_WEAPONS[player.cls];
  const damage = attackHit(world);
  if (weapon.arrow) {
    const [target] = nearestEnemies(world, 1, ARROW_RANGE);
    if (!target) return false;
    const angle = SimMath.atan2(target.y - player.y, target.x - player.x);
    fire(world, 'attack', player.x, player.y, angle, ARROW_SPEED, arrowModifier(world, { damage, life: ARROW_LIFE, radius: 5, missile: weapon.arrow }));
    return true;
  }
  const target = inReach(world);
  if (!target) return false;
  const d = SimMath.hypot(target.x - player.x, target.y - player.y);
  if (d > 0) {
    player.facingX = (target.x - player.x) / d;
    player.facingY = (target.y - player.y) / d;
  }
  schedule(world, attackTime(player.cls) * castShare(player) * LANDS_AT, () => {
    if (!target.dead) strike(world, target, damage);
  });
  return true;
}

/** The nearest monster her blow reaches that it can hurt. */
function inReach(world: World): Enemy | null {
  const { player } = world;
  const d2 = (e: Enemy) => (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
  const reach = enemiesWithin(world, player.x, player.y, player.radius + ATTACK_REACH).filter((e) => !shrugsOff(world, e));
  return reach.sort((a, b) => d2(a) - d2(b))[0] ?? null;
}
