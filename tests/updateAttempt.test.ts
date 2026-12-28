// HOR-1306: a Windows update whose installer gave up (an app it couldn't close) was dropped silently, and the app didn't
// come back. Now the app writes down the update it quits into (desktop/updates.ts), the installer opens the old build
// again where it can't install (desktop/installer.nsh, tests/installerCheck.test.ts), and the next launch reads the
// record back (desktop/updateAttempt.ts, main.ts): the old build's corner line says the update didn't install, and
// offers it again. HOR-1305: a launch of the old build while its installer still runs goes at once.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { attemptOutcome, compareVersions, countFailure, failuresAtLaunch, installerRunning, MANUAL_AFTER, manualPage, openedByInstaller, tasklistHas, type UpdateAttempt, type UpdateFailures } from '../desktop/updateAttempt.ts';
import { updateLine } from '../src/game/frontend/updateLine.ts';

const attempt: UpdateAttempt = { version: '2026.1021.1', installer: 'D2-Survivors-20261021.1-win-x64-setup.exe', at: 0 };
const none = { fromInstaller: false, installerRunning: () => false };
const updates = readFileSync('desktop/updates.ts', 'utf8');
const main = readFileSync('desktop/main.ts', 'utf8');

describe('the last update, read back at launch', () => {
  test('versions compare part by part, as the build numbers go', () => {
    expect(compareVersions('2026.1020.2', '2026.1021.1')).toBe(-1);
    expect(compareVersions('2026.1021.10', '2026.1021.9')).toBe(1);
    expect(compareVersions('2026.1021.1', '2026.1021.1')).toBe(0);
    expect(compareVersions('2026.1101.1', '2026.1031.4')).toBe(1);
  });

  test('the new build, or a newer one, running: it went in', () => {
    expect(attemptOutcome(attempt, '2026.1021.1', none)).toBe('installed');
    expect(attemptOutcome(attempt, '2026.1022.1', { fromInstaller: false, installerRunning: () => true })).toBe('installed');
  });

  test('the old build again, its installer gone: it failed', () => {
    expect(attemptOutcome(attempt, '2026.1020.2', none)).toBe('failed');
  });

  test('the old build while the installer runs: a launch mid-install, which goes', () => {
    expect(attemptOutcome(attempt, '2026.1020.2', { fromInstaller: false, installerRunning: () => true })).toBe('installing');
  });

  test("the installer's own launch of the old build is a failure, even while the installer is still quitting", () => {
    let asked = false;
    const outcome = attemptOutcome(attempt, '2026.1020.2', {
      fromInstaller: true,
      installerRunning: () => (asked = true),
    });
    expect(outcome).toBe('failed');
    expect(asked).toBe(false);
  });

  test('the installer opened it: after it gave up (--update-failed), or after its files went in (--updated)', () => {
    const exe = 'C:\\Users\\p\\AppData\\Local\\Programs\\D2 Survivors\\D2 Survivors.exe';
    expect(openedByInstaller([exe, '--update-failed'])).toBe(true);
    // A file held open kept its old version: the build it opens is the old one, and must stay to say so.
    expect(openedByInstaller([exe, '--updated'])).toBe(true);
    // The player's own launch, from a shortcut: mid-install, it goes.
    expect(openedByInstaller([exe])).toBe(false);
  });

  test("tasklist's CSV names the installer, whatever its case; its INFO line doesn't", () => {
    const name = 'D2-Survivors-20261021.1-win-x64-setup.exe';
    expect(tasklistHas('"d2-survivors-20261021.1-win-x64-setup.exe","8812","Console","1","12,345 K"\r\n', name)).toBe(true);
    expect(tasklistHas('INFO: No tasks are running which match the specified criteria.\r\n', name)).toBe(false);
    expect(tasklistHas('"D2 Survivors.exe","100","Console","1","1 K"', name)).toBe(false);
  });

  test('only Windows asks tasklist, and only for a plain installer name', () => {
    expect(installerRunning(attempt.installer, 'darwin')).toBe(false);
    expect(installerRunning(undefined, 'win32')).toBe(false);
    expect(installerRunning('a" & calc & ".exe', 'win32')).toBe(false);
  });
});

describe("the old build's corner line", () => {
  test('says the update didn\'t install, in gold, and takes the click to try again', () => {
    expect(updateLine({ kind: 'ready', build: '20261021.1', at: 0, retry: true }, false, 0)).toEqual({
      text: "Update didn't install: click to retry",
      color: 'gold',
      restart: true,
      alpha: 1,
    });
    expect(updateLine({ kind: 'ready', build: '20261021.1', at: 0, retry: true }, true, 0)?.restart).toBe(true);
  });
});

describe('RESTART TO UPDATE, as the page sees it (HOR-1305)', () => {
  test('the page says it is updating, on the menus and in a run, and takes no second click', () => {
    for (const inRun of [false, true]) {
      expect(updateLine({ kind: 'installing', at: 0 }, inRun, 0)).toEqual({ text: 'Updating: the game opens again by itself', color: 'tan', restart: false, alpha: 1 });
    }
  });
});

// Electron's main process can't run under Node: what it does is read as written.
describe('the app writes the attempt down and reads it back', () => {

  test('RESTART TO UPDATE writes it, says so on the page, then quits into the installer a moment later', () => {
    const handler = updates.slice(updates.indexOf("ipcMain.handle('update:restart'"), updates.indexOf('if (!active) return;'));
    const persist = handler.indexOf('host.persist();');
    const written = handler.indexOf('attempt();');
    const told = handler.indexOf("tell({ kind: 'installing', at: Date.now() });");
    const later = handler.indexOf('setTimeout(() => {');
    expect(written).toBeGreaterThan(persist);
    expect(told).toBeGreaterThan(written);
    expect(handler.indexOf('restartToUpdate(process.platform', later)).toBeGreaterThan(later);
    expect(handler).toContain('}, NOTICE_MS);');
  });

  test("a build waiting as the app quits is written down too, as electron-updater installs it: a clean quit's only", () => {
    expect(updates).toContain("if (ready && !restarting && exitCode === 0 && autoUpdater.autoInstallOnAppQuit) attempt();");
  });

  test('the build that failed comes back as a retry', () => {
    expect(updates).toContain('...(ready === host.failed ? { retry: true } : {})');
  });

  test('main reads it before the single-instance lock, goes mid-install, and forgets it once read', () => {
    const start = main.indexOf('const lastAttempt = settings().updateAttempt;');
    const lock = main.indexOf('if (!app.requestSingleInstanceLock()) app.exit(0);');
    expect(start).toBeGreaterThan(0);
    expect(lock).toBeGreaterThan(start);
    const block = main.slice(start, lock);
    expect(block).toMatch(/if \(outcome === 'installing'\) \{[^}]*app\.exit\(0\);/);
    expect(block).toContain('fromInstaller: openedByInstaller(process.argv),');
    expect(block).toContain('saveSettings({ updateAttempt: undefined });');
    expect(main).toContain('failed: updateFailed,');
    expect(main).toContain('attempted: (attempt) => saveSettings({ updateAttempt: attempt }),');
  });
});

// HOR-9412: an update whose installer gave up was offered again, the same silent way, as often as it failed: a player
// whose Windows refused it (a declined administrator prompt, an antivirus) went round and round. Now the launch counts
// the failures of one version, and from the second the corner line offers the installer to download and run by hand.
describe('an update that keeps failing (HOR-9412)', () => {
  test('counts the failures of one version, and starts again at a new one', () => {
    expect(countFailure(undefined, '2026.1214.1')).toEqual({ version: '2026.1214.1', count: 1 });
    expect(countFailure({ version: '2026.1214.1', count: 1 }, '2026.1214.1')).toEqual({ version: '2026.1214.1', count: 2 });
    expect(countFailure({ version: '2026.1214.1', count: 2 }, '2026.1215.1')).toEqual({ version: '2026.1215.1', count: 1 });
  });

  test(`after ${MANUAL_AFTER} failed attempts the line offers the installer, not the same silent retry`, () => {
    expect(MANUAL_AFTER).toBe(2);
    const once = updateLine({ kind: 'ready', build: '20261214.1', at: 0, retry: true }, false, 0);
    expect(once?.text).toBe("Update didn't install: click to retry");
    const again = updateLine({ kind: 'ready', build: '20261214.1', at: 0, retry: true, manual: true }, false, 0);
    expect(again).toEqual({ text: "Update didn't install: click to get the installer", color: 'gold', restart: true, alpha: 1 });
    // In a run too, as the retry's line.
    expect(updateLine({ kind: 'ready', build: '20261214.1', at: 0, retry: true, manual: true, stale: true }, true, 0)?.text).toBe(
      "Update didn't install: click to get the installer",
    );
  });

  test('manual mode outlasts the launch that found it: fail, fail, manual, relaunch, still manual, till it goes in', () => {
    const v = '2026.1214.1';
    const running = '2026.1213.1';
    let record: UpdateFailures | undefined;
    /** One launch: what the corner line offers, as updates.ts decides it once the build has downloaded. */
    const launch = (last: { outcome: 'installed' | 'failed'; version: string } | null, app = running) => {
      const at = failuresAtLaunch(record, app, last);
      record = at.record;
      return at.failed === v && at.count >= MANUAL_AFTER ? 'manual' : at.failed === v ? 'retry' : 'restart';
    };
    expect(launch(null)).toBe('restart');
    // RESTART TO UPDATE, and the installer gives up: the old build opens again.
    expect(launch({ outcome: 'failed', version: v })).toBe('retry');
    // The player quits, and the update goes in silently... or doesn't, again.
    expect(launch({ outcome: 'failed', version: v })).toBe('manual');
    // The manual line opens the download page and never quits into an installer: no attempt to read next time.
    expect(launch(null)).toBe('manual');
    expect(launch(null)).toBe('manual');
    // The player ran the installer by hand: the app is that version now, and the record goes.
    expect(launch(null, v)).toBe('restart');
    expect(record).toBeUndefined();
  });

  test('one failure says "retry" on the launch it happened, not on every launch after', () => {
    const v = '2026.1214.1';
    const once = failuresAtLaunch(undefined, '2026.1213.1', { outcome: 'failed', version: v });
    expect(once.failed).toBe(v);
    const next = failuresAtLaunch(once.record, '2026.1213.1', null);
    expect(next.failed).toBeNull();
    // Still counted: the next failure makes it manual.
    expect(failuresAtLaunch(next.record, '2026.1213.1', { outcome: 'failed', version: v }).count).toBe(MANUAL_AFTER);
    // A newer build that went in forgets it.
    expect(failuresAtLaunch(once.record, '2026.1215.1', { outcome: 'installed', version: '2026.1215.1' }).record).toBeUndefined();
  });

  test('a download that stalls again and again offers the installer too', () => {
    expect(updateLine({ kind: 'error', at: 0, manual: true }, false, 0)).toEqual({ text: "Update didn't download: click to get the installer", color: 'gold', restart: true, alpha: 1 });
    expect(updateLine({ kind: 'error', at: 0 }, false, 0)).toBeNull();
  });

  test("the installer by hand: live's download page, the beta's installer itself (its folder has no page)", () => {
    expect(manualPage('https://d2survivors.example/download/', false, 'D2-Survivors-20261214.1-win-x64-setup.exe')).toBe('https://d2survivors.example/download/');
    expect(manualPage('https://d2survivors.example/download/beta/', true, 'D2-Survivors-Beta-20261214.1-win-x64-setup.exe')).toBe(
      'https://d2survivors.example/download/beta/D2-Survivors-Beta-20261214.1-win-x64-setup.exe',
    );
    // A beta that never heard of an installer has nothing to offer: its folder has no page, a 404.
    expect(manualPage('https://d2survivors.example/download/beta/', true, null)).toBeNull();
    expect(manualPage('https://d2survivors.example/download/', false, null)).toBe('https://d2survivors.example/download/');
  });

  test('its click opens the installer by hand in the browser, and no silent install runs as the app quits', () => {
    const handler = updates.slice(updates.indexOf("ipcMain.handle('update:restart'"), updates.indexOf('if (!active) return;'));
    const manual = handler.indexOf("if ((status.kind === 'ready' || status.kind === 'error') && status.manual) {");
    expect(manual).toBeGreaterThan(0);
    expect(handler.indexOf('if (page) void shell.openExternal(page);', manual)).toBeGreaterThan(manual);
    expect(updates).toContain('const manualLink = () => manualPage(FEED, IDENTITY.beta, offered);');
    // A launch that gave up looking offers the installer only where there is a page to open.
    expect(updates).toContain("tell({ kind: 'error', at: Date.now(), ...(manualLink() !== null && { manual: true }) });");
    expect(updates).toContain('...(watchdog.gaveUp && manualLink() !== null && { manual: true })');
    expect(handler.indexOf('restarting = true;')).toBeGreaterThan(manual);
    expect(updates).toContain('const manual = ready === host.failed && host.failures >= MANUAL_AFTER;');
    expect(updates).toContain('if (manual) autoUpdater.autoInstallOnAppQuit = false;');
  });

  test('main reads the failures at every launch, an attempt to read or not, and keeps the record', () => {
    const start = main.indexOf('const lastAttempt = settings().updateAttempt;');
    const block = main.slice(start, main.indexOf('if (!app.requestSingleInstanceLock()) app.exit(0);'));
    expect(block).toContain('launchFailures = failuresAtLaunch(settings().updateFailures, app.getVersion(), { outcome, version: lastAttempt.version });');
    expect(block).toContain('launchFailures ??= failuresAtLaunch(settings().updateFailures, app.getVersion(), null);');
    expect(block).toContain('saveSettings({ updateFailures: launchFailures.record });');
    expect(main).toContain('failures: updateFailures,');
  });

  test('the new line is in every language the game has the retry in', () => {
    for (const lang of ['ko', 'zh', 'zh-TW']) {
      const table = JSON.parse(readFileSync(`src/game/lang/${lang}.json`, 'utf8')) as Record<string, string>;
      expect(table["Update didn't install: click to retry"]).toBeTruthy();
      expect(table["Update didn't install: click to get the installer"]).toBeTruthy();
      expect(table["Update didn't download: click to get the installer"]).toBeTruthy();
    }
  });
});
