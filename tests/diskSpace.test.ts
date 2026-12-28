// A full disk (HOR-2656): a player's extraction ran out of room on C:, where the app keeps its copy, while the game and
// the app sat on D:; the ENOSPC lost its code on its way back from the PNG workers and the setup said only that
// something went wrong. Now a whole extraction starts only once its disk has the room (desktop/space.ts), saying how
// much it needs and on which disk, and an ENOSPC that still happens keeps its code and says so.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { adviceFor, failureLines } from '../desktop/setup/failure.ts';
import { diskName, extractionBytes, NO_ROOM, roomFor, sizeText } from '../desktop/space.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { pngsWritten, stopPngWorkers, writeIndexedPngFile } from '../tools/png-workers.ts';
import { errorDetail } from '../tools/read-retry.ts';

const korean = new Translator([ko as Record<string, string>]);
const GB = 1024 ** 3;
const USER = 'C:\\Users\\Ana\\AppData\\Roaming\\D2 Survivors';
const disk = (free: number) => () => ({ bavail: free / 4096, bsize: 4096 });

describe('the room an extraction needs', () => {
  test('is checked on the disk it writes to, and names that disk', () => {
    expect(roomFor(USER, 2 * GB, { platform: 'win32', statfs: disk(5 * GB) })).toBeNull();
    const full = roomFor(USER, 2.1 * GB, { platform: 'win32', statfs: disk(300 * 1024 ** 2) })!;
    expect(full).toEqual({ code: 'ENOSPC', path: USER, message: 'D2 Survivors needs about 2.1 GB free on C: to copy the game files, and it has 300 MB: free 1.8 GB more.' });
    // The setup: the disk is full, the folder, then how much it needs where, and what to do.
    expect(adviceFor(full).problem).toBe('The disk D2 Survivors copies the game files to is full.');
    const lines = failureLines(full).map((line) => line.text);
    expect(lines).toEqual([adviceFor(full).problem, USER, ...adviceFor(full).tips, full.message]);
    // A disk whose free space can't be read is let through; its write would say.
    expect(roomFor(USER, 2 * GB, { statfs: () => { throw new Error('ENOSYS'); } })).toBeNull();
  });

  test('a Windows drive by its letter, elsewhere the folder; sizes in GB, small ones in MB', () => {
    expect(diskName('d:\\Games\\D2 Survivors', 'win32')).toBe('D:');
    expect(diskName('/Users/ana/Library/Application Support/D2 Survivors', 'darwin')).toBe('/Users/ana/Library/Application Support/D2 Survivors');
    expect(sizeText(1.46 * GB)).toBe('1.5 GB');
    expect(sizeText(12.4 * 1024 ** 2)).toBe('12 MB');
  });

  test("is more off a Mac, whose audio is WAV, and more for D2R's 44.1 kHz audio", () => {
    expect(extractionBytes('classic', 'win32')).toBeGreaterThan(extractionBytes('classic', 'darwin'));
    expect(extractionBytes('d2r', 'win32')).toBeGreaterThan(extractionBytes('classic', 'win32'));
    expect(extractionBytes('d2r', 'linux')).toBe(extractionBytes('d2r', 'win32'));
  });

  test('reads in Korean, with its numbers and disk in place', () => {
    expect(NO_ROOM).toContain('*');
    const line = korean.translate('D2 Survivors needs about 2.1 GB free on C: to copy the game files, and it has 300 MB: free 1.8 GB more.');
    expect(line).toMatch(/[가-힣]/);
    expect(line).toContain('2.1 GB');
    expect(line).toContain('C:');
    expect(line).toContain('300 MB');
  });
});

describe('an ENOSPC that still happens', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hor-2656-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  test('keeps its code from the words a write that ran out of room has', () => {
    // The player's own words: no file in them.
    const detail = errorDetail(new Error('C:\\Users\\<user>\\AppData\\Roaming\\D2 Survivors\\d2-extracting\\sprites\\gear\\paladin\\HD-MSK-TH-1HS.bin: Error: ENOSPC: no space left on device, write'));
    expect(detail).toMatchObject({ code: 'ENOSPC', syscall: 'write', path: 'C:\\Users\\<user>\\AppData\\Roaming\\D2 Survivors\\d2-extracting\\sprites\\gear\\paladin\\HD-MSK-TH-1HS.bin' });
    expect(adviceFor(detail).problem).toMatch(/is full/);
    expect(failureLines(detail).map((line) => line.text).join('\n')).toMatch(/ENOSPC: no space left on device/);
  });

  // On fewer than four cores there are no PNG workers (png-workers.ts start): the error is the file system's own.
  test.skipIf(availableParallelism() < 4)("keeps its code and file across the PNG workers' thread", async () => {
    // A write that fails with a code of its own (a folder where a file is), as ENOSPC would.
    writeFileSync(join(dir, 'taken'), 'x');
    const image = join(dir, 'taken', 'sheet.png');
    let error: unknown;
    try {
      writeIndexedPngFile(image, 1, 1, new Uint8Array(1), [[0, 0, 0, 255]]);
      pngsWritten();
    } catch (thrown) {
      error = thrown;
    } finally {
      await stopPngWorkers().catch(() => {});
    }
    const detail = errorDetail(error);
    expect(detail.code).toMatch(/^E[A-Z]+$/);
    expect(detail.path).toContain('taken');
    expect(detail.message).toContain(image);
  });
});
