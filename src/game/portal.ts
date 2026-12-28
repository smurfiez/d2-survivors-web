// The way on after an act boss falls (HOR-132): D2's red portal (objects.txt's Permanent Town Portal, the one to
// Tristram and the Cow Level) opens where the boss fell, and the screen fades to black before D2's loading screen. The
// endgame's way home (exitPortals.ts) is D2's blue Town Portal, the one a scroll opens (HOR-8286).
import { SimMath } from './simMath.ts';
import { ColorMatrixFilter, Graphics, Sprite, Texture } from 'pixi.js';
import { PORTAL_DWELL, portalEntry, type PortalEntry } from './actPortal.ts';
import type { MissileAnim } from './missiles.ts';
import { lockstepTimed } from './timings.ts';
import type { MapWalls } from './tristramMap.ts';
import type { Missile, World } from './types.ts';

/** extract-scenery.ts's names for the portal's gate (drawn solid) and its swirl (drawn as light). */
const ART = 'redportal';
const GLOW = 'redportal.glow';
/**
 * And the blue Town Portal's (objects.txt's TP, HOR-8286): the same gate's box, frames and pace as the red one's, so the
 * blue one plays as the red one does and only its picture differs.
 */
const BLUE_ART = 'blueportal';
const BLUE_GLOW = 'blueportal.glow';
/** How near (world units, from the hero's feet to the portal's) walking in takes. */
const REACH = 22;
/** Kept this far from the hero as it opens, so it isn't entered the moment it appears. */
const CLEARANCE = 70;
/** And this far inside the screen's edges, so it's always in sight (exitPortals.ts lays its row by the same). */
export const PORTAL_MARGIN = { x: 60, top: 110, bottom: 40 };
/** In Tristram, the open ground it wants in front of it (down the screen) and either side: no wall drawn over its gate. */
const IN_FRONT = { across: 40, down: 120 };
/** The fill round its foot as she stands in it (HOR-3782): its half sizes (world units), and its colour, the swirl's. */
const FILL_RX = 34;
const FILL_RY = 17;
const FILL_COLOR = 0xffb060;
/** A finger's slack round its gate for a tap on it (world units). */
const TAP_SLACK = 12;

/** A piece's sheet as scenery.json's missiles have it (scenery.ts MissileSheet): what its picture's numbers are. */
interface PortalSheet {
  directions: number;
  framesPerDirection: number;
  frameWidth: number;
  frameHeight: number;
  originX: number;
  originY: number;
  fps: number;
  blend: 'add' | 'normal';
  loopStart?: number;
  loopEnd?: number;
  light?: { radius: number; color: number };
}

/** scenery.json's missile sheets as they came in (loadScenery, before any run), to read at once; null till then. */
let sheetsIn: Record<string, PortalSheet> | null = null;

/** Keeps scenery.json's missile sheets (scenery.ts loadScenery): the gate's and swirl's numbers, art or not. */
export function knowPortalSheets(sheets: Record<string, PortalSheet>) {
  sheetsIn = sheets;
}

/**
 * The sheet of `name` a lockstep run plays the portal by (HOR-8157): its numbers whatever this page's picture does, the
 * same numbers its picture has once in (scenery.ts loadMissileSheets). Null outside lockstep, or without the sheet.
 */
function playedSheet(name: string): PortalSheet | null {
  return lockstepTimed() ? (sheetsIn?.[name] ?? null) : null;
}

/** A piece as its sheet's numbers make it, its frames empty: what a lockstep run plays where the picture isn't in. */
function bareAnim(info: PortalSheet): MissileAnim {
  return {
    frames: Array.from({ length: info.directions }, () => Array.from({ length: info.framesPerDirection }, () => Texture.EMPTY)),
    directions: info.directions,
    framesPerDirection: info.framesPerDirection,
    anchorX: info.originX / info.frameWidth,
    anchorY: info.originY / info.frameHeight,
    fps: info.fps,
    blend: info.blend,
    loop: info.loopStart !== undefined && info.loopEnd !== undefined ? [info.loopStart, info.loopEnd] : null,
    explosion: null,
    overlay: null,
    light: info.light ?? null,
  };
}

export class Portal {
  readonly x: number;
  readonly y: number;
  /** The gate and swirl as lasting missiles: updateMissiles plays them, lighting.ts casts the gate's light (red, the blue one's blue) before the fight's (cue, HOR-5775). */
  private pieces: Missile[] = [];
  /** Without the extracted art, a plain oval (red, or blue for the blue one) in its place. */
  private placeholder: Graphics | null = null;
  /** How she goes in (HOR-3782, actPortal.ts portalEntry): called by a click, a tap or the pad's interact, or stood in. */
  readonly entry: PortalEntry = { called: false, stood: 0 };
  /** The fill round its foot while she stands in it uncalled, toward PORTAL_DWELL. */
  private fill: Graphics | null = null;
  /** She was in it last frame (HOR-4616). */
  private inside = false;
  /** She walked into it and out again uncalled (HOR-4616): Game says how to go through, once a session. */
  missed = false;

  /**
   * Opens near (x, y), where the boss fell, but in view, not on top of the hero, and where she can walk to it. `free`:
   * at (x, y) itself, wherever that is (the treasure thief's way out, HOR-2552, which takes no one but him). `apart`:
   * on Tristram's map, the rules a spot keeps from portals open beside it, strictest first (exitPortals.ts, HOR-9068).
   */
  constructor(world: World, x: number, y: number, free = false, look: { blue?: boolean } = {}, apart: readonly Keep[] = []) {
    const { player, view } = world;
    if (!free) {
      ({ x, y } = portalInView({ x, y }, player, view));
      const dx = x - player.x;
      const dy = y - player.y;
      const d = SimMath.hypot(dx, dy);
      if (d < CLEARANCE) {
        const [ux, uy] = d > 1 ? [dx / d, dy / d] : [0, -1];
        x = player.x + ux * CLEARANCE;
        y = player.y + uy * CLEARANCE;
      }
    }
    // In Tristram's map (HOR-2032) the screen's edge or the clearance can land it in a wall, in a burnt house she
    // can't get into (HOR-2248), or behind one, a walk round the house away (HOR-2456): on the nearest ground she walks
    // straight to instead, on her screen. Uber Tristram (HOR-6185) is a tier's act on the same map, and its exit stood
    // behind the town's stone fence (HOR-6865). Only there: an act boss's portal elsewhere keeps the spot in view.
    // Two portals asked for apart came to one street point by a wall (HOR-9068): each keeps clear of those open first.
    if ((world.tristram || world.terror?.finale) && world.walls) ({ x, y } = openInView(world, world.walls, x, y, apart));
    this.x = x;
    this.y = y;
    // In a lockstep run (an online one and its replay) the gate and its swirl are there whatever this page's art holds
    // (HOR-8157): they're missiles the world's checksum counts, and the gate's footprint is when she goes through and
    // where the act's end piles its loot (under). A page whose red portal hadn't loaded had none, and parted from its
    // replay from the portal's opening on. Without the picture they're its numbers, and the red oval draws them.
    // The blue one (HOR-8286) is the red one's pieces, played the same, dressed in D2's Town Portal: its gate and swirl
    // where this page has them, else the red ones turned blue (an extraction from before them).
    let drawn = false;
    for (const [name, blueName, z] of [
      [ART, BLUE_ART, 1],
      [GLOW, BLUE_GLOW, 2],
    ] as const) {
      const art = world.art.missiles[name];
      const sheet = art ? null : playedSheet(name);
      const played = art ?? (sheet ? bareAnim(sheet) : undefined);
      // Offline a piece is there where its picture is; in a lockstep run where the red one's numbers are (HOR-8157).
      const blueArt = look.blue ? world.art.missiles[blueName] : undefined;
      const anim = blueArt && (played || !lockstepTimed()) ? blueArt : played;
      if (!anim) continue;
      if (art || anim === blueArt) drawn = true;
      const sprite = new Sprite(anim.frames[0][0]);
      sprite.anchor.set(anim.anchorX, anim.anchorY);
      // Without the blue art, the red gate and swirl turned blue (HOR-8155). Drawn only: what plays is the same piece.
      if (look.blue && anim !== blueArt) sprite.filters = [blueShift()];
      sprite.blendMode = anim.blend;
      sprite.position.set(x, y);
      sprite.zIndex = y + z;
      world.layer.addChild(sprite);
      const piece: Missile = { anim, direction: 0, time: 0, duration: Infinity, x, y, vx: 0, vy: 0, follow: null, orbit: null, dead: false, sprite, cue: true };
      world.missiles.push(piece);
      this.pieces.push(piece);
    }
    if (!drawn) {
      const [outer, inner] = look.blue ? [0x2050ff, 0x80c0ff] : [0xff3020, 0xffc080];
      const g = new Graphics().ellipse(0, -36, 18, 34).fill({ color: outer, alpha: 0.75 }).ellipse(0, -36, 10, 26).fill({ color: inner, alpha: 0.6 });
      g.position.set(x, y);
      g.zIndex = y + 1;
      world.layer.addChild(g);
      this.placeholder = g;
    }
  }

  /**
   * Whether the hero is standing in it: her feet by its foot, or anywhere on its gate as drawn (HOR-4616), where she
   * looks to be in it. Only its foot counted, a third of its height, and keys players stopped higher up saw nothing.
   */
  reached(world: World) {
    const { player } = world;
    return SimMath.hypot(player.x - this.x, player.y - this.y) < REACH + player.radius || this.under(player.x, player.y);
  }

  /**
   * Whether a world point is on its gate's picture, or a finger's width round it on a touch screen (`touch`): a click or
   * tap there calls it (HOR-3782).
   */
  under(x: number, y: number, touch = false) {
    const slack = touch ? TAP_SLACK : 0;
    // In a lockstep run by its sheet's numbers, never its picture's (HOR-8157): the same once the picture is in.
    const sheet = playedSheet(ART);
    const sprite = sheet ? undefined : this.pieces[0]?.sprite;
    const width = sheet ? sheet.frameWidth : sprite ? sprite.texture.width : 36;
    const height = sheet ? sheet.frameHeight : sprite ? sprite.texture.height : 70;
    const left = sheet ? this.x - sheet.originX : sprite ? sprite.x - sprite.anchor.x * width : this.x - 18;
    const top = sheet ? this.y - sheet.originY : sprite ? sprite.y - sprite.anchor.y * height : this.y - 70;
    return x >= left - slack && x <= left + width + slack && y >= top - slack && y <= top + height + slack;
  }

  /**
   * Whether she goes through it this frame (HOR-3782, actPortal.ts portalEntry): in it once called, or after standing
   * still in it PORTAL_DWELL, its fill round its foot meanwhile. `open`: it takes anyone yet (not in its first
   * PORTAL_OPENING). Out of it again uncalled, she `missed` it (HOR-4616).
   */
  through(world: World, dt: number, open = true) {
    const inside = open && this.reached(world);
    const go = portalEntry(this.entry, inside, world.player.stillFor > 0, dt);
    if (this.inside && !inside && !this.entry.called) this.missed = true;
    this.inside = inside;
    this.drawFill(world, go ? 0 : this.entry.stood / PORTAL_DWELL);
    return go;
  }

  /** The fill round its foot, `share` of the way round from its top (none at 0), over its gate's foot. */
  private drawFill(world: World, share: number) {
    if (share <= 0) {
      if (this.fill && !this.fill.destroyed) this.fill.visible = false;
      return;
    }
    if (!this.fill || this.fill.destroyed) {
      this.fill = new Graphics();
      this.fill.zIndex = this.y + 3;
      world.layer.addChild(this.fill);
    }
    const g = this.fill.clear();
    g.visible = true;
    g.ellipse(this.x, this.y, FILL_RX, FILL_RY).stroke({ color: 0x000000, width: 5, alpha: 0.45 });
    const steps = Math.max(2, Math.ceil(48 * share));
    for (let i = 0; i <= steps; i++) {
      const a = -Math.PI / 2 + (i / steps) * share * Math.PI * 2;
      const px = this.x + SimMath.cos(a) * FILL_RX;
      const py = this.y + SimMath.sin(a) * FILL_RY;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.stroke({ color: FILL_COLOR, width: 3, alpha: 0.95 });
  }

  /** Closes it: the missiles end on their next update (hidden until then), the placeholder at once. */
  remove() {
    for (const piece of this.pieces) {
      piece.duration = 0;
      piece.sprite.visible = false;
    }
    this.pieces = [];
    this.placeholder?.destroy();
    this.placeholder = null;
    if (this.fill && !this.fill.destroyed) this.fill.destroy();
    this.fill = null;
  }
}

/** A rule a portal's spot keeps (MapWalls.inPlainSight's `keep`): clear of the portals open beside it (HOR-9068). */
export type Keep = (p: { x: number; y: number }) => boolean;

/**
 * The ground nearest (x, y) that the hero walks to straight, nothing between, inside her screen's margins and the
 * clearance off her (MapWalls.inPlainSight). Open ground alone wasn't enough (HOR-2456): behind a house's wall the way
 * to it went round the house, out of sight, and a click on it gave up as she first walked away from it (camp.ts
 * Headway). And with open ground in front of it (IN_FRONT), so no house's wall is drawn over its gate. She stands in the
 * open herself, so there's always some: with a wall in front before none, nearer her than the clearance before that.
 * With `apart` (HOR-9068), clear of the portals open beside it first, by each rule in turn, strictest first: two wanted
 * spots by one wall came to the same street point, one portal on the other, before a wall drawn over a gate.
 */
export function openInView(world: Pick<World, 'player' | 'view'>, walls: MapWalls, x: number, y: number, apart: readonly Keep[] = []) {
  const { player, view } = world;
  const box = {
    left: player.x - view.halfW + PORTAL_MARGIN.x,
    right: player.x + view.halfW - PORTAL_MARGIN.x,
    top: player.y - view.halfH + PORTAL_MARGIN.top,
    bottom: player.y + view.halfH - PORTAL_MARGIN.bottom,
  };
  const wanted = { x, y };
  for (const keep of [...apart, null]) {
    const spot =
      walls.inPlainSight(player, wanted, box, CLEARANCE, IN_FRONT, keep) ?? walls.inPlainSight(player, wanted, box, CLEARANCE, null, keep) ?? walls.inPlainSight(player, wanted, box, 0, null, keep);
    if (spot) return spot;
  }
  return walls.nearestOpen(x, y);
}

/**
 * A black veil over the run (under the front end's loading screen), faded in and out on its own clock rather than the
 * game's, which stands still while it's up.
 */
export class Veil {
  private root = document.createElement('div');

  constructor() {
    this.root.id = 'act-veil';
    Object.assign(this.root.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '40',
      background: '#000',
      opacity: '0',
      pointerEvents: 'none',
      visibility: 'hidden',
    });
    document.body.append(this.root);
  }

  /** Fades to black over `seconds`; resolves once it's black. */
  down(seconds: number) {
    return this.fade(1, seconds);
  }

  /** Fades back to the run over `seconds`. */
  up(seconds: number) {
    return this.fade(0, seconds);
  }

  /** Gone at once (a new run). */
  clear() {
    this.root.style.transition = 'none';
    this.root.style.opacity = '0';
    this.root.style.visibility = 'hidden';
  }

  private fade(opacity: number, seconds: number) {
    const style = this.root.style;
    style.visibility = 'visible';
    style.pointerEvents = opacity ? 'auto' : 'none';
    style.transition = 'none';
    void this.root.offsetWidth;
    style.transition = `opacity ${seconds}s linear`;
    style.opacity = String(opacity);
    // A timer rather than transitionend, which a hidden tab or an unchanged opacity never fires.
    return new Promise<void>((resolve) =>
      setTimeout(() => {
        if (!opacity) style.visibility = 'hidden';
        resolve();
      }, seconds * 1000),
    );
  }
}

/** The red portal's art turned blue (HOR-8155): the Town Portal's stand-in where its own art isn't in (HOR-8286). */
function blueShift() {
  const filter = new ColorMatrixFilter();
  filter.hue(-150, false);
  return filter;
}

/**
 * Where a portal opening at `at` stands on the screen round the hero (`player`, the view's half sizes): PORTAL_MARGIN
 * inside its edges. Pure, so a row laid out beforehand (exitPortals.ts exitSpots) stands where the portals do.
 */
export function portalInView(at: { x: number; y: number }, player: { x: number; y: number }, view: { halfW: number; halfH: number }) {
  return {
    x: clamp(at.x, player.x - view.halfW + PORTAL_MARGIN.x, player.x + view.halfW - PORTAL_MARGIN.x),
    y: clamp(at.y, player.y - view.halfH + PORTAL_MARGIN.top, player.y + view.halfH - PORTAL_MARGIN.bottom),
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
