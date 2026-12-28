// HOR-3382: Widowmaker's arrows hunt through their 9 monsters and no more. Her Pierce passive, which every Widowmaker
// Amazon holds (it evolves from Pierce), carried each one on at every hit past its count, twice the horde damage the
// skill ladder reads now. D2's guidedarrow never rolls Pierce (missiles.txt has no Pierce on it).
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { strikeStats } from '../src/game/strikes.ts';
import type { SkillId } from '../src/game/classes/index.ts';

/** A packed field of still monsters in front of her, 30 deep and 30 wide. */
const field = () => {
  const pack: Dummy[] = [];
  for (let i = 0; i < 30; i++) for (let j = -15; j < 15; j++) pack.push(dummy(60 + i * 22, j * 22, 12));
  return pack;
};

/** One cast of `id` into a packed field with her Pierce at `chance`: every monster's hits. */
function castInto(id: SkillId, chance: number, option?: string) {
  const pack = field();
  const world = castWorld('amazon', pack);
  strikeStats(world.player).pierce = chance;
  if (option) world.player.skillMods = { [id]: option };
  castOnce(world, build({ [id]: 1 }), id, 6);
  return pack.map((e) => e.hits.length);
}
const total = (hits: number[]) => hits.reduce((a, b) => a + b, 0);

describe('Widowmaker hunts through 9 monsters an arrow, her Pierce or not', () => {
  test('her Pierce never carries an arrow past its 9: 4 arrows, at most 36 hits a cast', () => {
    const none = total(castInto('seekerArrow', 0));
    expect(none).toBeGreaterThan(30);
    expect(none).toBeLessThanOrEqual(36);
    for (const chance of [0.85, 1]) expect(total(castInto('seekerArrow', chance))).toBe(none);
  });

  test('Swarm: 8 arrows, each through as many', () => {
    const swarm = total(castInto('seekerArrow', 0.85, 'swarm'));
    expect(swarm).toBeGreaterThan(60);
    expect(swarm).toBeLessThanOrEqual(72);
  });

  test('Fixation: each arrow comes back round to strike its mark once more, her Pierce or not', () => {
    // A lone monster: all four arrows hunt it, and each strikes it twice.
    const mark = dummy(120, 0);
    const world = castWorld('amazon', [mark]);
    strikeStats(world.player).pierce = 0.85;
    world.player.skillMods = { seekerArrow: 'fixation' };
    castOnce(world, build({ seekerArrow: 1 }), 'seekerArrow', 6);
    expect(mark.hits).toHaveLength(8);
  });

  test('Guided Arrow keeps her Pierce: it flies on past its mark', () => {
    expect(total(castInto('guidedArrow', 1))).toBeGreaterThan(total(castInto('guidedArrow', 0)));
  });
});
