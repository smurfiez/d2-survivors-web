// D2's chance to hit (HOR-5089): a monster's melee blow and its physical missile land by its attack rating against the
// hero's Defense and both their levels, as D2 1.14d rolls each (SUnitDmg.cpp's hit check): 100 × AR / (AR + Defense) ×
// 2 × its level / (its level + hers), whole percent, at least 5 and at most 95. A miss does nothing to her, its element
// and enchantments with it, as a block does. Monsters roll as D2's tables end, at level 99 and /players 8 at most
// (HIT_LEVEL_CAP, HIT_PLAYERS_CAP): the Terror tiers past them raise life and damage, not aim.
//
// On (DEFENSE_ROLLS), the owner's call of 1 Nov ("take defense as separated"): Defense is its own stat, as D2's. It
// leaves Damage Reduced (asReduced: gear's base Defense, Enhanced Defense and +Defense; Iron Skin, Shout and the battle
// orders' guard, Defiance, Holy Shield, the Druid's forms, the Armor Shrine) and feeds this roll alone, while gear's
// "Damage Reduced by N%", flat Damage Reduced, Charsi's ranks, Fade and Bone Armor stay in their pool, capped at 50%.
// The battle orders' and Werewolf's guard go, as D2's give no Defense. Off, the game before it: every Defense counts as
// Damage Reduced (HOR-747), in one pool with gear's, and no blow misses. The hero's Defense and her skills' +% Defense
// are kept up either way (Player.defense, Player.defensePercent).
import { simRandom } from './simRandom.ts';
import { continuedRun, D2_MAX_PLAYERS, playersAt, playersDamage } from './difficulty.ts';
import { experienceLevel, monsterLevel } from './experience.ts';
import { monLvl } from './monlvl.ts';
import { PROBE, probeHitRoll } from './balanceProbe.ts';
import type { Enemy, Player, World } from './types.ts';

/**
 * A monster's attack rating as a percent of monlvl.txt's L-TH at its level (monstats.txt A1TH). Monsters' own A1TH
 * isn't extracted, so it's Hell's median, 115% (1.14d's killable rows: 85% at a tenth, 175% at nine tenths), as
 * strikes.ts monsterDefense takes the commonest AC.
 */
export const MONSTER_TH = 1.15;
/**
 * Whether Defense is D2's own stat (HOR-5089): monsters roll to hit against it, and it no longer counts as Damage
 * Reduced (asReduced). Off, every blow and physical missile lands, and Defense is Damage Reduced, as before.
 */
export const DEFENSE_ROLLS: boolean = true;
/**
 * The highest monster level the roll reads (HOR-5089): D2's monlvl.txt ends at 99, and no D2 monster stands past it.
 * The Terror tiers' levels past it (this game's, by the rows' mean step) roll as a level-99 monster's, in its attack
 * rating and in its level's own share (2 × its level / (its level + hers)) alike: at tier 294's level 379 that share
 * alone had a level-99 hero hit 1.59 times as often, 95% whatever her Defense.
 */
export const HIT_LEVEL_CAP: number = 99;
/**
 * The most players the roll's attack rating reads (HOR-5089): D2's table stops at /players 8 (difficulty.ts
 * D2_MAX_PLAYERS), +43.75%. A Terror tier's players past 8 raise its monsters' life and damage (HOR-547), not their
 * aim: at tier 294 they had its attack rating at 20 times D2's, an 82,000 no Defense answers.
 */
export const HIT_PLAYERS_CAP: number = D2_MAX_PLAYERS;
/** Defense's points of Damage Reduced (HOR-747): as they were with the roll off, none once Defense is its own stat. */
export const asReduced = (points: number) => (DEFENSE_ROLLS ? 0 : points);
const MIN_HIT = 5;
const MAX_HIT = 95;

/**
 * The hero's D2 Defense (Units.cpp GetDefense): her armour's and charms' Defense (Player.defense) and a quarter of her
 * Dexterity, raised by her skills' +% Defense (Player.defensePercent: Iron Skin, Shout, Defiance, Holy Shield, a form).
 */
export function heroDefense(player: Pick<Player, 'defense' | 'defensePercent' | 'dexterity'>) {
  const armour = (player.defense ?? 0) + Math.floor((player.dexterity ?? 0) / 4);
  return Math.max(0, Math.floor(armour * (1 + (player.defensePercent ?? 0) / 100)));
}

/**
 * A monster's level as D2 would set it on the run's difficulty, for its hit: a Terror tier's or a continued run's
 * (experience.ts experienceLevel), or its own in a Normal or fresh Nightmare or Hell run, without the fresh run's
 * experience lead; HIT_LEVEL_CAP at most.
 */
function hitLevel(world: World, e: Enemy) {
  const level = world.difficulty !== 'normal' && !continuedRun(world) ? monsterLevel(world, e) : experienceLevel(world, e);
  return Math.min(HIT_LEVEL_CAP, level);
}

/**
 * A monster's attack rating: monlvl.txt's L-TH on the difficulty at its level (HIT_LEVEL_CAP at most), times
 * MONSTER_TH, raised by the players as its damage is (D2 adds the same share to both, difficulty.ts playersDamage), up
 * to HIT_PLAYERS_CAP, and cut by an item's Taunt on it (Enemy.aimKept).
 */
export function monsterAttackRating(world: World, e: Enemy) {
  const rating = monLvl(world.difficulty, 'th', hitLevel(world, e)) * MONSTER_TH * playersDamage(world.difficulty, Math.min(HIT_PLAYERS_CAP, playersAt(world)));
  // An item's Taunt on it (Enemy.aimKept, HOR-5884).
  return rating * (e.aimKept ?? 1);
}

/** D2's chance to hit, 0.05 to 0.95: `rating` against `defense`, the attacker at `level` and the defender at `against`. */
export function hitChance(rating: number, defense: number, level: number, against: number) {
  const share = rating + defense > 0 ? Math.floor((100 * rating) / (rating + defense)) : 100;
  const chance = Math.floor((share * level * 2) / Math.max(1, level + against));
  return Math.min(MAX_HIT, Math.max(MIN_HIT, chance)) / 100;
}

/** The chance `e`'s blow or physical missile lands on the hero. Her mercenary and her summons take it as they always have, every time. */
export function monsterHitChance(world: World, e: Enemy) {
  const { player } = world;
  if (player.hireling) return 1;
  return hitChance(monsterAttackRating(world, e), heroDefense(player), Math.max(1, Math.round(hitLevel(world, e))), player.level);
}

/**
 * Whether `e`'s blow or physical missile lands on the hero, rolled once: always while DEFENSE_ROLLS is off. The balance
 * probe tallies the chance either way (probeHitRoll), so a run with it off still says what she'd face.
 * (monsterHitChance is 1 against her mercenary and her summons.)
 */
export function monsterHits(world: World, e: Enemy) {
  const chance = DEFENSE_ROLLS || PROBE ? monsterHitChance(world, e) : 1;
  const hit = !DEFENSE_ROLLS || simRandom() < chance;
  // The hero's rolls alone: a blow on her mercenary or a summon (each Player.hireling) always lands.
  if (!world.player.hireling) probeHitRoll(world, chance, hit);
  return hit;
}
