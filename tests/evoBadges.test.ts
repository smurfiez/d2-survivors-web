// Evolution and catalyst badge metadata on ChoiceView (Feature #8): a passive card lists only the held unevolved bases
// its catalyst evolves, a card ready to evolve says so, and its evolution target id is exposed for wishlist matching.
import { describe, expect, test } from 'vitest';
import { SKILLS } from '../src/game/skills.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import type { PassiveId } from '../src/game/types.ts';
import { describeChoice, describeRedraft, newBuild, type Build } from '../src/game/upgrades.ts';

/** A Sorceress build at `level` holding `skills` at their levels and `passives` at level 1. */
function sorc(level: number, skills: { id: SkillId; level: number }[] = [], passives: PassiveId[] = []): Build {
  return {
    ...newBuild(kitFor('sorceress')!),
    level,
    skills: skills.map(({ id, level }) => ({ id, level, cooldown: 0 })),
    passives: Object.fromEntries(passives.map((id) => [id, 1])) as Partial<Record<PassiveId, number>>,
  };
}

describe('evolution and catalyst badges on cards', () => {
  test('an unheld base skill does not set catalystForHeld, even when catalysed() falls back to it', () => {
    // frw catalyses Blaze into Fire Wall; no held Blaze, only the unheld fallback Choice.evolves names it.
    const view = describeChoice({ type: 'passive', id: 'frw', level: 1, evolves: 'blaze' }, sorc(12));
    expect(view.evolution?.head).toContain('Blaze');
    expect(view.catalystForHeld).toBeUndefined();
    expect(Object.hasOwn(view, 'catalystForHeld')).toBe(false);
  });

  test('a held base skill sets catalystForHeld to its display name', () => {
    const view = describeChoice({ type: 'passive', id: 'frw', level: 1 }, sorc(12, [{ id: 'blaze', level: 3 }]));
    expect(view.catalystForHeld).toEqual([SKILLS.blaze.name]);
    expect(view.catalystForHeld).toEqual(['Blaze']);
  });

  test('reaching max level with the catalyst held sets readyToEvolve and evolutionInto', () => {
    const max = SKILLS.blaze.maxLevel;
    const view = describeChoice({ type: 'skill', id: 'blaze', level: max }, sorc(20, [{ id: 'blaze', level: max - 1 }], ['frw']));
    expect(view.evolution?.ready).toBe(true);
    expect(view.readyToEvolve).toBe(true);
    expect(view.evolutionInto).toBe('fireWall');

    // The catalyst's own card is ready too while Blaze is maxed and held.
    const catalyst = describeChoice({ type: 'passive', id: 'frw', level: 1, evolves: 'blaze' }, sorc(20, [{ id: 'blaze', level: max }], ['frw']));
    expect(catalyst.readyToEvolve).toBe(true);
    expect(catalyst.evolutionInto).toBe('fireWall');
    expect(catalyst.catalystForHeld).toEqual(['Blaze']);
  });

  test('an already-evolved skill sets neither catalystForHeld nor readyToEvolve', () => {
    const evolved = sorc(20, [{ id: 'fireWall', level: 1 }], ['frw']);
    const passive = describeChoice({ type: 'passive', id: 'frw', level: 1, evolves: 'blaze' }, evolved);
    expect(passive.catalystForHeld).toBeUndefined();
    expect(passive.readyToEvolve).toBeUndefined();
    expect(passive.evolutionInto).toBeUndefined();
    const base = describeChoice({ type: 'skill', id: 'blaze', level: SKILLS.blaze.maxLevel }, evolved);
    expect(base.catalystForHeld).toBeUndefined();
    expect(base.readyToEvolve).toBeUndefined();
    expect(base.evolutionInto).toBeUndefined();
  });

  test('a banished evolution keeps catalystForHeld off the passive card', () => {
    const build = sorc(20, [{ id: 'blaze', level: 3 }], ['frw']);
    build.banished.add('skill:fireWall');
    const view = describeChoice({ type: 'passive', id: 'frw', level: 1, evolves: 'blaze' }, build);
    expect(view.catalystForHeld).toBeUndefined();
    expect(Object.hasOwn(view, 'catalystForHeld')).toBe(false);
    const redraft = describeRedraft({ type: 'passive', id: 'frw', level: 1 }, 1, build);
    expect(redraft.catalystForHeld).toBeUndefined();
  });

  test('describeRedraft carries the same badge metadata at the levels it carries', () => {
    const max = SKILLS.blaze.maxLevel;
    const ready = describeRedraft(
      { type: 'skill', id: 'blaze', level: max - 1 },
      2,
      sorc(20, [{ id: 'blaze', level: max - 1 }], ['frw']),
    );
    expect(ready.readyToEvolve).toBe(true);
    expect(ready.evolutionInto).toBe('fireWall');

    const catalyst = describeRedraft({ type: 'passive', id: 'frw', level: 1 }, 1, sorc(12, [{ id: 'blaze', level: 3 }]));
    expect(catalyst.catalystForHeld).toEqual(['Blaze']);
    expect(catalyst.readyToEvolve).toBeUndefined();
  });
});
