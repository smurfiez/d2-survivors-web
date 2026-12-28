// HOR-2086: Meteor falls on the packs in reach, the thickest first, as Fire Wall goes where it stands in the most
// (HOR-788), where its three fell on monsters picked at random.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { meteorMarks } from '../src/game/classes/sorceress.ts';

/** A world of `monsters` with its grid filled, as every frame fills it before the skills cast. */
function field(monsters: Dummy[]) {
  const world = castWorld('sorceress', monsters);
  for (const e of world.enemies) world.grid.insert(e);
  return world;
}

/** A tight pack of `n` round (x, y). */
const pack = (x: number, y: number, n: number) => Array.from({ length: n }, (_, i) => dummy(x + (i % 3) * 12, y + Math.floor(i / 3) * 12));

describe("Meteor's marks (HOR-2086)", () => {
  test('the thickest pack first, then the next past its crash, never a stray while a pack is left', () => {
    const big = pack(150, 0, 9);
    const small = pack(-150, 0, 4);
    const strays = [dummy(60, 120), dummy(-60, -120), dummy(40, -60)];
    const marks = meteorMarks(field([...strays, ...small, ...big]), 3, 60);
    expect(marks).toHaveLength(3);
    expect(big).toContain(marks[0]);
    expect(small).toContain(marks[1]);
  });

  test('one tight pack takes all three, one a monster; a lone monster takes one', () => {
    const one = pack(150, 0, 9);
    const marks = meteorMarks(field(one), 3, 60);
    expect(new Set(marks).size).toBe(3);
    for (const m of marks) expect(one).toContain(m);
    expect(meteorMarks(field([dummy(150, 0)]), 3, 60)).toHaveLength(1);
  });

  test('cast into a pack and three strays, its crashes take more of the pack than the strays', () => {
    const big: Dummy[] = pack(150, 0, 9);
    const strays = [dummy(60, 140), dummy(-80, -130), dummy(-140, 60)];
    castOnce(castWorld('sorceress', [...strays, ...big]), build({ meteor: 1 }), 'meteor', 2);
    const took = (list: Dummy[]) => list.filter((d) => d.hits.length > 0).length;
    expect(took(big)).toBe(big.length);
    expect(took(strays)).toBeLessThanOrEqual(2);
  });
});
