// Act IV's casters as D2 has them (HOR-202): the Oblivion Knights' Bone Spirit guides itself D2's way, and Corpse
// Spitters spit only corpses they've eaten.
import { describe, expect, test } from 'vitest';
import type { MonsterType } from '../src/game/bestiary.ts';
import { spitterMeal } from '../src/game/enemies.ts';
import { GUIDED, guide } from '../src/game/monsterMissiles.ts';
import type { Remains } from '../src/game/types.ts';

/** A Bone Spirit at the origin flying right at Vel 12's 192 px a second, its retarget due. */
const spirit = () => ({ x: 0, y: 0, vx: 192, vy: 0, guided: GUIDED.monbonespirit, retarget: 0 });

describe("Bone Spirit, guided D2's way (missiles.txt pSrvDoFunc 7)", () => {
  test('every 5 frames it turns straight at the player, keeping its speed', () => {
    const m = spirit();
    guide(m, { x: 0, y: 150 }, 0.01);
    expect(m.vx).toBeCloseTo(0);
    expect(m.vy).toBeCloseTo(192);
    // Not again until its Retarget Frame comes round.
    guide(m, { x: 150, y: 0 }, 0.1);
    expect(m.vy).toBeCloseTo(192);
    guide(m, { x: 150, y: 0 }, 0.1);
    expect(m.vx).toBeCloseTo(192);
    expect(m.vy).toBeCloseTo(0);
  });

  test('only while the player is more than 3 and less than 25 subtiles off', () => {
    // Flying up the screen: 600 px across is 26.5 subtiles, and it flies on straight; 500 px is 22, and it turns.
    const far = { ...spirit(), vx: 0, vy: -192 };
    guide(far, { x: 600, y: 0 }, 0.01);
    expect(far.vy).toBe(-192);
    guide(far, { x: 500, y: 0 }, 0.2);
    expect(far.vx).toBeCloseTo(192);
    // 60 px across is 2.7 subtiles: too close to turn.
    const near = { ...spirit(), vx: 0, vy: -192 };
    guide(near, { x: 60, y: 0 }, 0.01);
    expect(near.vy).toBe(-192);
    // Down the screen a subtile is half as many pixels: 300 px down is 26.5 subtiles, 250 px is 22.
    const down = spirit();
    guide(down, { x: 0, y: 300 }, 0.01);
    expect(down.vx).toBe(192);
    guide(down, { x: 0, y: 250 }, 0.2);
    expect(down.vy).toBeCloseTo(192);
  });
});

describe('Corpse Spitters eat before they spit (D2Game Regurgitator AI)', () => {
  // Corpse Spitter, Normal: attack 80, eat in melee 20, approach 50, look for food 10, in melee 6, smell 25.
  const spitter = { x: 0, y: 0, type: { aip: [80, 20, 50, 10, 6, 25, 0, 0] } as MonsterType };
  const corpse = (x: number, y: number, o: Partial<Remains> = {}): Remains =>
    ({ type: { undead: false } as MonsterType, look: null, x, y, at: 10, corpse: null, taken: false, ...o }) as Remains;
  const world = (remains: Remains[]) => ({ remains, time: 12 });

  test('goes for the nearest fresh soft corpse within its smell, on its look-for-food chances', () => {
    const near = corpse(100, 0);
    const remains = [corpse(300, 0), near, corpse(50, 0, { taken: true }), corpse(40, 0, { type: { undead: true } as MonsterType }), corpse(30, 0, { at: -5 })];
    // In melee: only on 6% of its thinks.
    expect(spitterMeal(world(remains), spitter, true, 0.05, 0)).toBe(near);
    expect(spitterMeal(world(remains), spitter, true, 0.07, 0)).toBeNull();
    // Out of reach: 6%, or 10% of the half it doesn't walk up.
    expect(spitterMeal(world(remains), spitter, false, 0.5, 0.04)).toBe(near);
    expect(spitterMeal(world(remains), spitter, false, 0.5, 0.06)).toBeNull();
  });

  test('smells no further than 25 subtiles, and spits nothing it has no corpse for', () => {
    // 600 px across is 26.5 subtiles.
    expect(spitterMeal(world([corpse(600, 0)]), spitter, true, 0, 0)).toBeNull();
    expect(spitterMeal(world([corpse(500, 0)]), spitter, true, 0, 0)).not.toBeNull();
    expect(spitterMeal(world([]), spitter, true, 0, 0)).toBeNull();
    expect(spitterMeal(world([corpse(10, 0)]), { ...spitter, type: { aip: null } as MonsterType }, true, 0, 0)).toBeNull();
  });
});
