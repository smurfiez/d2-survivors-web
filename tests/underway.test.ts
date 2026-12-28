// A run left without its end (HOR-324): the save marks a run under way as it starts, and its end's restock clears the
// mark. One the page never came back to (a closed tab, a crash) has Charsi's restock as the game next opens, so closing
// the tab at a run's end can't keep her stock while gold comes in; and no reload rerolls her twice for one run.
import { describe, expect, test } from 'vitest';
import { loadSave, readSaveCode, restock, restockLeft, runUnderway, saveCode, writeSave, type Save } from '../src/game/meta.ts';
import { RunGold } from '../src/game/runSave.ts';
import { seedRandom } from './random.ts';

const KEY = 'd2-survivors/save/v1';
const stored = () => JSON.parse(localStorage.getItem(KEY)!);
const store = (raw: unknown) => localStorage.setItem(KEY, JSON.stringify(raw));

/** An empty save as this version writes it, with `changes`. */
const emptySave = (changes: Partial<Save> = {}): Save => ({
  version: 8,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 600, nightmare: 0, hell: 0 },
  unlocked: {},
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  ...changes,
});

/** What Charsi offers `cls` in `save`, to compare. */
const wares = (save: Save, cls = 'sorceress' as const) => JSON.stringify([save.stockByClass[cls], save.gambleByClass[cls]]);

/** A sorceress with Charsi's stock rolled, stored, and her run started as Game.reset starts one. */
function started() {
  seedRandom(11);
  const save = emptySave({ gold: 100 });
  restock(save, 'sorceress', 'normal', 10);
  const before = wares(save);
  const purse = new RunGold();
  purse.started();
  runUnderway(save, 'sorceress', 'normal', 0);
  writeSave(save);
  return { save, purse, before };
}

/** Game.bankHidden: how far the run got, and its gold banked, written. */
function hide(save: Save, purse: RunGold, world: { gold: number; time: number }) {
  runUnderway(save, 'sorceress', 'normal', world.time / 60);
  if (!purse.hidden(save, world)) writeSave(save);
}

describe('a run left by a closed tab (HOR-324)', () => {
  test('the run is marked under way as it starts, kept as the page hides, and her stock stays while it plays', () => {
    const { save, purse, before } = started();
    expect(stored().underway).toEqual({ cls: 'sorceress', difficulty: 'normal', minutes: 0 });
    for (let i = 1; i <= 5; i++) hide(save, purse, { gold: 40, time: i * 120 });
    expect(stored().underway).toEqual({ cls: 'sorceress', difficulty: 'normal', minutes: 10 });
    // Alt-tabbing is no reroll.
    expect(wares(save)).toBe(before);
    expect(wares(loadSave('sorceress'))).toBe(before);
  });

  test('closed and opened again, Charsi restocks for it before her window can open, once, as Save and Exit would', () => {
    const { save, purse, before } = started();
    hide(save, purse, { gold: 321, time: 14 * 60 });
    // The page is gone. The game opens again (Game's constructor).
    const opened = loadSave('sorceress');
    expect(opened.gold).toBe(421);
    seedRandom(3);
    expect(restockLeft(opened)).toBe(true);
    const after = wares(opened);
    expect(after).not.toBe(before);
    expect(opened.underway).toBeUndefined();
    // Written: the next opening doesn't restock again, and sees what this one rolled.
    expect(stored().underway).toBeUndefined();
    const again = loadSave('sorceress');
    expect(restockLeft(again)).toBe(false);
    expect(wares(again)).toBe(after);
    // As far along as the run got: what Save and Exit 14 minutes in would have rolled (but for the items' ids, which
    // carry the time).
    seedRandom(3);
    const exited = emptySave({ gold: 100, stockByClass: { ...save.stockByClass }, gambleByClass: { ...save.gambleByClass } });
    restock(exited, 'sorceress', 'normal', 14);
    const rolls = (wares: string) => wares.replace(/"id":"\w+",/g, '');
    expect(rolls(after)).toBe(rolls(wares(exited)));
  });

  test("a run's end restocks and clears the mark: opening the game again restocks nothing more", () => {
    const { save, purse } = started();
    hide(save, purse, { gold: 50, time: 300 });
    // Game.bankGold: death, Baal or Save and Exit. The run's gold is all it found, 50 of it banked as the page hid.
    purse.ended(save, { gold: 60 });
    restock(save, 'sorceress', 'normal', 6);
    writeSave(save);
    const ended = wares(save);
    expect(stored().underway).toBeUndefined();
    const opened = loadSave('sorceress');
    expect(restockLeft(opened)).toBe(false);
    expect(wares(opened)).toBe(ended);
    expect(opened.gold).toBe(160);
  });

  test("another hero's restock leaves the run under way marked", () => {
    const { save } = started();
    restock(save, 'necromancer', 'normal', 5);
    expect(save.underway?.cls).toBe('sorceress');
    restock(save, 'sorceress', 'normal', 5);
    expect(save.underway).toBeUndefined();
  });

  test('how far along is kept within a day, and never below none', () => {
    const save = emptySave();
    runUnderway(save, 'amazon', 'normal', -3);
    expect(save.underway?.minutes).toBe(0);
    runUnderway(save, 'amazon', 'normal', 1e9);
    expect(save.underway?.minutes).toBe(24 * 60);
  });

  test('a save code never carries it: an imported save has nothing under way', async () => {
    const { save } = started();
    const read = await readSaveCode(await saveCode(save));
    expect('save' in read && read.save.underway).toBeUndefined();
  });
});

describe('reading the mark from a stored save', () => {
  /** A stored save with `underway` set to `value`, read back. */
  const read = (value: unknown, unlocked: Save['unlocked'] = { necromancer: 'nightmare' }) => {
    store({ ...emptySave({ unlocked }), underway: value });
    return loadSave('sorceress');
  };

  test('kept: a hero, a difficulty it has opened and minutes within a day, as a clean copy', () => {
    expect(read({ cls: 'necromancer', difficulty: 'nightmare', minutes: 12.5 }).underway).toEqual({ cls: 'necromancer', difficulty: 'nightmare', minutes: 12.5 });
    expect(read({ cls: 'paladin', difficulty: 'normal', minutes: 0, extra: { evil: true } }).underway).toEqual({ cls: 'paladin', difficulty: 'normal', minutes: 0 });
  });

  test('dropped: anything the game would not have written, and nothing throws', () => {
    const hostile: unknown[] = [
      null,
      true,
      7,
      'sorceress',
      [],
      ['sorceress', 'normal', 3],
      {},
      { cls: 'sorceress', difficulty: 'normal' },
      { cls: 'sorceress', minutes: 3 },
      { difficulty: 'normal', minutes: 3 },
      { cls: 'barbarian ', difficulty: 'normal', minutes: 3 },
      { cls: 'Sorceress', difficulty: 'normal', minutes: 3 },
      { cls: '__proto__', difficulty: 'normal', minutes: 3 },
      { cls: 'constructor', difficulty: 'normal', minutes: 3 },
      { cls: 'toString', difficulty: 'normal', minutes: 3 },
      { cls: ['sorceress'], difficulty: 'normal', minutes: 3 },
      { cls: 'sorceress', difficulty: 'inferno', minutes: 3 },
      { cls: 'sorceress', difficulty: '__proto__', minutes: 3 },
      // A difficulty the hero hasn't opened.
      { cls: 'sorceress', difficulty: 'nightmare', minutes: 3 },
      { cls: 'necromancer', difficulty: 'hell', minutes: 3 },
      { cls: 'sorceress', difficulty: 'normal', minutes: '3' },
      { cls: 'sorceress', difficulty: 'normal', minutes: -1 },
      { cls: 'sorceress', difficulty: 'normal', minutes: 24 * 60 + 1 },
      { cls: 'sorceress', difficulty: 'normal', minutes: 1e308 },
      { cls: 'sorceress', difficulty: 'normal', minutes: null },
      { cls: 'sorceress', difficulty: 'normal', minutes: { valueOf: 3 } },
    ];
    for (const value of hostile) {
      const save = read(value);
      expect(save.underway, JSON.stringify(value)).toBeUndefined();
      expect(restockLeft(save)).toBe(false);
    }
    // A prototype key in the JSON itself makes no mark either.
    localStorage.setItem(KEY, `{"version":5,"gold":3,"underway":{"__proto__":{"cls":"sorceress","difficulty":"normal","minutes":3}}}`);
    const save = loadSave('sorceress');
    expect(save.underway).toBeUndefined();
    expect(save.gold).toBe(3);
  });

  test('an unreadable save opens empty, with nothing to restock', () => {
    localStorage.setItem(KEY, '{"underway":');
    const save = loadSave('sorceress');
    expect(save.underway).toBeUndefined();
    expect(restockLeft(save)).toBe(false);
  });
});
