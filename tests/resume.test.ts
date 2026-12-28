// Resuming a run (HOR-314): Save and Exit Game keeps the run as the act it was in began, and CONTINUE starts it over
// there with the hero's level, build and belt, in the gear the hero owns now, with no gold of its own. The save keeps one
// per hero, gone with a new run, death or Baal; and a save code carries it, read as strictly as its gear.
import { describe, expect, test, vi } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { ACTS } from '../src/game/acts/index.ts';
import { kitFor, ROSTER, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import { playerStats } from '../src/game/checkpoint.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals, makeUnique, uniqueList, type Item } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { keepRun, loadSave, readSaveCode, restock, savedRun, saveCode, sellTo, soldOff, writeSave, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { captureRun, continueAfterReload, readSavedRun, restoreRun, takeContinueAfterReload, takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { CHECKPOINT_EVERY, onPageHidden, RunGold, RunSaver } from '../src/game/runSave.ts';
import type { Difficulty } from '../src/game/difficulty.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, newBuild, openChest, passiveSlots, rollChoices, skillSlots, type Build } from '../src/game/upgrades.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

const KEY = 'd2-survivors/save/v1';
const NOT_A_SAVE = "That code doesn't hold a save D2 Survivors can use.";

/** A version 9 save, with its saved runs (HOR-314) as it kept them: read through the one-hero migration (HOR-2275). */
const v9 = (changes: Record<string, unknown> = {}): Save => ({ ...emptySave(), version: 9, ...changes }) as Save;

/** An empty save as this version writes it, with `changes`. */
const emptySave = (changes: Partial<Save> = {}): Save => ({
  version: 26,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: {},
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  ...changes,
});

/** Game as a saved run sees it, without Pixi: a run's world, build and counters, and travel as nextAct leaves it. */
function fakeGame(cls: ClassName, difficulty: Difficulty = 'normal') {
  const kit = kitFor(cls)!;
  let world!: World;
  let build!: Build;
  let run!: RunCounters;
  const travels: number[] = [];
  const host: RunHost = {
    get world() {
      return world;
    },
    get build() {
      return build;
    },
    cls: () => cls,
    difficulty: () => difficulty,
    run: () => run,
    setRun: (r) => (run = r),
    gearTotals: () => gearTotals({}),
    reset() {
      build = newBuild(kit, difficulty);
      const player = newPlayer(cls, {} as HeroView);
      world = { difficulty, time: 0, kills: 0, gold: 0, act: 0, actStart: 0, player, events: [{ type: 'act', index: 0 }], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
      run = { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null };
    },
    hold: () => {},
    loadSkillArt: async () => {},
    settle: () => {},
    travel: async (_to, into) => {
      // Director.nextAct: the next act (or the saved run's own), starting now.
      world.act = into ?? world.act + 1;
      world.actStart = world.time;
      travels.push(world.act);
    },
  };
  host.reset();
  return { host, travels };
}

/** What Game.gainXp does with a level gained. */
function gainLevel(host: RunHost) {
  const { player } = host.world;
  const run = host.run();
  run.level++;
  host.build.level = player.level = run.level;
  (host.build.history ??= []).push('level');
  gainLevelLife(player);
  gearLevelUp(player, host.gearTotals(), run.level - 1);
}

/** A run of `cls` to `levels`: each level's card picked at random, a chest now and then, as Act IV begins. */
function playTo(cls: ClassName, levels: number, difficulty: Difficulty = 'normal') {
  const game = fakeGame(cls, difficulty);
  const { host } = game;
  // The run's first card at once, as Game offers it (HOR-420): its first tree's skill.
  applyChoice(host.build, host.world, rollChoices(host.build, 3, 'first')[0]);
  for (let i = 0; i < levels; i++) {
    gainLevel(host);
    const choices = rollChoices(host.build);
    applyChoice(host.build, host.world, choices[Math.floor(simRandom() * choices.length)]);
    if (i % 5 === 4) openChest(host.build, host.world, i % 10 === 9);
  }
  const { world, build } = host;
  build.rerolls = 1;
  build.banished.add('passive:telekinesis');
  // A skill that has just fired runs its cooldown below zero, as the game's do.
  build.skills[0].cooldown = -1.25;
  host.setRun({ ...host.run(), xp: 3, pendingLevelUps: 2, pendingChests: [true], buildFullAt: 900 });
  world.time = world.actStart = 1500;
  world.act = 3;
  world.kills = 4321;
  world.gold = 777;
  world.player.life = world.player.maxLife * 0.4;
  world.player.revives = 1;
  world.belt!.columns[0].push('potion', 'rejuvenation');
  world.belt!.columns[0].splice(1);
  world.belt!.columns[1].push('rejuvenation');
  // What the class's upkeep keeps up on the hero frame by frame, as the run's frames have it (the Barbarian's Strength).
  host.build.kit.setUp?.(world);
  return game;
}

/** A sorceress's run as Act IV begins, through JSON as the save keeps it. */
function sorceressRun(): SavedRun {
  seedRandom(11);
  const { host } = playTo('sorceress', 25);
  // No Resurrect bought at Charsi's in these saves.
  host.world.player.revives = 0;
  const run: SavedRun = JSON.parse(JSON.stringify(captureRun(host)));
  // As the save reads it back: cooldowns start over with the act.
  for (const skill of run.build.skills) skill.cooldown = 0;
  return run;
}

describe('a saved run', () => {
  test('comes back as the same hero and build, act by act, for every class: at full life, with no gold', async () => {
    for (const { id: cls } of ROSTER) {
      if (!kitFor(cls)) continue;
      seedRandom(7);
      const { host: was } = playTo(cls, 30);
      const saved: SavedRun = JSON.parse(JSON.stringify(captureRun(was)));
      expect(saved).toMatchObject({ cls, act: 4, time: 1500 });
      // The save reads back what the game wrote, as it was, but for cooldowns, which start over with the act.
      const ready = saved.build.skills.map((s) => ({ ...s, cooldown: 0 }));
      expect(readSavedRun(saved, cls), cls).toEqual({ ...saved, build: { ...saved.build, skills: ready } });

      const { host: now, travels } = fakeGame(cls);
      const result = await restoreRun(now, saved);
      expect(result).toEqual({ act: 4, time: 1500, level: 31 });
      expect(travels).toEqual([3]);
      const { world, build } = now;
      expect(world.actStart).toBe(1500);
      expect(world.events).toEqual([]);
      expect(playerStats(world.player), cls).toEqual(playerStats(was.world.player));
      // D2's characters come into a game at full life; the run's gold was banked as it left.
      expect(world.player.life).toBe(world.player.maxLife);
      expect(world.gold).toBe(0);
      expect(world.player.revives).toBe(1);
      expect({ kills: world.kills, belt: world.belt }).toEqual({ kills: 4321, belt: was.world.belt });
      expect(now.run()).toEqual(was.run());
      expect({ ...build, banished: [...build.banished] }).toEqual({ ...was.build, banished: [...was.build.banished] });
      for (const s of build.skills) expect(SKILLS[s.id]).toBeTruthy();
    }
  });

  test("holds no gear and no gold: the hero's own, in the save, are never copied into it", () => {
    const saved = sorceressRun();
    expect(Object.keys(saved).sort()).toEqual(['act', 'build', 'cls', 'difficulty', 'hero', 'run', 'time', 'version', 'world']);
    expect(Object.keys(saved.world).sort()).toEqual(['belt', 'kills', 'killsFrom']);
    expect(Object.keys(saved.hero)).toEqual(['revives']);
    expect(JSON.stringify(saved)).not.toMatch(/gold|gear|equipped|inventory|stash|"mods"|"base"/);
  });

  test("restoring touches no gear: what's sold or stashed after the save stays so, nothing comes twice", async () => {
    // The hero carries a ring as the act begins; after Save and Exit it goes to the stash.
    const ring = { id: 'r1', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring of the Fox', level: 7, mods: [{ stat: 'life', value: 10 }], at: { x: 0, y: 0 } } as Item;
    const save = emptySave({ inventoryByClass: { sorceress: [ring] } });
    keepRun(save, sorceressRun());
    writeSave(save);
    const before = loadSave('sorceress');
    (before.stashTabs.shared1 ??= []).push(...before.inventoryByClass.sorceress!.splice(0));
    writeSave(before);
    // CONTINUE: the saved run is put back on a new run.
    const after = loadSave('sorceress');
    const { host } = fakeGame('sorceress');
    await restoreRun(host, savedRun(after, 'sorceress')!);
    writeSave(after);
    const final = loadSave('sorceress');
    const all = [...(final.stashTabs.shared1 ?? []), ...(final.inventoryByClass.sorceress ?? []), ...Object.values(final.equippedByClass.sorceress ?? {})];
    expect(all.map((item) => item.id)).toEqual(['r1']);
    expect(final.stashTabs.shared1).toHaveLength(1);
  });
});

describe('when a run is saved, and when it goes (runSave.ts)', () => {
  /** A run of the sorceress's under a RunSaver, its save in localStorage. */
  function saver(changes: Partial<Save> = {}) {
    seedRandom(5);
    const game = playTo('sorceress', 20);
    game.host.world.player.revives = 0;
    let save = emptySave(changes);
    writeSave(save);
    const runSaver = new RunSaver(() => save, game.host);
    const stored = () => savedRun(loadSave('sorceress'), 'sorceress') ?? null;
    return { ...game, runSaver, save: () => save, replace: (s: Save) => (save = s), stored };
  }

  test('saved as each act begins, written to the save; a new run replaces it, a resumed one keeps it', () => {
    const { runSaver, save, stored } = saver();
    expect(stored()).toBeNull();
    runSaver.actBegan(4, 1);
    expect(stored()).toMatchObject({ act: 4, run: { pendingChests: [true], pendingLevelUps: 2 } });
    runSaver.started('sorceress', true);
    expect(savedRun(save(), 'sorceress')).not.toBeNull();
    runSaver.started('sorceress', false);
    expect(savedRun(save(), 'sorceress')).toBeNull();
  });

  test('a skill rested or taken up again mid-act is saved with the run at its checkpoint: a choice, not a gain (HOR-373)', () => {
    const { host, runSaver, save, stored } = saver();
    const [first, second] = host.build.skills;
    // A resumed run on its way in has no act yet: nothing to keep.
    runSaver.started('sorceress', true);
    first.rested = true;
    expect(runSaver.checkpoint()).toBe(false);
    expect(stored()).toBeNull();
    runSaver.actBegan(3, 0);
    expect(stored()!.build.skills.find((s) => s.id === first.id)?.rested).toBe(true);
    // Game.toggleRest marks the build's, checkpoints and writes the save.
    delete first.rested;
    second.rested = true;
    expect(runSaver.checkpoint()).toBe(true);
    writeSave(save());
    expect(stored()!.build.skills.find((s) => s.id === first.id)?.rested).toBeUndefined();
    expect(stored()!.build.skills.find((s) => s.id === second.id)?.rested).toBe(true);
    // The same again keeps nothing new.
    expect(runSaver.checkpoint()).toBe(false);
  });


  test("the treasure thief is the run's roll, and once he has come its checkpoint says so: CONTINUE never brings him again (HOR-2552)", () => {
    const { host, runSaver, save, stored } = saver();
    host.setRun({ ...host.run(), thief: { act: 2, at: 120 } });
    runSaver.actBegan(3, 0);
    expect(stored()!.run.thief).toEqual({ act: 2, at: 120 });
    // He comes mid-act (Game.updateThief): the act's start is kept, and the roll as now.
    host.setRun({ ...host.run(), thief: { act: 2, at: 120, met: true } });
    expect(runSaver.checkpoint()).toBe(true);
    writeSave(save());
    expect(stored()!.run.thief).toEqual({ act: 2, at: 120, met: true });
    // Read back as the save reads it; a roll that makes no sense is dropped, never the run.
    const kept = stored()!;
    expect(readSavedRun(JSON.parse(JSON.stringify(kept)), 'sorceress')?.run.thief).toEqual({ act: 2, at: 120, met: true });
    for (const thief of [{ act: 5, at: 1 }, { act: 1, at: -1 }, { act: 1, at: 1, met: 'yes' }, 'soon']) {
      const read = readSavedRun({ ...kept, run: { ...kept.run, thief } }, 'sorceress');
      expect(read).not.toBeNull();
      expect(read!.run.thief).toBeUndefined();
    }
  });

  test("the charges her gear has spent are kept as now, past the act's start: CONTINUE refills none (HOR-3570)", () => {
    const { host, runSaver, save, stored } = saver();
    runSaver.actBegan(3, 0);
    expect(stored()!.run.charges).toBeUndefined();
    // Spent mid-act (Game.ts runHost.run reads gearSkills.ts spentCharges): the act's start is kept, the charges as now.
    host.setRun({ ...host.run(), charges: { 'charge:frostNova:8': 2 } });
    expect(runSaver.checkpoint()).toBe(true);
    writeSave(save());
    expect(stored()!.run.charges).toEqual({ 'charge:frostNova:8': 2 });
    const kept = stored()!;
    expect(readSavedRun(JSON.parse(JSON.stringify(kept)), 'sorceress')?.run.charges).toEqual({ 'charge:frostNova:8': 2 });
    // Spent charges that make no sense are dropped, never the run.
    for (const charges of [{ 'proc:hit:frostNova:8': 2 }, { 'charge:frostNova:8': -1 }, { 'charge:frostNova:8': 1.5 }, {}, 'all']) {
      const read = readSavedRun({ ...kept, run: { ...kept.run, charges } }, 'sorceress');
      expect(read).not.toBeNull();
      expect(read!.run.charges).toBeUndefined();
    }
    // A hero kept past Baal starts her next run's charges full.
    expect(takeSnapshot(host).run.charges).toBeUndefined();
  });

  test('death or Baal ends it', () => {
    const { runSaver, save } = saver();
    runSaver.actBegan(5, 0);
    runSaver.ended('sorceress');
    expect(savedRun(save(), 'sorceress')).toBeNull();
    expect(save().heroes).toBeUndefined();
    // Nothing more is saved into an ended run.
    runSaver.chestOpened();
    expect(save().heroes).toBeUndefined();
  });

  test("one per hero: another hero's run stays", () => {
    const { runSaver, save } = saver();
    runSaver.actBegan(3, 0);
    const other = { ...savedRun(save(), 'sorceress')!, cls: 'amazon' as ClassName };
    keepRun(save(), other);
    runSaver.started('sorceress', false);
    expect(Object.keys(save().heroes!)).toEqual(['amazon']);
  });

  test("the act's start is kept (HOR-2276): a chest carried in is the saved run's until opened, and opened it's the hero's", () => {
    const { host, runSaver, save } = saver();
    const { world, build } = host;
    // As the act begins: the act boss's chest, two level-ups, and the gold the run has so far.
    runSaver.actBegan(4, 1);
    const atStart = savedRun(save(), 'sorceress')!;
    expect(atStart.run).toMatchObject({ pendingChests: [true], pendingLevelUps: 2 });
    // The chest opens (its gold into the run's): the saved run has it opened from the next checkpoint, its gift in her
    // build (it can't be given twice, nor lost), and before then still holds it (no gold of it is banked until a
    // checkpoint, Game.bankHidden).
    const chest = host.run().pendingChests.shift()!;
    const goldBefore = world.gold;
    openChest(build, world, chest);
    expect(world.gold).toBeGreaterThan(goldBefore);
    runSaver.chestOpened();
    expect(savedRun(save(), 'sorceress')!.run.pendingChests).toEqual([true]);
    expect(runSaver.checkpoint()).toBe(true);
    const opened = savedRun(save(), 'sorceress')!;
    expect(opened.run.pendingChests).toEqual([]);
    expect(opened.build.history.length).toBeGreaterThanOrEqual(atStart.build.history.length);
    // A level-up taken, a level gained, a chest the act itself gave: none of it is kept. CONTINUE starts the act over as
    // it began, its level-ups owed again, and what she gains in it is at stake until its end, as a death's is.
    host.setRun({ ...host.run(), pendingLevelUps: 1 });
    host.run().pendingChests.push(false);
    gainLevel(host);
    expect(runSaver.checkpoint()).toBe(false);
    const now = savedRun(save(), 'sorceress')!;
    expect(now.run.pendingChests).toEqual([]);
    expect(now.run.pendingLevelUps).toBe(2);
    expect(now.run.level).toBe(atStart.run.level);
    // The saved run keeps its act's start time all the while: CONTINUE starts the act over.
    expect(now.time).toBe(atStart.time);
    expect(now.act).toBe(4);
  });

  test('gold is counted once: banked as the run leaves, the resumed run starts with none', async () => {
    const { host, runSaver, save } = saver({ gold: 100 });
    host.world.gold = 777;
    runSaver.actBegan(4, 1);
    // The carried chest opens and gives gold; the Esc menu checkpoints the run (Game.pause, HOR-765), and Save and Exit
    // banks the run's (Game.bankGold).
    openChest(host.build, host.world, host.run().pendingChests.shift()!);
    runSaver.chestOpened();
    runSaver.checkpoint();
    const s = save();
    s.gold += Math.floor(host.world.gold);
    const banked = s.gold;
    writeSave(s);
    // CONTINUE, then death right away: the run banks only what it found since (none).
    const { host: again } = fakeGame('sorceress');
    await restoreRun(again, savedRun(loadSave('sorceress'), 'sorceress')!);
    expect(again.world.gold).toBe(0);
    expect(again.run().pendingChests).toEqual([]);
    expect(loadSave('sorceress').gold + Math.floor(again.world.gold)).toBe(banked);
  });
});

describe("the run's gold as the page hides (RunGold, HOR-322)", () => {
  /** A save in localStorage with Charsi's stock and gamble for the sorceress, and a run's purse under way. */
  function purse(gold = 100) {
    seedRandom(7);
    const save = emptySave({ gold, bestTimes: { normal: 600, nightmare: 0, hell: 0 } });
    restock(save, 'sorceress', 'normal', 10);
    writeSave(save);
    const world = { gold: 0 };
    const run = new RunGold();
    run.started();
    return { save, world, run, stored: () => loadSave('sorceress') };
  }

  test('hidden, the run banks its gold at once and keeps playing; its end banks only the rest: all of it, once', () => {
    const { save, world, run, stored } = purse(100);
    world.gold = 250;
    expect(run.hidden(save, world)).toBe(250);
    // Banked and written as the page hides: a tab closed now keeps it.
    expect(stored().gold).toBe(350);
    // The run's gold is left as it is (HOR-7457): the world's checksum reads it, and a replay never hides.
    expect(world.gold).toBe(250);
    // Back: the run goes on, and the HUD still shows all it found.
    expect(run.found(world)).toBe(250);
    world.gold += 40;
    expect(run.found(world)).toBe(290);
    // Death (Game.bankGold): the summary's +gold is the whole run's, and the bank has each coin once.
    expect(run.ended(save, world)).toBe(290);
    writeSave(save);
    expect(stored().gold).toBe(100 + 290);
  });

  test('hidden and back again and again, fractions of a coin and all: the bank ends with what was found, once', () => {
    const { save, world, run, stored } = purse(0);
    let found = 0;
    for (let i = 0; i < 50; i++) {
      // Gold Find makes fractions of a coin (Game: value × goldGain).
      const drop = 3.7 * (i % 4);
      world.gold += drop;
      found += drop;
      if (i % 3 === 0) run.hidden(save, world);
      // A second hide with nothing new banks nothing (visibilitychange, then pagehide as the tab closes).
      if (i % 3 === 0) expect(run.hidden(save, world)).toBe(0);
      expect(run.found(world)).toBe(Math.floor(found + 1e-9));
    }
    const total = run.ended(save, world);
    writeSave(save);
    expect(total).toBe(Math.floor(found + 1e-9));
    expect(stored().gold).toBe(total);
  });

  test("the inventory's gold box carries the run's gold: piles and AUTO SELL move it as a sale from the inventory does (HOR-4345)", () => {
    const { save, world, run } = purse(100);
    const ring = () => makeUnique(uniqueList().find((u) => u.name === 'The Stone of Jordan')!, 60, 80);
    // A pile picked up (pickups.ts collect) and AUTO SELL's sale (Game.autoSell, soldOff) pay the run's gold.
    world.gold += 37.5;
    const auto = soldOff(save, 'sorceress', ring());
    world.gold += auto;
    expect(save.gold).toBe(100);
    expect(run.carried(save, world)).toBe(100 + Math.floor(37.5 + auto));
    // A sale from the inventory (sellTo) pays the bank at once; the box shows both.
    const sold = sellTo(save, 'sorceress', ring());
    expect(run.carried(save, world)).toBe(100 + sold + Math.floor(37.5 + auto));
    // Hidden, or at Charsi's after Baal: banked, and the box doesn't move.
    const before = run.carried(save, world);
    run.hidden(save, world);
    expect(run.carried(save, world)).toBe(before);
    world.gold += 12;
    // The run's end banks the rest: the bank is what the box showed.
    const carried = run.carried(save, world);
    run.ended(save, world);
    expect(save.gold).toBe(carried);
    // Between runs the box is the bank alone, whatever a finished world still holds.
    expect(run.carried(save, { gold: 50 })).toBe(save.gold);
    expect(run.carried(save, null)).toBe(save.gold);
  });

  test('outside a run a hide banks nothing: before it starts, and once its end has banked it', () => {
    const save = emptySave({ gold: 5 });
    writeSave(save);
    const before = localStorage.getItem(KEY);
    const run = new RunGold();
    const world = { gold: 99 };
    // The menu, the campfire, Charsi's between runs: no run yet.
    expect(run.hidden(save, world)).toBe(0);
    expect(run.ended(save, world)).toBe(0);
    expect(save.gold).toBe(5);
    expect(world.gold).toBe(99);
    expect(localStorage.getItem(KEY)).toBe(before);
    // The death screen: the run is banked already, its world still holding its gold.
    run.started();
    expect(run.ended(save, world)).toBe(99);
    expect(save.gold).toBe(104);
    writeSave(save);
    expect(run.hidden(save, world)).toBe(0);
    expect(run.ended(save, world)).toBe(0);
    expect(save.gold).toBe(104);
    expect(loadSave('sorceress').gold).toBe(104);
    // A new run starts with nothing banked.
    run.started();
    world.gold = 0;
    expect(run.found(world)).toBe(0);
  });

  test("hiding is no reroll: Charsi's stock and gamble stay, and no best time is set", () => {
    const { save, world, run, stored } = purse(0);
    const stock = JSON.stringify(save.stockByClass);
    const gamble = JSON.stringify(save.gambleByClass);
    for (let i = 0; i < 10; i++) {
      world.gold += 50;
      run.hidden(save, world);
    }
    expect(save.gold).toBe(500);
    expect(JSON.stringify(save.stockByClass)).toBe(stock);
    expect(JSON.stringify(save.gambleByClass)).toBe(gamble);
    expect(JSON.stringify(stored().stockByClass)).toBe(stock);
    expect(JSON.stringify(stored().gambleByClass)).toBe(gamble);
    expect(stored().bestTimes).toEqual({ normal: 600, nightmare: 0, hell: 0 });
  });

  test('a tab closed mid-act keeps the gold, and CONTINUE pays none of it again', async () => {
    seedRandom(5);
    const { host } = playTo('sorceress', 20);
    host.world.player.revives = 0;
    const save = emptySave({ gold: 100 });
    writeSave(save);
    const runSaver = new RunSaver(() => save, host);
    const run = new RunGold();
    run.started();
    host.world.gold = 777;
    runSaver.actBegan(4, 1);
    // The carried chest opens, with its gold; then the tab is hidden and closed, the run never banked by its end.
    openChest(host.build, host.world, host.run().pendingChests.shift()!);
    runSaver.chestOpened();
    const found = Math.floor(host.world.gold);
    expect(found).toBeGreaterThan(777);
    // Game.bankHidden: the run checkpointed before its gold is banked (HOR-765).
    runSaver.checkpoint();
    run.hidden(save, host.world);
    expect(loadSave('sorceress').gold).toBe(100 + found);
    // Reopened: CONTINUE starts with no gold, the chest already opened; death right away banks nothing more.
    const { host: again } = fakeGame('sorceress');
    await restoreRun(again, savedRun(loadSave('sorceress'), 'sorceress')!);
    expect(again.world.gold).toBe(0);
    expect(again.run().pendingChests).toEqual([]);
    const resumed = loadSave('sorceress');
    const next = new RunGold();
    next.started();
    expect(next.ended(resumed, again.world)).toBe(0);
    expect(resumed.gold).toBe(100 + found);
  });
});

describe('a continued run saved (HOR-375)', () => {
  test("Act I of a continued difficulty, its slots and when it went on past Baal come back as they were", () => {
    const run = sorceressRun();
    const continued = { ...run, act: 1, difficulty: 'nightmare' as const, run: { ...run.run, continuedAt: 1900, pastBaal: 1 }, build: { ...run.build, slots: 8 } };
    expect(readSavedRun(JSON.parse(JSON.stringify(continued)), 'sorceress')).toEqual(continued);
    // One past the slots it has, or a pastBaal without its continuedAt, isn't one the game wrote. A 3, which a Hell
    // hero's Nightmare replay gone on into Hell wrote before HOR-3128, is read as 2; past it isn't one.
    expect(readSavedRun({ ...continued, run: { ...continued.run, pastBaal: 3 } }, 'sorceress')?.run.pastBaal).toBe(2);
    expect(readSavedRun({ ...continued, run: { ...continued.run, pastBaal: 4 } }, 'sorceress')).toBeNull();
    expect(readSavedRun({ ...continued, run: { ...run.run, pastBaal: 1 } }, 'sorceress')).toBeNull();
  });

  test('CONTINUE into any saved act, Act I too, keeps the act one of ACTS while the frames draw the load (HOR-552)', async () => {
    const run = sorceressRun();
    for (const act of [1, 2, 3, 4, 5]) {
      const continued: SavedRun = { ...run, act, difficulty: 'hell', run: { ...run.run, continuedAt: 1900, pastBaal: 2 }, build: { ...run.build, slots: 10 } };
      const { host, travels } = fakeGame('sorceress', 'hell');
      // What Game.render's HUD reads each frame as the run loads behind the veil: Act ${ACTS[act].numeral}.
      const drawn: (string | undefined)[] = [];
      const frame = () => drawn.push(ACTS[host.world.act]?.numeral);
      host.loadSkillArt = async () => void frame();
      const travel = host.travel;
      host.travel = (to, into) => (frame(), travel(to, into));
      const result = await restoreRun(host, continued);
      frame();
      expect(drawn, `Act ${act}`).toEqual([ACTS[act - 1].numeral, ACTS[act - 1].numeral, ACTS[act - 1].numeral]);
      expect(result.act).toBe(act);
      expect(travels).toEqual([act - 1]);
    }
  });
});

describe('a fresh Nightmare or Hell run saved (HOR-467)', () => {
  test("keeps its difficulty's slots through the save, a save code and CONTINUE: 10/10 for a fresh Hell run", async () => {
    seedRandom(5);
    const { host: was } = playTo('sorceress', 25, 'hell');
    expect([skillSlots(was.build), passiveSlots(was.build)]).toEqual([10, 10]);
    // More skills than Normal's 6: the save has to keep the count to take them back.
    expect(was.build.skills.length).toBeGreaterThan(6);
    // No Resurrect bought at Charsi's, for the save code.
    was.world.player.revives = 0;
    const saved: SavedRun = JSON.parse(JSON.stringify(captureRun(was)));
    expect(saved).toMatchObject({ difficulty: 'hell', build: { slots: 10 } });
    const read = readSavedRun(saved, 'sorceress')!;
    expect(read.build.slots).toBe(10);
    const coded = (await readSaveCode(await saveCode(v9({ unlocked: { sorceress: 'hell' }, runs: { sorceress: saved } })))) as { save: Save };
    expect(savedRun(coded.save, 'sorceress')?.build.slots).toBe(10);
    const { host: now } = fakeGame('sorceress', 'hell');
    await restoreRun(now, read);
    expect([skillSlots(now.build), passiveSlots(now.build)]).toEqual([10, 10]);
    expect(now.build.skills).toEqual(was.build.skills.map((s) => ({ ...s, cooldown: 0 })));
  });

  test("one saved before a fresh run started with them comes back with its difficulty's", async () => {
    for (const [difficulty, slots, written] of [['nightmare', 8, undefined], ['hell', 10, undefined], ['hell', 10, 8]] as const) {
      seedRandom(9);
      const { host: was } = playTo('sorceress', 12, 'normal');
      // A pre-HOR-467 save: a fresh run's 6 (no slots written), or a fresh Nightmare run's 8 continued into Hell.
      const old: SavedRun = { ...JSON.parse(JSON.stringify(captureRun(was))), difficulty };
      if (written) old.build.slots = written;
      const read = readSavedRun(old, 'sorceress')!;
      expect(read, difficulty).not.toBeNull();
      const { host: now } = fakeGame('sorceress', difficulty);
      await restoreRun(now, read);
      expect([skillSlots(now.build), passiveSlots(now.build)], `${difficulty} ${written}`).toEqual([slots, slots]);
    }
  });
});

describe('reading a saved run', () => {
  const base = () => sorceressRun();
  /** `base` with `path` (dot-separated) set to `value`. */
  const withValue = (path: string, value: unknown) => {
    const run = base() as unknown as Record<string, unknown>;
    const keys = path.split('.');
    let at: Record<string, unknown> = run;
    for (const key of keys.slice(0, -1)) at = at[key] as Record<string, unknown>;
    at[keys[keys.length - 1]] = value;
    return run;
  };
  const valid = () => base();

  test('refused: anything this version would not have written', () => {
    const bad: [string, unknown][] = [
      ['version', 2],
      ['version', '1'],
      ['cls', 'amazon'],
      ['cls', '__proto__'],
      ['difficulty', 'inferno'],
      ['difficulty', 'constructor'],
      ['act', 0],
      ['act', 6],
      ['act', 2.5],
      ['act', '3'],
      ['time', -1],
      ['time', 1e12],
      ['time', null],
      ['run', null],
      ['run.level', 0],
      ['run.level', 100],
      ['run.xp', -1],
      ['run.xp', 1e9],
      ['run.pendingLevelUps', -1],
      ['run.pendingLevelUps', 1.5],
      ['run.pendingChests', [1]],
      ['run.pendingChests', Array.from({ length: 1000 }, () => true)],
      ['run.pendingChests', { length: 1 }],
      ['run.buildFullAt', 'soon'],
      // A continued run's (HOR-375): when its difficulty began and how often it went on past Baal, both or neither.
      ['run.continuedAt', 1800],
      ['run.continuedAt', -1],
      ['build.slots', 7],
      ['build.slots', 12],
      ['build.slots', 6],
      ['build.slots', '8'],
      ['build', []],
      ['build.level', 99],
      ['build.skills', 'fireBolt'],
      ['build.skills', [{ id: 'whirlwind', level: 1, cooldown: 0 }]],
      ['build.skills', [{ id: 'constructor', level: 1, cooldown: 0 }]],
      ['build.skills', [{ id: '__proto__', level: 1, cooldown: 0 }]],
      ['build.skills.0.rested', 'yes'],
      ['build.skills', [{ id: 'fireBolt', level: 999, cooldown: 0 }]],
      ['build.skills', [{ id: 'fireBolt', level: 1, cooldown: 1e9 }]],
      ['build.skills', [{ id: 'fireBolt', level: 1, cooldown: '0' }]],
      ['build.skills', [{ id: 'fireBolt', level: 1, cooldown: 0, banked: -2 }]],
      ['build.skills', [{ id: 'fireBolt', level: 1, cooldown: 0 }, { id: 'fireBolt', level: 1, cooldown: 0 }]],
      ['build.skills', Array.from({ length: 50 }, () => ({ id: 'fireBolt', level: 1, cooldown: 0 }))],
      ['build.passives', { berserk: 1 }],
      ['build.passives', { toString: 1 }],
      ['build.passives', null],
      ['build.passives', []],
      ['build.banished', ['skill:whirlwind']],
      ['build.banished', ['<img src=x onerror=alert(1)>']],
      ['build.banished', ['gold', 'gold']],
      ['build.banished', 'gold'],
      ['build.attributes', { strength: 0, dexterity: 0, vitality: 0 }],
      ['build.attributes', { strength: 3, dexterity: 0, vitality: 0, energy: 0 }],
      ['build.attributes', { strength: 0, dexterity: 0, vitality: 0, energy: 0, luck: 5 }],
      ['build.attributes', { strength: 1e6, dexterity: 0, vitality: 0, energy: 0 }],
      ['build.trees', [0, 0]],
      ['build.trees', [9, 0, 0]],
      ['build.rerolls', -1],
      ['build.skips', 1000],
      ['build.banishes', '2'],
      ['build.history', ['level', 'passive:berserk']],
      ['build.history', ['jump']],
      ['build.history', 'level'],
      ['build.history', Array.from({ length: 5000 }, () => 'level')],
      ['hero', null],
      ['hero.revives', -1],
      ['hero.revives', 50],
      ['world.kills', -5],
      ['world.kills', 1.5],
      ['world.belt', { rows: 9, columns: [[], [], [], []] }],
      ['world.belt', { rows: 2, columns: [[], [], []] }],
      ['world.belt', { rows: 2, columns: [['potion', 'potion', 'potion'], [], [], []] }],
      ['world.belt', { rows: 2, columns: [['poison'], [], [], []] }],
      ['world.belt', { rows: 2, columns: [['potion', 'rejuvenation'], [], [], []] }],
      ['world.belt', 'full'],
    ];
    expect(readSavedRun(valid(), 'sorceress')).not.toBeNull();
    for (const [path, value] of bad) expect(readSavedRun(withValue(path, value), 'sorceress'), `${path}: ${JSON.stringify(value)?.slice(0, 60)}`).toBeNull();
    for (const raw of [null, undefined, 0, 'run', [], [valid()], Object.create(null)]) expect(readSavedRun(raw, 'sorceress')).toBeNull();
    // Another class's run, or one under a class with no kit.
    expect(readSavedRun(valid(), 'amazon')).toBeNull();
    expect(readSavedRun({ ...valid(), cls: 'cowKing' }, 'cowKing' as ClassName)).toBeNull();
  });

  test('read as the game writes it: a sorceress saved as Act II began, her cooldowns run below zero', () => {
    const written = {
      version: 1,
      cls: 'sorceress',
      difficulty: 'normal',
      act: 2,
      time: 1.2500000000000004,
      run: { xp: 13, level: 11, pendingLevelUps: 0, pendingChests: [], buildFullAt: null },
      build: {
        level: 11,
        skills: [
          { id: 'fireBolt', level: 3, cooldown: -1.2500000000000004 },
          { id: 'iceBolt', level: 2, cooldown: -0.8500000000000002 },
          { id: 'frostNova', level: 2, cooldown: -0.7500000000000001 },
        ],
        passives: { warmth: 3, replenish: 1 },
        banished: [],
        attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 },
        trees: [0, 0, 0],
        rerolls: 2,
        skips: 2,
        banishes: 2,
        history: [...Array(10).fill('level'), 'passive:warmth', 'passive:warmth', 'passive:replenish', 'passive:warmth'],
      },
      hero: { revives: 0 },
      world: { kills: 0, belt: { rows: 1, columns: [[], [], [], []] } },
    };
    const read = readSavedRun(written, 'sorceress');
    expect(read?.build.skills.map((s) => s.cooldown)).toEqual([0, 0, 0]);
    expect(read).toMatchObject({ act: 2, run: { level: 11 }, build: { passives: { warmth: 3, replenish: 1 } } });
  });

  // HOR-420: a run starts with no skill, and one saved before holds the class's old starting skill.
  test('a build of no skill reads, and so does one holding the old starting skill, and restores', async () => {
    expect(readSavedRun(withValue('build.skills', []), 'sorceress')?.build.skills).toEqual([]);
    const paladin = {
      version: 1,
      cls: 'paladin',
      difficulty: 'normal',
      act: 2,
      time: 300,
      run: { xp: 13, level: 10, pendingLevelUps: 1, pendingChests: [], buildFullAt: null },
      build: {
        level: 10,
        // Blessed Hammer from level 1, as every Paladin's run started before.
        skills: [{ id: 'blessedHammer', level: 4, cooldown: 0 }, { id: 'holyBolt', level: 2, cooldown: 0 }],
        passives: { vitality: 2 },
        banished: [],
        attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 },
        trees: [0, 0, 0],
        rerolls: 2,
        skips: 2,
        banishes: 2,
        history: [...Array(9).fill('level'), 'passive:vitality', 'passive:vitality'],
      },
      hero: { revives: 0 },
      world: { kills: 900, belt: { rows: 1, columns: [[], [], [], []] } },
    };
    const read = readSavedRun(JSON.parse(JSON.stringify(paladin)), 'paladin')!;
    expect(read.build.skills.map((s) => [s.id, s.level])).toEqual([
      ['blessedHammer', 4],
      ['holyBolt', 2],
    ]);
    const { host, travels } = fakeGame('paladin');
    await restoreRun(host, read);
    expect(travels).toEqual([1]);
    expect(host.build.skills.map((s) => [s.id, s.level])).toEqual([
      ['blessedHammer', 4],
      ['holyBolt', 2],
    ]);
    expect(host.world.player.level).toBe(10);
    // It levels on, open from level 1 as the first card's exception (classes/reqLevels.ts FIRST_CARD_EXCEPTIONS).
    expect(rollChoices(host.build, 1000).some((c) => c.type === 'skill' && c.id === 'blessedHammer' && c.level === 5)).toBe(true);
  });

  test('a rested skill stays rested (HOR-373); one not rested reads without the flag', () => {
    const read = readSavedRun(withValue('build.skills.1.rested', true), 'sorceress');
    expect(read?.build.skills.map((s) => !!s.rested)).toEqual(read?.build.skills.map((_, i) => i === 1));
    expect(read?.build.skills[0]).not.toHaveProperty('rested');
    expect(readSavedRun(withValue('build.skills.1.rested', false), 'sorceress')?.build.skills[1]).not.toHaveProperty('rested');
  });

  test('refused: a build its history could not have made', () => {
    const run = valid();
    // A level without its step, a passive level without its pick, a tree point without its pick.
    expect(readSavedRun({ ...run, run: { ...run.run, level: run.run.level + 1 }, build: { ...run.build, level: run.build.level + 1 } }, 'sorceress')).toBeNull();
    const passive = Object.keys(run.build.passives)[0] as keyof typeof run.build.passives;
    expect(readSavedRun({ ...run, build: { ...run.build, passives: { ...run.build.passives, [passive]: run.build.passives[passive]! + 1 } } }, 'sorceress')).toBeNull();
    expect(readSavedRun({ ...run, build: { ...run.build, history: [...run.build.history, 'tree:1'] } }, 'sorceress')).toBeNull();
  });

  test('a clean copy: no extra key survives, and no prototype is touched', () => {
    const text = JSON.stringify({ ...valid(), gear: { weapon: { base: 'Phase Blade' } }, gold: 1e9 })
      .replace('"version"', '"__proto__":{"polluted":true},"version"')
      .replace('"level"', '"__proto__":{"polluted":true},"level"');
    const read = readSavedRun(JSON.parse(text), 'sorceress')!;
    expect(read).not.toBeNull();
    expect(Object.keys(read).sort()).toEqual(['act', 'build', 'cls', 'difficulty', 'hero', 'run', 'time', 'version', 'world']);
    expect(Object.keys(read.run).sort()).toEqual(['buildFullAt', 'level', 'pendingChests', 'pendingLevelUps', 'xp']);
    expect(Object.getPrototypeOf(read)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    // A passive record with an own "__proto__" key is refused outright.
    const passives = JSON.parse(JSON.stringify(valid()).replace('"passives":{', '"passives":{"__proto__":{"polluted":true},'));
    expect(readSavedRun(passives, 'sorceress')).toBeNull();
  });

  test('never throws, whatever is put where', () => {
    seedRandom(99);
    const junk: unknown[] = [null, true, -1, 0, 1e308, -1e308, 'x', '', [], {}, [null], { length: 3 }, '__proto__', 'constructor', [1, 2, 3], { toString: 1 }];
    const paths = ['version', 'cls', 'difficulty', 'act', 'time', 'run', 'run.xp', 'run.level', 'run.pendingChests', 'build', 'build.skills', 'build.passives',
      'build.banished', 'build.attributes', 'build.trees', 'build.history', 'hero', 'hero.revives', 'world', 'world.kills', 'world.belt'];
    for (let i = 0; i < 400; i++) {
      const raw = withValue(paths[Math.floor(simRandom() * paths.length)], junk[Math.floor(simRandom() * junk.length)]);
      let read: SavedRun | null = null;
      expect(() => (read = readSavedRun(raw, 'sorceress'))).not.toThrow();
      // Whatever it accepts reads back the same: a run this version could have written.
      if (read) expect(readSavedRun(JSON.parse(JSON.stringify(read)), 'sorceress')).toEqual(read);
    }
  });
});

describe('the save keeps one per hero', () => {
  const store = (raw: unknown) => localStorage.setItem(KEY, JSON.stringify(raw));

  test('a stored save keeps the runs that make sense and drops the rest, without a crash', () => {
    const run = sorceressRun();
    store(v9({ runs: { sorceress: run } }));
    expect(savedRun(loadSave('sorceress'), 'sorceress')).toEqual(run);
    // A hostile one is dropped, the other hero's kept.
    store({ ...v9(), runs: { sorceress: { ...run, act: 99 }, amazon: run, __proto__: run } });
    expect(loadSave('sorceress').heroes).toBeUndefined();
    store({ ...v9(), runs: 'everything' });
    expect(loadSave('sorceress').heroes).toBeUndefined();
    // On a difficulty the hero hasn't opened, or with more revives than Charsi sold it.
    store(v9({ runs: { sorceress: { ...run, difficulty: 'hell' } } }));
    expect(loadSave('sorceress').heroes).toBeUndefined();
    store(v9({ unlocked: { sorceress: 'hell' }, runs: { sorceress: { ...run, difficulty: 'hell' } } }));
    expect(savedRun(loadSave('sorceress'), 'sorceress')?.difficulty).toBe('hell');
    store(v9({ runs: { sorceress: { ...run, hero: { revives: 2 } } } }));
    expect(loadSave('sorceress').heroes).toBeUndefined();
    store(v9({ ranks: { resurrect: 2 }, runs: { sorceress: { ...run, hero: { revives: 2 } } } }));
    expect(savedRun(loadSave('sorceress'), 'sorceress')?.hero.revives).toBe(2);
  });
});

describe('save codes', () => {
  const code = (raw: unknown) => saveCode(raw as Save);
  /** A code of `text` as it stands, for what JSON.stringify can't write (1e999 is Infinity to JSON.parse). */
  async function codeOfText(text: string) {
    const deflated = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate'));
    const bytes = new Uint8Array(await new Response(deflated).arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return `D2S1:${btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
  }
  const error = async (raw: unknown) => {
    const result = await readSaveCode(await code(raw));
    return 'error' in result ? result.error : null;
  };

  test('a code carries the runs, and one from before HOR-314 has none', async () => {
    const run = sorceressRun();
    const read = (await readSaveCode(await code(v9({ runs: { sorceress: run } })))) as { save: Save };
    expect(savedRun(read.save, 'sorceress')).toEqual(run);
    const old = (await readSaveCode(await code(emptySave()))) as { save: Save };
    expect(old.save.heroes).toBeUndefined();
  });

  test("refused with the usual message: a runs field this version wouldn't have written", async () => {
    const run = sorceressRun();
    const withRuns = (runs: unknown) => ({ ...v9(), runs });
    for (const runs of ['sorceress', [run], { wizard: run }, { sorceress: run, extra: 1 }]) {
      expect(await error(withRuns(runs)), JSON.stringify(runs).slice(0, 80)).toBe(NOT_A_SAVE);
    }
    // Another build's run may not be this one's (HOR-871): it's left behind, and the rest of the save comes over.
    for (const runs of [
      { amazon: run },
      { sorceress: { ...run, act: 7 } },
      { sorceress: { ...run, difficulty: 'nightmare' } },
      { sorceress: { ...run, hero: { revives: 1 } } },
      { sorceress: { ...run, build: { ...run.build, skills: [{ id: 'blizzard', level: 99, cooldown: 0 }] } } },
      { sorceress: { ...run, build: { ...run.build, history: [...run.build.history, 'passive:berserk'] } } },
      { sorceress: null },
    ]) {
      const read = await readSaveCode(await code({ ...withRuns(runs), gold: 1234 }));
      expect(read, JSON.stringify(runs).slice(0, 80)).toHaveProperty('save.gold', 1234);
      expect((read as { save: Save }).save.heroes, JSON.stringify(runs).slice(0, 80)).toBeUndefined();
    }
    // A "__proto__" class key, as JSON.parse makes one.
    const proto = JSON.stringify(withRuns({ sorceress: run })).replace('"runs":{', '"runs":{"__proto__":{"polluted":true},');
    expect(await readSaveCode(await codeOfText(proto))).toEqual({ error: NOT_A_SAVE });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    // Infinity and NaN-like numbers, which JSON.stringify can't write but a code's text can: the run is left behind.
    for (const [from, to] of [
      ['"time":1500', '"time":1e999'],
      ['"kills":4321', '"kills":-1e999'],
      ['"xp":3', '"xp":1e999'],
    ]) {
      const text = JSON.stringify(withRuns({ sorceress: run })).replace(from, to);
      expect(text).toContain(to);
      const read = (await readSaveCode(await codeOfText(text))) as { save: Save };
      expect(read.save.heroes, to).toBeUndefined();
    }
  });

  test("a run's extra keys don't reach the game: no gear or gold rides in on one", async () => {
    const run = sorceressRun();
    const raw = { ...v9(), runs: { sorceress: { ...run, gear: { equipped: { weapon: { base: 'Phase Blade' } } }, gold: 1e9, world: { ...run.world, gold: 1e9 } } } };
    const read = (await readSaveCode(await code(raw))) as { save: Save };
    expect(savedRun(read.save, 'sorceress')).toEqual(run);
    expect(read.save.gold).toBe(0);
    expect(JSON.stringify(read.save)).not.toContain('Phase Blade');
  });
});

describe("a lost display's reload goes back into the run (HOR-197)", () => {
  /** This tab's sessionStorage, in memory. */
  function stubSession() {
    const items = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, String(value)),
      removeItem: (key: string) => void items.delete(key),
    });
    return items;
  }

  test('the hero marked before the reload is read back once, as the page loads', () => {
    const items = stubSession();
    expect(takeContinueAfterReload()).toBeNull();
    continueAfterReload('sorceress');
    expect(takeContinueAfterReload()?.id).toBe('sorceress');
    // Once only: a later reload (F5 at the title) is a plain one.
    expect(takeContinueAfterReload()).toBeNull();
    expect(items.size).toBe(0);
  });

  test('anything else in its place is no hero, and is cleared', () => {
    const items = stubSession();
    for (const value of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'diablo', 'Sorceress', '', ' sorceress', '{"cls":"sorceress"}']) {
      items.set('d2s:continue-after-reload', value);
      expect(takeContinueAfterReload(), value).toBeNull();
      expect(items.size, value).toBe(0);
    }
    // Nor does kitFor take a prototype's key for a class (?class=constructor, a forged save's class).
    for (const id of ['constructor', '__proto__', 'toString', 'valueOf']) expect(kitFor(id), id).toBeNull();
  });

  test('without session storage (blocked, a private window) the reload goes to the title, and nothing throws', () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.stubGlobal('sessionStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
    expect(() => continueAfterReload('sorceress')).not.toThrow();
    expect(takeContinueAfterReload()).toBeNull();
  });

  test('only a run under way has one to go back into: started, and not yet ended or left', () => {
    const purse = new RunGold();
    expect(purse.running).toBe(false);
    purse.started();
    expect(purse.running).toBe(true);
    purse.ended(emptySave(), { gold: 0 });
    expect(purse.running).toBe(false);
  });
});

describe('a killed tab resumes as the act began, as Save and Exit does (HOR-765, HOR-2276)', () => {
  /** A sorceress's run under a RunSaver and a purse, as Game keeps them, its save in localStorage. */
  function run(gold = 100) {
    seedRandom(5);
    const game = playTo('sorceress', 20);
    game.host.world.player.revives = 0;
    const save = emptySave({ gold });
    writeSave(save);
    const runSaver = new RunSaver(() => save, game.host);
    const purse = new RunGold();
    purse.started();
    const stored = () => savedRun(loadSave('sorceress'), 'sorceress') ?? null;
    /** Game.bankHidden: the run checkpointed, then its gold banked, all written at once. */
    const hide = () => {
      runSaver.checkpoint();
      if (!purse.hidden(save, game.host.world)) writeSave(save, true);
    };
    return { ...game, save, runSaver, purse, stored, hide };
  }

  /** A page and its window as onPageHidden hears them, without a browser. */
  function page() {
    const doc = Object.assign(new EventTarget(), { hidden: false });
    const win = new EventTarget();
    const heard: boolean[] = [];
    onPageHidden(doc as unknown as Document, win as unknown as Window, (closing) => heard.push(closing));
    return { doc, win, heard };
  }

  test('the save hooks fire as the page is hidden and as it goes, not as it comes back', () => {
    const { doc, win, heard } = page();
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(heard).toEqual([]);
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(heard).toEqual([false]);
    win.dispatchEvent(new Event('pagehide'));
    expect(heard).toEqual([false, true]);
  });

  test("hidden mid-act, the act's start is written at once and the gold banked, before any frame more: the act's gains at stake (HOR-2276)", () => {
    const { host, runSaver, stored, hide } = run();
    runSaver.actBegan(4, 0);
    const begun = { level: host.run().level, xp: host.run().xp, kills: host.world.kills };
    const { doc, heard } = page();
    for (let i = 0; i < 4; i++) gainLevel(host);
    host.run().xp = 7;
    host.world.kills += 250;
    host.world.gold = 321;
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(heard).toEqual([false]);
    hide();
    // As a tab killed now finds it: the hero as the act began, as Save and Exit would keep her; the gold in the bank.
    const saved = stored()!;
    expect(saved).toMatchObject({ act: 4, run: { level: begun.level, xp: begun.xp }, world: { kills: begun.kills } });
    expect(loadSave('sorceress').gold).toBe(421);
  });

  test('the periodic checkpoint writes every CHECKPOINT_EVERY seconds of play, and only what changed: a carried chest opened', () => {
    const { host, runSaver, stored } = run();
    runSaver.actBegan(3, 1);
    const writes = vi.spyOn(localStorage, 'setItem');
    // Not yet due.
    expect(runSaver.tick(CHECKPOINT_EVERY / 2)).toBe(false);
    // A level gained is the act's, at stake: no change to the saved run.
    const level = stored()!.run.level;
    gainLevel(host);
    expect(runSaver.tick(CHECKPOINT_EVERY / 2)).toBe(false);
    expect(stored()!.run.level).toBe(level);
    expect(writes).toHaveBeenCalledTimes(0);
    // The carried chest opened: a change, written when due.
    openChest(host.build, host.world, host.run().pendingChests.shift()!);
    runSaver.chestOpened();
    expect(runSaver.tick(CHECKPOINT_EVERY)).toBe(true);
    expect(writes).toHaveBeenCalledTimes(1);
    expect(stored()!.run.pendingChests).toEqual([]);
    // Due again, nothing changed: no write.
    expect(runSaver.tick(CHECKPOINT_EVERY)).toBe(false);
    expect(writes).toHaveBeenCalledTimes(1);
    // An ended run writes nothing more.
    runSaver.ended('sorceress');
    expect(runSaver.tick(CHECKPOINT_EVERY)).toBe(false);
  });

  test("a fresh run's Act I keeps nothing, at any level: CONTINUE would be a new run (HOR-2276)", () => {
    const { host, runSaver, save } = fakeGameSaved();
    runSaver.started('sorceress', false);
    expect(runSaver.act).toBe(1);
    host.world.time = 40;
    expect(runSaver.checkpoint()).toBe(false);
    gainLevel(host);
    host.world.time = 77;
    expect(runSaver.checkpoint()).toBe(false);
    expect(savedRun(save, 'sorceress')).toBeNull();
  });

  test('CONTINUE from a mid-act checkpoint puts back the hero as she opened the carried chest, nothing twice: no gold, no chest, no level', async () => {
    const { host, runSaver, stored, hide, save } = run(100);
    host.world.gold = 0;
    runSaver.actBegan(4, 1);
    // Mid-act: the carried chest opened (its gold the run's, its gift the hero's), then four levels, a level-up owed,
    // potions drunk, kills: the act's, at stake.
    openChest(host.build, host.world, host.run().pendingChests.shift()!);
    runSaver.chestOpened();
    const was = { run: { ...host.run() }, kills: host.world.kills, belt: JSON.stringify(host.world.belt), life: host.world.player.maxLife };
    for (let i = 0; i < 4; i++) gainLevel(host);
    host.setRun({ ...host.run(), xp: 12, pendingLevelUps: 1 });
    host.world.kills += 99;
    host.world.belt!.columns[1] = [];
    const found = Math.floor(host.world.gold);
    expect(found).toBeGreaterThan(0);
    // The tab is hidden, then killed: no end banks anything.
    hide();
    // Reopened: CONTINUE.
    const { host: again } = fakeGame('sorceress');
    await restoreRun(again, stored()!);
    expect(again.run()).toEqual({ ...was.run, pendingChests: [] });
    expect(again.world.kills).toBe(was.kills);
    expect(JSON.stringify(again.world.belt)).toBe(was.belt);
    expect(again.world.player.level).toBe(was.run.level);
    expect(again.world.player.maxLife).toBeCloseTo(was.life, 9);
    // Into the act it was in, at its start.
    expect(again.world.act).toBe(3);
    expect(again.world.time).toBe(1500);
    // The chest's gold was banked once, and the resumed run starts with none.
    expect(again.world.gold).toBe(0);
    expect(loadSave('sorceress').gold).toBe(100 + found);
    // Killed again before anything happened: the same run comes back, nothing added.
    const before = JSON.stringify(stored());
    const resumed = new RunSaver(() => save, again);
    resumed.started('sorceress', true);
    resumed.actBegan(4, again.run().pendingChests.length);
    expect(JSON.stringify(stored())).toBe(before);
  });

  test('a killed tab with no hide event resumes from the last checkpoint: what came after is lost, never doubled', async () => {
    const { host, runSaver, stored, save } = run(100);
    host.world.gold = 0;
    runSaver.actBegan(4, 1);
    runSaver.tick(CHECKPOINT_EVERY);
    // The carried chest opens, then the tab dies before a checkpoint or a hide: its gold never reached the bank.
    openChest(host.build, host.world, host.run().pendingChests.shift()!);
    runSaver.chestOpened();
    gainLevel(host);
    // An item picked up writes the save meanwhile (meta.ts), the saved run in it as last checkpointed.
    writeSave(save);
    const { host: again } = fakeGame('sorceress');
    await restoreRun(again, stored()!);
    // The chest is to open again, its gold never banked: paid once in all.
    expect(again.run().pendingChests).toEqual([true]);
    expect(loadSave('sorceress').gold).toBe(100);
    expect(again.run().level).toBe(host.run().level - 1);
  });

  test("the saved run is small: a level 60 hero's is a few KB", () => {
    seedRandom(3);
    const { host } = playTo('necromancer', 59);
    const bytes = JSON.stringify(captureRun(host)).length;
    expect(bytes).toBeLessThan(8_000);
  });
});

/** A fresh run of the sorceress's at Act I's start under a RunSaver, its save in memory. */
function fakeGameSaved() {
  const { host } = fakeGame('sorceress');
  const save = emptySave();
  return { host, save, runSaver: new RunSaver(() => save, host) };
}

describe("an act boss's chest is the hero's once (HOR-1340)", () => {
  /** A sorceress's run as Act II begins under a RunSaver, its save in localStorage, and her history's length. */
  function actTwo() {
    seedRandom(7);
    const game = playTo('sorceress', 20);
    const { host } = game;
    host.world.player.revives = 0;
    host.setRun({ ...host.run(), pendingLevelUps: 0, pendingChests: [] });
    host.world.act = 1;
    host.world.time = host.world.actStart = 600;
    const save = emptySave();
    writeSave(save);
    const runSaver = new RunSaver(() => save, host);
    runSaver.actBegan(2, 0);
    const stored = () => savedRun(loadSave('sorceress'), 'sorceress') ?? null;
    /** Duriel falls 8 minutes in, his chest on the floor by his body (combat.ts). */
    const fall = () => {
      host.world.time = 1080;
      host.world.pickups.push({ kind: 'chest', value: 1, dead: false } as unknown as World['pickups'][number]);
      runSaver.actWon(3);
    };
    /** She walks onto his chest (pickups.ts), and it opens (Game.openNextChest): what it gave the build. */
    const takeChest = () => {
      const chest = host.world.pickups.pop()!;
      chest.dead = true;
      host.run().pendingChests.push(chest.value > 0);
      openChest(host.build, host.world, host.run().pendingChests.shift()!);
      runSaver.chestOpened();
    };
    return { host, save, runSaver, stored, fall, takeChest };
  }

  test('his chest taken, Save and Exit, CONTINUE: on into the next act, him and his chest never again', async () => {
    const { host, save, runSaver, stored, fall, takeChest } = actTwo();
    expect(stored()).toMatchObject({ act: 2, time: 600 });
    fall();
    // Saved past him at once, as his portal would take her: the next act, starting now, his chest still to open.
    expect(stored()).toMatchObject({ act: 3, time: 1080, run: { pendingChests: [true] } });
    takeChest();
    const history = [...host.build.history!];
    // The Esc menu checkpoints her as she stands (Game.pause, HOR-765), and SAVE AND EXIT leaves.
    runSaver.checkpoint();
    writeSave(save);
    const saved = stored()!;
    expect(saved).toMatchObject({ act: 3, time: 1080, run: { pendingChests: [] } });
    // CONTINUE: the run goes into Act III, not back into Act II with Duriel alive and his chest to take again.
    const { host: again, travels } = fakeGame('sorceress');
    await restoreRun(again, saved);
    expect(travels).toEqual([2]);
    expect(again.world.act).toBe(2);
    expect(again.world.time).toBe(1080);
    expect(again.run().pendingChests).toEqual([]);
    // His chest's picks are hers once: the build as it stood after it opened, nothing more.
    expect(again.build.history).toEqual(history);
  });

  test('his chest not yet opened, or not yet reached: CONTINUE opens it once, in the next act', async () => {
    const { host, save, runSaver, stored, fall } = actTwo();
    fall();
    // A field chest she had picked up and not opened comes too, as his portal carries every chest (sweepFloor).
    host.run().pendingChests.push(false);
    runSaver.checkpoint();
    writeSave(save);
    expect(stored()!.run.pendingChests).toEqual([true, false]);
    const { host: again } = fakeGame('sorceress');
    await restoreRun(again, stored()!);
    expect(again.world.act).toBe(2);
    expect(again.run().pendingChests).toEqual([true, false]);
    // As the next act begins (Game.travel), they're the chests it carried in: kept until each opens, then gone.
    const resumed = new RunSaver(() => save, again);
    resumed.started('sorceress', true);
    resumed.actBegan(3, again.run().pendingChests.length);
    expect(resumed.bossDown).toBe(false);
    openChest(again.build, again.world, again.run().pendingChests.shift()!);
    resumed.chestOpened();
    resumed.checkpoint();
    expect(savedRun(save, 'sorceress')!.run.pendingChests).toEqual([false]);
  });

  test('a floor full of chests is kept as far as a saved run reads, his first', () => {
    const { host, stored, fall } = actTwo();
    for (let i = 0; i < 70; i++) host.world.pickups.push({ kind: 'chest', value: 0, dead: false } as unknown as World['pickups'][number]);
    fall();
    const saved = stored()!;
    expect(saved.run.pendingChests).toHaveLength(64);
    expect(saved.run.pendingChests[0]).toBe(true);
    // And it loads.
    expect(readSavedRun(JSON.parse(JSON.stringify(saved)), 'sorceress')).not.toBeNull();
  });

  test("a save from before, at his act's start with his chest's picks in the build, still loads: his act once more", async () => {
    const { host, save, runSaver, stored, takeChest } = actTwo();
    // As the live build left it: he fell and his chest opened, but nothing moved the saved run past him.
    host.world.time = 1080;
    host.world.pickups.push({ kind: 'chest', value: 1, dead: false } as unknown as World['pickups'][number]);
    takeChest();
    runSaver.checkpoint();
    writeSave(save);
    const old = readSavedRun(JSON.parse(JSON.stringify(stored())), 'sorceress')!;
    expect(old).toMatchObject({ act: 2, time: 600, run: { pendingChests: [] } });
    const { host: again, travels } = fakeGame('sorceress');
    await restoreRun(again, old);
    expect(travels).toEqual([1]);
    expect(again.build.history).toEqual(host.build.history);
  });
});
