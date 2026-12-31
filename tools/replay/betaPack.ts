// The beta app's own sim pack (HOR-8709; the game's side: src/game/online/betaPack.ts, the server's: online/src/beta.ts).
// A run start the beta server refuses for want of a simulation for the app's game data has the page ask the main process
// (preload.ts d2app.betaPack, the beta app's alone), which builds the sim pack of the app's own extraction (userData/d2)
// as tools/replay/bundle.ts makePack builds one from public/d2 (src/game/simPack.ts packOf: every JSON whole, each PNG's
// width and height from its header, nothing else), gzips it as format.ts encodeBundle does, and posts it to the beta's
// /v1/beta/pack with the app's token (online.ts). The files are read here, off the page, and without blocking the main
// process: about 20 MB read and 2.5 MB written, in a second or two.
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
