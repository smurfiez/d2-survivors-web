// HOR-365: D2's "(Based on Character Level)" properties on HOR-351's uniques, each on the stat its flat one takes, at
// the hero's level as Life, Mana and Deadly Strike a level already were (HOR-164, HOR-313), in D2's eighths (the /8
// rows of itemstatcost.txt, descshift 3).
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { attributesOf } from '../src/game/heroStats.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import {
  applyGear,
  describeItem,
  gearLevelUp,
  gearProperties,
  gearTotals,
  levelledTotals,
  makeUnique,
  type EquipSlot,
  type Item,
  type StatId,
  type StatTotals,
} from '../src/game/items.ts';
import { physicalTaken } from '../src/game/combat.ts';
import { heroDefense } from '../src/game/defense.ts';
import { lifePerVitality } from '../src/game/life.ts';
import { newPlayer } from '../src/game/player.ts';
import { strikeStats } from '../src/game/strikes.ts';
import type { Player } from '../src/game/types.ts';
import { CLASS_ATTRIBUTES } from '../src/game/upgrades.ts';
import { worth } from '../tools/loot-ladder.ts';
import { ITEM_STATS } from './fixtures.ts';

const BASED = '(Based on Character Level)';
const desc = (priority: number, func: number, val: number, pos: string) => ({ priority, func, val, pos, neg: pos, str2: BASED, shift: 3 });
const perLevel = (stat: string, par: number) => ({ level: 1, props: [{ stats: [{ stat, func: 17 }], min: 0, max: 0, par }] });

// uniqueitems.txt's per-level property of each (its par in eighths) and itemstatcost.txt's description of the stat,
// as LoD 1.14's tables have them.
const TABLES: ItemStatData = {
  ...ITEM_STATS,
  uniques: {
    ...ITEM_STATS.uniques,
    "Arkaine's Valor": perLevel('item_vitality_perlevel', 4),
    'Buriza-Do Kyanon': perLevel('item_maxdamage_perlevel', 20),
    'Iron Pelt': perLevel('item_armor_perlevel', 24),
    "Skullder's Ire": perLevel('item_find_magic_perlevel', 10),
    'Spire of Honor': perLevel('item_damage_demon_perlevel', 12),
    Stormspike: perLevel('item_resist_ltng_perlevel', 8),
    Razortail: perLevel('item_thorns_perlevel', 8),
  },
  stats: {
    ...ITEM_STATS.stats,
    item_vitality_perlevel: desc(62, 6, 1, 'to Vitality'),
    item_maxdamage_perlevel: desc(125, 6, 1, 'to Maximum Damage'),
    item_armor_perlevel: desc(72, 6, 1, 'Defense'),
    item_find_magic_perlevel: desc(7, 7, 1, 'Better Chance of Getting Magic Items'),
    item_damage_demon_perlevel: desc(111, 8, 1, 'Damage to Demons'),
    item_resist_ltng_perlevel: desc(37, 7, 2, 'Lightning Resist'),
    item_thorns_perlevel: desc(12, 9, 2, 'Attacker Takes Damage of'),
  },
};

interface Case {
  name: string;
  base: string;
  slot: EquipSlot;
  stat: StatId;
  eighths: number;
  /** Its line at level 40. */
  line: string;
  /** What it does on the hero, read back. */
  read: (p: Player) => number;
}

const CASES: Case[] = [
  { name: "Arkaine's Valor", base: 'Balrog Skin', slot: 'body', stat: 'vitalityPerLevel', eighths: 4, line: `+20 to Vitality ${BASED}`, read: (p) => p.maxLife },
  {
    name: 'Buriza-Do Kyanon',
    base: 'Ballista',
    slot: 'weapon',
    stat: 'maxDamagePerLevel',
    eighths: 20,
    line: `+100 to Maximum Damage ${BASED}`,
    read: (p) => p.weaponDamage,
  },
  { name: 'Iron Pelt', base: 'Trellised Armor', slot: 'body', stat: 'defensePerLevel', eighths: 24, line: `+120 Defense ${BASED}`, read: (p) => heroDefense(p) },
  {
    name: "Skullder's Ire",
    base: 'Russet Armor',
    slot: 'body',
    stat: 'magicFindPerLevel',
    eighths: 10,
    line: `50% Better Chance of Getting Magic Items ${BASED}`,
    read: (p) => p.magicFind,
  },
  {
    name: 'Spire of Honor',
    base: 'Lance',
    slot: 'weapon',
    stat: 'demonDamagePerLevel',
    eighths: 12,
    line: `+60% Damage to Demons ${BASED}`,
    read: (p) => strikeStats(p).demon,
  },
  {
    name: 'Stormspike',
    base: 'Stiletto',
    slot: 'weapon',
    stat: 'lightningResistPerLevel',
    eighths: 8,
    line: `Lightning Resist 40% ${BASED}`,
    read: (p) => p.resist?.lightning ?? 0,
  },
  {
    name: 'Razortail',
    base: 'Sharkskin Belt',
    slot: 'belt',
    stat: 'thornsPerLevel',
    eighths: 8,
    line: `Attacker Takes Damage of 40 ${BASED}`,
    read: (p) => p.thorns?.physical ?? 0,
  },
];

const hero = (cls: ClassName = 'amazon', level = 1) => Object.assign(newPlayer(cls, {} as HeroView), { level });
const unique = (c: Case): Item => makeUnique({ name: c.name, base: c.base }, 25, 60);
const totalsOf = (c: Case) => gearTotals({ [c.slot]: unique(c) });

/** The hero leveled from 1 to `level` in `t`, a level at a time as Game.gainXp does. */
function leveled(t: StatTotals, level: number, cls: ClassName = 'amazon') {
  const p = hero(cls);
  applyGear(p, t, 1);
  while (p.level < level) {
    p.level++;
    gearLevelUp(p, t, p.level - 1);
  }
  return p;
}

describe('HOR-365: per-level properties at the hero’s level', () => {
  beforeEach(() => useItemStats(TABLES));
  afterEach(() => useItemStats(null));

  describe.each(CASES)('$name', (c) => {
    test(`maps to ${c.stat} in eighths, and its line is D2's at the hero's level, not greyed`, () => {
      const item = unique(c);
      expect(item.mods.filter((m) => m.stat === c.stat).map((m) => m.value)).toEqual([c.eighths]);
      const line = describeItem(item, 'amazon', 40).lines.find((l) => l.text.endsWith(BASED));
      expect(line?.text).toBe(c.line);
      expect(line?.inert).toBeFalsy();
      // D2 rounds down: at level 1 the eighths alone.
      expect(describeItem(item, 'amazon', 1).lines.find((l) => l.text.endsWith(BASED))?.text).toBe(c.line.replace(/\d+/, String(Math.floor(c.eighths / 8))));
    });

    test('does something, and more as the hero levels', () => {
      const t = totalsOf(c);
      const bare = c.read(hero('amazon', 40));
      const at10 = c.read(leveled(t, 10));
      const at40 = c.read(leveled(t, 40));
      expect(at40).not.toBeCloseTo(bare, 6);
      expect(Math.abs(at40 - bare)).toBeGreaterThan(Math.abs(at10 - bare));
    });

    test('leveling up a level at a time comes to what wearing it at that level gives, and taking it off undoes it', () => {
      const t = totalsOf(c);
      const grown = leveled(t, 40);
      const worn = hero('amazon', 40);
      applyGear(worn, t, 1);
      expect(c.read(grown)).toBeCloseTo(c.read(worn), 9);
      applyGear(grown, t, -1);
      expect(c.read(grown)).toBeCloseTo(c.read(hero('amazon', 40)), 9);
    });
  });

  test("Arkaine's Valor: Vitality a level is the class's life a point, and fills the life it adds", () => {
    const valor = { body: unique(CASES[0]) };
    const t = gearTotals(valor);
    const p = leveled(t, 32, 'barbarian');
    const bare = hero('barbarian', 32);
    // 4 eighths a level: 16 Vitality at 32.
    expect(p.maxLife - bare.maxLife).toBe(16 * lifePerVitality('barbarian'));
    expect(p.life).toBe(p.maxLife);
    // The character screen's Vitality counts it.
    const points = { strength: 0, dexterity: 0, vitality: 0, energy: 0 };
    expect(attributesOf(CLASS_ATTRIBUTES.barbarian, points, levelledTotals(t, 32)).vitality).toBe(CLASS_ATTRIBUTES.barbarian.vitality + 16);
  });

  test("Buriza-Do Kyanon: Maximum Damage a level is flat damage, half of it on a blow's average, as +Maximum Damage is", () => {
    const buriza = unique(CASES[1]);
    const t = gearTotals({ weapon: buriza });
    // At 40, +100 to Maximum Damage: what a flat +100 on the same bow does.
    const flat = gearTotals({ weapon: { ...buriza, mods: [...buriza.mods.filter((m) => m.stat !== 'maxDamagePerLevel'), { stat: 'maxDamage', value: 100 }] } });
    const at40 = levelledTotals(t, 40);
    expect(at40.maxDamage).toBe(flat.maxDamage);
    expect(at40.flatDamage).toBeCloseTo(flat.flatDamage, 9);
    expect(at40.attackDamage).toBeCloseTo(flat.attackDamage, 9);
    // The character screen's Maximum Damage, at the hero's level.
    expect(gearProperties(t, 40).find((l) => l.label === 'Maximum Damage')?.value).toBe('+100');
    expect(gearProperties(t, 8).find((l) => l.label === 'Maximum Damage')?.value).toBe('+20');
  });

  test('Iron Pelt: Defense a level is Defense, its own stat (HOR-5089), none of it Damage Reduced', () => {
    const t = totalsOf(CASES[2]);
    // 24 eighths a level: 3 Defense a level, 120 at 40.
    expect((levelledTotals(t, 40).armorDefense ?? 0) - (t.armorDefense ?? 0)).toBe(120);
    expect(physicalTaken(leveled(t, 40))).toBe(physicalTaken(leveled(t, 1)));
  });

  test('the loot ladder counts them at its mid-run level', () => {
    for (const c of CASES.filter((c) => c.stat !== 'demonDamagePerLevel')) expect(worth(totalsOf(c), 'amazon'), c.name).toBeGreaterThan(worth(gearTotals({ [c.slot]: { ...unique(c), mods: [] } }), 'amazon'));
  });
});
