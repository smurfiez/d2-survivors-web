// HOR-7941: D2R's setitems.txt and sets.txt changed some of 1.14's set items' and sets' properties (Bul-Kathos' Sacred
// Charge's Knockback, Vidala's Rig's full set...). Read as they were, a D2R install played other set bonuses, and its
// itemstats.json, with the data hash (src/game/dataHash.ts), was another than 1.14's: the server had no simulation for
// it, and every online start from a D2R player's own files was refused. tools/item-stats.ts SET_PINS and SET_ITEM_PINS
// put 1.14's cells back, so either install extracts the same set rows. No game file: rows written by hand.
import { describe, expect, test } from 'vitest';
import type { ItemStatData } from '../src/game/itemStats.ts';
import { extractItemStats, SET_ITEM_PINS, SET_PINS, STAT_PINS } from '../tools/item-stats.ts';
import type { Context } from '../tools/lib.ts';

type Row = Record<string, string>;

const PROPERTIES: Row[] = [
  { code: 'dmg-cold', func1: '15', stat1: 'coldmindam', func2: '16', stat2: 'coldmaxdam', func3: '17', stat3: 'coldlength' },
  { code: 'res-cold', func1: '1', stat1: 'coldresist' },
  { code: 'knock', func1: '1', stat1: 'item_knockback' },
  { code: 'dmg%', func1: '1', stat1: 'item_maxdamage_percent' },
  { code: 'ac', func1: '1', stat1: 'armorclass' },
  { code: 'hp%', func1: '1', stat1: 'item_maxhp_percent' },
];
const STATS = ['coldmindam', 'coldmaxdam', 'coldlength', 'coldresist', 'item_knockback', 'item_maxdamage_percent', 'armorclass'].map((Stat) => ({ Stat }));

/** What extractItemStats writes for Bul-Kathos' Sacred Charge and Vidala's Rig from these setitems.txt and sets.txt rows. */
function extracted(setitems: Row[], sets: Row[], itemstatcost: Row[] = STATS) {
  let written: unknown;
  const tables: Record<string, Row[]> = { properties: PROPERTIES, itemstatcost, setitems, sets };
  const ctx = {
    archives: { read: () => null, has: () => false, close: () => {} },
    readTable: (path: string) => tables[/([^\\]+)\.txt$/.exec(path)![1].toLowerCase()] ?? [],
    writeManifest: (_: string, data: unknown) => void (written = data),
  } as unknown as Context;
  extractItemStats(ctx, {}, {}, { "Bul-Kathos' Sacred Charge": ["Bul-Kathos' Sacred Charge", 'Colossus Blade'] }, { "Vidala's Rig": "Vidala's Rig" });
  const { setItems, sets: setsOut, stats } = written as ItemStatData;
  return { setItems, sets: setsOut, stats };
}

// 1.14's rows, as far as these tests read them; and D2R's, with the cells it changed changed (values made up).
const CHARGE_114 = { index: "Bul-Kathos' Sacred Charge", 'lvl req': '63', prop1: 'ac', min1: '10', max1: '10', prop4: 'knock', min4: '1', max4: '1', prop5: 'dmg%', min5: '200', max5: '200' };
const CHARGE_D2R = { ...CHARGE_114, prop4: '', min4: '', max4: '', prop5: 'dmg%', min5: '20', max5: '20' };
const RIG_114 = { index: "Vidala's Rig", PCode2a: 'ac', PMin2a: '15', PMax2a: '15', FCode1: 'dmg-cold', FParam1: '50', FMin1: '15', FMax1: '20' };
const RIG_D2R = { ...RIG_114, PCode2b: 'res-cold', PMin2b: '10', PMax2b: '10', FCode1: 'res-cold', FParam1: '', FMin1: '15', FMax1: '15' };

describe("D2R's set rows put back to 1.14's (HOR-7941)", () => {
  test("a D2R install's set item and set extract as 1.14's", () => {
    const from114 = extracted([CHARGE_114], [RIG_114]);
    expect(from114.setItems!["Bul-Kathos' Sacred Charge"].props.map((p) => p.stats[0].stat)).toContain('item_knockback');
    expect(from114.sets!["Vidala's Rig"].full[0].stats.map((s) => s.stat)).toEqual(['coldmindam', 'coldmaxdam', 'coldlength']);
    expect(extracted([CHARGE_D2R], [RIG_D2R])).toEqual(from114);
  });

  test("a classic install's rows read the same: the pins are 1.14's own cells", () => {
    expect(extracted([{ ...CHARGE_114, ...SET_ITEM_PINS[CHARGE_114.index] }], [{ ...RIG_114, ...SET_PINS[RIG_114.index] }])).toEqual(extracted([CHARGE_114], [RIG_114]));
  });

  test("a stat D2R describes by a string of its own is described as 1.14 does (STAT_PINS)", () => {
    // itemstatcost.txt's Life %: 1.14's descfunc 2 and descval 2; D2R's descfunc 19, its own strings, and no descval.
    const life = (descfunc: string, descval: string) => [...STATS, { Stat: 'item_maxhp_percent', descfunc, descval }];
    const charge = { ...CHARGE_114, prop6: 'hp%', min6: '10', max6: '10' };
    const from114 = extracted([charge], [RIG_114], life('2', '2')).stats!;
    expect(from114.item_maxhp_percent).toMatchObject({ func: 2, val: 2 });
    expect(extracted([charge], [RIG_114], life('19', '')).stats).toEqual(from114);
  });

  test("the pinned stats each have 1.14's descval", () => {
    // 21 since HOR-9458's magicresist, for Bane's Wraithskin and Black Cleft.
    expect(Object.keys(STAT_PINS)).toHaveLength(21);
    for (const cells of Object.values(STAT_PINS)) expect(Number(cells.descval)).toBeGreaterThan(0);
  });
});
