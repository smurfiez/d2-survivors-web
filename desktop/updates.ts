// The app keeps itself up to date (HOR-186) from d2s.smurfiez.com/download/, where deploy/deploy.sh puts each build's
// packages beside the latest-mac.yml / latest.yml / latest-linux.yml electron-builder writes for them (desktop/dist.ts).
// electron-updater reads that file as the app opens, again when its window comes back to the front (at most every 10
// minutes) and every 30 minutes (HOR-396), in the main process only and only in a packaged app (on Linux, an AppImage),
// and downloads a newer build in the background; the game page shows what it's doing in its bottom-left corner (src/game/frontend/updateStatus.ts) and
// offers RESTART TO UPDATE on its main menu, or the update goes in when the player quits. The Options' UPDATES line
// (desktop.json's checkForUpdates, on by default) turns the checks off.
//
// The game page stays offline (main.ts's stayOffline): the updater has its own session, electron-updater's, which may
// reach the feed's host and nothing else. Versions are the build numbers as semver (tools/build-id.ts), so
// 2026.1014.3 < 2026.1015.1.
//
// With each look it also reads the site's build.json, as the website's tabs do (src/game/frontend/webBuild.ts,
// HOR-3851): once a balance release replaced the build the app runs, its Terror runs stop counting on the leaderboard,
// and the waiting build's line says so (HOR-4054). An app left open across a balance release sent them unwarned.
//
// A look that stalls is cancelled and looked for again, later each time, and not at all after STALLS_PER_LAUNCH
// (updateWatchdog.ts, HOR-9412): then the line offers the installer to download by hand. So does an update whose
// installer gave up MANUAL_AFTER times (updateAttempt.ts), across launches till it's in, and no silent install runs as
// the app quits. The installer by hand: live's download page; the beta's folder has none, so the beta's installer itself.
import { basename } from 'node:path';
import { app, ipcMain, session, shell, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { autoUpdater, type AppUpdater } from 'electron-updater';
import { GenericProvider } from 'electron-updater/out/providers/GenericProvider';
import type { UpdateState, UpdateStatus } from '../src/setup/types.ts';
import { elevatePath, nsisInstall, restartToUpdate, spawnDetached, type NsisInstaller, type RestartUpdater } from './restart.ts';
import { MANUAL_AFTER, manualPage, type UpdateAttempt } from './updateAttempt.ts';
import { UpdateWatchdog, WATCH_MS, type WatchedUpdater } from './updateWatchdog.ts';
import { behindBalance, BUILD_FILE, servedBalance, servedChecks } from '../src/game/frontend/webBuild.ts';
import { forVersion, fromSemver } from '../tools/version.ts';
import { IDENTITY } from './identity.ts';

/** This app's feed: the live app's d2s.smurfiez.com/download/, the beta app's its own folder there (HOR-8709, identity.ts). */
const FEED = IDENTITY.feed;
/** How often a running app looks again. */
const EVERY_MS = 30 * 60 * 1000;
/** Coming back to the window looks again, unless the last look was this recent. */
const FOCUS_MS = 10 * 60 * 1000;
/** RESTART TO UPDATE's "Updating" line stays this long on the page before the app quits into the installer (HOR-1305). */
export const NOTICE_MS = 1000;

/**
 * The feed: d2s.smurfiez.com, or for testing the updater D2S_UPDATE_URL, but only on this machine (a local static
 * server with a made-up latest-mac.yml), so no setting can point a player's app at another host.
 */
function feed() {
  const test = process.env.D2S_UPDATE_URL;
  if (!test) return FEED;
  const url = new URL(test);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname)) throw new Error(`D2S_UPDATE_URL must be a local http:// URL, not ${test}`);
  return url.href.endsWith('/') ? url.href : `${url.href}/`;
}

/**
 * electron-updater's generic provider, but finding the installed build's blockmap by our file names, which carry the
 * build number (D2-Survivors-20261016.11-mac-arm64.zip) rather than the semver version it looks for (2026.1016.11):
 * a differential download needs that blockmap when it hasn't one of its own yet, from an update before.
 */
class BuildProvider extends GenericProvider {
  getBlockMapFiles(baseUrl: URL, oldVersion: string, newVersion: string, oldBaseUrl: string | null = null) {
    const [oldUrl, newUrl] = super.getBlockMapFiles(baseUrl, oldVersion, newVersion, oldBaseUrl) as URL[];
    const path = forVersion(newUrl.pathname, newVersion, oldVersion);
    return path ? [new URL(path, oldBaseUrl ?? newUrl), newUrl] : [oldUrl, newUrl];
  }
}

/** What main.ts lends the updater: the setting, and the game page to tell. */
export interface UpdateHost {
  enabled(): boolean;
  setEnabled(on: boolean): void;
  page(): WebContents | null;
  /** The game's save onto disk now (HOR-529): RESTART TO UPDATE starts the installer before the app has quit. */
  persist(): void;
  /** The build an update was last tried to and didn't install (HOR-1306, main.ts at launch), or null. */
  failed: string | null;
  /** How many times in a row that build didn't install (HOR-9412): from MANUAL_AFTER its line offers the installer. */
  failures: number;
  /** Writes down the update the app is quitting into, for the next launch to tell whether it went in. */
  attempted(attempt: UpdateAttempt): void;
}

/** What the updater is doing, for the corner's status line. */
let status: UpdateStatus = { kind: 'idle' };
/** The build downloaded and waiting for a restart (20261015.1), once there is one. */
let ready: string | null = null;
/** Its version, as electron-updater has it (2026.1015.1). */
let readyVersion: string | null = null;
/** The newest build's installer, as the feed names it (D2-Survivors-Beta-20261214.1-win-x64-setup.exe), once found. */
let offered: string | null = null;
/** Whether RESTART TO UPDATE has been pressed: the app is on its way out to the installer. */
let restarting = false;
/** The latest balance release the site's build.json names (20261027.1), once read (HOR-4054). */
let balance: string | null = null;
/** The release from which Terror runs need its build to rank (HOR-5971, build.json's `checks`), once read. */
let checks: string | null = null;

/** Where the player gets the installer by hand (updateAttempt.ts manualPage), or null: the beta's, before any was found. */
const manualLink = () => manualPage(FEED, IDENTITY.beta, offered);

/** Only the game page asks; the setup screen has no updates line. */
function fromGame(event: IpcMainInvokeEvent) {
  if (!event.senderFrame?.url.startsWith('app://game/')) throw new Error('Not the game page');
}

/** Seconds since the app's process started, for the console's timings. */
const sinceLaunch = () => `${process.uptime().toFixed(1)} s after launch`;

/** The downloaded installer's file name, on Windows (NsisUpdater's installerPath), to tell later whether it still runs. */
function installerName() {
  const path = (autoUpdater as unknown as { installerPath?: string | null }).installerPath;
  return path ? basename(path) : undefined;
}

/**
 * The updater as restartToUpdate takes it. On Windows the installer is started by restart.ts's nsisInstall, and only one
 * that came up counts (HOR-9412); a Mac keeps electron-updater's quitAndInstall, whose own install() stays its own.
 */
function restartUpdater(): RestartUpdater {
  return {
    get autoInstallOnAppQuit() {
      return autoUpdater.autoInstallOnAppQuit;
    },
    set autoInstallOnAppQuit(on) {
      autoUpdater.autoInstallOnAppQuit = on;
    },
    quitAndInstall: (silent, run) => autoUpdater.quitAndInstall(silent, run),
    ...(process.platform === 'win32' && { install: () => nsisInstall(autoUpdater as unknown as NsisInstaller, elevatePath(), spawnDetached) }),
  };
}

export function startUpdates(host: UpdateHost) {
  // Only a packaged app updates: a dev run has nothing to replace.
  const active = app.isPackaged;
  const tell = (next: UpdateStatus) => {
    status = next;
    const page = host.page();
    if (page && !page.isDestroyed()) page.send('update:status', status);
  };
  const attempt = () => {
    if (readyVersion) host.attempted({ version: readyVersion, installer: installerName(), at: Date.now() });
  };
  ipcMain.handle('update:state', (event): UpdateState => {
    fromGame(event);
    return { active, check: host.enabled(), ready, status };
  });
  ipcMain.handle('update:set-check', (event, on: unknown) => {
    fromGame(event);
    host.setEnabled(on === true);
    if (on === true && active) check();
  });
  ipcMain.handle('update:restart', (event) => {
    fromGame(event);
    // It didn't install MANUAL_AFTER times, or the download stalled again and again (HOR-9412): the installer by hand,
    // in the browser, rather than the same silent try.
    if ((status.kind === 'ready' || status.kind === 'error') && status.manual) {
      const page = manualLink();
      if (page) void shell.openExternal(page);
      return;
    }
    // Quits, swaps the app for the new one and opens it again (restart.ts): on Windows the installer runs silently,
    // without its wizard, and only once the app has quit (HOR-957). Once: a second click while it quits would start a
    // second installer.
    if (!ready || restarting) return;
    restarting = true;
    host.persist();
    attempt();
    // The installer shows nothing until it starts, and the window goes first: the page says it's updating meanwhile
    // (HOR-1305), and the installer's own notice takes over (desktop/installer.nsh).
    tell({ kind: 'installing', at: Date.now() });
    setTimeout(() => {
      restartToUpdate(process.platform, { quit: () => app.quit(), exit: (code) => app.exit(code), relaunch: () => app.relaunch(), onQuit: (listener) => app.once('quit', listener) }, restartUpdater());
    }, NOTICE_MS);
  });
  if (!active) return;

  // A build waiting as the app quits goes in then (autoInstallOnAppQuit, but not on a quit with an error's code, as
  // electron-updater's own handler): written down too, so a launch after an installer that gave up says so.
  app.on('quit', (_event, exitCode) => {
    if (ready && !restarting && exitCode === 0 && autoUpdater.autoInstallOnAppQuit) attempt();
  });

  const url = feed();
  // Its notes on the app's console, a failure's first line only (a 404's page and the stack say nothing more).
  const line = (message: unknown) => `[update] ${String(message).split('\n')[0]}`;
  autoUpdater.logger = { info: (m: unknown) => console.log(line(m)), warn: (m: unknown) => console.warn(line(m)), error: (m: unknown) => console.warn(line(m)) };
  autoUpdater.setFeedURL({ provider: 'custom', url, updateProvider: BuildProvider } as Parameters<AppUpdater['setFeedURL']>[0]);
  autoUpdater.autoDownload = true;
  // Not now? It goes in as the app quits.
  autoUpdater.autoInstallOnAppQuit = true;
  // Only the blocks that changed come down, when the server has the new package's blockmap and the app has the one it
  // runs (kept from its last update, or the server's): electron-updater falls back to the whole file otherwise.
  autoUpdater.disableDifferentialDownload = false;
  // The updater's own session (electron-updater's partition) reaches the feed's host and no other.
  const origin = new URL(url).origin;
  session.fromPartition('electron-updater', { cache: false }).webRequest.onBeforeRequest((details, callback) => {
    const allowed = details.url.startsWith(`${origin}/`);
    if (!allowed) console.warn(`[update] blocked ${details.url}`);
    callback({ cancel: !allowed });
  });
  // A look that hears nothing for STALL_MS is cancelled, and looked for again after a wait that doubles each time; after
  // STALLS_PER_LAUNCH, never this launch: the line offers the installer to download by hand (HOR-9412).
  const watchdog = new UpdateWatchdog(autoUpdater as unknown as WatchedUpdater, (wait) => {
    if (watchdog.gaveUp) {
      console.warn(`[update] no word from the update server, ${watchdog.stalls} times: no more looks this launch`);
      tell({ kind: 'error', at: Date.now(), ...(manualLink() !== null && { manual: true }) });
      return;
    }
    console.warn(`[update] no word from the update server for minutes: looking again in ${Math.round(wait / 60_000)} min`);
    tell({ kind: 'error', at: Date.now() });
    setTimeout(check, wait);
  });
  // The logger has said what went wrong; without a listener the emitter would throw. A failed download looks again
  // at the next check.
  autoUpdater.on('error', () => {
    watchdog.idle();
    if (!ready && !watchdog.gaveUp) tell({ kind: 'error', at: Date.now() });
  });
  // A download cancelled (a stall, or a dropped check's that came back late) says nothing else: the line mustn't stay on
  // "Downloading update" (HOR-9412).
  autoUpdater.on('update-cancelled', () => {
    if (!ready && !watchdog.busy) tell({ kind: 'error', at: Date.now(), ...(watchdog.gaveUp && manualLink() !== null && { manual: true }) });
  });
  autoUpdater.on('checking-for-update', () => {
    watchdog.heard(Date.now());
    tell({ kind: 'checking', at: Date.now() });
  });
  autoUpdater.on('update-not-available', () => {
    watchdog.idle();
    tell({ kind: 'current', at: Date.now() });
  });
  autoUpdater.on('update-available', (info) => {
    watchdog.heard(Date.now());
    offered = info.files[0]?.url ?? null;
    console.log(`[update] build ${fromSemver(info.version) ?? info.version} found ${sinceLaunch()}`);
    tell({ kind: 'downloading', percent: 0, at: Date.now() });
  });
  autoUpdater.on('download-progress', (progress) => {
    watchdog.heard(Date.now());
    // Whole percents only: the page hears of each step once.
    const percent = Math.min(100, Math.floor(progress.percent));
    if (status.kind === 'downloading' && status.percent === percent) return;
    tell({ kind: 'downloading', percent, at: status.kind === 'downloading' ? status.at : Date.now() });
  });
  autoUpdater.on('update-downloaded', (info) => {
    watchdog.idle();
    ready = fromSemver(info.version) ?? info.version;
    readyVersion = info.version;
    console.log(`[update] build ${ready} downloaded, ${sinceLaunch()}`);
    // The build whose installer gave up last time (HOR-1306): its line says so, and offers it again; MANUAL_AFTER times,
    // the installer to run by hand (HOR-9412), and no silent install as the app quits.
    const manual = ready === host.failed && host.failures >= MANUAL_AFTER;
    if (manual) autoUpdater.autoInstallOnAppQuit = false;
    tell({ kind: 'ready', build: ready, at: Date.now(), ...(ready === host.failed ? { retry: true } : {}), ...(manual && { manual: true }), ...(stale() && { stale: true }), ...(unranked() && { unranked: true }) });
  });

  /** The build this app runs (20261027.1). */
  const running = fromSemver(app.getVersion()) ?? app.getVersion();
  /** Whether a balance release replaced it: its Terror runs stop counting (src/leaderboard/legit.ts terrorBuildFits). */
  const stale = () => behindBalance(running, balance);
  /** Whether a release Terror runs need to rank replaced it (HOR-5971): its runs are kept, never ranked, till it restarts. */
  const unranked = () => !stale() && behindBalance(running, checks);
  /** The site's build.json, beside the feed's folder (download/), on the host the updater's session may reach. */
  const buildFile = new URL(`../${BUILD_FILE}`, url).href;
  /** Reads build.json's balance release; a build already waiting says so at once. Offline, it tries at the next look. */
  async function askBalance() {
    try {
      const response = await session.fromPartition('electron-updater', { cache: false }).fetch(buildFile, { signal: AbortSignal.timeout(15_000) });
      const json: unknown = response.ok ? await response.json() : null;
      const next = servedBalance(json);
      const needs = servedChecks(json);
      if ((!next || next === balance) && (!needs || needs === checks)) return;
      if (next) balance = next;
      if (needs) checks = needs;
      if (stale()) console.log(`[update] balance release ${balance} replaced build ${running}: its Terror runs stop counting`);
      if (status.kind === 'ready' && (!!status.stale !== stale() || !!status.unranked !== unranked())) {
        const { stale: _was, unranked: _un, ...rest } = status;
        tell({ ...rest, ...(stale() && { stale: true }), ...(unranked() && { unranked: true }) });
      }
    } catch {
      // Offline, or the site's down: the next look tries again.
    }
  }

  /** When the last check began. */
  let looked = 0;
  function check() {
    if (!host.enabled()) return;
    looked = Date.now();
    // The balance release at every look, a build waiting or not: one may come out after it downloaded (HOR-4054). Not
    // the beta app's (HOR-8709): it plays the beta's server, and live's balance releases say nothing of its runs.
    if (IDENTITY.readsBuildFile) void askBalance();
    // One waiting is enough: the next launch looks again. One check or download at a time, till it stalls (watchdog).
    // Not during a stall's backoff, and never after STALLS_PER_LAUNCH (watchdog.mayLook).
    if (ready || watchdog.busy || !watchdog.mayLook(Date.now()) || status.kind === 'checking' || status.kind === 'downloading') return;
    void watchdog.check(Date.now());
  }
  // At once: the window is still opening, and the feed is a few hundred bytes.
  check();
  setInterval(check, EVERY_MS);
  setInterval(() => watchdog.tick(Date.now()), WATCH_MS);
  app.on('browser-window-focus', () => {
    if (Date.now() - looked >= FOCUS_MS) check();
  });
}
