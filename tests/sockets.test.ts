// HOR-4663: sockets, jewels and Larzuk's Essence (docs/design/2026-10-29-sockets-and-jewels.md). A unique's or set
// item's own sockets as D2 rolls them, on a drop and on one found before; Larzuk's, as his Essence gives them, and what
// it refuses; a jewel in a socket counting only while its item is worn; the box's lines; the stack; the save's reader;
// and the leaderboard's record and rules, which hold all of it.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  describeItem,
  ESSENCE,
  ESSENCE_CHANCE,
  essenceChance,
  fillStacks,
  gearTotals,
  JEWEL,
  larzukSockets,
  makeEssence,
  makeSetItem,
  makeUnique,
  mostSockets,
  readItem,
  replaceJewel,
  rollBase,
  sellPrice,
  socketAt,
  socketJewel,
  socketRefusal,
  STACK_MOST,
  stackCount,
  takeOne,
  upgradeItem,
  wirtsLeg,
  type Item,
} from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { packItem, readPacked, unpackItem } from '../src/leaderboard/pack.ts';
import { rollFault, type ItemTables } from '../src/leaderboard/rolls.ts';
import { seedRandom } from './random.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;
beforeAll(() => useItemStats(tables));
afterAll(() => useItemStats(null));

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const jewel = (mods: Item['mods'], rarity: 'magic' | 'rare' = 'magic'): Item => ({ id: 'jewel1', base: JEWEL, type: 'jewel', rarity, name: 'Ruby Jewel of Fervor', level: 40, mods });
const RUBY_FERVOR = jewel([
  { stat: 'enhancedDamage', value: 40 },
  { stat: 'attackSpeed', value: 15 },
]);

describe.skipIf(!tables)("a unique's or set item's own sockets", () => {
  test("Rune Master its 3-5 as it rolled them, Hone Sundan and Griswold's Honor their row's par of 3", () => {
    seedRandom(4663);
    for (let i = 0; i < 20; i++) {
      const rune = makeUnique({ name: 'Rune Master', base: 'Ettin Axe' }, 60, 90);
      const rolled = rune.stats!.find((s) => s.stat === 'item_numsockets')!.value;
      expect(rune.sockets).toBe(rolled);
      expect(rune.sockets).toBeGreaterThanOrEqual(3);
      expect(rune.sockets).toBeLessThanOrEqual(5);
    }
    expect(makeUnique({ name: 'Hone Sundan', base: 'Yari' }, 60, 90).sockets).toBe(3);
    expect(makeSetItem({ name: "Griswold's Honor", base: 'Ornate Plate' }, 60, 90).sockets).toBe(3);
    // One with none of its own drops with none.
    expect(makeUnique({ name: 'The Stone of Jordan', base: 'Ring' }, 60, 90).sockets).toBeUndefined();
  });

  test("no more than its base's most at its item level, as D2's property function 14 caps it", () => {
    const low = makeUnique({ name: 'Rune Master', base: 'Ettin Axe' }, 60, 20);
    expect(low.sockets).toBeLessThanOrEqual(mostSockets(low));
  });

  test('one found before HOR-4663 gets them as a save loads, and the save is worth writing', () => {
    const old = copy(makeUnique({ name: 'Crown of Ages', base: 'Corona' }, 60, 90));
    const own = old.sockets!;
    delete old.sockets;
    expect(readItem(copy(old))!.sockets).toBe(own);
    expect(upgradeItem(old)).toBe(true);
    expect(upgradeItem(old)).toBe(false);
  });
});

describe("Larzuk's Essence: Larzuk's sockets, as D2's", () => {
  // Both read a base's sockets from the item tables (public/d2): without them Mage Plate holds none (HOR-8183).
  test.skipIf(!tables)('a normal item its most, a magic one 1 or 2, a rare, set or unique one 1', () => {
    const plate = (rarity: 'normal' | 'magic' | 'rare') => rollBase('Mage Plate', rarity, 60, 90);
    expect(larzukSockets(plate('normal'))).toBe(mostSockets(plate('normal')));
    expect(larzukSockets(plate('magic'), () => 0.2)).toBe(1);
    expect(larzukSockets(plate('magic'), () => 0.8)).toBe(2);
    expect(larzukSockets(plate('rare'))).toBe(1);
  });

  test.skipIf(!tables)('refuses an item with sockets, a runeword, one whose base holds none, and a quest item', () => {
    const rare = rollBase('Mage Plate', 'rare', 60, 90);
    expect(socketRefusal(rare)).toBeNull();
    expect(socketRefusal({ ...rare, sockets: 1 })).toBe('socketed');
    expect(socketRefusal({ ...rare, rarity: 'runeword' })).toBe('socketed');
    expect(socketRefusal(rollBase('Ring', 'magic', 60, 90))).toBe('none');
    expect(socketRefusal(jewel([]))).toBe('none');
    expect(socketRefusal(makeEssence(60))).toBe('none');
    expect(socketRefusal(wirtsLeg())).toBe('quest');
  });

  test.skipIf(!tables)("refuses a unique with sockets of its own, as Larzuk refuses one", () => {
    expect(socketRefusal(makeUnique({ name: 'Rune Master', base: 'Ettin Axe' }, 60, 90))).toBe('socketed');
  });

  test('stacks to STACK_MOST: a pickup joins a stack with room, one comes off for use, and the box says how many', () => {
    const stack = makeEssence(60, STACK_MOST - 2);
    const picked = makeEssence(60, 5);
    expect(fillStacks([stack], picked)).toBe(3);
    expect([stackCount(stack), stackCount(picked)]).toEqual([STACK_MOST, 3]);
    const one = takeOne(picked)!;
    expect([stackCount(one), stackCount(picked), one.id === picked.id]).toEqual([1, 2, false]);
    expect(takeOne(one)).toBeNull();
    const lines = describeItem(picked).lines.map((l) => l.text);
    expect(lines).toContain('Quantity: 2');
    expect(sellPrice(picked)).toBe(sellPrice(one) * 2);
  });
});

describe('jewels in sockets', () => {
  test('one goes into the first empty socket, none into a full item or a socketless one', () => {
    const plate: Item = { ...rollBase('Mage Plate', 'rare', 60, 90), sockets: 1 };
    expect(socketJewel(plate, copy(RUBY_FERVOR))).toBe(true);
    expect(socketJewel(plate, copy(RUBY_FERVOR))).toBe(false);
    expect(socketJewel(rollBase('Mage Plate', 'rare', 60, 90), copy(RUBY_FERVOR))).toBe(false);
    expect(plate.socketed).toHaveLength(1);
  });

  test('one replaces the jewel in the socket named, never another, and the old one comes out whole (HOR-6137)', () => {
    const plate: Item = { ...rollBase('Mage Plate', 'rare', 60, 90), sockets: 3 };
    const [a, b, c] = ['jewelA', 'jewelB', 'jewelC'].map((id) => ({ ...copy(RUBY_FERVOR), id }));
    for (const j of [a, b, c]) socketJewel(plate, j);
    const fresh = { ...copy(RUBY_FERVOR), id: 'jewelD', at: { x: 2, y: 3 } };
    const old = replaceJewel(plate, fresh, 1);
    expect(old).toEqual(b);
    expect(plate.socketed!.map((j) => j.id)).toEqual(['jewelA', 'jewelD', 'jewelC']);
    expect(plate.socketed![1].at).toBeUndefined();
    // An empty socket, or something other than a jewel, replaces nothing.
    expect(replaceJewel({ ...plate, sockets: 4 }, copy(RUBY_FERVOR), 3)).toBeNull();
    expect(replaceJewel(plate, wirtsLeg(), 0)).toBeNull();
    expect(plate.socketed).toHaveLength(3);
  });

  test("the socket under the pointer is read from showSockets' layout, D2's for the count and size (HOR-6402)", () => {
    // A 2×3 Mage Plate's 3 sockets: one column, centred, 29 px cells.
    const plate: Item = { ...rollBase('Mage Plate', 'rare', 60, 90), sockets: 3 };
    const box = { left: 0, top: 0, width: 58, height: 87 };
    expect(socketAt(box, plate, 29, 14)).toBe(0);
    expect(socketAt(box, plate, 29, 43)).toBe(1);
    expect(socketAt(box, plate, 29, 72)).toBe(2);
    expect(socketAt(box, plate, 5, 43)).toBeNull();
    // Four sockets on it: D2's square, centred in its height, filled top-left, bottom-right, bottom-left, top-right.
    const four = { ...plate, sockets: 4 };
    expect(socketAt(box, four, 10, 20)).toBe(0);
    expect(socketAt(box, four, 40, 60)).toBe(1);
    expect(socketAt(box, four, 10, 60)).toBe(2);
    expect(socketAt(box, four, 40, 20)).toBe(3);
    expect(socketAt(box, four, 40, 5)).toBeNull();
    // A cell given apart from the tile's, as the paper doll's larger slots draw them.
    expect(socketAt({ left: 0, top: 0, width: 100, height: 120 }, plate, 50, 60, 29)).toBe(1);
    expect(socketAt(box, rollBase('Mage Plate', 'rare', 60, 90), 29, 43)).toBeNull();
  });

  test("its stats count while its item is worn, whatever it's in, and its item's own mods never take them in", () => {
    const helm: Item = { ...rollBase('Shako', 'magic', 60, 90), mods: [], sockets: 1 };
    const bare = gearTotals({ head: helm });
    socketJewel(helm, copy(RUBY_FERVOR));
    const worn = gearTotals({ head: helm });
    expect(worn.enhancedDamage - bare.enhancedDamage).toBe(40);
    expect(worn.attackSpeed - bare.attackSpeed).toBe(15);
    expect(helm.mods).toEqual([]);
  });

  test('the box lists the jewels\' stats, then D2\'s "Socketed (n)" last; it sells for its price and theirs', () => {
    const plate: Item = { ...rollBase('Mage Plate', 'rare', 60, 90), sockets: 2 };
    const alone = sellPrice(plate);
    socketJewel(plate, copy(RUBY_FERVOR));
    const lines = describeItem(plate).lines.map((l) => l.text);
    expect(lines.at(-1)).toBe('Socketed (2)');
    expect(lines).toContain('+40% Enhanced Damage');
    expect(sellPrice(plate)).toBe(alone + sellPrice(RUBY_FERVOR));
  });
});

describe("the save's reader", () => {
  const plate = (): Item => ({ ...rollBase('Mage Plate', 'rare', 60, 90), sockets: 2, socketed: [copy(RUBY_FERVOR)] });

  test('reads sockets, the jewels in them and a stack back as they were', () => {
    const item = plate();
    expect(readItem(copy(item))).toEqual(item);
    const stack = makeEssence(60, 7);
    expect(readItem(copy(stack))).toEqual(stack);
  });

  test('refuses an item past 6 sockets, more jewels than sockets, something else in one, or sockets on a runeword', () => {
    expect(readItem({ ...copy(plate()), sockets: 7 })).toBeNull();
    expect(readItem({ ...copy(plate()), sockets: 1, socketed: [copy(RUBY_FERVOR), copy(RUBY_FERVOR)] })).toBeNull();
    expect(readItem({ ...copy(plate()), socketed: [copy(rollBase('Ring', 'magic', 60, 90))] })).toBeNull();
    // A count on anything but the essence is dropped, and one past a stack's most is held to it.
    expect(readItem({ ...copy(plate()), count: 4 })!.count).toBeUndefined();
    expect(readItem({ ...copy(makeEssence(60)), count: 99 })!.count).toBe(STACK_MOST);
  });
});

describe("the leaderboard's record and rules", () => {
  const rules = tables as unknown as ItemTables | null;

  test('packs sockets, the jewels in them and a stack, and reads them back', () => {
    const item: Item = { ...rollBase('Mage Plate', 'rare', 60, 90), sockets: 2, socketed: [copy(RUBY_FERVOR)] };
    const packed = packItem(copy(item))!;
    expect([packed.k, packed.j?.length]).toEqual([2, 1]);
    expect(readPacked(copy(packed))).toEqual(packed);
    expect(readItem(unpackItem(packed))).toEqual({ ...item, socketed: [RUBY_FERVOR] });
    expect(packItem(copy(makeEssence(60, 3)))!.q).toBe(3);
    // A jewel in a jewel's socket, or more jewels than sockets, is no record's.
    expect(readPacked({ ...copy(packed), j: [{ ...packed.j![0], k: 1 }] })).toBeNull();
    expect(readPacked({ ...copy(packed), k: 0 })).toBeNull();
  });

  test("a jewel within its rolls: Ruby of Fervor magic, never rare; two prefixes on a magic one refused", () => {
    expect(rollFault(packItem(copy(RUBY_FERVOR))!, rules)).toBeNull();
    expect(rollFault(packItem(copy({ ...RUBY_FERVOR, rarity: 'rare' as const }))!, rules)?.fault).toBe('range');
    const two = jewel([
      { stat: 'enhancedDamage', value: 30 },
      { stat: 'defense', value: 20 },
    ]);
    expect(rollFault(packItem(two)!, rules)?.why).toMatch(/no magic jewel's affixes/);
    // A caster row on anything but a jewel is no item's.
    const ring = { ...rollBase('Ring', 'magic', 60, 90), mods: [{ stat: 'fireMastery' as const, value: 50 }] };
    expect(rollFault(packItem(copy(ring))!, rules)?.fault).toBe('stat');
  });

  test("sockets within Larzuk's: a rare's 1, a magic one's 2; a jewel in them held as a jewel", () => {
    const rare: Item = { ...rollBase('Mage Plate', 'rare', 60, 90), sockets: 1 };
    expect(rollFault(packItem(copy(rare))!, rules)).toBeNull();
    expect(rollFault(packItem(copy({ ...rare, sockets: 2 }))!, rules)?.fault).toBe('range');
    const edited = { ...rare, socketed: [jewel([{ stat: 'enhancedDamage', value: 90 }])] };
    expect(rollFault(packItem(copy(edited))!, rules)?.why).toMatch(/^a jewel's/);
  });

  test.skipIf(!tables)("a unique's own sockets by its row: Rune Master's 5 at most; without the tables they can't be told, and pass", () => {
    const rune = makeUnique({ name: 'Rune Master', base: 'Ettin Axe' }, 60, 90);
    expect(rollFault(packItem(copy({ ...rune, sockets: 5 }))!, rules)).toBeNull();
    expect(rollFault(packItem(copy({ ...rune, sockets: 6 }))!, rules)?.fault).toBe('range');
    expect(rollFault(packItem(copy({ ...rune, sockets: 5 }))!, null)).toBeNull();
  });
});

describe("Larzuk's Essence's drop: a Terror tier's boss's alone, raised by Magic Find", () => {
  test('ESSENCE_CHANCE at no Magic Find, about twice it at 300%, never past three and a half times', () => {
    expect(essenceChance(0)).toBe(ESSENCE_CHANCE);
    expect(essenceChance(300) / ESSENCE_CHANCE).toBeCloseTo(1 + (300 * 250) / (300 + 250) / 100, 1);
    expect(essenceChance(1e9) / ESSENCE_CHANCE).toBeLessThan(3.51);
  });
});

test('the names', () => {
  expect([JEWEL, ESSENCE]).toEqual(['Jewel', "Larzuk's Essence"]);
});
