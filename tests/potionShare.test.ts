// HOR-2869: a healing potion healed D2's points against a life pool at LIFE_SCALE (twice D2's), with none of D2's class
// share: a half to a quarter of what D2's heals. D2 1.14d (ITEMS_GetBonusLifeBasedOnClass) gives half again to the
// Amazon, the Paladin and the Assassin, double to the Barbarian, as written to the Sorceress, the Necromancer and the
// Druid, and double to anything not a player: her hireling.
import { describe, expect, test } from 'vitest';
import { castWorld } from './castWorld.ts';
import { HIRELING_POTION_LIFE, POTION_LIFE } from '../src/game/belt.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { LIFE_SCALE } from '../src/game/life.ts';
import { drink } from '../src/game/pickups.ts';
import type { World } from '../src/game/types.ts';

/** A hero of `cls` in Hell at 1 of 4,000 life (a Super Healing Potion's 320), and `merc` beside her if given. */
function hellWorld(cls: ClassName, merc?: { maxLife: number; lifeScale?: number }) {
  const world = castWorld(cls);
  Object.assign(world, { difficulty: 'hell', act: 0 });
  Object.assign(world.player, { maxLife: 4000, life: 1 });
  if (merc) Object.assign(world, { merc: { standing: true, player: { ...castWorld(cls).player, life: 1, ...merc } } });
  return world as World & { merc: { player: { life: number } } | null };
}

describe("healing potions heal D2's share (HOR-2869)", () => {
  test("D2's class shares", () => {
    expect(POTION_LIFE).toEqual({ amazon: 1.5, paladin: 1.5, assassin: 1.5, barbarian: 2, sorceress: 1, necromancer: 1, druid: 1 });
    expect(HIRELING_POTION_LIFE).toBe(2);
  });

  test('a Super Healing Potion: 640 for a Sorceress, 960 for an Amazon, 1,280 for a Barbarian (320 each before)', () => {
    for (const [cls, healed] of [['sorceress', 640], ['amazon', 960], ['barbarian', 1280], ['necromancer', 640], ['paladin', 960], ['assassin', 960], ['druid', 640]] as const) {
      const world = hellWorld(cls);
      drink(world, 'potion');
      expect(world.player.life - 1, cls).toBeCloseTo(healed, 6);
      expect(healed).toBe(320 * POTION_LIFE[cls] * LIFE_SCALE);
    }
  });

  test("her mercenary drinks a hireling's double at his body's scale, never less than the share of his life he had", () => {
    // A Hell merc's body is hireling.txt's life at LIFE_SCALE (lifeScale 2): 320 × 2 × 2.
    const hell = hellWorld('sorceress', { maxLife: 3000, lifeScale: LIFE_SCALE });
    drink(hell, 'potion');
    expect(hell.merc!.player.life - 1).toBeCloseTo(1280, 6);
    // A body of huge life on a small hero: her share of hers was more (320 / 400 of his 30,000), and stays.
    const small = hellWorld('sorceress', { maxLife: 30000, lifeScale: LIFE_SCALE });
    small.player.maxLife = 400;
    drink(small, 'potion');
    expect(small.merc!.player.life - 1).toBeCloseTo((320 / 400) * 30000, 6);
  });

  test('a rejuvenation still gives them all their life', () => {
    const world = hellWorld('barbarian', { maxLife: 3000, lifeScale: LIFE_SCALE });
    drink(world, 'rejuvenation');
    expect(world.player.life).toBe(4000);
    expect(world.merc!.player.life).toBe(3000);
  });
});
