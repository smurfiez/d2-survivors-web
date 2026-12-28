// Where each texture's pixels came from, so they can be made again after the display comes back (HOR-694). A phone
// that sends the page to the background often takes the WebGL context with it, and Pixi 8 uploads every texture again
// from its source once the context is restored. That's only as good as the source: a browser that lost its GPU process
// (Safari's, Firefox's on Android) can lose what was kept on the GPU besides the context, the decoded bitmaps and the
// canvases drawn there, and uploading those again draws black or nothing. So after a restore each source is made
// again, the first time it's drawn, from where it came from: its image fetched (from the HTTP cache) and decoded again,
// cut from its sheet as it was, or its canvas drawn again. Sources whose pixels are the page's own (gear's buffers)
// need nothing, and the textures drawn on the GPU are baked again by display.ts.
import { uid, type Renderer, type TextureSource } from 'pixi.js';
import { attempt, noteError } from './diagnostics.ts';
import { resized } from './textureLimit.ts';

/** A rectangle of the image, in its file's pixels. */
export interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * An image file (all of it, or a rectangle cut from it), or a canvas drawn again. `smooth`: held smaller than its file
 * for memory, and smoothed as it was shrunk (a phone's half-size art, textureLimit.ts fitBitmap), where art shrunk to
 * fit the GPU stays pixel art.
 */
export type ImageOrigin = { url: string; crop?: Crop; smooth?: boolean };
export type Origin = ImageOrigin | { draw: () => HTMLCanvasElement | OffscreenCanvas };

const origins = new WeakMap<TextureSource, Origin>();

/** Notes where `source`'s pixels came from. */
export function rememberOrigin(source: TextureSource, origin: Origin) {
  origins.set(source, origin);
}

/**
 * Leaves `source` on the GPU till the game frees it (HOR-8147): out of Pixi's GC, which otherwise takes a texture off
 * the GPU after a minute undrawn, to be uploaded again when it's next drawn (on a phone, whose bitmaps are closed once
 * uploaded, fetched and decoded again first). For what the game frees itself (sprites.ts `pages`). Pixi's ImageSource
 * sets the flag after its options are read, so it's set here, on the source.
 */
export function keepOnGpu<T extends TextureSource>(source: T): T {
  source.autoGarbageCollect = false;
  return source;
}

const IMAGE_URL = /\.(png|webp|jpe?g|avif)(\?|#|$)/i;

/**
 * Where `source`'s pixels came from: its own origin, else, for a decoded image, the URL Pixi's Assets loaded it from (its
 * label). Null for what needs nothing (a buffer, a render texture) or can't be made again.
 */
export function originOf(source: TextureSource): Origin | null {
  const own = origins.get(source);
  if (own) return own;
  const resource = source.resource as unknown;
  const decoded = typeof ImageBitmap !== 'undefined' && resource instanceof ImageBitmap;
  if (decoded && typeof source.label === 'string' && IMAGE_URL.test(source.label)) return { url: source.label };
  return null;
}

/** An ImageBitmap that's been closed, or whose pixels went with the GPU: it reads 0 wide. */
export function deadBitmap(resource: unknown) {
  return typeof ImageBitmap !== 'undefined' && resource instanceof ImageBitmap && (resource.width === 0 || resource.height === 0);
}

/**
 * `bitmap` at `width` × `height` (a page scaled down to fit the GPU, or a phone's half-size art: textureLimit.ts),
 * smoothed if it was: itself if it is.
 */
async function sized(bitmap: ImageBitmap, width: number, height: number, smooth = false) {
  if (bitmap.width === width && bitmap.height === height) return bitmap;
  const scaled = await resized(bitmap, width, height, smooth ? 'medium' : 'pixelated');
  bitmap.close();
  return scaled;
}

/** Decodes `origin`'s image again, cut as it says and sized `width` × `height`. */
export async function decodeOrigin(origin: ImageOrigin, width: number, height: number) {
  const response = await fetch(origin.url);
  if (!response.ok) throw new Error(`Couldn't load ${origin.url}: ${response.status}`);
  const blob = await response.blob();
  const { crop } = origin;
  const bitmap = crop ? await createImageBitmap(blob, crop.x, crop.y, crop.width, crop.height) : await createImageBitmap(blob);
  return sized(bitmap, width, height, origin.smooth);
}

/** Decodes `origin`'s image again, cut and sized as `source` holds it. */
function decode(source: TextureSource, origin: ImageOrigin) {
  return decodeOrigin(origin, source.pixelWidth, source.pixelHeight);
}

/**
 * Makes `source`'s pixels again from `origin` and uploads them; whether it did. The bitmap it replaces is closed. A
 * source destroyed meanwhile (the art let go of) is left as it is, and the new bitmap closed.
 */
export async function remake(source: TextureSource, origin: Origin): Promise<boolean> {
  const resource = 'draw' in origin ? origin.draw() : await decode(source, origin);
  if (source.destroyed) {
    if (typeof ImageBitmap !== 'undefined' && resource instanceof ImageBitmap) resource.close();
    return false;
  }
  const old = source.resource as unknown;
  source.resource = resource;
  source.update();
  if (old !== resource && typeof ImageBitmap !== 'undefined' && old instanceof ImageBitmap) old.close();
  return true;
}

/** What the restores have made again, for COPY DIAGNOSTICS. */
export const remade = { sources: 0, failed: 0 };

/** Remakes at once at the most, so a restore doesn't hold every page twice while it decodes them again. */
const AT_ONCE = 4;
/** A remake that fails (its file didn't come) is tried again this many times, RETRY_MS, then 4 and 16 times that, later. */
const RETRIES = 3;
const RETRY_MS = 1000;
/** Remakes of a source that failed in a row. */
const failures = new WeakMap<TextureSource, number>();

type TextureSystem = {
  _initSource?: (source: TextureSource) => unknown;
  onSourceUpdate?: (source: TextureSource) => void;
  _managedTextures?: { items: Record<number, TextureSource | null> };
};

/** A source whose decoded bitmap can be closed once it's on the GPU: an image file's, which can be decoded again. */
function closable(source: TextureSource) {
  const resource = source.resource as unknown;
  if (typeof ImageBitmap === 'undefined' || !(resource instanceof ImageBitmap) || !resource.width) return false;
  const origin = originOf(source);
  return !!origin && 'url' in origin;
}

/** Bitmaps closed once uploaded (`closeUploaded`), and their bytes, for COPY DIAGNOSTICS. */
export const closedOnUpload = { bitmaps: 0, bytes: 0 };

/** Sources being made again from their origin now: drawn as nothing meanwhile (?texturecheck's blank check skips them). */
const making = new WeakSet<TextureSource>();

/** Whether `source` is being made again from its origin right now. */
export function remaking(source: TextureSource) {
  return making.has(source);
}

/** Sources whose bitmap was closed once their pixels were on the GPU, and haven't been asked to upload since. */
const onGpu = new WeakSet<TextureSource>();

/**
 * Whether `source`'s pixels are only on the GPU, its bitmap closed once uploaded (`closeUploaded`): a dead bitmap that
 * still draws (tools/harness/context-loss.ts tells it from one that doesn't).
 */
export function heldOnGpu(source: TextureSource) {
  return onGpu.has(source);
}

/**
 * Has every source made before a restore made again after it. `lost()` (display.ts calls it as the context goes) notes
 * what Pixi has uploaded; `restored()` (as it comes back, before anything is drawn) makes those again, AT_ONCE at a
 * time, the textures on screen and off it, and anything else made so far the first time it's drawn. Pixi uploads a
 * source the first time it binds it (GlTextureSystem's _initSource), with what the source holds meanwhile. One that
 * holds a dead bitmap can't be uploaded: it's allocated empty and drawn as nothing until its pixels come back from its
 * origin, rather than failing the frame.
 *
 * `closeUploaded` (a phone, HOR-1249): each image file's decoded bitmap is closed as soon as Pixi has uploaded it, so
 * the art is held once, on the GPU, rather than twice. An iPhone's CPU and GPU share one memory, and at Diablo the open
 * bitmaps were 181 MB beside the 188 MB of textures they'd been uploaded to. A source asked to upload again with its
 * bitmap closed (a lost display coming back, Pixi taking the context afresh) is made again from its file, as a lost
 * one is.
 */
export function remakeOnRestore(renderer: Renderer, { closeUploaded = false } = {}) {
  const textures = (renderer as unknown as { texture?: TextureSystem }).texture;
  /** Sources with a uid below this were made before the last restore. */
  let before = -1;
  let seen = new WeakSet<TextureSource>();
  let uploaded: TextureSource[] = [];
  let queue: TextureSource[] = [];
  let running = 0;
  /**
   * Makes `source` again from its origin, once a restore; `again` (its bitmap was closed since) whenever it isn't being
   * made already.
   */
  const start = (source: TextureSource, again = false) => {
    if ((again ? making.has(source) : seen.has(source)) || source.destroyed) return;
    seen.add(source);
    const origin = attempt('texture origin', () => originOf(source));
    if (!origin) return;
    running++;
    making.add(source);
    remake(source, origin)
      .then(
        (done) => {
          failures.delete(source);
          if (done) remade.sources++;
        },
        (error) => {
          if (remade.failed++ === 0) noteError('remake texture', error);
          // A phone's network dropped the file: tried again a few times, as nothing else asks for it while it's drawn.
          const tries = (failures.get(source) ?? 0) + 1;
          failures.set(source, tries);
          if (tries <= RETRIES) setTimeout(() => !source.destroyed && deadBitmap(source.resource) && start(source, true), RETRY_MS * Math.pow(4, tries - 1));
        },
      )
      .finally(() => {
        making.delete(source);
        running--;
        next();
      });
  };
  const next = () => {
    while (running < AT_ONCE && queue.length) start(queue.shift()!);
  };
  const init = textures?._initSource?.bind(textures);
  if (textures && init) {
    textures._initSource = (source: TextureSource) => {
      if (source.uid < before) start(source);
      try {
        return init(source);
      } catch (error) {
        // A dead bitmap: Pixi has allocated the texture and registered it before uploading; that stands.
        const allocated = (source as unknown as { _gpuData: Record<number, unknown> })._gpuData[renderer.uid];
        if (allocated && deadBitmap(source.resource)) return allocated;
        throw error;
      }
    };
  }
  const update = textures?.onSourceUpdate?.bind(textures);
  /**
   * Has Pixi allocate `source`'s texture empty, its size, through its own onSourceUpdate: a source with no uploader
   * gets that, once Pixi has bound its texture. Allocating it here without binding it first (HOR-1455, build
   * 20261020.3) emptied whichever texture was bound to the unit instead, and sized it as this one: a floor's atlas or a
   * hero's sheet drawn on from then on as black or nothing, its own bitmap closed, so nothing ever uploaded it again.
   */
  const allocateEmpty = (source: TextureSource) => {
    if (!update) return;
    const method = source.uploadMethodId;
    source.uploadMethodId = 'empty';
    try {
      attempt('empty texture', () => update(source));
    } finally {
      source.uploadMethodId = method;
    }
  };
  if (textures && update) {
    textures.onSourceUpdate = (source: TextureSource) => {
      if (closeUploaded && deadBitmap(source.resource)) {
        // Closed once uploaded, and asked for again (Pixi's GC took its texture back after a minute unseen, then it was
        // drawn again; a lost display came back): empty, drawn as nothing, until it's decoded from its file again.
        onGpu.delete(source);
        start(source, true);
        allocateEmpty(source);
        return;
      }
      update(source);
      if (!closeUploaded || !closable(source)) return;
      const bitmap = source.resource as ImageBitmap;
      closedOnUpload.bitmaps++;
      closedOnUpload.bytes += bitmap.width * bitmap.height * 4;
      bitmap.close();
      onGpu.add(source);
    };
  }
  return {
    lost() {
      uploaded = Object.values(textures?._managedTextures?.items ?? {}).filter((s): s is TextureSource => !!s);
    },
    restored() {
      before = uid('textureSource');
      seen = new WeakSet();
      queue = uploaded;
      uploaded = [];
      next();
    },
  };
}
