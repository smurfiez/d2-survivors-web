// HOR-2252: Shout and the Orders (Battle Orders, Battle Command) stand side by side on the Barbarian, as D2's states do.
// A Shout cast while Battle Orders was up replaced it, and his life dropped to its town value.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import { kitFor } from '../src/game/classes/index.ts';

function barbarian() {
  const world = castWorld('barbarian', [dummy(60, 0)]);
  kitFor('barbarian')!.setUp!(world);
  return world;
}

describe('the warcries stack (HOR-2252)', () => {
  test("a Shout cast while Battle Orders is up keeps its life, and Shout's Defense comes on", () => {
    const world = barbarian();
    const { player } = world;
    const town = player.maxLife;
    const learned = build({ shout: 5, battleOrders: 1 });
    castOnce(world, learned, 'battleOrders', 0.2);
    const ordered = player.maxLife;
    expect(ordered).toBeGreaterThan(town);
    const defenseBO = player.defensePercent ?? 0;
    castOnce(world, learned, 'shout', 0.2);
    expect(player.maxLife).toBe(ordered);
    // Shout's Defense on top of the Orders' life (they give no Defense, as D2's, HOR-5089).
    expect(player.defensePercent ?? 0).toBeGreaterThanOrEqual(defenseBO);
  });

  test('Battle Orders cast after Shout keeps Shout up beside it, and each runs out on its own', () => {
    const world = barbarian();
    const { player } = world;
    const town = player.maxLife;
    const base = player.defensePercent ?? 0;
    const learned = build({ shout: 8, battleOrders: 1 });
    castOnce(world, learned, 'shout', 0.2);
    const shouted = player.defensePercent ?? 0;
    expect(shouted).toBeGreaterThan(base);
    castOnce(world, learned, 'battleOrders', 0.2);
    expect(player.maxLife).toBeGreaterThan(town);
    expect(player.defensePercent ?? 0).toBeGreaterThanOrEqual(shouted);
    // The Orders run out after their 13 s, Shout (15 s at level 8) still up: his life back, Shout's Defense on.
    castOnce(world, build({}), 'shout', 13.5);
    expect(player.maxLife).toBe(town);
    expect(player.defensePercent ?? 0).toBeCloseTo(shouted, 6);
    castOnce(world, build({}), 'shout', 2);
    expect(player.defensePercent ?? 0).toBeCloseTo(base, 6);
  });
});
