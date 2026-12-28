// HOR-8275 (beta report): a temper on Chains of Honor raised its "All Resistances +65" once to 71 and once to 85. Its
// box line sums two rolls, the runeword's own +50 and its Um rune's +15, which the Forge kept as two temper lines: a
// temper picked one and raised it by 40% of its own roll (+20 or +6), so the one box line rose by two different
// amounts. A box line summed from several of an item's rolled D2 stats is one temper line now, each part raised by 40%
// of its own roll, so a temper raises the box line by 40% of what it shows. Each roll still grants its tempers
// (temperLineCount), so no item's cap moves, and tempers held on a part before fold into the line.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { itemTemperLines, itemTemperMost } from '../src/game/forge.ts';
import { anvilView } from '../src/game/forgeView.ts';
import { forgeFault } from '../src/game/online/itemCheck.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { describeItem, makeRuneword, type Item } from '../src/game/items.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { forgeTry, temperCap, temperLineCount, temperLines } from '../src/leaderboard/forge.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;

const resists = (item: Item) => describeItem(item, 'barbarian', 99).lines.filter((l) => /Resist/.test(l.text)).map((l) => l.text);

describe('a box line summed from two rolls is one temper line (synthetic lists)', () => {
  const coh = [
    ...['fireresist', 'lightresist', 'coldresist', 'poisonresist'].map((stat) => ({ stat, value: 50 })),
    { stat: 'strength', value: 20 },
    ...['fireresist', 'lightresist', 'coldresist', 'poisonresist'].map((stat) => ({ stat, value: 15 })),
  ];

  test("the runeword's res-all and its rune's are one line keyed by the first, granting two lines' tempers", () => {
    const lines = temperLines(coh, true);
    expect(lines).toEqual([
      { key: 's0', kind: 'amount', at: [0, 1, 2, 3, 5, 6, 7, 8], rolls: 2 },
      { key: 's4', kind: 'amount', at: [4] },
    ]);
    expect(temperLineCount(lines)).toBe(3);
  });

  test('a temper picks among the box lines, one each', () => {
    const lines = temperLines(coh, true);
    const draws = { take: 0, pick: 0.4, fate: 0 };
    expect(forgeTry('temper', lines, undefined, draws, '', 'runeword')).toMatchObject({ outcome: 'took', line: 's0' });
  });

  test('alike stats with another param, or a level, stay lines of their own', () => {
    const skills = [{ stat: 'item_singleskill', value: 2, param: 50 }, { stat: 'item_singleskill', value: 2, param: 51 }];
    expect(temperLines(skills, true)).toHaveLength(2);
    const procs = [{ stat: 'item_skillonhit', value: 10, level: 3 }, { stat: 'item_skillonhit', value: 10, level: 3 }];
    expect(temperLines(procs, true)).toHaveLength(2);
  });
});

describe.skipIf(!tables)("Chains of Honor's All Resistances, tempered (HOR-8275)", () => {
  beforeAll(() => useItemStats(tables));
  afterAll(() => useItemStats(null));

  const coh = () => makeRuneword(RUNEWORDS.find((d) => d.name === 'Chains of Honor')!, 'Archon Plate', false, 60, 80);
  const resLine = (item: Item) => itemTemperLines(item).filter((l) => item.stats![l.at[0]].stat === 'fireresist');

  test('reads +65 and rises by 26 a temper, 40% of 65: 91, 117, 143', () => {
    const item = coh();
    expect(resists(item)).toEqual(['All Resistances +65']);
    const lines = resLine(item);
    expect(lines).toHaveLength(1);
    const after = [1, 2, 3].map((n) => resists({ ...item, forge: { t: { [lines[0].key]: n } } }));
    expect(after).toEqual([['All Resistances +91'], ['All Resistances +117'], ['All Resistances +143']]);
  });

  test('its anvil shows the line once, with its tempers', () => {
    const item = coh();
    const key = resLine(item)[0].key;
    const view = anvilView({ ...item, forge: { t: { [key]: 2 } } }, 0, 'barbarian', 99);
    expect(view.lines.filter((l) => /Resist/.test(l.text))).toEqual([{ text: 'All Resistances +117', lit: true, held: 2, key }]);
  });

  test('its cap is as before: 11 rolled lines, 10 tempers', () => {
    const item = coh();
    expect(itemTemperLines(item)).toHaveLength(10);
    expect(temperLineCount(itemTemperLines(item))).toBe(11);
    expect(itemTemperMost(item)).toBe(temperCap(11));
  });

  test("tempers held on the rune's part before fold into the line, raise the whole of it, and the online check takes them", () => {
    const item = coh();
    const rune = item.stats!.findIndex((s, i) => i > 0 && s.stat === 'fireresist');
    expect(item.stats![rune].value).toBe(15);
    const old: Item = { ...item, forge: { t: { [`s${rune}`]: 1, s0: 1 } }, forgeLast: `s${rune}` };
    expect(resists(old)).toEqual(['All Resistances +117']);
    expect(forgeFault(old)).toBeNull();
    // Undo still names the line the folded temper sits on.
    expect(anvilView(old, 5, 'barbarian', 99).undo).toMatchObject({ open: true, line: 'All Resistances +117' });
  });

  test("Wealth's cap holds at 10 though its two Gold Find rolls are one line", () => {
    const wealth = makeRuneword(RUNEWORDS.find((d) => d.name === 'Wealth')!, 'Archon Plate', false, 60, 80);
    expect(itemTemperLines(wealth)).toHaveLength(4);
    expect(itemTemperMost(wealth)).toBe(10);
  });
});
