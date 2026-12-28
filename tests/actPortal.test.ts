// HOR-409: the act's portal waits until the hero walks in; only a long, visible backstop takes her anyway.
import { describe, expect, test } from 'vitest';
import {
  countdownSecond,
  floorDistance,
  inSight,
  PORTAL_BACKSTOP,
  PORTAL_COUNTDOWN,
  PORTAL_DELAY,
  PORTAL_OPENING,
  PORTAL_STRIDES,
  portalSpot,
  portalStep,
  SMITH_STRIDES,
  smithSpot,
  STRIDE,
  WAVE_SECONDS,
  waveDelay,
} from '../src/game/actPortal.ts';
import { SMITH_REACH } from '../src/game/smith.ts';

describe('portalStep', () => {
  test("D2's beat after the boss falls, then the portal opens", () => {
    expect(portalStep(0, null, false).kind).toBe('beat');
    expect(portalStep(PORTAL_DELAY - 0.01, null, false).kind).toBe('beat');
    expect(portalStep(PORTAL_DELAY, null, true).kind).toBe('open');
  });

  test('open, it waits: standing apart from it, she is never taken in before the backstop', () => {
    for (let open = 0; open < PORTAL_BACKSTOP; open += 0.5) expect(portalStep(PORTAL_DELAY + open, open, false).kind).toBe('wait');
  });

  test('the backstop is long: a minute or more to pick up the floor', () => {
    expect(PORTAL_BACKSTOP).toBeGreaterThanOrEqual(60);
  });

  test('walking in takes her once it has opened', () => {
    expect(portalStep(PORTAL_DELAY, 0.1, true).kind).toBe('wait');
    expect(portalStep(PORTAL_DELAY + 10, 10, true)).toEqual({ kind: 'travel', walked: true });
    expect(portalStep(PORTAL_DELAY + PORTAL_OPENING, PORTAL_OPENING, true)).toEqual({ kind: 'travel', walked: true });
  });

  test('the backstop takes her at its end', () => {
    expect(portalStep(PORTAL_DELAY + PORTAL_BACKSTOP, PORTAL_BACKSTOP, false)).toEqual({ kind: 'travel', walked: false });
  });

  test('the bar shows the time left, full as it opens and empty as it takes her', () => {
    const at = (open: number) => {
      const step = portalStep(PORTAL_DELAY + open, open, false);
      return step.kind === 'wait' ? step.bar : NaN;
    };
    expect(at(0)).toBe(1);
    expect(at(PORTAL_BACKSTOP / 2)).toBeCloseTo(0.5);
    expect(at(PORTAL_BACKSTOP - 0.001)).toBeLessThan(0.001);
  });
});

describe('countdownSecond', () => {
  test('only its last seconds are counted down', () => {
    expect(countdownSecond(PORTAL_BACKSTOP)).toBeNull();
    expect(countdownSecond(30)).toBeNull();
    expect(countdownSecond(PORTAL_COUNTDOWN)).toBe(PORTAL_COUNTDOWN);
    expect(countdownSecond(0.2)).toBe(1);
    expect(countdownSecond(0)).toBeNull();
  });
});

describe('portalSpot (HOR-489)', () => {
  // combat.ts: the chest at (0, 12), gold at (16, 0), the two items at (-16, 0) and (-28, 12), all from where he fell.
  const LOOT = [
    { x: 0, y: 12 },
    { x: 16, y: 0 },
    { x: -16, y: 0 },
    { x: -28, y: 12 },
  ];
  const at = (x: number, y: number) => LOOT.map((l) => ({ x: l.x + x, y: l.y + y }));
  const desktop = (x = 0, y = 0) => ({ x, y, halfW: 400, halfH: 300 });
  const wide = (x = 0, y = 0) => ({ x, y, halfW: 640, halfH: 300 });

  test('it opens 4-5 strides of D2 floor from where the boss fell', () => {
    for (const [fx, fy] of [[120, 60], [-150, -40], [0, 140], [200, -100]]) {
      const spot = portalSpot({ x: fx, y: fy }, at(fx, fy), desktop());
      const strides = floorDistance(spot.x - fx, spot.y - fy) / STRIDE;
      expect(strides).toBeCloseTo(PORTAL_STRIDES, 5);
      expect(strides).toBeGreaterThanOrEqual(4);
      expect(strides).toBeLessThanOrEqual(5);
    }
  });

  test('on the side away from his loot, clear of all of it: the pile and the exit are two places', () => {
    const fell = { x: 100, y: 40 };
    const loot = at(fell.x, fell.y);
    const spot = portalSpot(fell, loot, desktop());
    const mid = { x: loot.reduce((s, l) => s + l.x, 0) / 4, y: loot.reduce((s, l) => s + l.y, 0) / 4 };
    expect((spot.x - fell.x) * (fell.x - mid.x) + (spot.y - fell.y) * (fell.y - mid.y)).toBeGreaterThan(0);
    for (const l of loot) expect(floorDistance(spot.x - l.x, spot.y - l.y)).toBeGreaterThanOrEqual(2 * STRIDE);
  });

  test('always in sight, on a desktop or a wide window, wherever he fell round her', () => {
    for (const view of [desktop(), wide()]) {
      for (let a = 0; a < 16; a++) {
        const r = 260;
        const fell = { x: Math.cos((a / 16) * Math.PI * 2) * r, y: Math.sin((a / 16) * Math.PI * 2) * r * 0.7 };
        const spot = portalSpot(fell, at(fell.x, fell.y), view);
        expect(inSight(spot, view)).toBe(true);
        // Not on the hero, so it isn't walked into as it opens.
        expect(Math.hypot(spot.x - view.x, spot.y - view.y)).toBeGreaterThanOrEqual(60);
      }
    }
  });

  test('with no loot (a time-up farm), up and to the right of him, as before', () => {
    const spot = portalSpot({ x: 0, y: 100 }, [], desktop());
    expect(spot.x).toBeGreaterThan(0);
    expect(spot.y).toBeLessThan(100);
  });
});

describe("the portal's delay (HOR-489)", () => {
  test('it takes no one for its first 1.5 s, then whoever stands in it', () => {
    expect(PORTAL_OPENING).toBe(1.5);
    expect(portalStep(PORTAL_DELAY + 1.4, 1.4, true).kind).toBe('wait');
    expect(portalStep(PORTAL_DELAY + 1.5, 1.5, true)).toEqual({ kind: 'travel', walked: true });
  });
});

describe('smithSpot (HOR-489)', () => {
  const view = { x: 0, y: 0, halfW: 400, halfH: 300 };
  const fell = { x: 120, y: 40 };
  const loot = [{ x: 120, y: 52 }, { x: 92, y: 52 }];

  test('beside the portal, a couple of strides off it, clear of the loot and in sight', () => {
    const portal = portalSpot(fell, loot, view);
    const smith = smithSpot(portal, fell, loot, view);
    expect(floorDistance(smith.x - portal.x, smith.y - portal.y) / STRIDE).toBeCloseTo(SMITH_STRIDES, 5);
    expect(inSight(smith, view)).toBe(true);
    for (const l of loot) expect(floorDistance(smith.x - l.x, smith.y - l.y)).toBeGreaterThanOrEqual(2 * STRIDE);
  });

  test("off the hero's straight way in: walking to the portal doesn't walk her up to the smith", () => {
    for (const [hx, hy] of [[0, 0], [-200, 100], [250, -60], [100, 200]]) {
      const hero = { ...view, x: hx, y: hy };
      const portal = portalSpot(fell, loot, hero);
      const smith = smithSpot(portal, fell, loot, hero);
      for (let t = 0; t <= 1; t += 0.05) {
        const x = hx + (portal.x - hx) * t;
        const y = hy + (portal.y - hy) * t;
        expect(floorDistance(smith.x - x, smith.y - y)).toBeGreaterThan(SMITH_REACH);
      }
    }
  });
});

describe('waveDelay (HOR-489)', () => {
  test('the field falls over about 2 s, the nearest first', () => {
    expect(WAVE_SECONDS).toBe(2);
    expect(waveDelay(0, 0)).toBe(0);
    expect(waveDelay(100)).toBeLessThan(waveDelay(300));
    for (const d of [0, 50, 200, 500, 2000]) for (const j of [0, 0.5, 1]) expect(waveDelay(d, j)).toBeLessThanOrEqual(WAVE_SECONDS);
  });
});
