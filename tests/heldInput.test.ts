// HOR-521, HOR-829: movement held in one direction. A finger steering the touch stick, or a key walking her, must let go
// whatever takes the input as it's lifted: a level-up card or panel opening under the finger, the browser's own menu
// after a right-click that nothing claimed, or anything that takes the input from the run (Input.release).
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Input } from '../src/game/input.ts';
import { installNoContextMenu } from '../src/noContextMenu.ts';

/** The page's window and the game's canvas, as much of them as Input listens to. */
let page: EventTarget;
let view: EventTarget & { getBoundingClientRect: () => DOMRect; setPointerCapture: (id: number) => void };
let card: EventTarget;

beforeEach(() => {
  page = new EventTarget();
  // The stick's ring and knob, drawn once it steers.
  const node = () => ({ id: '', style: {}, classList: { add() {}, remove() {} }, append() {}, firstElementChild: { style: {} } });
  vi.stubGlobal('document', { createElement: node, body: { append() {} } });
  view = Object.assign(new EventTarget(), {
    getBoundingClientRect: () => ({ left: 0, top: 0 }) as DOMRect,
    setPointerCapture: () => {},
  });
  card = new EventTarget();
});

/** A pointer event dispatched at `target` that bubbles to the page, as the browser sends it. */
function pointer(target: EventTarget, type: string, fields: { id?: number; x?: number; y?: number; touch?: boolean; button?: number }) {
  const e = Object.assign(new Event(type, { cancelable: true }), {
    pointerId: fields.id ?? 1,
    pointerType: fields.touch === false ? 'mouse' : 'touch',
    clientX: fields.x ?? 0,
    clientY: fields.y ?? 0,
    button: fields.button ?? 0,
  });
  dispatch(target, e);
}

/** Capturing listeners on the page first, then the target's own, then the page's bubbling ones, as the DOM's phases go. */
function dispatch(target: EventTarget, e: Event) {
  Object.defineProperty(e, 'target', { value: target });
  captures.forEach(([type, listener]) => type === e.type && listener(e));
  if (target !== page) target.dispatchEvent(e);
  bubbles.forEach(([type, listener]) => type === e.type && listener(e));
}

let captures: [string, (e: Event) => void][];
let bubbles: [string, (e: Event) => void][];
beforeEach(() => {
  captures = [];
  bubbles = [];
  vi.stubGlobal('addEventListener', (type: string, listener: (e: Event) => void, capture?: boolean) =>
    (capture ? captures : bubbles).push([type, listener]),
  );
});

function key(type: 'keydown' | 'keyup', code: string) {
  dispatch(page, Object.assign(new Event(type), { code }));
}

function touches(type: 'touchend' | 'touchcancel', left: number) {
  dispatch(page, Object.assign(new Event(type), { touches: { length: left } }));
}

/** A finger down on the game view and steered left, past the stick's dead zone. */
function steerLeft(input: Input, id = 1) {
  pointer(view, 'pointerdown', { id, x: 200, y: 300 });
  pointer(view, 'pointermove', { id, x: 120, y: 300 });
  expect(input.moveVector()).toEqual({ x: -1, y: 0 });
}

function attached() {
  const input = new Input();
  input.attachPointer(view as unknown as HTMLElement);
  return input;
}

const still = { x: 0, y: 0 };

describe('the touch stick lets go', () => {
  test('when the finger lifts on the view, as before', () => {
    const input = attached();
    steerLeft(input);
    pointer(view, 'pointerup', { x: 120, y: 300 });
    expect(input.moveVector()).toEqual(still);
  });

  test('when the finger lifts on a level-up card that opened under it (HOR-521)', () => {
    const input = attached();
    steerLeft(input);
    pointer(card, 'pointerup', { x: 120, y: 300 });
    expect(input.moveVector()).toEqual(still);
  });

  test('when the view loses the finger capture without a pointerup', () => {
    const input = attached();
    steerLeft(input);
    pointer(view, 'lostpointercapture', {});
    expect(input.moveVector()).toEqual(still);
  });

  test('when no finger is left on the screen, though no pointerup came at all', () => {
    vi.useFakeTimers();
    try {
      const input = attached();
      steerLeft(input);
      touches('touchend', 0);
      vi.runAllTimers();
      expect(input.moveVector()).toEqual(still);
    } finally {
      vi.useRealTimers();
    }
  });

  test('not while another finger is still down, and a tap lifted after its touchend still counts', () => {
    vi.useFakeTimers();
    try {
      const input = attached();
      steerLeft(input);
      touches('touchend', 1);
      vi.runAllTimers();
      expect(input.moveVector()).toEqual({ x: -1, y: 0 });
      pointer(view, 'pointerup', { x: 120, y: 300 });
      pointer(view, 'pointerdown', { id: 2, x: 50, y: 60 });
      touches('touchend', 0);
      pointer(view, 'pointerup', { id: 2, x: 50, y: 60 });
      vi.runAllTimers();
      expect(input.pointer).toMatchObject({ x: 50, y: 60, pressed: true });
    } finally {
      vi.useRealTimers();
    }
  });

  test("not when another finger's lift lands elsewhere", () => {
    const input = attached();
    steerLeft(input, 1);
    pointer(card, 'pointerup', { id: 2 });
    expect(input.moveVector()).toEqual({ x: -1, y: 0 });
  });

  test('when the input is taken from the run, and a new finger then steers at once', () => {
    const input = attached();
    steerLeft(input, 1);
    input.release();
    expect(input.moveVector()).toEqual(still);
    // The old finger, still down, steers nothing; a new one is the stick again, not shut out by a stale one.
    pointer(view, 'pointermove', { id: 1, x: 60, y: 300 });
    expect(input.moveVector()).toEqual(still);
    pointer(view, 'pointerdown', { id: 3, x: 200, y: 300 });
    pointer(view, 'pointermove', { id: 3, x: 200, y: 380 });
    expect(input.moveVector()).toEqual({ x: 0, y: 1 });
  });
});

describe('a key tapped between two of the run\'s ticks (HOR-7085)', () => {
  test('steers her for the next tick, once, though it was let go before the tick came', () => {
    const input = attached();
    key('keydown', 'ArrowLeft');
    key('keyup', 'ArrowLeft');
    expect(input.moveVector()).toEqual({ x: -1, y: 0 });
    expect(input.moveVector()).toEqual(still);
  });

  test('but not past the input being taken from the run', () => {
    const input = attached();
    key('keydown', 'ArrowLeft');
    key('keyup', 'ArrowLeft');
    input.release();
    expect(input.moveVector()).toEqual(still);
  });
});

describe('the keys let go', () => {
  test('when the input is taken from the run (a card, panel or menu opening)', () => {
    const input = attached();
    key('keydown', 'ArrowLeft');
    key('keydown', 'ArrowDown');
    expect(input.moveVector().x).toBeLessThan(0);
    input.release();
    expect(input.moveVector()).toEqual(still);
    // Still held, the key's next repeat walks her again.
    key('keydown', 'ArrowLeft');
    expect(input.moveVector()).toEqual({ x: -1, y: 0 });
  });

  test("when a right-click opens the browser's own menu, which takes their lift (HOR-829)", () => {
    const input = attached();
    key('keydown', 'ArrowLeft');
    key('keydown', 'ArrowDown');
    dispatch(page, new Event('contextmenu', { cancelable: true }));
    expect(input.moveVector()).toEqual(still);
  });

  test('not when the page claimed the right-click for itself (a belt slot, an item, a skill)', () => {
    const input = attached();
    key('keydown', 'ArrowLeft');
    const menu = new Event('contextmenu', { cancelable: true });
    menu.preventDefault();
    dispatch(page, menu);
    expect(input.moveVector()).toEqual({ x: -1, y: 0 });
  });

  test("not when the page keeps the browser's own menu shut, as every page does", () => {
    installNoContextMenu(globalThis as unknown as EventTarget);
    const input = attached();
    key('keydown', 'ArrowLeft');
    const menu = new Event('contextmenu', { cancelable: true });
    dispatch(page, menu);
    expect(menu.defaultPrevented).toBe(true);
    expect(input.moveVector()).toEqual({ x: -1, y: 0 });
  });

  test('and the left button too', () => {
    const input = attached();
    pointer(view, 'pointerdown', { touch: false, x: 10, y: 20 });
    expect(input.pointer.down).toBe(true);
    input.release();
    expect(input.pointer).toMatchObject({ down: false, pressed: false });
  });
});

// HOR-1113: a mouse's back and forward buttons (3 and 4, the side buttons) are the browser's history keys. The desktop
// app's window kept the setup screen behind the game page, and the website's game page whatever page led to it, so a
// side button 50 minutes into a run took the player back to the menu.
describe("the mouse's side buttons", () => {
  const mouse = (type: string, button: number, target: EventTarget = view) => {
    const e = Object.assign(new Event(type, { cancelable: true }), { button });
    dispatch(target, e);
    return e;
  };

  test.each(['mousedown', 'mouseup', 'auxclick'])('never go back or forward a page (%s)', (type) => {
    new Input();
    for (const button of [3, 4]) {
      expect(mouse(type, button).defaultPrevented).toBe(true);
      expect(mouse(type, button, page).defaultPrevented).toBe(true);
    }
  });

  test.each(['mousedown', 'mouseup', 'auxclick'])('leave the other buttons alone (%s)', (type) => {
    new Input();
    for (const button of [0, 1, 2]) expect(mouse(type, button).defaultPrevented).toBe(false);
  });
});

// HOR-2128: Firefox dragged the canvas as an image under a held left button, which cancelled the pointer and the
// steering with it. (Firefox isn't on the Mac this was checked on: what Firefox does with it is unverified.)
describe('the view is never dragged', () => {
  test('it is not draggable, and a dragstart on it is stopped', () => {
    attached();
    expect((view as unknown as { draggable: boolean }).draggable).toBe(false);
    const drag = new Event('dragstart', { cancelable: true });
    view.dispatchEvent(drag);
    expect(drag.defaultPrevented).toBe(true);
  });

  test('a held left button still steers to the pointer', () => {
    const input = attached();
    pointer(view, 'pointerdown', { touch: false, x: 50, y: 60 });
    view.dispatchEvent(new Event('dragstart', { cancelable: true }));
    expect(input.pointer).toMatchObject({ down: true, x: 50, y: 60 });
  });
});

// HOR-4307: the REPORT says what steered her and what the input is doing, so a page that won't move tells why.
describe('what the input is doing, for the diagnostics', () => {
  test('names what steered her last: the keys over the stick, the stick over the pad', () => {
    const input = attached();
    expect(input.moveVector()).toEqual(still);
    expect(input.steeredBy).toBeNull();
    steerLeft(input);
    expect(input.steeredBy).toBe('touch');
    key('keydown', 'ArrowRight');
    input.moveVector();
    expect(input.steeredBy).toBe('keys');
    key('keyup', 'ArrowRight');
    pointer(view, 'pointerup', { x: 120, y: 300 });
    input.pad = { x: 0, y: 0.5 };
    input.moveVector();
    expect(input.steeredBy).toBe('pad');
  });

  test('describes the keys held, the stick under the finger and the pad', () => {
    const input = attached();
    expect(input.describe()).toBe('keys none, stick none, pad none');
    pointer(view, 'pointerdown', { x: 200, y: 300 });
    expect(input.describe()).toBe('keys none, stick down, pad none');
    pointer(view, 'pointermove', { x: 170, y: 320 });
    key('keydown', 'ArrowUp');
    input.pad = { x: 0.25, y: -1 };
    expect(input.describe()).toBe('keys ArrowUp, stick -30,20 px, pad 0.25,-1.00');
  });
});
