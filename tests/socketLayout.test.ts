// HOR-6402 (and HOR-6473): an item's sockets lay in a column, or two columns on a wide item with more sockets than
// rows, so five drew as three and two and a helm's three as a column, where D2 1.14d draws five as a die's five (the
// four corners and the centre) and a helm's three in a V. D2 lays each count out by the item's size, in the order its
// sockets fill; these are its places, each socket's top-left corner in cells from the item's.
import { describe, expect, test } from 'vitest';
import { rollBase, socketAt, socketSpots, socketSpotsFor, type Item } from '../src/game/items.ts';

/** [x, y] cells from the item's top-left, socket by socket in the order they fill. */
const D2: Record<string, [number, number][]> = {
  '1x1:1': [[0, 0]],
  '1x2:1': [[0, 0.5]],
  '1x3:1': [[0, 1]],
  '1x4:1': [[0, 1.5]],
  '2x1:1': [[0.5, 0]],
  '2x2:1': [[0.5, 0.5]],
  '2x3:1': [[0.5, 1]],
  '2x4:1': [[0.5, 1.5]],
  '1x2:2': [[0, 0], [0, 1]],
  '1x3:2': [[0, 0.5], [0, 1.5]],
  '1x4:2': [[0, 1], [0, 2]],
  '2x1:2': [[0, 0], [1, 0]],
  '2x2:2': [[0.5, 0], [0.5, 1]],
  '2x3:2': [[0.5, 0.5], [0.5, 1.5]],
  '2x4:2': [[0.5, 0.5], [0.5, 2.5]],
  '1x3:3': [[0, 0], [0, 1], [0, 2]],
  '1x4:3': [[0, 0.5], [0, 1.5], [0, 2.5]],
  '2x2:3': [[0, 0], [1, 0], [0.5, 1]],
  '2x3:3': [[0.5, 0], [0.5, 1], [0.5, 2]],
  '2x4:3': [[0.5, 0.5], [0.5, 1.5], [0.5, 2.5]],
  '1x4:4': [[0, 0], [0, 1], [0, 2], [0, 3]],
  '2x2:4': [[0, 0], [1, 1], [0, 1], [1, 0]],
  '2x3:4': [[0, 0.5], [1, 1.5], [0, 1.5], [1, 0.5]],
  '2x4:4': [[0.5, 0], [0.5, 1], [0.5, 2], [0.5, 3]],
  '2x3:5': [[0.5, 1], [0, 0], [1, 2], [0, 2], [1, 0]],
  '2x4:5': [[0.5, 1.5], [0, 0.5], [1, 2.5], [0, 2.5], [1, 0.5]],
  '2x3:6': [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]],
  '2x4:6': [[0, 0.5], [0, 1.5], [0, 2.5], [1, 0.5], [1, 1.5], [1, 2.5]],
};

describe("an item's sockets lie where D2 1.14d draws them", () => {
  test.each(Object.entries(D2))('%s', (key, spots) => {
    const [size, count] = key.split(':');
    const [w, h] = size.split('x').map(Number);
    expect(socketSpotsFor(w, h, Number(count)).map(({ x, y }) => [x, y])).toEqual(spots);
  });

  test("five on an armour are a die's five, the first in the centre", () => {
    const plate: Item = { ...rollBase('Mage Plate', 'normal', 60, 90), sockets: 5 };
    expect(socketSpots(plate)).toEqual(D2['2x3:5'].map(([x, y]) => ({ x, y })));
  });

  test("three on a helm are a V: two above, one below between them", () => {
    const helm: Item = { ...rollBase('Shako', 'normal', 60, 90), sockets: 3 };
    expect(socketSpots(helm)).toEqual(D2['2x2:3'].map(([x, y]) => ({ x, y })));
  });

  test('the socket under the pointer is the one drawn there', () => {
    // A 2×3 Mage Plate's five, 29 px cells: the centre is the first, then the corners top-left, bottom-right,
    // bottom-left, top-right.
    const plate: Item = { ...rollBase('Mage Plate', 'normal', 60, 90), sockets: 5 };
    const box = { left: 0, top: 0, width: 58, height: 87 };
    expect(socketAt(box, plate, 29, 43)).toBe(0);
    expect(socketAt(box, plate, 10, 10)).toBe(1);
    expect(socketAt(box, plate, 48, 77)).toBe(2);
    expect(socketAt(box, plate, 10, 77)).toBe(3);
    expect(socketAt(box, plate, 48, 10)).toBe(4);
    // Between a corner and the centre, on neither.
    expect(socketAt(box, plate, 5, 43)).toBeNull();
    // A helm's V.
    const helm: Item = { ...rollBase('Shako', 'normal', 60, 90), sockets: 3 };
    const square = { left: 0, top: 0, width: 58, height: 58 };
    expect(socketAt(square, helm, 10, 10)).toBe(0);
    expect(socketAt(square, helm, 48, 10)).toBe(1);
    expect(socketAt(square, helm, 29, 43)).toBe(2);
    expect(socketAt(square, helm, 5, 43)).toBeNull();
  });
});
