// HOR-5422: whether cold takes a monster, as D2 1.14d's monstats ColdEffect says (chill.ts). SUNITDMG_ApplyColdState
// skips one at 0; its freeze and Holy Freeze's aura skip any at 0 or more. A chill on the rest halves its pace.
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { freeze, isFrozen } from '../src/game/afflictions.ts';
import { chillPace, COLD_EFFECT, coldTakes, isChilled } from '../src/game/chill.ts';
import type { Enemy } from '../src/game/types.ts';

/** A monster whose kind's ColdEffect on this difficulty is `coldEffect` (undefined: none read). */
const kind = (coldEffect?: number) => {
  const e = dummy(60, 0) as unknown as Enemy;
  e.type = { ...e.type, ...(coldEffect !== undefined && { coldEffect }) };
  return e;
};

describe("D2's ColdEffect (HOR-5422)", () => {
  test("a chill slows by the monster's own ColdEffect: Hell's usual -33 keeps two thirds of its pace", () => {
    const e = kind(-33);
    e.chilledFor = 1;
    expect(isChilled(e)).toBe(true);
    expect(chillPace(e)).toBeCloseTo(0.67, 6);
    e.chilledFor = 0;
    expect(chillPace(e)).toBe(1);
  });

  test("none at 0 or more: Hell's wraiths and Andariel (blank, 0) and its Frozen Horrors (33) aren't chilled", () => {
    for (const effect of [0, 33]) {
      const e = kind(effect);
      e.chilledFor = 1;
      expect(coldTakes(e)).toBe(false);
      expect(isChilled(e)).toBe(false);
      expect(chillPace(e)).toBe(1);
    }
  });

  test("with none read (a stand-in, an extraction from before it), D2's -50: half its pace, as before", () => {
    const e = kind();
    e.chilledFor = 1;
    expect(COLD_EFFECT).toBe(-50);
    expect(chillPace(e)).toBe(0.5);
  });

  test('a freeze skips one at 0 or more, as D2 1.14d does', () => {
    const world = castWorld('sorceress', []);
    const takes = kind(-33);
    const spared = kind(0);
    world.enemies.push(takes, spared);
    freeze(world, takes, 2);
    freeze(world, spared, 2);
    expect(isFrozen(world, takes)).toBe(true);
    expect(isFrozen(world, spared)).toBe(false);
  });
});
