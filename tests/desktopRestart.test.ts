// HOR-957: on Windows every desktop update failed on its first try ("Failed to uninstall old application files. Please
// try running the installer again.: 2") and went in on the second. RESTART TO UPDATE called electron-updater's
// quitAndInstall, which starts the installer and only then quits the app: the installer ran while the app was still up,
// and the installed version's own uninstaller, which moves the old files aside first, found some still in use. Now the
// app quits first and the installer starts at the quit's last step (desktop/restart.ts), and nothing brings the app
// back while it quits (desktop/main.ts). The installer's side is tests/installerCheck.test.ts.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { nsisInstall, QUIT_TIMEOUT_MS, restartToUpdate, type NsisInstaller, type RestartApp, type RestartTimers, type RestartUpdater } from '../desktop/restart.ts';

/** What happened, in order: the app's calls and the updater's. */
type Step = string;

function fakes(options: { install?: boolean | null } = {}) {
  const steps: Step[] = [];
  const quitListeners: (() => void)[] = [];
  const app: RestartApp = {
    quit: () => steps.push('app.quit'),
    exit: (code) => steps.push(`app.exit(${code})`),
    relaunch: () => steps.push('app.relaunch'),
    onQuit: (listener) => void quitListeners.push(listener),
  };
  const updater: RestartUpdater = {
    autoInstallOnAppQuit: true,
    quitAndInstall: (silent, run) => steps.push(`quitAndInstall(${silent}, ${run})`),
  };
  // An NsisUpdater's install(): false when there's no downloaded installer to start.
  if (options.install !== null) {
    updater.install = (silent, run) => {
      steps.push(`install(${silent}, ${run})`);
      return options.install ?? true;
    };
  }
  let pending: { run: () => void; ms: number } | null = null;
  const timers: RestartTimers = {
    setTimeout: (run, ms) => (pending = { run, ms }),
    clearTimeout: (timer) => {
      if (timer === pending) pending = null;
    },
  };
  return {
    steps,
    app,
    updater,
    timers,
    /** Electron's 'quit': every window closed, will-quit done. */
    quit: () => quitListeners.forEach((listener) => listener()),
    /** The quit timeout firing, if it's still set. */
    timeout: () => {
      const timer = pending;
      pending = null;
      timer?.run();
      return timer?.ms;
    },
  };
}

describe('RESTART TO UPDATE (HOR-957)', () => {
  test('on Windows the app quits first, and the installer starts only at the quit, silent and opening the new build', () => {
    const f = fakes();
    restartToUpdate('win32', f.app, f.updater, f.timers);
    // The window, the page, the GPU and the extractor are still on their way out: no installer yet.
    expect(f.steps).toEqual(['app.quit']);
    f.quit();
    expect(f.steps).toEqual(['app.quit', 'install(true, true)']);
    // electron-updater's own install on quit would start a second one, without opening the new build after.
    expect(f.updater.autoInstallOnAppQuit).toBe(false);
    // Nothing more once the app has quit: the stuck-quit timer is gone.
    expect(f.timeout()).toBeUndefined();
    expect(f.steps).toEqual(['app.quit', 'install(true, true)']);
  });

  test('with no installer to start after all, the app opens again rather than leave nothing on screen', () => {
    const f = fakes({ install: false });
    restartToUpdate('win32', f.app, f.updater, f.timers);
    f.quit();
    expect(f.steps).toEqual(['app.quit', 'install(true, true)', 'app.relaunch']);
  });

  test(`a quit stuck for ${QUIT_TIMEOUT_MS / 1000} s starts the installer all the same, and the app goes`, () => {
    const f = fakes();
    restartToUpdate('win32', f.app, f.updater, f.timers);
    expect(f.timeout()).toBe(QUIT_TIMEOUT_MS);
    expect(f.steps).toEqual(['app.quit', 'install(true, true)', 'app.exit(0)']);
    // The quit app.exit brings: no second installer, no relaunch over the one running.
    f.quit();
    expect(f.steps).toEqual(['app.quit', 'install(true, true)', 'app.exit(0)']);
  });

  test('a Mac keeps quitAndInstall: Squirrel.Mac swaps the app only once it has exited', () => {
    const f = fakes();
    restartToUpdate('darwin', f.app, f.updater, f.timers);
    expect(f.steps).toEqual(['quitAndInstall(true, true)']);
    expect(f.updater.autoInstallOnAppQuit).toBe(true);
    expect(f.timeout()).toBeUndefined();
  });

  test('an updater without install() (not NSIS) keeps quitAndInstall too', () => {
    const f = fakes({ install: null });
    restartToUpdate('win32', f.app, f.updater, f.timers);
    expect(f.steps).toEqual(['quitAndInstall(true, true)']);
  });
});

// HOR-9412: install() was taken at its word. NsisUpdater's returns true once it has asked for the installer, before
// Windows has said whether it starts; its fallbacks (elevate.exe, shell.openPath) run after the app is gone, if ever.
// An installer that never started left nothing on screen, and the next launch offered the same update again. Now the
// app starts the installer itself (nsisInstall), and only a process that came up counts.
describe('starting the installer (HOR-9412)', () => {
  const installer = 'C:\\Users\\p\\AppData\\Local\\d2-survivors-updater\\pending\\D2-Survivors-20261214.1-win-x64-setup.exe';
  const elevate = 'C:\\Program Files\\D2 Survivors\\resources\\elevate.exe';
  const downloaded = (): NsisInstaller => ({ installerPath: installer, downloadedUpdateHelper: { packageFile: null, downloadedFileInfo: {} } });

  test('runs the downloaded installer silently, opening the new build after, as electron-updater would', () => {
    const calls: string[][] = [];
    const updater = downloaded();
    expect(nsisInstall(updater, elevate, (cmd, args) => (calls.push([cmd, ...args]), true))).toBe(true);
    expect(calls).toEqual([[installer, '--updated', '/S', '--force-run']]);
    // electron-updater's own install on quit stands down: one installer.
    expect(updater.quitAndInstallCalled).toBe(true);
  });

  test("an installer Windows refused to start (an antivirus, a missing file) says it failed, and elevate.exe isn't tried", () => {
    // elevate.exe nearly always comes up, then asks for an administrator itself: a declined prompt left nothing on screen.
    const calls: string[][] = [];
    expect(nsisInstall(downloaded(), elevate, (cmd, args) => (calls.push([cmd, ...args]), cmd === elevate))).toBe(false);
    expect(calls).toEqual([[installer, '--updated', '/S', '--force-run']]);
  });

  test('elevate.exe only where the download needs an admin, which our builds never say', () => {
    const calls: string[][] = [];
    const admin: NsisInstaller = { installerPath: installer, downloadedUpdateHelper: { packageFile: null, downloadedFileInfo: { isAdminRightsRequired: true } } };
    expect(nsisInstall(admin, elevate, (cmd, args) => (calls.push([cmd, ...args]), true))).toBe(true);
    expect(calls).toEqual([[elevate, installer, '--updated', '/S', '--force-run']]);
    // electron-builder marks a download as needing an admin only for a perMachine installer: ours asks from inside.
    const nsis = (JSON.parse(readFileSync('desktop/electron-builder.json', 'utf8')) as { nsis: { perMachine?: boolean; oneClick?: boolean } }).nsis;
    expect(nsis.perMachine).not.toBe(true);
    expect(nsis.oneClick).toBe(false);
  });

  test('no downloaded installer: nothing to start', () => {
    let asked = false;
    expect(nsisInstall({ installerPath: null }, elevate, () => (asked = true))).toBe(false);
    expect(asked).toBe(false);
  });

  test('a failed start never quits to nothing: the app opens again, at the quit or after a stuck one', () => {
    for (const stuck of [false, true]) {
      const f = fakes();
      f.updater.install = () => nsisInstall(downloaded(), elevate, () => false);
      restartToUpdate('win32', f.app, f.updater, f.timers);
      if (stuck) f.timeout();
      else f.quit();
      expect(f.steps).toContain('app.relaunch');
      expect(f.steps.indexOf('app.relaunch')).toBeGreaterThan(0);
    }
  });

  test("updates.ts hands restartToUpdate nsisInstall, not electron-updater's install", () => {
    const updates = readFileSync('desktop/updates.ts', 'utf8');
    expect(updates).toContain('nsisInstall(autoUpdater as unknown as NsisInstaller, elevatePath(), spawnDetached)');
  });
});

// Electron's main process can't run under Node: what it does is read as written.
describe('the desktop app on its way out (HOR-957)', () => {
  const updates = readFileSync('desktop/updates.ts', 'utf8');
  const main = readFileSync('desktop/main.ts', 'utf8');

  test('RESTART TO UPDATE goes through restartToUpdate, once', () => {
    const handler = updates.slice(updates.indexOf("ipcMain.handle('update:restart'"), updates.indexOf('if (!active) return;'));
    expect(handler).toContain('restartToUpdate(process.platform');
    expect(handler).not.toContain('quitAndInstall');
    expect(handler).toMatch(/if \(!ready \|\| restarting\) return;\s+restarting = true;/);
  });

  test('no game page loaded again and no relaunch once the app has begun to quit', () => {
    expect(main).toMatch(/app\.on\('before-quit', \(\) => \{\s+quitting = true;/);
    const gone = main.slice(main.indexOf("app.on('render-process-gone'"), main.indexOf('// The peaks'));
    expect(gone).toMatch(/if \(quitting \|\|/);
    expect(gone).toContain('if (!quitting && win && !win.isDestroyed()) playGame();');
    const backend = main.slice(main.indexOf('async function checkBackend('), main.indexOf('app.relaunch();'));
    // Before it waits on the GPU's facts and after: a quit may begin meanwhile.
    expect(backend.match(/quitting/g)?.length).toBeGreaterThanOrEqual(2);
    expect(backend.indexOf('if (quitting) return;')).toBeGreaterThan(backend.indexOf("await app.getGPUInfo('basic')"));
  });

  test('every extractor process, the setup screen front end\'s too, is stopped as the app quits', () => {
    expect(main).toMatch(/app\.on\('will-quit', \(\) => \{\s+for \(const child of workers\) stopWorker\(child\);/);
    const run = main.slice(main.indexOf('function runWorker('), main.indexOf('function prepare('));
    expect(run).toContain('workers.add(child);');
    expect(run).toContain('workers.delete(child);');
  });

  test("the save goes to disk again once the window has gone, with the page's last checkpoint, before the installer starts", () => {
    // The page's checkpoint as it closes isn't urgent (runSave.ts): the persister would wait seconds a quit never gives.
    expect(main).toContain("app.on('will-quit', () => persister.now());");
  });
});
