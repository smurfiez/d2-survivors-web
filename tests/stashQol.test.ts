// HOR-3896: the stash's and the Uniques tab's quality of life, from the 29 Oct curation's player asks. The Collect
// button puts every unique, set item and runeword the tab lacks into it, from the inventory and every tab the hero
// reaches; a twin rolling better than the kept copy swaps in, and only such a twin; a twin's box and the kept copy's
// beside it say different things; the stash's searches find items by rarity. HOR-2256: the touch Stash or Inventory
// button moves the item in hand across. HOR-4615: on a touch screen Collect's first tap only asks, and it opens the Uniques
// tab on what went in.
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { makeSetItem, makeUnique, setItemList, uniqueList, wirtsLeg, type Item } from '../src/game/items.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import type { CharacterActions } from '../src/game/character.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { fromStash, type StashPage } from '../src/game/itemGrid.ts';
import { itemText, RARITY_WORDS, searchWords, textMatches } from '../src/game/stashSearch.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import {
  betterTwins,
  collectAll,
  collectionLine,
  collectedLine,
  collectTapAgain,
  IN_COLLECTION,
  KEPT_COPY,
  matches,
  NOTHING_TO_COLLECT,
  swapTwin,
  SWAPPED_IN_PLACE,
  SWAPPED_TO_HAND,
  toCollect,
  UNIQUE_SLOTS,
} from '../src/game/uniquesTab.ts';

vi.mock('../src/game/audio.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/audio.ts')>()),
  speak: () => {},
  itemSound: () => {},
}));

const KEY = 'd2-survivors/save/v1';
const unique = (name: string) => makeUnique(uniqueList().find((u) => u.name === name)!, 60, 85);
const setItem = (name: string) => makeSetItem(setItemList().find((s) => s.name === name)!, 60, 85);
/** A Harlequin Crest of `defense`: its one ranged number, which a better roll is told by. */
const shako = (defense: number) => Object.assign(unique('Harlequin Crest'), { defense });
const magic = () => ({ id: `magic${Math.random()}`, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Fine Ring', level: 3, mods: [] }) as unknown as Item;
const at = <T extends Item>(item: T, x: number, y: number) => Object.assign(item, { at: { x, y } });

function freshSave(): Save {
  localStorage.removeItem(KEY);
  return loadSave('amazon');
}

describe('what the Collect button puts in (uniquesTab.ts toCollect, collectAll)', () => {
  test('every unique, set item and runeword the tab lacks, from every list; nothing else, and no twin of one kept', () => {
    const save = freshSave();
    const kept = shako(120);
    save.uniques = [kept];
    const [windforce, lidless, ring, leg, twin] = [unique('Windforce'), setItem("Tal Rasha's Lidless Eye"), magic(), wirtsLeg(), shako(130)];
    const inventory = [at(windforce, 0, 0), at(ring, 4, 0), at(twin, 6, 0), at(leg, 8, 0)];
    const shared = [at(lidless, 0, 0)];
    expect(toCollect(save, [...inventory, ...shared])).toEqual([windforce, lidless]);
    expect(collectAll(save, [inventory, shared])).toEqual([windforce, lidless]);
    expect(save.uniques).toEqual([kept, windforce, lidless]);
    // Off its list and out of its cell; the rest stays as it lay.
    expect(inventory).toEqual([ring, twin, leg]);
    expect(shared).toEqual([]);
    expect(windforce.at).toBeUndefined();
    expect(ring.at).toEqual({ x: 4, y: 0 });
  });

  test('of two copies of a missing one, the better goes in and the other stays; with neither better, the first found', () => {
    const save = freshSave();
    const [low, high] = [shako(100), shako(140)];
    const inventory = [low];
    const stash = [high];
    expect(collectAll(save, [inventory, stash])).toEqual([high]);
    expect(inventory).toEqual([low]);
    expect(stash).toEqual([]);
    const fresh = freshSave();
    const [a, b] = [unique('The Stone of Jordan'), unique('The Stone of Jordan')];
    expect(toCollect(fresh, [a, b])).toEqual([a]);
  });

  test('with nothing missing, nothing; and what it says, by how many', () => {
    const save = freshSave();
    save.uniques = [shako(120)];
    expect(collectAll(save, [[shako(90)], [magic()]])).toEqual([]);
    expect(collectedLine(1)).toBe('1 item put in your collection');
    expect(collectedLine(5)).toBe('5 items put in your collection');
  });
});

describe('the better twin (uniquesTab.ts betterTwins, swapTwin)', () => {
  test('a twin rolling higher swaps in, the kept one handed back; a lower, equal or unranged twin changes nothing', () => {
    const save = freshSave();
    const kept = shako(110);
    save.uniques = [kept, unique('The Stone of Jordan')];
    expect(swapTwin(save, shako(110))).toBeNull();
    expect(swapTwin(save, shako(98))).toBeNull();
    // The Stone of Jordan rolls nothing in a range: no copy of it is ever better.
    expect(swapTwin(save, unique('The Stone of Jordan'))).toBeNull();
    // Not kept at all: nothing to swap with.
    expect(swapTwin(save, unique('Windforce'))).toBeNull();
    expect(save.uniques[0]).toBe(kept);
    const better = at(shako(140), 2, 1);
    expect(swapTwin(save, better)).toBe(kept);
    expect(save.uniques[0]).toBe(better);
    expect(better.at).toBeUndefined();
  });

  test('the cards offer the best better twin of each name, never a worse one or the kept one', () => {
    const save = freshSave();
    const kept = shako(110);
    save.uniques = [kept];
    const [worse, good, best] = [shako(100), shako(125), shako(141)];
    expect([...betterTwins(save, [worse, good, best, kept])]).toEqual([['Harlequin Crest', best]]);
    expect(betterTwins(save, [worse]).size).toBe(0);
  });
});

describe("a finger's first tap on Collect only asks (HOR-4615)", () => {
  test('with something to put in it asks for a second tap, in both languages; with nothing a tap only says so', () => {
    expect(collectTapAgain(69)).toBe('Tap again to put them in');
    expect(collectTapAgain(1)).toBe('Tap again to put them in');
    expect(collectTapAgain(0)).toBeUndefined();
    expect(new Translator([ko]).translate(collectTapAgain(3)!)).toBe('다시 탭하면 수집품에 넣기');
  });
});

describe("a twin's box and the kept copy's beside it are told apart (HOR-4233)", () => {
  test("the twin's line isn't the side box's heading", () => {
    const save = freshSave();
    save.uniques = [shako(110)];
    expect(collectionLine(save, shako(120))?.text).toBe(IN_COLLECTION);
    expect(IN_COLLECTION).not.toBe(KEPT_COPY);
    expect(IN_COLLECTION.toLowerCase()).not.toContain(KEPT_COPY.toLowerCase());
  });
});

describe('rarity words in the searches (HOR-4216)', () => {
  test("the stash's search finds an item by its rarity, in English and Korean", () => {
    const lidless = itemText(setItem("Tal Rasha's Lidless Eye"));
    const windforce = itemText(unique('Windforce'));
    const ring = itemText(magic());
    for (const word of ['set', '세트']) {
      expect(textMatches(lidless, searchWords(word)), word).toBe(true);
      expect(textMatches(windforce, searchWords(word)), word).toBe(false);
    }
    for (const word of ['unique', '고유']) expect(textMatches(windforce, searchWords(word)), word).toBe(true);
    for (const word of ['magic', '마법']) expect(textMatches(ring, searchWords(word)), word).toBe(true);
    expect(textMatches(ring, searchWords('unique'))).toBe(false);
    expect(RARITY_WORDS.runeword).toEqual(['runeword', '룬어']);
    expect(RARITY_WORDS.rare).toEqual(['rare', '희귀']);
  });

  test("the Uniques tab's search finds every set item by \"set\", kept or missing, and a unique only by its own words", () => {
    const found = UNIQUE_SLOTS.filter((slot) => matches(slot, 'set'));
    expect(found.filter((s) => s.rarity === 'set').length).toBe(UNIQUE_SLOTS.filter((s) => s.rarity === 'set').length);
    // A search's words are found anywhere, as before: a Russet Armor's "set".
    for (const slot of found.filter((s) => s.rarity !== 'set')) expect(`${slot.name} ${slot.base}`.toLowerCase()).toContain('set');
    expect(UNIQUE_SLOTS.filter((slot) => matches(slot, '룬어')).every((s) => s.rarity === 'runeword')).toBe(true);
  });
});

type Bare = Record<string, unknown> & { gearActions: (cls: ClassName, refresh: () => void, stash?: boolean) => CharacterActions };
let make: (save: Save, tab: StashPage) => { actions: CharacterActions; notices: string[]; refreshed: () => number; game: Bare };
beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  const { Game } = await import('../src/game/Game.ts');
  make = (save, tab) => {
    const notices: string[] = [];
    let refreshes = 0;
    const game = Object.create(Game.prototype) as Bare;
    const say = (t: string) => notices.push(t);
    Object.assign(game, { save, camp: true, stashTab: tab, hud: { banner: say, note: say, refuse: say, charLine: say } });
    return { actions: game.gearActions('amazon', () => refreshes++, true), notices, refreshed: () => refreshes, game };
  };
});

describe("the stash's actions (Game.ts gearActions)", () => {
  let save: Save;
  beforeEach(() => (save = freshSave()));

  test('Collect works from any tab, takes from the inventory alone (HOR-8407), and says how many', () => {
    const [windforce, lidless, other] = [at(unique('Windforce'), 0, 0), at(setItem("Tal Rasha's Lidless Eye"), 0, 0), at(unique('Arachnid Mesh'), 0, 0)];
    save.inventoryByClass.amazon = [windforce];
    save.stashTabs = { shared2: [lidless], sorceress: [other] };
    const { actions, notices, refreshed } = make(save, 'shared1');
    actions.collectAll!();
    // A copy set apart on her shared tab stays there, and another hero's personal tab isn't hers to reach.
    expect(save.uniques).toEqual([windforce]);
    expect(save.stashTabs.shared2).toEqual([lidless]);
    expect(save.stashTabs.sorceress).toEqual([other]);
    expect(notices).toEqual([collectedLine(1)]);
    expect(refreshed()).toBe(1);
    actions.collectAll!();
    expect(notices.at(-1)).toBe(NOTHING_TO_COLLECT);
    expect(refreshed()).toBe(1);
  });

  test('Collect opens the Uniques tab on what went in, so the emptied inventory never reads as lost (HOR-4615)', () => {
    save.inventoryByClass.amazon = [at(unique('Windforce'), 0, 0), at(setItem("Tal Rasha's Lidless Eye"), 2, 0)];
    const { actions, game } = make(save, 'shared1');
    actions.collectAll!();
    expect(save.inventoryByClass.amazon).toEqual([]);
    expect(game.stashTab).toBe('uniques');
    // Nothing to put in leaves the open tab as it was.
    const none = make(freshSave(), 'shared2');
    none.actions.collectAll!();
    expect(none.game.stashTab).toBe('shared2');
  });

  test("a card's Swap: the better twin in, the kept one into the cell it left", () => {
    const kept = shako(100);
    const twin = at(shako(140), 3, 1);
    save.uniques = [kept];
    save.stashTabs = { shared1: [twin] };
    const { actions, notices } = make(save, 'uniques');
    actions.swapTwin!(twin);
    expect(save.uniques).toEqual([twin]);
    expect(save.stashTabs.shared1).toEqual([kept]);
    expect(kept.at).toEqual({ x: 3, y: 1 });
    expect(notices).toEqual([SWAPPED_IN_PLACE]);
  });

  test("Ctrl-click with the Uniques tab open: a better twin swaps in place, a worse one is refused", () => {
    const kept = shako(110);
    const [better, worse] = [at(shako(140), 0, 0), at(shako(100), 2, 0)];
    save.uniques = [kept];
    save.inventoryByClass.amazon = [better, worse];
    const { actions, notices } = make(save, 'uniques');
    actions.toStash!(better);
    expect(save.uniques).toEqual([better]);
    expect(save.inventoryByClass.amazon).toEqual([worse, kept]);
    expect(kept.at).toEqual({ x: 0, y: 0 });
    actions.toStash!(worse);
    expect(save.uniques).toEqual([better]);
    expect(notices).toEqual([SWAPPED_IN_PLACE, 'You have kept one already']);
  });

  test('a better twin put down on the list swaps in, the kept one into the hand, to go back where the twin was', () => {
    const kept = shako(100);
    const twin = shako(140);
    save.uniques = [kept];
    save.cursor = { item: twin, cls: 'amazon', from: { grid: 'inventory', x: 5, y: 2 } };
    const { actions, notices } = make(save, 'uniques');
    actions.keepHeld!();
    expect(save.uniques).toEqual([twin]);
    expect(save.cursor).toEqual({ item: kept, cls: 'amazon', from: { grid: 'inventory', x: 5, y: 2 } });
    expect(notices).toEqual([SWAPPED_TO_HAND]);
    // The old one, worse now, is refused as any twin is.
    actions.keepHeld!();
    expect(save.cursor?.item).toBe(kept);
    expect(notices.at(-1)).toBe('You have kept one already');
  });
});

describe("the touch Stash or Inventory button (HOR-2256, moveHeld)", () => {
  let save: Save;
  beforeEach(() => (save = freshSave()));

  test('whence the item in hand came decides the way: the stash, or anywhere else', () => {
    expect(fromStash({ grid: 'shared2', x: 0, y: 0 })).toBe(true);
    expect(fromStash({ grid: 'personal', x: 0, y: 0 })).toBe(true);
    expect(fromStash({ uniques: true })).toBe(true);
    expect(fromStash({ grid: 'inventory', x: 0, y: 0 })).toBe(false);
    expect(fromStash({ grid: 'charms', x: 0, y: 0 })).toBe(false);
    expect(fromStash({ slot: 'head' })).toBe(false);
  });

  test("from the inventory into the stash's open tab, and from the stash into the inventory", () => {
    const ring = magic();
    save.cursor = { item: ring, cls: 'amazon', from: { grid: 'inventory', x: 0, y: 0 } };
    const { actions } = make(save, 'shared1');
    actions.moveHeld!();
    expect(save.cursor).toBeUndefined();
    expect(save.stashTabs.shared1).toEqual([ring]);
    actions.pickUp(ring, { grid: 'shared1', ...ring.at! });
    make(save, 'shared1').actions.moveHeld!();
    expect(save.cursor).toBeUndefined();
    expect(save.stashTabs.shared1).toEqual([]);
    expect(save.inventoryByClass.amazon).toEqual([ring]);
  });

  test('with the Uniques tab open it goes in as put down on the list; a full inventory keeps it in the hand', () => {
    const windforce = unique('Windforce');
    save.cursor = { item: windforce, cls: 'amazon', from: { grid: 'inventory', x: 0, y: 0 } };
    make(save, 'uniques').actions.moveHeld!();
    expect(save.uniques).toEqual([windforce]);
    expect(save.cursor).toBeUndefined();

    const full = freshSave();
    full.inventoryByClass.amazon = Array.from({ length: 40 }, (_, i) => at(magic(), i % 10, Math.floor(i / 10)));
    const ring = magic();
    full.cursor = { item: ring, cls: 'amazon', from: { grid: 'shared1', x: 0, y: 0 } };
    const { actions, notices } = make(full, 'shared1');
    actions.moveHeld!();
    expect(full.cursor?.item).toBe(ring);
    expect(notices).toEqual(['Your inventory is full']);
  });
});
