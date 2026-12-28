// A D2R install as the extractors' `Archives` (tools/archives.ts), as tools/mpq.ts gives the 1.14 MPQs: the same
// synchronous `read`, `has` and `close`, over D2R's CASC storage (HOR-492). No Node import, so the browser's worker
// uses it as Node does.
//
// The extractors ask for 1.14's MPQ paths, e.g. `data\global\palette\ACT1\pal.dat`, and get 1.14's formats back
// (HOR-493, docs/design/2026-10-18-d2r-tables.md):
// - D2R keeps the 1.14 tree under its `data` mount, lowercased: `data:data\global\palette\act1\pal.dat`. The reader's
//   lookup ignores case.
// - Sounds: D2R has no WAV, only its SD FLACs under the same names (some with underscores where 1.14 has spaces). A
//   `.wav` is read from its `.flac`, decoded (tools/flac.ts) and handed over as the PCM WAV 1.14 has, with 1.14's
//   sustain loop where it had one (pins.ts SOUND_LOOPS).
// - The loading screen is `loadingscreen_eng.dc6`, byte for byte 1.14's `loadingscreen.dc6`.
// - The `.txt` tables are D2R's, read from `excel\base\` first and put back in 1.14's shape (tables.ts).
// - animdata.d2 gets 1.14's numbers back for the records D2R changed (pins.ts ANIMDATA), and the store buttons
//   (buysellbtn.dc6) lose the two D2R added.
import type { Archives } from '../archives.ts';
import { decodeFlac } from '../flac.ts';
import { encodeWav } from '../wav.ts';
import { ANIMDATA, animdataAdded, numbered, SOUND_LOOPS } from './pins.ts';
import type { FileSource } from './source.ts';
import { STATIC_ARCHIVE } from './locate.ts';
import { isStaticStorage, openStaticCasc, STATIC_CONFIG } from './static.ts';
import { openCasc, type Casc, type CascOptions } from './storage.ts';
import { adaptTable } from './tables.ts';

/** The CASC name of a 1.14 MPQ path. */
export const cascName = (mpqPath: string) => `data:${mpqPath.replace(/\//g, '\\')}`;

const SOUND_ROOTS = ['data\\global\\sfx\\', 'data\\local\\sfx\\', 'data\\global\\music\\'];
const EXCEL = /^data\\global\\excel\\([^\\]+)\.txt$/;
/** 1.14's files D2R keeps under another name. */
const RENAMED: Record<string, string> = {
  'data\\global\\ui\\loading\\loadingscreen.dc6': 'data\\global\\ui\\loading\\loadingscreen_eng.dc6',
  'data\\local\\sfx\\common\\necromancer\\nec_this is yours.wav': 'data\\local\\sfx\\common\\necromancer\\nec_thisisyours.flac',
};

/** Files 1.14's tables name and its MPQs lack, which D2R has: left out as 1.14 leaves them (the Regurgitator's idle). */
const ABSENT = new Set(numbered('data\\global\\sfx\\monster\\regurgitator\\neutral', 1, 4).map((path) => `${path}.wav`));

/** The D2R names a 1.14 MPQ path may be under, most likely first; none for a file 1.14 lacks. */
export function cascNames(mpqPath: string): string[] {
  const path = mpqPath.replace(/\//g, '\\').toLowerCase();
  if (ABSENT.has(path)) return [];
  if (RENAMED[path]) return [cascName(RENAMED[path])];
  if (path.endsWith('.wav')) {
    const flac = path.replace(/\.wav$/, '.flac');
    // Spaces became underscores (`amazon select` → `amazon_select`, `wilderness day 2`).
    return flac.includes(' ') ? [cascName(flac), cascName(flac.replace(/ /g, '_'))] : [cascName(flac)];
  }
  const table = EXCEL.exec(path);
  // excel\base\ is the same tables without D2R's ladder-season rows: read it first.
  if (table) return [cascName(`data\\global\\excel\\base\\${table[1]}.txt`), cascName(path)];
  return [cascName(path)];
}

export function cascArchives(casc: Casc): Archives {
  const found = (path: string) => cascNames(path).find((name) => casc.has(name)) ?? null;
  const raw = (path: string) => {
    const name = found(path);
    return name ? casc.read(name) : null;
  };
  const tables = new Map<string, Uint8Array | null>();
  const archives: Archives = {
    read(path) {
      const lower = path.replace(/\//g, '\\').toLowerCase();
      const data = raw(lower);
      if (!data) return null;
      if (lower.endsWith('.wav')) return soundWav(lower, data);
      const table = EXCEL.exec(lower);
      if (table) {
        if (!tables.has(table[1])) tables.set(table[1], adaptTable(table[1], data, archives));
        return tables.get(table[1])!;
      }
      if (lower === 'data\\global\\animdata.d2') return pinAnimdata(data);
      // D2R's store buttons are 1.14's 23, lightly redrawn, and two of its own after them (the gamble's refresh).
      if (lower === 'data\\global\\ui\\panel\\buysellbtn.dc6') return firstDc6Frames(data, 23);
      return data;
    },
    has: (path) => found(path) !== null,
    close: () => casc.close(),
  };
  return archives;
}

/** A D2R folder's storage: Steam's static storage (static.ts, HOR-916), else Battle.net's (storage.ts). */
export function openD2RCasc(source: FileSource, options?: CascOptions): Casc {
  if (isStaticStorage(source)) return openStaticCasc(source, options);
  try {
    return openCasc(source, options);
  } catch (error) {
    // A storage that won't open at all says what the folder holds, for the setup's advice and the report (HOR-2600).
    if (error instanceof Error && UNOPENED.test(error.message)) error.message = `${error.message} The folder looks like ${d2rLayout(source)}.`;
    throw error;
  }
}

/** The reader's messages for a storage it can't find its way into: no build config, or no root of its files. */
export const UNOPENED = /^CASC: (TVFS directory [0-9a-f]+ isn't local|Data\/config\/\S+ is missing|the build config has no vfs-root|no build config|no index files|\.build\.info names no build)/;

/**
 * What a D2R folder holds, in a few words (HOR-2600): whose install it looks like (Steam's steam_api64.dll,
 * Battle.net's .battle.net and .product.db), and which of each storage's parts are there.
 */
export function d2rLayout(source: FileSource): string {
  const top = new Set(source.list('').map((name) => name.toLowerCase()));
  const whose = top.has('steam_api64.dll') ? "Steam's" : top.has('.battle.net') || top.has('.product.db') ? "Battle.net's" : 'an unknown';
  const data = source.list('Data');
  const idx = source.list('Data/data').filter((name) => /\.idx$/i.test(name)).length;
  const archives = data.filter((name) => STATIC_ARCHIVE.test(name)).length;
  const parts = [
    `.build.info ${top.has('.build.info') ? 'there' : 'missing'}`,
    `${idx} .idx in Data/data`,
    `${source.list('Data/config').length} folders in Data/config`,
    `Data/.build.config ${source.open(STATIC_CONFIG) ? 'there' : 'missing'}`,
    `${archives} static archives`,
    `Data holds ${data.slice(0, 12).join(', ') || 'nothing'}${data.length > 12 ? ', …' : ''}`,
  ];
  return `${whose} install (${parts.join('; ')})`;
}

/** A D2R folder's files as `Archives`: picked files in the browser (tools/casc/source.ts), or `nodeFileSource`. */
export function openD2RArchives(source: FileSource, options?: CascOptions): Archives {
  const casc = openD2RCasc(source, options);
  // And its files as they are, by storage name: the Warlock's HD art and D2R's full tables (HOR-4429, Archives.raw).
  return { ...cascArchives(casc), raw: (name) => (casc.has(name) ? casc.read(name) : null) };
}

/**
 * Whether a folder looks like a D2R install: Battle.net's `.build.info` and a `Data/data` holding `.idx` files, or
 * Steam's static storage, Data/.build.config beside its `NN-XXXXXXXX.data` archives (HOR-916).
 */
export function isD2RFolder(source: FileSource): boolean {
  if (isStaticStorage(source)) return true;
  return source.open('.build.info') !== null && source.list('Data/data').some((name) => /\.idx$/i.test(name));
}

/**
 * D2R's SD FLAC as the PCM WAV the audio steps read (tools/wav.ts decodeWav): its own rate and channels (44.1 kHz,
 * where 1.14's are 22 kHz), with a smpl chunk where 1.14's WAV had a sustain loop. The loop starts where 1.14's did,
 * in time, and runs to the end, as all but three of 1.14's do (those three end 2 to 24 samples short).
 */
export function soundWav(mpqPath: string, flac: Uint8Array): Uint8Array {
  const pcm = decodeFlac(flac);
  const wav = encodeWav(pcm);
  const root = SOUND_ROOTS.find((r) => mpqPath.startsWith(r));
  const start = root === undefined ? undefined : SOUND_LOOPS[mpqPath.slice(root.length).replace(/\.wav$/, '')];
  if (start === undefined) return wav;
  const frames = pcm.data.length / ((pcm.channels * pcm.bitsPerSample) / 8);
  return withLoop(wav, Math.min(frames - 2, Math.round((start * pcm.sampleRate) / 22050)), frames - 1);
}

/** `wav` (encodeWav's 44-byte header and data) with a smpl chunk of one forward loop over [start, end] sample frames. */
function withLoop(wav: Uint8Array, start: number, end: number): Uint8Array {
  // Chunks start on an even byte: an odd data chunk (8-bit mono) takes a pad byte.
  const pad = wav.length & 1;
  const out = new Uint8Array(wav.length + pad + 8 + 60);
  out.set(wav);
  const view = new DataView(out.buffer);
  let at = wav.length + pad;
  out.set([...'smpl'].map((c) => c.charCodeAt(0)), at);
  view.setUint32(at + 4, 60, true);
  // 36 bytes of sampler header, the loop count at 28 of them; then one 24-byte loop: id, type, start, end, fraction,
  // play count.
  view.setUint32(at + 8 + 28, 1, true);
  view.setUint32(at + 8 + 36 + 8, Math.max(0, start), true);
  view.setUint32(at + 8 + 36 + 12, end, true);
  at += 8 + 60;
  view.setUint32(4, at - 8, true);
  return out;
}

/**
 * A one-direction DC6 cut to its first `count` frames. The file is a 24-byte header (frames per direction at 20), a
 * pointer per frame, then each frame: a 32-byte header (its data's length at 28), the data and 3 terminator bytes.
 */
export function firstDc6Frames(data: Uint8Array, count: number): Uint8Array {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (view.getUint32(16, true) !== 1 || view.getUint32(20, true) <= count) return data;
  const frames = Array.from({ length: count }, (_, i) => {
    const at = view.getUint32(24 + i * 4, true);
    return data.subarray(at, at + 32 + view.getUint32(at + 28, true) + 3);
  });
  const out = new Uint8Array(24 + count * 4 + frames.reduce((sum, frame) => sum + frame.length, 0));
  const outView = new DataView(out.buffer);
  out.set(data.subarray(0, 24));
  outView.setUint32(20, count, true);
  let at = 24 + count * 4;
  frames.forEach((frame, i) => {
    outView.setUint32(24 + i * 4, at, true);
    out.set(frame, at);
    at += frame.length;
  });
  return out;
}

/**
 * animdata.d2 with 1.14's frame counts and speeds where D2R changed a record (pins.ts ANIMDATA), and without the
 * records D2R added (animdataAdded). The file is 256 hash buckets, each a record count (LE 32) and records of 160
 * bytes: the name (8, NUL-padded), frames per direction (LE 32), speed (LE 32) and an event byte per frame (144).
 */
export function pinAnimdata(data: Uint8Array): Uint8Array {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const parts: Uint8Array[] = [];
  let size = 0;
  for (let at = 0, bucket = 0; bucket < 256 && at + 4 <= data.length; bucket++) {
    const count = view.getUint32(at, true);
    at += 4;
    const kept: Uint8Array[] = [];
    for (let i = 0; i < count && at + 160 <= data.length; i++, at += 160) {
      const record = data.slice(at, at + 160);
      let name = '';
      for (let c = 0; c < 8 && record[c]; c++) name += String.fromCharCode(record[c]);
      name = name.toLowerCase();
      if (animdataAdded(name)) continue;
      const pin = ANIMDATA[name];
      if (pin) {
        const fields = new DataView(record.buffer);
        fields.setUint32(8, pin.frames, true);
        fields.setUint32(12, pin.speed, true);
      }
      kept.push(record);
    }
    const head = new Uint8Array(4);
    new DataView(head.buffer).setUint32(0, kept.length, true);
    parts.push(head, ...kept);
    size += 4 + kept.length * 160;
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
