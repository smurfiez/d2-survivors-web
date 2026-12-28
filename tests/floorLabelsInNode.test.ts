// HOR-6535: a kill in a Node test rolls its drop (combat.ts kill → pickups.ts layItem), and an item laid on the floor
// names itself on a DOM canvas when D2's fonts aren't loaded (worldText.ts fallback): Node has no document, so about one
// kill in 30 threw "document is not defined" in any castWorld test that kills, a flake each file once mocked away alone
// (HOR-6447). setup.ts now makes such a name a blank sprite for every test; a name that draws is the real one.
import { describe, expect, test } from 'vitest';
import { layItem } from '../src/game/pickups.ts';
import { rollItem } from '../src/game/items.ts';
import { itemLabel, worldLabel } from '../src/game/worldText.ts';
import { castWorld } from './castWorld.ts';
import { seedRandom } from './random.ts';

describe('a floor name in a Node test', () => {
  test('an item laid in a castWorld lies on the floor, its name a sprite, with no document to draw it on', () => {
    expect(typeof document).toBe('undefined');
    const world = castWorld('sorceress');
    seedRandom(6535);
    for (const rarity of ['magic', 'rare', 'unique'] as const) {
      const item = rollItem(40, 0, { minRarity: rarity });
      expect(() => layItem(world, item, 30, 0)).not.toThrow();
    }
    expect(world.pickups).toHaveLength(3);
    for (const pickup of world.pickups) expect(pickup.label).toBeTruthy();
  });

  test("the label functions themselves answer, as a kill's drop asks them", () => {
    expect(() => itemLabel('Gull', 'unique')).not.toThrow();
    expect(() => worldLabel('Gull', 'red')).not.toThrow();
  });
});
