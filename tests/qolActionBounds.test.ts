// QoL suite #10/#11/#13: online action bounds for bulk rank purchases, grid sorting and Loot Filter v2 shapes, and
// SaveAction atomicity for `buyRank` count and `sortGrid` refusals.
import { describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import { gridItems, loadSave, POWER_UP_IDS, type Save } from '../src/game/meta.ts';
import { oddValues, readAction } from '../src/game/online/actionCheck.ts';
import { apply, type ActionBody, type SaveAction } from '../src/game/saveActions.ts';
import { stableJson } from '../online/src/saveHash.ts';
import { camp } from './saveActionPicks.ts';
import { CLS } from './saveScenarios.ts';

const fresh = (seed = 1): Save => camp(loadSave(CLS), seed);
let seedN = 1;
const act = (body: ActionBody): SaveAction => ({ ...body, seed: seedN++ });

describe('readAction bounds for QoL #10/#11', () => {
  test('buyRank keeps an optional integer count 1..999, omits 1, and rejects bad bounds', () => {
    const id = POWER_UP_IDS[0];
    expect(readAction({ kind: 'buyRank', id })).toEqual({ kind: 'buyRank', id });
    expect(readAction({ kind: 'buyRank', id, count: 1 })).toEqual({ kind: 'buyRank', id });
    expect(readAction({ kind: 'buyRank', id, count: 5 })).toEqual({ kind: 'buyRank', id, count: 5 });
    expect(readAction({ kind: 'buyRank', id, count: 999 })).toEqual({ kind: 'buyRank', id, count: 999 });
    for (const count of [0, -1, 1.5, 1000, NaN, Infinity, '5', null, []]) {
      expect(readAction({ kind: 'buyRank', id, count }), String(count)).toBeNull();
    }
  });

  test('sortGrid accepts every grid and mode and rejects missing or bogus fields', () => {
    for (const grid of ['inventory', 'charms', 'personal', 'shared1']) {
      for (const mode of ['sort', 'compact']) {
        expect(readAction({ kind: 'sortGrid', cls: CLS, grid, mode })).toEqual({ kind: 'sortGrid', cls: CLS, grid, mode });
      }
    }
    for (const raw of [
      { kind: 'sortGrid', cls: CLS, grid: 'nope', mode: 'sort' },
      { kind: 'sortGrid', cls: CLS, grid: 'inventory', mode: 'nope' },
      { kind: 'sortGrid', cls: 'nope', grid: 'inventory', mode: 'sort' },
      { kind: 'sortGrid', cls: CLS, grid: 'inventory' },
      { kind: 'sortGrid', cls: CLS, mode: 'sort' },
      { kind: 'sortGrid', cls: CLS, grid: null, mode: 'sort' },
      { kind: 'sortGrid', cls: CLS, grid: ['inventory'], mode: 'sort' },
    ]) {
      expect(readAction(raw), JSON.stringify(raw)).toBeNull();
    }
  });

  test('lootFilter v2 shapes survive readAction and oddValues stays quiet; malformed shapes are flagged', () => {
    const filter = { magic: 'sell', affixRules: ['skills2', 'mf30'], rollMin: 90, ethUpgrade: true, ethOnly: { collected: true }, keepAll: ['Shako'], sellAll: ['Gheed\'s Fortune'] };
    expect(readAction({ kind: 'lootFilter', filter })).toEqual({ kind: 'lootFilter', filter });
    expect(oddValues({ kind: 'lootFilter', filter })).toEqual([]);
    for (const bad of [
      { ethOnly: 'x' },
      { ethOnly: { collected: false } },
      { keepAll: 123 },
      { sellAll: {} },
      { keepAll: [''] },
      { ethUpgrade: 'sell' },
      { affixRules: 'pick' },
      { rollMin: 'hide' },
    ]) {
      expect(oddValues({ kind: 'lootFilter', filter: bad }), JSON.stringify(bad)).not.toEqual([]);
    }
  });
});

describe('SaveAction atomicity for QoL #10/#11', () => {
  const checkRefused = (save: Save, action: SaveAction, error: string) => {
    const before = stableJson(save);
    const r = apply(save, action);
    expect(r.ok, stableJson(action)).toBe(false);
    if (!r.ok) expect(r.error).toBe(error);
    expect(stableJson(save)).toBe(before);
  };

  test('buyRank refuses an invalid count with rule and changes nothing', () => {
    const save = fresh();
    for (const count of [0, -1, 1.5, 1000, NaN]) {
      checkRefused(save, act({ kind: 'buyRank', id: POWER_UP_IDS[0], count }), 'rule');
    }
  });

  test('buyRank with no gold refuses and leaves the save byte-for-byte unchanged', () => {
    const save = fresh();
    save.gold = 0;
    checkRefused(save, act({ kind: 'buyRank', id: POWER_UP_IDS[0], count: 5 }), 'gold');
    checkRefused(save, act({ kind: 'buyRank', id: POWER_UP_IDS[0] }), 'gold');
  });

  test('sortGrid refuses a busy hand before touching items, and is a no-op on an empty grid', () => {
    const save = fresh();
    const items = gridItems(save, CLS, 'inventory');
    expect(items.length).toBeGreaterThan(0);
    const clone: Save = structuredClone(save);
    clone.cursor = { item: structuredClone(items[0]!), cls: CLS as ClassName, from: { grid: 'inventory', x: 0, y: 0 } };
    checkRefused(clone, act({ kind: 'sortGrid', cls: CLS, grid: 'inventory', mode: 'sort' }), 'busy');
    // No cursor, empty Charms window: nothing to sort.
    checkRefused(save, act({ kind: 'sortGrid', cls: CLS, grid: 'charms', mode: 'compact' }), 'nothing');
  });

  test('sortGrid sorts without losing items or changing their ids, then refuses an already-sorted grid', () => {
    const save = fresh();
    const before = gridItems(save, CLS, 'inventory').map((item) => ({ id: item.id, rarity: item.rarity, type: item.type }));
    const sorted = apply(save, act({ kind: 'sortGrid', cls: CLS, grid: 'inventory', mode: 'sort' }));
    expect(sorted.ok).toBe(true);
    if (!sorted.ok) return;
    const after = gridItems(sorted.save, CLS, 'inventory');
    expect(after).toHaveLength(before.length);
    expect(after.map((item) => item.id).sort()).toEqual(before.map((item) => item.id).sort());
    const refused = apply(sorted.save, act({ kind: 'sortGrid', cls: CLS, grid: 'inventory', mode: 'sort' }));
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error).toBe('nothing');
  });
});
