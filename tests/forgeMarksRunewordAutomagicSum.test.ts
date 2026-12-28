// HOR-9161: a runeword's line its base's automagic adds to, summed in its box, is lit and shows its tempers. Phoenix's
// +396% Enhanced Damage and a Paladin shield's automagic +40% read "+436% Enhanced Damage" in its box; the anvil worded
// them apart ("+396%", "+40%"), so no box line matched either and the box line showed grey, as no temper's (Discord,
// a Paladin's Phoenix on a Sacred Targe).
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { anvilMark, anvilView, itemTempersOn } from '../src/game/forgeView.ts';
import { itemTemperLines } from '../src/game/forge.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { describeItem, makeRuneword, type Item } from '../src/game/items.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;

describe.skipIf(!tables)("a runeword's line summed with its automagic is lit and keeps its tempers (HOR-9161)", () => {
  beforeAll(() => useItemStats(tables));
  afterAll(() => useItemStats(null));

  /** Phoenix on a Sacred Targe whose automagic rolled +40% Enhanced Damage (and +50 to Attack Rating). */
  const phoenix = (): Item => {
    const item = makeRuneword(RUNEWORDS.find((d) => d.name === 'Phoenix')!, 'Sacred Targe', false, 90, 90);
    const auto = [{ stat: 'attackRatingPoints' as const, value: 50, auto: true as const }, { stat: 'enhancedDamage' as const, value: 40, auto: true as const }];
    return { ...item, mods: [...item.mods.filter((m) => !m.auto), ...auto] };
  };
  const damage = (item: Item) => describeItem(item, 'paladin', 99).lines.find((l) => /Enhanced Damage/.test(l.text))!;
  const ownED = (item: Item) => item.stats!.find((s) => s.stat === 'item_maxdamage_percent')!.value;

  test('untempered, its summed Enhanced Damage line is lit blue, as a line a temper raises', () => {
    const item = phoenix();
    const line = damage(item);
    expect(line.text).toBe(`+${ownED(item) + 40}% Enhanced Damage`);
    expect(anvilMark(anvilView(item, 5, 'paladin', 99))(line)).toEqual({ color: 'blue', tempers: 0 });
  });

  test("tempers on Phoenix's own Enhanced Damage show on the summed line, in the hover and on the anvil", () => {
    const item = phoenix();
    const own = itemTemperLines(item).find((l) => l.at.some((i) => item.stats![i].stat === 'item_maxdamage_percent'))!;
    const tempered: Item = { ...item, forge: { t: { [own.key]: 2 } } };
    const line = damage(tempered);
    expect(itemTempersOn(tempered, 'paladin', 99)(line)).toBe(2);
    expect(anvilMark(anvilView(tempered, 5, 'paladin', 99), own.key)(line)).toEqual({ color: 'white', tempers: 2 });
  });

  test("tempers held on the shield's automagic Enhanced Damage show on the summed line", () => {
    const item = phoenix();
    // A runeword's mod lines are keyed by their place among its automagic and StaffMods. Since HOR-9415 the automagic
    // is the summed line's own (no line keyed m1); tempers held on it from before count there.
    const at = item.mods.filter((m) => m.auto || m.staff).findIndex((m) => m.stat === 'enhancedDamage');
    expect(itemTemperLines(item).some((l) => l.mods?.includes(at))).toBe(true);
    const tempered: Item = { ...item, forge: { t: { [`m${at}`]: 3 } } };
    const line = damage(tempered);
    expect(itemTempersOn(tempered, 'paladin', 99)(line)).toBe(3);
    expect(anvilMark(anvilView(tempered, 5, 'paladin', 99))(line)).toEqual({ color: 'orange', tempers: 3 });
  });
});
