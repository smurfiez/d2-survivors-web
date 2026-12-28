// Akara's re-draft gives a hero's attribute picks back as unspent stat points (resume.ts resetSnapshot). Players lost
// them twice over: the camp stood her with them and no "+", her stats at base, so they read as gone (HOR-2900); and
// placed in a run, CONTINUE handed them back, the saved run being the hero as the act began (HOR-2679). The camp now
// places them on the hero standing there and on her bank (meta.ts spendCampPoints), and a run's act start keeps those
// she carried in placed (runSave.ts pointsPlaced). And a skill modifier point on a skill she drafted away stayed on it,
// counted as used (HOR-2907): the re-draft frees it (skillModSave.ts freeUnheldMods).
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { bankHero, campSelf, keepRun, keptHero, loadSave, resetHero, savedRun, spendCampPoints, standingBank, writeSave, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { restoreRun, takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { RunSaver } from '../src/game/runSave.ts';
import { freeUnheldMods, modPoints, setSkillMod } from '../src/game/skillModSave.ts';
import { SKILL_MODS } from '../src/game/skillMods.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, autoAssign, bankPoints, newBuild, openChest, rollChoices, spendPoints, type Build } from '../src/game/upgrades.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

const CLS: ClassName = 'sorceress';

/** A run's host without Pixi, as tests/resetWithRun.test.ts has it. */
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

/** `host`'s hero `levels` levels on, a card at random each, a chest now and then. */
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
    if (i % 5 === 4) openChest(build, world, i % 10 === 9);
  }
}

/** Her bank at level 60, and her saved run on from it at 64, both reset by Akara. */
function resetHeroWithRun(): Save {
  seedRandom(11);
  const host = fakeHost(CLS);
  level(host, 59);
  host.world.time = 1800;
  const bank: SavedRun = JSON.parse(JSON.stringify(takeSnapshot(host)));
  level(host, 4);
  const run: SavedRun = { ...JSON.parse(JSON.stringify(takeSnapshot(host))), difficulty: 'nightmare', act: 3 };
  const save: Save = { ...loadSave(CLS), unlocked: { [CLS]: 'hell' } };
  bankHero(save, bank);
  keepRun(save, run);
  expect(resetHero(save, CLS)).toBe('free');
  return save;
}

beforeEach(() => localStorage.clear());

describe("the points Akara's re-draft gives back are placed in the camp (HOR-2900)", () => {
  test('on the hero the camp stands and on her bank, kept through a reload and a start that banks her', () => {
    const save = resetHeroWithRun();
    const run = savedRun(save, CLS)!;
    const bank = keptHero(save, CLS)!;
    expect(campSelf(save, CLS)).toBe(run);
    expect(run.build.unspent).toBeGreaterThan(10);
    expect(bank.build.unspent).toBeGreaterThan(10);

    expect(spendCampPoints(save, CLS, 'vitality', 10)).toBe(10);
    writeSave(save);
    const loaded = loadSave(CLS);
    for (const [now, was] of [
      [savedRun(loaded, CLS)!, run],
      [keptHero(loaded, CLS)!, bank],
    ] as const) {
      expect(now.build.attributes.vitality).toBe(was.build.attributes.vitality + 10);
      expect(now.build.unspent).toBe(was.build.unspent! - 10);
    }
    // A start that banks her as she stands (HOR-2607) takes them placed, not back to place again.
    expect(standingBank(loaded, CLS)!.build.unspent).toBe(bank.build.unspent! - 10);
  });

  test('CONTINUE plays her with them placed', async () => {
    const save = resetHeroWithRun();
    const was = savedRun(save, CLS)!;
    spendCampPoints(save, CLS, 'energy', 5);
    const host = fakeHost(CLS);
    await restoreRun(host, savedRun(save, CLS)!);
    expect(host.build.attributes.energy).toBe(was.build.attributes.energy + 5);
    expect(host.build.unspent).toBe(was.build.unspent! - 5);
  });

  test('with no saved run, on her bank; no more than she has; none for a hero with none', () => {
    const save = resetHeroWithRun();
    delete save.heroes![CLS]!.run;
    const unspent = keptHero(save, CLS)!.build.unspent!;
    expect(spendCampPoints(save, CLS, 'strength', unspent + 50)).toBe(unspent);
    expect(keptHero(save, CLS)!.build.unspent).toBeUndefined();
    expect(spendCampPoints(save, CLS, 'strength', 1)).toBe(0);
    expect(spendCampPoints(loadSave('amazon'), 'amazon', 'strength', 1)).toBe(0);
  });
});

describe('points placed in a run out of those she carried into the act stay placed (HOR-2679)', () => {
  test('Save and Exit or a closed tab keeps them; those the act gave stay at stake', async () => {
    const save = resetHeroWithRun();
    writeSave(save);
    const was = savedRun(save, CLS)!;
    const host = fakeHost(CLS);
    await restoreRun(host, was);
    const runSaver = new RunSaver(() => save, host);
    runSaver.started(CLS, true);
    runSaver.actBegan(3, 0);
    const { build, world } = host;
    // The act gives a level's points too; she places more than she carried in.
    const carried = build.unspent!;
    bankPoints(build);
    const placed = spendPoints(build, world.player, 'dexterity', carried + 3);
    runSaver.pointsPlaced('dexterity', placed);
    expect(runSaver.checkpoint()).toBe(true);
    const kept = savedRun(save, CLS)!;
    expect(kept.build.attributes.dexterity).toBe(was.build.attributes.dexterity + carried);
    expect(kept.build.unspent).toBeUndefined();
    // CONTINUE: none to place again.
    const again = fakeHost(CLS);
    await restoreRun(again, kept);
    expect(again.build.unspent ?? 0).toBe(0);
    expect(again.build.attributes.dexterity).toBe(was.build.attributes.dexterity + carried);
  });
});

describe("AUTO STATS's points out of those she carried into the act stay placed too (HOR-2988)", () => {
  test("a level-up's AUTO STATS: Save and Exit doesn't hand them back", async () => {
    const save = resetHeroWithRun();
    writeSave(save);
    const was = savedRun(save, CLS)!;
    const host = fakeHost(CLS);
    await restoreRun(host, was);
    const runSaver = new RunSaver(() => save, host);
    runSaver.started(CLS, true);
    runSaver.actBegan(3, 0);
    const { build, world } = host;
    const carried = build.unspent!;
    expect(carried).toBeGreaterThan(0);
    // A level banked, and AUTO STATS spends it all, the carried points with it (Game.offerLevelUp).
    bankPoints(build);
    const before = { ...build.attributes };
    expect(autoAssign(build, world.player)).toBe(carried + 5);
    runSaver.autoPlaced(before);
    expect(runSaver.checkpoint()).toBe(true);
    const kept = savedRun(save, CLS)!;
    expect(kept.build.unspent).toBeUndefined();
    const sum = (b: Pick<Build, 'attributes'>) => b.attributes.strength + b.attributes.dexterity + b.attributes.vitality + b.attributes.energy;
    expect(sum(kept.build)).toBe(sum(was.build) + carried);
    // CONTINUE: none to place again.
    const again = fakeHost(CLS);
    await restoreRun(again, kept);
    expect(again.build.unspent ?? 0).toBe(0);
  });
});

describe('a re-draft frees the modifier points on skills she no longer holds (HOR-2907)', () => {
  test('those on skills she holds stay; the rest come back free', () => {
    const save = loadSave(CLS);
    save.skillMods = { [CLS]: { points: 3, on: {} } };
    expect(setSkillMod(save, CLS, 'frozenOrb', firstOption('frozenOrb'))).toBe(true);
    expect(setSkillMod(save, CLS, 'thunderStorm', firstOption('thunderStorm'))).toBe(true);
    expect(modPoints(save, CLS)).toMatchObject({ used: 2, free: 1 });
    expect(freeUnheldMods(save, CLS, ['frozenOrb', 'chainLightning'])).toBe(1);
    expect(save.skillMods[CLS]!.on).toEqual({ frozenOrb: save.skillMods[CLS]!.on.frozenOrb });
    expect(modPoints(save, CLS)).toMatchObject({ used: 1, free: 2 });
  });
});

/** The first of `skill`'s modifier options. */
const firstOption = (skill: string) => SKILL_MODS[skill]![0].id;

describe("a re-draft keeps an evolution's carried base option (HOR-4848)", () => {
  test("Raise Skeleton's option stays while Revive is held, and comes back free once it isn't", () => {
    const NEC: ClassName = 'necromancer';
    expect((kitFor(NEC)!.skills as Record<string, { evolution?: { into: string } }>).raiseSkeleton.evolution?.into).toBe('revive');
    const save = loadSave(NEC);
    save.skillMods = { [NEC]: { points: 2, on: {} } };
    expect(setSkillMod(save, NEC, 'raiseSkeleton', firstOption('raiseSkeleton'))).toBe(true);
    // The build holds Revive (evolveSkill renames the slot), not Raise Skeleton.
    expect(freeUnheldMods(save, NEC, ['revive', 'boneSpear'])).toBe(0);
    expect(save.skillMods[NEC]!.on.raiseSkeleton).toBe(firstOption('raiseSkeleton'));
    expect(modPoints(save, NEC)).toMatchObject({ used: 1, free: 1 });
    // Re-drafted without it: free again, as before.
    expect(freeUnheldMods(save, NEC, ['boneSpear'])).toBe(1);
    expect(save.skillMods[NEC]!.on).toEqual({});
  });
});
