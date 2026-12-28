// HOR-7217: a skill tab property whose par is empty in D2 1.14d's tables is the Amazon's Bow and Crossbow tab, par 0,
// as D2 reads an empty column. setitems.txt's M'avina's Caster has aprop3a skilltab, apar3a empty, amin3a = amax3a = 2
// (+2 to Bow and Crossbow Skills with 4 of M'avina's Battle Hymn worn); uniqueitems.txt's Kuko Shakaku, Lycander's Aim
// and Blood Raven's Charge, and runes.txt's Melody, carry the same empty par. The extraction (tools/item-stats.ts)
// leaves an empty par out, so the stat came with no param, and gave nothing, said nothing and named no class.
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { treeStat } from '../src/game/classes/trees.ts';
import { describeStats, rollSetItemStats, statClasses, statMods, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { ITEM_STATS } from './fixtures.ts';

const SKILLTAB = { stats: [{ stat: 'item_addskill_tab', func: 10 }], min: 2, max: 2 };
const TABLES: ItemStatData = {
  ...ITEM_STATS,
  setItems: {
    ...ITEM_STATS.setItems,
    // Its four green places (aprop1a-4a), the third the skill tab with no par; the others left empty here.
    "M'avina's Caster": { level: 21, props: [], bonus: [[], [], [SKILLTAB]], bonusBy: 'count' },
  },
};

beforeEach(() => useItemStats(TABLES));
afterEach(() => useItemStats(null));

describe("a skill tab with an empty par is the Amazon's Bow and Crossbow tab", () => {
  const bonus = () => rollSetItemStats("M'avina's Caster", 21)!.bonus![2];

  test("M'avina's Caster's third green place gives +2 to the Amazon's Bow and Crossbow skills", () => {
    expect(statMods(bonus())).toEqual([{ stat: treeStat('amazon', 1), value: 2 }]);
  });

  test('its line says so, for the Amazon only', () => {
    expect(describeStats(bonus(), 1).map((l) => l.text)).toEqual(['+2 to Bow and Crossbow Skills (Amazon Only)']);
  });

  test("it's the Amazon's", () => {
    expect(statClasses(bonus())).toEqual(['amazon']);
  });

  test('a saved stat with no param counts too (the items rolled before the fix)', () => {
    const saved = [{ stat: 'item_addskill_tab', value: 3 }];
    expect(statMods(saved)).toEqual([{ stat: treeStat('amazon', 1), value: 3 }]);
    expect(statClasses(saved)).toEqual(['amazon']);
  });
});
