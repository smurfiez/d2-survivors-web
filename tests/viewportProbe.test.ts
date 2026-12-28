// HOR-1157: the viewport probe's three quick taps in the top-left corner are for a touch screen. A mouse
// clicking there to walk up-left must not open it, and a tap on the box closes it again.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { installViewportProbe } from '../src/game/viewportProbe.ts';

/** What the page's body holds, as the probe appends and removes its elements. */
let body: EventTarget[];
let captures: ((e: Event) => void)[];

function element() {
  const el = Object.assign(new EventTarget(), {
    style: { cssText: '' },
    textContent: '',
    getBoundingClientRect: () => ({ width: 1, height: 800, top: 0 }) as DOMRect,
    remove: () => (body = body.filter((other) => other !== el)),
  });
  return el;
}

beforeEach(() => {
  body = [];
  captures = [];
  vi.stubGlobal('addEventListener', (type: string, listener: (e: Event) => void, capture?: boolean) => {
    if (type === 'pointerdown' && capture) captures.push(listener);
  });
  vi.stubGlobal('removeEventListener', () => {});
  vi.stubGlobal('location', { search: '' });
  vi.stubGlobal('window', {});
  vi.stubGlobal('screen', { width: 1280, height: 800 });
  vi.stubGlobal('innerWidth', 1280);
  vi.stubGlobal('innerHeight', 800);
  vi.stubGlobal('devicePixelRatio', 2);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('getComputedStyle', () => ({ paddingTop: '0px', paddingRight: '0px', paddingBottom: '0px', paddingLeft: '0px' }));
  vi.stubGlobal('setInterval', () => 0);
  vi.stubGlobal('clearInterval', () => {});
  vi.stubGlobal('document', {
    createElement: element,
    body: { appendChild: (el: EventTarget) => body.push(el) },
    documentElement: { clientWidth: 1280, clientHeight: 800 },
    querySelector: () => null,
  });
});

function pointerdown(pointerType: string, x: number, y: number) {
  const e = Object.assign(new Event('pointerdown', { cancelable: true }), { pointerType, clientX: x, clientY: y });
  captures.forEach((listener) => listener(e));
}

/** The probe's readout, the one element that prints the screen's numbers. */
const box = () => body.find((el) => (el as unknown as { textContent: string }).textContent.includes('screen 1280x800'));

describe('the viewport probe', () => {
  test("three mouse clicks in the top-left corner don't open it", () => {
    installViewportProbe();
    for (let i = 0; i < 3; i++) pointerdown('mouse', 10, 10);
    expect(box()).toBeUndefined();
    expect(body).toHaveLength(0);
  });

  test('three taps in the top-left corner open it', () => {
    installViewportProbe();
    for (let i = 0; i < 3; i++) pointerdown('touch', 10, 10);
    expect(box()).toBeDefined();
  });

  test('a tap on the box closes it, and three taps open it again', () => {
    installViewportProbe();
    for (let i = 0; i < 3; i++) pointerdown('touch', 10, 10);
    const shown = box()!;
    const tap = Object.assign(new Event('pointerdown', { cancelable: true }), { pointerType: 'touch' });
    shown.dispatchEvent(tap);
    expect(body).toHaveLength(0);
    expect(tap.defaultPrevented).toBe(true);
    for (let i = 0; i < 3; i++) pointerdown('touch', 10, 10);
    expect(box()).toBeDefined();
  });
});
