// HOR-3081: the Charms window (HOR-1367) couldn't be shut. The character screen's close never cleared hud.ts's
// charmsOpen, so every later C or I put the Charms window back in the paper doll's place, and only H or the Small
// Charm on the frame took it away. Run on hud.ts's own showCharacter, over a few stand-in nodes.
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

function fakeHud(): FakeHud {
  const lit: boolean[] = [];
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
    lit,
    d2: {
      charmsOpen: (open: boolean) => lit.push(open),
      charmsPanel: () => {},
      inventoryKeys: () => {},
      inspectBuild: () => {},
      character: () => {},
      hideHover: () => {},
      closeMercPool: () => {},
      onPanelClose: null,
    },
    statsNodes: () => ({}),
    stashNodes: () => ({}),
    mercStats: () => {},
  };
  for (const name of ['showCharacter', 'showCharms', 'openCharms', 'open', 'close']) hud[name] = proto[name];
  return hud;
}

const view = { charms: [] } as never;
const actions = { close: () => {}, release: () => false } as never;
const charmsShown = (hud: FakeHud) => hud.character.classList.contains('charms');

describe('the Charms window shuts with the character screen (HOR-3081)', () => {
  it('opened by its button, it is gone the next time C or I opens the screen', () => {
    const hud = fakeHud();
    hud.showCharacter(view, actions);
    expect(charmsShown(hud)).toBe(false);
    hud.showCharms(true);
    expect(charmsShown(hud)).toBe(true);
    hud.charClose.onclick();
    hud.showCharacter(view, actions);
    expect(charmsShown(hud)).toBe(false);
    // Its buttons unlit too.
    expect(hud.lit.at(-1)).toBe(false);
  });

  it('H still opens the screen on it', () => {
    const hud = fakeHud();
    hud.openCharms();
    hud.showCharacter(view, actions);
    expect(charmsShown(hud)).toBe(true);
    hud.charClose.onclick();
    hud.showCharacter(view, actions);
    expect(charmsShown(hud)).toBe(false);
  });
});
