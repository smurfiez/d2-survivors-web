// HOR-3606: a Barbarian's Whirlwind drew as a stack of solid grey rings hiding him. D2 hands overlay.txt's Trans to its
// draw call as the draw mode, and Whirlwind's is 0, DRAW_VERYTRANSPARENT: its rings show a quarter over him as he spins.
// missiles.json keeps Trans only as additive or not, so missiles.ts names the see-through overlay.
import { Container, Texture } from 'pixi.js';
import { expect, test } from 'vitest';
import { RidingOverlay } from '../src/game/classes/upkeep.ts';
import { effectOpacity } from '../src/game/effectOpacity.ts';
import { missileOpacity } from '../src/game/missiles.ts';
import type { World } from '../src/game/types.ts';

const anim = { frames: [[Texture.WHITE, Texture.WHITE]], directions: 1, framesPerDirection: 2, anchorX: 0.5, anchorY: 0.8, fps: 25, blend: 'normal', loop: null, explosion: null, overlay: null, light: null };

test("Whirlwind's rings ride on him a quarter opaque, as D2's very transparent draw mode; other overlays as they were", () => {
  expect(missileOpacity('whirlwind')).toBe(0.25);
  expect(missileOpacity('battleorders')).toBe(1);
  const layer = new Container();
  const world = { layer, art: { missiles: { whirlwind: anim, battleorders: { ...anim, blend: 'add' } } } } as unknown as World;
  const slot = new RidingOverlay(world);
  slot.update('whirlwind', 0, 0, 0.04, false);
  const sprite = layer.children[0];
  expect(sprite.alpha).toBeCloseTo(0.25 * effectOpacity(), 6);
  slot.update('battleorders', 0, 0, 0.04, false);
  expect(sprite.alpha).toBeCloseTo(effectOpacity(), 6);
});
