// Textures made again after the display comes back (HOR-694, textureOrigins.ts): a browser that lost its GPU process can
// lose the bitmaps and canvases Pixi would upload again, so each source is made again from its file or drawn again.
// tools/harness/context-loss.ts plays the whole cycle in Chrome; this checks the parts on their own.
import { BufferImageSource, ImageSource, type Renderer, type TextureSource } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { deadBitmap, originOf, remake, remakeOnRestore, rememberOrigin } from '../src/game/textureOrigins.ts';

class Bitmap {
  width: number;
  height: number;
  closed = false;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
  close() {
    this.closed = true;
    this.width = this.height = 0;
  }
}

/** A 16×16 image at every URL; what createImageBitmap was asked to cut and size. */
function serve() {
  const calls: unknown[][] = [];
  vi.stubGlobal('ImageBitmap', Bitmap);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new Blob([new Uint8Array([16, 16])]))));
  vi.stubGlobal('createImageBitmap', async (from: Blob | Bitmap, ...rest: unknown[]) => {
    calls.push([from instanceof Bitmap ? 'bitmap' : 'blob', ...rest]);
    if (from instanceof Bitmap) {
      const size = rest[0] as { resizeWidth: number; resizeHeight: number };
      return new Bitmap(size.resizeWidth, size.resizeHeight);
    }
    if (rest.length >= 4) return new Bitmap(rest[2] as number, rest[3] as number);
    const [width, height] = new Uint8Array(await from.arrayBuffer());
    return new Bitmap(width, height);
  });
  return calls;
}

const bitmapSource = (width: number, height: number, resolution = 1, label?: string) =>
  new ImageSource({ resource: new Bitmap(width, height) as unknown as ImageBitmap, resolution, label });

describe('originOf', () => {
  test('a source given an origin has it; an image Assets loaded has its URL; a buffer has none', () => {
    serve();
    const own = bitmapSource(16, 16, 1, 'whatever.png');
    rememberOrigin(own, { url: 'd2/sheet.png', crop: { x: 1, y: 2, width: 3, height: 4 } });
    expect(originOf(own)).toEqual({ url: 'd2/sheet.png', crop: { x: 1, y: 2, width: 3, height: 4 } });
    expect(originOf(bitmapSource(16, 16, 1, 'https://example.com/d2/tiles/act1.png?v=3'))).toEqual({ url: 'https://example.com/d2/tiles/act1.png?v=3' });
    expect(originOf(bitmapSource(16, 16))).toBeNull();
    expect(originOf(new BufferImageSource({ resource: new Uint8Array(16), width: 2, height: 2 }))).toBeNull();
  });

  test('a closed bitmap is dead; an open one and a buffer are not', () => {
    serve();
    const bitmap = new Bitmap(4, 4);
    expect(deadBitmap(bitmap)).toBe(false);
    bitmap.close();
    expect(deadBitmap(bitmap)).toBe(true);
    expect(deadBitmap(new Uint8Array(4))).toBe(false);
  });
});

describe('remake', () => {
  test('decodes the file again, cut as it was and sized as the source holds it, and uploads it', async () => {
    const calls = serve();
    // A 6×4 frame of a page scaled down by half to fit the GPU: 3×2 pixels.
    const source = bitmapSource(3, 2, 0.5);
    const old = source.resource as unknown as Bitmap;
    const update = vi.fn();
    source.on('update', update);
    expect(await remake(source, { url: 'd2/page.png', crop: { x: 2, y: 4, width: 6, height: 4 } })).toBe(true);
    expect(calls).toEqual([
      ['blob', 2, 4, 6, 4],
      ['bitmap', { resizeWidth: 3, resizeHeight: 2, resizeQuality: 'pixelated' }],
    ]);
    expect(source.resource).toBeInstanceOf(Bitmap);
    expect(source.resource).not.toBe(old);
    expect([source.pixelWidth, source.pixelHeight]).toEqual([3, 2]);
    expect(old.closed).toBe(true);
    expect(update).toHaveBeenCalledOnce();
  });

  test('a whole image at its own size is decoded once, not sized again', async () => {
    const calls = serve();
    const source = bitmapSource(16, 16, 1, 'd2/a.png');
    expect(await remake(source, originOf(source)!)).toBe(true);
    expect(calls).toEqual([['blob']]);
  });

  test('draws a canvas again', async () => {
    serve();
    const canvas = { width: 5, height: 3 } as HTMLCanvasElement;
    const source = new ImageSource({ resource: { width: 5, height: 3 } as HTMLCanvasElement });
    expect(await remake(source, { draw: () => canvas })).toBe(true);
    expect(source.resource).toBe(canvas);
  });

  test('a source let go of meanwhile is left alone, and the new bitmap closed', async () => {
    serve();
    const source = bitmapSource(16, 16);
    let made: Bitmap | null = null;
    const draw = () => (made = new Bitmap(16, 16)) as unknown as HTMLCanvasElement;
    source.destroy();
    expect(await remake(source, { draw })).toBe(false);
    expect(made!.closed).toBe(true);
  });

  test("a file that won't load fails, the source as it was", async () => {
    serve();
    vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }));
    const source = bitmapSource(16, 16);
    const old = source.resource;
    await expect(remake(source, { url: 'd2/gone.png' })).rejects.toThrow(/404/);
    expect(source.resource).toBe(old);
  });
});

describe('remakeOnRestore', () => {
  /** A renderer whose texture system uploads as Pixi's does: allocated and registered, then the pixels (which a dead bitmap fails). */
  function renderer() {
    const uploads: TextureSource[] = [];
    const texture = {
      _initSource(source: TextureSource) {
        const gl = { texture: {} };
        (source as unknown as { _gpuData: Record<number, unknown> })._gpuData[7] = gl;
        uploads.push(source);
        if (deadBitmap(source.resource)) throw new DOMException('The image source is detached', 'InvalidStateError');
        return gl;
      },
    };
    return { uploads, texture, renderer: { uid: 7, texture } as unknown as Renderer };
  }

  test('before any restore nothing is made again', () => {
    serve();
    const { texture, renderer: r } = renderer();
    remakeOnRestore(r);
    texture._initSource(bitmapSource(16, 16, 1, 'd2/a.png'));
    expect(fetch).not.toHaveBeenCalled();
  });

  test('after one, each source made before it is made again the first time it is drawn, and only then', async () => {
    serve();
    const { texture, renderer: r } = renderer();
    const remakes = remakeOnRestore(r);
    const old = bitmapSource(16, 16, 1, 'd2/a.png');
    const label = new ImageSource({ resource: { width: 4, height: 4 } as HTMLCanvasElement });
    const redraw = vi.fn(() => ({ width: 4, height: 4 }) as HTMLCanvasElement);
    rememberOrigin(label, { draw: redraw });
    remakes.restored();
    const fresh = bitmapSource(16, 16, 1, 'd2/b.png');
    texture._initSource(old);
    texture._initSource(old);
    texture._initSource(label);
    texture._initSource(fresh);
    await vi.waitFor(() => expect(old.resource).not.toBe(null));
    await vi.waitFor(() => expect((old.resource as unknown as Bitmap).closed).toBe(false));
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledWith('d2/a.png');
    expect(redraw).toHaveBeenCalledOnce();
    // Another restore: made again once more.
    remakes.restored();
    texture._initSource(old);
    texture._initSource(fresh);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  test("a dead bitmap's upload is allocated empty rather than failing the frame, and its pixels follow", async () => {
    serve();
    const { texture, renderer: r } = renderer();
    const remakes = remakeOnRestore(r);
    const source = bitmapSource(16, 16, 1, 'd2/a.png');
    const update = vi.fn();
    source.on('update', update);
    (source.resource as unknown as Bitmap).close();
    remakes.restored();
    expect(texture._initSource(source)).toEqual({ texture: {} });
    await vi.waitFor(() => expect(update).toHaveBeenCalled());
    expect(deadBitmap(source.resource)).toBe(false);
  });

  test('any other failure to upload still throws', () => {
    serve();
    const texture = {
      _initSource: (_source: TextureSource): unknown => {
        throw new Error('out of memory');
      },
    };
    remakeOnRestore({ uid: 7, texture } as unknown as Renderer).restored();
    expect(() => texture._initSource(bitmapSource(4, 4))).toThrow('out of memory');
  });
});
