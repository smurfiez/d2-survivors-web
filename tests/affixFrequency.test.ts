// HOR-329: D2's affix rows roll by their D2 frequency alone, among all that fit (level, maxlevel, item type, rare
// column), as D2 picks them: no family first, so a frequency-1 row (Glimmering, of Light, of the Kraken) is as rare
// beside life or Enhanced Defense as in D2. The class's +skills keep HOR-281's share (tests/classSkillShare.test.ts) and
// of Attraction, this game's own, a family's.
import { describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import { affixWeights, rollBase, type Item } from '../src/game/items.ts';
import { seedRandom } from './random.ts';

const ROLLS = 8000;

/** Each name's share of a magic roll's `kind`, by D2's frequencies: rows of one name (Cruel's two, Glowing's) together. */
function expected(base: string, kind: 'prefix' | 'suffix', ilvl: number) {
  const rows = affixWeights(base, kind, ilvl, 'magic');
  const total = rows.reduce((sum, r) => sum + r.weight, 0);
  const shares = new Map<string, number>();
  for (const r of rows) shares.set(r.name, (shares.get(r.name) ?? 0) + r.weight / total);
  return shares;
}

/** The `kind` each magic roll got, by name (the longest of `names` its name starts or ends with), and how many had one. */
function observed(items: Item[], kind: 'prefix' | 'suffix', names: string[]) {
  const counts = new Map<string, number>();
  let n = 0;
  const longest = [...names].sort((a, b) => b.length - a.length);
  for (const item of items) {
    const name = longest.find((x) => (kind === 'prefix' ? item.name.startsWith(`${x} `) : item.name.endsWith(` ${x}`)));
    if (!name) continue;
    n++;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return { counts, n };
}

/** Every name's share against D2's, within the sampling's noise (4 standard deviations). */
function matchesD2(base: string, kind: 'prefix' | 'suffix', ilvl: number, cls: ClassName = 'sorceress') {
  seedRandom(ilvl * 31 + base.length);
  const items = Array.from({ length: ROLLS }, () => rollBase(base, 'magic', 30, ilvl, cls));
  const shares = expected(base, kind, ilvl);
  const { counts, n } = observed(items, kind, [...shares.keys()]);
  expect(n, `${base} ${kind}es`).toBeGreaterThan(ROLLS / 3);
  for (const [name, p] of shares) {
    const share = (counts.get(name) ?? 0) / n;
    const noise = 4 * Math.sqrt((p * (1 - p)) / n) + 0.002;
    expect(Math.abs(share - p), `${base} ${name}: ${share.toFixed(4)} against D2's ${p.toFixed(4)}`).toBeLessThan(noise);
  }
  return shares;
}

describe("HOR-329: D2's rows by their frequency alone", () => {
  test('armour: Glimmering and Glowing (1 each) beside Sturdy to Holy (54 in all) on a body armour at affix level 39', () => {
    const prefixes = matchesD2('Quilted Armor', 'prefix', 39);
    expect((prefixes.get('Glimmering') ?? 0) + (prefixes.get('Glowing') ?? 0)).toBeLessThan(0.03);
    const suffixes = matchesD2('Quilted Armor', 'suffix', 39);
    // Of Light (1) and of the Kraken (1) against the six life tiers (3 each) and the rest.
    expect(suffixes.get('of Light')).toBeLessThan(0.02);
    expect(suffixes.get('of the Kraken')).toBeLessThan(0.02);
  });

  test('shields, gloves and boots', () => {
    matchesD2('Buckler', 'prefix', 50);
    matchesD2('Buckler', 'suffix', 50);
    matchesD2('Leather Gloves', 'suffix', 40);
    matchesD2('Boots', 'prefix', 60);
    matchesD2('Boots', 'suffix', 60);
  });

  test("weapons: the elements' rows each by their own frequency, as D2's, not as one family", () => {
    matchesD2('Berserker Axe', 'prefix', 85);
    matchesD2('Berserker Axe', 'suffix', 85);
    matchesD2('Long Bow', 'suffix', 43);
    matchesD2('Short Sword', 'prefix', 40);
  });
});
