// The Rogue Encampment's chickens and cows (HOR-1295): D2's own, where its camp map puts them (town.json's animals,
// tools/extract-town.ts), and for show alone: they never stand in a hero's way, nothing hurts them, they give nothing.
// Pure, for the tests: what each does from frame to frame. campView.ts draws them and plays their sounds.
//
// The cow is the server's in D2, under monstats.txt's AI Idle (D2MOO AiThink.cpp AITHINK_Fn001_100_Idle_Buffy): she
// stands in her neutral mode for good, facing the way she was spawned. Her moo is monsounds.txt's Neutral, which D2
// plays again 150 frames after the last (NeuTime), but at sounds.txt's volume 0: in D2 she's never heard. Here she
// moos now and then and when she's clicked, as quietly as a chicken clucks.
//
// The chicken is a critter (monstats2.txt), which D2 leaves to the client (D2MOO MonsterRegion.cpp spawns no preset
// critter), and D2MOO has no client. What D2's chickens are known to do: peck, and flap their wings and run a few steps
// when a hero walks over one, clucking (monsounds.txt's Skill1, with its flap, S1). So one pecks at its spot, now and
// then takes a few steps round it (D2's random walk, AiTactics.cpp AITACTICS_WalkCloseToUnit), and flees a hero who
// walks into it the way D2's monsters escape one (D2GAME_AICORE_Escape), never more than WANDER subtiles from its spot.
import { floorDistance } from './actPortal.ts';
import { subtileAt, subtileCentre } from './camp.ts';

/** How far a chicken goes from its spot, in subtiles along either of the floor's axes: it stays where the DS1 put it. */
export const WANDER = 4;
/** A chicken's walk now and then, D2's random walk (AITACTICS_WalkCloseToUnit): this many subtiles along one axis. */
export const STROLL = 2;
/**
 * How far it runs from a hero, in subtiles along each of the floor's axes, the way D2's AIs escape one: a few steps,
 * short of the 4 to 16 they run (D2GAME_AICORE_Escape's callers).
 */
export const SCATTER = 3;
/** A hero this near on the floor, in subtiles, walks over it: it flaps away. */
export const SHY = 2;
/** Seconds it pecks between walks: about D2's Idle AI's 200 frames (8 s) between its thoughts. */
export const PECK: readonly [number, number] = [4, 12];
/** Seconds after a flap before it flaps again: its monstats.txt aidel, 15 frames. */
const CALM = 15 / 25;
/** Its walk's monstats.txt Velocity, in subtiles a second, where the sheet has none. */
const VELOCITY = 2;
/** Its path is clear where these many points a subtile along it are. */
const PATH_SAMPLES = 2;

/** The eight ways along the floor's axes, in subtiles. */
const EIGHT: readonly (readonly [number, number])[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

/** Its modes (monstats2.txt): it pecks (NU), walks (WL) or flaps (S1, a mode it moves in). */
export type ChickenMode = 'NU' | 'WL' | 'S1';

type Point = { x: number; y: number };

/** Whether a hero standing at a world point could: the camp's map, with its ways out closed. */
export type Walkable = (x: number, y: number) => boolean;

/** A chicken round its spot (its DS1 subtile's middle, world units). */
export class Chicken {
  /** Its DS1 subtile. */
  readonly home: { sx: number; sy: number };
  x: number;
  y: number;
  mode: ChickenMode = 'NU';
  /** Seconds into its mode, for its frames. */
  modeTime = 0;
  /** Which way it faces, on the screen: south as it spawns, D2's direction 0, then where it last went. */
  facing: Point = { x: 0, y: 1 };
  private target: Point | null = null;
  private peck: number;
  private calm = 0;
  /** Seconds its flap (S1) lasts. */
  private readonly flap: number;
  /** Subtiles a second it moves, walking or flapping. */
  private readonly velocity: number;
  private readonly random: () => number;

  constructor(x: number, y: number, { flap, velocity = VELOCITY, random }: { flap: number; velocity?: number; random: () => number }) {
    this.x = x;
    this.y = y;
    this.home = subtileAt(x, y);
    this.flap = flap;
    this.velocity = velocity;
    this.random = random;
    // Neighbours out of step with each other.
    this.peck = this.nextPeck();
  }

  /** Where it's off to, if anywhere (for the tests). */
  get heading(): Readonly<Point> | null {
    return this.target;
  }

  /**
   * A frame of `dt` seconds with the hero at `hero`: true when it starts to flap, the moment for its cluck. A hero who
   * walks over it sets it flapping off, away from her; else it pecks, and now and then walks a little way.
   */
  step(dt: number, hero: Point, walkable: Walkable): boolean {
    this.modeTime += dt;
    this.calm = Math.max(0, this.calm - dt);
    let flapped = false;
    if (this.mode !== 'S1' && this.calm <= 0 && floorDistance(hero.x - this.x, hero.y - this.y) < SHY) {
      this.target = this.escape(hero, walkable);
      this.setMode('S1');
      this.calm = this.flap + CALM;
      // Facing where it runs, or away from her where it can't.
      this.face(this.target ? { x: this.target.x - this.x, y: this.target.y - this.y } : { x: this.x - hero.x, y: this.y - hero.y });
      flapped = true;
    }
    if (this.target && this.mode !== 'NU') this.move(dt, walkable);
    if (this.mode === 'S1') {
      if (this.modeTime >= this.flap) this.setMode(this.target ? 'WL' : 'NU');
    } else if (this.mode === 'WL' && !this.target) this.setMode('NU');
    if (this.mode === 'NU' && (this.peck -= dt) <= 0) {
      this.peck = this.nextPeck();
      const to = this.stroll(walkable);
      if (to) {
        this.target = to;
        this.setMode('WL');
        this.face({ x: to.x - this.x, y: to.y - this.y });
      }
    }
    return flapped;
  }

  private setMode(mode: ChickenMode) {
    this.mode = mode;
    this.modeTime = 0;
  }

  private face(to: Point) {
    if (Math.hypot(to.x, to.y) > 1e-6) this.facing = { x: to.x, y: to.y };
  }

  private nextPeck() {
    return PECK[0] + this.random() * (PECK[1] - PECK[0]);
  }

  /** On towards where it's going at its Velocity, stopping where the way is blocked. */
  private move(dt: number, walkable: Walkable) {
    const to = this.target!;
    const dx = to.x - this.x;
    const dy = to.y - this.y;
    const left = floorDistance(dx, dy);
    const step = this.velocity * dt;
    if (left <= step) {
      this.x = to.x;
      this.y = to.y;
      this.target = null;
      return;
    }
    const x = this.x + (dx * step) / left;
    const y = this.y + (dy * step) / left;
    if (!walkable(x, y)) {
      this.target = null;
      return;
    }
    this.x = x;
    this.y = y;
  }

  /** Whether the straight way from here to `to` is clear all along. */
  private clear(to: Point, walkable: Walkable) {
    const dx = to.x - this.x;
    const dy = to.y - this.y;
    const n = Math.max(1, Math.ceil(floorDistance(dx, dy) * PATH_SAMPLES));
    for (let i = 1; i <= n; i++) if (!walkable(this.x + (dx * i) / n, this.y + (dy * i) / n)) return false;
    return true;
  }

  /**
   * Where it runs from a hero: D2's escape (D2GAME_AICORE_Escape) goes SCATTER subtiles away from her along both of the
   * floor's axes; held within WANDER of its spot and short of what's in the way, the way of the eight, none of them
   * toward her, that takes it farthest from her. Null where none does (cornered, it flaps where it stands).
   */
  private escape(hero: Point, walkable: Walkable): Point | null {
    const here = subtileAt(this.x, this.y);
    const from = subtileAt(hero.x, hero.y);
    let best: Point | null = null;
    let far = floorDistance(this.x - hero.x, this.y - hero.y);
    for (const [ax, ay] of EIGHT) {
      const sx = clamp(here.sx + ax * SCATTER, this.home.sx - WANDER, this.home.sx + WANDER);
      const sy = clamp(here.sy + ay * SCATTER, this.home.sy - WANDER, this.home.sy + WANDER);
      if ((sx === here.sx && sy === here.sy) || (sx - here.sx) * (here.sx - from.sx) + (sy - here.sy) * (here.sy - from.sy) < 0) continue;
      const at = subtileCentre(sx, sy);
      const d = floorDistance(at.x - hero.x, at.y - hero.y);
      if (d > far && this.clear(at, walkable)) {
        far = d;
        best = at;
      }
    }
    return best;
  }

  /**
   * A few steps round where it stands, as D2's random walk (AITACTICS_WalkCloseToUnit): STROLL subtiles along one of
   * the floor's axes and fewer along the other, each either way; back toward its spot along an axis that would take it
   * past WANDER. Null where the way there is blocked (it pecks on).
   */
  private stroll(walkable: Walkable): Point | null {
    const here = subtileAt(this.x, this.y);
    const along = this.random() < 0.5;
    const less = Math.floor(this.random() * STROLL);
    let ox = (along ? STROLL : less) * (this.random() < 0.5 ? -1 : 1);
    let oy = (along ? less : STROLL) * (this.random() < 0.5 ? -1 : 1);
    // It stands within WANDER, and STROLL is less: the other way along an axis is within it.
    if (Math.abs(here.sx + ox - this.home.sx) > WANDER) ox = -ox;
    if (Math.abs(here.sy + oy - this.home.sy) > WANDER) oy = -oy;
    const to = subtileCentre(here.sx + ox, here.sy + oy);
    return this.clear(to, walkable) ? to : null;
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Seconds between the cow's moos, now and then: D2's NeuTime (6 s after the last) for a moo it never lets be heard. */
export const MOO_EVERY: readonly [number, number] = [20, 40];
/**
 * Her moo's volume (D2's sounds.txt has 0): as loud as a chicken's cluck, whose files are some 17 dB quieter than hers
 * (RMS), at sounds.txt's 160 of 255.
 */
export const MOO_VOLUME = 0.09;

/**
 * How much of a sound reaches the hero from `distance` world units off, by D2's medium falloff (sounds.txt Falloff 1,
 * the cluck's and the moo's: whole within 60 px, nothing past 700), linear between.
 */
export function heard(distance: number) {
  return clamp(1 - (distance - 60) / (700 - 60), 0, 1);
}

/** A cow at her spot: she never moves, and moos now and then. */
export class Cow {
  readonly x: number;
  readonly y: number;
  private next: number;
  private readonly random: () => number;

  constructor(x: number, y: number, random: () => number) {
    this.x = x;
    this.y = y;
    this.random = random;
    this.next = this.nextMoo();
  }

  /** A frame of `dt` seconds: how loud she moos to the hero now, or null. A moo the hero is out of earshot of is skipped. */
  step(dt: number, hero: Point): number | null {
    if ((this.next -= dt) > 0) return null;
    this.next = this.nextMoo();
    return this.moo(hero);
  }

  /** A moo now (a click on her): how loud it reaches the hero, or null out of earshot. */
  moo(hero: Point): number | null {
    const level = heard(Math.hypot(hero.x - this.x, hero.y - this.y));
    return level > 0 ? level : null;
  }

  private nextMoo() {
    return MOO_EVERY[0] + this.random() * (MOO_EVERY[1] - MOO_EVERY[0]);
  }
}
