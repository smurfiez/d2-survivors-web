// HOR-5561: the gamble is D2 1.14's (the owner's call, 1 Nov: "D2's list"). It offers gamble.txt's normal bases alone,
// beside its ring and amulet, picked alike from those a gamble's item level reaches, each made exceptional or elite at
// D2's GambleUber and GambleUltra chances as the offer fills (tests/gambleWindow.test.ts). Before it, the offer took only the highest tier in
// reach (HOR-3392), all elite late: 13 bases were never offered, and 50 uniques could never be gambled.
// HOR-3392's belts still hold: every elite belt is a gamble's, as an upgrade of a normal one.
// HOR-6240: the owner's call, 3 Nov ("own kinds back"): beside gamble.txt, the orbs, staves, wands and scepters, so a
// Sorceress is offered a weapon again (none of hers is on D2's list, and the class filter hid the rest).
// HOR-8935: the owner's call, 1 Dec ("add them to gamble"): and the Barbarian's helms and the Druid's pelts
// (tests/gambleClassHelms.test.ts).
import { describe, expect, test } from 'vitest';
import { seedRandom } from './random.ts';
import { ROSTER } from '../src/game/classes/index.ts';
import { SET_ITEMS } from '../src/game/setList.ts';
import { baseCap, baseList, gamble, gambleChains, gambleOffer, gambleRefill, isGambleBase, rollItem, uniqueList, type BaseRow } from '../src/game/items.ts';

// Lowest qlvl first, as items.ts KINDS sorts them.
const ROWS = baseList().sort((a, b) => a.qlvl - b.qlvl);
const BY_NAME = new Map(ROWS.map((row) => [row.name, row]));
/** A base's kind as items.ts KINDS keys it: its kind, a class's own item, a circlet, else its type. */
const kindOf = (row: BaseRow) => row.kind ?? (row.cls ? `${row.type}-${row.cls}` : row.itype === 'circ' ? 'circlet' : row.type);
const CLASSES = ROSTER.map((entry) => entry.id);
const CHAINS = gambleChains();
const NORMAL = new Set(CHAINS.map(([normal]) => normal));
const CHAIN_OF = new Map(CHAINS.flatMap((chain) => chain.map((name) => [name, chain] as const)));
/** A place of an offer filled with `base`, which gambleRefill fills again at item levels for character level `clvl`. */
const place = (base: string, type: string) => ({ id: 'x', base, type, rarity: 'normal', name: base, level: 60, mods: [], gambleRoll: { from: base, ilvl: 99 } }) as never;
/** The base a place filled with `base` shows, its item level rolled for character level `clvl` (past 103: always 99). */
const filled = (base: string, type: string, clvl: number) => gambleRefill(place(base, type), clvl)!.base;

/** Every base offered to any class at character level `clvl`, over `seeds` offers each. */
function offered(clvl: number, seeds = 300) {
  const bases = new Set<string>();
  for (let seed = 1; seed <= seeds; seed++) {
    seedRandom(seed);
    for (const cls of CLASSES) for (const item of gambleOffer(60, clvl, cls, 12)) bases.add(item.gambleRoll!.from);
  }
  return bases;
}

describe("the gamble's bases (HOR-5561)", () => {
  test("gamble.txt's 123 normal bases, the 17 orbs, staves, wands and scepters and the 10 class helms, each with its exceptional and elite versions", () => {
    expect(CHAINS).toHaveLength(150);
    for (const chain of CHAINS) expect(chain.map((name) => BY_NAME.get(name)?.tier), chain.join(' > ')).toEqual([0, 1, 2]);
    // Each chain is one kind (a base and its upgrades), and every normal orb, staff, wand and scepter is on the list.
    for (const chain of CHAINS) expect(new Set(chain.map((name) => kindOf(BY_NAME.get(name)!))).size, chain.join(' > ')).toBe(1);
    const own = ROWS.filter((row) => row.tier === 0 && ['orb', 'staff', 'wand', 'scepter'].includes(row.kind as string)).map((row) => row.name);
    expect(own).toHaveLength(17);
    for (const name of own) expect(NORMAL.has(name), name).toBe(true);
    // No other class's item but the Assassin's claws, the Sorceress's orbs, the Barbarian's helms and the Druid's pelts.
    for (const name of NORMAL) {
      const row = BY_NAME.get(name)!;
      if (row.cls) expect(['assassin', 'sorceress', 'barbarian', 'druid'], name).toContain(row.cls);
    }
  });

  test('at level 99: only the list\'s bases, every one of them, and the ring and amulet', () => {
    const bases = offered(99);
    // HOR-7242: and the quivers, Arrows and Bolts, beside the chains (tests/gambleQuivers.test.ts).
    for (const name of bases) expect(name === 'Ring' || name === 'Amulet' || name === 'Arrows' || name === 'Bolts' || NORMAL.has(name), name).toBe(true);
    expect([...NORMAL].filter((name) => !bases.has(name))).toEqual([]);
    expect(bases.has('Ring') && bases.has('Amulet')).toBe(true);
  });

  test('at level 10: only the bases a gamble item level of 14 or less reaches', () => {
    for (const name of offered(10, 100)) expect(BY_NAME.get(name)!.qlvl, name).toBeLessThanOrEqual(14);
  });

  test("a class is offered only what it finds its own: a class's item to that class alone, no other class's weapon kind", () => {
    seedRandom(5);
    const wields: Record<string, string[]> = { sorceress: ['orb', 'staff'], necromancer: ['wand', 'dagger', 'staff'], paladin: ['scepter', 'mace', 'staff'] };
    for (let i = 0; i < 200; i++)
      for (const cls of CLASSES)
        for (const item of gambleOffer(60, 99, cls, 12)) {
          const row = BY_NAME.get(item.gambleRoll!.from)!;
          if (row.cls) expect(cls, item.base).toBe(row.cls);
          for (const [owner, kinds] of Object.entries(wields))
            if (owner !== cls && ['orb', 'wand', 'scepter'].includes(row.kind as string) && kinds.includes(row.kind as string)) expect(cls, item.base).toBe(owner);
        }
  });

  test('every class can be offered a weapon it wields: the Sorceress orbs and staves, the Necromancer wands, the Paladin scepters (HOR-6240)', () => {
    const kinds = new Map<string, Set<string>>(CLASSES.map((cls) => [cls, new Set()]));
    for (let seed = 1; seed <= 300; seed++) {
      seedRandom(seed);
      for (const cls of CLASSES) for (const item of gambleOffer(60, 99, cls, 12)) {
        const kind = BY_NAME.get(item.gambleRoll!.from)!.kind;
        if (kind) kinds.get(cls)!.add(kind);
      }
    }
    for (const cls of CLASSES) expect(kinds.get(cls)!.size, cls).toBeGreaterThan(0);
    expect([...kinds.get('sorceress')!].sort()).toEqual(['orb', 'staff']);
    expect(kinds.get('necromancer')!.has('wand')).toBe(true);
    expect(kinds.get('paladin')!.has('scepter')).toBe(true);
  });

  test("an old offer's bases are no gamble's: an elite base, an elite scepter, an elite orb", () => {
    for (const name of ['Demonhead', 'Caduceus', 'Zakarum Shield', 'Dimensional Shard']) expect(isGambleBase(name), name).toBe(false);
    for (const name of ['Ring', 'Amulet', 'Mask', 'Circlet', 'Katar', 'Eagle Orb', 'War Staff', 'Grim Wand', 'Scepter']) expect(isGambleBase(name), name).toBe(true);
  });
});

describe("a gamble's upgrade, as its window fills (HOR-5561)", () => {
  test('a Mask at item level 99: exceptional (Death Mask) at 90 a level, else elite (Demonhead) at 33 a level', () => {
    seedRandom(7);
    const n = 40_000;
    const tally = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const base = filled('Mask', 'head', 104);
      tally.set(base, (tally.get(base) ?? 0) + 1);
    }
    const uber = ((99 - BY_NAME.get('Death Mask')!.qlvl) * 90 + 1) / 10_000;
    const ultra = (1 - uber) * (((99 - BY_NAME.get('Demonhead')!.qlvl) * 33 + 1) / 10_000);
    expect((tally.get('Death Mask') ?? 0) / n).toBeCloseTo(uber, 2);
    expect((tally.get('Demonhead') ?? 0) / n).toBeCloseTo(ultra, 2);
    expect([...tally.keys()].sort()).toEqual(['Death Mask', 'Demonhead', 'Mask']);
  });

  test("below the exceptional's qlvl, no upgrade at all", () => {
    seedRandom(8);
    const below = BY_NAME.get('War Hat')!.qlvl - 1;
    // Character level `below` − 4 rolls item levels up to `below` at most.
    for (let i = 0; i < 3000; i++) expect(filled('Cap', 'head', below - 4)).toBe('Cap');
  });

  test('a unique or set item comes from the base the window shows', () => {
    seedRandom(9);
    let special = 0;
    for (let i = 0; i < 300; i++)
      for (const offer of gambleOffer(60, 99, 'paladin', 12)) {
        const item = gamble(offer, 99, 60, 'paladin');
        if (item.rarity !== 'unique' && item.rarity !== 'set') continue;
        special++;
        expect(item.base, `${item.name} from ${offer.base}`).toBe(offer.base);
      }
    expect(special).toBeGreaterThan(0);
  });

  test("every unique and set item on a gamble's base or its upgrade can be gambled by level 99", () => {
    const uniques = uniqueList().filter((u) => CHAIN_OF.has(u.base));
    const sets = SET_ITEMS.filter((s) => CHAIN_OF.has(s.base));
    // A gamble's item level reaches 99, every tier's qlvl too, so any whose lvl is 99 or less.
    expect(uniques.filter((u) => u.lvl > 99).map((u) => u.name)).toEqual([]);
    expect(sets.filter((s) => s.lvl > 99).map((s) => s.name)).toEqual([]);
    // The ones the old offer never could (HOR-5562), and the report's (HOR-5551).
    for (const name of ['Magefist', 'Goldwrap', 'The Scalper', 'Silks of the Victor', 'Black Hades', "Kira's Guardian", "Andariel's Visage"])
      expect(uniques.some((u) => u.name === name), name).toBe(true);
    for (const name of ["Milabrega's Robe", "Griswold's Heart", "Hwanin's Splendor"]) expect(sets.some((s) => s.name === name), name).toBe(true);
    // HOR-6240's kinds: an orb's, a staff's, a wand's and a scepter's, each a base or its upgrade.
    for (const name of ["The Oculus", "Death's Fathom", 'Ribcracker', "Mang Song's Lesson", 'Boneshade', "Heaven's Light", "Astreon's Iron Ward"])
      expect(uniques.some((u) => u.name === name), name).toBe(true);
    expect(sets.some((s) => s.name === "Tal Rasha's Lidless Eye")).toBe(true);
  });
});

describe("Charsi's stock (HOR-220)", () => {
  test('keeps the two highest of each kind', () => {
    const cap = baseCap(90);
    const kinds = new Map<string, BaseRow[]>();
    for (const row of ROWS) if (row.qlvl <= cap && row.type !== 'ring' && row.type !== 'amulet' && row.type !== 'charm') kinds.set(kindOf(row), [...(kinds.get(kindOf(row)) ?? []), row]);
    for (let seed = 1; seed <= 200; seed++) {
      seedRandom(seed);
      for (const cls of CLASSES) {
        const item = rollItem(60, 0, { itemLevel: 90, bestBases: true, cls });
        const row = BY_NAME.get(item.base);
        // A unique is any in reach (pickUnique), not on the base pick.
        if (item.rarity === 'unique' || !row || row.type === 'ring' || row.type === 'amulet' || row.type === 'charm') continue;
        const rows = kinds.get(kindOf(row))!;
        expect(rows.slice(-2).map((r) => r.name), item.base).toContain(item.base);
      }
    }
  });
});
