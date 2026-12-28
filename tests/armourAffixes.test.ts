// HOR-258: D2's armour and jewellery affixes (magicprefix.txt groups 101, 115, 116-120; magicsuffix.txt groups 17, 23,
// 26, 31, 35) on their D2 levels, maxlevels, frequencies, rare columns, groups and item types, in D2's words, and what
// they do here. HOR-232: Fine, Warrior's, Master's and King's are D2's group 111 (Attack Rating with Enhanced Damage).
import { describe, expect, test } from 'vitest';
import { heroStats } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { statMods } from '../src/game/itemStats.ts';
import {
  affixLevel,
  applyGear,
  baseList,
  describeItem,
  enhancedDefenseReduction,
  gearProperties,
  gearTotals,
  itemAffixes,
  readItem,
  rollBase,
  type Item,
  type Mod,
} from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { CLASS_ATTRIBUTES } from '../src/game/upgrades.ts';
import { affixMods } from './affixMods.ts';
import { seedRandom } from './random.ts';

const base = (name: string) => baseList().find((b) => b.name === name)!;
const item = (baseName: string, mods: Mod[], rarity: Item['rarity'] = 'magic'): Item => {
  const { type } = base(baseName);
  return { id: 'test', base: baseName, type, rarity, name: baseName, level: 0, mods };
};

/** `count` magic (or rare) rolls of `baseName` at item level `ilvl`, for the Paladin: one seed's. */
function rolls(baseName: string, ilvl: number, count = 3000, rarity: 'magic' | 'rare' = 'magic') {
  seedRandom(ilvl * 1000 + baseName.length);
  return Array.from({ length: count }, () => rollBase(baseName, rarity, 30, ilvl, 'paladin'));
}
const names = (items: Item[]) => new Set(items.flatMap((i) => itemAffixes(i)));
/** The values `stat` came with across `items`, each once, lowest first; and the lowest and highest. */
const values = (items: Item[], stat: Mod['stat']) => [...new Set(items.flatMap((i) => i.mods.filter((m) => m.stat === stat && !m.implicit && !m.auto).map((m) => m.value)))].sort((a, b) => a - b);
const range = (items: Item[], stat: Mod['stat']) => {
  const v = values(items, stat);
  return [v[0], v[v.length - 1]];
};

describe("D2's levels, maxlevels and rare columns", () => {
  test("a row from its level on: of the Squid (40) and of the Whale (50) on body armour, by the affix level", () => {
    // Quilted Armor's qlvl is 1, so its affix level is its item level.
    expect(affixLevel(base('Quilted Armor'), 39)).toBe(39);
    expect(range(rolls('Quilted Armor', 39, 8000), 'life')).toEqual([1, 60]);
    expect(range(rolls('Quilted Armor', 40, 8000), 'life')).toEqual([1, 80]);
    expect(range(rolls('Quilted Armor', 50, 8000), 'life')).toEqual([1, 100]);
    // Helms' own row stops at of the Mammoth (31-40), at 68; shields' and pelts' at of the Colosuss (41-60), at 75.
    expect(range(rolls('Cap', 99, 8000), 'life')).toEqual([1, 40]);
    expect(range(rolls('Buckler', 99, 8000), 'life')).toEqual([1, 60]);
    expect(Math.max(...values(rolls('Cap', 67), 'life'))).toBe(30);
  });

  test('Godly (101-200%) from 45 on a magic armour, a rare from 50; of Acceleration and of Traveling on magic boots only', () => {
    expect(Math.max(...values(rolls('Quilted Armor', 44), 'enhancedDefense'))).toBeLessThanOrEqual(100);
    expect(Math.max(...values(rolls('Quilted Armor', 45), 'enhancedDefense'))).toBeGreaterThan(100);
    expect(Math.max(...values(rolls('Quilted Armor', 49, 3000, 'rare'), 'enhancedDefense'))).toBeLessThanOrEqual(100);
    expect(Math.max(...values(rolls('Quilted Armor', 50, 3000, 'rare'), 'enhancedDefense'))).toBeGreaterThan(100);
    // Boots' qlvl is 3: their affix level is the item level less 1.
    expect(affixLevel(base('Boots'), 52)).toBe(51);
    expect(names(rolls('Boots', 51))).not.toContain('of Acceleration');
    expect(names(rolls('Boots', 52))).toContain('of Acceleration');
    expect(names(rolls('Boots', 65))).not.toContain('of Traveling');
    expect(names(rolls('Boots', 66))).toContain('of Traveling');
    expect(values(rolls('Boots', 99, 3000, 'rare'), 'frw')).toEqual([10, 20, 30]);
  });

  test("a maxlevel row only up to it: Azure's 5 at levels 1 to 4, then 5-10", () => {
    // A ring's affix level is its item level.
    expect(values(rolls('Ring', 4), 'coldResist')).toEqual([5]);
    expect(range(rolls('Ring', 11), 'coldResist')).toEqual([5, 10]);
    // of Strength's one point on rings to level 4, then 1-2 from 5.
    expect(values(rolls('Ring', 4), 'strength')).toEqual([1]);
    expect(values(rolls('Ring', 9), 'strength')).toEqual([1, 2]);
  });

  test("tiers by D2's frequency: Sturdy (9 and 9) far more often than Godly (3 and 1)", () => {
    const eds = rolls('Quilted Armor', 99, 8000).flatMap((i) => i.mods.filter((m) => m.stat === 'enhancedDefense').map((m) => m.value));
    const sturdy = eds.filter((v) => v <= 30).length;
    const godly = eds.filter((v) => v > 100).length;
    // 18 to 4, of 58 in all.
    expect(sturdy / godly).toBeGreaterThan(3.5);
    expect(sturdy / godly).toBeLessThan(5.5);
  });
});

describe("D2's item types and groups", () => {
  test('a row only on its item types: a shield takes Strength to of the Ox (6-9), gloves to of the Giant (10-15)', () => {
    // magicsuffix.txt group 31: "mele,glov,shld -blun" to of the Ox; of the Giant's "mele,glov -blun".
    expect(range(rolls('Buckler', 99), 'strength')).toEqual([1, 9]);
    expect(range(rolls('Leather Gloves', 99), 'strength')).toEqual([1, 15]);
    // Energy on helms (helm,scep) to of Sorcery, never on body armour; amulets to of Enlightenment.
    expect(range(rolls('Cap', 99), 'energy')).toEqual([1, 15]);
    expect(values(rolls('Quilted Armor', 99), 'energy')).toEqual([]);
    expect(range(rolls('Amulet', 99), 'energy')).toEqual([1, 30]);
    // A resistance's 31-40 (Sapphire, Ruby, Amber, Emerald) on boots, amulets and circlets, not on body armour.
    expect(Math.max(...values(rolls('Boots', 99), 'fireResist'))).toBeGreaterThan(30);
    expect(Math.max(...values(rolls('Quilted Armor', 99), 'fireResist'))).toBeLessThanOrEqual(30);
    // Dexterity on gloves (ring,glov) and bows (amul,miss,circ), none on a sword.
    expect(range(rolls('Leather Gloves', 99), 'dexterity')).toEqual([1, 20]);
    expect(values(rolls('Short Bow', 99), 'dexterity').length).toBeGreaterThan(0);
    expect(values(rolls('Short Sword', 99), 'dexterity')).toEqual([]);
  });

  test("Vitality: D2 1.14 has no magic affix of it, so none rolls", () => {
    for (const name of ['Quilted Armor', 'Ring', 'Amulet', 'Circlet', 'Heavy Belt']) expect(values(rolls(name, 99, 1500), 'vitality'), name).toEqual([]);
  });

  test('one affix of a D2 group at most: a rare never has two Strength, Life, Mana or Enhanced Defense affixes', () => {
    for (const name of ['Amulet', 'Ring', 'Heavy Belt', 'Quilted Armor', 'Buckler']) {
      for (const rare of rolls(name, 99, 2000, 'rare')) {
        const stats = affixMods(rare).map((m) => m.stat);
        for (const stat of ['strength', 'dexterity', 'energy', 'life', 'mana', 'enhancedDefense', 'frw'] as const) {
          expect(stats.filter((s) => s === stat).length, `${rare.name}: ${stat}`).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  test('res-all is one roll on all four resistances, and reads as one line', () => {
    const amulets = rolls('Amulet', 99, 12000).filter((i) => /^(Shimmering|Rainbow|Scintillating|Prismatic|Chromatic) /.test(i.name));
    expect(amulets.length).toBeGreaterThan(50);
    for (const amulet of amulets) {
      const resists = amulet.mods.filter((m) => m.stat.endsWith('Resist'));
      expect(resists.map((m) => m.stat)).toEqual(['fireResist', 'lightningResist', 'coldResist', 'poisonResist']);
      expect(new Set(resists.map((m) => m.value)).size).toBe(1);
      expect(describeItem(amulet).lines.map((l) => l.text)).toContain(`All Resistances +${resists[0].value}`);
    }
    // Rings: Shimmering 3-7 (45), Rainbow 8-11 (56), Scintillating 12-15 (67, magic only); amulets to Chromatic 21-30.
    const rings = rolls('Ring', 99, 6000).filter((i) => /^(Shimmering|Rainbow|Scintillating) /.test(i.name));
    expect(range(rings, 'fireResist')).toEqual([3, 15]);
    expect(range(amulets, 'fireResist')).toEqual([3, 30]);
    expect(names(rolls('Ring', 44, 3000))).not.toContain('Shimmering');
  });

  test("an armour's resistance, attribute, life and mana families come beside the class's +skills", () => {
    const found = names(rolls('Amulet', 99, 6000));
    for (const name of ['Azure', 'Lapis', 'Cobalt', 'Sapphire', 'Crimson', 'Ruby', 'Tangerine', 'Amber', 'Beryl', 'Emerald', 'Chromatic', "Bahamut's"]) {
      expect(found, name).toContain(name);
    }
    for (const name of ['of the Titan', 'of Atlus', 'of Perfection', 'of Nirvana', 'of Enlightenment', 'of the Whale', 'of the Squid']) expect(found, name).toContain(name);
  });
});

describe("HOR-232: Fine, Warrior's, Master's and King's are D2's group 111", () => {
  test('Attack Rating with Enhanced Damage, each its own roll, at its level; Grandmaster\'s on magic weapons only', () => {
    const swords = rolls('Short Sword', 99, 16000);
    const by = (name: string) => swords.filter((i) => i.name.startsWith(`${name} `));
    const pair = (name: string) => {
      const items = by(name);
      return [range(items, 'attackRatingPoints'), range(items, 'enhancedDamage')];
    };
    expect(pair('Sharp')).toEqual([[10, 20], [10, 20]]);
    expect(pair('Fine')).toEqual([[21, 40], [21, 30]]);
    expect(pair("King's")).toEqual([[121, 150], [81, 100]]);
    const [ar, ed] = pair("Grandmaster's");
    expect(ar[0]).toBeGreaterThanOrEqual(251);
    expect(ar[1]).toBeLessThanOrEqual(300);
    expect(ed[0]).toBeGreaterThanOrEqual(151);
    expect(ed[1]).toBeLessThanOrEqual(200);
    expect(names(rolls('Short Sword', 99, 3000, 'rare'))).not.toContain("Grandmaster's");
    // Fine (12) not before its level.
    expect(names(rolls('Short Sword', 11))).not.toContain('Fine');
    // No roll gives this game's +% Damage any more; a staff, a wand or an orb takes no group 111.
    for (const name of ['Short Sword', 'Short Staff', 'Wand', 'Eagle Orb', 'Scepter']) expect(values(rolls(name, 60, 1500), 'damage'), name).toEqual([]);
    // Only HOR-313's of Light and of Radiance give a staff Attack Rating, beside their Light Radius.
    const staves = rolls('Short Staff', 60, 1500).filter((i) => !i.mods.some((m) => m.stat === 'lightRadius'));
    expect(values(staves, 'attackRatingPoints')).toEqual([]);
  });

  test("the hover box reads D2's lines: +N to Attack Rating, +N% Enhanced Damage", () => {
    const kings = item('Long Sword', [
      { stat: 'attackRatingPoints', value: 140 },
      { stat: 'enhancedDamage', value: 90 },
    ]);
    // First its damage line, raised by the Enhanced Damage in blue (HOR-2476): a Long Sword's 3-19 at +90%.
    expect(describeItem(kings).lines.filter((l) => !l.implicit).map((l) => l.text)).toEqual(['One-Hand Damage: 5 to 36', '+90% Enhanced Damage', '+140 to Attack Rating']);
  });

  test('a King\'s saved with this game\'s +% Damage still loads and does what it did', () => {
    const saved = { ...item('Long Sword', [{ stat: 'damage', value: 50 }]), name: "King's Long Sword" };
    const loaded = readItem(JSON.parse(JSON.stringify(saved)));
    expect(loaded?.mods).toEqual([{ stat: 'damage', value: 50 }]);
    expect(describeItem(loaded!).lines.map((l) => l.text)).toContain('+50% Damage');
  });
});

describe("the hover box, in D2's words and descpriority order", () => {
  test('Enhanced Defense, attributes, life, mana and resistances', () => {
    const helm = item(
      'Cap',
      [
        { stat: 'damageReduction', value: 3, implicit: true },
        { stat: 'fireResist', value: 20 },
        { stat: 'mana', value: 15 },
        { stat: 'life', value: 30 },
        { stat: 'energy', value: 6 },
        { stat: 'dexterity', value: 4 },
        { stat: 'strength', value: 5 },
        { stat: 'enhancedDefense', value: 60 },
        { stat: 'coldResist', value: 10 },
        { stat: 'frw', value: 20 },
      ],
      'rare',
    );
    expect(describeItem(helm).lines.map((l) => l.text)).toEqual([
      'Base Damage Reduction: 3%',
      // Its affixes' highest D2 levelreq (HOR-451): of the Tiger's +30 to Life on a helm (magicsuffix.txt levelreq 43).
      'Required Level: 43',
      '+20% Faster Run/Walk',
      '+60% Enhanced Defense',
      '+5 to Strength',
      '+4 to Dexterity',
      '+6 to Energy',
      '+30 to Life',
      '+15 to Mana',
      'Cold Resist +10%',
      'Fire Resist +20%',
    ]);
  });
});

describe('what they do here', () => {
  test("Enhanced Defense: each armour's own Damage Reduction, 15 × ln(1 + ED%), D2's Blessed where this game's was", () => {
    expect(enhancedDefenseReduction(51)).toBeCloseTo(6.18, 2);
    expect(enhancedDefenseReduction(65)).toBeCloseTo(7.51, 2);
    expect(enhancedDefenseReduction(200)).toBeCloseTo(16.48, 2);
    expect(enhancedDefenseReduction(0)).toBe(0);
    expect(enhancedDefenseReduction(-500)).toBe(0);
    // Each item's own: two armours of +100% each are two of 15 ln 2, not one of 15 ln 3.
    const t = gearTotals({ body: item('Quilted Armor', [{ stat: 'enhancedDefense', value: 100 }]), head: item('Cap', [{ stat: 'enhancedDefense', value: 100 }]) });
    expect(t.damageReduction).toBeCloseTo(2 * 15 * Math.log(2), 6);
  });

  test("Mana is a quarter of a percent of Faster Cast Rate a point, a magic affix's and a unique's alike", () => {
    expect(statMods([{ stat: 'maxmana', value: 40 }])).toEqual([{ stat: 'mana', value: 40 }]);
    expect(gearTotals({ ring1: item('Ring', [{ stat: 'mana', value: 40 }]) }).fcr).toBeCloseTo(10);
  });

  test('worn, resistances, attributes and life go on the hero as a unique\'s do', () => {
    const p = newPlayer('barbarian', {} as HeroView);
    const life = p.maxLife;
    const t = gearTotals({
      amulet: item('Amulet', [
        { stat: 'fireResist', value: 25 },
        { stat: 'lightningResist', value: 25 },
        { stat: 'coldResist', value: 25 },
        { stat: 'poisonResist', value: 25 },
        { stat: 'life', value: 60 },
      ]),
      ring1: item('Ring', [{ stat: 'strength', value: 10 }]),
    });
    applyGear(p, t, 1);
    expect(p.resist).toEqual({ fire: 25, cold: 25, lightning: 25, poison: 25 });
    // D2's 60 points at LIFE_SCALE (HOR-732).
    expect(p.maxLife).toBe(life + 120);
    applyGear(p, t, -1);
    expect(p.maxLife).toBe(life);
    expect(p.resist).toEqual({ fire: 0, cold: 0, lightning: 0, poison: 0 });
  });
});

describe("the character screen's sums", () => {
  test('Enhanced Defense and Mana among the gear\'s properties; the resistances after the difficulty\'s penalty', () => {
    const t = gearTotals({
      body: item('Quilted Armor', [{ stat: 'enhancedDefense', value: 60 }]),
      head: item('Cap', [{ stat: 'enhancedDefense', value: 30 }, { stat: 'mana', value: 12 }]),
      amulet: item('Amulet', [
        { stat: 'fireResist', value: 30 },
        { stat: 'lightningResist', value: 30 },
        { stat: 'coldResist', value: 30 },
        { stat: 'poisonResist', value: 30 },
      ]),
      ring1: item('Ring', [{ stat: 'fireResist', value: 20 }]),
    });
    expect(gearProperties(t, 1)).toEqual([
      { label: 'Enhanced Defense', value: '+90%' },
      { label: 'Mana', value: '+12' },
    ]);
    const p = newPlayer('sorceress', {} as HeroView);
    applyGear(p, t, 1);
    const sheet = { attributes: CLASS_ATTRIBUTES.sorceress, start: CLASS_ATTRIBUTES.sorceress, gear: gearProperties(t, 1), gold: 0 };
    const shown = (penalty: number) =>
      Object.fromEntries(heroStats(p, { ...sheet, resistPenalty: () => penalty }).filter((s) => s.label.endsWith('Resistance')).map((s) => [s.label, s.value]));
    expect(shown(0)).toEqual({ 'Fire Resistance': '50%', 'Cold Resistance': '30%', 'Lightning Resistance': '30%', 'Poison Resistance': '30%' });
    // Hell's -100.
    expect(shown(-100)).toEqual({ 'Fire Resistance': '-50%', 'Cold Resistance': '-70%', 'Lightning Resistance': '-70%', 'Poison Resistance': '-70%' });
  });
});

describe('saves', () => {
  test('every armour and jewellery roll comes back from a save code as it was', () => {
    for (const name of ['Ring', 'Amulet', 'Circlet', 'Quilted Armor', 'Cap', 'Buckler', 'Leather Gloves', 'Sash', 'Boots', 'Short Sword']) {
      for (const rolled of [...rolls(name, 99, 300), ...rolls(name, 99, 300, 'rare')]) {
        expect(readItem(JSON.parse(JSON.stringify(rolled))), rolled.name).toEqual(rolled);
      }
    }
  });

  test('Enhanced Defense and Mana only whole and from 0 to 1,000', () => {
    const coded = (mods: unknown[]) => readItem({ id: 'x', base: 'Cap', type: 'head', rarity: 'magic', name: 'Cap', level: 1, mods });
    expect(coded([{ stat: 'enhancedDefense', value: 200 }])).not.toBeNull();
    expect(coded([{ stat: 'mana', value: 120 }])).not.toBeNull();
    for (const bad of [-1, -150, 1.5, 1001, Number.NaN, Infinity]) {
      expect(coded([{ stat: 'enhancedDefense', value: bad }]), `ED ${bad}`).toBeNull();
      expect(coded([{ stat: 'mana', value: bad }]), `mana ${bad}`).toBeNull();
    }
    expect(coded([{ stat: 'enhancedDefense', value: '50' }])).toBeNull();
    expect(coded([{ stat: 'enhancedDefense', value: 50, length: 5 }])).toBeNull();
  });

  test("an item saved with this game's old Strong to Blessed, life tiers or of Speed keeps its mods", () => {
    const saved = { ...item('Quilted Armor', [{ stat: 'damageReduction', value: 7 }, { stat: 'life', value: 75 }]), name: 'Blessed Quilted Armor of the Whale' };
    const loaded = readItem(JSON.parse(JSON.stringify(saved)))!;
    expect(loaded.mods).toEqual(saved.mods);
    expect(gearTotals({ body: loaded }).damageReduction).toBe(7);
    expect(describeItem(loaded).lines.map((l) => l.text)).toEqual(['+75 to Life', 'Damage Reduced by 7%']);
  });
});
