// A classic install whose MPQ holds one file damaged (HOR-2702): a player's Scenery step stopped on "File could not be
// read (error 1004)", StormLib's ERROR_FILE_CORRUPT for a DT1 whose sectors won't decompress. The reader names the file
// and its MPQ (tools/archives.ts DamagedFileError), the scenery leaves that tile set out with a warning (tools/lib.ts
// readOrSkip) and says so in scenery.json, and any other step's stop gets advice of its own. Hand-made MPQs
// (tests/mpqFixture.ts), read through the real StormLib as the extraction reads them.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test, vi } from 'vitest';
import { adviceFor } from '../desktop/setup/failure.ts';
import { DamagedFileError } from '../tools/archives.ts';
import { openInstall } from '../tools/install.ts';
import { readOrSkip } from '../tools/lib.ts';
import { errorDetail } from '../tools/read-retry.ts';
import { buildMpq } from './mpqFixture.ts';

const root = mkdtempSync(join(tmpdir(), 'd2s-damaged-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const excel = (name: string) => `data\\global\\excel\\${name}.txt`;
const table = (...lines: string[][]) => lines.map((line) => line.join('\t')).join('\r\n') + '\r\n';
/** 1.14's tables as patch_d2.mpq has them, as few as the install's check asks for (tests/gameTables.test.ts). */
const PATCH_TABLES = {
  [excel('monstats')]: table(['Id', 'hcIdx', 'Code'], ['fallen1', '19', 'fa']),
  [excel('monstats2')]: table(['Id', 'Height'], ['fallen1', '2']),
  [excel('skilldesc')]: table(['skilldesc', 'IconCel'], ['fire bolt', '0']),
  [excel('monlvl')]: table(['Level', 'AC'], ['1', '1']),
  [excel('monseq')]: table(['sequence', 'mode'], ['', '']),
  [excel('levels')]: table(['Name', 'Id', 'Act'], ['Blood Moor', '2', '0']),
  [excel('lvltypes')]: table(['Name', 'Id'], ['Act 1 - Wilderness', '2']),
  [excel('objects')]: table(['Name', 'Id', 'Token'], ['Barrel', '1', 'BR']),
  [excel('shrines')]: table(['Code', 'Shrine Type']),
};
const DAMAGED = 'data\\global\\tiles\\act1\\outdoors\\treegroups.dt1';
const SOUND = 'data\\global\\tiles\\act1\\outdoors\\bridge.dt1';

const dir = join(root, 'Diablo II');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'd2data.mpq'), buildMpq({ [DAMAGED]: new Uint8Array(3000).fill(200), [SOUND]: new Uint8Array(3000).fill(9) }, [DAMAGED]));
for (const name of ['d2char.mpq', 'd2sfx.mpq', 'd2exp.mpq']) writeFileSync(join(dir, name), buildMpq({ [`data\\${name}.bin`]: 'x' }));
writeFileSync(join(dir, 'patch_d2.mpq'), buildMpq(PATCH_TABLES));

describe('a damaged file in a classic MPQ (HOR-2702)', () => {
  test('is named with its MPQ, where StormLib said only "error 1004"; the files around it read', async () => {
    const archives = await openInstall(dir, 'classic');
    try {
      expect(archives.read(SOUND)).toHaveLength(3000);
      let error: unknown;
      try {
        archives.read(DAMAGED);
      } catch (thrown) {
        error = thrown;
      }
      expect(error).toBeInstanceOf(DamagedFileError);
      expect((error as Error).message).toBe(`${DAMAGED} in d2data.mpq is damaged (File could not be read (error 1004))`);
      // The setup says it's a damaged game file, names it, and what to do: not "something went wrong".
      const detail = errorDetail(error);
      expect(detail.path).toBe(DAMAGED);
      expect(adviceFor(detail).problem).toBe('One of your Diablo II game files is damaged.');
    } finally {
      archives.close();
    }
  });

  test('is left out of the scenery with a warning, and named, rather than stopping the extraction', async () => {
    const archives = await openInstall(dir, 'classic');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const skipped: string[] = [];
      expect(readOrSkip(archives, DAMAGED, skipped)).toBeNull();
      expect(readOrSkip(archives, SOUND, skipped)).toHaveLength(3000);
      expect(readOrSkip(archives, 'data\\global\\tiles\\act1\\none.dt1', skipped)).toBeNull();
      expect(skipped).toEqual([`${DAMAGED} (d2data.mpq)`]);
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/treegroups\.dt1 in d2data\.mpq is damaged .*: skipped$/));
    } finally {
      warn.mockRestore();
      archives.close();
    }
  });

  test('any other failure still stops it', () => {
    const failing = { read: () => { throw new Error('EIO'); }, has: () => true, close() {} };
    expect(() => readOrSkip(failing, SOUND, [])).toThrow('EIO');
  });
});
