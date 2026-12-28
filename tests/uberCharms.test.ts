// HOR-6135: the ubers' rewards as items, before anything in play drops them (HOR-2136's step 1): the Hellfire Torch
// and Annihilus, D2's rows rolled as uniques are, one of each counting in the Charms window beside Gheed's Fortune, and
// the Standard of Heroes, a trophy that sells. With the hosted itemstats.json, as the game has it in play.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { CARRY_ONE, gearTotals, makeUberCharm, readItem, rollMatches, sellPrice, uniqueList, uniquePickOdds, workingCharms } from '../src/game/items.ts';
import { itemProblem } from '../src/game/saveCheck.ts';
import { isBound, standardItem } from '../src/game/questItems.ts';
import { CARRY_ONE as SERVICE_CARRY_ONE } from '../src/leaderboard/rolls.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = (() => {
  try {
    return JSON.parse(readFileSync(TABLES, 'utf8')) as ItemStatData;
  } catch {
    return null;
  }
})();
const withTables = !!tables?.uniques['Hellfire Torch'];

describe('the ubers’ charms', () => {
  test('at lvl 110, past any drop’s item level, so no unique roll is one', () => {
    for (const name of ['Hellfire Torch', 'Annihilus']) expect(uniqueList().find((u) => u.name === name)?.lvl, name).toBe(110);
    const odds = uniquePickOdds(99, 99).map((o) => o.name);
    expect(odds).not.toContain('Hellfire Torch');
    expect(odds).not.toContain('Annihilus');
  });

  test('one of each counts, all three together, and the service holds the same three', () => {
    expect([...CARRY_ONE].sort()).toEqual([...SERVICE_CARRY_ONE].sort());
    const torch = makeUberCharm('Hellfire Torch', 99);
    const annihilus = makeUberCharm('Annihilus', 99);
    const kept = workingCharms([torch, makeUberCharm('Hellfire Torch', 99), annihilus, makeUberCharm('Annihilus', 99)]);
    expect(kept).toEqual([torch, annihilus]);
  });

  test.skipIf(!withTables)("D2's rows: the Torch's +3 to one class's skills, rolled over the seven", () => {
    useItemStats(tables);
    try {
      const classes = new Set<number>();
      for (let i = 0; i < 200; i++) {
        const torch = makeUberCharm('Hellfire Torch', 99);
        const skills = torch.stats!.filter((s) => s.stat === 'item_addclassskills');
        expect(skills).toHaveLength(1);
        expect(skills[0].value).toBe(3);
        classes.add(skills[0].param!);
        // A save code carries it back, its class and its seed with it.
        expect(readItem(JSON.parse(JSON.stringify(torch)))).toEqual(torch);
      }
      expect([...classes].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
      const annihilus = makeUberCharm('Annihilus', 99);
      expect(annihilus.stats!.find((s) => s.stat === 'item_allskills')?.value).toBe(1);
      const exp = annihilus.stats!.find((s) => s.stat === 'item_addexperience')!.value;
      expect(exp).toBeGreaterThanOrEqual(5);
      expect(exp).toBeLessThanOrEqual(10);
      // Worn in the Charms window: Annihilus's +1 to all skills counts once, a second one nothing.
      expect(gearTotals({}, [annihilus, makeUberCharm('Annihilus', 99)]).allSkills).toBe(1);
      // Its seed rolls it again as it is (saveCheck.ts): a save holding one isn't found edited.
      const seeds = globalThis as { d2sItemSeeds?: boolean };
      const was = seeds.d2sItemSeeds;
      seeds.d2sItemSeeds = true;
      try {
        for (const name of ['Hellfire Torch', 'Annihilus'] as const) {
          const seeded = makeUberCharm(name, 99);
          expect(seeded.roll, name).toBeDefined();
          expect(rollMatches(seeded), name).toBe(true);
          expect(itemProblem(seeded), name).toBeNull();
        }
      } finally {
        seeds.d2sItemSeeds = was;
      }
    } finally {
      useItemStats(null);
    }
  });
});

describe('the Standard of Heroes', () => {
  test("any hero's, as the Codex is: it sells for a unique's price and a save code carries it back", () => {
    const standard = standardItem();
    expect(isBound(standard)).toBe(false);
    expect(sellPrice(standard)).toBeGreaterThan(0);
    expect(readItem(JSON.parse(JSON.stringify(standard)))).toEqual(standard);
  });
});
