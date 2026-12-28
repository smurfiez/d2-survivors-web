// HOR-511: the pad's stick as the hero's walk and the menus' steps, its held steps' repeat, its families' button names,
// and which button does what in a run as Options rebinds it.
import { describe, expect, test } from 'vitest';
import {
  actionsOn,
  bindAction,
  BUTTON,
  buttonName,
  DEAD_ZONE,
  DEFAULT_BINDINGS,
  ECHO_MS,
  FakePad,
  PAD_ACTIONS,
  padDirection,
  padEcho,
  padFamily,
  padSettings,
  REPEAT,
  Repeater,
  resetPadSettings,
  setDeadZone,
  stickDirection,
  stickVector,
} from '../src/game/gamepad.ts';

const length = (v: { x: number; y: number }) => Math.hypot(v.x, v.y);

describe('the stick walks her', () => {
  test('not at all inside the dead zone, the diagonals included', () => {
    expect(stickVector(0.1, 0.1, 0.2)).toEqual({ x: 0, y: 0 });
    expect(stickVector(0.19, 0, 0.2)).toEqual({ x: 0, y: 0 });
    expect(stickVector(0, 0, 0.2)).toEqual({ x: 0, y: 0 });
  });

  test('from nothing at the dead zone to full pace near the rim, in the stick’s own direction', () => {
    expect(length(stickVector(0.21, 0, 0.2))).toBeLessThan(0.05);
    const half = stickVector(0, -0.575, 0.2);
    expect(half.x).toBeCloseTo(0);
    expect(half.y).toBeCloseTo(-0.5);
    // A worn stick that tops out short of 1 still runs her at full pace, and never faster.
    expect(length(stickVector(0.96, 0, 0.2))).toBe(1);
    expect(length(stickVector(1, 1, 0.2))).toBe(1);
    const diagonal = stickVector(0.5, 0.5, 0.2);
    expect(diagonal.x).toBeCloseTo(diagonal.y);
  });

  test('a wider dead zone takes more push before she moves', () => {
    expect(length(stickVector(0.3, 0, 0.2))).toBeGreaterThan(0);
    expect(stickVector(0.3, 0, 0.35)).toEqual({ x: 0, y: 0 });
  });
});

describe('the menus’ steps', () => {
  test('the stick past half way, on its longer axis', () => {
    expect(stickDirection(0.3, 0.2)).toBeNull();
    expect(stickDirection(0.8, 0.3)).toBe('right');
    expect(stickDirection(-0.8, 0.3)).toBe('left');
    expect(stickDirection(0.2, -0.9)).toBe('up');
    expect(stickDirection(0.4, 0.6)).toBe('down');
  });

  test('the D-pad wins over the stick', () => {
    const buttons = Array<boolean>(16).fill(false);
    buttons[BUTTON.left] = true;
    expect(padDirection(buttons, 0.9, 0)).toBe('left');
    expect(padDirection(Array<boolean>(16).fill(false), 0.9, 0)).toBe('right');
  });

  test('a held step repeats as a held key does', () => {
    const repeat = new Repeater();
    expect(repeat.step('down', 0)).toBe('down');
    expect(repeat.step('down', REPEAT.delay - 1)).toBeNull();
    expect(repeat.step('down', REPEAT.delay)).toBe('down');
    expect(repeat.step('down', REPEAT.delay + REPEAT.every - 1)).toBeNull();
    expect(repeat.step('down', REPEAT.delay + REPEAT.every)).toBe('down');
    // Let go and pressed again: at once.
    expect(repeat.step(null, 1000)).toBeNull();
    expect(repeat.step('down', 1001)).toBe('down');
    // Another direction: at once too.
    expect(repeat.step('left', 1002)).toBe('left');
  });
});

describe('whose pad', () => {
  test('by what the browser calls it', () => {
    expect(padFamily('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')).toBe('xbox');
    expect(padFamily('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('playstation');
    expect(padFamily('054c-09cc-Wireless Controller')).toBe('playstation');
    expect(padFamily('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')).toBe('switch');
    expect(padFamily('Steam Deck Controller')).toBe('xbox');
  });

  test('the bottom face button is A, Cross or B, by family', () => {
    expect(buttonName(BUTTON.south, 'xbox')).toBe('A');
    expect(buttonName(BUTTON.south, 'playstation')).toBe('Cross');
    expect(buttonName(BUTTON.south, 'switch')).toBe('B');
    expect(buttonName(BUTTON.start, 'playstation')).toBe('Options');
  });
});

describe('the run’s buttons', () => {
  test('as D2R lays them out: the belt on the D-pad, the menu on Start, one action a button', () => {
    expect(actionsOn(BUTTON.left)).toEqual(['potion1']);
    expect(actionsOn(BUTTON.down)).toEqual(['potion4']);
    expect(actionsOn(BUTTON.start)).toEqual(['menu']);
    expect(actionsOn(BUTTON.south)).toEqual(['interact']);
    // The left trigger held shows the floor's item names, as D2's Alt (HOR-726).
    expect(actionsOn(BUTTON.lt)).toEqual(['items']);
    const buttons = PAD_ACTIONS.map((action) => DEFAULT_BINDINGS[action]);
    expect(new Set(buttons).size).toBe(buttons.length);
  });

  test('rebinding swaps with whatever had the button, and is kept', () => {
    // The right trigger opens the mercenary's panel (HOR-1682): it goes to X, rest's old button.
    bindAction('rest', BUTTON.rt);
    expect(actionsOn(BUTTON.rt)).toEqual(['rest']);
    expect(actionsOn(BUTTON.west)).toEqual(['mercenary']);
    bindAction('menu', BUTTON.rt);
    expect(actionsOn(BUTTON.rt)).toEqual(['menu']);
    expect(actionsOn(BUTTON.start)).toEqual(['rest']);
    expect(JSON.parse(localStorage.getItem('d2s:pad')!).bindings.menu).toBe(BUTTON.rt);
    resetPadSettings();
    expect(padSettings().bindings).toEqual(DEFAULT_BINDINGS);
  });

  test('the dead zone stays in its range, by steps', () => {
    setDeadZone(0.9);
    expect(padSettings().deadZone).toBe(DEAD_ZONE.max);
    setDeadZone(0);
    expect(padSettings().deadZone).toBe(DEAD_ZONE.min);
    setDeadZone(0.27);
    expect(padSettings().deadZone).toBe(0.25);
    resetPadSettings();
  });
});

describe('the fake pad', () => {
  test('holds a tap for two reads, so a frame never misses it', () => {
    const pad = new FakePad();
    expect(pad.read()).toBeNull();
    pad.connected = true;
    pad.tap(BUTTON.south);
    expect(pad.read()!.buttons[BUTTON.south]).toBe(true);
    expect(pad.read()!.buttons[BUTTON.south]).toBe(true);
    expect(pad.read()!.buttons[BUTTON.south]).toBe(false);
  });
});

test('a direction held as a screen comes up never steps on it until let go', () => {
  const repeat = new Repeater();
  repeat.latch('right');
  expect(repeat.step('right', 0)).toBeNull();
  expect(repeat.step('right', 10_000)).toBeNull();
  expect(repeat.step(null, 10_001)).toBeNull();
  expect(repeat.step('right', 10_002)).toBe('right');
});

// HOR-1205: Steam Input's desktop layout (and DS4Windows and the like) send the D-pad as the arrow keys and the sticks as
// the mouse and the wheel beside the pad itself. Each press handed the screen back to the keys, so on the level-up the
// D-pad and the stick did nothing. A key or mouse event while the pad is in use, or just after, is its echo.
describe("the pad's echo", () => {
  const pad = (down: number[] = [], x = 0, y = 0) => ({ id: 'pad', buttons: Array.from({ length: 17 }, (_, i) => down.includes(i)), x, y });

  test('a key while a button is down, or the stick pushed, is the pad\'s', () => {
    expect(padEcho(pad([BUTTON.down]), -Infinity, 1000, 0.2)).toBe(true);
    expect(padEcho(pad([], 0, 0.9), -Infinity, 1000, 0.2)).toBe(true);
  });

  test("a key just after the pad let go is still the pad's", () => {
    expect(padEcho(pad(), 1000, 1000 + ECHO_MS - 1, 0.2)).toBe(true);
  });

  test("the player's own key or mouse, the pad at rest (a resting stick inside the dead zone), takes over", () => {
    expect(padEcho(pad([], 0.1, 0.05), 1000, 1000 + ECHO_MS, 0.2)).toBe(false);
    expect(padEcho(null, -Infinity, 1000, 0.2)).toBe(false);
  });
});
