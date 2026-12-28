// HOR-5451: a player put a charm in the shared stash with their Barbarian, switched to their Necromancer in the camp,
// and right-clicked it at the stash chest. The charm went into the Necromancer's Charms window, but the window that
// opened was the Barbarian's: hud.ts revealCharms trusted charmsHere, left true from the Barbarian's own screen, and the
// stash's trade window draws no Charms grid, so the grid shown was the one that screen drew. Run on Game.ts's own
// gearActions and moveCharm over a bare game, and hud.ts's own showCharacter, showTown and revealCharms over stand-ins.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Item } from '../src/game/items.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import type { CharacterActions, CharacterView } from '../src/game/character.ts';
import type { ClassName } from '../src/game/classes/kit.ts';

vi.mock('../src/game/character.ts', async (original) => ({ ...(await original<object>()), renderCharacter: () => {}, letGo: () => {} }));
vi.mock('../src/game/audio.ts', async (actual) => ({ ...(await actual<typeof import('../src/game/audio.ts')>()), speak: () => {}, itemSound: () => {} }));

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

type Fake = Record<string, any>;
const part = () => ({ render: () => {}, close: () => {} });

let fakeHud: () => Fake;
let bareGame: (save: Save, cls: ClassName, hud: Fake) => Fake;
beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  const { Hud } = await import('../src/game/hud.ts');
  const { KeyRoute } = await import('../src/game/keyRoute.ts');
  const { Game } = await import('../src/game/Game.ts');
  const proto = Hud.prototype as unknown as Fake;
  fakeHud = () => {
    const lines: string[] = [];
    const hud: Fake = {
      character: new FakeNode(),
      charClose: new FakeNode(),
      tooltip: new FakeNode(),
      stashPanel: new FakeNode(),
      storePanel: new FakeNode(),
      gamblePanel: new FakeNode(),
      keys: new KeyRoute(),
      charmsOpen: false,
      charmsHere: false,
      charmsHero: null,
      inspectSwap: null,
      lines,
      charLine: (text: string) => lines.push(text),
      refuse: (text: string) => lines.push(text),
      banner: (text: string) => lines.push(text),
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
        tradeTitle: () => {},
        vendor: () => {},
        hideHover: () => {},
        closeMercPool: () => {},
        onPanelClose: null,
      },
      statsNodes: () => ({}),
      stashNodes: () => ({}),
      mercStats: () => {},
    };
    for (const name of ['showTown', 'showTrade', 'endTrade', 'showCharacter', 'showCharms', 'revealCharms', 'openCharms', 'open', 'close']) if (proto[name]) hud[name] = proto[name];
    return hud;
  };
  bareGame = (save, cls, hud) => {
    const game = Object.create(Game.prototype) as Fake;
    // The camp's hero is `cls`, swapped in (Game.ts swapHero sets kit); her look is redressed off the test.
    Object.assign(game, { save, camp: true, stashTab: 'shared1', kit: { id: cls }, hud, dressHero: async () => {} });
    return game;
  };
});

const KEY = 'd2-survivors/save/v1';
let ids = 0;
const charm = (): Item => ({ id: `switch${++ids}`, base: 'Grand Charm', type: 'charm', rarity: 'magic', name: 'Grand Charm', level: 30, mods: [{ stat: 'life', value: 20 }] }) as unknown as Item;
const heroView = (cls: ClassName) => ({ cls, charms: [] }) as unknown as CharacterView;
const screenActions = { close: () => {}, release: () => false } as unknown as CharacterActions;
/** The camp's stash chest (Game.ts openCampTrade 'stash'): the stash beside `cls`'s inventory, as a trade window. */
const stashChest = (hud: Fake, cls: ClassName) =>
  hud.showTown(0, [], { buy: () => {}, leave: () => {}, vendor: 'Stash' }, { view: { cls, charms: [], stash: {} }, actions: { release: () => false }, gamble: { wares: [], buy: () => {} }, only: 'stash' });

describe("a charm right-clicked at the stash after a hero switch goes to the hero standing there, and no other hero's Charms window opens (HOR-5451)", () => {
  it("the Barbarian's charm, taken from the shared stash by the Necromancer, lands in the Necromancer's Charms window and opens no Barbarian's", () => {
    localStorage.removeItem(KEY);
    const save = loadSave('barbarian');
    const hud = fakeHud();
    // The Barbarian's own screen (C in the camp), its Charms window drawn with the Barbarian's charms, then shut.
    const kept = charm();
    save.charmsByClass = { barbarian: [kept] };
    hud.showCharacter(heroView('barbarian'), screenActions);
    hud.charClose.onclick();
    // The charm put in the shared stash; the Necromancer swapped in round the bonfire, at the stash chest.
    const found = charm();
    save.stashTabs = { shared1: [found] };
    stashChest(hud, 'necromancer');
    const game = bareGame(save, 'necromancer', hud);
    game.gearActions('necromancer', () => {}, true).equip(found);
    // Into the Necromancer's Charms window, out of the stash, the Barbarian's as it was.
    expect(save.charmsByClass?.necromancer).toEqual([found]);
    expect(save.charmsByClass?.barbarian).toEqual([kept]);
    expect(save.stashTabs.shared1).toEqual([]);
    // No Charms window over the stash (the Barbarian's grid was the one drawn); a line says where it went.
    expect(hud.character.classList.contains('charms')).toBe(false);
    expect(hud.lines).toEqual(['Moved to the Charms window (H)']);
  });

  it("only the screen drawn for the charm's hero opens its Charms window", () => {
    const hud = fakeHud();
    hud.showCharacter(heroView('necromancer'), screenActions);
    expect(hud.revealCharms('barbarian')).toBe(false);
    expect(hud.character.classList.contains('charms')).toBe(false);
    // Her own screen up: it opens, as HOR-3713 has it.
    expect(hud.revealCharms('necromancer')).toBe(true);
    expect(hud.character.classList.contains('charms')).toBe(true);
  });
});
