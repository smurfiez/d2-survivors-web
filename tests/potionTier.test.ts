// HOR-894: a healing potion heals as D2's potions found where the hero is. D2 drops an act's potions from its potion
// class (TreasureClassEx "Potion 1"-"Potion 6"), Minor Healing (30) in Normal's Act I up to Super Healing (320) in
// Nightmare and Hell; every potion here was a Minor one, 30 life, in Hell too.
import { describe, expect, test } from 'vitest';
import { castWorld } from './castWorld.ts';
import { HEALING_POTIONS, healingPotion } from '../src/game/belt.ts';
import { LIFE_SCALE } from '../src/game/life.ts';
import { drink } from '../src/game/pickups.ts';

describe("D2's healing potions by act (HOR-894)", () => {
  test("misc.txt hp1-hp5: 30, 60, 100, 180 and 320 life", () => {
    expect(HEALING_POTIONS.map((p) => p.life)).toEqual([30, 60, 100, 180, 320]);
  });

  test("Normal's acts find Minor, Light, Healing, Greater and Greater", () => {
    expect([0, 1, 2, 3, 4].map((act) => healingPotion('normal', act).name)).toEqual([
      'Minor Healing Potion',
      'Light Healing Potion',
      'Healing Potion',
      'Greater Healing Potion',
      'Greater Healing Potion',
    ]);
  });

  test('Nightmare and Hell find Super Healing Potions in every act', () => {
    for (const difficulty of ['nightmare', 'hell'] as const) {
      for (const act of [0, 1, 2, 3, 4]) expect(healingPotion(difficulty, act).life).toBe(320);
    }
  });

  // A Sorceress drinks D2's points as written, at LIFE_SCALE (HOR-2869).
  test('a potion drunk in Nightmare heals 320, not 30', () => {
    const world = castWorld('sorceress');
    Object.assign(world, { difficulty: 'nightmare', act: 1 });
    world.player.maxLife = 1000;
    world.player.life = 100;
    drink(world, 'potion');
    expect(world.player.life).toBe(100 + 320 * LIFE_SCALE);
  });

  test("Normal's Act I potion still heals D2's 30", () => {
    const world = castWorld('sorceress');
    world.player.maxLife = 1000;
    world.player.life = 100;
    drink(world, 'potion');
    expect(world.player.life).toBe(100 + 30 * LIFE_SCALE);
  });
});
