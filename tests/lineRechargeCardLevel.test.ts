// HOR-9338: a "+2 Grim Ward" line on a Barbarian's helm, with Lure, piled totems under a portal at Terror 614. Her own
// class's skill a "+N" line gives her recharges as her learned skill would (HOR-9296), and a learned skill recharges
// at its card level, never faster for gear's +skills (HOR-901). The line's recharge read castAt's hard level, which for
// a skill without damage is the level it casts at, her +all skills in it with no cap at the skill's max: at +20 all
// skills a +2 line recharged in a third of a maxed learned Grim Ward's time.
import { afterEach, describe, expect, test, vi } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { build, castFor, castWorld, dummy, SKILLS } from './castWorld.ts';
import { castShare } from '../src/game/fcr.ts';
import { gearRecharge, updateGearSkills } from '../src/game/gearSkills.ts';
import { SimRandom, useSimRandom } from '../src/game/simRandom.ts';
import type { SkillState } from '../src/game/types.ts';

const DT = 1 / 60;
const ALL_SKILLS = 20;

/** A Barbarian with +20 all skills and Lure on Grim Ward, before a pack: from a "+2" line (`line`) or learned at 2. */
function barbarian(line: boolean) {
  useSimRandom(new SimRandom(9338));
  const pack = Array.from({ length: 12 }, (_, i) => dummy(150 + (i % 4) * 20, (Math.floor(i / 4) - 1) * 20));
  const world = castWorld('barbarian', pack);
  world.player.allSkills = ALL_SKILLS;
  world.player.gearSkills = {};
  world.player.skillLevels = line ? { grimWard: 2 } : {};
  world.player.skillMods = { grimWard: 'lure' };
  const learned = build(line ? {} : { grimWard: 2 });
  world.held = learned.skills as SkillState[];
  return { world, learned };
}

/** Grim Ward's casts that raised a totem over `seconds` of play. */
function casts(setup: ReturnType<typeof barbarian>, seconds: number, line: boolean) {
  const real = SKILLS.grimWard.cast;
  let n = 0;
  vi.spyOn(SKILLS.grimWard, 'cast').mockImplementation((w, ...rest) => {
    const fired = real(w, ...rest);
    if (fired) n++;
    return fired;
  });
  castFor(setup.world, setup.learned, seconds, (w) => {
    if (line) updateGearSkills(w, DT);
  });
  vi.restoreAllMocks();
  return n;
}

afterEach(() => vi.restoreAllMocks());

describe('her own class\'s "+N" line recharges at its card level, never faster for her +all skills (HOR-9338)', () => {
  test("a +2 Grim Ward line at +20 all skills recharges as Grim Ward learned at 2 does, not as level 22's", () => {
    const { world } = barbarian(true);
    const share = castShare(world.player);
    expect(gearRecharge(world.player, { id: 'grimWard', own: true, level: 2 }, 2 + ALL_SKILLS)).toBeCloseTo(SKILLS.grimWard.cooldown(2) * share);
  });

  test('over 40 s the line raises as many totems as the learned skill, with Lure on both', () => {
    const seconds = 40;
    const learned = casts(barbarian(false), seconds, false);
    const line = casts(barbarian(true), seconds, true);
    expect(learned).toBeGreaterThan(1);
    expect(line).toBeLessThanOrEqual(learned + 1);
  });

  test("a line past the skill's max recharges at the max, as a maxed learned skill", () => {
    const { world } = barbarian(true);
    const share = castShare(world.player);
    expect(gearRecharge(world.player, { id: 'grimWard', own: true, level: 12 }, 12 + ALL_SKILLS)).toBeCloseTo(SKILLS.grimWard.cooldown(SKILLS.grimWard.maxLevel) * share);
  });
});
