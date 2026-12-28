// HOR-8180: two beta players found the weapon swap not answering, with an item in hand and at other times. D2 1.14d refuses a swap with an item on the cursor, and
// its W is refused only with a shop, a trade or the stash open (HOR-7876). Against that:
// - W (and the pad's SWAP WEAPONS) with an item in her hand did nothing at all: it's refused still, now with D2's
//   "I can't" (weaponSwap.ts heldRefusal).
// - A click on the I or II tab with an item in hand swaps (HOR-7428), mid-run; in the camp's stash the save action
//   refused it from HOR-7599 on, so a player bringing a weapon from the stash to set II clicked II and nothing happened.
// - W over the camp's waypoint and a camp person's menu did nothing, where D2's W swaps (`SwapPlace.panel`).
// - The pad's SWAP WEAPONS swapped over her character screen alone, never over her mercenary's panel or a trade
//   window, where W swaps (padControl.ts padSwaps).
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { BUTTON, DEFAULT_BINDINGS } from '../src/game/gamepad.ts';
import { rollBase, type Item } from '../src/game/items.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import { STASH_TABS } from '../src/game/itemGrid.ts';
import { readAction } from '../src/game/online/actionCheck.ts';
import { LAYERS, padSwaps } from '../src/game/padControl.ts';
import { commit } from '../src/game/saveActions.ts';
import { activeSet, heldRefusal, swapper, type SwapPlace } from '../src/game/weaponSwap.ts';
import { seedRandom } from './random.ts';

const spoken: [string, string][] = [];
vi.mock('../src/game/audio.ts', async (original) => ({
  ...(await original<typeof import('../src/game/audio.ts')>()),
  speak: (cls: string, moment: string) => void spoken.push([cls, moment]),
  itemSound: () => {},
}));

const CLS = 'sorceress';

/** The camp's Sorceress with nothing open, nothing in her hand. */
const at = (over: Partial<SwapPlace> = {}): SwapPlace => ({ state: 'camp', hero: CLS, trade: null, character: null, campSwapping: false, holding: false, ...over });

function rolled(base: string, seed: number): Item {
  seedRandom(seed);
  return rollBase(base, 'magic', 30, 30, CLS);
}

/** Her save: a wand and a buckler worn (set I), set II as given, `held` in her hand from the stash. */
function campSave(two: Partial<Record<'weapon' | 'shield', Item>> | null, held: Item | null): Save {
  const save = loadSave(CLS);
  save.equippedByClass[CLS] = { weapon: rolled('Wand', 1), shield: rolled('Buckler', 2) };
  if (two) save.weaponSets = { [CLS]: { active: 1, ...two } };
  if (held) save.cursor = { item: held, cls: CLS, from: { grid: STASH_TABS[0], x: 0, y: 0 } };
  else delete save.cursor;
  return save;
}

describe('W with an item in her hand (HOR-8180)', () => {
  test('is refused, as D2 refuses a swap with an item on the cursor, by the hero who would have swapped', () => {
    expect(heldRefusal(at({ holding: true }))).toBe(CLS);
    expect(heldRefusal(at({ state: 'playing', holding: true }))).toBe(CLS);
    expect(heldRefusal(at({ state: 'town', trade: 'barbarian', holding: true }))).toBe('barbarian');
    expect(heldRefusal(at({ state: 'character', character: 'amazon', holding: true }))).toBe('amazon');
    // The swap itself never happens.
    expect(swapper(at({ holding: true }))).toBeNull();
  });

  test('a click on the I or II tab is never refused for it (HOR-7428)', () => {
    expect(heldRefusal(at({ holding: true, button: true }))).toBeNull();
    expect(swapper(at({ holding: true, button: true }))).toBe(CLS);
  });

  test('where no swap happens anyway (the Esc menu, death, the camp swapping heroes), nothing is said', () => {
    for (const state of ['paused', 'dead', 'levelUp', 'travel']) expect(heldRefusal(at({ state, holding: true }))).toBeNull();
    expect(heldRefusal(at({ holding: true, campSwapping: true }))).toBeNull();
    expect(heldRefusal(at())).toBeNull();
  });
});

describe("the camp's swap, a save action (HOR-7599)", () => {
  test('a click on the I or II tab in the stash, a weapon in hand, swaps to the empty set it fills', () => {
    const save = campSave(null, rolled('Short Staff', 4));
    const r = commit(save, { kind: 'swapWeapons', cls: CLS, from: 'stash', button: true, seed: 1 });
    expect(r.ok).toBe(true);
    expect(activeSet(save, CLS)).toBe(2);
    // The item stays in her hand, to be put on set II.
    expect(save.cursor?.item.base).toBe('Short Staff');
  });

  test('a click on the tab with a set II to go to swaps with any item in hand', () => {
    const save = campSave({ weapon: rolled('Short Staff', 4) }, rolled('Cap', 5));
    expect(commit(save, { kind: 'swapWeapons', cls: CLS, from: 'stash', button: true, seed: 1 }).ok).toBe(true);
    expect(activeSet(save, CLS)).toBe(2);
  });

  test('W, with no button, is still refused with an item in hand, and the tab outside the stash to an empty set', () => {
    expect(commit(campSave({ weapon: rolled('Short Staff', 4) }, rolled('Cap', 5)), { kind: 'swapWeapons', cls: CLS, from: 'stash', seed: 1 })).toMatchObject({ ok: false, error: 'busy' });
    expect(commit(campSave(null, rolled('Short Staff', 4)), { kind: 'swapWeapons', cls: CLS, from: 'world', button: true, seed: 1 })).toMatchObject({ ok: false, error: 'rule' });
    // A Cap fills no weapon set, so the empty set stays refused beside the stash too (HOR-6025).
    expect(commit(campSave(null, rolled('Cap', 5)), { kind: 'swapWeapons', cls: CLS, from: 'stash', button: true, seed: 1 })).toMatchObject({ ok: false, error: 'rule' });
  });

  test('the server reads the button, and nothing else in its place', () => {
    expect(readAction({ kind: 'swapWeapons', cls: CLS, from: 'stash', button: true })).toEqual({ kind: 'swapWeapons', cls: CLS, from: 'stash', button: true });
    expect(readAction({ kind: 'swapWeapons', cls: CLS, from: 'stash' })).toEqual({ kind: 'swapWeapons', cls: CLS, from: 'stash' });
    expect(readAction({ kind: 'swapWeapons', cls: CLS, from: 'stash', button: 'yes' })).toBeNull();
  });
});

describe("over the camp's waypoint and a camp person's menu, where D2's W swaps", () => {
  test('the camp hero swaps; the leaderboard\'s book, with neither open, still swaps nothing', () => {
    expect(swapper(at({ state: 'town', panel: true }))).toBe(CLS);
    expect(swapper(at({ state: 'town' }))).toBeNull();
    // A trade window's hero still goes first.
    expect(swapper(at({ state: 'town', trade: 'barbarian', panel: true }))).toBe('barbarian');
  });
});

describe("the pad's SWAP WEAPONS over a screen", () => {
  const layer = (selector: string) => LAYERS.find((l) => l.selector === selector)!;
  const swap = DEFAULT_BINDINGS.swap;

  test("presses W over her mercenary's panel, a trade window and the Quest Log, as the keyboard's W", () => {
    for (const selector of ['#character.merc:not(.hidden)', '#character:not(.hidden)', '#town:not(.hidden)', '#quest-log:not(.hidden)', '#waypoint:not(.hidden)']) {
      expect(padSwaps(layer(selector), swap), selector).toBe(true);
    }
  });

  test('never where the screen gives that button a job of its own', () => {
    // Rebound to X, the level-up's Reroll.
    expect(padSwaps(layer('#level-up:not(.hidden)'), BUTTON.west)).toBe(false);
  });
});

// The Game's own door: W and the tab, as Game.ts swapWeaponSet asks the rules above.
type Bare = Record<string, unknown> & { swapWeaponSet(button?: boolean): boolean };
let GameProto: object;
beforeAll(async () => {
  (globalThis as Record<string, unknown>).window ??= globalThis;
  (globalThis as Record<string, unknown>).document ??= { hidden: false };
  GameProto = (await import('../src/game/Game.ts')).Game.prototype;
});

function campGame(over: Record<string, unknown>) {
  const acted: unknown[] = [];
  const game = Object.create(GameProto) as Bare;
  Object.assign(game, {
    cowTrip: { stop() {} },
    // AUTO SWAP's state (HOR-9418), a class field Object.create never sets: the player's swap clears its mark.
    autoSwapState: { out: null },
    stateNow: 'camp',
    camp: {},
    world: null,
    kit: { id: CLS },
    trade: null,
    swapping: false,
    characterOf: null,
    save: campSave({ weapon: rolled('Short Staff', 4) }, null),
    hud: { banner: () => {}, campPanelOpen: false },
    act: (action: unknown) => (acted.push(action), { ok: true }),
    equippedOf: () => ({}),
    syncWeaponSet: () => {},
    showTown: () => {},
    ...over,
  });
  return { game, acted };
}

describe("the Game's swap (Game.ts swapWeaponSet)", () => {
  test('W with an item in her hand has her say "I can\'t", and swaps nothing', () => {
    spoken.length = 0;
    const { game, acted } = campGame({});
    (game.save as Save).cursor = { item: rolled('Cap', 5), cls: CLS, from: { grid: 'inventory', x: 0, y: 0 } };
    expect(game.swapWeaponSet()).toBe(false);
    expect(spoken).toEqual([[CLS, 'impossible']]);
    expect(acted).toEqual([]);
  });

  test("a click on the tab in the camp's stash says it's the tab, so the save action swaps with the item in hand", () => {
    spoken.length = 0;
    const { game, acted } = campGame({ stateNow: 'town', trade: { cls: CLS } });
    (game.save as Save).cursor = { item: rolled('Short Staff', 6), cls: CLS, from: { grid: STASH_TABS[0], x: 0, y: 0 } };
    expect(game.swapWeaponSet(true)).toBe(true);
    expect(acted).toEqual([{ kind: 'swapWeapons', cls: CLS, from: 'stash', button: true }]);
    expect(spoken).toEqual([]);
  });

  test("W over the camp's waypoint swaps the camp hero, as from the camp; over the leaderboard nothing", () => {
    const open = campGame({ stateNow: 'town', hud: { banner: () => {}, campPanelOpen: true } });
    expect(open.game.swapWeaponSet()).toBe(true);
    expect(open.acted).toEqual([{ kind: 'swapWeapons', cls: CLS, from: 'world' }]);
    const book = campGame({ stateNow: 'town' });
    expect(book.game.swapWeaponSet()).toBe(false);
    expect(book.acted).toEqual([]);
  });
});
