// GAME OPTIONS' AUTO POTION: the hero drinks a belt potion when her life, mana/Energy Shield, poison or chill drops
// past the chosen share, through the command door as a belt key press does (Game.ts autoPotionTurn). Off by default,
// kept in this browser alone as AUTO SWAP is, never in a run's log: what it does reaches the log as the `drink`
// commands themselves, so a replay drinks where the page did and needs no word of the option.
import { BELT_COLUMNS, type BeltPotion } from './belt.ts';

export const AUTO_POTION_KEY = 'd2s:auto-potion';

export const AUTO_POTION_MODES = [0, 25, 50, 75] as const;
export type AutoPotion = (typeof AUTO_POTION_MODES)[number];

export const AUTO_POTION_LABELS: Record<AutoPotion, string> = { 0: 'OFF', 25: '25%', 50: '50%', 75: '75%' };

let mode: AutoPotion | null = null;

/** How low life or mana may get before AUTO POTION drinks: 0 is off. */
export function autoPotion(): AutoPotion {
  if (mode === null) {
    try {
      const kept = localStorage.getItem(AUTO_POTION_KEY);
      mode = AUTO_POTION_MODES.find((m) => String(m) === kept) ?? 0;
    } catch {
      mode = 0;
    }
  }
  return mode;
}

/** Sets AUTO POTION's share, kept for next time where the browser lets it. */
export function setAutoPotion(value: AutoPotion) {
  mode = value;
  try {
    if (value === 0) localStorage.removeItem(AUTO_POTION_KEY);
    else localStorage.setItem(AUTO_POTION_KEY, String(value));
  } catch {
    // No storage (a private window's, blocked): for this page only.
  }
}

/** The next share: OFF, 25%, 50%, 75%, then OFF again, or the other way with step -1. */
export function nextAutoPotion(value: AutoPotion = autoPotion(), step: 1 | -1 = 1): AutoPotion {
  const count = AUTO_POTION_MODES.length;
  const at = AUTO_POTION_MODES.indexOf(value);
  return AUTO_POTION_MODES[(((at + step) % count) + count) % count];
}

/** Forgets the cached setting, so the next read comes from storage again (tests). */
export function reloadAutoPotion() {
  mode = null;
}

type BeltColumns = readonly (readonly BeltPotion[])[];

/** What the page reads of the run for AUTO POTION, each tick it may drink. */
export interface AutoPotionView {
  /** Whether a drink may happen now: a run in play, no screen or camp holding it, her hands empty, belt open. */
  free: boolean;
  /** The chosen low-life/mana share in percent (AUTO_POTION_MODES), 0 being off. */
  threshold: AutoPotion;
  /** Whether healing potions can heal her at all (not under a -100% healing handicap). */
  canHeal: boolean;
  maxLife: number;
  life: number;
  /** Her mana and Energy Shield pools, each with a maximum above 0. */
  manaPools: readonly { mana: number; max: number }[];
  poisoned: boolean;
  chilled: boolean;
  /** The belt's columns, bottom potion first. */
  columns: BeltColumns;
}

function firstColumn(columns: BeltColumns, kinds: readonly BeltPotion[]): number | null {
  for (let i = 0; i < BELT_COLUMNS && i < columns.length; i++) {
    const column = columns[i];
    if (column.length > 0 && kinds.includes(column[0])) return i;
  }
  return null;
}

/**
 * The belt column AUTO POTION drinks now, if any: life first (healing potion, else a rejuvenation only when no healing
 * column stands), then mana or Energy Shield, poison and cold. At most one drink a tick and no cooldown, so it keeps
 * drinking on the following ticks until the pool is above the share.
 */
export function nextAutoPotionColumn(view: AutoPotionView): number | null {
  if (!view.free || view.threshold <= 0) return null;
  const ratio = view.threshold / 100;
  const { columns } = view;

  if (view.canHeal && view.maxLife > 0 && view.life > 0 && view.life <= view.maxLife * ratio) {
    const healing = firstColumn(columns, ['potion', 'healing']);
    if (healing !== null) return healing;
    const rejuvenation = firstColumn(columns, ['rejuvenation']);
    if (rejuvenation !== null) return rejuvenation;
  }

  if (view.manaPools.some((pool) => pool.max > 0 && pool.mana <= pool.max * ratio)) {
    const mana = firstColumn(columns, ['mana']);
    if (mana !== null) return mana;
  }

  if (view.poisoned) {
    const antidote = firstColumn(columns, ['antidote']);
    if (antidote !== null) return antidote;
  }

  if (view.chilled) {
    const thawing = firstColumn(columns, ['thawing']);
    if (thawing !== null) return thawing;
  }

  return null;
}
