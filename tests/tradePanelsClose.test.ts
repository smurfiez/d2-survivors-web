// HOR-5560: a charm right-clicked at a vendor opened the Charms window left over from the hero's own screen (charmsHere
// stayed true from it), with that screen's grid and moves; a charm dragged back out of it drew her screen over the
// store, and her screen's close never hid the store panel: it stayed over her stats and her mercenary's panel in every
// later run. Run on hud.ts's own showTown, showCharacter and revealCharms, over a few stand-in nodes.
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/game/character.ts', async (original) => ({ ...(await original<object>()), renderCharacter: () => {}, letGo: () => {} }));

const { Hud } = await import('../src/game/hud.ts');
const { KeyRoute } = await import('../src/game/keyRoute.ts');

class FakeNode {
  private classes = new Set<string>(['hidden']);
  onclick: (() => void) | null = null;
  classList = {
    add: (...names: string[]) => names.forEach((name) => this.classes.add(name)),
    remove: (...names: string[]) => names.forEach((name) => this.classes.delete(name)),
    toggle: (name: string, force?: boolean) => {
      const on = force ?? !this.classes.has(name);
      if (on) this.classes.add(name);
      else this.classes.delete(name);
      return on;
    },
    contains: (name: string) => this.classes.has(name),
  };
}

type FakeHud = Record<string, any>;
const proto = Hud.prototype as unknown as FakeHud;
const part = () => ({ render: () => {}, close: vi.fn() });

function fakeHud(): FakeHud {
  const hud: FakeHud = {
    character: new FakeNode(),
    charClose: new FakeNode(),
    tooltip: new FakeNode(),
    stashPanel: new FakeNode(),
    storePanel: new FakeNode(),
    gamblePanel: new FakeNode(),
    keys: new KeyRoute(),
    charmsOpen: false,
    charmsHere: false,
    inspectSwap: null,
    d2: {
      store: part(),
      gamble: part(),
      akara: part(),
      charmsOpen: () => {},
      charmsPanel: () => {},
      inventoryKeys: () => {},
      inspectBuild: () => {},
      character: () => {},
      storeOnly: () => {},
      tradeTitle: vi.fn(),
      vendor: () => {},
      hideHover: () => {},
      closeMercPool: () => {},
      onPanelClose: null,
    },
    statsNodes: () => ({}),
    stashNodes: () => ({}),
    mercStats: () => {},
  };
  for (const name of ['showTown', 'showTrade', 'endTrade', 'showCharacter', 'showCharms', 'revealCharms', 'openCharms', 'open', 'close']) hud[name] = proto[name];
  return hud;
}

const view = { charms: [], cls: 'amazon' } as never;
const actions = { close: () => {}, release: () => false } as never;
/** Charsi's window over the camp: her store, her gamble a page away, the hero's gear beside them. */
const trade = (hud: FakeHud) =>
  hud.showTown(0, [], { buy: () => {}, leave: () => {}, vendor: 'Charsi' }, { view: { charms: [] }, actions: { release: () => false }, gamble: { wares: [], buy: () => {} }, only: null });
const shown = (hud: FakeHud, node: string) => !hud[node].classList.contains('hidden');

describe("a trade window leaves nothing on the hero's screens (HOR-5560)", () => {
  it("a charm right-clicked at a vendor opens no Charms window left over from her own screen", () => {
    const hud = fakeHud();
    // Her own inventory first (C in the camp), then shut: the Charms window was hers there.
    hud.showCharacter(view, actions);
    expect(hud.charmsHere).toBe(true);
    hud.charClose.onclick();
    trade(hud);
    expect(shown(hud, 'storePanel')).toBe(true);
    // Game.moveCharm: shut there, it says where the charm went instead.
    expect(hud.revealCharms('amazon')).toBe(false);
    expect(hud.character.classList.contains('charms')).toBe(false);
  });

  it("her screen drawn over the trade window takes its store off, and closing it leaves none for the next C in a run", () => {
    const hud = fakeHud();
    trade(hud);
    expect(hud.character.classList.contains('trading')).toBe(true);
    // Her screen drawn over the store, as the left-over Charms window's moves did.
    hud.showCharacter(view, actions);
    expect(shown(hud, 'storePanel')).toBe(false);
    expect(shown(hud, 'gamblePanel')).toBe(false);
    expect(hud.character.classList.contains('store-only')).toBe(false);
    expect(hud.d2.store.close).toHaveBeenCalled();
    expect(hud.d2.tradeTitle).toHaveBeenLastCalledWith(null);
    hud.charClose.onclick();
    // Later, in a run: C, and O's mercenary panel.
    hud.showCharacter(view, actions);
    expect(shown(hud, 'storePanel')).toBe(false);
    hud.charClose.onclick();
    hud.showCharacter(view, actions, { doll: {}, panel: {} });
    expect(shown(hud, 'storePanel')).toBe(false);
    expect(shown(hud, 'gamblePanel')).toBe(false);
  });

  it('leaving the trade window as before hides its panels', () => {
    const hud = fakeHud();
    trade(hud);
    hud.charClose.onclick();
    expect(shown(hud, 'storePanel')).toBe(false);
    expect(shown(hud, 'gamblePanel')).toBe(false);
    expect(hud.character.classList.contains('trading')).toBe(false);
  });
});
