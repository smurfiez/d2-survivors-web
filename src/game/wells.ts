// Wells (HOR-4959): D2's, in the areas whose levels lay them, where the hero can walk to them as she can to a shrine.
//
// D2 1.14d: a level's object groups lay a well in an 8×8-tile room at their roll (the jungle's 51 in 100, Kurast's
// 34, the Bloody Foothills' 13, the snowy Barricade's 26), while the level stands fewer than four and no more than one
// for every eight rooms it has laid, and none within 100 subtiles of another along either of the floor's axes. Its
// objects.txt row (OperateFn 22, InitFn 16) holds two uses (Parm2 1, twice); each one gives back Parm1 of 256 (half)
// of her life, mana and stamina where they aren't full, cures poison, freezing and curses, and heals her pets to full;
// a use counts only if it did something. It steps its look down as it empties, NU full, OP half, ON dry, and gets a use
// back Parm0 frames (750, 30 seconds) after the last. It blocks walking at its SizeX × SizeY.
//
// Here: the D2 rooms (stamps.ts CELL) that come near are counted as the area's laid rooms, each rolled at its chance; a
// room that rolls one puts a well at a spot in it she can reach (scenery.ts reachableSpot), off the screen, at D2's
// spacing and its four an area. Walking into it uses it. Well is pure, for the tests; Wells draws them.
import { SimMath } from './simMath.ts';
import { Sprite } from 'pixi.js';
import { play } from './audio.ts';
import { minionsOf } from './minions.ts';
import { hash, toWorld } from './presets.ts';
import { fieldRadius } from './reach.ts';
import type { PropArt } from './scenery.ts';
import { coversHero, seeStep } from './seeThrough.ts';
import { CELL, cellMeets, cellsIn } from './stamps.ts';
import type { World } from './types.ts';

/** A well's uses full, and the seconds it takes to get one back (objects.txt Parm2 twice; Parm0 750 frames at 25 a second). */
export const USES = 2;
export const REFILL = 30;
/** What each use gives back of her life and mana: objects.txt Parm1, 128 of 256. */
export const RESTORE = 0.5;
/** At most this many in an area, and one for every this many of its rooms laid. */
export const MAX_WELLS = 4;
export const ROOMS_A_WELL = 8;
/** None within this many subtiles of another along either of the floor's axes. */
export const SPACING = 100;
/** She uses one walking this near its floor circle (world units, past her own radius). */
const TOUCH = 6;
/** Rooms are counted, and their wells laid, this far past the screen's edge, so none rises in view. */
const AHEAD = 400;
/** Wells left behind this many view radii away are gone (their spots still keep the next ones apart). */
const FORGET = 2.4;
/** Floor a well needs from standing scenery. */
const ROOM = 50;
/** D2's sound as a well is drunk from (sounds.txt object_well). */
export const WELL_SOUND = 'well.use';

type Point = { x: number; y: number };
export type WellMode = 'NU' | 'OP' | 'ON';

/** World units to subtiles on the floor's axes: +sx is (16, 8) on the screen, +sy is (-16, 8). */
export const toSubtiles = (x: number, y: number) => ({ sx: (x / 16 + y / 8) / 2, sy: (y / 8 - x / 16) / 2 });

/** Whether a well at (x, y) keeps D2's spacing from the area's others: SPACING subtiles apart along both axes. */
export function spaced(x: number, y: number, others: readonly Point[]) {
  const at = toSubtiles(x, y);
  return others.every((w) => {
    const other = toSubtiles(w.x, w.y);
    return Math.abs(other.sx - at.sx) >= SPACING && Math.abs(other.sy - at.sy) >= SPACING;
  });
}

/** Whether an area that has laid `rooms` rooms and `wells` wells may lay another: D2's four, and its one in eight. */
export const roomFor = (wells: number, rooms: number) => wells < MAX_WELLS && wells <= Math.floor(rooms / ROOMS_A_WELL);

/** The look a well shows with `uses` left: NU full, OP half, ON dry, as D2 steps its mode down. */
export const wellMode = (uses: number): WellMode => (uses >= USES ? 'NU' : uses > 0 ? 'OP' : 'ON');

/** What a use works on: her life and mana, her afflictions, her pets. */
export interface Drinker {
  life: number;
  maxLife: number;
  /** Her mana pools (World.mana, World.shield), where she has them. */
  pools: { mana: number; max: number }[];
  /** Whether poison, chill, freezing or a curse is on her (the use cures them). */
  afflicted: boolean;
  cure(): void;
  /** Her mercenary and summons, each healed to full by a use. */
  pets: { life: number; maxLife: number }[];
}

/** One well: its uses, and when the next one comes back. */
export class Well {
  readonly x: number;
  readonly y: number;
  uses = USES;
  /** World time a use comes back, while it isn't full. */
  private refillAt = Infinity;

  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  get mode() {
    return wellMode(this.uses);
  }

  /** At world time `time`: a use back REFILL seconds after the last, one at a time. */
  tick(time: number) {
    if (this.uses < USES && time >= this.refillAt) {
      this.uses++;
      this.refillAt = this.uses < USES ? time + REFILL : Infinity;
    }
  }

  /**
   * She uses it at world time `time`: half her life and mana back where they aren't full, her afflictions cured, her
   * pets healed to full. Whether it did anything, which is when it spends a use, as D2's does. Dry, nothing.
   */
  use(time: number, d: Drinker): boolean {
    if (this.uses <= 0) return false;
    let used = false;
    if (d.life < d.maxLife) {
      d.life = Math.min(d.maxLife, d.life + d.maxLife * RESTORE);
      used = true;
    }
    for (const pool of d.pools) {
      if (pool.mana >= pool.max) continue;
      pool.mana = Math.min(pool.max, pool.mana + pool.max * RESTORE);
      used = true;
    }
    if (d.afflicted) {
      d.cure();
      used = true;
    }
    for (const pet of d.pets) {
      if (pet.life >= pet.maxLife) continue;
      pet.life = pet.maxLife;
      used = true;
    }
    if (!used) return false;
    this.uses--;
    this.refillAt = time + REFILL;
    return true;
  }

  /** Whether a body of radius `r` at `at` walks into it, its floor circle `block` round its feet. */
  touches(at: Point, r: number, block: number) {
    return SimMath.hypot(at.x - this.x, (at.y - this.y) * 2) <= block + r + TOUCH;
  }
}

/** An area's wells as the scenery manifest gives them, sliced: its looks by mode, its floor circle, its chance a room. */
export interface WellArt {
  modes: Record<WellMode, PropArt>;
  block: number;
  chance: number;
}

/** What a use works on in a run: hers, her mercenary's and her summons'. */
export function drinkerOf(world: World): Drinker {
  const { player, afflictions: a } = world;
  const pets = minionsOf(world).map((m) => m as { life: number; maxLife: number });
  if (world.merc?.standing) pets.push(world.merc.player);
  return {
    life: player.life,
    maxLife: player.maxLife,
    pools: [world.mana, world.shield].filter((p): p is NonNullable<typeof p> => !!p),
    afflicted: a.poison.left > 0 || a.chill > 0 || a.frozen > 0 || a.amplify > 0 || a.decrepify > 0,
    cure() {
      a.poison = { dps: 0, left: 0 };
      a.chill = 0;
      a.frozen = 0;
      a.amplify = 0;
      a.decrepify = 0;
    },
    pets,
  };
}

interface Standing {
  well: Well;
  art: WellArt;
  sprite: Sprite;
  glow: Sprite | null;
  mode: WellMode | null;
  phase: number;
  see: number;
}

/** The field's wells: laid as the area's rooms come near, used as she walks into one. */
export class Wells {
  private standing: Standing[] = [];
  /** The area's rooms counted (by cell), and where its wells were laid: kept apart from them while it lasts. */
  private area: { name: string | null; seen: Set<number>; rooms: number; laid: Point[] } = { name: null, seen: new Set(), rooms: 0, laid: [] };
  private readonly reachable: (x: number, y: number, from: Point, body: number) => Point;
  private readonly blocked: (x: number, y: number, r: number) => boolean;

  constructor(reachable: (x: number, y: number, from: Point, body: number) => Point, blocked: (x: number, y: number, r: number) => boolean) {
    this.reachable = reachable;
    this.blocked = blocked;
  }

  /** The wells standing. */
  get spots(): readonly Well[] {
    return this.standing.map((s) => s.well);
  }

  /**
   * The art the standing wells draw (HOR-5051): one left behind in the last area stands till she's FORGET away, so its
   * set's pages are held till then (scenery.ts drawn). Freed under it, it drew as a black square.
   */
  get drawing(): ReadonlySet<WellArt> {
    return new Set(this.standing.map((s) => s.art));
  }

  /**
   * The standing wells' floor circles, where they push her out (pushOut): scenery.ts openSpot keeps a drop, a chest or a
   * portal out of them as out of a prop's footprint (HOR-5776).
   */
  get footprints(): readonly { x: number; y: number; block: number }[] {
    return this.standing.map((s) => ({ x: s.well.x, y: s.well.y, block: s.art.block }));
  }

  /** Where the area's wells were laid, standing or left behind (for the tests). */
  get laid(): readonly Point[] {
    return this.area.laid;
  }

  /** A frame: the area's rooms that come near are rolled, each well plays its look, and she uses one she walks into. */
  update(world: World, art: WellArt | null, area: string | null, seed: number) {
    if (area !== this.area.name) this.area = { name: area, seen: new Set(), rooms: 0, laid: [] };
    if (art) this.lay(world, art, seed);
    const { player } = world;
    const forget = fieldRadius(world.view) * FORGET;
    for (const s of this.standing) {
      if (SimMath.hypot(player.x - s.well.x, player.y - s.well.y) > forget) {
        remove(s);
        continue;
      }
      s.well.tick(world.time);
      // What stands in the way: she's kept out of its floor circle, as from a blocking prop.
      pushOut(player, s.well, s.art.block + player.radius);
      if (player.life > 0 && s.well.touches(player, player.radius, s.art.block)) {
        const d = drinkerOf(world);
        if (s.well.use(world.time, d)) {
          player.life = d.life;
          play(WELL_SOUND);
        }
      }
      this.show(world, s);
    }
    this.standing = this.standing.filter((s) => !s.sprite.destroyed);
  }

  /** Rolls each of the area's rooms as it comes within AHEAD of the screen, and lays a well where one comes. */
  private lay(world: World, art: WellArt, seed: number) {
    const { player, view } = world;
    const x0 = player.x - view.halfW - AHEAD;
    const x1 = player.x + view.halfW + AHEAD;
    const y0 = player.y - view.halfH - AHEAD;
    const y1 = player.y + view.halfH + AHEAD;
    const cells = cellsIn(x0, y0, x1, y1);
    const area = this.area;
    for (let cx = cells.cx0; cx <= cells.cx1; cx++) {
      for (let cy = cells.cy0; cy <= cells.cy1; cy++) {
        const key = (cx + 0x8000) * 0x10000 + (cy + 0x8000);
        if (area.seen.has(key) || !cellMeets(cx, cy, x0, y0, x1, y1)) continue;
        area.seen.add(key);
        area.rooms++;
        if (!roomFor(area.laid.length, area.rooms) || hash(cx, cy, seed) >= art.chance) continue;
        // A tile inside the room, off its edge row and column.
        const tile = { tx: cx * CELL + 1 + Math.floor(hash(cx, cy, seed + 1) * (CELL - 2)), ty: cy * CELL + 1 + Math.floor(hash(cx, cy, seed + 2) * (CELL - 2)) };
        const want = toWorld(tile.tx, tile.ty);
        // Not where it rises in view.
        if (Math.abs(want.x - player.x) < view.halfW + 40 && Math.abs(want.y - player.y) < view.halfH + 40) continue;
        const spot = this.reachable(want.x, want.y, player, ROOM);
        if (this.blocked(spot.x, spot.y, ROOM) || !spaced(spot.x, spot.y, area.laid)) continue;
        area.laid.push(spot);
        this.add(world, art, spot);
      }
    }
  }

  private add(world: World, art: WellArt, at: Point) {
    const sprite = new Sprite(art.modes.NU.frames[0]);
    sprite.position.set(at.x, at.y);
    sprite.zIndex = at.y;
    world.layer.addChild(sprite);
    const glow = art.modes.NU.glow || art.modes.OP.glow ? new Sprite() : null;
    if (glow) {
      glow.position.set(at.x, at.y);
      glow.zIndex = at.y + 0.5;
      glow.blendMode = 'add';
      world.layer.addChild(glow);
    }
    this.standing.push({ well: new Well(at.x, at.y), art, sprite, glow, mode: null, phase: hash(Math.round(at.x), Math.round(at.y), 5) * 10, see: 1 });
  }

  /** Its look for its uses, playing at its rate, and see-through while it covers her. */
  private show(world: World, s: Standing) {
    const look = s.art.modes[s.well.mode];
    if (s.mode !== s.well.mode) {
      s.mode = s.well.mode;
      s.sprite.anchor.set(look.anchorX, look.anchorY);
      if (s.glow && look.glow) s.glow.anchor.set(look.glow.anchorX, look.glow.anchorY);
    }
    const frame = look.fps > 0 ? Math.floor((world.time + s.phase) * look.fps) % look.frames.length : 0;
    s.sprite.texture = look.frames[frame];
    if (s.glow) {
      s.glow.visible = !!look.glow;
      if (look.glow) s.glow.texture = look.glow.frames[frame % look.glow.frames.length];
    }
    const see = seeStep(s.see, coversHero(look, s.well.x, s.well.y, s.sprite.zIndex, world.player));
    if (see !== s.see) {
      s.see = see;
      s.sprite.alpha = see;
      if (s.glow) s.glow.alpha = see;
    }
  }

  /** Takes them all off the field (a new act, or the run restarted). */
  clear() {
    for (const s of this.standing) remove(s);
    this.standing = [];
    this.area = { name: null, seen: new Set(), rooms: 0, laid: [] };
  }
}

function remove(s: Standing) {
  if (!s.sprite.destroyed) s.sprite.destroy();
  if (s.glow && !s.glow.destroyed) s.glow.destroy();
}

/** Moves a body out to `min` from a well's feet, measured on the floor (scenery.ts's pushOut). */
function pushOut(body: Point, at: Point, min: number) {
  const dx = body.x - at.x;
  const dy = (body.y - at.y) * 2;
  const d = SimMath.hypot(dx, dy);
  if (d >= min) return;
  const n = d > 1e-6 ? { x: dx / d, y: dy / d } : { x: 1, y: 0 };
  body.x = at.x + n.x * min;
  body.y = at.y + (n.y * min) / 2;
}
