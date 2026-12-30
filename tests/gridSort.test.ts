// Feature #11 (QoL): pure 2D packing tests for the inventory, stash and Charms grids.
import { describe, expect, test } from 'vitest';
import { RARITY_ORDER, applyGridSort, sortGridPlan, type SortMode } from '../src/game/gridSort.ts';
import { CHARMS, INVENTORY, STASH, type GridSize } from '../src/game/itemGrid.ts';
import { itemSize, type Item, type ItemRarity, type ItemType, type Mod } from '../src/game/items.ts';

let nextId = 0;
function makeItem(base: string, type: ItemType, rarity: ItemRarity = 'normal', extra: Partial<Item> = {}): Item {
  return { id: `i${++nextId}`, base, type, rarity, name: base, level: 1, mods: [], ...extra };
}

const grand = (extra: Partial<Item> = {}) => makeItem('Grand Charm', 'charm', 'magic', extra);
const large = (extra: Partial<Item> = {}) => makeItem('Large Charm', 'charm', 'magic', extra);
const small = (extra: Partial<Item> = {}) => makeItem('Small Charm', 'charm', 'magic', extra);

/** Checks every id has a cell, every cell is inside `size`, and no two items overlap; returns the used cells. */
function assertValidPlan(items: readonly Item[], plan: Map<string, { x: number; y: number }> | null, size: GridSize) {
  expect(plan).not.toBeNull();
  const cells = plan!;
  expect(cells.size).toBe(items.length);
  expect(new Set(cells.keys())).toEqual(new Set(items.map((it) => it.id)));
  const used = new Set<string>();
  for (const it of items) {
    const cell = cells.get(it.id);
    expect(cell, `missing cell for ${it.id}`).toBeDefined();
    const [w, h] = itemSize(it);
    expect(Number.isInteger(cell!.x)).toBe(true);
    expect(Number.isInteger(cell!.y)).toBe(true);
    expect(cell!.x).toBeGreaterThanOrEqual(0);
    expect(cell!.y).toBeGreaterThanOrEqual(0);
    expect(cell!.x + w).toBeLessThanOrEqual(size.columns);
    expect(cell!.y + h).toBeLessThanOrEqual(size.rows);
    for (let y = cell!.y; y < cell!.y + h; y++) {
      for (let x = cell!.x; x < cell!.x + w; x++) {
        const key = `${x},${y}`;
        expect(used.has(key), `overlap at ${key} for ${it.id}`).toBe(false);
        used.add(key);
      }
    }
  }
  return used;
}

const placed = (items: readonly Item[]) => JSON.stringify(items.map((it) => [it.id, it.at ?? null]));

describe('gridSort exports', () => {
  test('RARITY_ORDER matches the Feature #11 table', () => {
    expect(RARITY_ORDER).toEqual({ crafted: 0, unique: 1, runeword: 2, set: 3, rare: 4, magic: 5, normal: 6 });
  });

  test('empty grid gives an empty plan and apply returns false', () => {
    expect(sortGridPlan([], INVENTORY, 'sort')).toEqual(new Map());
    expect(sortGridPlan([], CHARMS, 'compact', true)).toEqual(new Map());
    expect(applyGridSort([], INVENTORY, 'compact')).toBe(false);
  });
});

describe('sort mode: rarity, category, area', () => {
  test('orders by rarity first, ignoring names and input order', () => {
    const rarities: ItemRarity[] = ['normal', 'magic', 'rare', 'set', 'runeword', 'unique', 'crafted'];
    const items = rarities.map((rarity, i) => makeItem('Ring', 'ring', rarity, { id: rarity, name: `Name ${7 - i}` }));
    const plan = sortGridPlan(items, INVENTORY, 'sort');
    assertValidPlan(items, plan, INVENTORY);
    const expected = [
      ['crafted', { x: 0, y: 0 }],
      ['unique', { x: 0, y: 1 }],
      ['runeword', { x: 0, y: 2 }],
      ['set', { x: 0, y: 3 }],
      ['rare', { x: 1, y: 0 }],
      ['magic', { x: 1, y: 1 }],
      ['normal', { x: 1, y: 2 }],
    ] as const;
    for (const [id, cell] of expected) expect(plan!.get(id)).toEqual(cell);
  });

  test('orders categories weapon through other when rarity ties', () => {
    const types: [string, ItemType][] = [
      ['weapon', 'weapon'],
      ['armor', 'body'],
      ['helm', 'head'],
      ['shield', 'shield'],
      ['belt', 'belt'],
      ['gloves', 'gloves'],
      ['boots', 'boots'],
      ['ring', 'ring'],
      ['amulet', 'amulet'],
      ['quiver', 'quiver'],
      ['charm', 'charm'],
      ['jewel', 'jewel'],
      ['other', 'essence'],
    ];
    // Base Ring is 1x1 for every category; shuffle input and pick names that disagree with category order.
    const items = types.map(([id, type]) => makeItem('Ring', type, 'normal', { id, name: `z-${id}` }));
    items.push(makeItem('Ring', 'quest', 'normal', { id: 'other-quest', name: 'z-quest' }));
    const shuffled = [...items].reverse();
    const plan = sortGridPlan(shuffled, INVENTORY, 'sort');
    assertValidPlan(shuffled, plan, INVENTORY);
    const order = [...types.map(([id]) => id), 'other-quest'];
    const expectedOther = ['other', 'other-quest'];
    order.splice(order.indexOf('other'), 2, ...expectedOther);
    order.forEach((id, k) => {
      expect(plan!.get(id), id).toEqual({ x: Math.floor(k / INVENTORY.rows), y: k % INVENTORY.rows });
    });
  });

  test('within a category places larger area first, then greater height', () => {
    const items = [
      makeItem('Dagger', 'weapon', 'normal', { id: 'dagger' }),
      makeItem('Short Sword', 'weapon', 'normal', { id: 'sword' }),
      makeItem('Short Bow', 'weapon', 'normal', { id: 'shortbow' }),
      makeItem('Long Bow', 'weapon', 'normal', { id: 'longbow' }),
    ];
    const plan = sortGridPlan(items, INVENTORY, 'sort');
    assertValidPlan(items, plan, INVENTORY);
    expect(plan!.get('longbow')).toEqual({ x: 0, y: 0 });
    expect(plan!.get('shortbow')).toEqual({ x: 2, y: 0 });
    expect(plan!.get('sword')).toEqual({ x: 4, y: 0 });
    expect(plan!.get('dagger')).toEqual({ x: 5, y: 0 });
  });

  test('breaks category ties by name then id', () => {
    const items = [
      makeItem('Ring', 'ring', 'rare', { id: 'b', name: 'Beta' }),
      makeItem('Ring', 'ring', 'rare', { id: 'a', name: 'Beta' }),
      makeItem('Ring', 'ring', 'rare', { id: 'z', name: 'Alpha' }),
    ];
    const plan = sortGridPlan(items, INVENTORY, 'sort');
    assertValidPlan(items, plan, INVENTORY);
    expect(plan!.get('z')).toEqual({ x: 0, y: 0 });
    expect(plan!.get('a')).toEqual({ x: 0, y: 1 });
    expect(plan!.get('b')).toEqual({ x: 0, y: 2 });
  });
});

describe('fallback, compact and impossibility', () => {
  test('sort falls back to pure area-descending order when category order fragments space', () => {
    const size: GridSize = { columns: 4, rows: 4 };
    const weapons = [
      makeItem('Test Blade', 'weapon', 'normal', { id: 'w-a', name: 'Blade A' }), // unknown base -> 1x1
      makeItem('Test Blade', 'weapon', 'normal', { id: 'w-b', name: 'Blade B' }),
      makeItem('Test Blade', 'weapon', 'normal', { id: 'w-c', name: 'Blade C' }),
    ];
    const armor = makeItem('Quilted Armor', 'body', 'normal', { id: 'armor' }); // 2x3, area 6
    const helm = makeItem('Cap', 'head', 'normal', { id: 'helm' }); // 2x2, area 4
    const items = [helm, ...weapons, armor];
    const plan = sortGridPlan(items, size, 'sort');
    const used = assertValidPlan(items, plan, size);
    expect(used.size).toBe(13);
    // Category order would have put the three 1x1 weapons down column 0 and stranded the 2x2 helm; area order wins.
    expect(plan!.get('armor')).toEqual({ x: 0, y: 0 });
    expect(plan!.get('helm')).toEqual({ x: 2, y: 0 });
    expect(plan!.get('w-a')).toEqual({ x: 0, y: 3 });
    expect(plan!.get('w-b')).toEqual({ x: 1, y: 3 });
    expect(plan!.get('w-c')).toEqual({ x: 2, y: 2 });
    expect(applyGridSort(items, size, 'sort')).toBe(true);
    expect(items.find((it) => it.id === 'armor')!.at).toEqual({ x: 0, y: 0 });
  });

  test('compact packs by area descending, closes gaps, and is idempotent', () => {
    const size: GridSize = { columns: 4, rows: 4 };
    const items = [
      makeItem('Quilted Armor', 'body', 'normal', { id: 'armor', at: { x: 2, y: 1 } }),
      makeItem('Cap', 'head', 'normal', { id: 'cap', at: { x: 0, y: 0 } }),
      makeItem('Ring', 'ring', 'normal', { id: 'ringA', at: { x: 1, y: 2 } }),
      makeItem('Ring', 'ring', 'normal', { id: 'ringB', at: { x: 3, y: 0 } }),
    ];
    const plan = sortGridPlan(items, size, 'compact');
    const used = assertValidPlan(items, plan, size);
    expect(used.size).toBe(12);
    expect(plan!.get('armor')).toEqual({ x: 0, y: 0 });
    expect(plan!.get('cap')).toEqual({ x: 2, y: 0 });
    expect(plan!.get('ringA')).toEqual({ x: 0, y: 3 });
    expect(plan!.get('ringB')).toEqual({ x: 1, y: 3 });
    expect(applyGridSort(items, size, 'compact')).toBe(true);
    expect(items.map((it) => it.at)).toEqual([
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 0, y: 3 },
      { x: 1, y: 3 },
    ]);
    const snapshot = placed(items);
    expect(applyGridSort(items, size, 'compact')).toBe(false);
    expect(placed(items)).toBe(snapshot);
  });

  test('compact breaks equal area by height descending', () => {
    const size: GridSize = { columns: 4, rows: 2 };
    const items = [
      makeItem('Heavy Belt', 'belt', 'magic', { id: 'wide' }), // 2x1
      makeItem('Large Charm', 'charm', 'magic', { id: 'tall' }), // 1x2
    ];
    const plan = sortGridPlan(items, size, 'compact');
    assertValidPlan(items, plan, size);
    expect(plan!.get('tall')).toEqual({ x: 0, y: 0 });
    expect(plan!.get('wide')).toEqual({ x: 1, y: 0 });
  });

  test('returns null when the items geometrically cannot all be packed', () => {
    const size: GridSize = { columns: 3, rows: 3 };
    const caps = [
      makeItem('Cap', 'head', 'normal', { id: 'c1', at: { x: 0, y: 0 } }),
      makeItem('Cap', 'head', 'normal', { id: 'c2', at: { x: 2, y: 2 } }),
    ];
    expect(sortGridPlan(caps, size, 'sort')).toBeNull();
    expect(sortGridPlan(caps, size, 'compact')).toBeNull();
    const snapshot = placed(caps);
    expect(applyGridSort(caps, size, 'sort')).toBe(false);
    expect(placed(caps)).toBe(snapshot);

    const nineGrands = Array.from({ length: 9 }, (_, i) => grand({ id: `g${i}` }));
    expect(sortGridPlan(nineGrands, CHARMS, 'sort', true)).toBeNull();
  });

  test('refuses duplicate item ids instead of losing an item', () => {
    const items = [
      makeItem('Ring', 'ring', 'normal', { id: 'same' }),
      makeItem('Ring', 'ring', 'normal', { id: 'same' }),
    ];
    expect(sortGridPlan(items, INVENTORY, 'sort')).toBeNull();
    expect(applyGridSort(items, INVENTORY, 'sort')).toBe(false);
  });
});

describe('full grids and storage', () => {
  test('fills every cell of the 10x4 inventory with five Long Bows in both modes', () => {
    for (const mode of ['sort', 'compact'] as SortMode[]) {
      const items = Array.from({ length: 5 }, (_, i) => makeItem('Long Bow', 'weapon', 'normal', { id: `bow${i}` }));
      const plan = sortGridPlan(items, INVENTORY, mode);
      const used = assertValidPlan(items, plan, INVENTORY);
      expect(used.size).toBe(40);
    }
  });

  test('fills every cell of a mixed 10x4 inventory', () => {
    const build = () => [
      makeItem('Long Bow', 'weapon', 'normal', { id: 'bow1' }),
      makeItem('Long Bow', 'weapon', 'normal', { id: 'bow2' }),
      makeItem('Quilted Armor', 'body', 'normal', { id: 'armor1' }),
      makeItem('Quilted Armor', 'body', 'normal', { id: 'armor2' }),
      makeItem('Cap', 'head', 'normal', { id: 'cap1' }),
      makeItem('Cap', 'head', 'normal', { id: 'cap2' }),
      makeItem('Ring', 'ring', 'normal', { id: 'ring1' }),
      makeItem('Ring', 'ring', 'normal', { id: 'ring2' }),
      makeItem('Ring', 'ring', 'normal', { id: 'ring3' }),
      makeItem('Ring', 'ring', 'normal', { id: 'ring4' }),
    ];
    for (const mode of ['sort', 'compact'] as SortMode[]) {
      const items = build();
      const plan = sortGridPlan(items, INVENTORY, mode);
      const used = assertValidPlan(items, plan, INVENTORY);
      expect(used.size).toBe(40);
    }
  });

  test('fills every cell of the 10x12 stash with fifteen Long Bows in both modes', () => {
    for (const mode of ['sort', 'compact'] as SortMode[]) {
      const items = Array.from({ length: 15 }, (_, i) => makeItem('Long Bow', 'weapon', 'unique', { id: `bow${i}` }));
      const plan = sortGridPlan(items, STASH, mode);
      const used = assertValidPlan(items, plan, STASH);
      expect(used.size).toBe(120);
    }
  });

  test('fills a 10x12 stash with 120 one-cell rings', () => {
    const items = Array.from({ length: 120 }, (_, i) => makeItem('Ring', 'ring', 'normal', { id: `ring${i}` }));
    const used = assertValidPlan(items, sortGridPlan(items, STASH, 'sort'), STASH);
    expect(used.size).toBe(120);
  });
});

describe('charms 8x4 packing', () => {
  test('packs 6 Grand + 6 Small + 4 Large into all 32 cells', () => {
    const items = [
      ...Array.from({ length: 4 }, (_, i) => large({ id: `l${i + 1}`, name: `Large ${i + 1}` })),
      ...Array.from({ length: 6 }, (_, i) => small({ id: `s${i + 1}`, name: `Small ${i + 1}` })),
      ...Array.from({ length: 6 }, (_, i) => grand({ id: `g${i + 1}`, name: `Grand ${i + 1}` })),
    ];
    for (const mode of ['sort', 'compact'] as SortMode[]) {
      const plan = sortGridPlan(items, CHARMS, mode, true);
      const used = assertValidPlan(items, plan, CHARMS);
      expect(used.size).toBe(32);
      for (let i = 0; i < 6; i++) {
        expect(plan!.get(`g${i + 1}`)).toEqual({ x: i, y: 0 });
        expect(plan!.get(`s${i + 1}`)).toEqual({ x: i, y: 3 });
      }
      expect(plan!.get('l1')).toEqual({ x: 6, y: 0 });
      expect(plan!.get('l2')).toEqual({ x: 6, y: 2 });
      expect(plan!.get('l3')).toEqual({ x: 7, y: 0 });
      expect(plan!.get('l4')).toEqual({ x: 7, y: 2 });
    }
  });

  test('packs 8 Grand + 8 Small into all 32 cells', () => {
    const items = [
      ...Array.from({ length: 8 }, (_, i) => small({ id: `s${i + 1}`, name: `Small ${i + 1}` })),
      ...Array.from({ length: 8 }, (_, i) => grand({ id: `g${i + 1}`, name: `Grand ${i + 1}` })),
    ];
    const plan = sortGridPlan(items, CHARMS, 'sort', true);
    const used = assertValidPlan(items, plan, CHARMS);
    expect(used.size).toBe(32);
    for (let i = 0; i < 8; i++) {
      expect(plan!.get(`g${i + 1}`)).toEqual({ x: i, y: 0 });
      expect(plan!.get(`s${i + 1}`)).toEqual({ x: i, y: 3 });
    }
  });

  test('packs 8 Large into 4 full columns of 2', () => {
    const items = Array.from({ length: 8 }, (_, i) => large({ id: `l${i + 1}`, name: `Large ${i + 1}` }));
    const plan = sortGridPlan(items, CHARMS, 'sort', true);
    const used = assertValidPlan(items, plan, CHARMS);
    expect(used.size).toBe(16);
    for (let col = 0; col < 4; col++) {
      expect(plan!.get(`l${col * 2 + 1}`)).toEqual({ x: col, y: 0 });
      expect(plan!.get(`l${col * 2 + 2}`)).toEqual({ x: col, y: 2 });
    }
  });

  test('sorts each size group by rarity, then skiller, then name, then id', () => {
    const skillerMod = (stat: string): Mod[] => [{ stat: stat as Mod['stat'], value: 1 }];
    const items = [
      grand({ id: 'n1', rarity: 'normal', name: 'Zeta' }),
      grand({ id: 'm-beta', rarity: 'magic', name: 'Beta' }),
      grand({ id: 'm-alpha', rarity: 'magic', name: 'Alpha' }),
      grand({ id: 'm-skill', rarity: 'magic', name: 'Zulu', mods: skillerMod('skilltab0') }),
      grand({ id: 'r1', rarity: 'rare', name: 'Yara' }),
      grand({ id: 'u1', rarity: 'unique', name: 'Umbra' }),
      grand({ id: 's1', rarity: 'set', name: 'Serp' }),
      grand({ id: 'rw1', rarity: 'runeword', name: 'Rune' }),
      grand({ id: 'c1', rarity: 'crafted', name: 'Craft' }),
    ];
    // 9 Grands do not fit 8 columns; drop the normal one for packing, sort 8.
    const eight = items.filter((it) => it.id !== 'n1');
    const plan = sortGridPlan(eight, CHARMS, 'sort', true);
    assertValidPlan(eight, plan, CHARMS);
    const expectedOrder = ['c1', 'u1', 'rw1', 's1', 'r1', 'm-skill', 'm-alpha', 'm-beta'];
    expectedOrder.forEach((id, x) => expect(plan!.get(id), id).toEqual({ x, y: 0 }));
  });

  test('a tree:* mod also marks a skiller', () => {
    const items = [
      grand({ id: 'plain', name: 'Alpha' }),
      grand({ id: 'tree', name: 'Zulu', mods: [{ stat: 'tree:fire' as Mod['stat'], value: 1 }] }),
    ];
    const plan = sortGridPlan(items, CHARMS, 'sort', true);
    assertValidPlan(items, plan, CHARMS);
    expect(plan!.get('tree')).toEqual({ x: 0, y: 0 });
    expect(plan!.get('plain')).toEqual({ x: 1, y: 0 });
  });

  test('breaks name ties by id and fills smalls down the first column', () => {
    const items = [
      small({ id: 'b', name: 'Small Charm' }),
      small({ id: 'a', name: 'Small Charm' }),
    ];
    const plan = sortGridPlan(items, CHARMS, 'sort', true);
    assertValidPlan(items, plan, CHARMS);
    expect(plan!.get('a')).toEqual({ x: 0, y: 0 });
    expect(plan!.get('b')).toEqual({ x: 0, y: 1 });
  });

  test('pairs Grand + Small first, then Large + Large, then remaining charms', () => {
    const items = [
      grand({ id: 'g1', name: 'Grand 1' }),
      grand({ id: 'g2', name: 'Grand 2' }),
      small({ id: 's1', name: 'Small 1' }),
      large({ id: 'l1', name: 'Large 1' }),
      large({ id: 'l2', name: 'Large 2' }),
    ];
    const plan = sortGridPlan(items, CHARMS, 'sort', true);
    const used = assertValidPlan(items, plan, CHARMS);
    expect(used.size).toBe(11);
    expect(plan!.get('g1')).toEqual({ x: 0, y: 0 });
    expect(plan!.get('s1')).toEqual({ x: 0, y: 3 });
    expect(plan!.get('l1')).toEqual({ x: 1, y: 0 });
    expect(plan!.get('l2')).toEqual({ x: 1, y: 2 });
    expect(plan!.get('g2')).toEqual({ x: 2, y: 0 });
  });

  test('applyGridSort charms moves once and second call returns false', () => {
    const items = [
      grand({ id: 'g1', at: { x: 7, y: 0 } }),
      small({ id: 's1', at: { x: 3, y: 1 } }),
      large({ id: 'l1', at: { x: 5, y: 0 } }),
      large({ id: 'l2', at: { x: 2, y: 0 } }),
    ];
    expect(applyGridSort(items, CHARMS, 'sort', true)).toBe(true);
    expect(items.find((it) => it.id === 'g1')!.at).toEqual({ x: 0, y: 0 });
    expect(items.find((it) => it.id === 's1')!.at).toEqual({ x: 0, y: 3 });
    expect(items.find((it) => it.id === 'l1')!.at).toEqual({ x: 1, y: 0 });
    expect(items.find((it) => it.id === 'l2')!.at).toEqual({ x: 1, y: 2 });
    const snapshot = placed(items);
    expect(applyGridSort(items, CHARMS, 'sort', true)).toBe(false);
    expect(placed(items)).toBe(snapshot);
  });
});

describe('purity and apply semantics', () => {
  test('sortGridPlan never mutates input items or their at', () => {
    const items = [
      makeItem('Ring', 'ring', 'magic', { id: 'r1', at: { x: 5, y: 2 } }),
      makeItem('Cap', 'head', 'normal', { id: 'c1', at: { x: 0, y: 0 } }),
      makeItem('Grand Charm', 'charm', 'normal', { id: 'g1', at: { x: 7, y: 1 } }),
    ];
    const snapshot = JSON.stringify(items);
    for (const mode of ['sort', 'compact'] as SortMode[]) {
      const plan = sortGridPlan(items, INVENTORY, mode);
      assertValidPlan(items, plan, INVENTORY);
      sortGridPlan(items, CHARMS, mode, true);
    }
    expect(JSON.stringify(items)).toBe(snapshot);
  });

  test('sortGridPlan returns fresh cell objects each call', () => {
    const items = [makeItem('Ring', 'ring', 'normal', { id: 'r1' })];
    const a = sortGridPlan(items, INVENTORY, 'sort')!;
    const b = sortGridPlan(items, INVENTORY, 'sort')!;
    expect(a).not.toBe(b);
    expect(a.get('r1')).not.toBe(b.get('r1'));
    a.get('r1')!.x = 99;
    expect(b.get('r1')).toEqual({ x: 0, y: 0 });
  });

  test('applyGridSort writes once, preserves ids, and is a no-op on the second call', () => {
    const items = [
      makeItem('Ring', 'ring', 'normal', { id: 'ring' }),
      makeItem('Cap', 'head', 'normal', { id: 'cap' }),
      makeItem('Short Sword', 'weapon', 'magic', { id: 'sword' }),
    ];
    const ids = items.map((it) => it.id);
    expect(applyGridSort(items, INVENTORY, 'sort')).toBe(true);
    expect(items.map((it) => it.id)).toEqual(ids);
    const first = placed(items);
    expect(applyGridSort(items, INVENTORY, 'sort')).toBe(false);
    expect(placed(items)).toBe(first);
    expect(items.every((it) => it.at && Number.isInteger(it.at.x) && Number.isInteger(it.at.y))).toBe(true);
  });

  test('applyGridSort returns false without writing when every item already matches the plan', () => {
    const items = [
      makeItem('Ring', 'ring', 'normal', { id: 'a' }),
      makeItem('Cap', 'head', 'normal', { id: 'b' }),
    ];
    const plan = sortGridPlan(items, INVENTORY, 'sort')!;
    for (const it of items) it.at = { ...plan.get(it.id)! };
    const snapshot = placed(items);
    expect(applyGridSort(items, INVENTORY, 'sort')).toBe(false);
    expect(placed(items)).toBe(snapshot);
    // And a different mode still moves them if its plan differs.
    expect(applyGridSort(items, INVENTORY, 'compact')).toBe(false);
  });
});
