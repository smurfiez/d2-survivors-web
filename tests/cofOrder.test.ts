// HOR-818: a COF lists its draw orders clockwise from facing the camera, not in its DCCs' direction order. Read in the
// DCCs' order, a Barbarian running east was stacked as if he faced west: his shield over his chest, his axe behind him.
import { describe, expect, test } from 'vitest';
import { decodeOrder } from '../src/game/classes/gear.ts';
import { cofDirection as extractionCofDirection } from '../src/d2/cof.ts';
import { cofDirection } from '../src/game/sprites.ts';

describe("a COF's directions run clockwise from facing the camera (HOR-818)", () => {
  test('16 directions: S, SSW, SW... where the DCC has SW, NW, NE, SE, S, W, N, E, then the ones between', () => {
    // DCC 4 faces the camera (S), 8 SSW, 0 SW, 5 W, 6 N, 7 E, 3 SE, 15 SSE.
    expect([4, 8, 0, 5, 6, 7, 3, 15].map((d) => cofDirection(d, 16))).toEqual([0, 1, 2, 4, 8, 12, 14, 15]);
  });

  test('8 directions likewise; one direction is itself', () => {
    expect([4, 0, 5, 1, 6, 2, 7, 3].map((d) => cofDirection(d, 8))).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(cofDirection(0, 1)).toBe(0);
  });

  test("a DCC direction's frames draw in its COF direction's order", () => {
    // Two layers, 8 directions, one frame: COF direction k draws layer 1 first when k is odd.
    const order = Array.from({ length: 8 }, (_, k) => (k % 2 ? '10' : '01')).join('');
    const decoded = decodeOrder({ directions: 8, frames: 1, layers: [{ component: 'TR', weaponClass: 'HTH' }, { component: 'SH', weaponClass: 'HTH' }], order });
    // DCC 7 (E) is COF 6, DCC 0 (SW) is COF 1.
    expect([...decoded[7]]).toEqual([0, 1]);
    expect([...decoded[0]]).toEqual([1, 0]);
  });

  test('the extraction composites monsters and summons by the same table (HOR-959)', () => {
    for (const n of [1, 8, 16, 32]) for (let d = 0; d < n; d++) expect(extractionCofDirection(d, n)).toBe(cofDirection(d, n));
  });
});
