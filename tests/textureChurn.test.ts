// Texture churn (HOR-8147, HOR-8044). A 153-minute session uploaded 15.7 GB of bitmaps and made 1691 textures
// again from their files: every fallen body of a look let go was cut a still of its own, from its page's
// file, a fetch and a decode of the whole page for each; and Pixi's GC took the bank's pages and the drops' sheets off
// the GPU after a minute undrawn though the game frees them itself, so they were uploaded again (fetched and
// decoded again first). And a resize with a filter on (the Cow Level's hue) had Pixi destroy the filter's input while
// its bind group still held it.
import { BindGroup, ImageSource, Rectangle, Texture, TextureSource, type Renderer } from 'pixi.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { PackedSheet } from '../src/game/catalog.ts';
import { cutOutFrame, loadPackedAnim, packedPageBytes, takeFrames, releaseFrames, unloadAnim, type Anim } from '../src/game/sprites.ts';
import { unbindFilterInput } from '../src/game/rebatch.ts';
import { sheetDecoder } from '../src/game/itemArt.ts';
import { rememberOrigin } from '../src/game/textureOrigins.ts';

class Bitmap {
  width: number;
  height: number;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
  close() {
    this.width = this.height = 0;
  }
}

/** A 16×16 image at every URL; counts the fetches and the decodes of a file (a blob) and the cuts from a bitmap. */
function serve() {
  const count = { fetches: 0, decodes: 0, cuts: 0 };
  vi.stubGlobal('ImageBitmap', Bitmap);
  vi.stubGlobal('fetch', async () => {
    count.fetches++;
    return new Response(new Blob([new Uint8Array([16, 16])]));
  });
  vi.stubGlobal('createImageBitmap', async (from: Blob | Bitmap, ...rest: number[]) => {
    if (from instanceof Bitmap) count.cuts++;
    else count.decodes++;
    if (rest.length >= 4) return new Bitmap(rest[2], rest[3]);
    const [width, height] = new Uint8Array(await (from as Blob).arrayBuffer());
    return new Bitmap(width, height);
  });
  return count;
}

afterEach(() => vi.unstubAllGlobals());

/** A two-direction, two-frame death on a 16×16 page, its frames 8×8; the page's file noted as its origin. */
function death(): Anim {
  const page = new ImageSource({ resource: new Bitmap(16, 16) as unknown as ImageBitmap });
  rememberOrigin(page, { url: 'd2/sprites/monsters/vilechild1-DT.png' });
  const frames = [0, 1].map((d) => [0, 1].map((f) => new Texture({ source: page, frame: new Rectangle(f * 8, d * 8, 8, 8), orig: new Rectangle(0, 0, 10, 10), trim: new Rectangle(1, 1, 8, 8) })));
  return { frames, directions: 2, framesPerDirection: 2, anchorX: 0.5, anchorY: 1, pages: [] };
}

const closePage = (anim: Anim) => (anim.frames[0][0].source.resource as unknown as Bitmap).close();

describe("bodies' stills (sprites.ts cutOutFrame)", () => {
  test('bodies lying in the same frame of a closed page share one cut: one fetch and decode, not one a body', async () => {
    const count = serve();
    const anim = death();
    // The page's bitmap was closed once it was on the GPU.
    closePage(anim);
    const bodies = await Promise.all([cutOutFrame(anim, 1, 1), cutOutFrame(anim, 1, 1), cutOutFrame(anim, 1, 1)]);
    const later = await cutOutFrame(anim, 1, 1);
    expect([count.fetches, count.decodes]).toEqual([1, 1]);
    const stills = [...bodies, later].map((still) => still!.frames[0][0]);
    // Each body has its own frame (unloadAnim destroys it), on the one copy.
    expect(new Set(stills).size).toBe(4);
    expect(new Set(stills.map((frame) => frame.source)).size).toBe(1);
    expect(packedPageBytes()).toBe(8 * 8 * 4);
    // Another direction's last frame is a cut of its own.
    await cutOutFrame(anim, 0, 1);
    expect(count.decodes).toBe(2);
  });

  test('the shared cut stays while a body lies in it and goes with the last, then is cut afresh', async () => {
    const count = serve();
    const anim = death();
    const [a, b] = await Promise.all([cutOutFrame(anim, 0, 1), cutOutFrame(anim, 0, 1)]);
    expect(count.cuts).toBe(1);
    const source = a!.frames[0][0].source;
    const bytes = packedPageBytes();
    unloadAnim(a!);
    await Promise.resolve();
    expect(source.destroyed).toBe(false);
    expect(b!.frames[1][0].source).toBe(source);
    unloadAnim(b!);
    await vi.waitFor(() => expect(source.destroyed).toBe(true));
    expect(packedPageBytes()).toBe(bytes - 8 * 8 * 4);
    const again = await cutOutFrame(anim, 0, 1);
    expect(count.cuts).toBe(2);
    expect(again!.frames[0][0].source).not.toBe(source);
    unloadAnim(again!);
  });

  test('a frame with nothing to cut gives each body no still, and leaves no entry behind', async () => {
    serve();
    const page = new ImageSource({ resource: new Bitmap(16, 16) as unknown as ImageBitmap });
    const frames = [[new Texture({ source: page, frame: new Rectangle(0, 0, 8, 8) })]];
    const anim: Anim = { frames, directions: 1, framesPerDirection: 1, anchorX: 0, anchorY: 0, pages: [] };
    // Closed, and no file to cut it from.
    (page.resource as unknown as Bitmap).close();
    const before = packedPageBytes();
    expect(await Promise.all([cutOutFrame(anim, 0, 0), cutOutFrame(anim, 0, 0)])).toEqual([null, null]);
    expect(packedPageBytes()).toBe(before);
  });
});

describe("art the game frees itself is never Pixi's GC's", () => {
  const sheet: PackedSheet = {
    pages: ['sprites/monsters/churn1-WL.png'],
    directions: 1,
    framesPerDirection: 1,
    frameWidth: 4,
    frameHeight: 4,
    originX: 2,
    originY: 4,
    frames: [0, 0, 0, 2, 2, 0, 0],
    fps: 10,
  };

  test("the monster bank's pages, the stills cut from them and takeFrames' sheets", async () => {
    serve();
    const anim = await loadPackedAnim(sheet);
    expect(anim.frames[0][0].source.autoGarbageCollect).toBe(false);
    const still = await cutOutFrame(anim, 0, 0);
    expect(still!.frames[0][0].source.autoGarbageCollect).toBe(false);
    const frames = await takeFrames({ file: 'sprites/classes/churn-skeleton.png', directions: 1, framesPerDirection: 1, frameWidth: 8, frameHeight: 8, originX: 4, originY: 8 });
    expect(frames[0][0].source.autoGarbageCollect).toBe(false);
    unloadAnim(still!);
    unloadAnim(anim);
    releaseFrames('sprites/classes/churn-skeleton.png');
  });

  test("a drop's sheet (itemArt.ts, freed by pruneDropArt)", async () => {
    serve();
    const info = { file: 'items/flpchurn.png', directions: 1, framesPerDirection: 2, frameWidth: 8, frameHeight: 8, originX: 4, originY: 8 };
    const { anim, free } = await sheetDecoder.decode(info, new Blob([new Uint8Array([16, 8])]));
    expect(anim.frames[0][0].source.autoGarbageCollect).toBe(false);
    free();
  });
});

describe("a filter's input at a resize (rebatch.ts unbindFilterInput)", () => {
  /** Pixi's FilterSystem's one bind group for every filter, holding the last one's input from its texture pool. */
  function filterGroup() {
    const input = new TextureSource({ width: 1280, height: 720 });
    const group = new BindGroup({ 0: new TextureSource({ width: 1, height: 1 }), 1: input, 2: input.style });
    const renderer = { filter: { _globalFilterBindGroup: group } } as unknown as Renderer;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    return { input, group, renderer, warn };
  }

  test('freed while the bind group holds it, Pixi warns (the Cow Level report)', () => {
    const { input, warn } = filterGroup();
    input.destroy();
    expect(warn.mock.calls.flat().join(' ')).toContain('destroyed while still bound');
    warn.mockRestore();
  });

  test('taken off first, the pool frees it with no warning, and the group holds EMPTY till the next filter binds its own', () => {
    const { input, group, renderer, warn } = filterGroup();
    unbindFilterInput(renderer);
    input.destroy();
    expect(warn).not.toHaveBeenCalled();
    expect(group.resources[1]).toBe(Texture.EMPTY.source);
    expect(group.resources[2]).toBe(Texture.EMPTY.source.style);
    warn.mockRestore();
  });
});
