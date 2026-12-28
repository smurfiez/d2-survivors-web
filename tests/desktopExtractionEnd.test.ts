// HOR-3175: on Windows the desktop app closed with no word at the end of its first extraction. Main renamed the
// finished folder in place with renameSync in an event handler while the extractor still ran; a folder something holds
// a file in open (an antivirus scanning the fresh files) won't rename on Windows, the EPERM went uncaught, and
// StormLib's Emscripten handlers turned every uncaught error in main into an exit (code 7) with no box. Reproduced on
// the owner's PC with a file held open in d2-extracting. Also: PLAY after a D2R extraction did nothing, as removing the
// setup screen's art (still open in its page) threw ENOTEMPTY in the play handler.
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { errorSummary, takeOverErrors } from '../desktop/mainErrors.ts';
import { isRetired, OpenReads, RETRY_FOR_MS, renameRetrying, retireTo, swapIn, type SwapIo } from '../desktop/swap.ts';

/** A disk of folder names, whose renames fail with `code` while `held` says so. */
function disk(names: string[], held: (from: string) => string | null) {
  const there = new Set(names);
  const renames: string[] = [];
  let waited = 0;
  const io: SwapIo = {
    rename: async (from, to) => {
      renames.push(`${from}>${to}`);
      const code = held(from);
      if (code) throw Object.assign(new Error(`${code}: operation not permitted, rename '${from}' -> '${to}'`), { code, syscall: 'rename', path: from });
      there.delete(from);
      there.add(to);
    },
    exists: (path) => there.has(path),
    remove: (path) => void there.delete(path),
    wait: async (ms) => void (waited += ms),
  };
  return { io, there, renames, waited: () => waited };
}

describe('a finished extraction moved in place (HOR-3175)', () => {
  test('a rename refused for a moment (EPERM) is tried again, and goes through', async () => {
    let refusals = 3;
    const d = disk(['staging'], () => (refusals-- > 0 ? 'EPERM' : null));
    await renameRetrying('staging', 'data', d.io);
    expect([...d.there]).toEqual(['data']);
    expect(d.renames).toHaveLength(4);
  });

  test('a rename held past the retries throws its error, with its code and folder', async () => {
    const d = disk(['staging'], () => 'EPERM');
    await expect(renameRetrying('staging', 'data', d.io)).rejects.toMatchObject({ code: 'EPERM', path: 'staging' });
    expect(d.waited()).toBeGreaterThanOrEqual(RETRY_FOR_MS);
  });

  test('a failure that isn\'t a held file (ENOENT) is not tried again', async () => {
    const d = disk([], () => 'ENOENT');
    await expect(renameRetrying('staging', 'data', d.io)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(d.renames).toHaveLength(1);
  });

  test('the new folder replaces the old, which is removed', async () => {
    const d = disk(['staging', 'data'], () => null);
    await swapIn('staging', 'data', 'retired', d.io);
    expect([...d.there]).toEqual(['data']);
    expect(d.renames).toEqual(['data>retired', 'staging>data']);
  });

  test('when the new folder won\'t move, the old comes back as it was and the error is thrown', async () => {
    const d = disk(['staging', 'data'], (from) => (from === 'staging' ? 'EPERM' : null));
    await expect(swapIn('staging', 'data', 'retired', d.io, 1000)).rejects.toMatchObject({ code: 'EPERM' });
    expect([...d.there].sort()).toEqual(['data', 'staging']);
  });

  test('the main process waits for the extractor to go, then swaps without renameSync, and says a failure', () => {
    // Electron's main process can't run under Node: it's read as written.
    const main = readFileSync('desktop/main.ts', 'utf8');
    expect(main).not.toMatch(/renameSync\(/);
    const finish = main.slice(main.indexOf('async function finish('), main.indexOf('function removeQuietly('));
    expect(finish.indexOf('await stopped')).toBeGreaterThan(-1);
    expect(finish.indexOf('await stopped')).toBeLessThan(finish.indexOf('swapIn('));
    expect(finish).toContain("send({ type: 'error', ...detail })");
    // PLAY no longer throws when the setup page still holds its art.
    const play = main.slice(main.indexOf('function playGame()'), main.indexOf('function openSetup('));
    expect(play).toContain('removeQuietly(SETUP_ART)');
  });
});

describe('a swap after one that left its old folder behind (HOR-3580)', () => {
  /** A Windows disk: a folder won't rename onto one that's there, and `stuck` folders can't be removed. */
  function windows(names: string[], stuck: string[] = []) {
    const d = disk(names, () => null);
    const rename = d.io.rename;
    d.io.rename = async (from, to) => {
      if (d.there.has(to)) throw Object.assign(new Error(`EPERM: operation not permitted, rename '${from}' -> '${to}'`), { code: 'EPERM', syscall: 'rename', path: from });
      await rename(from, to);
    };
    d.io.remove = (path) => {
      if (stuck.includes(path)) throw Object.assign(new Error(`EBUSY: resource busy or locked, rmdir '${path}'`), { code: 'EBUSY' });
      d.there.delete(path);
    };
    return d;
  }

  test("a leftover d2-old is removed first, and the swap goes through", async () => {
    const d = windows(['staging', 'data', 'retired']);
    await swapIn('staging', 'data', 'retired', d.io, 1000);
    expect([...d.there]).toEqual(['data']);
  });

  test('one still held is stepped past: the old folder goes aside under the next free name', async () => {
    const d = windows(['staging', 'data', 'retired', 'retired-2'], ['retired', 'retired-2']);
    await swapIn('staging', 'data', 'retired', d.io, 1000);
    expect(d.renames).toEqual(['data>retired-3', 'staging>data']);
    expect([...d.there].sort()).toEqual(['data', 'retired', 'retired-2']);
    // Before the fix every retry renamed onto the leftover and failed alike.
    expect(retireTo('retired', d.io)).toBe('retired-3');
  });

  test('the launch removes every folder a swap set aside, and nothing else', () => {
    expect(['d2-old', 'd2-old-2', 'd2-old-17'].every((name) => isRetired(name, 'd2-old'))).toBe(true);
    expect(['d2', 'd2-extracting', 'd2-setup', 'd2-old-x', 'd2-older', 'saves'].some((name) => isRetired(name, 'd2-old'))).toBe(false);
    const main = readFileSync('desktop/main.ts', 'utf8');
    expect(main).toContain('isRetired(name, basename(RETIRED))');
  });
});

describe('nothing streams from the data folder while it is swapped (HOR-3580)', () => {
  /** A stream as createReadStream's: destroy() closes it. */
  const stream = () => {
    const s = Object.assign(new EventEmitter(), { destroyed: false, destroy: () => ((s.destroyed = true), s.emit('close')) });
    return s;
  };

  test("the setup page's music playing from it is closed before the rename, and none opens till it's done", () => {
    const reads = new OpenReads();
    const music = reads.track(stream());
    const done = reads.track(stream());
    done.destroy();
    reads.release();
    expect(music.destroyed).toBe(true);
    expect(reads.held).toBe(true);
    reads.reopen();
    expect(reads.held).toBe(false);
  });

  test("main releases them around the swap, and its server holds off DATA meanwhile", () => {
    const main = readFileSync('desktop/main.ts', 'utf8');
    const finish = main.slice(main.indexOf('async function finish('), main.indexOf('function removeQuietly('));
    expect(finish.indexOf('dataReads.release()')).toBeLessThan(finish.indexOf('swapIn('));
    expect(finish.indexOf('dataReads.reopen()')).toBeGreaterThan(finish.indexOf('swapIn('));
    const serve = main.slice(main.indexOf('async function serve('), main.indexOf('function inside('));
    expect(serve).toContain('dataReads.held');
    expect(serve).toContain('dataReads.track(read)');
  });
});

describe("the main process's own errors (HOR-3175)", () => {
  test("Emscripten's rethrow and abort are taken out, the app's handlers put in", () => {
    const proc = new EventEmitter() as unknown as NodeJS.Process;
    // What @wowserhq/stormjs adds as it loads.
    proc.on('uncaughtException', (ex) => {
      throw ex;
    });
    proc.on('unhandledRejection', () => {
      throw new Error('abort');
    });
    const seen: string[] = [];
    takeOverErrors(proc, { exception: (e) => seen.push(`exception ${e.message}`), rejection: (r) => seen.push(`rejection ${(r as Error).message}`) });
    expect(proc.listenerCount('uncaughtException')).toBe(1);
    expect(proc.listenerCount('unhandledRejection')).toBe(1);
    expect(() => proc.emit('uncaughtException', new Error('EPERM rename'))).not.toThrow();
    expect(() => proc.emit('unhandledRejection', new Error('ERR_ABORTED'), Promise.resolve())).not.toThrow();
    expect(seen).toEqual(['exception EPERM rename', 'rejection ERR_ABORTED']);
  });

  test('the box says the message and where it was thrown', () => {
    const error = new Error('EPERM: operation not permitted, rename');
    error.stack = 'Error: EPERM: operation not permitted, rename\n    at renameSync (node:fs:1073:11)\n    at worker (main.cjs:1:1)';
    expect(errorSummary(error)).toBe('EPERM: operation not permitted, rename\nat renameSync (node:fs:1073:11)');
  });

  test('main takes the errors over before anything else runs', () => {
    const main = readFileSync('desktop/main.ts', 'utf8');
    expect(main.indexOf('takeOverErrors(process')).toBeGreaterThan(-1);
    expect(main.indexOf('takeOverErrors(process')).toBeLessThan(main.indexOf('app.setName(IDENTITY.productName)'));
  });
});
