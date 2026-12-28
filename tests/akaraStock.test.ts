// HOR-3298, part 2: Akara's caster weapons. Six magic wands, scepters, staves and orbs for each class, four of its own
// kinds, on the two highest bases of their kind the difficulty reaches, at Charsi's prices; cleared by each of the
// class's runs and rolled anew as her window next shows them; every one the game's own roll, which the legit check passes.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { AKARA_OWN, AKARA_STOCK, akaraStockFor, CASTER_KINDS, OWN_CASTER_KINDS, rollAkaraStock } from '../src/game/akaraWares.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { INVENTORY, roomFor } from '../src/game/itemGrid.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { baseList, type Difficulty, type Item } from '../src/game/items.ts';
import { buyPrice, loadSave, restock, vendorPrice, writeSave } from '../src/game/meta.ts';
import { itemFault, saveItems } from '../src/game/saveCheck.ts';

const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];
const DIFFICULTIES: Difficulty[] = ['normal', 'nightmare', 'hell'];
const BASES = new Map(baseList().map((row) => [row.name, row]));
const kindOf = (item: Item) => BASES.get(item.base)?.kind;
const REAL_TABLES = 'public/d2/itemstats.json';

beforeAll(() => {
  if (existsSync(REAL_TABLES)) useItemStats(JSON.parse(readFileSync(REAL_TABLES, 'utf8')) as ItemStatData);
});
afterAll(() => useItemStats(null));
beforeEach(() => {
  localStorage.clear();
  // The game's rolls, each from a seed of its own, as legitFuzz rolls them.
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
  const start = Date.now();
  let tick = 0;
  vi.spyOn(Date, 'now').mockImplementation(() => start + tick++);
});
afterEach(() => {
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = false;
  vi.mocked(Date.now).mockRestore();
});

describe("Akara's stock", () => {
  test('six magic caster weapons for every class, four of its own kinds and two of the others', () => {
    for (const cls of CLASSES) {
      for (let n = 0; n < 5; n++) {
        const stock = rollAkaraStock(cls, 10, 'normal');
        expect(stock).toHaveLength(AKARA_STOCK);
        expect(stock.every((item) => item.rarity === 'magic' && CASTER_KINDS.includes(kindOf(item)!)), cls).toBe(true);
        const own = OWN_CASTER_KINDS[cls];
        expect(stock.slice(0, AKARA_OWN).every((item) => own.includes(kindOf(item)!)), cls).toBe(true);
        expect(stock.slice(AKARA_OWN).every((item) => !own.includes(kindOf(item)!)), cls).toBe(true);
      }
    }
    expect(OWN_CASTER_KINDS).toMatchObject({ sorceress: ['orb', 'staff'], necromancer: ['wand'], paladin: ['scepter'], amazon: ['staff'] });
  });

  test("its bases follow the difficulty: a Hell stock's are elite, a Normal one's never", () => {
    for (const cls of ['sorceress', 'necromancer', 'paladin', 'druid'] as ClassName[]) {
      // A quarter hour into a run, as a class with a best time rolls hers (akaraStockFor): Hell's item level then (77+)
      // reaches every caster kind's elite bases, and its two highest are both elite.
      const tiers = (difficulty: Difficulty) => rollAkaraStock(cls, 15, difficulty).map((item) => BASES.get(item.base)!.tier);
      for (let n = 0; n < 5; n++) {
        expect(tiers('normal').every((tier) => tier === 0), cls).toBe(true);
        expect(tiers('hell').every((tier) => tier === 2), cls).toBe(true);
      }
      expect(tiers('nightmare').every((tier) => tier >= 1), cls).toBe(true);
    }
  });

  test('every roll is the game\'s own: none of many stocks, for every class and difficulty, is flagged', () => {
    const flagged: string[] = [];
    for (const cls of CLASSES)
      for (const difficulty of DIFFICULTIES)
        for (const minute of [5, 20, 35])
          for (let n = 0; n < 8; n++)
            for (const item of rollAkaraStock(cls, minute, difficulty)) {
              expect(item.roll, item.name).toBeDefined();
              const fault = itemFault(item);
              if (fault) flagged.push(`${cls} ${difficulty} ${item.name}: ${fault.why}`);
            }
    expect(flagged).toEqual([]);
  });

  test('rolled when first asked for, kept after, and cleared by a run of its class alone', () => {
    const save = loadSave('sorceress');
    expect(save.akaraByClass).toBeUndefined();
    const stock = akaraStockFor(save, 'sorceress');
    expect(akaraStockFor(save, 'sorceress')).toBe(stock);
    akaraStockFor(save, 'paladin');
    expect(saveItems(save)).toEqual(expect.arrayContaining(stock));
    restock(save, 'sorceress', 'normal', 12);
    expect(save.akaraByClass?.sorceress).toBeUndefined();
    expect(save.akaraByClass?.paladin).toHaveLength(AKARA_STOCK);
    expect(akaraStockFor(save, 'sorceress')).not.toBe(stock);
    restock(save, 'sorceress', 'normal', 12);
    restock(save, 'paladin', 'normal', 12);
    expect(save.akaraByClass).toBeUndefined();
  });

  test('priced as Charsi prices her gear: four times what she pays, Gheed\'s Fortune off', () => {
    const save = loadSave('sorceress');
    const [item] = akaraStockFor(save, 'sorceress');
    expect(buyPrice(item)).toBeGreaterThan(0);
    expect(vendorPrice(save, 'sorceress', buyPrice(item))).toBe(buyPrice(item));
  });

  test('a purchase needs room in the inventory and the gold (Game.ts showAkaraTown)', () => {
    const save = loadSave('necromancer');
    const [item] = akaraStockFor(save, 'necromancer');
    expect(roomFor([], item, INVENTORY)).not.toBeNull();
    // A bag of 40 one-cell items, every cell taken, has none.
    const full: Item[] = Array.from({ length: 40 }, (_, i) => ({ ...item, id: `full${i}`, base: 'Ring', type: 'ring', at: { x: i % 10, y: Math.floor(i / 10) } }) as Item);
    expect(roomFor(full, item, INVENTORY)).toBeNull();
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain('wares.push(...stock.map((item) => this.gearWare(item, vendorPrice(save, cls, buyPrice(item)), cls, level)));');
    // The purchase is an action (HOR-7088, saveActions.ts buyAkara): her gold and room checked again there.
    expect(game).toContain("if (!this.act({ kind: 'buyAkara', cls, item: ware.item.id }, () => buy(i)).ok) return;");
    const actions = readFileSync('src/game/saveActions.ts', 'utf8');
    expect(actions).toContain('save.akaraByClass = { ...save.akaraByClass, [cls]: stock.filter((it) => it !== item) };');
    expect(actions).toContain("const cell = roomFor(listOf(save, cls, 'inventory') as Item[], item, INVENTORY);\n    if (!cell) return no('room');");
    // gearWare refuses without room or gold, as Charsi's gear.
    expect(game).toContain("canBuy: room && save.gold >= cost,\n      refusal: room ? undefined : 'You have no room for that',");
  });
});

describe('the save', () => {
  test('an old save without the field loads, and one with it reads its items back, six at most', () => {
    const save = loadSave('sorceress');
    expect(save.akaraByClass).toBeUndefined();
    const stock = akaraStockFor(save, 'sorceress');
    writeSave(save);
    expect(loadSave('sorceress').akaraByClass?.sorceress?.map((item) => item.name)).toEqual(stock.map((item) => item.name));
    const raw = JSON.parse(localStorage.getItem('d2-survivors/save/v1')!);
    raw.akaraByClass = { sorceress: [...stock, ...stock], cowKing: stock, amazon: 'staff' };
    delete raw.seal;
    localStorage.setItem('d2-survivors/save/v1', JSON.stringify(raw));
    const read = loadSave('sorceress').akaraByClass;
    expect(Object.keys(read ?? {})).toEqual(['sorceress']);
    expect(read?.sorceress).toHaveLength(AKARA_STOCK);
  });
});
