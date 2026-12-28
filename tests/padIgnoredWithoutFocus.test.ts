// HOR-5721: a player's controller drove the desktop app's hero while they played another game with it. The desktop app
// keeps the page running in the background, and the pad was read every frame with no look at the window's focus; the
// keyboard already lets go on blur. As D2R's, a pad drives only the focused window.
import { afterEach, expect, test, vi } from 'vitest';
import { readGamepad } from '../src/game/gamepad.ts';

afterEach(() => vi.unstubAllGlobals());

const held = (n: number, down: number[]) => Array.from({ length: n }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 }));
const xbox = { index: 0, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', mapping: 'standard', axes: [0.9, 0, 0, 0], buttons: held(17, [0]), connected: true };

function windowFocused(focused: boolean) {
  vi.stubGlobal('navigator', { getGamepads: () => [xbox] });
  vi.stubGlobal('document', { hasFocus: () => focused });
}

test('while another window has focus, the pad is not read: no stick, no buttons', () => {
  windowFocused(false);
  expect(readGamepad()).toBeNull();
});

test('with the focus back, the pad steers her again, its stick and buttons as read', () => {
  windowFocused(false);
  readGamepad();
  windowFocused(true);
  const pad = readGamepad()!;
  expect(pad.x).toBe(0.9);
  expect(pad.buttons[0]).toBe(true);
});
