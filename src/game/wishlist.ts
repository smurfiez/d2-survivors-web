// Per-class skill/passive/evolution wishlist and the Akara re-draft auto-pick preference, kept in localStorage
// (d2s:* keys) so neither touches the Save schema. Corrupt JSON and blocked storage fall back to an empty list/false.
const WISHLIST_KEY = 'd2s:wishlist';
const REDRAFT_AUTO_PICK_KEY = 'd2s:redraftAutoPick';

/** The wishable choice types; a potion, gold, attribute, tree or mastery card is never matched by id. */
const WISHABLE_TYPES = new Set(['skill', 'passive', 'evolve', 'respec']);

interface ChoiceIdentity {
  type: string;
  id: string;
}

/**
 * The parts of a ChoiceView (plus an optional raw Choice shape) the wishlist reads.
 * Structural so it accepts a real ChoiceView before and after w2-evo adds its badge fields.
 */
export interface WishlistChoiceView {
  key?: string;
  rarity?: string;
  replaces?: string;
  choice?: ChoiceIdentity;
  evolution?: { into?: string; ready?: boolean } | null;
  alsoEvolves?: readonly ({ into?: string; ready?: boolean } | null | undefined)[];
  evolutionInto?: string;
  readyToEvolve?: boolean;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function readMap(): Record<string, unknown> {
  const store = storage();
  if (!store) return {};
  try {
    const raw = store.getItem(WISHLIST_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function writeMap(map: Record<string, unknown>) {
  const store = storage();
  if (!store) return;
  try {
    if (Object.keys(map).length === 0) store.removeItem(WISHLIST_KEY);
    else store.setItem(WISHLIST_KEY, JSON.stringify(map));
  } catch {
    // No storage (blocked or private): the toggle still applies for this call only.
  }
}

function wishlistFromMap(map: Record<string, unknown>, cls: string): Set<string> {
  if (!Object.prototype.hasOwnProperty.call(map, cls)) return new Set();
  const list = map[cls];
  if (!Array.isArray(list)) return new Set();
  return new Set(list.filter((id): id is string => typeof id === 'string'));
}

/** The starred ids for `cls`, empty when nothing is stored or storage is unavailable/corrupt. */
export function loadWishlist(cls: string): Set<string> {
  return wishlistFromMap(readMap(), cls);
}

/** Adds or removes `id` for `cls`; returns true when the star is now on. */
export function toggleWish(cls: string, id: string): boolean {
  const map = readMap();
  const current = wishlistFromMap(map, cls);
  const on = !current.has(id);
  if (on) current.add(id);
  else current.delete(id);
  if (current.size > 0) map[cls] = [...current];
  else delete map[cls];
  writeMap(map);
  return on;
}

/** Removes every star for `cls`, leaving other classes' stars alone. */
export function clearWishlist(cls: string): void {
  const map = readMap();
  if (Object.prototype.hasOwnProperty.call(map, cls)) delete map[cls];
  writeMap(map);
}

/** Whether Akara's re-draft auto-picks the best starred card; off by default. */
export function redraftAutoPickOn(): boolean {
  const store = storage();
  if (!store) return false;
  try {
    return store.getItem(REDRAFT_AUTO_PICK_KEY) === '1';
  } catch {
    return false;
  }
}

/** Turns the re-draft auto-pick on or off, persisted where storage allows. */
export function setRedraftAutoPick(on: boolean): void {
  const store = storage();
  if (!store) return;
  try {
    if (on) store.setItem(REDRAFT_AUTO_PICK_KEY, '1');
    else store.removeItem(REDRAFT_AUTO_PICK_KEY);
  } catch {
    // No storage: the setting simply doesn't persist.
  }
}

/**
 * ChoiceView's key names the choice (`skill:fireBolt`, `passive:vitality`), with no raw Choice on the view.
 * A mastery swap wears `passive:<id>` plus `replaces`: it is not a wishable card.
 */
function identityOf(view: WishlistChoiceView): ChoiceIdentity | null {
  if (view.choice) return view.choice;
  if (typeof view.key !== 'string') return null;
  const sep = view.key.indexOf(':');
  if (sep < 0) return null;
  const prefix = view.key.slice(0, sep);
  const id = view.key.slice(sep + 1);
  if (!id) return null;
  if (prefix === 'skill') return { type: 'skill', id };
  if (prefix === 'passive') return view.replaces === undefined ? { type: 'passive', id } : null;
  return null;
}

function evolutionTargets(view: WishlistChoiceView): string[] {
  const targets: string[] = [];
  if (typeof view.evolutionInto === 'string' && view.evolutionInto) targets.push(view.evolutionInto);
  if (typeof view.evolution?.into === 'string' && view.evolution.into) targets.push(view.evolution.into);
  for (const line of view.alsoEvolves ?? []) {
    if (typeof line?.into === 'string' && line.into) targets.push(line.into);
  }
  return targets;
}

/** True when the card is a wishlisted skill/passive/evolve/respec or its evolution targets a starred id. */
export function isChoiceWishlisted(view: WishlistChoiceView, wish: ReadonlySet<string>): boolean {
  if (!view || wish.size === 0) return false;
  const identity = identityOf(view);
  if (identity && WISHABLE_TYPES.has(identity.type) && wish.has(identity.id)) return true;
  return evolutionTargets(view).some((id) => wish.has(id));
}

/** Lower is better: evolution, then skill/respec, then passive. */
function priorityOf(view: WishlistChoiceView): number {
  const evolve = view.choice?.type === 'evolve' || view.readyToEvolve === true || view.rarity === 'unique';
  if (evolve) return 1;
  const identity = identityOf(view);
  const type = identity?.type ?? view.choice?.type;
  if (type === 'skill' || type === 'respec') return 2;
  if (type === 'passive') return 3;
  return 2;
}

/** Index of the best wishlisted card in a hand, or -1 when none is starred. Ties go to the lowest index. */
export function bestWishlistChoice(views: readonly WishlistChoiceView[], wish: ReadonlySet<string>): number {
  if (wish.size === 0) return -1;
  let bestIndex = -1;
  let bestPriority = Infinity;
  for (let i = 0; i < views.length; i++) {
    const view = views[i]!;
    if (!isChoiceWishlisted(view, wish)) continue;
    const priority = priorityOf(view);
    if (priority < bestPriority) {
      bestPriority = priority;
      bestIndex = i;
    }
  }
  return bestIndex;
}
