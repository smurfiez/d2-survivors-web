// HOR-5895: the website's run page lists every rank of Charsi's a run's record names (charsiRanks, HOR-5357), beside
// the points table, by the game's names in her window's order, each as her window counts it ("10 + 40" past its
// maximum). A record from before names none, and the page shows what it did: her Magic Find and Gold Find alone.
import { describe, expect, test } from 'vitest';
import { POWER_UP_IDS, POWER_UPS } from '../src/game/meta.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { WARES } from '../src/leaderboard/wares.ts';
import { CHARSI_WARE_NAMES, charsiRankRows, ranksText } from '../src/landing/lbShape.ts';

describe("Charsi's ranks on a run's page (HOR-5895)", () => {
  test('a record naming every ware lists them all, in her window’s order, as her window counts them', () => {
    const ranks = Object.fromEntries(Object.entries(WARES).map(([id, w]) => [id, [w.maxRank, w.endless ? 7 : 0] as [number, number]]));
    const rows = charsiRankRows(ranks)!;
    expect(rows.map((r) => r.id)).toEqual(Object.keys(WARES));
    expect(rows.find((r) => r.id === 'strength')).toEqual({ id: 'strength', name: 'Strength', ranks: '10 + 7' });
    expect(rows.find((r) => r.id === 'resurrect')).toEqual({ id: 'resurrect', name: 'Resurrect', ranks: '2' });
    expect(rows.find((r) => r.id === 'mercResist')).toEqual({ id: 'mercResist', name: 'Mercenary Resistances', ranks: '5 + 7' });
  });

  test("only the wares she holds a rank of; a later build's ware by its id, after the rest", () => {
    const rows = charsiRankRows({ fcr: [3, 0], magicFind: [10, 40], skips: [0, 0], someNewWare: [2, 0] })!;
    expect(rows).toEqual([
      { id: 'magicFind', name: 'Magic Find', ranks: '10 + 40' },
      { id: 'fcr', name: 'Faster Cast Rate', ranks: '3' },
      { id: 'someNewWare', name: 'someNewWare', ranks: '2' },
    ]);
    expect(charsiRankRows({})).toEqual([]);
  });

  test('a record from before names none: no list, and the page shows what it did', () => {
    expect(charsiRankRows(undefined)).toBeNull();
    expect(ranksText([10, 0])).toBe('10');
  });

  test("the names are the game's, every ware's, each with its Korean as the page's translator words it", () => {
    expect(Object.keys(CHARSI_WARE_NAMES)).toEqual(Object.keys(WARES));
    expect(Object.keys(WARES)).toEqual(POWER_UP_IDS);
    const korean = new Translator([ko as Record<string, string>]);
    for (const id of POWER_UP_IDS) {
      expect(CHARSI_WARE_NAMES[id], id).toBe(POWER_UPS[id].name);
      expect(korean.translate(POWER_UPS[id].name), id).toMatch(/[가-힣]/);
    }
  });
});
