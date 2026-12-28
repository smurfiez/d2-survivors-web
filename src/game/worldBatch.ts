// The world's additive art drawn in its neighbours' batches (HOR-711). The world layer sorts every unit, body, missile
// and flame by its foot, and D2 draws a good share of them added onto what's behind (missiles.txt and overlay.txt's
// Trans, a monster's lit parts): Pixi breaks its batch at every switch between added and normal art, so a Terror crowd
// firing at the hero drew about a hundred batches a frame, nearly every one cut by a blend switch (75-90 a frame).
//
// Added art needs no blend of its own. Pixi adds a premultiplied sprite with (ONE, ONE): the screen gets the sprite's
// colour on top of its own. Its normal blend is (ONE, ONE_MINUS_SRC_ALPHA): the sprite's colour, and the screen's times
// one less the sprite's alpha. With that alpha zero the two are the same sum. So this batcher draws the layer's added
// sprites in normal blend, flagged in the vertex, and the shader gives a flagged vertex an alpha of zero: the same
// colours to the bit, in whatever batch they fall. Only the alpha written differs, and the world's own screen has none
// (the canvas is opaque); where the alpha is read later (a filter or mask around the sprite, on its way to the layer
// or above it), the sprite keeps Pixi's own add. A filter that reads no alpha says so (`alphaBlind`): the Cow tier's hue
// over the whole field (fieldHue.ts, HOR-8153), under which the layer had drawn about nine times the batches.
//
// Pixi 8 gives every render group's instruction set a DefaultBatcher of its own (BatcherPipe.buildStart); this puts one
// of these in the world layer's place before it first draws. WebGL only: WebGPU (a browser without WebGL) draws as Pixi
// does.
import {
  BatchableSprite,
  compileHighShaderGlProgram,
  colorBitGl,
  DefaultBatcher,
  generateTextureBatchBitGl,
  getBatchSamplersUniformGroup,
  roundPixelsBitGl,
  RendererType,
  Shader,
  type Container,
  type DefaultShader,
  type Renderer,
} from 'pixi.js';

/** The vertex's round-pixels word: 1 rounds (Pixi's), ADDED marks added art. */
const ADDED = 2;

/** A vertex flagged ADDED writes no alpha: (ONE, ONE_MINUS_SRC_ALPHA) then adds its colour, as (ONE, ONE) does. */
const addedBitGl = {
  name: 'added-bit',
  vertex: {
    // After Pixi's own (texture-batch-bit rounds on exactly 1, which ADDED never is: added art isn't rounded).
    end: /* glsl */ `
      if (aTextureIdAndRound.x > 1.5) vColor.a = 0.0;
    `,
  },
};

/** Pixi's batch shader (DefaultShader's WebGL half) with addedBitGl. */
function addedShader(maxTextures: number) {
  const glProgram = compileHighShaderGlProgram({
    name: 'batch-added',
    bits: [colorBitGl, generateTextureBatchBitGl(maxTextures), roundPixelsBitGl, addedBitGl],
  });
  const shader = new Shader({ glProgram, resources: { batchSamplers: getBatchSamplersUniformGroup(maxTextures) } });
  return Object.assign(shader, { maxTextures }) as unknown as DefaultShader;
}

type Element = BatchableSprite & { added?: boolean };

/** The sprites whose blend the batcher reads through `added` (WorldBatcher.add). */
const readsAdded = new WeakSet<Element>();

/** Whether an effect (a mask, or filters) reads the alpha drawn under it: all but filters that each say they don't. */
function readsAlpha(effect: unknown) {
  const filters = (effect as { filters?: readonly { alphaBlind?: boolean }[] | null }).filters;
  return !filters || !filters.every((filter) => filter.alphaBlind);
}

/** Whether `c` or a container above it to `top` (not included) has a filter or a mask that reads the alpha it draws. */
function wrapped(c: Container | null, top: Container | null) {
  for (; c && c !== top; c = c.parent) if (c.effects?.some(readsAlpha)) return true;
  return false;
}

/** The world layer's batcher: Pixi's own, with added sprites batched among normal ones (above). */
export class WorldBatcher extends DefaultBatcher {
  /** Added art goes in the neighbours' batches; false while something above the layer reads its alpha. */
  private merge = true;
  private readonly layer: Container;

  constructor(maxTextures: number, layer: Container) {
    super({ maxTextures });
    this.layer = layer;
    this.shader = addedShader(maxTextures);
  }

  override begin() {
    // The layer's own alpha read above it (a filter on the field), once a layout: then every sprite adds as Pixi's.
    this.merge = !wrapped(this.layer.parent, null);
    super.begin();
  }

  override add(element: Element) {
    if (element instanceof BatchableSprite) {
      const sprite = element.renderable;
      element.added =
        this.merge &&
        sprite.groupBlendMode === 'add' &&
        !element.roundPixels &&
        element.texture.source.alphaMode !== 'no-premultiply-alpha' &&
        !wrapped(sprite, this.layer);
      // The batcher reads a sprite's blend as it lays the batches out (Batcher.break): added art reads as normal.
      if (!readsAdded.has(element)) {
        readsAdded.add(element);
        Object.defineProperty(element, 'blendMode', {
          get(this: Element) {
            // Only in a WorldBatcher's batches: a sprite moved to another group is laid out by Pixi's own (unflagged).
            const blend = this.renderable.groupBlendMode;
            return this.added && blend === 'add' && this._batcher instanceof WorldBatcher ? 'normal' : blend;
          },
        });
      }
    }
    super.add(element);
  }

  override packQuadAttributes(element: Element, float32View: Float32Array, uint32View: Uint32Array, index: number, textureId: number) {
    super.packQuadAttributes(element, float32View, uint32View, index, textureId);
    if (!element.added) return;
    for (let v = 5; v < 24; v += 6) uint32View[index + v] |= ADDED;
  }

  override _updateMaxTextures(maxTextures: number) {
    if (this.shader?.maxTextures === maxTextures) return;
    this.shader = addedShader(maxTextures);
  }
}

/** Gives the world layer (a render group) a WorldBatcher before it first draws. WebGL only; false where not put in. */
export function batchWorld(renderer: Renderer, layer: Container) {
  if (renderer.type !== RendererType.WEBGL) return false;
  const group = layer.renderGroup;
  const pipe = renderer.renderPipes.batch as unknown as { _batchersByInstructionSet: Record<number, Record<string, DefaultBatcher>> };
  if (!group || !pipe?._batchersByInstructionSet) return false;
  const batchers = (pipe._batchersByInstructionSet[group.instructionSet.uid] ??= Object.create(null));
  if (batchers.default instanceof WorldBatcher) return true;
  // Put in after the layer has drawn (a test): its batches are laid out again, and the old batcher's go with it.
  const old = batchers.default;
  batchers.default = new WorldBatcher(renderer.limits.maxBatchableTextures, layer);
  if (old) {
    group.structureDidChange = true;
    requestAnimationFrame(() => requestAnimationFrame(() => old.destroy()));
  }
  return true;
}
