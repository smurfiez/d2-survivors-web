// The save's copy outside Chromium (HOR-2418). The game keeps its save in localStorage, a LevelDB Chromium holds in
// userData, and when Chromium finds that database damaged as it opens it, it deletes it and starts an empty one: a
// Windows player updated and came back to no save at all, every hero and Charsi's ranks gone, with no error to say why.
// So the main process keeps the save in a file of its own beside it, written as the save goes to disk (persist.ts), and
// the game reads it back when localStorage comes up with no save (meta.ts loadSave).
//
// Two files: `save.json`, the last save written, and `previous.json`, the one the app last ran with, kept as the app's
// first write of a launch replaces it. A launch that starts with nothing (storage gone and the copy unread, a START OVER)
// writes over the copy, never over the launch before; and the launch after it keeps the launch before too (HOR-6705):
// a last copy that holds nothing, or can't be read, never takes the place of a previous.json with progress.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** What the copy needs of the disk: node:fs's, or a test's. */
export interface CopyDisk {
  exists(path: string): boolean;
  read(path: string): string;
  write(path: string, text: string): void;
  rename(from: string, to: string): void;
  mkdir(path: string): void;
}

const realDisk: CopyDisk = {
  exists: existsSync,
  read: (path) => readFileSync(path, 'utf8'),
  write: (path, text) => writeFileSync(path, text),
  rename: renameSync,
  mkdir: (path) => mkdirSync(path, { recursive: true }),
};

/** A save's text that reads as one: JSON of an object with a version. */
function readable(text: string) {
  try {
    const raw: unknown = JSON.parse(text);
    return typeof raw === 'object' && raw !== null && typeof (raw as { version?: unknown }).version === 'number';
  } catch {
    return false;
  }
}

/** The fields a save's progress lives in, as the game's own hasProgress reads them (src/game/meta.ts). */
const PROGRESS = [
  'gold', 'ranks', 'extraRanks', 'imbues', 'bestTimes', 'unlocked', 'baalSlain', 'heroes', 'retired', 'terror', 'cain', 'light',
  'underway', 'cursor', 'stashTabs', 'uniques', 'inventoryByClass', 'charmsByClass', 'equippedByClass', 'weaponSets',
];

/** Nothing at all: no value, 0, false, '' or an empty list. */
const none = (value: unknown) => value === undefined || value === null || value === false || value === 0 || value === '' || (Array.isArray(value) && value.length === 0);

/** Nothing in it: nothing at all, or a record of nothing (best times at 0, tabs with no items). A record in it is something. */
const empty = (value: unknown) => none(value) || (typeof value === 'object' && !Array.isArray(value) && Object.values(value as object).every(none));

/**
 * Whether a save's text is a save holding nothing (HOR-6705): every field progress lives in empty, as a fresh save's
 * are. Text that isn't a save holds something, for all this can tell. Judged loosely and on the safe side: what it
 * can't place counts as progress.
 */
export function holdsNothing(text: string): boolean {
  if (!readable(text)) return false;
  const raw = JSON.parse(text) as Record<string, unknown>;
  return PROGRESS.every((field) => empty(raw[field]));
}

export class SaveCopy {
  private readonly dir: string;
  private readonly disk: CopyDisk;
  private readonly last: string;
  private readonly previous: string;
  private pending: string | null = null;
  private written: string | null = null;
  private launched = false;

  constructor(dir: string, disk: CopyDisk = realDisk) {
    this.dir = dir;
    this.disk = disk;
    this.last = join(dir, 'save.json');
    this.previous = join(dir, 'previous.json');
  }

  /** The save the page just wrote, to go to the file at the next write(): read only then, at most every few seconds. */
  hold(text: string) {
    this.pending = text;
  }

  /** The held save into the file, whole: a new file renamed over the old, so a crash leaves one or the other. */
  write() {
    const text = this.pending;
    this.pending = null;
    if (text === null || text === this.written || !readable(text)) return;
    try {
      this.disk.mkdir(this.dir);
      if (!this.launched && this.disk.exists(this.last) && !this.keepsBefore()) this.disk.rename(this.last, this.previous);
      this.launched = true;
      const fresh = `${this.last}.new`;
      this.disk.write(fresh, text);
      this.disk.rename(fresh, this.last);
      this.written = text;
    } catch {
      // A full or locked disk keeps the last copy it has; localStorage still has the save.
    }
  }

  /**
   * Whether the launch before's copy stays as a launch's first write goes (HOR-6705): it holds progress and the last copy
   * doesn't (a fresh start's, or damaged). Else the last copy becomes the launch before, as ever.
   */
  private keepsBefore(): boolean {
    const text = (path: string) => {
      try {
        return this.disk.exists(path) ? this.disk.read(path) : null;
      } catch {
        return null;
      }
    };
    const before = text(this.previous);
    if (before === null || !readable(before) || holdsNothing(before)) return false;
    const last = text(this.last);
    return last === null || !readable(last) || holdsNothing(last);
  }

  /** The copy to play from when localStorage has no save: the last one, or the launch before's; null with neither. */
  read(): string | null {
    return this.copies()[0] ?? null;
  }

  /** Every copy that reads as a save, the last first, then the launch before's (HOR-7269: the game picks one with progress). */
  copies(): string[] {
    const found: string[] = [];
    for (const path of [this.last, this.previous]) {
      try {
        if (!this.disk.exists(path)) continue;
        const text = this.disk.read(path);
        if (readable(text)) found.push(text);
      } catch {
        // Unreadable: the next one.
      }
    }
    return found;
  }
}
