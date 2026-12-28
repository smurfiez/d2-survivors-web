import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { blockChance } from '../src/game/combat.ts';
import { blockFactor, useItemStats } from '../src/game/itemStats.ts';
import { describeItem, gearTotals, type Item } from '../src/game/items.ts';
import type { Player } from '../src/game/types.ts';
import { ITEM_STATS } from './fixtures.ts';

beforeEach(() => useItemStats(ITEM_STATS));
afterEach(() => useItemStats(null));

const shield = (base: string, mods: Item['mods'] = []): Item => ({ id: 's', base, type: 'shield', rarity: 'normal', name: base, level: 1, mods });
/** What blockChance reads off a hero. */
const hero = (block: number, dexterity: number, level: number, stillFor = 1, skillBlock = 0) =>
  ({ cls: 'paladin', block, dexterity, level, stillFor, skillBlock }) as Player;

describe("D2's block (HOR-171)", () => {
  test("a shield's Chance to Block is armor.txt's, the class's BlockFactor (charstats.txt) adds to it", () => {
    expect(blockFactor('paladin')).toBe(30);
    expect(blockFactor('sorceress')).toBe(20);
    expect(gearTotals({ shield: shield('Large Shield') }).block).toBe(12);
    expect(gearTotals({ shield: shield('Large Shield', [{ stat: 'block', value: 20 }]) }).block).toBe(32);
    expect(gearTotals({}).shield).toBe(0);
    expect(describeItem(shield('Targe'), 'paladin').lines.map((l) => l.text)).toContain('Chance to Block: 40%');
    expect(describeItem(shield('Large Shield'), 'barbarian').lines.map((l) => l.text)).toContain('Chance to Block: 37%');
  });

  test('block% × (Dexterity − 15) / (level × 2), whole, at most 75%, a third of it running', () => {
    // A level 1 Paladin's Targe (40) with his 20 Dexterity: 100%, held to 75.
    expect(blockChance(hero(40, 20, 1))).toBe(0.75);
    expect(blockChance(hero(40, 20, 5))).toBe(0.2);
    expect(blockChance(hero(37, 20, 10))).toBe(0.09);
    expect(blockChance(hero(40, 20, 1, 0))).toBe(0.25);
    expect(blockChance(hero(40, 20, 5, 0))).toBe(0.06);
    expect(blockChance(hero(40, 15, 1))).toBe(0);
    expect(blockChance(hero(0, 100, 1))).toBe(0);
  });
});

describe("Holy Shield in D2's block (HOR-176)", () => {
  test("its Chance to Block adds to the shield's before Dexterity and level weigh it, the total held to 75%", () => {
    // A Targe (10) in a Paladin's hands (30) with Holy Shield's 35 at level 20 and 60 Dexterity: 75 × 45 / 40, 84%.
    expect(blockChance(hero(40, 60, 20, 1, 35))).toBe(0.75);
    // At level 30 the same is 56%: no cap reached, Holy Shield's share counted in full.
    expect(blockChance(hero(40, 60, 30, 1, 35))).toBe(0.56);
    expect(blockChance(hero(40, 60, 30))).toBe(0.3);
    // A third of it running.
    expect(blockChance(hero(40, 60, 30, 0, 35))).toBe(0.18);
    // Never past 75%, however much Dexterity there is: no second roll on top.
    expect(blockChance(hero(40, 500, 1, 1, 35))).toBe(0.75);
  });

  test('without a shield worn, he blesses his starting Buckler: no Chance to Block of its own, his BlockFactor carries it', () => {
    // (30 + 20) × 5 / 20.
    expect(blockChance(hero(0, 20, 10, 1, 20))).toBe(0.12);
    expect(blockChance(hero(0, 20, 10))).toBe(0);
  });
});
