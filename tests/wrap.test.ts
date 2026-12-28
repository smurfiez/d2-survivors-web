import { describe, expect, test } from 'vitest';
import { BitmapFont } from '../src/game/ui.ts';

/** A font whose every glyph is 1 pixel wide, so a line's width is its length. */
const font = new BitmapFont(
  { file: '', cellWidth: 1, cellHeight: 1, top: 0, height: 1, peak: 255, advance: Array.from({ length: 256 }, () => 1) },
  {} as ImageData,
);

describe('BitmapFont.wrap', () => {
  test('wraps at the width, between words', () => {
    expect(font.wrap('one two three', 7)).toEqual(['one two', 'three']);
  });

  test("a list's separator never ends or starts a wrapped line", () => {
    // Breaking before a separator, and after one.
    expect(font.wrap('Click to pick up · Right-click to equip', 16)).toEqual(['Click to pick up', 'Right-click to', 'equip']);
    expect(font.wrap('Click to pick up · Right-click to equip', 18)).toEqual(['Click to pick up', 'Right-click to', 'equip']);
  });

  test('separators within a line stay', () => {
    expect(font.wrap('Reroll · Skip · Banish', 40)).toEqual(['Reroll · Skip · Banish']);
  });

  test('a separator dropped at the very end leaves no empty line', () => {
    expect(font.wrap('one two ·', 7)).toEqual(['one two']);
  });

  test('blank lines between paragraphs stay', () => {
    expect(font.wrap('one\n\ntwo', 7)).toEqual(['one', '', 'two']);
  });
});

describe('BitmapFont.balance', () => {
  test('keeps the wrapped line count, with the lines about even', () => {
    const text = 'One more level-up skip per run, per rank';
    expect(font.wrap(text, 31)).toEqual(['One more level-up skip per run,', 'per rank']);
    expect(font.balance(text, 31)).toEqual(['One more level-up skip', 'per run, per rank']);
  });

  test('a line that fits stays whole', () => {
    expect(font.balance('Rank 0 / 3', 31)).toEqual(['Rank 0 / 3']);
  });

  test('each paragraph balances on its own', () => {
    expect(font.balance('+5 starting Strength per rank\n+5% physical damage', 20)).toEqual([
      '+5 starting',
      'Strength per rank',
      '+5% physical damage',
    ]);
  });
});
