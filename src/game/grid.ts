/** Uniform spatial hash for broad-phase queries. Rebuilt every frame. */
export class SpatialGrid<T extends { x: number; y: number }> {
  readonly cellSize: number;
  /** The cells near the origin (|cx|, |cy| < NEAR), by a small integer key (nearKey): V8 hashes it without a heap number. */
  private cells = new Map<number, T[]>();
  /** Any other cell, by cellKey as the grid always keyed them (HOR-8382): the same cells, the same lists. */
  private far = new Map<number, T[]>();
  private spare: T[][] = [];
  /**
   * The near cells' lists laid out as a table over the box they fill, read by a query with no hashing (HOR-8382): the
   * same lists as `cells`, made at a query after the last insert. Null while it's to be made again; `undefined` slots
   * are cells with no list. `wide` false: the box is too big to lay out, and queries read `cells`.
   */
  private table: (T[] | undefined)[] | null = null;
  private wide = false;
  private x0 = 0;
  private y0 = 0;
  private x1 = -1;
  private y1 = -1;
  private h = 0;

  constructor(cellSize: number) {
    this.cellSize = cellSize;
  }

  clear() {
    for (const cells of [this.cells, this.far]) {
      for (const list of cells.values()) {
        list.length = 0;
        this.spare.push(list);
      }
      cells.clear();
    }
    this.table = null;
  }

  insert(item: T) {
    const cx = Math.floor(item.x / this.cellSize);
    const cy = Math.floor(item.y / this.cellSize);
    const near = nearKey(cx, cy);
    const cells = near === null ? this.far : this.cells;
    const key = near ?? cellKey(cx, cy);
    let list = cells.get(key);
    if (!list) {
      list = this.spare.pop() ?? [];
      cells.set(key, list);
    }
    list.push(item);
    this.table = null;
  }

  /** Calls `fn` for every item in the cells the circle touches. Callers do the exact distance test. */
  query(x: number, y: number, r: number, fn: (item: T) => void) {
    const size = this.cellSize;
    const x0 = Math.floor((x - r) / size);
    const x1 = Math.floor((x + r) / size);
    const y0 = Math.floor((y - r) / size);
    const y1 = Math.floor((y + r) / size);
    if (!this.table) this.lay();
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const list = this.listAt(cx, cy);
        if (list) for (const item of list) fn(item);
      }
    }
  }

  /**
   * The lists of the cells the circle touches, into `out` from its start, in the order `query` meets them: how many.
   * For a caller's own loop over them (HOR-9403: a monster's separation, run for every monster every tick, where
   * `query`'s call of `fn`, shared with every other search, is one V8 can't inline). Read before the next insert or
   * clear; `out` is the caller's, so a search inside the loop takes nothing from it.
   */
  listsNear(x: number, y: number, r: number, out: T[][]): number {
    const size = this.cellSize;
    const x0 = Math.floor((x - r) / size);
    const x1 = Math.floor((x + r) / size);
    const y0 = Math.floor((y - r) / size);
    const y1 = Math.floor((y + r) / size);
    if (!this.table) this.lay();
    let n = 0;
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const list = this.listAt(cx, cy);
        if (list) out[n++] = list;
      }
    }
    return n;
  }

  /** Cell (cx, cy)'s list, or undefined for none: the table laid. */
  private listAt(cx: number, cy: number): T[] | undefined {
    if (!this.wide && cx > -NEAR && cx < NEAR && cy > -NEAR && cy < NEAR) {
      // A near cell: in the table's box, or no list (every near cell with one is in it).
      return cx >= this.x0 && cx <= this.x1 && cy >= this.y0 && cy <= this.y1 ? this.table![(cx - this.x0) * this.h + (cy - this.y0)] : undefined;
    }
    const near = nearKey(cx, cy);
    return near === null ? this.far.get(cellKey(cx, cy)) : this.cells.get(near);
  }

  /** The near cells' table, over the box their lists fill (`wide` where that box is past TABLE_MOST cells). */
  private lay() {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const key of this.cells.keys()) {
      const cx = Math.floor(key / 0x8000) - NEAR;
      const cy = (key % 0x8000) - NEAR;
      if (cx < x0) x0 = cx;
      if (cx > x1) x1 = cx;
      if (cy < y0) y0 = cy;
      if (cy > y1) y1 = cy;
    }
    const h = y1 - y0 + 1;
    this.wide = this.cells.size > 0 && (x1 - x0 + 1) * h > TABLE_MOST;
    const table: (T[] | undefined)[] = [];
    if (this.cells.size === 0 || this.wide) {
      // Nothing near (x1 < x0: no cell in the box), or read from `cells`.
      this.x0 = this.y0 = 0;
      this.x1 = this.y1 = -1;
      this.h = 0;
    } else {
      this.x0 = x0;
      this.x1 = x1;
      this.y0 = y0;
      this.y1 = y1;
      this.h = h;
      table.length = (x1 - x0 + 1) * h;
      for (const [key, list] of this.cells) table[(Math.floor(key / 0x8000) - NEAR - x0) * h + ((key % 0x8000) - NEAR - y0)] = list;
    }
    this.table = table;
  }
}

// Packs a cell coordinate pair into one number; fine for |cx|, |cy| < 32768. What names a cell: two coordinate pairs
// with the same key share one list (beyond that range they can).
function cellKey(cx: number, cy: number) {
  return (cx + 0x8000) * 0x10000 + (cy + 0x8000);
}

/** The near cells' range: |cx|, |cy| under it, 786,432 world units at the game's 48 a cell. */
const NEAR = 0x4000;

/** The most cells a frame's table lays out (a field a few thousand units across is a few thousand cells). */
const TABLE_MOST = 1 << 16;

/**
 * The near cell (cx, cy) is, as a small integer (a Smi to V8, under 2^30), or null for any other: the cell cellKey names,
 * so a pair beyond cellKey's range that it gives a near cell's key shares that cell's list, as it always did
 * (HOR-8382: cellKey's keys pass 2^31, a heap number each, hashed as a double at every lookup).
 */
function nearKey(cx: number, cy: number): number | null {
  if (cx > -NEAR && cx < NEAR && cy > -NEAR && cy < NEAR) return (cx + NEAR) * 0x8000 + (cy + NEAR);
  const key = cellKey(cx, cy);
  if (!Number.isInteger(key)) return null;
  // Read back as cellKey's pair: its low 16 bits are cy's, the rest cx's.
  const low = key - Math.floor(key / 0x10000) * 0x10000;
  const kx = (key - low) / 0x10000 - 0x8000;
  const ky = low - 0x8000;
  return kx > -NEAR && kx < NEAR && ky > -NEAR && ky < NEAR ? (kx + NEAR) * 0x8000 + (ky + NEAR) : null;
}
