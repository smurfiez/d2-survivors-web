// HOR-3608: a Hammerdin in a pack stood in a white blot. Each Blessed Hammer drew its frame twice, additively: a second
// pass stood in for D2's light on it (missiles.txt Light 5) from before the game drew missiles' lights (lighting.ts),
// which lights it now. Once drawn, additive as missiles.txt has it, two dozen whirling round her show as D2's.
import { Sprite, Texture } from 'pixi.js';
import { expect, test } from 'vitest';
import type { MissileAnim } from '../src/game/missiles.ts';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';

test('each Blessed Hammer is one sprite on the field, additive, and lit by its own light', () => {
  const hammer: MissileAnim = { frames: Array.from({ length: 1 }, () => [Texture.WHITE, Texture.WHITE]), directions: 1, framesPerDirection: 2, anchorX: 0.5, anchorY: 0.5, fps: 25, blend: 'add', loop: [0, 1], explosion: null, overlay: null, light: { radius: 5, color: 0xdede7f } };
  const world = castWorld('paladin', [dummy(60, 0)]);
  world.art.missiles.blessedhammer = hammer;
  castOnce(world, build({ blessedHammer: 8 }), 'blessedHammer', 0.5);
  const hammers = world.projectiles.filter((p) => p.kind === 'blessedHammer' && !p.dead);
  expect(hammers.length).toBeGreaterThan(0);
  const added = world.layer.children.filter((c) => c instanceof Sprite && c.blendMode === 'add');
  expect(added).toHaveLength(hammers.length);
  expect(hammers.every((p) => p.anim?.light?.radius === 5)).toBe(true);
});
