// HOR-8124: a player online, after a run: items in the stash showed their sockets and no description. The save held another hero's item in the hand (Save.cursor of another class),
// which her screen never draws (characterView's `held` is her own class's only), and pickUp refused every press while
// the save held anything: a finger's tap lit the tile's sockets (style.css's hover) and did nothing else, no box and
// nothing picked up. Online, the putBack a closing window sends can wait behind a roll's seed (sync.ts act `pending`),
// and an online save is never put right as it's read, as an offline save is (meta.ts loadSave). Now a screen for `cls`
// puts another hero's item back where it came from as it opens and before a pick-up (Game.ts strayBack). Run on Game.ts's
// own methods over a bare game.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { rollBase, type Item } from '../src/game/items.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import type { ClassName } from '../src/game/classes/kit.ts';

vi.mock('../src/game/audio.ts', async (actual) => ({ ...(await actual<typeof import('../src/game/audio.ts')>()), speak: () => {}, itemSound: () => {}, loadVoice: () => {} }));

type Fake = Record<string, any>;
const KEY = 'd2-survivors/save/v1';

let bareGame: (save: Save, cls: ClassName) => Fake;
beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  const { Game } = await import('../src/game/Game.ts');
  bareGame = (save, cls) => {
    const game = Object.create(Game.prototype) as Fake;
    const lines: string[] = [];
    const hud = { lines, charLine: (text: string) => lines.push(text), refuse: (text: string) => lines.push(text), banner: (text: string) => lines.push(text), inventoryFound: () => {} };
    Object.assign(game, { save, camp: true, stashTab: 'personal', kit: { id: cls }, hud, refilter: () => {} });
    return game;
  };
});

/**
 * A save with a Barbarian's helm in his personal stash tab, and a Sorceress's ring lifted off her own personal tab and
 * still in the hand (the stray).
 */
const stray = () => {
  localStorage.removeItem(KEY);
  const save = loadSave('barbarian');
  const helm: Item = { ...rollBase('Cap', 'magic', 30, 0), at: { x: 0, y: 0 } };
  const ring: Item = rollBase('Ring', 'magic', 30, 0);
  save.stashTabs = { ...save.stashTabs, barbarian: [helm], sorceress: [] };
  save.cursor = { item: ring, cls: 'sorceress', from: { grid: 'personal', x: 2, y: 3 } };
  return { save, helm, ring };
};

describe("another hero's item left in the hand never blocks a stash (HOR-8124)", () => {
  it("a tap on the Barbarian's stash item picks it up: the Sorceress's ring goes back to her own cells first", () => {
    const { save, helm, ring } = stray();
    const actions = bareGame(save, 'barbarian').gearActions('barbarian', () => {}, true);
    actions.pickUp(helm, { grid: 'personal', x: 0, y: 0 });
    expect(save.cursor?.item).toBe(helm);
    expect(save.cursor?.cls).toBe('barbarian');
    expect(save.stashTabs.sorceress).toContain(ring);
    expect(ring.at).toEqual({ x: 2, y: 3 });
  });

  it("the Barbarian's character screen puts it back as it opens, before his view is read", () => {
    const { save, ring } = stray();
    const game = bareGame(save, 'barbarian');
    let heldAsDrawn: unknown = 'not drawn';
    Object.assign(game, {
      characterView: () => ((heldAsDrawn = save.cursor ?? null), {}),
      gearActions: () => ({}),
      showCharacter: () => {},
    });
    save.inventoryHinted = true;
    game.openCharacter('camp', 'barbarian');
    expect(heldAsDrawn).toBeNull();
    expect(save.stashTabs.sorceress).toContain(ring);
  });

  it("her own item in her hand stays there as her screen opens", () => {
    const { save, ring } = stray();
    const game = bareGame(save, 'sorceress');
    Object.assign(game, { characterView: () => ({}), gearActions: () => ({}), showCharacter: () => {} });
    save.inventoryHinted = true;
    game.openCharacter('camp', 'sorceress');
    expect(save.cursor?.item).toBe(ring);
  });
});
