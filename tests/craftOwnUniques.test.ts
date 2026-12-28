// HOR-9141. 20261205.1 put Krampus's Horns (ownUniques.ts), our own unique helm, into the unique tables, and a helm's
// All Skills craft line went from 1-2 to 1-3, every tier with it, with a 20% Increase Maximum Life line beside it: a
// helm crafted before read "Not legit: not what its recipe makes" (a player's Corona, 5 Dec). The owner's rule, 5 Dec:
// crafted helms keep +3; the Horns goes to +4, "only that helm"; no crafted item from before or after is flagged.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { craftedItem, craftFault, craftLines, craftMatches, dealtBefore, HORNS_LINES_FROM, openLines, resetCraftLines, type CraftStep } from '../src/game/craft.ts';
import { craftOf } from '../src/game/craftSave.ts';
import { makeKrampusHorns } from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { CRAFT_ROWS, OWN_UNIQUES } from '../src/game/ownUniques.ts';
import { packItem } from '../src/leaderboard/pack.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;

const ALL_SKILLS = 'u:item_allskills|';
const MAX_LIFE = 'u:item_maxhp_percent|';
const ID = 'craftaaaaaaaaaaa';
const HELM = 'Grand Crown';
const skillsOf = (props: { stats: { stat: string }[]; max: number }[]) => props.find((p) => p.stats[0].stat === 'item_allskills')?.max;

describe.skipIf(!tables)('crafted helms keep +3, the Horns alone has +4 (HOR-9141)', () => {
  beforeAll(() => {
    useItemStats(tables);
    resetCraftLines();
  });
  afterAll(() => {
    useItemStats(null);
    resetCraftLines();
  });

  test("Krampus's Horns has +4 to All Skills, and the crafts read it frozen at 20261205.1's +3", () => {
    expect(skillsOf(OWN_UNIQUES["Krampus's Horns"].props)).toBe(4);
    expect(skillsOf(CRAFT_ROWS["Krampus's Horns"].props)).toBe(3);
    expect(makeKrampusHorns().stats).toContainEqual({ stat: 'item_allskills', value: 4 });
  });

  test("a helm's All Skills line is 1-3 and its Maximum Life 20, as 20261205.1 deals them: never the Horns' +4", () => {
    const lines = craftLines(HELM, 'necromancer');
    expect(lines.find((l) => l.key === ALL_SKILLS)?.stats).toEqual([{ stat: 'item_allskills', min: 1, max: 3 }]);
    expect(lines.find((l) => l.key === MAX_LIFE)?.stats).toEqual([{ stat: 'item_maxhp_percent', min: 20, max: 20 }]);
    // No helm line anywhere reaches past +3 to All Skills, whatever the class.
    for (const cls of ['amazon', 'sorceress', 'necromancer', 'paladin', 'barbarian', 'druid', 'assassin'] as const) {
      for (const base of ['War Hat', 'Sallet', 'Casque', 'Basinet', 'Winged Helm', HELM, 'Death Mask']) {
        expect(craftLines(base, cls).find((l) => l.key === ALL_SKILLS)?.stats[0].max).toBe(3);
      }
    }
    // Before 20261205.1: D2's uniques alone, Harlequin Crest's +2, and no Maximum Life line.
    const before = craftLines(HELM, 'necromancer', true);
    expect(before.find((l) => l.key === ALL_SKILLS)?.stats).toEqual([{ stat: 'item_allskills', min: 1, max: 2 }]);
    expect(before.find((l) => l.key === MAX_LIFE)).toBeUndefined();
  });

  test("a helm crafted today is what its recipe makes: +1, +2, +3 to All Skills, and the Maximum Life line", () => {
    for (const [recipe, stats] of [
      [[[ALL_SKILLS, 1]], [{ stat: 'item_allskills', value: 1 }]],
      [[[ALL_SKILLS, 2]], [{ stat: 'item_allskills', value: 2 }]],
      [[[ALL_SKILLS, 3]], [{ stat: 'item_allskills', value: 3 }]],
      [[[MAX_LIFE, 3]], [{ stat: 'item_maxhp_percent', value: 20 }]],
      [[[ALL_SKILLS, 3], [MAX_LIFE, 3]], [{ stat: 'item_allskills', value: 3 }, { stat: 'item_maxhp_percent', value: 20 }]],
    ] as const) {
      const made = craftedItem(HELM, 'necromancer', { lines: recipe.map(([k, t]) => [k, t]), seed: 4242 }, ID, 99)!;
      expect(made.stats).toEqual(stats);
      expect(craftMatches(made, 'necromancer')).toBe(true);
      expect(craftFault(packItem(made)!)).toBeNull();
    }
  });

  test('a helm crafted before 20261205.1 is what its recipe made then: +1 at yellow, +2 at unique (a player\'s)', () => {
    for (const [tier, value] of [[2, 1], [3, 2]] as const) {
      const made = craftedItem(HELM, 'necromancer', { lines: [[ALL_SKILLS, tier]], seed: 4242 }, ID, 99, true)!;
      expect(made.stats).toEqual([{ stat: 'item_allskills', value }]);
      expect(craftMatches(made, 'necromancer')).toBe(true);
      expect(craftFault(packItem(made)!)).toBeNull();
    }
  });

  test('an edited helm is still refused: +4 to All Skills, on today\'s recipe or an older one', () => {
    const made = craftedItem(HELM, 'necromancer', { lines: [[ALL_SKILLS, 3]], seed: 4242 }, ID, 99)!;
    const forged = { ...made, stats: [{ stat: 'item_allskills', value: 4 }] };
    expect(craftMatches(forged, 'necromancer')).toBe(false);
    expect(craftFault(packItem(forged)!)).toMatch(/recipe/);
  });
});

// A craft is replayed from its record at every step and again at Charsi (craftSave.ts craftOf): one opened online
// before 20261205.1, its item still waiting, keeps the lines it was opened with.
describe.skipIf(!tables)('a craft is dealt the lines it was opened with (HOR-9141)', () => {
  beforeAll(() => {
    useItemStats(tables);
    resetCraftLines();
  });
  afterAll(() => {
    useItemStats(null);
    resetCraftLines();
  });

  const helm = (at?: number) => {
    const state = craftOf('necromancer', { seed: 4242, magicFind: 0, steps: [], ...(at !== undefined && { at }) })!;
    // Its first pick a helm, as a base card gives it.
    state.picks.push({ line: HELM, tier: 0 } as (typeof state.picks)[number]);
    return state;
  };

  test("before is by the record's stamp, till 20261205.1's hold (5 Dec, 11:58 CET); a record with none is dealt as now", () => {
    expect([HORNS_LINES_FROM - 1, HORNS_LINES_FROM, Date.UTC(2027, 0, 1), undefined].map(dealtBefore)).toEqual([true, false, false, false]);
    expect(new Date(HORNS_LINES_FROM).toISOString()).toBe('2026-12-05T10:58:00.000Z');
  });

  test("a craft opened before has D2's helm lines; one opened since, or offline, has today's", () => {
    const span = (at?: number) => openLines(helm(at)).find((l) => l.key === ALL_SKILLS)?.stats[0];
    expect(span(HORNS_LINES_FROM - 60_000)).toMatchObject({ min: 1, max: 2 });
    expect(openLines(helm(HORNS_LINES_FROM - 60_000)).some((l) => l.key === MAX_LIFE)).toBe(false);
    for (const at of [HORNS_LINES_FROM + 60_000, Date.UTC(2027, 0, 1), undefined]) {
      expect(span(at)).toMatchObject({ min: 1, max: 3 });
      expect(openLines(helm(at)).some((l) => l.key === MAX_LIFE)).toBe(true);
    }
  });

  test('the same steps deal the same cards as a replay of them, before and since', () => {
    for (const at of [HORNS_LINES_FROM - 60_000, HORNS_LINES_FROM + 60_000]) {
      const record = { seed: 977, magicFind: 0, steps: [] as CraftStep[], at };
      for (let i = 0; i < 4; i++) {
        const state = craftOf('necromancer', record)!;
        expect(!!state.before).toBe(at < HORNS_LINES_FROM);
        if (!state.offer) break;
        record.steps.push({ kind: 'pick', card: 0 });
      }
      expect(craftOf('necromancer', record)).toEqual(craftOf('necromancer', { ...record }));
    }
  });
});
