// HOR-5317: with Options' STAT RANGES on, a store's wares read in English in Korean. Their line and its range were one
// string, "+58% Enhanced Defense [40-60]", which matched nothing in ko.json's table.
import { describe, expect, test } from 'vitest';
import { wareLine } from '../src/game/d2screens.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';
import type { ItemLine } from '../src/game/items.ts';

const korean = new Translator([ko as Record<string, string>]);
const rolled: ItemLine = { text: '+58% Enhanced Defense', implicit: false, unusable: false, range: '[40-60]' };

describe("a ware's line", () => {
  test('with ranges on, its line and its range are parts, the range in grey, and the line is translated', () => {
    const line = wareLine(rolled, true);
    expect(line.parts).toEqual([
      { text: '+58% Enhanced Defense', color: 'blue' },
      { text: '[40-60]', color: 'grey' },
    ]);
    expect(korean.translate(line.parts![0].text)).not.toBe('+58% Enhanced Defense');
    expect(korean.translate(line.parts![0].text)).toMatch(/[가-힣]/);
  });

  test('the joined line is what Korean failed on', () => {
    expect(korean.translate('+58% Enhanced Defense [40-60]')).toBe('+58% Enhanced Defense [40-60]');
  });

  test('with ranges off, or a line that rolls nothing, it is one line as before', () => {
    expect(wareLine(rolled, false)).toEqual({ text: '+58% Enhanced Defense', color: 'blue' });
    expect(wareLine({ text: 'Defense: 36', implicit: true, unusable: false }, true)).toEqual({ text: 'Defense: 36', color: 'white' });
  });

  test("keeps D2's colours: red for what the class can't use, green for a set's bonus", () => {
    expect(wareLine({ ...rolled, unusable: true }, true).parts![0].color).toBe('red');
    expect(wareLine({ ...rolled, tone: 'set' }, true).color).toBe('green');
  });
});
