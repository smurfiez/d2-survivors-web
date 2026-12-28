// HOR-4849 (the owner, 2 Nov: "Fix Banish first"): an evolution banished in a re-draft (Akara's, or a Token of
// Absolution's) holds for the hero until her next re-draft. It ended at her next Baal: the bank there (resume.ts
// takeSnapshot) kept none of her banished cards, so a Terror Necromancer's next tier evolved the Iron Golem she'd kept
// by banishing Fire Golem at its first chest (HOR-4824, HOR-5713). Banish is the one way to keep such a skill: Iron
// Golem, Lightning Sentry, Spirit Wolf and Maul evolve at the next chest with no choice. Every other banished card still
// ends at Baal (HOR-738, HOR-1405). Each path a bank takes is checked: the bank at Baal, the next tier's chest, the
// start onward past Baal, Akara's re-draft, a Token's in a run, the save written and read back, and a save code.
import { beforeEach, describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { REQ_LEVELS } from '../src/game/classes/reqLevels.ts';
import { newBelt } from '../src/game/belt.ts';
import { handOver } from '../src/game/cainRewards.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearTotals, type Item } from '../src/game/items.ts';
import { absolveInRun, applyRunPowerUps, bankHero, heroStart, keepRedraft, keepRun, keptHero, loadSave, readSaveCode, redraftBuild, resetHero, savedRun, saveCode, writeSave, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { goOnPastBaal, readKept, redraftWritten, restoreRun, takeSnapshot, type RunCounters, type RunHost } from '../src/game/resume.ts';
import { tierStart } from '../src/game/terror.ts';
import type { PassiveId, SkillId, World } from '../src/game/types.ts';
import { difficultySlots, evolutionBans, evolutionState, newBuild, openChest, type Build } from '../src/game/upgrades.ts';

const CLS: ClassName = 'necromancer';
const kit = kitFor(CLS)!;
const golem = SKILLS.ironGolem.evolution!;
const FIRE_GOLEM = `skill:${golem.into}`;
/** Another evolution of hers, for a later re-draft to banish. */
const OTHER = (() => {
  const into = Object.keys(kit.skills).flatMap((id) => {
    const evolution = SKILLS[id as SkillId].evolution;
    return evolution && evolution.into !== golem.into ? [`skill:${evolution.into}`] : [];
  });
  return into[0]!;
})();
/** Bans that end at Baal: a base skill's, a passive's, an attribute's. */
const RUN_BANS = ['skill:corpseExplosion', 'passive:boneArmor', 'attribute:strength'];
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const offer = { tier: 3, act: 1, affixes: [] };

beforeEach(() => localStorage.clear());

/** A save whose Necromancer has beaten Hell's Baal, Cain freed. */
function saveWith(): Save {
  const save = loadSave(CLS);
  save.unlocked = { [CLS]: 'hell' };
  save.baalSlain = { [CLS]: 'hell' };
  save.cain = { freed: CLS, quests: { [CLS]: {} } };
  save.gold = 0;
  return save;
}

/** A run of hers without Pixi, as Game.reset makes one: Charsi's ranks on its build. */
function runOf(save: () => Save, difficulty: 'normal' | 'nightmare' | 'hell' = 'hell') {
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
    cls: () => CLS,
    difficulty: () => world.difficulty,
    run: () => run,
    setRun: (r) => {
      run = r;
    },
    gearTotals: () => gearTotals({}),
    reset() {
      build = newBuild(kit, difficulty);
      applyRunPowerUps(save(), build);
      const player = newPlayer(CLS, {} as HeroView);
      world = { difficulty, time: 0, kills: 0, gold: 0, act: 0, actStart: 0, player, events: [], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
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

/**
 * `host`'s hero as Baal falls in Act V, her Iron Golem one a chest evolves (maxed, Golem Mastery held, at the level both
 * open), and `banished` the cards banished on her.
 */
function golemist(host: RunHost, banished: string[]) {
  const level = Math.max(REQ_LEVELS[golem.into], REQ_LEVELS[golem.passive as PassiveId]);
  const { build, world } = host;
  build.level = world.player.level = host.run().level = level;
  build.skills = [{ id: 'ironGolem', level: SKILLS.ironGolem.maxLevel, cooldown: 0 }];
  build.passives = { [golem.passive]: 1 };
  build.history = [...Array.from({ length: level - 1 }, () => 'level'), `passive:${golem.passive}`];
  build.banished = new Set(banished);
  if (world.difficulty !== 'normal') build.slots = difficultySlots(world.difficulty);
  world.act = 4;
  world.time = 3600;
}

/** A bank of hers as Hell's Baal fell, an evolution and three other cards banished. */
function bankedGolemist() {
  const save = saveWith();
  const host = runOf(() => save);
  golemist(host, [FIRE_GOLEM, ...RUN_BANS]);
  const bank = clone(takeSnapshot(host));
  bankHero(save, bank);
  return { save, bank };
}

/** A tier run started from her bank (Game.startTier: terror.ts tierStart, restoreRun), as a new run. */
async function tierRun(save: Save) {
  const host = runOf(() => save);
  await restoreRun(host, tierStart(keptHero(save, CLS)!, offer, 0), { newRun: true });
  return host;
}

/** Whether a chest opened in `host`'s run evolves Iron Golem. */
function chestEvolves(host: RunHost) {
  // Her skill trees too (HOR-6101): a chest that picks a tree level adds to them, and the stand-in without them threw
  // now and then (1 chest in 300 in a probe, the save-code case about 1 run in 15), where a real hero always has them.
  openChest(host.build, { gold: 0, act: 1, player: { goldGain: 1, treeSkills: [0, 0, 0] } } as unknown as World, true);
  return !host.build.skills.some((s) => s.id === 'ironGolem');
}

describe('a re-draft\'s evolution ban holds past Baal (HOR-4849)', () => {
  test("the bank at Baal keeps the evolution's ban and drops every other", () => {
    const { bank } = bankedGolemist();
    expect(bank.build.banished).toEqual([FIRE_GOLEM]);
  });

  test("so the next tier's first chest leaves Iron Golem be, where it evolved it into Fire Golem", async () => {
    const { save } = bankedGolemist();
    const host = await tierRun(save);
    expect([...host.build.banished]).toEqual([FIRE_GOLEM]);
    expect(evolutionState(host.build, 'ironGolem')).toMatchObject({ ready: false, banished: true });
    expect(chestEvolves(host)).toBe(false);
    // And at that tier's end she's banked with it again, tier after tier.
    host.world.act = 4;
    expect(takeSnapshot(host).build.banished).toEqual([FIRE_GOLEM]);
    // A hero who never banished it: the same chest evolves it, as ever.
    const fresh = runOf(() => save);
    golemist(fresh, []);
    expect(chestEvolves(fresh)).toBe(true);
  });

  test('a bank at Nightmare\'s Baal goes on into Hell with it, its other bans gone (goOnPastBaal)', async () => {
    const save = { ...saveWith(), unlocked: { [CLS]: 'hell' as const }, baalSlain: { [CLS]: 'nightmare' as const } };
    const was = runOf(() => save, 'nightmare');
    golemist(was, [FIRE_GOLEM, ...RUN_BANS]);
    bankHero(save, clone(takeSnapshot(was)));
    const start = heroStart(save, CLS, 'hell')!;
    expect(start.onward).toBe(true);
    const host = runOf(() => save, 'nightmare');
    await restoreRun(host, start.run, { onward: true });
    // A card banished in the run since: it ends as the run goes on past Baal; the evolution's holds.
    host.build.banished.add('skill:corpseExplosion');
    // Game.enterNextDifficulty, as the onward start's travel takes it.
    goOnPastBaal(host.world, host.build);
    expect([host.world.difficulty, [...host.build.banished]]).toEqual(['hell', [FIRE_GOLEM]]);
    expect(chestEvolves(host)).toBe(false);
  });

  test("a run's other bans still end at Baal: none but the evolution's in the bank, none at CONTINUE TO NIGHTMARE", () => {
    const save = saveWith();
    const host = runOf(() => save, 'normal');
    golemist(host, RUN_BANS);
    expect(takeSnapshot(host).build.banished).toEqual([]);
    goOnPastBaal(host.world, host.build);
    expect([...host.build.banished]).toEqual([]);
  });
});

describe('her next re-draft clears it, and keeps only its own evolution bans (HOR-4849)', () => {
  test("Akara's: the reset gives every card back; the re-draft's new ban is the one her next bank holds", async () => {
    const { save } = bankedGolemist();
    save.gold = 1_000_000;
    expect(resetHero(save, CLS)).not.toBeNull();
    const hero = keptHero(save, CLS)!;
    expect(hero.build.banished).toEqual([]);
    // Game.redraftKept: the build it draws on, a card banished in it, written back at each card (redraftWritten).
    const build = redraftBuild(save, kit, hero, 'terror');
    expect([...build.banished]).toEqual([]);
    build.banished.add(OTHER);
    build.banished.add('skill:corpseExplosion');
    keepRedraft(save, CLS, redraftWritten(hero, build, 0));
    expect(keptHero(save, CLS)!.build.banished).toEqual([OTHER]);
    // Her next tier holds the new ban alone, and so does its bank at the end.
    const host = await tierRun(save);
    expect([...host.build.banished]).toEqual([OTHER]);
    host.world.act = 4;
    expect(takeSnapshot(host).build.banished).toEqual([OTHER]);
  });

  test("a Token of Absolution's in a run: the run's ban goes at once, and the re-draft's new one is banked at Baal", async () => {
    const { save } = bankedGolemist();
    const host = await tierRun(save);
    expect([...host.build.banished]).toEqual([FIRE_GOLEM]);
    ((save.cain!.quests ??= {})[CLS] ??= {}).M2 = 'o';
    const token = handOver(save, CLS).given.find((i: Item) => i.quest === 'M2')!;
    const absolved = absolveInRun(save, CLS, token, host, { redrafted: () => {} })!;
    expect(absolved.use.kind).toBe('used');
    // The run's build (resetRun) and her bank (resetSnapshot) both hold none.
    expect([...host.build.banished]).toEqual([]);
    expect(keptHero(save, CLS)!.build.banished).toEqual([]);
    // Game.redraftLive: a card banished in it, then its bans end but an evolution's.
    host.build.banished.add(OTHER);
    host.build.banished.add('passive:boneArmor');
    host.build.banished = new Set(evolutionBans(host.build.banished));
    host.world.act = 4;
    expect(takeSnapshot(host).build.banished).toEqual([OTHER]);
  });
});

describe('the save keeps it (HOR-4849)', () => {
  test('written and read back, her bank and her saved run hold the ban', () => {
    const { save, bank } = bankedGolemist();
    keepRun(save, { ...clone(bank), act: 2 });
    expect(writeSave(save)).toBe(true);
    const back = loadSave(CLS);
    expect(keptHero(back, CLS)!.build.banished).toEqual([FIRE_GOLEM]);
    expect(savedRun(back, CLS)!.build.banished).toEqual([FIRE_GOLEM]);
    expect(Object.keys(localStorage).filter((key) => key.includes('aside'))).toEqual([]);
  });

  test("a save code carries it to another device, the strict read taking it", async () => {
    const { save, bank } = bankedGolemist();
    expect(readKept(clone(bank), CLS, true)!.build.banished).toEqual([FIRE_GOLEM]);
    const read = await readSaveCode(await saveCode(save));
    if (!('save' in read)) throw new Error(read.error);
    expect(read.save.heroes?.[CLS]?.kept?.build.banished).toEqual([FIRE_GOLEM]);
    // And its next tier there leaves Iron Golem be.
    const host = await tierRun(read.save);
    expect(chestEvolves(host)).toBe(false);
  });
});
