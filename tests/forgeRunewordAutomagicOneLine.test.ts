// HOR-9415 (Discord, 9 Dec; the owner, 14 Dec: "(a)"): a box line summed across a runeword's own D2 stats and its
// base's automagic mods is one temper line, raised by 40% of what it shows. A Phoenix on a Paladin shield showed one
// "+392% Enhanced Damage" line, but the Forge tempered it as two: the runeword's ED (s0, 352) and the automagic's (m1,
// 40), each temper picking one and raising 40% of that part alone (+141% or +16%). Now each temper raises both parts by
// 40% of their own roll, the cap counts the line once, and the game, the record, the online server and the site agree.
// Tempers held on either part keep loading and stay valid: they count on the one line, never stripped.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { anvilView } from '../src/game/forgeView.ts';
import { itemCapLines, itemTemperLines, markGodTier, reopenCleaned, temperedItem, trimItemForge } from '../src/game/forge.ts';
import { statMods, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { describeItem, makeRuneword, type Item } from '../src/game/items.ts';
import { forgeFault, onlineItemFault } from '../src/game/online/itemCheck.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { AUTOMAGIC_SUMS, forgeTry, heldByLine, joinedLines, packedCapLines, packedTemperLines, temperCap, temperLines, trimmedTempers, type RawLine } from '../src/leaderboard/forge.ts';
import { packItem, temperedPacked } from '../src/leaderboard/pack.ts';
import { cappedRow, forgeHead, forgePrint, MemoryForge } from '../server/leaderboardForge.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;

describe.skipIf(!tables)("a runeword's line summed with its automagic is one temper line (HOR-9415)", () => {
  beforeAll(() => useItemStats(tables));
  afterAll(() => useItemStats(null));

  /** Phoenix on a Sacred Targe whose automagic rolled +50 to Attack Rating and +40% Enhanced Damage (m0, m1). */
  const phoenix = (): Item => {
    const item = makeRuneword(RUNEWORDS.find((d) => d.name === 'Phoenix')!, 'Sacred Targe', false, 90, 90);
    const auto = [{ stat: 'attackRatingPoints' as const, value: 50, auto: true as const }, { stat: 'enhancedDamage' as const, value: 40, auto: true as const }];
    return { ...item, mods: [...item.mods.filter((m) => !m.auto), ...auto] };
  };
  const damage = (item: Item) => describeItem(item, 'paladin', 99).lines.find((l) => /Enhanced Damage/.test(l.text))!.text;
  const ownED = (item: Item) => item.stats!.find((s) => s.stat === 'item_maxdamage_percent')!.value;
  const edLine = (item: Item) => itemTemperLines(item).find((l) => l.at.some((i) => item.stats![i].stat === 'item_maxdamage_percent'))!;
  const autoED = (item: Item) => temperedItem(item).mods.find((m) => m.auto && m.stat === 'enhancedDamage')!.value;
  const packed = (item: Item) => packItem(JSON.parse(JSON.stringify(item)))!;

  test('the automagic statMods agree with the rules: each mod a D2 stat its box sums it with', () => {
    for (const [mod, stats] of Object.entries(AUTOMAGIC_SUMS)) {
      expect(statMods(stats.map((stat) => ({ stat, value: 10 }))).map((m) => m.stat)).toEqual([mod]);
    }
  });

  test('Enhanced Damage is one temper line, holding the automagic, and no line is keyed m1', () => {
    const item = phoenix();
    const line = edLine(item);
    expect(line.key).toMatch(/^s\d+$/);
    expect(line.mods).toEqual([1]);
    expect(itemTemperLines(item).some((l) => l.key === 'm1')).toBe(false);
    // The Attack Rating, which Phoenix has none of, stays its own line.
    expect(itemTemperLines(item).some((l) => l.key === 'm0')).toBe(true);
  });

  test('a temper raises the line by 40% of what it shows: each part by 40% of its own roll', () => {
    const item = phoenix();
    const own = ownED(item);
    expect(damage(item)).toBe(`+${own + 40}% Enhanced Damage`);
    const tempered: Item = { ...item, forge: { t: { [edLine(item).key]: 1 } } };
    expect(autoED(tempered)).toBe(56);
    expect(damage(tempered)).toBe(`+${own + Math.round(own * 0.4) + 56}% Enhanced Damage`);
    // The anvil shows the line once, lit, with the automagic in it.
    const view = anvilView(tempered, 5, 'paladin', 99);
    const shown = view.lines.filter((l) => /Enhanced Damage/.test(l.text));
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ lit: true, held: 1, key: edLine(item).key, text: damage(tempered) });
  });

  test('the cap counts the summed line once', () => {
    const item = phoenix();
    expect(itemCapLines(item)).toBe(itemCapLines(item, true) - 1);
    expect(anvilView(item, 5, 'paladin', 99).lineCount).toBe(itemCapLines(item));
  });

  test('the record, the online server and the site read it alike', () => {
    const item: Item = { ...phoenix(), forge: { t: { s0: 0 } } };
    const key = edLine(item).key;
    const tempered: Item = { ...item, forge: { t: { [key]: 2 } } };
    const p = packed(tempered);
    expect(packedTemperLines(p)).toEqual(itemTemperLines(tempered));
    expect(packedCapLines(p)).toBe(itemCapLines(tempered));
    expect(packedCapLines(p, true)).toBe(itemCapLines(tempered, true));
    const raised = temperedPacked(p);
    expect(raised.m!.find(([stat]) => stat === 'enhancedDamage')![1]).toBe(autoED(tempered));
    expect(raised.s!.find(([stat]) => stat === 'item_maxdamage_percent')![1]).toBe(temperedItem(tempered).stats!.find((s) => s.stat === 'item_maxdamage_percent')!.value);
    expect(onlineItemFault(tempered)).toBeNull();
  });

  test('tempers held on the automagic part from before (m1) load, count on the one line and raise both parts', () => {
    const item = phoenix();
    const key = edLine(item).key;
    const old: Item = { ...item, forge: { t: { m1: 3 } } };
    expect(heldByLine(itemTemperLines(old), old.forge)).toEqual({ [key]: 3 });
    expect(autoED(old)).toBe(40 + 16 * 3);
    expect(temperedItem(old).stats!.find((s) => s.stat === 'item_maxdamage_percent')!.value).toBe(ownED(item) + Math.round(ownED(item) * 0.4) * 3);
    expect(onlineItemFault(old)).toBeNull();
    expect(anvilView(old, 5, 'paladin', 99).lines.find((l) => l.key === key)?.held).toBe(3);
    // Both parts held: their sum.
    const both: Item = { ...item, forge: { t: { [key]: 2, m1: 3 } } };
    expect(heldByLine(itemTemperLines(both), both.forge)).toEqual({ [key]: 5 });
    expect(onlineItemFault(both)).toBeNull();
    expect(forgeFault(both)).toBeNull();
    // The record's tempered item alike.
    expect(temperedPacked(packed(old)).m!.find(([stat]) => stat === 'enhancedDamage')![1]).toBe(88);
  });

  // An item of few lines, whose cap the join lowers: Phoenix's Enhanced Damage alone, and the Attack Rating. Two lines
  // now (cap 4), three before (cap 6).
  const few = (forge: Item['forge']): Item => {
    const item = phoenix();
    return { ...item, stats: item.stats!.filter((s) => s.stat === 'item_maxdamage_percent' || s.stat === 'item_mindamage_percent'), forge };
  };

  test('an item tempered to the cap before keeps its tempers: valid online, never trimmed, a god tier kept', () => {
    expect([itemCapLines(few(undefined), true), itemCapLines(few(undefined))]).toEqual([3, 2]);
    expect(forgeFault(few({ t: { s0: 3, m1: 3 } }))).toBeNull();
    expect(forgeFault(few({ t: { s0: 7 } }))).not.toBeNull();
    expect(trimItemForge(few({ t: { s0: 3, m1: 3 } }))).toBe(0);
    // A god tier doubled at the old cap: 12, marked by the old save's migration and never reopened.
    expect(forgeFault(few({ t: { s0: 6, m1: 6 }, hf: 1, g: 1 }))).toBeNull();
    const unmarked = few({ t: { s0: 6, m1: 6 }, hf: 1 });
    expect(markGodTier(unmarked)).toBe(true);
    expect(reopenCleaned(few({ t: { s0: 6, m1: 6 }, hf: 1, g: 1 }))).toBe(false);
    expect(trimItemForge(few({ t: { s0: 6, m1: 6 }, hf: 1, g: 1 }))).toBe(0);
    // A brick at the old cap is no god tier.
    expect(markGodTier(few({ t: { s0: 6 }, hf: 1 }))).toBe(false);
  });

  test('a brick tempered back to the old cap holds no doubling: its Hellforge opens, in the game and on the service', () => {
    const brick = few({ t: { s0: 6 }, hf: 1 });
    const view = anvilView(brick, 50, 'paladin', 99);
    expect(view.hellforge).toMatchObject({ used: false, open: true });
    const p = packed(brick);
    expect(forgeTry('hellforge', packedTemperLines(p), p.f, { take: 0, pick: 0, fate: 0.99 }, p.b, 'runeword', undefined, packedCapLines(p), packedCapLines(p, true))).toMatchObject({ outcome: 'god' });
    // Doubled, it stays valid online and is never trimmed.
    const god = few({ t: { s0: 12 }, hf: 1, g: 1 });
    expect(forgeFault(god)).toBeNull();
    expect(trimItemForge(god)).toBe(0);
    // A god tier still reads as one.
    expect(anvilView(few({ t: { s0: 12 }, hf: 1 }), 50, 'paladin', 99).hellforge.used).toBe(true);
  });

  test("the service's trim keeps them too, and still trims past twice the old cap", () => {
    const p = packed(few(undefined));
    expect([packedCapLines(p, true), packedCapLines(p)]).toEqual([3, 2]);
    expect(trimmedTempers({ t: { s0: 3, m1: 3 } }, packedCapLines(p), packedCapLines(p, true))).toBeNull();
    const god = { t: { s0: 6, m1: 6 }, hf: 1 as const, g: 1 as const };
    const rows = new MemoryForge();
    const state = { ...god, h: forgeHead('p', p.i, 30, god) };
    rows.set('p', p.i, { print: forgePrint(p), forge: state, tries: 30, seen: 0, spent: 30 });
    expect(cappedRow(rows, 'p', p, 1)?.forge).toEqual(state);
    expect(trimmedTempers({ t: { s0: 8 } }, packedCapLines(p), packedCapLines(p, true))?.forge.t).toEqual({ s0: 6 });
  });
});

describe('the rules join a runeword stat and an automagic mod its box sums', () => {
  const ed = (v: number): RawLine[] => [{ stat: 'item_maxdamage_percent', value: v }, { stat: 'item_mindamage_percent', value: v }];

  test('Enhanced Damage joins; the Attack Rating stays its own', () => {
    const mods: RawLine[] = [{ stat: 'attackRatingPoints', value: 50 }, { stat: 'enhancedDamage', value: 40 }];
    expect(joinedLines(ed(352), mods)).toEqual([{ key: 's0', kind: 'amount', at: [0, 1], mods: [1] }, { key: 'm0', kind: 'amount', at: [0] }]);
    // Before HOR-9415, apart.
    expect([...temperLines(ed(352), true), ...temperLines(mods, false)]).toHaveLength(3);
  });

  test("an auric shield's res-all joins a runeword's res-all, never three of its four", () => {
    const res = (stats: string[], v: number): RawLine[] => stats.map((stat) => ({ stat, value: v }));
    const mods = res(['fireResist', 'coldResist', 'lightningResist', 'poisonResist'], 20);
    expect(joinedLines(res(['fireresist', 'coldresist', 'lightresist', 'poisonresist'], 30), mods)).toEqual([{ key: 's0', kind: 'amount', at: [0, 1, 2, 3], mods: [0, 1, 2, 3] }]);
    expect(joinedLines(res(['coldresist', 'lightresist', 'poisonresist'], 30), mods)).toHaveLength(4);
  });

  test('an item with no D2 stats reads its mods alone', () => {
    expect(joinedLines(undefined, [{ stat: 'enhancedDamage', value: 40 }])).toEqual([{ key: 'm0', kind: 'amount', at: [0] }]);
  });

  test('a cap of the larger count: a state held under the old one is not trimmed', () => {
    expect(temperCap(3)).toBe(6);
    expect(trimmedTempers({ t: { s0: 6 } }, 2, 3)).toBeNull();
    expect(trimmedTempers({ t: { s0: 7 } }, 2, 3)?.forge.t).toEqual({ s0: 6 });
  });
});

describe("the website reads a tempered Phoenix's summed line as the game does", () => {
  const words = {
    mods: { enhancedDamage: { t: '+{v}% Enhanced Damage' }, attackRatingPoints: { t: '+{v} to Attack Rating' } },
    stats: { item_maxdamage_percent: [{ key: 'enhancedDamage', f: 1 }], item_mindamage_percent: [] },
  };
  const phoenix = (f: Record<string, unknown>) =>
    ({ i: 'x', b: 'Sacred Targe', t: 'ashd', r: 'w', n: 'Phoenix', l: 90, s: [['item_maxdamage_percent', 352], ['item_mindamage_percent', 352]], m: [['attackRatingPoints', 50, 2], ['enhancedDamage', 40, 2]], f }) as never;

  test('one line, raised by 40% of what it shows, holding the tempers on either part', async () => {
    const { itemLines, hellforgeDoubled } = await import('../src/site/leaderboard.ts');
    const line = (f: Record<string, unknown>) => itemLines(words, phoenix(f)).lines.find((l) => /Enhanced Damage/.test(l.text));
    expect(line({ t: { s0: 1 } })).toEqual({ text: '+549% Enhanced Damage', tempers: 1 }); // 352 + 141 and 40 + 16
    expect(line({ t: { m1: 1 } })).toEqual({ text: '+549% Enhanced Damage', tempers: 1 });
    expect(line({ t: { s0: 1, m1: 2 } })?.tempers).toBe(3);
    // Two lines now (cap 4), three before (cap 6): 6 held after a failed Hellforge is no doubling.
    expect(hellforgeDoubled(phoenix({ t: { s0: 6 }, hf: 1 }))).toBe(false);
    expect(hellforgeDoubled(phoenix({ t: { s0: 12 }, hf: 1 }))).toBe(true);
  });
});
