// Monster looks share atlas pages by content (HOR-308): D2's variants of a monster that differ only in name are
// extracted as the same pixels under each look's name, and a Necromancer's revived Scarabs beside the field's own (or two
// variants of them) then hold one decoded copy, not two.
import { describe, expect, test, vi } from 'vitest';
import type { PackedSheet } from '../src/game/catalog.ts';
import { loadPackedAnim, packedPageBytes, unloadAnim } from '../src/game/sprites.ts';

/** A page's file: its first two bytes are its width and height, as the stubbed decoder reads them. */
const file = (width: number, height: number, fill: number) => new Uint8Array([width, height, fill, fill, fill]);

/** Serves `files` by name, and decodes a page into a bitmap of the size its bytes say; counts what's closed. */
function serve(files: Record<string, Uint8Array>) {
  const closed: unknown[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    const name = Object.keys(files).find((key) => url.includes(key));
    return name ? new Response(new Blob([files[name] as BlobPart])) : new Response(null, { status: 404 });
  });
  class Bitmap {
    width: number;
    height: number;
    constructor(width: number, height: number) {
      this.width = width;
      this.height = height;
    }
    close() {
      closed.push(this);
    }
  }
  vi.stubGlobal('ImageBitmap', Bitmap);
  vi.stubGlobal('createImageBitmap', async (blob: Blob) => {
    const [width, height] = new Uint8Array(await blob.arrayBuffer());
    return new Bitmap(width, height);
  });
  return closed;
}

/** One mode of a look: a frame on each of its pages. */
const sheet = (...pages: string[]): PackedSheet => ({
  pages: pages.map((name) => `sprites/monsters/${name}`),
  directions: 1,
  framesPerDirection: pages.length,
  frameWidth: 4,
  frameHeight: 4,
  originX: 2,
  originY: 4,
  frames: pages.flatMap((_, page) => [page, 0, 0, 2, 2, 0, 0]),
  fps: 10,
});

describe('atlas pages', () => {
  test('two looks of the same pixels under different files decode and hold one copy', async () => {
    const closed = serve({ 'scarab1-NU.png': file(10, 10, 1), 'scarab2-NU.png': file(10, 10, 1) });
    const field = await loadPackedAnim(sheet('scarab1-NU.png'));
    const revived = await loadPackedAnim(sheet('scarab2-NU.png'));
    expect(packedPageBytes()).toBe(10 * 10 * 4);
    expect(revived.frames[0][0].source).toBe(field.frames[0][0].source);
    // The field's Scarabs go; the revived ones still draw the page.
    unloadAnim(field);
    await Promise.resolve();
    expect(packedPageBytes()).toBe(10 * 10 * 4);
    expect(closed).toHaveLength(0);
    unloadAnim(revived);
    await vi.waitFor(() => expect(closed).toHaveLength(1));
    expect(packedPageBytes()).toBe(0);
  });

  test('pages of different pixels are their own', async () => {
    const closed = serve({ 'scarab1-NU.png': file(10, 10, 1), 'scarab4-NU.png': file(10, 10, 2) });
    const one = await loadPackedAnim(sheet('scarab1-NU.png'));
    const other = await loadPackedAnim(sheet('scarab4-NU.png'));
    expect(packedPageBytes()).toBe(2 * 10 * 10 * 4);
    expect(other.frames[0][0].source).not.toBe(one.frames[0][0].source);
    unloadAnim(one);
    unloadAnim(other);
    await vi.waitFor(() => expect(closed).toHaveLength(2));
    expect(packedPageBytes()).toBe(0);
  });

  test('a mode whose page is another mode’s shares it, and loading the same file twice at once fetches it once', async () => {
    const closed = serve({ 'swarm1-NU.png': file(8, 8, 3), 'swarm1-WL.png': file(8, 8, 3) });
    const fetches = vi.spyOn(globalThis, 'fetch');
    const [idle, walk, again] = await Promise.all([loadPackedAnim(sheet('swarm1-NU.png')), loadPackedAnim(sheet('swarm1-WL.png')), loadPackedAnim(sheet('swarm1-NU.png'))]);
    expect(fetches).toHaveBeenCalledTimes(2);
    expect(packedPageBytes()).toBe(8 * 8 * 4);
    for (const anim of [idle, walk, again]) unloadAnim(anim);
    await vi.waitFor(() => expect(closed).toHaveLength(1));
  });

  test('a look whose sheet names another look’s page (HOR-366) holds the one copy with it', async () => {
    const closed = serve({ 'scarab1-NU.png': file(10, 10, 1) });
    const one = await loadPackedAnim(sheet('scarab1-NU.png'));
    const two = await loadPackedAnim(sheet('scarab1-NU.png'));
    expect(two.frames[0][0].source).toBe(one.frames[0][0].source);
    expect(packedPageBytes()).toBe(10 * 10 * 4);
    unloadAnim(one);
    await Promise.resolve();
    expect(closed).toHaveLength(0);
    unloadAnim(two);
    await vi.waitFor(() => expect(closed).toHaveLength(1));
  });

  test('a page that fails to load lets go of the others it came with', async () => {
    const closed = serve({ 'vulture1-A1.png': file(6, 6, 4) });
    await expect(loadPackedAnim(sheet('vulture1-A1.png', 'missing.png'))).rejects.toThrow();
    await vi.waitFor(() => expect(closed).toHaveLength(1));
    expect(packedPageBytes()).toBe(0);
  });
});
