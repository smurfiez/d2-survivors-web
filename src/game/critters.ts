// Critters (HOR-4957): D2's rats and small spiders, let loose as a rat nest, a cocoon or an evil urn opens. D2 1.14d's
// client does it as the object's opening ends: by objects.txt Parm7 (tools/extract-scenery.ts critterOf), four small
// spiders (monstats.txt minispider) or four rats (rat), each put down at random within 2 subtiles of the object either
// way along the floor's axes, on a spot nothing blocks (ten tries for the four). They're the client's alone:
// monstats2.txt marks them critters, so the server never knows of them, nothing hits them, they give nothing, and they
// make no sound. No other critters live outside towns.
//
// Here as there, for show alone: each scuttles off from the hero at its monstats.txt Run, turned a little aside so the
// four scatter, and is gone once it's off the screen or has run a while, fading as the camp's animals' looks do.
import { Container, Sprite } from 'pixi.js';
import { animFrame, d2Direction, loadAnim, type Anim, type SheetInfo } from './sprites.ts';

/** How many it lets loose, and how far from the object either way along the floor's axes, in subtiles. */
export const RELEASE = 4;
export const SPREAD = 2;
/** A subtile along a floor axis, on the screen: (16, 8). */
const SUBTILE = Math.hypot(16, 8);
/** The most a critter turns aside from straight away from the hero, either way: the four scatter. */
const ASIDE = Math.PI / 3;
/** Seconds one runs before it fades, if it's still on the screen; and how long the fade takes. */
export const LIFE = 8;
const FADE = 0.5;
/** Past this far beyond the screen's edge, one is gone. */
const OFF = 80;

type Point = { x: number; y: number };

/** One critter running from the hero. Pure, for the tests: Critters draws it. */
export class Critter {
  x: number;
  y: number;
  /** Where it runs, on the floor (a unit vector in world units, y halved on the screen). */
  way: Point = { x: 0, y: 1 };
  age = 0;
  private readonly aside: number;
  /** World units a second. */
  readonly speed: number;

  /** At (x, y), running at `run` subtiles a second (monstats.txt Run), turned `aside` (-1 to 1) of ASIDE. */
  constructor(x: number, y: number, run: number, aside: number) {
    this.x = x;
    this.y = y;
    this.speed = run * SUBTILE;
    this.aside = aside * ASIDE;
  }

  /** A frame of `dt` seconds with the hero at `hero`: on away from her, on the floor. */
  step(dt: number, hero: Point) {
    this.age += dt;
    // Away from her along the floor (a world unit down is two across), turned its own way aside.
    const fx = this.x - hero.x;
    const fy = (this.y - hero.y) * 2;
    const d = Math.hypot(fx, fy);
    const a = (d > 1e-6 ? Math.atan2(fy, fx) : 0) + this.aside;
    this.way = { x: Math.cos(a), y: Math.sin(a) / 2 };
    this.x += Math.cos(a) * this.speed * dt;
    this.y += (Math.sin(a) * this.speed * dt) / 2;
  }

  /** How much of it shows (0-1): whole, then fading out over FADE once its LIFE is run. */
  get shown() {
    return Math.max(0, Math.min(1, (LIFE + FADE - this.age) / FADE));
  }

  /** Whether it's gone: faded out, or off the screen round the hero. */
  gone(hero: Point, view: { halfW: number; halfH: number }) {
    return this.shown <= 0 || Math.abs(this.x - hero.x) > view.halfW + OFF || Math.abs(this.y - hero.y) > view.halfH + OFF;
  }
}

/**
 * Where D2 puts the four down round an object at (x, y): each a random subtile within SPREAD either way along both of
 * the floor's axes, a spot `free` lets one stand on, ten tries for the lot.
 */
export function releaseSpots(x: number, y: number, free: (x: number, y: number) => boolean, random: () => number): Point[] {
  const out: Point[] = [];
  for (let tries = 0; tries < 10 && out.length < RELEASE; tries++) {
    const sx = Math.floor(random() * (SPREAD * 2 + 1)) - SPREAD;
    const sy = Math.floor(random() * (SPREAD * 2 + 1)) - SPREAD;
    // Subtile axes on the screen: +x is (16, 8), +y is (-16, 8).
    const spot = { x: x + (sx - sy) * 16, y: y + (sx + sy) * 8 };
    if (free(spot.x, spot.y)) out.push(spot);
  }
  return out;
}

/** A critter's walk, as the scenery manifest has it (an act's), and its monstats.txt Run (subtiles a second). */
export type CritterLook = SheetInfo & { run: number };

/** The field's critters: let loose by the scenery's containers as they open, drawn in the world layer. */
export class Critters {
  private running: { critter: Critter; anim: Anim; sprite: Sprite }[] = [];
  /** Each kind's walk, once loaded. */
  private anims = new Map<string, Promise<Anim | null>>();

  /**
   * Lets four loose round (x, y) in `look` (the act's critter's), where `free` lets one stand. None where the look
   * hasn't been extracted.
   */
  release(layer: Container, look: CritterLook | undefined, x: number, y: number, free: (x: number, y: number) => boolean) {
    if (!look) return;
    let loading = this.anims.get(look.file);
    if (!loading) this.anims.set(look.file, (loading = loadAnim(look).catch(() => null)));
    const spots = releaseSpots(x, y, free, Math.random);
    void loading.then((anim) => {
      if (!anim || layer.destroyed) return;
      for (const spot of spots) {
        const critter = new Critter(spot.x, spot.y, look.run, Math.random() * 2 - 1);
        const sprite = new Sprite(anim.frames[0][0]);
        sprite.anchor.set(anim.anchorX, anim.anchorY);
        sprite.position.set(critter.x, critter.y);
        layer.addChild(sprite);
        this.running.push({ critter, anim, sprite });
      }
    });
  }

  /** A frame: each runs on, shows its walk's frame its way, and goes once gone. */
  update(dt: number, time: number, hero: Point, view: { halfW: number; halfH: number }) {
    if (this.running.length === 0) return;
    this.running = this.running.filter(({ critter, anim, sprite }) => {
      if (sprite.destroyed) return false;
      critter.step(dt, hero);
      if (critter.gone(hero, view)) {
        sprite.destroy();
        return false;
      }
      sprite.position.set(critter.x, critter.y);
      sprite.zIndex = critter.y;
      sprite.alpha = critter.shown;
      sprite.texture = animFrame(anim, d2Direction(critter.way.x, critter.way.y, anim.directions), time, anim.fps ?? 15);
      return true;
    });
  }

  /** How many are running (for the tests). */
  get count() {
    return this.running.length;
  }

  /** Takes them all off the field (a new act, or the run restarted). */
  clear() {
    for (const { sprite } of this.running) if (!sprite.destroyed) sprite.destroy();
    this.running = [];
  }
}
