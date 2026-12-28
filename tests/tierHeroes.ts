// Heroes in the tiers as the game makes them, for the tests that send their runs to the real service
// (tests/wavesLeaderboard.test.ts, tests/legitLives.test.ts): a bank built card by card, the game's item ids, the record's
// skill modifiers.
import { simRandom } from '../src/game/simRandom.ts';
import { newBelt } from '../src/game/belt.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearTotals } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { SKILL_MODS } from '../src/game/skillMods.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, newBuild, rollChoices, type Build } from '../src/game/upgrades.ts';

/** A run's host without Pixi (tests/legitAgain.test.ts's). */
export function fakeHost(cls: ClassName) {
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
      build = newBuild(kit, 'hell');
      const player = newPlayer(cls, {} as HeroView);
      world = { difficulty: 'hell', time: 0, kills: 0, gold: 0, act: 4, actStart: 0, player, events: [], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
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

/** `cls`'s bank at `level` as Hell's Baal fell, a card at random each level, her clock `clock` seconds. */
export function bankAt(cls: ClassName, level: number, clock: number): SavedRun {
  const host = fakeHost(cls);
  const { world, build } = host;
  for (let i = 1; i < level; i++) {
    const run = host.run();
    run.level++;
    build.level = world.player.level = run.level;
    (build.history ??= []).push('level');
    const choices = rollChoices(build);
    if (choices.length) applyChoice(build, world, choices[Math.floor(simRandom() * choices.length)]);
  }
  host.world.time = clock;
  return JSON.parse(JSON.stringify(takeSnapshot(host))) as SavedRun;
}

/** An item id as items.ts newId makes one, made at `ms` (the device's clock). */
export const idAt = (ms: number, n: number) => `${String(n).padStart(8, '0').slice(-8)}${ms.toString(36)}`;
/** The first of her skills with modifiers, and its first option: the record's `mods`. */
export function modsOf(build: { skills: readonly { id: string }[] }): Record<string, string> {
  const skill = build.skills.find((s) => SKILL_MODS[s.id]?.length);
  return skill ? { [skill.id]: SKILL_MODS[skill.id]![0].id } : {};
}
