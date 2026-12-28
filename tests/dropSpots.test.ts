// HOR-4955: a dead monster's drops lie at free spots round its body, as D2's, rather than piling on fixed offsets: off
// the scenery that blocks and off each other, the body's own spot first.
import { describe, expect, test } from 'vitest';
import { DROP_RING, DROP_SPACE, dropSpot } from '../src/game/dropSpots.ts';
import type { Pickup, World } from '../src/game/types.ts';

type Floor = Pick<World, 'pickups' | 'clearOfProps'>;

/** Lays `n` drops round (x, y) one after another, as kill does, each found among those already lying. */
function lay(floor: Floor, n: number, x = 500, y = 300, kind: Pickup['kind'] = 'item') {
  for (let i = 0; i < n; i++) {
    const at = dropSpot(floor, x, y);
    floor.pickups.push({ kind, x: at.x, y: at.y, dead: false } as Pickup);
  }
  return floor.pickups.filter((p) => p.kind === kind);
}

/** The distance on the floor's ellipse (half as much up and down). */
const apart = (a: Pickup, b: Pickup) => Math.hypot(a.x - b.x, (a.y - b.y) * 2);

describe('the spots round a body', () => {
  test('start on the body, then go round in rings, every spot its own', () => {
    expect(DROP_RING[0]).toEqual({ x: 0, y: 0 });
    expect(new Set(DROP_RING.map(({ x, y }) => `${x},${y}`)).size).toBe(DROP_RING.length);
    // Ring r holds 6r spots, each r drops' widths out on the floor's ellipse.
    let at = 1;
    for (let ring = 1; at < DROP_RING.length; ring++) {
      for (const { x, y } of DROP_RING.slice(at, at + 6 * ring)) expect(Math.hypot(x, y * 2)).toBeCloseTo(ring * DROP_SPACE, -0.5);
      at += 6 * ring;
    }
  });

  test("a pack's drops lie apart, the first on the body", () => {
    const drops = lay({ pickups: [] }, 12);
    expect(drops[0]).toMatchObject({ x: 500, y: 300 });
    for (const a of drops) for (const b of drops) if (a !== b) expect(apart(a, b)).toBeGreaterThanOrEqual(DROP_SPACE - 1);
  });

  test('never in the scenery that blocks', () => {
    // A wall of rocks right of x = 490: the scenery moves anything laid there out of it.
    const floor: Floor = { pickups: [], clearOfProps: (x, y) => (x > 490 ? { x: 490, y } : { x, y }) };
    const drops = lay(floor, 10);
    for (const d of drops) expect(d.x).toBeLessThanOrEqual(490);
    for (const a of drops) for (const b of drops) if (a !== b) expect(apart(a, b)).toBeGreaterThanOrEqual(DROP_SPACE - 1);
  });

  test("gems don't take a spot; gold, potions and chests do", () => {
    const floor: Floor = { pickups: [{ kind: 'xp', x: 500, y: 300, dead: false } as Pickup] };
    expect(dropSpot(floor, 500, 300)).toEqual({ x: 500, y: 300 });
    floor.pickups.push({ kind: 'gold', x: 500, y: 300, dead: false } as Pickup);
    expect(dropSpot(floor, 500, 300)).not.toEqual({ x: 500, y: 300 });
  });

  test('with every spot taken, the drop lies on the body', () => {
    const floor: Floor = { pickups: [], clearOfProps: (x, y) => ({ x: x + 1, y }) };
    expect(dropSpot(floor, 500, 300)).toEqual({ x: 500, y: 300 });
  });
});
