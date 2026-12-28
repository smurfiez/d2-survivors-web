// A clear's record names Charsi's Magic Find and Gold Find ranks as the save holds them (HOR-4797, leaderboard.ts
// makeRecord), the service reads them back as sent (record.ts validateRecord) and holds the ranks its screen shows to
// them (legit.ts ranksProblem).
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import { newBuild } from '../src/game/upgrades.ts';
import { validateRecord } from '../src/leaderboard/record.ts';
import { clearRecord } from './recordOf.ts';
import { charsiFindPart } from '../src/leaderboard/find.ts';
import { breaches } from '../src/leaderboard/legit.ts';

const CLS = 'amazon';
const KIT = kitFor(CLS)!;
/** A save with Charsi's Magic Find at `mf` past his maximum and Gold Find at `gf` past it, both at his maximum. */
function withRanks(mf: number, gf: number): Save {
  const save = loadSave(CLS);
  save.ranks = { ...save.ranks, magicFind: 10, goldFind: 10 };
  save.extraRanks = { ...save.extraRanks, magicFind: mf, goldFind: gf };
  return save;
}

describe("HOR-4797: the record names Charsi's find ranks", () => {
  test('as the save holds them, to his maximum and past it, read back as sent', () => {
    const save = loadSave(CLS);
    save.ranks = { ...save.ranks, magicFind: 10, goldFind: 4 };
    save.extraRanks = { magicFind: 40 };
    const record = clearRecord(save, CLS, newBuild(KIT));
    expect(record.hero.findRanks).toEqual({ magicFind: [10, 40], goldFind: [4, 0] });
    const read = validateRecord(JSON.parse(JSON.stringify(record)));
    expect('error' in read ? read.error : read.hero.findRanks).toEqual({ magicFind: [10, 40], goldFind: [4, 0] });
    expect(clearRecord(loadSave(CLS), CLS, newBuild(KIT)).hero.findRanks).toEqual({ magicFind: [0, 0], goldFind: [0, 0] });
  });

  test("ranks play can pay for stand; an edited code's 999 of each, on its screen as in its record, are refused", () => {
    const ctx = { releases: null, tables: null, now: Date.parse('2026-10-25T00:00:00Z'), acceptDev: false };
    /** The service's reasons for a clear whose screen shows Charsi's ranks past his maximum, `mf` and `gf`, and no gear. */
    const reasons = (mf: number, gf: number) => {
      const record = clearRecord(withRanks(mf, gf), CLS, newBuild(KIT));
      record.hero.numbers.magicFind = Math.round(charsiFindPart([10, mf]) * 10) / 10;
      record.hero.stats = [
        { label: 'Magic Find', value: `${Math.round(charsiFindPart([10, mf]))}%` },
        { label: 'Gold Find', value: `+${Math.round(charsiFindPart([10, gf]))}%` },
      ];
      const read = validateRecord(JSON.parse(JSON.stringify(record)));
      if ('error' in read) throw new Error(read.error);
      return breaches(read, ctx).map((b) => b.reason);
    };
    expect(reasons(40, 42)).not.toContain('ranks');
    expect(reasons(999, 999)).toContain('ranks');
  });
});
