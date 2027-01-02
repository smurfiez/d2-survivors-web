import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { cellAtPoint, cellUnder, dropAt, INVENTORY, LEGACY_STASH, lift, put, roomFor, settle, STASH, stow } from '../src/game/itemGrid.ts';
import { itemSize, readItem, type Item } from '../src/game/items.ts';
import { loadSave, putBack, stashItems, type Save } from '../src/game/meta.ts';

const KEY = 'd2-survivors/save/v1';
const stored = () => JSON.parse(localStorage.getItem(KEY)!);
const store = (raw: unknown) => localStorage.setItem(KEY, JSON.stringify(raw));

let ids = 0;
const item = (base: string, type: string, at?: { x: number; y: number }) =>
  ({ id: `item${++ids}`, base, type, rarity: 'magic', name: `Fine ${base}`, level: 3, mods: [], ...(at && { at }) }) as Item;
// D2's sizes: a ring 1×1, a cap 2×2, a short bow 2×3, a two-handed sword 1×4.
const ring = (at?: { x: number; y: number }) => item('Ring', 'ring', at);
const cap = (at?: { x: number; y: number }) => item('Cap', 'head', at);
const bow = (at?: { x: number; y: number }) => item('Short Bow', 'weapon', at);
const sword = (at?: { x: number; y: number }) => item('Two-Handed Sword', 'weapon', at);

const cells = (items: Item[]) => items.map((i) => i.at);
/** Every item the save holds, anywhere, by id: nothing lost and nothing twice. */
const everything = (save: Save) =>
  [
    ...stashItems(save),
    ...Object.values(save.inventoryByClass).flatMap((bag) => bag ?? []),
    ...Object.values(save.equippedByClass).flatMap((set) => Object.values(set ?? {})),
    ...(save.cursor ? [save.cursor.item] : []),
  ]
    .map((i) => i.id)
    .sort();

const v4 = (changes: Partial<Save> & { stash?: Item[] } = {}) => ({
  version: 4,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: {},
  stash: [],
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  ...changes,
});

test('the sizes these tests count on are D2’s', () => {
  expect([ring(), cap(), bow(), sword()].map(itemSize)).toEqual([
    [1, 1],
    [2, 2],
    [2, 3],
    [1, 4],
  ]);
});

describe('settle', () => {
  test('items keep their cells; those without one take the first free cell, a column at a time as D2 auto-places', () => {
    const items = [ring({ x: 0, y: 0 }), cap({ x: 5, y: 1 }), ring(), sword()];
    const { placements, fits } = settle(items, INVENTORY);
    expect(fits).toBe(true);
    expect(placements).toHaveLength(4);
    expect(cells(items)).toEqual([
      { x: 0, y: 0 },
      { x: 5, y: 1 },
      { x: 0, y: 1 },
      // Column 0 has rows 2-3 free, too few for a 1×4 sword.
      { x: 1, y: 0 },
    ]);
  });

  test('an item over another, off the grid or on no whole cell moves to the first free cell', () => {
    const items = [cap({ x: 0, y: 0 }), ring({ x: 1, y: 1 }), ring({ x: 9, y: 4 }), ring({ x: 0.5, y: 2 })];
    settle(items, INVENTORY);
    expect(cells(items)).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 2 },
      { x: 0, y: 3 },
      { x: 1, y: 2 },
    ]);
  });

  test("what finds no room waits without a cell, and isn't lost", () => {
    const items = Array.from({ length: 41 }, () => ring());
    const { placements, fits } = settle(items, INVENTORY);
    expect(fits).toBe(false);
    expect(placements).toHaveLength(40);
    expect(items).toHaveLength(41);
    expect(items[40].at).toBeUndefined();
  });

  test("each tab of the stash is 10×12 (HOR-405, HOR-6177's two rows past D2R's 10); the stash before it was 6×8", () => {
    const items = Array.from({ length: 120 }, () => ring());
    expect(settle(items, STASH).fits).toBe(true);
    expect(items[119].at).toEqual({ x: 9, y: 11 });
    expect(settle([...items, ring()], STASH).fits).toBe(false);
    const old = Array.from({ length: 48 }, () => ring());
    expect(settle(old, LEGACY_STASH).fits).toBe(true);
    expect(old[47].at).toEqual({ x: 5, y: 7 });
  });
});

describe('roomFor', () => {
  test("room is where the items lie: D2 doesn't rearrange them to make it", () => {
    // Two columns of the inventory free, but split by rings on row 1 and 2: no 2×2 spot for a cap.
    const items = Array.from({ length: 40 }, (_, i) => ring({ x: i % 10, y: Math.floor(i / 10) })).filter(
      (r) => !(r.at!.x === 3 && r.at!.y !== 1) && !(r.at!.x === 4 && r.at!.y !== 2),
    );
    expect(roomFor(items, ring(), INVENTORY)).toEqual({ x: 3, y: 0 });
    expect(roomFor(items, cap(), INVENTORY)).toBeNull();
  });

  test('an item already in the grid makes room for itself', () => {
    const items = [sword({ x: 0, y: 0 })];
    expect(roomFor(items, items[0], { columns: 1, rows: 4 })).toEqual({ x: 0, y: 0 });
  });
});

describe('dropAt', () => {
  test('on free cells it goes down; over one item, that one swaps into the hand', () => {
    const r = ring({ x: 4, y: 1 });
    const items = [r, cap({ x: 0, y: 0 })];
    expect(dropAt(items, bow(), { x: 6, y: 0 }, INVENTORY)).toEqual({ fits: true, swap: null });
    expect(dropAt(items, bow(), { x: 3, y: 0 }, INVENTORY)).toEqual({ fits: true, swap: r });
  });

  test('over two items, or past the edge, it stays in the hand', () => {
    const items = [ring({ x: 2, y: 0 }), ring({ x: 3, y: 2 })];
    expect(dropAt(items, bow(), { x: 2, y: 0 }, INVENTORY)).toEqual({ fits: false });
    expect(dropAt(items, bow(), { x: 9, y: 0 }, INVENTORY)).toEqual({ fits: false });
    expect(dropAt(items, bow(), { x: 0, y: 2 }, INVENTORY)).toEqual({ fits: false });
    expect(dropAt(items, ring(), { x: -1, y: 0 }, INVENTORY)).toEqual({ fits: false });
  });

  test("an item doesn't swap with itself", () => {
    const c = cap({ x: 0, y: 0 });
    expect(dropAt([c], c, { x: 1, y: 1 }, INVENTORY)).toEqual({ fits: true, swap: null });
  });
});

describe('cellUnder', () => {
  test("the item is centred on the hand: it covers the cells nearest it, kept inside the grid while it's over it", () => {
    // A ring sits in the cell under the hand.
    expect(cellUnder(3.9, 2.1, ring(), INVENTORY)).toEqual({ x: 3, y: 2 });
    // A 2×3 bow with the hand at the right of cell 4 covers cells 4-5; at its left, 3-4.
    expect(cellUnder(4.8, 1.5, bow(), INVENTORY)).toEqual({ x: 4, y: 0 });
    expect(cellUnder(4.2, 1.5, bow(), INVENTORY)).toEqual({ x: 3, y: 0 });
    // Pointed at the last column or row it stays on the grid.
    expect(cellUnder(9.9, 3.9, bow(), INVENTORY)).toEqual({ x: 8, y: 1 });
    expect(cellUnder(0.1, 0.1, sword(), INVENTORY)).toEqual({ x: 0, y: 0 });
  });
});

// HOR-8949: a pad put an item down one cell off, almost always. Its cursor presses at the centre of the cell it's on
// (padFocus.ts), and the grid draws its cells 2 px apart (style.css #inventory's gap): read as if the cells filled the
// box, a centre in the grid's top-left half fell short of the cell's middle, so an item 2 cells wide or tall went a
// cell left and up.
describe('cellAtPoint', () => {
  // The inventory as drawn: 10×4 cells of 29 px, 2 px apart, at x 100, y 50.
  const CELL = 29;
  const GAP = 2;
  const box = (() => {
    const width = INVENTORY.columns * CELL + (INVENTORY.columns - 1) * GAP;
    const height = INVENTORY.rows * CELL + (INVENTORY.rows - 1) * GAP;
    return { left: 100, top: 50, right: 100 + width, bottom: 50 + height, width, height };
  })();
  const centre = (x: number, y: number) => [box.left + x * (CELL + GAP) + CELL / 2, box.top + y * (CELL + GAP) + CELL / 2] as const;

  test("the pad's cursor at a cell's centre puts a 2×2 cap down at that cell, wherever it is on the grid", () => {
    for (let y = 0; y < INVENTORY.rows - 1; y++) {
      for (let x = 0; x < INVENTORY.columns - 1; x++) {
        expect(cellAtPoint(box, cap(), INVENTORY, ...centre(x, y), { x: GAP, y: GAP }), `cell ${x},${y}`).toEqual({ x, y });
      }
    }
  });

  test("at a cell's centre a ring goes there, and a 2×3 bow covers that cell and the ones right of it and round it", () => {
    for (let y = 0; y < INVENTORY.rows; y++) {
      for (let x = 0; x < INVENTORY.columns; x++) expect(cellAtPoint(box, ring(), INVENTORY, ...centre(x, y), { x: GAP, y: GAP })).toEqual({ x, y });
    }
    // Centred on row 1, the bow's 3 rows are 0-2; its 2 columns start at the cell.
    expect(cellAtPoint(box, bow(), INVENTORY, ...centre(3, 1), { x: GAP, y: GAP })).toEqual({ x: 3, y: 0 });
  });

  test('a mouse still puts the item down centred on it: the right of a cell takes the cell, its left the one before', () => {
    const [x, y] = centre(4, 1);
    expect(cellAtPoint(box, bow(), INVENTORY, x + 8, y, { x: GAP, y: GAP })).toEqual({ x: 4, y: 0 });
    expect(cellAtPoint(box, bow(), INVENTORY, x - 8, y, { x: GAP, y: GAP })).toEqual({ x: 3, y: 0 });
    // In the gap between two cells, the hand is at the boundary.
    expect(cellAtPoint(box, ring(), INVENTORY, box.left + CELL + 1, y, { x: GAP, y: GAP })).toEqual({ x: 1, y: 1 });
    // Off the grid, nothing.
    expect(cellAtPoint(box, ring(), INVENTORY, box.left - 1, y, { x: GAP, y: GAP })).toBeNull();
  });

  test("a hair short of the centre, as Windows' display scaling leaves it, still takes the cell", () => {
    const [x, y] = centre(2, 1);
    expect(cellAtPoint(box, cap(), INVENTORY, x - 1e-9, y - 1e-9, { x: GAP, y: GAP })).toEqual({ x: 2, y: 1 });
  });

  test("the screens read each grid's own gaps as drawn, at the panel's zoom", () => {
    const source = readFileSync('src/game/character.ts', 'utf8');
    expect(source).toMatch(/const gap = \{ x: \(parseFloat\(style\.columnGap\) \|\| 0\) \* scale, y: \(parseFloat\(style\.rowGap\) \|\| 0\) \* scale \};\n  return cellAtPoint\(box, item, size, x, y, gap\);/);
  });
});

describe('stow', () => {
  test('gear taken off goes where the item that replaced it lay, else at the first free cell', () => {
    const items = [ring({ x: 0, y: 0 })];
    const [a, b] = [cap(), cap()];
    expect(stow(items, [a, b], INVENTORY, { x: 6, y: 2 })).toBe(true);
    expect(cells([a, b])).toEqual([
      { x: 6, y: 2 },
      { x: 0, y: 1 },
    ]);
    expect(items).toEqual([items[0], a, b]);
  });

  test('all of them or none', () => {
    const items = Array.from({ length: 38 }, () => ring());
    settle(items, INVENTORY);
    const [a, b] = [ring(), ring()];
    expect(stow(items, [a, b, ring()], INVENTORY)).toBe(false);
    expect(items).toHaveLength(38);
    expect(a.at).toBeUndefined();
    expect(stow(items, [a, b], INVENTORY)).toBe(true);
    expect(items).toHaveLength(40);
  });
});

describe('the hand', () => {
  const save = (changes: Partial<Save> = {}): Save => ({ ...(v4({ stash: undefined }) as unknown as Save), version: 11, stashTabs: {}, ...changes });

  test("picking up, swapping and putting down moves items, and never loses or copies one", () => {
    const [a, b, c] = [cap({ x: 0, y: 0 }), ring({ x: 4, y: 0 }), bow({ x: 6, y: 0 })];
    const s = save({ inventoryByClass: { sorceress: [a, b, c] } });
    const bag = s.inventoryByClass.sorceress!;
    const before = everything(s);
    // Pick up the cap and put it down over the ring: the ring comes up into the hand.
    lift(bag, a);
    s.cursor = { item: a, cls: 'sorceress', from: { grid: 'inventory', x: 0, y: 0 } };
    expect(everything(s)).toEqual(before);
    const drop = dropAt(bag, a, { x: 3, y: 0 }, INVENTORY);
    expect(drop).toEqual({ fits: true, swap: b });
    lift(bag, b);
    put(bag, a, { x: 3, y: 0 });
    s.cursor = { item: b, cls: 'sorceress', from: { grid: 'inventory', x: 4, y: 0 } };
    expect(everything(s)).toEqual(before);
    // The ring's own cell is under the cap now: back, it takes the first free one.
    expect(putBack(s)).toBe(false);
    expect(s.cursor).toBeUndefined();
    expect(b.at).toEqual({ x: 0, y: 0 });
    expect(everything(s)).toEqual(before);
  });

  test('back to its own cells when they are free', () => {
    const r = ring();
    const s = save({ stashTabs: { shared2: [cap({ x: 0, y: 0 })] }, cursor: { item: r, cls: 'amazon', from: { grid: 'shared2', x: 8, y: 9 } } });
    putBack(s);
    expect(s.stashTabs.shared2).toContain(r);
    expect(r.at).toEqual({ x: 8, y: 9 });
    // A personal tab is its hero's own (HOR-405).
    const own = ring();
    s.cursor = { item: own, cls: 'amazon', from: { grid: 'personal', x: 1, y: 1 } };
    putBack(s);
    expect(s.stashTabs.amazon).toEqual([own]);
  });

  test('back on the paper doll if its slot is still empty, else into the inventory', () => {
    const [helm, other] = [cap(), cap()];
    const s = save({ cursor: { item: helm, cls: 'barbarian', from: { slot: 'head' } } });
    expect(putBack(s)).toBe(true);
    expect(s.equippedByClass.barbarian?.head).toBe(helm);
    s.cursor = { item: other, cls: 'barbarian', from: { slot: 'head' } };
    expect(putBack(s)).toBe(false);
    expect(s.inventoryByClass.barbarian).toEqual([other]);
    expect(other.at).toEqual({ x: 0, y: 0 });
  });

  test('a full inventory sends it to the stash, and with no room anywhere it waits in its grid', () => {
    const full = () => Array.from({ length: 40 }, () => ring());
    const bag = full();
    settle(bag, INVENTORY);
    const r = ring();
    const s = save({ inventoryByClass: { druid: bag }, cursor: { item: r, cls: 'druid', from: { grid: 'inventory', x: 0, y: 0 } } });
    putBack(s);
    // The stash's tabs in order: the hero's own, then the shared ones (HOR-405).
    expect(s.stashTabs.druid).toEqual([r]);
    const tab = () => {
      const items = Array.from({ length: STASH.columns * STASH.rows }, () => ring());
      settle(items, STASH);
      return items;
    };
    const last = ring();
    // Every tab full, the six shared ones (HOR-7065) too.
    const stashTabs = { druid: tab(), shared1: tab(), shared2: tab(), shared3: tab(), shared4: tab(), shared5: tab(), shared6: tab() };
    const t = save({ inventoryByClass: { druid: bag }, stashTabs, cursor: { item: last, cls: 'druid', from: { grid: 'inventory', x: 0, y: 0 } } });
    putBack(t);
    expect(t.inventoryByClass.druid).toContain(last);
    expect(last.at).toBeUndefined();
  });
});

describe('saves (HOR-181)', () => {
  test('a version 4 save is packed as it always was, once, and its cells are kept from then on', () => {
    const bag = [ring(), cap(), sword()];
    store(v4({ inventoryByClass: { paladin: bag }, stash: [bow(), ring()] }));
    const save = loadSave('paladin');
    expect(cells(save.inventoryByClass.paladin!)).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 1 },
      { x: 2, y: 0 },
    ]);
    // Its stash is the first shared tab now (HOR-405), packed as the 6×8 packed it.
    expect(cells(save.stashTabs.shared1!)).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 3 },
    ]);
    expect(stored().version).toBe(27);
    expect(stored().stash).toBeUndefined();
    expect(stored().inventoryByClass.paladin[2].at).toEqual({ x: 2, y: 0 });
    // Moved, it stays where it was put.
    const saved = stored();
    saved.inventoryByClass.paladin[2].at = { x: 9, y: 0 };
    store(saved);
    expect(loadSave('paladin').inventoryByClass.paladin![2].at).toEqual({ x: 9, y: 0 });
  });

  test("a save code's gear keeps its cell, and a cell off any grid is dropped", () => {
    expect(readItem(ring({ x: 5, y: 7 }))?.at).toEqual({ x: 5, y: 7 });
    expect(readItem(ring({ x: 99, y: 0 }))?.at).toBeUndefined();
    expect(readItem({ ...ring(), at: 'A1' })?.at).toBeUndefined();
  });

  test("an item left in the hand by a reload goes back where it came from, and isn't counted twice", () => {
    const [r, c] = [ring(), cap({ x: 0, y: 0 })];
    store({ ...v4({ inventoryByClass: { amazon: [c] } }), version: 5, cursor: { item: r, cls: 'amazon', from: { grid: 'inventory', x: 7, y: 3 } } });
    const save = loadSave('amazon');
    expect(save.cursor).toBeUndefined();
    expect(save.inventoryByClass.amazon?.map((i) => [i.id, i.at])).toEqual([
      [c.id, { x: 0, y: 0 }],
      [r.id, { x: 7, y: 3 }],
    ]);
    expect(stored().cursor).toBeUndefined();
  });

  test("a hand whose hero or origin makes no sense goes into the last class's inventory rather than be lost", () => {
    const [r, s] = [ring(), ring()];
    store({ ...v4(), version: 5, cursor: { item: r, cls: 'amazon', from: 'nowhere' } });
    expect(loadSave('amazon').inventoryByClass.amazon?.map((i) => i.id)).toEqual([r.id]);
    store({ ...v4(), version: 5, cursor: { item: s, cls: 'tyrael', from: { slot: 'head' } } });
    expect(loadSave('druid').inventoryByClass.druid?.map((i) => i.id)).toEqual([s.id]);
    store({ ...v4(), version: 5, cursor: { item: 'Ring', cls: 'amazon' } });
    expect(everything(loadSave('amazon'))).toEqual([]);
  });
});
