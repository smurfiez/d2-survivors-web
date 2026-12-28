// HOR-5812: on a leaderboard hero's screen (the camp's board, HOR-2716), W put on the viewer's own weapon set II and
// opened her own character screen over the inspected one. Game.inspectRun opened the read-only screen but kept
// `characterOf`, the viewer's own screen last opened, so the swap's gate (weaponSwap.ts swapper) took the character
// screen for hers. An inspected hero is read only, so W there never touches the viewer's gear, as D2 never lets a
// player swap another's.
// HOR-9007: W, or a click on the I or II tab, there shows her other set, the weapon set put away her run's record
// carries (record.ts HeroRecord.swap), and nothing of the viewer's moves; a record without one shows nothing new.
import { beforeAll, describe, expect, test, vi } from 'vitest';

const shownSets = vi.hoisted(() => [] as number[]);
vi.mock('../src/game/leaderboardInspect.ts', async (load) => ({
  ...(await load<typeof import('../src/game/leaderboardInspect.ts')>()),
  // The inspected screen's view and actions as stand-ins: what's tested is the swap's gate, not the screen.
  inspectView: (_run: unknown, _base: unknown, set = 1) => {
    shownSets.push(set);
    return { inspect: {} };
  },
  inspectMerc: () => null,
}));

type Bare = Record<string, unknown> & {
  inspectRun(run: unknown, back: () => void): void;
  swapWeaponSet(): boolean;
};
let GameProto: object;
beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  (globalThis as Record<string, unknown>).document ??= { hidden: false };
  GameProto = (await import('../src/game/Game.ts')).Game.prototype;
});

describe("W on a leaderboard hero's screen (HOR-5812)", () => {
  test("does nothing: the viewer's own set stays, and her own screen doesn't open over it", () => {
    const swapped: string[] = [];
    const redrawn: string[] = [];
    const game = Object.create(GameProto) as Bare;
    Object.assign(game, {
      // The state setter's own (Game.state): a run's Cow tier wobble, none here.
      cowTrip: { stop() {} },
      stateNow: 'camp',
      camp: {},
      kit: { id: 'necromancer' },
      trade: null,
      mercOpen: false,
      swapping: false,
      save: { cursor: null, equippedByClass: {}, weaponSets: {} },
      syncWeaponSet: () => {},
      // Her own character screen opened before the board (openCharacter keeps it).
      characterOf: { cls: 'necromancer', redraw: () => redrawn.push('necromancer') },
      characterView: () => ({}),
      hud: { showCharacter: () => {} },
      changeGear: (cls: string) => swapped.push(cls),
    });
    game.inspectRun({}, () => {});
    expect(game.state).toBe('character');
    expect(game.swapWeaponSet()).toBe(false);
    expect(swapped).toEqual([]);
    expect(redrawn).toEqual([]);
  });

  test('shows her set put away (HOR-9007), W or a tab, and back; the viewer\'s own gear never moves', () => {
    shownSets.length = 0;
    const swapped: string[] = [];
    const game = Object.create(GameProto) as Bare;
    Object.assign(game, {
      cowTrip: { stop() {} },
      stateNow: 'camp',
      camp: {},
      kit: { id: 'necromancer' },
      trade: null,
      mercOpen: false,
      swapping: false,
      save: { cursor: null, equippedByClass: {}, weaponSets: {} },
      syncWeaponSet: () => {},
      characterOf: null,
      characterView: () => ({}),
      hud: { showCharacter: () => {} },
      changeGear: (cls: string) => swapped.push(cls),
    });
    const run = { hero: { gear: [], swap: [{ slot: 'weapon', item: {} }] } };
    game.inspectRun(run, () => {});
    expect(game.swapWeaponSet()).toBe(false);
    expect(game.swapWeaponSet()).toBe(false);
    expect(shownSets).toEqual([1, 2, 1]);
    expect(swapped).toEqual([]);
    expect(game.save).toEqual({ cursor: null, equippedByClass: {}, weaponSets: {} });
    // A record without a set put away: W shows nothing new.
    shownSets.length = 0;
    game.inspectRun({ hero: { gear: [] } }, () => {});
    expect(game.swapWeaponSet()).toBe(false);
    expect(shownSets).toEqual([1]);
  });
});
