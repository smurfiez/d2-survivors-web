// HOR-3172: on 20261025.1 a hero "could not be read" and started at level 1, her gear and stash kept. That build wrote a
// Hell hero's Nightmare replay gone on into Hell at pastBaal 3, which no reader took, so her bank and run were set aside
// (meta.ts unreadableHero). HOR-3128 (shipped in 20261026.1) reads a 3 as 2 (resume.ts readCounters) and the aside comes
// back as the save loads (meta.ts recoverAside). tests/statPointsFuzz.test.ts reads the bank and run alone; this loads
// the save, both ways the player's could stand. Set aside together, her run came back first and her own bank, a level
// behind it, was retired at Akara: her next start after a death in that run was a new climb at level 1. Her banks come
// back first now, and her run with them.
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import type { Difficulty } from '../src/game/difficulty.ts';
import { keptHero, loadSave, retiredOf, savedRun, writeSave } from '../src/game/meta.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { asidePrefix, resetSaveTrouble, takeSaveNote } from '../src/game/saveTrouble.ts';

/** `cls` at `level` on `difficulty`'s `act`, gone on past Baal `pastBaal` times, as a save holds her. */
function hero(cls: ClassName, level: number, difficulty: Difficulty, act: number, pastBaal: number): SavedRun {
  return {
    version: 1,
    cls,
    difficulty,
    act,
    time: 1800,
    run: { xp: 0, level, pendingLevelUps: 0, pendingChests: [], buildFullAt: null, continuedAt: 900, pastBaal },
    build: { level, skills: [], passives: {}, banished: [], attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, trees: [0, 0, 0], rerolls: 2, skips: 2, banishes: 2, history: Array.from({ length: level - 1 }, () => 'level') },
    hero: { revives: 0 },
    world: { kills: 0, belt: null },
  };
}

/** A save with Hell open for the Amazon, as the player's was, and `heroes` in it. */
function store(heroes: NonNullable<ReturnType<typeof loadSave>['heroes']>) {
  const save = loadSave('amazon');
  save.unlocked = { amazon: 'hell' };
  save.heroes = heroes;
  writeSave(save);
}

const kept = hero('amazon', 90, 'hell', 5, 3);
const run = hero('amazon', 91, 'hell', 2, 3);

beforeEach(() => {
  localStorage.clear();
  resetSaveTrouble();
});

describe('a hero 20261025.1 wrote at pastBaal 3 loads as herself (HOR-3172, HOR-3128)', () => {
  test('still in the save: her bank and her run are read, at 2, and nothing is set aside', () => {
    store({ amazon: { kept, run } });
    const save = loadSave('amazon');
    expect(keptHero(save, 'amazon')?.run).toMatchObject({ level: 90, pastBaal: 2 });
    expect(savedRun(save, 'amazon')?.run).toMatchObject({ level: 91, pastBaal: 2 });
    expect(Object.keys(localStorage).filter((key) => key.startsWith(`${asidePrefix()}unreadable/`))).toEqual([]);
    expect(takeSaveNote()).toBeNull();
  });

  test('set aside by 20261025.1, her bank and run together: both come back as hers, at her level, and out of aside', () => {
    store({});
    localStorage.setItem(`${asidePrefix()}unreadable/kept/amazon`, JSON.stringify(kept));
    localStorage.setItem(`${asidePrefix()}unreadable/run/amazon`, JSON.stringify(run));
    const save = loadSave('amazon');
    expect(keptHero(save, 'amazon')?.run).toMatchObject({ level: 90, pastBaal: 2 });
    expect(savedRun(save, 'amazon')?.run).toMatchObject({ level: 91, pastBaal: 2 });
    expect(retiredOf(save, 'amazon')).toEqual([]);
    expect(localStorage.getItem(`${asidePrefix()}unreadable/kept/amazon`)).toBeNull();
    expect(localStorage.getItem(`${asidePrefix()}unreadable/run/amazon`)).toBeNull();
    expect(takeSaveNote()?.text).toBe('An Amazon kept aside by an older version is back now: your hero, or retired at Akara.');
  });
});
