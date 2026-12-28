// HOR-9279: Pixi's canvas renderer keeps a tinted copy of a texture until its source says it changed. The light map, drawn
// anew each frame, never says so, and the camp's tinted one stood still.
import { Texture } from 'pixi.js';
import { expect, test } from 'vitest';
import { staleTints } from '../src/game/lighting.ts';

test("a drawn map's tinted copies are made again, onto the same canvases", () => {
  const copy = { tintId: 7 };
  const texture = { tintCache: { '#ffe8e4': copy } } as unknown as Texture;
  staleTints(texture);
  expect(copy.tintId).toBeUndefined();
  expect((texture as unknown as { tintCache: object }).tintCache).toEqual({ '#ffe8e4': copy });
  expect(() => staleTints({} as Texture)).not.toThrow();
});
