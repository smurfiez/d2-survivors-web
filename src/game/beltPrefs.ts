// Client-only Akara belt preferences (QoL #7): the remembered potion mix per class and the auto-refill toggle,
// kept in localStorage (never in Save), plus the missing-potion diff that simulates Akara's belt fit rules.
import { AKARA_POTIONS, POTION_PRICE, beltFits, type AkaraPotion } from './akaraWares.ts';
import type { ClassName } from './classes/kit.ts';

const MIX_KEY = 'd2s:beltMix';
const AUTO_REFILL_KEY = 'd2s:beltAutoRefill';

/** The most a remembered mix may hold: four columns of D2's deepest belt (belt.ts beltRows). */
const MOST_BOUGHT = 16;

const isAkaraPotion = (value: unknown): value is AkaraPotion => (AKARA_POTIONS as readonly unknown[]).includes(value);

/** A stored/raw mix as it makes sense: known potions only, in order, up to a deep belt's; invalid entries dropped. */
function sanitizeMix(raw: unknown): AkaraPotion[] {
  if (!Array.isArray(raw)) return [];
  const mix: AkaraPotion[] = [];
  for (const entry of raw) {
    if (mix.length >= MOST_BOUGHT) break;
    if (isAkaraPotion(entry)) mix.push(entry);
  }
  return mix;
}

function readMap(): Record<string, unknown> {
  try {
    const raw = localStorage.getItem(MIX_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    return parsed as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** The remembered mix for `cls`, sanitized; empty when none or storage is blocked. */
export function loadBeltMix(cls: string): AkaraPotion[] {
  if (typeof cls !== 'string') return [];
  return sanitizeMix(readMap()[cls]);
}

/** Remembers `mix` for `cls`, sanitized and capped; other classes' mixes are kept. Never throws on storage failure. */
export function saveBeltMix(cls: string, mix: AkaraPotion[]): void {
  if (typeof cls !== 'string') return;
  const map = readMap();
  map[cls] = sanitizeMix(mix);
  try {
    localStorage.setItem(MIX_KEY, JSON.stringify(map));
  } catch {
    // No storage (a private window's, blocked): the mix is not kept across reloads.
  }
}

/** Whether Akara refills the missing part of the belt mix automatically; off by default. */
export function beltAutoRefill(): boolean {
  try {
    return localStorage.getItem(AUTO_REFILL_KEY) === '1';
  } catch {
    return false;
  }
}

/** Sets the auto-refill preference, kept for next time where the browser lets it. */
export function setBeltAutoRefill(on: boolean): void {
  try {
    localStorage.setItem(AUTO_REFILL_KEY, on ? '1' : '0');
  } catch {
    // No storage (a private window's, blocked): for this page only.
  }
}

/**
 * The exact ordered list of Akara's potions to buy so `current` reaches `target` on a belt `rows` deep: deficits are
 * taken in AKARA_POTIONS order (her page's), and each is appended only while it still fits the belt by Akara's rules
 * (one kind a column, `rows` per column, four columns). 'mana' is ignored for every class but the Sorceress in the
 * deficits, while every potion already in `current` still occupies its column.
 */
export function missingForRefill(
  current: readonly AkaraPotion[],
  target: readonly AkaraPotion[],
  rows: number,
  cls: ClassName,
): AkaraPotion[] {
  const depth = Number.isFinite(rows) ? Math.max(1, Math.min(4, Math.trunc(rows))) : 1;
  const kinds = cls === 'sorceress' ? AKARA_POTIONS : AKARA_POTIONS.filter((kind) => kind !== 'mana');

  const countOf = (list: readonly AkaraPotion[]): Record<AkaraPotion, number> => {
    const counts: Record<AkaraPotion, number> = { healing: 0, antidote: 0, thawing: 0, mana: 0 };
    for (const potion of list) if (kinds.includes(potion)) counts[potion]++;
    return counts;
  };
  const have = countOf(current);
  const want = countOf(target);

  // Every potion already in the belt still takes its column during the fit check, even kinds not counted above.
  const sim = [...current];
  const missing: AkaraPotion[] = [];
  for (const kind of kinds) {
    const deficit = Math.max(0, want[kind] - have[kind]);
    for (let i = 0; i < deficit; i++) {
      if (!beltFits(sim, kind, depth)) break;
      sim.push(kind);
      missing.push(kind);
    }
  }
  return missing;
}

/** What buying `missing` costs in gold. */
export function refillCost(missing: readonly AkaraPotion[]): number {
  return missing.length * POTION_PRICE;
}
