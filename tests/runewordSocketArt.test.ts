// HOR-6181: a runeword's item box says "Socketed (4)", counted from its runes, but its tile drew no socket at all, since
// a runeword keeps its runes in its name, not in `sockets`; a player read it as four empty sockets that refuse a jewel.
// As D2 draws it on the item under the mouse, its runes now stand in its sockets, laid out as a jewel's are, and none of
// them is a socket a jewel can go into.
import { describe, expect, test } from 'vitest';
import { rollBase, socketAt, socketFill, socketSpots, type Item } from '../src/game/items.ts';

const fortitude: Item = { ...rollBase('Mage Plate', 'normal', 60, 90), rarity: 'runeword', name: 'Fortitude', mods: [] };

describe("a runeword's sockets", () => {
  test('its tile shows its runes in its sockets, in D2 order, one socket a rune', () => {
    expect(socketFill(fortitude)).toEqual([{ rune: 'El' }, { rune: 'Sol' }, { rune: 'Dol' }, { rune: 'Lo' }]);
  });

  test("they lie as a jewel's would: four on a 2×3 armour make D2's square (HOR-6402)", () => {
    expect(socketSpots(fortitude)).toEqual([{ x: 0, y: 0.5 }, { x: 1, y: 1.5 }, { x: 0, y: 1.5 }, { x: 1, y: 0.5 }]);
  });

  test('a rune is no socket a jewel can be put down on', () => {
    expect(socketAt({ left: 0, top: 0, width: 58, height: 87 }, fortitude, 10, 20)).toBeNull();
  });

  test("an item's own sockets still show their jewels, and the empty ones empty", () => {
    const plate: Item = { ...rollBase('Mage Plate', 'rare', 60, 90), sockets: 2 };
    expect(socketFill(plate)).toEqual([{ jewel: null }, { jewel: null }]);
    expect(socketFill(rollBase('Mage Plate', 'rare', 60, 90))).toEqual([]);
  });
});
