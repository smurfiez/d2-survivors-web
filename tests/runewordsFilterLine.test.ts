// The LOOT FILTER's RUNEWORDS line (HOR-4455): a runeword whose name the Uniques tab already keeps goes by its own line,
// no longer by IN MY COLLECTION, as runewords drop on random bases worth a look (HOR-4434). It defaults to PICK UP, so
// a filter set to sell kept uniques' twins stops selling runewords' unasked, and it has IN MY COLLECTION's five actions.
import { describe, expect, test } from 'vitest';
import { makeRuneword, makeUnique, uniqueList, type Item } from '../src/game/items.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { ACTION_NAMES, lineActions, LOOT_PRESETS, LOOT_RULES, lootAction, readLootFilter, RULE_NAMES, ruleAction, stepRule, withRule, type LootFilter } from '../src/game/lootFilter.ts';
import { keepUnique, keptOne } from '../src/game/uniquesTab.ts';
import type { Save } from '../src/game/meta.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';

const spirit = () => makeRuneword(RUNEWORDS.find((d) => d.name === 'Spirit')!, 'Crystal Sword', false, 60, 80);
const shako = () => makeUnique(uniqueList().find((u) => u.name === 'Harlequin Crest')!, 60, 80);
const saveKeeping = (...items: Item[]) => {
  const save = {} as Save;
  for (const item of items) expect(keepUnique(save, item)).toBe(null);
  return save;
};

describe('RUNEWORDS, a line of its own', () => {
  test("IN MY COLLECTION at SELL or HIDDEN no longer touches a kept runeword's twin; a kept unique's it still does", () => {
    const save = saveKeeping(spirit(), shako());
    expect(keptOne(save, spirit())).toBe(true);
    for (const action of ['hide', 'sell', 'better'] as const) {
      expect(lootAction({ collected: action }, spirit(), true, true), action).toBe('pick');
      expect(lootAction({ collected: action === 'better' ? 'sell' : action }, shako(), true, true), action).toBe(action === 'better' ? 'sell' : action);
    }
  });

  test('RUNEWORDS picks up, hides or sells a kept runeword\'s twin as it says, BETTER ONLY too; a runeword not kept is always picked up', () => {
    for (const action of lineActions('runeword')) {
      const filter = withRule({}, 'runeword', action);
      expect(lootAction(filter, spirit(), true, true, false), action).toBe(action === 'keep' ? 'pick' : action === 'better' ? 'sell' : action);
      expect(lootAction(filter, spirit(), true, true, true), action).toBe(action === 'better' ? 'pick' : action === 'keep' ? 'pick' : action);
      expect(lootAction(filter, spirit(), false, false), action).toBe('pick');
      // RUNEWORDS names no unique or set item.
      expect(lootAction(filter, shako(), true, true)).toBe('pick');
    }
    expect(lineActions('runeword')).toEqual(lineActions('collected'));
  });

  test('at PICK UP until set, after IN MY COLLECTION, in no preset; a save keeps it and an old save reads it at PICK UP', () => {
    expect(ruleAction({}, 'runeword')).toBe('pick');
    expect(LOOT_RULES.indexOf('runeword')).toBe(LOOT_RULES.indexOf('collected') + 1);
    for (const preset of LOOT_PRESETS) expect(preset.filter.runeword, preset.name).toBeUndefined();
    expect(readLootFilter({ runeword: 'better' })).toEqual({ runeword: 'better' });
    expect(readLootFilter({ collected: 'sell' })).toEqual({ collected: 'sell' } satisfies LootFilter);
    expect(ruleAction(stepRule({ runeword: 'hidesell' }, 'runeword'), 'runeword')).toBe('better');
  });

  test("its name in D2R's Korean", () => {
    expect(RULE_NAMES.runeword).toBe('RUNEWORDS');
    expect(new Translator([ko as Record<string, string>]).translate(RULE_NAMES.runeword)).toBe('룬어');
    expect(ACTION_NAMES.better).toBe('BETTER ONLY');
  });
});
