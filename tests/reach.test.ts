// HOR-3421: monsters come in at the same distance from the hero on every screen. They came in on a ring round the view's
// corner, so a 4:3 screen's packs walked 540 units to her and a 21:9 monitor's 817, against a 16:9 screen's 652, and
// a Terror tier's waves, which come by kills, went faster the narrower the screen.
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { offscreenPoint, updateEnemies } from '../src/game/enemies.ts';
import { FIELD_RADIUS, fieldRadius, inField, spawnReach, viewEdge, type ViewHalf } from '../src/game/reach.ts';
import { viewScale } from '../src/game/renderScale.ts';
import type { Enemy } from '../src/game/types.ts';

/** The view a `width`×`height` CSS-pixel screen shows, as Game.layout sizes it. */
function viewOf(width: number, height: number): ViewHalf {
  const scale = viewScale(width, height);
  return { halfW: width / scale / 2, halfH: height / scale / 2 };
}

/** Up to 16:9: a 16:9 monitor, the harness's window, 16:10 and 4:3. */
const UP_TO_16_9 = { '1920×1080': [1920, 1080], '1280×720': [1280, 720], '1440×900': [1440, 900], '1024×768': [1024, 768] } as const;
/** Wider: 21:9 and 32:9 monitors. */
const WIDER = { '3440×1440': [3440, 1440], '5120×1440': [5120, 1440] } as const;
const ANGLES = Array.from({ length: 72 }, (_, i) => (i / 72) * Math.PI * 2);

/** How far from the hero offscreenPoint brings a monster in along `angle` on a `view`. */
function spawnAt(view: ViewHalf, angle: number) {
  const world = castWorld('sorceress', []);
  world.view = view;
  const p = offscreenPoint(world, angle);
  return Math.hypot(p.x - world.player.x, p.y - world.player.y);
}

describe('the field is the same on every screen (HOR-3421)', () => {
  test('its radius is a 16:9 view of D2’s 600 units, so a 16:9 screen plays as before', () => {
    expect(FIELD_RADIUS).toBeCloseTo(Math.hypot(1600 / 3, 300), 6);
    expect(FIELD_RADIUS).toBeCloseTo(611.9, 1);
    // A 16:9 screen's own corner was the ring before.
    expect(Math.hypot(viewOf(1920, 1080).halfW, viewOf(1920, 1080).halfH)).toBeCloseTo(FIELD_RADIUS, 6);
  });

  test.each(Object.entries(UP_TO_16_9))('%s: monsters come in 652 units away all round', (_, [w, h]) => {
    const view = viewOf(w, h);
    for (const angle of ANGLES) expect(spawnAt(view, angle)).toBeCloseTo(FIELD_RADIUS + 40, 6);
    expect(fieldRadius(view)).toBeCloseTo(FIELD_RADIUS, 6);
  });

  test.each(Object.entries(WIDER))('%s: never nearer, and never in sight', (_, [w, h]) => {
    const view = viewOf(w, h);
    for (const angle of ANGLES) {
      const r = spawnAt(view, angle);
      expect(r).toBeGreaterThanOrEqual(FIELD_RADIUS + 40 - 1e-6);
      // Past the view's edge along its way in by the ring's 40, as it came in past the corner before.
      expect(r - viewEdge(view, angle)).toBeGreaterThanOrEqual(40 - 1e-6);
    }
    // Only along its long sides is it farther: straight above a wide view it's the field's.
    const short = view.halfW > view.halfH ? Math.PI / 2 : 0;
    expect(spawnAt(view, short)).toBeCloseTo(FIELD_RADIUS + 40, 6);
    expect(fieldRadius(view)).toBeCloseTo(Math.hypot(view.halfW, view.halfH), 6);
  });

  test("a view's edge along an angle", () => {
    const view = { halfW: 400, halfH: 300 };
    expect(viewEdge(view, 0)).toBeCloseTo(400, 6);
    expect(viewEdge(view, Math.PI / 2)).toBeCloseTo(300, 6);
    expect(viewEdge(view, Math.atan2(300, 400))).toBeCloseTo(500, 6);
    expect(spawnReach(view, Math.atan2(300, 400))).toBeCloseTo(FIELD_RADIUS, 6);
  });
});

describe('what goes by the field, not the screen (HOR-3421)', () => {
  /** Where a monster `d` to the hero's right stands after a tenth of a second on a `w`×`h` screen. */
  function step(e: Enemy, w: number, h: number) {
    const world = castWorld('necromancer', [e]);
    world.view = viewOf(w, h);
    updateEnemies(world, 0.1);
    return e;
  }

  test('an act boss 560 away walks at his in-view pace on a 4:3 screen as on a 16:9 one', () => {
    const boss = () => {
      const e = Object.assign(dummy(560, 0, 30), { rank: 'actBoss', speed: 90 }) as Enemy;
      (e.type as { behaviour?: string }).behaviour = 'melee';
      return e;
    };
    // A 4:3 view's corner is 500 away: he ran at her pace there as if off-screen.
    expect(560 - step(boss(), 1024, 768).x).toBeCloseTo(560 - step(boss(), 1920, 1080).x, 6);
  });

  test('a monster 1,100 away is left behind on no screen up to 16:9', () => {
    // LEFT_BEHIND view radii: a 4:3 view's 1,000 brought it back in just out of view, 16:9's 1,224 left it walking.
    for (const [w, h] of Object.values(UP_TO_16_9)) {
      const e = Object.assign(dummy(1100, 0), { rank: 'normal', speed: 80 }) as Enemy;
      (e.type as { behaviour?: string }).behaviour = 'melee';
      expect(step(e, w, h).x).toBeGreaterThan(1000);
    }
  });
});

describe('in the field (HOR-3421)', () => {
  test('is a 16:9 screen’s view on any screen up to 16:9, either way up, and a larger view’s own', () => {
    for (const [w, h] of Object.values(UP_TO_16_9)) {
      const view = viewOf(w, h);
      // Along the screen's long side and its short one, turned with it as the view is (renderScale.ts viewScale).
      const along = (long: number, short: number) => (view.halfW >= view.halfH ? inField(view, long, short) : inField(view, short, long));
      expect(along(520, 280)).toBe(true);
      expect(along(550, 0)).toBe(false);
      expect(along(0, 320)).toBe(false);
    }
    expect(inField(viewOf(3440, 1440), 700, 0)).toBe(true);
    expect(inField(viewOf(393, 852), 0, 640)).toBe(true);
  });
});
