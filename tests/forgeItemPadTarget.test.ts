// HOR-7246: with a controller, the item on Charsi's anvil couldn't be focused, so its box never showed and A never took
// it off. The anvil drew it as a tile that listens to pointer events only (d2screens.ts renderForge), and the pad's
// cursor counts as a target only what a click would press (padFocus.ts padTargets: a button, a cell, an onclick or
// [data-pad]). Played here on the store's own forge page, drawn into stand-in nodes, and the cursor's own target list.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { D2Store } from '../src/game/d2screens.ts';
import { padTargets } from '../src/game/padFocus.ts';

/** As much of an element as the forge page and padTargets touch. */
class Node {
  readonly tagName: string;
  className = '';
  parentElement: Node | null = null;
  children: Node[] = [];
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  disabled = false;
  onclick: unknown = null;
  onpointerenter: unknown = null;
  onpointerleave: unknown = null;
  onpointerup: unknown = null;
  src = '';
  width = 0;
  height = 0;
  alt = '';
  draggable = true;
  constructor(tag = 'DIV') {
    this.tagName = tag;
  }
  classList = {
    contains: (name: string) => this.className.split(/\s+/).includes(name),
    add: (...names: string[]) => {
      for (const n of names) if (!this.classList.contains(n)) this.className = `${this.className} ${n}`.trim();
    },
    remove: (...names: string[]) => {
      this.className = this.className
        .split(/\s+/)
        .filter((n) => !names.includes(n))
        .join(' ');
    },
    toggle: (name: string, on?: boolean) => {
      const want = on ?? !this.classList.contains(name);
      if (want) this.classList.add(name);
      else this.classList.remove(name);
      return want;
    },
  };
  append(...nodes: Node[]) {
    for (const node of nodes) {
      node.parentElement = this;
      this.children.push(node);
    }
  }
  replaceChildren(...nodes: Node[]) {
    this.children = [];
    this.append(...nodes);
  }
  get firstElementChild() {
    return this.children[0] ?? null;
  }
  querySelectorAll(selector: string) {
    if (selector !== '*') throw new Error(`unexpected selector ${selector}`);
    const all: Node[] = [];
    const walk = (node: Node) => node.children.forEach((child) => (all.push(child), walk(child)));
    walk(this);
    return all;
  }
  /** padFocus.ts's PRESSABLE, part by part. */
  matches(selector: string) {
    return selector.split(',').some((part) => {
      const s = part.trim();
      if (s === 'button') return this.tagName === 'BUTTON';
      if (s === 'a[href]') return false;
      if (s === 'input') return this.tagName === 'INPUT';
      if (s === '.cell') return this.classList.contains('cell');
      if (s === '[data-pad]') return 'pad' in this.dataset;
      if (s === '[data-doll] .slot') return false;
      throw new Error(`unexpected selector ${s}`);
    });
  }
  /** A store ware's tile listens for its press (tapGuard.ts pressedHere). */
  addEventListener() {}
  getBoundingClientRect() {
    return { left: 10, top: 10, width: 40, height: 40, right: 50, bottom: 50 };
  }
}

const saved: Record<string, unknown> = {};
const globals = {
  document: { createElement: (tag: string) => new Node(tag.toUpperCase()) },
  innerWidth: 1920,
  innerHeight: 1080,
  getComputedStyle: () => ({ pointerEvents: 'auto' }),
};

beforeEach(() => {
  for (const [key, value] of Object.entries(globals)) {
    saved[key] = (globalThis as Record<string, unknown>)[key];
    (globalThis as Record<string, unknown>)[key] = value;
  }
});

afterEach(() => {
  for (const key of Object.keys(globals)) (globalThis as Record<string, unknown>)[key] = saved[key];
});

/** The forge page drawn with `item` on the anvil, into a stand-in panel, with `more` over its view. */
function drawForge(more: Record<string, unknown> = {}, onAnvil?: Record<string, unknown>, icon: unknown = null) {
  const item = onAnvil ?? { id: 'ring-1', base: 'Ring', name: 'Nagelring', rarity: 'unique', mods: [] };
  const anvil = {
    item, essences: 3, chance: 0.9, held: 1, cap: 10, most: 10, lineCount: 5, lines: [],
    temper: { open: true, cost: 1, full: false, magic: false }, undo: { open: true, cost: 3, line: null }, clean: { open: true, cost: 1 },
    hellforge: { open: false, cost: 1, used: false, doubled: [] }, upgrade: { open: false, cost: 0, to: null, kept: true, elite: null },
  };
  Object.assign(anvil, more);
  const forge = { view: () => ({ anvil, icon, cls: 'amazon', level: 90 }), essences: () => 3, clear: () => {} };
  const button = () => new Node('BUTTON');
  // D2's stone button with its label (HOR-7784): a button, as the controller's targets take it.
  const textButton = (_rect: unknown, label: string, hover?: () => unknown) => Object.assign(new Node('BUTTON'), { label, hover });
  const store = {
    ui: { manifest: { anvilPanel: true }, fonts: {} },
    hud: { canvas: (text: string) => Object.assign(new Node('CANVAS'), { text }), checkButton: button, closeButton: button, textButton, showHover: () => {}, hideHover: () => {} },
    infoBox: new Node(),
    forging: false,
    forgeQuietUntil: 0,
    forgeQuietAct: null,
    // Whether its buttons take no press (HOR-9061), as the store's own.
    forgeHeld: (D2Store.prototype as unknown as { forgeHeld: () => boolean }).forgeHeld,
    forgeItem: null,
    info: '',
    markAnvil: () => {},
    printForgeInfo: () => {},
    anvilBox: () => [],
  };
  const panel = new Node();
  (D2Store.prototype as unknown as { renderForge(panel: unknown, forge: unknown): void }).renderForge.call(store, panel, forge);
  return panel;
}

test('the item on the anvil is one of the pad cursor targets, so a controller can show its box and take it off', () => {
  const panel = drawForge();
  const tile = panel.querySelectorAll('*').find((node) => node.classList.contains('forge-item'));
  expect(tile, 'the anvil drew its item').toBeDefined();
  const targets = padTargets(panel as unknown as HTMLElement) as unknown as Node[];
  expect(targets).toContain(tile);
});

test("each service's button under the anvil is a pad target too, greyed where it doesn't apply (HOR-7784)", () => {
  const panel = drawForge();
  const buttons = panel.querySelectorAll('*').filter((node) => node.classList.contains('forge-button')) as (Node & { label: string })[];
  expect(buttons.map((b) => b.label)).toEqual(['Temper', 'Undo', 'Clean', 'Hellforge', 'Upgrade']);
  const targets = padTargets(panel as unknown as HTMLElement) as unknown as Node[];
  for (const b of buttons) expect(targets).toContain(b);
  // Undo costs 3 and the hero has 3; the Hellforge and Upgrade don't take the ring.
  expect(buttons.map((b) => b.classList.contains('greyed'))).toEqual([false, false, false, true, true]);
});

test('over the anvil: the chance, the tempers against the cap, and the rule in grey, as the owner asked (HOR-7784)', () => {
  const texts = (panel: Node) => (panel.querySelectorAll('*') as (Node & { text?: string })[]).filter((n) => n.tagName === 'CANVAS').map((n) => n.text);
  const five = texts(drawForge());
  expect(five).toContain('Temper chance: 90%');
  expect(five).toContain('Tempers: 1 / 10');
  expect(five).toContain('Each line gives 2 tempers, up to 10');
  // A 3-line item names its lines; at its cap the count shows full and Temper's reason.
  const three = texts(drawForge({ held: 6, cap: 6, most: 6, lineCount: 3, temper: { open: false, cost: 1, full: true, magic: false } }));
  expect(three).toContain('Tempers: 6 / 6');
  expect(three).toContain('Temper stops at 6');
  // The owner's "Each line gives 2 tempers, up to 10 (this item: 3 lines)", the item's lines under the rule.
  expect(three).toContain('Each line gives 2 tempers, up to 10');
  expect(three).toContain('(this item: 3 lines)');
  expect(five).not.toContain('(this item: 5 lines)');
  expect(texts(drawForge({ lineCount: 1, cap: 2, most: 2 }))).toContain('(this item: 1 line)');
});

test("an item whose Hellforge is spent says so in red on the Hellforge's hover (the owner, 27 Nov, HOR-8716)", () => {
  type Line = { text: string; color: string };
  const hellforgeHover = (hellforge: Record<string, unknown>) => {
    const panel = drawForge({ hellforge: { open: false, cost: 1, used: false, doubled: [], ...hellforge } });
    const button = panel.querySelectorAll('*').find((n) => (n as Node & { label?: string }).label === 'Hellforge') as Node & { hover: () => Line[] };
    return button.hover();
  };
  expect(hellforgeHover({ used: true })).toContainEqual({ text: 'This item has used its Hellforge', color: 'red' });
  // Shut only by its cap, the reason stays grey: after a brick too, which opens again there and says nothing of the
  // failure (HOR-9015; the owner, 8 Dec, HOR-9247: "the item shows nothing after a failure").
  const under = hellforgeHover({});
  expect(under).toContainEqual({ text: 'The Hellforge needs 10 tempers', color: 'grey' });
  expect(under.some((l) => /failed/i.test(l.text))).toBe(false);
  // Its odds' hover: a doubled item goes again once Cleaned (HOR-9247), a brick is tried again.
  expect(under).toContainEqual({ text: 'Once doubled, Clean it to go again', color: 'grey' });
});

test('an ethereal item is see-through on the anvil, as in the grids (HOR-8716)', () => {
  const icon = { url: 'x.png', width: 56, height: 84 };
  const art = (panel: Node) => panel.querySelectorAll('*').find((n) => n.tagName === 'IMG') as Node | undefined;
  const eth = { id: 'coh-eth', base: 'Archon Plate', name: 'Chains of Honor', rarity: 'runeword', ethereal: true, mods: [] };
  expect(art(drawForge({}, eth, icon))?.style.opacity).toBe('0.5');
  expect(art(drawForge({}, { ...eth, id: 'coh', ethereal: false }, icon))?.style.opacity).toBe('1');
});

test("an ethereal item sold is see-through in Buy Back's list, as on the anvil and in the grids (HOR-9075)", () => {
  const icon = { url: 'x.png', width: 56, height: 84 };
  const store = { page: 'buyback', hud: { canvas: (text: string) => Object.assign(new Node('CANVAS'), { text }) } };
  const drawWare = (item: Record<string, unknown>) => {
    const ware = { name: 'Chains of Honor', icon, item, canBuy: true, rank: 0, maxRank: 1 };
    const ware_ = (D2Store.prototype as unknown as { ware(w: unknown, i: number, at: [number, number], buy: () => void): Node }).ware;
    const tile = ware_.call(store, ware, 0, [0, 0], () => {});
    return tile.children.find((n) => n.tagName === 'IMG');
  };
  const eth = { id: 'coh-eth', base: 'Archon Plate', name: 'Chains of Honor', rarity: 'runeword', ethereal: true, mods: [] };
  expect(drawWare(eth)?.style.opacity).toBe('0.5');
  expect(drawWare({ ...eth, id: 'coh', ethereal: false })?.style.opacity ?? '1').toBe('1');
});
