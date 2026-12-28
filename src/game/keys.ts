// The keyboard's bindings (HOR-5672): which keys do what in a run and in the camp, and on the level-up's cards, each
// action with two keys at most, as D2's Configure Controls has a key and a second key for each. Options' KEYBOARD
// (frontend/keyboardScreen.ts) shows and rebinds them. Every place that reads a key or names one in its text asks here,
// so a key rebound works and is named everywhere.
//
// Defaults are D2's: the hero moves with the mouse (click, or hold and steer) and the arrow keys, which leaves W, A, S
// and D free; W is D2's weapon swap. Moving with WASD is a rebinding, or the MOVE WITH WASD line, away.
//
// Esc is fixed: it's the way back out of every screen. The menus (D2's front end) keep their own arrows, Enter and Esc.
//
// Bindings are this browser's, kept in localStorage with the other options, never in the save.

/** What a key can do. `run` actions work in a run and the camp; `cards` ones on the level-up's cards. */
export type KeyAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'swap'
  | 'character'
  | 'inventory'
  | 'charms'
  | 'mercenary'
  | 'skills'
  | 'quests'
  | 'automap'
  | 'menu'
  | 'clear'
  | 'belt1'
  | 'belt2'
  | 'belt3'
  | 'belt4'
  | 'showItems'
  | 'mute'
  | 'dps'
  | 'pick1'
  | 'pick2'
  | 'pick3'
  | 'reroll'
  | 'skip'
  | 'banish';

/** Options' KEYBOARD lines, in this order. */
export const KEY_ACTIONS: KeyAction[] = [
  'up',
  'down',
  'left',
  'right',
  'swap',
  'character',
  'inventory',
  'charms',
  'mercenary',
  'skills',
  'quests',
  'automap',
  'menu',
  'clear',
  'belt1',
  'belt2',
  'belt3',
  'belt4',
  'showItems',
  'mute',
  'dps',
  'pick1',
  'pick2',
  'pick3',
  'reroll',
  'skip',
  'banish',
];

/** Each action's line on Options' KEYBOARD. */
export const KEY_ACTION_LABELS: Record<KeyAction, string> = {
  up: 'MOVE UP',
  down: 'MOVE DOWN',
  left: 'MOVE LEFT',
  right: 'MOVE RIGHT',
  swap: 'SWAP WEAPONS',
  character: 'CHARACTER SCREEN',
  inventory: 'INVENTORY',
  charms: 'CHARMS',
  mercenary: 'MERCENARY',
  skills: 'SKILL TREE',
  quests: 'QUEST LOG',
  automap: 'AUTOMAP',
  menu: 'GAME MENU',
  clear: 'CLEAR SCREEN',
  belt1: 'BELT 1',
  belt2: 'BELT 2',
  belt3: 'BELT 3',
  belt4: 'BELT 4',
  showItems: 'SHOW ITEMS',
  mute: 'MUTE',
  dps: 'SHOW DAMAGE',
  pick1: 'CARD 1',
  pick2: 'CARD 2',
  pick3: 'CARD 3',
  reroll: 'REROLL',
  skip: 'SKIP',
  banish: 'BANISH',
};

/**
 * Where an action's key is read: a run and the camp, or the level-up's cards over them. A key does one thing in each:
 * the cards take 1-3 while they're up, and the belt has them the rest of the time.
 */
export const KEY_GROUP: Record<KeyAction, 'run' | 'cards'> = Object.fromEntries(KEY_ACTIONS.map((action) => [action, action.startsWith('pick') || action === 'reroll' || action === 'skip' || action === 'banish' ? 'cards' : 'run'])) as Record<
  KeyAction,
  'run' | 'cards'
>;

/** An action's two keys, by KeyboardEvent.code, or null for none. */
export type KeyPair = [string | null, string | null];
export type KeyBindings = Record<KeyAction, KeyPair>;

/**
 * D2's keys where D2 has the action (C, I, T, Q, Tab, Alt, Space's clear screen, 1-4 for the belt, P and Esc for the
 * menu), the game's own for the rest (H, O, L, M; R, X and B on the cards). Movement is the arrows alone: W is D2's
 * weapon swap (HOR-5670), and A, S and D stay free.
 */
export const DEFAULT_KEYS: Readonly<KeyBindings> = {
  up: ['ArrowUp', null],
  down: ['ArrowDown', null],
  left: ['ArrowLeft', null],
  right: ['ArrowRight', null],
  // D2's weapon swap (HOR-5670).
  swap: ['KeyW', null],
  character: ['KeyC', null],
  inventory: ['KeyI', null],
  charms: ['KeyH', null],
  mercenary: ['KeyO', null],
  skills: ['KeyT', null],
  quests: ['KeyQ', null],
  automap: ['Tab', null],
  menu: ['KeyP', null],
  clear: ['Space', null],
  belt1: ['Digit1', null],
  belt2: ['Digit2', null],
  belt3: ['Digit3', null],
  belt4: ['Digit4', null],
  showItems: ['AltLeft', 'AltRight'],
  mute: ['KeyM', null],
  dps: ['KeyL', null],
  pick1: ['Digit1', 'Numpad1'],
  pick2: ['Digit2', 'Numpad2'],
  pick3: ['Digit3', 'Numpad3'],
  reroll: ['KeyR', null],
  skip: ['KeyX', null],
  banish: ['KeyB', null],
};

/** MOVE WITH WASD (HOR-5672): W, A, S and D as each move's second key, the arrows kept as its first. */
export const WASD: Partial<Record<KeyAction, string>> = { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD' };

/**
 * SWAP WEAPONS' key under MOVE WITH WASD, where W moves: E, beside W and free in a run and the camp (HOR-5670). The
 * builder's pick for the owner to confirm.
 */
export const WASD_SWAP = 'KeyE';

/** Keys never bound: Esc is every screen's way back, and the system's own keys never reach the page reliably. */
export const FIXED_KEYS = new Set(['Escape', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight', 'ContextMenu', 'Fn', 'FnLock']);

const STORE = 'd2s:keys';

let bindings: KeyBindings | null = null;

const copy = (from: Readonly<KeyBindings>): KeyBindings => Object.fromEntries(KEY_ACTIONS.map((action) => [action, [...from[action]]])) as KeyBindings;

const isCode = (code: unknown): code is string => typeof code === 'string' && code.length > 0 && code.length < 40 && !FIXED_KEYS.has(code);

/**
 * The kept bindings over the defaults. An action the kept ones don't have (one added since they were kept) takes its
 * default keys, but not one a kept action already has in its group: a player's own binding wins over a new default.
 */
export function readBindings(kept: unknown): KeyBindings {
  const fresh = copy(DEFAULT_KEYS);
  const stored = kept && typeof kept === 'object' ? (kept as Partial<Record<string, unknown>>) : {};
  const own = new Set<KeyAction>();
  for (const action of KEY_ACTIONS) {
    const pair = stored[action];
    if (!Array.isArray(pair)) continue;
    own.add(action);
    fresh[action] = [isCode(pair[0]) ? pair[0] : null, isCode(pair[1]) ? pair[1] : null];
  }
  for (const action of KEY_ACTIONS) {
    if (own.has(action)) continue;
    fresh[action] = fresh[action].map((code) => (code && KEY_ACTIONS.some((other) => own.has(other) && KEY_GROUP[other] === KEY_GROUP[action] && fresh[other].includes(code)) ? null : code)) as KeyPair;
  }
  return fresh;
}

/** The keys now: the kept ones over the defaults. */
export function keyBindings(): KeyBindings {
  if (bindings) return bindings;
  let kept: unknown = null;
  try {
    kept = JSON.parse(localStorage.getItem(STORE) ?? 'null');
  } catch {
    // No storage, or something else's: the defaults.
  }
  return (bindings = readBindings(kept));
}

function keep() {
  try {
    localStorage.setItem(STORE, JSON.stringify(bindings));
  } catch {
    // No storage: for this page only.
  }
}

/**
 * Puts `code` on `action`'s first or second key. An action of the same group that had it loses it (D2's Configure
 * Controls takes it away, and that line shows in red while it has no key); returns that action, or null. The other key
 * of the same action keeps it, so it's never on both.
 */
export function bindKey(action: KeyAction, slot: 0 | 1, code: string): KeyAction | null {
  if (!isCode(code)) return null;
  const b = keyBindings();
  let lost: KeyAction | null = null;
  for (const other of KEY_ACTIONS) {
    if (KEY_GROUP[other] !== KEY_GROUP[action]) continue;
    const pair = b[other];
    for (const i of [0, 1] as const) {
      if (pair[i] !== code || (other === action && i === slot)) continue;
      pair[i] = null;
      if (other !== action) lost = other;
    }
  }
  b[action][slot] = code;
  keep();
  return lost;
}

/** Takes `action`'s first or second key off. */
export function clearKey(action: KeyAction, slot: 0 | 1) {
  keyBindings()[action][slot] = null;
  keep();
}

/** Every key as it came. */
export function resetKeys() {
  bindings = copy(DEFAULT_KEYS);
  keep();
}

/**
 * MOVE WITH WASD: W, A, S and D as the moves' second keys, the arrows staying the first, and SWAP WEAPONS on E where it
 * was on W (HOR-5670). Whatever had one of the four loses it, as a key bound by hand does.
 */
export function moveWithWasd() {
  const swapOnW = keyBindings().swap.includes('KeyW');
  for (const [action, code] of Object.entries(WASD) as [KeyAction, string][]) bindKey(action, 1, code);
  if (swapOnW) bindKey('swap', 0, WASD_SWAP);
}

/** Whether the moves are on W, A, S and D. */
export function movesWithWasd(b: KeyBindings = keyBindings()) {
  return (Object.entries(WASD) as [KeyAction, string][]).every(([action, code]) => b[action].includes(code));
}

/** Whether `action` has no key: its line shows in red. */
export function unbound(action: KeyAction, b: KeyBindings = keyBindings()) {
  return !b[action][0] && !b[action][1];
}

/** The action a synthetic key press carries (padControl.ts pressAction): it does that whatever the keys are bound to. */
const ACTION = Symbol('keyAction');
type Tagged = { [ACTION]?: KeyAction };

/** Marks a synthetic key press as `action`'s, for the pad's buttons that do what a key does. */
export function tagAction<E extends object>(e: E, action: KeyAction): E {
  (e as Tagged)[ACTION] = action;
  return e;
}

/** Whether key event `e` is `action`'s: one of its keys, or a pad press tagged with it. */
export function isKey(e: Pick<KeyboardEvent, 'code'>, action: KeyAction, b: KeyBindings = keyBindings()): boolean {
  const tagged = (e as Tagged)[ACTION];
  if (tagged) return tagged === action;
  return !!e.code && b[action].includes(e.code);
}

/** Whether one of `action`'s keys is among `held` (KeyboardEvent codes). */
export function heldKey(held: ReadonlySet<string>, action: KeyAction, b: KeyBindings = keyBindings()) {
  return b[action].some((code) => !!code && held.has(code));
}

/** The belt column (0-3) key event `e` drinks from, or -1. */
export function beltOf(e: Pick<KeyboardEvent, 'code'>) {
  return (['belt1', 'belt2', 'belt3', 'belt4'] as const).findIndex((action) => isKey(e, action));
}

const PICKS = ['pick1', 'pick2', 'pick3'] as const;

/** The level-up card (0-2) key event `e` picks, or -1. */
export function pickOf(e: Pick<KeyboardEvent, 'code'>) {
  return PICKS.findIndex((action) => isKey(e, action));
}

/** A level-up card's key, on the card's corner: CARD 1-3's on Options' KEYBOARD, or nothing while it has none. */
export const cardKey = (i: number) => (PICKS[i] && keyOf(PICKS[i])) || '';

const NAMED: Record<string, string> = {
  Space: 'Space',
  Tab: 'Tab',
  Enter: 'Enter',
  NumpadEnter: 'Enter',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'Page Up',
  PageDown: 'Page Down',
  ArrowUp: 'Up Arrow',
  ArrowDown: 'Down Arrow',
  ArrowLeft: 'Left Arrow',
  ArrowRight: 'Right Arrow',
  ShiftLeft: 'Shift',
  ShiftRight: 'Shift',
  ControlLeft: 'Ctrl',
  ControlRight: 'Ctrl',
  AltLeft: 'Alt',
  AltRight: 'Alt',
  CapsLock: 'Caps Lock',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  NumpadAdd: 'Numpad +',
  NumpadSubtract: 'Numpad -',
  NumpadMultiply: 'Numpad ×',
  NumpadDivide: 'Numpad /',
  NumpadDecimal: 'Numpad .',
};

/**
 * What the player's keyboard prints on each letter, digit and mark key, where the browser says (Chrome, Edge and the
 * desktop app: navigator.keyboard): bindings are by the key's place (KeyboardEvent.code), so on a French keyboard
 * MOVE WITH WASD's KeyW is the key marked Z, and the game names it Z.
 */
const printed = new Map<string, string>();

/** Reads the keyboard's layout, once at start; names stay the US layout's where the browser has no way to tell. */
export async function learnLayout() {
  try {
    const keyboard = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard;
    const map = await keyboard?.getLayoutMap?.();
    map?.forEach((key, code) => {
      if (/^(Key[A-Z]|Digit\d|Backquote|Minus|Equal|Bracket\w+|Backslash|Semicolon|Quote|Comma|Period|Slash)$/.test(code) && key.trim()) printed.set(code, key.toUpperCase());
    });
  } catch {
    // Not allowed here (an iframe, an older browser): the US layout's names.
  }
}

/** A key's name as the game prints it: "W", "1", "Tab", "Up Arrow", "Numpad 1". */
export function keyName(code: string) {
  const shown = printed.get(code);
  if (shown) return shown;
  if (NAMED[code]) return NAMED[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return `Numpad ${code.slice(6)}`;
  return code;
}

/** The name of `action`'s first key (its second where the first is off), or null with neither: "C", "Tab". */
export function keyOf(action: KeyAction, b: KeyBindings = keyBindings()) {
  const code = b[action][0] ?? b[action][1];
  return code ? keyName(code) : null;
}

/**
 * `label` with `action`'s key after it in brackets, as D2's hover boxes name a button's key: "Charms (H)". Just the
 * label on a touch screen, or with the action unbound. `translate` (lang's tr) puts the label and the key's name in the
 * game's language first, as "Charms (K)" isn't a line its table could have.
 */
export function withKey(label: string, action: KeyAction, touch = false, translate: (text: string) => string = (text) => text) {
  const key = keyOf(action);
  return touch || !key ? translate(label) : `${translate(label)} (${translate(key)})`;
}

/** " (C)" for a sentence that names `action`'s key after a word, or nothing while it has none. */
export function keyNote(action: KeyAction) {
  const key = keyOf(action);
  return key ? ` (${key})` : '';
}

/** Back to the kept keys, for tests. */
export function forgetKeys() {
  bindings = null;
}

const NOTE_STORE = 'd2s:wasdNote';
/** Whether the WASD line has shown in this browser: read once from storage, then kept here too (no storage, no repeat). */
let noted: boolean | null = null;

/**
 * The line a player who moved with W, A, S and D before HOR-5672 reads, once, the first time one of them moves nothing
 * in a run, or W swaps her weapons (HOR-5670). The owner's call (HOR-5672's "Open for the owner"): a one-time line, or
 * nothing; built so it's one call to take out (Game.ts wasdNote).
 */
export const WASD_NOTE = 'Your hero moves with the arrow keys now. For W, A, S and D, choose MOVE WITH WASD in Options, KEYBOARD';
/** The same, the first time W swaps her weapons (HOR-5670). */
export const WASD_SWAP_NOTE = 'W swaps weapons now. To move with W, A, S and D, choose MOVE WITH WASD in Options, KEYBOARD';

/**
 * Whether key event `e` is one of W, A, S and D doing nothing in a run, or SWAP WEAPONS' W, the first time in this
 * browser: Game.ts shows WASD_NOTE, or WASD_SWAP_NOTE for W.
 */
export function wasdNoteDue(e: Pick<KeyboardEvent, 'code'>, b: KeyBindings = keyBindings()) {
  if (!Object.values(WASD).includes(e.code)) return false;
  if (KEY_ACTIONS.some((action) => KEY_GROUP[action] === 'run' && action !== 'swap' && b[action].includes(e.code))) return false;
  if (noted === null) {
    try {
      noted = localStorage.getItem(NOTE_STORE) === '1';
    } catch {
      noted = false;
    }
  }
  if (noted) return false;
  noted = true;
  try {
    localStorage.setItem(NOTE_STORE, '1');
  } catch {
    // No storage: once for this page.
  }
  return true;
}

/** The note unseen again, for tests. */
export function forgetWasdNote() {
  noted = null;
}
