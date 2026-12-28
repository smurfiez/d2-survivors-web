// HOR-8132 (the owner, 17 Nov: Undo asks for a second click, like D2's confirm prompts): a stray press on Charsi's
// anvil's Undo threw away the temper that just took. Now its first press arms it, its stone reading Confirm and the word
// over the anvil asking for a second press; a second within FORGE_ARM_MS (4 s) undoes; the wait running out, or any
// other press, lets it go. A click and a finger's tap both come through the stone's one handler (hud.ts textButton).
// Played on the store's own forge page (d2screens.ts renderForge, forgeTry), drawn into stand-in nodes.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { D2Store } from '../src/game/d2screens.ts';

/** As much of an element as the forge page touches. */
class Node {
  readonly tagName: string;
  className = '';
  children: Node[] = [];
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  // The panel's listeners (d2screens.ts forgePointer, HOR-9560): no pointer here.
  addEventListener() {}
  onpointerenter: unknown = null;
  onpointerleave: unknown = null;
  onpointerup: unknown = null;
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

/** Charsi's window on her forge page, a ring just tempered on the anvil (Undo lit), its tries counted. */
function anvil() {
  const item = { id: 'ring-1', base: 'Ring', name: 'Nagelring', rarity: 'unique', mods: [] };
  const view = {
    item, essences: 9, chance: 0.8, held: 2, cap: 10, most: 10, lineCount: 5, lines: [],
    temper: { open: true, cost: 1, full: false, magic: false }, undo: { open: true, cost: 3, line: '+30% Enhanced Damage' }, clean: { open: true, cost: 1 },
    hellforge: { open: false, cost: 1, used: false }, upgrade: { open: false, cost: 0, to: null, kept: true, elite: null },
  };
  const tries: string[] = [];
  const forge = {
    view: () => ({ anvil: view, icon: null, cls: 'amazon', level: 90 }),
    essences: () => 9,
    clear: () => {},
    showing: () => {},
    act: async (act: string) => {
      tries.push(act);
      return { text: `${act} done`, color: 'white' };
    },
  };
  const said: { text: string; color: string }[] = [];
  const panel = new Node();
  const store = Object.create(D2Store.prototype) as Record<string, any>;
  Object.assign(store, {
    kind: 'store',
    page: 'forge',
    ui: { manifest: { anvilPanel: true }, fonts: {} },
    hud: {
      canvas: (text: string) => Object.assign(new Node('CANVAS'), { text }),
      checkButton: (_rect: unknown, _hover: unknown, press: () => void) => Object.assign(new Node('BUTTON'), { press }),
      closeButton: () => new Node('BUTTON'),
      // D2's stone button with its label (HOR-7784), pressed by its one handler, a click's or a tap's.
      textButton: (_rect: unknown, label: string, _hover: unknown, press: () => void) => Object.assign(new Node('BUTTON'), { label, press }),
      showHover: () => {},
      hideHover: () => {},
    },
    infoBox: new Node(),
    forging: false,
    forgeItem: null,
    forgeArmed: null,
    forgeArmTimer: 0,
    infoTimer: 0,
    info: '',
    markAnvil: () => {},
    printForgeInfo: () => {},
    anvilBox: () => [],
    forgeShows: forge,
    shown: [panel],
  });
  // The window drawn again as the store's render draws its forge page.
  store.render = () => store.renderForge(panel, forge);
  store.forgeSay = (text: string, color = 'red') => void said.push({ text, color });
  store.render();
  const stone = (act: string) => (panel.children.filter((n) => n.classList.contains('forge-button')) as Stone[]).find((b) => b.dataset.act === act)!;
  /**
   * A press of `act`'s stone, its try answered. Each comes 600 ms after the last, as a player's: within half a second of
   * an answer or a first press the stones take none (HOR-8683, FORGE_QUIET_MS).
   */
  const press = async (act: string) => {
    wait(600);
    stone(act).press();
    await vi.runAllTicks();
    await Promise.resolve();
  };
  return { store, stone, press, tries, said };
}

describe("Charsi's anvil's Undo asks a second press (HOR-8132)", () => {
  test('the first press arms it: nothing undone, its stone reads Confirm, the anvil asks again; the second undoes', async () => {
    const { stone, press, tries, said } = anvil();
    expect(stone('undo').label).toBe('Undo');
    await press('undo');
    expect(tries).toEqual([]);
    expect(stone('undo').label).toBe('Confirm');
    expect(said.at(-1)).toEqual({ text: 'Press again to undo the last temper', color: 'gold' });
    wait(3000);
    await press('undo');
    expect(tries).toEqual(['undo']);
    expect(stone('undo').label).toBe('Undo');
  });

  test('past the few seconds it lets go: its stone reads Undo again, and a press only arms it again', async () => {
    const { stone, press, tries } = anvil();
    await press('undo');
    wait(4001);
    expect(stone('undo').label).toBe('Undo');
    await press('undo');
    expect(tries).toEqual([]);
    expect(stone('undo').label).toBe('Confirm');
  });

  test('any other press lets it go: Temper goes at once, and Undo after it asks again', async () => {
    const { stone, press, tries } = anvil();
    await press('undo');
    await press('temper');
    expect(tries).toEqual(['temper']);
    expect(stone('undo').label).toBe('Undo');
    await press('undo');
    expect(tries).toEqual(['temper']);
    // A shut service's press lets it go too (the Hellforge on this ring).
    await press('hellforge');
    expect(stone('undo').label).toBe('Undo');
    await press('undo');
    expect(tries).toEqual(['temper']);
  });

  test('Clean still asks its own second press, and an armed Undo is no answer to it', async () => {
    const { press, tries, said } = anvil();
    await press('undo');
    await press('clean');
    expect(tries).toEqual([]);
    expect(said.at(-1)).toEqual({ text: 'Press again to remove 2 tempers', color: 'gold' });
    await press('clean');
    expect(tries).toEqual(['clean']);
  });

  test('the page turned or the window shut lets it go', async () => {
    const { store, stone, press, tries } = anvil();
    await press('undo');
    store.reset();
    store.render();
    expect(stone('undo').label).toBe('Undo');
    await press('undo');
    expect(tries).toEqual([]);
  });
});
