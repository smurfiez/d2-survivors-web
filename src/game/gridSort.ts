// Feature #11 (QoL): pure 2D packing for the inventory, stash and Charms grids. `sort` orders by rarity then
// category, `compact` only removes dead cells by packing largest items first, and the Charms window gets D2's own
// column packing (Grand + Small, Large + Large). Input items and their `at` are never touched here: a fresh plan
// Map of id -> cell is returned, and applyGridSort is the only writer.
import type { Cell, GridSize } from './itemGrid.ts';
import { itemSize, type Item, type ItemRarity } from './items.ts';

export type SortMode = 'sort' | 'compact';

/** Rarest first: crafted, unique, runeword, set, rare, magic, normal (Feature #11 contract). */
export const RARITY_ORDER: Record<ItemRarity, number> = {
  crafted: 0,
  unique: 1,
  runeword: 2,
  set: 3,
  rare: 4,
  magic: 5,
  normal: 6,
};

const CATEGORY_ORDER = [
  'weapon',
  'armor',
  'helm',
  'shield',
  'belt',
  'gloves',
  'boots',
  'ring',
  'amulet',
  'quiver',
  'charm',
  'jewel',
  'other',
] as const;

type SortCategory = (typeof CATEGORY_ORDER)[number];

/** `Item.type` values to the contract's sort categories: `head` is helm, `body` is armor, rest are other. */
const CATEGORY_OF: Record<Item['type'], SortCategory> = {
  weapon: 'weapon',
  body: 'armor',
  head: 'helm',
  shield: 'shield',
  belt: 'belt',
  gloves: 'gloves',
  boots: 'boots',
  ring: 'ring',
  amulet: 'amulet',
  quiver: 'quiver',
  charm: 'charm',
  jewel: 'jewel',
  essence: 'other',
  quest: 'other',
};

interface Entry {
  item: Item;
  w: number;
  h: number;
  area: number;
  category: number;
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const compareNum = (a: number, b: number) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * A Grand Charm skiller: D2's skilltab mod, which this game spells `skilltab<N>` (classes/trees.ts). Also accepts
 * the `tree:*` spelling the Feature #11 contract names.
 */
const isSkiller = (item: Item) =>
  item.mods.some((mod) => mod.stat.startsWith('skilltab') || mod.stat.startsWith('tree:'));

/** Charms within one size group: rarity, then skiller, then name, then id. */
function compareCharms(a: Entry, b: Entry): number {
  return (
    RARITY_ORDER[a.item.rarity] - RARITY_ORDER[b.item.rarity] ||
    Number(isSkiller(b.item)) - Number(isSkiller(a.item)) ||
    compareText(a.item.name, b.item.name) ||
    compareText(a.item.id, b.item.id)
  );
}

/** `sort` order: rarity, category, area descending, height descending, name, id. */
function compareSort(a: Entry, b: Entry): number {
  return (
    RARITY_ORDER[a.item.rarity] - RARITY_ORDER[b.item.rarity] ||
    a.category - b.category ||
    b.area - a.area ||
    b.h - a.h ||
    compareText(a.item.name, b.item.name) ||
    compareText(a.item.id, b.item.id)
  );
}

/** Fallback / compact area order: area, height, width descending, then id. */
function compareArea(a: Entry, b: Entry): number {
  return b.area - a.area || b.h - a.h || b.w - a.w || compareText(a.item.id, b.item.id);
}

/** `compact` order: area, height, width, existing x, existing y, id; items without a cell go last. */
function compareCompact(a: Entry, b: Entry): number {
  const at = (entry: Entry, axis: 'x' | 'y') => entry.item.at?.[axis] ?? Number.POSITIVE_INFINITY;
  return (
    b.area - a.area ||
    b.h - a.h ||
    b.w - a.w ||
    compareNum(at(a, 'x'), at(b, 'x')) ||
    compareNum(at(a, 'y'), at(b, 'y')) ||
    compareText(a.item.id, b.item.id)
  );
}

function emptyCells({ columns, rows }: GridSize): boolean[][] {
  return Array.from({ length: rows }, () => new Array<boolean>(columns).fill(false));
}

function fitsAt(used: boolean[][], w: number, h: number, x: number, y: number): boolean {
  const rows = used.length;
  const columns = used[0]?.length ?? 0;
  if (x < 0 || y < 0 || x + w > columns || y + h > rows) return false;
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (used[j][i]) return false;
  return true;
}

function occupy(used: boolean[][], w: number, h: number, cell: Cell) {
  for (let y = cell.y; y < cell.y + h; y++) for (let x = cell.x; x < cell.x + w; x++) used[y][x] = true;
}

/**
 * D2's auto-placement scan: down each column left to right, then the next column (`x = 0..columns-w`, `y = 0..rows-h`),
 * matching itemGrid.ts firstFree. Deterministic and top-to-bottom within a column.
 */
function firstFree(used: boolean[][], w: number, h: number): Cell | null {
  const rows = used.length;
  const columns = used[0]?.length ?? 0;
  for (let x = 0; x <= columns - w; x++) {
    for (let y = 0; y <= rows - h; y++) {
      if (fitsAt(used, w, h, x, y)) return { x, y };
    }
  }
  return null;
}

/** Places `order` one by one into the first free D2 cell; null if any finds no room. */
function packOrdered(order: readonly Entry[], size: GridSize): Map<string, Cell> | null {
  const used = emptyCells(size);
  const plan = new Map<string, Cell>();
  for (const entry of order) {
    const cell = firstFree(used, entry.w, entry.h);
    if (!cell) return null;
    occupy(used, entry.w, entry.h, cell);
    plan.set(entry.item.id, cell);
  }
  return plan;
}

/**
 * Charms window (8×4): Grand (1×3) + Small (1×1) fills a 4-tall column at y=0 and y=rows-1 first, then two Large
 * (1×2) fill a column at y=0 and y=rows-2, then whatever is left packs left-to-right through firstFree. Each size
 * group is sorted rarity -> skiller -> name -> id.
 */
function packCharms(entries: readonly Entry[], size: GridSize): Map<string, Cell> | null {
  const used = emptyCells(size);
  const plan = new Map<string, Cell>();
  const place = (entry: Entry, cell: Cell) => {
    occupy(used, entry.w, entry.h, cell);
    plan.set(entry.item.id, cell);
  };

  const grand: Entry[] = [];
  const large: Entry[] = [];
  const small: Entry[] = [];
  const other: Entry[] = [];
  for (const entry of entries) {
    if (entry.w === 1 && entry.h === 3) grand.push(entry);
    else if (entry.w === 1 && entry.h === 2) large.push(entry);
    else if (entry.w === 1 && entry.h === 1) small.push(entry);
    else other.push(entry);
  }
  grand.sort(compareCharms);
  large.sort(compareCharms);
  small.sort(compareCharms);
  other.sort(compareArea);

  let gi = 0;
  let li = 0;
  let si = 0;

  if (size.rows >= 4) {
    // Grand (y=0) + Small (y=rows-1): one full column each pair, 24+8=32 on 8×4 when 8 of each.
    while (gi < grand.length && si < small.length) {
      let paired = false;
      for (let x = 0; x < size.columns; x++) {
        if (fitsAt(used, 1, 3, x, 0) && fitsAt(used, 1, 1, x, size.rows - 1)) {
          place(grand[gi++], { x, y: 0 });
          place(small[si++], { x, y: size.rows - 1 });
          paired = true;
          break;
        }
      }
      if (!paired) break;
    }
    // Two Large charms fill one column: y=0 and y=rows-2 (y=2 on a 4-tall window).
    while (li + 1 < large.length) {
      let paired = false;
      for (let x = 0; x < size.columns; x++) {
        if (fitsAt(used, 1, 2, x, 0) && fitsAt(used, 1, 2, x, size.rows - 2)) {
          place(large[li++], { x, y: 0 });
          place(large[li++], { x, y: size.rows - 2 });
          paired = true;
          break;
        }
      }
      if (!paired) break;
    }
  }

  const remaining =
    size.rows >= 4
      ? [...grand.slice(gi), ...large.slice(li), ...small.slice(si), ...other]
      : [...grand, ...large, ...small, ...other];
  for (const entry of remaining) {
    const cell = firstFree(used, entry.w, entry.h);
    if (!cell) return null;
    place(entry, cell);
  }
  return plan;
}

/**
 * A non-overlapping cell for every item inside `size`, keyed by item id, or null if they cannot all be packed.
 * Never mutates the input items or their `at`.
 */
export function sortGridPlan(
  items: readonly Item[],
  size: GridSize,
  mode: SortMode,
  isCharms = false,
): Map<string, Cell> | null {
  if (
    mode !== 'sort' &&
    mode !== 'compact' ||
    !Number.isInteger(size.columns) ||
    !Number.isInteger(size.rows) ||
    size.columns < 0 ||
    size.rows < 0
  ) {
    return null;
  }

  const seen = new Set<string>();
  const entries: Entry[] = [];
  for (const item of items) {
    if (seen.has(item.id)) return null;
    seen.add(item.id);
    const [w, h] = itemSize(item);
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1) return null;
    entries.push({
      item,
      w,
      h,
      area: w * h,
      category: CATEGORY_ORDER.indexOf(CATEGORY_OF[item.type] ?? 'other'),
    });
  }

  if (isCharms) return packCharms(entries, size);

  if (mode === 'sort') {
    const sorted = [...entries].sort(compareSort);
    const plan = packOrdered(sorted, size);
    if (plan) return plan;
    // Category order can fragment space around a late larger item; pure area-descending retry packs it.
    return packOrdered([...entries].sort(compareArea), size);
  }

  return packOrdered([...entries].sort(compareCompact), size);
}

/**
 * Writes the plan's cells onto `items` when it fits and moves anything; false if unpackable or every item already
 * sits exactly where the plan puts it (so a second call is a no-op). All-or-nothing: items are only written after
 * every id has a plan cell.
 */
export function applyGridSort(items: Item[], size: GridSize, mode: SortMode, isCharms = false): boolean {
  const plan = sortGridPlan(items, size, mode, isCharms);
  if (!plan) return false;

  for (const item of items) {
    if (!plan.has(item.id)) return false;
  }

  let changed = false;
  for (const item of items) {
    const cell = plan.get(item.id)!;
    if (!item.at || item.at.x !== cell.x || item.at.y !== cell.y) {
      changed = true;
      break;
    }
  }
  if (!changed) return false;

  for (const item of items) item.at = plan.get(item.id)!;
  return true;
}
