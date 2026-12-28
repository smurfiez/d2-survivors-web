/**
 * Act I's dirt paths (HOR-4918). D2 1.14d joins an Act I wilderness level's town, exits and path-ported preset rooms
 * with paths of bare earth: it searches its grid of 8×8-tile cells round the presets for a route, puts a vertex on every
 * cell of the route a few tiles off the cell's anchor (each one turned a quarter from the last, 2-3 tiles out), draws
 * the polyline two tiles wide into a mask, and gives every masked tile the floor tile of one of 46 dirt-edge shapes by
 * which of its 8 neighbours are masked too, so the path's edges always meet the grass.
 *
 * Here the field never ends and has no exits: every room plot of presets.ts is a node (its room, or a crossing on open
 * ground), and each pair of neighbouring plots is joined or not by a hash of the pair. A route stays inside the cells
 * round its two plots, so the paths a plot holds are worked out from the plots round it alone, and join up across the
 * field in any direction. Everything follows from hashes, so the land stays put as you walk.
 *
 * Tile coordinates are D2's: tile (tx, ty)'s centre is at ((tx - ty) * 80, (tx + ty) * 40) in the world. A shape's
 * sides are named by the neighbour across them: N is (tx, ty - 1), up and right on the screen; E (tx + 1, ty), down and
 * right; S (tx, ty + 1); W (tx - 1, ty).
 */
import { hash, PLOT, siteOf, type RoomPlan } from './presets.ts';
import { CELL } from './stamps.ts';

/** Chance a pair of neighbouring plots is joined by a path. */
export const JOIN = 0.55;
/** How far a route may stray from its two plots, in cells: one ring round them. */
const SLACK = 1;
/** A step along a route, and the extra for turning (D2's search prefers straight runs). */
const STEP = 2;
const TURN = 1;
/** Plots whose paths are kept laid, and routes kept worked out, per net. */
const PLOT_CACHE = 64;
const ROUTE_CACHE = 256;
/** A cell's anchor, where a route through it runs: D2's, 3 tiles in from its top sides. */
const ANCHOR = 3;

const N = 1;
const E = 2;
const S = 4;
const W = 8;
const NE = 16;
const SE = 32;
const SW = 64;
const NW = 128;

/**
 * The DT1 sub index (main index 0 of Act I's grass, Act1/Town/Floor.dt1) of each dirt-edge shape, by which of its
 * sides and corners run on into the path. Sub 1 is bare earth; a tile alone (no side) stays grass. D2's own table lays
 * sub 42 for the four sides with the two south corners, where 42 has a grassy west side and the unused sub 27 is that
 * shape; and lays a corner-only neighbour as a side now and then. Here each shape is the one its picture is.
 */
const SHAPES: [number, number][] = [
  [N | E | S | W | NE | SE | SW | NW, 1],
  [N | E | S | W, 2],
  [N | E, 3],
  [E | S, 4],
  [N | W, 5],
  [S | W, 6],
  [E | W, 7],
  [N | S, 8],
  [N | E | S, 9],
  [N | S | W, 10],
  [E | S | W, 11],
  [N | E | W, 12],
  [E, 13],
  [S, 14],
  [N, 15],
  [W, 16],
  [E | S | W | SE | SW, 17],
  [N | E | NE, 18],
  [S | W | SW, 19],
  [N | S | W | SW | NW, 20],
  [N | W | NW, 21],
  [N | E | W | NE | NW, 22],
  [E | S | SE, 23],
  [N | E | S | NE | SE, 24],
  [N | E | S | W | NE | SE, 25],
  [N | E | S | W | SW | NW, 26],
  [N | E | S | W | SE | SW, 27],
  [N | E | S | W | NE | NW, 28],
  [N | E | S | W | NE | SW | NW, 29],
  [N | E | S | W | NE | SE | NW, 30],
  [N | E | S | W | SE | SW | NW, 31],
  [N | E | S | W | NE | SE | SW, 32],
  [N | E | S | W | SE | NW, 33],
  [N | E | S | W | NE | SW, 34],
  [N | E | W | NE, 35],
  [N | E | S | NE, 36],
  [E | S | W | SW, 37],
  [N | S | W | SW, 38],
  [N | E | W | NW, 39],
  [N | S | W | NW, 40],
  [E | S | W | SE, 41],
  [N | E | S | SE, 42],
  [N | E | S | W | SW, 43],
  [N | E | S | W | NW, 44],
  [N | E | S | W | NE, 45],
  [N | E | S | W | SE, 46],
];

/** The sub index of each shape, by its sides and corners (a corner counts only with both its sides). */
const SUB_OF = new Uint8Array(256);
for (const [shape, sub] of SHAPES) SUB_OF[shape] = sub;

/** The dirt-edge shapes' DT1 sub indexes, 1 to 46: tools/extract-tiles.ts lays them into Act I's floor atlases. */
export const PATH_SUBS = SHAPES.map(([, sub]) => sub);
/** The shapes of a straight run's two sides, along x (17, 22) and along y (24, 20): most of a path's length. */
export const PATH_RUNS = [17, 22, 24, 20];

/** The sides and corners a sub index's picture runs on into the path (0 for none: grass). */
export function shapeOf(sub: number) {
  return SHAPES.find(([, s]) => s === sub)?.[0] ?? 0;
}

/** The shape a tile of the path takes from which of its 8 neighbours are path: a corner only with both its sides. */
export function shapeAround(path: (tx: number, ty: number) => boolean, tx: number, ty: number) {
  let shape = 0;
  if (path(tx, ty - 1)) shape |= N;
  if (path(tx + 1, ty)) shape |= E;
  if (path(tx, ty + 1)) shape |= S;
  if (path(tx - 1, ty)) shape |= W;
  if ((shape & (N | E)) === (N | E) && path(tx + 1, ty - 1)) shape |= NE;
  if ((shape & (S | E)) === (S | E) && path(tx + 1, ty + 1)) shape |= SE;
  if ((shape & (S | W)) === (S | W) && path(tx - 1, ty + 1)) shape |= SW;
  if ((shape & (N | W)) === (N | W) && path(tx - 1, ty - 1)) shape |= NW;
  return shape;
}

/** A tile on the field. */
interface Point {
  x: number;
  y: number;
}

/** A room's box in tiles, [x0, x1) × [y0, y1). */
interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** A plot's paths laid: its mask with a tile's ring round it, each of its tiles' sub index, and its first tile. */
interface LaidPlot {
  mask: Uint8Array;
  subs: Uint8Array;
  ox: number;
  oy: number;
}

/** Where a route leaves a plot: its first cell, and the tile on its room's side it runs in from (none on open ground). */
interface End {
  cx: number;
  cy: number;
  port: Point | null;
}

/**
 * The paths of one area's room plan: which tiles are path, and the floor shape each takes. Plots are laid as they're
 * asked for and kept for the last PLOT_CACHE; routes likewise.
 */
export class PathNet {
  readonly plan: RoomPlan;
  private plots = new Map<string, LaidPlot>();
  private routes = new Map<string, Point[][] | null>();
  /** The plot asked for last: the floor asks tile after tile of the same one. */
  private last: LaidPlot | null = null;

  constructor(plan: RoomPlan) {
    this.plan = plan;
  }

  /** Whether tile (tx, ty) is path. */
  isPath(tx: number, ty: number) {
    const { mask, ox, oy } = this.plotOf(tx, ty);
    return mask[(ty - oy + 1) * (PLOT + 2) + tx - ox + 1] === 1;
  }

  /** The DT1 sub index of the dirt-edge tile on (tx, ty), or 0 where it's grass. */
  subAt(tx: number, ty: number) {
    const { subs, ox, oy } = this.plotOf(tx, ty);
    return subs[(ty - oy) * PLOT + tx - ox];
  }

  /** Whether plots (ax, ay) and the next along x (dir 0) or y (dir 1) are joined. */
  joined(ax: number, ay: number, dir: number) {
    return hash(ax, ay, this.plan.seed + 1009 + dir) < JOIN;
  }

  /**
   * The polylines of the path joining plot (ax, ay) and its neighbour along x (dir 0) or y (dir 1), or null if they
   * aren't joined or no route goes round the rooms between them.
   */
  route(ax: number, ay: number, dir: number): Point[][] | null {
    const key = `${ax},${ay},${dir}`;
    if (this.routes.has(key)) return this.routes.get(key)!;
    const found = this.joined(ax, ay, dir) ? this.findRoute(ax, ay, dir) : null;
    if (this.routes.size >= ROUTE_CACHE) this.routes.delete(this.routes.keys().next().value!);
    this.routes.set(key, found);
    return found;
  }

  /** The plot holding tile (tx, ty), laid: its path mask with a tile's ring round it, and each tile's sub index. */
  private plotOf(tx: number, ty: number): LaidPlot {
    const px = Math.floor(tx / PLOT);
    const py = Math.floor(ty / PLOT);
    const last = this.last;
    if (last && last.ox === px * PLOT && last.oy === py * PLOT) return last;
    const key = `${px},${py}`;
    let plot = this.plots.get(key);
    if (!plot) {
      plot = this.layPlot(px, py);
      if (this.plots.size >= PLOT_CACHE) this.plots.delete(this.plots.keys().next().value!);
      this.plots.set(key, plot);
    }
    this.last = plot;
    return plot;
  }

  private layPlot(px: number, py: number): LaidPlot {
    const side = PLOT + 2;
    const ox = px * PLOT - 1;
    const oy = py * PLOT - 1;
    const mask = new Uint8Array(side * side);
    const mark = (x: number, y: number) => {
      if (x >= ox && x < ox + side && y >= oy && y < oy + side) mask[(y - oy) * side + x - ox] = 1;
    };
    // A route stays within a plot of its own two (findRoute's box): every pair with a plot beside this one.
    for (let ax = px - 2; ax <= px + 1; ax++) {
      for (let ay = py - 2; ay <= py + 1; ay++) {
        for (let dir = 0; dir < 2; dir++) {
          const bx = ax + (dir === 0 ? 1 : 0);
          const by = ay + (dir === 1 ? 1 : 0);
          const near = (x: number, y: number) => Math.abs(x - px) <= 1 && Math.abs(y - py) <= 1;
          if (!near(ax, ay) && !near(bx, by)) continue;
          for (const line of this.route(ax, ay, dir) ?? []) drawLine(line, mark);
        }
      }
    }
    const at = (x: number, y: number) => mask[(y - oy) * side + x - ox] === 1;
    const subs = new Uint8Array(PLOT * PLOT);
    for (let y = 0; y < PLOT; y++) {
      for (let x = 0; x < PLOT; x++) {
        const tx = px * PLOT + x;
        const ty = py * PLOT + y;
        if (at(tx, ty)) subs[y * PLOT + x] = SUB_OF[shapeAround(at, tx, ty)];
      }
    }
    return { mask, subs, ox: px * PLOT, oy: py * PLOT };
  }

  /** The room plot (px, py) holds, as a box in tiles, if any. */
  private roomBox(px: number, py: number): Box | null {
    const site = siteOf(this.plan, px, py);
    if (!site) return null;
    const { width, height } = this.plan.rooms[site.room];
    return { x0: site.tx, x1: site.tx + width, y0: site.ty, y1: site.ty + height };
  }

  /**
   * Where a route leaves plot (px, py) toward its neighbour (dx, dy): beside its room, the first cell clear of the room
   * and its tile's margin, across from the middle of the room's facing side, and the tile on that side it runs in from;
   * on open ground, a crossing cell hashed round the plot's middle, the same for every path to it (in the plot a run
   * starts in, the start's own cell, run in to the start tile).
   */
  private endOf(px: number, py: number, dx: number, dy: number): End {
    const room = this.roomBox(px, py);
    if (!room) {
      // The plot a run starts in crosses where it starts, as D2's paths leave from the town's gate: its paths run in to
      // the start tile itself.
      if (px === 0 && py === 0) return { cx: 0, cy: 0, port: { x: 0, y: 0 } };
      const tx = px * PLOT + PLOT / 2 - 6 + Math.floor(hash(px, py, this.plan.seed + 1013) * 12);
      const ty = py * PLOT + PLOT / 2 - 6 + Math.floor(hash(px, py, this.plan.seed + 1019) * 12);
      return { cx: Math.floor(tx / CELL), cy: Math.floor(ty / CELL), port: null };
    }
    const midX = Math.floor((room.x0 + room.x1) / 2 / CELL);
    const midY = Math.floor((room.y0 + room.y1) / 2 / CELL);
    // Clear of the room's margin: a cell starting past x1 + 1, or ending before x0 - 1.
    const cx = dx > 0 ? Math.ceil((room.x1 + 1) / CELL) : dx < 0 ? Math.floor((room.x0 - 1) / CELL) - 1 : midX;
    const cy = dy > 0 ? Math.ceil((room.y1 + 1) / CELL) : dy < 0 ? Math.floor((room.y0 - 1) / CELL) - 1 : midY;
    // The port lines up with the cell's anchor where the side allows, so the path runs straight in.
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    const ax = cx * CELL + ANCHOR;
    const ay = cy * CELL + ANCHOR;
    const port = dx !== 0 ? { x: dx > 0 ? room.x1 : room.x0 - 1, y: clamp(ay, room.y0, room.y1 - 2) } : { x: clamp(ax, room.x0, room.x1 - 2), y: dy > 0 ? room.y1 : room.y0 - 1 };
    return { cx, cy, port };
  }

  private findRoute(ax: number, ay: number, dir: number): Point[][] | null {
    const bx = ax + (dir === 0 ? 1 : 0);
    const by = ay + (dir === 1 ? 1 : 0);
    const from = this.endOf(ax, ay, bx - ax, by - ay);
    const to = this.endOf(bx, by, ax - bx, ay - by);
    // The rooms that could stand in the way: those of the plots round the two.
    const rooms: Box[] = [];
    for (let px = ax - 1; px <= bx + 1; px++) {
      for (let py = ay - 1; py <= by + 1; py++) {
        const box = this.roomBox(px, py);
        if (box) rooms.push(box);
      }
    }
    // The cells a route may use: those round the two plots, clear of every room and its tile's margin.
    const cx0 = Math.floor((ax * PLOT) / CELL) - SLACK;
    const cy0 = Math.floor((ay * PLOT) / CELL) - SLACK;
    const cx1 = Math.floor(((bx + 1) * PLOT - 1) / CELL) + SLACK;
    const cy1 = Math.floor(((by + 1) * PLOT - 1) / CELL) + SLACK;
    const clear = (cx: number, cy: number) => {
      if (cx < cx0 || cx > cx1 || cy < cy0 || cy > cy1) return false;
      const x0 = cx * CELL;
      const y0 = cy * CELL;
      return rooms.every((r) => x0 >= r.x1 + 1 || x0 + CELL <= r.x0 - 1 || y0 >= r.y1 + 1 || y0 + CELL <= r.y0 - 1);
    };
    const cells = searchCells(from, to, clear, hash(ax, ay, this.plan.seed + 1021 + dir));
    if (!cells) return null;
    // Every cell's anchor on the way, the inner ones bent a quarter turn from the last, 2-3 tiles out.
    let turn = Math.floor(hash(ax, ay, this.plan.seed + 1031 + dir) * 4);
    const points = cells.map(([cx, cy], i): Point => {
      const x = cx * CELL + ANCHOR;
      const y = cy * CELL + ANCHOR;
      if (i === 0 || i === cells.length - 1) return { x, y };
      const out = 2 + (hash(ax * 31 + i, ay, this.plan.seed + 1033 + dir) < 0.5 ? 0 : 1);
      const [ox, oy] = [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ][turn];
      turn = (turn + 1) % 4;
      return { x: x + ox * out, y: y + oy * out };
    });
    const line = [...(from.port ? [from.port] : []), ...points, ...(to.port ? [to.port] : [])];
    // Never over a room: a port's run-in that would cut another room's corner drops the path.
    let crosses = false;
    drawLine(line, (x, y) => {
      if (rooms.some((r) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1)) crosses = true;
    });
    return crosses ? null : [line];
  }
}

/**
 * The shortest route of cells from one end's cell to the other's through clear cells, a step to a side neighbour at a
 * time, a turn costing extra: null if there's none. `twist` picks which way ties go, per path.
 */
function searchCells(from: End, to: End, clear: (cx: number, cy: number) => boolean, twist: number): [number, number][] | null {
  if (!clear(from.cx, from.cy) || !clear(to.cx, to.cy)) return null;
  const steps = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ];
  const first = Math.floor(twist * 4);
  const order = steps.map((_, i) => steps[(first + i) % 4]);
  const key = (cx: number, cy: number, d: number) => `${cx},${cy},${d}`;
  const guess = (cx: number, cy: number) => STEP * (Math.abs(cx - to.cx) + Math.abs(cy - to.cy));
  interface Node {
    cx: number;
    cy: number;
    d: number;
    cost: number;
    score: number;
    order: number;
    back: Node | null;
  }
  const open: Node[] = [{ cx: from.cx, cy: from.cy, d: -1, cost: 0, score: guess(from.cx, from.cy), order: 0, back: null }];
  const best = new Map<string, number>();
  let n = 1;
  while (open.length) {
    // The cheapest guess, the earliest on a tie: the same route every time.
    let i = 0;
    for (let j = 1; j < open.length; j++) if (open[j].score < open[i].score || (open[j].score === open[i].score && open[j].order < open[i].order)) i = j;
    const node = open.splice(i, 1)[0];
    if (node.cx === to.cx && node.cy === to.cy) {
      const cells: [number, number][] = [];
      for (let at: Node | null = node; at; at = at.back) cells.unshift([at.cx, at.cy]);
      return cells;
    }
    order.forEach(([dx, dy]) => {
      const cx = node.cx + dx;
      const cy = node.cy + dy;
      if (!clear(cx, cy)) return;
      const d = steps.findIndex((s) => s[0] === dx && s[1] === dy);
      const cost = node.cost + STEP + (node.d >= 0 && node.d !== d ? TURN : 0);
      const k = key(cx, cy, d);
      if ((best.get(k) ?? Infinity) <= cost) return;
      best.set(k, cost);
      open.push({ cx, cy, d, cost, score: cost + guess(cx, cy), order: n++, back: node });
    });
  }
  return null;
}

/**
 * Draws a polyline two tiles wide, as D2 draws its paths: a line of tiles from vertex to vertex, each with the tile
 * beside it (the next along y where the line runs mostly along x, the next along x where it runs along y).
 */
export function drawLine(line: Point[], mark: (x: number, y: number) => void) {
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i];
    const b = line[i + 1];
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    const sx = b.x >= a.x ? 1 : -1;
    const sy = b.y >= a.y ? 1 : -1;
    const alongX = dx >= dy;
    const long = alongX ? dx : dy;
    const short = alongX ? dy : dx;
    let x = a.x;
    let y = a.y;
    let error = 0;
    for (let k = 0; k <= long; k++) {
      mark(x, y);
      if (alongX) mark(x, y + 1);
      else mark(x + 1, y);
      if (k === long) break;
      error += short;
      if (alongX) x += sx;
      else y += sy;
      if (2 * error >= long) {
        error -= long;
        if (alongX) y += sy;
        else x += sx;
      }
    }
  }
}
