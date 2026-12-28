// HOR-5272: a kept card's KEEP on the stash's Uniques tab. The LOOT FILTER's IN MY COLLECTION and RUNEWORDS hide or sell
// every twin of an item already kept; players keep twins of a few items to temper them (a suggestion on Discord, 26
// Nov). A card at KEEP has every copy of its
// item picked up, whatever its line says. It's part of the filter (LootFilter.keepAll), so it reaches the save, a save
// code, the server (the lootFilter action) and a run's replay (the logged lootFilter command) as the filter's lines do.
import { describe, expect, test } from 'vitest';
import { encodeArgs, decodeArgs, type ItemIndex } from '../src/game/commands.ts';
import { makeRuneword, makeUnique, uniqueList, type Item } from '../src/game/items.ts';
import ko from '../src/game/lang/ko.json';
import zh from '../src/game/lang/zh.json';
import zhTW from '../src/game/lang/zh-TW.json';
import { untranslated, untranslatedChinese } from '../src/game/lang/coverage.ts';
import { Translator } from '../src/game/lang/translate.ts';
import {
  KEEP_ALL_CLICK,
  KEEP_ALL_LABEL,
  KEEP_ALL_OFF,
  KEEP_ALL_ON,
  keepsAll,
  lootAction,
  oddLootValues,
  presetName,
  readLootFilter,
  setAway,
  stepPreset,
  twinKey,
  withKeepAll,
  type LootFilter,
} from '../src/game/lootFilter.ts';
import { loadSave, readSaveCode, saveCode, type Save } from '../src/game/meta.ts';
import { readAction } from '../src/game/online/actionCheck.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { commit } from '../src/game/saveActions.ts';
import { keptOne, slotKey } from '../src/game/uniquesTab.ts';
import { saveHash, stableJson } from '../online/src/saveHash.ts';

const CLS = 'sorceress' as const;
const KEY = 'd2-survivors/save/v1';
const unique = (name: string) => makeUnique(uniqueList().find((u) => u.name === name)!, 60, 80);
const spirit = (base = 'Crystal Sword') => makeRuneword(RUNEWORDS.find((d) => d.name === 'Spirit')!, base, false, 60, 80);
/** What the filter does with `item`, as Game.ts loot asks it: kept when one of its name lies on the tab. */
const act = (filter: LootFilter, save: Pick<Save, 'uniques'>, item: Item, better = false) => lootAction(filter, item, true, keptOne(save, item), better, false);

function freshSave(): Save {
  localStorage.removeItem(KEY);
  return loadSave(CLS);
}

describe('KEEP on a kept card (lootFilter.ts keepAll)', () => {
  test('its key is the Uniques tab card\'s (uniquesTab.ts slotKey), a runeword\'s set apart', () => {
    for (const item of [unique('Harlequin Crest'), spirit(), spirit('Monarch')]) expect(twinKey(item)).toBe(slotKey(item));
    expect(twinKey(spirit())).toBe('runeword:Spirit');
  });

  test("a kept unique's twins are picked up at every action of IN MY COLLECTION, the other kept ones' still sold", () => {
    const shako = unique('Harlequin Crest');
    const soj = unique('The Stone of Jordan');
    const save = { uniques: [unique('Harlequin Crest'), unique('The Stone of Jordan')] };
    for (const action of ['hide', 'sell', 'hidesell', 'better'] as const) {
      const filter = withKeepAll({ collected: action }, shako, true);
      expect(act(filter, save, shako), action).toBe('pick');
      expect(act(filter, save, soj), action).toBe(action === 'better' ? 'sell' : action);
    }
  });

  test("a runeword's KEEP covers every kind of base, and RUNEWORDS' other twins go by the line", () => {
    const save = { uniques: [spirit(), spirit('Monarch')] };
    const filter = withKeepAll({ runeword: 'hidesell' }, spirit(), true);
    expect(act(filter, save, spirit())).toBe('pick');
    expect(act(filter, save, spirit('Monarch'))).toBe('pick');
    expect(act(withKeepAll(filter, spirit(), false), save, spirit('Monarch'))).toBe('hidesell');
    // A unique called as a runeword is (D2's Crescent Moon) is a key of its own.
    expect(keepsAll(filter, { rarity: 'unique', name: 'Spirit' })).toBe(false);
  });

  test('magic and rare drops, and the Codex, go by their lines as before', () => {
    const filter = withKeepAll({ magic: 'sell', rare: 'hide', codex: 'sell' }, unique('Harlequin Crest'), true);
    expect(lootAction(filter, { rarity: 'magic', type: 'ring', base: 'rin', name: 'Harlequin Crest' }, true)).toBe('sell');
    expect(lootAction(filter, { rarity: 'rare', type: 'ring', base: 'rin', name: 'Harlequin Crest' }, true)).toBe('hide');
    expect(lootAction(filter, { rarity: 'unique', type: 'quest', base: 'hcx', name: 'Harlequin Crest' }, true)).toBe('sell');
  });

  test('switched on and off: each key once, sorted, and none left leaves no keepAll', () => {
    let filter: LootFilter = { collected: 'sell' };
    filter = withKeepAll(filter, unique('The Stone of Jordan'), true);
    filter = withKeepAll(filter, unique('Harlequin Crest'), true);
    filter = withKeepAll(filter, unique('Harlequin Crest'), true);
    expect(filter.keepAll).toEqual(['Harlequin Crest', 'The Stone of Jordan']);
    filter = withKeepAll(withKeepAll(filter, unique('Harlequin Crest'), false), unique('The Stone of Jordan'), false);
    expect(filter).toEqual({ collected: 'sell' });
  });

  test('the save keeps a filter with only KEEPs; a preset keeps them and is still named', () => {
    const filter = withKeepAll({}, unique('Harlequin Crest'), true);
    expect(setAway(filter)).toBe(true);
    const sellMagic = stepPreset(stepPreset(filter));
    expect(presetName(sellMagic)).toBe('SELL MAGIC');
    expect(sellMagic.keepAll).toEqual(['Harlequin Crest']);
    expect(presetName({ ...filter })).toBe('OFF');
  });

  test('read strictly: strings alone, at most 64 letters, each once and sorted; never an odd value', () => {
    expect(readLootFilter({ collected: 'sell', keepAll: ['b', 'a', 'b', 7, '', 'x'.repeat(65), null] })).toEqual({ collected: 'sell', keepAll: ['a', 'b'] });
    expect(readLootFilter({ keepAll: 'Harlequin Crest' })).toBeUndefined();
    expect(readLootFilter({ keepAll: [] })).toBeUndefined();
    expect(readLootFilter({ keepAll: Array.from({ length: 3000 }, (_, i) => `k${i}`) })!.keepAll).toHaveLength(2000);
    expect(oddLootValues({ collected: 'sell', keepAll: ['Harlequin Crest'] })).toEqual([]);
  });

  test('kept on the save and carried by a save code; a save from before it reads as it did', async () => {
    const filter: LootFilter = { collected: 'hidesell', runeword: 'sell', keepAll: ["Mara's Kaleidoscope", 'runeword:Spirit'] };
    const save = freshSave();
    save.lootFilter = filter;
    localStorage.setItem(KEY, JSON.stringify(save));
    const kept = loadSave(CLS);
    expect(kept.lootFilter).toEqual(filter);
    const read = await readSaveCode(await saveCode(kept));
    expect('save' in read && read.save.lootFilter).toEqual(filter);
    const old = freshSave();
    old.lootFilter = { collected: 'sell' };
    localStorage.setItem(KEY, JSON.stringify(old));
    expect(loadSave(CLS).lootFilter).toEqual({ collected: 'sell' });
    localStorage.removeItem(KEY);
  });

  test('reads in Korean, Simplified and Traditional Chinese', () => {
    const texts = [KEEP_ALL_LABEL, KEEP_ALL_ON, ...Object.values(KEEP_ALL_OFF), ...Object.values(KEEP_ALL_CLICK)];
    for (const [table, check] of [
      [ko, untranslated],
      [zh, untranslatedChinese],
      [zhTW, untranslatedChinese],
    ] as const) {
      const translator = new Translator([table as Record<string, string>]);
      for (const text of texts) expect(check(translator, text), text).toBeNull();
    }
  });
});

describe('an online run with a card at KEEP: the page, the server and the replay agree', () => {
  test('the same filter on the game\'s copy and the server\'s save, and the replay\'s action is the one the server applied', async () => {
    const shako = unique('Harlequin Crest');
    const page = freshSave();
    page.uniques = [unique('Harlequin Crest')];
    page.lootFilter = { collected: 'hidesell' };
    const server = JSON.parse(JSON.stringify(page)) as Save;

    // The page: the card's press, as Game.ts keepAll builds it, through the command door's act on the game's copy.
    const filter = withKeepAll(page.lootFilter, shako, true);
    expect(commit(page, { kind: 'lootFilter', filter, seed: 1 }).ok).toBe(true);

    // The server: the action as sent, read strictly and applied to its own save.
    const sent = serverRules.readAction(JSON.parse(JSON.stringify({ kind: 'lootFilter', filter })));
    expect(sent).not.toBeNull();
    const applied = serverRules.apply(server as never, sent!, 7, 1_700_000_000_000);
    expect(applied.ok).toBe(true);
    const serverSave = (applied.ok ? applied.save : server) as unknown as Save;
    expect(await saveHash(serverSave)).toBe(await saveHash(page));

    // The replay: the run's log holds the press as plain data (Game.ts logCommand), played back by gameCall's
    // lootFilter, whose action the replay matches with the one the server applied by its read (Game.ts replayAct).
    const index: ItemIndex = { refOf: () => null, find: () => null };
    const logged = JSON.parse(JSON.stringify({ game: 'lootFilter', args: encodeArgs([filter], index) }));
    const [replayed] = decodeArgs(logged.args, index) as [LootFilter];
    expect(stableJson(readAction({ kind: 'lootFilter', filter: replayed }))).toBe(stableJson(readAction({ kind: 'lootFilter', filter })));
    const replay = JSON.parse(JSON.stringify(server)) as Save;
    replay.lootFilter = { collected: 'hidesell' };
    expect(commit(replay, { kind: 'lootFilter', filter: replayed, seed: 0 }).ok).toBe(true);
    expect(await saveHash(replay)).toBe(await saveHash(page));

    // And each keeps the twin it walks onto, where the line alone would have hidden and sold it.
    for (const save of [page, serverSave, replay]) expect(act(save.lootFilter!, save, unique('Harlequin Crest'))).toBe('pick');
    expect(act({ collected: 'hidesell' }, page, unique('Harlequin Crest'))).toBe('hidesell');
  });
});
