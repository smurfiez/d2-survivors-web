// HOR-2176: Blade Fury's blades (and Blade Shield's thrown ones) flew through shoot()'s plain hit, never strikes.ts
// strike(): no critical strike, no life stolen, no "on striking" proc, though each is a weapon blow as a missile. They
// strike now, as her arrows' kin do (strikes.ts fire).
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import { strikeStats } from '../src/game/strikes.ts';
import { seedRandom } from './random.ts';

describe("Blade Fury's blades strike (HOR-2176)", () => {
  test('each blade can crit: with a sure crit every hit is doubled', () => {
    seedRandom(1);
    const plain = dummy(120, 0);
    castOnce(castWorld('assassin', [plain]), build({ bladeFury: 1 }), 'bladeFury', 1.5);
    const sure = dummy(120, 0);
    const world = castWorld('assassin', [sure]);
    strikeStats(world.player).crit = 1;
    castOnce(world, build({ bladeFury: 1 }), 'bladeFury', 1.5);
    expect(plain.hits.length).toBeGreaterThan(0);
    expect(sure.hits.length).toBe(plain.hits.length);
    for (let i = 0; i < plain.hits.length; i++) expect(sure.hits[i]).toBeCloseTo(plain.hits[i] * 2, 6);
  });

  test('its blades steal life', () => {
    // A monster that gives up its life to leech (monstats Drain).
    const e = dummy(120, 0);
    e.type = { ...e.type, drain: 100 } as typeof e.type;
    const world = castWorld('assassin', [e]);
    const { player } = world;
    strikeStats(player).lifeLeech = 0.5;
    player.life = player.maxLife / 2;
    const before = player.life;
    castOnce(world, build({ bladeFury: 1 }), 'bladeFury', 1.5);
    expect(player.life).toBeGreaterThan(before);
  });
});
