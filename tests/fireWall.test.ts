// HOR-788: Fire Wall goes across the monsters near the Sorceress, as a D2 player casts it at the cursor over a pack,
// not 90 ahead of her where it stood clear of what was hitting her. Its burn and its 4 s stay as they were.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy, expectHits, measure } from './castWorld.ts';
import { fireWallSpot } from '../src/game/classes/sorceress.ts';

const WALL = build({ fireWall: 1 });

describe('Fire Wall is laid across the monsters (HOR-788)', () => {
  test('a monster hitting her from behind burns in it', () => {
    // She faces right; it stands on her back, where the old wall (90 the way she aimed) never reached.
    const e = dummy(-30, 0);
    const world = castWorld('sorceress', [e]);
    expect(castOnce(world, WALL, 'fireWall', 2)).toBe(true);
    expect(e.hits.length).toBeGreaterThan(0);
  });

  test('the thickest pack gets it, square to her line to it, over a nearer lone monster', () => {
    const lone = dummy(100, 0);
    const pack = [-80, -40, 0, 40, 80].map((x) => dummy(x, 300));
    const world = castWorld('sorceress', [lone, ...pack]);
    world.grid.clear();
    for (const e of world.enemies) world.grid.insert(e);
    const spot = fireWallSpot(world)!;
    expect(spot.y).toBe(300);
    expect(spot.aim).toBeCloseTo(Math.atan2(300, spot.x), 6);
    castOnce(world, WALL, 'fireWall', 2);
    for (const e of pack) expect(e.hits.length).toBeGreaterThan(0);
    expect(lone.hits).toEqual([]);
  });

  test('a monster alone is under it; with none in range she holds it', () => {
    const e = dummy(300, 200);
    const world = castWorld('sorceress', [e]);
    expect(castOnce(world, WALL, 'fireWall', 2)).toBe(true);
    expect(e.hits.length).toBeGreaterThan(0);
    expect(castOnce(castWorld('sorceress', [dummy(2000, 0)]), WALL, 'fireWall', 1)).toBe(false);
    expect(castOnce(castWorld('sorceress', []), WALL, 'fireWall', 1)).toBe(false);
  });

  test('its burn is the card\'s, for its 4 s', () => {
    const { cast, hits, shown } = measure('sorceress', WALL, 'fireWall', { seconds: 6 });
    expect(cast).toBe(true);
    expectHits(hits, shown);
    const world = castWorld('sorceress', [dummy(120, 0)]);
    castOnce(world, WALL, 'fireWall', 0.05);
    expect(world.zones.length).toBe(11);
    for (const z of world.zones) expect(z.life).toBeCloseTo(4, 0);
  });
});
