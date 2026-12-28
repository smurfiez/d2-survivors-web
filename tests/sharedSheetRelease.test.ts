// HOR-924: a sheet a class's art takes and lets go (takeFrames, releaseFrames) is its own copy, so letting it go never
// frees the texture another loader of the same file holds. Through Pixi's Assets both got one cached texture, and
// Assets.unload destroyed it for both: a Valkyrie let go with the build took the Amazon's Decoy's arrival (the same
// classes.json file) with it, and drawing it failed with "Cannot read properties of null (reading 'addressModeU')".
import { Assets, ImageSource, Texture } from 'pixi.js';
import { expect, test, vi } from 'vitest';
import { loadFrames, releaseFrames, takeFrames, type SheetInfo } from '../src/game/sprites.ts';

const bitmap = () => ({ width: 64, height: 32, close() {} });

test("letting go of a taken sheet leaves another loader's copy of the same file drawable", async () => {
  vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => new Blob() }));
  vi.stubGlobal('createImageBitmap', async () => bitmap());
  const cached = new Texture({ source: new ImageSource({ resource: bitmap() as never }) });
  vi.spyOn(Assets, 'load').mockResolvedValue(cached as never);
  const unload = vi.spyOn(Assets, 'unload').mockImplementation(async () => cached.destroy(true));
  const info: SheetInfo = { file: 'sprites/classes/valkyrie-HTH-DT.png', directions: 1, framesPerDirection: 2, frameWidth: 32, frameHeight: 32, originX: 16, originY: 30 };

  // The Decoy's arrival, loaded for good; the Valkyrie's death, taken with the build.
  const decoy = await loadFrames(info);
  const valkyrie = await takeFrames(info);
  expect(valkyrie[0][0].source).not.toBe(decoy[0][0].source);

  releaseFrames(info.file);
  await vi.waitFor(() => expect(valkyrie[0][0].source.destroyed).toBe(true));
  expect(unload).not.toHaveBeenCalled();
  expect(decoy[0][0].source.destroyed).toBe(false);
  expect(decoy[0][0].source.style).not.toBeNull();
});
