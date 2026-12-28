// Drops, portals and smiths land clear of blocking props (HOR-721, HOR-733): scenery.ts openSpot moves a spot inside a
// statue's or a tree's footprint (a circle on the isometric floor) out to its edge plus `room`, and leaves one
// already clear where it is.
import { describe, expect, test } from 'vitest';
import { Scenery } from '../src/game/scenery.ts';

const FLOOR_Y = 2;
const floorDistance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, (a.y - b.y) * FLOOR_Y);

function withProps(...props: { x: number; y: number; block: number }[]) {
  return withWells([], ...props);
}

/** Scenery with standing wells' floor circles (HOR-5776) beside its props. */
function withWells(wells: { x: number; y: number; block: number }[], ...props: { x: number; y: number; block: number }[]) {
  // Its constructor builds Pixi containers: openSpot reads only the footprints.
  const scenery = Object.create(Scenery.prototype) as Scenery;
  (scenery as unknown as { obstacles: unknown[] }).obstacles = props.map((p) => ({ x: p.x, y: p.y, kind: { block: p.block } }));
  (scenery as unknown as { wells: { footprints: unknown[] } }).wells = { footprints: wells };
  return scenery;
}

describe('openSpot', () => {
  test('a spot inside a statue moves out to its edge plus the room asked for', () => {
    const statue = { x: 100, y: 100, block: 30 };
    const spot = withProps(statue).openSpot(110, 102, 4);
    expect(floorDistance(spot, statue)).toBeGreaterThanOrEqual(34 - 1e-9);
  });

  test('a spot already clear stays put', () => {
    expect(withProps({ x: 100, y: 100, block: 30 }).openSpot(200, 100, 4)).toEqual({ x: 200, y: 100 });
  });

  test('pushed out of one footprint into its neighbour, it settles clear of both', () => {
    const a = { x: 100, y: 100, block: 30 };
    const b = { x: 160, y: 100, block: 30 };
    const spot = withProps(a, b).openSpot(125, 100, 4);
    expect(floorDistance(spot, a)).toBeGreaterThanOrEqual(34 - 1e-9);
    expect(floorDistance(spot, b)).toBeGreaterThanOrEqual(34 - 1e-9);
  });

  test("a drop at a standing well's centre lands outside its floor circle, where she can reach it (HOR-5776)", () => {
    const well = { x: 300, y: 300, block: 40 };
    const spot = withWells([well]).openSpot(300, 300, 4);
    expect(floorDistance(spot, well)).toBeGreaterThanOrEqual(44 - 1e-9);
    // Off to one side, it moves straight out on that side; clear of it, it stays.
    const side = withWells([well]).openSpot(320, 300, 4);
    expect(side.x).toBeGreaterThan(320);
    expect(withWells([well]).openSpot(400, 300, 4)).toEqual({ x: 400, y: 300 });
  });

  test('the dead centre of a prop still gets out', () => {
    const spot = withProps({ x: 50, y: 50, block: 20 }).openSpot(50, 50, 4);
    expect(floorDistance(spot, { x: 50, y: 50 })).toBeGreaterThanOrEqual(24 - 1e-9);
  });
});

// A chest or gear in a pocket ringed by rocks too close to pass between is clear of every footprint and still out of
// her reach (HOR-858, HOR-897): reachableSpot moves it to the nearest spot she can walk to.
describe('reachableSpot', () => {
  const BODY = 12;
  // Eight rocks of 30 in a ring of 60 on the floor: 46 between neighbours' centres, no gap a body of 12 gets through.
  const ring = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return { x: 500 + Math.cos(a) * 60, y: 500 + (Math.sin(a) * 60) / FLOOR_Y, block: 30 };
  });
  const hero = { x: 200, y: 500 };

  test('in the pocket, it moves out to where she can walk', () => {
    const spot = withProps(...ring).reachableSpot(500, 500, hero, BODY);
    expect(floorDistance(spot, { x: 500, y: 500 })).toBeGreaterThan(60 + 30);
    for (const rock of ring) expect(floorDistance(spot, rock)).toBeGreaterThanOrEqual(30 + BODY - 1e-9);
  });

  test('openSpot alone left it in the pocket', () => {
    expect(withProps(...ring).openSpot(500, 500, 4)).toEqual({ x: 500, y: 500 });
  });

  test('by a lone rock, it only clears the rock', () => {
    expect(withProps({ x: 500, y: 500, block: 30 }).reachableSpot(560, 500, hero, BODY)).toEqual({ x: 560, y: 500 });
  });

  test('a ring with a gap she fits through keeps it where it fell', () => {
    const gapped = ring.filter((_, i) => i !== 4);
    expect(withProps(...gapped).reachableSpot(500, 500, hero, BODY)).toEqual({ x: 500, y: 500 });
  });
});
