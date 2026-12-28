// The save on its way to disk (HOR-529). A desktop player's saved run came back an act behind after the app was
// closed, with the act boss's gear found after it still in the bag. Chromium holds localStorage in memory and writes it
// to disk later, rate-limited by how much and how often the page writes: the game's save, a few hundred KB written at
// every item picked up, got there a minute or more behind, and an app ended uncleanly (an update's installer, a crash,
// Windows shutting down) came back with that older save. An Electron 44 run of the same writes, killed 30 s in, read
// back the save as it stood 5 s in; with each write flushed as below, the save as it stood when it was killed.
//
// Here "disk" is what Chromium last committed: once as the act began (its own lagging commit), and after that only
// what the desktop app's persist call puts there (desktop/persist.ts, meta.ts writeSave). The app ended uncleanly
// reopens with what's on disk.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearTotals, type Item } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { loadSave, writeSave, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import type { RunCounters, RunHost } from '../src/game/resume.ts';
import { exitNote, RunGold, RunSaver } from '../src/game/runSave.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, newBuild, rollChoices, type Build } from '../src/game/upgrades.ts';
import { GAP_MS, SavePersister, type PersistClock } from '../desktop/persist.ts';
import { seedRandom } from './random.ts';

const KEY = 'd2-survivors/save/v1';

const emptySave = (): Save => ({
  version: 8,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: {},
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
});

/** A clock whose timers run as it's moved on. */
function fakeClock() {
  let time = 0;
  let next = 1;
  const timers: { at: number; run: () => void; id: number }[] = [];
  const clock: PersistClock & { advance(ms: number): void } = {
    now: () => time,
    setTimeout: (run, ms) => {
      timers.push({ at: time + ms, run, id: next });
      return next++;
    },
    clearTimeout: (id) => {
      const i = timers.findIndex((t) => t.id === id);
      if (i >= 0) timers.splice(i, 1);
    },
    advance(ms) {
      const end = time + ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        if (!timers[0] || timers[0].at > end) break;
        const due = timers.shift()!;
        time = due.at;
        due.run();
      }
      time = end;
    },
  };
  return clock;
}

/** Chromium's disk under the desktop app: what it last committed, and the app's persist call to commit now. */
function desktopDisk() {
  let onDisk: string | null = null;
  const clock = fakeClock();
  let flushes = 0;
  const persister = new SavePersister(() => {
    flushes++;
    onDisk = localStorage.getItem(KEY);
  }, clock);
  vi.stubGlobal('d2app', { persist: (urgent: boolean) => persister.request(urgent) });
  return {
    clock,
    flushes: () => flushes,
    /** Chromium's own commit, as late as its rate limit has it. */
    commit: () => void (onDisk = localStorage.getItem(KEY)),
    /** The app ended uncleanly and opened again: localStorage is what was on disk. */
    reopen() {
      if (onDisk === null) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, onDisk);
      return loadSave('sorceress');
    },
  };
}

/** A sorceress's run as Game has it, without Pixi: its world, build and counters. */
function sorceress() {
  const kit = kitFor('sorceress')!;
  const build: Build = newBuild(kit, 'normal');
  const player = newPlayer('sorceress', {} as HeroView);
  const world = { difficulty: 'normal', time: 0, kills: 0, gold: 0, act: 0, actStart: 0, player, events: [], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
  let run: RunCounters = { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null };
  const host: RunHost = {
    world,
    build,
    cls: () => 'sorceress',
    difficulty: () => 'normal',
    run: () => run,
    setRun: (r) => (run = r),
    gearTotals: () => gearTotals({}),
    reset: () => {},
    hold: () => {},
    loadSkillArt: async () => {},
    settle: () => {},
    travel: async () => {},
  };
  // The run's first card at once (HOR-420).
  applyChoice(build, world, rollChoices(build, 3, 'first')[0]);
  return {
    host,
    /** Levels gained up to `level`, a card picked for each, as Game.gainXp and offerLevelUp go. */
    levelTo(level: number) {
      while (run.level < level) {
        run.level++;
        build.level = player.level = run.level;
        (build.history ??= []).push('level');
        gainLevelLife(player);
        const choices = rollChoices(build);
        applyChoice(build, world, choices[0]);
      }
    },
    /** Through the portal (Director.nextAct): the next act, starting now. */
    nextAct() {
      world.act++;
      world.actStart = world.time;
    },
  };
}

let serial = 0;
/** An item the hero picks up, as Game.carry puts it in the bag and writes the save. */
function pickUp(save: Save, name: string) {
  const item = { id: `i${serial++}`, base: 'Ring', type: 'ring', rarity: 'unique', name, level: 40, mods: [{ stat: 'life', value: 10 }], at: { x: serial % 10, y: 0 } } as Item;
  (save.inventoryByClass.sorceress ??= []).push(item);
  writeSave(save);
}

describe('the save reaches disk as the run goes (HOR-529)', () => {
  beforeEach(() => {
    localStorage.clear();
    seedRandom(29);
  });
  afterEach(() => vi.unstubAllGlobals());

  test('scenario 2: into Act V, then Save and Exit at once: an app ended uncleanly comes back in Act V, not at Act IV', () => {
    const disk = desktopDisk();
    const save = emptySave();
    const game = sorceress();
    const { host } = game;
    const saver = new RunSaver(() => save, host);
    const purse = new RunGold();
    purse.started();
    // Act IV begins at level 47; Chromium's own lagging commit has it on disk, and nothing after it without the persist
    // call: what came back was Act IV's start, as reported.
    game.levelTo(47);
    host.world.act = 3;
    host.world.time = host.world.actStart = 1800;
    saver.actBegan(4, 0);
    disk.commit();
    // Act IV plays out: gear picked up all along, the hero to level 52, Diablo falls.
    for (let i = 0; i < 20; i++) {
      host.world.time += 30;
      disk.clock.advance(1000);
      pickUp(save, `Act IV find ${i}`);
    }
    game.levelTo(52);
    // Through the portal into Act V, then at once Esc's SAVE AND EXIT (Game.bankGold) and the app is closed.
    host.world.time += 20;
    game.nextAct();
    saver.actBegan(5, 0);
    disk.clock.advance(4000);
    purse.ended(save, host.world);
    writeSave(save, true);

    const after = disk.reopen();
    expect(after.heroes?.sorceress?.run).toMatchObject({ act: 5, time: host.world.actStart, run: { level: 52 } });
    expect(after.inventoryByClass.sorceress?.map((item) => item.name)).toContain('Act IV find 19');
  });

  test("scenario 1: mid-act at level 50 after an act boss's gear: CONTINUE is this act's start, as the Esc menu says, never the act before", () => {
    const disk = desktopDisk();
    const save = emptySave();
    const game = sorceress();
    const { host } = game;
    const saver = new RunSaver(() => save, host);
    // Act III begins at level 35.
    game.levelTo(35);
    host.world.act = 2;
    host.world.time = host.world.actStart = 1200;
    saver.actBegan(3, 0);
    // Act III's boss falls and drops his gear, and Chromium's own lagging commit happens to land just after: without
    // the persist call this is what came back (Act III's start, level 35, the boss's ring in the bag), as reported.
    host.world.time += 500;
    disk.clock.advance(60_000);
    pickUp(save, "Mephisto's ring");
    disk.commit();
    // The hero is level 42 as Act IV begins.
    game.levelTo(42);
    host.world.time += 30;
    game.nextAct();
    saver.actBegan(4, 0);
    // Mid-act: level 50 and more gear, then SAVE AND EXIT and the app is closed.
    for (let i = 0; i < 10; i++) {
      disk.clock.advance(700);
      pickUp(save, `Act IV find ${i}`);
    }
    game.levelTo(50);
    // The Esc menu comes up: the saved run is the act's start (Game.pause, HOR-2276): her gains since are at stake.
    saver.checkpoint();
    purse(save, host);
    writeSave(save, true);

    const after = disk.reopen();
    const run = after.heroes?.sorceress?.run;
    // As designed (HOR-314), the act it was in, from its start, at the level she had as it began (HOR-2276)...
    expect(run).toMatchObject({ act: 4, time: host.world.actStart, run: { level: 42 } });
    // ...which the Esc menu says before the player leaves.
    expect(exitNote(run ? { act: 'IV', level: run.run.level } : null)).toBe('CONTINUE starts Act IV over from its start, at level 42. Your items and gold are kept.');
    // And every item found stays the hero's: the boss's, and the act's since.
    expect(after.inventoryByClass.sorceress?.map((item) => item.name)).toEqual(["Mephisto's ring", ...Array.from({ length: 10 }, (_, i) => `Act IV find ${i}`)]);
  });

  test('an ordinary write is on disk within GAP_MS, a burst of them in one flush; an urgent one at once', () => {
    const disk = desktopDisk();
    const save = emptySave();
    pickUp(save, 'first');
    expect(disk.flushes()).toBe(1);
    // A burst of pickups in the next second waits for one flush, GAP_MS after the last.
    for (let i = 0; i < 5; i++) {
      disk.clock.advance(200);
      pickUp(save, `burst ${i}`);
    }
    expect(disk.flushes()).toBe(1);
    expect(disk.reopen().inventoryByClass.sorceress).toHaveLength(1);
    localStorage.setItem(KEY, JSON.stringify(save));
    disk.clock.advance(GAP_MS);
    expect(disk.flushes()).toBe(2);
    expect(disk.reopen().inventoryByClass.sorceress).toHaveLength(6);
    // An urgent write doesn't wait, and the timer it overtook is gone.
    pickUp(save, 'late');
    writeSave(save, true);
    expect(disk.flushes()).toBe(3);
    disk.clock.advance(GAP_MS * 2);
    expect(disk.flushes()).toBe(3);
    expect(disk.reopen().inventoryByClass.sorceress).toHaveLength(7);
  });

  test('the website has no persist call, and an app whose call throws still keeps the save in localStorage', () => {
    const save = emptySave();
    expect(() => pickUp(save, 'web')).not.toThrow();
    expect(loadSave('sorceress').inventoryByClass.sorceress).toHaveLength(1);
    vi.stubGlobal('d2app', {
      persist: () => {
        throw new Error('gone');
      },
    });
    expect(() => pickUp(save, 'app')).not.toThrow();
    expect(loadSave('sorceress').inventoryByClass.sorceress).toHaveLength(2);
  });
});

describe('SavePersister (desktop/persist.ts)', () => {
  test('urgent at once; otherwise at most once per GAP_MS, the last request never left behind; now() as the app quits', () => {
    const clock = fakeClock();
    const flush = vi.fn();
    const persister = new SavePersister(flush, clock);
    persister.request(false);
    expect(flush).toHaveBeenCalledTimes(1);
    clock.advance(GAP_MS - 1);
    persister.request(false);
    persister.request(false);
    expect(flush).toHaveBeenCalledTimes(1);
    clock.advance(1);
    expect(flush).toHaveBeenCalledTimes(2);
    clock.advance(GAP_MS * 3);
    expect(flush).toHaveBeenCalledTimes(2);
    persister.request(false);
    expect(flush).toHaveBeenCalledTimes(3);
    clock.advance(10);
    persister.request(false);
    persister.now();
    expect(flush).toHaveBeenCalledTimes(4);
    clock.advance(GAP_MS * 2);
    expect(flush).toHaveBeenCalledTimes(4);
    clock.advance(10);
    persister.request(true);
    expect(flush).toHaveBeenCalledTimes(5);
  });
});

/** Save and Exit's banking (Game.bankGold) of a run's purse. */
function purse(save: Save, host: RunHost) {
  const gold = new RunGold();
  gold.started();
  gold.ended(save, host.world);
}
