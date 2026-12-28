// HOR-8422: the automap's marks after the GPU process crashed. Each mark's picture (mapGlyphs.ts glyphCanvas) is drawn
// once into a canvas, kept as a texture both maps share; a GPU process crash empties the page's 2D canvases with it, and
// the restore uploaded each picture blank from then on. Two desktop reports (Windows, Intel on d3d11on12): the shrines',
// elites' and champions' marks, and the floor's gear's, gone from the map till the app restarted. Each picture is now
// drawn again as the display comes back, as the floor's names and the lights are (textureOrigins.ts).
import type { Renderer, TextureSource } from 'pixi.js';
import { afterEach, expect, test, vi } from 'vitest';
import { glyphTexture } from '../src/game/automap.ts';
import { glyphCells, type GlyphName } from '../src/game/mapGlyphs.ts';
import { remakeOnRestore } from '../src/game/textureOrigins.ts';

/** A 2D canvas as glyphCanvas draws on it: each filled cell's colour, by its place in the glyph's own pixels. */
class FakeCanvas {
  width = 0;
  height = 0;
  pixels = new Map<string, string>();
  getContext() {
    const pixels = this.pixels;
    return {
      fillStyle: '',
      scale() {},
      fillRect(x: number, y: number) {
        pixels.set(`${x},${y}`, this.fillStyle);
      },
    };
  }
}

afterEach(() => vi.unstubAllGlobals());

/** A renderer whose texture system holds `sources` on the GPU, as Pixi's _managedTextures does. */
function renderer(sources: TextureSource[]) {
  const items = Object.fromEntries(sources.map((s, i) => [i, s]));
  return { uid: 7, texture: { _managedTextures: { items }, _initSource: () => ({}) } } as unknown as Renderer;
}

test("the map's marks lost with the GPU come back drawn as they were: shrines', elites' and champions', and gear's", async () => {
  vi.stubGlobal('HTMLCanvasElement', FakeCanvas);
  vi.stubGlobal('document', { createElement: () => new FakeCanvas() });
  // A shrine's tower, a champion's or an elite's skull, a unique's glint on the floor.
  const names: GlyphName[] = ['tower', 'skull', 'glint'];
  const textures = names.map((name) => glyphTexture(name));
  const drawn = textures.map((t) => new Map((t.source.resource as unknown as FakeCanvas).pixels));
  names.forEach((name, i) => expect([...drawn[i].values()].filter((c) => c === '#ffffff')).toHaveLength(glyphCells(name).length));
  const remakes = remakeOnRestore(renderer(textures.map((t) => t.source)));
  // The GPU process crashes: the context goes, and each canvas comes back blank.
  remakes.lost();
  for (const t of textures) (t.source.resource as unknown as FakeCanvas).pixels.clear();
  remakes.restored();
  for (const [i, t] of textures.entries()) {
    await vi.waitFor(() => expect((t.source.resource as unknown as FakeCanvas).pixels.size).toBeGreaterThan(0));
    expect((t.source.resource as unknown as FakeCanvas).pixels).toEqual(drawn[i]);
    // The same texture, so both maps' marks draw it.
    expect(glyphTexture(names[i])).toBe(t);
  }
});
