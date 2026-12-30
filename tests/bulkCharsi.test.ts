import { describe, expect, test } from 'vitest';
import {
  buyRanks,
  extraRankCost,
  MAX_BULK_RANKS,
  MAX_EXTRA_RANKS,
  maxAffordableRanks,
  nextRankCost,
  POWER_UPS,
  powerUpCost,
  ranksCost,
  type Save,
} from '../src/game/meta.ts';

const save = (changes: Partial<Save> = {}): Save => ({
  version: 8,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: {},
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  ...changes,
});
const snapshot = (s: Save) => JSON.stringify(s);
const sum = (costs: number[]) => costs.reduce((a, b) => a + b, 0);

describe('bulk Charsi ranks', () => {
  test('prices normal ranks without mutating the save, and buys them for the quoted cost', () => {
    const s = save({ gold: 1_000_000 });
    const before = snapshot(s);
    const expected = sum([0, 1, 2].map((r) => powerUpCost('goldFind', r)));
    const quote = ranksCost(s, 'goldFind', 3);
    expect(quote).toEqual({ count: 3, cost: expected });
    expect(snapshot(s)).toBe(before);
    const result = buyRanks(s, 'goldFind', 3);
    expect(result).toEqual({ bought: 3, spent: quote.cost });
    expect(s.ranks.goldFind).toBe(3);
    expect(s.extraRanks).toBeUndefined();
    expect(s.gold).toBe(1_000_000 - quote.cost);
  });

  test('exact gold boundary: buys what the gold covers and refuses what it does not', () => {
    const costs = [0, 1, 2].map((r) => powerUpCost('goldFind', r));
    const total = sum(costs);

    const exact = save({ gold: total });
    const before = snapshot(exact);
    expect(ranksCost(exact, 'goldFind', 3)).toEqual({ count: 3, cost: total });
    expect(maxAffordableRanks(exact, 'goldFind')).toEqual({ count: 3, cost: total });
    expect(snapshot(exact)).toBe(before);
    expect(buyRanks(exact, 'goldFind', 3)).toEqual({ bought: 3, spent: total });
    expect(exact.ranks.goldFind).toBe(3);
    expect(exact.gold).toBe(0);

    const oneShort = save({ gold: total - 1 });
    expect(maxAffordableRanks(oneShort, 'goldFind')).toEqual({ count: 2, cost: sum(costs.slice(0, 2)) });
    expect(buyRanks(oneShort, 'goldFind', 3)).toEqual({ bought: 2, spent: sum(costs.slice(0, 2)) });
    expect(oneShort.ranks.goldFind).toBe(2);
    expect(oneShort.gold).toBe(costs[2] - 1);

    const broke = save({ gold: costs[0] - 1 });
    const brokeBefore = snapshot(broke);
    expect(ranksCost(broke, 'goldFind', 3)).toEqual({ count: 3, cost: total });
    expect(maxAffordableRanks(broke, 'goldFind')).toEqual({ count: 0, cost: 0 });
    expect(buyRanks(broke, 'goldFind', 3)).toEqual({ bought: 0, spent: 0 });
    expect(snapshot(broke)).toBe(brokeBefore);
  });

  test('crossing from maxRank into endless ranks', () => {
    const costs = [
      powerUpCost('goldFind', 8),
      powerUpCost('goldFind', 9),
      extraRankCost('goldFind', 1),
      extraRankCost('goldFind', 2),
    ];
    const total = sum(costs);
    const s = save({ gold: total, ranks: { goldFind: 8 } });
    const before = snapshot(s);
    expect(ranksCost(s, 'goldFind', 4)).toEqual({ count: 4, cost: total });
    expect(maxAffordableRanks(s, 'goldFind')).toEqual({ count: 4, cost: total });
    expect(snapshot(s)).toBe(before);
    expect(buyRanks(s, 'goldFind', 4)).toEqual({ bought: 4, spent: total });
    expect(s.ranks.goldFind).toBe(10);
    expect(s.extraRanks).toEqual({ goldFind: 2 });
    expect(s.gold).toBe(0);
  });

  test('stops at MAX_EXTRA_RANKS = 999', () => {
    const near = save({ ranks: { goldFind: 10 }, extraRanks: { goldFind: MAX_EXTRA_RANKS - 2 } });
    const before = snapshot(near);
    const tail = sum([extraRankCost('goldFind', MAX_EXTRA_RANKS - 1), extraRankCost('goldFind', MAX_EXTRA_RANKS)]);
    expect(ranksCost(near, 'goldFind', MAX_BULK_RANKS)).toEqual({ count: 2, cost: tail });
    expect(snapshot(near)).toBe(before);

    near.gold = tail;
    expect(buyRanks(near, 'goldFind', 10)).toEqual({ bought: 2, spent: tail });
    expect(near.extraRanks).toEqual({ goldFind: MAX_EXTRA_RANKS });
    expect(near.gold).toBe(0);

    const done = snapshot(near);
    expect(nextRankCost(near, 'goldFind')).toBeNull();
    expect(ranksCost(near, 'goldFind', 10)).toEqual({ count: 0, cost: 0 });
    expect(maxAffordableRanks(near, 'goldFind')).toEqual({ count: 0, cost: 0 });
    expect(buyRanks(near, 'goldFind', 10)).toEqual({ bought: 0, spent: 0 });
    expect(snapshot(near)).toBe(done);
  });

  test('caps a bulk quote at MAX_BULK_RANKS and rejects invalid counts', () => {
    const endless = save({ ranks: { goldFind: 10 } });
    expect(ranksCost(endless, 'goldFind', MAX_BULK_RANKS).count).toBe(MAX_BULK_RANKS);
    expect(ranksCost(endless, 'goldFind', MAX_BULK_RANKS + 5).count).toBe(MAX_BULK_RANKS);

    const s = save({ gold: 1_000_000, ranks: { goldFind: 2 } });
    const before = snapshot(s);
    for (const bad of [0, -1, 1.5, Number.NaN, MAX_BULK_RANKS + 1]) {
      expect(buyRanks(s, 'goldFind', bad)).toEqual({ bought: 0, spent: 0 });
    }
    expect(snapshot(s)).toBe(before);
    for (const bad of [0, -3, 1.5, Number.NaN]) {
      expect(ranksCost(s, 'goldFind', bad)).toEqual({ count: 0, cost: 0 });
    }
    expect(snapshot(s)).toBe(before);
  });

  test('non-endless ware stops at maxRank', () => {
    const max = POWER_UPS.rerolls.maxRank;
    const s = save({ ranks: { rerolls: max - 1 }, gold: 1_000_000 });
    const cost = powerUpCost('rerolls', max - 1);
    expect(ranksCost(s, 'rerolls', 5)).toEqual({ count: 1, cost });
    expect(maxAffordableRanks(s, 'rerolls')).toEqual({ count: 1, cost });
    expect(buyRanks(s, 'rerolls', 5)).toEqual({ bought: 1, spent: cost });
    expect(s.ranks.rerolls).toBe(max);
    const done = snapshot(s);
    expect(ranksCost(s, 'rerolls', 5)).toEqual({ count: 0, cost: 0 });
    expect(buyRanks(s, 'rerolls', 5)).toEqual({ bought: 0, spent: 0 });
    expect(snapshot(s)).toBe(done);
  });

  test('Hardcore refuses Resurrect ranks; softcore sells them', () => {
    const hc = save({ mode: 'hc', ranks: { resurrect: 1 }, gold: 1_000_000 });
    const before = snapshot(hc);
    expect(ranksCost(hc, 'resurrect', 5)).toEqual({ count: 0, cost: 0 });
    expect(maxAffordableRanks(hc, 'resurrect')).toEqual({ count: 0, cost: 0 });
    expect(buyRanks(hc, 'resurrect', 2)).toEqual({ bought: 0, spent: 0 });
    expect(snapshot(hc)).toBe(before);

    const goldFind = ranksCost(hc, 'goldFind', 2);
    expect(buyRanks(hc, 'goldFind', 2)).toEqual({ bought: 2, spent: goldFind.cost });

    const sc = save({ gold: 1_000_000 });
    const quote = ranksCost(sc, 'resurrect', 5);
    expect(quote).toEqual({ count: 2, cost: sum([powerUpCost('resurrect', 0), powerUpCost('resurrect', 1)]) });
    expect(buyRanks(sc, 'resurrect', 5)).toEqual({ bought: 2, spent: quote.cost });
  });

  test('ranksCost equals buyRanks.spent across ranks, endless crossings, and gold boundaries', () => {
    const cases = [
      { save: save({ gold: 10_000_000 }), count: 6, bought: 6 },
      { save: save({ ranks: { goldFind: 7 }, gold: 10_000_000 }), count: 6, bought: 6 },
      { save: save({ ranks: { goldFind: 10 }, extraRanks: { goldFind: 5 }, gold: 10_000_000 }), count: 6, bought: 6 },
    ];
    for (const { save: s, count, bought } of cases) {
      const quote = ranksCost(s, 'goldFind', count);
      const result = buyRanks(s, 'goldFind', count);
      expect(quote.count).toBe(bought);
      expect(result.bought).toBe(bought);
      expect(result.spent).toBe(quote.cost);
    }

    const twoRanks = sum([extraRankCost('goldFind', 1), extraRankCost('goldFind', 2)]);
    const short = save({ ranks: { goldFind: 10 }, gold: twoRanks });
    expect(ranksCost(short, 'goldFind', 6).cost).toBeGreaterThan(twoRanks);
    const result = buyRanks(short, 'goldFind', 6);
    expect(result).toEqual({ bought: 2, spent: twoRanks });
    expect(result.spent).toBe(ranksCost(save({ ranks: { goldFind: 10 } }), 'goldFind', 2).cost);
  });
});
