// Shared helpers for the extract-*.ts modules.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMPONENTS, cofDirection, parseCof } from '../src/d2/cof.ts';
import type { Dc6 } from '../src/d2/dc6.ts';
import { decodeDcc, unionBox, type Box, type Dcc } from '../src/d2/dcc.ts';
import { DamagedFileError } from './archives.ts';
import type { Archives } from './mpq.ts';
import { writePngFile } from './png-workers.ts';

export type Rgba = number[];
export type Palette = Rgba[];

export interface Context {
  archives: Archives;
  /** public/d2 */
  out: string;
  palette(act: string): Palette;
  readTable(path: string): Record<string, string>[];
  /** Writes a JSON manifest at public/d2/<name>.json (one per area, so areas never touch each other's). */
  writeManifest(name: string, data: unknown): void;
  /**
   * Another step's manifest <name>.json, which this one reads (extract-all.ts STEPS `reads`), or null without one. In
   * order, it's on disk already; beside that step (lanes.ts), it comes as soon as the step shares it, or else once the
   * step has finished.
   */
  input<T>(name: string): Promise<T | null>;
  /** Hands what will be manifest <name>.json, all that others read of it there, to steps waiting for it (input()). */
  share(name: string, data: unknown): void;
}

/** How a step running beside others (lanes.ts) gets their manifests early, and shares its own. */
export interface Exchange {
  input<T>(name: string): Promise<T | null>;
  share(name: string, data: unknown): void;
  /** Hears of each manifest written, for the steps waiting to read it. */
  wrote(name: string): void;
}

export interface Sheet {
  directions: number;
  framesPerDirection: number;
  box: Box;
  /** [direction][frame] palette indices over `box`. */
  frames: Uint8Array[][];
  /**
   * What casts D2's shadow, when that isn't the whole frame: COF layers flagged shadowless (glows, blood
   * pools) stay out of it. Per [direction][frame], non-zero where a shadow-casting layer draws; null when
   * no layer casts one. Absent means every pixel does.
   */
  shadow?: Uint8Array[][] | null;
  /**
   * The frames in colour, per [direction][frame] RGBA over `box`, when see-through COF layers were drawn by their
   * draw effects (composite given a palette); `frames` then only says where something draws.
   */
  rgba?: Uint8Array[][];
}

export interface SheetInfo {
  file: string;
  directions: number;
  framesPerDirection: number;
  frameWidth: number;
  frameHeight: number;
  /** Where the unit's feet (the sprite's origin) are inside each frame. */
  originX: number;
  originY: number;
  /** A silhouette sheet of the shadow-casting layers (same layout), or null when nothing casts one; absent: the whole frame does. */
  shadow?: string | null;
  /** The frames a second D2 plays it at (animdata.d2), for sheets of a unit's mode (classes.json). */
  fps?: number;
  /** A summon's walk (WL) or run (RN): monstats Velocity or Run, the subtiles a second it covers at that rate. */
  velocity?: number;
}

/**
 * Reads art a step can do without (a scenery tile set, a preset room): one its archive holds damaged is left out with a
 * warning and named in `skipped`, rather than ending the whole extraction (HOR-2702: a player's d2data.mpq had a DT1
 * StormLib couldn't read). Anything else that fails still stops it.
 */
export function readOrSkip(archives: Archives, path: string, skipped: string[]): Uint8Array | null {
  try {
    return archives.read(path);
  } catch (error) {
    if (!(error instanceof DamagedFileError)) throw error;
    console.warn(`${error.message}: skipped`);
    skipped.push(`${path} (${error.archive})`);
    return null;
  }
}

/**
 * The files the steps on this thread left out since the last takeLeftOut, each with why (decodedOrSkip): a step's
 * runner (extract-all.ts, lanes.ts) takes them as it ends, for its timing and the log.
 */
let leftOut: string[] = [];

/** What decodedOrSkip has left out in the step running (its runner takes them as it ends). */
export const leftOutFiles = (): string[] => [...new Set(leftOut)];

/** What decodedOrSkip left out since the last call, emptied. */
export function takeLeftOut(): string[] {
  const out = leftOutFiles();
  leftOut = [];
  return out;
}

/**
 * Whether `error` came of a file's own bytes (a decoder that met something it can't read, a sector that won't
 * decompress, an encrypted chunk), which costs that file alone, rather than of the disk, the system or the install's
 * tables (a ReadError, ENOSPC, a GameDataError's EGAMEDATA): those still stop the extraction, for the setup to say why.
 */
export function fileFault(error: unknown): boolean {
  if (!(error instanceof Error)) return true;
  const { code, syscall } = error as { code?: unknown; syscall?: unknown };
  if (error.name === 'ReadError' || typeof syscall === 'string') return false;
  return !(typeof code === 'string' && /^E[A-Z0-9]+$/.test(code));
}

/**
 * Reads and decodes a file a step can do without (one sprite's layer, a sound, a tile set): one whose bytes don't
 * decode, or that its archive holds damaged, is left out with a warning (HOR-2747: a classic install's object "Not a
 * DCC file" stopped Scenery; HOR-3089: a D2R sound's "FLAC: reserved subframe type 21" stopped the audio), and the step
 * goes on as it does for a file the install lacks. null then. Anything else (fileFault) still stops the extraction.
 */
export function decodedOrSkip<T>(path: string, decode: () => T): T | null {
  try {
    return decode();
  } catch (error) {
    if (!fileFault(error)) throw error;
    const why = error instanceof Error ? error.message : String(error);
    console.warn(`${path}: ${why}: left out`);
    leftOut.push(`${path} (${why.slice(0, 120)})`);
    return null;
  }
}

export function createContext(archives: Archives, out: string, exchange?: Exchange): Context {
  const palettes = new Map<string, Palette>();
  return {
    archives,
    out,
    input: exchange?.input ?? (async (name) => readManifest(out, name)),
    share: exchange?.share ?? (() => {}),
    palette(act) {
      let palette = palettes.get(act);
      if (!palette) {
        const data = archives.read(`data\\global\\palette\\${act}\\pal.dat`);
        if (!data) throw new Error(`No ${act} palette`);
        // 256 BGR triples; index 0 is transparent.
        palette = Array.from({ length: 256 }, (_, i) => [data[i * 3 + 2], data[i * 3 + 1], data[i * 3], 255]);
        palettes.set(act, palette);
      }
      return palette;
    },
    readTable(path) {
      const text = new TextDecoder().decode(archives.read(path) ?? new Uint8Array());
      const [header, ...lines] = text.split(/\r?\n/);
      const columns = header.split('\t');
      return lines.filter(Boolean).map((line) => Object.fromEntries(line.split('\t').map((value, i) => [columns[i], value])));
    },
    writeManifest(name, data) {
      writeFileSync(join(out, `${name}.json`), JSON.stringify(data, null, 2));
      exchange?.wrote(name);
    },
  };
}

/** The manifest <name>.json in `out`, or null when there's none. */
export function readManifest<T>(out: string, name: string): T | null {
  const path = join(out, `${name}.json`);
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null;
}

/**
 * Draws every layer of a COF animation into single frames, in the order the COF gives per frame for the way each
 * direction faces (cofDirection, HOR-959). Given a palette,
 * layers the COF flags see-through draw by their draw effect (drawEffect) into `rgba` frames, as D2 draws them;
 * without one, every layer is drawn solid.
 */
export function composite(
  archives: Archives,
  folder: string,
  token: string,
  mode: string,
  weaponClass: string,
  variant: (component: string) => string | null,
  palette?: Palette,
): Sheet | null {
  const cofPath = `${folder}\\COF\\${token}${mode}${weaponClass}.cof`;
  // A COF or layer that doesn't decode is left out as one the install lacks (HOR-2747).
  const read = decodedOrSkip(cofPath, () => {
    const data = archives.read(cofPath);
    return data && { data, cof: parseCof(data), effects: layerEffects(data) };
  });
  if (!read) return null;
  const { cof, effects } = read;
  const layers = new Map<string, Dcc>();
  for (const layer of cof.layers) {
    const v = variant(layer.component);
    if (!v) continue;
    const path = `${folder}\\${layer.component}\\${token}${layer.component}${v}${mode}${layer.weaponClass}.dcc`;
    const data = decodedOrSkip(path, () => {
      const bytes = archives.read(path);
      return bytes && decodeDcc(bytes);
    });
    if (data) layers.set(layer.component, data);
    else console.warn('missing layer', path);
  }
  if (layers.size === 0) return null;

  const box = unionBox([...layers.values()].flatMap((dcc) => dcc.directions.map((d) => d.box)));
  // D2 draws a unit's shadow from its shadow-flagged layers only; most animations flag them all.
  const casting = new Set(cof.layers.filter((l) => l.shadow).map((l) => l.component));
  const present = [...layers.keys()];
  const shadowless = present.filter((c) => !casting.has(c));
  // Only animations with a see-through layer need colour frames; the rest stay palette indices.
  const colours = palette && present.some((c) => effects.get(c) !== null) ? palette : null;
  const frames: Uint8Array[][] = [];
  const shadow: Uint8Array[][] = [];
  const rgba: Uint8Array[][] = [];
  for (let d = 0; d < cof.directions; d++) {
    const row: Uint8Array[] = [];
    const masks: Uint8Array[] = [];
    const colourRow: Uint8Array[] = [];
    for (let f = 0; f < cof.framesPerDirection; f++) {
      const out = new Uint8Array(box.width * box.height);
      const mask = shadowless.length ? new Uint8Array(box.width * box.height) : null;
      const colour = colours ? new Uint8Array(box.width * box.height * 4) : null;
      // The COF's draw order for the way DCC direction d faces (HOR-959).
      for (const component of cof.order[cofDirection(d, cof.directions)][f]) {
        const dir = layers.get(component)?.directions[d];
        const frame = dir?.frames[f];
        if (!dir || !frame) continue;
        const casts = mask && casting.has(component) ? mask : null;
        const effect = effects.get(component) ?? null;
        for (let y = 0; y < dir.box.height; y++) {
          for (let x = 0; x < dir.box.width; x++) {
            const index = frame.pixels[x + y * dir.box.width];
            if (!index) continue;
            const at = dir.box.left - box.left + x + (dir.box.top - box.top + y) * box.width;
            out[at] = index;
            if (casts) casts[at] = 1;
            if (colour) drawEffect(colour, at * 4, colours![index], effect);
          }
        }
      }
      row.push(out);
      if (mask) masks.push(mask);
      if (colour) colourRow.push(colour);
    }
    frames.push(row);
    shadow.push(masks);
    rgba.push(colourRow);
  }
  const sheet: Sheet = { directions: cof.directions, framesPerDirection: cof.framesPerDirection, box, frames };
  if (shadowless.length === present.length) sheet.shadow = null;
  else if (shadowless.length) sheet.shadow = shadow;
  if (colours) sheet.rgba = rgba;
  return sheet;
}

/**
 * Each COF layer's draw effect by component: null for a solid layer, else (the layer flagged see-through, byte 3 of
 * its 9-byte record after the 28-byte header) byte 4: 0-2 25/50/75% transparent, 3 additive light, 4 burn, 6-7 2x modulate.
 */
export function layerEffects(cof: Uint8Array) {
  const effects = new Map<string, number | null>();
  for (let i = 0; i < cof[0]; i++) {
    const record = 28 + i * 9;
    effects.set(COMPONENTS[cof[record]], cof[record + 3] ? cof[record + 4] : null);
  }
  return effects;
}

/**
 * Draws one palette colour over an RGBA pixel the way a COF layer's draw effect (layerEffects) says: solid, at 25/50/75%
 * transparency, or (3) as additive light, which brightens what's beneath it and over nothing takes its brightness as
 * its opacity. The rest D2 has no layer over a unit for here, so they draw at 50%.
 */
export function drawEffect(rgba: Uint8Array, o: number, [r, g, b]: number[], effect: number | null) {
  const below = rgba[o + 3] / 255;
  if (effect === 3) {
    if (!(r | g | b)) return;
    const pr = Math.min(255, rgba[o] * below + r);
    const pg = Math.min(255, rgba[o + 1] * below + g);
    const pb = Math.min(255, rgba[o + 2] * below + b);
    const a = Math.max(below * 255, pr, pg, pb);
    rgba[o] = (pr * 255) / a;
    rgba[o + 1] = (pg * 255) / a;
    rgba[o + 2] = (pb * 255) / a;
    rgba[o + 3] = a;
    return;
  }
  const alpha = effect === null ? 1 : effect === 0 ? 0.75 : effect === 2 ? 0.25 : 0.5;
  const a = alpha + below * (1 - alpha);
  rgba[o] = (r * alpha + rgba[o] * below * (1 - alpha)) / a;
  rgba[o + 1] = (g * alpha + rgba[o + 1] * below * (1 - alpha)) / a;
  rgba[o + 2] = (b * alpha + rgba[o + 2] * below * (1 - alpha)) / a;
  rgba[o + 3] = a * 255;
}

/** A single-file DCC (missiles, overlays) as a sheet, all directions sharing one box. */
export function dccSheet(dcc: Dcc): Sheet {
  const box = unionBox(dcc.directions.map((d) => d.box));
  const frames = dcc.directions.map((dir) =>
    dir.frames.map((frame) => {
      const out = new Uint8Array(box.width * box.height);
      for (let y = 0; y < dir.box.height; y++) {
        for (let x = 0; x < dir.box.width; x++) {
          const index = frame.pixels[x + y * dir.box.width];
          if (index) out[dir.box.left - box.left + x + (dir.box.top - box.top + y) * box.width] = index;
        }
      }
      return out;
    }),
  );
  return { directions: dcc.directions.length, framesPerDirection: dcc.framesPerDirection, box, frames };
}

/** A DC6 (floor items, UI art) as a sheet, every frame placed over one shared box. */
export function dc6Sheet(dc6: Dc6): Sheet {
  const box = unionBox(dc6.frames.flat().map((f) => f.box));
  const frames = dc6.frames.map((row) =>
    row.map((frame) => {
      const out = new Uint8Array(box.width * box.height);
      for (let y = 0; y < frame.box.height; y++) {
        for (let x = 0; x < frame.box.width; x++) {
          const index = frame.pixels[x + y * frame.box.width];
          if (index) out[frame.box.left - box.left + x + (frame.box.top - box.top + y) * box.width] = index;
        }
      }
      return out;
    }),
  );
  return { directions: dc6.directions, framesPerDirection: dc6.framesPerDirection, box, frames };
}

/** One PNG per animation at public/d2/<file>: a row per direction, a column per frame. */
export function writeSheet(out: string, file: string, sheet: Sheet, palette: Palette): SheetInfo {
  const { box, directions, framesPerDirection } = sheet;
  const width = box.width * framesPerDirection;
  const height = box.height * directions;
  const rgba = new Uint8Array(width * height * 4);
  sheet.frames.forEach((row, d) =>
    row.forEach((pixels, f) => {
      const colour = sheet.rgba?.[d][f];
      for (let y = 0; y < box.height; y++) {
        for (let x = 0; x < box.width; x++) {
          const at = x + y * box.width;
          if (!pixels[at]) continue;
          const to = ((d * box.height + y) * width + f * box.width + x) * 4;
          if (colour) rgba.set(colour.subarray(at * 4, at * 4 + 4), to);
          else rgba.set(palette[pixels[at]], to);
        }
      }
    }),
  );
  writePng(join(out, file), width, height, rgba);
  const info: SheetInfo = { file, directions, framesPerDirection, frameWidth: box.width, frameHeight: box.height, originX: -box.left, originY: -box.top };
  if (sheet.shadow === null) info.shadow = null;
  else if (sheet.shadow) info.shadow = writeShadow(out, file.replace(/\.png$/, '-shadow.png'), sheet, sheet.shadow);
  return info;
}

/** The shadow-casting part of a sheet as a black silhouette in the same layout, for the shadow sprite to draw instead. */
function writeShadow(out: string, file: string, { box, directions, framesPerDirection }: Sheet, shadow: Uint8Array[][]) {
  const width = box.width * framesPerDirection;
  const rgba = new Uint8Array(width * box.height * directions * 4);
  shadow.forEach((row, d) =>
    row.forEach((mask, f) => {
      for (let y = 0; y < box.height; y++) {
        for (let x = 0; x < box.width; x++) if (mask[x + y * box.width]) rgba[((d * box.height + y) * width + f * box.width + x) * 4 + 3] = 255;
      }
    }),
  );
  writePng(join(out, file), width, box.height * directions, rgba);
  return file;
}

/** skills.txt charclass → the class's plrtype.txt name, lowercased (the game's class id and classes.json unit). */
export const CHAR_CLASSES: Record<string, string> = {
  ama: 'amazon',
  ass: 'assassin',
  bar: 'barbarian',
  dru: 'druid',
  nec: 'necromancer',
  pal: 'paladin',
  sor: 'sorceress',
};

/** The game's id for a skills.txt skill: its `skill` name camelCased (Fire Bolt → fireBolt, BloodGolem → bloodGolem). */
export function skillId(name: string) {
  const words = name.split(/[^A-Za-z0-9]+/).filter(Boolean);
  return words.map((w, i) => (i === 0 ? w[0].toLowerCase() : w[0].toUpperCase()) + w.slice(1)).join('');
}

/** Writes an RGBA image as a PNG, in the background (png-workers.ts): it's on disk once pngsWritten() returns. */
export function writePng(path: string, width: number, height: number, rgba: Uint8Array) {
  writePngFile(path, width, height, rgba);
}

/** Largest atlas page: safe on every WebGL device we care about. */
export const MAX_PAGE = 4096;
/** Transparent pixels between packed frames, so nearest sampling at a scaled-up edge never picks up a neighbour. */
const PAD = 1;

/** Where a frame's pixels sit inside its cell. */
export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A packed frame's place: its page and top-left corner there. */
export interface Placement {
  page: number;
  x: number;
  y: number;
}

/**
 * Shelf-packs trimmed frames, tallest first, into pages of at most MAX_PAGE px, as square as the frames allow. Pixel
 * (0, 0) of page 0 always stays transparent: empty (null) frames point at it.
 */
export function packFrames(frames: (Bounds | null)[]) {
  const order = frames.flatMap((f, i) => (f ? [i] : [])).sort((a, b) => frames[b]!.h - frames[a]!.h || frames[b]!.w - frames[a]!.w);
  const area = order.reduce((n, i) => n + (frames[i]!.w + PAD) * (frames[i]!.h + PAD), 0);
  const widest = order.reduce((n, i) => Math.max(n, frames[i]!.w), 0);
  const width = Math.min(MAX_PAGE, Math.max(widest + 2 * PAD, Math.ceil(Math.sqrt(area * 1.05))));
  const pages = [{ width: 1, height: 1 }];
  const places: Placement[] = frames.map(() => ({ page: 0, x: 0, y: 0 }));
  let x = PAD;
  let y = PAD;
  let shelf = 0;
  for (const i of order) {
    const { w, h } = frames[i]!;
    if (x + w + PAD > width) {
      x = PAD;
      y += shelf + PAD;
      shelf = 0;
    }
    if (y + h + PAD > MAX_PAGE) {
      pages.push({ width: 1, height: 1 });
      x = PAD;
      y = PAD;
      shelf = 0;
    }
    const page = pages.length - 1;
    places[i] = { page, x, y };
    x += w + PAD;
    shelf = Math.max(shelf, h);
    pages[page].width = Math.max(pages[page].width, x);
    pages[page].height = Math.max(pages[page].height, y + h + PAD);
  }
  return { pages, places };
}

/** PackedSheet.frames: seven numbers per frame (page, x, y, w, h on the page, dx, dy in the cell); empty frames point at page 0's corner. */
export function packedFrameList(frames: (Bounds | null)[], places: Placement[]) {
  return frames.flatMap((f, i) => (f ? [places[i].page, places[i].x, places[i].y, f.w, f.h, f.x, f.y] : [0, 0, 0, 1, 1, 0, 0]));
}

/** The pixels of a palette-index frame that aren't transparent, or null when there are none. */
export function indexBounds(pixels: Uint8Array, width: number): Bounds | null {
  let left = Infinity;
  let top = Infinity;
  let right = -1;
  let bottom = -1;
  for (let i = 0; i < pixels.length; i++) {
    if (!pixels[i]) continue;
    const x = i % width;
    const y = (i - x) / width;
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    if (y > bottom) bottom = y;
  }
  return right < 0 ? null : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

/**
 * A sheet packed tight (see packFrames) as RGBA pages at public/d2/<base>[-<page>].png. Returns the PackedSheet layout
 * (src/game/catalog.ts) minus the playback fields, and the bytes its pages take once decoded.
 */
export function writePackedSheet(out: string, base: string, sheet: Sheet, palette: Palette) {
  const { box, directions, framesPerDirection } = sheet;
  const all = sheet.frames.flat();
  const bounds = all.map((pixels) => indexBounds(pixels, box.width));
  const { pages, places } = packFrames(bounds);
  const files = pages.map((page, p) => {
    const rgba = new Uint8Array(page.width * page.height * 4);
    all.forEach((pixels, i) => {
      const b = bounds[i];
      if (!b || places[i].page !== p) return;
      for (let y = 0; y < b.h; y++) {
        for (let x = 0; x < b.w; x++) {
          const index = pixels[b.x + x + (b.y + y) * box.width];
          if (index) rgba.set(palette[index], ((places[i].y + y) * page.width + places[i].x + x) * 4);
        }
      }
    });
    const file = `${base}${p ? `-${p}` : ''}.png`;
    writePng(join(out, file), page.width, page.height, rgba);
    return file;
  });
  const bytes = pages.reduce((n, p) => n + p.width * p.height * 4, 0);
  return {
    layout: {
      pages: files,
      directions,
      framesPerDirection,
      frameWidth: box.width,
      frameHeight: box.height,
      originX: -box.left,
      originY: -box.top,
      frames: packedFrameList(bounds, places),
    },
    bytes,
  };
}

/** A table cell by column name, ignoring case: D2's tables are inconsistent (monstats2 has RAv but spells it Rav). */
export function column(row: Record<string, string>, name: string) {
  const key = Object.keys(row).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? row[key] : '';
}

/** One animdata.d2 record: a COF's frame count, speed and per-frame events. */
export interface AnimRecord {
  framesPerDirection: number;
  /** 256ths of a frame per game tick, at D2_FPS ticks a second: 256 plays 25 frames a second, a player's idle 128. */
  speed: number;
  /** Frame → event: 1 the attack lands, 2 the missile leaves, 3 sound, 4 skill. */
  events: Record<number, number>;
}

/** D2's game ticks a second, which animdata.d2 speeds are in. */
export const D2_FPS = 25;

/** A COF's frames a second from its animdata.d2 speed; D2's full rate without a record. */
export const animFps = (record: AnimRecord | undefined) => (D2_FPS * (record?.speed ?? 256)) / 256;

/** animdata.d2: every COF's frame count, speed and per-frame events, by COF name (FAA1HTH, SONUHTH). */
export function readAnimData(archives: Archives) {
  const records = new Map<string, AnimRecord>();
  const data = archives.read('data\\global\\animdata.d2');
  if (!data) return records;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const decoder = new TextDecoder();
  // 256 hash buckets, each a count then 160-byte records: name[8], frames, speed, then an event byte per frame (144).
  for (let bucket = 0, p = 0; bucket < 256 && p < data.length; bucket++) {
    const count = view.getUint32(p, true);
    p += 4;
    for (let i = 0; i < count; i++, p += 160) {
      const name = decoder.decode(data.subarray(p, p + 8)).replace(/\0.*$/s, '').toUpperCase();
      const events: Record<number, number> = {};
      for (let f = 0; f < 144; f++) if (data[p + 16 + f]) events[f] = data[p + 16 + f];
      records.set(name, { framesPerDirection: view.getUint32(p + 8, true), speed: view.getUint32(p + 12, true), events });
    }
  }
  return records;
}
