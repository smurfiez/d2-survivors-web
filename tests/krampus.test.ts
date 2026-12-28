// Krampus (HOR-9088, krampus.ts) and the Stolen Presents he gives back (quests.ts ChristmasRecord): whether a run is a
// Christmas run (christmas.ts christmasRun), his roll, when he's due, the presents' record and what the server holds them to;
// Krampus's Horns, the tree's for all twelve and past the first event a drop as rare as The Stone of Jordan, and the
// Quest Log's entry (HOR-9089).
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { christmasRun, HORNS_DROP_FROM, hornsDropRun, resumedChristmas } from '../src/game/christmas.ts';
import { KRAMPUS_HORNS, makeKrampusHorns, rollMatches, uniqueList, uniquePickOdds } from '../src/game/items.ts';
import { uniqueLevelReq, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { itemProblem } from '../src/game/saveCheck.ts';
import { KRAMPUS_ACT_ONE, KRAMPUS_TERROR, KRAMPUS_WINDOW, krampusDue, presentLine, rollKrampus } from '../src/game/krampus.ts';
import { freshSave, type Save } from '../src/game/meta.ts';
import { numberFault, progressOf } from '../src/game/online/runPatch.ts';
import { hideGiven, hornsGiven, hornsOwed, PRESENTS_WANTED, presentsFound, readChristmas, takePresent } from '../src/game/quests.ts';
import { presentsEntry, questLogView } from '../src/game/questLog.ts';
import { reachMostAfter } from '../online/src/runLimits.ts';

const emptySave = (changes: Partial<Save> = {}): Save => ({ ...freshSave(false, 0), ...changes });
const tables = (() => {
  try {
    return JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData;
  } catch {
    return null;
  }
})();
const today = globalThis as { __d2sToday?: { month: number; day: number } | null };
afterEach(() => {
  today.__d2sToday = null;
});

describe('a Christmas run', () => {
  test("online, by the UTC day of the server's start stamp, whatever the knob or the device's day", () => {
    today.__d2sToday = { month: 12, day: 25 };
    expect(christmasRun(Date.UTC(2026, 11, 5, 23, 59), true)).toBe(false);
    expect(christmasRun(Date.UTC(2026, 11, 6, 0, 0), false)).toBe(true);
    expect(christmasRun(Date.UTC(2027, 0, 1, 12), false)).toBe(true);
    expect(christmasRun(Date.UTC(2027, 0, 2, 0), false)).toBe(false);
  });

  test("offline, by the device's day, or always with the knob; the tests' and the harness's pinned day is none", () => {
    expect(christmasRun(null, false)).toBe(false);
    expect(christmasRun(null, true)).toBe(true);
    today.__d2sToday = { month: 12, day: 24 };
    expect(christmasRun(null, false)).toBe(true);
    today.__d2sToday = { month: 7, day: 4 };
    expect(christmasRun(null, false)).toBe(false);
  });
});

describe('his roll', () => {
  const steps = (...draws: number[]) => () => draws.shift()!;

  test('one of the acts it plays, at a second of his window', () => {
    expect(rollKrampus([0, 1, 2, 3, 4], steps(0.2, 0))).toEqual({ act: 1, at: KRAMPUS_WINDOW[0] });
    expect(rollKrampus([0, 1, 2, 3, 4], steps(0.999, 0.999))).toEqual({ act: 4, at: KRAMPUS_WINDOW[1] });
    expect(rollKrampus([3], steps(0.5, 0.5))).toEqual({ act: 3, at: Math.round((KRAMPUS_WINDOW[0] + KRAMPUS_WINDOW[1]) / 2) });
  });

  test("in Act I, the Blood Clan's own band; in a Terror tier, before its quickest clears", () => {
    expect(rollKrampus([0, 1, 2, 3, 4], steps(0, 0))).toEqual({ act: 0, at: KRAMPUS_ACT_ONE[0] });
    expect(rollKrampus([0], steps(0, 0.999))).toEqual({ act: 0, at: KRAMPUS_ACT_ONE[1] });
    expect(rollKrampus([0], steps(0, 0), true)).toEqual({ act: 0, at: KRAMPUS_TERROR[0] });
    expect(rollKrampus([2], steps(0, 0.999), true)).toEqual({ act: 2, at: KRAMPUS_TERROR[1] });
  });

  test('none with no act to play (the Moo Moo Farm, The Siege)', () => {
    expect(rollKrampus([], steps())).toBeNull();
  });

  test('due in his act from his second, once, never on the Moo Moo Farm', () => {
    const roll = { act: 1, at: 100 };
    const world = { act: 1, time: 400, actStart: 300 };
    expect(krampusDue(roll, world)).toBe(true);
    expect(krampusDue(roll, { ...world, time: 399 })).toBe(false);
    expect(krampusDue(roll, { ...world, act: 0 })).toBe(false);
    expect(krampusDue(roll, { ...world, farm: true })).toBe(false);
    expect(krampusDue({ ...roll, met: true }, world)).toBe(false);
    expect(krampusDue(undefined, world)).toBe(false);
  });
});

describe('the Stolen Presents', () => {
  test('one back for each Krampus felled, up to twelve', () => {
    const save = emptySave();
    expect(presentsFound(save)).toBe(0);
    for (let i = 1; i <= PRESENTS_WANTED; i++) expect(takePresent(save)).toEqual({ round: 'horns', found: i });
    expect(save.christmas).toEqual({ presents: PRESENTS_WANTED });
    // Then twelve more, for Krampus's Mask (HOR-9177, krampusHelms.test.ts).
    expect(takePresent(save)).toEqual({ round: 'mask', found: 1 });
  });

  test('the line over her: the count, and the tree once all are back', () => {
    expect(presentLine(3, 12)).toBe('A stolen present! (3/12)');
    expect(presentLine(12, 12)).toBe('A stolen present! (12/12) Bring them to the tree.');
  });

  test("a save's record read strictly: whole presents 1-12", () => {
    expect(readChristmas({ presents: 4, extra: 1 })).toEqual({ presents: 4 });
    for (const bad of [{ presents: 0 }, { presents: 13 }, { presents: 2.5 }, { presents: '4' }, null, 5]) expect(readChristmas(bad)).toBeUndefined();
  });

  test('the server: a mark the replay must reach, a number, one past a parted replay at most', () => {
    const save = emptySave({ christmas: { presents: 3 } });
    expect(progressOf(save, 'sorceress').presents).toBe(3);
    expect(numberFault({ christmas: { presents: '3' } }, 'sorceress')).toBe('christmas.presents');
    expect(numberFault(save, 'sorceress')).toBeNull();
    expect(reachMostAfter('presents', { bosses: 0, acts: 1, difficulty: 'normal', terror: false })).toBe(1);
  });
});

describe("Krampus's Horns (HOR-9089)", () => {
  test('owed by the tree with all twelve, once a save', () => {
    expect(hornsOwed(emptySave())).toBe(false);
    expect(hornsOwed(emptySave({ christmas: { presents: 11 } }))).toBe(false);
    expect(hornsOwed(emptySave({ christmas: { presents: 12 } }))).toBe(true);
    const given = emptySave({ christmas: { presents: 12, given: true } });
    expect(hornsOwed(given)).toBe(false);
    expect(hornsGiven(given)).toBe(true);
  });

  test("a save's record: given only with all twelve and only true", () => {
    expect(readChristmas({ presents: 12, given: true })).toEqual({ presents: 12, given: true });
    expect(readChristmas({ presents: 11, given: true })).toEqual({ presents: 11 });
    expect(readChristmas({ presents: 12, given: 'yes' })).toEqual({ presents: 12 });
  });

  test('a Grim Helm unique, in the catalog', () => {
    expect(uniqueList().find((u) => u.name === KRAMPUS_HORNS)).toMatchObject({ base: 'Grim Helm', type: 'head' });
  });

  test('never a drop or a gamble in a run that takes no Horns; as rare as The Stone of Jordan in one that does', () => {
    const without = uniquePickOdds(99, 99);
    expect(without.map((o) => o.name)).not.toContain(KRAMPUS_HORNS);
    const withHorns = uniquePickOdds(99, 99, undefined, 1, true);
    const odds = (list: typeof withHorns, name: string) => list.find((o) => o.name === name)!.odds;
    expect(odds(withHorns, KRAMPUS_HORNS)).toBeCloseTo(odds(withHorns, 'The Stone of Jordan'), 12);
    // Vampire Gaze, the other Grim Helm, weighs as it did against the rest.
    expect(odds(withHorns, 'Vampire Gaze') / odds(withHorns, 'Harlequin Crest')).toBeCloseTo(odds(without, 'Vampire Gaze') / odds(without, 'Harlequin Crest'), 12);
    expect(uniquePickOdds(52, 99, undefined, 1, true).map((o) => o.name)).not.toContain(KRAMPUS_HORNS);
  });

  test('dropped from 2 January 2027, outside a Christmas run, and offline never in the pinned calendar', () => {
    expect(hornsDropRun(HORNS_DROP_FROM - 1, false, false)).toBe(false);
    expect(hornsDropRun(HORNS_DROP_FROM, false, false)).toBe(true);
    expect(hornsDropRun(Date.UTC(2027, 11, 24), false, false)).toBe(false);
    expect(hornsDropRun(Date.UTC(2028, 0, 2), false, false)).toBe(true);
    today.__d2sToday = null;
    expect(hornsDropRun(null, false, false, HORNS_DROP_FROM)).toBe(false);
    delete today.__d2sToday;
    try {
      expect(hornsDropRun(null, true, false, HORNS_DROP_FROM)).toBe(false);
      expect(hornsDropRun(null, false, false, HORNS_DROP_FROM - 1)).toBe(false);
    } finally {
      today.__d2sToday = null;
    }
  });

  test('dropped in any run, a Christmas run too, of a save that has finished the Stolen Presents (HOR-9455)', () => {
    // Inside the event, online and offline: the quest done is enough.
    expect(hornsDropRun(Date.UTC(2026, 11, 24), false, true)).toBe(true);
    expect(hornsDropRun(Date.UTC(2026, 11, 6), false, true)).toBe(true);
    expect(hornsDropRun(null, true, true)).toBe(true);
    // Before the event (a run started 1 Dec): done is done.
    expect(hornsDropRun(Date.UTC(2026, 11, 1), false, true)).toBe(true);
    // The quest not done: as before, never in the event.
    expect(hornsDropRun(Date.UTC(2026, 11, 24), false, false)).toBe(false);
    expect(hornsDropRun(null, true, false)).toBe(false);
    // The quest done is the Hide given, the Quest Log's "Quest completed.": the Horns alone is not.
    expect(hideGiven(emptySave({ christmas: { presents: 12, given: true } }))).toBe(false);
    expect(hideGiven(emptySave({ christmas: { presents: 12, given: true, mask: 12, maskGiven: true, lash: 12, lashGiven: true, hide: 12, hideGiven: true } }))).toBe(true);
    // And CONTINUE online works it out alike, from the save it starts from.
    expect(resumedChristmas({}, Date.UTC(2026, 11, 24), true)).toEqual({ krampus: undefined, horns: true });
    expect(resumedChristmas({ horns: true }, Date.UTC(2026, 11, 24), false)).toEqual({ krampus: undefined, horns: false });
  });

  test("CONTINUE online works its Krampus and Horns out again from this run's own start stamp, never the saved run's flags (HOR-9118)", () => {
    const roll = { act: 2, at: 120, met: false };
    // A saved run is the account's, which a run writes freely: an unmet Krampus and the Horns forged into it.
    const forged = { krampus: roll, horns: true as const };
    // CONTINUEd in July 2026: no Krampus, no Horns.
    expect(resumedChristmas(forged, Date.UTC(2026, 6, 14), false)).toEqual({ krampus: undefined, horns: false });
    // On release day, the day before the event: neither.
    expect(resumedChristmas(forged, Date.UTC(2026, 11, 5, 12), false)).toEqual({ krampus: undefined, horns: false });
    // In the event: its Krampus stays (one a run, as honest play), no Horns (the tree's reward then).
    expect(resumedChristmas(forged, Date.UTC(2026, 11, 24), false)).toEqual({ krampus: roll, horns: false });
    // A run begun on 1 January, CONTINUEd on the 2nd: its Krampus goes (the server takes no present then), the Horns drop.
    expect(resumedChristmas(forged, Date.UTC(2027, 0, 2, 9), false)).toEqual({ krampus: undefined, horns: true });
    // And the Horns from 2 January whether the saved run said so or not.
    expect(resumedChristmas({}, Date.UTC(2027, 0, 5), false)).toEqual({ krampus: undefined, horns: true });
    // Offline (no stamp) as it first played: the device's run is its own.
    expect(resumedChristmas(forged, null, false)).toEqual({ krampus: roll, horns: true });
    expect(resumedChristmas({}, null, false)).toEqual({ krampus: undefined, horns: false });
  });

  test.skipIf(!tables)('its stats, fixed: +4 to all skills, 20% life, 50% magic find, 100% gold, 30% cold, unfreezable, +3 to Blizzard (HOR-9177); legit', () => {
    useItemStats(tables);
    const seeds = globalThis as { d2sItemSeeds?: boolean };
    const was = seeds.d2sItemSeeds;
    seeds.d2sItemSeeds = true;
    try {
      expect(uniqueLevelReq(KRAMPUS_HORNS)).toBe(45);
      const horns = makeKrampusHorns();
      expect(horns).toMatchObject({ base: 'Grim Helm', rarity: 'unique', name: KRAMPUS_HORNS });
      const stat = (id: string) => horns.stats!.find((s) => s.stat === id);
      expect([stat('item_allskills')?.value, stat('item_maxhp_percent')?.value, stat('item_magicbonus')?.value, stat('item_goldbonus')?.value, stat('coldresist')?.value, stat('item_cannotbefrozen')?.value]).toEqual([4, 20, 50, 100, 30, 1]);
      expect(stat('item_nonclassskill')).toMatchObject({ value: 3, param: 59 });
      expect(rollMatches(horns)).toBe(true);
      expect(itemProblem(horns)).toBeNull();
    } finally {
      seeds.d2sItemSeeds = was;
      useItemStats(null);
    }
  });
});

describe("the Quest Log's entry (HOR-9089)", () => {
  test('none before the first present; then its count; then the tree; then the twelve more; then done with its reward', () => {
    expect(presentsEntry(emptySave())).toBeNull();
    expect(questLogView(emptySave(), 'sorceress').tabs).toHaveLength(4);
    const some = questLogView(emptySave({ christmas: { presents: 3 } }), 'sorceress');
    expect(some.tabs).toHaveLength(5);
    expect(some.tabs[4]).toMatchObject({ name: 'The Stolen Presents', open: true });
    expect(some.tabs[4].quests[0]).toMatchObject({ id: 'presents', state: 'underway', condition: "Krampus has stolen the Rogues' presents. Fell him in your runs to take them back.", status: 'Presents taken back: 3 of 12' });
    expect(presentsEntry(emptySave({ christmas: { presents: 12 } }))!.condition).toBe('Bring the presents to the Christmas tree in the Rogue Encampment.');
    // The Horns given, it goes on for twelve more and Krampus's Mask (HOR-9177, krampusHelms.test.ts), then twelve more
    // again and Krampus's Lash (HOR-9184, krampusLash.test.ts), then Krampus's Hide (HOR-9188, krampusHide.test.ts); done
    // with the Hide.
    expect(presentsEntry(emptySave({ christmas: { presents: 12, given: true } }))).toMatchObject({ state: 'underway', reward: { text: "Reward: Krampus's Horns" } });
    const all = { presents: 12, given: true, mask: 12, maskGiven: true, lash: 12, lashGiven: true, hide: 12, hideGiven: true } as const;
    expect(presentsEntry(emptySave({ christmas: all }))).toMatchObject({ state: 'done', status: 'Quest completed.', reward: { text: "Reward: Krampus's Hide" } });
  });

  test("beside the Shattered Light in the same fifth tab, the light's first", () => {
    const both = questLogView(emptySave({ light: { shards: 2 }, christmas: { presents: 1 } }), 'sorceress');
    expect(both.tabs).toHaveLength(5);
    expect(both.tabs[4].name).toBe('The Shattered Light');
    expect(both.tabs[4].quests.map((q) => q.id)).toEqual(['light', 'presents']);
  });
});
