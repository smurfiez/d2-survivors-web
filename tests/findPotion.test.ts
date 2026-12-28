// HOR-1490: Find Potion keeps finding all act long. At most four potions may lie in view at once, as before; those he
// has left behind no longer count. The floor keeps every potion all act (HOR-226), so four passed by, a monster's own
// drops among them, turned the passive off a couple of minutes into an act.
import { Texture } from 'pixi.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { castWorld, slain } from './castWorld.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { spawnPickup } from '../src/game/pickups.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { World } from '../src/game/types.ts';
import { drawFrom } from './random.ts';

afterEach(() => vi.restoreAllMocks());

const potions = (world: World) => world.pickups.filter((p) => p.kind === 'potion' && !p.dead).length;

/** A Barbarian with Find Potion 5, `lying` potions on the floor at (x, 0), and a monster just slain beside him, the roll his. */
function slay(lying: number, x: number) {
  const world = castWorld('barbarian', []);
  // No art: the floor's potions are plain sprites.
  world.art.pickups = new Proxy({}, { get: () => Texture.EMPTY }) as World['art']['pickups'];
  syncPassives(world.player, { findPotion: 5 });
  for (let i = 0; i < lying; i++) spawnPickup(world, 'potion', x, i * 10, 0);
  world.enemies.push(slain(40, 0, 100));
  drawFrom(() => 0);
  kitFor('barbarian')!.update!(world, 1 / 60);
  return potions(world) - lying;
}

describe('Find Potion (HOR-1490)', () => {
  test('four potions left behind, out of view, no longer stop it', () => {
    // Was 0: the four far away counted against MAX_POTIONS.
    expect(slay(4, 3000)).toBe(1);
  });

  test('four lying in view still do', () => {
    expect(slay(4, 120)).toBe(0);
    expect(slay(3, 120)).toBe(1);
  });
});
