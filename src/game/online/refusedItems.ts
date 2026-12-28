// The essences a refused run claimed past what its replay made, taken back off the server's save, and given back once
// a moderator or a later replay clears the run (HOR-8171, online/src/replays.ts). On 17 Nov a beta run claimed a
// Burning Essence stack of 99 where its replay made 2; the refusal hid the run but left the save, and the stack was
// spent at the Forge (99 to 76). An essence is an essence: a stack moved to the stash, split, joined to another or
// handed to another hero keeps what it held, so what's taken back is a count of the kind, the claimed stack's first.
import { isEssence, setCount, stackCount, STACK_MOST, fillStacks, type Item } from '../items.ts';
import { INVENTORY, SHARED_TABS, STASH, stow } from '../itemGrid.ts';
import { ESSENCE_COUNT_VERSION, type Save } from '../meta.ts';
import { intoCount } from '../essences.ts';

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
import type { ClassName } from '../classes/kit.ts';
import { itemsOf } from './runPatch.ts';

/** A stack (or part of one) taken back: its id, how many, and the stack as it was before, to make it again. */
export interface TakenStack {
  id: string;
  count: number;
  item: Record<string, unknown>;
}

/** An essence stack of a kind somewhere in the save, and how to take it out of where it lies. */
interface Spot {
  item: Item;
  drop(): void;
}

/**
 * Every stack of essence `base` in `save`, in the order they're taken back: the save's count (HOR-8315), hero `cls`'s
 * inventory, her personal tab, the
 * shared tabs, the hand, every other hero's inventory and personal tab, Charsi's Buy Back page, then anywhere else a
 * player's item lies (the Uniques tab, the Charms windows, what heroes and their hirelings wear and carry away: a
 * batch could leave one there, HOR-8171's red team). The shops' wares are never hers.
 */
function spotsOf(save: Save, cls: ClassName, base: string): Spot[] {
  const spots: Spot[] = [];
  const kind = (item: Item | undefined): item is Item => !!item && isEssence(item) && item.base === base;
  const fromList = (list: Item[] | undefined) => {
    for (const item of list ?? []) {
      if (kind(item)) spots.push({ item, drop: () => list!.splice(list!.indexOf(item), 1) });
    }
  };
  // The save's count first (HOR-8315, essences.ts), where every essence lies since; then where they lay before it, and
  // where a batch could still leave one.
  const counted = save.essences;
  for (const item of counted ?? []) {
    if (kind(item)) {
      spots.push({
        item,
        drop: () => {
          counted!.splice(counted!.indexOf(item), 1);
          if (!counted!.length) delete save.essences;
        },
      });
    }
  }
  fromList(save.inventoryByClass?.[cls]);
  fromList(save.stashTabs?.[cls]);
  for (const tab of SHARED_TABS) fromList(save.stashTabs?.[tab]);
  const held = save.cursor;
  if (held && kind(held.item)) spots.push({ item: held.item, drop: () => delete save.cursor });
  for (const other of Object.keys(save.inventoryByClass ?? {})) if (other !== cls) fromList(save.inventoryByClass[other as ClassName]);
  for (const other of Object.keys(save.stashTabs ?? {})) if (other !== cls && !(SHARED_TABS as readonly string[]).includes(other)) fromList(save.stashTabs[other as ClassName]);
  for (const entry of save.sold ?? []) {
    if (kind(entry.item)) {
      spots.push({
        item: entry.item,
        drop: () => {
          const rest = (save.sold ?? []).filter((e) => e !== entry);
          if (rest.length) save.sold = rest;
          else delete save.sold;
        },
      });
    }
  }
  // Anywhere else of hers: in a list it's spliced out, in a slot the slot is emptied.
  const seen = new Set<Item>(spots.map((s) => s.item));
  const walk = (holder: unknown) => {
    if (Array.isArray(holder)) {
      for (const value of [...holder]) {
        if (kind(value as Item)) {
          if (!seen.has(value as Item)) {
            seen.add(value as Item);
            spots.push({ item: value as Item, drop: () => holder.splice(holder.indexOf(value), 1) });
          }
        } else walk(value);
      }
    } else if (holder && typeof holder === 'object') {
      for (const [key, value] of Object.entries(holder as Record<string, unknown>)) {
        if (kind(value as Item)) {
          if (!seen.has(value as Item)) {
            seen.add(value as Item);
            spots.push({ item: value as Item, drop: () => delete (holder as Record<string, unknown>)[key] });
          }
        } else walk(value);
      }
    }
  };
  const rest = save as unknown as Record<string, unknown>;
  for (const place of ['essences', 'uniques', 'charmsByClass', 'equippedByClass', 'weaponSets', 'mercs', 'inventoryByClass', 'stashTabs']) walk(rest[place]);
  return spots;
}

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/**
 * `want` essences of `base` taken off a copy of `save` (HOR-8171): stack `id` first, down to `made` (what the replay
 * made of it) at most, then her other stacks of the kind (spotsOf's order) for what's still owed, the forged essences
 * having moved, split or joined another stack, or been spent; never a stack in `keep`, one exactly as the replay made it.
 * An emptied stack goes. What was taken from each stack, and how many were found nowhere (`short`: spent at the Forge,
 * sold, or gone with a run).
 */
export function takeEssences(save: Save, cls: ClassName, take: { base: string; id: string; made: number; want: number; keep?: readonly string[] }): { save: Save; taken: TakenStack[]; short: number } {
  const out = copy(save);
  const spots = spotsOf(out, cls, take.base).filter((s) => s.item.id === take.id || !take.keep?.includes(s.item.id));
  const first = spots.findIndex((s) => s.item.id === take.id);
  const order = first >= 0 ? [spots[first], ...spots.filter((_, i) => i !== first)] : spots;
  let left = Math.max(0, take.want);
  const taken: TakenStack[] = [];
  for (const spot of order) {
    if (left <= 0) break;
    const count = stackCount(spot.item);
    // The claimed stack comes back to what the replay made, at most; any other stack gives what's still owed.
    const most = spot.item.id === take.id ? Math.max(0, count - Math.max(0, take.made)) : count;
    const n = Math.min(left, most);
    if (n <= 0) continue;
    taken.push({ id: spot.item.id, count: n, item: copy(spot.item) as unknown as Record<string, unknown> });
    if (n >= count) spot.drop();
    else setCount(spot.item, count - n);
    left -= n;
  }
  return { save: out, taken, short: left };
}

/**
 * What `takeEssences` took, given back on a copy of `save` (HOR-8171): onto each stack where it still lies, to STACK_MOST;
 * then into the save's count (HOR-8315), onto its stacks of the kind first, then as a new stack (its old id where the
 * save no longer holds it). On a save from before the count, onto her stacks in her inventory and stash, then her
 * inventory's first room, else her stash's. What found no room comes back in `left` (never, into the count).
 */
export function giveEssencesBack(save: Save, cls: ClassName, taken: readonly TakenStack[]): { save: Save; left: TakenStack[] } {
  const out = copy(save);
  const left: TakenStack[] = [];
  const grids: [Item[], typeof INVENTORY][] = [
    [(out.inventoryByClass[cls] ??= []), INVENTORY],
    [(out.stashTabs[cls] ??= []), STASH],
    ...SHARED_TABS.map((tab) => [(out.stashTabs[tab] ??= []), STASH] as [Item[], typeof STASH]),
  ];
  for (const back of taken) {
    const base = String(back.item.base ?? '');
    let n = back.count;
    const there = spotsOf(out, cls, base).find((s) => s.item.id === back.id);
    if (there) {
      const put = Math.min(n, STACK_MOST - stackCount(there.item));
      if (put > 0) setCount(there.item, stackCount(there.item) + put);
      n -= put;
    }
    if (n <= 0) continue;
    const stack = { ...copy(back.item), id: freeId(out, back.id) } as unknown as Item;
    delete stack.at;
    setCount(stack, n);
    // Into the save's count (HOR-8315, essences.ts intoCount), which always has room: onto its stacks of the kind first,
    // then a stack of its own. A save from before the count (a refusal's copy older than its migration, never online
    // once the server has moved it) has her grids instead: onto their stacks, then the first with room.
    if (!isNumber(out.version) || out.version >= ESSENCE_COUNT_VERSION) {
      intoCount(out, stack);
      continue;
    }
    let rest = n;
    for (const [list] of grids) if (rest > 0) rest = fillStacks(list, stack);
    if (rest > 0) for (const [list, size] of grids) if (rest > 0 && stow(list, [stack], size)) rest = 0;
    if (rest > 0) left.push({ ...back, count: rest });
  }
  return { save: out, left };
}

/** `id` where no item of the save holds it, else the same id with its last character changed till none does. */
function freeId(save: Save, id: string): string {
  const held = itemsOf(save);
  if (!held.has(id)) return id;
  const abc = '0123456789abcdefghijklmnopqrstuvwxyz';
  for (const c of abc) {
    const other = `${id.slice(0, -1)}${c}`;
    if (!held.has(other)) return other;
  }
  return `${id.slice(0, -2)}zz`;
}
