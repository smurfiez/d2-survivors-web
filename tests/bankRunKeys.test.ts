// HOR-3680: a hero whose saved CONTINUE run stood further along than her bank was banked as it stood when a new start
// ended that run (meta.ts bankSavedRun, resume.ts bankAsStands), and the copy kept the run's own counters: its
// Shattered Light seed (`light`, every run since HOR-3194), its treasure thief (`thief`) and its gear's spent charges
// (`charges`, HOR-3570). A save code's strict read refuses a bank with a key a bank never has (resume.ts snapshotKeys),
// so the hero was left behind and came in at level 1 on the other device. A bank now keeps a bank's counters alone,
// and one already saved with a run's is read with them stripped, never refused.
import { simRandom } from '../src/game/simRandom.ts';
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { bankHero, bankSavedRun, heroStart, keepRun, keptHero, loadSave, readSaveCode, saveCode, standingBank, writeSave, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { bankAsStands, readKept, readSnapshot, replayStart, takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, difficultySlots, newBuild, rollChoices, type Build } from '../src/game/upgrades.ts';
import { openTerror } from '../src/game/terror.ts';
import { seedRandom } from './random.ts';

const CLS: ClassName = 'sorceress';
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
/** What a run holds of its own and a bank never does: its Shattered Light seed, its thief, its spent charges. */
const RUN_OWN = { light: 123456, thief: { act: 2, at: 140, met: true as const }, charges: { 'charge:frostNova:8': 3 } };

/** A run's host without Pixi, as tests/heroKeepsLevel.test.ts has it. */
function fakeHost(cls: ClassName) {
  const kit = kitFor(cls)!;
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
    cls: () => cls,
    difficulty: () => world.difficulty,
    run: () => run,
    setRun: (r) => {
      run = r;
    },
    gearTotals: () => gearTotals({}),
    reset() {
      build = newBuild(kit, 'normal');
      const player = newPlayer(cls, {} as HeroView);
      world = { difficulty: 'normal', time: 0, kills: 0, gold: 0, act: 4, actStart: 0, player, events: [], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
      run = { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null };
    },
    hold: () => {},
    loadSkillArt: async () => {},
    settle: () => {},
    travel: async () => {},
  };
  host.reset();
  return host;
}

/** `host`'s hero `levels` levels on, a card at random each. */
function level(host: RunHost, levels: number) {
  const { world, build } = host;
  for (let i = 0; i < levels; i++) {
    const run = host.run();
    run.level++;
    build.level = world.player.level = run.level;
    (build.history ??= []).push('level');
    gainLevelLife(world.player);
    gearLevelUp(world.player, host.gearTotals(), run.level - 1);
    const choices = rollChoices(build);
    applyChoice(build, world, choices[Math.floor(simRandom() * choices.length)]);
  }
}

/**
 * A Sorceress banked at 40 as Hell's Baal fell, and her CONTINUE run in Terror 1's Act III standing at 50, holding
 * what a run holds of its own: Save and Exit's saved run. A tier run's, as only its end banks her (HOR-7682).
 */
function further(): Save {
  seedRandom(11);
  const host = fakeHost(CLS);
  level(host, 39);
  host.world.difficulty = 'hell';
  host.build.slots = difficultySlots('hell');
  host.world.time = 2400;
  const save: Save = { ...loadSave(CLS), unlocked: { [CLS]: 'hell' }, baalSlain: { [CLS]: 'hell' } };
  bankHero(save, clone(takeSnapshot(host)));
  openTerror(save, CLS);
  // Her ten levels' cards from a stream of their own, whatever the offers' roll draws (HOR-8155 took the farm's draws
  // out of it): one whose picks hold Nightmare's 8 skills at most, as the version 9 snapshot below reads her there.
  seedRandom(13);
  level(host, 10);
  const stands = clone(takeSnapshot(host));
  keepRun(save, { ...stands, difficulty: 'hell', act: 3, time: 3600, run: { ...stands.run, terror: 1, continuedAt: 2400, pastBaal: 1, ...RUN_OWN } });
  return save;
}

/** A bank as 20261026.4 wrote one from such a run: the run's own counters left in it. */
function leakedBank(save: Save): SavedRun {
  const bank = clone(keptHero(save, CLS)!);
  return { ...bank, run: { ...bank.run, ...RUN_OWN } };
}

const ownKeys = (hero: SavedRun) => Object.keys(hero.run).filter((key) => key in RUN_OWN || key === 'terror');

beforeEach(() => localStorage.clear());

describe("a bank keeps a bank's counters, never the run's (HOR-3680)", () => {
  test('a new start over a further-along CONTINUE run banks her at 50 without its light, thief or charges', () => {
    const save = further();
    expect(standingBank(save, CLS)!.run.level).toBe(50);
    expect(ownKeys(standingBank(save, CLS)!)).toEqual([]);
    expect(bankSavedRun(save, CLS)).toBe(true);
    const bank = keptHero(save, CLS)!;
    expect(bank.run.level).toBe(50);
    expect(ownKeys(bank)).toEqual([]);
    // Her next run rolls its own: no thief met, no light, every charge full.
    expect(ownKeys(heroStart(save, CLS, 'hell')!.run)).toEqual([]);
  });

  test('so carried by a save code she comes in at 50, not level 1', async () => {
    const save = further();
    bankSavedRun(save, CLS);
    const read = await readSaveCode(await saveCode(save));
    expect('save' in read && read.save.heroes?.[CLS]?.kept?.run.level).toBe(50);
  });

  test('takeSnapshot and bankAsStands keep only the keys a strict read takes', () => {
    const save = further();
    const run = save.heroes![CLS]!.run!;
    // Over her bank, and as the waves' restart banks a run with none (meta.ts bankRunAsStands: in Act V).
    for (const bank of [bankAsStands(keptHero(save, CLS)!, run), { ...bankAsStands(run, run), act: 5 }]) {
      expect(ownKeys(bank)).toEqual([]);
      expect(readKept(clone(bank), CLS, true)).not.toBeNull();
    }
  });
});

describe('a bank already saved with them comes back (HOR-3680)', () => {
  test("20261026.4's code: the hero comes in at her level, the run's own counters stripped", async () => {
    const save = further();
    bankSavedRun(save, CLS);
    save.heroes![CLS]!.kept = leakedBank(save);
    delete save.heroes![CLS]!.run;
    const read = await readSaveCode(await saveCode(save));
    if (!('save' in read)) throw new Error(read.error);
    const bank = read.save.heroes?.[CLS]?.kept;
    expect(bank?.run.level).toBe(50);
    expect(ownKeys(bank!)).toEqual([]);
  });

  test("this browser's own save: read with them stripped, nothing set aside", () => {
    const save = further();
    bankSavedRun(save, CLS);
    save.heroes![CLS]!.kept = leakedBank(save);
    expect(writeSave(save)).toBe(true);
    const back = loadSave(CLS);
    expect(back.heroes?.[CLS]?.kept?.run.level).toBe(50);
    expect(ownKeys(back.heroes![CLS]!.kept!)).toEqual([]);
    expect(Object.keys(localStorage).filter((key) => key.includes('aside'))).toEqual([]);
  });

  test('a strict read strips them; a tier in a bank, or a key no build writes, is still refused', () => {
    const save = further();
    bankSavedRun(save, CLS);
    const leaked = leakedBank(save);
    expect(ownKeys(readKept(clone(leaked), CLS, true)!)).toEqual([]);
    expect(readKept({ ...leaked, run: { ...leaked.run, terror: 3 } }, CLS, true)).toBeNull();
    expect(readKept({ ...leaked, run: { ...leaked.run, mystery: 1 } }, CLS, true)).toBeNull();
    // A version 9 snapshot (Save.snapshots) is read the same way.
    const hell = { ...leaked, difficulty: 'nightmare' as const, build: { ...leaked.build, slots: difficultySlots('nightmare') } };
    expect(ownKeys(readSnapshot(clone(hell), CLS, 'hell', true)!)).toEqual([]);
    // And a replay from it starts as a new run, the thief and light its own.
    expect(ownKeys(replayStart(readKept(clone(leaked), CLS)!, 'normal', 0))).toEqual([]);
  });
});
