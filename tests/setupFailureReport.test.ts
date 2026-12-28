// HOR-1569: a player's desktop extraction "always fails at 2/13", with no code in the report. The setup's failure
// screen names the step it stopped at in words, says a write of the app's own copy failed rather than that a game
// file is missing (which sent the player to repair a Diablo II that was fine), and SEND REPORT posts the failure
// through the game's REPORT with no name in it.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { adviceFor, failureLines, failureReport, installShape, ownReportKey, REPORT_LABELS, reportsOnItsOwn, SENT_ON_ITS_OWN, STOPPED_AT, anonymous } from '../desktop/setup/failure.ts';
import { validateReport } from '../server/report.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { errorDetail, errorFromDetail, inStep, ReadError } from '../tools/read-retry.ts';
import type { StepState } from '../tools/schedule.ts';

const korean = new Translator([ko as Record<string, string>]);

/** Two steps done, two running: the screen the player saw before it stopped. */
const STEPS: StepState[] = [
  { name: 'Units', weight: 1, state: 'waiting' },
  { name: 'Monsters', weight: 21, state: 'running' },
  { name: 'Missiles', weight: 10, state: 'done' },
  { name: 'Sounds and music', weight: 29, state: 'running' },
  { name: 'Gear', weight: 13, state: 'done' },
];

describe('a file the extraction couldn’t write', () => {
  test('says the app couldn’t save its copy, not that a game file is missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hor-1569-'));
    let error: unknown;
    try {
      writeFileSync(join(dir, 'no-such-folder', 'sprites', 'x.png'), 'x');
    } catch (e) {
      error = e;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    const detail = errorDetail(error);
    expect(detail.code).toBe('ENOENT');
    const advice = adviceFor(detail);
    expect(advice.problem).toMatch(/couldn’t save its copy/);
    expect(advice.tips.join(' ')).not.toMatch(/Repair|Scan and Repair/);
    expect(advice.tips.join(' ')).toMatch(/Your Diablo II is fine/);
    // A read of the install that's missing still says to repair it (its file is named relative to the install).
    expect(adviceFor(errorDetail(new ReadError(Object.assign(new Error('ENOENT: no such file'), { code: 'ENOENT' }), 'd2data.mpq'))).tips[0]).toMatch(/Scan and Repair/);
    // A full disk is a full disk, wherever it was.
    expect(adviceFor({ message: '', code: 'ENOSPC', path: 'C:\\Users\\x\\AppData\\Roaming\\D2 Survivors\\d2-extracting\\a.png' }).problem).toMatch(/is full/);
  });

  test('a PNG worker’s failure, which comes as words only, keeps its code and file', () => {
    const words = "C:\\Users\\Ana\\AppData\\Roaming\\D2 Survivors\\d2-extracting\\sprites\\gear\\a.png: Error: EPERM: operation not permitted, open 'C:\\Users\\Ana\\AppData\\Roaming\\D2 Survivors\\d2-extracting\\sprites\\gear\\a.png'\n    at Object.openSync (node:fs:573:18)";
    const detail = errorDetail(new Error(words));
    expect(detail).toMatchObject({ code: 'EPERM', syscall: 'open', path: 'C:\\Users\\Ana\\AppData\\Roaming\\D2 Survivors\\d2-extracting\\sprites\\gear\\a.png' });
    expect(adviceFor(detail).problem).toMatch(/couldn’t save its copy/);
  });
});

describe('the step it stopped at, in words', () => {
  test('the failing step goes with its error across a lane and back', () => {
    const error = inStep(Object.assign(new Error('EIO: i/o error, read'), { code: 'EIO' }), 'Monsters');
    const again = errorFromDetail(errorDetail(error));
    expect(errorDetail(again).step).toBe('Monsters');
    // A step already named isn't renamed by the one that rethrows it.
    expect(errorDetail(inStep(again, 'Gear')).step).toBe('Monsters');
  });

  test('the screen says it, the failing step or those running, never "2 of 13"', () => {
    const named = failureLines({ message: 'boom', code: 'EIO', path: 'Data/data/data.012', step: 'Monsters' }, STEPS).map((l) => l.text);
    expect(named).toContain('Stopped at: Monsters');
    const crashed = failureLines({ message: 'The extractor stopped (exit code 3221225477).' }, STEPS).map((l) => l.text);
    expect(crashed).toContain('Stopped at: Monsters · Sounds and music');
    expect(crashed.join(' ')).not.toMatch(/\d+ of \d+|\d+\/\d+/);
    expect(failureLines({ message: 'boom' }).some((l) => l.text.startsWith(STOPPED_AT))).toBe(false);
  });

  test('reads in Korean, the step’s name and the report button’s', () => {
    expect(korean.translate('Stopped at: Monsters')).toBe('중단된 단계: 괴물');
    expect(korean.translate('Stopped at: Monsters · Sounds and music')).toBe('중단된 단계: 괴물 · 효과음과 음악');
    expect(korean.translate('Stopped at: Town')).toBe('중단된 단계: 마을');
    for (const label of Object.values(REPORT_LABELS)) expect(korean.translate(label), label).toMatch(/[가-힣]/);
  });
});

describe('SEND REPORT', () => {
  const home = 'C:\\Users\\José Pérez';
  const install = {
    dir: 'C:\\Users\\José Pérez\\Games\\Diablo II',
    ok: true,
    kind: 'classic' as const,
    message: null,
    warning: null,
    files: ['Game.exe', 'd2data.mpq 271.0 MB', 'd2exp.mpq 236.4 MB', 'patch_d2.mpq 3.4 MB'],
  };
  const detail = errorDetail(
    inStep(
      Object.assign(new Error("EPERM: operation not permitted, open 'C:\\Users\\José Pérez\\AppData\\Roaming\\D2 Survivors\\d2-extracting\\sprites\\monsters\\a.png'"), {
        code: 'EPERM',
        syscall: 'open',
        path: 'C:\\Users\\José Pérez\\AppData\\Roaming\\D2 Survivors\\d2-extracting\\sprites\\monsters\\a.png',
      }),
      'Monsters',
    ),
  );
  const payload = failureReport(detail, { version: '2026.1020.3', platform: 'win32', install, steps: STEPS, home, lang: 'en', agent: 'Mozilla/5.0 (Windows NT 10.0) D2Survivors/2026.1020.3' });
  const sent = JSON.stringify(payload);

  test('is a report the server takes', () => {
    const valid = validateReport(JSON.parse(sent));
    expect('error' in valid ? valid.error : null).toBeNull();
    expect(payload).toMatchObject({ kind: 'bug', platform: 'desktop', build: '20261020.3', lang: 'en' });
  });

  test('carries the step, the error and its code, the install’s shape and the files found', () => {
    expect(payload.text).toMatch(/^The desktop app's extraction stopped at Monsters: EPERM: operation not permitted/);
    const diagnostics = payload.context.diagnostics!;
    expect(diagnostics).toContain('step: Monsters');
    expect(diagnostics).toContain('done: 2 of 5 (Missiles, Gear)');
    expect(diagnostics).toContain('code: EPERM (open)');
    expect(diagnostics).toContain('file: C:\\Users\\<user>\\AppData\\Roaming\\D2 Survivors\\d2-extracting\\sprites\\monsters\\a.png');
    expect(diagnostics).toContain('advice shown: D2 Survivors couldn’t save its copy of the game files.');
    expect(diagnostics).toContain('install: C:\\Users\\<user>\\Games\\Diablo II (35 characters, non-ASCII characters), classic');
    expect(diagnostics).toContain('files found: Game.exe, d2data.mpq 271.0 MB');
    expect(payload.context.platform).toContain('os: Windows');
  });

  test('has no name in it', () => {
    expect(sent).not.toMatch(/José|Pérez/);
    expect(anonymous('/Users/ana/Library/Application Support/D2 Survivors/d2/a.png')).toBe('/Users/<user>/Library/Application Support/D2 Survivors/d2/a.png');
    expect(anonymous('D:\\ana\\OneDrive - ana\\Diablo II', 'C:\\Users\\ana')).toBe('D:\\<user>\\OneDrive - <user>\\Diablo II');
    expect(installShape('C:\\Program Files (x86)\\Diablo II')).toBe('C:\\Program Files (x86)\\Diablo II (32 characters)');
  });
});

// HOR-2547: a failure in D2R's storage sends its report on its own, once per build and error, so the CASC problems
// that only players' clicks had shown (HOR-2063, HOR-2247) reach Linear from every player they stop.
describe('a report the setup sends on its own', () => {
  const casc = {
    message: "Error: CASC: data of 2457eda5524f8f56e0 is incomplete (D2R 3.3.93847; index 0000000011.idx; data.007 at 113899326 (3677 bytes, 0e0000000e.idx) holds zeros)",
    stack: 'Error: CASC: data of 2457eda5524f8f56e0 is incomplete\n    at readEKey (extract-worker.cjs:1:1)',
  };

  test('for D2R’s storage, not for the disk, an antivirus or the app’s own folder', () => {
    expect(reportsOnItsOwn(casc)).toBe(true);
    expect(reportsOnItsOwn({ message: "CASC: data header doesn't match 13d229d550d55e6054" })).toBe(true);
    expect(reportsOnItsOwn({ message: 'EIO: i/o error, read', code: 'EIO' })).toBe(false);
    expect(reportsOnItsOwn({ message: 'EPERM: operation not permitted', code: 'EPERM' })).toBe(false);
    expect(reportsOnItsOwn({ message: 'something else' })).toBe(false);
  });

  test('remembered by the build and the error, not the index versions that move', () => {
    const later = { message: casc.message.replace('0000000011.idx', '0000000013.idx') };
    expect(ownReportKey(casc, '2026.1023.2')).toBe('2026.1023.2 CASC: data of 2457eda5524f8f56e0 is incomplete');
    expect(ownReportKey(later, '2026.1023.2')).toBe(ownReportKey(casc, '2026.1023.2'));
    expect(ownReportKey(casc, '2026.1024.1')).not.toBe(ownReportKey(casc, '2026.1023.2'));
  });

  test('says so in its diagnostics, is one the server takes, and the screen’s line reads in Korean', () => {
    const payload = failureReport(casc, { version: '2026.1023.2', platform: 'win32', steps: STEPS, lang: 'ko', automatic: true });
    expect(payload.context.diagnostics).toContain('sent: on its own, when the extraction stopped');
    expect(payload.text).toMatch(/^The desktop app's extraction stopped at Monsters, Sounds and music: CASC: data of 2457eda5524f8f56e0 is incomplete/);
    const valid = validateReport(JSON.parse(JSON.stringify(payload)));
    expect('error' in valid ? valid.error : null).toBeNull();
    expect(failureReport(casc, { lang: 'en' }).context.diagnostics).not.toContain('sent: on its own');
    expect(korean.translate(SENT_ON_ITS_OWN)).toMatch(/[가-힣]/);
  });
});
