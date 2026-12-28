// HOR-1367: D2's charms, as D2 1.14d's tables have them. Every Small, Large and Grand Charm affix row of
// magicprefix.txt and magicsuffix.txt (215 prefixes, 98 suffixes) on its numbers and affix level, held to the extracted
// rows where the checkout has them (public/d2/itemstats.json's charmAffixes; skipped without, as a cloud session's);
// and what D2's rules make of them: always magic, any class's skillers on a Grand Charm, D2's affix level.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { getHitDuration } from '../src/game/combat.ts';
import { treeOfStat, treeStat } from '../src/game/classes/trees.ts';
import { affixLevel, affixWeights, baseList, charmAffixList, CHARM_LINE, describeItem, gearTotals, itemAffixes, makeUnique, readItem, rollBase, SKILLER_WEIGHT, type Item, type StatId } from '../src/game/items.ts';
import { useItemStats, type ItemStatData, type TableCharmAffix } from '../src/game/itemStats.ts';
import { seedRandom } from './random.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;

/** A D2 mod code's stats here, each with the same roll (res-all's four), or none (cold-len does nothing here). */
const STATS: Record<string, StatId[]> = {
  ac: ['defense'],
  stam: ['stamina'],
  att: ['attackRatingPoints'],
  'dmg-min': ['minDamage'],
  'dmg-max': ['maxDamage'],
  'mag%': ['magicFind'],
  mana: ['mana'],
  'res-all': ['fireResist', 'lightningResist', 'coldResist', 'poisonResist'],
  'res-cold': ['coldResist'],
  'res-fire': ['fireResist'],
  'res-ltng': ['lightningResist'],
  'res-pois': ['poisonResist'],
  'cold-len': [],
  'cold-min': ['coldMinDamage'],
  'cold-max': ['coldMaxDamage'],
  'fire-min': ['fireMinDamage'],
  'fire-max': ['fireMaxDamage'],
  'ltng-min': ['lightningMinDamage'],
  'ltng-max': ['lightningMaxDamage'],
  dex: ['dexterity'],
  str: ['strength'],
  'gold%': ['goldFind'],
  hp: ['life'],
  balance1: ['fhr'],
  balance2: ['fhr'],
  balance3: ['fhr'],
  move1: ['frw'],
  move2: ['frw'],
  move3: ['frw'],
};

/** A row's Name (its string key) where D2's string table shows another: 1.14's "of Substinence" reads "of Sustenance". */
const SHOWN: Record<string, string> = { 'of Substinence': 'of Sustenance' };

/** A table row's mods as the game's: skilltab by its param, dmg-pois's min and max a frame with its length on the min. */
function tableMods(row: TableCharmAffix) {
  return row.mods.flatMap(({ code, param, min, max }) => {
    if (code === 'skilltab') return [{ stat: `skilltab${param}`, min, max }];
    if (code === 'dmg-pois') return [{ stat: 'poisonMinDamage', min, max: min, length: Number(param) }, { stat: 'poisonMaxDamage', min: max, max }];
    const stats = STATS[code];
    if (!stats) throw new Error(`no stat for ${code}`);
    return stats.map((stat) => ({ stat, min, max }));
  });
}

const key = (row: { kind: string; name: string; itype: string; level: number; maxLevel: number; req: number; frequency: number; group: number; magicOnly: boolean; mods: { stat: string; min: number; max: number; length?: number }[] }) =>
  JSON.stringify([row.kind, row.name, row.itype, row.level, row.maxLevel, row.req, row.frequency, row.group, row.magicOnly, [...row.mods].map((m) => [m.stat, m.min, m.max, m.length ?? 0]).sort()]);

const ROWS = charmAffixList();
const count = (kind: string, itype?: string) => ROWS.filter((r) => r.kind === kind && (!itype || r.itype === itype)).length;
const roll = (base: string, ilvl: number, cls: Parameters<typeof rollBase>[4] = 'paladin') => rollBase(base, 'magic', 30, ilvl, cls);

describe("D2 1.14d's charm affix rows", () => {
  test('215 prefixes (98 Grand, 67 Large, 50 Small) and 98 suffixes (37, 32, 29), the 21 skillers among the prefixes', () => {
    expect([count('prefix'), count('prefix', 'lcha'), count('prefix', 'mcha'), count('prefix', 'scha')]).toEqual([215, 98, 67, 50]);
    expect([count('suffix'), count('suffix', 'lcha'), count('suffix', 'mcha'), count('suffix', 'scha')]).toEqual([98, 37, 32, 29]);
    expect(ROWS.filter((r) => r.mods.some((m) => treeOfStat(m.stat))).map((r) => r.itype)).toEqual(Array(21).fill('lcha'));
  });

  test.skipIf(!tables?.charmAffixes)("each is the extracted tables' row: its name, levels, frequency, group, rare column and numbers", () => {
    const want = tables!.charmAffixes!.map((row) => key({ ...row, name: SHOWN[row.name] ?? row.name, magicOnly: !row.rare, mods: tableMods(row) })).sort();
    const have = ROWS.map(key).sort();
    expect({ lack: have.filter((k) => !want.includes(k)), extra: want.filter((k) => !have.includes(k)) }).toEqual({ lack: [], extra: [] });
    expect(have.length).toBe(313);
  });
});

describe("D2's rules on them", () => {
  test('a charm is always magic: a rare or white roll is magic, with a prefix, a suffix or both', () => {
    seedRandom(1367);
    for (const base of ['Small Charm', 'Large Charm', 'Grand Charm']) {
      for (const rarity of ['normal', 'magic', 'rare'] as const) {
        for (let i = 0; i < 40; i++) {
          const item = rollBase(base, rarity, 30, 60, 'sorceress');
          expect(item.rarity, `${base} ${rarity}`).toBe('magic');
          expect(itemAffixes(item).length).toBeGreaterThanOrEqual(1);
          expect(itemAffixes(item).length).toBeLessThanOrEqual(2);
        }
      }
    }
  });

  test("a Grand Charm rolls any class's skillers, for whichever class finds it, at affix level 50 and up", () => {
    seedRandom(50);
    const trees = new Set<string>();
    for (let i = 0; i < 4000; i++) {
      const item = roll('Grand Charm', 85, 'amazon');
      for (const mod of item.mods) if (treeOfStat(mod.stat)) trees.add(mod.stat);
    }
    // Every class's three trees, though an Amazon found them all.
    expect(trees.size).toBe(21);
    expect(trees.has(treeStat('sorceress', 1))).toBe(true);
    // A Grand Charm's affix level is its item level: none below 50.
    expect(affixLevel(baseList().find((b) => b.name === 'Grand Charm')!, 49)).toBe(49);
    seedRandom(49);
    for (let i = 0; i < 2000; i++) expect(roll('Grand Charm', 49).mods.some((mod) => treeOfStat(mod.stat))).toBe(false);
    // Only Grand Charms have them.
    for (const base of ['Small Charm', 'Large Charm']) expect(affixWeights(base, 'prefix', 99, 'magic').some((a) => a.name === "Fletcher's")).toBe(false);
  });

  test("a skiller's weight is D2's frequency 1 times SKILLER_WEIGHT, beside every other row at its own", () => {
    const weights = affixWeights('Grand Charm', 'prefix', 85, 'magic');
    expect(weights.find((a) => a.name === 'Burning')?.weight).toBe(SKILLER_WEIGHT);
    expect(weights.find((a) => a.name === 'Shimmering')?.weight).toBe(1);
    expect(weights.find((a) => a.name === 'Stout')?.weight).toBe(4);
  });

  test("D2's affix level: a Small Charm's is its item level less 14 (half its qlvl 28), so its of Vita (47) from item level 61", () => {
    const small = baseList().find((b) => b.name === 'Small Charm')!;
    expect([affixLevel(small, 60), affixLevel(small, 61), affixLevel(small, 99)]).toEqual([46, 47, 99]);
    const vita = (ilvl: number) => {
      seedRandom(ilvl);
      return Array.from({ length: 3000 }, () => roll('Small Charm', ilvl)).some((item) => item.name.endsWith(' of Vita'));
    };
    expect(vita(60)).toBe(false);
    expect(vita(61)).toBe(true);
    // A Large Charm's less 7: its Serpent's (49) from 56.
    const large = baseList().find((b) => b.name === 'Large Charm')!;
    expect([affixLevel(large, 55), affixLevel(large, 56)]).toEqual([48, 49]);
  });
});

describe('a charm as the game holds it', () => {
  const charm = (mods: Item['mods'], base = 'Grand Charm'): Item => ({ id: 'charm', base, type: 'charm', rarity: 'magic', name: base, level: 30, mods });

  test("its box says where it counts, in D2's line's place; Maximum Stamina counts, as life regeneration (HOR-5223)", () => {
    const box = describeItem(charm([{ stat: 'stamina', value: 20 }, { stat: 'life', value: 30 }]), 'paladin', 1);
    expect(box.lines[0]).toMatchObject({ text: CHARM_LINE, implicit: true });
    expect(box.lines.find((l) => l.text === '+20 Maximum Stamina')?.inert).toBeUndefined();
    // A third of a Replenish Life point's life a second a point: 20 is 20/9.
    expect(gearTotals({}, [charm([{ stat: 'stamina', value: 20 }])]).regen).toBeCloseTo(20 / 9, 6);
    expect(box.lines.find((l) => l.text === '+30 to Life')?.inert).toBeUndefined();
    // Another class's skiller reads red, as on gear.
    expect(describeItem(charm([{ stat: treeStat('sorceress', 1), value: 1 }]), 'paladin').lines.find((l) => /Fire Skills/.test(l.text))?.unusable).toBe(true);
  });

  test("its own stats do what D2's do here: Defense a sixtieth of a percent of Damage Reduction, FHR on the get-hit", () => {
    const t = gearTotals({}, [charm([{ stat: 'defense', value: 60 }, { stat: 'fhr', value: 12 }])]);
    expect(t.damageReduction).toBeCloseTo(1);
    expect(t.fhr).toBe(12);
    // A Sorceress's 8 frames of get-hit: 15 at 0%, 13 at 12%, D2's breakpoints at 9, 20, 42, 86 and 142%.
    const frames = (fhr: number) => Math.round(getHitDuration(8, fhr) * 25);
    expect([0, 5, 9, 12, 20, 42, 86, 142].map(frames)).toEqual([15, 14, 13, 13, 11, 9, 7, 6]);
  });

  test('a save carries it back, and an unknown size of charm is no item', () => {
    seedRandom(7);
    const item = roll('Large Charm', 70);
    expect(readItem(JSON.parse(JSON.stringify(item)))).toEqual(item);
    expect(readItem({ ...item, base: 'Huge Charm' })).toBeNull();
    expect(readItem({ ...item, type: 'ring' })).toBeNull();
  });

  test.skipIf(!tables)("Gheed's Fortune rolls its row: Magic Find 20-40, Extra Gold 80-160, Reduces all Vendor Prices 10-15", () => {
    useItemStats(tables);
    try {
      const gheed = makeUnique({ name: "Gheed's Fortune", base: 'Grand Charm' }, 30, 70);
      expect(gheed.type).toBe('charm');
      const stat = (name: string) => gheed.stats!.find((s) => s.stat === name)!.value;
      expect(stat('item_magicbonus')).toBeGreaterThanOrEqual(20);
      expect(stat('item_magicbonus')).toBeLessThanOrEqual(40);
      expect(stat('item_goldbonus')).toBeGreaterThanOrEqual(80);
      expect(stat('item_reducedprices')).toBeLessThanOrEqual(15);
      const lines = describeItem(gheed, 'paladin').lines.map((l) => l.text);
      expect(lines).toContain(CHARM_LINE);
      expect(lines.some((l) => /Better Chance of Getting Magic Items/.test(l))).toBe(true);
    } finally {
      useItemStats(null);
    }
  });
});
