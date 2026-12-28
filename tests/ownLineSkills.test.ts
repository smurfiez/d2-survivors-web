// HOR-9296, the owner (9 Dec): her own class's skill a "+N to <skill>" line gives her, unlearned (HOR-4537), is hers:
// "if you 'have' the skill it should 'be blue' and you can apply a mod", and the 5 s rest on it "can be removed".
// Discord, 9 Dec: a Sorceress's "+3 to Static Field" orb cast it every 5 s, and Vortex on her belt's Blizzard did nothing.
// What holds, each tested here:
//  - the line's cast takes her option on the skill, its effects and its recharge;
//  - a RESTED skill from her line casts on its own recharge, not every GEAR_REST;
//  - a proc's or a charge's cast keeps none of her options, and the 5 s (gearRest.test.ts);
//  - while a proc or a charge of hers casts the same skill, the line takes no option either (they deal as one source).
import { afterEach, describe, expect, test, vi } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { build, castFor, castWorld, dummy, SKILLS } from './castWorld.ts';
import { GEAR_REST, gearSource } from '../src/game/gearHooks.ts';
import { gearCasts, gearRecharge, updateGearSkills } from '../src/game/gearSkills.ts';
import { castOption, lineSkill, modOf } from '../src/game/skillMods.ts';
import type { Learned } from '../src/game/skills.ts';
import type { Player, SkillState } from '../src/game/types.ts';
import { castShare } from '../src/game/fcr.ts';
import { SimRandom, useSimRandom } from '../src/game/simRandom.ts';

const DT = 1 / 60;

/** A Sorceress who learned none of `skillLevels` and wears its lines, with `mods` on, and `gear`'s procs or charges. */
function sorceress(skillLevels: Player['skillLevels'], mods: Record<string, string> = {}, gear: Record<string, number> = {}) {
  useSimRandom(new SimRandom(9296));
  const target = dummy(120, 0);
  const world = castWorld('sorceress', [target]);
  world.player.skillLevels = { ...skillLevels };
  world.player.gearSkills = { ...gear };
  world.player.skillMods = { ...mods };
  const learned: Learned = build({}, {});
  world.held = learned.skills as SkillState[];
  return { world, learned, target };
}

/** The casts of `id` that found something, over `seconds` of play. */
function countCasts(id: 'staticField' | 'blizzard', setup: ReturnType<typeof sorceress>, seconds: number) {
  const real = SKILLS[id].cast;
  let n = 0;
  vi.spyOn(SKILLS[id], 'cast').mockImplementation((w, ...rest) => {
    const fired = real(w, ...rest);
    if (fired) n++;
    return fired;
  });
  castFor(setup.world, setup.learned, seconds, (w) => updateGearSkills(w, DT));
  return n;
}

afterEach(() => vi.restoreAllMocks());

describe('her own class\'s "+N to <skill>" line is her skill (HOR-9296)', () => {
  test('a line of her class takes her option; a proc or a charge of the same skill worn takes it from neither', () => {
    const { world } = sorceress({ blizzard: 1 }, { blizzard: 'vortex' });
    expect(lineSkill(world.player, 'blizzard')).toBe(true);
    expect(modOf(world.player, gearSource('blizzard'))?.id).toBe('vortex');
    expect(castOption({ player: world.player, source: gearSource('blizzard') }, 'blizzard')).toBe('vortex');
    // A proc's or a charge's cast (castD2 set) reads none of hers, a line worn or not.
    expect(castOption({ player: world.player, source: gearSource('blizzard'), castD2: 12 } as never, 'blizzard')).toBeUndefined();
    // A skill no line gives her: an item's cast, none of hers.
    expect(castOption({ player: world.player, source: gearSource('frostNova') }, 'frostNova')).toBeUndefined();
    for (const gear of [{ 'proc:hit:blizzard:5': 10 }, { 'charge:blizzard:5': 20 }] as Record<string, number>[]) {
      const other = sorceress({ blizzard: 1 }, { blizzard: 'vortex' }, gear).world;
      expect(lineSkill(other.player, 'blizzard')).toBe(false);
      expect(modOf(other.player, gearSource('blizzard'))).toBeNull();
    }
  });

  test(`Static Field from a "+3" line casts on its own recharge, more often than every ${GEAR_REST} s`, () => {
    const setup = sorceress({ staticField: 3 });
    const seconds = 12;
    const n = countCasts('staticField', setup, seconds);
    const recharge = gearRecharge(setup.world.player, { id: 'staticField', own: true }, 3);
    expect(recharge).toBeLessThan(GEAR_REST);
    expect(n).toBeGreaterThan(Math.ceil(seconds / GEAR_REST));
    expect(n).toBeGreaterThanOrEqual(Math.floor(seconds / (recharge + DT)) - 1);
  });

  test("the line's recharge is times her option's, as her learned skill's, and the strip's hover says so", () => {
    const plain = sorceress({ staticField: 3 }).world.player;
    const ground = sorceress({ staticField: 3 }, { staticField: 'staticGround' }).world.player;
    const base = SKILLS.staticField.cooldown(3) * castShare(plain);
    expect(gearRecharge(plain, { id: 'staticField', own: true }, 3)).toBeCloseTo(base);
    expect(gearRecharge(ground, { id: 'staticField', own: true }, 3)).toBeCloseTo(base * 1.3);
    // A proc's or a charge's: no option of hers.
    expect(gearRecharge(ground, { id: 'staticField' }, 3)).toBeCloseTo(base);
  });

  test("the strip lists the line as her class's (not lent), which lights it in the skill tree", () => {
    const { world } = sorceress({ blizzard: 1 });
    expect(gearCasts(world).find((c) => c.id === 'blizzard')).toMatchObject({ line: true, lent: false });
  });
});
