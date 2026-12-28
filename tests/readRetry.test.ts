// HOR-820: a read of the install that fails for a moment (EIO from a drive that dropped out, a cloud folder, a lock)
// is tried again; one that lasts names its file and keeps its code across the threads and processes, and the setup
// screen says what to try by that code, in English and Korean.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel } from 'node:worker_threads';
import { describe, expect, test } from 'vitest';
import { adviceFor, FAILURE_TEXT, failureDetails, failureLines } from '../desktop/setup/failure.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import type { ByteSource, FileSource } from '../tools/casc/source.ts';
import { nodeFileSource } from '../tools/casc/node.ts';
import { errorDetail, errorFromDetail, ReadError, retryingSource, type ErrorDetail } from '../tools/read-retry.ts';
import { sourceFs, type EmscriptenFs, type FsNode } from '../tools/sourcefs.ts';

/** A system error as Node's fs throws one. */
const systemError = (code: string, syscall = 'read') => Object.assign(new Error(`${code}: i/o error, ${syscall}`), { code, syscall, errno: -5 });

/** One file whose reads throw `failures` in turn, then succeed; how many reads were tried. */
function flakySource(failures: Error[]) {
  const data = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const left = [...failures];
  const calls = { read: 0 };
  const file: ByteSource = {
    size: data.length,
    read(offset, length) {
      calls.read++;
      const failure = left.shift();
      if (failure) throw failure;
      return data.slice(offset, offset + length);
    },
  };
  const source: FileSource = { open: (path) => (path === 'Data/data/data.012' ? file : null), list: () => [], close() {} };
  return { source, calls };
}

/** No real waiting: the delays asked for. */
function fakeSleep() {
  const waits: number[] = [];
  return { waits, options: { sleep: (ms: number) => void waits.push(ms), onRetry: () => {} } };
}

describe('a read the disk fails', () => {
  test('is tried again after a short wait, and the bytes come', () => {
    const { source, calls } = flakySource([systemError('EIO'), systemError('EIO')]);
    const { waits, options } = fakeSleep();
    const file = retryingSource(source, options).open('Data/data/data.012')!;
    expect(file.read(2, 3)).toEqual(new Uint8Array([3, 4, 5]));
    expect(calls.read).toBe(3);
    expect(waits).toEqual([200, 600]);
  });

  test('that keeps failing is a ReadError with its code, call and file, after three tries again', () => {
    const { source, calls } = flakySource(Array.from({ length: 10 }, () => systemError('EIO')));
    const { waits, options } = fakeSleep();
    const file = retryingSource(source, options).open('Data/data/data.012')!;
    let error: unknown;
    try {
      file.read(0, 4);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ReadError);
    expect(error).toMatchObject({ code: 'EIO', syscall: 'read', path: 'Data/data/data.012' });
    expect((error as Error).message).toBe('EIO: i/o error, read (Data/data/data.012)');
    expect(calls.read).toBe(4);
    expect(waits).toEqual([200, 600, 1500]);
  });

  test('a lock (EBUSY, EPERM) is tried again; a missing file or a bug is not', () => {
    for (const code of ['EBUSY', 'EAGAIN', 'EPERM', 'EACCES']) {
      const { source } = flakySource([systemError(code)]);
      expect(retryingSource(source, fakeSleep().options).open('Data/data/data.012')!.read(0, 1)).toEqual(new Uint8Array([1]));
    }
    const missing = flakySource([systemError('ENOENT')]);
    expect(() => retryingSource(missing.source, fakeSleep().options).open('Data/data/data.012')!.read(0, 1)).toThrow(ReadError);
    expect(missing.calls.read).toBe(1);
    const bug = flakySource([new TypeError('not a disk')]);
    expect(() => retryingSource(bug.source, fakeSleep().options).open('Data/data/data.012')!.read(0, 1)).toThrow(TypeError);
    expect(bug.calls.read).toBe(1);
  });

  test('opening is tried again too', () => {
    let tries = 0;
    const file: ByteSource = { size: 1, read: () => new Uint8Array([9]) };
    const source: FileSource = {
      open: () => {
        if (tries++ < 2) throw systemError('EBUSY', 'open');
        return file;
      },
      list: () => [],
      close() {},
    };
    expect(retryingSource(source, fakeSleep().options).open('d2data.mpq')!.read(0, 1)).toEqual(new Uint8Array([9]));
    expect(tries).toBe(3);
  });

  test('the install on disk: a missing file opens as null, a present one reads', () => {
    const dir = mkdtempSync(join(tmpdir(), 'd2s-retry-'));
    try {
      writeFileSync(join(dir, 'D2DATA.MPQ'), new Uint8Array([7, 8, 9]));
      const source = nodeFileSource(dir);
      expect(source.open('nope.mpq')).toBeNull();
      expect(source.open('d2data.mpq')!.read(1, 5)).toEqual(new Uint8Array([8, 9]));
      source.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('StormLib’s file system hands what the source threw on, and gives StormLib EIO', () => {
    let id = 0;
    const FS: EmscriptenFs = {
      createNode: (_parent, name, mode) => ({ id: ++id, name, mode }) as FsNode,
      isFile: (mode) => (mode & 0o170000) === 0o100000,
      ErrnoError: class extends Error {
        errno: number;
        constructor(errno: number) {
          super(`errno ${errno}`);
          this.errno = errno;
        }
      },
    };
    const { source } = flakySource(Array.from({ length: 10 }, () => systemError('EIO')));
    const heard: unknown[] = [];
    const root = sourceFs(FS).mount({ opts: { source: retryingSource(source, fakeSleep().options), files: [{ path: 'Data/data/data.012', name: 'd2data.mpq' }], onError: (e) => heard.push(e) } });
    const node = (root.contents as Record<string, FsNode & { stream_ops: { read: Function } }>)['d2data.mpq'];
    expect(() => node.stream_ops.read({ node, position: 0 }, new Uint8Array(4), 0, 4, 0)).toThrow('errno 29');
    expect(heard).toHaveLength(1);
    expect(heard[0]).toMatchObject({ code: 'EIO', path: 'Data/data/data.012' });
  });
});

describe('the error crossing to the setup screen', () => {
  test('keeps its code, file, call and first stack through a thread’s message', async () => {
    const error = new ReadError(systemError('EIO'), 'Data/data/data.012');
    const { port1, port2 } = new MessageChannel();
    const got = new Promise<ErrorDetail>((resolve) => port2.once('message', resolve));
    port1.postMessage({ type: 'error', ...errorDetail(error) });
    const detail = await got;
    port1.close();
    expect(detail).toMatchObject({ code: 'EIO', path: 'Data/data/data.012', syscall: 'read', message: 'EIO: i/o error, read (Data/data/data.012)' });
    // Thrown again on the other side (lanes.ts), it is the same error, its stack the first one's.
    const again = errorFromDetail(detail);
    expect(errorDetail(again)).toEqual(errorDetail(error));
    expect(again.stack).toContain('readRetry.test.ts');
  });
});

describe('what the setup screen says', () => {
  const korean = new Translator([ko as Record<string, string>]);

  test('by the code: a read that failed, a lock or an antivirus, a missing file, anything else', () => {
    const lines = failureLines({ message: 'EIO: i/o error, read (Data/data/data.012)', code: 'EIO', path: 'Data/data/data.012', syscall: 'read' });
    expect(lines[0]).toEqual({ text: 'Your computer couldn’t read a game file.', tone: 'problem' });
    expect(lines[1]).toEqual({ text: 'Data/data/data.012', tone: 'path' });
    expect(lines.slice(2).map((l) => l.text).join(' ')).toMatch(/external or network drive.*OneDrive, iCloud or Dropbox.*Battle\.net/);
    expect(adviceFor({ message: '', code: 'EBUSY' })).toBe(adviceFor({ message: '', code: 'EIO' }));
    expect(adviceFor({ message: '', code: 'EACCES' }).problem).toMatch(/allowed/);
    expect(adviceFor({ message: '', code: 'EPERM' }).tips[0]).toMatch(/antivirus/);
    expect(adviceFor({ message: '', code: 'ENOENT' }).tips[0]).toMatch(/Scan and Repair/);
    expect(adviceFor({ message: '', code: 'EWHATEVER' }).problem).toMatch(/Something went wrong/);
  });

  test('no stack on the screen; without a code, only the first line, dim', () => {
    const stack = 'Error: The extractor stopped (exit code 1).\n    at Worker.emit (node:events:518:28)\n    at MessagePort.<anonymous> (node:internal/worker:263:53)';
    const lines = failureLines({ message: stack });
    expect(lines.map((l) => l.text)).toEqual(['Something went wrong while copying the game files.', 'Try again. If it stops again, send a report.', 'The extractor stopped (exit code 1).']);
    expect(lines.some((l) => l.text.includes(' at '))).toBe(false);
  });

  test('COPY DETAILS has everything: the code, the file, the install and the stack', () => {
    const detail = errorDetail(new ReadError(systemError('EIO'), 'Data/data/data.012'));
    const text = failureDetails(detail, { version: '1.0.0', platform: 'win32', install: 'D:\\Games\\Diablo II Resurrected' });
    expect(text).toContain('D2 Survivors 1.0.0 (win32)');
    expect(text).toContain('Code: EIO (read)');
    expect(text).toContain('File: Data/data/data.012');
    expect(text).toContain('Install: D:\\Games\\Diablo II Resurrected');
    expect(text).toContain('readRetry.test.ts');
  });

  test('every line and button reads in Korean', () => {
    for (const english of [...FAILURE_TEXT, 'The extraction stopped', 'Try again', 'Change folder', 'Copy details', 'Copied', 'Back to game']) {
      expect(korean.translate(english), english).toMatch(/[가-힣]/);
    }
  });
});

test("a D2R storage that disagrees with itself says to repair the game, not just try again", () => {
  const advice = adviceFor({ message: "CASC: data header doesn't match 13d229d550d55e6054" });
  expect(advice.problem).toMatch(/don’t match each other/);
  expect(advice.tips.join(' ')).toMatch(/Scan and Repair/);
  expect(adviceFor({ message: 'something else' }).problem).toMatch(/Something went wrong/);
});

