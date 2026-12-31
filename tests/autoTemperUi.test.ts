// QoL suite #12: the Auto-Temper panel's layout and controls on Charsi's Forge (d2screens.ts renderForge): target
// lines with held counts, budget presets, odds, safeguard precedence, running step and result strip.
import { describe, expect, test } from 'vitest';
import { estimateAutoTemper } from '../src/game/autoTemper.ts';
import { D2Store, type AutoTemperUi } from '../src/game/d2screens.ts';
import { UNDO_COST } from '../src/leaderboard/forge.ts';

class Node {
  readonly tagName: string;
  className = '';
  children: Node[] = [];
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  attrs: Record<string, string> = {};
  listeners: Record<string, ((e: unknown) => void)[]> = {};
  tabIndex = 0;
  disabled = false;
  onclick: ((e: unknown) => void) | null = null;
  text?: string;
  font?: string;
  color?: string;
  label?: string;
  press?: () => void;
  hoverLines?: () => { text: string; color: string }[];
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
    this.children.push(...nodes);
  }
  replaceChildren(...nodes: Node[]) {
    this.children = [...nodes];
  }
  addEventListener(type: string, fn: (e: unknown) => void) {
    (this.listeners[type] ??= []).push(fn);
  }
  setAttribute(key: string, value: string) {
    this.attrs[key] = String(value);
  }
  getAttribute(key: string) {
    return this.attrs[key] ?? null;
  }
  removeAttribute(key: string) {
    delete this.attrs[key];
  }
}

const saved: Record<string, unknown> = {};
const globals = { document: { createElement: (tag: string) => new Node(tag.toUpperCase()) } };

function withDom<T>(fn: () => T): T {
  for (const [key, value] of Object.entries(globals)) {
    saved[key] = (globalThis as Record<string, unknown>)[key];
    (globalThis as Record<string, unknown>)[key] = value;
  }
  try {
    return fn();
  } finally {
    for (const key of Object.keys(globals)) (globalThis as Record<string, unknown>)[key] = saved[key];
  }
}

const LINES = [
  { text: '+2 to All Skills', lit: true, held: 2, key: 's0' },
  { text: '+30% Better Chance of Magic Finding', lit: true, held: 0, key: 's1' },
  { text: '+17% Faster Hit Recovery', lit: true, held: 0, key: 's2' },
];

function autoState(over: Partial<AutoTemperUi> = {}): AutoTemperUi {
  return {
    open: true,
    running: false,
    cfg: { targets: ['s0'], budget: 25, autoUndo: true, autoClean: false, stopAtCap: true },
    progress: { running: false, tries: 0, landed: 0, misses: 0, undos: 0, cleans: 0, spent: 0 },
    last: null,
    lastLabel: null,
    canRepeat: false,
    repeatReason: null,
    essences: 7,
    step: null,
    result: null,
    ...over,
  };
}

function draw(state: AutoTemperUi, calls: string[] = []) {
  const item = { id: 'ring-1', base: 'Ring', name: 'Dragon Loop', rarity: 'rare', mods: [] };
  const view = {
    item,
    essences: state.essences,
    chance: 0.45,
    held: 2,
    cap: 6,
    most: 6,
    lineCount: 3,
    lines: LINES,
    temper: { open: true, cost: 1, full: false, magic: false },
    undo: { open: true, cost: UNDO_COST, line: '+2 to All Skills' },
    clean: { open: true, cost: 1 },
    hellforge: { open: false, cost: 1, used: false, doubled: [] },
    upgrade: { open: false, cost: 0, to: null, kept: false, elite: null },
  };
  const forge = {
    view: () => ({ anvil: view, icon: null, cls: 'amazon', level: 90 }),
    essences: () => state.essences,
    clear: () => {},
    showing: () => {},
    act: async () => ({ text: '', color: 'grey' }),
    auto: {
      state: () => state,
      toggle: () => calls.push('toggle'),
      toggleTarget: (key: string) => calls.push(`target:${key}`),
      setBudget: (n: number) => calls.push(`budget:${n}`),
      bumpBudget: (n: number) => calls.push(`bump:${n}`),
      maxBudget: () => calls.push('maxBudget'),
      toggleAutoUndo: () => calls.push('undo'),
      toggleAutoClean: () => calls.push('clean'),
      toggleStopAtCap: () => calls.push('stop'),
      start: () => calls.push('start'),
      repeat: () => calls.push('repeat'),
    },
  };
  const panel = new Node();
  const store = Object.create(D2Store.prototype) as Record<string, any>;
  Object.assign(store, {
    kind: 'store',
    page: 'forge',
    ui: { manifest: { anvilPanel: true }, fonts: {} },
    hud: {
      canvas: (text: string, font: string, color: string, options?: unknown) =>
        Object.assign(new Node('CANVAS'), { text, font, color, options }),
      checkButton: (_rect: unknown, _hover: unknown, press: () => void) => Object.assign(new Node('BUTTON'), { press }),
      closeButton: () => new Node('BUTTON'),
      textButton: (_rect: unknown, label: string, hover: () => unknown, press: () => void) =>
        Object.assign(new Node('BUTTON'), { label, hoverLines: hover as never, press }),
      showHover: () => {},
      hideHover: () => {},
      hover: (node: Node, lines: () => unknown) => (node.hoverLines = lines as never),
    },
    infoBox: new Node(),
    forging: false,
    forgeItem: null,
    forgeArmed: null,
    forgeQuietUntil: 0,
    forgeQuietAct: null,
    info: '',
    markAnvil: () => {},
    printForgeInfo: () => {},
    anvilBox: () => [],
    forgeShows: forge,
    shown: [panel],
  });
  store.renderForge(panel, forge);
  return { panel, calls };
}

const all = (node: Node): Node[] => [node, ...node.children.flatMap(all)];
const texts = (node: Node) => all(node).filter((n) => n.tagName === 'CANVAS').map((n) => n.text ?? '');
const nodesWithClass = (node: Node, cls: string) => all(node).filter((n) => n.classList.contains(cls));
const button = (node: Node, label: string) =>
  all(node).find((n) => n.tagName === 'BUTTON' && (n.label === label || n.getAttribute('aria-label') === label));
const click = (node: Node) => node.onclick?.(null);

describe('Auto-Temper panel (QoL suite #12)', () => {
  test('shows item context, target lines with held counts, budget, odds and actions', () => {
    withDom(() => {
      const { panel } = draw(autoState());
      const list = texts(panel);
      expect(list).toContain('Auto-Temper');
      expect(list).toContain('Dragon Loop');
      expect(list).toContain('Tempers: 2 / 6 · Next: 45%');
      expect(list).toContain('Target line');
      expect(list).toContain('3 temperable lines');
      expect(list).toContain('+2 to All Skills');
      expect(list).toContain('×2');
      expect(list).not.toContain('×0');
      expect(list).toContain('Budget: 25');
      const est = estimateAutoTemper(3, 6, 2, 1, { budget: 25, autoUndo: true, autoClean: false, stopAtCap: true });
      expect(list).toContain(`Chance within budget: ${Math.round(est.chanceWithinBudget * 100)}% · ~${Math.round(est.expectedEssences! * 10) / 10} essences`);
      expect(list).toContain("Stop when the item reaches its temper cap");
      const label = nodesWithClass(panel, 'auto-targets-label')[0];
      expect((label.hoverLines!() as { text: string }[]).some((line) => line.text === 'Stops after +1 lands on any chosen line.')).toBe(true);
      expect(button(panel, 'Run Auto-Temper')).toBeDefined();
      expect(button(panel, 'Max 7')).toBeDefined();
      expect(button(panel, '10')).toBeDefined();
      expect(button(panel, '25')!.classList.contains('on')).toBe(true);
      expect(button(panel, '50')).toBeDefined();
      const rows = nodesWithClass(panel, 'auto-target-row');
      expect(rows).toHaveLength(3);
      expect(rows[0].classList.contains('on')).toBe(true);
      expect(rows[0].getAttribute('aria-checked')).toBe('true');
      expect(rows[1].getAttribute('aria-checked')).toBe('false');
    });
  });

  test('Stop at cap visibly disables Auto-Clean and explains why before it acts', () => {
    withDom(() => {
      const calls: string[] = [];
      const { panel } = draw(autoState({ cfg: { targets: ['s0'], budget: 25, autoUndo: true, autoClean: true, stopAtCap: true } }), calls);
      const clean = button(panel, 'Auto-Clean (1)')!;
      expect(clean.classList.contains('greyed')).toBe(true);
      expect(clean.classList.contains('on')).toBe(false);
      const lines = clean.hoverLines!() as { text: string }[];
      expect(lines.some((l) => l.text === 'Stop at cap disables Auto-Clean')).toBe(true);
      click(clean);
      expect(calls).toEqual([]);
      click(button(panel, 'Stop at cap')!);
      expect(calls).toEqual(['stop']);
    });
  });

  test('a running run shows its step and counters, and locks the panel', () => {
    withDom(() => {
      const { panel } = draw(
        autoState({
          running: true,
          step: 'undo',
          progress: { running: true, tries: 5, landed: 2, misses: 2, undos: 2, cleans: 0, spent: 7 },
        }),
      );
      const list = texts(panel);
      expect(list).toContain('Undoing off-target temper…');
      expect(list).toContain('5 tries · 2 undos · 7 essences spent');
      const close = nodesWithClass(panel, 'auto-close')[0];
      expect(close.classList.contains('greyed')).toBe(true);
      expect(close.getAttribute('aria-disabled')).toBe('true');
      expect(nodesWithClass(panel, 'auto-target-row').every((row) => row.classList.contains('disabled'))).toBe(true);
    });
  });

  test('a completed run shows its result and target change, and blocked starts explain themselves', () => {
    withDom(() => {
      const last = { itemId: 'ring-1', cfg: { targets: ['s0'], budget: 25, autoUndo: true, autoClean: false, stopAtCap: true }, summaryParts: ['+2 to All Skills'], summary: '+2 to All Skills' };
      const done = draw(
        autoState({
          progress: { running: false, tries: 4, landed: 3, misses: 1, undos: 1, cleans: 0, spent: 9, doneReason: 'reached' },
          last,
          lastLabel: 'Repeat: +1 to +All Skills',
          canRepeat: false,
          repeatReason: 'Repeat Last works on the same item',
          result: { before: '+2 to All Skills', after: '+3 to All Skills' },
        }),
      );
      const list = texts(done.panel);
      expect(list).toContain('Target hit!');
      expect(list).toContain('4 tries · 1 undos · 9 essences spent');
      expect(list).toContain('+2 to All Skills');
      expect(list).toContain('+3 to All Skills');
      const repeat = button(done.panel, 'Repeat Last')!;
      expect(repeat.classList.contains('greyed')).toBe(true);
      expect((repeat.hoverLines!() as { text: string }[]).some((line) => line.text === 'Repeat Last works on the same item')).toBe(true);

      const blocked = draw(autoState({ cfg: { targets: [], budget: 25, autoUndo: true, autoClean: false, stopAtCap: true } }));
      expect(texts(blocked.panel)).toContain('Choose a target line');
      expect(button(blocked.panel, 'Run Auto-Temper')!.classList.contains('greyed')).toBe(true);

      const empty = draw(autoState({ essences: 0 }));
      expect(texts(empty.panel)).toContain('Not enough essences');
    });
  });
});
