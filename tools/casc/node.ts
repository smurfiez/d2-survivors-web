// The CASC reader over Node's fs (HOR-492): the install folder read with fs.readSync, read-only, and node:zlib's
// inflate. The browser has tools/casc/source.ts's sources instead.
import { INSTALL_SEARCH_DEPTH, LOOK_INTO } from './locate.ts';
import { createHash } from 'node:crypto';
import { closeSync, fstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import type { Archives } from '../archives.ts';
import { retryingSource, retrySync, type RetryOptions } from '../read-retry.ts';
import { cascArchives, isD2RFolder, openD2RCasc } from './archives.ts';
import type { FileSource } from './source.ts';
import type { Casc, Inflate, Md5 } from './storage.ts';

/** node:zlib's inflate, for `openCasc`'s `inflate` option. */
export const nodeInflate: Inflate = (data) => {
  const out = inflateSync(data);
  return new Uint8Array(out.buffer, out.byteOffset, out.length);
};

/** node:crypto's MD5, for `openCasc`'s `md5` option. */
export const nodeMd5: Md5 = (data) => Uint8Array.from(Buffer.from(createHash('md5').update(data).digest('hex'), 'hex'));

/**
 * An install folder on disk. Opened read-only ('r'); the folder is never written. Names are matched without regard
 * to case, as on the Windows disks D2R lives on. A read the disk fails for a moment is tried again, and one that keeps
 * failing is a ReadError naming the file (tools/read-retry.ts, HOR-820).
 */
export function nodeFileSource(root: string, retry?: RetryOptions): FileSource {
  return retryingSource(diskSource(root, retry), retry);
}

/** Codes that mean the file isn't there, which `open` answers with null. */
const ABSENT = new Set(['ENOENT', 'ENOTDIR']);

/** The folder as it is, every failure thrown as the system gives it (but a missing file's null). */
function diskSource(root: string, retry?: RetryOptions): FileSource {
  const fds: number[] = [];
  /** The real name of each lowercased path segment, by folder. */
  const listing = new Map<string, Map<string, string>>();
  const entries = (dir: string) => {
    let names = listing.get(dir);
    if (!names) {
      names = new Map();
      try {
        for (const entry of retrySync(() => readdirSync(join(root, dir), { withFileTypes: true }), dir || '.', retry)) names.set(entry.name.toLowerCase(), entry.name);
      } catch {
        // A missing folder lists nothing, as does one that can't be read: its files are then missing.
      }
      listing.set(dir, names);
    }
    return names;
  };
  const resolve = (path: string): string | null => {
    let real = '';
    for (const part of path.replace(/\\/g, '/').split('/').filter(Boolean)) {
      const name = entries(real).get(part.toLowerCase());
      if (!name) return null;
      real = real ? `${real}/${name}` : name;
    }
    return real;
  };
  return {
    open(path) {
      const real = resolve(path);
      if (real === null) return null;
      let fd: number;
      try {
        fd = openSync(join(root, real), 'r');
      } catch (error) {
        if (ABSENT.has((error as { code?: string }).code ?? '')) return null;
        throw error;
      }
      let size: number;
      try {
        size = fstatSync(fd).size;
      } catch (error) {
        closeSync(fd);
        throw error;
      }
      fds.push(fd);
      return {
        size,
        read(offset, length) {
          const n = Math.max(0, Math.min(length, size - offset));
          const buffer = new Uint8Array(n);
          let got = 0;
          while (got < n) {
            const step = readSync(fd, buffer, got, n - got, offset + got);
            if (step <= 0) break;
            got += step;
          }
          return got === n ? buffer : buffer.subarray(0, got);
        },
      };
    },
    list(dir) {
      const real = resolve(dir);
      return real === null ? [] : [...entries(real).values()];
    },
    close() {
      for (const fd of fds.splice(0)) closeSync(fd);
    },
  };
}

/** Opens a D2R install folder's CASC storage in Node: Battle.net's, or Steam's static storage (HOR-916). */
export function openCascFolder(installDir: string): Casc {
  return openD2RCasc(nodeFileSource(installDir), { inflate: nodeInflate, md5: nodeMd5 });
}

/** A D2R install folder as the extractors' `Archives`, serving 1.14's paths and formats (tools/casc/archives.ts). */
export function openD2RFolder(installDir: string): Archives {
  const casc = openCascFolder(installDir);
  // And its files as they are, by storage name: the Warlock's HD art and D2R's full tables (HOR-4429, Archives.raw).
  return { ...cascArchives(casc), raw: (name) => (casc.has(name) ? casc.read(name) : null) };
}

/** Whether `dir` holds an install at its top: the classic MPQs (d2data.mpq), or D2R's storage, Battle.net's or Steam's. */
function holdsInstall(dir: string) {
  try {
    if (readdirSync(dir).some((name) => name.toLowerCase() === 'd2data.mpq')) return true;
  } catch {
    return false;
  }
  const source = nodeFileSource(dir);
  try {
    return isD2RFolder(source);
  } finally {
    source.close();
  }
}

/**
 * The install in `dir` or below it (HOR-865): `dir` itself when it holds one, else the first found down Steam's and
 * Blizzard's folders (locate.ts LOOK_INTO), at most INSTALL_SEARCH_DEPTH down; null for none. A player picks the Steam
 * library, or steamapps/common, as often as the game's own folder.
 */
export function findInstallDir(dir: string, depth = INSTALL_SEARCH_DEPTH): string | null {
  if (holdsInstall(dir)) return dir;
  if (depth <= 0) return null;
  let folders: string[] = [];
  try {
    folders = readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && LOOK_INTO.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch {
    return null;
  }
  for (const name of folders) {
    const found = findInstallDir(join(dir, name), depth - 1);
    if (found) return found;
  }
  return null;
}
