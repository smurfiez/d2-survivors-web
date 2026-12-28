// A sim pack made from an extraction anywhere (HOR-8709): what tools/replay/bundle.ts makePack builds from public/d2, the
// same bundle (tools/replay/format.ts, its format and kind), built here from any list of files, and checked. The beta's
// players extract with batch/next's extractor, whose game data hash no pack on the beta server had: their game sends
// its own (the desktop app's main process from its extraction folder, desktop/betaPack.ts; a /next/ page from the files
// it extracted in the browser, online/betaPack.ts), and the server stores it once its files hash as the run's data
// (online/src/beta.ts). No page, no Node: the server, the page and the desktop app all read this one.
import { HASHED_FILES, hashTexts } from './hashTexts.ts';

/** A replay bundle's format (tools/replay/format.ts FORMAT, which tests/betaPack.test.ts holds it to). */
export const PACK_FORMAT = 'd2s-replay-bundle/1';

/** A sim pack as format.ts's Bundle has it: every JSON as base64, each picture's width and height. */
export interface SimPack {
  format: typeof PACK_FORMAT;
  kind: 'pack';
  /** The game data's hash (dataHash.ts), which names it in the tables bucket: `sim/<id>.pack.gz`. */
  id: string;
  /** `d2/<path>` to the file's bytes in base64. */
  files: Record<string, string>;
  /** `d2/<path>` of each picture to its PNG header's [width, height]. */
  sizes: Record<string, [number, number]>;
}

/** One file of an extraction, by its path under it ('/' between folders): a JSON whole, or a PNG's first 24 bytes. */
export interface PackFile {
  path: string;
  /** The JSON's bytes, or at least the PNG's first 24 (its header up to the height). */
  bytes(): Promise<Uint8Array>;
}

/** A PNG header's width and height (bytes 16 to 23, big-endian), as makePack reads them. */
export function pngSize(head: Uint8Array): [number, number] {
  if (head.length < 24) throw new Error('a PNG header is 24 bytes at least');
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  return [view.getUint32(16), view.getUint32(20)];
}

/** Bytes as base64 (Node's Buffer's, a page's btoa's), in chunks so a big table never overflows the call stack. */
export function base64Of(bytes: Uint8Array): string {
  let out = '';
  for (let at = 0; at < bytes.length; at += 0x6000) out += btoa(String.fromCharCode(...bytes.subarray(at, at + 0x6000)));
  return out;
}

/** Base64 back to bytes. */
export function bytesOfBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * The game data hash of a pack's files, as a page works it out from the same files (dataHash.ts: each DATA_FILE's text
 * as fetch reads it, UTF-8, a missing one as missing).
 */
export function packHash(files: Record<string, string>): string {
  const text = new TextDecoder();
  return hashTexts(HASHED_FILES.map((file) => [file, files[`d2/${file}`] === undefined ? null : text.decode(bytesOfBase64(files[`d2/${file}`]))] as const));
}

/**
 * Whether a pack's files are a D2R extraction that has the Warlock (HOR-4429): its warlock.json installs him. A run on
 * such data plays on the server's D2R rules (online/src/account.ts runStart, `sim/<data>.d2r`).
 */
export function packHasWarlock(files: Record<string, string>): boolean {
  const file = files['d2/warlock.json'];
  if (file === undefined) return false;
  try {
    return (JSON.parse(new TextDecoder().decode(bytesOfBase64(file))) as { installed?: unknown } | null)?.installed === true;
  } catch {
    return false;
  }
}

/** The pack of the same extraction without his part (HOR-4429): a classic extraction's files, under the classic hash. */
export function withoutWarlock<P extends { id: string; files: Record<string, string>; sizes?: Record<string, [number, number]> }>(pack: P): P {
  const his = (path: string) => path === 'd2/warlock.json' || path.startsWith('d2/warlock/');
  const files = Object.fromEntries(Object.entries(pack.files).filter(([path]) => !his(path)));
  const sizes = pack.sizes && Object.fromEntries(Object.entries(pack.sizes).filter(([path]) => !his(path)));
  return { ...pack, id: packHash(files), files, ...(sizes && { sizes }) };
}

/**
 * The sim pack of an extraction's files (makePack's: every `.json` whole, every `.png`'s size; nothing else), named by
 * their game data hash.
 */
export async function packOf(list: Iterable<PackFile> | AsyncIterable<PackFile>): Promise<SimPack> {
  const files: Record<string, string> = {};
  const sizes: Record<string, [number, number]> = {};
  for await (const file of list) {
    if (file.path.endsWith('.json')) files[`d2/${file.path}`] = base64Of(await file.bytes());
    else if (file.path.endsWith('.png')) sizes[`d2/${file.path}`] = pngSize(await file.bytes());
  }
  return { format: PACK_FORMAT, kind: 'pack', id: packHash(files), files, sizes };
}

/** A path a pack may hold: under d2/, never leaving it, of the kind its part says. */
const PACK_PATH = /^d2\/(?:[A-Za-z0-9 _.()+-]+\/)*[A-Za-z0-9 _.()+-]+$/;
const pathOk = (path: string, ending: string) => PACK_PATH.test(path) && path.endsWith(ending) && !path.split('/').some((part) => part === '.' || part === '..');
/** The most a pack's files and pictures may be (a real one: 390 and 4,119, 27 November). */
export const PACK_FILES_MOST = 4_000;
export const PACK_SIZES_MOST = 40_000;

/** Why `bundle` isn't a sim pack the replay box can take (tools/replay/format.ts decodeBundle, unpack), or null. */
export function packProblem(bundle: unknown): string | null {
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) return 'not a bundle';
  const { format, kind, id, files, sizes } = bundle as Partial<Record<keyof SimPack, unknown>>;
  if (format !== PACK_FORMAT || kind !== 'pack') return 'not a sim pack';
  if (typeof id !== 'string' || !/^[0-9a-f]{16}$/.test(id)) return 'its id is no game data hash';
  if (!files || typeof files !== 'object' || Array.isArray(files)) return 'no files';
  const named = Object.entries(files as Record<string, unknown>);
  if (named.length > PACK_FILES_MOST) return 'too many files';
  for (const [path, b64] of named) {
    if (!pathOk(path, '.json')) return `a file it can't hold: ${path.slice(0, 80)}`;
    if (typeof b64 !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) return `a file that isn't base64: ${path.slice(0, 80)}`;
  }
  if (sizes !== undefined) {
    if (!sizes || typeof sizes !== 'object' || Array.isArray(sizes)) return 'its sizes are no list';
    const pictures = Object.entries(sizes as Record<string, unknown>);
    if (pictures.length > PACK_SIZES_MOST) return 'too many pictures';
    for (const [path, size] of pictures) {
      if (!pathOk(path, '.png')) return `a picture it can't hold: ${path.slice(0, 80)}`;
      if (!Array.isArray(size) || size.length !== 2 || !size.every((n) => Number.isInteger(n) && n >= 0 && n <= 65_535)) return `a picture's size that isn't one: ${path.slice(0, 80)}`;
    }
  }
  return null;
}
