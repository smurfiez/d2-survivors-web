// HOR-6127: D2 1.14d adds every worn item's stats into the wearer's, item_aura too, and casts an item aura at that
// total, past 20: Phoenix on a weapon and a shield is level 30 Redemption, two Doom axes level 24 Holy Freeze. Ours
// summed them (items.ts applyGear) but gearLevel stopped the level at the aura's 5, D2's 20, since HOR-3711 (meant for a
// skill read past its table, Marrowwalk's Bone Prison), so every aura but the holy ones' strikes worked as 20.
import { describe, expect, test } from 'vitest';
import { castWorld } from './castWorld.ts';
import { gearAuraLevels, updateGearSkills } from '../src/game/gearSkills.ts';
import { syncPassives } from '../src/game/upgrades.ts';

/** A Barbarian, no aura of his own, wearing gear whose `aura:<id>` sums to `d2`, one frame on. */
function wearing(id: string, d2: number) {
  const world = castWorld('barbarian', []);
  world.player.gearSkills = { [`aura:${id}`]: d2 };
  syncPassives(world.player, {});
  updateGearSkills(world, 1 / 60);
  return world.player;
}

describe('the same aura from two items, past D2 level 20 (HOR-6127)', () => {
  test.each([
    ['Two Phoenixes: Redemption 15 + 15', 'redemption', 30],
    ['Two Dooms: Holy Freeze 12 + 12', 'holyFreeze', 24],
    ['Two Dreams: Holy Shock 15 + 15', 'holyShock', 30],
    ["Last Wish's Might 17 and another's 13", 'might', 30],
  ])('%s lifts past what level 20 gives', (_, id, d2) => {
    const at20 = gearAuraLevels(wearing(id, 20))[id]!;
    expect(gearAuraLevels(wearing(id, d2))[id]).toBeGreaterThan(at20);
  });

  test("Might's lift on him goes with it", () => {
    expect(wearing('might', 30).auraLifts?.might).toBeGreaterThan(wearing('might', 20).auraLifts?.might ?? 0);
  });

  test('a single item at or under 20 keeps its level (Dream alone is D2 15, our 4)', () => {
    expect(gearAuraLevels(wearing('holyShock', 15)).holyShock).toBe(4);
    expect(gearAuraLevels(wearing('might', 20)).might).toBe(5);
  });
});
