// HOR-2814: a Skill Shrine stood where the hero couldn't reach it, behind a rock pile in Terror's Stony Field. Shrines
// only kept out of a prop's footprint (Shrines' `blocked`), where a chest or gear goes where she can walk to it
// (scenery.ts reachableSpot, HOR-858) and is moved clear when scenery is laid over it later (pickups.ts resettleFloor,
// HOR-1070: the next area's border laying its props over the floor, HOR-1504's 0.3% of shrines). Shrines now do both.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Shrines } from '../src/game/shrines.ts';
import type { World } from '../src/game/types.ts';

beforeEach(() => void vi.stubGlobal('document', { getElementById: () => null }));

/** A sprite or a name: where it's put. */
function placed() {
  const at = { x: 0, y: 0, zIndex: 0, destroyed: false, position: { set: (x: number, y: number) => Object.assign(at, { x, y }) } };
  return at;
}

describe('a shrine stands where the hero can reach it (HOR-2814)', () => {
  test('its spot is the reachable one, as a chest\'s', () => {
    const asked: { x: number; y: number; from: { x: number; y: number }; body: number }[] = [];
    const s = new Shrines({}, () => false, (x, y, from, body) => (asked.push({ x, y, from, body }), { x: x + 50, y: y + 20 }));
    const at = (s as unknown as { reachableFor: (x: number, y: number, from: { x: number; y: number }) => { x: number; y: number } }).reachableFor(400, 300, { x: 0, y: 0 });
    expect(at).toEqual({ x: 450, y: 320 });
    expect(asked).toEqual([{ x: 400, y: 300, from: { x: 0, y: 0 }, body: 70 }]);
  });

  test('scenery laid near a standing shrine later moves it clear, its art and name with it; a used one or a far one stays', () => {
    const s = new Shrines({}, () => false, (x, y) => ({ x: x + 100, y }));
    const list = (s as unknown as { shrines: unknown[] }).shrines;
    const shrine = (x: number, y: number, mode: 'NU' | 'ON') => {
      const sh = { x, y, mode, sprite: placed(), glow: placed(), label: placed(), art: { NU: { height: 100, anchorY: 0.8 } } };
      sh.label.x = x;
      sh.label.y = y - 84;
      list.push(sh);
      return sh;
    };
    const near = shrine(500, 300, 'NU');
    const used = shrine(520, 300, 'ON');
    const far = shrine(2000, 300, 'NU');
    s.resettle([{ x: 510, y: 300, block: 30 }], { player: { x: 0, y: 0 } } as unknown as World);
    expect([near.x, near.y]).toEqual([600, 300]);
    expect([near.sprite.x, near.glow.x, near.label.x]).toEqual([600, 600, 600]);
    expect(near.label.y).toBe(300 - 84);
    expect(used.x).toBe(520);
    expect(far.x).toBe(2000);
  });
});
