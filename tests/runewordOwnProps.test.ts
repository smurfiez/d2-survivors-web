// HOR-4922: a dropped runeword showed its runes' lines alone, none of its own (Faith on an ethereal Ward Bow, Bone on
// Archon Plate, Spirit on a Monarch). The game's roll, save and box keep every line of its runes.txt row; the lines go
// missing only where the tables give the row no properties of its own, as an extraction that reads no T1Code1-7 does.
// Such a row never drops now, the extraction leaves it out, and a runeword saved that way rolls its own lines again once
// the tables hold them. And D2 1.14d makes no bow, crossbow or Phase Blade ethereal (weapons.txt nodurability).
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, describe, expect, test } from 'vitest';
import { baseList, describeItem, etherealBase, makeRuneword, readItem, rollItem, rollMatches, type Item } from '../src/game/items.ts';
import { hasRunewordRow, hasRunewords, runesOnly, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { RUNES, RUNEWORDS } from '../src/game/runewordList.ts';
import { runewordsWithoutProps } from '../src/game/ownFiles/staleItems.ts';
import { runewordTablesProblem } from '../tools/item-stats.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';

const REAL_TABLES = 'public/d2/itemstats.json';
const real = existsSync(REAL_TABLES) ? (JSON.parse(readFileSync(REAL_TABLES, 'utf8')) as ItemStatData) : null;
const def = (name: string) => RUNEWORDS.find((d) => d.name === name)!;
const copy = (item: Item): Item => JSON.parse(JSON.stringify(item));
const lines = (item: Item) => describeItem(item).lines.map((l) => l.text);
/** Each stat a runeword's own row sets (runes.txt), as rollProps rolls one a property's stat. */
const ownStats = (tables: ItemStatData, name: string) => tables.runewords![name].props.flatMap((p) => p.stats.map((s) => s.stat));

afterAll(() => useItemStats(null));

// The three reported, on the bases they came on, through the roll, a save and load, and the box.
const REPORTED: [name: string, base: string, ethereal: boolean, own: string[]][] = [
  ['Faith', 'Ward Bow', true, ['Fanaticism Aura When Equipped', '+330% Enhanced Damage', '300% Bonus to Attack Rating', 'All Resistances +15']],
  ['Bone', 'Archon Plate', false, ['Chance to cast level 10 Bone Spear on striking', '+2 to Necromancer Skill Levels']],
  ['Spirit', 'Monarch', false, ['+2 to All Skills', 'Faster Cast Rate', '+55% Faster Hit Recovery', '+22 to Vitality', 'Magic Absorb']],
];

describe.skipIf(!real)("the reported runewords with D2's tables", () => {
  test.each(REPORTED)('%s on a %s keeps its own lines and its runes’, rolled, saved and loaded', (name, base, ethereal, own) => {
    useItemStats(real);
    seedRandom(4922);
    const item = makeRuneword(def(name), base, ethereal, 60, 85);
    const stats = ownStats(real!, name);
    expect(stats.length).toBeGreaterThan(0);
    for (const stat of stats) expect(item.stats!.map((s) => s.stat)).toContain(stat);
    const loaded = readItem(copy(item))!;
    expect(loaded.stats).toEqual(item.stats);
    for (const text of own) {
      expect(lines(item).some((line) => line.includes(text))).toBe(true);
      expect(lines(loaded).some((line) => line.includes(text))).toBe(true);
    }
  });

  test('every runeword the drop roll makes holds every stat of its own row', () => {
    useItemStats(real);
    seedRandom(49220);
    let made = 0;
    for (let i = 0; i < 200_000 && made < 300; i++) {
      const level = 20 + (i % 80);
      const item = rollItem(level, 500, { itemLevel: level, uniqueBoost: 20 });
      if (item.rarity !== 'runeword') continue;
      made++;
      for (const stat of ownStats(real!, item.name)) expect(item.stats!.map((s) => s.stat)).toContain(stat);
    }
    expect(made).toBe(300);
  }, 60_000);

  test('Ohm adds +50% Enhanced Damage on a weapon, Faith 280% more: the box reads +330%', () => {
    useItemStats(real);
    const ohm = real!.runes!.Ohm.weapon.find((p) => p.stats.some((s) => s.stat === 'item_maxdamage_percent'))!;
    expect([ohm.min, ohm.max]).toEqual([50, 50]);
    expect(lines(makeRuneword(def('Faith'), 'Ward Bow', false, 60, 85))).toContain('+330% Enhanced Damage');
  });
});

// Tables like the fixtures', with Spirit's row and its runes' (Tal Thul Ort Amn on a shield), its own properties or none.
const one = (stat: string, min: number, max = min) => ({ stats: [{ stat, func: 1 }], min, max });
const tables = (spiritProps: ReturnType<typeof one>[], bases: ItemStatData['bases'] = {}): ItemStatData => ({
  ...ITEM_STATS,
  runewords: { Spirit: { name: 'Spirit', props: spiritProps } },
  runes: {
    ...Object.fromEntries(RUNES.map((r) => [r.name, { weapon: [], helm: [], shield: [] }])),
    Tal: { weapon: [], helm: [], shield: [one('poisonresist', 35)] },
    Thul: { weapon: [], helm: [], shield: [one('coldresist', 35)] },
    Ort: { weapon: [], helm: [], shield: [one('lightresist', 35)] },
    Amn: { weapon: [], helm: [], shield: [one('item_attackertakesdamage', 14)] },
  },
  bases: { ...ITEM_STATS.bases, Monarch: { defense: [133, 148], str: 156, block: 22, sockets: [3, 4, 4] }, ...bases },
  strings: { ...ITEM_STATS.strings, Socketable: 'Socketed' },
});
const SPIRIT = [one('item_allskills', 2), one('maxmana', 89, 112), one('vitality', 22)];
const PROPLESS = tables([]);

describe('a runeword whose row read no properties of its own', () => {
  test("never drops: the tables don't count it, nor runewords at all when none has any", () => {
    useItemStats(PROPLESS);
    expect(hasRunewordRow('Spirit')).toBe(false);
    expect(hasRunewords()).toBe(false);
    seedRandom(1);
    for (let i = 0; i < 20_000; i++) expect(rollItem(80, 500, { itemLevel: 80, uniqueBoost: 20 }).rarity).not.toBe('runeword');
    useItemStats(tables(SPIRIT));
    expect(hasRunewordRow('Spirit')).toBe(true);
    expect(hasRunewords()).toBe(true);
  });

  test('saved with its runes’ stats alone, it rolls its own again once the tables hold them: from its seed', () => {
    // The game's rolls from seeds of their own (tests/setup.ts turns them off, and back on for the next test).
    (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
    useItemStats(tables(SPIRIT));
    seedRandom(3);
    const whole = makeRuneword(def('Spirit'), 'Monarch', false, 40, 60);
    expect(whole.stats).toHaveLength(7);
    // What it dropped as: its runes' four lines, under the same stamp.
    const broken = { ...copy(whole), stats: whole.stats!.slice(3) };
    expect(runesOnly('Spirit', def('Spirit').runes, 'shield', broken.stats)).toBe(true);
    expect(runesOnly('Spirit', def('Spirit').runes, 'shield', whole.stats!)).toBe(false);
    const loaded = readItem(broken)!;
    expect(loaded.stats).toEqual(whole.stats);
    expect(loaded.defense).toBe(whole.defense);
    expect(rollMatches(loaded)).toBe(true);
    expect(lines(loaded)).toContain('+2 to All Skills');
  });

  test('one without a stamp rolls its own anew; tables still without them leave it be', () => {
    useItemStats(tables(SPIRIT));
    const whole = makeRuneword(def('Spirit'), 'Monarch', false, 40, 60);
    const { roll: _roll, ...unstamped } = { ...copy(whole), stats: whole.stats!.slice(3) };
    const loaded = readItem(unstamped)!;
    expect(loaded.stats!.slice(0, 3).map((s) => s.stat)).toEqual(['item_allskills', 'maxmana', 'vitality']);
    expect(loaded.stats!.slice(3)).toEqual(whole.stats!.slice(3));
    useItemStats(PROPLESS);
    expect(readItem({ ...copy(whole), stats: whole.stats!.slice(3) })!.stats).toHaveLength(4);
  });

  test('the extraction leaves such rows out and says why when it reads none; the game counts them in old tables', () => {
    expect(runewordTablesProblem({}, { Monarch: { sockets: [3, 4, 4] } }, 78)).toMatch(/no runeword's own properties read from runes.txt/);
    expect(runewordTablesProblem({}, { Monarch: { sockets: [3, 4, 4] } })).toMatch(/no runeword read from runes.txt/);
    expect(runewordsWithoutProps(PROPLESS)).toBe(1);
    expect(runewordsWithoutProps(tables(SPIRIT))).toBe(0);
    expect(runewordsWithoutProps(null)).toBe(0);
  });
});

describe('ethereal runeword drops (D2 1.14d: a weapon or armour with durability)', () => {
  const bows = baseList().filter((b) => /bow|crossbow|ballista|arbalest|chu-ko-nu/i.test(b.name) && b.type === 'weapon');

  test('never on a base with no durability (bows, crossbows); on others 1 in 20 as before', () => {
    expect(bows.length).toBeGreaterThan(20);
    const real114 = real ?? ITEM_STATS;
    const noDurability = Object.fromEntries([...bows.map((b) => b.name), 'Phase Blade'].map((name) => [name, { ...real114.bases[name], noDurability: true as const }]));
    useItemStats({ ...real114, bases: { ...real114.bases, ...noDurability } });
    expect(etherealBase(bows[0])).toBe(false);
    expect(etherealBase(baseList().find((b) => b.name === 'Monarch')!)).toBe(true);
    if (!real) return;
    seedRandom(4923);
    const counts = { bow: 0, bowEth: 0, other: 0, otherEth: 0 };
    for (let i = 0; i < 400_000 && counts.bow < 150; i++) {
      const item = rollItem(85, 500, { itemLevel: 85, uniqueBoost: 20 });
      if (item.rarity !== 'runeword') continue;
      const isBow = !!noDurability[item.base];
      counts[isBow ? 'bow' : 'other']++;
      if (item.ethereal) counts[isBow ? 'bowEth' : 'otherEth']++;
    }
    expect(counts.bow).toBeGreaterThan(50);
    expect(counts.bowEth).toBe(0);
    expect(counts.otherEth).toBeGreaterThan(0);
  }, 60_000);

  test('an extraction older than it has no durability marks: any base can, as before', () => {
    useItemStats(tables(SPIRIT));
    expect(bows.every(etherealBase)).toBe(true);
  });
});
