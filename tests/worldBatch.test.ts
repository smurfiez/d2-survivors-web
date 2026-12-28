// The world's added art batched among its normal neighbours (HOR-711, src/game/worldBatch.ts): a Terror crowd's missiles
// sorted among the units cut Pixi's batches at every blend switch, about a hundred draws a frame. Added sprites now go in
// their neighbours' batches, flagged so the shader writes no alpha: (ONE, ONE_MINUS_SRC_ALPHA) with alpha zero adds the
// same colours as Pixi's (ONE, ONE). Where something reads the alpha (a filter or mask), they add as Pixi's do.
import { BatchableSprite, ColorMatrixFilter, Container, DefaultBatcher, DOMAdapter, InstructionSet, Sprite, Texture, TextureSource, type Batch } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { FieldHue } from '../src/game/fieldHue.ts';
import { WorldBatcher } from '../src/game/worldBatch.ts';

// No WebGL here: a shader's program asks a canvas for its precision, as monsterBar.test's filter does (no context).
DOMAdapter.set({ ...DOMAdapter.get(), createCanvas: () => ({ getContext: () => null }) as unknown as HTMLCanvasElement });

const source = (alphaMode: TextureSource['alphaMode'] = 'premultiply-alpha-on-upload') =>
  new TextureSource({ resource: { width: 8, height: 8 } as never, width: 8, height: 8, alphaMode });

/** A world layer (a render group, as Game's) of sprites by blend, on one page, as Pixi's sprite pipe batches them. */
function world(blends: ('add' | 'normal')[], texture = new Texture({ source: source() })) {
  const field = new Container();
  const layer = field.addChild(new Container({ isRenderGroup: true }));
  const sprites = blends.map((blend) => {
    const sprite = layer.addChild(new Sprite(texture));
    sprite.blendMode = blend;
    return sprite;
  });
  return { field, layer, sprites };
}

function element(sprite: Sprite) {
  // Pixi works out a sprite's blend in its group as it lays the stage out; the layer is drawn as is here.
  (sprite as unknown as { groupBlendMode: string }).groupBlendMode = sprite.blendMode;
  const e = new BatchableSprite();
  e.renderable = sprite;
  e.texture = sprite.texture;
  e.transform = sprite.groupTransform;
  e.bounds = sprite.bounds;
  return e;
}

/** Lays `sprites` out in `batcher`: its batches, and each element. */
function lay(batcher: DefaultBatcher, sprites: Sprite[]) {
  const elements = sprites.map(element);
  batcher.begin();
  for (const e of elements) batcher.add(e);
  batcher.break(new InstructionSet());
  const batches = (batcher as unknown as { batches: Batch[]; batchIndex: number }).batches.slice(0, (batcher as unknown as { batchIndex: number }).batchIndex);
  return { batches, elements };
}

/** The round-pixels words of an element's four vertices (DefaultBatcher packs textureId << 16 | round). */
function rounds(batcher: DefaultBatcher, e: BatchableSprite) {
  const u32 = batcher.attributeBuffer.uint32View;
  return [5, 11, 17, 23].map((v) => u32[e._attributeStart + v] & 0xffff);
}

const blends = ['normal', 'add', 'normal', 'add', 'add', 'normal'] as const;

describe('the world batcher', () => {
  test("Pixi's own batcher cuts a batch at every switch between added and normal art", () => {
    const { sprites } = world([...blends]);
    expect(lay(new DefaultBatcher({ maxTextures: 16 }), sprites).batches.map((b) => b.blendMode)).toEqual(['normal', 'add', 'normal', 'add', 'normal']);
  });

  test('the layer draws them in one normal batch, the added ones flagged and the rest as Pixi packs them', () => {
    const { layer, sprites } = world([...blends]);
    const batcher = new WorldBatcher(16, layer);
    const { batches, elements } = lay(batcher, sprites);
    expect(batches.map((b) => b.blendMode)).toEqual(['normal']);
    expect(elements.map((e) => rounds(batcher, e)[0])).toEqual([0, 2, 0, 2, 2, 0]);
    for (const e of elements) expect(new Set(rounds(batcher, e)).size).toBe(1);
  });

  test("the shader writes no alpha for a flagged vertex, after Pixi's rounding (which takes exactly 1)", () => {
    const { layer } = world([]);
    const source = new WorldBatcher(16, layer).shader.glProgram.vertex;
    expect(source).toMatch(/aTextureIdAndRound\.x == 1\.[\s\S]*aTextureIdAndRound\.x > 1\.5\) vColor\.a = 0\.0/);
  });

  test("a sprite with a filter of its own, or a page that isn't premultiplied, adds as Pixi's", () => {
    const { layer, sprites } = world(['normal', 'add', 'normal']);
    sprites[1].filters = [new ColorMatrixFilter()];
    expect(lay(new WorldBatcher(16, layer), sprites).batches.map((b) => b.blendMode)).toEqual(['normal', 'add', 'normal']);
    const plain = world(['normal', 'add', 'normal'], new Texture({ source: source('no-premultiply-alpha') }));
    expect(lay(new WorldBatcher(16, plain.layer), plain.sprites).batches.map((b) => b.blendMode)).toEqual(['normal-npm', 'add-npm', 'normal-npm']);
  });

  test("a filter over the field that reads the layer's alpha (Pixi's ColorMatrixFilter): every sprite adds as Pixi's", () => {
    const { field, layer, sprites } = world([...blends]);
    field.filters = [new ColorMatrixFilter()];
    const batcher = new WorldBatcher(16, layer);
    const { batches, elements } = lay(batcher, sprites);
    expect(batches.map((b) => b.blendMode)).toEqual(['normal', 'add', 'normal', 'add', 'normal']);
    expect(elements.flatMap((e) => rounds(batcher, e))).not.toContain(2);
    field.filters = [];
    expect(lay(batcher, sprites).batches.map((b) => b.blendMode)).toEqual(['normal']);
  });

  test("the Cow tier's hue over the field reads no alpha: the layer keeps one merged batch under it (HOR-8153)", () => {
    const { field, layer, sprites } = world([...blends]);
    field.filters = [new FieldHue()];
    const batcher = new WorldBatcher(16, layer);
    const { batches, elements } = lay(batcher, sprites);
    expect(batches.map((b) => b.blendMode)).toEqual(['normal']);
    expect(elements.map((e) => rounds(batcher, e)[0])).toEqual([0, 2, 0, 2, 2, 0]);
    // With a filter beside it that does read the alpha, Pixi's adds again.
    field.filters = [new FieldHue(), new ColorMatrixFilter()];
    expect(lay(batcher, sprites).batches.map((b) => b.blendMode)).toEqual(['normal', 'add', 'normal', 'add', 'normal']);
  });

  test("a sprite laid out by Pixi's own batcher after the layer's (moved to another group) adds again", () => {
    const { layer, sprites } = world(['normal', 'add', 'normal']);
    const elements = sprites.map(element);
    const merged = new WorldBatcher(16, layer);
    merged.begin();
    for (const e of elements) merged.add(e);
    expect(elements[1].blendMode).toBe('normal');
    new DefaultBatcher({ maxTextures: 16 }).add(elements[1]);
    expect(elements[1].blendMode).toBe('add');
  });
});
