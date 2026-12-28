// HOR-9330: a kept card's SELL on the stash's Uniques tab, KEEP's opposite (HOR-5272). A player who keeps ethereal
// uniques (ETHEREAL UNIQUES at ON) sold hundreds of Ethereal Edges by hand (a suggestion on Discord). A click turns KEEP on and off as before; a right-click (a finger's hold) sets
// SELL and clears it, and a click from SELL goes back to the line, never on to SELL. At SELL every twin of the item is sold
// whatever its line or ETHEREAL ONLY says. It's part of the filter (LootFilter.sellAll), so it reaches the save, a save
// code, the server (the lootFilter action) and a run's replay (the logged lootFilter command) as KEEP does.
import { describe, expect, test } from 'vitest';
import { decodeArgs, encodeArgs, type ItemIndex } from '../src/game/commands.ts';
import { isEthereal, makeRuneword, makeUnique, uniqueList, type Item } from '../src/game/items.ts';
import ko from '../src/game/lang/ko.json';
import zh from '../src/game/lang/zh.json';
import zhTW from '../src/game/lang/zh-TW.json';
import { untranslated, untranslatedChinese } from '../src/game/lang/coverage.ts';
import { Translator } from '../src/game/lang/translate.ts';
import {
  filtering,
  keepsAll,
  lootAction,
  clickedTwinChoice,
  heldTwinChoice,
  OFF_SELLING_HINT,
  oddLootValues,
  presetHint,
  presetName,
  readLootFilter,
  SELL_ALL_CLICK,
  SELL_ALL_LABEL,
  SELL_ALL_ON,
  sellsAll,
  setAway,
  stepPreset,
  twinChoice,
  withEthOnly,
  withKeepAll,
  withTwinChoice,
  type LootFilter,
} from '../src/game/lootFilter.ts';
import { loadSave, readSaveCode, saveCode, type Save } from '../src/game/meta.ts';
import { readAction } from '../src/game/online/actionCheck.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { commit } from '../src/game/saveActions.ts';
import { keptOne } from '../src/game/uniquesTab.ts';
import { saveHash, stableJson } from '../online/src/saveHash.ts';

const CLS = 'sorceress' as const;
const KEY = 'd2-survivors/save/v1';
const unique = (name: string) => makeUnique(uniqueList().find((u) => u.name === name)!, 60, 80);
const spirit = (base = 'Crystal Sword') => makeRuneword(RUNEWORDS.find((d) => d.name === 'Spirit')!, base, false, 60, 80);
/** What the filter does with `item`, as Game.ts loot asks it: kept when one of its name lies on the tab, ethereal by items.ts. */
const act = (filter: LootFilter, save: Pick<Save, 'uniques'>, item: Item, better = false) => lootAction(filter, item, true, keptOne(save, item), better, isEthereal(item));

function freshSave(): Save {
  localStorage.removeItem(KEY);
  return loadSave(CLS);
}

describe('SELL on a kept card (lootFilter.ts sellAll, HOR-9330)', () => {
  test('Ethereal Edge is sold with ETHEREAL UNIQUES on, the other ethereal uniques still picked up', () => {
    const edge = unique('Ethereal Edge');
    const cleaver = unique('Death Cleaver');
    expect(isEthereal(edge)).toBe(true);
    const save = { uniques: [unique('Ethereal Edge'), unique('Death Cleaver')] };
    const eth = withEthOnly({ collected: 'sell' }, 'collected', true);
    expect(act(eth, save, edge)).toBe('pick');
    const filter = withTwinChoice(eth, edge, 'sell');
    expect(act(filter, save, edge)).toBe('sell');
    // An ethereal Death Cleaver, the player's chase drop, still picked up by ETHEREAL UNIQUES.
    expect(lootAction(filter, cleaver, true, keptOne(save, cleaver), false, true)).toBe('pick');
  });

  test('SELL overrides every action of its line, PICK UP and KEEP too', () => {
    const shako = unique('Harlequin Crest');
    const save = { uniques: [unique('Harlequin Crest')] };
    for (const action of ['pick', 'keep', 'hide', 'sell', 'hidesell', 'better'] as const) {
      const filter = withTwinChoice({ collected: action }, shako, 'sell');
      expect(act(filter, save, shako), action).toBe('sell');
      expect(act(filter, save, shako, true), action).toBe('sell');
    }
  });

  test('a filter with only a SELL filters, so Game.ts loot asks it', () => {
    expect(filtering({})).toBe(false);
    expect(filtering(withTwinChoice({}, unique('Harlequin Crest'), 'sell'))).toBe(true);
  });

  test('one not yet kept on the tab is still picked up, so the card never empties for good', () => {
    const filter = withTwinChoice({}, unique('Harlequin Crest'), 'sell');
    expect(act(filter, { uniques: [] }, unique('Harlequin Crest'))).toBe('pick');
  });

  test("a runeword's SELL covers every kind of base kept; KEEP still wins; at its line, the line decides", () => {
    const save = { uniques: [spirit(), spirit('Monarch')] };
    const sell = withTwinChoice({ runeword: 'pick' }, spirit(), 'sell');
    expect(act(sell, save, spirit())).toBe('sell');
    expect(act(sell, save, spirit('Monarch'))).toBe('sell');
    const keep = withTwinChoice(sell, spirit(), 'keep');
    expect(keep.sellAll).toBeUndefined();
    expect(act(withTwinChoice({ runeword: 'hidesell' }, spirit(), 'keep'), save, spirit())).toBe('pick');
    expect(act(withTwinChoice(sell, spirit(), 'line'), save, spirit())).toBe('pick');
    expect(act(withTwinChoice({ runeword: 'hidesell' }, spirit(), 'line'), save, spirit())).toBe('hidesell');
    // A unique called as a runeword is (D2's Crescent Moon) is a key of its own.
    expect(sellsAll(sell, { rarity: 'unique', name: 'Spirit' })).toBe(false);
  });

  test('a click turns KEEP on and off as before, never on to SELL; from SELL it goes back to the line', () => {
    const shako = unique('Harlequin Crest');
    let filter: LootFilter = { collected: 'sell' };
    const seen = [twinChoice(filter, shako)];
    for (let i = 0; i < 4; i++) {
      filter = withTwinChoice(filter, shako, clickedTwinChoice(filter, shako));
      seen.push(twinChoice(filter, shako));
    }
    expect(seen).toEqual(['line', 'keep', 'line', 'keep', 'line']);
    expect(filter).toEqual({ collected: 'sell' });
    // The old habit: a click on a white KEEP turns it off, to the line, never to SELL.
    expect(clickedTwinChoice(withKeepAll({}, shako, true), shako)).toBe('line');
    expect(clickedTwinChoice(withTwinChoice({}, shako, 'sell'), shako)).toBe('line');
  });

  test('a right-click (a long press) sets SELL from the line or KEEP and clears it; a chase charm has no SELL', () => {
    const shako = unique('Harlequin Crest');
    const line: LootFilter = { collected: 'sell' };
    expect(heldTwinChoice(line, shako)).toBe('sell');
    const sell = withTwinChoice(line, shako, heldTwinChoice(line, shako)!);
    expect(twinChoice(sell, shako)).toBe('sell');
    expect(withTwinChoice(sell, shako, heldTwinChoice(sell, shako)!)).toEqual(line);
    const keep = withKeepAll(line, shako, true);
    expect(heldTwinChoice(keep, shako)).toBe('sell');
    expect(withTwinChoice(keep, shako, 'sell')).toEqual({ collected: 'sell', sellAll: ['Harlequin Crest'] });
    expect(heldTwinChoice(line, { rarity: 'unique', name: 'Annihilus' })).toBeNull();
    // Set by hand anyway (an edited save), Annihilus is still picked up.
    const anni = withTwinChoice({ collected: 'sell' }, { rarity: 'unique', name: 'Annihilus' }, 'sell');
    expect(lootAction(anni, { rarity: 'unique', type: 'charm', base: 'cm1', name: 'Annihilus' }, true, true)).toBe('pick');
  });

  test('one choice for each item: KEEP and SELL never hold the same key, as set or as read', () => {
    const shako = unique('Harlequin Crest');
    const soj = unique('The Stone of Jordan');
    let filter = withTwinChoice({}, shako, 'sell');
    filter = withKeepAll(filter, shako, true);
    expect(filter).toEqual({ keepAll: ['Harlequin Crest'] });
    filter = withTwinChoice(withTwinChoice(filter, soj, 'sell'), shako, 'sell');
    expect(filter).toEqual({ sellAll: ['Harlequin Crest', 'The Stone of Jordan'] });
    expect(keepsAll(filter, shako)).toBe(false);
    expect(readLootFilter({ keepAll: ['a'], sellAll: ['a', 'b'] })).toEqual({ keepAll: ['a'], sellAll: ['b'] });
  });

  test('read strictly as KEEP ALL is; never an odd value', () => {
    expect(readLootFilter({ collected: 'sell', sellAll: ['b', 'a', 'b', 7, '', 'x'.repeat(65), null] })).toEqual({ collected: 'sell', sellAll: ['a', 'b'] });
    expect(readLootFilter({ sellAll: 'Ethereal Edge' })).toBeUndefined();
    expect(readLootFilter({ sellAll: [] })).toBeUndefined();
    expect(readLootFilter({ sellAll: Array.from({ length: 3000 }, (_, i) => `k${i}`) })!.sellAll).toHaveLength(2000);
    expect(oddLootValues({ collected: 'sell', sellAll: ['Ethereal Edge'] })).toEqual([]);
  });

  test('the save keeps a filter with only SELLs; a preset keeps them and is still named', () => {
    const filter = withTwinChoice({}, unique('Ethereal Edge'), 'sell');
    expect(setAway(filter)).toBe(true);
    const sellMagic = stepPreset(stepPreset(filter));
    expect(presetName(sellMagic)).toBe('SELL MAGIC');
    expect(sellMagic.sellAll).toEqual(['Ethereal Edge']);
    expect(presetName(filter)).toBe('OFF');
  });

  test("OFF's hint is true while a card is at SELL: not everything is picked up", () => {
    expect(presetHint({})).toBe('Picks up everything, as D2 does');
    expect(presetHint(withKeepAll({}, unique('Harlequin Crest'), true))).toBe('Picks up everything, as D2 does');
    const selling = withTwinChoice({}, unique('Ethereal Edge'), 'sell');
    expect(presetHint(selling)).toBe(OFF_SELLING_HINT);
    expect(presetHint({ ...selling, magic: 'sell' })).toBe('Sells magic items except charms and jewels as you pick them up');
    expect(presetHint({ collected: 'better' })).toBeNull();
  });

  test('kept on the save and carried by a save code; a save from before it reads unchanged', async () => {
    const filter: LootFilter = { collected: 'sell', ethOnly: { collected: true }, keepAll: ['runeword:Spirit'], sellAll: ['Ethereal Edge'] };
    const save = freshSave();
    save.lootFilter = filter;
    localStorage.setItem(KEY, JSON.stringify(save));
    const kept = loadSave(CLS);
    expect(kept.lootFilter).toEqual(filter);
    const read = await readSaveCode(await saveCode(kept));
    expect('save' in read && read.save.lootFilter).toEqual(filter);
    // A save from before SELL: its KEEPs and lines as they were, no sellAll, every twin by its line.
    const old = freshSave();
    old.lootFilter = { collected: 'hidesell', ethOnly: { collected: true }, keepAll: ["Mara's Kaleidoscope"] };
    localStorage.setItem(KEY, JSON.stringify(old));
    const loaded = loadSave(CLS);
    expect(loaded.lootFilter).toEqual({ collected: 'hidesell', ethOnly: { collected: true }, keepAll: ["Mara's Kaleidoscope"] });
    expect(loaded.lootFilter!.sellAll).toBeUndefined();
    localStorage.removeItem(KEY);
  });

  test('reads in Korean, Simplified and Traditional Chinese', () => {
    for (const [table, check] of [
      [ko, untranslated],
      [zh, untranslatedChinese],
      [zhTW, untranslatedChinese],
    ] as const) {
      const translator = new Translator([table as Record<string, string>]);
      for (const text of [SELL_ALL_LABEL, SELL_ALL_ON, ...Object.values(SELL_ALL_CLICK), OFF_SELLING_HINT]) expect(check(translator, text), text).toBeNull();
    }
  });
});

describe('an online run with a card at SELL: the page, the server and the replay agree', () => {
  test("the same filter on the game's copy and the server's save, and the replay's action is the one the server applied", async () => {
    const edge = unique('Ethereal Edge');
    const page = freshSave();
    page.uniques = [unique('Ethereal Edge')];
    page.lootFilter = { collected: 'sell', ethOnly: { collected: true } };
    const server = JSON.parse(JSON.stringify(page)) as Save;

    // The page: the card's right-click, as Game.ts keepAll applies it, through the command door.
    const filter = withTwinChoice(page.lootFilter, edge, heldTwinChoice(page.lootFilter, edge)!);
    expect(filter.sellAll).toEqual(['Ethereal Edge']);
    expect(commit(page, { kind: 'lootFilter', filter, seed: 1 }).ok).toBe(true);

    // The server: the action as sent, read strictly and applied to its own save.
    const sent = serverRules.readAction(JSON.parse(JSON.stringify({ kind: 'lootFilter', filter })));
    expect(sent).not.toBeNull();
    const applied = serverRules.apply(server as never, sent!, 7, 1_700_000_000_000);
    expect(applied.ok).toBe(true);
    const serverSave = (applied.ok ? applied.save : server) as unknown as Save;
    expect(await saveHash(serverSave)).toBe(await saveHash(page));

    // The replay: the logged command as plain data, played back, read as the server read it.
    const index: ItemIndex = { refOf: () => null, find: () => null };
    const logged = JSON.parse(JSON.stringify({ game: 'lootFilter', args: encodeArgs([filter], index) }));
    const [replayed] = decodeArgs(logged.args, index) as [LootFilter];
    expect(stableJson(readAction({ kind: 'lootFilter', filter: replayed }))).toBe(stableJson(readAction({ kind: 'lootFilter', filter })));
    const replay = JSON.parse(JSON.stringify(server)) as Save;
    replay.lootFilter = { collected: 'sell', ethOnly: { collected: true } };
    expect(commit(replay, { kind: 'lootFilter', filter: replayed, seed: 0 }).ok).toBe(true);
    expect(await saveHash(replay)).toBe(await saveHash(page));

    // And each sells the Ethereal Edge it walks onto, where ETHEREAL UNIQUES alone would have picked it up.
    for (const save of [page, serverSave, replay]) expect(act(save.lootFilter!, save, unique('Ethereal Edge'))).toBe('sell');
    expect(act({ collected: 'sell', ethOnly: { collected: true } }, page, unique('Ethereal Edge'))).toBe('pick');
  });
});
