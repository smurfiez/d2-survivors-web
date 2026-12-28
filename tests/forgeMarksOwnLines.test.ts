// HOR-6794: the Forge's marks go on the item's own lines alone. The anvil and the item box matched a temper to a line
// by its words, D2's "All Resistances" as any of its four parts (forgeView.ts MERGED_LINES), so a temper on Sazabi's
// Mental Sheath's Fire Resist drew its set's "All Resistances +30" as the line raised, and a socketed jewel's line in
// the same words took the item's tempers too: a temper read as landing on a set bonus or a gem.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { anvilMark, anvilView, itemTempersOn } from '../src/game/forgeView.ts';
import { itemTemperLines } from '../src/game/forge.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { describeItem, JEWEL, makeSetItem, type Item } from '../src/game/items.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;

describe.skipIf(!tables)("the Forge marks the item's own lines alone (HOR-6794)", () => {
  beforeAll(() => useItemStats(tables));
  afterAll(() => useItemStats(null));

  test("a temper on Sazabi's Mental Sheath's Fire Resist leaves its set's All Resistances +30 grey on the anvil", () => {
    const helm = makeSetItem({ name: "Sazabi's Mental Sheath", base: 'Basinet' }, 99, 99);
    const fire = itemTemperLines(helm).find((l) => helm.stats![l.at[0]].stat === 'fireresist')!;
    const tempered: Item = { ...helm, forge: { t: { [fire.key]: 1 } } };
    const mark = anvilMark(anvilView(tempered, 5, 'necromancer', 99), fire.key);
    const lines = describeItem(tempered, 'necromancer', 99).lines;
    const own = lines.find((l) => /^Fire Resist/.test(l.text))!;
    const bonus = lines.find((l) => l.text === 'All Resistances +30')!;
    expect(mark(own)).toEqual({ color: 'white', tempers: 1 });
    expect(mark(bonus)).toEqual({ color: 'grey', tempers: 0 });
  });

  const resist = (value: number) => (['fireResist', 'coldResist', 'lightningResist', 'poisonResist'] as const).map((stat) => ({ stat, value }));
  const jewel: Item = { id: 'j', base: JEWEL, type: 'jewel', rarity: 'magic', name: 'Jewel of Resistance', level: 40, mods: resist(15) };

  test("a jewel socketed in Sazabi's helm takes none of its tempers: its All Resistances +15 unmarked in the box and grey on the anvil, never a temper's blue", () => {
    const set = makeSetItem({ name: "Sazabi's Mental Sheath", base: 'Basinet' }, 99, 99);
    const helm: Item = { ...set, sockets: 1, socketed: [jewel] };
    const fire = itemTemperLines(helm).find((l) => helm.stats![l.at[0]].stat === 'fireresist')!;
    const tempered: Item = { ...helm, forge: { t: { [fire.key]: 2 } } };
    const lines = describeItem(tempered, 'necromancer', 99).lines;
    const own = lines.find((l) => /^Fire Resist/.test(l.text))!;
    const socketed = lines.find((l) => l.text === 'All Resistances +15')!;
    const box = itemTempersOn(tempered, 'necromancer', 99);
    expect([box(own), box(socketed)]).toEqual([2, 0]);
    const mark = anvilMark(anvilView(tempered, 5, 'necromancer', 99), fire.key);
    expect(mark(own)).toEqual({ color: 'white', tempers: 2 });
    expect(mark(socketed)).toEqual({ color: 'grey', tempers: 0 });
  });

  test("a rare's tempered line its jewel adds to, as its box sums them, still shows its tempers (Fire Resist +36% and a jewel's +15%)", () => {
    const helm: Item = { id: 'h', base: 'Helm', type: 'head', rarity: 'rare', name: 'Grim Visage', level: 60, mods: [{ stat: 'fireResist', value: 20 }, { stat: 'life', value: 30 }], sockets: 1, socketed: [jewel] };
    const fire = itemTemperLines(helm).find((l) => helm.mods[l.at[0]].stat === 'fireResist')!;
    const tempered: Item = { ...helm, forge: { t: { [fire.key]: 2 } } };
    const lines = describeItem(tempered, 'necromancer', 99).lines;
    const own = lines.find((l) => l.text === 'Fire Resist +51%')!;
    const cold = lines.find((l) => l.text === 'Cold Resist +15%')!;
    const box = itemTempersOn(tempered, 'necromancer', 99);
    expect([box(own), box(cold)]).toEqual([2, 0]);
    const mark = anvilMark(anvilView(tempered, 5, 'necromancer', 99), fire.key);
    expect(mark(own)).toEqual({ color: 'white', tempers: 2 });
    expect(mark(cold)).toEqual({ color: 'grey', tempers: 0 });
  });
});
