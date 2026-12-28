// HOR-7876: W and the inventory's I / II tabs did nothing while her mercenary's panel was open (O), where D2 1.14d swaps:
// its W is refused only with a shop, a trade or the stash open. The panel draws her inventory and paper doll beside
// his, so Game.openMerc names her as the screen's hero (`characterOf`), and a swap there puts on her other set and
// draws the panel again, never the character screen she had open last.
import { beforeAll, describe, expect, test } from 'vitest';

type Bare = Record<string, unknown> & {
  openMerc(returnTo: 'playing' | 'camp'): void;
  swapWeaponSet(button?: boolean): boolean;
  characterOf: { cls: string; redraw: () => void } | null;
};
let GameProto: object;
beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  (globalThis as Record<string, unknown>).document ??= { hidden: false };
  GameProto = (await import('../src/game/Game.ts')).Game.prototype;
});

/** The camp's Paladin with her Desert Mercenary, his panel's pieces as stand-ins: what's tested is the swap's gate. */
function campGame() {
  const drawn: string[] = [];
  const acted: unknown[] = [];
  const game = Object.create(GameProto) as Bare;
  Object.assign(game, {
    cowTrip: { stop() {} },
    // AUTO SWAP's state (HOR-9418), a class field Object.create never sets: the player's swap clears its mark.
    autoSwapState: { out: null },
    stateNow: 'camp',
    camp: {},
    world: null,
    kit: { id: 'paladin' },
    trade: null,
    swapping: false,
    save: { cursor: null, equippedByClass: { paladin: {} }, weaponSets: {} },
    // Her own character screen opened before his panel: a swap there must not draw it.
    characterOf: { cls: 'paladin', redraw: () => drawn.push('character screen') },
    mercOf: () => ({ type: 'desert', record: { picks: [] } }),
    mercViewOf: () => ({ base: {}, level: 30, picks: [] }),
    mercGear: () => ({ doll: {}, worn: {} }),
    hirelings: { types: { desert: {} } },
    characterView: () => ({}),
    gearActions: () => ({}),
    showCharacter: () => drawn.push('merc panel'),
    hud: { closeQuestLog: () => {}, banner: () => {} },
    act: (action: unknown) => (acted.push(action), { ok: true }),
    equippedOf: () => ({}),
    syncWeaponSet: () => {},
  });
  return { game, drawn, acted };
}

describe("W over her mercenary's panel (HOR-7876)", () => {
  test('swaps her weapon set and draws his panel again', () => {
    const { game, drawn, acted } = campGame();
    game.openMerc('camp');
    expect(game.characterOf?.cls).toBe('paladin');
    drawn.length = 0;
    expect(game.swapWeaponSet()).toBe(true);
    expect(acted).toEqual([{ kind: 'swapWeapons', cls: 'paladin', from: 'character' }]);
    expect(drawn).toEqual(['merc panel']);
  });

  test('a click on the I or II tab there swaps too, with an item in her hand', () => {
    const { game, acted } = campGame();
    game.openMerc('camp');
    (game.save as { cursor: unknown }).cursor = { item: { base: 'hax', type: 'axe', mods: [] } };
    expect(game.swapWeaponSet()).toBe(false);
    expect(game.swapWeaponSet(true)).toBe(true);
    expect(acted).toHaveLength(1);
  });
});
