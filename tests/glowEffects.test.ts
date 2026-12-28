// HOR-3938: VIDEO OPTIONS' SKILL EFFECTS slider faded the hero's restart glow (HOR-2278) with her skills, as it rides
// on the same overlay slot as her auras (classes/upkeep.ts RidingOverlay). The glow is no skill's: it keeps its own
// softer draw whatever the slider says, and the auras still fade with it.
import { readFileSync } from 'node:fs';
import { Container, Texture } from 'pixi.js';
import { afterEach, expect, test } from 'vitest';
import { RidingOverlay } from '../src/game/classes/upkeep.ts';
import { effectOpacity, MIN_EFFECT_OPACITY, setEffectSlider } from '../src/game/effectOpacity.ts';
import { GLOW_ALPHA, GLOW_OVERLAY } from '../src/game/glow.ts';
import type { World } from '../src/game/types.ts';

const anim = { frames: [[Texture.WHITE, Texture.WHITE]], directions: 1, framesPerDirection: 2, anchorX: 0.5, anchorY: 0.8, fps: 25, blend: 'add', loop: null, explosion: null, overlay: null, light: null };

afterEach(() => setEffectSlider(1));

test('the restart glow draws whole with SKILL EFFECTS turned down; an aura fades', () => {
  setEffectSlider(0);
  expect(effectOpacity()).toBe(MIN_EFFECT_OPACITY);
  const layer = new Container();
  const world = { layer, art: { missiles: { [GLOW_OVERLAY]: anim } } } as unknown as World;
  const glow = new RidingOverlay(world, { fades: false });
  glow.update(GLOW_OVERLAY, 0, 0, 0.04, true, GLOW_ALPHA);
  expect(layer.children[0].alpha).toBeCloseTo(GLOW_ALPHA, 6);
  const aura = new RidingOverlay(world);
  aura.update(GLOW_OVERLAY, 0, 0, 0.04, true);
  expect(layer.children[1].alpha).toBeCloseTo(MIN_EFFECT_OPACITY, 6);
});

test("Game's glow is the one overlay that doesn't fade", () => {
  const game = readFileSync('src/game/Game.ts', 'utf8');
  // The played hero's (renderGlow), and each standing hero's round the campfire (HOR-4646): the glow both times.
  expect(game.match(/new RidingOverlay\(this\.world, \{ fades: false \}\)/g)).toHaveLength(2);
});
