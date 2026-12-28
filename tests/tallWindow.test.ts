// HOR-2520: a desktop window taller than D2's 4:3 (a monitor turned upright, 1080×1824) keeps D2's 800×600 frame at
// its bottom, at the window's width. What D2 keeps along the screen's top sat halfway down, under the hero; it goes up
// by the height past the frame (d2hud.ts uiTall, style.css --ui-tall), the notices over her head by half.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { cornerBox } from '../src/game/automap.ts';
import { uiTall } from '../src/game/d2hud.ts';

describe('the height past the frame', () => {
  test("a 1080×1824 window's frame is 1.35× and 810 px tall: the rest, 1014 px, is 751 of the frame's pixels", () => {
    expect(uiTall(1080, 1824, false)).toBeCloseTo(1824 / 1.35 - 600, 6);
    expect(uiTall(1080, 1824, false) * 1.35 + 600 * 1.35).toBeCloseTo(1824, 6);
  });

  test('none in a 4:3 or wider window, ', () => {
    expect(uiTall(800, 600, false)).toBe(0);
    expect(uiTall(1920, 1080, false)).toBe(0);
    expect(uiTall(3440, 1440, false)).toBe(0);
  });
});

test("style.css lifts the top's pieces by it and the notices by half", () => {
  const css = readFileSync('src/style.css', 'utf8');
  expect(css).toMatch(/html:not\(\.portrait\) \.d2ui :is\(#build, #merc, #pets, #clock, #run-info, #boss\) \{\s*translate: 0 calc\(-1 \* var\(--ui-tall, 0px\)\);/);
  expect(css).toMatch(/html:not\(\.portrait\) \.d2ui #notices \{\s*translate: 0 calc\(-0\.5 \* var\(--ui-tall, 0px\)\);/);
});

test("the corner map stands at the window's top right, under the run's rows, not halfway down by the frame's top", () => {
  const frame = { x: 0, y: 1014, w: 1080, h: 810 };
  const rows = { x: 952, y: 11, w: 117, h: 84 };
  const box = cornerBox(1080, 1824, { portrait: false, frame, gold: null, rows, touch: null });
  expect(box.y).toBe(11 + 84 + 8);
  expect(box.x + box.w).toBeLessThanOrEqual(1080);
  // Under the gold where it's drawn, as in any window, and under the rows where they run on below it (the damage a
  // second under the gold, HOR-2583).
  expect(cornerBox(1080, 1824, { portrait: false, frame, gold: { x: 950, y: 60, w: 100, h: 14 }, rows: null, touch: null }).y).toBe(82);
  expect(cornerBox(1080, 1824, { portrait: false, frame, gold: { x: 950, y: 60, w: 100, h: 14 }, rows, touch: null }).y).toBe(11 + 84 + 8);
});
