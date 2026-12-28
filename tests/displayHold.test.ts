// HOR-900: a page lost its WebGL context as Duriel fell, and the run held behind the Esc menu. Back a second later,
// the menu was still up under the player's hand, and the next press to steer landed on SAVE AND EXIT: the run was left
// for the main menu. A lost display now holds the run with no menu, and gives it back as it comes back.
import { expect, test } from 'vitest';
import { DisplayHold } from '../src/game/display.ts';

test('a run in play is held quietly, and goes on when the display is back within a moment', () => {
  const hold = new DisplayHold();
  expect(hold.hold(true, 100)).toBe(true);
  expect(hold.quiet).toBe(true);
  // Lost again before it's back (a frame that finds it gone): still the first hold.
  expect(hold.hold(true, 100.5)).toBe(true);
  expect(hold.release(101)).toBe('resume');
  expect(hold.quiet).toBe(false);
});

test('back after the reload notice has been up, the run waits on the back screen (HOR-4230)', () => {
  // The Esc menu until then: drawn on a canvas the GPU's loss can take too, players reported a pause with no menu.
  const hold = new DisplayHold();
  hold.hold(true, 100);
  expect(hold.release(110)).toBe('back');
});

test('back while the page is hidden, the run waits on the back screen, however long it was gone', () => {
  const hold = new DisplayHold();
  hold.hold(true, 100);
  expect(hold.release(100.5, true)).toBe('back');
  hold.hold(true, 200);
  expect(hold.release(230, true)).toBe('back');
});

test('a run already paused, or on another screen, is not taken: restored, it stays as the player left it', () => {
  const hold = new DisplayHold();
  expect(hold.hold(false, 100)).toBe(false);
  expect(hold.quiet).toBe(false);
  expect(hold.release(101)).toBeNull();
});

test("a pause of the player's own while the display holds the run makes it theirs: no resume by itself", () => {
  const hold = new DisplayHold();
  hold.hold(true, 100);
  expect(hold.claim()).toBe(true);
  expect(hold.quiet).toBe(false);
  expect(hold.release(100.5)).toBeNull();
  expect(hold.claim()).toBe(false);
});
