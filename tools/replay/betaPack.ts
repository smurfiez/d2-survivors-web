// The sim pack of an extraction on disk (HOR-8709; the game's side: src/game/online/betaPack.ts, the server's:
// online/src/beta.ts). `packAt` builds the sim pack as tools/replay/bundle.ts makePack builds one from public/d2
// (src/game/simPack.ts packOf: every JSON whole, each PNG's width and height from its header, nothing else), and
// `packBytes` gzips it as format.ts encodeBundle does. The files are read here, off the page, in Node: about 20 MB
// read and 2.5 MB written, in a second or two. Used by tools/replay/check.ts and the tests.
import { open, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { packOf, type PackFile, type SimPack } from '../../src/game/simPack.ts';

/** Every file under `dir` (files alone, as makePack's walk takes them), each by its path under the first `dir`, '/' between folders. */
async function* filesUnder(dir: string, at = ''): AsyncGenerator<PackFile> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const full = join(dir, entry.name);
    const path = at ? `${at}/${entry.name}` : entry.name;
    if (entry.isDirectory()) yield* filesUnder(full, path);
    else if (!entry.isFile()) continue;
    else if (path.endsWith('.json')) yield { path, bytes: () => readFile(full) };
    else if (path.endsWith('.png')) yield { path, bytes: () => head(full) };
  }
}

/** A file's first 24 bytes: a PNG's header up to its height. */
async function head(file: string): Promise<Uint8Array> {
  const handle = await open(file, 'r');
  try {
    const bytes = Buffer.alloc(24);
    await handle.read(bytes, 0, 24, 0);
    return bytes;
  } finally {
    await handle.close();
  }
}

/** The sim pack of the extraction at `d2` (the module's header). */
export function packAt(d2: string): Promise<SimPack> {
  return packOf(filesUnder(d2));
}

/** A pack's bytes, gzipped as format.ts encodeBundle gzips a bundle (level 9), off the main thread. */
export function packBytes(pack: SimPack): Promise<Buffer> {
  return promisify(gzip)(JSON.stringify(pack), { level: 9 });
}
