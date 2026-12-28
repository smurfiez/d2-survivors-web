// HOR-9414 (Discord, 13 Dec): Fire, Lightning, Cold and Poison Resistance crafted in a row at one tier lay four alike
// resistances side by side, which Charsi's Forge read as one All Resistances line: each temper raised all four, and the
// cap counted one line (6 lines read as 3, cap 6 instead of 10). A whole is one roll's alone: a crafted item's four
// recipe lines stay four temper lines, in any order, while its All Resistances line (one roll of four), a unique's
// res-all and an auric shield's automagic stay one. Items tempered on the merged line keep loading and stay valid.
import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { craftBases, craftedItem, craftLines, lineStats, resetCraftLines, type CraftLine } from '../src/game/craft.ts';
import { itemCapLines, itemTemperLines, markGodTier, reopenCleaned, temperedItem, trimItemForge } from '../src/game/forge.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import type { Item } from '../src/game/items.ts';
import { onlineItemFault } from '../src/game/online/itemCheck.ts';
import { packedCapLines, packedTemperLines, temperCap, temperLines, trimmedTempers, type RawLine } from '../src/leaderboard/forge.ts';
import { cappedRow, forgeHead, forgePrint, MemoryForge } from '../server/leaderboardForge.ts';
import { packItem, temperedPacked } from '../src/leaderboard/pack.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(readFileSync(TABLES, 'utf8')) as ItemStatData) : null;

const CLS = 'druid';
const BASE = 'War Boots';
const TIER = 3;
// The ticket's four single-resistance lines, in the order the report crafted them: fire, lightning, cold, poison.
const SINGLES = ['a:g118:fireResist', 'a:g119:lightningResist', 'a:g117:coldResist', 'a:g120:poisonResist'];
const RESISTS = ['fireresist', 'lightresist', 'coldresist', 'poisonresist'];

let lines: CraftLine[] = [];
let others: CraftLine[] = [];
const make = (keys: string[], base = BASE, plain = others): Item => {
  const item = craftedItem(base, CLS, { lines: keys.map((key) => [key, plain.some((l) => l.key === key) ? 0 : TIER]), seed: 9414 }, 'hor9414', 80);
  if (!item) throw new Error(`no item for ${keys.join(' ')}`);
  return item;
};
const plainLines = (all: CraftLine[]) => all.filter((l) => l.kind === 'affix' && l.stats.length === 1 && !RESISTS.includes(l.stats[0].stat) && lineStats(l, 0)).slice(0, 2);
const values = (item: Item) => Object.fromEntries((item.stats ?? []).filter((s) => RESISTS.includes(s.stat)).map((s) => [s.stat, s.value]));

describe.skipIf(!tables)("a crafted item's four single resistances (HOR-9414)", () => {
  beforeAll(() => {
    useItemStats(tables!);
    resetCraftLines();
    lines = craftLines(BASE, CLS);
    others = plainLines(lines);
  });

  test('the ticket\'s lines are on the base, one resistance each, alike at the tier', () => {
    const singles = SINGLES.map((key) => lines.find((l) => l.key === key));
    expect(singles.every((l) => l && l.stats.length === 1)).toBe(true);
    expect(new Set(singles.map((l) => lineStats(l!, TIER)![0].value)).size).toBe(1);
    expect(others).toHaveLength(2);
  });

  test('crafted in a row they are four temper lines, and the cap counts six lines as in any other order', () => {
    const inRow = make([...SINGLES, ...others.map((l) => l.key)]);
    const mixed = make([SINGLES[0], others[0].key, SINGLES[1], SINGLES[2], others[1].key, SINGLES[3]]);
    const found = itemTemperLines(inRow);
    expect(found).toHaveLength(6);
    expect(found.every((line) => line.at.length === 1)).toBe(true);
    expect(itemCapLines(inRow)).toBe(6);
    expect(itemCapLines(inRow)).toBe(itemCapLines(mixed));
    expect(temperCap(itemCapLines(inRow))).toBe(10);
  });

  test('a temper on the first raises Fire Resistance alone', () => {
    const item = make([...SINGLES, ...others.map((l) => l.key)]);
    const before = values(item);
    const after = values(temperedItem({ ...item, forge: { t: { s0: 1 } } }));
    expect(after.fireresist).toBeGreaterThan(before.fireresist);
    expect([after.lightresist, after.coldresist, after.poisonresist]).toEqual([before.lightresist, before.coldresist, before.poisonresist]);
  });

  test('the record and the online server read it alike: packed lines, packed cap, its tempers', () => {
    const item = { ...make([...SINGLES, ...others.map((l) => l.key)]), forge: { t: { s1: 2 } } };
    const packed = packItem(JSON.parse(JSON.stringify(item)))!;
    expect(packedTemperLines(packed).map((l) => l.key)).toEqual(itemTemperLines(item).map((l) => l.key));
    expect(packedCapLines(packed)).toBe(itemCapLines(item));
    const raised = (temperedPacked(packed).s ?? []).filter(([stat]) => RESISTS.includes(stat)).map(([stat, value]) => [stat, value]);
    expect(Object.fromEntries(raised)).toEqual(values(temperedItem(item)));
    expect(onlineItemFault(item)).toBeNull();
  });

  test("the craft's own All Resistances line, one roll of four, is still one temper line", () => {
    // The first of the Druid's bases that offers it (a shield's or a helm's: boots don't).
    const base = craftBases(CLS).find((b) => craftLines(b, CLS).some((l) => l.key.startsWith('a:g116:')))!;
    const all = craftLines(base, CLS);
    const resAll = all.find((l) => l.key.startsWith('a:g116:'))!;
    expect(resAll.stats.map((s) => s.stat)).toEqual(RESISTS);
    const plain = plainLines(all);
    const item = make([resAll.key, ...plain.map((l) => l.key)], base, plain);
    const found = itemTemperLines(item);
    expect(found.map((l) => l.at.length)).toEqual([4, 1, 1]);
    expect(itemCapLines(item)).toBe(3);
    const raised = values(temperedItem({ ...item, forge: { t: { s0: 1 } } }));
    expect(new Set(Object.values(raised)).size).toBe(1);
    expect(raised.fireresist).toBeGreaterThan(values(item).fireresist);
    expect(packedCapLines(packItem(JSON.parse(JSON.stringify(item)))!)).toBe(3);
  });

  test('one tempered on the merged line before the fix loads and stays valid: its tempers on the first line', () => {
    const item = make([...SINGLES, ...others.map((l) => l.key)]);
    const old = { ...item, forge: { t: { s0: 6 } } };
    expect(onlineItemFault(old)).toBeNull();
    const after = values(temperedItem(old));
    expect(after.fireresist).toBeGreaterThan(values(item).fireresist);
    expect(after.lightresist).toBe(values(item).lightresist);
    // A god tier doubled at the old cap (6, three lines) holds 12 against a new cap of 10, and is still taken.
    expect(onlineItemFault({ ...item, forge: { t: { s0: 12 }, hf: 1, g: 1 } })).toBeNull();
    expect(onlineItemFault({ ...item, forge: { t: { s0: 13 }, hf: 1, g: 1 } })).not.toBeNull();
  });

  test("the service's trim keeps a god tier doubled at the old cap: 12 on 6 lines read as 3 then", () => {
    const item = make([...SINGLES, ...others.map((l) => l.key)]);
    const packed = packItem(JSON.parse(JSON.stringify(item)))!;
    expect([packedCapLines(packed, true), packedCapLines(packed)]).toEqual([3, 6]);
    const god = { t: { s0: 12 }, hf: 1 as const, g: 1 as const };
    expect(trimmedTempers(god, packedCapLines(packed), packedCapLines(packed, true))).toBeNull();
    const rows = new MemoryForge();
    const state = { ...god, h: forgeHead('p', packed.i, 30, god) };
    rows.set('p', packed.i, { print: forgePrint(packed), forge: state, tries: 30, seen: 0, spent: 30 });
    expect(cappedRow(rows, 'p', packed, 1)?.forge).toEqual(state);
    expect(rows.get('p', packed.i)?.owed).toBeUndefined();
    // Past twice either cap it's still trimmed, to twice today's.
    const over = { t: { s0: 24 }, hf: 1 as const };
    expect(trimmedTempers(over, packedCapLines(packed), packedCapLines(packed, true))?.forge.t).toEqual({ s0: 20 });
  });

  test("an old save's migrations read its lines as it was made: marked a god tier, never reopened, never trimmed", () => {
    // 4 resists and one line more: 2 lines (cap 4) as read then, 5 (cap 10) now, a god tier of 8 under today's cap.
    const item = make([...SINGLES, others[0].key]);
    expect([itemCapLines(item, true), itemCapLines(item)]).toEqual([2, 5]);
    const unmarked: Item = { ...item, forge: { t: { s0: 8 }, hf: 1 } };
    expect(markGodTier(unmarked)).toBe(true);
    expect(unmarked.forge?.g).toBe(1);
    const marked: Item = { ...item, forge: { t: { s0: 8 }, hf: 1, g: 1 } };
    expect(reopenCleaned(marked)).toBe(false);
    expect(trimItemForge({ ...item, forge: { t: { s0: 8 }, hf: 1, g: 1 } })).toBe(0);
    // A brick at the old cap is no god tier.
    expect(markGodTier({ ...item, forge: { t: { s0: 4 }, hf: 1 } })).toBe(false);
  });
});

describe('a single roll of four is still one line', () => {
  const resAll = (v: number): RawLine[] => RESISTS.map((stat) => ({ stat, value: v }));

  test("a unique's res-all, read with no recipe", () => {
    expect(temperLines(resAll(30), true)).toEqual([{ key: 's0', kind: 'amount', at: [0, 1, 2, 3] }]);
  });

  test("an auric shield's automagic res-all mods", () => {
    const mods: RawLine[] = ['fireResist', 'coldResist', 'lightningResist', 'poisonResist'].map((stat) => ({ stat, value: 20 }));
    expect(temperLines(mods, false)).toEqual([{ key: 'm0', kind: 'amount', at: [0, 1, 2, 3] }]);
  });

  test("a recipe's four single lines never join, its one res-all line does", () => {
    expect(temperLines(resAll(30), true, SINGLES)).toHaveLength(4);
    expect(temperLines(resAll(30), true, ['a:g116:fireResist'])).toHaveLength(1);
    expect(temperLines(resAll(30), true, ['u:fireresist|', 'u:lightresist|', 'u:coldresist|', 'u:poisonresist|'])).toHaveLength(4);
  });
});
