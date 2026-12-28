// HOR-6600: a player's setup stopped with "needs about 1.8 GB free on C: ..., and it has 1.8 GB", four times. The
// check was right (1,850 MB needed, a little less free), but both sizes (1.81 and 1.78 GB) printed to one decimal of a GB alike, so the
// line read as a bug. When the two would print alike they're said in MB, and the line names how much to free.
import { describe, expect, test } from 'vitest';
import { roomFor } from '../desktop/space.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';

const MB = 1024 ** 2;
const USER = 'C:\\Users\\Ana\\AppData\\Roaming\\D2 Survivors';
const disk = (free: number) => () => ({ bavail: free / 4096, bsize: 4096 });

describe('no room, with the need and the free space a few MB apart', () => {
  const full = roomFor(USER, 1850 * MB, { platform: 'win32', statfs: disk(1823 * MB) })!;

  test('says both sizes in MB, so they differ, and how much to free', () => {
    expect(full.message).toBe('D2 Survivors needs about 1,850 MB free on C: to copy the game files, and it has 1,823 MB: free 27 MB more.');
  });

  test('sizes far apart stay in GB, with how much to free', () => {
    const far = roomFor(USER, 1850 * MB, { platform: 'win32', statfs: disk(300 * MB) })!;
    expect(far.message).toBe('D2 Survivors needs about 1.8 GB free on C: to copy the game files, and it has 300 MB: free 1.5 GB more.');
  });

  test('reads in Korean with its numbers in place', () => {
    const line = new Translator([ko as Record<string, string>]).translate(full.message);
    expect(line).toMatch(/[가-힣]/);
    for (const part of ['1,850 MB', '1,823 MB', '27 MB', 'C:']) expect(line).toContain(part);
  });
});
