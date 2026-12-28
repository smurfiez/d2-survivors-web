// HOR-9224: at Charsi's Forge, the word after a try ("Raised: <line>") and its grey Undo line sat in a fixed box at
// y 68, centred there. An item of fewer than 5 temper lines adds a fourth row over the anvil (its lines), which ends at
// y 81, so the word landed on the essences' count; a word on two rows (a Korean player's "강화 성공: 적중 시 16% 확률로
// 16레벨 저항 감소 시전", a long proc line) reached up over it from the box's centre even under three rows. Now the
// word goes under the rows' real bottom, in smaller fonts where the room above the anvil (its slot, its item at worst)
// is short, and it's drawn over the anvil's frame where it comes down onto it.
import { describe, expect, test } from 'vitest';
import { forgeItemTop, forgeWordPlace } from '../src/game/d2screens.ts';

// As D2's fonts draw them (measured in the browser, 7 Dec): a font16 row with its shadow 17 px, two of them 37 px, a
// font8 row 14 px (15 for Hangul); 4 px between the word and its grey line.
const GAP = 4;
const ROW16 = 17;
const WRAP16 = 37;
const ROW8 = 14;
// The rows over the anvil from y 10, 1 px apart: three (chance, rule, essences) or four (the item's lines).
const THREE_ROWS = 10 + 3 * ROW16 + 2;
const FOUR_ROWS = 10 + 4 * ROW16 + 3;
const ANVIL_TOP = 106;
const ITEM_TOP = 121;

/** What printForgeInfo offers: the word and its line in font16 (font8 under two rows), font16 over font8, all font8. */
const ways = (wraps: boolean, under = true) => {
  const line = (h: number) => (under ? GAP + h : 0);
  // A word that wraps in font16 fits one row in font8 (as the Korean player's does).
  return wraps ? [WRAP16 + line(ROW8), ROW8 + line(ROW8)] : [ROW16 + line(ROW16), ROW16 + line(ROW8), ROW8 + line(ROW8)];
};

describe("the Forge's word over the anvil (HOR-9224)", () => {
  test('under four rows, a temper of one row and its Undo line start under the essences and end above the item', () => {
    const heights = ways(false);
    const { top, height, pick } = forgeWordPlace(FOUR_ROWS, heights);
    expect(top).toBeGreaterThan(FOUR_ROWS);
    expect(top + height).toBeLessThanOrEqual(ITEM_TOP);
    // Room for font16 both, above the item: no smaller font.
    expect(pick).toBe(0);
  });

  test('under four rows, a word on two rows goes to font8, under the essences and above the item', () => {
    const heights = ways(true);
    const { top, height, pick } = forgeWordPlace(FOUR_ROWS, heights);
    expect(top).toBeGreaterThan(FOUR_ROWS);
    expect(top + height).toBeLessThanOrEqual(ITEM_TOP);
    expect(pick).toBe(heights.length - 1);
  });

  test('under three rows, a word on two rows keeps under the essences, and off the anvil in font8', () => {
    const heights = ways(true);
    const { top, height, pick } = forgeWordPlace(THREE_ROWS, heights);
    expect(top).toBeGreaterThan(THREE_ROWS);
    expect(top + height).toBeLessThanOrEqual(ANVIL_TOP);
    expect(pick).toBe(1);
  });

  test('under three rows, a word of one row alone sits where it always did: centred in the box at y 68', () => {
    expect(forgeWordPlace(THREE_ROWS, ways(false, false))).toEqual({ top: 68, height: 36, pick: 0 });
  });

  test('under three rows, a temper of one row and its Undo line stay in font16, off the anvil', () => {
    const { top, height, pick } = forgeWordPlace(THREE_ROWS, ways(false));
    expect(pick).toBe(0);
    expect(top).toBe(68);
    expect(top + height).toBeLessThanOrEqual(ANVIL_TOP);
  });

  test("under four rows, an English proc line that wraps even in font8 stays in font16, above a helm's picture", () => {
    // "Raised: 16% Chance to cast level 16 Lower Resist on striking": font8 two rows too (33 px), above the slot in
    // neither font; a helm (2 cells tall) starts lower in the slot.
    const heights = [WRAP16 + GAP + ROW8, 33 + GAP + ROW8];
    const helm = forgeItemTop(2);
    expect(helm).toBeGreaterThan(ITEM_TOP);
    const { top, height, pick } = forgeWordPlace(FOUR_ROWS, heights, helm);
    expect(pick).toBe(0);
    expect(top).toBeGreaterThan(FOUR_ROWS);
    expect(top + height).toBeLessThanOrEqual(helm);
  });

  test('an item that fills the slot leaves the smallest way, still under the rows', () => {
    const { top, pick } = forgeWordPlace(FOUR_ROWS, [WRAP16 + GAP + ROW8, 33 + GAP + ROW8], forgeItemTop(4));
    expect(pick).toBe(1);
    expect(top).toBeGreaterThan(FOUR_ROWS);
  });

  test('with no room at all, the smallest way, still under the rows', () => {
    const { top, pick } = forgeWordPlace(110, [60, 40, 50]);
    expect(pick).toBe(1);
    expect(top).toBeGreaterThan(110);
  });
});
