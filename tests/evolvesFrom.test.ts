// HOR-579: the skill tree's hover over an evolution (Glacial Spike) said in plain grey "Evolves from Ice Blast with Faster
// Cast Rate", so a Sorceress holding Faster Cast Rate saw nothing mark it as hers. From a base the build holds it now
// reads as the base's own line does: each need white once met, red until.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import type { PassiveId } from '../src/game/types.ts';
import { evolutionLine, evolutionState, evolvesFromLine, newBuild, type Build } from '../src/game/upgrades.ts';

const sorceress = kitFor('sorceress')!;

function build(level: number, iceBlast: number, passives: Partial<Record<PassiveId, number>>): Build {
  return { ...newBuild(sorceress), level, skills: [{ id: 'iceBlast' as SkillId, level: iceBlast, cooldown: 0 }], passives };
}

const base = (b: Build) => evolutionLine(evolutionState(b, 'iceBlast' as SkillId)!);

describe("an evolution's hover marks what its base already has (HOR-579)", () => {
  test('Faster Cast Rate held reads as met beside what is still missing', () => {
    expect(SKILLS.iceBlast.evolution?.into).toBe('glacialSpike');
    const line = evolvesFromLine('glacialSpike' as SkillId, base(build(10, 2, { fcr: 2 })))!;
    expect(line.head).toBe('Evolves from Ice Blast:');
    expect(line.needs.map((n) => `${n.met ? '+' : '-'}${n.text}`)).toEqual(['-max 2/8', '+Faster Cast Rate', expect.stringMatching(/^-from level \d+$/)]);
  });

  test('without it, it reads as missing; a ready base says a chest evolves it', () => {
    expect(evolvesFromLine('glacialSpike' as SkillId, base(build(10, 2, {})))!.needs[1]).toEqual({ text: 'Faster Cast Rate', met: false });
    const ready = evolvesFromLine('glacialSpike' as SkillId, base(build(99, 8, { fcr: 1 })))!;
    expect(ready).toEqual({ head: 'A chest now evolves Ice Blast into Glacial Spike', needs: [], ready: true, into: 'glacialSpike' });
  });

  test("none while the base isn't held, or for a skill that evolves from nothing", () => {
    expect(evolvesFromLine('glacialSpike' as SkillId, undefined)).toBeNull();
    expect(evolvesFromLine('iceBlast' as SkillId, base(build(10, 2, {})))).toBeNull();
  });
});
