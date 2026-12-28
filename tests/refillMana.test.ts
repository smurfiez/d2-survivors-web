// HOR-3743, HOR-4346: D2's Refilling shrine and Full Rejuvenation Potion fill life and mana; ours gave life alone, so a
// Sorceress's Energy Shield, which spends her mana, stayed drained.
import { Sprite, Texture } from 'pixi.js';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { castWorld } from './castWorld.ts';
import { drink, refillMana } from '../src/game/pickups.ts';
import { Shrines, type ShrineTypes } from '../src/game/shrines.ts';
import { LESS_HEALING } from '../src/game/terrorAffixes.ts';
import type { World } from '../src/game/types.ts';

// Shrines look for the HUD to show their notices in: there's none here.
beforeEach(() => void vi.stubGlobal('document', { getElementById: () => null }));

/** A Sorceress at 1 of 4,000 life, her Energy Shield's pool spent to 50 of 600. */
function drained() {
  const world = castWorld('sorceress') as World;
  Object.assign(world.player, { maxLife: 4000, life: 1 });
  world.shield = { mana: 50, max: 600 };
  return world;
}

describe('refillMana', () => {
  test("fills Energy Shield's pool and ?mana's, by a share of each one's maximum", () => {
    const pools = { shield: { mana: 50, max: 600 }, mana: { mana: 10, max: 200 } } as Pick<World, 'mana' | 'shield'>;
    refillMana(pools, 0.5);
    expect(pools.shield).toEqual({ mana: 350, max: 600 });
    expect(pools.mana!.mana).toBe(110);
    refillMana(pools);
    expect(pools.shield!.mana).toBe(600);
    expect(pools.mana!.mana).toBe(200);
  });

  test("a shield that hasn't taken a hit has no pool yet, and none is made", () => {
    const world: Pick<World, 'mana' | 'shield'> = {};
    refillMana(world);
    expect(world).toEqual({});
  });
});

describe('a Full Rejuvenation Potion restores all life and mana (HOR-4346)', () => {
  test("her life and Energy Shield's mana full", () => {
    const world = drained();
    drink(world, 'rejuvenation');
    expect(world.player.life).toBe(4000);
    expect(world.shield!.mana).toBe(600);
  });

  test("a Terror tier's Healing -40% gives the same share of each", () => {
    const world = drained();
    world.terror = { affixes: ['healing'] } as unknown as World['terror'];
    drink(world, 'rejuvenation');
    expect(world.player.life).toBeCloseTo(1 + 4000 * LESS_HEALING, 6);
    expect(world.shield!.mana).toBeCloseTo(50 + 600 * LESS_HEALING, 6);
  });

  test('a healing potion leaves her mana as it was', () => {
    const world = drained();
    Object.assign(world, { difficulty: 'hell', act: 0 });
    drink(world, 'potion');
    expect(world.shield!.mana).toBe(50);
  });
});

describe("the Refilling shrine fills life and mana (HOR-3743)", () => {
  test("her life and Energy Shield's mana full", () => {
    const world = drained();
    const types: ShrineTypes = { refill: { name: 'Refilling Shrine', message: '', sound: 'shrine.refill', duration: 0, arg: 0, rarity: 1 } };
    const shrines = new Shrines(types, () => false);
    const art = { frames: [new Texture()], anchorX: 0.5, anchorY: 1, width: 1, height: 1, fps: 0, glow: null, light: null };
    const shrine = { x: 0, y: 0, type: 'refill', art: { NU: art, OP: art, ON: art }, mode: 'NU', time: 0, phase: 0, sprite: new Sprite(), glow: new Sprite(), label: { visible: true }, see: 1 };
    (shrines as unknown as { activate: (world: World, s: unknown) => void }).activate(world, shrine);
    expect(world.player.life).toBe(4000);
    expect(world.shield!.mana).toBe(600);
  });
});
