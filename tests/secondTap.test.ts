// HOR-4925: on iPhones and iPads (Safari, and Chrome there, which runs on WebKit) a second tap on a skill in the tree
// rarely opened its modifiers, and the box kept saying "Tap again to see its modifiers"; the mercenary's choices too.
// The second tap was counted from the click a browser makes of a tap, and WebKit made one click of two taps close
// together on the busy page: in Safari two taps on Fire Bolt gave two touch presses and one click,
// after both. The HUD's hover now counts a finger's taps from its own presses and lifts, and swallows the browser's
// click of them. Played here on the HUD's own hover, on stand-in nodes.
import { expect, test } from 'vitest';
import type { HoverLine } from '../src/game/cardLayout.ts';
import { D2Hud } from '../src/game/d2hud.ts';

type Listener = (e: FakeEvent) => void;

class FakeEvent {
  stopped = false;
  readonly type: string;
  readonly pointerType: string | undefined;
  readonly clientX: number;
  readonly clientY: number;
  constructor(type: string, pointerType: string | undefined, clientX = 10, clientY = 10) {
    this.type = type;
    this.pointerType = pointerType;
    this.clientX = clientX;
    this.clientY = clientY;
  }
  stopImmediatePropagation() {
    this.stopped = true;
  }
  stopPropagation() {
    this.stopped = true;
  }
  preventDefault() {}
}

/** As much of an element as hover() touches: its listeners, capture first, and its onclick. */
class FakeNode {
  private listeners: { type: string; fn: Listener; capture: boolean }[] = [];
  onclick: ((e: FakeEvent) => void) | null = null;
  addEventListener(type: string, fn: Listener, capture?: boolean | { capture?: boolean }) {
    this.listeners.push({ type, fn, capture: typeof capture === 'object' ? !!capture.capture : !!capture });
  }
  dispatch(e: FakeEvent) {
    for (const phase of [true, false]) {
      for (const l of this.listeners) {
        if (l.type !== e.type || l.capture !== phase) continue;
        l.fn(e);
        if (e.stopped) return;
      }
    }
    if (e.type === 'click') this.onclick?.(e);
  }
  click() {
    this.dispatch(new FakeEvent('click', undefined));
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, right: 48, bottom: 48, width: 48, height: 48 };
  }
}

const proto = D2Hud.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;

/** A HUD with its hover wired to one skill slot whose click opens its options, as renderTree wires the tree's. */
function slotHud() {
  const hud: Record<string, any> = {
    hoverLines: new WeakMap(),
    touchPress: false,
    tapTaken: 0,
    tapping: false,
    armed: null,
    hoverAnchor: null,
    shown: [] as string[][],
    showHover(anchor: FakeNode, lines: HoverLine[]) {
      this.hoverAnchor = anchor;
      this.armed = null;
      this.shown.push(lines.map((l) => l.text));
    },
    hideHover() {
      this.hoverAnchor = null;
      this.armed = null;
    },
  };
  hud.hover = proto.hover;
  const slot = new FakeNode();
  let opened = 0;
  slot.onclick = () => opened++;
  hud.hover(slot, () => [{ text: 'Fire Bolt', color: 'blue' }], 'Tap again to see its modifiers');
  // As the HUD's window listener does on every press, before the node hears it.
  const press = (x = 10, y = 10) => {
    hud.touchPress = true;
    hud.tapTaken = 0;
    slot.dispatch(new FakeEvent('pointerdown', 'touch', x, y));
  };
  const lift = (x = 10, y = 10) => slot.dispatch(new FakeEvent('pointerup', 'touch', x, y));
  const browserClick = () => slot.dispatch(new FakeEvent('click', 'mouse'));
  return { hud, slot, press, lift, browserClick, opened: () => opened };
}

test("WebKit's two taps and one click: the second tap opens the skill's options", () => {
  const { hud, press, lift, browserClick, opened } = slotHud();
  press();
  lift();
  press();
  lift();
  browserClick();
  expect(opened()).toBe(1);
  expect(hud.shown).toEqual([['Fire Bolt', 'Tap again to see its modifiers']]);
});

test('a tap and its click each time, as most browsers give them: the first shows the box, the second opens the options', () => {
  const { hud, press, lift, browserClick, opened } = slotHud();
  press();
  lift();
  browserClick();
  expect(opened()).toBe(0);
  expect(hud.armed).not.toBeNull();
  press();
  lift();
  browserClick();
  expect(opened()).toBe(1);
});

test('a third tap shows the box again rather than opening twice', () => {
  const { press, lift, browserClick, opened } = slotHud();
  for (let i = 0; i < 3; i++) {
    press();
    lift();
    browserClick();
  }
  expect(opened()).toBe(1);
});

test('a browser that lost its pointer events still takes its clicks as the taps, as before', () => {
  const { hud, browserClick, opened } = slotHud();
  hud.touchPress = true;
  browserClick();
  expect(opened()).toBe(0);
  browserClick();
  expect(opened()).toBe(1);
});

test("a finger that slides off isn't a tap, and a mouse's click still acts at once", () => {
  const { hud, slot, press, lift, opened } = slotHud();
  press(10, 10);
  lift(40, 40);
  expect(hud.shown).toEqual([]);
  hud.touchPress = false;
  slot.dispatch(new FakeEvent('pointerdown', 'mouse'));
  slot.dispatch(new FakeEvent('pointerup', 'mouse'));
  slot.dispatch(new FakeEvent('click', 'mouse'));
  expect(opened()).toBe(1);
});
