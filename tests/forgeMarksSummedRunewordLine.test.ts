// HOR-7104: a runeword's line its runes add to, summed in its box, still shows its tempers. Infinity's two Ber runes
// each give a Crushing Blow stat, which its box words as one line, "40% Chance of Crushing Blow"; the anvil worded a
// temper's line on one of them alone ("24% ..."), so no box line matched it and the tempered Crushing Blow showed no
// ×N, on the anvil or in the hover, though the stat rose. Since HOR-8275 the two are one temper line.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { anvilMark, anvilView, itemTempersOn } from '../src/game/forgeView.ts';
import { itemTemperLines } from '../src/game/forge.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { describeItem, makeRuneword, type Item } from '../src/game/items.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;

describe.skipIf(!tables)("a runeword's summed line keeps its tempers (HOR-7104)", () => {
  beforeAll(() => useItemStats(tables));
  afterAll(() => useItemStats(null));

  const infinity = () => makeRuneword(RUNEWORDS.find((d) => d.name === 'Infinity')!, 'Giant Thresher', false, 60, 80);

  test("Infinity's Crushing Blow, its two Ber runes' summed into one box line, shows the tempers on it, in the hover and on the anvil", () => {
    const item = infinity();
    // One temper line since HOR-8275: the box's one line, each Ber's 20 raised by 40% of itself.
    const crushing = itemTemperLines(item).filter((l) => item.stats![l.at[0]].stat === 'item_crushingblow');
    expect(crushing.length).toBe(1);
    const tempered: Item = { ...item, forge: { t: { [crushing[0].key]: 3 } } };
    const line = describeItem(tempered, 'barbarian', 99).lines.find((l) => /Crushing Blow/.test(l.text))!;
    expect(line.text).toBe('88% Chance of Crushing Blow'); // 20 + 20, each raised by 40% of its 20 three times (HOR-7514, HOR-8275)
    expect(itemTempersOn(tempered, 'barbarian', 99)(line)).toBe(3);
    expect(anvilMark(anvilView(tempered, 5, 'barbarian', 99), crushing[0].key)(line)).toEqual({ color: 'white', tempers: 3 });
  });

  test('tempers held on each of the two Crushing Blow stats, from before HOR-8275, count both on the one line (10 after a god-tier Hellforge doubled 2 and 3)', () => {
    const item = infinity();
    const [a, b] = item.stats!.flatMap((s, i) => (s.stat === 'item_crushingblow' ? [`s${i}`] : []));
    const tempered: Item = { ...item, forge: { t: { [a]: 4, [b]: 6 }, hf: 1 } };
    const line = describeItem(tempered, 'barbarian', 99).lines.find((l) => /Crushing Blow/.test(l.text))!;
    expect(itemTempersOn(tempered, 'barbarian', 99)(line)).toBe(10);
  });
});
