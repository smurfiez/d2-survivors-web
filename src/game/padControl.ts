// The pad at play (HOR-511): read once a frame and sent where it belongs. In a run its left stick walks the hero
// through the same steering as the keys (Input.moveVector) and its buttons do what Options binds them to (gamepad.ts):
// the belt, the character screen, the automap, the game menu, a skill picked and rested, the portal. Over the game's
// HTML screens it moves padFocus.ts's cursor and presses what it's on; over D2's front end (the menus, the campfire,
// Options) it presses the keys those screens already take: the arrows, Enter and Esc. Every pad press that does what
// a key does presses that key (a KeyboardEvent the game's own listeners hear), so a screen behaves the same either way.
//
// window.__pad, in a dev build, is a pad the page drives itself (gamepad.ts FakePad), for the harness and for tests
// where there is no real one: tools/harness/pad.ts plays a run with nothing else.
import { padPressed } from './audio.ts';
import {
  actionsOn,
  BUTTON,
  BUTTON_COUNT,
  FakePad,
  padEcho,
  padDirection,
  padFamily,
  padSettings,
  readGamepad,
  Repeater,
  stickDirection,
  stickVector,
  useRumbleOf,
  type Direction,
  type PadAction,
  type PadSnapshot,
} from './gamepad.ts';
import type { Input } from './input.ts';
import { tagAction, type KeyAction } from './keys.ts';
import { PadCursor } from './padFocus.ts';
import { inputMode, setInputMode, showPrompts, type Prompt } from './padPrompts.ts';

/** What the game lends the pad: the steering it sets, and the run's actions no key does. */
export interface PadHost {
  input: Input;
  /** A run in play, nothing over it: the stick walks her and the buttons do Options' actions. */
  playing(): boolean;
  /** The interact button: into the act's open portal, walking (HOR-409); the act's smith once HOR-489 stands one there. */
  interact(): void;
  /** Picks the held skill left or right of the one picked (HOR-373), framed on the strip. */
  pickSkill(step: 1 | -1): void;
  /** Rests the picked skill, or takes it up again. */
  rest(): void;
}

/** Keys the pad presses, with the `key` each has (the level-up reads its digits by `key`). */
const KEY_NAMES: Record<string, string> = {
  Escape: 'Escape',
  Enter: 'Enter',
  Tab: 'Tab',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
  ShiftLeft: 'Shift',
};

const ARROWS: Record<Direction, string> = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };

/**
 * Presses and lets go of `action`'s key (keys.ts, HOR-5672), whatever Options' KEYBOARD binds it to, or with none: the
 * press carries the action itself, so the pad's button does it either way.
 */
export function pressAction(action: KeyAction) {
  const target = document.activeElement ?? document.body;
  const init = { code: '', key: '', bubbles: true, cancelable: true, composed: true };
  target.dispatchEvent(tagAction(new KeyboardEvent('keydown', init), action));
  target.dispatchEvent(tagAction(new KeyboardEvent('keyup', init), action));
}

/** Presses and lets go of a key, as the keyboard would: at the focused element, heard by the window's listeners. */
export function pressKey(code: string) {
  const key = KEY_NAMES[code] ?? (code.startsWith('Digit') ? code.slice(5) : code.startsWith('Key') ? code.slice(3).toLowerCase() : code);
  const target = document.activeElement ?? document.body;
  const init = { code, key, bubbles: true, cancelable: true, composed: true };
  target.dispatchEvent(new KeyboardEvent('keydown', init));
  target.dispatchEvent(new KeyboardEvent('keyup', init));
}

/** Holds a key down, or lets it go: Shift, while LB is held over the character screen (D2R's compare, HOR-1605). */
function holdKey(code: string, down: boolean) {
  const init = { code, key: KEY_NAMES[code] ?? code, shiftKey: down && code.startsWith('Shift'), bubbles: true, cancelable: true, composed: true };
  (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', init));
}

/** The key action (keys.ts) each pad action in a run presses, or Esc; the others are the host's. */
const ACTION_KEYS: Partial<Record<PadAction, KeyAction | 'Escape'>> = {
  potion1: 'belt1',
  potion2: 'belt2',
  potion3: 'belt3',
  potion4: 'belt4',
  character: 'character',
  mercenary: 'mercenary',
  automap: 'automap',
  skills: 'skills',
  menu: 'Escape',
  dps: 'dps',
  // Weapon swap (HOR-5670), as W does.
  swap: 'swap',
};

/** One of the game's HTML screens the cursor works: where focus starts, what X, Y and RB do, and its prompts. */
export interface Layer {
  selector: string;
  preferred: string[];
  /** A face or shoulder button's own job here, past A (press) and B or Start (Esc); `since` is ms since the screen came up. */
  buttons?: Partial<Record<number, (cursor: PadCursor, layer: HTMLElement, since: number) => void>>;
  /** LB held is Shift held, as D2R's compare: a carried item's box has the worn gear's beside it (HOR-1605). */
  compare?: boolean;
  prompts: (layer: HTMLElement, cursor: PadCursor) => Prompt[];
}

const COMPARE: Prompt = [BUTTON.lb, 'Compare'];

const BACK: Prompt = [BUTTON.east, 'Back'];

/** Whether the character screen shows its stash (Ctrl-click moves across) or Charsi's store (Shift-click sells). */
function stashOpen() {
  const stash = document.getElementById('stash-panel');
  return !!stash && !stash.classList.contains('hidden') && stash.offsetWidth > 0;
}

/**
 * Whether the cursor is on a stat's "+" (HOR-389), where X is its Ctrl-click, 5 points (HOR-4931), and Y its
 * Shift-click, every point (HOR-3052).
 */
const onStatPlus = (cursor: PadCursor) => !!cursor.focused?.classList.contains('stat-plus');

/** An item in the hand on the character screen (HOR-181). */
function holding() {
  return document.body.classList.contains('holding');
}

/** What the item in hand can do past being put down: sold to Charsi in her window, dropped to the ground in a run. */
function handAction(): 'sell' | 'drop' | null {
  if (!holding()) return null;
  if (document.getElementById('sell-held')?.classList.contains('can-sell')) return 'sell';
  if (document.getElementById('character')?.classList.contains('can-drop')) return 'drop';
  return null;
}

/**
 * How long after the character screen comes up the pad's Y does nothing (HOR-5037): Y opens the screen in a run and in
 * the camp, and sells on it, so a player tapping Y twice to open it sold the item under the cursor.
 */
export const PAD_SELL_GRACE_MS = 600;

/** Where the cursor is on the character screen, and what's in hand, for what Y does there. */
export interface NorthAt {
  /** Ms since the screen came up. */
  since: number;
  holding: boolean;
  hand: 'sell' | 'drop' | null;
  onStatPlus: boolean;
  /** On worn gear or the Charms window: a paper doll's slot or a charm, which no Shift-click sells. */
  onWorn: boolean;
  stashOpen: boolean;
}

/**
 * What the pad's Y does on the character screen: the item in hand sold or dropped; else D2's Shift-click sale (or its
 * Ctrl-click into the stash with it open) on the inventory's item; on a stat's "+", its Shift-click, every point. On worn
 * gear or a charm nothing (HOR-5037): a Shift-click there picks it up, as a click does, so the next Y sold the weapon
 * the player wore. Nothing either within PAD_SELL_GRACE_MS of the screen coming up.
 */
export function characterNorth(at: NorthAt): 'sell-held' | 'drop-held' | 'shift-click' | 'ctrl-click' | null {
  if (at.since < PAD_SELL_GRACE_MS) return null;
  if (at.holding) return at.hand === 'sell' ? 'sell-held' : at.hand === 'drop' ? 'drop-held' : null;
  if (at.onStatPlus) return 'shift-click';
  if (at.onWorn) return null;
  return at.stashOpen ? 'ctrl-click' : 'shift-click';
}

/** Whether the cursor is on worn gear (a paper doll's slot) or in the Charms window. */
const onWorn = (cursor: PadCursor) => !!(cursor.focused?.closest('[data-doll]') ?? cursor.focused?.closest('#charms'));

/**
 * Whether the character screen can open the Charms window: the hero has one, and the screen is neither the stash's nor a
 * trade's, where H opens none either (hud.ts). RT opens and closes it there (HOR-9166), as RT does the mercenary's panel.
 */
const charmsHere = (layer: HTMLElement) => layer.classList.contains('has-charms') && !layer.classList.contains('stashing') && !layer.classList.contains('trading');

const CHARMS: Prompt = [BUTTON.rt, 'Charms'];

/** Y on the character screen now, `since` ms after it came up. */
function northAt(cursor: PadCursor, since: number): NorthAt {
  return { since, holding: holding(), hand: handAction(), onStatPlus: onStatPlus(cursor), onWorn: onWorn(cursor), stashOpen: stashOpen() };
}

/** The screens, the topmost first: Transfer Save over Options, the character screen over a run's death, and so on. */
export const LAYERS: Layer[] = [
  { selector: '#save-transfer:not(.hidden)', preferred: ['button'], prompts: () => [[BUTTON.south, 'Select'], BACK] },
  // The mercenary's panel (HOR-1682), the character screen's with his slots and picks: the cursor starts on his slots,
  // and RT, which opened it, closes it as B does.
  {
    selector: '#character.merc:not(.hidden)',
    preferred: ['#merc-doll .slot', '#inventory .cell'],
    buttons: {
      [BUTTON.west]: (cursor) => cursor.secondary(),
      [BUTTON.rt]: () => pressAction('mercenary'),
    },
    compare: true,
    prompts: () => (holding() ? [[BUTTON.south, 'Put down'], [BUTTON.east, 'Put back']] : [[BUTTON.south, 'Select'], [BUTTON.west, 'Equip'], COMPARE, [BUTTON.east, 'Close']]),
  },
  {
    selector: '#character:not(.hidden)',
    preferred: ['#inventory .cell', '.store-grid *'],
    buttons: {
      // A right-click: put on, or taken off into the inventory. On a stat's "+", its Ctrl-click: 5 points (HOR-4931).
      [BUTTON.west]: (cursor) => (onStatPlus(cursor) ? cursor.click({ ctrlKey: true }) : cursor.secondary()),
      // D2's Ctrl-click into or out of the stash with it open, else its Shift-click sale. With an item in hand, its
      // sale to Charsi or its drop to the ground, as portrait's Sell and Drop buttons do (a Drop asks, then drops).
      [BUTTON.north]: (cursor, _layer, since) => {
        const act = characterNorth(northAt(cursor, since));
        if (act === 'sell-held') document.getElementById('sell-held')?.click();
        else if (act === 'drop-held') for (let i = 0; i < 2; i++) document.getElementById('drop-held')?.click();
        else if (act) cursor.click(act === 'ctrl-click' ? { ctrlKey: true } : { shiftKey: true });
      },
      // The Charms window, as H (HOR-9166): a pad had no button for it, so a Steam Deck's player never opened it.
      [BUTTON.rt]: (_cursor, layer) => {
        if (charmsHere(layer)) pressAction('charms');
      },
    },
    compare: true,
    prompts: (layer, cursor) => {
      if (layer.classList.contains('store-only')) return [[BUTTON.south, 'Buy'], BACK];
      const hand = handAction();
      const charms: Prompt[] = charmsHere(layer) ? [CHARMS] : [];
      if (holding()) return [[BUTTON.south, 'Put down'], ...(hand ? ([[BUTTON.north, hand === 'sell' ? 'Sell' : 'Drop']] as Prompt[]) : []), ...charms, [BUTTON.east, 'Put back']];
      return [
        [BUTTON.south, 'Pick up'],
        // On a stat's "+", its Ctrl-click and Shift-click: 5 points (HOR-4931) and every point (HOR-3052).
        [BUTTON.west, onStatPlus(cursor) ? '5 points' : 'Equip'],
        // Nothing on worn gear or a charm (HOR-5037).
        ...(onWorn(cursor) && !onStatPlus(cursor) ? [] : ([[BUTTON.north, onStatPlus(cursor) ? 'All points' : stashOpen() ? 'Stash' : 'Sell']] as Prompt[])),
        COMPARE,
        ...charms,
        [BUTTON.east, 'Close'],
      ];
    },
  },
  {
    selector: '#level-up:not(.hidden)',
    preferred: ['#choices *'],
    buttons: {
      [BUTTON.west]: () => pressAction('reroll'),
      [BUTTON.north]: () => pressAction('skip'),
      [BUTTON.rb]: () => pressAction('banish'),
    },
    prompts: () => [
      [BUTTON.south, 'Pick'],
      [BUTTON.west, 'Reroll'],
      [BUTTON.north, 'Skip'],
      [BUTTON.rb, 'Banish'],
    ],
  },
  // A person's menu in the camp (HOR-1127, Akara's): its lines.
  { selector: '#npc-menu:not(.hidden)', preferred: ['.npc-line'], prompts: () => [[BUTTON.south, 'Select'], BACK] },
  // The camp's waypoint (HOR-1131): its rows, then its act tabs.
  { selector: '#waypoint:not(.hidden)', preferred: ['.wp-row', '.wp-tab'], prompts: () => [[BUTTON.south, 'Select'], BACK] },
  // D2's Quest Log (HOR-1637): its quests, then its tabs.
  { selector: '#quest-log:not(.hidden)', preferred: ['.ql-quest', '.ql-tab'], prompts: () => [[BUTTON.south, 'Select'], BACK] },
  { selector: '#town:not(.hidden)', preferred: ['.ware', '#town-close'], buttons: { [BUTTON.west]: () => pressAction('inventory') }, prompts: () => [[BUTTON.south, 'Select'], BACK] },
  { selector: '#game-over:not(.hidden)', preferred: ['#restart'], buttons: { [BUTTON.west]: () => pressKey('KeyT') }, prompts: () => [[BUTTON.south, 'Select'], BACK] },
  { selector: '#paused:not(.hidden)', preferred: ['#pause-resume'], prompts: () => [[BUTTON.south, 'Select'], BACK] },
  // Tools of the Trade's pick (HOR-9269), laid out as the level-up: its cards, and X, Y and RB press its Reroll (R),
  // Face The Smith (F) and Raise (E) as the level-up's Reroll, Skip and Banish. B is Esc: it lets go of Raise, as there.
  {
    selector: '#craft-pick',
    preferred: ['.craft-card'],
    buttons: {
      [BUTTON.west]: () => pressKey('KeyR'),
      [BUTTON.north]: () => pressKey('KeyF'),
      [BUTTON.rb]: () => pressKey('KeyE'),
    },
    prompts: () => [
      [BUTTON.south, 'Pick'],
      [BUTTON.west, 'Reroll'],
      [BUTTON.north, 'Face The Smith'],
      [BUTTON.rb, 'Raise'],
    ],
  },
];

/**
 * Whether SWAP WEAPONS' button (`swap`) presses W over the screen `spec` (HOR-8180): unless the screen gives that button
 * a job of its own. Where W swaps is the game's (weaponSwap.ts swapper).
 */
export function padSwaps(spec: Pick<Layer, 'buttons'>, swap: number) {
  return !spec.buttons?.[swap];
}

let active: PadControl | null = null;

/** The page's pad, for Options' remapping (frontend/controllerScreen.ts); null before the game has made it. */
export function activePad() {
  return active;
}

/** What the pad is driving this frame. */
export type PadContext = { kind: 'layer'; layer: HTMLElement; spec: Layer } | { kind: 'frontend' } | { kind: 'run' } | { kind: 'none' };

/** D2's front end up and taking keys: a screen of its own, not the backdrop under Charsi's window. */
function frontendUp() {
  const body = document.body.classList;
  return body.contains('frontend-open') && !body.contains('frontend-backdrop');
}

export class PadControl {
  readonly fake = new FakePad();
  readonly cursor = new PadCursor();
  private host: PadHost;
  private previous: boolean[] = Array<boolean>(BUTTON_COUNT).fill(false);
  private repeater = new Repeater();
  private context: PadContext = { kind: 'none' };
  /** Options' remapping: the next button pressed goes here instead (frontend/controllerScreen.ts). */
  private capture: ((button: number) => void) | null = null;
  private frame = 0;
  /** No frame on the pad yet since the keys had it (or ever). */
  private fresh = true;
  /** When the pad last had a button down or its stick pushed (performance.now()), for padEcho. */
  private lastActive = -Infinity;
  /** LB held over a screen that compares, and so Shift held (HOR-1605). */
  private comparing = false;
  /** When the screen the pad drives came up (performance.now()), for PAD_SELL_GRACE_MS. */
  private since = -Infinity;

  constructor(host: PadHost) {
    this.host = host;
    active = this;
    // The keyboard, the mouse or a finger takes over from the pad, and the prompts go back to keys. Only the player's
    // own: the pad's pressed keys and virtual mouse are the page's (isTrusted false).
    // Nor the pad's echo: a remapper's arrow keys or mouse for the same press (HOR-1205).
    const toKeys = (e: Event) => {
      if (e.isTrusted && inputMode() === 'pad' && !padEcho(this.peek(), this.lastActive, performance.now(), padSettings().deadZone)) this.toKeys();
    };
    addEventListener('keydown', toKeys, true);
    addEventListener('pointerdown', toKeys, true);
    addEventListener('wheel', toKeys, true);
    let last: { x: number; y: number } | null = null;
    addEventListener(
      'pointermove',
      (e) => {
        if (!e.isTrusted) return;
        // A mouse that really moves, not one the page's redraw nudged.
        if (last && Math.hypot(e.clientX - last.x, e.clientY - last.y) > 6) toKeys(e);
        last = { x: e.clientX, y: e.clientY };
      },
      true,
    );
  }

  /** Reads the pad every animation frame from now on. */
  start() {
    const loop = () => {
      try {
        this.poll(performance.now());
      } finally {
        this.frame = requestAnimationFrame(loop);
      }
    };
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(loop);
  }

  /**
   * Reads the pad no more (HOR-7535): a replay's page in Node, which has none and whose turns come from the log. Its
   * frame with no pad only wrote what the input holds anyway (no stick, no SHOW ITEMS), and was two of every three steps
   * of the page's clock.
   */
  stop() {
    cancelAnimationFrame(this.frame);
  }

  /** The next button pressed, for Options' remapping; null stops listening. */
  captureNext(callback: ((button: number) => void) | null) {
    this.capture = callback;
  }

  /** What the pad drives now, for the harness and tests. */
  get driving(): PadContext['kind'] {
    return this.context.kind;
  }

  /** The fake pad when it's connected (the harness's), else the browser's first; none with Options' CONTROLLER OFF (HOR-7156). */
  private read(): PadSnapshot | null {
    if (!padSettings().enabled) return null;
    return this.fake.read() ?? readGamepad();
  }

  /** The pad as it is now, without taking a frame of the fake pad's taps as read() does. */
  private peek(): PadSnapshot | null {
    if (!padSettings().enabled) return null;
    const fake = this.fake;
    return fake.connected ? { id: fake.id, buttons: [...fake.buttons], x: fake.x, y: fake.y } : readGamepad();
  }

  poll(now: number) {
    const pad = this.read();
    const deadZone = padSettings().deadZone;
    if (!pad) {
      this.compare(false);
      this.previous.fill(false);
      this.host.input.pad = { x: 0, y: 0 };
      this.host.input.padItems = false;
      useRumbleOf(null, false);
      this.fresh = true;
      // CONTROLLER turned OFF with the pad in use (HOR-7156): the keys, the mouse and their prompts take over at once.
      if (inputMode() === 'pad' && !padSettings().enabled) this.toKeys();
      return;
    }
    const pressed = pad.buttons.map((down, i) => down && !this.previous[i]);
    this.previous = [...pad.buttons];
    const moved = Math.hypot(pad.x, pad.y) > Math.max(deadZone, 0.3);
    if (moved || pad.buttons.some(Boolean)) this.lastActive = now;
    if (pressed.some(Boolean) || moved) setInputMode('pad', padFamily(pad.id));
    // A press starts a stopped sound again, as a key or a tap does: a controller player may give it nothing else (HOR-3565).
    if (pressed.some(Boolean)) padPressed();
    useRumbleOf(pad, inputMode() === 'pad');
    if (inputMode() !== 'pad') {
      this.compare(false);
      this.host.input.padItems = false;
      return void (this.fresh = true);
    }

    const capture = this.capture;
    const first = pressed.indexOf(true);
    if (capture && first >= 0) {
      this.capture = null;
      capture(first);
      return;
    }

    const context = this.contextNow();
    const direction = padDirection(pad.buttons, pad.x, pad.y);
    if (context.kind !== this.context.kind || (context.kind === 'layer' && this.context.kind === 'layer' && context.layer !== this.context.layer)) {
      // A screen just up doesn't take the step or press that was already held when it came: the stick walking her as
      // the level-up opened, or the D-pad's potion.
      // A pad just taken up keeps its first press, though: it's what the player picked it up to do.
      if (context.kind !== 'layer') this.cursor.release();
      this.repeater.reset();
      if (!this.fresh) {
        this.repeater.latch(direction);
        pressed.fill(false);
      }
      this.context = context;
      // A pad just taken up over a screen already open: it has been up long enough.
      this.since = this.fresh ? -Infinity : now;
    }
    this.fresh = false;
    this.compare(context.kind === 'layer' && !!context.spec.compare && !!pad.buttons[BUTTON.lb]);
    this.host.input.pad = context.kind === 'run' ? stickVector(pad.x, pad.y, deadZone) : { x: 0, y: 0 };
    // SHOW ITEMS is held, not pressed: the names show while it's down, as D2's Alt (HOR-726).
    this.host.input.padItems = context.kind === 'run' && !!pad.buttons[padSettings().bindings.items];

    if (context.kind === 'run') return this.run(pressed);
    if (context.kind === 'none') return showPrompts(null);
    const step = this.repeater.step(direction, now);
    if (context.kind === 'frontend') {
      if (step) pressKey(ARROWS[step]);
      if (pressed[BUTTON.south]) pressKey('Enter');
      if (pressed[BUTTON.east] || pressed[BUTTON.start]) pressKey('Escape');
      // The campfire's lit hero's inventory, as I opens it, and Charsi's wares after a run, as T opens them.
      if (pressed[BUTTON.west]) {
        pressKey('KeyI');
        pressKey('KeyT');
      }
      return showPrompts([[BUTTON.south, 'Select'], BACK]);
    }
    const { layer, spec } = context;
    this.cursor.use(layer, spec.preferred);
    if (step) this.cursor.move(step);
    if (pressed[BUTTON.south]) this.cursor.click();
    else if (pressed[BUTTON.east] || pressed[BUTTON.start]) pressKey('Escape');
    for (const [button, act] of Object.entries(spec.buttons ?? {})) if (pressed[Number(button)]) act?.(this.cursor, layer, now - this.since);
    // Weapon swap over a screen (HOR-5670), as W: SWAP WEAPONS' button presses it on every screen that gives that button
    // no job of its own, and the game decides where it swaps as for W (Game.ts swapWeaponSet). It pressed it on her
    // character screen alone, never over her mercenary's panel or a trade window, where W swaps (HOR-8180).
    const swap = padSettings().bindings.swap;
    if (pressed[swap] && padSwaps(spec, swap)) pressAction('swap');
    showPrompts(spec.prompts(layer, this.cursor), layer.id);
  }

  /** In play: each button's actions as bound. */
  private run(pressed: boolean[]) {
    showPrompts(null);
    const bindings = padSettings().bindings;
    pressed.forEach((down, button) => {
      if (!down) return;
      for (const action of actionsOn(button, bindings)) {
        const key = ACTION_KEYS[action];
        if (key === 'Escape') pressKey(key);
        else if (key) pressAction(key);
        else if (action === 'interact') this.host.interact();
        else if (action === 'pickPrev') this.host.pickSkill(-1);
        else if (action === 'pickNext') this.host.pickSkill(1);
        else if (action === 'rest') this.host.rest();
      }
    });
  }

  private contextNow(): PadContext {
    for (const spec of LAYERS) {
      const layer = document.querySelector<HTMLElement>(spec.selector);
      if (layer) return { kind: 'layer', layer, spec };
    }
    if (frontendUp()) return { kind: 'frontend' };
    if (this.host.playing()) return { kind: 'run' };
    return { kind: 'none' };
  }

  /** Shift down while LB is held where it compares, and up as it's let go or the screen goes. */
  private compare(on: boolean) {
    if (on === this.comparing) return;
    this.comparing = on;
    holdKey('ShiftLeft', on);
  }

  private toKeys() {
    this.compare(false);
    setInputMode('keys');
    this.cursor.release();
    this.host.input.pad = { x: 0, y: 0 };
    this.host.input.padItems = false;
    this.context = { kind: 'none' };
    this.fresh = true;
    showPrompts(null);
  }
}

/** Buttons by name for window.__pad: 'a' (the bottom face button), 'b', 'x', 'y', 'lb', 'start', 'up'... */
const PAD_NAMES: Record<string, number> = {
  a: BUTTON.south,
  b: BUTTON.east,
  x: BUTTON.west,
  y: BUTTON.north,
  lb: BUTTON.lb,
  rb: BUTTON.rb,
  lt: BUTTON.lt,
  rt: BUTTON.rt,
  select: BUTTON.select,
  view: BUTTON.select,
  start: BUTTON.start,
  menu: BUTTON.start,
  l3: BUTTON.l3,
  r3: BUTTON.r3,
  up: BUTTON.up,
  down: BUTTON.down,
  left: BUTTON.left,
  right: BUTTON.right,
};

/**
 * window.__pad (dev builds): the fake pad. connect() plugs it in (a PlayStation's or Switch's with that id), tap('a')
 * presses and lets go over the next frames, hold and release keep a button down, stick(x, y) tilts the left stick,
 * state() says what it drives and what's focused.
 */
export function installFakePad(control: PadControl) {
  const fake = control.fake;
  const button = (name: string | number) => (typeof name === 'number' ? name : (PAD_NAMES[name.toLowerCase()] ?? -1));
  Object.assign(window, {
    __pad: {
      connect: (id?: string) => {
        if (id) fake.id = id;
        fake.connected = true;
      },
      disconnect: () => void (fake.connected = false),
      tap: (name: string | number, reads?: number) => fake.tap(button(name), reads),
      hold: (name: string | number) => void (fake.buttons[button(name)] = true),
      release: (name: string | number) => void (fake.buttons[button(name)] = false),
      stick: (x: number, y: number) => {
        fake.x = x;
        fake.y = y;
      },
      state: () => {
        const focused = control.cursor.focused;
        const box = focused?.getBoundingClientRect();
        return {
          mode: inputMode(),
          driving: control.driving,
          stick: stickDirection(fake.x, fake.y),
          focused: focused && box && { id: focused.id, className: focused.className, text: focused.textContent?.slice(0, 80) ?? '', x: box.left + box.width / 2, y: box.top + box.height / 2 },
        };
      },
    },
  });
}
