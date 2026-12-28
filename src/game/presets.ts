/**
 * Where D2's preset rooms lie (HOR-221): the Fallen camps, cottages, desert ruins, Kurast huts and Arreat farmsteads
 * that tools/extract-scenery.ts cuts from lvlprest.txt's DS1 files. D2 builds its outdoor levels as a grid of such
 * rooms over open ground; here the endless ground is cut into square plots of PLOT tiles, and a plot holds one room
 * now and then (the set's chance), somewhere inside it, so rooms never touch and lie as landmarks a few screens apart.
 * Everything follows from a hash of the plot, so the land stays put as you walk.
 *
 * World and tile coordinates are D2's: tile (tx, ty)'s centre is at ((tx - ty) * 80, (tx + ty) * 40).
 */

/** A plot's side, in tiles: rooms are at most PLOT - 2 cells across, so a tile's margin stays open round each. */
export const PLOT = 20;
/** No room comes within this many tiles of where a run starts (world 0, 0), so it opens on open ground. */
export const START_CLEAR = 6;

/** What placing needs to know of a set's rooms: their size in cells, and how often each is chosen. */
export interface RoomSize {
  width: number;
  height: number;
  weight: number;
}

export interface RoomPlan {
  /** Chance a plot holds a room. */
  chance: number;
  /** The set's own salt, so two areas don't put their rooms in the same plots. */
  seed: number;
  rooms: RoomSize[];
}

/** A room laid in a plot: which one, and the tile its first cell is on. */
export interface Site {
  room: number;
  tx: number;
  ty: number;
}

export const toTile = (x: number, y: number) => ({ tx: (x / 80 + y / 40) / 2, ty: (y / 40 - x / 80) / 2 });
export const toWorld = (tx: number, ty: number) => ({ x: (tx - ty) * 80, y: (tx + ty) * 40 });

/** The room a plot holds in a plan, if any. */
export function siteOf(plan: RoomPlan, px: number, py: number): Site | null {
  if (plan.rooms.length === 0 || hash(px, py, plan.seed) >= plan.chance) return null;
  const total = plan.rooms.reduce((n, r) => n + r.weight, 0);
  let roll = hash(px, py, plan.seed + 1) * total;
  let room = 0;
  while (room < plan.rooms.length - 1 && (roll -= plan.rooms[room].weight) >= 0) room++;
  const { width, height } = plan.rooms[room];
  // Anywhere inside the plot that leaves it a tile's margin.
  const slackX = Math.max(0, PLOT - 2 - width);
  const slackY = Math.max(0, PLOT - 2 - height);
  const tx = px * PLOT + 1 + Math.floor(hash(px, py, plan.seed + 2) * (slackX + 1));
  const ty = py * PLOT + 1 + Math.floor(hash(px, py, plan.seed + 3) * (slackY + 1));
  // Not over the start: the room's tiles, START_CLEAR around, would take in tile (0, 0).
  if (tx - START_CLEAR <= 0 && 0 < tx + width + START_CLEAR && ty - START_CLEAR <= 0 && 0 < ty + height + START_CLEAR) return null;
  return { room, tx, ty };
}

/** The plot a world point is in. */
export function plotAt(x: number, y: number) {
  const { tx, ty } = toTile(x, y);
  return { px: Math.floor(tx / PLOT), py: Math.floor(ty / PLOT) };
}

/** The plots a world rectangle reaches into (its corners' tiles, as the grid lies diagonally across the screen). */
export function plotsIn(x0: number, y0: number, x1: number, y1: number) {
  const corners = [toTile(x0, y0), toTile(x1, y0), toTile(x0, y1), toTile(x1, y1)];
  const tx = corners.map((c) => c.tx);
  const ty = corners.map((c) => c.ty);
  return {
    px0: Math.floor(Math.min(...tx) / PLOT),
    px1: Math.floor(Math.max(...tx) / PLOT),
    py0: Math.floor(Math.min(...ty) / PLOT),
    py1: Math.floor(Math.max(...ty) / PLOT),
  };
}

/** Whether a world point lies on a room of the plan (or within `pad` tiles of one). */
export function onRoom(plan: RoomPlan, x: number, y: number, pad = 0) {
  const { tx, ty } = toTile(x, y);
  // A room lies inside its plot, but the margin round it may reach over into the next.
  for (let px = Math.floor((tx - pad) / PLOT); px <= Math.floor((tx + pad) / PLOT); px++) {
    for (let py = Math.floor((ty - pad) / PLOT); py <= Math.floor((ty + pad) / PLOT); py++) {
      const site = siteOf(plan, px, py);
      if (!site) continue;
      const { width, height } = plan.rooms[site.room];
      // A cell's diamond reaches half a tile either way of its centre.
      if (tx >= site.tx - 0.5 - pad && tx < site.tx + width - 0.5 + pad && ty >= site.ty - 0.5 - pad && ty < site.ty + height - 0.5 + pad) return true;
    }
  }
  return false;
}

/** A well-mixed value in [0, 1) for a plot and salt. */
export function hash(x: number, y: number, salt: number) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(salt, 0x2545f491);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}
