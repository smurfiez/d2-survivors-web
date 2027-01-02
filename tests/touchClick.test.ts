// Steer + HUD on a touch screen: one finger holding the movement stick, a second tapping a HUD button or panel.
// Mobile browsers give the second finger's pointerdown/pointerup but withhold the compatibility click for a
// multi-touch sequence. touchClick synthesises that click once, so every existing click handler runs while steering.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { HOLD_MS, holdForAll } from '../src/game/character.ts';
import { pressedHere } from '../src/game/tapGuard.ts';
import { installTouchClicks } from '../src/game/touchClick.ts';

/** A mouse event in Node, where the DOM's MouseEvent doesn't exist. */
class FakeMouseEvent extends Event {
  readonly clientX: number;
  readonly clientY: number;
  readonly button: number;
  readonly detail: number;
  constructor(type: string, init: MouseEventInit = {}) {
    super(type, init);
    this.clientX = init.clientX ?? 0;
    this.clientY = init.clientY ?? 0;
    this.button = init.button ?? 0;
    this.detail = init.detail ?? 0;
  }
}

type Node = EventTarget & {
  closest?: (selector: string) => unknown;
  contains?: (other: unknown) => boolean;
};

/** An element that is (or is not) inside the game view the steering finger holds, and optionally opts out. */
function node(options: { stage?: boolean; optOut?: boolean } = {}): Node {
  const el = new EventTarget() as Node;
  el.closest = (selector) => {
    if (options.stage && selector.includes('#stage')) return el;
    if (options.optOut && selector.includes('data-no-touch-click')) return el;
    return null;
  };
  return el;
}

function button() {
  const el = node();
  const clicks: { x: number; y: number; detail: number; trusted: boolean }[] = [];
  el.addEventListener('click', (e) => {
    const m = e as FakeMouseEvent;
    clicks.push({ x: m.clientX, y: m.clientY, detail: m.detail, trusted: m.isTrusted });
  });
  return { el, clicks };
}

/** A pointer event whose target is `target`, as a capture listener on the page sees it. */
function pointer(target: Node, type: string, fields: { id?: number; x?: number; y?: number; touch?: boolean } = {}) {
  const e = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
    pointerId: fields.id ?? 1,
    pointerType: fields.touch === false ? 'mouse' : 'touch',
    clientX: fields.x ?? 0,
    clientY: fields.y ?? 0,
    button: 0,
  });
  Object.defineProperty(e, 'target', { value: target, configurable: true });
  return e;
}

/** Sends a pointer event to the page (capture) and to the element itself (its own listeners). */
function send(host: EventTarget, target: Node, type: string, fields: { id?: number; x?: number; y?: number; touch?: boolean } = {}) {
  const e = pointer(target, type, fields);
  host.dispatchEvent(e);
  target.dispatchEvent(e);
}

/** A native click the browser did make, seen by the page's click capture listener. */
function nativeClick(host: EventTarget, target: Node, x: number, y: number) {
  const e = new FakeMouseEvent('click', { clientX: x, clientY: y, detail: 1 });
  Object.defineProperty(e, 'target', { value: target, configurable: true });
  host.dispatchEvent(e);
  target.dispatchEvent(e);
}

let host: EventTarget;
beforeEach(() => {
  vi.stubGlobal('MouseEvent', FakeMouseEvent);
  host = new EventTarget();
  installTouchClicks(host);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('a second finger while one steers', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  test('fires the click the browser withheld, on that finger’s target', () => {
    const stage = node({ stage: true });
    const potion = button();
    send(host, stage, 'pointerdown', { id: 1, x: 120, y: 300 });
    send(host, potion.el, 'pointerdown', { id: 2, x: 50, y: 60 });
    send(host, potion.el, 'pointerup', { id: 2, x: 50, y: 60 });
    expect(potion.clicks).toEqual([]);
    vi.runAllTimers();
    expect(potion.clicks).toEqual([{ x: 50, y: 60, detail: 1, trusted: false }]);
  });

  test('two second-finger taps at once both click', () => {
    const stage = node({ stage: true });
    const pause = button();
    const swap = button();
    send(host, stage, 'pointerdown', { id: 1, x: 120, y: 300 });
    send(host, pause.el, 'pointerdown', { id: 2, x: 20, y: 30 });
    send(host, swap.el, 'pointerdown', { id: 3, x: 80, y: 30 });
    send(host, pause.el, 'pointerup', { id: 2, x: 20, y: 30 });
    send(host, swap.el, 'pointerup', { id: 3, x: 80, y: 30 });
    vi.runAllTimers();
    expect(pause.clicks).toHaveLength(1);
    expect(swap.clicks).toHaveLength(1);
  });

  test('a press that began before the other finger touched still clicks', () => {
    const buttonNode = button();
    const stage = node({ stage: true });
    send(host, buttonNode.el, 'pointerdown', { id: 1, x: 20, y: 30 });
    send(host, stage, 'pointerdown', { id: 2, x: 120, y: 300 });
    send(host, stage, 'pointerup', { id: 2, x: 120, y: 300 });
    send(host, buttonNode.el, 'pointerup', { id: 1, x: 20, y: 30 });
    vi.runAllTimers();
    expect(buttonNode.clicks).toHaveLength(1);
  });

  test('a single-finger tap leaves the browser’s own click alone', () => {
    const potion = button();
    send(host, potion.el, 'pointerdown', { id: 1, x: 50, y: 60 });
    send(host, potion.el, 'pointerup', { id: 1, x: 50, y: 60 });
    vi.runAllTimers();
    expect(potion.clicks).toEqual([]);
  });

  test('a mouse click is never synthesized', () => {
    const potion = button();
    const stage = node({ stage: true });
    send(host, stage, 'pointerdown', { id: 1, touch: false, x: 120, y: 300 });
    send(host, potion.el, 'pointerdown', { id: 2, touch: false, x: 50, y: 60 });
    send(host, potion.el, 'pointerup', { id: 2, touch: false, x: 50, y: 60 });
    vi.runAllTimers();
    expect(potion.clicks).toEqual([]);
  });

  test('a finger that slides ten pixels is a drag, not a tap', () => {
    const potion = button();
    const stage = node({ stage: true });
    send(host, stage, 'pointerdown', { id: 1, x: 120, y: 300 });
    send(host, potion.el, 'pointerdown', { id: 2, x: 50, y: 60 });
    send(host, potion.el, 'pointermove', { id: 2, x: 60, y: 60 });
    send(host, potion.el, 'pointerup', { id: 2, x: 60, y: 60 });
    vi.runAllTimers();
    expect(potion.clicks).toEqual([]);
  });

  test('a wiggled tap under ten pixels still clicks', () => {
    const potion = button();
    const stage = node({ stage: true });
    send(host, stage, 'pointerdown', { id: 1, x: 120, y: 300 });
    send(host, potion.el, 'pointerdown', { id: 2, x: 50, y: 60 });
    send(host, potion.el, 'pointermove', { id: 2, x: 59, y: 60 });
    send(host, potion.el, 'pointerup', { id: 2, x: 59, y: 60 });
    vi.runAllTimers();
    expect(potion.clicks).toHaveLength(1);
  });

  test('a cancelled finger clicks nothing', () => {
    const potion = button();
    const stage = node({ stage: true });
    send(host, stage, 'pointerdown', { id: 1, x: 120, y: 300 });
    send(host, potion.el, 'pointerdown', { id: 2, x: 50, y: 60 });
    send(host, potion.el, 'pointercancel', { id: 2, x: 50, y: 60 });
    vi.runAllTimers();
    expect(potion.clicks).toEqual([]);
  });

  test('a native click cancels the queued synthetic one', () => {
    const potion = button();
    const stage = node({ stage: true });
    send(host, stage, 'pointerdown', { id: 1, x: 120, y: 300 });
    send(host, potion.el, 'pointerdown', { id: 2, x: 50, y: 60 });
    send(host, potion.el, 'pointerup', { id: 2, x: 50, y: 60 });
    nativeClick(host, potion.el, 50, 60);
    vi.runAllTimers();
    // One click ran: the native one, not a second synthetic copy.
    expect(potion.clicks).toHaveLength(1);
  });

  test('the game view and opted-out targets get no synthetic click', () => {
    const stage = node({ stage: true });
    const other = node({ stage: true });
    const optedOut = button();
    optedOut.el.closest = (selector) => (selector.includes('data-no-touch-click') ? optedOut.el : node({ stage: true }).closest?.(selector) ?? null);
    send(host, stage, 'pointerdown', { id: 1, x: 120, y: 300 });
    send(host, other, 'pointerdown', { id: 2, x: 200, y: 300 });
    send(host, other, 'pointerup', { id: 2, x: 200, y: 300 });
    send(host, optedOut.el, 'pointerdown', { id: 3, x: 50, y: 60 });
    send(host, optedOut.el, 'pointerup', { id: 3, x: 50, y: 60 });
    vi.runAllTimers();
    expect(optedOut.clicks).toEqual([]);
  });
});

describe('existing touch handlers stay safe with the synthesized click', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  test('pressedHere accepts the click of a second-finger tap that began on the button', () => {
    const stage = node({ stage: true });
    const ware = button();
    const mine = pressedHere(ware.el as unknown as HTMLElement);
    const counted: boolean[] = [];
    ware.el.addEventListener('click', (e) => {
      const ok = mine(e as MouseEvent);
      if (ok) counted.push(ok);
    });
    send(host, stage, 'pointerdown', { id: 1, x: 120, y: 300 });
    send(host, ware.el, 'pointerdown', { id: 2, x: 50, y: 60 });
    send(host, ware.el, 'pointerup', { id: 2, x: 50, y: 60 });
    vi.runAllTimers();
    expect(counted).toEqual([true]);
  });

  test('holdForAll swallows the click after a long press, and lets a short tap click', () => {
    const stage = node({ stage: true });
    const buttonNode = button();
    const held: string[] = [];
    holdForAll(buttonNode.el as unknown as HTMLElement, () => held.push('all'));
    const taps: boolean[] = [];
    buttonNode.el.addEventListener('click', () => taps.push(true));

    send(host, stage, 'pointerdown', { id: 1, x: 120, y: 300 });
    send(host, buttonNode.el, 'pointerdown', { id: 2, x: 50, y: 60 });
    vi.advanceTimersByTime(HOLD_MS);
    send(host, buttonNode.el, 'pointerup', { id: 2, x: 50, y: 60 });
    vi.runAllTimers();
    expect(held).toEqual(['all']);
    expect(taps).toEqual([]);

    send(host, buttonNode.el, 'pointerdown', { id: 3, x: 50, y: 60 });
    send(host, buttonNode.el, 'pointerup', { id: 3, x: 50, y: 60 });
    vi.runAllTimers();
    expect(held).toEqual(['all']);
    expect(taps).toEqual([true]);
  });
});
