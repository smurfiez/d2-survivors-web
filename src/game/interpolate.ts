// Drawing between ticks (HOR-1649, the co-op design's §2.1): the simulation steps 30 times a second (config.ts TICK)
// and the screen draws at its own rate, so what moves is drawn between where the last tick began and where it ended,
// by how far the frame stands into the next tick. Nothing here touches the simulation: it moves sprites only, and puts
// them back where the simulation left them before the next tick runs.
//
// It works on the world layer's sprites, not on the simulation's units, so every moving thing is covered whatever
// keeps it (monsters, missiles, summons a class's own module holds, pickups landing): a sprite the last tick moved is
// drawn part way along that move. The hero, whom the draw itself places, is set between ticks by the caller (Game).

/** A sprite as this needs it: Pixi's Container has it. */
export interface Placed {
  position: { x: number; y: number; set(x: number, y: number): void };
}

/** Farther than this in one tick is a jump (a blink, a sprite reused elsewhere): drawn where it landed, not slid. */
export const SNAP = 80;

interface Spot {
  x: number;
  y: number;
}

export class Interpolation {
  /** Each sprite's position as the last tick began. */
  private before = new WeakMap<Placed, Spot>();
  /** And as the frame's last tick left it: where the simulation has it. */
  private after = new WeakMap<Placed, Spot>();
  /** The sprites the last draw placed between ticks, for shiftOf. */
  private readonly moving = new Set<Placed>();
  /** The sprites drawn between ticks at the last draw, to put back before the next tick. */
  private moved: Placed[] = [];

  /** Before each tick: the sprites go back to where the simulation left them, and where they stand is noted. */
  beforeTick(sprites: readonly Placed[]) {
    this.restore();
    for (const s of sprites) {
      const at = this.before.get(s);
      if (at) {
        at.x = s.position.x;
        at.y = s.position.y;
      } else this.before.set(s, { x: s.position.x, y: s.position.y });
    }
  }

  /** After the frame's ticks: where the simulation left each sprite. */
  afterTicks(sprites: readonly Placed[]) {
    for (const s of sprites) {
      const at = this.after.get(s);
      if (at) {
        at.x = s.position.x;
        at.y = s.position.y;
      } else this.after.set(s, { x: s.position.x, y: s.position.y });
    }
  }

  /**
   * Draws each sprite the last tick moved `alpha` of the way along its move (0 where the tick began, 1 where it ended).
   * A sprite new this tick, or one that jumped past SNAP, stands where the simulation has it.
   */
  draw(sprites: readonly Placed[], alpha: number) {
    this.restore();
    if (alpha >= 1) return;
    for (const s of sprites) {
      const from = this.before.get(s);
      const to = this.after.get(s);
      if (!from || !to || (from.x === to.x && from.y === to.y)) continue;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      if (dx * dx + dy * dy > SNAP * SNAP) continue;
      // Only a sprite the simulation left where it was: one the draw itself placed since keeps that.
      if (s.position.x !== to.x || s.position.y !== to.y) continue;
      s.position.set(from.x + dx * alpha, from.y + dy * alpha);
      this.moved.push(s);
      this.moving.add(s);
    }
  }

  /** The sprites drawn between ticks go back to where the simulation has them; one gone since is let be. */
  restore() {
    const moved = this.moved;
    this.moved = [];
    this.moving.clear();
    for (const s of moved) {
      if ((s as { destroyed?: boolean }).destroyed) continue;
      const to = this.after.get(s);
      if (to) s.position.set(to.x, to.y);
    }
  }

  /** How far the drawing has moved `s` from where the last tick left it, or null where it hasn't (lighting.ts). */
  shiftOf(s: { position: { x: number; y: number } }): { x: number; y: number } | null {
    const placed = s as Placed;
    const to = this.after.get(placed);
    if (!to || !this.moving.has(placed)) return null;
    return { x: s.position.x - to.x, y: s.position.y - to.y };
  }

  /** Forgets every sprite's ticks (a run held and let go, HOR-7085): the next frame draws them where they stand. */
  reset() {
    this.restore();
    this.before = new WeakMap();
    this.after = new WeakMap();
  }
}

/** A point `alpha` of the way from `from` to `to`, or `to` past SNAP. */
export function between(from: Spot, to: Spot, alpha: number): Spot {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (alpha >= 1 || dx * dx + dy * dy > SNAP * SNAP) return { x: to.x, y: to.y };
  return { x: from.x + dx * alpha, y: from.y + dy * alpha };
}
