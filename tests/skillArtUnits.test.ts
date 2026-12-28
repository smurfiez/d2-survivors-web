// What a summoning skill raises must be what its art plan loads (classes/skillArt.ts, classes/art.ts): a summon whose
// unit isn't in the plan finds no art in world.art.summons and is drawn as the placeholder dot. HOR-830: Summon
// Grizzly raises spirit wolves with the rest of its pack, but its plan had no spiritWolf, so a saved Druid's spirit
// wolves were bright white dots after a restart (in a run that evolved there, Summon Spirit Wolf's art was still in).
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld } from './castWorld.ts';
import { CLASS_ART } from '../src/game/classes/skillArt.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { SkillId } from '../src/game/classes/index.ts';

/** The summons' units a cast of `id` asks world.art.summons for, cast as the game casts it. */
function unitsAsked(cls: ClassName, id: SkillId) {
  const world = castWorld(cls);
  const asked = new Set<string>();
  world.art.summons = new Proxy({}, {
    get: (_target, key) => {
      if (typeof key === 'string') asked.add(key);
      return undefined;
    },
  });
  castOnce(world, build({ [id]: 1 }), id, 1);
  return [...asked].sort();
}

describe('each summoning skill loads the art of everything it raises', () => {
  for (const [cls, plan] of Object.entries(CLASS_ART) as [ClassName, (typeof CLASS_ART)[ClassName]][]) {
    for (const [id, art] of Object.entries(plan.skills) as [SkillId, { units?: string[] } | undefined][]) {
      if (!art?.units?.length) continue;
      test(`${cls} ${id}`, () => {
        expect(art.units).toEqual(expect.arrayContaining(unitsAsked(cls, id)));
      });
    }
  }
});

test('Summon Grizzly loads the spirit wolves it raises (HOR-830)', () => {
  expect(CLASS_ART.druid.skills.summonGrizzly?.units).toContain('spiritWolf');
});
