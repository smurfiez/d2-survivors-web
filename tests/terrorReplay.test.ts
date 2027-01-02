// HOR-1333 (and HOR-2380, a player's same ask): replaying a cleared Terror tier, the user's design of 22 Oct and his
// option A. The waypoint's one "Replay a cleared tier" row opens D2's waypoint panel again, its tabs the tiers ten at a
// time up to the best ("41-49"), five at once with page arrows past fifty, its rows the tiers, the last replayed lit,
// its tab open first. A replay is that tier with new affixes, its monster
// level, drops and experience; its clear banks the hero and moves nothing of the climb (the best, the tier open, its
// offers, Cain's climbing quests); its death costs D2's 10% of a level and leaves the tier open where it is. Save and
// Exit keeps it for CONTINUE as any tier run.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { deathCost } from '../src/game/deathScreen.ts';
import { tierReds } from '../src/game/tierWays.ts';
import { xpForLevel } from '../src/game/experience.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { bankHero, keepRun, keptHero, loadSave, readSaveCode, saveCode, savedRun, writeSave, type Save } from '../src/game/meta.ts';
import { QuestRun } from '../src/game/quests.ts';
import type { SavedRun } from '../src/game/resume.ts';
import {
  beginReplay,
  beginTier,
  freshTierHero,
  openTerror,
  readTerrorRecord,
  replayName,
  startRoll,
  settleTiers,
  terrorOf,
  tierCleared,
  tierLeft,
  tierLevel,
  tierLost,
  tierResumed,
  tierRun,
  tierRunName,
  tierStart,
  TIER_DEATH_XP,
  underWay,
} from '../src/game/terror.ts';
import { affixCount, countAffixes, payLine, validAffixes } from '../src/game/terrorAffixes.ts';
import type { World } from '../src/game/types.ts';
import {
  REPLAY_GROUP,
  REPLAY_LABEL,
  replayAt,
  replayGroups,
  replayOpens,
  replayPages,
  replayPanel,
  waypointStarts,
  type ReplayPicker,
  type WaypointInput,
} from '../src/game/waypointStarts.ts';
import { winAtFall, type WinRun } from '../src/game/win.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

const game = readFileSync('src/game/Game.ts', 'utf8');
const korean = new Translator([ko as Record<string, string>]);
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** A save as this version writes it. */
const current = (): Save => ({
  version: 27,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: { sorceress: 'hell' },
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
});

/**
 * A Sorceress who climbed to tier `best` through the game's own calls (Hell's Baal opens the tiers, each clear opens
 * the next), with tier `open` open: deaths dropped it there when it's below best + 1. Her bank half through level 1.
 */
function climbed(best = 49, open = best + 1) {
  seedRandom(1333);
  const save = current();
  const hero = freshTierHero('sorceress');
  hero.run.xp = xpForLevel(1) / 2;
  bankHero(save, hero);
  openTerror(save, 'sorceress');
  for (let tier = 1; tier <= best; tier++) {
    beginTier(save, 'sorceress', 0);
    tierCleared(save, 'sorceress', tier);
  }
  while (terrorOf(save, 'sorceress')!.open > open) {
    beginTier(save, 'sorceress', 0);
    tierLost(save, 'sorceress');
  }
  return { save, record: terrorOf(save, 'sorceress')! };
}

const bankXp = (save: Save) => keptHero(save, 'sorceress')!.run.xp;

describe('the replay panel', () => {
  const picker = (max: number, last?: number): ReplayPicker => ({ max, ...(last !== undefined && { last }), hover: (tier) => [`Terror tier ${tier}`] });
  const labels = (max: number, page = 0) => replayPanel(picker(max), { page, tab: 0 }).tabs.map((tab) => tab.label);
  const tiers = (max: number, at: { page: number; tab: number }, last?: number) => replayPanel(picker(max, last), at).tabs[at.tab].rows.map((row) => row.label);

  test('its tabs are the tiers ten at a time, the last ending at her best, the ones past it dark', () => {
    expect(labels(49)).toEqual(['1-10', '11-20', '21-30', '31-40', '41-49']);
    expect(labels(50)).toEqual(['1-10', '11-20', '21-30', '31-40', '41-50']);
    expect(labels(23)).toEqual(['1-10', '11-20', '21-23', '', '']);
    expect(labels(1)).toEqual(['1', '', '', '', '']);
    expect(replayGroups(49).at(-1)).toEqual({ first: 41, last: 49 });
  });

  test("each tab's rows are its tiers as destinations, each starting its replay, the last replayed lit", () => {
    expect(tiers(49, { page: 0, tab: 4 })).toEqual(['Terror 41', 'Terror 42', 'Terror 43', 'Terror 44', 'Terror 45', 'Terror 46', 'Terror 47', 'Terror 48', 'Terror 49']);
    expect(tiers(49, { page: 0, tab: 2 })).toHaveLength(REPLAY_GROUP);
    const rows = replayPanel(picker(49, 47), { page: 0, tab: 4 }).tabs[4].rows;
    expect(rows.find((row) => row.current)?.label).toBe('Terror 47');
    expect(rows.filter((row) => row.current)).toHaveLength(1);
    expect(rows[6].start).toEqual({ kind: 'replay', tier: 47 });
    expect(rows[6].hover).toEqual(['Terror tier 47']);
  });

  test('it opens on the tier she last replayed, else on her best tier\'s group', () => {
    expect(replayOpens(picker(49))).toEqual({ page: 0, tab: 4 });
    expect(replayOpens(picker(49, 47))).toEqual({ page: 0, tab: 4 });
    expect(replayOpens(picker(49, 23))).toEqual({ page: 0, tab: 2 });
    // A tier past her best (a save from another climb) opens on the newest.
    expect(replayOpens(picker(49, 80))).toEqual({ page: 0, tab: 4 });
  });

  test('past fifty tiers: the five groups nearest her best, and the arrows page five groups back and forth', () => {
    expect(replayPages(49)).toBe(1);
    expect(replayPanel(picker(49), { page: 0, tab: 4 })).toMatchObject({ older: false, newer: false });
    expect(replayPages(87)).toBe(2);
    expect(labels(87)).toEqual(['41-50', '51-60', '61-70', '71-80', '81-87']);
    expect(replayPanel(picker(87), { page: 0, tab: 4 })).toMatchObject({ older: true, newer: false });
    expect(labels(87, 1)).toEqual(['1-10', '11-20', '21-30', '31-40', '']);
    expect(replayPanel(picker(87), { page: 1, tab: 0 })).toMatchObject({ older: false, newer: true });
    expect(replayOpens(picker(87, 12))).toEqual({ page: 1, tab: 1 });
    expect(replayOpens(picker(87, 45))).toEqual({ page: 0, tab: 0 });
    expect(replayAt(250, 1)).toEqual({ page: 4, tab: 0 });
    expect(labels(250, 4)).toEqual(['1-10', '11-20', '21-30', '31-40', '41-50']);
  });

  test('the panel draws D2’s own: the tab art with the group named over it, buysellbtn’s page arrows, no stepper', () => {
    const panel = readFileSync('src/game/waypointPanel.ts', 'utf8');
    expect(panel).toContain("hud.pageButton(OLDER, 'left', 'Older tiers', !shownPanel.older, page(1))");
    expect(panel).toContain("hud.closeButton(CLOSE, 'Back')");
    // QoL #5/#6 add exactly three textButton call sites: the 1-click Training stone, the direct tier Go stone and
    // the pinned-tier chips; every other button stays D2's page art (no other textButton, no hold gestures, no «).
    expect(panel.match(/\btextButton\(/g) ?? []).toHaveLength(3);
    expect(panel).toMatch(/hud\.textButton\(\s*TRAINING,\s*'Training',/);
    expect(panel).toMatch(/hud\.textButton\(\s*TIER_GO,\s*'Go',/);
    expect(panel).toMatch(/hud\.textButton\(\s*\[PIN_CHIP\.x \+ i \* PIN_CHIP\.step, PIN_CHIP\.y, PIN_CHIP\.width, PIN_CHIP\.height\],\s*`T\$\{tier\}`,/);
    expect(panel).not.toMatch(/replayHold|«/);
    expect(readFileSync('src/game/hud.ts', 'utf8')).toMatch(/if \(!state\.replay\) return shut\.close\(\);/);
  });

  const input = (replay: ReplayPicker | null): WaypointInput => ({
    name: 'Sorceress',
    saved: null,
    open: ['normal', 'nightmare', 'hell'],
    kept: () => 90,
    terror: {
      tier: 50,
      hover: [],
      offers: [
        { act: 1, cow: false, affixes: 'Cursed' },
        { act: 2, cow: false, affixes: 'Extra Fast' },
        { act: 4, cow: false, affixes: 'Stone Skin' },
      ],
      replay,
    },
  });

  test('one row, under the offers on the tab the panel opens on back from a tier; none before a tier is cleared', () => {
    const view = waypointStarts({ ...input(picker(49)), focus: 'terror' });
    const rows = view.tabs.flatMap((tab) => tab.rows.filter((row) => row.replay));
    expect(rows).toHaveLength(1);
    expect(view.tabs[view.first].rows.map((row) => row.label)).toEqual(['Terror 50', REPLAY_LABEL]);
    expect(rows[0]).toMatchObject({ start: { kind: 'replays' }, line: { text: 'Terror 1-49', color: 'white' } });
    expect(waypointStarts(input(null)).tabs.flatMap((tab) => tab.rows).some((row) => row.replay)).toBe(false);
  });

  test('its hover box says the tier\'s monster level and what it pays, as an offer\'s, and Korean reads every line', () => {
    expect(game).toMatch(/hover: \(tier: number\) => \[\n\s*tierLine\(tier\),/);
    expect(payLine(37)).toBe('Pays +111% MF · +37% XP · +111% gold · +74% items');
    for (const line of [
      REPLAY_LABEL,
      'Terror 1-49',
      'Terror 41',
      'Older tiers',
      'Newer tiers',
      'Back',
      'Pays +125% MF · +50% XP · +125% gold',
      'New affixes each time · Terror 50 stays open',
      replayName(37),
      tierRunName({ tier: 37, replay: true }),
      'TERROR TIER 37 · REPLAY',
      'TERROR 50',
      "Enter: Terror 50 - T: Charsi's wares - Esc: end the run",
    ])
      expect(korean.translate(line), line).toMatch(/[가-힣]/);
    expect(korean.translate(replayName(37))).not.toMatch(/replay/i);
  });
});

describe("a replay's start", () => {
  test('it is that tier: its monster level, a new act and affixes as the game rolls them, the climb untouched', () => {
    const { save, record } = climbed();
    const offers = clone(record.offers);
    const replay = beginReplay(save, 'sorceress', 37)!;
    expect(replay.tier).toBe(37);
    expect(replay.act).toBeGreaterThanOrEqual(0);
    expect(replay.act).toBeLessThan(5);
    expect(replay.cow).toBeUndefined();
    expect(validAffixes(replay.affixes, 37)).toBe(true);
    expect(countAffixes(replay.affixes)).toBe(affixCount(37));
    expect(record).toMatchObject({ open: 50, best: 49, replay, pick: 37 });
    expect(record.playing).toBeUndefined();
    expect(record.offers).toEqual(offers);
    // The run it starts: the hero from her bank, into the replay's act of Hell on its tier.
    const start = tierStart(keptHero(save, 'sorceress')!, replay, 0);
    expect(start).toMatchObject({ difficulty: 'hell', act: replay.act + 1, run: { terror: 37, level: 1 } });
    expect(tierRun(37, replay.affixes, false, true)).toEqual({ tier: 37, level: tierLevel(37), affixes: replay.affixes, replay: true });
    expect(tierLevel(37)).toBe(122);
    // Game starts it from the waypoint's row, and puts its affixes and its flag on the world.
    expect(game).toMatch(/else if \(start\.kind === 'replay'\) void this\.startReplay\(kit, start\.tier\);/);
    expect(game).toMatch(/const replay = hero \? beginReplay\(this\.save, kit\.id, tier, this\.startRandom\(\)\) : null;/);
    expect(game).toMatch(/record\?\.replay\?\.tier === tier \? record\.replay : undefined;/);
  });

  test("online, its act and affixes are the run's seed's, so its replay rolls the same and the player picks neither (HOR-7802)", () => {
    // A player's run: rolled from the page's own generator as the row was clicked, before the run's
    // world was seeded, the live game went into Act III and its replay, on a fresh page, into Act II: refused at its
    // first checkpoint. Rolled from the ticket's run seed, two pages roll the same, whatever each drew before.
    const roll = (seed: number, before: number) => {
      const { save } = climbed();
      // The page's generator, as each page left it before the row was clicked.
      seedRandom(before);
      for (let i = 0; i < before % 7; i++) simRandom();
      return beginReplay(save, 'sorceress', 37, startRoll(seed));
    };
    expect(roll(2002103627, 1)).toEqual(roll(2002103627, 99));
    // Another run's seed rolls anew.
    const rolls = new Set(Array.from({ length: 12 }, (_, i) => JSON.stringify(roll(1000 + i, 1))));
    expect(rolls.size).toBeGreaterThan(1);
    // And the game takes it from the run's ticket whenever a run holds one (the replay's stand-in run too).
    expect(game).toMatch(/const seed = this\.onlineRun\?\.ticket\.seed;\n\s*return seed === undefined \? simRandom : startRoll\(seed\);/);
    // So does a new start ending a saved tier run: the death's new offers (beginTier, tierLost) are the run's seed's.
    expect(game).toMatch(/takeOffer\(this\.save, kit\.id, index, this\.startRandom\(\)\)/);
    expect(game).toMatch(/tierLost\(this\.save, kit\.id, this\.startRandom\(\)\)/);
  });

  test('only a cleared tier, and two in a row roll anew', () => {
    const { save } = climbed();
    expect(beginReplay(save, 'sorceress', 50)).toBeNull();
    expect(beginReplay(save, 'sorceress', 0)).toBeNull();
    const rolls = new Set(Array.from({ length: 12 }, () => JSON.stringify(beginReplay(save, 'sorceress', 37))));
    expect(rolls.size).toBeGreaterThan(1);
  });

  test('none before a tier is cleared', () => {
    const save = current();
    bankHero(save, freshTierHero('sorceress'));
    openTerror(save, 'sorceress');
    expect(beginReplay(save, 'sorceress', 1)).toBeNull();
  });

  test('a run under way is lost first, as any new start loses it: an offer\'s drops the tier open, a replay\'s does not', () => {
    const { save, record } = climbed();
    beginTier(save, 'sorceress', 1);
    beginReplay(save, 'sorceress', 37);
    expect(record.open).toBe(49);
    const xp = bankXp(save);
    beginReplay(save, 'sorceress', 20);
    expect(record.open).toBe(49);
    expect(record.replay?.tier).toBe(20);
    expect(bankXp(save)).toBeCloseTo(xp - TIER_DEATH_XP * xpForLevel(1));
    // An offer taken over a replay under way: the replay's cost, then the offer as clicked.
    const offer = clone(record.offers[2]);
    expect(beginTier(save, 'sorceress', 2)).toEqual(offer);
    expect(record.replay).toBeUndefined();
    expect(record.open).toBe(49);
  });
});

describe("a replay's clear", () => {
  const win = (save: Save, tier: number, replay: boolean): WinRun => ({
    cls: 'sorceress',
    difficulty: 'hell',
    time: 600,
    continuedAt: 0,
    tier,
    replay,
    counts: true,
    snapshot: () => ({ ...keptHero(save, 'sorceress')!, run: { ...keptHero(save, 'sorceress')!.run, level: 91 } }) as SavedRun,
  });

  test('the best and the tier open stay, the offers too; the hero is banked with what she gained', () => {
    const { save, record } = climbed();
    const offers = clone(record.offers);
    beginReplay(save, 'sorceress', 37);
    const won = winAtFall(save, win(save, 37, true));
    expect(won).toEqual({ kind: 'tier', at: 600, tier: 37, best: 49, open: 50, replay: true });
    expect(record).toMatchObject({ best: 49, open: 50, offers });
    expect(underWay(record)).toBe(false);
    expect(keptHero(save, 'sorceress')!.run.level).toBe(91);
    // Its red portals lead on to the tier open, not to a next tier past it; first, the same tier again (HOR-2527,
    // HOR-8286, tests/tierReplayAgain.test.ts).
    expect(tierReds({ tier: 37, open: 50, replay: true }, true, [{ row: 0 }]).map((r) => r.label)).toEqual(['Replay Terror 37', 'Terror 50']);
  });

  test("Cain's climbing quests don't count it: Terror 10, Three in a Row and Terror 15; Every Act and No Potions do", () => {
    const save = current();
    save.cain = { freed: 'sorceress' };
    const quests = new QuestRun({ save, cls: () => 'sorceress', counts: () => true, build: () => ({ evolutions: 0 }), write: () => {} });
    const world = { time: 0, act: 4, difficulty: 'hell', terror: { ...tierRun(20, ['nobelt'], false, true) } } as unknown as World;
    for (let i = 0; i < 3; i++) quests.tierCleared(world);
    expect(quests.done).toEqual(['T5']);
    expect(save.cain.terror?.sorceress).toEqual({ row: 0, acts: 1 << 4 });
    // The same tier climbed counts.
    const climb = new QuestRun({ save, cls: () => 'sorceress', counts: () => true, build: () => ({ evolutions: 0 }), write: () => {} });
    climb.tierCleared({ ...world, terror: tierRun(20, []) } as World);
    expect(climb.done).toEqual(['T3', 'T6']);
  });
});

describe("a replay's death", () => {
  test('it costs 10% of a level and leaves the tier open, its offers and the row as they were', () => {
    const { save, record } = climbed();
    save.cain = { freed: 'sorceress', terror: { sorceress: { row: 2, acts: 0 } } };
    const offers = clone(record.offers);
    beginReplay(save, 'sorceress', 37);
    const xp = bankXp(save);
    tierLost(save, 'sorceress');
    expect(bankXp(save)).toBeCloseTo(xp - TIER_DEATH_XP * xpForLevel(1));
    expect(record).toMatchObject({ open: 50, best: 49, offers });
    expect(underWay(record)).toBe(false);
    expect(save.cain.terror?.sorceress?.row).toBe(2);
    // Lost again (nothing under way), it costs nothing more.
    tierLost(save, 'sorceress');
    expect(bankXp(save)).toBeCloseTo(xp - TIER_DEATH_XP * xpForLevel(1));
  });

  test('its screen says so, past the tier open too', () => {
    expect(deathCost('Sorceress', 90, { tier: 37, open: 50, replay: true })).toBe("Lost: 10% of a level's experience. Terror 50 stays open.");
    expect(deathCost('Sorceress', 90, { tier: 48, open: 45, replay: true })).toBe("Lost: 10% of a level's experience. Terror 45 stays open.");
    expect(deathCost('Sorceress', 90, { tier: 48, open: 47 })).toBe("Lost: Terror 48 and 10% of a level's experience. Terror 47 is open.");
    expect(tierRunName({ tier: 37, replay: true })).toBe('Terror tier 37 · replay');
    expect(game).toMatch(/replay: !!tier\.replay, \.\.\.\(from !== undefined && \{ from \}\) \}/);
  });
});

describe('a saved replay', () => {
  /** A replay of `tier` under way with its run saved at its act's start, as Game's runSaver saves it. */
  function saved(tier: number, best = 49, open = best + 1) {
    const { save, record } = climbed(best, open);
    const replay = beginReplay(save, 'sorceress', tier)!;
    keepRun(save, { ...tierStart(keptHero(save, 'sorceress')!, replay, 0), hero: { revives: 0 } });
    return { save, record, replay };
  }

  test('Save and Exit keeps it for CONTINUE, through a reload, and CONTINUE puts it under way again', () => {
    const { save, replay } = saved(37);
    tierLeft(save, 'sorceress');
    writeSave(save);
    const loaded = loadSave('sorceress');
    expect(settleTiers(loaded)).toBe(false);
    expect(terrorOf(loaded, 'sorceress')).toMatchObject({ open: 50, best: 49, replay, pick: 37, left: true });
    expect(savedRun(loaded, 'sorceress')?.run.terror).toBe(37);
    tierResumed(loaded, 'sorceress');
    expect(terrorOf(loaded, 'sorceress')!.left).toBeUndefined();
    // The waypoint's CONTINUE says it's a replay.
    expect(game).toMatch(/return record\?\.replay\?\.tier === tier \? replayName\(tier\) : tierName\(tier\);/);
  });

  test('a replay of a tier past the one open (deaths dropped it) is still a run to CONTINUE', () => {
    const { save, record } = saved(48, 49, 45);
    expect(record.open).toBe(45);
    writeSave(save);
    const loaded = loadSave('sorceress');
    expect(savedRun(loaded, 'sorceress')?.run.terror).toBe(48);
    expect(terrorOf(loaded, 'sorceress')!.replay?.tier).toBe(48);
  });

  test('a tab killed with nothing saved yet costs nothing', () => {
    const { save, record } = climbed();
    beginReplay(save, 'sorceress', 37);
    const xp = bankXp(save);
    expect(settleTiers(save)).toBe(true);
    expect(record.replay).toBeUndefined();
    expect(bankXp(save)).toBe(xp);
  });

  test('a save code carries it, and the record refuses a replay that makes no sense', async () => {
    const { save } = saved(37);
    // A waves build's save (HOR-3097), its restart's mark on it: the code leaves its ladder's own out, and it comes back.
    save.wavesRestart = { deep: 0 };
    const read = await readSaveCode(await saveCode(save));
    expect(read).toEqual({ save });
    const record = clone(terrorOf(save, 'sorceress')!);
    expect(readTerrorRecord(record, true)).toEqual(record);
    expect(readTerrorRecord({ ...record, replay: { ...record.replay, tier: 50 } }, true)).toBeNull();
    expect(readTerrorRecord({ ...record, playing: 0 }, true)).toBeNull();
    expect(readTerrorRecord({ ...record, replay: { ...record.replay, cow: true } }, true)).toBeNull();
    expect(readTerrorRecord({ ...record, pick: 0 }, true)).toBeNull();
  });
});
