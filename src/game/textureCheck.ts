// ?texturecheck (HOR-523): finds what draws a texture that was already freed. Pixi fails a frame on such a sprite
// ("Cannot read properties of null (reading 'addressModeU')") and draws it black from then on, a shrine, a barrel or a
// ground tile as a black box, and the console's one error says nothing of whose art it was. With ?texturecheck every
// Texture.destroy and TextureSource.destroy notes the stack that called it, and before each frame is drawn the stage is
// walked for anything visible whose texture (or its source) is destroyed: the sprite, its owner in the world and the
// freeing stack go to the console as an error (the smoke gate fails on it: tools/smoke.ts) and to the diagnostics, once
// per sprite and texture. Off, nothing of it runs.
//
// It also finds art drawn blank (HOR-1455): every BLANK_EVERY ms, each image file's texture something on the stage draws
// is read back from the GPU, and one with no pixel there (or no storage at all) whose file has some is reported the same
// way. On 20261020.3 phones drew black floors and lost their hero, monsters and automap that way, with nothing in the
// console: closing each bitmap once uploaded (HOR-1249) allocated a texture taken back by Pixi's GC into whichever one
// was bound, wiping that one's pixels.
import { Texture, TextureSource, UPDATE_PRIORITY, type Application, type Container, type Renderer } from 'pixi.js';
import { diagnostics } from './diagnostics.ts';
import { texturesOf } from './textureHolders.ts';
import { originOf, remaking, type Crop } from './textureOrigins.ts';

/** One sprite found drawing a freed texture. */
export interface FreedDrawn {
  /** Where it is on the stage: child indices from the stage, with each node's label or kind. */
  path: string;
  /** What in the world holds it (world.enemies[3] fallen1, ...), when anything does. */
  owner: string;
  /** Its texture: the file its pixels came from and its frame's size. */
  texture: string;
  /** The stack that freed the texture or its source, and how long ago (ms) it did. */
  freed: string;
  ago: number;
}

interface Freeing {
  stack: string;
  at: number;
}

/** One image file's texture drawn with nothing on the GPU, though its file has pixels (HOR-1455). */
export interface BlankDrawn {
  /** Its file, and its size on the GPU. */
  texture: string;
  /** 'no pixels' (all of it transparent) or 'no storage' (never allocated: WebGL draws that black). */
  why: string;
  /** What draws it: the first sprite found with it, by its path on the stage. */
  path: string;
}

/** What ?texturecheck has found, for the harness and the console (`textureCheck` on window). */
export const textureCheck = {
  on: false,
  frees: 0,
  checks: 0,
  found: [] as FreedDrawn[],
  /** Blank checks run, textures read back, and what was found blank. */
  blankChecks: 0,
  readBack: 0,
  blank: [] as BlankDrawn[],
  /** Runs a blank check now (the harness's checkpoints); what it found. Set by installTextureCheck. */
  checkBlank: async (): Promise<BlankDrawn[]> => [],
};

const freedBy = new WeakMap<object, Freeing>();

/**
 * The calls that led to this module's hook that asks (a destroy, an upload), without its own two frames: this and the
 * hook. By place, not by file: a built game is all one file (game.js), and the smoke gate's line, which keeps a stack's
 * first two calls, showed only these two (HOR-2167).
 */
function stackHere() {
  return (new Error().stack ?? '').split('\n').slice(3).join('\n');
}

/** Has every destroy of a texture or a texture source note its stack (once: the first destroy is the one that frees). */
export function recordFrees() {
  if (textureCheck.on) return;
  textureCheck.on = true;
  Error.stackTraceLimit = Math.max(Error.stackTraceLimit ?? 10, 40);
  const texture = Texture.prototype.destroy;
  Texture.prototype.destroy = function (this: Texture, destroySource?: boolean) {
    if (!this.destroyed && !freedBy.has(this)) {
      textureCheck.frees++;
      const freeing = { stack: stackHere(), at: performance.now() };
      freedBy.set(this, freeing);
      if (destroySource && this.source && !this.source.destroyed && !freedBy.has(this.source)) freedBy.set(this.source, freeing);
    }
    return texture.call(this, destroySource);
  };
  const source = TextureSource.prototype.destroy;
  TextureSource.prototype.destroy = function (this: TextureSource) {
    if (!this.destroyed && !freedBy.has(this)) {
      textureCheck.frees++;
      freedBy.set(this, { stack: stackHere(), at: performance.now() });
    }
    return source.call(this);
  };
}

/** Whether drawing `texture` would draw a freed one. */
export function isFreed(texture: Texture) {
  return texture.destroyed || !texture.source || texture.source.destroyed;
}

/** A texture as a report names it: its file (or its source's label) and its frame's size. */
export function describeTexture(texture: Texture) {
  const source = (texture as { _source?: TextureSource | null })._source ?? null;
  const origin = source ? originOf(source) : null;
  const from = origin && 'url' in origin ? origin.url : source?.label || '(no source)';
  const frame = texture.frame ? `${Math.round(texture.frame.width)}x${Math.round(texture.frame.height)}` : '';
  return `${from} ${frame}`.trim();
}

export function nodeName(node: Container) {
  return node.label || node.constructor?.name || 'node';
}

/**
 * What in `world` holds `node`: an element of one of its arrays (enemies, corpses, pickups, missiles...) with `node`
 * as one of its own fields (sprite, glow, label...), named by its array, index and kind.
 */
export function ownerOf(node: Container, world: object | null | undefined): string {
  if (!world) return '';
  for (const [key, value] of Object.entries(world)) {
    if (value === node) return `world.${key}`;
    if (!Array.isArray(value)) continue;
    for (let i = 0; i < value.length; i++) {
      const item = value[i] as Record<string, unknown> | null;
      if (!item || typeof item !== 'object') continue;
      for (const [field, held] of Object.entries(item)) {
        if (held !== node) continue;
        const kind = ['type', 'name', 'kind', 'id', 'look'].map((k) => item[k]).find((v) => typeof v === 'string') ?? '';
        return `world.${key}[${i}].${field} ${kind}`.trim();
      }
    }
  }
  return '';
}

/**
 * Walks the stage for visible sprites drawing a freed texture: each new one is reported (console error and diagnostics)
 * and returned. `world` names their owners.
 */
export function checkStage(stage: Container, world?: object | null): FreedDrawn[] {
  textureCheck.checks++;
  const now = performance.now();
  const fresh: FreedDrawn[] = [];
  const walk = (node: Container, path: string) => {
    if (!node.visible || !node.renderable || node.destroyed) return;
    // Every holder (HOR-994): a Sprite's, TilingSprite's or Mesh's texture, a Graphics' fills and images, particles.
    for (const texture of texturesOf(node)) {
      if (!isFreed(texture) || reported(node, texture)) continue;
      const source = (texture as { _source?: TextureSource | null })._source ?? null;
      const freeing = freedBy.get(texture) ?? (source ? freedBy.get(source) : undefined);
      const found: FreedDrawn = {
        path,
        owner: ownerOf(node, world),
        texture: describeTexture(texture),
        freed: freeing?.stack ?? '(freed before ?texturecheck was on, or not by destroy)',
        ago: freeing ? Math.round(now - freeing.at) : -1,
      };
      fresh.push(found);
      textureCheck.found.push(found);
      diagnostics.note('error', `texturecheck: ${found.path} (${found.owner || 'no owner'}) draws freed ${found.texture}`);
      console.error(`[texturecheck] ${found.path} (${found.owner || 'no owner'}) draws a freed texture: ${found.texture}, freed ${found.ago} ms ago by\n${found.freed}`);
    }
    node.children.forEach((child, i) => walk(child, `${path}/${i}:${nodeName(child)}`));
  };
  walk(stage, '');
  return fresh;
}

// Each sprite and texture is reported once, so a sprite stuck on one freed texture doesn't flood the console.
const seen = new WeakMap<Container, WeakSet<Texture>>();
function reported(node: Container, texture: Texture) {
  let textures = seen.get(node);
  if (!textures) seen.set(node, (textures = new WeakSet()));
  if (textures.has(texture)) return true;
  textures.add(texture);
  return false;
}

/**
 * Has the renderer report a freed texture source it's asked to upload, whatever draws it (one the stage walk can't see:
 * a mask, a filter, something drawn into a render texture): its file and the stack that freed it, once per source.
 */
function watchUploads(app: Application) {
  const textures = (app.renderer as unknown as { texture?: { _initSource?: (source: TextureSource) => unknown } }).texture;
  const init = textures?._initSource?.bind(textures);
  if (!textures || !init) return;
  const told = new WeakSet<TextureSource>();
  textures._initSource = (source: TextureSource) => {
    if (source.destroyed && !told.has(source)) {
      told.add(source);
      const origin = originOf(source);
      const freeing = freedBy.get(source);
      const from = origin && 'url' in origin ? origin.url : source.label || '(no source)';
      diagnostics.note('error', `texturecheck: drawing freed ${from}`);
      console.error(`[texturecheck] the renderer draws a freed texture: ${from}, freed ${freeing ? Math.round(performance.now() - freeing.at) : -1} ms ago by\n${freeing?.stack ?? '(unknown)'}\ndrawn by\n${stackHere()}`);
    }
    return init(source);
  };
}

/** How often (ms) the blank check reads back what the stage draws. */
const BLANK_EVERY = 3000;
/** Pixels read back at a time: a texture with something in its first rows costs no more than that. */
const STRIP = 1 << 18;

type GlTextureLike = { texture?: WebGLTexture };
type Gl = WebGLRenderingContext | WebGL2RenderingContext;

/**
 * What `source`'s texture holds on the GPU: 'pixels' (any pixel not transparent), 'no pixels', 'no storage' (an
 * incomplete texture, sampled as opaque black), or null when it isn't uploaded (or this isn't WebGL). Read through a
 * framebuffer of its own, a strip of rows at a time until a pixel shows; the bindings are put back as they were.
 */
export function gpuPixels(renderer: Renderer, source: TextureSource): 'pixels' | 'no pixels' | 'no storage' | null {
  const gl = (renderer as unknown as { gl?: Gl }).gl;
  const glTexture = (source as unknown as { _gpuData?: Record<number, GlTextureLike | null> })._gpuData?.[renderer.uid];
  if (!gl || !glTexture?.texture) return null;
  const gl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? gl : null;
  const read = gl2 ? gl2.getParameter(gl2.READ_FRAMEBUFFER_BINDING) : gl.getParameter(gl.FRAMEBUFFER_BINDING);
  const draw = gl2 ? gl2.getParameter(gl2.DRAW_FRAMEBUFFER_BINDING) : read;
  const framebuffer = gl.createFramebuffer();
  try {
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, glTexture.texture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return 'no storage';
    const { pixelWidth: width, pixelHeight: height } = source;
    const rows = Math.max(1, Math.floor(STRIP / width));
    const pixels = new Uint8Array(width * rows * 4);
    for (let y = 0; y < height; y += rows) {
      const strip = Math.min(rows, height - y);
      pixels.fill(0);
      gl.readPixels(0, y, width, strip, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      for (let i = 3; i < width * strip * 4; i += 4) if (pixels[i]) return 'pixels';
    }
    return 'no pixels';
  } finally {
    if (gl2) {
      gl2.bindFramebuffer(gl2.READ_FRAMEBUFFER, read);
      gl2.bindFramebuffer(gl2.DRAW_FRAMEBUFFER, draw);
    } else gl.bindFramebuffer(gl.FRAMEBUFFER, read);
    gl.deleteFramebuffer(framebuffer);
  }
}

const filePixels = new Map<string, Promise<boolean>>();

/** Whether an image file (or the rectangle cut from it) has any pixel that isn't transparent. Asked once per file. */
function fileHasPixels(origin: { url: string; crop?: Crop }) {
  const key = `${origin.url} ${origin.crop ? Object.values(origin.crop).join(',') : ''}`;
  let known = filePixels.get(key);
  if (!known) {
    known = (async () => {
      const blob = await (await fetch(origin.url)).blob();
      const { crop } = origin;
      const bitmap = crop ? await createImageBitmap(blob, crop.x, crop.y, crop.width, crop.height) : await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const g = canvas.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(bitmap, 0, 0);
      bitmap.close();
      const data = g.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < data.length; i += 4) if (data[i]) return true;
      return false;
    })().catch(() => false);
    filePixels.set(key, known);
  }
  return known;
}

const toldBlank = new WeakSet<TextureSource>();

/**
 * Reads back every image file's texture drawn on the stage (shown, and not being made again from its file: that one is
 * blank until it lands) and reports each one blank on the GPU whose file isn't, once per source.
 */
export async function checkBlank(app: Application): Promise<BlankDrawn[]> {
  textureCheck.blankChecks++;
  const drawn = new Map<TextureSource, string>();
  const walk = (node: Container, path: string) => {
    if (!node.visible || !node.renderable || node.destroyed) return;
    for (const texture of texturesOf(node)) {
      const source = (texture as { _source?: TextureSource | null })._source ?? null;
      if (source && !source.destroyed && !drawn.has(source)) drawn.set(source, path);
    }
    node.children.forEach((child, i) => walk(child, `${path}/${i}:${nodeName(child)}`));
  };
  walk(app.stage, '');
  const suspects: [TextureSource, string, string, { url: string; crop?: Crop }][] = [];
  for (const [source, path] of drawn) {
    if (toldBlank.has(source) || remaking(source)) continue;
    const origin = originOf(source);
    if (!origin || !('url' in origin)) continue;
    const held = gpuPixels(app.renderer, source);
    if (held === null) continue;
    textureCheck.readBack++;
    if (held !== 'pixels') suspects.push([source, path, held, origin]);
  }
  const fresh: BlankDrawn[] = [];
  for (const [source, path, why, origin] of suspects) {
    if (!(await fileHasPixels(origin)) || toldBlank.has(source) || remaking(source)) continue;
    toldBlank.add(source);
    const found: BlankDrawn = { texture: `${origin.url} ${source.pixelWidth}x${source.pixelHeight}`, why, path };
    fresh.push(found);
    textureCheck.blank.push(found);
    diagnostics.note('error', `texturecheck: ${found.texture} drawn blank (${found.why})`);
    console.error(`[texturecheck] ${found.path} draws ${found.texture} blank: ${found.why} on the GPU, where its file has pixels`);
  }
  return fresh;
}

/** ?texturecheck: notes every free and checks the stage before each frame is drawn (display.ts draws at LOW). */
export function installTextureCheck(app: Application, world: () => object | null | undefined) {
  recordFrees();
  watchUploads(app);
  textureCheck.checkBlank = () => checkBlank(app);
  Object.assign(window, { textureCheck });
  app.ticker.add(() => checkStage(app.stage, world()), null, UPDATE_PRIORITY.LOW + 1);
  let last = performance.now();
  let checking = false;
  app.ticker.add(
    () => {
      const now = performance.now();
      if (checking || now - last < BLANK_EVERY) return;
      last = now;
      checking = true;
      void checkBlank(app).finally(() => (checking = false));
    },
    null,
    UPDATE_PRIORITY.LOW + 1,
  );
  diagnostics.note('note', 'texturecheck on');
}
