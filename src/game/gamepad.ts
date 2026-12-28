// Controller support (HOR-511): the browser's Gamepad API in its standard mapping (Chrome, Edge, Firefox, Safari, and
// the desktop app's Electron), read once a frame; another device only once it has pressed a button (HOR-2621). This file is the pad itself: its buttons by the standard layout, the
// stick's dead zone and analog reach, which button does what in a run (remappable in Options), the rumble, whether the
// game reads a pad at all (CONTROLLER ON/OFF), and whether the player is on the pad or the keys now. padControl.ts
// routes what it reads to the run, the menus and the screens.
//
// Settings are this browser's, kept in localStorage as the volumes are.

/** The standard mapping's buttons, by index (w3c.github.io/gamepad, "Standard Gamepad"). */
export const BUTTON = {
  /** The bottom face button: A on Xbox, Cross on PlayStation, B on Switch. */
  south: 0,
  east: 1,
  west: 2,
  north: 3,
  lb: 4,
  rb: 5,
  lt: 6,
  rt: 7,
  select: 8,
  start: 9,
  l3: 10,
  r3: 11,
  up: 12,
  down: 13,
  left: 14,
  right: 15,
} as const;

export const BUTTON_COUNT = 16;

/** Whose pad it is, by what the browser calls it: the names on its buttons differ, not where they are. */
export type PadFamily = 'xbox' | 'playstation' | 'switch';

/** A PlayStation pad (Sony's USB vendor 054c, or its names), a Switch Pro (Nintendo's 057e), else Xbox's layout. */
export function padFamily(id: string): PadFamily {
  if (/054c|playstation|dualshock|dualsense/i.test(id)) return 'playstation';
  if (/057e|nintendo|pro controller|joy-con/i.test(id)) return 'switch';
  return 'xbox';
}

/** Each button's name as printed on the pad, by family; a Switch's face buttons are named for where Nintendo puts them. */
const NAMES: Record<PadFamily, string[]> = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', 'D-pad Up', 'D-pad Down', 'D-pad Left', 'D-pad Right'],
  playstation: ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'D-pad Up', 'D-pad Down', 'D-pad Left', 'D-pad Right'],
  switch: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', 'Minus', 'Plus', 'LS', 'RS', 'D-pad Up', 'D-pad Down', 'D-pad Left', 'D-pad Right'],
};

/** A button's name on this family's pad: "A", "Cross", "D-pad Left". */
export function buttonName(button: number, family: PadFamily) {
  return NAMES[family][button] ?? `Button ${button}`;
}

// ——— The stick ———

/** Past this much of its reach the stick counts as all the way: worn sticks rarely reach a full 1 on the diagonals. */
const OUTER = 0.95;
export const DEAD_ZONE = { min: 0.05, max: 0.5, default: 0.2, step: 0.05 };

/**
 * The left stick as the hero's walk (HOR-511): nothing inside the dead zone, then a speed that rises from 0 at its edge
 * to 1 at OUTER, in the stick's own direction. A radial dead zone, so the diagonals don't stick to the axes.
 */
export function stickVector(x: number, y: number, deadZone: number) {
  const reach = Math.hypot(x, y);
  if (!(reach > deadZone)) return { x: 0, y: 0 };
  const speed = Math.min(1, (reach - deadZone) / (OUTER - deadZone));
  return { x: (x / reach) * speed, y: (y / reach) * speed };
}

export type Direction = 'up' | 'down' | 'left' | 'right';

/** The stick as one of the menus' four steps: its longer axis, once it's pushed past half way. */
export function stickDirection(x: number, y: number, threshold = 0.5): Direction | null {
  if (Math.hypot(x, y) < threshold) return null;
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'right' : 'left';
  return y > 0 ? 'down' : 'up';
}

/** The D-pad's step, or the stick's when the D-pad is let go. */
export function padDirection(buttons: readonly boolean[], x: number, y: number): Direction | null {
  if (buttons[BUTTON.up]) return 'up';
  if (buttons[BUTTON.down]) return 'down';
  if (buttons[BUTTON.left]) return 'left';
  if (buttons[BUTTON.right]) return 'right';
  return stickDirection(x, y);
}

/** How long after the pad was last in use a key, click or mouse move still counts as its echo, not the player's. */
export const ECHO_MS = 200;

/**
 * Whether a key, a click, the wheel or a mouse move the page hears now is the pad's own echo (HOR-1205): Steam Input's
 * desktop layout, DS4Windows and the like send the D-pad as the arrow keys and the sticks as the mouse and the wheel
 * beside the pad itself, so each press would hand the screen back to the keys. It is while a button is down or the stick
 * is pushed, and for ECHO_MS after; the player's own keys and mouse take over once the pad rests.
 */
export function padEcho(pad: PadSnapshot | null, lastActive: number, now: number, deadZone: number): boolean {
  if (pad && (pad.buttons.some(Boolean) || Math.hypot(pad.x, pad.y) > Math.max(deadZone, 0.3))) return true;
  return now - lastActive < ECHO_MS;
}

/** A held step repeats as a held key does: once at once, then after a pause, then steadily. */
export const REPEAT = { delay: 380, every: 110 };

/** Turns a held direction into steps over time, as a keyboard's auto-repeat does. */
export class Repeater {
  private held: Direction | null = null;
  private next = 0;

  /** The step to take at `now` (ms) with `direction` held, or null. */
  step(direction: Direction | null, now: number): Direction | null {
    if (direction !== this.held) {
      this.held = direction;
      this.next = now + REPEAT.delay;
      return direction;
    }
    if (direction && now >= this.next) {
      this.next = Math.max(this.next + REPEAT.every, now - REPEAT.every);
      return direction;
    }
    return null;
  }

  reset() {
    this.held = null;
  }

  /** Takes `direction` as held already, never to repeat: a screen just up waits for the stick to come back first. */
  latch(direction: Direction | null) {
    this.held = direction;
    this.next = Infinity;
  }
}

// ——— In a run: which button does what ———

/** What a button can do in a run, remappable in Options (frontend/controllerScreen.ts). */
export type PadAction = 'potion1' | 'potion2' | 'potion3' | 'potion4' | 'character' | 'mercenary' | 'automap' | 'menu' | 'skills' | 'interact' | 'pickPrev' | 'pickNext' | 'rest' | 'items' | 'dps' | 'swap';

export const PAD_ACTIONS: PadAction[] = ['potion1', 'potion2', 'potion3', 'potion4', 'interact', 'character', 'mercenary', 'automap', 'skills', 'menu', 'pickPrev', 'pickNext', 'rest', 'items', 'dps', 'swap'];

/** Each action's line in Options. */
export const PAD_ACTION_LABELS: Record<PadAction, string> = {
  potion1: 'BELT 1',
  potion2: 'BELT 2',
  potion3: 'BELT 3',
  potion4: 'BELT 4',
  interact: 'INTERACT',
  character: 'CHARACTER',
  mercenary: 'MERCENARY',
  automap: 'AUTOMAP',
  skills: 'SKILL TREE',
  menu: 'GAME MENU',
  pickPrev: 'PICK SKILL LEFT',
  pickNext: 'PICK SKILL RIGHT',
  rest: 'REST SKILL',
  items: 'SHOW ITEMS',
  dps: 'SHOW DAMAGE',
  swap: 'SWAP WEAPONS',
};

/**
 * As D2R lays its controller out where it fits: the belt on the D-pad (its four columns clockwise from the left), the
 * face buttons for the world (interact on the bottom one, as D2R's), the character screen on the top one, the
 * automap on View and the game menu on Start. The shoulders pick a held skill and X rests it (HOR-373). The left
 * trigger held shows every item's name on the floor, as D2's Alt (HOR-726); the right one opens the mercenary's panel,
 * as O does (HOR-1682). The right stick's click steps the HUD's damage a second (HOR-2583), as L does, and the left
 * one swaps weapons (HOR-5670), as W does.
 */
export const DEFAULT_BINDINGS: Readonly<Record<PadAction, number>> = {
  potion1: BUTTON.left,
  potion2: BUTTON.up,
  potion3: BUTTON.right,
  potion4: BUTTON.down,
  interact: BUTTON.south,
  skills: BUTTON.east,
  rest: BUTTON.west,
  character: BUTTON.north,
  pickPrev: BUTTON.lb,
  pickNext: BUTTON.rb,
  automap: BUTTON.select,
  menu: BUTTON.start,
  items: BUTTON.lt,
  mercenary: BUTTON.rt,
  dps: BUTTON.r3,
  // Weapon swap (HOR-5670): the left stick's click, the one button a run leaves free (the D-pad, the four face buttons,
  // the shoulders, the triggers, View, Menu and the right stick's click all have a job). A placeholder for the owner to
  // pick; D2R puts its swap on a face button its own layout leaves free.
  swap: BUTTON.l3,
};

export interface PadSettings {
  /**
   * Options' CONTROLLER ON/OFF (HOR-7156): off, the game reads no pad at all (PadControl.read, readGamepad), so a pad
   * used for another program never steers, presses or rumbles here. On by default, and in a kept setting from before it.
   */
  enabled: boolean;
  bindings: Record<PadAction, number>;
  deadZone: number;
  rumble: boolean;
}

const KEY = 'd2s:pad';

function defaults(): PadSettings {
  return { enabled: true, bindings: { ...DEFAULT_BINDINGS }, deadZone: DEAD_ZONE.default, rumble: true };
}

let settings: PadSettings | null = null;

/** The pad's settings: kept ones over the defaults, a missing or bad field its default. */
export function padSettings(): PadSettings {
  if (settings) return settings;
  const fresh = defaults();
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<PadSettings> | null;
    if (kept && typeof kept === 'object') {
      for (const action of PAD_ACTIONS) {
        const button = kept.bindings?.[action];
        if (Number.isInteger(button) && button! >= 0 && button! < BUTTON_COUNT) fresh.bindings[action] = button!;
      }
      if (typeof kept.deadZone === 'number') fresh.deadZone = clampDeadZone(kept.deadZone);
      if (typeof kept.rumble === 'boolean') fresh.rumble = kept.rumble;
      if (typeof kept.enabled === 'boolean') fresh.enabled = kept.enabled;
    }
  } catch {
    // No storage, or something else's: the defaults.
  }
  return (settings = fresh);
}

function keep() {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // No storage: for this page only.
  }
}

function clampDeadZone(value: number) {
  const stepped = Math.round(value / DEAD_ZONE.step) * DEAD_ZONE.step;
  return Math.min(DEAD_ZONE.max, Math.max(DEAD_ZONE.min, Math.round(stepped * 100) / 100));
}

/** Puts `action` on `button`; what had that button takes the action's old one, so nothing is left without. */
export function bindAction(action: PadAction, button: number) {
  const s = padSettings();
  const old = s.bindings[action];
  for (const other of PAD_ACTIONS) if (other !== action && s.bindings[other] === button) s.bindings[other] = old;
  s.bindings[action] = button;
  keep();
}

/** The actions `button` does in a run (one, unless the kept settings say otherwise). */
export function actionsOn(button: number, bindings: Record<PadAction, number> = padSettings().bindings): PadAction[] {
  return PAD_ACTIONS.filter((action) => bindings[action] === button);
}

export function setDeadZone(value: number) {
  padSettings().deadZone = clampDeadZone(value);
  keep();
}

export function setRumble(on: boolean) {
  padSettings().rumble = on;
  keep();
}

export function setPadEnabled(on: boolean) {
  padSettings().enabled = on;
  keep();
}

export function resetPadSettings() {
  settings = defaults();
  keep();
}

// ——— The pad as read ———

/** One frame of the pad: its buttons held, its left stick, and what it is. */
export interface PadSnapshot {
  id: string;
  buttons: boolean[];
  /** Left stick, -1..1, y down. */
  x: number;
  y: number;
  /** The real pad's rumble, where the browser has one. */
  actuator?: GamepadHapticActuator | null;
}

/**
 * A pad the page drives itself (window.__pad, padControl.ts): the harness and the tests play with it where there is no
 * real one, through the same path as a real pad's.
 */
export class FakePad {
  id = 'Fake pad (STANDARD GAMEPAD Vendor: 045e Product: 02ea)';
  connected = false;
  buttons: boolean[] = Array<boolean>(BUTTON_COUNT).fill(false);
  x = 0;
  y = 0;
  /** Buttons tapped: held for this many more reads, then let go, so a tap is never lost between two frames. */
  private taps = new Map<number, number>();

  tap(button: number, reads = 2) {
    this.buttons[button] = true;
    this.taps.set(button, reads);
  }

  /** One read: the snapshot, then a read off every tap. */
  read(): PadSnapshot | null {
    if (!this.connected) return null;
    const snapshot = { id: this.id, buttons: [...this.buttons], x: this.x, y: this.y };
    for (const [button, left] of this.taps) {
      if (left <= 1) {
        this.taps.delete(button);
        this.buttons[button] = false;
      } else this.taps.set(button, left - 1);
    }
    return snapshot;
  }
}

/**
 * Devices outside the standard mapping that have pressed a button, by index and id (HOR-2621). The Gamepad API lists
 * every HID joystick: a flight rudder's pedals rest at an axis's end, and taken as the pad they walked her down and to
 * the right without end. A game pad the browser has no mapping for (an 8BitDo in D-input mode) is taken once it presses
 * a button; a rudder, a wheel's pedals or a throttle never steer her unless one of their buttons is pressed.
 */
const pressed = new Set<string>();
/**
 * Where each taken device's two steering axes rested when it was taken (HOR-5936), each read as nothing until it moves
 * past the default dead zone from there, then as it is (null). A HOTAS's throttle rests at an end: taken once one of its
 * buttons was pressed, it steered her up without end and the player couldn't play. A pad's stick rests at its centre,
 * so it steers as before.
 */
const rests = new Map<string, (number | null)[]>();
const deviceKey = (pad: Gamepad) => `${pad.index}:${pad.id}`;
const anyPressed = (pad: Gamepad) => pad.buttons.some((b) => !!b && (b.pressed || b.value > 0.5));

/**
 * The first pad the browser has in the standard mapping (Xbox, PlayStation and Switch pads in Chrome, Edge and the
 * desktop app's Electron), else the first other device that has pressed a button (pressed), as a snapshot.
 */
export function readGamepad(): PadSnapshot | null {
  if (typeof navigator === 'undefined' || !navigator.getGamepads || !padSettings().enabled) return null;
  // Another window has the focus: the pad is that program's, as D2R's is (HOR-5721). The desktop app keeps the page
  // running behind it, and a pad read there walked her while the player used it in another game. None is let go here:
  // poll() lets go of the stick and every button on a frame with no pad.
  if (typeof document !== 'undefined' && typeof document.hasFocus === 'function' && !document.hasFocus()) return null;
  let pads: (Gamepad | null)[];
  try {
    pads = [...navigator.getGamepads()];
  } catch {
    // A page without the permission (an iframe's policy).
    return null;
  }
  const live = pads.filter((p): p is Gamepad => !!p?.connected);
  for (const p of live) {
    if (p.mapping === 'standard' || pressed.has(deviceKey(p)) || !anyPressed(p)) continue;
    pressed.add(deviceKey(p));
    rests.set(deviceKey(p), [p.axes[0] ?? 0, p.axes[1] ?? 0]);
  }
  const pad = live.find((p) => p.mapping === 'standard') ?? live.find((p) => pressed.has(deviceKey(p)));
  if (!pad) return null;
  const rest = pad.mapping === 'standard' ? undefined : rests.get(deviceKey(pad));
  const axis = (i: number) => {
    const value = pad.axes[i] ?? 0;
    const at = rest?.[i];
    if (at == null) return value;
    if (Math.abs(value - at) <= DEAD_ZONE.default) return 0;
    rest![i] = null;
    return value;
  };
  const buttons = Array.from({ length: BUTTON_COUNT }, (_, i) => {
    const b = pad.buttons[i];
    // Triggers are analog: past half way is a press.
    return !!b && (b.pressed || b.value > 0.5);
  });
  return { id: pad.id, buttons, x: axis(0), y: axis(1), actuator: pad.vibrationActuator ?? null };
}

// ——— The rumble ———

export type RumbleKind = 'hit' | 'boss';

const RUMBLES: Record<RumbleKind, { duration: number; strong: number; weak: number; every: number }> = {
  // A light one a hit, at most four a second, so a horde doesn't hold it on.
  hit: { duration: 90, strong: 0.15, weak: 0.35, every: 250 },
  boss: { duration: 600, strong: 0.7, weak: 0.5, every: 0 },
};

let actuator: GamepadHapticActuator | null = null;
let padInUse = false;
const lastRumble: Partial<Record<RumbleKind, number>> = {};

/** The pad playing now and whether it's the one in use, for rumble() (padControl.ts each frame). */
export function useRumbleOf(pad: PadSnapshot | null, inUse: boolean) {
  actuator = pad?.actuator ?? null;
  padInUse = inUse;
}

/** A light rumble on a hit, a long one on a boss's death: on a pad in use, with Options' RUMBLE on, where it can. */
export function rumble(kind: RumbleKind, now = typeof performance === 'undefined' ? Date.now() : performance.now()) {
  if (!actuator || !padInUse || !padSettings().rumble || !padSettings().enabled) return;
  const r = RUMBLES[kind];
  if (now - (lastRumble[kind] ?? -Infinity) < r.every) return;
  lastRumble[kind] = now;
  const effect = actuator as GamepadHapticActuator & { playEffect?: (type: string, params: object) => Promise<unknown> };
  void effect.playEffect?.('dual-rumble', { duration: r.duration, strongMagnitude: r.strong, weakMagnitude: r.weak })?.catch(() => {});
}
