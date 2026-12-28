// A freed texture leaves Pixi's batches too (HOR-2167, src/game/rebatch.ts). Pixi 8 keeps a batch's texture list while
// what it draws keeps its structure: a sprite turned to a frame on a page the batch already binds is updated in place,
// and the page it showed before stays bound. Tristram's Carvers falling once Cain was freed left fallen1-WL (their walk,
// on the Fallen's pages) on one; the monster bank let it go, as no sprite drew it, and the next frame bound a destroyed
// texture (the smoke gate's ?texturecheck, step 10).
import { Batcher, BatchableSprite, Container, Rectangle, Sprite, Texture, TextureSource, InstructionSet } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import type { PackedSheet } from '../src/game/catalog.ts';
import { keepBaked } from '../src/game/display.ts';
import { batchStage } from '../src/game/rebatch.ts';
import { loadPackedAnim, unloadAnim } from '../src/game/sprites.ts';

/** A batcher with no GPU behind it: Pixi's own batching of elements and their textures, without the vertex packing. */
class Plain extends Batcher {
  name = 'plain';
  vertexSize = 6;
  geometry = null as never;
  shader = null as never;
  packAttributes() {}
  packQuadAttributes() {}
}

/** A sprite as Pixi's sprite pipe batches it. */
function batchable(texture: Texture) {
  const sprite = new Sprite(texture);
  const element = new BatchableSprite();
  element.renderable = sprite;
  element.texture = texture;
  element.transform = sprite.groupTransform;
  element.bounds = sprite.bounds;
  return element;
}

/** The sources a batch binds. */
const bound = (element: BatchableSprite) => {
  const { textures } = (element as unknown as { _batch: { textures: { textures: TextureSource[]; count: number } } })._batch;
  return textures.textures.slice(0, textures.count);
};

/** A page's file: its first two bytes are its width and height, as the stubbed decoder reads them (pageSharing's). */
const file = (width: number, height: number, fill: number) => new Uint8Array([width, height, fill, fill, fill]);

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

/** A walk on one page. */
const walk = (page: string): PackedSheet => ({
  pages: [`sprites/monsters/${page}`],
  directions: 1,
  framesPerDirection: 1,
  frameWidth: 4,
  frameHeight: 4,
  originX: 2,
  originY: 4,
  frames: [0, 0, 0, 2, 2, 0, 0],
  fps: 10,
});

/** A stage with the world layer as a render group of its own, as the game's, both laid out (nothing to rebuild). */
function stage() {
  const root = new Container({ isRenderGroup: true });
  const layer = root.addChild(new Container({ isRenderGroup: true }));
  const groups = [root.renderGroup, layer.renderGroup];
  for (const group of groups) group.structureDidChange = false;
  batchStage(root);
  return groups;
}

describe('a freed texture leaves the batches', () => {
  test("Pixi keeps a page bound on a batch after its last sprite turned to another of the batch's pages", () => {
    const walkPage = new TextureSource({ width: 8, height: 8 });
    const deathPage = new TextureSource({ width: 8, height: 8 });
    const frame = (source: TextureSource, x: number) => new Texture({ source, frame: new Rectangle(x, 0, 4, 4) });
    const batcher = new Plain({ maxTextures: 16 });
    // One Carver dying, one walking: a batch binding both pages.
    const dying = batchable(frame(deathPage, 0));
    const walking = batchable(frame(walkPage, 0));
    batcher.begin();
    batcher.add(dying);
    batcher.add(walking);
    batcher.break(new InstructionSet());
    expect(bound(walking)).toEqual([deathPage, walkPage]);
    // The walking one falls too: its death's frame is on a page the batch binds, so Pixi updates it in place...
    expect(batcher.checkAndUpdateTexture(walking, frame(deathPage, 4))).toBe(true);
    // ...and the walk's page stays bound, though nothing draws it.
    expect(bound(walking)).toContain(walkPage);
  });

  test('a monster page freed has every render group lay out its batches again; one still shared, none', async () => {
    const closed = serve({ 'fallen1-WL.png': file(10, 10, 1) });
    // Tristram's Carvers (fallen2) walk on the Fallen's page (HOR-366): two looks, one page.
    const fallen = await loadPackedAnim(walk('fallen1-WL.png'));
    const carvers = await loadPackedAnim(walk('fallen1-WL.png'));
    const groups = stage();
    unloadAnim(fallen);
    await Promise.resolve();
    expect(closed).toHaveLength(0);
    expect(groups.map((g) => g.structureDidChange)).toEqual([false, false]);
    // The Carvers fallen, their look let go: the page goes, and no batch keeps it.
    unloadAnim(carvers);
    expect(groups.map((g) => g.structureDidChange)).toEqual([true, true]);
    await vi.waitFor(() => expect(closed).toHaveLength(1));
    batchStage(null);
  });
});

describe("a baked stand-in drawn again after a lost display (HOR-3442)", () => {
  test('its old source goes only once every render group lays its batches out again', () => {
    // A renderer with no GPU: each bake is a texture on a source of its own, as generateTexture's.
    const renderer = { generateTexture: () => new Texture({ source: new TextureSource({ width: 4, height: 4 }) }) };
    const rebake = keepBaked(renderer as never);
    const shadow = renderer.generateTexture();
    const before = shadow.source;
    // A batch laid out before the loss binds the stand-in's source.
    const batcher = new Plain({ maxTextures: 16 });
    const drawn = batchable(shadow);
    batcher.begin();
    batcher.add(drawn);
    batcher.break(new InstructionSet());
    expect(bound(drawn)).toEqual([before]);
    const groups = stage();
    let laidOutFirst: boolean[] = [];
    const destroy = before.destroy.bind(before);
    before.destroy = () => {
      laidOutFirst = groups.map((g) => g.structureDidChange);
      destroy();
    };
    // The context back: drawn again onto a new source, the old one freed.
    rebake();
    expect(shadow.source).not.toBe(before);
    expect(before.destroyed).toBe(true);
    // The batch still binds the freed source (the report's failed frame): its group lays it out again before the free.
    expect(bound(drawn)).toContain(before);
    expect(laidOutFirst).toEqual([true, true]);
    batchStage(null);
  });

  test('a stand-in already let go is neither drawn again nor laid out for', () => {
    const renderer = { generateTexture: () => new Texture({ source: new TextureSource({ width: 4, height: 4 }) }) };
    const rebake = keepBaked(renderer as never);
    renderer.generateTexture().destroy(true);
    const groups = stage();
    rebake();
    expect(groups.map((g) => g.structureDidChange)).toEqual([false, false]);
    batchStage(null);
  });
});
