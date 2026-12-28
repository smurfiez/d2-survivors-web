// HOR-7174: a tempered set piece worn with enough of its set shows its own green bonuses on, as D2 does, as an untouched
// one does. The box is built from the forged copy of the item (its tempers on), and the set's lines asked whether that
// copy was worn, never the item itself: a tempered or upgraded piece read as carried and its green bonuses greyed,
// though the hero had them.
import { afterAll, beforeEach, expect, test } from 'vitest';
import { describeItem, makeSetItem, type Item } from '../src/game/items.ts';
import { itemTemperLines } from '../src/game/forge.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import { SET_ITEMS } from '../src/game/setList.ts';
import { ITEM_STATS } from './fixtures.ts';

afterAll(() => useItemStats(null));
beforeEach(() => useItemStats(ITEM_STATS));

const set = (name: string) => makeSetItem(SET_ITEMS.find((s) => s.name === name)!, 10, 30);
const green = (item: Item, worn: Record<string, Item>) => describeItem(item, 'paladin', 30, undefined, worn).lines.filter((l) => l.tone === 'set' && !l.text.startsWith('Angelic'));

test("a tempered Angelic Halo worn with Angelic Wings shows its green bonus on, as the untouched ring does", () => {
  const halo = set('Angelic Halo');
  const wings = set('Angelic Wings');
  const line = itemTemperLines(halo)[0];
  const tempered: Item = { ...halo, forge: { t: { [line.key]: 1 } } };
  expect(green(halo, { ring1: halo, amulet: wings }).length).toBeGreaterThan(0);
  expect(green(tempered, { ring1: tempered, amulet: wings }).map((l) => l.text)).toEqual(green(halo, { ring1: halo, amulet: wings }).map((l) => l.text));
});

test('a tempered set piece carried, not worn, still shows its green bonuses off', () => {
  const halo = set('Angelic Halo');
  const wings = set('Angelic Wings');
  const tempered: Item = { ...halo, forge: { t: { [itemTemperLines(halo)[0].key]: 1 } } };
  expect(green(tempered, { ring1: halo, amulet: wings })).toEqual([]);
});
