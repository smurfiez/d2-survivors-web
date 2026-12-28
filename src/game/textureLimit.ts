// The largest texture this GPU takes (HOR-408: "some sprites draw white in Android browsers"). The extracted pages and
// sheets go up to 4096 px a side, and a few sheets past it (sprites.ts splits those into blocks of whole frames). A
// GPU that takes less (MAX_TEXTURE_SIZE 2048 on old and low-end phones) refuses the texture: it stays empty, and every
// sprite cut from it draws as a solid box. main.ts reads the renderer's limit once it's up (setTextureLimit); from then
// on a sheet past it is split at it (sprites.ts), and an image that is still too big, a packed page or a single frame,
// is scaled down to fit (fitBitmap): half the detail, but drawn. Pixi's Assets.load goes through the same (fitAssets).
import { loadTextures, type Texture, type TextureSource } from 'pixi.js';

/** The largest side every WebGL GPU takes, which the extraction packs to: the split size where the GPU takes more. */
export const SAFE_TEXTURE = 4096;

let gpuMax = SAFE_TEXTURE;
/** Images scaled down to fit so far, for COPY DIAGNOSTICS. */
export const fitted = { images: 0, largest: 0 };

/** Sets the GPU's limit (WebGL's MAX_TEXTURE_SIZE, WebGPU's maxTextureDimension2D); Infinity for the canvas renderer. */
export function setTextureLimit(max: number | null | undefined) {
  if (typeof max === 'number' && max > 0) gpuMax = max;
}

/** The GPU's own limit. */
export function gpuTextureLimit() {
  return gpuMax;
}

/** The side sheets are split at: SAFE_TEXTURE, or the GPU's limit where that's smaller. */
export function textureLimit() {
  return Math.min(SAFE_TEXTURE, gpuMax);
}

/**
 * The scale (1, 1/2, 1/4...) that brings a width × height image within `limit` a side, from `most` down: 1, or 1/2 for
 * art a phone holds at half its size (monsterBank.ts `artScale`, HOR-6842).
 */
export function fitScale(width: number, height: number, limit = gpuMax, most = 1) {
  let scale = most;
  while (scale > 1 / 64 && Math.max(Math.ceil(width * scale), Math.ceil(height * scale)) > limit) scale /= 2;
  return scale;
}

/**
 * `bitmap` within the GPU's limit, and at `most` of its size at the most: itself at scale 1, or a copy scaled down with
 * the scale, which is the Pixi source resolution that keeps frame rectangles in the full size. Shrunk only to fit the
 * GPU it stays pixel art (nearest neighbour); halved for memory it's smoothed, as it's drawn about that small on a
 * phone anyway. The original is closed when it's replaced.
 */
export async function fitBitmap(bitmap: ImageBitmap, limit = gpuMax, most = 1): Promise<{ bitmap: ImageBitmap; resolution: number }> {
  const scale = fitScale(bitmap.width, bitmap.height, limit, most);
  if (scale === 1) return { bitmap, resolution: 1 };
  const scaled = await resized(bitmap, Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)), most < 1 ? 'medium' : 'pixelated');
  if (scale < most) {
    fitted.images++;
    fitted.largest = Math.max(fitted.largest, bitmap.width, bitmap.height);
  }
  bitmap.close();
  return { bitmap: scaled, resolution: scale };
}

/**
 * A copy of `bitmap` at `width` × `height`; `bitmap` is left open. Through createImageBitmap's resize, else, where the
 * browser gave back another size (an iPhone's first use of it was HOR-6842's half-size art, untried there before), drawn
 * that size on a canvas: a bitmap of the wrong size would have every frame cut from the wrong place.
 */
export async function resized(bitmap: ImageBitmap, width: number, height: number, quality: ResizeQuality = 'pixelated'): Promise<ImageBitmap> {
  const scaled = await createImageBitmap(bitmap, { resizeWidth: width, resizeHeight: height, resizeQuality: quality });
  if (scaled.width === width && scaled.height === height) return scaled;
  scaled.close();
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!context) throw new Error(`no 2D canvas to scale a ${bitmap.width}x${bitmap.height} image in`);
  context.imageSmoothingEnabled = quality !== 'pixelated';
  context.drawImage(bitmap, 0, 0, width, height);
  const drawn = await createImageBitmap(canvas);
  // Its pixels let go at once (an iPhone holds a canvas's against a budget of its own).
  canvas.width = canvas.height = 0;
  return drawn;
}

/** Fits a not-yet-uploaded image source in place: its bitmap scaled down, its size (what frames are cut in) kept. */
export async function fitSource(source: TextureSource) {
  const resource = source.resource as unknown;
  if (typeof ImageBitmap === 'undefined' || !(resource instanceof ImageBitmap)) return;
  if (fitScale(resource.width, resource.height) === 1) return;
  const { width, height } = source;
  const { bitmap, resolution } = await fitBitmap(resource);
  (source as { resource: unknown }).resource = bitmap;
  source.resize(width, height, resolution * source.resolution);
}

/** Textures ?texturelimit left empty (refuseTextures), for COPY DIAGNOSTICS: none should be. */
export const refused = { textures: 0, largest: 0 };

/**
 * ?texturelimit (config.ts, HOR-1001): `renderer` leaves every texture past `limit` a side empty, as a GPU whose
 * MAX_TEXTURE_SIZE it is refuses it (a WebGL1 Firefox's 2048). What a sprite of one draws is nothing, so art that
 * skips the split and the fitting shows here as it would there. WebGL only: Pixi's GlTextureSystem uploads through
 * onSourceUpdate, and a source with no uploader gets an empty texture of its size.
 */
export function refuseTextures(renderer: unknown, limit: number) {
  const system = (renderer as { texture?: { onSourceUpdate?: (source: TextureSource) => void } }).texture;
  const update = system?.onSourceUpdate;
  if (!system || !update) return;
  system.onSourceUpdate = function (this: unknown, source: TextureSource) {
    if (Math.max(source.pixelWidth, source.pixelHeight) <= limit) return update.call(this, source);
    refused.textures++;
    refused.largest = Math.max(refused.largest, source.pixelWidth, source.pixelHeight);
    const held = source as unknown as { uploadMethodId: string };
    const method = held.uploadMethodId;
    held.uploadMethodId = 'refused';
    try {
      update.call(this, source);
    } finally {
      held.uploadMethodId = method;
    }
  };
}

let assetsFitted = false;

/** Has Pixi's Assets.load fit every image it loads from here on (ground tiles, scenery, the uniform sheets). */
export function fitAssets() {
  if (assetsFitted) return;
  assetsFitted = true;
  const load = loadTextures.load!;
  loadTextures.load = async function (this: typeof loadTextures, ...args: Parameters<typeof load>) {
    const texture = (await load.apply(this, args)) as Texture;
    await fitSource(texture.source);
    return texture;
  } as typeof load;
}
