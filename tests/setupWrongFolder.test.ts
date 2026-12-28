// HOR-2822: a folder that isn't Diablo II's, or isn't ready, stopped the desktop setup with the wrong advice. A Diablo
// III or IV folder (CASC storage, taken for D2R's), a D2R Battle.net is still updating (an archive the index points into
// not there yet), and a drive that won't open the game's files (EINVAL on a Windows drive mounted on Linux) each get
// their own words now, in English and Korean; the first and the last before the extraction starts.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { adviceFor, DRIVE_CODES, DRIVE_UNREADABLE, otherDiablo } from '../desktop/setup/failure.ts';
import ko from '../src/game/lang/ko.json';
import { untranslated } from '../src/game/lang/coverage.ts';
import { Translator } from '../src/game/lang/translate.ts';
import { unopenedArchive } from '../tools/install.ts';

const translator = new Translator([ko as Record<string, string>]);
const korean = (english: string) => expect(untranslated(translator, english), english).toBeNull();

describe("another Diablo's folder", () => {
  // HOR-4276's files, as its report listed them: no D2R.exe.
  const diablo3 = ['.build.info', '.product.db', 'Bnet/', 'Data/', 'Diablo III Launcher.exe', 'Diablo III.exe', 'Launcher.db', 'x64/'];

  test("is named before anything is read, and says to pick Diablo II's", () => {
    expect(otherDiablo(diablo3)).toBe('This is Diablo III’s folder. Choose Diablo II: Resurrected’s or Diablo II’s (1.14).');
    expect(otherDiablo(['.build.info', 'Data/', 'Diablo III64.exe'])).toBe(otherDiablo(diablo3));
    expect(otherDiablo(['.build.info', 'Data/', 'Diablo IV.exe', 'Diablo IV Launcher.exe'])).toBe('This is Diablo IV’s folder. Choose Diablo II: Resurrected’s or Diablo II’s (1.14).');
    korean(otherDiablo(diablo3)!);
    korean(otherDiablo(['diablo iv.exe'])!);
  });

  test("a Diablo II folder is never taken for one, whatever else it holds", () => {
    expect(otherDiablo(['.build.info', 'D2R.exe', 'Data/', 'Diablo II Resurrected Launcher.exe'])).toBeNull();
    expect(otherDiablo(['D2R.exe', 'Diablo III.exe'])).toBeNull();
    expect(otherDiablo(['d2data.mpq', 'd2exp.mpq', 'Diablo II.exe', 'Game.exe'])).toBeNull();
  });
});

describe('a D2R Battle.net is still updating', () => {
  // HOR-3280's error: the index points into data.000, which isn't there yet.
  const message =
    'CASC: data.000 is missing (D2R 3.2.92777; index 0000000060.idx 0100000068.idx; data.000 at 500779997 (615 bytes, 0500000068.idx): no such file)';

  test('says to let Battle.net finish the update', () => {
    const advice = adviceFor({ message });
    expect(advice.problem).toBe('Diablo II: Resurrected is still updating in Battle.net.');
    expect(advice.tips.join(' ')).toMatch(/Let Battle\.net finish the update/);
    expect(adviceFor({ message: `Error: ${message.replace('data.000', 'data.013')}` }).problem).toBe(advice.problem);
    for (const line of [advice.problem, ...advice.tips]) korean(line);
  });
});

describe("a drive that can't be read", () => {
  const dir = mkdtempSync(join(tmpdir(), 'hor-2822-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'Data', 'data'), { recursive: true });
  for (const name of ['.build.info', 'Data/data/0000000001.idx', 'Data/data/data.000', 'Data/data/data.006', 'Data/data/shmem']) writeFileSync(join(dir, name), '');
  const einval = (bad: string) => (path: string) => {
    if (path.endsWith(bad)) throw Object.assign(new Error(`EINVAL: invalid argument, open '${path}'`), { code: 'EINVAL' });
  };

  test('is found before the extraction starts: the first archive that won\'t open, and its code', () => {
    expect(unopenedArchive(dir)).toBeNull();
    expect(unopenedArchive(dir, einval('data.006'))).toEqual({ file: 'Data/data/data.006', code: 'EINVAL' });
    // Steam's static archives, in Data/.
    writeFileSync(join(dir, 'Data', '00-1a2b3c4d.data'), '');
    expect(unopenedArchive(dir, einval('00-1a2b3c4d.data'))).toEqual({ file: 'Data/00-1a2b3c4d.data', code: 'EINVAL' });
    expect(unopenedArchive(join(dir, 'Data'))).toBeNull();
    expect(DRIVE_CODES).toContain('EINVAL');
    korean(DRIVE_UNREADABLE);
  });

  test('later in the extraction, says the drive, not "something went wrong" (HOR-2721)', () => {
    const advice = adviceFor({
      code: 'EINVAL',
      syscall: 'open',
      path: 'Data/data/data.006',
      message: "EINVAL: invalid argument, open '/mnt/drive/Games/Diablo II Resurrected/Data/data/data.006' (Data/data/data.006)",
    });
    expect(advice.problem).toBe('Your computer can’t read the drive the game is on.');
    expect(advice.tips.join(' ')).toMatch(/Windows drive mounted on Linux/);
    for (const line of [advice.problem, ...advice.tips]) korean(line);
  });
});
