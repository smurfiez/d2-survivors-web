// D2's inventory and stash grids (HOR-181). Each item keeps the cell it was put down in (Item.at), as a D2 item keeps
// its column and row; the hand (the cursor) carries one item at a time between the grids and the paper doll.
import { INVENTORY_COLS, INVENTORY_ROWS, itemSize, STASH_COLS, STASH_ROWS, type EquipSlot, type Item } from './items.ts';
import type { GearOwner } from './paperDoll.ts';

export interface Cell {
  x: number;
  y: number;
}

/** An item and its cell on a grid. */
export interface Placement extends Cell {
  item: Item;
}

export interface GridSize {
  columns: number;
  rows: number;
}

/** Each hero's own inventory, D2's 10×4, and each tab of the stash, D2R's 10×10 (HOR-405). */
export const INVENTORY: GridSize = { columns: INVENTORY_COLS, rows: INVENTORY_ROWS };
export const STASH: GridSize = { columns: STASH_COLS, rows: STASH_ROWS };
/**
 * Each hero's Charms window (HOR-1367), where a charm counts: 8 wide and 4 tall, 32 cells of D2's 40-cell inventory.
 * Eight Grand Charms and eight Small, or thirty-two Small, and every column takes a Grand Charm. It was the owner's 5×4
 * till HOR-9458, when D2R's Sunder Charms came in and the owner left the new size to me: three more columns, room for
 * three Sunders beside a full 5×4's charms, still short of D2's whole inventory.
 */
export const CHARMS: GridSize = { columns: 8, rows: 4 };
/** The one stash every hero shared before HOR-405, D2 1.14's 6×8: an old save's lies as it did, in the first shared tab. */
export const LEGACY_STASH: GridSize = { columns: 6, rows: 8 };

/**
 * The stash's shared tabs, beside each hero's personal one: D2R's three (HOR-405), six since HOR-7065 (the owner's call,
 * 8 Nov), each still 10×12. An old save's three lie where they were, the three new ones empty.
 */
export const SHARED_TABS = ['shared1', 'shared2', 'shared3', 'shared4', 'shared5', 'shared6'] as const;
/** The shared tabs HOR-7065 added, which a build before it drops (meta.ts DROPPED_BELOW). */
export const NEW_SHARED_TABS: readonly SharedTab[] = ['shared4', 'shared5', 'shared6'];
export type SharedTab = (typeof SHARED_TABS)[number];
/** The Gems tab (2027-01-02): an account-wide tab of jewels alone, between the shared tabs and Uniques. */
export const GEMS_TAB = 'gems' as const;
/** A tab of the stash as a hero sees it: its own personal tab, one every hero shares, or the Gems tab. */
export type StashTab = 'personal' | SharedTab | typeof GEMS_TAB;
export const STASH_TABS: readonly StashTab[] = ['personal', ...SHARED_TABS, GEMS_TAB];

export function isStashTab(value: unknown): value is StashTab {
  return STASH_TABS.includes(value as StashTab);
}

/** Whether `item` may lie on stash tab `tab`: the Gems tab takes jewels alone. */
export const stashTabAccepts = (tab: StashTab, item: Pick<Item, 'type'>): boolean => !(tab === GEMS_TAB && item.type !== 'jewel');

/**
 * A page of the stash on screen: one of its tabs' grids, or the Uniques tab (HOR-846, uniquesTab.ts), a place for each of
 * D2's uniques rather than a grid, after the shared tabs.
 */
export type StashPage = StashTab | 'uniques';
export const STASH_PAGES: readonly StashPage[] = [...STASH_TABS, 'uniques'];

/** A page of a D2 store panel (buysell.dc6): Charsi's wares, her gamble, or what was sold to her (HOR-261). */
export const STORE_PAGE: GridSize = { columns: 10, rows: 10 };

/** The hero's inventory, her Charms window (HOR-1367), or a tab of the stash: a hero's personal tab is that hero's own (Held.cls). */
export type GridName = 'inventory' | 'charms' | StashTab;

/**
 * Where the item in hand was picked up from: a grid's cell, a slot of a paper doll, the hero's (no `owner`, as every
 * save before HOR-1690 has it) or `owner`'s (paperDoll.ts), or its place on the stash's Uniques tab (HOR-846).
 */
/**
 * Where an item in hand came from: a grid's cell, a paper doll's slot, the Uniques tab (HOR-846), or the essences' count
 * (HOR-8315, essences.ts: Larzuk's Essence lifted off it to use), where it goes back put down anywhere but an item.
 */
export type Origin = ({ grid: GridName } & Cell) | { slot: EquipSlot; owner?: GearOwner } | { uniques: true } | { essences: true };

/** Whether an item in hand came from the stash: one of its tabs, or the Uniques tab. */
export function fromStash(origin: Origin) {
  return 'uniques' in origin || ('grid' in origin && isStashTab(origin.grid));
}

/**
 * The grid as it lies: each item with a cell of its own keeps it, and the rest (a save from before HOR-181, a drop
 * just picked up, a cell another item has since taken) take the first free cell, column by column as D2 auto-places,
 * and keep it from then on. `fits` is false if something found no room: it waits, unshown, until there's some.
 */
export function settle(items: Item[], size: GridSize) {
  const used = emptyGrid(size);
  const placements: Placement[] = [];
  const waiting: Item[] = [];
  for (const item of items) {
    if (item.at && isFree(used, item, item.at)) {
      occupy(used, item, item.at);
      placements.push({ item, ...item.at });
    } else waiting.push(item);
  }
  let fits = true;
  for (const item of waiting) {
    const spot = firstFree(used, item);
    if (!spot) {
      delete item.at;
      fits = false;
      continue;
    }
    item.at = spot;
    occupy(used, item, spot);
    placements.push({ item, ...spot });
  }
  return { placements, fits };
}

/**
 * Whether `items` lie on the grid as a save from outside the game gives them (HOR-405): each with a cell inside the grid,
 * no two on the same cell, and each without one finding room, which it takes. False at the first that doesn't.
 */
export function laysOut(items: Item[], size: GridSize): boolean {
  const used = emptyGrid(size);
  const loose = items.filter((item) => !item.at);
  for (const item of items) {
    if (!item.at) continue;
    if (!isFree(used, item, item.at)) return false;
    occupy(used, item, item.at);
  }
  for (const item of loose) {
    const spot = firstFree(used, item);
    if (!spot) return false;
    item.at = spot;
    occupy(used, item, spot);
  }
  return true;
}

/** The first free cell for `item` among the grid's items (less itself, if it's one of them), or null with no room. */
export function roomFor(items: Item[], item: Item, size: GridSize): Cell | null {
  return firstFree(occupied(items, size, item), item);
}

/**
 * What putting `item` down at `cell` does, as D2's hand: it goes down on free cells, or on exactly one item, which
 * comes up into the hand in its place (`swap`). Over two or more items, or past the grid's edge, it doesn't go down.
 */
export function dropAt(items: Item[], item: Item, cell: Cell, size: GridSize): { fits: false } | { fits: true; swap: Item | null } {
  const [w, h] = itemSize(item);
  if (!inside(size, cell, w, h)) return { fits: false };
  const under = settle(items, size).placements.filter((p) => p.item !== item && overlaps(p, itemSize(p.item), cell, [w, h]));
  if (under.length > 1) return { fits: false };
  return { fits: true, swap: under[0]?.item ?? null };
}

/**
 * The cell the hand puts `item` down at, the pointer at (`fx`, `fy`) in cells from the grid's top-left: D2 centres the
 * item on the hand, so it covers the cells nearest it, and keeps it inside the grid while the hand is over it.
 */
export function cellUnder(fx: number, fy: number, item: Item, size: GridSize): Cell {
  const [w, h] = itemSize(item);
  const clamp = (n: number, room: number) => Math.max(0, Math.min(room, n));
  return { x: clamp(roundHalfUp(fx - w / 2), size.columns - w), y: clamp(roundHalfUp(fy - h / 2), size.rows - h) };
}

/**
 * Halves round up, as Math.round's do, and so do values a hair short of one (HOR-8949): the pad's cursor presses at a
 * cell's very centre, which for an item 2 cells wide or tall is the half itself, and the screen's fractional pixels
 * (Windows' display scaling, a panel's zoom) put it a millionth short of it as often as not.
 */
function roundHalfUp(n: number) {
  return Math.floor(n + 0.5 + 1e-6);
}

/**
 * Where (`at`, in pixels from the grid's edge) falls in cells along one side `length` long, its `count` cells `gap`
 * apart (style.css: the inventory's 2 px): the cell's index and how far into it, 0 to 1, a gap at its cell's end.
 */
function alongCells(at: number, length: number, count: number, gap: number) {
  const pitch = (length + gap) / count;
  const cell = pitch - gap;
  const index = Math.min(count - 1, Math.floor(at / pitch));
  return index + Math.min(1, (at - index * pitch) / cell);
}

/**
 * The cell the hand puts `item` down at with the pointer at (`x`, `y`) on the screen, the grid's box there being `box`
 * (screenRect.ts: as pointer events see it, HOR-3701), its cells `gap` apart on the screen, or null off the grid. Read
 * through the cells and their gaps (HOR-8949): read as if the cells filled the box, a cell's centre in the grid's
 * top-left half fell short of its middle, and the pad, which presses there, put an item 2 cells wide or tall down a
 * cell left and up.
 */
export function cellAtPoint(
  box: { left: number; top: number; right: number; bottom: number; width: number; height: number },
  item: Item,
  size: GridSize,
  x: number,
  y: number,
  gap: { x: number; y: number } = { x: 0, y: 0 },
): Cell | null {
  if (box.width === 0 || x < box.left || x >= box.right || y < box.top || y >= box.bottom) return null;
  return cellUnder(alongCells(x - box.left, box.width, size.columns, gap.x), alongCells(y - box.top, box.height, size.rows, gap.y), item, size);
}

/** Puts `item` down at `cell` in the grid's list. */
export function put(items: Item[], item: Item, cell: Cell) {
  item.at = { x: cell.x, y: cell.y };
  items.push(item);
}

/** Takes `item` out of the grid's list (it keeps no cell once out); false if it wasn't there. */
export function lift(items: Item[], item: Item) {
  const i = items.indexOf(item);
  if (i < 0) return false;
  items.splice(i, 1);
  delete item.at;
  return true;
}

/**
 * Puts each of `incoming` into the grid, at `prefer` when it fits there (gear taken off goes where the item that
 * replaced it lay), else at the first free cell. All of them or none: false, and nothing moved, if one has no room.
 */
export function stow(items: Item[], incoming: Item[], size: GridSize, prefer?: Cell) {
  const used = occupied(items, size);
  const spots: Cell[] = [];
  for (const item of incoming) {
    const spot = prefer && isFree(used, item, prefer) ? prefer : firstFree(used, item);
    if (!spot) return false;
    occupy(used, item, spot);
    spots.push(spot);
  }
  incoming.forEach((item, i) => put(items, item, spots[i]));
  return true;
}

/**
 * Lays wares out as a D2 store fills its page: each in the first free spot, row by row from the top left; null for one
 * with no room left. `sizes` are each ware's [columns, rows].
 */
export function packRows(sizes: [number, number][], size: GridSize = STORE_PAGE): (Cell | null)[] {
  const used = emptyGrid(size);
  return sizes.map(([w, h]) => {
    for (let y = 0; y + h <= size.rows; y++) {
      for (let x = 0; x + w <= size.columns; x++) {
        let free = true;
        for (let j = 0; j < h && free; j++) for (let i = 0; i < w && free; i++) free = !used[y + j][x + i];
        if (!free) continue;
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) used[y + j][x + i] = true;
        return { x, y };
      }
    }
    return null;
  });
}

/** The grid's cells its items take, less `except`'s. */
function occupied(items: Item[], size: GridSize, except?: Item) {
  const used = emptyGrid(size);
  for (const p of settle(items, size).placements) if (p.item !== except) occupy(used, p.item, p);
  return used;
}

function emptyGrid({ columns, rows }: GridSize) {
  return Array.from({ length: rows }, () => new Array<boolean>(columns).fill(false));
}

function inside(size: GridSize, { x, y }: Cell, w: number, h: number) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x + w <= size.columns && y + h <= size.rows;
}

function isFree(used: boolean[][], item: Item, cell: Cell) {
  const [w, h] = itemSize(item);
  if (!inside({ columns: used[0].length, rows: used.length }, cell, w, h)) return false;
  for (let y = cell.y; y < cell.y + h; y++) for (let x = cell.x; x < cell.x + w; x++) if (used[y][x]) return false;
  return true;
}

function occupy(used: boolean[][], item: Item, cell: Cell) {
  const [w, h] = itemSize(item);
  for (let y = cell.y; y < cell.y + h; y++) for (let x = cell.x; x < cell.x + w; x++) used[y][x] = true;
}

/** D2's auto-placement: down the first column, then the next. */
function firstFree(used: boolean[][], item: Item): Cell | null {
  const [w, h] = itemSize(item);
  for (let x = 0; x <= used[0].length - w; x++) {
    for (let y = 0; y <= used.length - h; y++) if (isFree(used, item, { x, y })) return { x, y };
  }
  return null;
}

function overlaps(a: Cell, [aw, ah]: [number, number], b: Cell, [bw, bh]: [number, number]) {
  return a.x < b.x + bw && b.x < a.x + aw && a.y < b.y + bh && b.y < a.y + ah;
}
