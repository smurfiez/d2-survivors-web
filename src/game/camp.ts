// The Rogue Encampment between runs (HOR-843, HOR-1129): D2's Act I town as one fixed map (town.json, from
// tools/extract-town.ts), walked with no monsters and no clock. Pure, for the tests: what blocks walking, how a step
// slides along a wall, where the hero comes in, and whether this page goes through the camp at all. campView.ts draws
// it, Game.ts plays it.
import { floorDistance } from './actPortal.ts';
import { SimMath } from './simMath.ts';

/** The camp's Faster Run/Walk (QoL suite #1): a camp walk uses a raised multiplier and a floor so moving about town isn't a slog. */
export const CAMP_SPEED_MULT = 1.5;
export const CAMP_MIN_SPEED = 240;
/** A camp step's pace: `baseSpeed` scaled by CAMP_SPEED_MULT, never under CAMP_MIN_SPEED. Pure: never mutates the hero's speed. */
export const campMoveSpeed = (baseSpeed: number): number => Math.max(CAMP_MIN_SPEED, baseSpeed * CAMP_SPEED_MULT);

/** What the camp's map says of walking: its size in cells, and its subtiles' blocked bits (town.json `blocked`). */
export interface CampGrid {
  width: number;
  height: number;
  blocked: Uint8Array;
}

/** A subtile is 32 × 16 px of the floor: five to a tile each way. */
const SUBTILES = 5;
/** Where the hero comes in, as D2 puts you by the waypoint coming from a run: this many subtiles down from it, off its stones. */
const ARRIVAL_OFFSET = 7;
/** The NPCs stand in the way, as D2's do: a hero comes no nearer than this many subtiles to one's feet. */
export const NPC_ROOM = 1.5;
/**
 * A hero sent to the waypoint (a click on it, the pad) reaches it within this many subtiles of its middle (its stones
 * are five across); one who only walks over them, at its very middle (WAYPOINT_MIDDLE), as D2 takes a waypoint only
 * when it's clicked, so crossing the camp doesn't. She walks off past WAYPOINT_LEAVE before it opens again.
 */
export const WAYPOINT_REACH = 2.5;
export const WAYPOINT_MIDDLE = 1;
export const WAYPOINT_LEAVE = 4;

/**
 * What each of the camp's people does when she's talked to (HOR-1130), as in D2's Rogue Encampment: Charsi trades
 * (her store, her upgrades and buy back), Gheed gambles, the stash chest opens the stash, Kashya hires out her mercenaries
 * and resurrects a fallen one (HOR-1680), Akara resets a kept hero's build to re-draft it (HOR-1127, HOR-1133), Warriv
 * greets the hero, and Deckard Cain, once he's free, hands over the rewards he holds and opens the Quest Log (HOR-1635).
 * The Dark Wanderer by the bonfire takes her to the other save, Softcore's or Hardcore's (HOR-3538).
 */
export type CampRole = 'store' | 'gamble' | 'stash' | 'hire' | 'greet' | 'reset' | 'quests' | 'board' | 'mode';
/**
 * By monstats.txt Id (town.json's npcs), the stash chest's 'stash' and the leaderboard's book's 'board' (HOR-2716); the
 * rogues on guard aren't anyone's to talk to.
 */
export const CAMP_ROLES: Readonly<Record<string, CampRole>> = {
  charsi: 'store',
  gheed: 'gamble',
  kashya: 'hire',
  akara: 'reset',
  warriv1: 'greet',
  cain2: 'quests',
  darkwanderer: 'mode',
  stash: 'stash',
  board: 'board',
};

/**
 * The leaderboard's book (HOR-2716, docs/design/2026-10-24-leaderboards.md#in-the-game): D2's Moldy Tome on its stand
 * (town.json board, tools/extract-town.ts BOARD_OBJECT), which TownE1.ds1 doesn't place, so its spot is set by hand as
 * Cain's is: in front of the tent east of the stash, beside its torch, off the middle of the camp (the owner, 24 Oct), clear of
 * the ring and of the camp's people. It stands in the way as a person does, a subtile round its foot (BOARD_ROOM).
 */
export const BOARD = { x: 1616, y: 1784 } as const;
export const BOARD_ROOM = 1;

/**
 * Deckard Cain in the camp (HOR-1635, design §2): monstats.txt's cain2 in his idle (the Units part's npcs.json, as
 * TownE1.ds1 doesn't place him), named as D2 names him (DeckardCain). He stands only once the save says he's free
 * (quests.ts cainFreed). His spot is set by hand, as the heroes' ring is: east of the bonfire on the way from the
 * waypoint, clear of the ring (heroSpots), of where the hero comes in (arrivalSpot) and of the camp's people.
 */
export const CAIN = { id: 'cain2', name: 'Deckard Cain', x: 1520, y: 1920 } as const;
/**
 * The Dark Wanderer (HOR-3538, docs/design/2026-10-26-hardcore.md "The switch"): monstats.txt's darkwanderer in his
 * idle (the Units part's npcs.json, as D2 never places him), named as D2's string table names him (youngdiablo). He
 * stands in both camps south-west of the bonfire, a little past the heroes' ring (the owner, 27 Oct: closer to the fire,
 * not very close), facing the fire (`facing`, on the screen). His one walk is drawn facing north-east, his back to the
 * camera (`walk`, on the screen; npcs.json's darkwanderer WL), so he walks off up-left along the floor's up-left axis
 * (`leave`), the walk mirrored, away from the camera as he walks away in D2's act-break films (the owner, 1 Nov,
 * HOR-3821): in Softcore's camp the way into Hardcore, in Hardcore's the way back. His way passes the heroes' ring and
 * the bonfire clear of both, from his spot or wherever his stroll has left him: for that his spot is a subtile down-left
 * of where the owner set it on 27 Oct, so a stroll's furthest step north leaves his way a subtile clear of the woodpile
 * west of the fire. A spot set by hand, as Cain's is.
 */
export const DARK_WANDERER = { id: 'darkwanderer', name: 'Dark Wanderer', x: 1072, y: 2032, facing: { x: 1, y: -1 }, walk: { x: 1, y: -1 }, leave: { x: -2, y: -1 } } as const;

/**
 * Whether a walk drawn facing one way only (`drawn`, on the screen: the Dark Wanderer's, north-east) is mirrored to
 * walk (dx, dy): when the step heads the other way across the screen (HOR-3821). Mirrored, his north-east walk faces
 * north-west.
 */
export const mirroredWalk = (drawn: { x: number; y: number }, dx: number) => dx !== 0 && Math.sign(dx) !== Math.sign(drawn.x);

/**
 * The graves of Hardcore's fallen (HOR-3538): a graveyard in the yard of the camp's south corner, inside the palisade
 * under its curved stone wall (the owner, 27 Oct: "a grid like a real graveyard"). The newest GRAVE_COUNT stand in a grid
 * of rows of GRAVE_ROW round `x`, `y`, the newest first: each next one GRAVE_STEP subtiles along the floor's down-right
 * axis, each next row GRAVE_ROW_STEP down its down-left one. Each stands in the way as the book does (GRAVE_ROOM). A spot
 * set by hand, as Cain's is. In Hardcore's camp the yard's clutter is cleared for it (town.json's yard,
 * tools/extract-town.ts GRAVEYARD_CLUTTER).
 */
export const GRAVES = { x: 1440, y: 2690 } as const;
export const GRAVE_COUNT = 12;
const GRAVE_ROW = 4;
const GRAVE_STEP = 4;
const GRAVE_ROW_STEP = 4;
export const GRAVE_ROOM = 1;
/** Whether a map piece centred at world `x`, `y` is in one of `cells` (town.json's yard: the graveyard's clutter). */
export function inGraveyardClutter(x: number, y: number, cells: readonly (readonly [number, number])[] | undefined) {
  if (!cells?.length) return false;
  // Cell (cx, cy)'s centre is at ((cx - cy) * 80, (cx + cy) * 40).
  const cx = (x / 80 + y / 40) / 2;
  const cy = (y / 40 - x / 80) / 2;
  return cells.some(([x0, y0]) => x0 === cx && y0 === cy);
}

/** `grid` with `open`'s subtiles walkable (town.json's yard: those only the graveyard's clutter blocks): a copy. */
export function openGraveyard(grid: CampGrid, open: readonly number[] | undefined): CampGrid {
  if (!open?.length) return grid;
  const blocked = grid.blocked.slice();
  for (const i of open) blocked[i >> 3] &= ~(1 << (i & 7));
  return { ...grid, blocked };
}

/** Where the `i`th newest grave stands (GRAVES): the grid's rows centred on it. */
export function graveSpot(i: number) {
  const along = ((i % GRAVE_ROW) - (GRAVE_ROW - 1) / 2) * GRAVE_STEP;
  const down = (Math.floor(i / GRAVE_ROW) - (Math.ceil(GRAVE_COUNT / GRAVE_ROW) - 1) / 2) * GRAVE_ROW_STEP;
  // A subtile along the floor's down-right axis is (16, 8) on the screen, down its down-left one (-16, 8).
  return { x: GRAVES.x + 16 * (along - down), y: GRAVES.y + 8 * (along + down) };
}

/** Her voice's key in town.json's voices (gheed.greeting): Warriv is warriv1 in monstats.txt, his voice is warriv's. */
export const voiceOf = (id: string) => id.replace(/\d+$/, '');
/**
 * How near a hero sent to someone (a click, a tap, the pad's interact) comes before she talks to her, in subtiles: as
 * near as the act's smith (smith.ts SMITH_REACH), and as near to the stash chest, two subtiles of the way across. In D2
 * talking is a click: walking past the camp's people never opens a window.
 */
export const TALK_REACH = 3;

/** Whether a hero `dx`, `dy` world units from someone's feet is near enough to talk to her (TALK_REACH). */
export const inTalkReach = (dx: number, dy: number) => floorDistance(dx, dy) <= TALK_REACH;

/** The nearest of `spots` to `from` on the floor, or null with none: what the pad's interact goes to. */
export function nearestSpot<T extends { x: number; y: number }>(from: { x: number; y: number }, spots: readonly T[]): T | null {
  let best: T | null = null;
  let distance = Infinity;
  for (const spot of spots) {
    const d = floorDistance(spot.x - from.x, spot.y - from.y);
    if (d < distance) {
      distance = d;
      best = spot;
    }
  }
  return best;
}

/** Decodes town.json's base64 bitset. */
export function decodeBlocked(base64: string): Uint8Array {
  const text = atob(base64);
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}

/**
 * The camp's ways out, closed (HOR-1222), by the DS1 they're in: boxes of subtiles [sx0, sy0, sx1, sy1], inclusive. The
 * camp has no way out but its waypoint (HOR-843), and past these the hero would walk to the town map's edge, where D2
 * has the Blood Moor and ours has nothing. TownE1's gate opens onto its bridge over the river, to the road along the
 * map's edge: the bridge is closed where it leaves the camp's bank, across its deck from parapet to parapet.
 */
export const CLOSED: Readonly<Record<string, readonly (readonly [number, number, number, number])[]>> = {
  'Act1/Town/TownE1.ds1': [[240, 79, 242, 88]],
};

/** `grid` with the ways out of `file`'s map closed (CLOSED): a copy, town.json's own bits as it has them. */
export function closeWaysOut(grid: CampGrid, file: string): CampGrid {
  const boxes = CLOSED[file];
  if (!boxes) return grid;
  const blocked = grid.blocked.slice();
  const w = grid.width * SUBTILES;
  for (const [x0, y0, x1, y1] of boxes) {
    for (let sy = y0; sy <= y1; sy++) {
      for (let sx = x0; sx <= x1; sx++) {
        const i = sy * w + sx;
        blocked[i >> 3] |= 1 << (i & 7);
      }
    }
  }
  return { ...grid, blocked };
}

/** How far inside the map's sides the view's corners stay (HOR-1222), in tiles: more than a pixel's rounding. */
const EYE_INSET = 0.05;
/**
 * How far the camp's camera may look off the hero (HOR-1222), as a share of the view's half-width and half-height: she
 * stays well inside the view. Only a phone held upright (at the camp's east corner) and a 32:9 window come to it.
 */
export const EYE_LEASH = 2 / 3;

/** Where the camp's camera looks, and whether the whole view lies on the town map from there. */
export interface CampEye {
  x: number;
  y: number;
  onMap: boolean;
}

/**
 * Where the camp's camera looks (HOR-1222): at the hero, unless the view would then reach past the town map's edge,
 * where D2 has the Blood Moor's tiles and ours has nothing. The map is a box in tile space (its cells are the floor's
 * diamonds); the view's corners reach `reach` tiles from its middle along both of the floor's axes, so the camera may
 * look anywhere in the map's box shrunk by that much (a parallelogram on the screen), and it looks at the nearest
 * point of it to the hero, on the screen. EYE_LEASH holds it to the hero: past that, the view shows past the map.
 */
export function campEye(grid: CampGrid, at: { x: number; y: number }, halfW: number, halfH: number): CampEye {
  const reach = (halfW / 80 + halfH / 40) / 2 + EYE_INSET;
  // The room, in tile space (cell (0, 0) spans [0, 1) each way, as subtileAt has it): a side shorter than the view is
  // its middle line, and the view never lies all on the map.
  const fits = grid.width > 2 * reach && grid.height > 2 * reach;
  const room = (size: number) => (size > 2 * reach ? [reach, size - reach] : [size / 2, size / 2]);
  const [u0, u1] = room(grid.width);
  const [v0, v1] = room(grid.height);
  const u = (at.x / 80 + at.y / 40) / 2 + 0.5;
  const v = (at.y / 40 - at.x / 80) / 2 + 0.5;
  if (u >= u0 && u <= u1 && v >= v0 && v <= v1) return { x: at.x, y: at.y, onMap: fits };
  // Off the room: the nearest point of its sides, on the screen.
  const world = (tu: number, tv: number) => ({ x: (tu - tv) * 80, y: (tu + tv - 1) * 40 });
  const corners = [world(u0, v0), world(u1, v0), world(u1, v1), world(u0, v1)];
  let best = corners[0];
  let distance = Infinity;
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const length = ex * ex + ey * ey;
    const k = length ? Math.min(1, Math.max(0, ((at.x - a.x) * ex + (at.y - a.y) * ey) / length)) : 0;
    const point = { x: a.x + k * ex, y: a.y + k * ey };
    const d = SimMath.hypot(point.x - at.x, point.y - at.y);
    if (d < distance) {
      distance = d;
      best = point;
    }
  }
  const dx = Math.min(EYE_LEASH * halfW, Math.max(-EYE_LEASH * halfW, best.x - at.x));
  const dy = Math.min(EYE_LEASH * halfH, Math.max(-EYE_LEASH * halfH, best.y - at.y));
  return { x: at.x + dx, y: at.y + dy, onMap: fits && dx === best.x - at.x && dy === best.y - at.y };
}

/** The subtile a world point lies on (cell (0, 0)'s centre at the world's (0, 0), as the extraction lays it). */
export function subtileAt(x: number, y: number) {
  // Tile space, cell (0, 0) spanning [0, 1) each way: its centre (0.5, 0.5) is at world (0, 0).
  const u = (x / 80 + y / 40) / 2 + 0.5;
  const v = (y / 40 - x / 80) / 2 + 0.5;
  return { sx: Math.floor(u * SUBTILES), sy: Math.floor(v * SUBTILES) };
}

/** A subtile's middle in the world. */
export function subtileCentre(sx: number, sy: number) {
  return { x: (sx - sy) * 16, y: (sx + sy + 1) * 8 - 40 };
}

/** Whether the subtile under a world point blocks walking: anything off the map does. */
export function blockedAt(grid: CampGrid, x: number, y: number) {
  const { sx, sy } = subtileAt(x, y);
  const w = grid.width * SUBTILES;
  if (sx < 0 || sy < 0 || sx >= w || sy >= grid.height * SUBTILES) return true;
  const i = sy * w + sx;
  return ((grid.blocked[i >> 3] >> (i & 7)) & 1) === 1;
}

/** Something round that stands in the way (an NPC), its feet at x, y, `room` subtiles round. */
export interface Obstacle {
  x: number;
  y: number;
  room: number;
}

/** Whether a hero standing at x, y is clear of the map's walls and of the obstacles. */
export function walkable(grid: CampGrid, x: number, y: number, obstacles: readonly Obstacle[] = []) {
  if (blockedAt(grid, x, y)) return false;
  return obstacles.every((o) => floorDistance(x - o.x, y - o.y) >= o.room);
}

/** How much further than an obstacle's room a click's way keeps off it (withObstacles): the walk's slide grazes past. */
const ROUTE_CLEARANCE = 0.5;

/**
 * `grid` with the subtiles round `obstacles` blocked too (HOR-2385): those whose middle lies within an obstacle's room
 * and ROUTE_CLEARANCE more, for a click's way (tristramMap.ts MapWalls) to go round the camp's people and the heroes by
 * its bonfire as it goes round its walls. Walking still goes by `walkable`.
 */
export function withObstacles(grid: CampGrid, obstacles: readonly Obstacle[]): CampGrid {
  const blocked = grid.blocked.slice();
  const w = grid.width * SUBTILES;
  const h = grid.height * SUBTILES;
  for (const o of obstacles) {
    const { sx, sy } = subtileAt(o.x, o.y);
    const reach = Math.ceil(o.room + ROUTE_CLEARANCE) + 1;
    for (let y = Math.max(0, sy - reach); y <= Math.min(h - 1, sy + reach); y++) {
      for (let x = Math.max(0, sx - reach); x <= Math.min(w - 1, sx + reach); x++) {
        const c = subtileCentre(x, y);
        if (floorDistance(c.x - o.x, c.y - o.y) >= o.room + ROUTE_CLEARANCE) continue;
        const i = y * w + x;
        blocked[i >> 3] |= 1 << (i & 7);
      }
    }
  }
  return { width: grid.width, height: grid.height, blocked };
}

/**
 * Where a step from (x, y) by (dx, dy) ends: all of it where it's clear; else along whichever of the floor's two axes
 * (and then the screen's) is, as D2 slides a hero along a wall she walks into; else where she stands.
 */
export function slide(grid: CampGrid, x: number, y: number, dx: number, dy: number, obstacles: readonly Obstacle[] = []) {
  const tries: [number, number][] = [
    [dx, dy],
    // The floor's axes: down-right and down-left on the screen.
    ...along(dx, dy, 2, 1),
    ...along(dx, dy, -2, 1),
    [dx, 0],
    [0, dy],
  ];
  for (const [mx, my] of tries) {
    if ((mx || my) && walkable(grid, x + mx, y + my, obstacles)) return { x: x + mx, y: y + my };
  }
  return { x, y };
}

/** The step's share along the axis (ax, ay), as long as the step is, when it heads that way at all. */
function along(dx: number, dy: number, ax: number, ay: number): [number, number][] {
  const length = SimMath.hypot(ax, ay);
  const ux = ax / length;
  const uy = ay / length;
  const dot = dx * ux + dy * uy;
  if (Math.abs(dot) < 1e-9) return [];
  const step = SimMath.hypot(dx, dy) * Math.sign(dot);
  return [[ux * step, uy * step]];
}

/**
 * Where the hero comes into the camp: by the waypoint, as D2 puts a hero who takes one home, a few subtiles off it so
 * she isn't standing on it; the nearest walkable spot to that.
 */
export function arrivalSpot(grid: CampGrid, waypoint: { x: number; y: number }) {
  const { sx, sy } = subtileAt(waypoint.x, waypoint.y);
  for (let r = 0; r < 20; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const spot = subtileCentre(sx + ARRIVAL_OFFSET + dx, sy + ARRIVAL_OFFSET + dy);
        if (walkable(grid, spot.x, spot.y)) return spot;
      }
    }
  }
  return { ...waypoint };
}

/** How far round the bonfire the camp's heroes stand (HOR-1132), in subtiles: the campfire's circle, in the camp. */
export const HERO_RING = 7;
/** And how far apart, at the least, in subtiles, as the campfire's seven stand. */
const HERO_APART = 3;

/**
 * Where each of `count` heroes stands round the bonfire at `centre` (HOR-1132): a ring HERO_RING subtiles out, the
 * first to the north (behind the fire, as the campfire's middle hero), the rest round it, each on the nearest walkable
 * subtile clear of the camp's people and of the heroes placed before her. Each hero keeps her place: her class's index.
 */
export function heroSpots(grid: CampGrid, centre: { x: number; y: number }, count: number, obstacles: readonly Obstacle[] = []) {
  const { sx: cx, sy: cy } = subtileAt(centre.x, centre.y);
  const spots: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    // North on the screen is up-left and up-right on the floor at once: (-1, -1) in subtiles.
    const angle = -Math.PI * 0.75 + (i * 2 * Math.PI) / count;
    const tx = Math.round(cx + HERO_RING * SimMath.cos(angle));
    const ty = Math.round(cy + HERO_RING * SimMath.sin(angle));
    const clear = (x: number, y: number) =>
      walkable(grid, x, y, obstacles) && spots.every((s) => floorDistance(s.x - x, s.y - y) >= HERO_APART) && floorDistance(x - centre.x, y - centre.y) >= HERO_RING - 2;
    let found: { x: number; y: number } | null = null;
    for (let r = 0; r < 6 && !found; r++) {
      for (let dy = -r; dy <= r && !found; dy++) {
        for (let dx = -r; dx <= r && !found; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const at = subtileCentre(tx + dx, ty + dy);
          if (clear(at.x, at.y)) found = at;
        }
      }
    }
    spots.push(found ?? subtileCentre(tx, ty));
  }
  return spots;
}

/**
 * Taking the waypoint (the act portal's smith's way, smith.ts SmithWalkUp): sent to it, it opens as she comes within
 * WAYPOINT_REACH; walking over it, only at its middle. Once, and again after she has walked off and come back, or once
 * she's sent to it again.
 */
export class WaypointWalkUp {
  private armed: boolean;
  private called = false;

  /** `armed`: false for a hero who comes in standing by it, so arriving doesn't open it. */
  constructor(armed = true) {
    this.armed = armed;
  }

  /** She's sent to it: a click or tap on it, or the pad's interact. */
  call() {
    this.armed = true;
    this.called = true;
  }

  /** She was sent elsewhere (a click on the floor, a key): walking over it no longer counts as going to it. */
  cancel() {
    this.called = false;
  }

  /** The hero is `dx`, `dy` from its middle this frame: true when that opens it. */
  step(dx: number, dy: number): boolean {
    const d = floorDistance(dx, dy);
    if (!this.armed) {
      if (d > WAYPOINT_LEAVE) this.armed = true;
      return false;
    }
    if (d > (this.called ? WAYPOINT_REACH : WAYPOINT_MIDDLE)) return false;
    this.armed = false;
    this.called = false;
    return true;
  }
}

/**
 * Whether this page's way between runs is the camp (HOR-1129) or the campfire: the camp, unless the page was opened
 * for a tool or a test. ?campfire keeps the campfire, and ?camp the camp, whatever else; a run started from the URL
 * (?class=, as the smoke gate, the harness and the video tools start theirs) and a browser driven by automation keep
 * the campfire, so those tools go on as before until HOR-1134 takes them through the camp.
 * An `online` page's way is its camp, whatever drives it and whatever its address says (HOR-8172, HOR-8196): Linux's
 * headless Chrome reports automation, and its online page sat on the main menu.
 */
export function campChosen(params: URLSearchParams, automated: boolean, online = false) {
  if (online) return true;
  if (params.has('campfire')) return false;
  if (params.has('camp')) return true;
  return !params.has('class') && !automated;
}

/** How long a hero sent somewhere may go without getting nearer before she stops: a quarter of a second. */
export const STUCK_AFTER = 0.25;
/** Nearer by less than this, in world units, isn't nearer: a step slid along a wall and back again. */
const HEADWAY = 0.5;

/**
 * Whether a hero sent to a spot (a click, a tap) is still getting there (HOR-1393). One sent onto a campfire's logs or a
 * torch, which block walking, slid along their edge one way and back the next frame: moving every frame, she never
 * counted as stuck, and jiggled there until a key moved her. Getting nearer is what counts, not moving.
 */
export class Headway {
  private target: { x: number; y: number } | null = null;
  private nearest = Infinity;
  private still = 0;

  /** After a step: false once she's been no nearer to `target` for STUCK_AFTER seconds. A new target starts over. */
  step(target: { x: number; y: number }, x: number, y: number, dt: number) {
    const distance = SimMath.hypot(target.x - x, target.y - y);
    if (!this.target || this.target.x !== target.x || this.target.y !== target.y) {
      this.target = { x: target.x, y: target.y };
      this.nearest = distance;
      this.still = 0;
      return true;
    }
    if (distance < this.nearest - HEADWAY) {
      this.nearest = distance;
      this.still = 0;
    } else this.still += dt;
    return this.still <= STUCK_AFTER;
  }

  /** Not sent anywhere: the next target starts over. */
  clear() {
    this.target = null;
  }
}
