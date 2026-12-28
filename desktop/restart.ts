// RESTART TO UPDATE (HOR-957). electron-updater's quitAndInstall starts the installer first and only then quits the app:
// on Windows the installer then ran while the app was still up, its window, its game page and GPU processes and any
// extraction, and the installed version's own uninstaller, which moves the old files aside before the new ones go in,
// found some of them still in use and aborted. "Failed to uninstall old application files. Please try running the
// installer again.: 2" came up on the first try of every update, on a player's Windows 11, and a second try, with
// nothing of the old app left running, went in (desktop/installer.nsh).
//
// So on Windows the app quits first: its window closes (the page saves as it goes), the extractor stops (main.ts,
// will-quit), and the installer starts only at the quit's last step, Electron's 'quit', once no window is left. It is
// the install electron-updater runs on any quit with an update waiting (autoInstallOnAppQuit), but silent and opening
// the new build after, as RESTART TO UPDATE promises. A quit that never gets there starts it all the same after
// QUIT_TIMEOUT_MS, and the app goes. A Mac keeps quitAndInstall: Squirrel.Mac swaps the app only once it has exited.
//
// The installer is started here (nsisInstall), not by electron-updater's install() (HOR-9412). NsisUpdater's returns
// true once it has asked for the process, before Windows has said whether it starts, and its fallbacks (elevate.exe on
// EACCES, shell.openPath on ENOENT) run in a promise's catch, after the quit's last step, if ever. An installer an
// antivirus refused left nothing on screen, and the next launch offered the same update again. Node's spawn knows at
// once: a process that came up has its pid. Without one the app opens again (restartToUpdate's relaunch), its corner
// line saying the update didn't install. Not through elevate.exe, as electron-updater would: it nearly always comes up,
// then asks for an administrator itself, and a declined prompt or a refused installer left nothing on screen again. A
// per-machine install asks from inside the installer instead, which opens the old build if it's declined (installer.nsh).
import { spawn } from 'node:child_process';
import { join } from 'node:path';

/** The app, as the restart needs it: Electron's in main.ts's terms (updates.ts lends it). */
export interface RestartApp {
  quit(): void;
  exit(code: number): void;
  relaunch(): void;
  /** Electron's 'quit': every window closed, will-quit done, the process about to end. */
  onQuit(listener: () => void): void;
}

/**
 * electron-updater's autoUpdater, and on Windows `install`, which starts the installer there and then (nsisInstall):
 * whether it started.
 */
export interface RestartUpdater {
  autoInstallOnAppQuit: boolean;
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void;
  install?(isSilent?: boolean, isForceRunAfter?: boolean): boolean;
}

/** What nsisInstall reads of electron-updater's NsisUpdater (its installerPath is a protected getter). */
export interface NsisInstaller {
  installerPath?: string | null;
  installDirectory?: string;
  downloadedUpdateHelper?: { packageFile: string | null; downloadedFileInfo: { isAdminRightsRequired?: boolean } | null } | null;
  /** electron-updater's own guard against a second install: set, its quit handler starts none. */
  quitAndInstallCalled?: boolean;
}

/** Starts a program detached from the app, as electron-updater does: whether Windows gave it a process. */
export type Spawner = (command: string, args: string[]) => boolean;

export const spawnDetached: Spawner = (command, args) => {
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    // A failure is in pid already; the 'error' event that follows would otherwise throw.
    child.on('error', () => {});
    child.unref();
    return child.pid !== undefined;
  } catch {
    return false;
  }
};

/** electron-updater's elevate.exe, packed beside the app's resources by electron-builder. */
export const elevatePath = () => join(process.resourcesPath, 'elevate.exe');

/**
 * NsisUpdater.doInstall's start, silent and opening the new build after (--force-run), but saying whether the installer
 * really started. Through elevate.exe only where the download says it needs an admin (a perMachine build, which
 * electron-builder.json doesn't make): there, nothing else could start it.
 */
export function nsisInstall(updater: NsisInstaller, elevate: string, run: Spawner) {
  const installer = updater.installerPath;
  const info = updater.downloadedUpdateHelper?.downloadedFileInfo;
  if (!installer || !info) return false;
  updater.quitAndInstallCalled = true;
  const args = ['--updated', '/S', '--force-run'];
  if (updater.installDirectory) args.push(`/D=${updater.installDirectory}`);
  const packageFile = updater.downloadedUpdateHelper?.packageFile;
  if (packageFile) args.push(`--package-file=${packageFile}`);
  if (info.isAdminRightsRequired) return run(elevate, [installer, ...args]);
  return run(installer, args);
}

export interface RestartTimers {
  setTimeout(run: () => void, ms: number): unknown;
  clearTimeout(timer: unknown): void;
}

/** The longest the quit may take before the installer starts anyway and the app is made to go. */
export const QUIT_TIMEOUT_MS = 10_000;

const realTimers: RestartTimers = {
  setTimeout: (run, ms) => setTimeout(run, ms),
  clearTimeout: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
};

/** Quits the app and installs the downloaded update, silently, opening the new build after (see above). */
export function restartToUpdate(platform: string, app: RestartApp, updater: RestartUpdater, timers: RestartTimers = realTimers) {
  if (platform !== 'win32' || typeof updater.install !== 'function') {
    updater.quitAndInstall(true, true);
    return;
  }
  const install = updater.install.bind(updater);
  // Its own install on quit, if it heard the quit first, would start the installer without opening the new build.
  updater.autoInstallOnAppQuit = false;
  let tried = false;
  /** Starts the installer, once: whether it did. */
  const start = () => {
    if (tried) return null;
    tried = true;
    return install(true, true);
  };
  const timer = timers.setTimeout(() => {
    // The quit is stuck (a window that won't close): the installer closes what's left of the app, as it always could.
    if (start() === false) app.relaunch();
    app.exit(0);
  }, QUIT_TIMEOUT_MS);
  app.onQuit(() => {
    timers.clearTimeout(timer);
    // No installer started after all: the app opens again rather than leave the player with nothing.
    if (start() === false) app.relaunch();
  });
  app.quit();
}
