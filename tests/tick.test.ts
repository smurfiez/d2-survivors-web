// The run's fixed tick (HOR-1649, src/game/config.ts TICK): 30 a second whatever the screen draws, and the drawing
// between the last two ticks (src/game/interpolate.ts). The whole game fed frames of 7, 16 and 33 ms is
// tools/harness/headless/framerate.ts's check.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { frameTicks, MAX_DT, MAX_FRAME, TICK } from '../src/game/config.ts';
import { between, Interpolation, SNAP, type Placed } from '../src/game/interpolate.ts';

/** The tick each frame of `ms` plays up to, over `seconds`: the frame it falls in, by its index. */
function ticksAt(ms: number, seconds: number) {
  let carry = 0;
  let ticks = 0;
  const frames: number[] = [];
  for (let frame = 0; ticks < seconds / TICK; frame++) {
    const f = frameTicks(carry, ms / 1000);
    carry = f.carry;
    for (let i = 0; i < f.ticks; i++) frames.push(frame);
    ticks += f.ticks;
    expect(f.alpha).toBeGreaterThanOrEqual(0);
    expect(f.alpha).toBeLessThan(1);
  }
  return frames;
}

describe('the tick (config.ts frameTicks)', () => {
  test('30 a second, within MAX_DT', () => {
    expect(TICK).toBe(1 / 30);
    expect(TICK).toBeLessThanOrEqual(MAX_DT);
  });

  test('frames of 7, 16 and 33 ms play the same ticks in the same time: only how many frames draw them differs', () => {
    for (const ms of [7, 16, 33]) {
      const frames = ticksAt(ms, 10);
      expect(frames.length).toBe(300);
      // Tick n falls in the frame that ends at or past n ticks' time, never before it.
      frames.forEach((frame, n) => {
        expect((frame + 1) * ms).toBeGreaterThanOrEqual((n + 1) * TICK * 1000 - 1e-6);
        expect(frame * ms).toBeLessThan((n + 1) * TICK * 1000);
      });
    }
  });

  test('a frame of a whole tick plays one, and carries nothing', () => {
    let carry = 0;
    for (let i = 0; i < 90; i++) {
      const f = frameTicks(carry, TICK);
      expect(f.ticks).toBe(1);
      carry = f.carry;
    }
    expect(carry).toBeLessThan(1e-9);
  });

  test('a stall counts up to MAX_FRAME, so the game slows rather than leap', () => {
    expect(frameTicks(0, 3).ticks).toBe(Math.floor(MAX_FRAME / TICK + 1e-9));
  });
});

const sprite = (x: number, y: number): Placed => ({
  position: {
    x,
    y,
    set(nx: number, ny: number) {
      this.x = nx;
      this.y = ny;
    },
  },
});

describe('the drawing between ticks (interpolate.ts)', () => {
  test("a sprite gone since it was drawn between ticks is let be, the others put back; and a reset draws them where they stand (HOR-7085)", () => {
    const gone = Object.assign(sprite(0, 0), { destroyed: false });
    const kept = sprite(0, 0);
    const step = new Interpolation();
    step.beforeTick([gone, kept]);
    gone.position.set(10, 0);
    kept.position.set(10, 0);
    step.afterTicks([gone, kept]);
    step.draw([gone, kept], 0.5);
    expect(step.shiftOf(kept)).toEqual({ x: -5, y: 0 });
    gone.destroyed = true;
    gone.position.set = () => {
      throw new Error('destroyed');
    };
    step.restore();
    expect([kept.position.x, step.shiftOf(kept)]).toEqual([10, null]);
    step.draw([gone, kept], 0.5);
    step.reset();
    step.draw([kept], 0.5);
    expect(kept.position.x).toBe(10);
  });

  test('a sprite the tick moved is drawn part way along its move, and goes back where the simulation left it', () => {
    const s = sprite(0, 0);
    const still = sprite(5, 5);
    const all = [s, still];
    const step = new Interpolation();
    step.beforeTick(all);
    s.position.set(10, -6); // the simulation's tick
    step.afterTicks(all);
    step.draw(all, 0.25);
    expect([s.position.x, s.position.y]).toEqual([2.5, -1.5]);
    expect([still.position.x, still.position.y]).toEqual([5, 5]);
    step.draw(all, 0.75);
    expect([s.position.x, s.position.y]).toEqual([7.5, -4.5]);
    // The next tick starts from where the simulation had it, never from where it was drawn.
    step.beforeTick(all);
    expect([s.position.x, s.position.y]).toEqual([10, -6]);
  });

  test("a sprite new this tick, one that jumped past SNAP, or one the draw placed itself stands where it's put", () => {
    const step = new Interpolation();
    const jumper = sprite(0, 0);
    const placed = sprite(0, 0);
    step.beforeTick([jumper, placed]);
    const born = sprite(3, 3);
    jumper.position.set(SNAP + 1, 0);
    placed.position.set(4, 0);
    step.afterTicks([jumper, placed, born]);
    placed.position.set(100, 100); // set by the draw after the tick
    step.draw([jumper, placed, born], 0.5);
    expect([jumper.position.x, placed.position.x, born.position.x]).toEqual([SNAP + 1, 100, 3]);
  });

  test('between: part way, or the end past SNAP or at a whole tick', () => {
    expect(between({ x: 0, y: 0 }, { x: 4, y: 8 }, 0.5)).toEqual({ x: 2, y: 4 });
    expect(between({ x: 0, y: 0 }, { x: SNAP + 1, y: 0 }, 0.5)).toEqual({ x: SNAP + 1, y: 0 });
    expect(between({ x: 0, y: 0 }, { x: 4, y: 8 }, 1)).toEqual({ x: 4, y: 8 });
  });
});

test("the harness's driver steps the game's tick (it's sent into a page as source, so it can't import it)", () => {
  const driver = readFileSync(fileURLToPath(new URL('../tools/harness/driver.ts', import.meta.url)), 'utf8');
  const steps = [...driver.matchAll(/game\.update\(1 \/ (\d+)\)/g)].map((m) => 1 / Number(m[1]));
  expect(steps.length).toBeGreaterThan(0);
  for (const dt of steps) expect(dt).toBe(TICK);
});
