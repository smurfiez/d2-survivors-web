// The tempers a box line shows (forgeView.ts tempersOn): two anvil lines in the same words hold both's (HOR-7104: a
// runeword's alike stats summed in its box), but a part shared by longer lines holds the most of them, never the sum.
import { expect, test } from 'vitest';
import { tempersOn } from '../src/game/forgeView.ts';

test("two lines in the same words add; a part of longer lines takes the most of them; a line's own words win", () => {
  const on = tempersOn({
    lines: [
      { text: '40% Chance of Crushing Blow', lit: true, held: 2, key: 's1' },
      { text: '40% Chance of Crushing Blow', lit: true, held: 3, key: 's2' },
      { text: '+10 to Strength, Fire Resist +30%', lit: true, held: 2, key: 's3' },
      { text: '+5 to Vitality, Fire Resist +30%', lit: true, held: 4, key: 's4' },
      { text: '+20 to Life', lit: true, held: 1, key: 's5' },
      { text: '+20 to Life, +3 to Mana', lit: true, held: 6, key: 's6' },
    ],
  });
  expect(on('40% Chance of Crushing Blow')).toBe(5);
  expect(on('Fire Resist +30%')).toBe(4);
  expect(on('+20 to Life')).toBe(1);
  expect(on('+3 to Mana')).toBe(6);
  // An untempered line in a part's words (a summed line, HOR-7104) shows the longer line's tempers.
  expect(tempersOn({ lines: [{ text: 'Fire Resist +45%', lit: true, held: 0 }, { text: 'All Resistances +30, Fire Resist +45%', lit: true, held: 3, key: 's1' }] })('Fire Resist +45%')).toBe(3);
});
