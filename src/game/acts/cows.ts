import type { Difficulty } from '../difficulty.ts';
import { levelRatio } from '../monlvl.ts';
import type { StageDef, Treasure } from './types.ts';

/**
 * The Secret Cow Level (HOR-215, HOR-375): D2's Moo Moo Farm, through the red portal where Griswold falls for a hero
 * carrying Wirt's Leg (cowLevel.ts). A detour from Act I: the herd comes, the Cow King steps out with his pack, and his
 * death (or the farm's time running out) opens its portal back to Act I where the hero left it.
 *
 * Everything but its length and timings is D2's 1.14 tables:
 * - levels.txt "Act 1 - Moo Moo Farm" (Id 39): mon1 hellbovine, the only monster there (and nmon1 on Nightmare and
 *   Hell); MonDen 800 on every difficulty, as the Act IV areas', so the field fills as theirs do (field.ts); MonUMax 1 on
 *   Normal, as most areas', so a champion pack every 90 s as in every act; SoundEnv 34, the Chaos Sanctuary's
 *   (cowLevel.ts COW_MUSIC).
 * - monstats.txt hellbovine: MinGrp 5, MaxGrp 10, its packs (the catalog's group), and its life, damage and speed.
 * - superuniques.txt "The Cow King": Class hellbovine, Mod1 8 (Magic Resistant), Mod2 17 (Lightning Enchanted, which
 *   his minions share), MinGrp/MaxGrp 6, TC "Cow King" (the catalog's the-cow-king).
 * - Its monster level (farmLevel, farmScale): a D2 monster's life, damage and experience are its monstats percentages of
 *   monlvl.txt's at its level, and D2 sets a monster to its area's level: the farm's own (MonLvl1Ex 28/64/81) in a run
 *   continued past Baal, else the level of the area the hero left, so a leg carried into a fresh run opens a farm she
 *   can play.
 */

/** The farm's monster level on each difficulty: levels.txt Moo Moo Farm MonLvl1Ex, MonLvl2Ex, MonLvl3Ex. */
export const FARM_LEVEL: Record<Difficulty, number> = { normal: 28, nightmare: 64, hell: 81 };

/** levels.txt Moo Moo Farm's Act: Act I's (0). Its row and roster are in the catalog's Act I (acts[0].areas). */
export const FARM_ACT = 0;

/** levels.txt Moo Moo Farm's LevelName ("Moo Moo Farm"), as D2's string tables print it (monster-catalog.json areas). */
export const FARM_NAME = 'The Secret Cow Level';

/** When the Cow King steps out of the herd, and the catalog key of his superuniques.txt row. */
export const COW_KING_AT = 60;
export const COW_KING = 'the-cow-king';

/** The farm's length: half an act, a detour. If the King still stands then, its portal back opens all the same. */
export const FARM_LENGTH = 180;

/**
 * The farm's monster level: `level` on its difficulty (drops roll at it), `normal` on Normal's scale (the hero's
 * experience and the monsters' share of their hit go by it: experience.ts monsterLevel, difficulty.ts hitShare),
 * and `share`, the share of its D2 life the herd comes with.
 */
export interface FarmLevel {
  level: number;
  normal: number;
  share: number;
}

/**
 * The farm's level for a run on `d` (HOR-375). Continued past Baal, D2's: MonLvl1Ex-3Ex, the herd at all its life. In
 * any other run, the level of the area the hero left (`area`, on `d` and on Normal), the herd at HERD_SHARE of its
 * life and experience: a Hell Bovine's monstats hit points are 208% of monlvl.txt's at its level (159-342 at 28, against 120), four
 * times an Act I monster's (a Fallen's 36%, about 50% on average), so at the area's level it would have four times the
 * life of the monsters there.
 */
export function farmLevel(d: Difficulty, continued: boolean, area: { level: number; normal: number }): FarmLevel {
  if (continued) return { level: FARM_LEVEL[d], normal: FARM_LEVEL.normal, share: 1 };
  return { level: area.level, normal: area.normal, share: HERD_SHARE };
}
export const HERD_SHARE = 0.25;

/**
 * A monster of monstats level `own` (its level on `d`: monstats Level, Level(N) or Level(H), at which the catalog's
 * numbers are) set to the farm's level, as D2 sets a monster to its area's: its life, damage and experience by
 * monlvl.txt's columns on `d` there over at its own level, its life and experience at the farm's `share` (the herd
 * worth what the area's monsters are, for what it takes to kill it).
 */
export function farmScale(d: Difficulty, own: number, farm: FarmLevel) {
  const ratio = (stat: 'hp' | 'damage' | 'xp') => levelRatio(d, stat, own, farm.level);
  return { life: ratio('hp') * farm.share, damage: ratio('damage'), xp: ratio('xp') * farm.share, level: farm.normal };
}

/**
 * D2's hard-coded +3 to a unique's level (experience.ts ELITE_LEVELS.unique, which every other unique's drop goes by,
 * HOR-262): what his drop rolls at over the farm's. Its own copy: experience.ts imports items.ts, which imports the acts.
 */
const UNIQUE_LEVELS = 3;

/**
 * TreasureClassEx.txt "Cow King" (and "(N)", "(H)"): Picks 5, Unique 850, Set 983, Rare 983, Magic 1024, and no NoDrop.
 * The game's drops roll one item where D2's TC picks several (a super unique's one in two, combat.ts ITEM_CHANCE): with
 * no NoDrop the Cow King always drops one, its chances raised by his row's Unique and Rare columns the way combat.ts
 * raises the act bosses' (1024 / (1024 - column)), at his own monster level (the farm's, +3 for a unique) as D2's
 * drops are. His Set column (983) isn't his own: his set roll is SET_SHARE of his Unique column, as every drop's is
 * (items.ts rollQuality, HOR-3090), so he drops about half as many set items as uniques. Runes are deferred (HOR-180):
 * his picks' runes, gems and jewels ("Act 1 Uitem C") aren't dropped.
 */
export const COW_KING_TC = { unique: 850, rare: 983 };

export function cowKingTreasure(difficulty: Difficulty, level = FARM_LEVEL[difficulty]): Treasure {
  return {
    chance: 1,
    drop: {
      uniqueBoost: 1024 / (1024 - COW_KING_TC.unique),
      rareBoost: 1024 / (1024 - COW_KING_TC.rare),
      // Up to D2's 99 (pickups.ts MAX_ITEM_LEVEL): the Cow tier's farm stands at a Terror tier's level (HOR-551).
      itemLevel: Math.min(99, level + UNIQUE_LEVELS),
    },
  };
}

/**
 * The farm as the Director runs it. The Hell Bovines' own drops need nothing special: monstats.txt TreasureClass1
 * "Cow" (Picks 1, NoDrop 100, gold 19, Act 5 Equip A 19, Junk 19, Good 3) is an ordinary monster's, as "Act 4 H2H B"
 * (NoDrop 100, Equip 16) is, so the herd drops as every act's horde does, at the farm's item level (Director). Its
 * "Act 5 Good" picks (runes, gems, jewelry) are left out with the runes (deferred, HOR-180).
 */
export const COW_LEVEL: StageDef = {
  numeral: '',
  name: FARM_NAME,
  zone: FARM_NAME,
  length: FARM_LENGTH,
  phases: [{ until: Infinity, zone: FARM_NAME, monsters: ['hellbovine'] }],
  events: [
    {
      at: COW_KING_AT,
      type: 'superUnique',
      id: COW_KING,
      name: 'The Cow King',
      monster: 'hellbovine',
      treasure: cowKingTreasure,
      ends: true,
    },
    // And a champion pack every 90 s, as in every act (acts/index.ts).
  ],
};
