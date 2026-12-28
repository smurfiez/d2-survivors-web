// HOR-8526: on 20261122.1 a player's extraction finished 15 of 15 on Windows, then its swap-in stopped on "ENOENT: no
// such file or directory, rename 'd2-extracting' -> 'd2'", thrown from renameRetrying in swapIn. Nothing in the app
// removes d2-extracting between writing its stamp and renaming it, and every lock tried on the owner's PC (a file held,
// the folder a process's working folder, a handle on it, a d2 or d2-old removed while held, a d2 that's a broken
// junction) gives EPERM, which the swap tries again. ENOENT on the source means the folder had already gone: a rename
// Windows (or a filter driver, an antivirus) said no to went through, so the retry found nothing to move. And a swap
// whose put-back also failed (reproduced on the PC: d2-extracting held past the retries, then the old d2 held once
// renamed aside) left no d2 at all, only d2-old and d2-extracting: finish removed the new one, the next launch the old,
// and the player had no game files.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { recoverData, swapIn, type RecoverIo, type SwapIo } from '../desktop/swap.ts';

/**
 * A disk of folder names as Windows renames them: onto a folder that's there is EPERM, from one that isn't is ENOENT.
 * `refuse(from, to, n)` says how the n-th rename from `from` goes: 'ok', a code thrown, or 'moved-but' + a code (the
 * rename happens and the call still fails).
 */
function disk(names: string[], refuse: (from: string, to: string, n: number) => string = () => 'ok') {
  const there = new Set(names);
  const renames: string[] = [];
  const tries = new Map<string, number>();
  const fail = (code: string, from: string, to: string) =>
    Object.assign(new Error(`${code}: rename '${from}' -> '${to}'`), { code, syscall: 'rename', path: from });
  const io: SwapIo = {
    rename: async (from, to) => {
      renames.push(`${from}>${to}`);
      const n = (tries.get(from) ?? 0) + 1;
      tries.set(from, n);
      if (!there.has(from)) throw fail('ENOENT', from, to);
      if (there.has(to)) throw fail('EPERM', from, to);
      const how = refuse(from, to, n);
      if (how === 'ok' || how.startsWith('moved-but')) {
        there.delete(from);
        there.add(to);
      }
      if (how !== 'ok') throw fail(how.replace('moved-but ', ''), from, to);
    },
    exists: (path) => there.has(path),
    remove: (path) => void there.delete(path),
    wait: async () => undefined,
  };
  return { io, there, renames };
}

describe("a rename Windows refused that went through anyway (HOR-8526's ENOENT)", () => {
  test('the new folder is in place: the swap is done, not an error', async () => {
    const d = disk(['staging', 'data'], (from, _to, n) => (from === 'staging' && n === 1 ? 'moved-but EPERM' : 'ok'));
    await swapIn('staging', 'data', 'retired', d.io, 1000);
    expect([...d.there]).toEqual(['data']);
    expect(d.renames).toEqual(['data>retired', 'staging>data', 'staging>data']);
  });

  test('a first install alike', async () => {
    const d = disk(['staging'], (_from, _to, n) => (n === 1 ? 'moved-but EBUSY' : 'ok'));
    await swapIn('staging', 'data', 'retired', d.io, 1000);
    expect([...d.there]).toEqual(['data']);
  });

  test('a new folder gone with nothing in its place: the old one comes back, and the error is said', async () => {
    const d = disk(['data']);
    await expect(swapIn('staging', 'data', 'retired', d.io, 1000)).rejects.toMatchObject({ code: 'ENOENT', path: 'staging' });
    expect([...d.there]).toEqual(['data']);
  });
});

/** The launch's view of the app's folder: names, which hold a finished extraction (a stamp), how new each is. */
function folder(entries: Record<string, { finished: boolean; at: number }>, held: string[] = []) {
  const there = new Map(Object.entries(entries));
  const io: RecoverIo = {
    exists: (path) => there.has(path),
    list: () => [...there.keys()],
    renameSync: (from, to) => {
      if (held.includes(from) || there.has(to)) throw Object.assign(new Error('EPERM'), { code: 'EPERM' });
      there.set(to, there.get(from)!);
      there.delete(from);
    },
    finished: (path) => there.get(path)?.finished ?? false,
    at: (path) => there.get(path)?.at ?? 0,
  };
  return { io, there };
}

describe('a swap that stopped half way is finished at the next launch, never thrown away (HOR-8526)', () => {
  const names = { staging: 'staging', data: 'data', retired: 'retired' };

  test("with no data folder, a finished extraction goes in, before the leftovers' removal", () => {
    const f = folder({ staging: { finished: true, at: 2 }, retired: { finished: true, at: 1 } });
    expect(recoverData(names, f.io)).toEqual({ restored: 'staging', clean: true });
    expect([...f.there.keys()].sort()).toEqual(['data', 'retired']);
  });

  test('else the newest old data folder comes back', () => {
    const f = folder({ staging: { finished: false, at: 3 }, retired: { finished: true, at: 1 }, 'retired-2': { finished: true, at: 2 } });
    expect(recoverData(names, f.io)).toEqual({ restored: 'retired-2', clean: true });
    expect(f.there.get('data')).toEqual({ finished: true, at: 2 });
  });

  test("one still held is kept for the next launch, and nothing is removed meanwhile", () => {
    const f = folder({ staging: { finished: true, at: 2 }, retired: { finished: true, at: 1 } }, ['staging', 'retired']);
    expect(recoverData(names, f.io)).toEqual({ restored: null, clean: false });
    expect([...f.there.keys()].sort()).toEqual(['retired', 'staging']);
  });

  test('a data folder there, or nothing to bring back: nothing moves, the leftovers may go', () => {
    expect(recoverData(names, folder({ data: { finished: true, at: 1 }, staging: { finished: true, at: 2 } }).io)).toEqual({ restored: null, clean: true });
    expect(recoverData(names, folder({ staging: { finished: false, at: 2 } }).io)).toEqual({ restored: null, clean: true });
  });

  test('the main process recovers before it removes leftovers, and keeps a finished extraction a failed swap left with no data folder', () => {
    const main = readFileSync('desktop/main.ts', 'utf8');
    const ready = main.slice(main.indexOf('app.whenReady().then('));
    expect(ready.indexOf('recoverData(')).toBeGreaterThan(-1);
    expect(ready.indexOf('recoverData(')).toBeLessThan(ready.indexOf('removeQuietly(STAGING)'));
    const finish = main.slice(main.indexOf('async function finish('), main.indexOf('function removeQuietly('));
    const failed = finish.slice(finish.indexOf('} catch (error) {'));
    expect(failed).toMatch(/if \(existsSync\(DATA\)\) removeQuietly\(STAGING\)/);
  });
});
