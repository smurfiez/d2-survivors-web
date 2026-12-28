// D2's runewords (HOR-180): runewordList.ts's 78, dropped finished as uniques are, each on a base of its item types with
// sockets enough for its runes, its properties and its runes' rolled from runes.txt's and gems.txt's rows, worded as D2's
// box (its runes in gold, "Socketed (n)" last), saved, kept on the Uniques tab's own stone and checked as uniques are.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import {
  baseCap,
  baseList,
  describeItem,
  isEthereal,
  makeRuneword,
  qualityChances,
  readItem,
  requiredLevel,
  rollItem,
  rollMatches,
  runewordBaseNames,
  runewordBaseOdds,
  runewordList,
  runewordPickOdds,
  runewordPicture,
  runesOf,
  RUNEWORD_SHARE,
  type Item,
} from '../src/game/items.ts';
import { socketsAt, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { D2R_RUNEWORD_NAMES, RUNES, RUNEWORDS, TERROR_RUNE_LEVEL, TOP_RUNES } from '../src/game/runewordList.ts';
import { keepUnique, keptOne, slotKey, uniqueSlot, UNIQUE_CATEGORIES } from '../src/game/uniquesTab.ts';
import { packItem, readPacked, unpackItem } from '../src/leaderboard/pack.ts';
import { rollProblem, type ItemTables } from '../src/leaderboard/rolls.ts';
import { D2R_RUNEWORD_ROWS } from '../tools/d2r-runewords.ts';
import { RUNEWORDS as EXTRACTED } from '../tools/item-codes.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';

const one = (stat: string, min: number, max = min) => ({ stats: [{ stat, func: 1 }], min, max });

// runes.txt's and gems.txt's rows for the runewords these tests make, as the tables have them (Steel: Tir El; Spirit:
// Tal Thul Ort Amn), and the bases' sockets (armor.txt and weapons.txt gemsockets, itemtypes.txt MaxSock1/25/40).
const TABLES: ItemStatData = {
  ...ITEM_STATS,
  runewords: {
    Steel: { name: 'Steel', props: [one('item_fasterattackrate', 25), one('item_maxdamage_percent', 20), one('tohit', 50)] },
    Spirit: { name: 'Spirit', props: [one('item_allskills', 2), one('maxmana', 89, 112), one('vitality', 22)] },
  },
  runes: {
    ...Object.fromEntries(RUNES.map((r) => [r.name, { weapon: [], helm: [], shield: [] }])),
    Tir: { weapon: [one('tohit', 2)], helm: [one('tohit', 2)], shield: [one('tohit', 2)] },
    El: { weapon: [one('tohit', 50), one('item_lightradius', 1)], helm: [one('armorclass', 15), one('item_lightradius', 1)], shield: [one('armorclass', 15), one('item_lightradius', 1)] },
    Tal: { weapon: [], helm: [one('poisonresist', 30)], shield: [one('poisonresist', 35)] },
  },
  bases: {
    ...ITEM_STATS.bases,
    'Phase Blade': { str: 25, sockets: [3, 4, 6] },
    'Crystal Sword': { sockets: [3, 4, 6] },
    'Mage Plate': { defense: [225, 261], str: 55, sockets: [3, 4, 4] },
    Monarch: { defense: [133, 148], str: 156, block: 22, sockets: [3, 4, 4] },
  },
  strings: { ...ITEM_STATS.strings, Socketable: 'Socketed' },
};

afterAll(() => useItemStats(null));
beforeEach(() => useItemStats(TABLES));

const BASES = new Map(baseList().map((b) => [b.name, b]));
const def = (name: string) => RUNEWORDS.find((d) => d.name === name)!;
const make = (name: string, base: string, ethereal = false, ilvl = 60) => makeRuneword(def(name), base, ethereal, 10, ilvl);
const copy = (item: Item): Item => JSON.parse(JSON.stringify(item));

describe('the list', () => {
  test("runes.txt's 78 complete runewords and D2R's 16 (HOR-7670), each named as the extraction keys it, its runes D2's", () => {
    expect(RUNEWORDS).toHaveLength(94);
    expect(D2R_RUNEWORD_NAMES.size).toBe(16);
    // 1.14d's by the install's rows, D2R's by the repo's (tools/d2r-runewords.ts), never both.
    expect(Object.keys(EXTRACTED).sort()).toEqual(RUNEWORDS.filter((d) => !D2R_RUNEWORD_NAMES.has(d.name)).map((d) => d.name).sort());
    expect(Object.keys(D2R_RUNEWORD_ROWS).sort()).toEqual([...D2R_RUNEWORD_NAMES].sort());
    expect(def('Mosaic').runes).toEqual(['Mal', 'Gul', 'Amn']);
    // Hustle's two rows, as D2R 3.4 names them: the same runes on body armour and on a weapon.
    expect([def('Hysteria').types, def('Mania').types]).toEqual([['tors'], ['weap']]);
    expect(RUNES.map((r) => r.name)).toHaveLength(33);
    expect(def('Enigma').runes).toEqual(['Jah', 'Ith', 'Ber']);
    expect(def('Infinity').runes).toEqual(['Ber', 'Mal', 'Ber', 'Ist']);
  });

  test("a runeword's level is its highest rune's, Terror's first tier's for one of the six top runes'", () => {
    expect(def('Steel').lvl).toBe(13);
    expect(def('Insight').lvl).toBe(27);
    expect(def('Spirit').lvl).toBe(25);
    expect(def('Enigma').lvl).toBe(TERROR_RUNE_LEVEL);
    for (const d of RUNEWORDS) expect(d.lvl >= TERROR_RUNE_LEVEL).toBe(d.runes.some((r) => TOP_RUNES.has(r)));
  });

  test('the Uniques tab keeps them on a stone of their own, after the weapons', () => {
    const stone = UNIQUE_CATEGORIES.find((c) => c.id === 'runeword')!;
    expect(stone.uniques).toHaveLength(94);
    expect(runewordList().every((r) => BASES.has(r.base))).toBe(true);
  });

  test("a missing one's picture is read from the tables as it's drawn: the list is made before they load", () => {
    expect(['Phase Blade', 'Crystal Sword']).toContain(runewordPicture('Steel'));
    useItemStats(null);
    expect(runewordPicture('Steel')).toBeNull();
  });
});

describe('the item', () => {
  test("rolled from its row and its runes' in what it's made on: a weapon's El, a helm's or armour's, a shield's", () => {
    const steel = make('Steel', 'Phase Blade');
    expect(steel.rarity).toBe('runeword');
    expect(steel.stats!.filter((s) => s.stat === 'tohit').map((s) => s.value)).toEqual([50, 2, 50]);
    expect(steel.stats!.some((s) => s.stat === 'item_lightradius')).toBe(true);
    const shield = make('Spirit', 'Monarch');
    expect(shield.stats!.find((s) => s.stat === 'poisonresist')?.value).toBe(35);
    expect(shield.stats!.find((s) => s.stat === 'vitality')?.value).toBe(22);
  });

  test("its box: the runes in gold under its name, D2's Socketed (n) last, and its highest rune's Required Level", () => {
    const box = describeItem(make('Steel', 'Phase Blade'), 'barbarian', 30);
    expect([box.name, box.base]).toEqual(['Steel', 'Phase Blade']);
    expect(box.lines[0]).toMatchObject({ text: "'TirEl'", tone: 'gold' });
    expect(box.lines.at(-1)!.text).toBe('Socketed (2)');
    expect(runesOf({ rarity: 'runeword', name: 'Spirit' })).toEqual(['Tal', 'Thul', 'Ort', 'Amn']);
    expect(requiredLevel(make('Spirit', 'Crystal Sword'))).toBe(25);
  });

  test("ethereal: its base damage or defense half again, and D2's line before its sockets", () => {
    const plate = make('Spirit', 'Monarch', true);
    expect(isEthereal(plate)).toBe(true);
    expect(plate.defense).toBeGreaterThanOrEqual(Math.floor((133 * 3) / 2));
    expect(describeItem(plate, 'paladin', 30).lines.at(-1)!.text).toBe('Ethereal (Cannot be Repaired), Socketed (4)');
    expect(isEthereal(make('Spirit', 'Monarch'))).toBe(false);
  });

  test('the save reads it back as it was, ethereal too; only a runeword can be ethereal', () => {
    for (const item of [make('Steel', 'Phase Blade'), make('Spirit', 'Monarch', true)]) expect(readItem(copy(item))).toEqual(item);
    expect(readItem({ ...copy(make('Steel', 'Phase Blade')), ethereal: false })).toBeNull();
  });

  test('its roll is made again from its seed, on whatever base it came', () => {
    seedRandom(180);
    const item = make('Steel', 'Phase Blade');
    if (item.roll) {
      expect(rollMatches(copy(item))).toBe(true);
      expect(rollMatches({ ...copy(item), stats: item.stats!.map((s) => ({ ...s, value: s.value + 1 })) })).toBe(false);
      expect(rollMatches({ ...copy(item), base: 'Mage Plate', type: 'body' })).toBe(false);
    }
  });

  test("the leaderboard packs it, ethereal too, and holds it to its row and its runes' rows", () => {
    const tables = TABLES as unknown as ItemTables;
    for (const item of [make('Steel', 'Phase Blade'), make('Spirit', 'Monarch', true)]) {
      const packed = readPacked(JSON.parse(JSON.stringify(packItem(copy(item)))))!;
      expect(readItem(unpackItem(packed))).toEqual({ ...item, mods: expect.any(Array) });
      expect(rollProblem(packed, tables)).toBeNull();
    }
    const steel = packItem(copy(make('Steel', 'Phase Blade')))!;
    expect(rollProblem({ ...steel, s: [...steel.s!, ['tohit', 50]] }, tables)).toMatch(/Steel: more stats than its row|outside its row/);
    expect(rollProblem({ ...steel, n: 'Grief Of Old' }, tables)).toMatch(/none of/);
    expect(rollProblem({ ...packItem(copy(make('Steel', 'Phase Blade')))!, r: 'm', e: 1 }, tables)).toMatch(/ethereal/);
  });
});

describe('the drop', () => {
  test("a drop rolls a runeword as a unique, at RUNEWORD_SHARE of its boost; none without the tables'", () => {
    const base = BASES.get('Phase Blade')!;
    const chances = qualityChances(base, 80, 0, { uniqueBoost: 2 });
    expect(chances.runeword).toBeGreaterThan(chances.unique);
    useItemStats(ITEM_STATS);
    expect(qualityChances(base, 80, 0, { uniqueBoost: 2 }).runeword).toBe(Infinity);
    expect(RUNEWORD_SHARE).toBeLessThan(1);
  });

  test('one in reach by its level, on a base its types take with sockets enough, at the top tier the drop reaches', () => {
    expect(socketsAt('Phase Blade', 20)).toBe(3);
    expect(socketsAt('Phase Blade', 60)).toBe(6);
    const odds = runewordPickOdds(85, 85, 'barbarian');
    expect(odds.some((o) => o.name === 'Steel')).toBe(true);
    // Only bases with sockets in these tables: a sword for Steel, Spirit on a sword or a Monarch.
    expect(odds.map((o) => o.name).sort()).toEqual(['Spirit', 'Steel']);
    expect(runewordPickOdds(12, 12)).toEqual([]);
  });

  test("a Hell drop's runewords are made, read and kept on the tab, one of each name, set apart from a unique's", () => {
    seedRandom(7);
    const save: { uniques?: Item[] } = {};
    let found = 0;
    for (let i = 0; i < 4000 && found < 20; i++) {
      const item = rollItem(60, 300, { itemLevel: 85, difficulty: 'hell', uniqueBoost: 6 });
      if (item.rarity !== 'runeword') continue;
      found++;
      expect(['Steel', 'Spirit']).toContain(item.name);
      expect(readItem(copy(item))).toEqual(item);
      expect(uniqueSlot(item)?.category).toBe('runeword');
      const kept = keptOne(save as never, item);
      expect(keepUnique(save as never, item)).toBe(kept ? 'taken' : null);
    }
    expect(found).toBeGreaterThan(0);
    expect(slotKey({ rarity: 'runeword', name: 'Crescent Moon' })).not.toBe(slotKey({ rarity: 'unique', name: 'Crescent Moon' }));
  });
});

// HOR-4434: players saw a runeword's base pile onto one or two (each by its score squared, and an early Hell drop
// reaching one or two elite polearms). Now any base of its types with the sockets, each as likely, the tier below the
// top's too where the top has fewer than three; the class only leaves out other classes' own bases.
describe.skipIf(!existsSync('public/d2/itemstats.json'))("the base, with the real tables (HOR-4434)", () => {
  const CLASSES: (ClassName | undefined)[] = [undefined, 'amazon', 'assassin', 'necromancer', 'barbarian', 'paladin', 'sorceress', 'druid'];
  beforeEach(() => useItemStats(JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData));

  test('no base takes more than a third of a runeword from Hell on, for any class: three bases or more, each as likely', () => {
    for (const cls of CLASSES) {
      for (let ilvl = 67; ilvl <= 99; ilvl++) {
        for (const { name } of runewordPickOdds(ilvl, baseCap(ilvl), cls)) {
          const bases = runewordBaseNames(name, ilvl, baseCap(ilvl), cls);
          // Holy Thunder is a scepter's alone, and D2 has three elite and three exceptional scepters; Obsession takes six
          // sockets on a staff, which only the War Staff, the Rune Staff and the Archon Staff do (HOR-7670).
          if (name !== 'Holy Thunder' && name !== 'Obsession') expect([cls, ilvl, name, bases.length >= 3]).toEqual([cls, ilvl, name, true]);
          expect(new Set(bases).size).toBe(bases.length);
        }
      }
    }
    // Every class at every item level from Hell on with the real tables: seconds under a full run's load.
  }, 30_000);

  test("the class leaves out other classes' own bases, nothing else", () => {
    const all = runewordBaseNames('Spirit', 85, baseCap(85));
    for (const cls of CLASSES.slice(1)) {
      const own = runewordBaseNames('Spirit', 85, baseCap(85), cls);
      expect(own.every((b) => all.includes(b))).toBe(true);
      expect(all.filter((b) => !own.includes(b)).every((b) => BASES.get(b)!.cls && BASES.get(b)!.cls !== cls)).toBe(true);
    }
    expect(runewordBaseNames('Grief', 99, baseCap(99), 'barbarian')).toEqual(runewordBaseNames('Grief', 99, baseCap(99), 'sorceress'));
  });

  test("a mercenary's polearm: Infinity on any of D2's elite polearms with four sockets, Insight on polearms and staves", () => {
    const infinity = runewordBaseNames('Infinity', 99, baseCap(99), 'barbarian');
    expect(infinity).toEqual(expect.arrayContaining(['Cryptic Axe', 'Great Poleaxe', 'Giant Thresher', 'Thresher', 'Colossus Voulge']));
    expect(infinity.every((b) => BASES.get(b)!.itype === 'pole')).toBe(true);
    // Early Hell (item level 70) reaches one elite polearm, the Colossus Voulge: the exceptional ones come too.
    const insight = runewordBaseNames('Insight', 70, baseCap(70));
    expect(insight.length).toBeGreaterThanOrEqual(6);
    expect(new Set(insight.map((b) => BASES.get(b)!.itype))).toEqual(new Set(['pole', 'staf']));
    expect(insight.some((b) => BASES.get(b)!.tier === 0)).toBe(false);
  });

  test('a drop takes one of them, many bases over many drops', () => {
    seedRandom(4434);
    const seen = new Set<string>();
    let found = 0;
    for (let i = 0; i < 20000 && found < 150; i++) {
      const item = rollItem(60, 300, { itemLevel: 99, difficulty: 'hell', uniqueBoost: 6, cls: 'barbarian' });
      if (item.rarity !== 'runeword') continue;
      found++;
      expect(runewordBaseNames(item.name, 99, baseCap(99), 'barbarian')).toContain(item.base);
      seen.add(item.base);
    }
    expect(found).toBe(150);
    expect(seen.size).toBeGreaterThan(60);
  }, 30_000);
});

// HOR-6211: Fortitude fits 40 weapon bases and 8 body armours, so each base as likely put it on a weapon 4 times in 5;
// players make it in armour. The owner's call (3 Nov): each of its runes.txt item types as likely, then each base within.
describe.skipIf(!existsSync('public/d2/itemstats.json'))('the base, each of its item types as likely, with the real tables (HOR-6211)', () => {
  const CLASSES: (ClassName | undefined)[] = [undefined, 'amazon', 'assassin', 'necromancer', 'barbarian', 'paladin', 'sorceress', 'druid'];
  beforeEach(() => useItemStats(JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData));
  const shareOf = (odds: [string, number][], test: (base: string) => boolean) => odds.filter(([b]) => test(b)).reduce((sum, [, p]) => sum + p, 0);

  test('Fortitude is half body armour and Spirit half shields, at every Terror item level and class', () => {
    for (const cls of CLASSES) {
      for (let ilvl = 85; ilvl <= 99; ilvl++) {
        const fortitude = runewordBaseOdds('Fortitude', ilvl, baseCap(ilvl), cls);
        expect([cls, ilvl, shareOf(fortitude, (b) => BASES.get(b)!.type === 'body')]).toEqual([cls, ilvl, expect.closeTo(0.5, 9)]);
        const spirit = runewordBaseOdds('Spirit', ilvl, baseCap(ilvl), cls);
        expect([cls, ilvl, shareOf(spirit, (b) => BASES.get(b)!.type === 'shield')]).toEqual([cls, ilvl, expect.closeTo(0.5, 9)]);
      }
    }
  });

  test("its odds are over the same bases, add up to one, and are even within an item type; one type's are all even", () => {
    for (const cls of CLASSES) {
      for (const ilvl of [70, 85, 99]) {
        for (const { name } of runewordPickOdds(ilvl, baseCap(ilvl), cls)) {
          const odds = runewordBaseOdds(name, ilvl, baseCap(ilvl), cls);
          expect(odds.map(([b]) => b)).toEqual(runewordBaseNames(name, ilvl, baseCap(ilvl), cls));
          expect(odds.reduce((sum, [, p]) => sum + p, 0)).toBeCloseTo(1, 9);
          // No base takes more than half: one alone in its type beside one other type, as Heart of the Oak's Scourge.
          expect(Math.max(...odds.map(([, p]) => p))).toBeLessThanOrEqual(0.5 + 1e-9);
        }
      }
    }
    expect(new Set(runewordBaseOdds('Enigma', 99, baseCap(99)).map(([, p]) => p)).size).toBe(1);
  }, 30_000);

  test('a drop takes its base by those odds: the bases they favour come as often as they say, not as each as likely', () => {
    seedRandom(6211);
    // Of many drops, how many land on a base its odds put above even (an armour of Fortitude's, a shield of Spirit's),
    // against how many they'd say and how many each base as likely would.
    let drops = 0;
    let favoured = 0;
    let bySplit = 0;
    let byEven = 0;
    for (let i = 0; i < 200000 && drops < 1000; i++) {
      const item = rollItem(60, 300, { itemLevel: 99, difficulty: 'hell', uniqueBoost: 6, cls: 'barbarian' });
      if (item.rarity !== 'runeword') continue;
      drops++;
      const odds = runewordBaseOdds(item.name, 99, baseCap(99), 'barbarian');
      const even = 1 / odds.length;
      const above = odds.filter(([, p]) => p > even + 1e-9);
      if (above.some(([b]) => b === item.base)) favoured++;
      bySplit += above.reduce((sum, [, p]) => sum + p, 0);
      byEven += above.length * even;
    }
    expect(drops).toBe(1000);
    expect(bySplit - byEven).toBeGreaterThan(50);
    expect(Math.abs(favoured - bySplit)).toBeLessThan(Math.abs(favoured - byEven));
  }, 60_000);
});

// HOR-4451: the owner's "a high end rw should drop with at least a decent base". The rarer the runeword (its rarest
// rune's level), the nearer its bases are to the best of their own item type and hands; Spirit, Insight and the like on
// anything.
describe.skipIf(!existsSync('public/d2/itemstats.json'))("the base follows the runeword's rarity, with the real tables (HOR-4451)", () => {
  const CLASSES: (ClassName | undefined)[] = [undefined, 'amazon', 'assassin', 'necromancer', 'barbarian', 'paladin', 'sorceress', 'druid'];
  beforeEach(() => useItemStats(JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData));

  test('of two runewords on the same item types and sockets, the rarer never gets a base the commoner one lacks', () => {
    const groups = new Map<string, typeof RUNEWORDS[number][]>();
    for (const def of RUNEWORDS) {
      const key = `${def.types.join()}|${def.excluded?.join() ?? ''}|${def.runes.length}`;
      groups.set(key, [...(groups.get(key) ?? []), def]);
    }
    let narrowed = 0;
    for (const defs of groups.values()) {
      const byLevel = [...defs].sort((a, b) => a.lvl - b.lvl);
      for (const cls of CLASSES) {
        for (const ilvl of [70, 85, 86, 99]) {
          const reached = byLevel.filter((def) => def.lvl <= ilvl).map((def) => runewordBaseNames(def.name, ilvl, baseCap(ilvl), cls));
          for (let i = 1; i < reached.length; i++) {
            expect(reached[i].every((base) => reached[i - 1].includes(base))).toBe(true);
            if (reached[i].length < reached[i - 1].length) narrowed++;
          }
        }
      }
    }
    expect(narrowed).toBeGreaterThan(0);
  });

  test("a Terror Enigma isn't on the heaviest plates nor Call to Arms on the weakest bows; one-handers stay; Infinity keeps the polearms", () => {
    for (const cls of CLASSES) {
      for (let ilvl = 86; ilvl <= 99; ilvl++) {
        // A one-handed axe against the one-handed axes, a sword at either hand's damage: Grief keeps the Berserker Axe.
        for (const name of ['Grief', 'Last Wish']) {
          expect(runewordBaseNames(name, ilvl, baseCap(ilvl), cls)).toEqual(expect.arrayContaining(['Phase Blade', 'Berserker Axe', 'Glorious Axe', 'Champion Axe', 'Colossus Blade']));
        }
        const enigma = runewordBaseNames('Enigma', ilvl, baseCap(ilvl), cls);
        expect(enigma).toEqual(expect.arrayContaining(['Archon Plate', 'Dusk Shroud']));
        expect(enigma.filter((b) => ['Shadow Plate', 'Sacred Armor'].includes(b))).toEqual([]);
        const callToArms = runewordBaseNames('Call to Arms', ilvl, baseCap(ilvl), cls);
        expect(callToArms.filter((b) => ['Demon Crossbow', 'Hydra Bow', 'Mancatcher'].includes(b))).toEqual([]);
        expect(callToArms).toEqual(expect.arrayContaining(['Phase Blade', 'Berserker Axe', 'Archon Staff', 'Glorious Axe']));
        expect(runewordBaseNames('Infinity', ilvl, baseCap(ilvl), cls)).toHaveLength(5);
      }
    }
  });

  test('a low runeword comes on anything it fits: Stealth on every elite body armour Enigma has and more', () => {
    const stealth = runewordBaseNames('Stealth', 99, baseCap(99));
    const enigma = runewordBaseNames('Enigma', 99, baseCap(99));
    expect(enigma.every((b) => stealth.includes(b))).toBe(true);
    expect(stealth).toEqual(expect.arrayContaining(['Shadow Plate', 'Sacred Armor']));
    expect(runewordBaseNames('Steel', 85, baseCap(85))).toEqual(expect.arrayContaining(['War Spike', 'Berserker Axe', 'Glorious Axe']));
    // Early Hell's one elite polearm: Insight comes on the exceptional polearms and staves too (HOR-4434).
    expect(runewordBaseNames('Insight', 70, baseCap(70)).length).toBeGreaterThanOrEqual(6);
  });
});
