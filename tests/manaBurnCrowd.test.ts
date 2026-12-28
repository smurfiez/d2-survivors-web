// HOR-3403 (HOR-2865, HOR-3474, HOR-3475, HOR-3472): with a crowd on the hero in a Terror tier, her skills stopped:
// curses, spells and a Paladin's Charge. From tier 6 a tier's Mana Burn is the whole horde's (terrorAffixes.ts,
// randomUniques.ts MINION_MODS), and each of its hits set every skill's recharge back by the share of a D2 mana pool it
// burnt (skills.ts updateSkills, playerAfflictions.ts burnMana), "never past a whole one": per hit, so a crowd hitting
// every frame held every recharge at full and nothing ever cast. Now a skill is set back at most one whole recharge
// between two casts, as a pool once emptied refills and the next cast comes: under the crowd's burn it casts at half
// its pace at worst, never not at all.
import { describe, expect, test, vi } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { SKILLS } from '../src/game/skills.ts';
import { burnMana } from '../src/game/playerAfflictions.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import type { World } from '../src/game/types.ts';

/** How often each of `skills` casts in `seconds`, with `burn` mana burnt every frame (a crowd's Mana Burn hits). */
function casts(cls: string, skills: Partial<Record<SkillId, number>>, seconds: number, burn: number) {
  const counts: Record<string, number> = {};
  const spies = Object.keys(skills).map((id) => {
    const def = SKILLS[id as SkillId];
    const cast = def.cast;
    return vi.spyOn(def, 'cast').mockImplementation((w, l) => {
      const fired = cast(w, l);
      if (fired) counts[id] = (counts[id] ?? 0) + 1;
      return fired;
    });
  });
  const pack = Array.from({ length: 40 }, (_, i) => dummy(Math.cos(i) * 20, Math.sin(i) * 20));
  const world = castWorld(cls as never, pack);
  castFor(world, build(skills), seconds, (w: World) => void (burn && burnMana(w, burn)));
  for (const s of spies) s.mockRestore();
  return counts;
}

describe("a crowd's Mana Burn slows her skills, never stops them (HOR-3403)", () => {
  test("a Necromancer's curses and Bone Spirit cast under a Mana Burn horde, at half their pace at worst", () => {
    const skills = { weaken: 8, amplifyDamage: 8, boneSpirit: 1 } as const;
    const free = casts('necromancer', skills, 20, 0);
    // A whole pool burnt every frame: the most a horde can.
    const burnt = casts('necromancer', skills, 20, 1e6);
    for (const id of Object.keys(skills)) {
      expect(burnt[id] ?? 0, id).toBeGreaterThanOrEqual(Math.floor(free[id] / 2) - 1);
      expect(burnt[id] ?? 0, id).toBeLessThan(free[id]);
    }
  });

  test("a Paladin's Charge and Zeal too", () => {
    const skills = { charge: 8, zeal: 8 } as const;
    const free = casts('paladin', skills, 20, 0);
    const burnt = casts('paladin', skills, 20, 1e6);
    for (const id of Object.keys(skills)) expect(burnt[id] ?? 0, id).toBeGreaterThanOrEqual(Math.floor(free[id] / 2) - 1);
  });

  // HOR-3195: a Druid's Armageddon in a tier 12 Catacombs "stopped firing around half-way through", his spells with it.
  test("a Druid's Armageddon and his spells too", () => {
    const skills = { armageddon: 1, twister: 8, firestorm: 8, arcticBlast: 8 } as const;
    const free = casts('druid', skills, 30, 0);
    const burnt = casts('druid', skills, 30, 1e6);
    expect(free.armageddon).toBeGreaterThan(1);
    for (const id of Object.keys(skills)) expect(burnt[id] ?? 0, id).toBeGreaterThanOrEqual(Math.floor(free[id] / 2) - 1);
  });

});
