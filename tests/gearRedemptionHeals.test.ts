// HOR-6329: Phoenix's Redemption aura did nothing on a Sorceress. The aura's level was lifted onto her (gearSkills.ts
// wearAuras), but its healing runs in the Paladin's update (classes/paladin.ts redeem), and a worn aura never lent her
// his kit as a proc, a charge or an oskill does. D2 1.14's item aura works on whoever wears it, as the class skill does.
import { drawFrom } from './random.ts';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { castWorld, slain } from './castWorld.ts';
import { gearAuraArt } from '../src/game/classes/paladin.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import type { World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;

/** A hurt hero of `cls` wearing Phoenix's level 15 Redemption, with a monster slain at her feet this frame. */
function redeemer(cls: ClassName, gear: Record<string, number> = { 'aura:redemption': 15 }) {
  const world = castWorld(cls, [slain(20, 0, 100)]);
  world.player.gearSkills = gear;
  world.player.maxLife = 500;
  world.player.life = 100;
  return world;
}

/** A frame of a run for her gear: her passives synced, then what it does; the life it healed. */
function frame(world: World) {
  syncPassives(world.player, {});
  const before = world.player.life;
  updateGearSkills(world, DT);
  return world.player.life - before;
}

afterEach(() => vi.restoreAllMocks());

describe("a worn Redemption heals whoever wears it (HOR-6329)", () => {
  test.each(['sorceress', 'amazon', 'barbarian'] as const)('a %s wearing Phoenix heals off a monster slain beside her', (cls) => {
    drawFrom(Math.random).mockReturnValue(0);
    const world = redeemer(cls);
    expect(frame(world) + frame(world)).toBeGreaterThan(0);
  });

  test('with no Redemption on her gear, the slain heal her nothing', () => {
    drawFrom(Math.random).mockReturnValue(0);
    const world = redeemer('sorceress', { strength: 5 });
    expect(frame(world) + frame(world)).toBe(0);
  });

  test("another class loads Redemption's healing flash with the aura's own art", () => {
    expect(gearAuraArt('redemption')).toContain('healing');
  });
});
