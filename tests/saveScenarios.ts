// The saves a hero's paths leave (HOR-3680), for tests/saveRoundTrip.test.ts: a fresh hero's first run, a bank at Baal,
// CONTINUE past it, a new run over a further-along CONTINUE, Akara's start over, a saved Terror tier run, a hero
// 20261025.1 wrote at pastBaal 3, retired copies, and a bank 20261026.4 wrote with its run's own counters. Each is
// built through the game's own functions, from a run played without Pixi as tests/heroKeepsLevel.test.ts plays one.
import { simRandom } from '../src/game/simRandom.ts';
import '../src/game/skills.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { addRetired, bankHero, bankSavedRun, heroStart, keepRun, keptHero, loadSave, restartHero, savedRun, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { bankAsStands, takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { beginTier, openTerror, tierStart } from '../src/game/terror.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, difficultySlots, newBuild, rollChoices, type Build } from '../src/game/upgrades.ts';
import { seedRandom } from './random.ts';

export const CLS: ClassName = 'sorceress';
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
/** What a run holds of its own: its Shattered Light seed, its treasure thief, its gear's spent charges (HOR-3570). */
export const RUN_OWN = { light: 123456, thief: { act: 2, at: 140, met: true as const }, charges: { 'charge:frostNova:8': 3 } };

/** A run's host without Pixi. */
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

/** The hero playing on `difficulty`, `levels` levels from 1, its slots its own. */
function playing(levels: number, difficulty: 'normal' | 'nightmare' | 'hell') {
  seedRandom(levels * 7 + difficulty.length);
  const host = fakeHost(CLS);
  level(host, levels);
  host.world.difficulty = difficulty;
  if (difficulty !== 'normal') host.build.slots = difficultySlots(difficulty);
  host.world.time = 1800;
  return host;
}

/** A save with nothing of the hero's yet: Charsi's Resurrect bought, so a saved run's revives fit. */
const empty = (): Save => ({ ...loadSave(CLS), ranks: { resurrect: 2 } });

/** A save whose hero is banked as `difficulty`'s Baal fell at `at`. */
function banked(at: number, difficulty: 'normal' | 'nightmare' | 'hell'): { save: Save; host: RunHost } {
  const host = playing(at - 1, difficulty);
  const next = { normal: 'nightmare', nightmare: 'hell', hell: 'hell' } as const;
  const save: Save = { ...empty(), unlocked: { [CLS]: next[difficulty] }, baalSlain: { [CLS]: difficulty } };
  bankHero(save, clone(takeSnapshot(host)));
  return { save, host };
}

/** `host`'s run as Save and Exit keeps it, `levels` on, at `act` of `difficulty`, with a run's own counters. */
function saved(host: RunHost, levels: number, difficulty: 'normal' | 'nightmare' | 'hell', act: number, continued: boolean): SavedRun {
  level(host, levels);
  if (difficulty !== 'normal') host.build.slots = difficultySlots(difficulty);
  const run = clone(takeSnapshot(host));
  return { ...run, difficulty, act, time: 3000, run: { ...run.run, ...(continued && { continuedAt: 1800, pastBaal: 1 }), ...RUN_OWN } };
}

/** `cls` at `level` on `difficulty`'s `act`, gone on past Baal `pastBaal` times, as 20261025.1 wrote her (HOR-3172). */
function pastBaalHero(level: number, act: number, pastBaal: number): SavedRun {
  return {
    version: 1,
    cls: CLS,
    difficulty: 'hell',
    act,
    time: 1800,
    run: { xp: 0, level, pendingLevelUps: 0, pendingChests: [], buildFullAt: null, continuedAt: 900, pastBaal },
    build: { level, skills: [], passives: {}, banished: [], attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, trees: [0, 0, 0], rerolls: 2, skips: 2, banishes: 2, history: Array.from({ length: level - 1 }, () => 'level'), slots: difficultySlots('hell') },
    hero: { revives: 0 },
    world: { kills: 0, belt: null },
  };
}

export interface Scenario {
  name: string;
  /** The save as the game holds it in memory, to be written. */
  save: () => Save;
  /** The bank's and run's levels it must come back with: never level 1 where she was further. */
  levels: { kept?: number; run?: number; retired?: number };
}

export const SCENARIOS: Scenario[] = [
  {
    name: "a fresh hero's first run, saved in Normal's Act II",
    save: () => {
      const save = empty();
      keepRun(save, saved(playing(0, 'normal'), 7, 'normal', 2, false));
      return save;
    },
    levels: { run: 8 },
  },
  {
    name: "a run banked as Normal's Baal fell",
    save: () => banked(30, 'normal').save,
    levels: { kept: 30 },
  },
  {
    name: 'CONTINUE: her run gone on into Nightmare, saved in Act II',
    save: () => {
      const { save, host } = banked(30, 'normal');
      keepRun(save, saved(host, 3, 'nightmare', 2, true));
      return save;
    },
    levels: { kept: 30, run: 33 },
  },
  {
    name: "a new run over a further-along CONTINUE run: its levels gone (HOR-7682), the new run saved from the bank",
    save: () => {
      const { save, host } = banked(30, 'normal');
      keepRun(save, saved(host, 6, 'nightmare', 3, true));
      bankSavedRun(save, CLS);
      const start = heroStart(save, CLS, 'nightmare')!.run;
      keepRun(save, { ...start, run: { ...start.run, ...RUN_OWN } });
      return save;
    },
    levels: { kept: 30, run: 30 },
  },
  {
    name: 'a bank 20261024.1 to HOR-7682 kept as a further-along Nightmare run stood, the new run saved',
    save: () => {
      const { save, host } = banked(30, 'normal');
      keepRun(save, saved(host, 6, 'nightmare', 3, true));
      bankHero(save, bankAsStands(keptHero(save, CLS)!, savedRun(save, CLS)!));
      const start = heroStart(save, CLS, 'nightmare')!.run;
      keepRun(save, { ...start, run: { ...start.run, ...RUN_OWN } });
      return save;
    },
    levels: { kept: 36, run: 36 },
  },
  {
    name: "Akara's start over: the hero retired whole, a new one in her place",
    save: () => {
      const { save } = banked(30, 'normal');
      if (!restartHero(save, CLS)) throw new Error('Akara would not start her over');
      keepRun(save, saved(playing(0, 'normal'), 4, 'normal', 2, false));
      return save;
    },
    levels: { run: 5, retired: 30 },
  },
  {
    name: 'a saved Terror tier run over a Hell bank',
    save: () => {
      const { save } = banked(80, 'hell');
      openTerror(save, CLS);
      const offer = beginTier(save, CLS, 0)!;
      const start = tierStart(keptHero(save, CLS)!, offer, 0);
      keepRun(save, { ...start, run: { ...start.run, ...RUN_OWN } });
      return save;
    },
    levels: { kept: 80, run: 80 },
  },
  {
    name: "a Hell hero's replay gone on past Baal a third time (pastBaal 3, 20261025.1's, HOR-3172)",
    save: () => {
      const save: Save = { ...empty(), unlocked: { [CLS]: 'hell' }, baalSlain: { [CLS]: 'hell' } };
      save.heroes = { [CLS]: { kept: pastBaalHero(90, 5, 3), run: pastBaalHero(91, 2, 3) } };
      return save;
    },
    levels: { kept: 90, run: 91 },
  },
  {
    name: 'retired copies: one banked, one whose saved run plays out',
    save: () => {
      const { save } = banked(50, 'nightmare');
      const other = banked(40, 'normal');
      const playOut = saved(other.host, 2, 'nightmare', 2, true);
      addRetired(save, CLS, [
        { kept: keptHero(other.save, CLS)!, reached: { unlocked: 'nightmare', baalSlain: 'normal' }, why: 'swap' },
        { kept: keptHero(other.save, CLS)!, run: playOut, reached: { unlocked: 'nightmare', baalSlain: 'normal' }, why: 'migration', playOut: true },
      ]);
      return save;
    },
    levels: { kept: 50, retired: 40 },
  },
  {
    name: "a bank 20261026.4 copied from a further-along run, the run's light, thief and charges in it (HOR-3680)",
    save: () => {
      const { save, host } = banked(30, 'normal');
      keepRun(save, saved(host, 6, 'nightmare', 3, true));
      // As 20261026.4 banked it, before HOR-7682 left a Nightmare run unbanked.
      bankHero(save, bankAsStands(keptHero(save, CLS)!, savedRun(save, CLS)!));
      const hero = save.heroes![CLS]!;
      hero.kept = { ...hero.kept!, run: { ...hero.kept!.run, ...RUN_OWN } };
      delete hero.run;
      return save;
    },
    levels: { kept: 36 },
  },
];
