// HOR-4429, Codex review 4: a game with D2R's Warlock holds its items to its own roll limits (rolls.ts D2rLimits, which
// items.ts hands itemStats.ts itemTables), so a legit Warlock grand charm, a +Warlock skills amulet or the runeword
// Vigilance isn't refused by the leaderboard's checks; a classic game's limits stay the classic ones.
import { afterAll, describe, expect, test, vi } from 'vitest';
import { ITEM_STATS } from './fixtures.ts';

vi.hoisted(() => {
  process.env.D2S_WARLOCK = '1';
});

const { itemTables, useItemStats } = await import('../src/game/itemStats.ts');
const { rollItem, rollBase } = await import('../src/game/items.ts');
const { charmFault, rollProblem, MOD_CEILINGS } = await import('../src/leaderboard/rolls.ts');
const { packItem } = await import('../src/leaderboard/pack.ts');

afterAll(() => useItemStats(null));

const GRAND = { t: 'charm', b: 'Grand Charm', r: 'm', n: 'Grand Charm', m: [['skilltab21', 1]] } as never;
const AMULET = { t: 'amulet', b: 'Amulet', r: 'm', n: 'Amulet', m: [['classskills7', 1]] } as never;

describe("a game with the Warlock: the Warlock's rolls are legit", () => {
  test('a +1 Warlock tree grand charm and a +1 Warlock skills amulet', () => {
    useItemStats(ITEM_STATS);
    const tables = itemTables();
    expect(tables?.d2r).toBeDefined();
    expect(charmFault(GRAND, tables)).toBeNull();
    expect(rollProblem(AMULET, tables)).toBeNull();
  });

  test('the classic limits refuse them as ever', () => {
    expect(MOD_CEILINGS.classskills7).toBeUndefined();
    expect(charmFault(GRAND, null)).not.toBeNull();
    expect(rollProblem(AMULET, null)).not.toBeNull();
  });

  test("every item the game rolls for the Warlock and for the seven, with the Warlock's affixes in the pools", () => {
    useItemStats(ITEM_STATS);
    const tables = itemTables();
    for (const cls of ['warlock', 'sorceress', 'barbarian'] as const) {
      for (let i = 0; i < 300; i++) {
        const item = rollItem(30, 400, { cls, difficulty: 'hell', minRarity: i % 3 === 0 ? 'rare' : 'magic' });
        if (item.rarity === 'unique' || item.rarity === 'set') continue;
        expect([item.name, rollProblem(packItem(JSON.parse(JSON.stringify(item)))!, tables)]).toEqual([item.name, null]);
      }
      for (let i = 0; i < 40; i++) {
        const charm = rollBase('Grand Charm', 'magic', 60, 85, cls);
        expect([charm.name, charmFault(packItem(JSON.parse(JSON.stringify(charm)))!, tables)]).toEqual([charm.name, null]);
      }
    }
  });

  test('Vigilance, a runeword of the Warlock’s, is one the game has', () => {
    useItemStats(ITEM_STATS);
    const fault = rollProblem({ t: 'shield', b: 'Burnt Text', r: 'w', n: 'Vigilance', s: [] } as never, itemTables());
    expect(fault ?? '').not.toMatch(/a runeword the game has none of/);
  });
});
