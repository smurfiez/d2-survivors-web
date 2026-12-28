// The ubers' release and the leaderboard service (HOR-2136; the owner, 4 Nov: "make sure along the deployment process
// that leaderboard/backend is ready for ubers and new charms"): what the game makes, as it makes it, is what the
// service takes. The Hellfire Torch and Annihilus rolled from D2's own rows (the Torch with its Firestorm proc, HOR-6135),
// packed as a record packs them and held to the service's roll rules on the hosted itemstats.json; a Terror run of a
// Pandemonium level and of Uber Tristram, wearing both, with its chase ledger, taken whole and refused for nothing
// the same run without them isn't. Skipped without the extraction's itemstats.json (a cloud session's, docs/cloud.md).
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { makeUberCharm, type Item } from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { refusals, type LegitContext } from '../src/leaderboard/legit.ts';
import { packItem } from '../src/leaderboard/pack.ts';
import { FINALE_ACT_NAME, RECORD_VERSION, UBER_ACTS, validateRecord, type CharmRecord, type RunRecord } from '../src/leaderboard/record.ts';
import { rollProblem, type ItemTables } from '../src/leaderboard/rolls.ts';
import { charmWindow, tierRun } from './leaderboardFixture.ts';

const REAL_TABLES = 'public/d2/itemstats.json';
const data = existsSync(REAL_TABLES) ? (JSON.parse(readFileSync(REAL_TABLES, 'utf8')) as ItemStatData) : null;
const withTables = !!(data as { uniques?: Record<string, unknown> } | null)?.uniques?.['Hellfire Torch'];
const tables = data as unknown as ItemTables;

const packed = (item: Item) => packItem(JSON.parse(JSON.stringify(item)))!;
const context = (): LegitContext => ({ releases: null, tables, now: Date.parse('2026-11-05T12:00:00Z'), acceptDev: false });

describe.runIf(withTables)("the ubers' charms and levels, as the service reads them", () => {
  beforeAll(() => useItemStats(data));
  afterAll(() => useItemStats(null));

  test('a Torch of every class and Annihilus, as they drop, pass the roll rules; a Torch past its row does not', () => {
    for (let i = 0; i < 40; i++) {
      const torch = makeUberCharm('Hellfire Torch', 110);
      expect(torch.mods.some((m) => m.stat.startsWith('proc:hit:diabWall:'))).toBe(true);
      expect(rollProblem(packed(torch), tables), JSON.stringify(packed(torch))).toBeNull();
      const annihilus = makeUberCharm('Annihilus', 110);
      expect(rollProblem(packed(annihilus), tables), JSON.stringify(packed(annihilus))).toBeNull();
    }
    const over = packed(makeUberCharm('Hellfire Torch', 110));
    over.s = over.s!.map(([stat, value, ...rest]) => [stat, stat === 'item_addclassskills' ? 9 : value, ...rest] as typeof over.s extends (infer T)[] | undefined ? T : never);
    expect(rollProblem(over, tables)).not.toBeNull();
  });

  const acts = [...UBER_ACTS, FINALE_ACT_NAME] as const;
  test.each(acts)('a %s run wearing both, with its chase ledger, is taken whole and refused for nothing more', (act) => {
    const torch = packed(makeUberCharm('Hellfire Torch', 110));
    const annihilus = packed(makeUberCharm('Annihilus', 110));
    const plain = tierRun(12, 600, { v: RECORD_VERSION, act, runId: 'r_amazon_000000000042' });
    const charms: CharmRecord[] = [...charmWindow(), { at: [2, 0], item: torch }, { at: [3, 0], item: annihilus }];
    const worn: RunRecord = {
      ...plain,
      hero: { ...plain.hero, charms },
      chase: { f: [[torch.i, 'torch'], [annihilus.i, 'annihilus']] },
    };
    const read = validateRecord(JSON.parse(JSON.stringify(worn)));
    expect(read).not.toHaveProperty('error');
    expect((read as RunRecord).act).toBe(act);
    expect((read as RunRecord).chase?.f).toHaveLength(2);
    const before = refusals(validateRecord(JSON.parse(JSON.stringify(plain))) as RunRecord, context());
    const after = refusals(read as RunRecord, context());
    expect(after.filter((r) => !before.includes(r))).toEqual([]);
    expect(after).not.toContain('gear');
  });

  test('two Torches in one window are refused as gear, as D2 counts one', () => {
    const plain = tierRun(12, 600, { v: RECORD_VERSION, act: 'furnace', runId: 'r_amazon_000000000043' });
    const two: RunRecord = {
      ...plain,
      hero: { ...plain.hero, charms: [...charmWindow(), { at: [2, 0], item: packed(makeUberCharm('Hellfire Torch', 110)) }, { at: [3, 0], item: packed(makeUberCharm('Hellfire Torch', 110)) }] },
    };
    const read = validateRecord(JSON.parse(JSON.stringify(two)));
    expect(read).not.toHaveProperty('error');
    expect(refusals(read as RunRecord, context())).toContain('gear');
  });
});
