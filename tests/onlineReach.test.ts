// What a run's batches may say the hero has reached (HOR-7090, src/game/online/runPatch.ts progressOf, reachFault): the
// game's own wins pass the batch's gate, and what only a win opens is refused without one. The replay's side (a claim
// past what the replay reached) is online/test/replays.test.ts's.
import { describe, expect, test } from 'vitest';
import { bankSavedRun, freshSave, heroStart, recordBestTime, slayBaal, unlockAfter, type Save } from '../src/game/meta.ts';
import { bankAsStands, savedBuild, type SavedRun } from '../src/game/resume.ts';
import { newBuild } from '../src/game/upgrades.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { openTerror, terrorOf, tierCleared, tierStart } from '../src/game/terror.ts';
import { clockFault, luckFault, progressOf, reachFault, type ReachRun } from '../src/game/online/runPatch.ts';

const CLS = 'sorceress';
const copy = (save: Save) => structuredClone(save);
const run = (over: Partial<ReachRun> = {}): ReachRun => ({ kind: 'run', tier: null, difficulty: 'normal', lastBosses: 0, ...over });

describe("what a hero's save says she reached", () => {
  test('reads her level, her build, the difficulties, the ladder and the shards; a fresh save reaches nothing', () => {
    const save = freshSave(false, 0);
    expect(progressOf(save, CLS)).toMatchObject({ level: 0, unlocked: 0, baalSlain: -1, open: 0, shards: 0, wings: 0 });
    save.unlocked[CLS] = 'nightmare';
    slayBaal(save, CLS, 'normal');
    openTerror(save, CLS);
    save.light = { ...save.light, shards: 4 } as Save['light'];
    save.heroes = { [CLS]: { run: { run: { level: 7 }, build: { level: 7, skills: [{ id: 'fireBolt', level: 3 }], passives: { a: 2 }, attributes: { strength: 10, dexterity: 5 } } } } } as unknown as Save['heroes'];
    expect(progressOf(save, CLS)).toMatchObject({ level: 7, stats: 15, skills: 5, unlocked: 1, baalSlain: 0, open: 1, shards: 4 });
    // A retired copy's reach counts too (Akara swaps her back in).
    save.retired = { [CLS]: [{ reached: { terror: { open: 9, best: 8, cleared: 8, offers: [] } }, why: 'swap' }] } as unknown as Save['retired'];
    expect(progressOf(save, CLS)).toMatchObject({ open: 9, best: 8, cleared: 8 });
  });
});

describe("the batch's gate on what only a win opens", () => {
  test("Baal's fall opens the next difficulty, and Hell's opens the Terror ladder: the game's own win passes", () => {
    for (const [difficulty, next] of [['normal', 'nightmare'], ['nightmare', 'hell']] as const) {
      const before = freshSave(false, 0);
      if (difficulty === 'nightmare') before.unlocked[CLS] = 'nightmare';
      const after = copy(before);
      unlockAfter(after, CLS, difficulty);
      slayBaal(after, CLS, difficulty);
      expect(after.unlocked[CLS]).toBe(next);
      expect(reachFault(before, after, CLS, run({ difficulty, lastBosses: 1 }))).toBeNull();
      // No last boss fell: refused.
      expect(reachFault(before, after, CLS, run({ difficulty }))).toBe('unlocked');
    }
    const before = freshSave(false, 0);
    before.unlocked[CLS] = 'hell';
    const after = copy(before);
    slayBaal(after, CLS, 'hell');
    openTerror(after, CLS);
    expect(reachFault(before, after, CLS, run({ difficulty: 'hell', lastBosses: 1 }))).toBeNull();
    expect(reachFault(before, after, CLS, run({ difficulty: 'nightmare', lastBosses: 1 }))).not.toBeNull();
  });

  test('a run gone on past Baal opens one difficulty for each last boss it felled, never more', () => {
    const before = freshSave(false, 0);
    const after = copy(before);
    after.unlocked[CLS] = 'hell';
    expect(reachFault(before, after, CLS, run({ lastBosses: 2 }))).toBeNull();
    expect(reachFault(before, after, CLS, run({ lastBosses: 1 }))).toBe('unlocked');
  });

  test("a tier cleared opens the next, up to three past on a fast clear; a replay's clear and a cheat's open none", () => {
    const before = freshSave(false, 0);
    before.unlocked[CLS] = 'hell';
    openTerror(before, CLS);
    terrorOf(before, CLS)!.open = 40;
    for (const seconds of [undefined, 100, 250, 600]) {
      const after = copy(before);
      tierCleared(after, CLS, 40, Math.random, seconds);
      expect(reachFault(before, after, CLS, run({ kind: 'terror', tier: 40, difficulty: 'hell', lastBosses: 1 })), `cleared in ${seconds} s`).toBeNull();
      // Without the boss's fall, or claimed by a replay's run, it's refused.
      expect(reachFault(before, after, CLS, run({ kind: 'terror', tier: 40, difficulty: 'hell' }))).toBe('terror.open');
      expect(reachFault(before, after, CLS, run({ kind: 'replay', tier: 40, difficulty: 'hell', lastBosses: 1 }))).toMatch(/^terror\./);
    }
    const cheat = copy(before);
    terrorOf(cheat, CLS)!.open = 500;
    expect(reachFault(before, cheat, CLS, run({ kind: 'terror', tier: 40, difficulty: 'hell', lastBosses: 1 }))).toBe('terror.open');
    // A tier lost (a death) only lowers the ladder: nothing to hold back.
    const lost = copy(before);
    terrorOf(lost, CLS)!.open = 39;
    expect(reachFault(before, lost, CLS, run({ kind: 'terror', tier: 40, difficulty: 'hell' }))).toBeNull();
  });

  test('a hero whose deaths brought her open tier past her best below it clears that tier, her best untouched (HOR-8234)', () => {
    // A player's open tier fell below their best after deaths, and every clear there was refused for terror.best.
    const before = freshSave(false, 0);
    before.unlocked[CLS] = 'hell';
    openTerror(before, CLS);
    Object.assign(terrorOf(before, CLS)!, { open: 54, best: 59, cleared: 59 });
    for (const seconds of [undefined, 100, 250]) {
      const after = copy(before);
      tierCleared(after, CLS, 54, Math.random, seconds);
      expect(terrorOf(after, CLS)!.best).toBe(59);
      expect(reachFault(before, after, CLS, run({ kind: 'terror', tier: 54, difficulty: 'hell', lastBosses: 1 })), `cleared in ${seconds} s`).toBeNull();
      expect(reachFault(before, after, CLS, run({ kind: 'continue', tier: 54, difficulty: 'hell', lastBosses: 1 }))).toBeNull();
    }
    // Her best raised past where the tier takes it is still refused.
    const cheat = copy(before);
    tierCleared(cheat, CLS, 54, Math.random, 100);
    terrorOf(cheat, CLS)!.best = 62;
    expect(reachFault(before, cheat, CLS, run({ kind: 'terror', tier: 54, difficulty: 'hell', lastBosses: 1 }))).toBe('terror.best');
  });
});

describe("the batch's gate on the Codex's and the thief's luck", () => {
  test('a run adds one to each at most, and may set either back to 0', () => {
    const start = { ...freshSave(false, 0), codexDry: 4, thiefDry: 2 };
    expect(luckFault(start, { ...start, codexDry: 5, thiefDry: 3 })).toBeNull();
    expect(luckFault(start, { ...start, codexDry: 0 })).toBeNull();
    expect(luckFault(start, { ...start, codexDry: 6 })).toBe('codexDry');
    expect(luckFault(start, { ...start, thiefDry: 900 })).toBe('thiefDry');
    expect(luckFault(freshSave(false, 0), { ...freshSave(false, 0), codexDry: 1 })).toBeNull();
  });
});

describe("the batch's gate on her best times and her saved clock (HOR-7458)", () => {
  // The best times set the level of Charsi's and Akara's wares (meta.ts restock, akaraWares.ts): a run raises them as
  // it ends, from its world clock, which runs one tick a frame from where the run started: 0, or a saved hero's.
  const T = 30;
  /** A saved hero of hers at `time` on the world clock, `continuedAt` where her difficulty began (resume.ts SavedRun). */
  function hero(over: Partial<SavedRun> & { continuedAt?: number } = {}): SavedRun {
    const { continuedAt, ...rest } = over;
    return {
      version: 1,
      cls: CLS,
      difficulty: 'normal',
      act: 5,
      time: 0,
      run: { xp: 0, level: 30, pendingLevelUps: 0, pendingChests: [], buildFullAt: null, ...(continuedAt !== undefined && { continuedAt }) },
      build: savedBuild(newBuild(kitFor(CLS)!)),
      hero: { revives: 0 },
      world: { kills: 0, belt: null },
      ...rest,
    };
  }
  /** A run's world as a start gives it, played `seconds`; `on` past Baal into the next difficulty first (Game.ts enterNextDifficulty). */
  function play(run: SavedRun, seconds: number, on = false): SavedRun {
    const next = structuredClone(run);
    if (on) {
      next.difficulty = next.difficulty === 'normal' ? 'nightmare' : 'hell';
      next.run.continuedAt = next.time;
    }
    next.time += seconds;
    return next;
  }
  /** The run's end as the game writes it: her best on its difficulty (meta.ts recordBestTime). */
  function end(save: Save, run: SavedRun) {
    recordBestTime(save, run.difficulty, run.time, run.run.continuedAt ?? null);
  }

  test('a fresh run sets its best at most its own ticks; claimed past them, refused', () => {
    const start = freshSave(false, 0);
    const after = copy(start);
    end(after, play(hero({ act: 1 }), 600));
    expect(after.bestTimes.normal).toBe(600);
    expect(clockFault(start, after, CLS, 600 * T)).toBeNull();
    expect(clockFault(start, after, CLS, 300 * T)).toBe('bestTimes.normal');
    const cheat = copy(start);
    cheat.bestTimes.hell = 5 * 3600;
    expect(clockFault(start, cheat, CLS, 600 * T)).toBe('bestTimes.hell');
    // A best already hers, from an earlier run, stays: only one raised is held to the run.
    const held = copy(start);
    held.bestTimes.normal = 5000;
    expect(clockFault(held, copy(held), CLS, 60 * T)).toBeNull();
  });

  test('CONTINUE goes on from her saved clock; SAVE AND EXIT saves it at most the ticks on', () => {
    const start = freshSave(false, 0);
    start.heroes = { [CLS]: { run: hero({ act: 3, time: 1200 }) } };
    const after = copy(start);
    const ran = play(start.heroes[CLS]!.run!, 600);
    end(after, ran);
    expect(after.bestTimes.normal).toBe(1800);
    expect(clockFault(start, after, CLS, 600 * T)).toBeNull();
    // Saved again (SAVE AND EXIT) where she stands.
    after.heroes![CLS]!.run = { ...ran, act: 4 };
    expect(clockFault(start, after, CLS, 600 * T)).toBeNull();
    // A saved clock past it, or the same clock with her difficulty's start taken back, carries a best she never played.
    const ahead = copy(after);
    ahead.heroes![CLS]!.run!.time = 9000;
    expect(clockFault(start, ahead, CLS, 600 * T)).toBe('time');
    const begun = copy(start);
    begun.heroes![CLS]!.run = hero({ difficulty: 'nightmare', act: 2, time: 3000, continuedAt: 2400 });
    const taken = copy(begun);
    delete taken.heroes![CLS]!.run!.run.continuedAt;
    expect(clockFault(begun, taken, CLS, 60 * T)).toBe('continuedAt');
  });

  test("past Baal and on: her bank, CONTINUE TO NIGHTMARE, SAVE AND EXIT, CONTINUE and a waypoint row's start pass", () => {
    // Baal falls at 40 minutes of a fresh run: her bank and her best, the run going on into Nightmare.
    const start = freshSave(false, 0);
    const a = copy(start);
    const fall = play(hero({ act: 5 }), 2400);
    end(a, fall);
    a.heroes = { [CLS]: { kept: fall } };
    const on = play(fall, 300, true);
    a.heroes[CLS]!.run = { ...on, act: 2 };
    expect(clockFault(start, a, CLS, 2700 * T)).toBeNull();
    // CONTINUE: on from her saved run, dying 10 minutes on.
    const b = copy(a);
    const died = play(a.heroes[CLS]!.run!, 600);
    end(b, died);
    expect(b.continuedBest?.nightmare).toBe(900);
    expect(clockFault(a, b, CLS, 600 * T)).toBeNull();
    const c = copy(b);
    c.continuedBest = { nightmare: 5000 };
    expect(clockFault(a, c, CLS, 600 * T)).toBe('continuedBest.nightmare');
    // A waypoint row with her saved run further on: a Nightmare run isn't banked (bankSavedRun, HOR-7682), so each start
    // goes on from her bank's clock. A bank an older version kept as the run stood (bankAsStands, HOR-2607), which
    // holds the run's clock, passes too.
    const d = copy(b);
    d.heroes![CLS]!.run = { ...died, act: 3, run: { ...died.run, level: 31 } };
    d.unlocked[CLS] = 'nightmare';
    const e = copy(d);
    expect(bankSavedRun(e, CLS)).toBe(false);
    expect(e.heroes![CLS]!.kept!.time).toBe(fall.time);
    const older = copy(d);
    older.heroes![CLS]!.kept = bankAsStands(older.heroes![CLS]!.kept!, older.heroes![CLS]!.run!);
    expect(older.heroes![CLS]!.kept!.time).toBe(died.time);
    for (const banked of [e, older]) {
      expect(clockFault(d, banked, CLS, 0)).toBeNull();
      for (const difficulty of ['normal', 'nightmare'] as const) {
        const f = copy(banked);
        const begun = heroStart(f, CLS, difficulty)!.run;
        const ran = play(begun, 300, difficulty === 'nightmare' && heroStart(f, CLS, difficulty)!.onward);
        end(f, ran);
        f.heroes![CLS]!.run = { ...ran, act: 2 };
        expect(clockFault(d, f, CLS, 300 * T), difficulty).toBeNull();
      }
    }
  });

  test("a Terror tier's run goes on from her bank's clock and sets no best", () => {
    const start = freshSave(false, 0);
    start.heroes = { [CLS]: { kept: hero({ difficulty: 'hell', time: 30_000, continuedAt: 28_000 }) } };
    const after = copy(start);
    const tier = play(tierStart(start.heroes[CLS]!.kept!, { tier: 12, act: 2 } as never, 0), 400);
    after.heroes![CLS]!.run = tier;
    expect(clockFault(start, after, CLS, 400 * T)).toBeNull();
    const cheat = copy(after);
    cheat.bestTimes.hell = 3000;
    expect(clockFault(start, cheat, CLS, 400 * T)).toBe('bestTimes.hell');
  });
});
