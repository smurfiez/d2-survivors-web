// HOR-854: a Nightmare Sorceress with seven of eight passives and Charged Bolt held never saw Telekinesis again. The last
// free slot was kept for Charged Bolt's catalyst, Energy Shield, which she passed over in every hand from level 24 to
// 69. A catalyst keeps the last slots only until it has been open for a few levels; then every passive comes again.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import type { PassiveId } from '../src/game/types.ts';
import { choiceKey, newBuild, rollChoices, type Build } from '../src/game/upgrades.ts';

/** The report's build: eight skills, all maxed (Charged Bolt not evolved), and seven of eight passives. */
function reported(level: number): Build {
  const build = newBuild(kitFor('sorceress')!, 'nightmare');
  build.level = level;
  const skills: SkillId[] = ['meteor', 'staticField', 'lightning', 'thunderStorm', 'fireWall', 'frozenOrb', 'blizzard', 'chargedBolt'];
  build.skills = skills.map((id) => ({ id, level: SKILLS[id].maxLevel, cooldown: 0 }));
  build.passives = { frw: 5, warmth: 5, fcr: 5, enchant: 5, replenish: 5, lightningMastery: 5, coldMastery: 5 } as Partial<Record<PassiveId, number>>;
  // Teleport, the one late skill left, isn't what this is about.
  build.banished.add('skill:teleport');
  return build;
}

/** The new passives `build`'s hands offer, over many level-ups. */
function newPassives(build: Build) {
  const seen = new Set<string>();
  for (let i = 0; i < 400; i++) for (const c of rollChoices(build, 3, undefined, 'nightmare')) if (c.type === 'passive' && c.level === 1) seen.add(choiceKey(c));
  return seen;
}

describe('the last free passive slot (HOR-153, HOR-854)', () => {
  test('is kept for a held skill\'s catalyst as it opens, and for a couple of levels after', () => {
    // Energy Shield opens at 24.
    for (const level of [24, 25, 26]) expect([...newPassives(reported(level))]).toEqual(['passive:energyShield']);
  });

  test('once the catalyst has been passed over for a few levels, every passive comes again, Telekinesis too', () => {
    const offered = newPassives(reported(69));
    expect(offered.has('passive:telekinesis')).toBe(true);
    expect(offered.has('passive:vitality')).toBe(true);
    // The catalyst is still among them.
    expect(offered.has('passive:energyShield')).toBe(true);
  });

  test('a catalyst not open yet still keeps the slot', () => {
    // Charged Bolt held at 20: Energy Shield, at 24, is all the last slot waits on.
    const build = reported(20);
    expect([...newPassives(build)]).toEqual([]);
  });
});
