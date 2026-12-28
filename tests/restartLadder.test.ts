// HOR-2512: a Korean player's Paladin, best Terror 109, started over at Akara (HOR-2277), beat Hell's Baal again and
// replayed tier 109 (HOR-1333), and still nothing past it opened. A restarted ladder reopens at tier 1 with the class's
// best kept as its score; the replay row offered every tier up to that best, a replay is outside the climb, so she
// cleared 109 and was sent back to Terror 1. The rule now: a ladder keeps `cleared`, the highest tier its own hero has
// cleared on her climb, and the replay row reaches that, never the class's best a restart or a swap carried over. Her
// climb opens the next tier as ever, so clearing 109 on it opens 110: the restart never costs the ladder for good, and
// never hands her a tier she hasn't reached since.
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { bankHero, loadSave, readSaveCode, restartHero, retiredOf, saveCode, swapRetired, writeSave, type Save } from '../src/game/meta.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { beginReplay, bestTier, freshTierHero, openTerror, readTerrorRecord, terrorOf, tierCleared, tierLost, beginTier } from '../src/game/terror.ts';
import { winAtFall, type WinRun } from '../src/game/win.ts';

/** A paladin at `level`, banked as Baal fell on Hell. */
function hero(level: number): SavedRun {
  const h = freshTierHero('paladin');
  return { ...h, run: { ...h.run, level, pendingLevelUps: 0 }, build: { ...h.build, level, history: Array(level - 1).fill('level') } };
}

/** A save whose paladin climbed the tiers to a best of `best`, at level 97. */
function climbed(best: number): Save {
  const save = { ...loadSave('paladin'), unlocked: { paladin: 'hell' as const }, baalSlain: { paladin: 'hell' as const } };
  bankHero(save, hero(97));
  openTerror(save, 'paladin');
  for (let tier = 1; tier <= best; tier++) tierCleared(save, 'paladin', tier);
  return save;
}

/** Her run's last boss falls: Hell's Baal, or tier `tier` (a replay's with `replay`). */
const fall = (tier: number | null, replay = false): WinRun => ({
  cls: 'paladin',
  difficulty: 'hell',
  time: 1800,
  continuedAt: tier === null ? null : 0,
  tier,
  ...(replay && { replay: true }),
  counts: true,
  snapshot: () => hero(90),
});

/** The paladin at best 109 started over, and Hell's Baal beaten again: the tiers open anew. */
function restarted(): Save {
  const save = climbed(109);
  expect(restartHero(save, 'paladin')).toBe(true);
  save.unlocked.paladin = 'hell';
  winAtFall(save, fall(null));
  return save;
}

beforeEach(() => localStorage.clear());

describe('a restarted Terror ladder (HOR-2512)', () => {
  test('reopens at tier 1 with her best kept as the score, and no tier to replay she has not cleared since', () => {
    const save = restarted();
    expect(terrorOf(save, 'paladin')).toMatchObject({ open: 1, best: 109, cleared: 0 });
    expect(bestTier(save, 'paladin')).toBe(109);
    // The player's way: tier 109 replayed, which a restart had not reached.
    expect(beginReplay(save, 'paladin', 109)).toBeNull();
    expect(beginReplay(save, 'paladin', 1)).toBeNull();
  });

  test('she climbs back, clears 109 again, and tier 110 opens', () => {
    const save = restarted();
    for (let tier = 1; tier <= 108; tier++) {
      beginTier(save, 'paladin', 0);
      winAtFall(save, fall(tier));
    }
    expect(terrorOf(save, 'paladin')).toMatchObject({ open: 109, best: 109, cleared: 108 });
    // Her climb reaches what she has cleared since, no further.
    expect(beginReplay(save, 'paladin', 109)).toBeNull();
    expect(beginReplay(save, 'paladin', 108)).not.toBeNull();
    winAtFall(save, fall(108, true));
    beginTier(save, 'paladin', 0);
    const won = winAtFall(save, fall(109));
    expect(won).toMatchObject({ kind: 'tier', tier: 109, open: 110, best: 109 });
    const record = terrorOf(save, 'paladin')!;
    expect(record).toMatchObject({ open: 110, best: 109, cleared: 109 });
    expect(record.offers.every((offer) => offer.tier === 110)).toBe(true);
    beginTier(save, 'paladin', 0);
    expect(winAtFall(save, fall(110))).toMatchObject({ open: 111, best: 110 });
    expect(terrorOf(save, 'paladin')).toMatchObject({ best: 110, cleared: 110 });
  });

  test('a death on the climb drops the tier open, never what she has cleared', () => {
    const save = restarted();
    for (let tier = 1; tier <= 5; tier++) tierCleared(save, 'paladin', tier);
    beginTier(save, 'paladin', 0);
    tierLost(save, 'paladin');
    expect(terrorOf(save, 'paladin')).toMatchObject({ open: 5, best: 109, cleared: 5 });
    expect(beginReplay(save, 'paladin', 5)).not.toBeNull();
  });

  test('a save and its code keep what she has cleared since', async () => {
    const save = restarted();
    for (let tier = 1; tier <= 3; tier++) tierCleared(save, 'paladin', tier);
    writeSave(save);
    expect(terrorOf(loadSave('paladin'), 'paladin')).toMatchObject({ open: 4, best: 109, cleared: 3 });
    const read = await readSaveCode(await saveCode(save));
    expect('save' in read && terrorOf(read.save, 'paladin')).toMatchObject({ open: 4, best: 109, cleared: 3 });
  });

  test("a hero swapped back in replays her own climb's tiers, not the class's best", () => {
    const save = climbed(20);
    restartHero(save, 'paladin');
    save.unlocked.paladin = 'hell';
    winAtFall(save, fall(null));
    for (let tier = 1; tier <= 30; tier++) tierCleared(save, 'paladin', tier);
    // The level-97 paladin of best 20 swapped back in: the class's best is 30, her own climb 20.
    expect(swapRetired(save, 'paladin', 0)).toBe(true);
    expect(terrorOf(save, 'paladin')).toMatchObject({ open: 21, best: 30, cleared: 20 });
    expect(beginReplay(save, 'paladin', 21)).toBeNull();
    // And the one she replaced, swapped back, has her own 30.
    expect(swapRetired(save, 'paladin', retiredOf(save, 'paladin').findIndex((c) => c.why === 'swap'))).toBe(true);
    expect(terrorOf(save, 'paladin')).toMatchObject({ open: 31, best: 30, cleared: 30 });
  });

  test("a ladder saved before it (20261023.1 and older) keeps its best to replay, a restarted one only what it has climbed", () => {
    const save = restarted();
    for (let tier = 1; tier <= 6; tier++) tierCleared(save, 'paladin', tier);
    asOlder(save);
    // The restarted paladin's: her climb since, the tier open less one.
    expect(terrorOf(loadSave('paladin'), 'paladin')).toMatchObject({ open: 7, best: 109, cleared: 6 });
    // A ladder never restarted, two deaths past its best: its best, as before.
    localStorage.clear();
    const never = climbed(12);
    for (let i = 0; i < 2; i++) {
      beginTier(never, 'paladin', 0);
      tierLost(never, 'paladin');
    }
    asOlder(never);
    expect(terrorOf(loadSave('paladin'), 'paladin')).toMatchObject({ open: 11, best: 12, cleared: 12 });
  });

  test('a record from a save reads `cleared` from 0 to its best, and an older one as its best', () => {
    const offers = terrorOf(climbed(4), 'paladin')!.offers;
    expect(readTerrorRecord({ open: 5, best: 4, offers }, true)?.cleared).toBe(4);
    expect(readTerrorRecord({ open: 5, best: 9, cleared: 4, offers }, true)?.cleared).toBe(4);
    expect(readTerrorRecord({ open: 5, best: 4, cleared: 5, offers }, true)).toBeNull();
    expect(readTerrorRecord({ open: 5, best: 4, cleared: -1, offers }, true)).toBeNull();
  });
});

/** The save written as 20261023.1 wrote it: no ladder's `cleared`. */
function asOlder(save: Save) {
  writeSave(save);
  const raw = JSON.parse(localStorage.getItem('d2-survivors/save/v1')!);
  for (const record of Object.values(raw.terror as Record<string, Record<string, unknown>>)) delete record.cleared;
  localStorage.setItem('d2-survivors/save/v1', JSON.stringify(raw));
}
