// The hero who beat the difficulty below (HOR-465). As Baal falls on Normal or Nightmare, fresh or continued, the class's
// hero is kept as she stands: one a class and difficulty she opens, the newest replacing the old. The menu's Nightmare or
// Hell start for that class is hers then, through the continued run's machinery: as Baal fell, on past him into the
// difficulty's Act I, its slots and their cards at once, on a continued run's rules. A class with none keeps today's
// fresh start. The save and its codes carry the snapshots, read as strictly as the stash (HOR-405).
import { simRandom } from '../src/game/simRandom.ts';
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { kitFor, ROSTER, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import { playerStats } from '../src/game/checkpoint.ts';
import { CONTINUED_TAKEN, continuedRun, snapshotLines, takenShares, type Difficulty } from '../src/game/difficulty.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals, type Item } from '../src/game/items.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { bestTimeFor, bankHero, heroStart, keptHero, loadSave, savedRun, readSaveCode, recordBestTime, saveCode, timeOnDifficulty, writeSave, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { readSnapshot, restoreRun, snapshotStart, takeSnapshot, goOnPastBaal, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, newBuild, openChest, passiveSlots, rollChoices, skillSlots, type Build } from '../src/game/upgrades.ts';
import { RunSaver } from '../src/game/runSave.ts';
import { seedRandom } from './random.ts';
import { sealedJson } from '../src/game/saveSeal.ts';

const KEY = 'd2-survivors/save/v1';
const NOT_A_SAVE = "That code doesn't hold a save D2 Survivors can use.";
const stored = () => JSON.parse(localStorage.getItem(KEY)!);
// As the game writes a save: sealed (HOR-2866), so a current one isn't taken for edited.
const store = (raw: unknown) => localStorage.setItem(KEY, typeof raw === 'string' ? raw : sealedJson(raw as object));

/** A save as this version writes it, with `changes`. */
const current = (changes: Partial<Save> = {}): Save => ({
  version: 9,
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

/**
 * Game as a run sees it, without Pixi: a run's world, build and counters. Its travel is the portal's (Director.nextAct)
 * or, past Baal, Game.enterNextDifficulty's: goOnPastBaal, its slot picks, the clock it continued at, and Act I opening
 * now (Director.continueTo).
 */
function fakeGame(cls: ClassName, difficulty: Difficulty = 'normal') {
  const kit = kitFor(cls)!;
  let world!: World;
  let build!: Build;
  let run!: RunCounters;
  const travels: string[] = [];
  const picks: ('skill' | 'passive')[] = [];
  let continuedAt: number | null = null;
  const host: RunHost = {
    get world() {
      return world;
    },
    get build() {
      return build;
    },
    cls: () => cls,
    difficulty: () => world.difficulty,
    run: () => run,
    setRun: (r) => {
      run = r;
      if (r.pastBaal) world.pastBaal = r.pastBaal;
    },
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
    travel: async (to = 'act', into) => {
      if (to === 'difficulty') {
        const on = goOnPastBaal(world, build)!;
        picks.push(...on.picks);
        continuedAt = world.time;
        world.act = 0;
      } else world.act = into ?? world.act + 1;
      world.actStart = world.time;
      travels.push(`${to}:${world.act}`);
    },
  };
  host.reset();
  return { host, travels, picks, continuedAt: () => continuedAt };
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

/** A run of `cls` on `difficulty` to `levels` more, each level's card picked at random, a chest now and then, as Baal falls. */
function slayBaal(cls: ClassName, levels: number, difficulty: Difficulty = 'normal') {
  const game = fakeGame(cls, difficulty);
  const { host } = game;
  for (let i = 0; i < levels; i++) {
    gainLevel(host);
    const choices = rollChoices(host.build);
    applyChoice(host.build, host.world, choices[Math.floor(simRandom() * choices.length)]);
    if (i % 5 === 4) openChest(host.build, host.world, i % 10 === 9);
  }
  const { world, build } = host;
  build.rerolls = 1;
  build.banished.add('passive:telekinesis');
  build.skills[0].cooldown = -1.25;
  // His chest on the floor, a level-up to take, the run's kills and a Resurrect used.
  host.setRun({ ...host.run(), xp: 3, pendingLevelUps: 1, pendingChests: [true], buildFullAt: 900 });
  world.act = 4;
  world.actStart = 1500;
  world.time = 1815;
  world.kills = 4321;
  world.gold = 777;
  world.player.revives = 0;
  world.belt!.columns[0].push('potion', 'rejuvenation');
  world.belt!.columns[0].splice(1);
  world.belt!.columns[2].push('rejuvenation');
  host.build.kit.setUp?.(world);
  return game;
}

/** The sorceress as Normal's Baal falls, through JSON as the save keeps her. */
function normalSorceress(levels = 30) {
  seedRandom(11);
  const game = slayBaal('sorceress', levels);
  return { ...game, snapshot: JSON.parse(JSON.stringify(takeSnapshot(game.host))) as SavedRun };
}

describe('the snapshot, as Baal falls', () => {
  test('on Normal: the hero as she stands, her level, experience, build and belt, and none of the run', () => {
    const { host, snapshot } = normalSorceress();
    const { world, build } = host;
    expect(snapshot).toMatchObject({ version: 1, cls: 'sorceress', difficulty: 'normal', act: 5, time: 1815 });
    // Her level and experience, and the level-up she had yet to take.
    expect(snapshot.run).toEqual({ xp: 3, level: 31, pendingLevelUps: 1, pendingChests: [], buildFullAt: 900 });
    // Her build: skills at their levels (cooldowns start over), passives, attributes, trees, the allowance left, slots;
    // none of her cards banished, as her next start opens them (HOR-738) and Akara's re-draft must offer them (HOR-1405).
    expect(build.banished.size).toBeGreaterThan(0);
    expect(snapshot.build).toEqual({
      level: 31,
      skills: build.skills.map((s) => ({ ...s, cooldown: 0 })),
      passives: build.passives,
      banished: [],
      attributes: build.attributes,
      trees: build.trees,
      rerolls: 1,
      skips: build.skips,
      banishes: build.banishes,
      history: build.history,
      ...(build.unspent && { unspent: build.unspent }),
    });
    expect(skillSlots(snapshot.build)).toBe(6);
    // Her belt; no kills, chests or revives of the run's, and no gold.
    expect(snapshot.world).toEqual({ kills: 0, belt: world.belt });
    expect(snapshot.hero).toEqual({ revives: 0 });
    // As every saved run, no gear: hers is the class's own in the save, worn and carried on.
    expect(JSON.stringify(snapshot)).not.toMatch(/gold|gear|equipped|inventory|stash|"mods"|"base"/);
    // The save reads back what the game wrote.
    expect(readSnapshot(snapshot, 'sorceress', 'nightmare', true)).toEqual(snapshot);
  });

  test("banked as each Baal falls: one hero a class (HOR-2240), the newest bank replacing the old, Hell's Baal's too", () => {
    const save = current({ unlocked: { sorceress: 'hell', amazon: 'nightmare' } });
    const first = normalSorceress(20).snapshot;
    bankHero(save, first);
    expect(keptHero(save, 'sorceress')).toBe(first);
    const newer = normalSorceress(30).snapshot;
    bankHero(save, newer);
    expect(keptHero(save, 'sorceress')?.run.level).toBe(31);
    // Another class's is its own.
    seedRandom(3);
    const amazon = takeSnapshot(slayBaal('amazon', 15).host);
    bankHero(save, amazon);
    // Nightmare's Baal, in a run continued from Normal's: she is banked there, in place of Normal's.
    seedRandom(5);
    const { host } = slayBaal('sorceress', 40);
    host.world.difficulty = 'nightmare';
    host.build.slots = 8;
    host.setRun({ ...host.run(), continuedAt: 1815, pastBaal: 1 });
    host.world.time = 3700;
    const hell = takeSnapshot(host);
    bankHero(save, hell);
    expect(Object.keys(save.heroes!).sort()).toEqual(['amazon', 'sorceress']);
    expect(save.heroes!.sorceress).toEqual({ kept: hell });
    expect(save.heroes!.amazon).toEqual({ kept: amazon });
    expect(readSnapshot(JSON.parse(JSON.stringify(hell)), 'sorceress', 'hell', true)).toMatchObject({ difficulty: 'nightmare', build: { slots: 8 } });
    // Hell's Baal banks her there.
    const last = { ...hell, difficulty: 'hell' as const, build: { ...hell.build, slots: 10 } };
    bankHero(save, last);
    expect(save.heroes!.sorceress).toEqual({ kept: last });
    // Normal is a place to take her too: its Act I, as herself.
    expect(heroStart(save, 'sorceress', 'normal')).toMatchObject({ onward: false, run: { difficulty: 'normal', act: 1, run: { level: last.run.level } } });
  });
});

describe('the start, as the hero who beat the difficulty below', () => {
  test('Nightmare: her level, build, belt and stats as Baal fell, in Act I with 8/8 slots and their cards at once, continued', async () => {
    for (const { id: cls } of ROSTER) {
      if (!kitFor(cls)) continue;
      seedRandom(7);
      const { host: was } = slayBaal(cls, 30);
      const snapshot: SavedRun = JSON.parse(JSON.stringify(takeSnapshot(was)));
      const now = fakeGame(cls, snapshot.difficulty);
      const result = await restoreRun(now.host, snapshotStart(snapshot, 2), { onward: true });
      const { world, build } = now.host;
      // Into Nightmare's Act I, past Baal as CONTINUE TO NIGHTMARE goes, the clock going on from where he fell.
      expect(now.travels, cls).toEqual(['difficulty:0']);
      expect(result).toEqual({ act: 1, time: 1815, level: 31 });
      expect(world.difficulty).toBe('nightmare');
      expect(world.pastBaal).toBe(1);
      expect(now.continuedAt()).toBe(1815);
      // A continued run's rules: D2's jump in the continued run's shares, not a fresh hard run's softened ones.
      expect(continuedRun(world)).toBe(true);
      expect(takenShares('nightmare', continuedRun(world))).toEqual({ life: CONTINUED_TAKEN.life.nightmare, damage: CONTINUED_TAKEN.damage, xp: CONTINUED_TAKEN.xp.nightmare });
      // Her level and experience, the level-up she had yet to take; her build with two more slots of each, offered at once.
      expect(now.host.run()).toEqual({ xp: 3, level: 31, pendingLevelUps: 1, pendingChests: [], buildFullAt: 900 });
      expect([skillSlots(build), passiveSlots(build)]).toEqual([8, 8]);
      expect(now.picks).toEqual(['skill', 'skill', 'passive', 'passive']);
      // Her cards banished on Normal open again in Nightmare (HOR-738). It's a new run: a new run's rerolls, skips and
      // banishes (newBuild's, with no ranks of Charsi's here), not the one reroll she had left (HOR-1015).
      const allowance = { rerolls: 2, skips: 2, banishes: 2 };
      expect({ ...build, slots: undefined, banished: [...build.banished] }).toEqual({ ...was.build, slots: undefined, banished: [], skills: was.build.skills.map((s) => ({ ...s, cooldown: 0 })), ...allowance });
      expect(was.build.banished.size).toBeGreaterThan(0);
      expect(was.build.rerolls).toBe(1);
      // The same hero: every stat as she stood, at full life, with Charsi's Resurrects and her belt, no gold or kills.
      expect(playerStats({ ...world.player, life: was.world.player.life, revives: 0 }), cls).toEqual(playerStats({ ...was.world.player, revives: 0 }));
      expect(world.player.life).toBe(world.player.maxLife);
      expect(world.player.revives).toBe(2);
      expect({ kills: world.kills, gold: world.gold, belt: world.belt }).toEqual({ kills: 0, gold: 0, belt: was.world.belt });
    }
  });

  test('Hell: the hero who beat Nightmare, 10/10, two steps past Baal from a continued run', async () => {
    seedRandom(9);
    const { host: was } = slayBaal('necromancer', 45);
    was.world.difficulty = 'nightmare';
    was.build.slots = 8;
    was.setRun({ ...was.run(), continuedAt: 1000, pastBaal: 1 });
    const snapshot: SavedRun = JSON.parse(JSON.stringify(takeSnapshot(was)));
    const now = fakeGame('necromancer', 'nightmare');
    await restoreRun(now.host, snapshotStart(snapshot, 0), { onward: true });
    const { world, build } = now.host;
    expect(world.difficulty).toBe('hell');
    expect(world.pastBaal).toBe(2);
    expect(world.act).toBe(0);
    expect([skillSlots(build), passiveSlots(build)]).toEqual([10, 10]);
    expect(now.picks).toEqual(['skill', 'skill', 'passive', 'passive']);
    expect(now.host.run().level).toBe(46);
    expect(takenShares('hell', continuedRun(world)).life).toBe(CONTINUED_TAKEN.life.hell);
  });

  test("she wears and carries the class's own gear: what's sold or stashed since stays so, nothing comes twice", async () => {
    const ring = { id: 'r1', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring of the Fox', level: 7, mods: [{ stat: 'life', value: 10 }] } as Item;
    const { snapshot } = normalSorceress();
    const save = current({ unlocked: { sorceress: 'nightmare' }, equippedByClass: { sorceress: { ring1: ring } } });
    bankHero(save, snapshot);
    writeSave(save);
    // After Baal the ring goes to the shared stash, for another hero.
    const after = loadSave('sorceress');
    (after.stashTabs.shared1 ??= []).push({ ...after.equippedByClass.sorceress!.ring1!, at: { x: 0, y: 0 } });
    delete after.equippedByClass.sorceress!.ring1;
    writeSave(after);
    const final = loadSave('sorceress');
    const start = heroStart(final, 'sorceress', 'nightmare')!.run;
    const now = fakeGame('sorceress');
    await restoreRun(now.host, start, { onward: true });
    const all = [...(final.stashTabs.shared1 ?? []), ...(final.inventoryByClass.sorceress ?? []), ...Object.values(final.equippedByClass.sorceress ?? {})];
    expect(all.map((item) => item.id)).toEqual(['r1']);
    expect(JSON.stringify(start)).not.toContain('r1');
  });
});

describe('banished cards, into the next difficulty (HOR-738)', () => {
  test('CONTINUE TO NIGHTMARE opens the cards banished on Normal again; the banishes left stay', () => {
    seedRandom(5);
    const { host } = slayBaal('barbarian', 20);
    const { world, build } = host;
    build.banished.add('skill:bash');
    build.banishes = 1;
    goOnPastBaal(world, build);
    expect(world.difficulty).toBe('nightmare');
    expect([...build.banished]).toEqual([]);
    expect(build.banishes).toBe(1);
    // Banished on Nightmare, it opens again for Hell.
    build.banished.add('passive:telekinesis');
    goOnPastBaal(world, build);
    expect(world.difficulty).toBe('hell');
    expect([...build.banished]).toEqual([]);
    expect(build.banishes).toBe(1);
  });

  test("a kept hero's start opens them too, and her kept snapshot is left as it was", () => {
    // One kept with her banishes, as before HOR-1405 (takeSnapshot keeps none now).
    const { snapshot: kept } = normalSorceress();
    const snapshot: SavedRun = { ...kept, build: { ...kept.build, banished: ['passive:telekinesis'] } };
    const start = snapshotStart(snapshot, 1);
    expect(start.build.banished).toEqual([]);
    expect(start.build.banishes).toBe(snapshot.build.banishes);
    expect(snapshot.build.banished).toEqual(['passive:telekinesis']);
  });
});

describe("the menu's start", () => {
  // HOR-693 (HOR-621): "NEW RUN reopens the same run, on Hell with a Barbarian". Not a bug: the report's run is a saved
  // hero's (HOR-465), and NEW RUN on Hell starts her again as Nightmare's Baal fell, which is where the run CONTINUE
  // offers was saved too, as its continued Act I began (runSave.ts). The saved run itself is dropped.
  test("NEW RUN on Hell with a kept hero starts her over as she beat Nightmare, where CONTINUE starts too: a new run all the same", async () => {
    seedRandom(621);
    const { host: was } = slayBaal('barbarian', 66);
    was.world.difficulty = 'nightmare';
    was.build.slots = 8;
    was.setRun({ ...was.run(), continuedAt: 1000, pastBaal: 1 });
    const save = current({ unlocked: { barbarian: 'hell' } });
    bankHero(save, JSON.parse(JSON.stringify(takeSnapshot(was))));
    /** The menu's start of the Barbarian, as Game.startRun and resumeRun do it, its run saved as Game saves it. */
    const start = async (saved: SavedRun, onward: boolean) => {
      // Game.startClass: a saved run's own difficulty; a snapshot's is the one Baal fell on.
      const game = fakeGame('barbarian', saved.difficulty);
      const saver = new RunSaver(() => save, game.host);
      const reset = game.host.reset;
      game.host.reset = () => (reset(), saver.started('barbarian', !onward));
      await restoreRun(game.host, saved, { onward });
      // A continued difficulty's Act I is saved as it begins (Game.enterNextDifficulty, runSave.ts).
      if (onward) saver.actBegan(1, 0);
      const { world, build } = game.host;
      return { game, where: { difficulty: world.difficulty, act: world.act, level: game.host.run().level, skills: build.skills.map((s) => [s.id, s.level]) } };
    };
    // NEW RUN, Hell: the hero as Nightmare's Baal fell, in Hell's Act I.
    const first = await start(heroStart(save, 'barbarian', 'hell')!.run, true);
    expect(first.where).toMatchObject({ difficulty: 'hell', act: 0, level: 67 });
    // 35 minutes in Act I, three levels on, then Save and Exit Game: Act I's start is what's saved.
    for (let i = 0; i < 3; i++) gainLevel(first.game.host);
    first.game.host.world.time += 35 * 60;
    const saved = savedRun(save, 'barbarian')!;
    expect({ difficulty: saved.difficulty, act: saved.act, level: saved.run.level }).toEqual({ difficulty: 'hell', act: 1, level: 67 });
    // CONTINUE and NEW RUN on Hell: the same place, the same hero, as they're meant to be.
    const resumed = await start(saved, false);
    expect(savedRun(save, 'barbarian')).not.toBeNull();
    const again = await start(heroStart(save, 'barbarian', 'hell')!.run, true);
    expect(again.where).toEqual(first.where);
    expect(resumed.where).toEqual(first.where);
    // NEW RUN is a new run all the same: the one saved before it went, and what's saved now is its own Act I start.
    expect(savedRun(save, 'barbarian')).not.toBe(saved);
  });

  test("Nightmare past her Normal bank goes on past Baal as herself, with Charsi's Resurrects; Normal replays her from Act I (HOR-2240)", () => {
    const { snapshot } = normalSorceress();
    const save = current({ unlocked: { sorceress: 'nightmare', amazon: 'nightmare' }, ranks: { resurrect: 2 } });
    bankHero(save, snapshot);
    const start = heroStart(save, 'sorceress', 'nightmare')!;
    // Her cards banished below open again (HOR-738).
    expect(start).toEqual({ onward: true, run: { ...snapshot, build: { ...snapshot.build, banished: [] }, hero: { revives: 2 } } });
    // Her bank itself is left as it was.
    expect(keptHero(save, 'sorceress')!.hero).toEqual({ revives: 0 });
    // Normal: into its Act I at her level, by Normal's rules (no continued run's shares there).
    const normal = heroStart(save, 'sorceress', 'normal')!;
    expect(normal.onward).toBe(false);
    expect(normal.run).toMatchObject({ difficulty: 'normal', act: 1, time: 0, hero: { revives: 2 }, run: { level: snapshot.run.level } });
    expect(normal.run.run.continuedAt).toBeUndefined();
  });

  test('a class without one keeps today\'s fresh start: a level-1 hero, its difficulty\'s slots, no skill yet (HOR-420)', () => {
    const { snapshot } = normalSorceress();
    const save = current({ unlocked: { sorceress: 'hell', amazon: 'hell' } });
    bankHero(save, snapshot);
    // The amazon has opened Hell but beaten Baal before HOR-465: no hero, a fresh start.
    expect(heroStart(save, 'amazon', 'nightmare')).toBeNull();
    expect(heroStart(save, 'amazon', 'hell')).toBeNull();
    // The sorceress, banked at Normal's Baal, takes herself into Hell's Act I (HOR-2240), as a continued run.
    expect(heroStart(save, 'sorceress', 'hell')).toMatchObject({ onward: false, run: { difficulty: 'hell', act: 1, run: { pastBaal: 1 } } });
    // Today's fresh start (Game.startClass with no snapshot), as before.
    const kit = kitFor('amazon')!;
    const fresh = newBuild(kit, 'hell');
    expect(fresh.level).toBe(1);
    expect([skillSlots(fresh), passiveSlots(fresh)]).toEqual([10, 10]);
    expect(fresh.skills).toEqual([]);
  });

  test('the difficulty popup says it in D2\'s terms, in English and Korean', () => {
    const levels: Partial<Record<Difficulty, number>> = { nightmare: 48, hell: 71 };
    const all: Difficulty[] = ['normal', 'nightmare', 'hell'];
    const texts = (lines: { text: string }[]) => lines.map((line) => line.text);
    expect(texts(snapshotLines('Sorceress', all, (d) => levels[d] ?? null))).toEqual(['Nightmare: your level-48 Sorceress', 'Hell: your level-71 Sorceress']);
    expect(texts(snapshotLines('Amazon', ['normal', 'nightmare'], (d) => (d === 'nightmare' ? 33 : null)))).toEqual(['Nightmare: your level-33 Amazon']);
    // Never for Normal. A fresh start's line (HOR-532) is savedHero.test.ts's.
    expect(snapshotLines('Amazon', ['normal'], (d) => (d === 'normal' ? 5 : null))).toEqual([]);
    const korean = new Translator([ko as Record<string, string>]);
    expect(korean.translate('Nightmare: your level-48 Sorceress')).toBe('악몽: 레벨 48 원소술사');
  });
});

describe("the death screen's best time (HOR-488)", () => {
  /** What Game.die does: the run's time counted as a best time (bankGold), then the best time of the kind of run it was. */
  function die(save: Save, game: ReturnType<typeof fakeGame>) {
    const { world } = game.host;
    recordBestTime(save, world.difficulty, world.time, game.continuedAt());
    return bestTimeFor(save, world.difficulty, game.continuedAt() !== null);
  }

  test("a fresh run's is the fresh best on its difficulty, a continued run's and a saved hero's start's the continued best", async () => {
    const save = current({ bestTimes: { normal: 1815, nightmare: 900, hell: 0 } });
    // Fresh on Nightmare: all of its time, against the fresh best.
    const fresh = fakeGame('sorceress', 'nightmare');
    fresh.host.world.time = 700;
    expect(die(save, fresh)).toBe(900);
    fresh.host.world.time = 1000;
    expect(die(save, fresh)).toBe(1000);
    expect(save.continuedBest).toBeUndefined();

    // Continued past Normal's Baal at 30:15, falling ten minutes into Nightmare: the time since, not 0:00 or the fresh best.
    seedRandom(5);
    const continued = slayBaal('sorceress', 30);
    await continued.host.travel('difficulty');
    expect(continued.continuedAt()).toBe(1815);
    continued.host.world.time = 1815 + 600;
    expect(die(save, continued)).toBe(600);
    expect(save.bestTimes).toEqual({ normal: 1815, nightmare: 1000, hell: 0 });

    // The saved hero's Nightmare start (HOR-465), falling seven minutes in: still the continued best, ten minutes.
    const { snapshot } = normalSorceress();
    const started = fakeGame('sorceress', snapshot.difficulty);
    await restoreRun(started.host, snapshotStart(snapshot, 0), { onward: true });
    expect(started.continuedAt()).toBe(1815);
    started.host.world.time = 1815 + 420;
    expect(die(save, started)).toBe(600);
    started.host.world.time = 1815 + 720;
    expect(die(save, started)).toBe(720);
    expect(save.continuedBest).toEqual({ nightmare: 720 });
    expect(save.bestTimes).toEqual({ normal: 1815, nightmare: 1000, hell: 0 });
  });

  test("a continued difficulty with no best yet reads 0, whatever the fresh run's", () => {
    const save = current({ bestTimes: { normal: 1815, nightmare: 1200, hell: 0 }, continuedBest: { hell: 300 } });
    expect(bestTimeFor(save, 'nightmare', false)).toBe(1200);
    expect(bestTimeFor(save, 'nightmare', true)).toBe(0);
    expect(bestTimeFor(save, 'hell', false)).toBe(0);
    expect(bestTimeFor(save, 'hell', true)).toBe(300);
  });

  test("the death line's \"after\" counts the best time's clock: a continued run's from when it went on (HOR-509)", async () => {
    /** What Game.die shows: "You fell … after <after>" and "Best time: <best>". */
    function deathTimes(save: Save, game: ReturnType<typeof fakeGame>) {
      const { world } = game.host;
      const best = die(save, game);
      return { after: timeOnDifficulty(world.time, game.continuedAt()), best };
    }
    const save = current({ bestTimes: { normal: 1815, nightmare: 0, hell: 0 } });

    // Fresh on Nightmare, a new best: the whole run, both of them.
    const fresh = fakeGame('sorceress', 'nightmare');
    fresh.host.world.time = 700;
    expect(deathTimes(save, fresh)).toEqual({ after: 700, best: 700 });

    // Continued past Normal's Baal at 30:15, falling five minutes into Nightmare: 5:00 beside a best of 5:00, not 35:15.
    seedRandom(5);
    const continued = slayBaal('sorceress', 30);
    await continued.host.travel('difficulty');
    continued.host.world.time = 1815 + 300;
    expect(deathTimes(save, continued)).toEqual({ after: 300, best: 300 });

    // The saved hero's Nightmare start (HOR-465), falling eight minutes in: a new best, the same eight minutes.
    const { snapshot } = normalSorceress();
    const started = fakeGame('sorceress', snapshot.difficulty);
    await restoreRun(started.host, snapshotStart(snapshot, 0), { onward: true });
    started.host.world.time = 1815 + 480;
    expect(deathTimes(save, started)).toEqual({ after: 480, best: 480 });
    // And short of it, its own time beside the best.
    started.host.world.time = 1815 + 120;
    expect(deathTimes(save, started)).toEqual({ after: 120, best: 480 });
  });
});

describe('the save and its codes', () => {
  /** A save with the sorceress's Nightmare and Hell heroes, and the amazon's Nightmare one. */
  function withSnapshots() {
    const save = current({ version: 27, unlocked: { sorceress: 'hell', amazon: 'nightmare' }, gold: 50 });
    const nightmare = normalSorceress().snapshot;
    bankHero(save, nightmare);
    const hell: SavedRun = { ...nightmare, difficulty: 'nightmare', time: 3700, build: { ...nightmare.build, slots: 8 }, run: { ...nightmare.run, continuedAt: 1815, pastBaal: 1 } };
    bankHero(save, hell);
    seedRandom(3);
    bankHero(save, JSON.parse(JSON.stringify(takeSnapshot(slayBaal('amazon', 15).host))));
    return save;
  }

  test('a stored save keeps them as they are, and is not rewritten', () => {
    const save = withSnapshots();
    store(save);
    const text = localStorage.getItem(KEY);
    expect(loadSave('sorceress')).toEqual(save);
    expect(localStorage.getItem(KEY)).toBe(text);
  });

  test('a version 6 save has none: it reads as it was, and is written back as version 16', () => {
    const { version: _, ...rest } = current({ gold: 30, unlocked: { sorceress: 'hell' } });
    store({ ...rest, version: 6 });
    const save = loadSave('sorceress');
    expect(save).toEqual(current({ version: 27, gold: 30, unlocked: { sorceress: 'hell' } }));
    expect(save.heroes).toBeUndefined();
    expect(stored().version).toBe(27);
    expect(heroStart(save, 'sorceress', 'hell')).toBeNull();
  });

  test('a save code carries them to another browser, and back again the same', async () => {
    const save = withSnapshots();
    const read = await readSaveCode(await saveCode(save));
    expect(read).toEqual({ save });
    const again = (await readSaveCode(await saveCode((read as { save: Save }).save))) as { save: Save };
    expect(again.save).toEqual(save);
  });
});

describe('hostile input', () => {
  /** A code of `raw`'s JSON text as it is, for keys an object literal can't hold (`__proto__`). */
  async function codeOfText(text: string) {
    const deflated = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
    const bytes = new Uint8Array(deflated);
    return `D2S1:${btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
  }
  const error = async (raw: unknown) => {
    const result = await readSaveCode(await codeOfText(typeof raw === 'string' ? raw : JSON.stringify(raw)));
    return 'error' in result ? result.error : null;
  };
  const base = () => current({ unlocked: { sorceress: 'hell' } });
  const nightmare = () => normalSorceress().snapshot as unknown as Record<string, any>;
  /** A save whose snapshots are `snapshots`, as raw JSON-able data. */
  const withRaw = (snapshots: unknown) => ({ ...base(), snapshots });
  /** The sorceress's Nightmare hero with `change` made to it. */
  const changed = (change: (s: Record<string, any>) => void) => {
    const s = nightmare();
    change(s);
    return withRaw({ sorceress: { nightmare: s } });
  };

  test('the real thing reads', async () => {
    expect(await error(withRaw({ sorceress: { nightmare: nightmare() } }))).toBeNull();
  });

  /** The save a code of `raw` imports as, with no error. */
  const imported = async (raw: unknown) => {
    const result = await readSaveCode(await codeOfText(typeof raw === 'string' ? raw : JSON.stringify(raw)));
    expect(result).toHaveProperty('save');
    return (result as { save: Save }).save;
  };

  test("a code is refused over a snapshots field this version wouldn't have written", async () => {
    const cases: [string, unknown][] = [
      ['not a record', withRaw([])],
      ['a string', withRaw('sorceress')],
      ['null', withRaw(null)],
      ['an unknown class', withRaw({ tyrael: { nightmare: nightmare() } })],
      ['a class entry that is no record', withRaw({ sorceress: [nightmare()] })],
      ['Normal, which no snapshot starts', withRaw({ sorceress: { normal: nightmare() } })],
      ['an unknown difficulty', withRaw({ sorceress: { inferno: nightmare() } })],
    ];
    for (const [what, raw] of cases) expect(await error(raw), what).toBe(NOT_A_SAVE);
  });

  // Another build's hero may not be this one's (HOR-871): she's left behind, and the rest of the save comes over.
  test("a hero this version can't start is left behind, and the rest of the code imports", async () => {
    const cases: [string, unknown][] = [
      ['another class\'s hero', withRaw({ amazon: { nightmare: nightmare() } })],
      ['Hell started by a Normal hero', withRaw({ sorceress: { hell: nightmare() } })],
      ['a hero of another class inside', changed((s) => (s.cls = 'amazon'))],
      ['a difficulty below that is not the one below', changed((s) => (s.difficulty = 'nightmare'))],
      ['an act before Baal\'s', changed((s) => (s.act = 4))],
      ['a chest of the run\'s', changed((s) => (s.run.pendingChests = [true]))],
      ['kills of the run\'s', changed((s) => (s.world.kills = 12))],
      ['revives of the run\'s', changed((s) => (s.hero.revives = 1))],
      ['more slots than Normal\'s', changed((s) => (s.build.slots = 10))],
      ['a level past the history', changed((s) => ((s.run.level = 99), (s.build.level = 99)))],
      ['experience past the level', changed((s) => (s.run.xp = 1e15))],
      ['a history far too long', changed((s) => (s.build.history = Array.from({ length: 5000 }, () => 'level')))],
      ['a skill list far too long', changed((s) => (s.build.skills = Array.from({ length: 50 }, () => s.build.skills[0])))],
      ['a skill of another class', changed((s) => (s.build.skills[0].id = 'multishot'))],
      ['gear smuggled in', changed((s) => (s.gear = { ring1: { base: 'Ring', type: 'ring', mods: [] } }))],
      ['an inventory smuggled into the world', changed((s) => (s.world.inventory = []))],
      ['an unknown key in the build', changed((s) => (s.build.equipped = {}))],
      ['an unknown key in a skill', changed((s) => (s.build.skills[0].damage = 9999))],
      ['an unknown key in the counters', changed((s) => (s.run.gold = 1e9))],
      ['an unknown key in the belt', changed((s) => (s.world.belt.extra = 1))],
      ['an unknown version', changed((s) => (s.version = 2))],
      ['a NaN-ish time', changed((s) => (s.time = 'soon'))],
    ];
    for (const [what, raw] of cases) {
      const save = await imported({ ...(raw as object), gold: 1234 });
      expect(save.gold, what).toBe(1234);
      expect(save.heroes, what).toBeUndefined();
      expect(JSON.stringify(save), what).not.toContain('9999');
    }
  });

  test('own __proto__ and constructor keys are refused, or left behind deeper in, and pollute nothing', async () => {
    const hero = JSON.stringify(nightmare());
    const texts = [
      JSON.stringify(withRaw({})).replace('"snapshots":{}', `"snapshots":{"__proto__":{"nightmare":${hero}}}`),
      JSON.stringify(withRaw({})).replace('"snapshots":{}', `"snapshots":{"constructor":{"nightmare":${hero}}}`),
      JSON.stringify(withRaw({})).replace('"snapshots":{}', `"snapshots":{"sorceress":{"__proto__":${hero}}}`),
    ];
    for (const text of texts) {
      expect(text).toContain('snapshots');
      expect(await error(text), text.slice(0, 80)).toBe(NOT_A_SAVE);
    }
    const deeper = [
      JSON.stringify(withRaw({})).replace('"snapshots":{}', `"snapshots":{"sorceress":{"nightmare":${hero.replace('{', '{"__proto__":{"polluted":true},')}}}`),
      JSON.stringify(withRaw({})).replace('"snapshots":{}', `"snapshots":{"sorceress":{"nightmare":${hero.replace('"build":{', '"build":{"__proto__":{"polluted":true},')}}}`),
      JSON.stringify(withRaw({})).replace('"snapshots":{}', `"snapshots":{"sorceress":{"nightmare":${hero.replace('"run":{', '"run":{"__proto__":{"polluted":true},')}}}`),
    ];
    for (const text of deeper) {
      expect(text).toContain('__proto__');
      expect((await imported(text)).heroes, text.slice(0, 80)).toBeUndefined();
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  test('a code from before HOR-465 says it has none', async () => {
    expect(await error({ ...withRaw({ sorceress: { nightmare: nightmare() } }), version: 6 })).toBe(NOT_A_SAVE);
    // Without the field, a version 6 code reads.
    const { snapshots: _, ...old } = withRaw({});
    expect(await error({ ...old, version: 6 })).toBeNull();
  });

  test('a stored save keeps what makes sense of them and drops the rest, and the game plays on', () => {
    const good = nightmare();
    const bad = { ...nightmare(), act: 3 };
    store({ ...base(), unlocked: { sorceress: 'hell', amazon: 'nightmare' }, snapshots: { sorceress: { nightmare: good, hell: bad, normal: good }, tyrael: { nightmare: good }, amazon: 'x' } });
    const save = loadSave('sorceress');
    // One hero now (HOR-2275): the good one.
    expect(save.heroes).toEqual({ sorceress: { kept: good } });
    store({ ...base(), snapshots: 'nonsense' });
    expect(loadSave('sorceress').heroes).toBeUndefined();
    store({ ...base(), snapshots: { sorceress: { nightmare: { ...good, cls: 'amazon' } } } });
    expect(loadSave('sorceress').heroes).toBeUndefined();
    // A difficulty the class hasn't opened: she's still the hero, but no start there.
    store({ ...base(), unlocked: {}, snapshots: { sorceress: { nightmare: good } } });
    expect(heroStart(loadSave('sorceress'), 'sorceress', 'nightmare')).toBeNull();
  });
});
