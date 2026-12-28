// HOR-5357: a clear's record names every one of Charsi's wares' ranks (leaderboard.ts makeRecord), the service reads
// them back as sent (record.ts validateRecord, wares.ts readCharsiRanks) and prices them all at the game's own prices
// against the gold play can have paid (legit.ts ranksProblem).
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { extraRankCost, loadSave, MAX_EXTRA_RANKS, POWER_UP_IDS, POWER_UPS, powerUpCost, type Save } from '../src/game/meta.ts';
import { newBuild } from '../src/game/upgrades.ts';
import { breaches } from '../src/leaderboard/legit.ts';
import { validateRecord } from '../src/leaderboard/record.ts';
import { charsiGold, readCharsiRanks, wareGold, WARES } from '../src/leaderboard/wares.ts';
import { clearRecord } from './recordOf.ts';

const CLS = 'barbarian';
const KIT = kitFor(CLS)!;
const ctx = { releases: null, tables: null, now: Date.parse('2026-10-31T16:00:00Z'), acceptDev: false };

/** A save with every ware at its maximum and `extra` ranks past it on the wares named. */
function maxed(extra: Partial<Record<string, number>> = {}): Save {
  const save = loadSave(CLS);
  save.ranks = Object.fromEntries(POWER_UP_IDS.map((id) => [id, POWER_UPS[id].maxRank])) as Save['ranks'];
  save.extraRanks = extra as Save['extraRanks'];
  return save;
}

/** The service's reasons for a clear from `save`, its record sent and read back. */
function reasons(save: Save) {
  const read = validateRecord(JSON.parse(JSON.stringify(clearRecord(save, CLS, newBuild(KIT)))));
  if ('error' in read) throw new Error(read.error);
  return breaches(read, ctx).map((b) => b.reason);
}

describe("HOR-5357: the record names every one of Charsi's wares", () => {
  test("the service's table is the game's: every ware, its maximum, its price and whether it sells ranks past it", () => {
    expect(Object.keys(WARES).sort()).toEqual([...POWER_UP_IDS].sort());
    for (const id of POWER_UP_IDS) expect([id, WARES[id]]).toEqual([id, { maxRank: POWER_UPS[id].maxRank, baseCost: POWER_UPS[id].baseCost, endless: !!POWER_UPS[id].endless }]);
  });

  test("a ware's price is the game's, to its maximum and past it", () => {
    for (const id of POWER_UP_IDS) {
      const max = POWER_UPS[id].maxRank;
      let gold = 0;
      for (let r = 0; r < max; r++) gold += powerUpCost(id, r);
      expect([id, wareGold(id, [max, 0])]).toEqual([id, gold]);
      if (!POWER_UPS[id].endless) continue;
      for (let k = 1; k <= 40; k++) gold += extraRankCost(id, k);
      expect([id, wareGold(id, [max, 40])]).toEqual([id, gold]);
    }
  });

  test('as the save holds them, read back as sent; none held, none named', () => {
    const save = maxed({ physicalPierce: 12, magicFind: 40 });
    save.ranks = { ...save.ranks, rerolls: 1 };
    delete save.ranks.resurrect;
    const record = clearRecord(save, CLS, newBuild(KIT));
    expect(record.hero.charsiRanks?.physicalPierce).toEqual([5, 12]);
    expect(record.hero.charsiRanks?.magicFind).toEqual([10, 40]);
    expect(record.hero.charsiRanks?.rerolls).toEqual([1, 0]);
    expect(record.hero.charsiRanks && 'resurrect' in record.hero.charsiRanks).toBe(false);
    const read = validateRecord(JSON.parse(JSON.stringify(record)));
    expect('error' in read ? read.error : read.hero.charsiRanks).toEqual(record.hero.charsiRanks);
    expect(clearRecord(loadSave(CLS), CLS, newBuild(KIT)).hero.charsiRanks).toEqual({});
  });

  test("malformed ranks are left out; a ware the service doesn't know is dropped", () => {
    for (const bad of [[], 'x', { fcr: [6, 0] }, { fcr: [4, 3] }, { rerolls: [3, 1] }, { fcr: [5, MAX_EXTRA_RANKS + 1] }, { fcr: [5.5, 0] }, { fcr: [5] }])
      expect([bad, readCharsiRanks(bad)]).toEqual([bad, null]);
    expect(readCharsiRanks({ fcr: [5, 3], laterWare: [9, 9] })).toEqual({ fcr: [5, 3] });
  });

  test("every ware at its maximum stands; the top players' ranks of 31 Oct stand; 999 of any one ware is refused", () => {
    expect(reasons(maxed())).not.toContain('ranks');
    // A player's, the biggest buyer at the top: Magic Find 10 + 20, Gold Find 10 + 56, with a few of the rest.
    expect(reasons(maxed({ magicFind: 20, goldFind: 56, mercLife: 10, mercResist: 5, mercDefense: 5, physicalPierce: 10 }))).not.toContain('ranks');
    for (const id of POWER_UP_IDS.filter((w) => POWER_UPS[w].endless)) expect([id, reasons(maxed({ [id]: 999 })).includes('ranks')]).toEqual([id, true]);
    expect(charsiGold({ physicalPierce: [5, 999] })).toBeGreaterThan(1e9);
  });
});
