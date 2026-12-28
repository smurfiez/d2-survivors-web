// D2's set items (HOR-174): setList.ts's 127 on their own bases, rolled from setitems.txt's rows with their green
// bonuses, their bonuses and their sets' on as D2 turns them on, worded as D2 1.14's box, dropped by D2's quality roll
// and its base, gambled, saved and checked as uniques are.
import { D2R_SET_ITEMS } from '../src/game/d2rItems.ts';
import { simRandom } from '../src/game/simRandom.ts';
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import {
  baseList,
  describeItem,
  gamble,
  gambleOffer,
  gearTotals,
  leftHandTotals,
  makeSetItem,
  readItem,
  requiredLevel,
  rollItem,
  rollMatches,
  setItemList,
  setOf,
  withSetBonuses,
  type EquipSlot,
  type Item,
} from '../src/game/items.ts';
import { bonusPlacesOn, describeStats, rollSetItemStats, setBonusStats, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { SET_ITEMS } from '../src/game/setList.ts';
import { packItem, unpackItem } from '../src/leaderboard/pack.ts';
import { rollProblem, type ItemTables } from '../src/leaderboard/rolls.ts';
import { faultLine } from '../src/game/saveCheck.ts';
import { SET_ITEMS as EXTRACTED, SETS } from '../tools/item-codes.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';

afterAll(() => useItemStats(null));
beforeEach(() => useItemStats(ITEM_STATS));

const set = (name: string, ilvl = 30) => makeSetItem(SET_ITEMS.find((s) => s.name === name)!, 10, ilvl);
const copy = (item: Item): Item => JSON.parse(JSON.stringify(item));
const angelic = () => ({ weapon: set('Angelic Sickle'), body: set('Angelic Mantle'), ring1: set('Angelic Halo'), amulet: set('Angelic Wings') });

describe('the list', () => {
  test("setitems.txt's 127 in 32 sets, each on a base of the game's, as the extraction names them", () => {
    // And D2R's Bane's Garments after them (HOR-9458), its rows the repo's (tools/d2r-items.ts).
    expect(SET_ITEMS.slice(127).map((s) => s.name)).toEqual(D2R_SET_ITEMS.map((s) => s.name));
    const CLASSIC = SET_ITEMS.slice(0, 127);
    expect(new Set(CLASSIC.map((s) => s.set)).size).toBe(32);
    expect(new Set(CLASSIC.map((s) => s.name)).size).toBe(127);
    const bases = new Set(baseList().map((b) => b.name));
    for (const s of CLASSIC) {
      expect(bases.has(s.base), s.base).toBe(true);
      expect(EXTRACTED[s.name]?.[1], s.name).toBe(s.base);
      expect(SETS[s.set], s.set).toBeDefined();
    }
    expect(Object.keys(EXTRACTED).sort()).toEqual(CLASSIC.map((s) => s.name).sort());
    // D2's displayed names, not the table's keys.
    expect(EXTRACTED["Sander's Paragon"][0]).toBe("McAuley's Paragon");
    expect(setItemList().map((s) => s.lvl)).toEqual([...setItemList().map((s) => s.lvl)].sort((a, b) => a - b));
  });

  test('a set and its pieces in D2 order', () => {
    expect(setOf(set('Angelic Halo'))).toEqual({ set: 'Angelic Raiment', pieces: ['Angelic Sickle', 'Angelic Mantle', 'Angelic Halo', 'Angelic Wings'] });
    expect(setOf({ rarity: 'unique', name: 'Angelic Halo' })).toBeNull();
  });
});

describe('a set item rolls', () => {
  test("its own properties and its green bonuses, within setitems.txt's ranges, from a seed it keeps", () => {
    (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
    try {
      for (let i = 0; i < 50; i++) {
        const ward = set("Civerb's Ward");
        expect(ward).toMatchObject({ rarity: 'set', base: 'Large Shield', name: "Civerb's Ward", type: 'shield' });
        expect(ward.stats).toEqual([
          { stat: 'armorclass', value: 15 },
          { stat: 'toblock', value: 15 },
        ]);
        const [[mana], [poison]] = ward.bonus!;
        expect(mana.stat).toBe('maxmana');
        expect(mana.value).toBeGreaterThanOrEqual(21);
        expect(mana.value).toBeLessThanOrEqual(22);
        expect(poison.value).toBeGreaterThanOrEqual(25);
        expect(poison.value).toBeLessThanOrEqual(26);
        expect(rollMatches(ward)).toBe(true);
        expect(rollMatches({ ...copy(ward), bonus: [[{ stat: 'maxmana', value: 40 }], ward.bonus![1]] })).toBe(false);
      }
    } finally {
      (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = false;
    }
  });

  test('its mods are its own stats alone; without the tables its base stat, and it rolls them once they come', () => {
    const mantle = set('Angelic Mantle');
    expect(mantle.mods.some((m) => m.stat === 'damageReduced' && m.value === 3)).toBe(true);
    expect(mantle.mods.some((m) => m.stat === 'damageReduction' && m.value === 150 / 60)).toBe(false);
    useItemStats(null);
    const bare = set('Angelic Halo');
    expect(bare.stats).toBeUndefined();
    useItemStats(ITEM_STATS);
    const read = readItem(copy(bare))!;
    expect(read.stats).toEqual([
      { stat: 'hpregen', value: 6 },
      { stat: 'maxhp', value: 20 },
    ]);
    expect(read.bonus).toHaveLength(2);
  });

  test("its Required Level is setitems.txt's lvl req", () => {
    expect(requiredLevel(set('Angelic Wings'))).toBe(12);
  });
});

describe('bonuses on', () => {
  const worn = (...names: string[]) => new Set(names);
  const angelicPieces = ['Angelic Sickle', 'Angelic Mantle', 'Angelic Halo', 'Angelic Wings'];
  const civerb = ["Civerb's Ward", "Civerb's Icon", "Civerb's Cudgel"];

  test('by count: place k once k + 2 of its set are worn, it among them', () => {
    expect(bonusPlacesOn('Angelic Halo', angelicPieces, worn('Angelic Halo'))).toEqual([]);
    expect(bonusPlacesOn('Angelic Halo', angelicPieces, worn('Angelic Halo', 'Angelic Wings'))).toEqual([0]);
    expect(bonusPlacesOn('Angelic Halo', angelicPieces, worn(...angelicPieces))).toEqual([0, 1]);
    expect(bonusPlacesOn('Angelic Halo', angelicPieces, worn('Angelic Sickle', 'Angelic Wings'))).toEqual([]);
  });

  test("by item (Civerb's Ward): place k with its set's kth other piece worn", () => {
    expect(bonusPlacesOn("Civerb's Ward", civerb, worn("Civerb's Ward", "Civerb's Cudgel"))).toEqual([1]);
    expect(bonusPlacesOn("Civerb's Ward", civerb, worn("Civerb's Ward", "Civerb's Icon"))).toEqual([0]);
    expect(bonusPlacesOn("Civerb's Ward", civerb, worn(...civerb))).toEqual([0, 1]);
  });

  test("the set's own: its partial ones from two, the full set's with all of it", () => {
    const stats = setBonusStats('Angelic Raiment')!;
    expect(stats.partial[0]).toEqual([{ stat: 'dexterity', value: 10 }]);
    expect(stats.full.filter((s) => s.stat.endsWith('resist')).map((s) => s.value)).toEqual([25, 25, 25, 25]);
    // Worked out once, drawing no number.
    seedRandom(1);
    const before = simRandom();
    seedRandom(1);
    setBonusStats("Civerb's Vestments");
    expect(simRandom()).toBe(before);
  });

  test('one piece adds nothing; two add their green bonuses and the set\'s first partial one; all four the full set', () => {
    const { weapon, body, ring1, amulet } = angelic();
    const alone = gearTotals({ ring1 });
    expect(gearTotals({ ring1 })).toEqual(alone);
    expect(withSetBonuses({ ring1 })).toEqual({ ring1 });
    const two = gearTotals({ body, ring1 });
    const twoApart = { ...gearTotals({ body }), ...{} };
    expect(two.dexterity).toBe(10);
    // The Mantle's first place: +150 Defense, as Damage Reduction.
    expect(two.damageReduction - twoApart.damageReduction).toBeGreaterThan(150 / 60 - 0.01);
    expect(two.magicFind).toBe(0);
    const all = gearTotals({ weapon, body, ring1, amulet });
    expect(all.dexterity).toBe(10);
    expect(all.fireResist).toBe(25 + 50);
    expect(all.coldResist).toBe(25);
    // The Halo's second place and the full set's: 50 + 40.
    expect(all.magicFind).toBe(90);
    expect(all.allSkills).toBe(1);
    expect(all.halfFreeze).toBe(1);
  });

  test("the set's own bonuses go on one of its pieces that isn't a weapon, so no hand takes them as its weapon's", () => {
    const { weapon, body } = angelic();
    const on = withSetBonuses({ weapon, body });
    expect(on.weapon!.mods.some((m) => m.stat === 'dexterity')).toBe(false);
    expect(on.body!.mods.some((m) => m.stat === 'dexterity')).toBe(true);
    // The Sickle's own green place: Enhanced Damage on the weapon itself.
    expect(on.weapon!.mods.some((m) => m.stat === 'enhancedDamage' && m.value === 75)).toBe(true);
    // The items themselves are left as they are.
    expect(weapon.mods.some((m) => m.stat === 'enhancedDamage')).toBe(false);
  });

  test("a set worn all in the hands gives its own bonuses to both hands' blows, as D2 gives them to the character (HOR-4644)", () => {
    const deadly = { stats: [{ stat: 'item_deadlystrike', func: 1 }], min: 20, max: 20 };
    useItemStats({ ...ITEM_STATS, sets: { ...ITEM_STATS.sets, "Bul-Kathos' Children": { partial: [], full: [deadly] } } });
    const t = gearTotals({ weapon: set("Bul-Kathos' Sacred Charge"), shield: set("Bul-Kathos' Tribal Guardian") });
    expect(t.deadlyStrike).toBe(20);
    expect(leftHandTotals(t)!.deadlyStrike).toBe(20);
  });

  test('two of one piece count once', () => {
    const halo = set('Angelic Halo');
    const other = set('Angelic Halo');
    expect(gearTotals({ ring1: halo, ring2: other }).dexterity).toBe(0);
  });
});

describe("D2's box", () => {
  const texts = (item: Item, worn: Partial<Record<EquipSlot, Item>> = {}) => describeItem(item, 'paladin', 30, undefined, worn).lines;

  test('its base under its name, its own properties, then its set in gold, each piece green when worn, red when not', () => {
    const gear = angelic();
    const box = describeItem(gear.ring1, 'paladin', 30, undefined, { ring1: gear.ring1, amulet: gear.amulet });
    expect(box.base).toBe('Ring');
    const lines = box.lines;
    const at = lines.findIndex((l) => l.text === 'Angelic Raiment');
    expect(lines[at].tone).toBe('gold');
    expect(lines.slice(at + 1, at + 5).map((l) => [l.text, l.tone ?? null, l.unusable])).toEqual([
      ['Angelic Sickle', null, true],
      ['Angelic Mantle', null, true],
      ['Angelic Halo', 'set', false],
      ['Angelic Wings', 'set', false],
    ]);
    // Its first green bonus is on with two worn, before the set; the set's first partial bonus after it, in gold.
    expect(lines.slice(0, at).some((l) => l.tone === 'set' && l.text.includes('Attack Rating'))).toBe(true);
    expect(lines.slice(at + 5).filter((l) => !l.inert).map((l) => [l.text, l.tone])).toEqual([['+10 to Dexterity', 'gold']]);
  });

  test('HOR-3159: every bonus is listed, the ones off in grey with no tone, each where it falls in its row', () => {
    const gear = angelic();
    const two = { ring1: gear.ring1, amulet: gear.amulet };
    const lines = texts(gear.ring1, two);
    const at = lines.findIndex((l) => l.text === 'Angelic Raiment');
    // The set's own: the first partial on (gold) with two worn; the second and the full set's grey, in sets.txt's order.
    const after = lines.slice(at + 5).map((l) => [l.text, l.tone ?? null, !!l.inert]);
    expect(after[0]).toEqual(['+10 to Dexterity', 'gold', false]);
    expect(after.slice(1).every(([, tone, inert]) => tone === null && inert)).toBe(true);
    expect(after.map(([text]) => text)).toEqual(expect.arrayContaining(['+50 to Mana', 'All Resistances +25']));
    // Its own green bonuses: each of its rows, the ones two worn don't turn on grey.
    const own = lines.slice(0, at).filter((l) => l.tone === 'set' || l.inert);
    expect(own.length).toBeGreaterThan(lines.slice(0, at).filter((l) => l.tone === 'set').length);
    // Carried, all of its own are grey; worn whole, none of the set's is.
    expect(texts(set('Angelic Halo'), two).filter((l) => l.tone === 'set' && !['Angelic Halo', 'Angelic Wings'].includes(l.text))).toEqual([]);
    expect(texts(gear.amulet, gear).filter((l) => l.inert)).toEqual([]);
  });

  test('carried, not worn, its own green bonuses are off; the set still reads what is worn', () => {
    const gear = angelic();
    const carried = set('Angelic Halo');
    const lines = texts(carried, { amulet: gear.amulet, body: gear.body });
    expect(lines.some((l) => l.tone === 'set' && !['Angelic Mantle', 'Angelic Wings'].includes(l.text))).toBe(false);
    expect(lines.find((l) => l.text === 'Angelic Halo')!.unusable).toBe(true);
  });

  test('all of it worn: every green bonus and the full set, all four resistances as one line', () => {
    const gear = angelic();
    const lines = texts(gear.amulet, gear);
    const gold = lines.filter((l) => l.tone === 'gold').map((l) => l.text);
    expect(gold).toContain('All Resistances +25');
    expect(gold).toContain('+10 to Dexterity');
    expect(gold).toContain('+50 to Mana');
    expect(lines.filter((l) => l.tone === 'set').map((l) => l.text)).toEqual(expect.arrayContaining(['+75 to Life', '+1 to All Skills']));
  });
});

describe('drops', () => {
  test("D2's quality roll gives set items between rare and unique, each on its own base and in reach of the item level", () => {
    seedRandom(7);
    const found: Item[] = [];
    for (let i = 0; i < 20000; i++) {
      const item = rollItem(20, 300, { cls: 'paladin', difficulty: 'nightmare' });
      if (item.rarity === 'set') found.push(item);
    }
    expect(found.length).toBeGreaterThan(20);
    for (const item of found) {
      const def = SET_ITEMS.find((s) => s.name === item.name)!;
      expect(def.base).toBe(item.base);
      expect(def.lvl).toBeLessThanOrEqual(60);
    }
  });

  test('no set item for Charsi, and an act boss\'s rare-or-better is never a magic fallback', () => {
    seedRandom(3);
    for (let i = 0; i < 3000; i++) {
      expect(rollItem(30, 300, { cls: 'sorceress', uniqueBoost: 0, bestBases: true }).rarity).not.toBe('set');
      // A charm is magic whatever its roll (HOR-1367), as D2's.
      const item = rollItem(30, 300, { cls: 'sorceress', minRarity: 'rare' });
      expect(item.type === 'charm' ? ['magic'] : ['rare', 'set', 'unique']).toContain(item.rarity);
    }
  });

  test("a gamble's set roll gives one of the base's it turned into (HOR-5561), else magic", () => {
    seedRandom(11);
    let sets = 0;
    for (let i = 0; i < 400; i++) {
      for (const offered of gambleOffer(60, 85, 'amazon', 12)) {
        const item = gamble(offered, 85, 60, 'amazon');
        if (item.rarity !== 'set') continue;
        sets++;
        expect(SET_ITEMS.find((s) => s.name === item.name)!.base).toBe(item.base);
        expect(item.base).toBe(offered.base);
      }
    }
    expect(sets).toBeGreaterThan(0);
  });
});

describe('the save and the leaderboard', () => {
  test('a set item reads back as it was, its green bonuses with it; a bonus on anything else is refused', () => {
    const ward = set("Civerb's Ward");
    expect(readItem(copy(ward))).toEqual(ward);
    expect(readItem({ ...copy(ward), rarity: 'unique' })?.bonus).toBeUndefined();
    expect(readItem({ ...copy(ward), rarity: 'unique', bonus: ward.bonus })).toBeNull();
    expect(readItem({ ...copy(ward), stats: undefined })).toBeNull();
    expect(readItem({ ...copy(ward), bonus: [[], [], [], [], [], []] })).toBeNull();
  });

  test("packed for a record and back, within its row; an edited green bonus is outside it and reads red", () => {
    const tables = ITEM_STATS as unknown as ItemTables;
    const halo = set('Angelic Halo');
    const packed = packItem(copy(halo))!;
    expect(packed.r).toBe('s');
    expect(readItem(unpackItem(packed))).toMatchObject({ name: 'Angelic Halo', stats: halo.stats, bonus: halo.bonus });
    expect(rollProblem(packed, tables)).toBeNull();
    const edited = { ...packed, g: [packed.g![0], [['item_magicbonus', 500]]] as typeof packed.g };
    expect(rollProblem(edited!, tables)).toBe("Angelic Halo: a green bonus's item_magicbonus 500 outside its row");
    expect(faultLine({ ...copy(halo), bonus: [halo.bonus![0], [{ stat: 'item_magicbonus', value: 500 }]] })).toBe("Not legit: stats outside its set item's");
    expect(rollProblem({ ...packed, s: undefined }, tables)).toBe('a set item without its stats');
  });

  test('one dropped where the tables have no set items is legit to the game and the service alike, its base mod alone (HOR-2987)', () => {
    const { setItems: _, ...older } = ITEM_STATS as ItemStatData;
    useItemStats(older);
    const tables = older as unknown as ItemTables;
    for (const s of SET_ITEMS) {
      const bare = makeSetItem(s, 10, 99);
      expect(bare.stats, s.name).toBeUndefined();
      const packed = packItem(copy(bare))!;
      expect([s.name, faultLine(bare), rollProblem(packed, tables), rollProblem(packed, null)]).toEqual([s.name, null, null, null]);
    }
    // An affix or green bonuses on one are no drop's: both refuse it.
    const halo = makeSetItem(SET_ITEMS.find((s) => s.name === 'Angelic Halo')!, 10, 99);
    const affixed = { ...copy(halo), mods: [...halo.mods, { stat: 'strength' as const, value: 5 }] };
    expect(faultLine(affixed)).toBe("Not legit: stats outside its set item's");
    expect(rollProblem(packItem(copy(affixed))!, tables)).toBe('a set item without its stats');
    expect(rollProblem({ ...packItem(copy(halo))!, g: [[['maxhp', 20]]] }, tables)).toBe('a set item without its stats');
  });
});

const REAL_TABLES = 'public/d2/itemstats.json';
const real = existsSync(REAL_TABLES) ? (JSON.parse(readFileSync(REAL_TABLES, 'utf8')) as ItemStatData) : null;
describe.skipIf(!real?.setItems)('with the real tables', () => {
  test('every set item and every set rolls, and each of its lines reads', () => {
    useItemStats(real);
    for (const s of SET_ITEMS) {
      const rolled = rollSetItemStats(s.name, 99);
      expect(rolled, s.name).not.toBeNull();
      for (const stats of [rolled!.stats, ...(rolled!.bonus ?? [])]) {
        for (const line of describeStats(stats, 50)) expect(line.text, s.name).not.toMatch(/%[+ds]|undefined|NaN/);
      }
    }
    for (const name of new Set(SET_ITEMS.map((s) => s.set))) {
      const stats = setBonusStats(name);
      expect(stats, name).not.toBeNull();
      for (const line of describeStats([...stats!.partial.flat(), ...stats!.full], 50)) expect(line.text, name).not.toMatch(/%[+ds]|undefined|NaN/);
    }
  });
});
