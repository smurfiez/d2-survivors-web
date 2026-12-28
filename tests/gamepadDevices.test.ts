// HOR-2621: a player's flight rudders walked her down and to the right without end. The Gamepad API lists every HID
// joystick, and with no pad in the standard mapping the game took the first device it listed: a rudder's pedals rest at
// an axis's end. A device outside the standard mapping steers her only once it has pressed a button.
import { afterEach, expect, test, vi } from 'vitest';
import { readGamepad } from '../src/game/gamepad.ts';

afterEach(() => vi.unstubAllGlobals());

type Fake = { index: number; id: string; mapping: string; axes: number[]; buttons: { pressed: boolean; value: number }[]; connected: boolean };
const buttons = (n: number, held: number[] = []) => Array.from({ length: n }, (_, i) => ({ pressed: held.includes(i), value: held.includes(i) ? 1 : 0 }));
const devices = (list: Fake[]) => vi.stubGlobal('navigator', { getGamepads: () => list });

const xbox = (index: number): Fake => ({ index, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', mapping: 'standard', axes: [0.3, -0.6, 0, 0], buttons: buttons(17), connected: true });
// Pedals: the rudder axis centred, the toe brakes at +1 when let go, as the player's walked her down and right.
const rudder = (index: number): Fake => ({ index, id: 'CH PRO PEDALS USB (Vendor: 068e Product: 00f2)', mapping: '', axes: [1, 1, 0], buttons: [], connected: true });
const dinput = (index: number, held: number[] = [], y = 0.8): Fake => ({ index, id: '8BitDo Pro 2 (Vendor: 2dc8 Product: 6006)', mapping: '', axes: [0, y, 0, 0], buttons: buttons(16, held), connected: true });

test('a pad in the standard mapping steers her, its stick and buttons as read', () => {
  devices([xbox(0)]);
  const pad = readGamepad()!;
  expect(pad.id).toContain('Xbox');
  expect([pad.x, pad.y]).toEqual([0.3, -0.6]);
});

test('flight rudders alone never steer her, an axis at its end from the first frame', () => {
  devices([rudder(0)]);
  for (let i = 0; i < 5; i++) expect(readGamepad()).toBeNull();
});

test('beside a standard pad, the pad steers, wherever the rudder is listed', () => {
  devices([rudder(0), xbox(1)]);
  expect(readGamepad()!.id).toContain('Xbox');
});

test('a pad the browser has no mapping for (8BitDo in D-input) is taken once it presses a button, and kept', () => {
  const pads = [rudder(0), dinput(1)];
  devices(pads);
  expect(readGamepad()).toBeNull();
  // A pressed, its stick at rest: from that frame on it's the pad.
  pads[1] = dinput(1, [0], 0);
  const pressed = readGamepad()!;
  expect(pressed.id).toContain('8BitDo');
  expect(pressed.buttons[0]).toBe(true);
  // Then pushed down (HOR-5936: a taken device's axis steers once it moves from where it rested).
  pads[1] = dinput(1);
  const after = readGamepad()!;
  expect(after.id).toContain('8BitDo');
  expect(after.y).toBe(0.8);
});

// HOR-5936: a HOTAS whose throttle rests at one end steered her up without end once one of its buttons was pressed, and
// the player couldn't play. A device outside the standard mapping has each axis read from where it rested when it was
// taken: nothing there, until the axis moves past the dead zone from it.
const hotas = (index: number, throttle: number, held: number[] = []): Fake => ({ index, id: 'Saitek X52 Flight Control System (Vendor: 06a3 Product: 075c)', mapping: '', axes: [0, throttle, 0], buttons: buttons(32, held), connected: true });

test("a HOTAS throttle resting at its end doesn't steer her once one of its buttons is pressed", () => {
  const pads = [hotas(5, -1)];
  devices(pads);
  pads[0] = hotas(5, -1, [3]);
  const taken = readGamepad()!;
  expect(taken.id).toContain('X52');
  expect([taken.x, taken.y]).toEqual([0, 0]);
  pads[0] = hotas(5, -1);
  for (let i = 0; i < 5; i++) expect(readGamepad()!.y).toBe(0);
});

test('an axis of a taken device steers her once it moves from where it rested', () => {
  const pads = [hotas(6, -1, [0])];
  devices(pads);
  expect(readGamepad()!.y).toBe(0);
  // Within the dead zone of its rest: still nothing.
  pads[0] = hotas(6, -0.9);
  expect(readGamepad()!.y).toBe(0);
  pads[0] = hotas(6, 0.6);
  expect(readGamepad()!.y).toBe(0.6);
});
