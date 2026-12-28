// Reads files out of a Diablo II install's MPQ archives, through StormLib's WASM: a FileSource (tools/casc/source.ts)
// over sourcefs.ts, the install on disk (tools/install.ts, tools/casc/node.ts) or the files a browser's player picked;
// or a folder on disk by its path, through Emscripten's NODEFS (tools/casc-check.ts). A read the source fails is
// thrown as the source threw it, its code and file with it (HOR-820), not as StormLib's error number.
//
// The tables must be 1.14's, from patch_d2.mpq (HOR-845, game-tables.ts): without them the extractors would read LoD's
// own, from d2exp.mpq, and write their parts empty.
import { FS, MPQ } from '@wowserhq/stormjs';
import { DamagedFileError, type Archives } from './archives.ts';
import type { FileSource } from './casc/source.ts';
import { GameDataError, withTables } from './game-tables.ts';
import { CLASSIC_MPQS, MPQ_ORDER } from './install-check.ts';
import { sourceFs } from './sourcefs.ts';

export type { Archives };

let mounts = 0;

/** The MPQs the game can't do without: an install's that's there but won't open stops the extraction. */
const REQUIRED: readonly string[] = [...CLASSIC_MPQS.base, ...CLASSIC_MPQS.expansion, ...CLASSIC_MPQS.patch];

/**
 * The install's MPQs, the later ones in MPQ_ORDER winning, as the game layers its patch over the expansion and base.
 * `name` is how a GameDataError names the install: its folder, or what the browser's player picked.
 */
export async function openArchives(install: string | FileSource, name = typeof install === 'string' ? install : 'the folder picked'): Promise<Archives> {
  const mount = mounts++ ? `/d2-${mounts}` : '/d2';
  FS.mkdir(mount);
  /** What the source last threw, which StormLib only saw as EIO. */
  let failure: { error: unknown } | null = null;
  const rethrow = () => {
    if (!failure) return;
    const { error } = failure;
    failure = null;
    throw error;
  };
  let present: Set<string>;
  if (typeof install === 'string') {
    FS.mount(FS.filesystems.NODEFS, { root: install }, mount);
    present = new Set((FS.readdir(mount) as string[]).filter((file) => MPQ_ORDER.includes(file)));
  } else {
    // The top level's .mpq files, under the names StormLib is asked for (any case on the player's disk).
    const files = install
      .list('')
      .filter((file) => /\.mpq$/i.test(file))
      .map((file) => ({ path: file, name: file.toLowerCase() }));
    FS.mount(sourceFs(FS), { source: install, files, onError: (error: unknown) => (failure = { error }) }, mount);
    present = new Set(files.map((file) => file.name));
  }
  const opened: Awaited<ReturnType<typeof MPQ.open>>[] = [];
  /** Each opened MPQ's file name, in `opened`'s order. */
  const names: string[] = [];
  const close = () => {
    for (const mpq of opened) mpq.close();
  };
  for (const file of MPQ_ORDER) {
    // Not every install has every archive (speech, for one): what isn't there isn't asked for. StormJS can't be:
    // asking for a missing archive after another missing one closes the archive opened in between, whose reads then
    // fail, or read the next archive opened (HOR-845).
    if (!present.has(file)) continue;
    failure = null;
    try {
      opened.unshift(await MPQ.open(`${mount}/${file}`, 'r'));
      names.unshift(file);
    } catch (error) {
      // One that's there but can't be read stops here, rather than coming up missing later, as does a base one that
      // isn't an MPQ StormLib reads; an optional one of those is left out, its music or speech with it.
      const required = REQUIRED.includes(file);
      if (failure || required) close();
      rethrow();
      if (required) throw new GameDataError(`${name}'s ${file} won't open as an MPQ (${error instanceof Error ? error.message : String(error)}): it may be damaged. Repair or reinstall Diablo II.`, file, name);
    }
  }
  const archives: Archives = {
    read(path) {
      for (const [i, mpq] of opened.entries()) {
        if (!mpq.hasFile(path)) continue;
        failure = null;
        try {
          const file = mpq.openFile(path);
          try {
            // read() is a view into WASM memory that close() frees, so copy it out first.
            return file.read().slice();
          } finally {
            file.close();
          }
        } catch (error) {
          rethrow();
          // A sector that won't decompress or whose checksum fails: that file is damaged, not the install unreadable.
          const message = error instanceof Error ? error.message : String(error);
          if (/\(error 100[45]\)/.test(message)) throw new DamagedFileError(path, names[i], message);
          throw error;
        }
      }
      return null;
    },
    has(path) {
      return opened.some((mpq) => mpq.hasFile(path));
    },
    close,
  };
  return withTables(archives, name);
}
