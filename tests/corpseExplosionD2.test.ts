// HOR-5259: Corpse Explosion's blast is D2 1.14d's (Skills_SrvDoFunc_055_CorpseExplosion): 70% to 120% of the corpse's
// D2 life at its level, none of its rank's or mods' share, cut by her level over the corpse's when it outlevels her.
// Energy still raises it (the owner's call: Energy stays spell damage), where D2's takes none.
import { drawFrom } from './random.ts';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { build, castOnce, castWorld, dummy, slain } from './castWorld.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { CE_MAX, CE_MIN, ceRadius, ceReach } from '../src/game/classes/necromancer.ts';
import { DEATH_CORPSE_RADIUS } from '../src/game/classes/assassin.ts';
import { power } from '../src/game/combat.ts';
import type { Enemy, World } from '../src/game/types.ts';

const DT = 1 / 60;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** What a sturdy monster by a corpse takes from one level-1 Corpse Explosion in `setUp`'s world, and that world. */
function blast(corpse: Enemy, setUp: (world: World) => void = () => {}) {
  const target = dummy(140, 0);
  target.maxLife = target.life = 1e9;
  const world = castWorld('necromancer', [corpse, target]);
  setUp(world);
  kitFor('necromancer')!.update!(world, DT);
  expect(castOnce(world, build({ corpseExplosion: 1 }), 'corpseExplosion', 2)).toBe(true);
  return { took: sum(target.hits), world };
}

describe("Corpse Explosion's blast, D2's (HOR-5259)", () => {
  beforeEach(() => drawFrom(Math.random).mockReturnValue(0.5));
  afterEach(() => vi.restoreAllMocks());

  test("70% to 120% of skills.txt's, the middle roll D2's 95%", () => {
    expect([CE_MIN, CE_MAX]).toEqual([0.7, 1.2]);
  });

  test("it blows up the corpse's D2 life, none of its rank's or mods' share, with her Energy on it", () => {
    const { took, world } = blast(slain(130, 0, 1000));
    expect(took).toBeCloseTo(1000 * 0.95 * power(world, 'fire'), 6);
    // A champion's three times the life (maxLife) holds its kind's own (d2Life): the blast is the kind's.
    const elite = Object.assign(slain(130, 0, 3000), { d2Life: 1000 });
    expect(blast(elite).took).toBeCloseTo(took, 6);
  });

  test('a corpse that outlevels her is cut by her level over its own', () => {
    const plain = blast(slain(130, 0, 1000)).took;
    const deep = blast(slain(130, 0, 1000), (world) => {
      world.player.level = 99;
      Object.assign(world, { terror: { tier: 121, level: 206, affixes: [] } });
    });
    expect(deep.took).toBeCloseTo(plain * (99 / 206), 6);
  });
});

describe("Corpse Explosion's reach, D2's (HOR-5259)", () => {
  test("skills.txt's ln34 halved, 16 px a subtile: 13.5 subtiles at its 8th level, D2's 20 points; the Death Sentry keeps its own", () => {
    expect(ceReach(8)).toBe(216);
    // Its card's level 1 is D2's 3rd (gearHooks.ts d2Level): 5 subtiles.
    expect(ceReach(1)).toBe(80);
    expect(DEATH_CORPSE_RADIUS).toBe(Math.round((ceRadius(8) * 29) / 27));
  });

  test('a corpse 200 px from the monster it stands among blows up on it', () => {
    drawFrom(Math.random).mockReturnValue(0.5);
    const target = dummy(340, 0);
    target.maxLife = target.life = 1e9;
    const corpse = slain(140, 0, 1000);
    const world = castWorld('necromancer', [corpse, target]);
    kitFor('necromancer')!.update!(world, DT);
    expect(castOnce(world, build({ corpseExplosion: 8 }), 'corpseExplosion', 2)).toBe(true);
    expect(sum(target.hits)).toBeGreaterThan(0);
    vi.restoreAllMocks();
  });
});
