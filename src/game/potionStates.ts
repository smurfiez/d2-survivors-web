// Akara's Antidote and Thawing Potions (HOR-3298), as D2's misc.txt has them (yps, wms): each cures what its state's
// cstate columns name (the antidote poison, the thawing potion freezing and chill) and gives its two stats (stat1/calc1,
// stat2/calc2: +50% to the element's resistance, +10% to its maximum) for its len, 750 frames, 30 seconds at 25 a
// second, as a state of its own. Another drunk while it lasts starts its 30 seconds again and never adds a second time,
// as D2 sets the same state again. The stats are deltas on the hero's resistances (Player.resist, maxResist), which
// combat.ts heroResistance reads beside gear's and the Paladin's auras'.
import type { Element, Player, World } from './types.ts';

export type ResistPotion = 'antidote' | 'thawing';

export interface ResistPotionDef {
  /** D2's name for it. */
  name: string;
  element: Element;
  /** +% to the element's resistance, and to its maximum, while it lasts. */
  resist: number;
  maxResist: number;
  seconds: number;
  /** What it does, in D2's words, under its name on the belt's and Akara's hover. */
  lines: readonly string[];
}

export const RESIST_POTIONS: Record<ResistPotion, ResistPotionDef> = {
  antidote: {
    name: 'Antidote Potion',
    element: 'poison',
    resist: 50,
    maxResist: 10,
    seconds: 30,
    lines: ['Cures poison', 'Poison Resist +50%', '+10% to Maximum Poison Resist', 'For 30 seconds'],
  },
  thawing: {
    name: 'Thawing Potion',
    element: 'cold',
    resist: 50,
    maxResist: 10,
    seconds: 30,
    lines: ['Cures freezing and chill', 'Cold Resist +50%', '+10% to Maximum Cold Resist', 'For 30 seconds'],
  },
};

export const isResistPotion = (kind: string): kind is ResistPotion => kind === 'antidote' || kind === 'thawing';

/**
 * The hero drinks an Antidote or a Thawing Potion: it cures its affliction at once (poison; or freezing and chill) and
 * its resistances come on for 30 seconds, or its 30 seconds start again if it's on already.
 */
export function drinkResistPotion(world: Pick<World, 'player' | 'afflictions'>, kind: ResistPotion) {
  const a = world.afflictions;
  if (kind === 'antidote') a.poison = { dps: 0, left: 0 };
  else {
    a.frozen = 0;
    a.chill = 0;
  }
  const states = (world.player.potionStates ??= {});
  if (!((states[kind] ?? 0) > 0)) addResist(world.player, RESIST_POTIONS[kind], 1);
  states[kind] = RESIST_POTIONS[kind].seconds;
}

/** `dt` seconds of play: each potion's state runs down, and one that ends takes its resistances off again. */
export function updatePotionStates(player: Player, dt: number) {
  const states = player.potionStates;
  if (!states) return;
  for (const kind of Object.keys(states) as ResistPotion[]) {
    const left = (states[kind] ?? 0) - dt;
    if (left > 0) {
      states[kind] = left;
      continue;
    }
    delete states[kind];
    addResist(player, RESIST_POTIONS[kind], -1);
  }
}

function addResist(player: Player, def: ResistPotionDef, sign: 1 | -1) {
  (player.resist ??= {})[def.element] = (player.resist[def.element] ?? 0) + sign * def.resist;
  (player.maxResist ??= {})[def.element] = (player.maxResist[def.element] ?? 0) + sign * def.maxResist;
}
