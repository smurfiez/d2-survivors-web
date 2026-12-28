// Charsi's store pages fit every ware they list (HOR-2537): her ranks on a page of their own (HOR-2608), her gear and
// her imbue on hers, the imbue first and then what stock has room.
import { describe, expect, it } from 'vitest';
import { fitStock, pageWares, storePages, storeSpots } from '../src/game/d2screens.ts';
import type { WareView } from '../src/game/hud.ts';
import type { Item } from '../src/game/items.ts';

const rank = (i: number): WareView =>
  ({ name: `rank ${i}`, describe: '', rank: 0, maxRank: 5, cost: 1, canBuy: true, base: 'ring', icon: { width: 28, height: 28 } }) as WareView;
// Plate armors: 2x3 each, as the imbue's Archon Plate in the report.
const gear = (name: string, imbue = false): WareView =>
  ({ name, describe: '', rank: 0, maxRank: 1, cost: 1, canBuy: true, base: 'Archon Plate', icon: null, item: { base: 'Archon Plate' } as Item, ...(imbue ? { imbue: true } : {}) }) as WareView;

describe("Charsi's shelf", () => {
  const imbue = gear('Archon Plate', true);
  const stock = Array.from({ length: 20 }, (_, i) => gear(`plate ${i}`));

  it('keeps her imbue when a big stock fills the page, and drops stock instead', () => {
    const shelf = fitStock([imbue], stock);
    expect(shelf.length).toBeLessThan(stock.length);
    const page = [...shelf, imbue];
    expect(storeSpots(page).every((spot) => spot !== null)).toBe(true);
  });

  it('keeps all of her six beside her imbue', () => {
    expect(fitStock([imbue], stock.slice(0, 6))).toHaveLength(6);
  });
});

describe("her store's pages (HOR-2608)", () => {
  const ranks = Array.from({ length: 25 }, (_, i) => rank(i));
  const stock = Array.from({ length: 6 }, (_, i) => gear(`plate ${i}`));
  const imbue = gear('Archon Plate', true);
  const wares = [...ranks, ...stock, imbue];

  it('her ranks, her wares, then Buy Back; an act\'s smith, who sells no ranks, and her gamble have no Ranks page', () => {
    expect(storePages('store', wares, true)).toEqual(['ranks', 'store', 'sold']);
    expect(storePages('store', wares, false)).toEqual(['ranks', 'store']);
    expect(storePages('store', [...stock, imbue], false)).toEqual(['store']);
    expect(storePages('gamble', stock, false)).toEqual(['gamble']);
  });

  it('each page lists its own, each named by its place in the whole list, which a purchase buys', () => {
    const pages = storePages('store', wares, true);
    const onRanks = pageWares(wares, 'ranks', pages);
    expect(onRanks.map(({ ware }) => ware)).toEqual(ranks);
    expect(onRanks.map(({ i }) => i)).toEqual(ranks.map((_, i) => i));
    const onHers = pageWares(wares, 'store', pages);
    expect(onHers.map(({ ware }) => ware)).toEqual([...stock, imbue]);
    expect(onHers.map(({ i }) => i)).toEqual([25, 26, 27, 28, 29, 30, 31]);
    // Without a Ranks page, all of it on hers.
    expect(pageWares([...stock, imbue], 'store', ['store'])).toHaveLength(7);
  });

  it('every one of them has its place on its page', () => {
    const pages = storePages('store', wares, true);
    for (const page of ['ranks', 'store'] as const) {
      const listed = pageWares(wares, page, pages).map(({ ware }) => ware);
      expect(storeSpots(listed).every((spot) => spot !== null), page).toBe(true);
    }
  });
});
