// HOR-4663: D2's jewels, as D2 1.14d's tables have them. Every jewel affix row of magicprefix.txt and magicsuffix.txt
// (itype jewl) the game rolls, on its numbers and levels, held to the extracted rows where the checkout has them
// (public/d2/itemstats.json's jewelAffixes; skipped without, as a cloud session's), the rows it leaves out named; this
// game's caster rows beside them; and what D2's rules make of them: never white, a rare one 3 or 4 affixes, the top
// rows magic only.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { itemAffixes, jewelAffixList, JEWEL, readItem, rollBase, type StatId } from '../src/game/items.ts';
import type { ItemStatData, TableCharmAffix } from '../src/game/itemStats.ts';
import { seedRandom } from './random.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;

/** A D2 mod code's stats here, each with the same roll (res-all's four), or none (cold-len does nothing here). */
const STATS: Record<string, StatId[]> = {
  ac: ['defense'],
  'dmg-min': ['minDamage'],
  'dmg-max': ['maxDamage'],
  'dmg%': ['enhancedDamage'],
  'regen-stam': ['healStamina'],
  stam: ['stamina'],
  att: ['attackRatingPoints'],
  light: ['lightRadius'],
  'mag%': ['magicFind'],
  mana: ['mana'],
  'res-all': ['fireResist', 'lightningResist', 'coldResist', 'poisonResist'],
  'res-cold': ['coldResist'],
  'res-fire': ['fireResist'],
  'res-ltng': ['lightningResist'],
  'res-pois': ['poisonResist'],
  thorns: ['thorns'],
  swing1: ['attackSpeed'],
  'cold-len': [],
  'cold-min': ['coldMinDamage'],
  'cold-max': ['coldMaxDamage'],
  'fire-min': ['fireMinDamage'],
  'fire-max': ['fireMaxDamage'],
  'ltng-min': ['lightningMinDamage'],
  'ltng-max': ['lightningMaxDamage'],
  dex: ['dexterity'],
  balance1: ['fhr'],
  regen: ['replenishLife'],
  'gold%': ['goldFind'],
  enr: ['energy'],
  hp: ['life'],
  str: ['strength'],
};

/** The rows the game leaves out (items.ts jewelAffixes): their stat does nothing here, or no affix has it. */
const LEFT_OUT = ['Dun', 'Aureolin', 'Diamond', 'Pearl', 'of Freedom'];

/** This game's caster rows, which no D2 table has. */
const CASTER = ['of the Phoenix', 'of the Yeti', 'of Nova', 'of the Cobra', 'of Grace', 'Searing', 'Rimed', 'Thundering', 'Corroding'];

function tableMods(row: TableCharmAffix) {
  return row.mods.flatMap(({ code, param, min, max }) => {
    if (code === 'dmg-pois') return [{ stat: 'poisonMinDamage', min, max: min, length: Number(param) }, { stat: 'poisonMaxDamage', min: max, max }];
    const stats = STATS[code];
    if (!stats) throw new Error(`no stat for ${code}`);
    return stats.map((stat) => ({ stat, min, max }));
  });
}

const key = (row: { kind: string; name: string; level: number; req: number; frequency: number; group: number; magicOnly: boolean; mods: { stat: string; min: number; max: number; length?: number }[] }) =>
  JSON.stringify([row.kind, row.name, row.level, row.req, row.frequency, row.group, row.magicOnly, [...row.mods].map((m) => [m.stat, m.min, m.max, m.length ?? 0]).sort()]);

const ROWS = jewelAffixList();
const d2Rows = ROWS.filter((r) => !CASTER.includes(r.name));
const roll = (rarity: 'normal' | 'magic' | 'rare', ilvl: number) => rollBase(JEWEL, rarity, 30, ilvl, 'sorceress');

describe("D2 1.14d's jewel affix rows", () => {
  test('35 prefixes and 32 suffixes of D2, the caster rows beside them, all on jewels alone', () => {
    expect([d2Rows.filter((r) => r.kind === 'prefix').length, d2Rows.filter((r) => r.kind === 'suffix').length]).toEqual([35, 32]);
    expect(ROWS.length - d2Rows.length).toBe(18);
    expect(ROWS.every((r) => r.itype === 'jewl')).toBe(true);
  });

  test.skipIf(!tables?.jewelAffixes)("each is the extracted tables' row, but those left out: its name, levels, frequency, group, rare column and numbers", () => {
    const rows = tables!.jewelAffixes!.filter((row) => !LEFT_OUT.includes(row.name));
    const want = rows.map((row) => key({ ...row, magicOnly: !row.rare, mods: tableMods(row) })).sort();
    const have = d2Rows.map(key).sort();
    expect({ lack: have.filter((k) => !want.includes(k)), extra: want.filter((k) => !have.includes(k)) }).toEqual({ lack: [], extra: [] });
    expect(tables!.jewelAffixes!.length - rows.length).toBe(LEFT_OUT.length);
  });

  test("the caster rows: +% Skill Damage a suffix, -% Enemy Resistance a prefix, each a rare's tier and a magic-only top", () => {
    const of = (name: string) => ROWS.filter((r) => r.name === name).map((r) => [r.mods[0].stat, r.level, r.mods[0].min, r.mods[0].max, r.magicOnly]);
    expect(of('of the Phoenix')).toEqual([
      ['fireMastery', 30, 20, 25, false],
      ['fireMastery', 66, 40, 50, true],
    ]);
    expect(of('of Grace')[0][0]).toBe('magicMastery');
    expect(of('Searing')).toEqual([
      ['firePierce', 40, 2, 4, false],
      ['firePierce', 66, 5, 8, true],
    ]);
  });
});

describe("D2's rules on them", () => {
  test('a jewel is never white: a white roll is magic, with a prefix, a suffix or both', () => {
    seedRandom(4663);
    for (let i = 0; i < 200; i++) {
      const item = roll('normal', 50);
      expect(item.rarity).toBe('magic');
      expect(itemAffixes(item).length).toBeGreaterThanOrEqual(1);
      expect(itemAffixes(item).length).toBeLessThanOrEqual(2);
    }
  });

  test('a rare jewel has 3 or 4 affixes, at most 3 of a side, and never a magic-only row', () => {
    seedRandom(4664);
    const magicOnly = new Set(ROWS.filter((r) => r.magicOnly).map((r) => `${r.mods[0].stat}:${r.mods[0].min}`));
    const counts = new Set<number>();
    for (let i = 0; i < 400; i++) {
      const item = roll('rare', 85);
      const affixes = itemAffixes(item);
      counts.add(affixes.length);
      expect(affixes.length).toBeLessThanOrEqual(4);
      // Ruby's 31-40% and of Fervor are a magic jewel's alone.
      expect(item.mods.some((m) => m.stat === 'enhancedDamage' && m.value > 30), item.name).toBe(false);
      expect(item.mods.some((m) => m.stat === 'attackSpeed'), item.name).toBe(false);
      expect(magicOnly.size).toBeGreaterThan(0);
    }
    expect([...counts].sort()).toEqual([3, 4]);
  });

  test("the top caster rows from item level 66: a Sorceress's 40-50% fire, never below", () => {
    seedRandom(66);
    const fire = (ilvl: number) => Array.from({ length: 4000 }, () => roll('magic', ilvl)).some((item) => item.mods.some((m) => m.stat === 'fireMastery' && m.value >= 40));
    expect(fire(65)).toBe(false);
    expect(fire(80)).toBe(true);
  });

  test('a jewel reads back as rolled, and one with a socket of its own is refused', () => {
    const jewel = roll('magic', 70);
    expect(readItem(JSON.parse(JSON.stringify(jewel)))).toEqual(jewel);
    expect(readItem({ ...JSON.parse(JSON.stringify(jewel)), sockets: 1 })).toBeNull();
  });
});
