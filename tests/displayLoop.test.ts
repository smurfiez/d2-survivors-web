// HOR-790: Safari lost and restored the WebGL context 1606 times in a few seconds, each restore clearing the reload
// notice's wait, so the screen flashed black for good. Losses that come this close together are a loop.
// HOR-4230: an M2 Pro Mac lost it every 2 to 6 s, its field garbled after each, and never five in ten seconds; another
// machine three times in 90 s. Three while the page is on screen within two minutes are a loop too.
import { expect, test } from 'vitest';
import { LossLoop } from '../src/game/display.ts';

test('five losses within ten seconds are a loop, the page hidden or not', () => {
  const loop = new LossLoop();
  expect([0, 0.001, 0.002, 0.003].map((t) => loop.lost(t, false))).toEqual([false, false, false, false]);
  expect(loop.lost(0.004, false)).toBe(true);
});

test('three losses on screen within two minutes are a loop', () => {
  const mac = new LossLoop();
  expect([0, 4].map((t) => mac.lost(t))).toEqual([false, false]);
  expect(mac.lost(9)).toBe(true);
  const slower = new LossLoop();
  expect([0, 65].map((t) => slower.lost(t))).toEqual([false, false]);
  expect(slower.lost(87)).toBe(true);
});

test('losses far apart, or a page backgrounded now and then, never are', () => {
  const apart = new LossLoop();
  expect([0, 130, 260, 390].some((t) => apart.lost(t))).toBe(false);
  // Two on screen, and the third once the first is over two minutes old.
  const late = new LossLoop();
  expect([0, 60, 121].some((t) => late.lost(t))).toBe(false);
  // The page sent to the background takes the display with it, every time the player switches apps.
  const backgrounded = new LossLoop();
  expect([0, 30, 60, 90, 120, 150, 180].some((t) => backgrounded.lost(t, false))).toBe(false);
  // Four in quick succession, then a fifth once the first is over ten seconds old, the page coming back each time.
  const quick = new LossLoop();
  expect([0, 4, 6, 8, 10.5].some((t) => quick.lost(t, false))).toBe(false);
});
