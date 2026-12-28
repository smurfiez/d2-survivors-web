// HOR-9177 (the owner, 6 Dec). Krampus's Horns' Blizzard on kill became +3 to Blizzard and a level 12 Holy Freeze aura,
// on the copies found before too (items.ts upgradeOwnUnique, as readItem reads them), their tempers kept; Krampus's
// Mask, the hireling's helm, for twelve more presents (quests.ts maskOwed); and what the server holds the twelve more to.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { itemTemperLines } from '../src/game/forge.ts';
import { KRAMPUS_HORNS, KRAMPUS_MASK, makeKrampusHorns, makeKrampusMask, readItem, rollMatches, uniqueList, uniquePickOdds, type Item } from '../src/game/items.ts';
import { fixedRowStats, uniqueLevelReq, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { freshSave, type Save } from '../src/game/meta.ts';
import { progressOf, ruleFault, runFault } from '../src/game/online/runPatch.ts';
import { OWN_PAST, OWN_UNIQUES } from '../src/game/ownUniques.ts';
import { hornsOwed, maskGiven, maskOwed, maskPresents, PRESENTS_WANTED, presentsFound, readChristmas, takePresent } from '../src/game/quests.ts';
import { presentsEntry } from '../src/game/questLog.ts';
import { itemProblem } from '../src/game/saveCheck.ts';
import { itemChangeFault, onlineItemFault } from '../src/game/online/itemCheck.ts';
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
const BLIZZARD = 59;
const HOLY_FREEZE = 114;
const CHRISTMAS_EVE = Date.UTC(2026, 11, 24, 12);

describe('the twelve more presents, for Krampus\'s Mask', () => {
  test('Krampus gives the first twelve back, then twelve more (then the Lash\' twelve, krampusLash.test.ts)', () => {
    const save = emptySave();
    for (let i = 1; i <= PRESENTS_WANTED; i++) expect(takePresent(save)).toEqual({ round: 'horns', found: i });
    for (let i = 1; i <= PRESENTS_WANTED; i++) expect(takePresent(save)).toEqual({ round: 'mask', found: i });
    expect(save.christmas).toEqual({ presents: 12, mask: 12 });
    expect([presentsFound(save), maskPresents(save)]).toEqual([12, 12]);
  });

  test('the tree owes the Mask for twelve more, once a save; the Horns first', () => {
    expect(maskOwed(emptySave({ christmas: { presents: 12, given: true, mask: 11 } }))).toBe(false);
    expect(maskOwed(emptySave({ christmas: { presents: 12, given: true, mask: 12 } }))).toBe(true);
    const both = emptySave({ christmas: { presents: 12, mask: 12 } });
    expect([hornsOwed(both), maskOwed(both)]).toEqual([true, true]);
    const given = emptySave({ christmas: { presents: 12, given: true, mask: 12, maskGiven: true } });
    expect([maskOwed(given), maskGiven(given)]).toEqual([false, true]);
  });

  test("a save's record: mask only past the first twelve, maskGiven only true and with all twelve of them", () => {
    expect(readChristmas({ presents: 12, given: true, mask: 5 })).toEqual({ presents: 12, given: true, mask: 5 });
    expect(readChristmas({ presents: 11, mask: 5 })).toEqual({ presents: 11 });
    expect(readChristmas({ presents: 12, mask: 13 })).toEqual({ presents: 12 });
    expect(readChristmas({ presents: 12, mask: 0 })).toEqual({ presents: 12 });
    expect(readChristmas({ presents: 12, mask: 12, maskGiven: true })).toEqual({ presents: 12, mask: 12, maskGiven: true });
    expect(readChristmas({ presents: 12, mask: 11, maskGiven: true })).toEqual({ presents: 12, mask: 11 });
    expect(readChristmas({ presents: 12, mask: 12, maskGiven: 1 })).toEqual({ presents: 12, mask: 12 });
  });

  test("the Quest Log: the Horns given, under way again for the twelve more; the Mask given, its reward", () => {
    expect(presentsEntry(emptySave({ christmas: { presents: 12, given: true } }))).toMatchObject({
      state: 'underway',
      condition: "Krampus still holds the Rogues' presents. Fell him in your runs for twelve more, for Krampus's Mask.",
      status: 'More presents taken back: 0 of 12',
      reward: { text: "Reward: Krampus's Horns" },
    });
    expect(presentsEntry(emptySave({ christmas: { presents: 12, given: true, mask: 12 } }))!.condition).toBe("Bring the twelve more presents to the Christmas tree for Krampus's Mask.");
    expect(presentsEntry(emptySave({ christmas: { presents: 12, given: true, mask: 12, maskGiven: true } }))).toMatchObject({ state: 'underway', reward: { text: "Reward: Krampus's Mask" } });
  });

  test('the server: never fewer, one present a run of either round, the Mask given by the tree alone, the reach counts both', () => {
    const save = (christmas: Save['christmas']) => emptySave({ christmas });
    const twelve = save({ presents: 12, given: true, mask: 4 });
    expect(progressOf(twelve, 'sorceress').presents).toBe(16);
    const run = { kind: 'run' as const, acts: 5, started: CHRISTMAS_EVE };
    expect(runFault(twelve, save({ presents: 12, given: true, mask: 5 }), run)).toBeNull();
    expect(runFault(twelve, save({ presents: 12, given: true, mask: 6 }), run)).toBe('christmas.presents');
    // The twelfth of the first round and a first of the second in one run: two presents.
    expect(runFault(save({ presents: 11 }), save({ presents: 12, mask: 1 }), run)).toBe('christmas.presents');
    expect(runFault(twelve, save({ presents: 12, given: true, mask: 5 }), { ...run, started: Date.UTC(2027, 0, 2) })).toBe('christmas.presents');
    expect(ruleFault(twelve, save({ presents: 12, given: true, mask: 3 }), 'sorceress')).toBe('christmas.mask');
    expect(ruleFault(twelve, save({ presents: 12, given: true }), 'sorceress')).toBe('christmas.mask');
    const full = save({ presents: 12, given: true, mask: 12 });
    expect(ruleFault(full, save({ presents: 12, given: true, mask: 12, maskGiven: true }), 'sorceress')).toBe('christmas.maskGiven');
    const given = save({ presents: 12, given: true, mask: 12, maskGiven: true });
    expect(ruleFault(given, full, 'sorceress')).toBe('christmas.maskGiven');
  });
});

describe('a Death Mask unique, never a drop before the event is over', () => {
  test('in the catalog', () => {
    expect(uniqueList().find((u) => u.name === KRAMPUS_MASK)).toMatchObject({ base: 'Death Mask', type: 'head' });
  });

  test('never a drop in a run that takes no Krampus helm; as rare as The Stone of Jordan in one that does', () => {
    expect(uniquePickOdds(99, 99).map((o) => o.name)).not.toContain(KRAMPUS_MASK);
    const withHelms = uniquePickOdds(99, 99, undefined, 1, true);
    const odds = (name: string) => withHelms.find((o) => o.name === name)!.odds;
    expect(odds(KRAMPUS_MASK)).toBeCloseTo(odds('The Stone of Jordan'), 12);
    expect(odds(KRAMPUS_HORNS)).toBeCloseTo(odds('The Stone of Jordan'), 12);
  });

  test('gives crafted helms nothing: no frozen row of its own, and every row of ours fixed', () => {
    for (const row of [...Object.values(OWN_UNIQUES), ...Object.values(OWN_PAST).flat()]) for (const p of row.props) expect(p.stats[0].stat === 'item_skillonkill' || p.min === p.max).toBe(true);
  });
});

describe.skipIf(!tables)("the helms' rows on the game's tables", () => {
  const seeds = globalThis as { d2sItemSeeds?: boolean };
  // Items rolled from seeds, as the game's (tests/setup.ts turns them off before each test).
  beforeAll(() => useItemStats(tables));
  beforeEach(() => {
    seeds.d2sItemSeeds = true;
  });
  afterAll(() => useItemStats(null));

  test("Krampus's Horns: its six lines as they were, +3 to Blizzard in the proc's place, a level 12 Holy Freeze aura; legit", () => {
    const horns = makeKrampusHorns();
    expect(horns.stats!.map((s) => s.stat)).toEqual(['item_allskills', 'item_maxhp_percent', 'item_magicbonus', 'item_goldbonus', 'coldresist', 'item_cannotbefrozen', 'item_nonclassskill', 'item_aura']);
    expect(statOf(horns, 'item_allskills')!.value).toBe(4);
    expect(statOf(horns, 'item_nonclassskill')).toMatchObject({ value: 3, param: BLIZZARD });
    expect(statOf(horns, 'item_aura')).toMatchObject({ value: 12, param: HOLY_FREEZE });
    expect(statOf(horns, 'item_skillonkill')).toBeUndefined();
    expect(rollMatches(horns)).toBe(true);
    expect(itemProblem(horns)).toBeNull();
    expect(rollProblem(packItem(copy(horns))!, tables as unknown as ItemTables)).toBeNull();
  });

  test("Krampus's Mask: +4 skills, 8% life stolen, 15% damage reduced, 20% attack speed, the Blizzard on kill, unfreezable, two sockets; legit", () => {
    expect(uniqueLevelReq(KRAMPUS_MASK)).toBe(45);
    const mask = makeKrampusMask();
    expect(mask).toMatchObject({ base: 'Death Mask', rarity: 'unique', name: KRAMPUS_MASK, sockets: 2 });
    const values = ['item_allskills', 'lifedrainmindam', 'damageresist', 'item_fasterattackrate', 'item_cannotbefrozen'].map((id) => statOf(mask, id)?.value);
    expect(values).toEqual([4, 8, 15, 20, 1]);
    expect(statOf(mask, 'item_skillonkill')).toMatchObject({ value: 10, param: BLIZZARD, level: 20 });
    expect(rollMatches(mask)).toBe(true);
    expect(itemProblem(mask)).toBeNull();
    expect(rollProblem(packItem(copy(mask))!, tables as unknown as ItemTables)).toBeNull();
  });

  /** A Horns as a build before HOR-9177 made it: its seed's, the stats of the row it had. */
  const oldHorns = (row: number) => {
    const horns = makeKrampusHorns();
    return { now: horns, old: { ...copy(horns), stats: fixedRowStats(OWN_PAST[KRAMPUS_HORNS][row].props, 85) } as Item };
  };

  test('a Horns found before is brought to the row as it is read: its seed rolls the new stats and defense, legit', () => {
    for (const row of [0, 1]) {
      const { now, old } = oldHorns(row);
      expect(statOf(old, 'item_skillonkill')).toMatchObject({ param: BLIZZARD });
      const read = readItem(copy(old))!;
      expect(read.stats).toEqual(now.stats);
      expect(read.defense).toBe(now.defense);
      expect(rollMatches(read)).toBe(true);
      expect(itemProblem(read)).toBeNull();
      // Read again, it stays.
      expect(readItem(copy(read))).toEqual(read);
    }
  });

  test('its tempers stay on the lines they raised: the All Skills on its own, the proc\'s on the Blizzard', () => {
    const { old } = oldHorns(0);
    // A line's key by the stat it raises (its first rolled stat), on the item as it is.
    const keyOf = (item: Item, stat: string) => itemTemperLines(item).find((l) => item.stats![l.at[0]]?.stat === stat)?.key;
    const procKey = keyOf(old, 'item_skillonkill')!;
    const skillsKey = keyOf(old, 'item_allskills')!;
    expect(procKey).toBeDefined();
    old.forge = { t: { [skillsKey]: 2, [procKey]: 2 } };
    const read = readItem(copy(old))!;
    expect(read.forge).toEqual(old.forge);
    expect(keyOf(read, 'item_nonclassskill')).toBe(procKey);
    expect(keyOf(read, 'item_allskills')).toBe(skillsKey);
  });

  test("a record from a page before keeps passing the leaderboard's check with the old Horns", () => {
    const { old } = oldHorns(0);
    expect(rollProblem(packItem(copy(old))!, tables as unknown as ItemTables)).toBeNull();
    // One edited past every row the Horns ever had doesn't.
    const edited = { ...copy(old), stats: old.stats!.map((s) => (s.stat === 'item_allskills' ? { ...s, value: 6 } : s)) };
    expect(rollProblem(packItem(edited)!, tables as unknown as ItemTables)).not.toBeNull();
  });

  test("the online server's check: an old Horns as the server holds it, the page's copy brought up, and the Mask, all legit", () => {
    const { old } = oldHorns(0);
    old.forge = { t: { s0: 2, s6: 2 } };
    // The server's copy is the old one until a batch writes the page's: its own check takes it raw (rolls.ts OWN_PAST).
    expect(onlineItemFault(copy(old))).toBeNull();
    const read = readItem(copy(old))!;
    expect(onlineItemFault(copy(read))).toBeNull();
    // A batch from the new page holds the Horns brought up: the same item to the server, as its reader reads it.
    expect(itemChangeFault(copy(old), copy(read))).toBeNull();
    expect(onlineItemFault(copy(makeKrampusMask()))).toBeNull();
    expect(onlineItemFault(copy(makeKrampusHorns()))).toBeNull();
  });

  test('a Horns of another make, or another unique, is left as it is', () => {
    const { now } = oldHorns(0);
    expect(readItem(copy(now))).toEqual(readItem(copy(now)));
    expect(readItem(copy(now))!.stats).toEqual(now.stats);
  });
});
