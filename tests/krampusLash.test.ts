// HOR-9184 (the owner, 6 Dec). Krampus's Lash, the Frost Grump's Krampus weapon: a Knout, the flail no other hireling
// wields, with Infinity's level 12 Conviction, for twelve more presents past the Mask's (quests.ts lashOwed); and what
// the server holds the last twelve to.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { KRAMPUS_LASH, KRAMPUS_HORNS, KRAMPUS_MASK, makeKrampusLash, rollMatches, uniqueList, uniquePickOdds, type Item } from '../src/game/items.ts';
import { uniqueLevelReq, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { standingAuras } from '../src/game/merc.ts';
import { mercCanWear } from '../src/game/mercGear.ts';
import { MERC_TYPES } from '../src/game/hire.ts';
import { freshSave, type Save } from '../src/game/meta.ts';
import { numberFault, progressOf, ruleFault, runFault } from '../src/game/online/runPatch.ts';
import { lashGiven, lashOwed, lashPresents, maskOwed, PRESENTS_WANTED, presentsTotal, readChristmas, takePresent } from '../src/game/quests.ts';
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
const FROST_NOVA = 44;
const CONVICTION = 123;
const CHRISTMAS_EVE = Date.UTC(2026, 11, 24, 12);
/** The Mask's round done: the record the Lash's twelve go on. */
const MASKED = { presents: 12, given: true, mask: 12, maskGiven: true } as const;

describe("the twelve presents past the Mask's, for Krampus's Lash", () => {
  test('Krampus gives the Horns\' twelve, the Mask\'s, then the Lash\'s, then the Hide\'s (HOR-9188)', () => {
    const save = emptySave();
    for (let i = 0; i < 2 * PRESENTS_WANTED; i++) takePresent(save);
    for (let i = 1; i <= PRESENTS_WANTED; i++) expect(takePresent(save)).toEqual({ round: 'lash', found: i });
    expect([lashPresents(save), presentsTotal(save)]).toEqual([12, 36]);
    expect(takePresent(save)).toEqual({ round: 'hide', found: 1 });
    expect(save.christmas).toEqual({ presents: 12, mask: 12, lash: 12, hide: 1 });
  });

  test('the tree owes the Lash for twelve more past the Mask\'s, once a save; the Mask first', () => {
    expect(lashOwed(emptySave({ christmas: { ...MASKED, lash: 11 } }))).toBe(false);
    expect(lashOwed(emptySave({ christmas: { ...MASKED, lash: 12 } }))).toBe(true);
    const both = emptySave({ christmas: { presents: 12, given: true, mask: 12, lash: 12 } });
    expect([maskOwed(both), lashOwed(both)]).toEqual([true, true]);
    const given = emptySave({ christmas: { ...MASKED, lash: 12, lashGiven: true } });
    expect([lashOwed(given), lashGiven(given)]).toEqual([false, true]);
  });

  test("a save's record: lash only past the Mask's twelve, lashGiven only true and with all twelve of them", () => {
    expect(readChristmas({ ...MASKED, lash: 5 })).toEqual({ ...MASKED, lash: 5 });
    expect(readChristmas({ presents: 12, mask: 11, lash: 5 })).toEqual({ presents: 12, mask: 11 });
    expect(readChristmas({ presents: 11, mask: 12, lash: 5 })).toEqual({ presents: 11 });
    expect(readChristmas({ presents: 12, mask: 12, lash: 13 })).toEqual({ presents: 12, mask: 12 });
    expect(readChristmas({ presents: 12, mask: 12, lash: 0 })).toEqual({ presents: 12, mask: 12 });
    expect(readChristmas({ presents: 12, mask: 12, lash: 12, lashGiven: true })).toEqual({ presents: 12, mask: 12, lash: 12, lashGiven: true });
    expect(readChristmas({ presents: 12, mask: 12, lash: 11, lashGiven: true })).toEqual({ presents: 12, mask: 12, lash: 11 });
    expect(readChristmas({ presents: 12, mask: 12, lash: 12, lashGiven: 1 })).toEqual({ presents: 12, mask: 12, lash: 12 });
  });

  test("the Quest Log: the Mask given, under way again for twelve more; the Lash given, its reward till the Hide's (HOR-9188)", () => {
    expect(presentsEntry(emptySave({ christmas: { ...MASKED } }))).toMatchObject({
      state: 'underway',
      condition: "Krampus still holds the Rogues' presents. Fell him in your runs for twelve more, for Krampus's Lash.",
      status: 'More presents taken back: 0 of 12',
      reward: { text: "Reward: Krampus's Mask" },
    });
    expect(presentsEntry(emptySave({ christmas: { ...MASKED, lash: 12 } }))!.condition).toBe("Bring the twelve more presents to the Christmas tree for Krampus's Lash.");
    expect(presentsEntry(emptySave({ christmas: { ...MASKED, lash: 12, lashGiven: true } }))).toMatchObject({ state: 'underway', reward: { text: "Reward: Krampus's Lash" } });
  });

  test('the server: never fewer, one present a run of any round, the Lash given by the tree alone, the reach counts all three', () => {
    const save = (christmas: Save['christmas']) => emptySave({ christmas });
    const some = save({ ...MASKED, lash: 4 });
    expect(progressOf(some, 'sorceress').presents).toBe(28);
    const run = { kind: 'run' as const, acts: 5, started: CHRISTMAS_EVE };
    expect(runFault(some, save({ ...MASKED, lash: 5 }), run)).toBeNull();
    expect(runFault(some, save({ ...MASKED, lash: 6 }), run)).toBe('christmas.presents');
    // The Mask's twelfth and the Lash's first in one run: two presents.
    expect(runFault(save({ presents: 12, given: true, mask: 11 }), save({ presents: 12, given: true, mask: 12, lash: 1 }), run)).toBe('christmas.presents');
    expect(runFault(some, save({ ...MASKED, lash: 5 }), { ...run, started: Date.UTC(2027, 0, 2) })).toBe('christmas.presents');
    expect(ruleFault(some, save({ ...MASKED, lash: 3 }), 'sorceress')).toBe('christmas.lash');
    expect(ruleFault(some, save({ ...MASKED }), 'sorceress')).toBe('christmas.lash');
    const full = save({ ...MASKED, lash: 12 });
    expect(ruleFault(full, save({ ...MASKED, lash: 12, lashGiven: true }), 'sorceress')).toBe('christmas.lashGiven');
    expect(ruleFault(save({ ...MASKED, lash: 12, lashGiven: true }), full, 'sorceress')).toBe('christmas.lashGiven');
    expect(numberFault(save({ ...MASKED, lash: 'x' as unknown as number }), 'sorceress')).toBe('christmas.lash');
  });
});

describe('a Knout unique, never a drop before the event is over', () => {
  test('in the catalog, a weapon', () => {
    expect(uniqueList().find((u) => u.name === KRAMPUS_LASH)).toMatchObject({ base: 'Knout', type: 'weapon' });
  });

  test('never a drop in a run that takes no Krampus gift; as rare as The Stone of Jordan in one that does', () => {
    expect(uniquePickOdds(99, 99).map((o) => o.name)).not.toContain(KRAMPUS_LASH);
    const withGifts = uniquePickOdds(99, 99, undefined, 1, true);
    const odds = (name: string) => withGifts.find((o) => o.name === name)!.odds;
    for (const name of [KRAMPUS_LASH, KRAMPUS_MASK, KRAMPUS_HORNS]) expect(odds(name)).toBeCloseTo(odds('The Stone of Jordan'), 12);
  });
});

describe.skipIf(!tables)("the Lash's row on the game's tables", () => {
  const seeds = globalThis as { d2sItemSeeds?: boolean };
  // Items rolled from seeds, as the game's (tests/setup.ts turns them off before each test).
  beforeAll(() => useItemStats(tables));
  beforeEach(() => {
    seeds.d2sItemSeeds = true;
  });
  afterAll(() => useItemStats(null));

  test("Krampus's Lash: Conviction 12, +250% damage, 40% Crushing Blow, Prevent Monster Heal, Frost Nova on kill, -20% cold, freezes; legit", () => {
    expect(uniqueLevelReq(KRAMPUS_LASH)).toBe(45);
    const lash = makeKrampusLash();
    expect(lash).toMatchObject({ base: 'Knout', rarity: 'unique', name: KRAMPUS_LASH, type: 'weapon' });
    expect(statOf(lash, 'item_aura')).toMatchObject({ value: 12, param: CONVICTION });
    const values = ['item_maxdamage_percent', 'item_mindamage_percent', 'item_crushingblow', 'item_preventheal', 'passive_cold_pierce', 'item_freeze'].map((id) => statOf(lash, id)?.value);
    expect(values).toEqual([250, 250, 40, 1, 20, 1]);
    expect(statOf(lash, 'item_skillonkill')).toMatchObject({ value: 50, param: FROST_NOVA, level: 20 });
    expect(rollMatches(lash)).toBe(true);
    expect(itemProblem(lash)).toBeNull();
    expect(rollProblem(packItem(copy(lash))!, tables as unknown as ItemTables)).toBeNull();
    expect(onlineItemFault(copy(lash))).toBeNull();
  });

  test('the Frost Grump is the one hireling who wields it, and wielding it he bears a level 12 Conviction', () => {
    const lash = makeKrampusLash();
    expect(MERC_TYPES.filter((type) => mercCanWear(type, lash))).toEqual(['frostGrump']);
    const auras = standingAuras('frostGrump', 60, undefined, { weapon: lash });
    expect(auras.find((a) => a.id === 'conviction')).toMatchObject({ d2Level: 12 });
  });
});
