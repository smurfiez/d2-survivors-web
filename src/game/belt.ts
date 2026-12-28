import { installedClasses } from './classes/warlockInstalled.ts';
// D2's potion belt (HOR-142): four columns on the control panel, drunk with 1-4 or a tap. A potion picked up at full
// life goes into it instead of being wasted, as D2's auto-belt does; it's the run's own and starts empty, but for the
// potions bought from Akara in the camp, which a fresh run's belt starts with (HOR-3298, akaraWares.ts). The Sorceress's
// mana potions go into it too (HOR-5265), at a full Energy Shield.

/**
 * What a belt column holds, one kind a column: a healing potion found ('potion', healing by where it's found), a Full
 * Rejuvenation Potion and the Sorceress's mana potion found ('mana', HOR-5265, by where it's found: manaPotion), and
 * Akara's (HOR-3298): her Healing Potion ('healing', by the run's difficulty, boughtHealing), her Antidote Potion and her
 * Thawing Potion (potionStates.ts).
 */
export type BeltPotion = 'potion' | 'rejuvenation' | 'healing' | 'antidote' | 'thawing' | 'mana';

/** Every kind a belt column may hold, as a saved run's belt is read back (resume.ts readBelt). */
export const BELT_POTIONS: readonly BeltPotion[] = ['potion', 'rejuvenation', 'healing', 'antidote', 'thawing', 'mana'];

export const BELT_COLUMNS = 4;

import type { ClassName } from './classes/kit.ts';
import type { Difficulty } from './difficulty.ts';
import { keyOf } from './keys.ts';
import { RESIST_POTIONS } from './potionStates.ts';

const BELT_KEYS = ['belt1', 'belt2', 'belt3', 'belt4'] as const;

/**
 * D2's healing potions (misc.txt hp1-hp5, the life each heals in calc1), by their names in the game: D2's points, which
 * the drinker's class raises (POTION_LIFE). A rejuvenation gives all life and mana back. Here a potion heals at once, where D2's
 * heals over a few seconds.
 */
export const HEALING_POTIONS = [
  { name: 'Minor Healing Potion', life: 30 },
  { name: 'Light Healing Potion', life: 60 },
  { name: 'Healing Potion', life: 100 },
  { name: 'Greater Healing Potion', life: 180 },
  { name: 'Super Healing Potion', life: 320 },
] as const;

export type HealingPotion = (typeof HEALING_POTIONS)[number];

/**
 * D2's mana potions (HOR-5265: misc.txt mp1-mp5, the mana each restores in calc1, its manarecovery), by their names in
 * the game: D2's points of mana, which the drinker's class raises (POTION_MANA), into the pool her Energy Shield draws on
 * (sorceress.ts shieldPool). Here one restores at once, where D2's restores over five seconds (len 128 frames), as the
 * healing potions heal at once. The Sorceress's alone, the owner's call of 31 Oct: hers is the one pool a potion's mana
 * fills, and no other class finds one.
 */
export const MANA_POTIONS = [
  { name: 'Minor Mana Potion', mana: 20 },
  { name: 'Light Mana Potion', mana: 40 },
  { name: 'Mana Potion', mana: 80 },
  { name: 'Greater Mana Potion', mana: 150 },
  { name: 'Super Mana Potion', mana: 250 },
] as const;

export type ManaPotion = (typeof MANA_POTIONS)[number];

/**
 * What a mana potion's points come to for whoever drinks it, as D2 1.14d's own share (ITEMS_GetBonusManaBasedOnClass):
 * double for the Sorceress, the Necromancer and the Druid, half again for the Amazon, the Paladin and the Assassin, as
 * written for the Barbarian. D2's Energy roll to double it again stays out, as Vitality's does for a healing potion
 * (POTION_LIFE).
 */
export const POTION_MANA = installedClasses<Record<ClassName, number>>({ warlock: 2, sorceress: 2, necromancer: 2, druid: 2, amazon: 1.5, paladin: 1.5, assassin: 1.5, barbarian: 1 });

/**
 * The healing potion Akara's Healing Potion is on `difficulty` (HOR-3298), as she'd sell it there in D2: a Healing
 * Potion on Normal, a Greater one on Nightmare and a Super one on Hell, which a Terror tier plays on.
 */
export function boughtHealing(difficulty: Difficulty): HealingPotion {
  return HEALING_POTIONS[difficulty === 'normal' ? 2 : difficulty === 'nightmare' ? 3 : 4];
}

/**
 * What a healing potion's points come to for whoever drinks it, as D2 1.14d's own share (ITEMS_GetBonusLifeBasedOnClass,
 * HOR-2869): half again for the Amazon, the Paladin and the Assassin, double for the Barbarian, as written for the
 * Sorceress, the Necromancer and the Druid. Then at LIFE_SCALE, as every other D2 point of life here is (life.ts).
 */
export const POTION_LIFE = installedClasses<Record<ClassName, number>>({ warlock: 1, amazon: 1.5, paladin: 1.5, assassin: 1.5, barbarian: 2, sorceress: 1, necromancer: 1, druid: 1 });
/** D2's share for anyone not a player: a hireling drinks a potion's points twice (HOR-2869). */
export const HIRELING_POTION_LIFE = 2;

/**
 * D2's potions by where they drop (HOR-894), TreasureClassEx: an act's junk drops from "Potion n", Normal's Acts I-V
 * from Potion 1-5 and every act of Nightmare and Hell from Potion 6. Each one's weights for hp1-hp5, and for mp1-mp5
 * (MANA_CLASSES, HOR-5265).
 */
const MANA_CLASSES = [
  [5, 4, 0, 0, 0],
  [0, 2, 5, 0, 0],
  [0, 0, 3, 3, 0],
  [0, 0, 0, 3, 3],
  [0, 0, 0, 0, 5],
  [0, 0, 0, 1, 5],
];
const POTION_CLASSES = [
  [12, 4, 0, 0, 0],
  [4, 8, 5, 0, 0],
  [0, 6, 6, 4, 0],
  [0, 0, 6, 6, 4],
  [0, 0, 4, 6, 6],
  [0, 0, 0, 6, 8],
];

/**
 * The healing potion found in an act (0-based) of a difficulty: the one nearest what its potion class heals on average.
 * Normal's acts find Minor, Light, Healing, Greater and Greater; Nightmare and Hell, Super. Before HOR-894 every potion
 * was a Minor one, 30 life, whatever the act.
 */
export function healingPotion(difficulty: Difficulty, act: number): HealingPotion {
  const weights = POTION_CLASSES[potionClass(difficulty, act)];
  let total = 0;
  let life = 0;
  weights.forEach((w, i) => {
    total += w;
    life += w * HEALING_POTIONS[i].life;
  });
  const mean = life / total;
  return HEALING_POTIONS.reduce((best, p) => (Math.abs(p.life - mean) < Math.abs(best.life - mean) ? p : best));
}

/** The potion class (POTION_CLASSES' and MANA_CLASSES' row) an act (0-based) of a difficulty drops from. */
const potionClass = (difficulty: Difficulty, act: number) => (difficulty === 'normal' ? Math.max(0, Math.min(4, act)) : 5);

/** The mana potion found in an act (0-based) of a difficulty (HOR-5265): the one nearest what its potion class restores on average. */
export function manaPotion(difficulty: Difficulty, act: number): ManaPotion {
  const weights = MANA_CLASSES[potionClass(difficulty, act)];
  const total = weights.reduce((n, w) => n + w, 0);
  const mean = weights.reduce((n, w, i) => n + w * MANA_POTIONS[i].mana, 0) / total;
  return MANA_POTIONS.reduce((best, p) => (Math.abs(p.mana - mean) < Math.abs(best.mana - mean) ? p : best));
}

/**
 * How many mana potions D2's potion class drops a healing one (HOR-5265): their weights' sum over the healing ones'.
 * Nightmare's and Hell's Potion 6, 6 to 14; Normal's Act I, 9 to 16.
 */
export function manaShare(difficulty: Difficulty, act: number) {
  const sum = (row: number[]) => row.reduce((n, w) => n + w, 0);
  const at = potionClass(difficulty, act);
  return sum(MANA_CLASSES[at]) / sum(POTION_CLASSES[at]);
}

/**
 * How many rows deep each column is: D2's belts.txt for the belt worn. Without one D2's belt is a single row of 4; a
 * Sash has 2 rows, a Heavy Belt 3, and an elite belt (the Spiderweb Sash) 4. A base not listed here counts as 4 deep.
 */
const ROWS: Record<string, number> = { Sash: 2, 'Light Belt': 2, Belt: 3, 'Heavy Belt': 3, 'Spiderweb Sash': 4 };

export function beltRows(base: string | undefined) {
  return base ? (ROWS[base] ?? 4) : 1;
}

export interface Belt {
  rows: number;
  /** Each column bottom first: the bottom potion is the one 1-4 drinks, and the ones above slide down. */
  columns: BeltPotion[][];
}

export function newBelt(rows: number): Belt {
  return { rows, columns: Array.from({ length: BELT_COLUMNS }, () => []) };
}

/**
 * Puts a potion in the belt as D2's auto-belt does: on a column of the same potion with room, else in the first empty
 * column (a column holds one kind). False when there's no room.
 */
export function stow(belt: Belt, kind: BeltPotion) {
  const column =
    belt.columns.find((c) => c.length > 0 && c.length < belt.rows && c[0] === kind) ?? belt.columns.find((c) => c.length === 0);
  if (!column) return false;
  column.push(kind);
  return true;
}

/** Takes the bottom potion of a column (0-3), or null when it's empty. */
export function take(belt: Belt, column: number): BeltPotion | null {
  return belt.columns[column]?.shift() ?? null;
}

/** Changes the belt's depth to a newly worn belt's; returns the potions that no longer fit, for the floor. */
export function resize(belt: Belt, rows: number): BeltPotion[] {
  belt.rows = rows;
  return belt.columns.flatMap((column) => column.splice(rows));
}

/**
 * Why the belt can't be drunk from (HOR-1463): a Terror tier's No Potions in the Belt (terrorAffixes.ts beltShut), said
 * in red on a column's hover and by a press. The belt is drawn shut meanwhile, its potions greyed (d2hud.ts updateBelt).
 */
export const BELT_SHUT_LINE = 'No Potions in the Belt: none can be drunk in this tier';

/**
 * Where a potion walked onto goes (pickups.ts beltTakes, HOR-2510): players saw theirs "auto-consumed" below full life and
 * filed it as a bug (HOR-2501). Said on a column's hover, an empty one's too, and by a finger's tap on an empty one.
 */
export const BELT_RULE_LINE = "A potion picked up at full life goes into the belt; below it, it's drunk at once";

/** Where a mana potion's mana goes, and where one walked onto goes (HOR-5265): her shield's, not her life's. */
export const MANA_RULE_LINE = 'Fills your Energy Shield; one picked up with it full goes into the belt';

/**
 * A belt column's hover, by its `potions` (the bottom one is drunk first), the `healing` potion a found one is where
 * the hero is and the one Akara's is on the run's difficulty (`bought`, HOR-3298): its name and how many, what it
 * does, how to drink it and where a picked-up potion goes, or in red why it can't be drunk while the belt is `shut`. An
 * empty column says where a picked-up potion goes, and nothing while shut.
 */
export function beltLines(
  potions: readonly BeltPotion[],
  healing: HealingPotion,
  column: number,
  shut: boolean,
  bought: HealingPotion = healing,
  mana: { name: string; mana: number } = MANA_POTIONS[0],
): { text: string; color: 'white' | 'grey' | 'red' }[] {
  if (potions.length === 0) return shut ? [] : [{ text: BELT_RULE_LINE, color: 'grey' }];
  const names: Record<BeltPotion, string[]> = {
    potion: [healing.name, `Heals ${healing.life} Life`],
    mana: [mana.name, `Restores ${mana.mana} Mana`, MANA_RULE_LINE],
    rejuvenation: ['Full Rejuvenation Potion', 'Restores all Life and Mana'],
    healing: [bought.name, `Heals ${bought.life} Life`],
    antidote: [RESIST_POTIONS.antidote.name, ...RESIST_POTIONS.antidote.lines],
    thawing: [RESIST_POTIONS.thawing.name, ...RESIST_POTIONS.thawing.lines],
  };
  const [name, ...effects] = names[potions[0]];
  return [
    { text: potions.length > 1 ? `${name} (${potions.length})` : name, color: 'white' },
    ...effects.map((text) => ({ text, color: 'white' as const })),
    ...(shut
      ? [{ text: BELT_SHUT_LINE, color: 'red' as const }]
      : [
          // The column's key on Options' KEYBOARD (HOR-5672); a click alone while it has none.
          { text: keyOf(BELT_KEYS[column]) ? `Press ${keyOf(BELT_KEYS[column])} or click to drink` : 'Click to drink', color: 'grey' as const },
          { text: BELT_RULE_LINE, color: 'grey' as const },
        ]),
  ];
}
