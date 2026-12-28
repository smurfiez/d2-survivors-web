// HOR-3341 (Korean player, Hell): Metalgrid's Iron Golem charge kept killing a Necromancer's own Fire Golem. A charge
// casts on its own here, and raise() let a new golem take the place of any other, so the charge's Iron Golem replaced
// his, his next Fire Golem replaced the charge's, and so on. Now what gear raises never takes the place of what his own
// skill raised; his own cast takes back the gear's.
import { describe, expect, test } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { build, castWorld, dummy } from './castWorld.ts';
import { updateSkills } from '../src/game/skills.ts';
import { updateProjectiles } from '../src/game/effects.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { minionsOf, type Minion } from '../src/game/minions.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { SkillState, World } from '../src/game/types.ts';

const DT = 1 / 60;
const necro = kitFor('necromancer')!;

/** Plays `seconds` of his own skills (`learned`), his update and the gear's charges; `everyFrame` sees each frame. */
function play(world: World, learned: ReturnType<typeof build>, seconds: number, everyFrame: () => void = () => {}) {
  const skills: SkillState[] = learned.skills.map((s) => ({ ...s, cooldown: 0 }));
  for (let t = 0; t < seconds; t += DT) {
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    updateSkills(world, { skills, passives: learned.passives }, DT);
    updateProjectiles(world, DT);
    necro.update!(world, DT);
    updateGearSkills(world, DT);
    world.time += DT;
    everyFrame();
  }
}

describe("gear's golem and his own (HOR-3341)", () => {
  test("Metalgrid's Iron Golem charge never replaces his own Fire Golem", () => {
    const world = castWorld('necromancer', [dummy(2000, 0)]);
    world.player.gearSkills = { 'charge:ironGolem:22': 60 };
    const fire = new Set<Minion>();
    play(world, build({ fireGolem: 1 }), 40, () => {
      for (const m of minionsOf(world, 'golem')) {
        expect(m.def.sound).toBe('fireGolem');
        fire.add(m);
      }
    });
    // One Fire Golem, raised once and standing all along.
    expect(fire.size).toBe(1);
  });

  test("the charge's golem stands while he has none, and his own cast takes its place", () => {
    const world = castWorld('necromancer', [dummy(2000, 0)]);
    world.player.gearSkills = { 'charge:ironGolem:22': 60 };
    play(world, build({}), 2);
    const golems = minionsOf(world, 'golem');
    expect(golems.map((m) => m.def.sound)).toEqual(['ironGolem']);
    // His own Iron Golem: his alone stands.
    play(world, build({ ironGolem: 1 }), 2);
    const now = minionsOf(world, 'golem');
    expect(now.length).toBe(1);
    expect(now[0]).not.toBe(golems[0]);
    expect(now[0].def.gear).toBeFalsy();
  });
});
