// HOR-8543 (Korean player, Terror 216): the damage meter named a Necromancer's Fire Golem "Clay Golem". Every golem
// dealt under its group's one source, 'golem', and the line took the first golem skill the build holds, Clay Golem
// when it holds none. Now each golem deals under its own skill's id, so the line names the golem that struck.
import { describe, expect, test } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { build, castWorld, dummy } from './castWorld.ts';
import { updateSkills } from '../src/game/skills.ts';
import { updateProjectiles } from '../src/game/effects.ts';
import { meterLines, newMeter } from '../src/game/damageMeter.ts';
import { namedLines, sourceTree } from '../src/game/damageLines.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { SkillState, World } from '../src/game/types.ts';

const DT = 1 / 60;
const necro = kitFor('necromancer')!;

function play(world: World, learned: ReturnType<typeof build>, seconds: number) {
  const skills: SkillState[] = learned.skills.map((s) => ({ ...s, cooldown: 0 }));
  for (let t = 0; t < seconds; t += DT) {
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    updateSkills(world, { skills, passives: learned.passives }, DT);
    updateProjectiles(world, DT);
    necro.update!(world, DT);
    world.time += DT;
  }
}

/** The meter's line names after `seconds` of a Necromancer holding `skills`, with `holds` saying what the build holds. */
function names(skills: Parameters<typeof build>[0], holds: (id: string) => boolean) {
  const world = castWorld('necromancer', [dummy(60, 0)]);
  world.meter = newMeter(0);
  play(world, build(skills), 20);
  return namedLines(meterLines(world.meter, world.time), holds).map((l) => l.name);
}

describe("the damage meter's golem line (HOR-8543)", () => {
  test('a Fire Golem\'s blows read Fire Golem when the build holds no golem skill of its own', () => {
    const got = names({ fireGolem: 1 }, () => false);
    expect(got).toContain('Fire Golem');
    expect(got).not.toContain('Clay Golem');
  });

  test('a Fire Golem\'s blows read Fire Golem though the build holds the Clay Golem too', () => {
    const got = names({ fireGolem: 1 }, (id) => id === 'clayGolem' || id === 'fireGolem');
    expect(got).toContain('Fire Golem');
    expect(got).not.toContain('Clay Golem');
  });

  test("a golem's line goes to its own skill's tree for Cain's One Tree quests", () => {
    expect(sourceTree('fireGolem', 'necromancer')).toBe(sourceTree('golem', 'necromancer', (id) => id === 'fireGolem'));
  });
});
