// The blue globe's numbers (HOR-540): D2's maximum mana for the hero, and the Faster Cast Rate her gear's mana makes.
import { describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import { statMods, type ItemStat } from '../src/game/itemStats.ts';
import { gearMana, gearTotals, type Item } from '../src/game/items.ts';
import { ROSTER } from '../src/game/classes/index.ts';
import { maxMana } from '../src/game/mana.ts';
import { CLASS_ATTRIBUTES } from '../src/game/upgrades.ts';

const item = (mods: Item['mods'], stats?: ItemStat[]): Item => ({ id: 'x', base: 'Ring', type: 'ring', rarity: stats ? 'unique' : 'magic', name: 'x', level: 1, mods, ...(stats && { stats }) });

/** A unique's mods from its D2 stats, as items.ts rolls them. */
const unique = (stats: ItemStat[]) => item(statMods(stats), stats);

describe('maxMana', () => {
  // D2 LoD 1.14: a new character's mana is her class's Energy.
  const START: Record<ClassName, number> = { warlock: 20, amazon: 15, assassin: 25, barbarian: 10, druid: 20, necromancer: 25, paladin: 15, sorceress: 35 };

  test("a level-1 hero of each class starts with D2's mana", () => {
    // Every installed class: the Warlock's row only in his playtest (warlockInstalled.ts installedClasses).
    for (const { id: cls } of ROSTER) expect(maxMana(cls, 1, CLASS_ATTRIBUTES[cls].energy), cls).toBe(START[cls]);
  });

  test("levels and Energy past the class's add charstats.txt's ManaPerLevel and ManaPerMagic", () => {
    // 35 + 9 levels × 2 + 15 Energy × 2.
    expect(maxMana('sorceress', 10, 50)).toBe(83);
    // 10 + 1 level × 1 + 5 Energy × 1.
    expect(maxMana('barbarian', 2, 15)).toBe(16);
    // 25 + 4 Energy × 1.75, and 3 levels × 1.5 rounded down at the end, as D2 shows it.
    expect(maxMana('assassin', 1, 29)).toBe(32);
    expect(maxMana('assassin', 4, 25)).toBe(29);
  });

  test("a mana item raises it: +N to Mana, and Increase Maximum Mana on her own (op 11, HOR-732)", () => {
    const base = maxMana('necromancer', 5, 25);
    expect(maxMana('necromancer', 5, 25, { mana: 20, percent: 0 })).toBe(base + 20);
    expect(maxMana('necromancer', 5, 25, { mana: 20, percent: 10 })).toBe(Math.floor(base * 1.1) + 20);
  });
});

describe('gearMana', () => {
  test('a magic +Mana ring: its mana, and a quarter of a percent of Faster Cast Rate a point', () => {
    const mana = gearMana({ ring1: item([{ stat: 'mana', value: 20 }]) }, 10);
    expect(mana).toEqual({ mana: 20, percent: 0, fcr: 5, leech: 0, regen: 0, afterKill: 0 });
  });

  test("a unique's +% Maximum Mana, Mana After Each Kill and Mana Stolen: the mana and the cast rate the totals get", () => {
    const ring = unique([
      { stat: 'maxmana', value: 15 },
      { stat: 'item_maxmana_percent', value: 10 },
      { stat: 'item_manaafterkill', value: 2 },
      { stat: 'manadrainmindam', value: 4 },
    ]);
    const mana = gearMana({ ring1: ring }, 10);
    expect(mana.mana).toBe(15);
    expect(mana.percent).toBe(10);
    // 15 × 0.25 + 10 × 0.25 + 2 × 1 + 4 × 1.
    expect(mana.fcr).toBeCloseTo(12.25);
    // All of the totals' Faster Cast Rate here is the mana's.
    expect(gearTotals({ ring1: ring }).fcr).toBeCloseTo(mana.fcr);
    expect(maxMana('sorceress', 1, 35, mana)).toBe(Math.floor(35 * 1.1) + 15);
  });

  test('Mana per Level at her level, in eighths', () => {
    // +0.75 a level at level 16: 12 mana, 3% Faster Cast Rate.
    expect(gearMana({ head: item([{ stat: 'manaPerLevel', value: 6 }]) }, 16)).toEqual({ mana: 12, percent: 0, fcr: 3, leech: 0, regen: 0, afterKill: 0 });
  });

  test("gear's own Faster Cast Rate isn't the mana's", () => {
    expect(gearMana({ amulet: item([{ stat: 'fcr', value: 10 }]) }, 10).fcr).toBe(0);
  });
});
