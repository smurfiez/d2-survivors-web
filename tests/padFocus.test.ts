// HOR-511: the pad's focus over a screen's targets (padNav.ts), and the pad's buttons in the hints (padPrompts.ts).
import { describe, expect, test } from 'vitest';
import { BUTTON } from '../src/game/gamepad.ts';
import { nearestTarget, nextTarget, type Rect } from '../src/game/padNav.ts';
import { padText } from '../src/game/padPrompts.ts';

const box = (left: number, top: number, width = 29, height = 29): Rect => ({ left, top, width, height });

/** The inventory's 10×4 cells, 29 px each, row by row. */
const grid = Array.from({ length: 40 }, (_, i) => box((i % 10) * 29, Math.floor(i / 10) * 29));
const cell = (x: number, y: number) => y * 10 + x;

describe('a step on a grid', () => {
  test('lands on the next cell its way, staying on the row or column', () => {
    expect(nextTarget(grid, grid[cell(3, 1)], 'right')).toBe(cell(4, 1));
    expect(nextTarget(grid, grid[cell(3, 1)], 'left')).toBe(cell(2, 1));
    expect(nextTarget(grid, grid[cell(3, 1)], 'down')).toBe(cell(3, 2));
    expect(nextTarget(grid, grid[cell(3, 1)], 'up')).toBe(cell(3, 0));
  });

  test('goes nowhere off the edge', () => {
    expect(nextTarget(grid, grid[cell(9, 0)], 'right')).toBe(-1);
    expect(nextTarget(grid, grid[cell(0, 3)], 'down')).toBe(-1);
  });
});

describe('a step between a screen’s parts', () => {
  // The level-up: three cards in a column, and Reroll, Skip and Banish under them.
  const cards = [box(100, 100, 440, 120), box(100, 230, 440, 120), box(100, 360, 440, 120)];
  const buttons = [box(100, 500, 140, 30), box(250, 500, 140, 30), box(400, 500, 140, 30)];
  const level = [...cards, ...buttons];

  test('down the cards, then onto the button under the card', () => {
    expect(nextTarget(level, cards[0], 'down')).toBe(1);
    expect(nextTarget(level, cards[2], 'down')).toBe(4);
  });

  test('across the buttons, and back up onto the last card', () => {
    expect(nextTarget(level, buttons[0], 'right')).toBe(4);
    expect(nextTarget(level, buttons[2], 'left')).toBe(4);
    expect(nextTarget(level, buttons[0], 'up')).toBe(2);
  });

  test('to the other panel: the nearest on its row, not a far one in line', () => {
    // The inventory's right edge, then the stash's grid beside it and a button far below.
    const targets = [box(400, 100), box(400, 400, 200, 30), box(300, 100)];
    expect(nextTarget(targets, box(300, 100), 'right')).toBe(0);
  });
});

describe('focus back where it was', () => {
  test('the target nearest the cursor once its own is redrawn away', () => {
    expect(nearestTarget(grid, 5 * 29 + 10, 2 * 29 + 10)).toBe(cell(5, 2));
    expect(nearestTarget(grid, 1000, 10)).toBe(cell(9, 0));
  });
});

describe('the hints on the pad', () => {
  test('Esc is the back button and Enter the confirm, by family', () => {
    expect(padText('Return to game (Esc)', 'xbox')).toBe('Return to game (B)');
    expect(padText('Play again (Enter)', 'playstation')).toBe('Play again (Cross)');
    expect(padText('Arrows or drag to adjust - Esc to go back', 'switch')).toBe('Arrows or drag to adjust - A to go back');
  });

  test('in Korean too, where the keys keep their names', () => {
    expect(padText('게임으로 돌아가기 (Esc)', 'xbox')).toBe('게임으로 돌아가기 (B)');
    expect(padText('Enter: 다시 하기 - T: 찰시의 물품 - Esc: 메인 메뉴', 'xbox')).toBe('A: 다시 하기 - X: 찰시의 물품 - B: 메인 메뉴');
  });

  test('a hint’s own key becomes the button the screen gives it', () => {
    expect(padText('Reroll (R) · 2', 'xbox', BUTTON.west)).toBe('Reroll (X) · 2');
    expect(padText('Banish (B) · 1', 'xbox', BUTTON.rb)).toBe('Banish (RB) · 1');
  });

  test('leaves the rest of the text alone', () => {
    expect(padText('Enter the portal', 'xbox')).toBe('Enter the portal');
    expect(padText('Eschuta’s Temper', 'xbox')).toBe('Eschuta’s Temper');
  });
});
