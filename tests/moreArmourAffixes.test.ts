// HOR-313: the rest of D2's armour and jewellery affixes (magicprefix.txt groups 112, 114 and 115's Mnemonic;
// magicsuffix.txt groups 1, 2, 6, 8, 9, 19, 21, 22, 25, 29 and 41) on their D2 levels, maxlevels, frequencies, rare
// columns and item types, in D2's words, and what they do here: a unique's of the same stat does the same. This game's
// own Replenish Life, Faster Cast Rate, gold and Magic Find affixes are D2's rows of their groups now.
import { describe, expect, test } from 'vitest';
import type { HeroView } from '../src/game/heroView.ts';
import { statMods } from '../src/game/itemStats.ts';
import { applyGear, baseList, describeItem, gearTotals, itemAffixes, readItem, rollBase, type Item, type Mod } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { seedRandom } from './random.ts';

const base = (name: string) => baseList().find((b) => b.name === name)!;
const item = (baseName: string, mods: Mod[], rarity: Item['rarity'] = 'magic'): Item => {
  const { type } = base(baseName);
  return { id: 'test', base: baseName, type, rarity, name: baseName, level: 0, mods };
};

/** `count` magic (or rare) rolls of `baseName` at item level `ilvl`, for the Paladin: one seed's. */
function rolls(baseName: string, ilvl: number, count = 3000, rarity: 'magic' | 'rare' = 'magic') {
  seedRandom(ilvl * 1000 + baseName.length + 313);
  return Array.from({ length: count }, () => rollBase(baseName, rarity, 30, ilvl, 'paladin'));
}
const names = (items: Item[]) => new Set(items.flatMap((i) => itemAffixes(i)));
const values = (items: Item[], stat: Mod['stat']) => [...new Set(items.flatMap((i) => i.mods.filter((m) => m.stat === stat && !m.implicit && !m.auto).map((m) => m.value)))].sort((a, b) => a - b);
const range = (items: Item[], stat: Mod['stat']) => {
  const v = values(items, stat);
  return [v[0], v[v.length - 1]];
};

describe("D2's levels, maxlevels and rare columns", () => {
  test('Damage Reduced by N: of Life Everlasting from 45 on magic amulets, of Anima from 51 on body armour', () => {
    expect(range(rolls('Amulet', 44), 'damageReduced')).toEqual([1, 4]);
    expect(range(rolls('Amulet', 45), 'damageReduced')).toEqual([1, 25]);
    expect(Math.max(...values(rolls('Amulet', 99, 3000, 'rare'), 'damageReduced'))).toBe(4);
    // Quilted Armor's qlvl is 1: its affix level is its item level. Of Life's 4-7 from 41, of Anima's 8-15 from 51.
    expect(range(rolls('Quilted Armor', 50), 'damageReduced')).toEqual([1, 7]);
    expect(range(rolls('Quilted Armor', 51), 'damageReduced')).toEqual([1, 15]);
  });

  test('Magic Damage Reduced, thorns and poison length on their rows: of Negation from 41 on body armour', () => {
    expect(range(rolls('Quilted Armor', 40), 'magicReduced')).toEqual([1, 3]);
    expect(range(rolls('Quilted Armor', 41), 'magicReduced')).toEqual([1, 6]);
    // Of Thorns' one point up to 13, then 1-3 from 14; of Swords (10-20) from 47, magic only.
    expect(values(rolls('Quilted Armor', 13), 'thorns')).toEqual([1]);
    expect(range(rolls('Quilted Armor', 14), 'thorns')).toEqual([1, 3]);
    expect(range(rolls('Quilted Armor', 47), 'thorns')).toEqual([1, 20]);
    expect(Math.max(...values(rolls('Quilted Armor', 99, 3000, 'rare'), 'thorns'))).toBe(9);
    // Of Remedy on any armour, of Amelioration and of Defiance on body armour and shields, not on boots.
    expect(values(rolls('Quilted Armor', 30), 'poisonLength')).toEqual([25, 50, 75]);
    expect(values(rolls('Boots', 30), 'poisonLength')).toEqual([25]);
  });

  test("of Blocking and of Deflecting on shields: Increased Chance of Blocking with Faster Block Rate, D2's two mods", () => {
    const shields = rolls('Buckler', 30);
    for (const shield of shields.filter((s) => s.mods.some((m) => m.stat === 'block'))) {
      const block = shield.mods.find((m) => m.stat === 'block')!.value;
      expect(shield.mods.find((m) => m.stat === 'fasterBlock')?.value).toBe(block === 10 ? 15 : 30);
    }
    expect(values(shields, 'block')).toEqual([10, 20]);
    expect(values(rolls('Buckler', 10), 'block')).toEqual([10]);
    expect(values(rolls('Quilted Armor', 30), 'block')).toEqual([]);
  });

  test("Replenish Life in D2's points: of Regeneration on body armour only from 70, of Revivification from 38, magic only", () => {
    expect(values(rolls('Quilted Armor', 69), 'replenishLife')).toEqual([]);
    expect(range(rolls('Quilted Armor', 70), 'replenishLife')).toEqual([3, 5]);
    // An amulet's 2 to level 9; 3-5 from 10, 6-10 from 17, 11-15 from 38.
    expect(values(rolls('Amulet', 9), 'replenishLife')).toEqual([2]);
    expect(range(rolls('Amulet', 37), 'replenishLife')).toEqual([3, 10]);
    expect(range(rolls('Amulet', 38), 'replenishLife')).toEqual([3, 15]);
    expect(Math.max(...values(rolls('Amulet', 99, 3000, 'rare'), 'replenishLife'))).toBe(10);
    // This game's own regen, life a second, rolls no more.
    expect(values(rolls('Amulet', 99), 'regen')).toEqual([]);
  });

  test('Faster Cast Rate, gold and Magic Find at their D2 levels: of the Magus from 29, Fortuitous from 12, of Luck on magic boots', () => {
    expect(names(rolls('Amulet', 28))).not.toContain('of the Magus');
    // A Circlet's magic lvl is 3: at item level 26 its affix level is 29.
    expect(names(rolls('Circlet', 26))).toContain('of the Magus');
    expect(values(rolls('Ring', 99), 'fcr')).toEqual([10]);
    expect(range(rolls('Ring', 99), 'goldFind')).toEqual([25, 40]);
    expect(range(rolls('Boots', 99), 'goldFind')).toEqual([41, 80]);
    expect(names(rolls('Ring', 11))).toContain('Felicitous');
    expect(names(rolls('Ring', 11))).not.toContain('Fortuitous');
    expect(names(rolls('Ring', 12))).toContain('Fortuitous');
    // Boots: of Chance 5-15 from 12, of Fortune 16-25 from 16, of Luck 26-35 from 26 (qlvl 3: affix level 1 less).
    expect(range(rolls('Boots', 27), 'magicFind')).toEqual([5, 35]);
    expect(Math.max(...values(rolls('Boots', 99, 3000, 'rare'), 'magicFind'))).toBe(25);
  });

  test("light: Glimmering and Glowing; of Light's Attack Rating, of the Sun's as a percent", () => {
    expect(values(rolls('Quilted Armor', 30), 'lightRadius')).toEqual([1, 2]);
    const gloves = rolls('Leather Gloves', 30);
    const sun = gloves.filter((g) => g.name.endsWith(' of the Sun'));
    expect(sun.length).toBeGreaterThan(0);
    // A suffix's mods come last, after a prefix's (Glimmering's light too).
    for (const glove of sun) expect(glove.mods.slice(-2).map((m) => [m.stat, m.value])).toEqual([['lightRadius', 5], ['attackRating', 5]]);
    // Of Light on a ring: 1 and 10 Attack Rating to level 5 (maxlevel), then 1 and 15 from 6.
    const light = (ilvl: number) => new Set(rolls('Ring', ilvl).filter((r) => r.name.endsWith(' of Light')).map((r) => r.mods.at(-1)!.value));
    expect(light(5)).toEqual(new Set([10]));
    expect(light(6)).toEqual(new Set([15]));
  });

  test('life and mana a level: Mnemonic on helms, of the Kraken, of Memory and of the Elephant, magic only', () => {
    expect(values(rolls('Cap', 25), 'manaPerLevel')).toEqual([6]);
    expect(values(rolls('Cap', 24), 'manaPerLevel')).toEqual([]);
    const elephants = rolls('Circlet', 40).filter((c) => c.name.endsWith(' of the Elephant'));
    expect(elephants.length).toBeGreaterThan(0);
    for (const circlet of elephants) {
      expect(circlet.mods.filter((m) => m.stat === 'lifePerLevel' || m.stat === 'manaPerLevel').map((m) => [m.stat, m.value])).toEqual([
        ['lifePerLevel', 4],
        ['manaPerLevel', 2],
      ]);
    }
    expect(values(rolls('Quilted Armor', 99), 'lifePerLevel')).toEqual([6]);
    expect(values(rolls('Quilted Armor', 99, 3000, 'rare'), 'lifePerLevel')).toEqual([]);
  });
});

describe("the hover box, in D2's words and descpriority order", () => {
  test('block, Attack Rating, life a level at the hero\'s level, Replenish Life, the reductions, thorns, light', () => {
    const shield = item('Buckler', [
      { stat: 'lightRadius', value: 3 },
      { stat: 'thorns', value: 5 },
      { stat: 'poisonLength', value: 25 },
      { stat: 'magicReduced', value: 3 },
      { stat: 'damageReduced', value: 4 },
      { stat: 'replenishLife', value: 5 },
      { stat: 'lifePerLevel', value: 6 },
      { stat: 'attackRatingPoints', value: 30 },
      { stat: 'block', value: 20 },
      { stat: 'fasterBlock', value: 30 },
    ]);
    expect(describeItem(shield, undefined, 20).lines.map((l) => l.text)).toEqual([
      '+30% Faster Block Rate',
      '20% Increased Chance of Blocking',
      '+30 to Attack Rating',
      '+15 to Life (Based on Character Level)',
      'Replenish Life +5',
      'Damage Reduced by 4',
      'Magic Damage Reduced by 3',
      'Poison Length Reduced by 25%',
      'Attacker Takes Damage of 5',
      '+3 to Light Radius',
    ]);
    const memory = item('Circlet', [{ stat: 'manaPerLevel', value: 6 }]);
    expect(describeItem(memory, undefined, 1).lines.map((l) => l.text)).toEqual(['+0 to Mana (Based on Character Level)']);
    expect(describeItem(memory, undefined, 40).lines.map((l) => l.text)).toEqual(['+30 to Mana (Based on Character Level)']);
  });
});

describe('what they do here', () => {
  test("Damage Reduced by N and Replenish Life: a third of a percent and of a life a second a point, a unique's alike", () => {
    const t = gearTotals({ amulet: item('Amulet', [{ stat: 'damageReduced', value: 6 }]), ring1: item('Ring', [{ stat: 'replenishLife', value: 9 }]) });
    expect(t.damageReduction).toBeCloseTo(2, 6);
    expect(t.regen).toBeCloseTo(3, 6);
    const unique = statMods(
      [
        { stat: 'normal_damage_reduction', value: 6 },
        { stat: 'hpregen', value: 9 },
      ],
    );
    const u = gearTotals({ amulet: { ...item('Amulet', unique), rarity: 'unique' } });
    expect([u.damageReduction, u.regen]).toEqual([t.damageReduction, t.regen]);
  });

  test('worn, each goes on the hero', () => {
    const p = newPlayer('paladin', {} as HeroView);
    const [regen, block] = [p.regen, p.block ?? 0];
    const t = gearTotals({
      shield: item('Buckler', [
        { stat: 'block', value: 20 },
        { stat: 'fasterBlock', value: 30 },
      ]),
      body: item('Quilted Armor', [{ stat: 'thorns', value: 7 }]),
      amulet: item('Amulet', [{ stat: 'magicReduced', value: 4 }]),
      ring1: item('Ring', [{ stat: 'replenishLife', value: 6 }]),
      head: item('Cap', [{ stat: 'lightRadius', value: 2 }]),
    });
    applyGear(p, t, 1);
    expect(p.regen).toBeCloseTo(regen + 2, 6);
    expect(p.magicReduced).toBe(4);
    expect(p.thorns?.physical).toBe(7);
    expect(p.fasterBlock).toBe(30);
    expect(p.lightRadius).toBe(2);
    expect(p.block! - block).toBeGreaterThanOrEqual(20);
    applyGear(p, t, -1);
    expect(p.regen).toBeCloseTo(regen, 6);
    expect(p.magicReduced).toBe(0);
  });
});

describe('saves', () => {
  test("an item saved with this game's old of Regeneration, of Greed or Fortuitous keeps its mods and does what it did", () => {
    const saved = {
      ...item('Amulet', [
        { stat: 'magicFind', value: 18 },
        { stat: 'regen', value: 5 },
      ]),
      name: 'Fortuitous Amulet of Revivification',
    };
    const loaded = readItem(JSON.parse(JSON.stringify(saved)))!;
    expect(loaded.mods).toEqual(saved.mods);
    expect(gearTotals({ amulet: loaded }).regen).toBe(5);
    expect(describeItem(loaded).lines.map((l) => l.text)).toEqual(['Replenish Life +5', '18% Better Chance of Getting Magic Items']);
  });

  test('every new row comes back from a save code as it was', () => {
    for (const name of ['Amulet', 'Circlet', 'Quilted Armor', 'Buckler', 'Leather Gloves', 'Boots', 'Cap', 'Short Staff']) {
      for (const rolled of rolls(name, 99, 400)) expect(readItem(JSON.parse(JSON.stringify(rolled))), rolled.name).toEqual(rolled);
    }
  });
});
