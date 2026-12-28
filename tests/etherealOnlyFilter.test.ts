// HOR-6684: the loot filter's ETHEREAL ONLY, a switch under IN MY COLLECTION and under RUNEWORDS. On, the line's action
// takes only the non-ethereal twins of a kept item, and an ethereal one (items.ts isEthereal: a runeword that rolled
// ethereal, or one of D2's four always-ethereal uniques) is always picked up. Off, the line works as before. Kept on the
// save and carried by a save code; a save from before it reads with it off.
import { describe, expect, test, vi } from 'vitest';
import type { Context } from '../src/game/frontend/screens.ts';
import { isEthereal, makeRuneword, makeUnique, uniqueList, type Item } from '../src/game/items.ts';
import ko from '../src/game/lang/ko.json';
import { untranslated } from '../src/game/lang/coverage.ts';
import { Translator } from '../src/game/lang/translate.ts';
import { ETH_ONLY_NAMES, ethOnly, lineActions, lootAction, presetName, readLootFilter, setAway, withEthOnly, withRule, type LootFilter } from '../src/game/lootFilter.ts';
import { loadSave, readSaveCode, saveCode, type Save } from '../src/game/meta.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';

const spirit = (ethereal: boolean) => makeRuneword(RUNEWORDS.find((d) => d.name === 'Spirit')!, 'Crystal Sword', ethereal, 60, 80);
const unique = (name: string) => makeUnique(uniqueList().find((u) => u.name === name)!, 60, 80);
/** What the filter does with a kept twin, as Game.ts asks it: ethereal by items.ts isEthereal. */
const act = (filter: LootFilter, item: Item, better = false) => lootAction(filter, item, true, true, better, isEthereal(item));

describe('ETHEREAL ONLY', () => {
  test('the ethereal ones are ethereal by the one helper, their twins not', () => {
    expect(isEthereal(spirit(true))).toBe(true);
    expect(isEthereal(spirit(false))).toBe(false);
    expect(isEthereal(unique('Ghostflame'))).toBe(true);
    expect(isEthereal(unique('Harlequin Crest'))).toBe(false);
  });

  test('on RUNEWORDS, an ethereal runeword is picked up while its twin is hidden or sold as the line says', () => {
    for (const action of lineActions('runeword')) {
      const filter = withEthOnly(withRule({}, 'runeword', action), 'runeword', true);
      expect(act(filter, spirit(true)), action).toBe('pick');
      expect(act(filter, spirit(true), true), action).toBe('pick');
      expect(act(filter, spirit(false)), action).toBe(action === 'keep' ? 'pick' : action === 'better' ? 'sell' : action);
    }
  });

  test('on IN MY COLLECTION, an ethereal unique is picked up while a plain one is hidden or sold', () => {
    for (const action of ['hide', 'sell', 'hidesell', 'better'] as const) {
      const filter = withEthOnly({ collected: action }, 'collected', true);
      expect(act(filter, unique('Ghostflame')), action).toBe('pick');
      expect(act(filter, unique('Harlequin Crest')), action).toBe(action === 'better' ? 'sell' : action);
    }
  });

  test('each switch is its own line: RUNEWORDS\' leaves uniques alone, and IN MY COLLECTION\'s runewords', () => {
    const filter = withEthOnly({ collected: 'sell', runeword: 'sell' }, 'runeword', true);
    expect(act(filter, spirit(true))).toBe('pick');
    expect(act(filter, unique('Ghostflame'))).toBe('sell');
    const other = withEthOnly({ collected: 'sell', runeword: 'sell' }, 'collected', true);
    expect(act(other, unique('Ghostflame'))).toBe('pick');
    expect(act(other, spirit(true))).toBe('sell');
  });

  test('off, nothing changes: an ethereal twin goes as its line says, and one not kept is always picked up', () => {
    for (const action of lineActions('runeword')) {
      const filter = withRule({}, 'runeword', action);
      expect(act(filter, spirit(true)), action).toBe(act(filter, spirit(false)));
      expect(lootAction(filter, spirit(true), true, false, false, true)).toBe('pick');
    }
    expect(act({ collected: 'sell' }, unique('Ghostflame'))).toBe('sell');
    expect(ethOnly({}, 'collected')).toBe(false);
  });

  test('set alone it is kept on the save; on, the filter is CUSTOM; off again, it leaves nothing', () => {
    const on = withEthOnly({}, 'runeword', true);
    expect(on).toEqual({ ethOnly: { runeword: true } });
    expect(setAway(on)).toBe(true);
    expect(presetName(withEthOnly({ magic: 'hide' }, 'collected', true))).toBe('CUSTOM');
    expect(presetName({ magic: 'hide' })).toBe('HIDE MAGIC');
    expect(withEthOnly(on, 'runeword', false)).toEqual({});
  });

  test('a save reads it where true on a line that has it; an old save reads with it off', () => {
    expect(readLootFilter({ runeword: 'sell', ethOnly: { runeword: true, collected: true } })).toEqual({ runeword: 'sell', ethOnly: { runeword: true, collected: true } });
    expect(readLootFilter({ runeword: 'sell', ethOnly: { magic: true, collected: 'yes' } })).toEqual({ runeword: 'sell' });
    expect(readLootFilter({ runeword: 'sell', ethOnly: 'all' })).toEqual({ runeword: 'sell' });
    expect(readLootFilter({ collected: 'hide' })).toEqual({ collected: 'hide' });
  });

  test('kept on the save and carried by a save code', async () => {
    const save = (): Save => ({ version: 10, gold: 0, ranks: {}, bestTimes: { normal: 0, nightmare: 0, hell: 0 }, unlocked: {}, stashTabs: {}, inventoryByClass: {}, equippedByClass: {}, stockByClass: {}, gambleByClass: {} });
    const store = (raw: object) => localStorage.setItem('d2-survivors/save/v1', JSON.stringify(raw));
    localStorage.clear();
    const filter: LootFilter = { collected: 'sell', runeword: 'hidesell', ethOnly: { collected: true, runeword: true } };
    store({ ...save(), lootFilter: filter });
    const kept = loadSave('amazon');
    expect(kept.lootFilter).toEqual(filter);
    const read = await readSaveCode(await saveCode(kept));
    expect('save' in read && read.save.lootFilter).toEqual(filter);
    localStorage.clear();
    store({ ...save(), lootFilter: { runeword: 'sell' } });
    expect(loadSave('amazon').lootFilter).toEqual({ runeword: 'sell' });
  });

  test('the panel has it under its line, ON or OFF, either key or a tap flipping it', async () => {
    vi.stubGlobal('window', globalThis);
    const { lootFilterScreen } = await import('../src/game/frontend/lootFilterScreen.ts');
    const targets: { label: string; x: number; y: number; width: number; height: number }[] = [];
    const surface = {
      view: { portrait: false, x: 0, y: 0, width: 800, height: 600, scale: 1, top: 0, bottom: 600 },
      text: (text: string) => ({ width: text.length * 8, height: 16 }),
      printFit: () => {},
      picture: () => {},
      color: () => [0, 0, 0],
      target: (label: string, x: number, y: number, width: number, height: number) => targets.push({ label, x, y, width, height }),
    };
    const g = { drawImage: () => {}, fillRect: () => {}, fillStyle: '' } as unknown as CanvasRenderingContext2D;
    let filter: LootFilter = { runeword: 'sell' };
    const c = { surface, manifest: {}, lootFilter: { get: () => filter, set: (next: LootFilter) => (filter = next) } } as unknown as Context;
    const panel = lootFilterScreen(c, () => {}, true);
    panel.draw(g, 0);
    const labels = targets.map((t) => t.label);
    expect(labels[labels.indexOf('IN MY COLLECTION') + 1]).toBe(ETH_ONLY_NAMES.collected);
    expect(labels[labels.indexOf('RUNEWORDS') + 1]).toBe(ETH_ONLY_NAMES.runeword);
    // RUNEWORDS' switch.
    const target = targets.find((t) => t.label === ETH_ONLY_NAMES.runeword)!;
    panel.pointerDown!(target.x + target.width / 2, target.y + target.height / 2, 0);
    expect(filter).toEqual({ runeword: 'sell', ethOnly: { runeword: true } });
    panel.key!({ code: 'ArrowLeft' } as KeyboardEvent, 0);
    expect(filter).toEqual({ runeword: 'sell' });
  });

  test('reads in Korean', () => {
    const korean = new Translator([ko as Record<string, string>]);
    for (const text of [...Object.values(ETH_ONLY_NAMES), 'ON', 'OFF', 'At ON, ethereal copies are always picked up and the line above acts on the rest']) expect(untranslated(korean, text), text).toBeNull();
  });
});
