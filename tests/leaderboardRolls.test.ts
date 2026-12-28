// Items within their rolls (HOR-2866, src/leaderboard/rolls.ts): the ceilings are the game's own, every item the game
// rolls reads as within them, and an edited one doesn't: a mod past its stat's most, a stat no item has, a unique's stat
// outside its row or more stats than its row.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, describe, expect, test } from 'vitest';
import { CHARMS } from '../src/game/itemGrid.ts';
import { charmCeilings, charmShapes, gamble, itemSize, gambleOffer, jewelCeilings, jewelShapes, makeUnique, modCeilings, rollBase, rollItem, uniqueList, type Item } from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { packItem } from '../src/leaderboard/pack.ts';
import { CHARM_CEILINGS, CHARM_SHAPES, charmFault, JEWEL_CEILINGS, JEWEL_SHAPES, MOD_CEILINGS, rollProblem, ROLL_MARGIN, type ItemTables } from '../src/leaderboard/rolls.ts';
import { CHARM_CELLS, CHARM_HEIGHTS } from '../src/leaderboard/rules.ts';
import { ITEM_STATS } from './fixtures.ts';

const packed = (item: Item) => packItem(JSON.parse(JSON.stringify(item)))!;

afterAll(() => useItemStats(null));

describe("the ceilings are the game's", () => {
  test('MOD_CEILINGS is items.ts modCeilings', () => {
    expect(MOD_CEILINGS).toEqual(modCeilings());
  });

  test("the charms' (HOR-1367): CHARM_CEILINGS is items.ts charmCeilings, the grid and cells the game's", () => {
    expect(CHARM_CEILINGS).toEqual(charmCeilings());
    expect(CHARM_SHAPES).toEqual(charmShapes());
    expect(CHARM_CELLS).toEqual(CHARMS);
    expect(Object.keys(CHARM_HEIGHTS).sort()).toEqual(Object.keys(CHARM_CEILINGS).sort());
    for (const [name, height] of Object.entries(CHARM_HEIGHTS)) expect(itemSize(rollBase(name, 'magic', 0, 99))).toEqual([1, height]);
  });

  test("the jewels' (HOR-4663): JEWEL_CEILINGS and JEWEL_SHAPES are items.ts jewelCeilings and jewelShapes", () => {
    expect(JEWEL_CEILINGS).toEqual(jewelCeilings());
    expect(JEWEL_SHAPES).toEqual(jewelShapes());
  });
});

describe('every item the game rolls is within its rolls', () => {
  test('drops, every class and difficulty, any rarity; Charsi and Gheed', () => {
    useItemStats(ITEM_STATS);
    const tables = ITEM_STATS as unknown as ItemTables;
    const classes = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'] as const;
    let checked = 0;
    for (const cls of classes) {
      for (const difficulty of ['normal', 'nightmare', 'hell'] as const) {
        for (let i = 0; i < 150; i++) {
          const item = rollItem(30, 400, { cls, difficulty, minRarity: i % 3 === 0 ? 'rare' : 'magic' });
          // A unique the fixture's few rows don't hold drops without its stats: the real tables' test has them all. A set item
          // without them is legit as it is (HOR-2987).
          if (item.rarity === 'unique' && !tables.uniques[item.name]) continue;
          expect([item.name, rollProblem(packed(item), tables)]).toEqual([item.name, null]);
          checked++;
        }
      }
      for (let i = 0; i < 40; i++) {
        for (const offered of gambleOffer(60, 85, cls, 4)) {
          const gambled = gamble(offered, 85, 60, cls);
          if (gambled.rarity === 'unique' && !tables.uniques[gambled.name]) continue;
          expect(rollProblem(packed(gambled), tables)).toBeNull();
        }
        const sold = rollBase('Amulet', i % 2 ? 'rare' : 'magic', 60, 85, cls);
        expect(rollProblem(packed(sold), tables)).toBeNull();
      }
    }
    expect(checked).toBeGreaterThan(2500);
  });

  test('each unique the fixture tables hold, rolled many times', () => {
    useItemStats(ITEM_STATS);
    const tables = ITEM_STATS as unknown as ItemTables;
    const held = uniqueList().filter((u) => tables.uniques[u.name]);
    expect(held.length).toBeGreaterThan(3);
    for (const u of held) for (let i = 0; i < 50; i++) expect(rollProblem(packed(makeUnique(u, 80, 99)), tables)).toBeNull();
  });
});

const REAL_TABLES = 'public/d2/itemstats.json';
describe.skipIf(!existsSync(REAL_TABLES))('every unique, with the real tables', () => {
  test('rolled 20 times each, at its own item level and at 99', () => {
    const real = JSON.parse(readFileSync(REAL_TABLES, 'utf8')) as ItemStatData;
    useItemStats(real);
    for (const u of uniqueList()) {
      for (let i = 0; i < 20; i++) {
        const item = makeUnique(u, 80, i % 2 ? 99 : u.lvl);
        expect([u.name, rollProblem(packed(item), real as unknown as ItemTables)]).toEqual([u.name, null]);
      }
    }
  });
});

describe('an edited item is outside its rolls', () => {
  const rare = { i: 'x1', b: 'Ring', t: 'ring', r: 'r' as const, n: 'Bone Band', l: 40 };
  const tables: ItemTables = {
    uniques: { 'Peasant Crown': { props: [{ stats: [{ stat: 'item_allskills' }], min: 1, max: 1 }, { stats: [{ stat: 'vitality' }], min: 15, max: 20 }] } },
    bases: { 'War Hat': { defense: [45, 53] } },
  };
  const crown = (s: [string, number][], d = 54) => ({ i: 'x2', b: 'War Hat', t: 'head', r: 'u' as const, n: 'Peasant Crown', l: 36, s, d });

  test("a magic or rare mod past its stat's most (an old roll a quarter over still reads)", () => {
    const most = MOD_CEILINGS.strength;
    expect(rollProblem({ ...rare, m: [['strength', most]] }, null)).toBeNull();
    expect(rollProblem({ ...rare, m: [['strength', Math.ceil(most * ROLL_MARGIN)]] }, null)).toBeNull();
    expect(rollProblem({ ...rare, m: [['strength', 999]] }, null)).toBe(`strength 999 past its most, ${most}`);
    expect(rollProblem({ ...rare, m: [['damageReduction', 63, 1]] }, null)).toMatch(/^damageReduction 63 past/);
  });

  test('a stat no item has; D2 stats on an item that is no unique or set item', () => {
    expect(rollProblem({ ...rare, m: [['allSkills', 2]] }, null)).toBe('allSkills: a stat no item has');
    expect(rollProblem({ ...rare, s: [['item_allskills', 2]] }, null)).toBe('D2 stats on an item that is no unique or set item');
  });

  test("a unique: each stat within its row, no more stats than its row, a unique the tables have, its base's defense", () => {
    expect(rollProblem(crown([['item_allskills', 1], ['vitality', 18]]), tables)).toBeNull();
    expect(rollProblem(crown([['item_allskills', 20]]), tables)).toBe('Peasant Crown: item_allskills 20 outside its row');
    expect(rollProblem(crown([['item_allskills', 1], ['vitality', 18], ['item_magicbonus', 46]]), tables)).toBe('Peasant Crown: more stats than its row');
    expect(rollProblem(crown([['item_allskills', 1], ['item_magicbonus', 18]]), tables)).toBe('Peasant Crown: item_magicbonus 18 outside its row');
    expect(rollProblem({ ...crown([['item_allskills', 1]]), n: 'Crown of Ages' }, tables)).toBe('Crown of Ages: a unique the game has none of');
    expect(rollProblem(crown([['item_allskills', 1]], 54), tables)).toBeNull();
    expect(rollProblem(crown([['item_allskills', 1]], 400), tables)).toBe('War Hat: defense 400 past its base\'s');
    // Without the tables a unique is held to its shape alone.
    expect(rollProblem(crown([['item_allskills', 20]]), null)).toBeNull();
    expect(rollProblem({ i: 'x3', b: 'War Hat', t: 'head', r: 'u', n: 'Peasant Crown', l: 36, m: [['life', 5000]] }, null)).toBe('a unique without its stats');
  });

  test("a property's par and its fixed min and max: a per-level stat, a length of 0", () => {
    const reaper: ItemTables = { uniques: { "The Reaper's Toll": { props: [{ stats: [{ stat: 'coldlength', func: 17 }], min: 4, max: 44 }, { stats: [{ stat: 'item_hp_perlevel', func: 17 }], min: 0, max: 0, par: 8 }] } } };
    const toll = (s: [string, number][]) => ({ i: 'x4', b: 'Thresher', t: 'weapon', r: 'u' as const, n: "The Reaper's Toll", l: 75, s });
    expect(rollProblem(toll([['coldlength', 0], ['item_hp_perlevel', 8]]), reaper)).toBeNull();
    expect(rollProblem(toll([['coldlength', 0], ['item_hp_perlevel', 80]]), reaper)).toMatch(/item_hp_perlevel 80 outside/);
  });
});

describe('a charm in the Charms window (HOR-1367), rolls.ts charmFault', () => {
  const CLASSES = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'] as const;
  const charm = (b: string, m: [string, number][]) => ({ i: 'c1', b, t: 'charm', r: 'm' as const, n: `${b} of Test`, l: 99, m });

  test("every charm the game rolls, at every item level and for every class, and Gheed's Fortune", () => {
    useItemStats(ITEM_STATS);
    const faults: unknown[] = [];
    for (const name of Object.keys(CHARM_CEILINGS))
      for (const ilvl of [1, 12, 30, 50, 70, 91, 99])
        for (let n = 0; n < 60; n++) {
          const item = rollBase(name, 'magic', 0, ilvl, CLASSES[n % CLASSES.length]);
          const why = charmFault(packed(item), null)?.why;
          if (why) faults.push([item.name, item.mods, why]);
        }
    const gheed = uniqueList().find((u) => u.name === "Gheed's Fortune")!;
    for (let n = 0; n < 30; n++) {
      const why = charmFault(packed(makeUnique(gheed, 0, 62 + n)), null)?.why;
      if (why) faults.push(['Gheed', why]);
    }
    expect(faults).toEqual([]);
  });

  test("a mod past its base's own most, with no margin: a Small Charm's 21 life, a Grand Charm's +2 skiller or 46 life", () => {
    expect(charmFault(charm('Small Charm', [['life', 20]]), null)).toBeNull();
    expect(charmFault(charm('Small Charm', [['life', 21]]), null)?.why).toBe("life 21 past a Small Charm's most, 20");
    expect(charmFault(charm('Grand Charm', [['skilltab0', 1]]), null)).toBeNull();
    expect(charmFault(charm('Grand Charm', [['skilltab0', 2]]), null)?.why).toBe("skilltab0 2 past a Grand Charm's most, 1");
    // "of Vita" at affix level 110 (46-50) is a row no item reaches: affixLevel stops at 99.
    expect(charmFault(charm('Grand Charm', [['life', 45]]), null)).toBeNull();
    expect(charmFault(charm('Grand Charm', [['life', 46]]), null)?.fault).toBe('range');
    expect(charmFault(charm('Small Charm', [['skilltab0', 1]]), null)?.why).toBe("skilltab0: no stat of a Small Charm's");
  });

  test("not a charm; a rare one; a unique that is none of the game's three; more affixes than a prefix and a suffix", () => {
    expect(charmFault({ ...charm('Small Charm', []), t: 'ring' }, null)?.why).toBe('no charm in the Charms window');
    expect(charmFault(charm('Ring', [['life', 1]]), null)?.why).toBe('no charm in the Charms window');
    expect(charmFault({ ...charm('Small Charm', [['life', 5]]), r: 'r' }, null)?.why).toBe('a charm that is neither magic nor unique');
    expect(charmFault({ ...charm('Grand Charm', []), r: 'u', n: 'Harlequin Crest', s: [['item_allskills', 2]] }, null)?.fault).toBe('unique');
    // Mods are one prefix's and one suffix's: two suffixes, two prefixes, a skiller with a second prefix are none.
    expect(charmFault(charm('Grand Charm', [['mana', 5], ['life', 5]]), null)).toBeNull();
    expect(charmFault(charm('Grand Charm', [['fireMinDamage', 5], ['fireMaxDamage', 9], ['strength', 2]]), null)).toBeNull();
    expect(charmFault(charm('Grand Charm', [['life', 5], ['mana', 5], ['strength', 2]]), null)?.why).toBe("mods no prefix and suffix of a Grand Charm's give");
    expect(charmFault(charm('Grand Charm', [['life', 5], ['strength', 2]]), null)?.fault).toBe('stat');
    expect(charmFault(charm('Grand Charm', [['skilltab0', 1], ['mana', 5]]), null)?.fault).toBe('stat');
    expect(charmFault(charm('Small Charm', [['maxDamage', 1], ['maxDamage', 1]]), null)).toBeNull();
  });

  // HOR-6135: the ubers' two, held to their rows as Gheed's Fortune is.
  test('the Hellfire Torch and Annihilus within their rows, and not past them', () => {
    const allSkills = { stats: [{ stat: 'item_allskills', func: 1 }], min: 1, max: 1 };
    const exp = { stats: [{ stat: 'item_addexperience', func: 1 }], min: 5, max: 10 };
    const classSkills = { stats: [{ stat: 'item_addclassskills', func: 36 }], min: 0, max: 6 };
    const tables = { uniques: { Annihilus: { props: [allSkills, exp] }, 'Hellfire Torch': { props: [classSkills] } } };
    const annihilus = (s: [string, number][]) => ({ ...charm('Small Charm', []), r: 'u' as const, n: 'Annihilus', s });
    expect(charmFault(annihilus([['item_allskills', 1], ['item_addexperience', 10]]), tables)).toBeNull();
    expect(charmFault(annihilus([['item_allskills', 1], ['item_addexperience', 11]]), tables)?.fault).toBe('unique');
    expect(charmFault(annihilus([['item_allskills', 2], ['item_addexperience', 5]]), tables)?.fault).toBe('unique');
    // +3 to one class's skills: the class is the stat's param, its levels its value.
    const torch = { ...charm('Large Charm', []), r: 'u' as const, n: 'Hellfire Torch', s: [['item_addclassskills', 3, 3]] as [string, number, number][] };
    expect(charmFault(torch, tables)).toBeNull();
  });
});
