// JSON kept compressed in a TEXT column (HOR-9281): the biggest columns that grow with play and are never pruned, a won
// run's record (run_records in its account's object, board_runs in D1: ~12.7 KB each, stored twice) and a replay's
// verdict (replay_jobs). Kept as `~z` and the base64 of its zlib deflate, so the column stays TEXT everywhere: the
// account export and the stage carry it as they carry any row, the shards' D1 proxy as any string, SQLite's own JSON
// functions see a string that isn't JSON. A value that doesn't start with the mark is JSON as written before, read as
// it is: a row from before and a packed one read the same, and nothing has to rewrite a row before it's read.
// Synchronous (pako): the objects read these inside their storage's synchronous turns. Measured on a live account's
// records (8 Dec): a record ~12.7 KB of JSON, ~5.5 KB packed alone, ~0.6 KB against a base (`~d`, deltaJson).
// - **Nothing writes `~z` now**: the nightly archive (`.tar.zst`) shrinks JSON rows ~40x across rows and can't shrink a
//   row packed alone, so packing alone costs the box's disk more than it saves. Records are kept against bases
//   (recordStore.ts), and verdicts as JSON; `~z` still reads.
/// <reference path="../../tools/web/node/pako.d.ts" />
import pako from 'pako';

/** The mark a packed value starts with: never the start of JSON (an object, array, string, number, true/false/null). */
export const PACKED = '~z';

/** JSON shorter than this is kept as it is: its packing would save nothing worth a read's inflate. */
export const PACK_FROM = 512;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64(bytes: Uint8Array): string {
  let text = '';
  // In parts: String.fromCharCode's arguments are bounded.
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
}

function fromBase64(text: string): Uint8Array {
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/**
 * `json` (as JSON.stringify wrote it) as it's stored: packed where that's shorter and reads back exactly as `json`
 * (text no UTF-8 round trip keeps, a lone surrogate, stays as it is), else as it is.
 */
export function packJson(json: string): string {
  if (json.length < PACK_FROM || json.startsWith(PACKED)) return json;
  const packed = PACKED + toBase64(pako.deflate(encoder.encode(json), { level: 6 }));
  return packed.length < json.length && unpackJson(packed) === json ? packed : json;
}

/** The mark a value kept against a base starts with (`deltaJson`): `~d`, the base's key, `:`, then the deflate's base64. */
export const DELTA = '~d';

/** A base's key and its JSON text, which a value kept against it is deflated with as zlib's dictionary. */
export interface Base {
  key: string;
  json: string;
}

/** The bases a reader knows, by key: null for one it doesn't. */
export type Bases = (key: string) => string | null;

/**
 * `json` kept against `base` (HOR-9281): the zlib deflate of its UTF-8 with the base's as the dictionary, so what it shares
 * with the base (a hero's gear, charms and skills, run after run) costs next to nothing. zlib's header names the
 * dictionary's checksum and its trailer the text's, so a wrong base is an error, never a wrong value. Null where it doesn't read back
 * exactly as `json` (text no UTF-8 round trip keeps), or a key that would read wrong.
 */
export function deltaJson(json: string, base: Base): string | null {
  if (!base.key || base.key.includes(':')) return null;
  const stored = `${DELTA}${base.key}:${toBase64(pako.deflate(encoder.encode(json), { level: 6, dictionary: encoder.encode(base.json) }))}`;
  return unpackJson(stored, (key) => (key === base.key ? base.json : null)) === json ? stored : null;
}

/** The key of the base a stored value is kept against (`deltaJson`), or null for one that isn't. */
export function deltaKey(stored: unknown): string | null {
  if (typeof stored !== 'string' || !stored.startsWith(DELTA)) return null;
  const at = stored.indexOf(':', DELTA.length);
  return at < 0 ? null : stored.slice(DELTA.length, at);
}

/**
 * A stored value's JSON text, exactly as it was written: packed (`packJson`) or kept against a base (`deltaJson`, its
 * base from `bases`), one never packed (a row from before) as it is. A base `bases` doesn't know is an error, never a
 * guess.
 */
export function unpackJson(stored: string, bases?: Bases): string;
export function unpackJson(stored: string | null, bases?: Bases): string | null;
export function unpackJson(stored: string | null, bases?: Bases): string | null {
  if (stored === null) return stored;
  if (stored.startsWith(PACKED)) return decoder.decode(pako.inflate(fromBase64(stored.slice(PACKED.length))));
  if (stored.startsWith(DELTA)) {
    const key = deltaKey(stored);
    const base = key === null ? null : (bases?.(key) ?? null);
    if (base === null) throw new Error(`stored value's base ${key ?? '?'} unknown`);
    return decoder.decode(pako.inflate(fromBase64(stored.slice(DELTA.length + key!.length + 1)), { dictionary: encoder.encode(base) }));
  }
  return stored;
}

/** Whether a stored value is packed already (`packJson`) or kept against a base (`deltaJson`). */
export function isPacked(stored: unknown): boolean {
  return typeof stored === 'string' && (stored.startsWith(PACKED) || stored.startsWith(DELTA));
}

/** A stored value read as JSON (`unpackJson`), packed or not: null where it's none, not a string, or not JSON. */
export function readPacked(stored: unknown, bases?: Bases): unknown {
  if (typeof stored !== 'string') return null;
  try {
    return JSON.parse(unpackJson(stored, bases));
  } catch {
    return null;
  }
}
