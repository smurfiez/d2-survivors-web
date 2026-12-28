// The camp's way out, shown without a word (HOR-3760): players who read neither English nor Korean walked the camp for
// minutes and never found the waypoint, whose only pointers were a line of text and its name (campHint.ts, HOR-1290,
// HOR-2778). Till the save first takes it, the waypoint's own D2 glow pulses with a ring going out on the ground round
// it and an arrow bobbing over it, a trail of chevrons on the ground leads to it down the way she'd walk from wherever
// she stands (MapWalls.trail, round the palisade and the tents), and an arrow at the screen's edge points to it while
// it's off the screen. No popup, nothing that holds the camp, no second exit: HOR-2778's rules.
import { Container, Graphics, type Sprite } from 'pixi.js';
import { GROUND_Z } from './config.ts';
import { arrow, arrowInsets, edgeArrow, type ScreenFrame } from './thief.ts';
import type { MapWalls } from './tristramMap.ts';

/** The cue's colour: the waypoint's own light (objects.txt's blue, 100 100 255), paled so it reads on the grass. */
export const CUE_COLOR = 0x94a8ff;
/** World units between the trail's chevrons, counted back from the waypoint so they stand still as she walks. */
export const TRAIL_STEP = 40;
/** The trail starts this far out from the waypoint's middle (its stone circle's half-width and a little)... */
export const TRAIL_FROM_WAYPOINT = 110;
/** ...and stops this short of her, so it never lies under her feet. */
export const TRAIL_FROM_HERO = 48;
/** How fast the trail's light runs along it toward the waypoint (world units a second), and its wavelength. */
const TRAIL_SPEED = 160;
const TRAIL_WAVE = 240;
/** Her way to it is found again once she's this far from where it was last found (world units), or this often (s). */
const RETRACE_MOVE = 12;
const RETRACE_EVERY = 0.5;
/** The arrow at the screen's edge: from its middle to its point (screen pixels). */
const EDGE_SIZE = 22;
/** Over the waypoint: the arrow's tip this high over its middle, clear of its name (CampView's label at 60). */
const MARK_HEIGHT = 80;

/** A chevron of the trail: where it lies, which way it points (radians, on the screen), and how far it is from the end. */
export interface TrailMark {
  x: number;
  y: number;
  angle: number;
  /** World units along the way to the waypoint's middle. */
  left: number;
}

/**
 * Where the trail's chevrons lie along `way` (her position first, the waypoint's middle last: MapWalls.trail): every
 * TRAIL_STEP back from the end, from TRAIL_FROM_WAYPOINT out to TRAIL_FROM_HERO short of her, each pointing along its
 * stretch toward the waypoint. None when she's within reach of it.
 */
export function trailMarks(way: readonly { x: number; y: number }[]): TrailMark[] {
  const lengths = way.slice(1).map((p, i) => Math.hypot(p.x - way[i].x, p.y - way[i].y));
  const total = lengths.reduce((a, b) => a + b, 0);
  const marks: TrailMark[] = [];
  for (let left = TRAIL_FROM_WAYPOINT; left <= total - TRAIL_FROM_HERO; left += TRAIL_STEP) {
    // Its stretch: walked back from the end.
    let along = total - left;
    let i = 0;
    while (i < lengths.length - 1 && along > lengths[i]) along -= lengths[i++];
    const a = way[i];
    const b = way[i + 1];
    const t = lengths[i] ? along / lengths[i] : 0;
    marks.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: Math.atan2(b.y - a.y, b.x - a.x), left });
  }
  return marks;
}

/** How bright a chevron `left` from the end is at `time`: a wave of light running along the trail to the waypoint. */
export function trailLight(left: number, time: number) {
  const wave = 0.5 + 0.5 * Math.cos(((left + time * TRAIL_SPEED) / TRAIL_WAVE) * Math.PI * 2);
  return 0.3 + 0.6 * wave * wave;
}

/**
 * The arrow at the screen's edge to the waypoint while it's off the screen (thief.ts edgeArrow), pulsing; none for null.
 * Its room is the thief's arrows' (arrowInsets) and its own size more at the foot, clear of the globes' Life and Mana.
 */
export function drawWaypointArrow(g: Graphics, frame: ScreenFrame, waypoint: { x: number; y: number } | null, time: number) {
  g.clear();
  if (!waypoint) return;
  const inset = arrowInsets(frame.width, frame.height);
  const at = edgeArrow(frame, waypoint, { ...inset, left: inset.left + EDGE_SIZE, right: inset.right + EDGE_SIZE, bottom: inset.bottom + 2 * EDGE_SIZE });
  arrow(g, at, EDGE_SIZE * (1 + 0.12 * Math.sin(time * 6)), CUE_COLOR, 0.85 + 0.15 * Math.sin(time * 6));
}

/** The cue in the camp's world (CampView's): the trail and the ring on the ground, the arrow over the waypoint. */
export class WaypointCue {
  /** On the ground: over the floor and its shadows, under everyone and everything standing. */
  private readonly ground = new Graphics();
  /** Over the waypoint, with the names (over the night's shade). */
  private readonly mark = new Graphics();
  private way: { x: number; y: number }[] | null = null;
  private wayFrom = { x: NaN, y: NaN };
  private wayAt = -Infinity;
  /** Shown last frame. */
  private shown = false;
  private readonly waypoint: { x: number; y: number };
  private readonly glow: Sprite | null;

  /** `waypoint`: its middle. `glow`: its D2 glow's sprite (the Town part's), pulsed while the cue is on. */
  constructor(layer: Container, names: Container, waypoint: { x: number; y: number }, glow: Sprite | null) {
    this.waypoint = waypoint;
    this.glow = glow;
    this.ground.zIndex = GROUND_Z + 2;
    this.mark.zIndex = 100_002;
    layer.addChild(this.ground);
    names.addChild(this.mark);
  }

  /** `on`: the save hasn't taken the waypoint yet (campHint.ts campHintDue). `walls`: the camp's for her way (Game.ts campWalls). */
  update(on: boolean, hero: { x: number; y: number }, walls: MapWalls | null, time: number) {
    const ground = this.ground.clear();
    const mark = this.mark.clear();
    if (!on) {
      if (this.shown && this.glow && !this.glow.destroyed) this.glow.alpha = 1;
      this.shown = false;
      return;
    }
    this.shown = true;
    const { x, y } = this.waypoint;
    // The waypoint's own glow, pulsing.
    if (this.glow && !this.glow.destroyed) this.glow.alpha = 0.55 + 0.45 * Math.sin(time * 4);
    // A ring going out on the ground round its stone circle (80 by 40 world units), once a second and a half.
    const ring = (time / 1.5) % 1;
    ground.ellipse(x, y, 80 * (0.7 + 0.6 * ring), 40 * (0.7 + 0.6 * ring)).stroke({ color: CUE_COLOR, width: 3, alpha: 0.8 * (1 - ring) });
    // The arrow over it, bobbing, its point down at it.
    arrow(mark, { x, y: y - MARK_HEIGHT - 6 * Math.abs(Math.sin(time * 3)), angle: Math.PI / 2 }, 16, CUE_COLOR, 1);
    // The trail from her, down her way to it.
    if (walls && (Math.hypot(hero.x - this.wayFrom.x, hero.y - this.wayFrom.y) > RETRACE_MOVE || time - this.wayAt > RETRACE_EVERY)) {
      this.way = walls.trail(hero, this.waypoint);
      this.wayFrom = { x: hero.x, y: hero.y };
      this.wayAt = time;
    }
    const way = walls ? this.way : [{ x: hero.x, y: hero.y }, this.waypoint];
    if (!way) return;
    for (const m of trailMarks(way)) chevron(ground, m, trailLight(m.left, time));
  }

  remove() {
    for (const g of [this.ground, this.mark]) if (!g.destroyed) g.destroy();
  }
}

/** A chevron lying flat on the floor (half as tall as wide, as D2's floor is drawn), pointing along `m.angle`. */
function chevron(g: Graphics, m: TrailMark, alpha: number) {
  const size = 14;
  // Its shape along the way on the floor's plane, squashed to the screen's: the floor's y is half its x.
  const fx = Math.cos(m.angle);
  const fy = Math.sin(m.angle) * 2;
  const n = Math.hypot(fx, fy) || 1;
  const ux = fx / n;
  const uy = fy / n;
  const at = (along: number, across: number) => [m.x + (ux * along - uy * across) * size, m.y + ((uy * along + ux * across) * size) / 2];
  g.poly([...at(0.9, 0), ...at(-0.5, 0.9), ...at(-0.1, 0), ...at(-0.5, -0.9)])
    .fill({ color: CUE_COLOR, alpha })
    .stroke({ color: 0x000000, width: 1, alpha: 0.5 * alpha });
}
