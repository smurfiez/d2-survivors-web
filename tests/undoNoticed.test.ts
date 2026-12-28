// HOR-9033 (players on Discord, 1 Dec): Undo lights only right
// after a temper took, one stone of five under the anvil, and players who never saw it cleaned an item after a temper
// they didn't want and started over, paying essence each time. Now the anvil's word over it says so as the temper
// lands: "Raised: <line>" in gold, and under it in grey that Undo takes it back and what that costs. A failed temper
// lights no Undo and says nothing of it; the next press's word takes it away.
// Played on the store's own forge page (d2screens.ts renderForge, forgeTry, forgeSay, printForgeInfo), drawn into
// stand-in nodes, as tests/undoConfirm.test.ts plays it.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { D2Store } from '../src/game/d2screens.ts';
import { UNDO_COST } from '../src/leaderboard/forge.ts';

/** As much of an element as the forge page touches. */
class Node {
  readonly tagName: string;
  className = '';
  children: Node[] = [];
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  // The panel's listeners (d2screens.ts forgePointer, HOR-9560): no pointer here.
  addEventListener() {}
  text?: string;
  font?: string;
  color?: string;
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
}

type Stone = Node & { label: string; press: () => void };

const saved: Record<string, unknown> = {};
const globals = { document: { createElement: (tag: string) => new Node(tag.toUpperCase()) } };
let now = 0;

beforeEach(() => {
  for (const [key, value] of Object.entries(globals)) {
    saved[key] = (globalThis as Record<string, unknown>)[key];
    (globalThis as Record<string, unknown>)[key] = value;
  }
  (globalThis as Record<string, unknown>).window ??= globalThis;
  vi.useFakeTimers();
  now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const key of Object.keys(globals)) (globalThis as Record<string, unknown>)[key] = saved[key];
});

/** Time passing: the page's clock and its timers. */
const wait = (ms: number) => {
  now += ms;
  vi.advanceTimersByTime(ms);
};

const RAISED = { text: 'Raised: +30% Enhanced Damage', color: 'gold', line: 'ed' };
const MISSED = { text: 'The temper failed', color: 'red' };

/** Charsi's window on her forge page, a rare ring on the anvil, each try answered from `answers` in turn. */
function anvil(answers: { text: string; color: string; line?: string }[]) {
  const item = { id: 'ring-1', base: 'Ring', name: 'Dragon Loop', rarity: 'rare', mods: [] };
  const view = {
    item, essences: 9, chance: 0.8, held: 2, cap: 10, most: 10, lineCount: 5, lines: [],
    temper: { open: true, cost: 1, full: false, magic: false }, undo: { open: true, cost: UNDO_COST, line: '+30% Enhanced Damage' }, clean: { open: true, cost: 1 },
    hellforge: { open: false, cost: 1, used: false, doubled: [] }, upgrade: { open: false, cost: 0, to: null, kept: false, elite: null },
  };
  const forge = {
    view: () => ({ anvil: view, icon: null, cls: 'amazon', level: 90 }),
    essences: () => 9,
    clear: () => {},
    showing: () => {},
    act: async () => answers.shift()!,
  };
  const panel = new Node();
  const infoBox = new Node();
  const store = Object.create(D2Store.prototype) as Record<string, any>;
  Object.assign(store, {
    kind: 'store',
    page: 'forge',
    ui: { manifest: { anvilPanel: true }, fonts: {} },
    hud: {
      canvas: (text: string, font: string, color: string) => Object.assign(new Node('CANVAS'), { text, font, color }),
      checkButton: (_rect: unknown, _hover: unknown, press: () => void) => Object.assign(new Node('BUTTON'), { press }),
      closeButton: () => new Node('BUTTON'),
      textButton: (_rect: unknown, label: string, _hover: unknown, press: () => void) => Object.assign(new Node('BUTTON'), { label, press }),
      showHover: () => {},
      hideHover: () => {},
    },
    infoBox,
    forging: false,
    forgeItem: null,
    forgeArmed: null,
    forgeArmTimer: 0,
    infoTimer: 0,
    info: '',
    markAnvil: () => {},
    anvilBox: () => [],
    forgeShows: forge,
    shown: [panel],
  });
  store.render = () => store.renderForge(panel, forge);
  store.render();
  const stone = (act: string) => (panel.children.filter((n) => n.classList.contains('forge-button')) as Stone[]).find((b) => b.dataset.act === act)!;
  /** A press of `act`'s stone, 600 ms after the last (past FORGE_QUIET_MS), its try answered. */
  const press = async (act: string) => {
    wait(600);
    stone(act).press();
    await vi.runAllTicks();
    await Promise.resolve();
    await Promise.resolve();
  };
  /** What the word over the anvil says now, each line's text and colour. */
  const said = () => infoBox.children.map((n) => ({ text: n.text, color: n.color }));
  return { press, said };
}

describe("Charsi's anvil says Undo is there as a temper lands (HOR-9033)", () => {
  test('a temper that took: its gold word, and under it in grey that Undo takes it back and for how much', async () => {
    const { press, said } = anvil([RAISED]);
    await press('temper');
    expect(said()).toEqual([
      { text: RAISED.text, color: 'gold' },
      { text: `Undo takes it back for ${UNDO_COST} essences`, color: 'grey' },
    ]);
  });

  test('it stays with the word, drawn again as the anvil is (the half-second guard ending)', async () => {
    const { press, said } = anvil([RAISED]);
    await press('temper');
    wait(600);
    expect(said().map((l) => l.text)).toEqual([RAISED.text, `Undo takes it back for ${UNDO_COST} essences`]);
  });

  test('a failed temper says nothing of Undo, which it never lights', async () => {
    const { press, said } = anvil([MISSED]);
    await press('temper');
    expect(said()).toEqual([{ text: MISSED.text, color: 'red' }]);
  });

  test("the next press's word takes it away: Undo's first press asks again, with no note under it", async () => {
    const { press, said } = anvil([RAISED]);
    await press('temper');
    await press('undo');
    expect(said()).toEqual([{ text: 'Press again to undo the last temper', color: 'gold' }]);
  });
});
