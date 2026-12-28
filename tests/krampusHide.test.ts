// HOR-9188 (the owner, 6 Dec). Krampus's Hide, the Frost Grump's Krampus body armour: a Demonhide Armor with +2 to All
// Skills, Damage Reduced by 15%, +40 to All Resistances and a Lower Resist curse on striking, for twelve more presents
// past the Lash's (quests.ts hideOwed); and what the server holds the last twelve to.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { castWorld, dummy } from './castWorld.ts';
import { KRAMPUS_HIDE, KRAMPUS_HORNS, KRAMPUS_LASH, KRAMPUS_MASK, makeKrampusHide, rollMatches, uniqueList, uniquePickOdds, type Item } from '../src/game/items.ts';
import { statMods, uniqueLevelReq, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { bringMerc } from '../src/game/merc.ts';
import { mercCanWear } from '../src/game/mercGear.ts';
import { MERC_TYPES } from '../src/game/hire.ts';
import { freshSave, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { numberFault, progressOf, ruleFault, runFault } from '../src/game/online/runPatch.ts';
import { hideGiven, hideOwed, hidePresents, lashOwed, PRESENTS_WANTED, presentsTotal, readChristmas, takePresent } from '../src/game/quests.ts';
import { presentsEntry } from '../src/game/questLog.ts';
import { itemProblem } from '../src/game/saveCheck.ts';
import { onlineItemFault } from '../src/game/online/itemCheck.ts';
import { packItem } from '../src/leaderboard/pack.ts';
import { rollProblem, type ItemTables } from '../src/leaderboard/rolls.ts';

const emptySave = (changes: Partial<Save> = {}): Save => ({ ...freshSave(false, 0), ...changes });
const tables = (() => {
  try {
    return JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData;
  } catch {
    return null;
  }
})();
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const statOf = (item: Item, id: string) => item.stats!.find((s) => s.stat === id);
const LOWER_RESIST = 91;
const CHRISTMAS_EVE = Date.UTC(2026, 11, 24, 12);
/** The Lash's round done: the record the Hide's twelve go on. */
const LASHED = { presents: 12, given: true, mask: 12, maskGiven: true, lash: 12, lashGiven: true } as const;

describe("the last twelve presents, for Krampus's Hide", () => {
  test("Krampus gives the Horns', the Mask's and the Lash's twelve, then the Hide's, then none", () => {
    const save = emptySave();
    for (let i = 0; i < 3 * PRESENTS_WANTED; i++) takePresent(save);
    for (let i = 1; i <= PRESENTS_WANTED; i++) expect(takePresent(save)).toEqual({ round: 'hide', found: i });
    expect(takePresent(save)).toBeNull();
    expect(save.christmas).toEqual({ presents: 12, mask: 12, lash: 12, hide: 12 });
    expect([hidePresents(save), presentsTotal(save)]).toEqual([12, 48]);
  });

  test("the tree owes the Hide for twelve more past the Lash's, once a save; the Lash first", () => {
    expect(hideOwed(emptySave({ christmas: { ...LASHED, hide: 11 } }))).toBe(false);
    expect(hideOwed(emptySave({ christmas: { ...LASHED, hide: 12 } }))).toBe(true);
    const both = emptySave({ christmas: { presents: 12, given: true, mask: 12, maskGiven: true, lash: 12, hide: 12 } });
    expect([lashOwed(both), hideOwed(both)]).toEqual([true, true]);
    const given = emptySave({ christmas: { ...LASHED, hide: 12, hideGiven: true } });
    expect([hideOwed(given), hideGiven(given)]).toEqual([false, true]);
  });

  test("a save's record: hide only past the Lash's twelve, hideGiven only true and with all twelve of them", () => {
    const lashed = { presents: 12, mask: 12, lash: 12 };
    expect(readChristmas({ ...LASHED, hide: 5 })).toEqual({ ...LASHED, hide: 5 });
    expect(readChristmas({ presents: 12, mask: 12, lash: 11, hide: 5 })).toEqual({ presents: 12, mask: 12, lash: 11 });
    expect(readChristmas({ ...lashed, hide: 13 })).toEqual(lashed);
    expect(readChristmas({ ...lashed, hide: 0 })).toEqual(lashed);
    expect(readChristmas({ ...lashed, hide: 12, hideGiven: true })).toEqual({ ...lashed, hide: 12, hideGiven: true });
    expect(readChristmas({ ...lashed, hide: 11, hideGiven: true })).toEqual({ ...lashed, hide: 11 });
    expect(readChristmas({ ...lashed, hide: 12, hideGiven: 1 })).toEqual({ ...lashed, hide: 12 });
  });

  test('the Quest Log: the Lash given, under way again for the last twelve; done with the Hide', () => {
    expect(presentsEntry(emptySave({ christmas: { ...LASHED } }))).toMatchObject({
      state: 'underway',
      condition: "Krampus still holds the Rogues' presents. Fell him in your runs for twelve more, for Krampus's Hide.",
      status: 'More presents taken back: 0 of 12',
      reward: { text: "Reward: Krampus's Lash" },
    });
    expect(presentsEntry(emptySave({ christmas: { ...LASHED, hide: 12 } }))!.condition).toBe("Bring the twelve more presents to the Christmas tree for Krampus's Hide.");
    expect(presentsEntry(emptySave({ christmas: { ...LASHED, hide: 12, hideGiven: true } }))).toMatchObject({ state: 'done', reward: { text: "Reward: Krampus's Hide" } });
  });

  test('the server: never fewer, one present a run of any round, the Hide given by the tree alone, the reach counts all four', () => {
    const save = (christmas: Save['christmas']) => emptySave({ christmas });
    const some = save({ ...LASHED, hide: 4 });
    expect(progressOf(some, 'sorceress').presents).toBe(40);
    const run = { kind: 'run' as const, acts: 5, started: CHRISTMAS_EVE };
    expect(runFault(some, save({ ...LASHED, hide: 5 }), run)).toBeNull();
    expect(runFault(some, save({ ...LASHED, hide: 6 }), run)).toBe('christmas.presents');
    // The Lash's twelfth and the Hide's first in one run: two presents.
    const masked = { presents: 12, given: true, mask: 12, maskGiven: true } as const;
    expect(runFault(save({ ...masked, lash: 11 }), save({ ...masked, lash: 12, hide: 1 }), run)).toBe('christmas.presents');
    expect(runFault(some, save({ ...LASHED, hide: 5 }), { ...run, started: Date.UTC(2027, 0, 2) })).toBe('christmas.presents');
    expect(ruleFault(some, save({ ...LASHED, hide: 3 }), 'sorceress')).toBe('christmas.hide');
    expect(ruleFault(some, save({ ...LASHED }), 'sorceress')).toBe('christmas.hide');
    const full = save({ ...LASHED, hide: 12 });
    expect(ruleFault(full, save({ ...LASHED, hide: 12, hideGiven: true }), 'sorceress')).toBe('christmas.hideGiven');
    expect(ruleFault(save({ ...LASHED, hide: 12, hideGiven: true }), full, 'sorceress')).toBe('christmas.hideGiven');
    expect(numberFault(save({ ...LASHED, hide: 'x' as unknown as number }), 'sorceress')).toBe('christmas.hide');
  });
});

describe('a Demonhide Armor unique, never a drop before the event is over', () => {
  test('in the catalog, body armour', () => {
    expect(uniqueList().find((u) => u.name === KRAMPUS_HIDE)).toMatchObject({ base: 'Demonhide Armor', type: 'body' });
  });

  test('never a drop in a run that takes no Krampus gift; as rare as The Stone of Jordan in one that does', () => {
    expect(uniquePickOdds(99, 99).map((o) => o.name)).not.toContain(KRAMPUS_HIDE);
    const withGifts = uniquePickOdds(99, 99, undefined, 1, true);
    const odds = (name: string) => withGifts.find((o) => o.name === name)!.odds;
    for (const name of [KRAMPUS_HIDE, KRAMPUS_LASH, KRAMPUS_MASK, KRAMPUS_HORNS]) expect(odds(name)).toBeCloseTo(odds('The Stone of Jordan'), 12);
  });
});

describe.skipIf(!tables)("the Hide's row on the game's tables", () => {
  const seeds = globalThis as { d2sItemSeeds?: boolean };
  // Items rolled from seeds, as the game's (tests/setup.ts turns them off before each test).
  beforeAll(() => useItemStats(tables));
  beforeEach(() => {
    seeds.d2sItemSeeds = true;
  });
  afterAll(() => useItemStats(null));

  test("Krampus's Hide: +2 to All Skills, 15% Damage Reduced, +40 to All Resistances, Lower Resist on striking; legit", () => {
    expect(uniqueLevelReq(KRAMPUS_HIDE)).toBe(45);
    const hide = makeKrampusHide();
    expect(hide).toMatchObject({ base: 'Demonhide Armor', rarity: 'unique', name: KRAMPUS_HIDE, type: 'body' });
    const values = ['item_allskills', 'damageresist', 'fireresist', 'lightresist', 'coldresist', 'poisonresist'].map((id) => statOf(hide, id)?.value);
    expect(values).toEqual([2, 15, 40, 40, 40, 40]);
    expect(statOf(hide, 'item_skillonhit')).toMatchObject({ value: 15, param: LOWER_RESIST, level: 15 });
    expect(statMods(hide.stats!)).toContainEqual({ stat: 'proc:hit:lowerResist:15', value: 15 });
    expect(rollMatches(hide)).toBe(true);
    expect(itemProblem(hide)).toBeNull();
    expect(rollProblem(packItem(copy(hide))!, tables as unknown as ItemTables)).toBeNull();
    expect(onlineItemFault(copy(hide))).toBeNull();
  });

  test('every hireling can wear it, and the Frost Grump in it carries its Lower Resist on his blows', () => {
    const hide = makeKrampusHide();
    expect(MERC_TYPES.filter((type) => mercCanWear(type, hide))).toEqual(MERC_TYPES);
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 60;
    const world = castWorld('sorceress', [dummy(60, 0)], hero);
    const merc = bringMerc(world, { type: 'frostGrump', name: 0, worn: { body: hide }, onDeath: () => {} })!;
    expect(merc.player.gearSkills?.['proc:hit:lowerResist:15']).toBe(15);
  });
});
