// HOR-7117: a rare's two Enhanced Damage mods (a quiver's or a bow's prefix and suffix rows) are one line in its box,
// summed, as D2's. The anvil worded each mod alone, so a tempered quiver read "+41%" and "+128%" on the anvil, its box
// "+169% Enhanced Damage" with no ×N: no box line matched an anvil line, and the player saw no tempers on it.
import { describe, expect, test } from 'vitest';
import { anvilMark, anvilView, itemTempersOn } from '../src/game/forgeView.ts';
import { itemTemperLines } from '../src/game/forge.ts';
import { describeItem, BOLTS, type Item } from '../src/game/items.ts';

const quiver: Item = {
  id: 'q', base: BOLTS, type: 'quiver', rarity: 'rare', name: 'Fiend Needle', level: 68,
  mods: [{ stat: 'enhancedDamage', value: 30 }, { stat: 'attackRatingPoints', value: 30 }, { stat: 'enhancedDamage', value: 90 }],
};

describe("a rare's summed Enhanced Damage line shows its tempers (HOR-7117)", () => {
  const lines = itemTemperLines(quiver);
  const ed = lines.filter((l) => quiver.mods[l.at[0]].stat === 'enhancedDamage');
  const tempered: Item = { ...quiver, forge: { t: { [ed[0].key]: 1, [ed[1].key]: 2 } } };

  test('its box line, the two mods summed, holds both mods\' tempers', () => {
    const box = describeItem(tempered, 'amazon', 99).lines;
    const line = box.find((l) => /Enhanced Damage$/.test(l.text))!;
    // 30 + 12 and 90 + 2 × 36: the box sums them (40% a temper, HOR-7514).
    expect(line.text).toBe('+204% Enhanced Damage');
    expect(itemTempersOn(tempered, 'amazon', 99)(line)).toBe(3);
  });

  test('the anvil words each Enhanced Damage mod as the box does, and marks the box line tempered, white when raised', () => {
    const view = anvilView(tempered, 5, 'amazon', 99);
    expect(view.lines.filter((l) => l.key === ed[0].key || l.key === ed[1].key).map((l) => l.text)).toEqual(['+204% Enhanced Damage', '+204% Enhanced Damage']);
    const line = describeItem(tempered, 'amazon', 99).lines.find((l) => /Enhanced Damage$/.test(l.text))!;
    expect(anvilMark(view, ed[1].key)(line)).toEqual({ color: 'white', tempers: 3 });
    expect(anvilMark(view)(line)).toEqual({ color: 'orange', tempers: 3 });
  });

  test('its Attack Rating line keeps its own mark, untempered', () => {
    const view = anvilView(tempered, 5, 'amazon', 99);
    const ar = describeItem(tempered, 'amazon', 99).lines.find((l) => /Attack Rating$/.test(l.text))!;
    expect(anvilMark(view)(ar)).toEqual({ color: 'blue', tempers: 0 });
  });
});
