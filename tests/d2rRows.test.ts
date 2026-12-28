// HOR-4810: Bul-Kathos' Sacred Charge, Famine and Naj's Circlet rolled on a device with Diablo II: Resurrected's files
// read "Not legit" on one with D2 1.14d's (the hosted files, a classic install, the leaderboard service), and the other
// way: each install's tables were taken as they are, and D2R's roll these three otherwise (no Knockback on the Sacred
// Charge, no par on Famine's cold length, +5 to Light Radius on Naj's Circlet). The game's check and the service's
// accept an item that is its seed's roll, or within its row, on either install's; an edited one still fails on both.
// D2R's tables are taken as 1.14d's for these rows, so new drops are the same everywhere. Hand-written rows, cut down
// to what's around each difference: no Diablo II file.
import { afterAll, afterEach, beforeEach, describe, expect, test } from 'vitest';
import { makeRuneword, makeSetItem, rollMatches, type Item } from '../src/game/items.ts';
import { itemTables, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { itemFault } from '../src/game/saveCheck.ts';
import { SET_ITEMS } from '../src/game/setList.ts';
import { as114Row, D2R_ROWS, installOf, otherInstallRow } from '../src/leaderboard/d2rRows.ts';
import { packItem } from '../src/leaderboard/pack.ts';
import { rollProblem, type ItemTables } from '../src/leaderboard/rolls.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';

const one = (stat: string, min: number, max = min, func = 1) => ({ stats: [{ stat, func }], min, max });
const ed = (min: number, max: number) => ({ stats: [{ stat: 'item_maxdamage_percent', func: 1 }, { stat: 'item_mindamage_percent', func: 3 }], min, max });
const damage = (min: number, max: number, ...elements: string[]) => ({
  stats: elements.flatMap((e) => [{ stat: `${e}mindam`, func: 15 }, { stat: `${e}maxdam`, func: 16 }]),
  min,
  max,
});

const SACRED = "Bul-Kathos' Sacred Charge";
const NAJ = "Naj's Circlet";
const FAMINE = 'Famine';

// Each install's row, as its extraction writes it: the properties either side of the difference, ranges to draw on.
const ROWS = {
  '1.14d': {
    [SACRED]: { level: 61, props: [one('item_crushingblow', 35), one('item_fasterattackrate', 20, 20, 8), one('item_knockback', 1), ed(150, 250)] },
    [NAJ]: { level: 28, props: [one('armorclass', 75), damage(25, 35, 'fire'), one('strength', 10, 20)] },
    [FAMINE]: { name: FAMINE, props: [ed(270, 320), { ...damage(50, 200, 'cold'), stats: [...damage(50, 200, 'cold').stats, { stat: 'coldlength', func: 17 }], par: 100 }] },
  },
  D2R: {
    [SACRED]: { level: 61, props: [one('item_crushingblow', 35), one('item_fasterattackrate', 20, 20, 8), ed(150, 250)] },
    [NAJ]: { level: 28, props: [one('armorclass', 75), damage(25, 35, 'fire'), one('item_lightradius', 5), one('strength', 10, 20)] },
    [FAMINE]: { name: FAMINE, props: [ed(270, 320), { ...damage(50, 200, 'cold'), stats: [...damage(50, 200, 'cold').stats, { stat: 'coldlength', func: 17 }] }] },
  },
};
type Install = keyof typeof ROWS;
const INSTALLS: Install[] = ['1.14d', 'D2R'];

/** The fixture's tables with `install`'s three rows, as its extraction writes them. */
function tables(install: Install): ItemStatData {
  const rows = structuredClone(ROWS[install]);
  return {
    ...structuredClone(ITEM_STATS),
    setItems: { ...structuredClone(ITEM_STATS.setItems), [SACRED]: rows[SACRED], [NAJ]: rows[NAJ] },
    runewords: { [FAMINE]: rows[FAMINE] },
    runes: {},
  };
}

/**
 * The game holding `install`'s rows as they are, as every build before HOR-4810 took them: D2R's put in place of the
 * 1.14d's the game now takes them as (useItemStats), so an item rolls, or is judged, on D2R's own.
 */
function holdRows(install: Install) {
  useItemStats(tables('1.14d'));
  if (install === '1.14d') return;
  const live = itemTables()!;
  const rows = structuredClone(ROWS.D2R);
  live.setItems![SACRED] = rows[SACRED];
  live.setItems![NAJ] = rows[NAJ];
  live.runewords![FAMINE] = rows[FAMINE];
}

const MAKERS: [name: string, make: () => Item][] = [
  [SACRED, () => makeSetItem(SET_ITEMS.find((s) => s.name === SACRED)!, 63, 85)],
  [NAJ, () => makeSetItem(SET_ITEMS.find((s) => s.name === NAJ)!, 28, 85)],
  [FAMINE, () => makeRuneword(RUNEWORDS.find((d) => d.name === FAMINE)!, 'Berserker Axe', false, 65, 85)],
];

/** `name` rolled where the game holds `install`'s rows, as a save keeps it. */
function rolledOn(install: Install, name: string, seed: number): Item {
  holdRows(install);
  seedRandom(seed);
  return JSON.parse(JSON.stringify(MAKERS.find(([n]) => n === name)![1]()));
}

const copy = (item: Item): Item => JSON.parse(JSON.stringify(item));
const statOf = (item: Item, stat: string) => item.stats!.find((s) => s.stat === stat)?.value;

beforeEach(() => {
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
});
afterEach(() => useItemStats(null));
afterAll(() => {
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = false;
});

describe("each install's rows (d2rRows.ts)", () => {
  test("each row is told as its install's, and turns into the other's, both ways", () => {
    for (const [table, names] of Object.entries(D2R_ROWS) as [keyof typeof D2R_ROWS, Record<string, unknown>][]) {
      for (const name of Object.keys(names)) {
        const [d114, d2r] = INSTALLS.map((i) => ROWS[i][name as keyof (typeof ROWS)['D2R']]);
        expect(installOf(table, name, d114)).toBe('1.14d');
        expect(installOf(table, name, d2r)).toBe('D2R');
        expect(otherInstallRow(table, name, d114)).toEqual(d2r);
        expect(otherInstallRow(table, name, d2r)).toEqual(d114);
        expect(as114Row(table, name, d2r)).toEqual(d114);
        expect(as114Row(table, name, d114)).toBe(d114);
      }
    }
  });

  test('a row in neither shape, or one the installs agree on, is left as it is', () => {
    const odd = { ...ROWS['1.14d'][FAMINE], props: ROWS['1.14d'][FAMINE].props.map((p) => ({ ...p, par: 50 })) };
    expect(installOf('runewords', FAMINE, odd)).toBeNull();
    expect(otherInstallRow('runewords', FAMINE, odd)).toBeNull();
    expect(as114Row('runewords', FAMINE, odd)).toBe(odd);
    expect(otherInstallRow('setItems', "Civerb's Ward", ITEM_STATS.setItems!["Civerb's Ward"])).toBeNull();
    expect(installOf('setItems', 'constructor', { props: [] })).toBeNull();
  });
});

describe("D2R's tables taken as 1.14d's", () => {
  test("useItemStats takes D2R's three rows as 1.14d's, and 1.14d's as they are", () => {
    useItemStats(tables('D2R'));
    const live = itemTables()!;
    expect(live.setItems![SACRED]).toEqual(ROWS['1.14d'][SACRED]);
    expect(live.setItems![NAJ]).toEqual(ROWS['1.14d'][NAJ]);
    expect(live.runewords![FAMINE]).toEqual(ROWS['1.14d'][FAMINE]);
    // Every other row as the tables have it.
    expect(live.setItems!["Civerb's Ward"]).toEqual(ITEM_STATS.setItems!["Civerb's Ward"]);
    const own = tables('1.14d');
    useItemStats(own);
    expect(itemTables()!.setItems).toBe(own.setItems);
    expect(itemTables()!.runewords).toBe(own.runewords);
  });

  test.each(MAKERS.map(([name]) => name))("%s drops on D2R's files as on 1.14d's", (name) => {
    useItemStats(tables('D2R'));
    seedRandom(4810);
    const onD2R = MAKERS.find(([n]) => n === name)![1]();
    useItemStats(tables('1.14d'));
    seedRandom(4810);
    const on114 = MAKERS.find(([n]) => n === name)![1]();
    expect(onD2R.stats).toEqual(on114.stats);
    expect(onD2R.roll).toEqual(on114.roll);
  });

  test('a new Sacred Charge on D2R\'s files has Knockback, a Naj\'s Circlet no Light Radius, a Famine 100 frames of cold', () => {
    useItemStats(tables('D2R'));
    seedRandom(48101);
    const [sacred, naj, famine] = MAKERS.map(([, make]) => make());
    expect(statOf(sacred, 'item_knockback')).toBe(1);
    expect(statOf(naj, 'item_lightradius')).toBeUndefined();
    expect(statOf(famine, 'coldlength')).toBe(100);
  });
});

describe("an item rolled on one install's rows, checked on the other's", () => {
  const SEEDS = [1, 2, 3, 4810, 99999];
  const cases = MAKERS.flatMap(([name]) => INSTALLS.flatMap((from) => INSTALLS.filter((to) => to !== from).map((to) => [name, from, to] as const)));

  test.each(cases)('%s rolled on %s is legit on %s, in the game and the service', (name, from, to) => {
    for (const seed of SEEDS) {
      const item = rolledOn(from, name, seed);
      holdRows(to);
      expect(rollMatches(copy(item))).toBe(true);
      expect(itemFault(copy(item))).toBeNull();
      // The service holds a record's packed item to the hosted tables as they are.
      expect(rollProblem(packItem(copy(item))!, tables(to) as ItemTables)).toBeNull();
    }
  });

  test("the service takes a D2R Naj's Circlet on 1.14d's hosted tables, and a 1.14d Sacred Charge on D2R's", () => {
    // The two its row check alone refused: a stat the other row hasn't.
    const naj = rolledOn('D2R', NAJ, 4810);
    expect(rollProblem(packItem(naj)!, tables('1.14d') as ItemTables)).toBeNull();
    const sacred = rolledOn('1.14d', SACRED, 4810);
    expect(rollProblem(packItem(sacred)!, tables('D2R') as ItemTables)).toBeNull();
  });

  test('the rows really roll them otherwise', () => {
    const [d114, d2r] = INSTALLS.map((install) => MAKERS.map(([name]) => rolledOn(install, name, 4810)));
    expect(statOf(d114[0], 'item_knockback')).toBe(1);
    expect(statOf(d2r[0], 'item_knockback')).toBeUndefined();
    expect(statOf(d114[1], 'item_lightradius')).toBeUndefined();
    expect(statOf(d2r[1], 'item_lightradius')).toBe(5);
    expect(statOf(d114[2], 'coldlength')).toBe(100);
    expect(statOf(d2r[2], 'coldlength')).not.toBe(100);
  });
});

describe('an edited one is still refused on both', () => {
  // A stat off its range on either row, and a number within its range its seed doesn't roll.
  const EDITS: [name: string, stat: string, value: number, fault: string][] = [
    [SACRED, 'item_crushingblow', 36, 'set'],
    [NAJ, 'strength', 21, 'set'],
    [FAMINE, 'item_maxdamage_percent', 400, 'runeword'],
  ];

  test.each(EDITS.flatMap((edit) => INSTALLS.flatMap((from) => INSTALLS.map((to) => [...edit, from, to] as const))))(
    '%s with %s %d, rolled on %s, on %s',
    (name, stat, value, fault, from, to) => {
      const item = rolledOn(from, name, 4810);
      for (const s of item.stats!) if (s.stat === stat) s.value = value;
      holdRows(to);
      expect(rollMatches(copy(item))).toBe(false);
      expect(itemFault(copy(item))?.fault).toBe(fault);
      expect(rollProblem(packItem(copy(item))!, tables(to) as ItemTables)).not.toBeNull();
    },
  );

  test.each(INSTALLS.flatMap((from) => INSTALLS.map((to) => [from, to] as const)))(
    "a Famine's Enhanced Damage moved within its range, rolled on %s, fails its seed on %s",
    (from, to) => {
      const item = rolledOn(from, FAMINE, 4810);
      const ed = item.stats!.find((s) => s.stat === 'item_maxdamage_percent')!;
      ed.value = ed.value === 270 ? 271 : 270;
      holdRows(to);
      expect(rollMatches(copy(item))).toBe(false);
      expect(itemFault(copy(item))?.fault).toBe('seed');
    },
  );
});
