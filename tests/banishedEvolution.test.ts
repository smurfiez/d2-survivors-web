// An evolution banished in Akara's re-draft stays banished (HOR-4139): a Necromancer banished Fire Golem's card to keep
// Iron Golem, and the run's first chest evolved it anyway. The ban holds until her next re-draft (HOR-4849,
// tests/evolutionBanHolds.test.ts), no chest evolves the skill meanwhile, the skill tree says so, and the re-draft's other bans still end with it (HOR-1405).
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { REQ_LEVELS } from '../src/game/classes/reqLevels.ts';
import ko from '../src/game/lang/ko.json';
import { redraftWritten, replayStart, resetSnapshot, snapshotStart } from '../src/game/resume.ts';
import { freshTierHero } from '../src/game/terror.ts';
import type { PassiveId, World } from '../src/game/types.ts';
import { catalystOf, evolutionBans, evolutionLine, evolutionState, newBuild, openChest, type Build } from '../src/game/upgrades.ts';

const necromancer = kitFor('necromancer')!;
const evolution = SKILLS.ironGolem.evolution!;
const catalyst = evolution.passive as PassiveId;

/** A Necromancer whose Iron Golem a chest would evolve: maxed, its catalyst held, at the level both open. */
function golemist(): Build {
  const level = Math.max(REQ_LEVELS[evolution.into], REQ_LEVELS[catalyst]);
  return { ...newBuild(necromancer), level, skills: [{ id: 'ironGolem', level: SKILLS.ironGolem.maxLevel, cooldown: 0 }], passives: { [catalyst]: 1 } };
}

test('Iron Golem evolves into Fire Golem', () => expect(evolution.into).toBe('fireGolem'));

test('a chest leaves Iron Golem be once Fire Golem is banished, and gives its picks as a maxed skill with nothing to evolve', () => {
  // treeSkills: the chest's picks may take a +1 to a skill tree, which raises the hero's (about 1 seed in 130 did, and threw).
  const world = { gold: 0, act: 1, player: { goldGain: 1, treeSkills: [0, 0, 0] } } as unknown as World;
  const build = golemist();
  expect(evolutionState(build, 'ironGolem')?.ready).toBe(true);
  build.banished.add('skill:fireGolem');
  expect(evolutionState(build, 'ironGolem')).toMatchObject({ ready: false, banished: true });
  const lines = openChest(build, world, true);
  expect(lines.some((line) => line.text.includes('evolved'))).toBe(false);
  expect(build.skills.map((s) => s.id)).toEqual(['ironGolem']);
});

test('the skill tree says the evolution is banished, not that a chest evolves it, and drops the catalyst badge', () => {
  const build = golemist();
  build.banished.add('skill:fireGolem');
  const line = evolutionLine(evolutionState(build, 'ironGolem')!);
  expect(line).toMatchObject({ head: "Banished: Iron Golem won't evolve into Fire Golem", needs: [], ready: false });
  expect(catalystOf(build, 'ironGolem')).toBeNull();
  expect((ko as Record<string, string>)["Banished: * won't evolve into *"]).toBeTruthy();
});

test('evolutionBans keeps an evolution and drops the rest', () => {
  expect(evolutionBans(['skill:fireGolem', 'skill:corpseExplosion', 'passive:golemMastery', 'attribute:strength'])).toEqual(['skill:fireGolem']);
});

test("the re-draft's ban on an evolution holds on the hero until her next re-draft, its other bans end with it", () => {
  const hero = freshTierHero('necromancer');
  const build = golemist();
  build.banished.add('skill:fireGolem');
  build.banished.add('skill:corpseExplosion');
  const written = redraftWritten(hero, build, 0);
  expect(written.build.banished).toEqual(['skill:fireGolem']);
  // Her next run, onward past Baal or replayed from a waypoint, starts with it.
  expect(snapshotStart(written, 0).build.banished).toEqual(['skill:fireGolem']);
  expect(replayStart(written, 'normal', 0).build.banished).toEqual(['skill:fireGolem']);
  // Akara's next reset gives the whole class back.
  expect(resetSnapshot(written, necromancer).build.banished).toEqual([]);
});

test("the re-draft's banish hint says how long its bans last, in both languages", () => {
  const hint = 'Pick a card to banish it: an evolution until your next re-draft, any other for this re-draft';
  expect(readFileSync('src/game/hud.ts', 'utf8')).toContain(`'${hint}'`);
  expect((ko as Record<string, string>)[hint]).toContain('다음 다시 뽑기까지');
});
