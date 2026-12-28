// HOR-9480, the owner, 16 Dec: in a game with D2R's Warlock the Hellfire Torch rolls his class too (itemStats.ts
// classSkillMax: randclassskill's 0-6 reaches 7). A Torch rolled before, among the seven, still reads as what its roll
// made: rollMatches rolls it again with the pools put aside (withoutWarlockPools), as the game before rolled it.
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { makeUberCharm, rollMatches, type Item } from '../src/game/items.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import { withoutWarlockPools } from '../src/game/classes/warlockInstalled.ts';
import { ITEM_STATS, WITH_STAFF_MODS } from './fixtures.ts';

vi.hoisted(() => void (process.env.D2S_WARLOCK = '1'));

// D2's row (uniqueitems.txt, as extracted): +3 to a random class's skills, 0-6.
const TORCH = {
  level: 75,
  props: [
    { stats: [{ stat: 'item_addclassskills', func: 36, val: 3 }], min: 0, max: 6 },
    { stats: [{ stat: 'strength', func: 1 }, { stat: 'energy', func: 3 }, { stat: 'dexterity', func: 3 }, { stat: 'vitality', func: 3 }], min: 10, max: 20 },
    { stats: [{ stat: 'fireresist', func: 1 }, { stat: 'lightresist', func: 3 }, { stat: 'coldresist', func: 3 }, { stat: 'poisonresist', func: 3 }], min: 10, max: 20 },
    { stats: [{ stat: 'item_lightradius', func: 1 }], min: 8, max: 8 },
  ],
};

const classOf = (item: Item) => item.stats?.find((s) => s.stat === 'item_addclassskills')?.param;

afterAll(() => useItemStats(null));
beforeEach(() => {
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
  useItemStats({ ...WITH_STAFF_MODS, uniques: { ...ITEM_STATS.uniques, 'Hellfire Torch': TORCH } } as typeof WITH_STAFF_MODS);
});

test("the Torch rolls the Warlock's skills too, and each is what its roll made", () => {
  const torches = Array.from({ length: 160 }, () => makeUberCharm('Hellfire Torch', 110));
  const classes = new Set(torches.map(classOf));
  expect([...classes].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  for (const torch of torches) expect(rollMatches(torch)).toBe(true);
}, 30_000);

test('a Torch rolled before he could be its class is still legit, and an edited one is not, but for the class its seed rolls now', () => {
  const old = Array.from({ length: 160 }, () => withoutWarlockPools(() => makeUberCharm('Hellfire Torch', 110)));
  expect(old.some((torch) => classOf(torch) === 7)).toBe(false);
  for (const torch of old) expect(rollMatches(torch)).toBe(true);
  // A Torch's seed gives two classes it may carry: the seven's (rolled before) and the eight's (rolled now). Of the
  // eight classes written on it, those two read legit and no other.
  for (const torch of old.slice(0, 40)) {
    const legit = [0, 1, 2, 3, 4, 5, 6, 7].filter((param) => {
      const edited = structuredClone(torch);
      edited.stats = edited.stats!.map((s) => (s.stat === 'item_addclassskills' ? { ...s, param } : s));
      return rollMatches(edited);
    });
    expect(legit).toContain(classOf(torch));
    expect(legit.length).toBeLessThanOrEqual(2);
  }
}, 30_000);
