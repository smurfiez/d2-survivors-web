// HOR-3533: a gamble sold straight back to Charsi paid. Her gamble's price goes by the hero's level, while the item it
// turns out to be is priced by its Terror tier (HOR-3051) and she pays more for it with each Sell Price rank: at Terror
// 60 with 24 ranks a ring sold for more than it cost. As no D2 vendor pays more than she asked, a gambled or imbued
// item never sells for more than it cost, on any tier and with every rank there is; one read back from a save neither.
import { describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/index.ts';
import { readItem, sellPrice } from '../src/game/items.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import { charsiPays, gambleFor, gambleLevel, gambleOn, gamblePrice, imbueCost, imbueFor, imbueOn, loadSave, MAX_EXTRA_RANKS, type Save } from '../src/game/meta.ts';
import { openTerror, terrorOf } from '../src/game/terror.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';

function terrorSave(cls: ClassName, tier: number, extra: number): Save {
  localStorage.clear();
  const save = loadSave(cls);
  save.unlocked = { [cls]: 'hell' };
  save.bestTimes = { normal: 1800, nightmare: 1800, hell: 1800 };
  save.gold = 1e12;
  save.ranks = { sellPrice: 5 };
  save.extraRanks = { sellPrice: extra };
  if (tier > 0) {
    openTerror(save, cls);
    const record = terrorOf(save, cls)!;
    record.best = record.cleared = tier;
    record.open = tier + 1;
  }
  return save;
}

describe('a gamble sold back to Charsi (HOR-3533)', () => {
  test('sells for no more than it cost, on any tier and with every Sell Price rank', () => {
    useItemStats(ITEM_STATS);
    seedRandom(3533);
    let capped = 0;
    for (const tier of [0, 10, 60, 200])
      for (const extra of [0, 19, MAX_EXTRA_RANKS]) {
        const save = terrorSave('paladin', tier, extra);
        const { clvl } = gambleLevel(save, 'paladin');
        for (const offered of gambleFor(save, 'paladin'))
          for (let i = 0; i < 5; i++) {
            const cost = gamblePrice(offered, clvl);
            const item = gambleOn(save, 'paladin', offered, cost);
            expect(item.paid).toBe(cost);
            expect(charsiPays(save, item)).toBeLessThanOrEqual(cost);
            if (charsiPays(save, item) === cost) capped++;
          }
        // An Imbue too, paid for with gold.
        const cost = imbueCost(save, 'paladin', imbueFor(save, 'paladin'));
        const imbued = imbueOn(save, 'paladin')!;
        expect(imbued.paid).toBe(cost);
        expect(charsiPays(save, imbued)).toBeLessThanOrEqual(cost);
      }
    // The report's case did happen: some sold for their cost and no more, where they'd have sold for more.
    expect(capped).toBeGreaterThan(0);
    useItemStats(null);
  });

  test("the player's Terror 60 ring with 5 + 19 ranks: once over its cost, now its cost", () => {
    useItemStats(ITEM_STATS);
    seedRandom(60);
    const save = terrorSave('paladin', 60, 19);
    const ring = gambleFor(save, 'paladin').find((item) => item.type === 'ring')!;
    const cost = gamblePrice(ring, gambleLevel(save, 'paladin').clvl);
    const item = gambleOn(save, 'paladin', ring, cost);
    // What her ranks make of its price alone.
    expect(Math.round(sellPrice(item) * 3.4)).toBeGreaterThan(cost);
    expect(charsiPays(save, item)).toBe(cost);
    useItemStats(null);
  });

  test('what it cost is kept with it in the save, and nothing else is read as a cost', () => {
    useItemStats(ITEM_STATS);
    seedRandom(3534);
    const save = terrorSave('paladin', 60, 19);
    const ring = gambleFor(save, 'paladin').find((item) => item.type === 'ring')!;
    const item = gambleOn(save, 'paladin', ring, 1560);
    const back = readItem(JSON.parse(JSON.stringify(item)))!;
    expect(back.paid).toBe(1560);
    expect(charsiPays(save, back)).toBe(1560);
    for (const paid of [-1, 1.5, '1560', Infinity]) expect(readItem({ ...JSON.parse(JSON.stringify(item)), paid })!.paid).toBeUndefined();
    useItemStats(null);
  });
});
