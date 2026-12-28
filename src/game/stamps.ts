/**
 * Where lvlsub.txt's stamps lie (HOR-4917): the puddles, tree stands, stones, dunes and snow patches D2 drew in its
 * editor as small sub-DS1 clumps (tools/presets.ts presetStamps). D2 cuts an outdoor level into rooms of 8×8 tiles, and
 * in each room turns each of its area's lvlsub rows on by the row's chance; a row that's on lays up to its Max stamps,
 * each a random one of its file's groups tried at up to Trials random spots inside the room, a tile in from the room's
 * top sides, laid at the first spot where every cell it covers is still untouched ground. Here the endless ground is cut
 * into the same cells of CELL tiles, and every roll comes from a hash of the cell, so the land stays put as you walk.
 *
 * Two departures: a coarse region of LEAN cells leans every row's chance up or down together, so thick stretches
 * alternate with open ground across a field that never ends; and a plan with `lane` keeps the blocking cells of its
 * stamps off a cell's last row and column as well as its first, so a lane two tiles wide runs along every cell's edge
 * and the Dark Wood's stands never wall the hero or a swarm in.
 *
 * Tile coordinates are D2's: tile (tx, ty)'s centre is at ((tx - ty) * 80, (tx + ty) * 40) in the world.
 */
import { hash } from './presets.ts';

/** A cell's side, in tiles: D2's outdoor rooms. */
export const CELL = 8;
/** A region's side, in cells: its rows' chances lean together. */
export const LEAN = 4;
/** How far a region leans a row's chance: from (1 - LEAN_SWING) to (1 + LEAN_SWING) times it. */
export const LEAN_SWING = 0.75;
/** No blocking stamp comes within this many tiles of where a run starts (world 0, 0), so it opens on open ground. */
export const START_CLEAR = 3;

/** What placing needs to know of a stamp: its box in tiles, and by cell (y * width + x) what it covers and takes. */
export interface StampShape {
  width: number;
  height: number;
  /** The cells it has a floor or a wall on: each must be untouched for it to be laid. */
  covers: number[];
  /** The cells it takes from the stamps laid after it. */
  takes: number[];
  /** The cells it blocks walking on. */
  blocks: number[];
}

/** One of an area's lvlsub.txt rows at its theme: Prob, Trials (-1: every spot, in a hashed order) and Max. */
export interface StampRow {
  chance: number;
  trials: number;
  max: number;
  stamps: StampShape[];
}

export interface StampPlan {
  rows: StampRow[];
  /** Its own salt, so two areas don't lay theirs alike. */
  seed: number;
  /** Keep a two-tile lane along every cell's edge clear of blocking stamps (the Dark Wood). */
  lane: boolean;
}

/** A stamp laid: its row, which of the row's stamps, and the tile its first cell is on. */
export interface LaidStamp {
  row: number;
  stamp: number;
  tx: number;
  ty: number;
}

/**
 * The stamps cell (cx, cy) holds in a plan, in the order they're laid. `taken(tx, ty)` says a tile is already spoken for
 * (a preset room, a path, HOR-4918's reserve): no stamp covers it.
 */
export function stampsIn(plan: StampPlan, cx: number, cy: number, taken: (tx: number, ty: number) => boolean = () => false): LaidStamp[] {
  const out: LaidStamp[] = [];
  /** The cell's tiles stamps have taken, by (x * CELL + y) inside it: a stamp ends inside its cell. */
  const used = new Set<number>();
  const lean = leanOf(plan, cx, cy);
  // Every roll from one stream, salted by the cell: the same cell lays the same stamps every time.
  let n = 0;
  const roll = () => hash(cx, cy, plan.seed + 101 * n++);
  const x0 = cx * CELL;
  const y0 = cy * CELL;
  plan.rows.forEach((row, r) => {
    // D2 rolls each row's chance before it lays any (DRLGROOMEX's substitution mask), then lays them in order.
    if (roll() * 100 >= row.chance * lean || row.stamps.length === 0) return;
    for (let k = 0; k < row.max; k++) {
      const s = Math.floor(roll() * row.stamps.length);
      const stamp = row.stamps[s];
      // Spots a tile in from the cell's top sides, so the stamp ends inside it.
      const spanX = CELL - stamp.width;
      const spanY = CELL - stamp.height;
      if (spanX < 1 || spanY < 1) continue;
      const fits = (x: number, y: number) => {
        for (const c of stamp.covers) {
          const tx = x0 + x + (c % stamp.width);
          const ty = y0 + y + Math.floor(c / stamp.width);
          if (used.has((tx - x0) * CELL + ty - y0) || taken(tx, ty)) return false;
        }
        for (const c of stamp.blocks) {
          const bx = x + (c % stamp.width);
          const by = y + Math.floor(c / stamp.width);
          if (plan.lane && (bx >= CELL - 1 || by >= CELL - 1)) return false;
          const tx = x0 + bx;
          const ty = y0 + by;
          if (Math.abs(tx) <= START_CLEAR && Math.abs(ty) <= START_CLEAR) return false;
        }
        return true;
      };
      const spots = row.trials < 0 ? shuffledSpots(spanX, spanY, roll) : Array.from({ length: row.trials }, () => [1 + Math.floor(roll() * spanX), 1 + Math.floor(roll() * spanY)]);
      const spot = spots.find(([x, y]) => fits(x, y));
      if (!spot) continue;
      const [x, y] = spot;
      for (const c of stamp.takes) used.add((x + (c % stamp.width)) * CELL + y + Math.floor(c / stamp.width));
      out.push({ row: r, stamp: s, tx: x0 + x, ty: y0 + y });
    }
  });
  return out;
}

/** How far a cell's region leans its rows' chances: a hash of the region, the same for all its cells. */
export function leanOf(plan: StampPlan, cx: number, cy: number) {
  return 1 - LEAN_SWING + 2 * LEAN_SWING * hash(Math.floor(cx / LEAN), Math.floor(cy / LEAN), plan.seed + 7);
}

/** Every spot (Trials -1), in an order shuffled by the cell's rolls. */
function shuffledSpots(spanX: number, spanY: number, roll: () => number) {
  const spots: number[][] = [];
  for (let y = 1; y <= spanY; y++) for (let x = 1; x <= spanX; x++) spots.push([x, y]);
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(roll() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  return spots;
}

/** The cell a tile is in. */
export const cellOf = (tx: number, ty: number) => ({ cx: Math.floor(tx / CELL), cy: Math.floor(ty / CELL) });

/** The cells a world rectangle reaches into (its corners' tiles, as the grid lies diagonally across the screen). */
export function cellsIn(x0: number, y0: number, x1: number, y1: number) {
  const tiles = [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1],
  ].map(([x, y]) => ({ tx: (x / 80 + y / 40) / 2, ty: (y / 40 - x / 80) / 2 }));
  return {
    cx0: Math.floor(Math.min(...tiles.map((t) => t.tx)) / CELL),
    cx1: Math.floor(Math.max(...tiles.map((t) => t.tx)) / CELL),
    cy0: Math.floor(Math.min(...tiles.map((t) => t.ty)) / CELL),
    cy1: Math.floor(Math.max(...tiles.map((t) => t.ty)) / CELL),
  };
}

/**
 * Whether cell (cx, cy)'s diamond on the screen meets a world rectangle: the nearest point of the rectangle to the
 * diamond's middle lies inside it. The window's own margins cover what stands up from it.
 */
export function cellMeets(cx: number, cy: number, x0: number, y0: number, x1: number, y1: number) {
  const mx = (cx - cy) * CELL * 80;
  const my = (cx + cy) * CELL * 40 + (CELL - 1) * 40;
  const px = Math.min(Math.max(mx, x0), x1);
  const py = Math.min(Math.max(my, y0), y1);
  return Math.abs(px - mx) / (CELL * 80) + Math.abs(py - my) / (CELL * 40) <= 1;
}

