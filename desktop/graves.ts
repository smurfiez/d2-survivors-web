// Hardcore's graves outside Chromium (HOR-3539, src/game/graves.ts): the third store beside the Hardcore save, after
// localStorage's own key and IndexedDB, where a player copying back Chromium's storage (its localStorage and IndexedDB
// together) leaves it as it was. The page reads it as its save loads and writes it at a death, before the save, and as
// a generation settles: both synchronous (preload.ts's sendSync), so a death's grave is on disk before the page goes on.
// One file, `graves.json`, written whole: a new file renamed over the old, so a crash leaves one or the other. The page
// owns what's in it (it reads it first and never writes it lower); this only keeps what reads as a record.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CopyDisk } from './saveCopy.ts';

const realDisk: CopyDisk = {
  exists: existsSync,
  read: (path) => readFileSync(path, 'utf8'),
  write: (path, text) => writeFileSync(path, text),
  rename: renameSync,
  mkdir: (path) => mkdirSync(path, { recursive: true }),
};

/** The most a record may weigh: graves.ts keeps at most a thousand graves, a few hundred bytes each. */
const MAX_BYTES = 2_000_000;

/** A record's text as graves.ts writes one: JSON of an object with `v` 1, a generation and a list of graves. */
function readable(text: string) {
  if (text.length > MAX_BYTES) return false;
  try {
    const raw: unknown = JSON.parse(text);
    if (typeof raw !== 'object' || raw === null) return false;
    const { v, gen, graves } = raw as { v?: unknown; gen?: unknown; graves?: unknown };
    return v === 1 && typeof gen === 'number' && Array.isArray(graves);
  } catch {
    return false;
  }
}

export class GraveFile {
  private readonly dir: string;
  private readonly path: string;
  private readonly disk: CopyDisk;

  constructor(dir: string, disk: CopyDisk = realDisk) {
    this.dir = dir;
    this.path = join(dir, 'graves.json');
    this.disk = disk;
  }

  /** The record, or null: none yet, or one that doesn't read. */
  read(): string | null {
    try {
      if (!this.disk.exists(this.path)) return null;
      const text = this.disk.read(this.path);
      return readable(text) ? text : null;
    } catch {
      return null;
    }
  }

  /** `text` as the record, whole, at once. Whether it's on disk: a full or locked disk keeps the one before. */
  write(text: string): boolean {
    if (!readable(text)) return false;
    try {
      this.disk.mkdir(this.dir);
      const fresh = `${this.path}.new`;
      this.disk.write(fresh, text);
      this.disk.rename(fresh, this.path);
      return true;
    } catch {
      return false;
    }
  }
}
