// Weapon swap (HOR-5670): D2's two weapon sets, I and II, each a weapon and a shield (or a second weapon), and one key
// that puts the other on. The owner's rule (1 Nov): exactly one set is active, and the inactive one is wholly inactive:
// no stats, attributes, resistances, skills (oskills, +skills, charges, chance to cast), auras, nothing.
//
// One source of truth for the gear that counts: Save.equippedByClass is always what the hero wears now, the active set's
// weapon and shield in its weapon and shield slots, as before this; every path that reads her gear (gearTotals, her
// gear's skills, charges and auras, the requirements, the character screen, the diagnostics, the leaderboard's record)
// reads it and nothing else. The set put away lies here, in Save.weaponSets, which nothing that counts reads: a swap
// trades the two slots' items with it (swapWeapons) and the game re-dresses her as for any change of gear (Game.ts
// changeGear), so nothing is cast on a swap and every skill keeps its own timer (gearSkills.ts keeps them by stat).
//
// Saves: Save.weaponSets is a new optional field, no version of its own. A save without it has set I active and set II
// empty; an older build keeps it as a field it doesn't know. Read as it makes sense from a stored save (readStoredSets:
// what isn't an item is dropped, never the save), and strictly from a code (readCodeSets), as worn gear is. A code with
// a set put away says a version older builds refuse (meta.ts SETS_CODE_VERSION), so none of them imports it without it.
import type { ClassName } from './classes/kit.ts';
import { canEquip, fitsSlot, handsFit, readItem, type EquipSlot, type Item } from './items.ts';
import type { Equipped, Save } from './meta.ts';

/** A weapon set's two slots. */
export const SET_SLOTS = ['weapon', 'shield'] as const satisfies readonly EquipSlot[];
export type SetSlot = (typeof SET_SLOTS)[number];

/** D2's I or II. */
export type SetNumber = 1 | 2;

/**
 * One class's weapon sets beyond what it wears: which set it wears now (`active`), and the other set's weapon and shield,
 * put away. Unset for a class with set I on and set II empty.
 */
export interface WeaponSets {
  active: SetNumber;
  weapon?: Item;
  shield?: Item;
}

/** The set `cls` wears now: I unless it has swapped to II. */
export function activeSet(save: Pick<Save, 'weaponSets'>, cls: ClassName): SetNumber {
  return save.weaponSets?.[cls]?.active === 2 ? 2 : 1;
}

/** The set `cls` has put away: its weapon and shield. Nothing that counts reads it. */
export function putAway(save: Pick<Save, 'weaponSets'>, cls: ClassName): Partial<Record<SetSlot, Item>> {
  const sets = save.weaponSets?.[cls];
  return { ...(sets?.weapon && { weapon: sets.weapon }), ...(sets?.shield && { shield: sets.shield }) };
}

/** Set `n`'s weapon and shield for `cls`: the worn slots' if it's the active one, else the set put away. */
export function weaponSet(save: Pick<Save, 'weaponSets' | 'equippedByClass'>, cls: ClassName, n: SetNumber): Partial<Record<SetSlot, Item>> {
  if (activeSet(save, cls) !== n) return putAway(save, cls);
  const worn = save.equippedByClass[cls] ?? {};
  return { ...(worn.weapon && { weapon: worn.weapon }), ...(worn.shield && { shield: worn.shield }) };
}

/** Whether `cls`'s set II holds anything: the touch screen's I / II toggle shows only then. */
export function holdsSetTwo(save: Pick<Save, 'weaponSets' | 'equippedByClass'>, cls: ClassName) {
  return Object.keys(weaponSet(save, cls, 2)).length > 0;
}

/**
 * Where the game stands when W (or a click on the inventory's other tab) asks for a swap: its state, the run's or the
 * camp's hero, the hero a trade window is open for (null with none open, or the menu's window without a hero), the
 * hero whose own character screen or mercenary's panel is open (null on a leaderboard hero's), and what keeps a swap
 * out.
 */
export interface SwapPlace {
  state: string;
  hero: ClassName;
  trade: ClassName | null;
  character: ClassName | null;
  campSwapping: boolean;
  holding: boolean;
  /**
   * Asked by a click on the inventory's I or II tab or the touch toggle (HOR-7428), not W: one she aims, so an item in
   * her hand doesn't keep it out.
   */
  button?: boolean;
  /**
   * A camp panel D2 swaps over is open (HOR-8180): the waypoint or a camp person's menu, which stand the game in
   * 'town' with no trade window.
   */
  panel?: boolean;
  /**
   * An online run's ticket is being asked (Game.ts withTicket, HOR-8532): she is leaving the camp for the run. A swap
   * then was a camp save action the copy took after the hash the ticket's ask carried, so the run started from the
   * server's save without it while the page dressed her from the copy.
   */
  starting?: boolean;
}

/**
 * Who puts on her other set (HOR-5670), or null where no swap happens: the hero in a run and in the camp, on her own
 * character screen and over her mercenary's panel beside her inventory (HOR-7876: D2 1.14d's W is refused only with a
 * shop, a trade or the stash open, never over the hireling's panel), over the camp's waypoint and a camp person's menu
 * (`panel`, HOR-8180, by the same rule), and in a trade window the hero it's open for (HOR-5851: the game swaps beside
 * the stash and a vendor, where D2 1.14d refuses, so a player compares the two sets there). Never while the camp swaps
 * heroes or an online run's ticket is asked (`starting`, HOR-8532), nor by W with an item in her hand (heldRefusal: D2
 * refuses that, and she says so); a click on the I or II tab swaps with one (HOR-7428), as the player brings a weapon
 * from the stash to the set it goes in.
 */
export function swapper(at: SwapPlace): ClassName | null {
  if (at.starting) return null;
  if (at.holding && !at.button) return null;
  if (at.state === 'playing' || (at.state === 'camp' && !at.campSwapping)) return at.hero;
  if (at.state === 'town') return at.trade ?? (at.panel ? at.hero : null);
  if (at.state === 'character' && at.character) return at.character;
  return null;
}

/**
 * The hero who says D2's "I can't" for W pressed with an item in her hand (HOR-8180), or null: where the swap would
 * happen with her hand empty. D2 refuses a weapon swap with an item on the cursor; the game refused it with nothing,
 * and players read that as W not answering. A click on the I or II tab isn't refused (HOR-7428).
 */
export function heldRefusal(at: SwapPlace): ClassName | null {
  return at.holding && !at.button ? swapper({ ...at, holding: false }) : null;
}

/**
 * Whether `cls`'s swap would leave her hands empty (HOR-6025): she holds a weapon or a shield, and the other set holds
 * neither.
 */
export function swapEmptiesHands(save: Pick<Save, 'weaponSets' | 'equippedByClass'>, cls: ClassName) {
  const now = activeSet(save, cls);
  return Object.keys(weaponSet(save, cls, now)).length > 0 && Object.keys(weaponSet(save, cls, now === 1 ? 2 : 1)).length === 0;
}

/**
 * Where a swap is asked from: a run or the camp (`world`), her own character screen (`character`), or beside the
 * stash and its Collect (`stash`): a trade window (HOR-5851: the camp's chest, a vendor's) or her character screen as a
 * vendor's Inventory button opens it.
 */
export type SwapFrom = 'world' | 'character' | 'stash';

/**
 * Whether a swap is refused for emptying her hands (HOR-6025). A W pressed by mistake left her empty-handed where
 * nothing showed why, and players read it as Collect deleting their weapon, so only her own character screen without
 * the stash, the one that fills set II, swaps to an empty set; and beside the stash a click on the I or II tab with a
 * weapon, a shield or a quiver in her hand (`filling`, HOR-7428), which she's bringing to fill it.
 */
export function swapRefused(save: Pick<Save, 'weaponSets' | 'equippedByClass'>, cls: ClassName, from: SwapFrom, filling = false) {
  return from !== 'character' && !(filling && from === 'stash') && swapEmptiesHands(save, cls);
}

/** Whether `item`, in her hand, can go in a weapon set (HOR-7428): a weapon, a shield or a quiver she could put on there. */
export function fillsSet(item: Item | undefined, cls: ClassName) {
  return !!item && SET_SLOTS.some((slot) => fitsSlot(item, slot, cls));
}

/** The line a swap refused for swapEmptiesHands shows. */
export const EMPTY_SET_NOTE = 'Your other weapon set is empty. Fill it from your character screen';

/**
 * `cls` puts on its other set (HOR-5670): the worn weapon and shield and the set put away change places, and the other
 * number is active. Every slot but those two stays as it is. The caller re-dresses her (Game.ts changeGear).
 */
export function swapWeapons(save: Save, cls: ClassName) {
  const worn: Equipped = (save.equippedByClass[cls] ??= {});
  const away = putAway(save, cls);
  const next: WeaponSets = { active: activeSet(save, cls) === 1 ? 2 : 1 };
  for (const slot of SET_SLOTS) {
    const item = worn[slot];
    if (item) next[slot] = item;
    if (away[slot]) worn[slot] = away[slot];
    else delete worn[slot];
  }
  setSets(save, cls, next);
}

/** `cls`'s sets as `next`, or none where that's set I on and nothing put away (gearSets.ts writes them too, HOR-8608). */
export function setSets(save: Save, cls: ClassName, next: WeaponSets) {
  const rest = { ...save.weaponSets };
  delete rest[cls];
  const plain = next.active === 1 && !next.weapon && !next.shield;
  const sets = plain ? rest : { ...rest, [cls]: next };
  if (Object.keys(sets).length) save.weaponSets = sets;
  else delete save.weaponSets;
}

/** Every class's set put away, as items: what every walk of the save's items takes in beside the worn gear. */
export function putAwayItems(save: Pick<Save, 'weaponSets'>): Item[] {
  return Object.values(save.weaponSets ?? {}).flatMap((sets) => SET_SLOTS.flatMap((slot) => (sets?.[slot] ? [sets[slot]] : [])));
}

/** `cls`'s set put away, dropped with her (a Hardcore death, a burial: HOR-3537's body and everything on it). */
export function dropPutAway(save: Save, cls: ClassName) {
  if (!save.weaponSets?.[cls]) return;
  const { [cls]: _, ...rest } = save.weaponSets;
  if (Object.keys(rest).length) save.weaponSets = rest;
  else delete save.weaponSets;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isItem = (value: unknown): value is Item => isRecord(value) && typeof value.base === 'string' && typeof value.type === 'string' && Array.isArray(value.mods);

/**
 * A stored save's weapon sets, as they make sense (as its worn gear is read, meta.ts readEquipped): a known class's, set
 * II active or not, each slot's item if it is one. What doesn't make sense is dropped, never the save.
 */
export function readStoredSets(raw: unknown, classes: readonly ClassName[]): Save['weaponSets'] {
  if (!isRecord(raw)) return undefined;
  const out: NonNullable<Save['weaponSets']> = {};
  for (const cls of classes) {
    const sets = raw[cls];
    if (!isRecord(sets)) continue;
    const read: WeaponSets = { active: sets.active === 2 ? 2 : 1 };
    for (const slot of SET_SLOTS) if (isItem(sets[slot])) read[slot] = sets[slot];
    if (read.active === 2 || read.weapon || read.shield) out[cls] = read;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * A save code's weapon sets, held as a code's worn gear is (meta.ts readImported): each item read and allowed in its
 * slot for its class, its two hands going together. `bad` names why the code is refused (unreadable gear, or a shape no
 * build writes); otherwise the sets, or none.
 */
export function readCodeSets(raw: unknown, classes: readonly ClassName[]): { sets: Save['weaponSets'] } | { bad: 'gear' | 'shape' } {
  if (raw === undefined) return { sets: undefined };
  if (!isRecord(raw) || !Object.keys(raw).every((key) => (classes as readonly string[]).includes(key))) return { bad: 'shape' };
  const out: NonNullable<Save['weaponSets']> = {};
  for (const cls of classes) {
    const sets = raw[cls];
    if (sets === undefined) continue;
    if (!isRecord(sets) || (sets.active !== 1 && sets.active !== 2) || !Object.keys(sets).every((key) => key === 'active' || (SET_SLOTS as readonly string[]).includes(key))) return { bad: 'shape' };
    const read: WeaponSets = { active: sets.active };
    for (const slot of SET_SLOTS) {
      if (sets[slot] === undefined) continue;
      const item = readItem(sets[slot]);
      if (!item) return { bad: 'gear' };
      if (!fitsSlot(item, slot, cls) || !canEquip(item, cls)) return { bad: 'shape' };
      read[slot] = item;
    }
    if (!handsFit(read, cls)) return { bad: 'shape' };
    if (read.active === 2 || read.weapon || read.shield) out[cls] = read;
  }
  return { sets: Object.keys(out).length ? out : undefined };
}
