// HOR-1249: a non-Chromium browser's COPY DIAGNOSTICS had no memory figure (performance.memory is Chromium's); the GPU's textures are
// summed from Pixi's texture system for the diagnostics and the session trail a killed tab leaves.
import { expect, test } from 'vitest';
import { gpuTextureBytes } from '../src/game/display.ts';

test("sums the renderer's managed textures' pixels, and says nothing where Pixi doesn't keep them", () => {
  const renderer = { texture: { _managedTextures: { items: { a: { pixelWidth: 1024, pixelHeight: 512 }, b: null, c: { pixelWidth: 10, pixelHeight: 10 } } } } };
  expect(gpuTextureBytes(renderer)).toBe((1024 * 512 + 100) * 4);
  expect(gpuTextureBytes({})).toBeNull();
});
