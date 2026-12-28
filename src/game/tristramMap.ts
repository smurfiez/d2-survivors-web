// Tristram as D2's own fixed map (HOR-2032): tristram.json (tools/extract-tristram.ts), lvlprest.txt's Tri_Town4.ds1,
// laid in a run where the hero stepped through the Cairn Stones' portal. Pure, for the tests: which of D2's files a
// visit lays, where the map lies in the world, what stands in the way, how monsters find their way to the hero round
// its walls, where they come in (its edges and doorways), and where the camera looks. tristramView.ts draws it, Game.ts
// plays it, enemies.ts walks the monsters by it (World.walls).
import { SimMath } from './simMath.ts';
import { simRandom } from './simRandom.ts';
import { campEye, decodeBlocked, slide, subtileAt, subtileCentre, type CampEye, type CampGrid } from './camp.ts';

/** A subtile is a fifth of a cell each way. */
const SUBTILES = 5;

/** One of lvlprest.txt's Tristram files as tristram.json has it (tools/extract-tristram.ts TristramMap). */
export interface TristramMapDef {
  file: string;
  width: number;
  height: number;
  pieces: { layer: 'floor' | 'shadow' | 'wall' | 'roof'; x: number; y: number; sheet: number }[];
  blocked: string;
  objects: { kind: 'fire' | 'body' | 'corpse' | 'cow' | 'wirt'; x: number; y: number; sheet: number; light?: { radius: number; color: number } }[];
  gibbet: { x: number; y: number } | null;
  entry: { x: number; y: number } | null;
}

/** D2 picks among a preset level's files at random as it makes the level (lvlprest.txt Files): one a visit. */
export function pickMap<T>(maps: readonly T[], random: () => number = simRandom): T | null {
  return maps.length ? maps[Math.min(maps.length - 1, Math.floor(random() * maps.length))] : null;
}

/**
 * Where the map lies in the world: its cell (0, 0) on the tile nearest the hero less its way in, so its way in lies on
 * her tile and its floor on the run's own tile grid (the automap's cels are by tile). World (0, 0) is tile (0, 0)'s
 * centre, tile (tx, ty)'s at ((tx - ty) * 80, (tx + ty) * 40), as the map's cell (x, y) is from its own.
 */
export function placeMap(map: Pick<TristramMapDef, 'entry' | 'width' | 'height'>, hero: { x: number; y: number }) {
  const entry = map.entry ?? { x: ((map.width - map.height) / 2) * 80, y: ((map.width + map.height) / 2) * 40 };
  const tile = (p: { x: number; y: number }) => ({ u: Math.round((p.x / 80 + p.y / 40) / 2), v: Math.round((p.y / 40 - p.x / 80) / 2) });
  const at = tile(hero);
  const local = tile(entry);
  const tx = at.u - local.u;
  const ty = at.v - local.v;
  return { tx, ty, x: (tx - ty) * 80, y: (tx + ty) * 40 };
}

/** How many subtiles off a house's wall still count as its doorway: a gap this wide each side, or less, is one. */
const DOOR_REACH = 2;
/** Spawns stand this far past the view's edge (world units), as the game's off-screen ring does (enemies.ts offscreenPoint). */
const SPAWN_MARGIN = 40;
/** The flow toward the hero is found again once she's on a new subtile, no more often than this (seconds). */
const FLOW_EVERY = 0.2;
/** A monster this near the hero (world units) with nothing between walks straight at her. */
const SIGHT = 900;
/** How far along the flow a monster looks for its next step (subtiles): a smoother way round than the next subtile. */
const LOOK_AHEAD = 6;

/** Steps from one subtile to every other (MapWalls.spread), for the subtile they were found from and when. */
interface Flow {
  distance: Int32Array;
  from: number;
  at: number;
}

/** The eight neighbours of a subtile, the four along the floor's axes first. */
const STEPS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

/**
 * The map in the world (World.walls): what blocks walking there, and the way round it. Off the map, inside its walls
 * and in any pocket the hero can't walk to from its way in, all stand in the way: the hero fights in the town's
 * streets, and the monsters come at her down them.
 */
export class MapWalls {
  /** The map's own grid, with everything she can't reach marked blocked: what slide and the camera go by. */
  readonly grid: CampGrid;
  /** Where the map's (0, 0) lies in the world. */
  readonly ox: number;
  readonly oy: number;
  /** In subtiles. */
  private readonly w: number;
  private readonly h: number;
  /** 1 where she can walk: on the map, clear, reachable from its way in. */
  private readonly open: Uint8Array;
  /** Steps from the hero's subtile to every other, found again as she moves (toward): the monsters' way to her. */
  private readonly hero: Flow;
  /** And from where a click sends her (route): her own way there. */
  private readonly goal: Flow;
  /** And from where her mercenary heads (follow): his place by her, or what he fights (HOR-2113). */
  private readonly merc: Flow;
  /** And from the camp's way out (trail): the path drawn to it till it's first taken (HOR-3760). */
  private readonly trailFlow: Flow;
  private readonly queue: Int32Array;
  /** Where monsters come in: the town's edge and its doorways (spawnSpots), as world points. */
  readonly spawns: { x: number; y: number }[];

  /** `grid`: the map's (its town.json-like bits); `origin`: where its (0, 0) lies; `entry`: its way in, world units. */
  constructor(grid: CampGrid, origin: { x: number; y: number }, entry: { x: number; y: number }) {
    this.ox = origin.x;
    this.oy = origin.y;
    this.w = grid.width * SUBTILES;
    this.h = grid.height * SUBTILES;
    const n = this.w * this.h;
    this.hero = { distance: new Int32Array(n).fill(-1), from: -1, at: -Infinity };
    this.goal = { distance: new Int32Array(n).fill(-1), from: -1, at: -Infinity };
    this.merc = { distance: new Int32Array(n).fill(-1), from: -1, at: -Infinity };
    this.trailFlow = { distance: new Int32Array(n).fill(-1), from: -1, at: -Infinity };
    this.queue = new Int32Array(n);
    const clear = new Uint8Array(n);
    for (let i = 0; i < n; i++) clear[i] = (grid.blocked[i >> 3] >> (i & 7)) & 1 ? 0 : 1;
    // Reachable from the way in (or the nearest clear subtile to it).
    const start = this.nearestIndex(clear, entry.x - this.ox, entry.y - this.oy);
    this.open = new Uint8Array(n);
    if (start >= 0) this.fill(clear, start, this.open);
    const blocked = new Uint8Array(Math.ceil(n / 8));
    for (let i = 0; i < n; i++) if (!this.open[i]) blocked[i >> 3] |= 1 << (i & 7);
    this.grid = { width: grid.width, height: grid.height, blocked };
    this.spawns = spawnSpots(this.open, this.w, this.h).map((i) => this.centre(i));
  }

  /** From tristram.json's map, laid at `origin`. */
  static of(map: Pick<TristramMapDef, 'width' | 'height' | 'blocked' | 'entry'>, origin: { x: number; y: number }) {
    const entry = map.entry ?? { x: 0, y: 0 };
    return new MapWalls({ width: map.width, height: map.height, blocked: decodeBlocked(map.blocked) }, origin, { x: entry.x + origin.x, y: entry.y + origin.y });
  }

  /** A subtile's index, or -1 off the map. */
  private index(x: number, y: number) {
    const { sx, sy } = subtileAt(x, y);
    return sx < 0 || sy < 0 || sx >= this.w || sy >= this.h ? -1 : sy * this.w + sx;
  }

  /** A subtile's middle in the world. */
  private centre(i: number) {
    const c = subtileCentre(i % this.w, Math.floor(i / this.w));
    return { x: c.x + this.ox, y: c.y + this.oy };
  }

  /** Floods `into` with 1 over the clear subtiles joined to `start` along the floor's axes. */
  private fill(clear: Uint8Array, start: number, into: Uint8Array) {
    const { w, h, queue } = this;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    into[start] = 1;
    while (head < tail) {
      const i = queue[head++];
      const sx = i % w;
      const sy = (i - sx) / w;
      for (let k = 0; k < 4; k++) {
        const nx = sx + STEPS[k][0];
        const ny = sy + STEPS[k][1];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (clear[j] && !into[j]) {
          into[j] = 1;
          queue[tail++] = j;
        }
      }
    }
  }

  /** The clear subtile nearest a map point, by rings of subtiles: -1 with none within the map. */
  private nearestIndex(clear: Uint8Array, mx: number, my: number) {
    const { sx, sy } = subtileAt(mx, my);
    const limit = Math.max(this.w, this.h);
    for (let r = 0; r < limit; r++) {
      let best = -1;
      let distance = Infinity;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = sx + dx;
          const y = sy + dy;
          if (x < 0 || y < 0 || x >= this.w || y >= this.h || !clear[y * this.w + x]) continue;
          const c = subtileCentre(x, y);
          const d = SimMath.hypot(c.x - mx, (c.y - my) * 2);
          if (d < distance) {
            distance = d;
            best = y * this.w + x;
          }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  /** Whether a world point stands in the way: off the map, in a wall, or where she can't walk to. */
  blocked(x: number, y: number) {
    const i = this.index(x - this.ox, y - this.oy);
    return i < 0 || !this.open[i];
  }

  /** (x, y), or the middle of the nearest subtile she can walk on. */
  nearestOpen(x: number, y: number) {
    if (!this.blocked(x, y)) return { x, y };
    const i = this.nearestIndex(this.open, x - this.ox, y - this.oy);
    return i < 0 ? { x, y } : this.centre(i);
  }

  /**
   * The spot nearest `wanted` (weighed as nearestOpen weighs it) that she walks to straight from `from`, with nothing in
   * the way (straightWay), inside `box` (world units) and at least `keepOff` from her: `wanted` itself, or a subtile's
   * middle. Null with none. Open ground alone can lie behind a wall from her, the way to it round a whole house (HOR-2456).
   * With `front`, the ground that far either side of it and that far down the screen in front of it is open too: a wall
   * there, a house's back wall just below it, is drawn over it. With `keep`, only a spot it keeps (HOR-9068: one clear
   * of the portals already open).
   */
  inPlainSight(
    from: { x: number; y: number },
    wanted: { x: number; y: number },
    box: { left: number; top: number; right: number; bottom: number },
    keepOff: number,
    front: { across: number; down: number } | null = null,
    keep: ((p: { x: number; y: number }) => boolean) | null = null,
  ) {
    const clearInFront = (p: { x: number; y: number }) => {
      if (!front) return true;
      // A subtile is 32 across and 16 down the screen: half that apart, none is stepped over.
      for (let dy = 0; dy <= front.down; dy += 8) {
        for (let dx = -front.across; dx <= front.across; dx += 16) if (this.blocked(p.x + dx, p.y + dy)) return false;
      }
      return true;
    };
    const fits = (p: { x: number; y: number }) =>
      p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom && SimMath.hypot(p.x - from.x, p.y - from.y) >= keepOff && clearInFront(p) && (!keep || keep(p));
    if (!this.blocked(wanted.x, wanted.y) && fits(wanted) && this.straightWay(from, wanted)) return { ...wanted };
    const near: { spot: { x: number; y: number }; d: number }[] = [];
    for (let i = 0; i < this.open.length; i++) {
      if (!this.open[i]) continue;
      const spot = this.centre(i);
      if (fits(spot)) near.push({ spot, d: SimMath.hypot(spot.x - wanted.x, (spot.y - wanted.y) * 2) });
    }
    near.sort((a, b) => a.d - b.d);
    return near.find(({ spot }) => this.straightWay(from, spot))?.spot ?? null;
  }

  /**
   * Whether she walks from `from` to `to` in a straight line, as route sends her: the way clear (clearWay) along it and
   * along its two sides a unit off. A line through a wall's very corner passes on its own, and from a step along it
   * route sees the wall and turns her off it.
   */
  private straightWay(from: { x: number; y: number }, to: { x: number; y: number }) {
    const d = SimMath.hypot(to.x - from.x, to.y - from.y) || 1;
    const nx = (from.y - to.y) / d;
    const ny = (to.x - from.x) / d;
    return [0, 1, -1].every((k) => this.clearWay(from.x + nx * k, from.y + ny * k, to.x + nx * k, to.y + ny * k));
  }

  /** Where a step from (x, y) by (dx, dy) ends, sliding along what's in the way as the camp's does (camp.ts slide). */
  slide(x: number, y: number, dx: number, dy: number) {
    const next = slide(this.grid, x - this.ox, y - this.oy, dx, dy);
    return { x: next.x + this.ox, y: next.y + this.oy };
  }

  /**
   * Whether the straight way from (x0, y0) to (x1, y1) is clear: every subtile the line crosses, walked one to the next
   * along the floor's axes (Amanatides and Woo), so a wall a subtile thick is never stepped over.
   */
  clearWay(x0: number, y0: number, x1: number, y1: number) {
    // Subtile space, from the map's (0, 0): cell (0, 0) spans [0, 5) each way (camp.ts subtileAt).
    const su = (x: number, y: number) => (((x - this.ox) / 80 + (y - this.oy) / 40) / 2 + 0.5) * SUBTILES;
    const sv = (x: number, y: number) => (((y - this.oy) / 40 - (x - this.ox) / 80) / 2 + 0.5) * SUBTILES;
    const u0 = su(x0, y0);
    const v0 = sv(x0, y0);
    const du = su(x1, y1) - u0;
    const dv = sv(x1, y1) - v0;
    let cu = Math.floor(u0);
    let cv = Math.floor(v0);
    const endU = Math.floor(u0 + du);
    const endV = Math.floor(v0 + dv);
    const stepU = Math.sign(du);
    const stepV = Math.sign(dv);
    const deltaU = stepU ? Math.abs(1 / du) : Infinity;
    const deltaV = stepV ? Math.abs(1 / dv) : Infinity;
    let nextU = stepU > 0 ? (cu + 1 - u0) * deltaU : stepU < 0 ? (u0 - cu) * deltaU : Infinity;
    let nextV = stepV > 0 ? (cv + 1 - v0) * deltaV : stepV < 0 ? (v0 - cv) * deltaV : Infinity;
    const shut = (u: number, v: number) => u < 0 || v < 0 || u >= this.w || v >= this.h || !this.open[v * this.w + u];
    for (let n = Math.abs(endU - cu) + Math.abs(endV - cv); n > 0; n--) {
      if (nextU < nextV) {
        cu += stepU;
        nextU += deltaU;
      } else {
        cv += stepV;
        nextV += deltaV;
      }
      if (shut(cu, cv)) return false;
    }
    return true;
  }

  /**
   * `flow`'s steps from `to`'s subtile to every other she can walk to, found again once `to` is on a new subtile, no
   * more often than FLOW_EVERY: 8 ways, never cutting a wall's corner.
   */
  private spread(flow: Flow, to: { x: number; y: number }, time: number) {
    const from = this.index(to.x - this.ox, to.y - this.oy);
    if (from === flow.from || (time - flow.at < FLOW_EVERY && flow.from >= 0) || from < 0 || !this.open[from]) return;
    flow.from = from;
    flow.at = time;
    const { w, h, open, queue } = this;
    const { distance } = flow;
    distance.fill(-1);
    let head = 0;
    let tail = 0;
    queue[tail++] = from;
    distance[from] = 0;
    while (head < tail) {
      const i = queue[head++];
      const sx = i % w;
      const sy = (i - sx) / w;
      for (const [ax, ay] of STEPS) {
        const nx = sx + ax;
        const ny = sy + ay;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (!open[j] || distance[j] >= 0) continue;
        // No cutting a wall's corner: a step across both axes needs both of its sides clear.
        if (ax && ay && !(open[sy * w + nx] && open[ny * w + sx])) continue;
        distance[j] = distance[i] + 1;
        queue[tail++] = j;
      }
    }
  }

  /**
   * Which way a monster at (x, y) walks to reach `to` (the hero), as a unit vector: straight at her where nothing is
   * between them, else down the streets the way that's shortest, a few subtiles ahead along it (LOOK_AHEAD). Straight
   * at her where no way reaches her (she, or it, off the map: the clamp brings it back).
   */
  toward(x: number, y: number, to: { x: number; y: number }, time: number) {
    return this.way(this.hero, x, y, to, time);
  }

  /** Which way the hero at `from` walks to where a click sent her (`to`), as the monsters find her: D2's click paths. */
  route(from: { x: number; y: number }, to: { x: number; y: number }, time: number) {
    return this.way(this.goal, from.x, from.y, this.nearestOpen(to.x, to.y), time, to);
  }

  /**
   * Which way the mercenary at `from` runs to `to` (HOR-2113): to his place by her or at what he fights, down the
   * streets round the walls as she and the monsters go, on a way of his own so it never turns hers.
   */
  follow(from: { x: number; y: number }, to: { x: number; y: number }, time: number) {
    return this.way(this.merc, from.x, from.y, this.nearestOpen(to.x, to.y), time, to);
  }

  /**
   * The way she'd walk from `from` to `to` (HOR-3760: the camp's path to its waypoint), as world points from `from` to
   * `to`, its corners alone: down the steps from `to` on a flow of its own, so a click's way never turns it, each corner
   * the last subtile in plain sight of the one before. Null where no way reaches `to`.
   */
  trail(from: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number }[] | null {
    const goal = this.nearestOpen(to.x, to.y);
    // Its goal stands still (the waypoint): its steps are found once a goal, never held back by FLOW_EVERY.
    this.trailFlow.at = -Infinity;
    this.spread(this.trailFlow, goal, 0);
    const { w, h, open } = this;
    const { distance } = this.trailFlow;
    let i = this.index(from.x - this.ox, from.y - this.oy);
    if (i >= 0 && distance[i] < 0) i = this.besideOnFlow(distance, i);
    if (i < 0 || distance[i] < 0) return null;
    const steps: { x: number; y: number }[] = [];
    while (distance[i] > 0) {
      const sx = i % w;
      const sy = (i - sx) / w;
      let best = i;
      for (const [ax, ay] of STEPS) {
        const nx = sx + ax;
        const ny = sy + ay;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (distance[j] < 0 || distance[j] >= distance[best]) continue;
        if (ax && ay && !(open[sy * w + nx] && open[ny * w + sx])) continue;
        best = j;
      }
      if (best === i) break;
      i = best;
      steps.push(this.centre(i));
    }
    steps.push({ x: to.x, y: to.y });
    const corners = [{ x: from.x, y: from.y }];
    let last = corners[0];
    for (let k = 1; k < steps.length; k++) {
      if (this.clearWay(last.x, last.y, steps[k].x, steps[k].y)) continue;
      last = steps[k - 1];
      corners.push(last);
    }
    corners.push(steps[steps.length - 1]);
    return corners;
  }

  /** The way along `flow` from (x, y) to `to` (`aim`: where to head once there, `to` itself unless it lies in a wall). */
  private way(flow: Flow, x: number, y: number, to: { x: number; y: number }, time: number, aim = to) {
    const dx = aim.x - x;
    const dy = aim.y - y;
    const d = SimMath.hypot(dx, dy) || 1;
    const straight = { x: dx / d, y: dy / d };
    if (d < SIGHT && this.clearWay(x, y, to.x, to.y)) return straight;
    this.spread(flow, to, time);
    const { w, h, open } = this;
    const { distance } = flow;
    let i = this.index(x - this.ox, y - this.oy);
    // On a subtile off the way (beside one of the camp's people, whose room blocks it: camp.ts withObstacles), from the
    // nearest beside it that's on it.
    if (i >= 0 && distance[i] < 0) i = this.besideOnFlow(distance, i);
    if (i < 0 || distance[i] < 0) return straight;
    // Down the flow as far as LOOK_AHEAD, heading for the farthest of its subtiles in plain sight: a way round a
    // wall's corner, never across it.
    let next: { x: number; y: number } | null = null;
    for (let step = 0; step < LOOK_AHEAD && distance[i] > 0; step++) {
      const sx = i % w;
      const sy = (i - sx) / w;
      let best = i;
      for (const [ax, ay] of STEPS) {
        const nx = sx + ax;
        const ny = sy + ay;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (distance[j] < 0 || distance[j] >= distance[best]) continue;
        if (ax && ay && !(open[sy * w + nx] && open[ny * w + sx])) continue;
        best = j;
      }
      if (best === i) break;
      i = best;
      const at = distance[i] === 0 ? to : this.centre(i);
      if (next && !this.clearWay(x, y, at.x, at.y)) break;
      next = at;
    }
    if (!next) return straight;
    const nx = next.x - x;
    const ny = next.y - y;
    const nd = SimMath.hypot(nx, ny);
    return nd > 0.01 ? { x: nx / nd, y: ny / nd } : straight;
  }

  /** The subtile within two of `i` that's on `distance`'s way, the one nearest its end; -1 with none. */
  private besideOnFlow(distance: Int32Array, i: number) {
    const { w, h } = this;
    const sx = i % w;
    const sy = (i - sx) / w;
    let best = -1;
    for (let r = 1; r <= 2 && best < 0; r++) {
      for (let y = Math.max(0, sy - r); y <= Math.min(h - 1, sy + r); y++) {
        for (let x = Math.max(0, sx - r); x <= Math.min(w - 1, sx + r); x++) {
          const j = y * w + x;
          if (distance[j] >= 0 && (best < 0 || distance[j] < distance[best])) best = j;
        }
      }
    }
    return best;
  }

  /**
   * Where a monster comes in (enemies.ts offscreenPoint): the spot of the town's edge or doorways (spawns) out of the
   * view (`eye`, half its size) and within `reach` of the hero (short of where the field takes it for left behind:
   * field.ts LEFT_BEHIND) nearest `wanted`, where the game would have had it come from. With none in reach (the hero
   * in the open middle of the town), on the street nearest `wanted`, just out of view, as the game brings them in.
   */
  spawnPoint(wanted: { x: number; y: number }, eye: { x: number; y: number }, halfW: number, halfH: number, hero: { x: number; y: number }, reach: number) {
    let best: { x: number; y: number } | null = null;
    let distance = Infinity;
    for (const s of this.spawns) {
      if (Math.abs(s.x - eye.x) <= halfW + SPAWN_MARGIN && Math.abs(s.y - eye.y) <= halfH + SPAWN_MARGIN) continue;
      if (SimMath.hypot(s.x - hero.x, s.y - hero.y) > reach) continue;
      const d = SimMath.hypot(s.x - wanted.x, (s.y - wanted.y) * 2);
      if (d < distance) {
        distance = d;
        best = s;
      }
    }
    return best ? { ...best } : this.nearestOpen(wanted.x, wanted.y);
  }

  /** Where the camera looks: at `at`, held off the map's edge as the camp's is (camp.ts campEye). */
  eye(at: { x: number; y: number }, halfW: number, halfH: number): CampEye {
    const eye = campEye(this.grid, { x: at.x - this.ox, y: at.y - this.oy }, halfW, halfH);
    return { x: eye.x + this.ox, y: eye.y + this.oy, onMap: eye.onMap };
  }
}

/**
 * Where monsters come into the town (World.walls spawns), by subtile index: its edge, every street subtile beside the
 * ground that runs off the map (its tree line, its river, the road out), and its doorways, every street subtile with a
 * wall no more than DOOR_REACH off it on both sides along one of the floor's axes (a gap in a house's wall, a lane
 * between two). `open`: 1 where she can walk.
 */
export function spawnSpots(open: Uint8Array, w: number, h: number): number[] {
  const n = w * h;
  // What lies outside: the closed ground joined to the map's own edge.
  const outside = new Uint8Array(n);
  const queue = new Int32Array(n);
  let tail = 0;
  for (let sx = 0; sx < w; sx++) {
    for (const sy of [0, h - 1]) {
      const i = sy * w + sx;
      if (!open[i] && !outside[i]) ((outside[i] = 1), (queue[tail++] = i));
    }
  }
  for (let sy = 0; sy < h; sy++) {
    for (const sx of [0, w - 1]) {
      const i = sy * w + sx;
      if (!open[i] && !outside[i]) ((outside[i] = 1), (queue[tail++] = i));
    }
  }
  for (let head = 0; head < tail; head++) {
    const i = queue[head];
    const sx = i % w;
    const sy = (i - sx) / w;
    for (let k = 0; k < 4; k++) {
      const nx = sx + STEPS[k][0];
      const ny = sy + STEPS[k][1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (!open[j] && !outside[j]) ((outside[j] = 1), (queue[tail++] = j));
    }
  }
  const closed = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h || !open[y * w + x];
  const wallWithin = (x: number, y: number, ax: number, ay: number) => {
    for (let k = 1; k <= DOOR_REACH; k++) if (closed(x + ax * k, y + ay * k)) return true;
    return false;
  };
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!open[i]) continue;
    const sx = i % w;
    const sy = (i - sx) / w;
    let edge = false;
    for (let k = 0; k < 4 && !edge; k++) {
      const nx = sx + STEPS[k][0];
      const ny = sy + STEPS[k][1];
      edge = nx < 0 || ny < 0 || nx >= w || ny >= h || outside[ny * w + nx] === 1;
    }
    const door = (wallWithin(sx, sy, 1, 0) && wallWithin(sx, sy, -1, 0)) || (wallWithin(sx, sy, 0, 1) && wallWithin(sx, sy, 0, -1));
    if (edge || door) out.push(i);
  }
  return out;
}
