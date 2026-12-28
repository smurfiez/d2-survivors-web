// HOR-5649 (the owner's call, 1 Nov: what you buy is what you get): a run CONTINUE puts back takes the potions bought
// from Akara into its belt, as a fresh run's does (akaraWares.ts takeBought), and the saved run in the save holds them in
// the same write that takes them off her list (takeBoughtContinued). Here CONTINUE is played as Game plays it: the saved
// run through resume.ts restoreRun, Akara's potions taken in its `prepare` and written, then the act's start saved.
import { beforeEach, describe, expect, test } from 'vitest';
import { SKILLS } from '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { buyPotion, takeBought, takeBoughtContinued } from '../src/game/akaraWares.ts';
import { newBelt, type Belt } from '../src/game/belt.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearTotals } from '../src/game/items.ts';
import { heroOf, keepRun, loadSave, readSaveCode, savedRun, saveCode, writeSave, type Save } from '../src/game/meta.ts';
import { resetModeSwitch, settleMode } from '../src/game/modeSwitch.ts';
import { newPlayer } from '../src/game/player.ts';
import { readSavedRun, restoreRun, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { RunSaver } from '../src/game/runSave.ts';
import { resetSaveMode } from '../src/game/saveMode.ts';
import { sealState } from '../src/game/saveSeal.ts';
import { resetSaveTrouble } from '../src/game/saveTrouble.ts';
import type { World } from '../src/game/types.ts';
import { newBuild, type Build } from '../src/game/upgrades.ts';

void SKILLS;
const SOFTCORE = 'd2-survivors/save/v1';
const HARDCORE = 'd2-survivors/hc/v1';
/** The run CONTINUE last put back. */
let host: RunHost;

/** A Sorceress's run saved as Act II began, its belt (a Sash's two rows) holding a found Healing Potion. */
function sorceressRun(belt: Belt = { rows: 2, columns: [['potion'], [], [], []] }): SavedRun {
  const run = readSavedRun(
    {
      version: 1,
      cls: 'sorceress',
      difficulty: 'normal',
      act: 2,
      time: 1.25,
      run: { xp: 13, level: 11, pendingLevelUps: 0, pendingChests: [], buildFullAt: null },
      build: {
        level: 11,
        skills: [
          { id: 'fireBolt', level: 3, cooldown: 0 },
          { id: 'iceBolt', level: 2, cooldown: 0 },
          { id: 'frostNova', level: 2, cooldown: 0 },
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
      world: { kills: 40, belt },
    },
    'sorceress',
  );
  if (!run) throw new Error('the saved run should read');
  return run;
}

/** Game as a run sees it, without Pixi, wearing a Sash (two rows): what restoreRun puts the saved run back on. */
function runHost(): RunHost {
  const kit = kitFor('sorceress')!;
  let world!: World;
  let build!: Build;
  let run!: RunCounters;
  const host: RunHost = {
    get world() {
      return world;
    },
    get build() {
      return build;
    },
    cls: () => 'sorceress',
    difficulty: () => 'normal',
    run: () => run,
    setRun: (r) => (run = r),
    gearTotals: () => gearTotals({}),
    reset() {
      build = newBuild(kit, 'normal');
      const player = newPlayer('sorceress', {} as HeroView);
      world = { difficulty: 'normal', time: 0, kills: 0, gold: 0, act: 0, actStart: 0, player, events: [], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
      run = { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null };
    },
    hold: () => {},
    loadSkillArt: async () => {},
    settle: () => {},
    travel: async (_to, into) => {
      world.act = into ?? world.act + 1;
      world.actStart = world.time;
    },
  };
  host.reset();
  return host;
}

/**
 * CONTINUE, as Game.resumeRun plays it: the stored save loaded, its saved run put back, Akara's potions taken in
 * `prepare` (Game.takeBoughtPotions(true)) and written when any went in, then the act's start saved (RunSaver.actBegan).
 * Returns the run's belt and how many went in.
 */
async function continueRun(): Promise<{ belt: Belt; taken: number }> {
  const save = loadSave('sorceress');
  const saver = new RunSaver(() => save, (host = runHost()));
  saver.started('sorceress', true);
  let taken = 0;
  await restoreRun(host, savedRun(save, 'sorceress')!, {
    prepare: () => {
      taken = takeBoughtContinued(save, 'sorceress', host.world.belt!, savedRun(save, 'sorceress'));
      if (taken) writeSave(save);
    },
  });
  saver.actBegan(host.world.act + 1, 0);
  return { belt: host.world.belt!, taken };
}

/** A stored Softcore save with the Sorceress's run saved and `bought` bought from Akara with the bank's gold. */
function storedWith(bought: Parameters<typeof buyPotion>[2][], run = sorceressRun()): Save {
  const save = loadSave('sorceress');
  save.gold = 1000 * bought.length;
  keepRun(save, run);
  for (const kind of bought) expect(buyPotion(save, 'sorceress', kind, 2)).toBe(true);
  writeSave(save);
  return save;
}

beforeEach(() => {
  localStorage.clear();
  resetSaveTrouble();
  resetSaveMode();
  resetModeSwitch();
});

describe("a continued run's belt takes Akara's potions (HOR-5649)", () => {
  test('bought, then continued: the belt holds them, her list is empty, and the stored saved run holds them', async () => {
    storedWith(['healing', 'healing', 'antidote']);
    const { belt, taken } = await continueRun();
    expect(taken).toBe(3);
    // The found Healing Potion's column first, as the saved run filled it; hers stowed as if picked up.
    expect(belt.columns).toEqual([['potion'], ['healing', 'healing'], ['antidote'], []]);
    const stored = loadSave('sorceress');
    expect(stored.beltBought).toBeUndefined();
    expect(savedRun(stored, 'sorceress')?.world.belt).toEqual(belt);
  });

  test("a closed tab before the act's start is saved keeps them in the saved run: never lost, never given twice", async () => {
    storedWith(['thawing']);
    const save = loadSave('sorceress');
    host = runHost();
    await restoreRun(host, savedRun(save, 'sorceress')!, {
      prepare: () => {
        if (takeBoughtContinued(save, 'sorceress', host.world.belt!, savedRun(save, 'sorceress'))) writeSave(save);
      },
    });
    // No actBegan: the tab closed in the loading screen. The one write holds both.
    const stored = loadSave('sorceress');
    expect(stored.beltBought).toBeUndefined();
    expect(savedRun(stored, 'sorceress')?.world.belt?.columns).toEqual([['potion'], ['thawing'], [], []]);
    const { belt, taken } = await continueRun();
    expect(taken).toBe(0);
    expect(belt.columns).toEqual([['potion'], ['thawing'], [], []]);
  });

  test('continued again: the run has them once, from its own belt, with no duplicates', async () => {
    storedWith(['healing', 'antidote']);
    const first = await continueRun();
    const second = await continueRun();
    expect(second.taken).toBe(0);
    expect(second.belt).toEqual(first.belt);
    expect(second.belt.columns.flat().filter((p) => p !== 'potion')).toEqual(['healing', 'antidote']);
    expect(loadSave('sorceress').beltBought).toBeUndefined();
  });

  test("a belt with no room keeps the rest bought, in order, for the run after; the saved run holds what went in", async () => {
    // Three columns full of found ones: one column left, which the first kind takes, two of it at most.
    const full: Belt = { rows: 2, columns: [['potion', 'potion'], ['rejuvenation', 'rejuvenation'], ['potion', 'potion'], []] };
    const save = loadSave('sorceress');
    keepRun(save, sorceressRun(full));
    save.beltBought = { sorceress: ['antidote', 'thawing', 'antidote', 'antidote'], amazon: ['healing'] };
    writeSave(save);
    const { belt, taken } = await continueRun();
    expect(taken).toBe(2);
    expect(belt.columns[3]).toEqual(['antidote', 'antidote']);
    const stored = loadSave('sorceress');
    expect(stored.beltBought).toEqual({ sorceress: ['thawing', 'antidote'], amazon: ['healing'] });
    expect(savedRun(stored, 'sorceress')?.world.belt).toEqual(belt);
    // Continued again, still no room: nothing comes in, the list stays as it is.
    expect((await continueRun()).taken).toBe(0);
    expect(loadSave('sorceress').beltBought).toEqual({ sorceress: ['thawing', 'antidote'], amazon: ['healing'] });
    // A fresh start's empty belt still takes the rest (Game.takeBoughtPotions, takeBought).
    const fresh = loadSave('sorceress');
    expect(takeBought(fresh, 'sorceress', newBelt(2))).toBe(2);
    expect(fresh.beltBought).toEqual({ amazon: ['healing'] });
  });

  test('a fresh start still takes them, and leaves the saved run, which the new run replaces, alone', () => {
    const save = storedWith(['healing', 'thawing']);
    const before = JSON.stringify(savedRun(save, 'sorceress'));
    const belt = newBelt(2);
    expect(takeBought(save, 'sorceress', belt)).toBe(2);
    expect(belt.columns).toEqual([['healing'], ['thawing'], [], []]);
    expect(save.beltBought).toBeUndefined();
    expect(JSON.stringify(savedRun(save, 'sorceress'))).toBe(before);
  });

  test('none bought: the saved run is not touched and nothing is written', () => {
    const saved = sorceressRun();
    const before = JSON.stringify(saved);
    expect(takeBoughtContinued({}, 'sorceress', newBelt(2), saved)).toBe(0);
    expect(JSON.stringify(saved)).toBe(before);
    // Another class's potions are its own.
    const other: Pick<Save, 'beltBought'> = { beltBought: { amazon: ['healing'] } };
    expect(takeBoughtContinued(other, 'sorceress', newBelt(2), saved)).toBe(0);
    expect(other.beltBought).toEqual({ amazon: ['healing'] });
    expect(JSON.stringify(saved)).toBe(before);
  });
});

describe('older saves', () => {
  test('a save with no beltBought (before HOR-3298) loads and continues with its saved run as it was', async () => {
    const save = loadSave('sorceress');
    keepRun(save, sorceressRun());
    writeSave(save);
    const raw = JSON.parse(localStorage.getItem(SOFTCORE)!);
    expect(raw.beltBought).toBeUndefined();
    const stored = localStorage.getItem(SOFTCORE);
    const before = savedRun(loadSave('sorceress'), 'sorceress');
    // CONTINUE up to its act's start: no potions, no write.
    const loaded = loadSave('sorceress');
    host = runHost();
    await restoreRun(host, savedRun(loaded, 'sorceress')!, {
      prepare: () => {
        if (takeBoughtContinued(loaded, 'sorceress', host.world.belt!, savedRun(loaded, 'sorceress'))) writeSave(loaded);
      },
    });
    expect(localStorage.getItem(SOFTCORE)).toBe(stored);
    expect(host.world.belt?.columns).toEqual([['potion'], [], [], []]);
    expect(savedRun(loadSave('sorceress'), 'sorceress')).toEqual(before);
  });

  test("a save as the live build (20261101.1) wrote it, potions bought and a run saved, continues with them", async () => {
    // The live build writes the same fields: Save.beltBought beside the hero's saved run, sealed.
    storedWith(['antidote']);
    const raw = JSON.parse(localStorage.getItem(SOFTCORE)!);
    expect(raw.beltBought).toEqual({ sorceress: ['antidote'] });
    expect(raw.heroes.sorceress.run.world.belt).toEqual({ rows: 2, columns: [['potion'], [], [], []] });
    expect(sealState(raw)).toBe('sealed');
    const { belt } = await continueRun();
    expect(belt.columns).toEqual([['potion'], ['antidote'], [], []]);
    const after = JSON.parse(localStorage.getItem(SOFTCORE)!);
    expect(sealState(after)).toBe('sealed');
    expect(after.leaderboard?.edited).toBeUndefined();
  });
});

describe('the save after a continue that took them', () => {
  test('reloads and goes through a save code the same: her list empty, the saved run holding them', async () => {
    storedWith(['healing', 'antidote']);
    await continueRun();
    const stored = loadSave('sorceress');
    const again = loadSave('sorceress');
    expect(again.beltBought).toBeUndefined();
    expect(savedRun(again, 'sorceress')).toEqual(savedRun(stored, 'sorceress'));
    const coded = (await readSaveCode(await saveCode(stored))) as { save: Save };
    expect(coded.save.beltBought).toBeUndefined();
    expect(savedRun(coded.save, 'sorceress')).toEqual(savedRun(stored, 'sorceress'));
    expect(savedRun(coded.save, 'sorceress')?.world.belt?.columns).toEqual([['potion'], ['healing'], ['antidote'], []]);
  });

  test("Hardcore: the continue's write is sealed and raises the generation like any other, and marks no hero", async () => {
    expect(settleMode(true, '?mode=hardcore', true)).toBe('hardcore');
    storedWith(['thawing']);
    const raw = JSON.parse(localStorage.getItem(HARDCORE)!);
    expect(raw.mode).toBe('hc');
    const gen = raw.gen as number;
    const { taken } = await continueRun();
    expect(taken).toBe(1);
    const after = JSON.parse(localStorage.getItem(HARDCORE)!);
    expect(sealState(after)).toBe('sealed');
    // Two writes: the potions' in prepare, then the act's start.
    expect(after.gen).toBe(gen + 2);
    const stored = loadSave('sorceress');
    expect(stored.beltBought).toBeUndefined();
    expect(heroOf(stored, 'sorceress')?.unranked).toBeUndefined();
    expect(savedRun(stored, 'sorceress')?.world.belt?.columns).toEqual([['potion'], ['thawing'], [], []]);
    // Softcore's save is never touched.
    expect(localStorage.getItem(SOFTCORE)).toBeNull();
  });
});
