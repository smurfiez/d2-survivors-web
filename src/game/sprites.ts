import { Assets, ImageSource, Rectangle, Texture, type TextureSource } from 'pixi.js';
import { clockwise, cofDirection } from '../d2/cof.ts';
import type { PackedSheet } from './catalog.ts';
import { d2Url } from './d2url.ts';
import { ALONE, moved, STARTED_ALONE, watchStall } from './d2Fetch.ts';
import { rebatch } from './rebatch.ts';
import { recolorPng, type PageRecolor } from './recolor.ts';
import { fitBitmap, textureLimit } from './textureLimit.ts';
import { decodeOrigin, keepOnGpu, originOf, rememberOrigin } from './textureOrigins.ts';
import { SimMath } from './simMath.ts';

/** One extracted D2 animation: textures per [direction][frame], anchored at the unit's feet. */
export interface Anim {
  frames: Texture[][];
  directions: number;
  framesPerDirection: number;
  anchorX: number;
  anchorY: number;
  /** D2's own playback rate (animdata.d2), for packed monster sheets. */
  fps?: number;
  /** A walk's or run's D2 velocity (monstats Velocity or Run, subtiles a second), for a summon's (classes.json): walkRate. */
  velocity?: number;
  /** Frame → animdata.d2 event (1 attack lands, 2 missile leaves, 4 skill), for packed monster sheets. */
  events?: Record<number, number>;
  /** The atlas pages it was cut from, so it can be unloaded. */
  pages?: string[];
  /** The uniform sheets it was cut from (takeAnim, takeFrames), so they can be let go (releaseSheets). */
  sheets?: string[];
  /**
   * The light it casts (lighting.ts): an object's in this mode, objects.txt's Lit0-2 and Red/Green/Blue (items.json
   * objects, HOR-388); a missile's, missiles.txt's (MissileAnim).
   */
  light?: { radius: number; color: number; flicker?: number } | null;
}

/** Animations by D2 mode code: WL walk, RN run, NU idle, SC cast, DT death. */
export type AnimSet = Partial<Record<string, Anim>>;

/** One extracted sheet, as tools/extract.ts writes it into the manifests. */
export interface SheetInfo {
  file: string;
  directions: number;
  framesPerDirection: number;
  frameWidth: number;
  frameHeight: number;
  originX: number;
  originY: number;
  /** A silhouette of the layers that cast D2's shadow, when some don't (glows, blood pools); null when none do. */
  shadow?: string | null;
  /** D2's own playback rate (animdata.d2), for a unit's mode (classes.json); absent in older extracts. */
  fps?: number;
  /** A summon's walk or run: the D2 velocity it plays at that rate (monstats Velocity or Run); absent in older extracts. */
  velocity?: number;
}

/** Loads a sheet manifest written by tools/extract.ts (e.g. './d2/units.json'), or null if it hasn't been extracted. */
export async function loadSheets(url: string): Promise<Record<string, AnimSet> | null> {
  let manifest: Record<string, Record<string, SheetInfo>>;
  try {
    const response = await fetch(url);
    manifest = await response.json();
  } catch {
    return null;
  }
  const sets: Record<string, AnimSet> = {};
  const loads = Object.entries(manifest).flatMap(([name, modes]) =>
    Object.entries(modes).map(async ([mode, info]) => {
      (sets[name] ??= {})[mode] = await loadAnim(info);
    }),
  );
  await Promise.all(loads);
  return sets;
}

// What each frame's shadow draws when it isn't the frame itself (see shadowFrame).
const shadowFrames = new WeakMap<Texture, Texture | null>();

/** The texture a frame's D2 shadow is cast from: the frame itself, its shadow-casting layers, or null for no shadow. */
export function shadowFrame(frame: Texture): Texture | null {
  const shadow = shadowFrames.get(frame);
  return shadow === undefined ? frame : shadow;
}

/** Slices one extracted sheet (public/d2/<file>) into its frames. */
export function loadAnim(info: SheetInfo): Promise<Anim> {
  return cutAnim(info, loadFrames);
}

/**
 * loadAnim through takeFrames: the sheets it holds are let go with releaseSheets (a class's summons, classes/art.ts). At
 * `scale` (1, or a phone's half size in Uber Tristram: monsterBank.ts artScale, HOR-8264) its sheets are held that much
 * smaller each side, and drawn the same size.
 */
export async function takeAnim(info: SheetInfo, scale = 1): Promise<Anim> {
  const sheets = (info.shadow ? [info.file, info.shadow] : [info.file]).map((file) => pageKey(file, scale));
  try {
    return { ...(await cutAnim(info, (sheet) => takeFrames(sheet, scale))), sheets };
  } catch (error) {
    for (const key of sheets) releaseFrames(key);
    throw error;
  }
}

async function cutAnim(info: SheetInfo, cut: (info: SheetInfo) => Promise<Texture[][]>): Promise<Anim> {
  const [frames, shadows] = await Promise.all([
    cut(info),
    // A missing silhouette just means the whole frame casts the shadow.
    info.shadow ? cut({ ...info, file: info.shadow }).catch(() => null) : null,
  ]);
  if (shadows || info.shadow === null) frames.forEach((row, d) => row.forEach((frame, f) => shadowFrames.set(frame, shadows?.[d][f] ?? null)));
  return {
    frames,
    directions: info.directions,
    framesPerDirection: info.framesPerDirection,
    anchorX: info.originX / info.frameWidth,
    anchorY: info.originY / info.frameHeight,
    ...(info.fps && { fps: info.fps }),
    ...(info.velocity && { velocity: info.velocity }),
  };
}

/**
 * Cuts a packed monster sheet (tools/extract-monsters.ts) into frames. Each frame is trimmed on its page, but its
 * texture keeps the full cell as `orig` with the trimmed part placed by `trim`, so anchors work as with uniform sheets.
 */
export async function loadPackedAnim(info: PackedSheet, scale = 1): Promise<Anim> {
  const taken = await Promise.allSettled(info.pages.map((file) => takePage(d2Url(file), info.recolors?.[file], scale)));
  const keys = taken.flatMap((page) => (page.status === 'fulfilled' ? [page.value.key] : []));
  const failed = taken.find((page) => page.status === 'rejected');
  if (failed) {
    for (const key of keys) releasePage(key);
    throw failed.reason;
  }
  const pages = taken.map((page) => (page as PromiseFulfilledResult<{ key: string; texture: Texture }>).value.texture);
  const { frameWidth: w, frameHeight: h } = info;
  const orig = new Rectangle(0, 0, w, h);
  const frames = Array.from({ length: info.directions }, (_, d) =>
    Array.from({ length: info.framesPerDirection }, (_, f) => {
      const at = (d * info.framesPerDirection + f) * 7;
      const [page, x, y, fw, fh, dx, dy] = info.frames.slice(at, at + 7);
      return new Texture({ source: pages[page].source, frame: new Rectangle(x, y, fw, fh), orig, trim: new Rectangle(dx, dy, fw, fh) });
    }),
  );
  return {
    frames,
    directions: info.directions,
    framesPerDirection: info.framesPerDirection,
    anchorX: info.originX / w,
    anchorY: info.originY / h,
    fps: info.fps,
    events: info.events,
    pages: keys,
  };
}

/**
 * One frame of a packed animation copied onto a page of its own (HOR-367), as a still animation of the same shape:
 * every direction's every frame is that copy, so it plays (and times) as the original did and always shows that frame.
 * A body on the ground shows only the last frame of its death once it has fallen; this lets the rest of the death go
 * while the body lies. The same pixels, trimmed rectangle, `orig` and `trim`, so it draws the same. Null for a frame
 * with no pixels, or one whose page is gone. unloadAnim frees it.
 *
 * Bodies that lie in the same frame share its copy (HOR-8147), held in `pages` like an atlas page and freed with the
 * last of them. A look's death has a last frame per direction, 8 or 16 in all, but a field let go of leaves dozens of
 * its bodies: each was cut alone, and on a phone, whose page bitmaps are closed once uploaded, from the page's file,
 * every body a fetch and a decode of the whole page (867 in 8 minutes of Acts I to IV, 59 of one Vile Child death page),
 * and everywhere a texture of its own on the batches.
 */
export async function cutOutFrame(anim: Anim, direction: number, frame: number): Promise<Anim | null> {
  const texture = anim.frames[direction]?.[frame];
  const bitmap = texture?.source?.resource;
  if (!texture || typeof ImageBitmap === 'undefined' || !(bitmap instanceof ImageBitmap)) return null;
  const { x, y, width, height } = texture.frame;
  if (width < 1 || height < 1) return null;
  const key = `cut-out:${texture.source.uid}:${x},${y},${width},${height}`;
  let page = pages.get(key);
  if (!page) {
    const entry = { texture: cutPage(texture), loaded: null as Texture | null, users: 0 };
    entry.texture.then(
      (cut) => (entry.loaded = cut),
      () => pages.get(key) === entry && pages.delete(key),
    );
    pages.set(key, (page = entry));
  }
  page.users++;
  let cut: Texture;
  try {
    cut = await page.texture;
  } catch {
    return null;
  }
  const still = new Texture({ source: cut.source, frame: new Rectangle(0, 0, width, height), orig: texture.orig.clone(), trim: texture.trim.clone() });
  const row = Array.from({ length: anim.framesPerDirection }, () => still);
  return { ...anim, frames: Array.from({ length: anim.directions }, () => row), pages: [key] };
}

/** `texture`'s pixels on a page of their own (cutOutFrame); rejects for a frame it can't cut. */
async function cutPage(texture: Texture): Promise<Texture> {
  const { x, y, width, height } = texture.frame;
  const bitmap = texture.source.resource as ImageBitmap;
  // Made again after a lost display (textureOrigins.ts) from its page's file, its frame cut from it as here.
  const from = originOf(texture.source);
  const crop = from && 'url' in from ? { url: from.url, crop: { x: (from.crop?.x ?? 0) + x, y: (from.crop?.y ?? 0) + y, width, height }, smooth: from.smooth } : null;
  // A page scaled down to fit the GPU (textureLimit.ts) holds its frames at its resolution.
  const r = texture.source.resolution;
  const [w, h] = [Math.max(1, Math.round(width * r)), Math.max(1, Math.round(height * r))];
  // A phone closes a page's bitmap once it's on the GPU (HOR-1249): the frame is cut from its file instead.
  const resource = bitmap.width ? await createImageBitmap(bitmap, Math.round(x * r), Math.round(y * r), w, h) : crop ? await decodeOrigin(crop, w, h).catch(() => null) : null;
  if (!resource) throw new Error('no frame to cut');
  const page = new Texture({ source: keepOnGpu(new ImageSource({ resource, alphaMode: 'premultiply-alpha-on-upload', resolution: r })) });
  if (crop) rememberOrigin(page.source, crop);
  return page;
}

/** Frees a packed animation's frames, and its atlas pages once nothing else uses them. Nothing may still draw it. */
export function unloadAnim(anim: Anim) {
  for (const row of anim.frames) for (const texture of row) texture.destroy(false);
  for (const key of anim.pages ?? []) releasePage(key);
}

/**
 * Atlas pages by what's in them, with how many loaded animations use them. Monster missiles share pages by file (every
 * arrow is Arrow.dcc), and monster looks share them by content (HOR-308): D2's variants of a monster that differ in
 * name and level but not in colours are extracted as the same pixels under each look's name (Sand Maggots 1-3, Scarabs
 * 1-3, Vultures 1-3, the Fallen 1-3), and a few modes are another's frames (a Swarm's walk is its idle). That's 659 of
 * the 2225 monster pages, 1.9 of the 6.6 GB they decode to. Keyed by a hash of the file, a page two looks share is
 * decoded and held once: a Necromancer's revived Scarabs cost nothing while the field's own are in. The extractor now
 * writes such a page once and the looks name that one file (HOR-366), so they also share it by URL and it's downloaded
 * once; the hash still serves an extraction from before, the live site's until it's deployed again or an older
 * desktop data folder, which has a file per look.
 *
 * Their sources, and those of takeFrames' sheets, are never Pixi's GC's (textureOrigins.ts keepOnGpu, HOR-8147): each
 * is freed as its last user lets go, so the GC taking one off the GPU after a minute undrawn saved nothing the bank's
 * budget didn't already count, and cost it all back: a desktop uploaded the page again on the main thread the next time
 * a monster drew it, and a phone, whose bitmap was closed once uploaded, fetched and decoded it again first (the
 * "textures made again" of a 153-minute Android session, 1691 of them).
 */
const pages = new Map<string, { texture: Promise<Texture>; loaded: Texture | null; users: number }>();
/** Pages being fetched and hashed, by URL: a second take of the same file meanwhile shares the fetch. */
const keying = new Map<string, Promise<{ key: string; blob: Blob }>>();

/**
 * How long a page's download may go without a byte, and its decode without finishing, before it's given up on
 * (HOR-698). A request that stalls mid-file (a busy server, a phone's line) or a decode the browser never finishes would
 * otherwise leave its look loading for good: the act boss arrived as his placeholder shape, and an act's start held the
 * run still with no limit. A slow download that keeps coming is never cut. Given up, the look's mode fails and the bank
 * asks for it again (monsterBank.ts retryDue), from a fresh request.
 */
export const PAGE_LIMIT = 30_000;

/** `promise`, or a rejection after `ms`; what it brings after that is handed to `late` (to free it). */
export function withinLimit<T>(promise: Promise<T>, ms: number, what: string, late: (value: T) => void = () => {}): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let over = false;
    const timer = setTimeout(() => {
      over = true;
      reject(new Error(`${what}: no answer in ${ms / 1000} s`));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        if (over) late(value);
        else resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        if (!over) reject(error);
      },
    );
  });
}

/** Tries fetchBlob gives a download that fails or stalls past its answer, and the wait before the next (HOR-3890). */
export const BLOB_TRIES = 2;
export const BLOB_BACKOFF = 1_000;

/**
 * `url`'s file as a blob. Its download is aborted once it has gone `idle` ms without a byte while no other d2/ request
 * got one either (d2Fetch.ts watchStall, HOR-3890): a stalled line fails instead of hanging, however slowly a live one
 * comes, and a file waiting its turn behind the act's others waits on. One that fails or stalls once its answer has come
 * (a dropped connection mid-file) is asked again after BLOB_BACKOFF, BLOB_TRIES times in all; one the server answers
 * with a client error (a file not there) is not. The wait for the answer is main.ts's fetch's to time and retry.
 */
export async function fetchBlob(url: string, idle: number): Promise<Blob> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await downloadBlob(url, idle);
    } catch (error) {
      if (error instanceof ClientError || attempt >= BLOB_TRIES) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, BLOB_BACKOFF * 2 ** (attempt - 1)));
  }
}

/** A d2/ file the server answered with a 4xx: not there, and asking again won't bring it. */
class ClientError extends Error {}

/**
 * A d2/ JSON file through fetchBlob: one whose download fails, or stalls `idle` ms (a body that stops partway), rejects
 * rather than hanging for good, so a caller that keeps its load can drop it and ask again (HOR-6360). Null when the
 * server says it isn't there (a 4xx: not extracted).
 */
export async function fetchD2Json<T>(url: string, idle: number): Promise<T | null> {
  try {
    return JSON.parse(await (await fetchBlob(url, idle)).text()) as T;
  } catch (error) {
    if (error instanceof ClientError) return null;
    throw error;
  }
}

async function downloadBlob(url: string, idle: number): Promise<Blob> {
  const abort = new AbortController();
  let heard = performance.now();
  let stop = () => {};
  try {
    const response = await fetch(url, { signal: abort.signal });
    if (!response.ok) throw new (response.status < 500 ? ClientError : Error)(`Couldn't load ${url}: ${response.status}`);
    if (!response.body) return await response.blob();
    heard = performance.now();
    // Waiting its turn till its first byte (ALONE); begun, a body that stops is hung, however busy the line (STARTED_ALONE).
    let begun = false;
    stop = watchStall(idle, () => heard, () => abort.abort(new DOMException(`no byte of ${url} in ${idle / 1000} s`, 'TimeoutError')), () => (begun ? STARTED_ALONE : ALONE));
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      begun = true;
      chunks.push(value);
      heard = performance.now();
      moved();
    }
    return new Blob(chunks as BlobPart[], { type: response.headers.get('Content-Type') ?? '' });
  } finally {
    stop();
  }
}

/**
 * Takes a page: its key (for releasePage) and its texture, one decoded copy for every file of the same bytes at the
 * same `scale` (1, or a phone's half size: monsterBank.ts `artScale`). A page that is another in other colours
 * (`recolor`, HOR-706) is that page's PNG with its palette swapped, else its own file.
 */
async function takePage(url: string, recolor?: PageRecolor, scale = 1) {
  const fetchKey = recolor ? `${url}|recolor` : url;
  let keyed = keying.get(fetchKey);
  if (!keyed) {
    keyed = (recolor ? fetchRecolored(url, recolor) : fetchPage(url)).finally(() => keying.delete(fetchKey));
    keying.set(fetchKey, keyed);
  }
  const { key: file, blob } = await keyed;
  const key = pageKey(file, scale);
  let page = pages.get(key);
  if (!page) {
    const decoded = decodePage(blob, url, scale);
    const entry = {
      texture: withinLimit(decoded, PAGE_LIMIT, `decoding ${url}`, (texture) => freeTexture(texture)),
      loaded: null as Texture | null,
      users: 0,
    };
    entry.texture.then(
      (texture) => (entry.loaded = texture),
      () => pages.get(key) === entry && pages.delete(key),
    );
    pages.set(key, (page = entry));
  }
  page.users++;
  return { key, texture: await page.texture };
}

/** Frees a decoded page: its GPU texture and its bitmap. */
function freeTexture(texture: Texture) {
  const bitmap = texture.source.resource;
  texture.destroy(true);
  closeBitmap(bitmap);
}

/**
 * A recoloured page (HOR-706): its base's PNG (never the WebP twin, whose palette is gone) with the variant's palette,
 * keyed as fetchPage keys a file. Anything wrong with that (a build's recolours on a server without them, the preview
 * at /next/ on the live site's d2/) and the page's own file loads instead.
 */
async function fetchRecolored(url: string, { base, palette }: PageRecolor) {
  try {
    const baseBlob = await fetchBlob(d2Url(base, '', { png: true }), PAGE_LIMIT);
    // A base as itself: its PNG as it is.
    if (!palette) return keyBlob(baseBlob, url);
    return keyBlob(new Blob([recolorPng(new Uint8Array(await baseBlob.arrayBuffer()), palette)], { type: 'image/png' }), url);
  } catch {
    return fetchPage(url);
  }
}

/**
 * A page's file and its key: its size and SHA-256. A download that brings nothing for PAGE_LIMIT is aborted (main.ts's
 * fetch only times the wait for an answer), so a take of it after asks again rather than wait on it for good.
 */
async function fetchPage(url: string) {
  return keyBlob(await fetchBlob(url, PAGE_LIMIT), url);
}

/** A page's key: its size and SHA-256 (`url` without WebCrypto). */
async function keyBlob(blob: Blob, url: string) {
  // Without WebCrypto (the dev server opened from another machine over plain http) each file is its own page.
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return { key: url, blob };
  const digest = new Uint8Array(await subtle.digest('SHA-256', await blob.arrayBuffer()));
  let key = `${blob.size}:`;
  for (const byte of digest) key += byte.toString(16).padStart(2, '0');
  return { key, blob };
}

/** A decoded page's key: its file's, and its scale when it's held smaller (a page at two scales is two pages). */
export function pageKey(file: string, scale: number) {
  return scale === 1 ? file : `${file}@${scale}`;
}

/**
 * The texture Pixi's Assets.load makes of an image on this thread (main.ts turns its workers off). A page past the GPU's
 * limit (4096 px pages on a 2048 GPU) is scaled down to fit, and one taken at a `scale` below 1 (a phone's half size)
 * is held that small, its frames still cut in its full size (textureLimit.ts).
 */
async function decodePage(blob: Blob, url: string, scale = 1) {
  const { bitmap: resource, resolution } = await fitBitmap(await createImageBitmap(blob), undefined, scale);
  const source = keepOnGpu(new ImageSource({ resource, alphaMode: 'premultiply-alpha-on-upload', resolution }));
  rememberOrigin(source, scale < 1 ? { url, smooth: true } : { url });
  return new Texture({ source });
}

function releasePage(key: string) {
  const page = pages.get(key);
  if (!page || --page.users > 0) return;
  pages.delete(key);
  // Off every batch before it goes, though no sprite draws it now (rebatch.ts, HOR-2167).
  rebatch();
  // Destroying the texture frees it on the GPU, but its decoded bitmap would wait for garbage collection (a page is up
  // to 64 MB of RGBA): close it at once.
  void page.texture.then(
    (texture) => {
      const bitmap = texture.source.resource;
      texture.destroy(true);
      closeBitmap(bitmap);
    },
    () => {},
  );
}

/** Bytes the loaded packed pages take decoded (RGBA): the monster art in memory right now. */
export function packedPageBytes() {
  let bytes = 0;
  for (const { loaded } of pages.values()) if (loaded?.source) bytes += loaded.source.pixelWidth * loaded.source.pixelHeight * 4;
  return bytes;
}

/**
 * Cuts an extracted sheet (a row per direction, a column per frame) into textures by [direction][frame].
 * A sheet past textureLimit() either way (4096, the largest side every WebGL GPU takes, or a smaller GPU's own limit:
 * a few class sheets, the Druid's death, are wider) is decoded once and split into blocks of whole frames, one GPU
 * texture each. A block of one frame still too big for the GPU is scaled down to fit.
 */
export async function loadFrames(info: SheetInfo): Promise<Texture[][]> {
  return (await cutFrames(info)).frames;
}

// Uniform sheets cut by takeFrames, by file, with how many loaded animations use them: a class's skill art comes and
// goes with the build (classes/art.ts), and names sharing a file (Revive's three sizes) share one decoded copy.
const sheets = new Map<string, { cut: Promise<CutSheet>; users: number }>();
// Sheets being let go. Taking one back meanwhile waits, as takePage does: Assets.load would hand out the cached
// texture the pending unload is about to destroy.
const freeing = new Map<string, Promise<void>>();

interface CutSheet {
  frames: Texture[][];
  /** Frees what the sheet holds: its GPU textures and decoded bitmaps. */
  free: () => Promise<void>;
}

/**
 * loadFrames, shared by everything cut from the same file at the same `scale` until the last of them lets go
 * (releaseFrames, by pageKey(file, scale)): a sheet at two scales is two sheets.
 */
export async function takeFrames(info: SheetInfo, scale = 1): Promise<Texture[][]> {
  const key = pageKey(info.file, scale);
  let sheet = sheets.get(key);
  if (!sheet) {
    sheet = { cut: (freeing.get(key) ?? Promise.resolve()).then(() => cutFrames(info, true, scale)), users: 0 };
    sheets.set(key, sheet);
  }
  sheet.users++;
  return (await sheet.cut).frames;
}

/** Lets go of one takeFrames of a sheet (its pageKey); the last frees it. Nothing may still draw its frames. */
export function releaseFrames(key: string) {
  const sheet = sheets.get(key);
  if (!sheet || --sheet.users > 0) return;
  sheets.delete(key);
  rebatch();
  const done: Promise<void> = sheet.cut
    .then(({ frames, free }) => {
      for (const row of frames) for (const texture of row) texture.destroy(false);
      return free();
    })
    .catch(() => {})
    .finally(() => {
      if (freeing.get(key) === done) freeing.delete(key);
    });
  freeing.set(key, done);
}

/** Lets go of the sheets an animation from takeAnim holds. Nothing may still draw it. */
export function releaseSheets(anim: Anim) {
  for (const key of anim.sheets ?? []) releaseFrames(key);
}

/** Decoded bytes of the sheets takeFrames holds now. */
export function takenSheetBytes() {
  let bytes = 0;
  for (const key of sheets.keys()) bytes += takenBytes.get(key) ?? 0;
  return bytes;
}
const takenBytes = new Map<string, number>();

const closeBitmap = (resource: unknown) => {
  if (typeof ImageBitmap !== 'undefined' && resource instanceof ImageBitmap) resource.close();
};

/**
 * A sheet's frames, and how to free them. `own` (takeFrames): decoded into a source of its own rather than through
 * Pixi's Assets, whose cache hands every loader of a URL the same texture and whose unload destroys it for all of them
 * (HOR-924). classes.json names one file under two keys (a summon's bare DT is its HTH-DT), so a Valkyrie let go with
 * the build took the Amazon's Decoy's arrival with it, and the next frame drawing it failed ("Cannot read properties
 * of null (reading 'addressModeU')"). A loadFrames sheet is never freed, so it can share Assets' copy.
 */
async function cutFrames(info: SheetInfo, own = false, scale = 1): Promise<CutSheet> {
  const { frameWidth: w, frameHeight: h, directions, framesPerDirection } = info;
  const url = d2Url(info.file);
  // Only an own sheet is held smaller (`scale`, takeFrames): one shared through Assets is the file's own size.
  if (!own) scale = 1;
  takenBytes.set(pageKey(info.file, scale), Math.round(w * framesPerDirection * h * directions * 4 * scale * scale));
  const limit = textureLimit();
  // Held smaller, it's smoothed as it shrinks, and made again so after a lost display (textureOrigins.ts), as a
  // phone's half-size monster page is (decodePage).
  const smooth = scale < 1 ? { smooth: true } : {};
  if (own && w * framesPerDirection <= limit && h * directions <= limit) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Couldn't load ${url}`);
    const { bitmap: resource, resolution } = await fitBitmap(await createImageBitmap(await response.blob()), undefined, scale);
    const source = keepOnGpu(new ImageSource({ resource, alphaMode: 'premultiply-alpha-on-upload', resolution }));
    rememberOrigin(source, { url, ...smooth });
    const frames = frameGrid(info, (d, f) => new Texture({ source, frame: new Rectangle(f * w, d * h, w, h) }));
    const free = async () => {
      source.destroy();
      closeBitmap(resource);
    };
    return { frames, free };
  }
  if (w * framesPerDirection <= limit && h * directions <= limit) {
    const sheet = await Assets.load<Texture>(url);
    const frames = frameGrid(info, (d, f) => new Texture({ source: sheet.source, frame: new Rectangle(f * w, d * h, w, h) }));
    // Destroying the texture frees it on the GPU, but its decoded bitmap would wait for garbage collection: close it.
    const free = async () => {
      const bitmap = sheet.source.resource;
      await Assets.unload(url).catch(() => {});
      closeBitmap(bitmap);
    };
    return { frames, free };
  }

  const { cols, rows, blocks: plan } = sheetBlocks(info, limit);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Couldn't load ${url}`);
  const whole = await createImageBitmap(await response.blob());
  const blocks = new Map<string, TextureSource>();
  for (const { row, col, x, y, width, height } of plan) {
    const { bitmap: part, resolution } = await fitBitmap(await createImageBitmap(whole, x, y, width, height), undefined, scale);
    const source = new ImageSource({ resource: part, alphaMode: 'premultiply-alpha-on-upload', resolution });
    // (Taken, it's freed with its last user; a loadFrames sheet is held for good, and Pixi's GC may take it off the GPU.)
    if (own) keepOnGpu(source);
    rememberOrigin(source, { url, crop: { x, y, width, height }, ...smooth });
    blocks.set(`${row},${col}`, source);
  }
  whole.close();
  const frames = frameGrid(info, (d, f) => {
    const source = blocks.get(`${Math.floor(d / rows)},${Math.floor(f / cols)}`)!;
    return new Texture({ source, frame: new Rectangle((f % cols) * w, (d % rows) * h, w, h) });
  });
  const free = async () => {
    for (const source of blocks.values()) {
      const bitmap = source.resource;
      source.destroy();
      closeBitmap(bitmap);
    }
  };
  return { frames, free };
}

/**
 * How cutFrames splits a uniform sheet past `limit` (textureLimit()) into blocks of whole frames, one GPU texture each
 * (HOR-1001): `cols` frames across and `rows` directions down a block, and each block's place and size on the sheet.
 * A block is within `limit` a side unless one frame alone is past it, which fitBitmap then scales down to fit.
 */
export function sheetBlocks(info: Pick<SheetInfo, 'frameWidth' | 'frameHeight' | 'directions' | 'framesPerDirection'>, limit: number) {
  const { frameWidth: w, frameHeight: h, directions, framesPerDirection } = info;
  const cols = Math.max(1, Math.floor(limit / w));
  const rows = Math.max(1, Math.floor(limit / h));
  const blocks: { row: number; col: number; x: number; y: number; width: number; height: number }[] = [];
  for (let d = 0; d < directions; d += rows) {
    for (let f = 0; f < framesPerDirection; f += cols) {
      blocks.push({ row: d / rows, col: f / cols, x: f * w, y: d * h, width: Math.min(cols, framesPerDirection - f) * w, height: Math.min(rows, directions - d) * h });
    }
  }
  return { cols, rows, blocks };
}

function frameGrid(info: SheetInfo, texture: (direction: number, frame: number) => Texture) {
  return Array.from({ length: info.directions }, (_, d) => Array.from({ length: info.framesPerDirection }, (_, f) => texture(d, f)));
}

const ORDERS = new Map([8, 16, 32, 64].map((n) => [n, clockwise(n)]));

// Where a DCC direction's draw order sits in its COF (HOR-818): src/d2/cof.ts, which the extraction composites by too.
export { cofDirection };

/**
 * The D2 direction index facing along a screen-space heading, for a unit or a missile. D2 works out every facing on the
 * isometric floor, so a DCC's directions are spaced evenly there rather than on screen: S points straight down, SW 2:1
 * down-left (along a tile edge), and the in-between ones crowd toward the horizontal. Convert to the floor first.
 */
export function d2Direction(dx: number, dy: number, directions: number) {
  const order = ORDERS.get(directions);
  // Nests, eggs and other one-direction units always face the camera.
  if (!order) return 0;
  // Screen (x, y) = (fx - fy, (fx + fy) / 2) on the floor axes; S lies at 45° there.
  let angle = SimMath.atan2(dy - dx / 2, dy + dx / 2) - Math.PI / 4;
  if (angle < 0) angle += Math.PI * 2;
  return order[Math.round(angle / ((Math.PI * 2) / directions)) % directions];
}

/** One subtile, a fifth of a 160×80 floor tile, along either floor axis: 16 px on screen across and 8 down. */
const SUBTILE_AXIS = 16;

/**
 * Subtiles a second covered on D2's floor by a screen velocity in px a second: velocities in D2's tables (monstats
 * Velocity, charstats RunVelocity) are in these. A subtile is 16√2 px across the screen but only 8√2 px down it, so
 * going straight down the screen at a given pace covers twice the floor going sideways does.
 */
export function floorSpeed(vx: number, vy: number) {
  return SimMath.hypot(vy + vx / 2, vy - vx / 2) / SUBTILE_AXIS;
}

/**
 * Frames a second of a walk at screen velocity (vx, vy) px a second: its animdata.d2 rate at the D2 `velocity` it walks
 * at that rate (subtiles a second: monstats Velocity), scaled by the floor it covers, as enemies.ts walkFps plays the
 * monsters' (at least 8 frames a second, at most twice its rate). Without a velocity, its animdata rate as it stands;
 * without that, `fallback`.
 */
export function walkRate(anim: Anim, vx: number, vy: number, velocity = anim.velocity, fallback = 12.5) {
  const fps = anim.fps ?? fallback;
  if (!velocity) return fps;
  return Math.min(fps * 2, Math.max(8, (fps * floorSpeed(vx, vy)) / velocity));
}

export function animFrame(anim: Anim, direction: number, time: number, fps: number, loop = true) {
  const n = anim.framesPerDirection;
  const frame = Math.floor(time * fps);
  // Its frames may be another's, timed by the look's own (enemies.ts modeAnim, HOR-1650): never past their last.
  const row = anim.frames[direction] ?? anim.frames[0];
  return row[Math.min(loop ? frame % n : Math.min(frame, n - 1), row.length - 1)];
}
