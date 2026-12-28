// HOR-2418: a Windows player updated the desktop app and came back to no save at all, every hero and Charsi's ranks
// gone, with no error: the app's localStorage itself came up empty (a damaged LevelDB Chromium deletes, or another
// account's). The main process now keeps a copy of the save outside Chromium (desktop/saveCopy.ts), and the game plays
// it back when localStorage has none (meta.ts loadSave).
import { describe, expect, test, vi } from 'vitest';
import '../src/game/skills.ts';
import { holdsNothing, SaveCopy, type CopyDisk } from '../desktop/saveCopy.ts';
import { heroOf, loadSave, startOver, writeSave } from '../src/game/meta.ts';
import { resetModeSwitch, settleMode } from '../src/game/modeSwitch.ts';
import { resetSaveMode } from '../src/game/saveMode.ts';
import { resetSaveTrouble, takeSaveNote } from '../src/game/saveTrouble.ts';
import { freshTierHero } from '../src/game/terror.ts';

const KEY = 'd2-survivors/save/v1';

/** A disk in memory, with what's on it. */
function memoryDisk() {
  const files = new Map<string, string>();
  const disk: CopyDisk = {
    exists: (path) => files.has(path),
    read: (path) => {
      const text = files.get(path);
      if (text === undefined) throw new Error('ENOENT');
      return text;
    },
    write: (path, text) => void files.set(path, text),
    rename: (from, to) => {
      files.set(to, files.get(from)!);
      files.delete(from);
    },
    mkdir: () => {},
  };
  return { disk, files };
}

const saveText = (gold: number) => JSON.stringify({ version: 10, gold });

describe('SaveCopy (desktop/saveCopy.ts)', () => {
  test('writes the held save whole, and only when it changed', () => {
    const { disk, files } = memoryDisk();
    const write = vi.spyOn(disk, 'write');
    const copy = new SaveCopy('/u/save', disk);
    copy.write();
    expect(files.size).toBe(0);
    copy.hold(saveText(1));
    copy.write();
    copy.write();
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0][0]).toBe('/u/save/save.json.new');
    expect([...files.keys()]).toEqual(['/u/save/save.json']);
    expect(copy.read()).toBe(saveText(1));
  });

  test("a launch's first write keeps the launch before's copy, and a later one doesn't touch it", () => {
    const { disk, files } = memoryDisk();
    files.set('/u/save/save.json', saveText(500));
    const copy = new SaveCopy('/u/save', disk);
    copy.hold(saveText(0));
    copy.write();
    copy.hold(saveText(1));
    copy.write();
    expect(files.get('/u/save/previous.json')).toBe(saveText(500));
    expect(files.get('/u/save/save.json')).toBe(saveText(1));
  });

  test("reads the launch before's copy when the last is damaged, and nothing that isn't a save", () => {
    const { disk, files } = memoryDisk();
    const copy = new SaveCopy('/u/save', disk);
    expect(copy.read()).toBeNull();
    files.set('/u/save/save.json', '{"version": 10, "go');
    files.set('/u/save/previous.json', saveText(7));
    expect(copy.read()).toBe(saveText(7));
    copy.hold('not a save');
    copy.hold('{"gold": 3}');
    copy.write();
    expect(files.get('/u/save/save.json')).toBe('{"version": 10, "go');
  });

  test('a disk that refuses keeps the copy it had', () => {
    const { disk, files } = memoryDisk();
    const copy = new SaveCopy('/u/save', disk);
    copy.hold(saveText(1));
    copy.write();
    disk.write = () => {
      throw new Error('ENOSPC');
    };
    copy.hold(saveText(2));
    expect(() => copy.write()).not.toThrow();
    expect(files.get('/u/save/save.json')).toBe(saveText(1));
  });
});

describe('the game plays the copy back (meta.ts loadSave)', () => {
  /** A save with Charsi's ranks and a level 80 Barbarian, as the game writes it, and its text. */
  function progress() {
    const save = loadSave('barbarian');
    save.gold = 12345;
    save.ranks = { strength: 10, vitality: 10 };
    const h = freshTierHero('barbarian');
    save.heroes = { barbarian: { kept: { ...h, difficulty: 'hell', act: 5, run: { ...h.run, level: 80 }, build: { ...h.build, level: 80, history: Array(79).fill('level') } } } };
    writeSave(save);
    const text = localStorage.getItem(KEY)!;
    localStorage.clear();
    resetSaveTrouble();
    return text;
  }

  test('storage with no save: the copy comes back whole, is written to storage, and the main menu says so', () => {
    const text = progress();
    vi.stubGlobal('d2app', { saveCopy: () => text, persist: () => {} });
    const save = loadSave('barbarian');
    expect(save.gold).toBe(12345);
    expect(save.ranks).toEqual({ strength: 10, vitality: 10 });
    expect(heroOf(save, 'barbarian')?.kept?.run.level).toBe(80);
    expect(JSON.parse(localStorage.getItem(KEY)!).gold).toBe(12345);
    expect(takeSaveNote()?.title).toBe('Your save is back');
  });

  test("Hardcore never plays the copy back: a hero buried there can't come back from it (HOR-3532, HOR-7924)", () => {
    // The app's copy is Softcore's save alone (meta.ts loadSave, `!hardcore()`): played back into Hardcore's empty
    // storage, a copy holding a living hero would raise one the graves never saw, or one they did.
    const text = progress();
    const saveCopy = vi.fn(() => text);
    vi.stubGlobal('d2app', { saveCopy, persist: () => {} });
    resetSaveMode();
    resetModeSwitch();
    settleMode(true, '?mode=hardcore', true);
    try {
      const save = loadSave('barbarian');
      expect(saveCopy).not.toHaveBeenCalled();
      expect(heroOf(save, 'barbarian')).toBeNull();
      expect(save.gold).toBe(0);
      expect(takeSaveNote()).toBeNull();
    } finally {
      resetSaveMode();
      resetModeSwitch();
      settleMode(true, '', true);
    }
  });

  test('storage that has a save never reads the copy', () => {
    const text = progress();
    const saveCopy = vi.fn(() => JSON.stringify({ ...JSON.parse(text), gold: 999 }));
    vi.stubGlobal('d2app', { saveCopy, persist: () => {} });
    localStorage.setItem(KEY, text);
    expect(loadSave('barbarian').gold).toBe(12345);
    expect(saveCopy).not.toHaveBeenCalled();
    expect(takeSaveNote()).toBeNull();
  });

  test('each write hands the app the save it wrote, for its copy', () => {
    const persist = vi.fn();
    vi.stubGlobal('d2app', { persist, saveCopy: () => null });
    const save = loadSave('barbarian');
    save.gold = 42;
    writeSave(save, true);
    expect(persist).toHaveBeenLastCalledWith(true, localStorage.getItem(KEY));
  });

  test('the website, or an app without a copy, starts empty as before', () => {
    expect(loadSave('barbarian').gold).toBe(0);
    vi.stubGlobal('d2app', {
      saveCopy: () => {
        throw new Error('gone');
      },
    });
    expect(loadSave('barbarian').gold).toBe(0);
    expect(takeSaveNote()?.title).not.toBe('Your save is back');
  });
});

// HOR-6705, HOR-7269: desktop players came back to a fresh hero or no save. A launch that starts with nothing writes
// over save.json, and previous.json keeps the save the launch before ran with: but the launch after rotated that
// fresh save.json over previous.json, the one copy left of the real save, and a stored save that held nothing (or
// couldn't be read) never looked at the copy at all.
describe("the copy is never lost to a save that holds nothing (HOR-6705, HOR-7269)", () => {
  /** A save as this build writes one: `gold` banked, or nothing at all. */
  function gameText(gold: number) {
    const save = loadSave('sorceress');
    save.gold = gold;
    writeSave(save);
    const text = localStorage.getItem(KEY)!;
    localStorage.clear();
    resetSaveTrouble();
    return text;
  }

  test("a fresh launch's copy, the launch after, never takes the place of the real save in previous.json", () => {
    const { disk, files } = memoryDisk();
    const real = gameText(4321);
    const fresh = gameText(0);
    files.set('/u/save/save.json', real);
    // Launch 1 opened with nothing (its localStorage gone, the copy not played): its first write keeps the real one.
    const first = new SaveCopy('/u/save', disk);
    first.hold(fresh);
    first.write();
    expect(files.get('/u/save/previous.json')).toBe(real);
    // Launch 2 opens on that fresh save and writes it again: the real copy stays.
    const second = new SaveCopy('/u/save', disk);
    second.hold(gameText(0));
    second.write();
    expect(files.get('/u/save/previous.json')).toBe(real);
    expect(second.copies()).toEqual([files.get('/u/save/save.json'), real]);
  });

  test("a damaged last copy never takes the place of a good one before it", () => {
    const { disk, files } = memoryDisk();
    files.set('/u/save/save.json', '{"version": 18, "go');
    files.set('/u/save/previous.json', saveText(7));
    const copy = new SaveCopy('/u/save', disk);
    copy.hold(saveText(8));
    copy.write();
    expect(files.get('/u/save/previous.json')).toBe(saveText(7));
    expect(files.get('/u/save/save.json')).toBe(saveText(8));
  });

  test('a last copy with progress still becomes the launch before, as ever', () => {
    const { disk, files } = memoryDisk();
    files.set('/u/save/save.json', saveText(9));
    files.set('/u/save/previous.json', saveText(7));
    const copy = new SaveCopy('/u/save', disk);
    copy.hold(saveText(10));
    copy.write();
    expect(files.get('/u/save/previous.json')).toBe(saveText(9));
  });

  test('storage holding a fresh save no START OVER wrote: the copy with progress comes back, the last or the one before', () => {
    const real = gameText(4321);
    const fresh = gameText(0);
    vi.stubGlobal('d2app', { saveCopies: () => [fresh, real], saveCopy: () => fresh, persist: () => {} });
    localStorage.setItem(KEY, fresh);
    expect(loadSave('sorceress').gold).toBe(4321);
    expect(JSON.parse(localStorage.getItem(KEY)!).gold).toBe(4321);
    expect(takeSaveNote()?.title).toBe('Your save is back');
  });

  test('storage with no save: the copy with progress comes back over a fresh last copy', () => {
    const real = gameText(4321);
    const fresh = gameText(0);
    vi.stubGlobal('d2app', { saveCopies: () => [fresh, real], saveCopy: () => fresh, persist: () => {} });
    expect(loadSave('sorceress').gold).toBe(4321);
  });

  test('storage holding a save that cannot be read: kept aside, and the copy comes back', () => {
    const real = gameText(4321);
    vi.stubGlobal('d2app', { saveCopies: () => [real], saveCopy: () => real, persist: () => {} });
    localStorage.setItem(KEY, '{"version": 18, "gold": 99');
    expect(loadSave('sorceress').gold).toBe(4321);
    expect(localStorage.getItem('d2-survivors/save/v1/unreadable')).toBe('{"version": 18, "gold": 99');
  });

  test('a fresh save START OVER wrote stays: the copy is not played over it', () => {
    const real = gameText(4321);
    localStorage.setItem(KEY, real);
    vi.stubGlobal('d2app', { saveCopies: () => [real], saveCopy: () => real, persist: () => {} });
    expect(startOver()).toBe(true);
    expect(loadSave('sorceress').gold).toBe(0);
    expect(takeSaveNote()).toBeNull();
  });

  test('a save with progress, however little, is never replaced by the copy', () => {
    const real = gameText(4321);
    const little = gameText(1);
    const saveCopies = vi.fn(() => [real]);
    vi.stubGlobal('d2app', { saveCopies, saveCopy: () => real, persist: () => {} });
    localStorage.setItem(KEY, little);
    expect(loadSave('sorceress').gold).toBe(1);
    expect(saveCopies).not.toHaveBeenCalled();
  });

  test("the main process's check reads a save this build writes as the game's own hasProgress does", () => {
    expect(holdsNothing(gameText(0))).toBe(true);
    expect(holdsNothing(gameText(1))).toBe(false);
    expect(holdsNothing(saveText(0))).toBe(true);
    expect(holdsNothing(JSON.stringify({ version: 18, heroes: { sorceress: { kept: {} } } }))).toBe(false);
    expect(holdsNothing(JSON.stringify({ version: 18, stashTabs: { shared1: [{ base: 'ring' }] } }))).toBe(false);
    expect(holdsNothing(JSON.stringify({ version: 18, bestTimes: { normal: 0, nightmare: 0, hell: 0 }, ranks: {} }))).toBe(true);
    expect(holdsNothing('{"version": 18, "go')).toBe(false);
  });
});
