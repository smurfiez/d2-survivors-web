// D2 Survivors as a desktop app (Electron's main process). The app ships only our code: the built game and the
// extractor. On first launch the player points it at their own Diablo II + Lord of Destruction, and the extractor
// copies the art and sound out of its MPQs into the app's data folder (userData/d2), as fan ports like OpenDiablo2
// and DevilutionX do. From then on the game plays offline from there. An update that changes how any part of those
// files is extracted (HOR-219, parts.ts), or a data folder that lost files, extracts them all again from the same
// install, on its own (HOR-867, HOR-8391). Only a remembered install that's gone, or is no longer one, brings back the
// setup screen.
//
//   app://game/...     the built game (desktop/dist/web, inside the app), with /d2/... served from userData/d2, and
//                      the wiki (app://game/wiki/, HOR-8613), in a window of its own (openWiki, wiki.ts)
//   app://setup/...    the first-launch screen (desktop/dist/setup), with /d2/... D2's front-end art once it has
//                      been read from the player's install (setupArt())
//
// Dev and test switches (environment): D2S_USER_DATA puts the data folder elsewhere, D2S_QUERY adds a query to the
// game's URL (camp&perf: the page reads none of config.ts's dev knobs on app://, HOR-8172), D2S_INSTALL is tried first when looking for Diablo II,
// D2S_NO_DETECT=1 looks nowhere (to see the screen shown before any install is known), D2S_PICK=<folder>
// answers the folder dialog with that folder, and D2S_UPDATE_URL=http://127.0.0.1:<port>/ reads updates from a local
// server instead of d2s.smurfiez.com (updates.ts; a packaged app only).
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { setPriority } from 'node:os';
import { basename, extname, join, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, screen, session, shell, utilityProcess, type IpcMainInvokeEvent, type MenuItemConstructorOptions } from 'electron';
import { CLASSIC_MPQS } from '../tools/install-check.ts';
import { describeInstall, findInstallDir, installKind, unopenedArchive } from '../tools/install.ts';
import { errorDetail } from '../tools/read-retry.ts';
import { fromSemver } from '../tools/version.ts';
import type { DesktopFacts, ErrorDetail, InstallCheck, Progress, SetupReason, SetupState, StepState } from '../src/setup/types.ts';
import { angleSwitch, DEFAULT as DEFAULT_ANGLE, describeAngle, fallBack, startSetting, type AngleFallback, type FeatureStatus } from './angle.ts';
import { blocklistStep, describeBlocklist, ignoresBlocklist, SWITCH as BLOCKLIST_SWITCH, type BlocklistSetting } from './gpuBlocklist.ts';
import { checkData, extractionPlan, fingerprintsOf, frontEndCurrent, launchPlan, resumedStates, resumedTimings, resumePlan, stampAfter, wholeManifest, type DataCheck, type PartsFile, type Stamp } from '../tools/extract/parts.ts';
import { chooseInstall } from './installChoice.ts';
import { linuxCandidates, prefixDrives } from './linuxInstalls.ts';
import { PageCrashes } from './pageGone.ts';
import { debugSwitch, devToolsAllowed, ownDataFolder } from './devTools.ts';
import { permissionAllowed } from './permissions.ts';
import { rememberFullScreen, startsFullScreen } from './fullScreen.ts';
import { followThrottling } from './throttling.ts';
import { SaveCopy } from './saveCopy.ts';
import { GraveFile } from './graves.ts';
import { FONT_EXTENSIONS, FONT_WORDS, FontRefused, forgetFont, keepFont, menuLang, readKeptFont, type KeptFont } from './playerFont.ts';
import { DRIVE_CODES, DRIVE_UNREADABLE, extractorStopped, otherDiablo } from '../src/setup/failure.ts';
import { extractionBytes, roomFor } from './space.ts';
import { errorSummary, takeOverErrors } from './mainErrors.ts';
import { isRetired, nodeRecoverIo, OpenReads, recoverData, removeTree, removeTreeRetrying, swapIn } from './swap.ts';
import { startReports } from './report.ts';
import { startOnline } from './online.ts';
import { startReplays, type ReplayState } from './replays.ts';
import { appCheck, asarCheck, asarIntegrity, describeAsar } from './asarIntegrity.ts';
import originalFs from 'original-fs';
import { startUpdates } from './updates.ts';
import { dataPath, IDENTITY } from './identity.ts';
import { wikiRoute } from './wiki.ts';
import { attemptOutcome, failuresAtLaunch, installerRunning, openedByInstaller, type LaunchFailures, type UpdateAttempt, type UpdateFailures } from './updateAttempt.ts';

// StormLib's handlers out, the app's in (HOR-3175, mainErrors.ts): a slip in the main process said in a box, never
// the app closing with no word. Each message once: one that repeats would bury the window in boxes.
const errorsShown = new Set<string>();
takeOverErrors(process, {
  exception: (error) => {
    console.error('Uncaught in the main process:', error);
    const summary = errorSummary(error);
    if (errorsShown.has(summary) || !app.isReady()) return;
    errorsShown.add(summary);
    dialog.showErrorBox('D2 Survivors: something went wrong', `${summary}\n\nThe app goes on. If something no longer works, close it and open it again, and send a REPORT.`);
  },
  rejection: (reason) => console.warn('Unhandled rejection in the main process:', reason),
});

// The live app or the Windows beta app (HOR-8709, identity.ts): the beta's name, and its own data folder, so its saves,
// settings, extraction and online session are never the live app's, installed beside it.
app.setName(IDENTITY.productName);
// The app's own data folders, before D2S_USER_DATA moves it: a packaged app on one of them takes no remote debugging
// (HOR-9450, devTools.ts).
const ownFolders = [app.getPath('userData'), join(app.getPath('appData'), IDENTITY.dataFolder)];
if (process.env.D2S_USER_DATA) app.setPath('userData', resolve(process.env.D2S_USER_DATA));
const betaData = dataPath(IDENTITY, app.getPath('appData'), process.env.D2S_USER_DATA);
if (betaData) app.setPath('userData', betaData);
// After a GPU reset Chromium blocks WebGL for the page's origin (app://) instead of giving its context back, which
// leaves the game's canvas black until the app restarts (HOR-197): the game asks for its context back and restores
// it (src/game/display.ts), so let it.
app.disableDomainBlockingFor3DAPIs();
// A laptop with two GPUs draws on the faster one (HOR-306). Chromium's GPU process picks one GPU for every page at
// startup, so WebGL's powerPreference (src/main.ts) alone doesn't choose it on Windows; and Windows gives an app it
// doesn't know the power-saving one. Hardware acceleration stays on, and frames at the display's refresh: nothing here
// turns either off. ANGLE draws on Metal on a Mac and on Direct3D 11 on 12 on Windows (HOR-727, ANGLE below).
app.commandLine.appendSwitch('force_high_performance_gpu');

/** What the build step wrote: desktop/dist inside the repo in dev, inside app.asar when packaged. */
const BUILT = join(app.getAppPath(), 'desktop', 'dist');
const WEB = join(BUILT, 'web');
const SETUP = join(BUILT, 'setup');
const WORKER = join(BUILT, 'extract-worker.cjs');
/** The extraction's parts and their fingerprints, as the build measured them (build.ts, parts.ts). */
const PARTS = join(BUILT, 'extract-parts.json');

const USER = app.getPath('userData');
/** The extracted game files: what public/d2 is to the website. */
const DATA = join(USER, 'd2');
/** An extraction in progress goes here and replaces DATA only once it has finished, so a stopped one breaks nothing. */
const STAGING = join(USER, 'd2-extracting');
const RETIRED = join(USER, 'd2-old');
/** What the app:// server is streaming from DATA, closed while DATA is renamed (swap.ts OpenReads, HOR-3580). */
const dataReads = new OpenReads();
/**
 * The setup screen's own extraction: only D2's fonts and front-end art (FRONT_END_STEPS), read from the install in
 * seconds so the rest of setup can look like Diablo II. Removed once the game runs, which has DATA.
 */
const SETUP_ART = join(USER, 'd2-setup');
const SETTINGS = join(USER, 'desktop.json');
/** The player's own font's copy (HOR-9234, playerFont.ts): File > Font's file, the one font kept there. */
const FONTS = join(USER, 'font');
const STAMP = 'desktop-stamp.json';

// WebGL through ANGLE's Direct3D 11 on 12 on Windows (HOR-727, angle.ts): on Direct3D 11, Chromium's default, the GPU
// process's memory grows for as long as a run is in play, to gigabytes, and the frames go with it. Back to the
// default where D3D11on12 can't start (checkBackend), till the next version tries it again (HOR-3356).
const ANGLE_SETTING = startSetting(settings().angle, settings().angleFallback, app.getVersion());
const ANGLE = angleSwitch(process.platform, process.env.D2S_ANGLE, ANGLE_SETTING);
if (ANGLE) app.commandLine.appendSwitch('use-angle', ANGLE);
// A Mac whose GPU Chromium's blocklist leaves off draws past it (HOR-9279, gpuBlocklist.ts): tried once a version where
// WebGL is off with no GPU process gone (checkBackend), kept where it then draws on the GPU.
const BLOCKLIST = ignoresBlocklist(process.platform, process.env.D2S_GPU_BLOCKLIST, settings().gpuBlocklist, app.getVersion());
if (BLOCKLIST) app.commandLine.appendSwitch(BLOCKLIST_SWITCH);

// The MPQs the extractor reads (tools/mpq.ts, tools/install.ts). Base game and expansion are needed; music and speech are not.
const { base: BASE_MPQS, expansion: LOD_MPQS, patch: PATCH_MPQS, optional: OPTIONAL_MPQS } = CLASSIC_MPQS;

// app:// behaves like https: its own origin (so localStorage, the save file, lives in userData), fetch, and streamed
// media (music plays through <audio>, which asks for byte ranges).
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);

let win: BrowserWindow | null = null;
/** The wiki's window (HOR-8613), while it's open. */
let wikiWin: BrowserWindow | null = null;
let worker: Electron.UtilityProcess | null = null;
/** Every extractor process running: the full extraction's (worker) and the setup screen's front end's. */
const workers = new Set<Electron.UtilityProcess>();
/**
 * Whether the app has begun to quit. From then on nothing brings back what goes (HOR-957): no game page loaded again
 * after its renderer, no relaunch after the GPU's process. An update's installer runs as the app quits (restart.ts), and
 * the installed version's uninstaller fails on any file of the app still open.
 */
let quitting = false;
/** Whether an extraction is under way, till its worker has gone. */
let extracting = false;
/** Counts extract()'s runs, so a cancelled run's clearing that wakes late knows a newer run took over (HOR-8574). */
let extractRun = 0;
/** Stops the full extraction, while it runs. */
let cancelExtraction: (() => Promise<void>) | null = null;
/** The setup screen's front-end extraction, while it runs. */
let preparing: Promise<boolean> | null = null;
let setupReason: SetupReason = 'first';

// The update the app last quit into (updateAttempt.ts, HOR-1306): in, or the installer gave up and this is the old build
// again, whose corner line then says so (updates.ts). A launch of the old build while that installer still runs is a
// player opening it mid-install, over the files being replaced (HOR-1305): it goes at once, and the installer opens the
// new build when it's done. Not one the installer opened itself, as it does while it's still quitting.
let updateFailed: string | null = null;
/** How many times in a row that build didn't install (HOR-9412): from MANUAL_AFTER, its line offers the installer. */
let updateFailures = 0;
let launchFailures: LaunchFailures | undefined;
const lastAttempt = settings().updateAttempt;
if (lastAttempt) {
  const outcome = attemptOutcome(lastAttempt, app.getVersion(), {
    fromInstaller: openedByInstaller(process.argv),
    installerRunning: () => installerRunning(lastAttempt.installer),
  });
  if (outcome === 'installing') {
    console.warn('[update] the installer is still running: this launch goes');
    app.exit(0);
  } else {
    saveSettings({ updateAttempt: undefined });
    if (outcome === 'failed') console.warn(`[update] build ${fromSemver(lastAttempt.version) ?? lastAttempt.version} didn't install`);
    launchFailures = failuresAtLaunch(settings().updateFailures, app.getVersion(), { outcome, version: lastAttempt.version });
  }
}
// With no attempt to read too: a build whose line offers the installer (manual) never quits into one (HOR-9412).
launchFailures ??= failuresAtLaunch(settings().updateFailures, app.getVersion(), null);
if (launchFailures.record !== settings().updateFailures) saveSettings({ updateFailures: launchFailures.record });
if (launchFailures.failed) {
  updateFailed = fromSemver(launchFailures.failed) ?? launchFailures.failed;
  updateFailures = launchFailures.count;
  console.warn(`[update] build ${updateFailed} didn't install, ${updateFailures} time${updateFailures === 1 ? '' : 's'} in a row`);
}

// A packaged app started with a remote-debugging switch quits before any window (HOR-9450, devTools.ts): it would open
// the page to a console from outside, where a script drives the game. Not on a data folder of its own: the perf tools'.
// Node's inspector is shut by the fuses (electron-builder.json `electronFuses`).
const debugging = debugSwitch(app.isPackaged, (name) => app.commandLine.hasSwitch(name), ownDataFolder(process.env.D2S_USER_DATA && resolve(process.env.D2S_USER_DATA), ownFolders, process.platform !== 'linux'));
if (debugging) {
  console.warn(`[devtools] started with --${debugging}: a packaged app has no debugger, quitting`);
  app.exit(0);
}

// One window, one extraction: a second launch only brings the first to the front.
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => {
  if (win?.isMinimized()) win.restore();
  win?.focus();
});
app.on('window-all-closed', () => app.quit());
// Every extractor goes with the app (the setup screen's front end's too), before the update's installer starts at the
// quit's last step (restart.ts): it would hold the app's own files.
app.on('will-quit', () => {
  for (const child of workers) stopWorker(child);
});

// The game's save to disk as it's written (HOR-529, persist.ts): Chromium alone has it there a minute or more behind,
// and an app ended uncleanly came back with that older save. As the app begins to quit it goes too, and again once its
// window has gone, with what the page wrote as it closed (a run's checkpoint, not urgent): the update's installer
// starts right after (restart.ts), and closes whatever it still finds of the app.
// The save's copy outside Chromium goes with it (HOR-2418, saveCopy.ts): the page sends the save it wrote, and reads the
// copy back when localStorage comes up with none.
const saveCopy = new SaveCopy(join(USER, 'save'));
let lastFlush = -Infinity;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
const persister = {
  now() {
    if (flushTimer !== null) clearTimeout(flushTimer);
    flushTimer = null;
    lastFlush = Date.now();
    saveCopy.write();
    if (app.isReady()) session.defaultSession.flushStorageData();
  },
  request(urgent: boolean) {
    const wait = lastFlush + 3000 - Date.now();
    if (urgent || wait <= 0) this.now();
    else if (flushTimer === null) flushTimer = setTimeout(() => persister.now(), wait);
  },
};
ipcMain.on('app:persist', (event, urgent: unknown, text: unknown) => {
  if (!event.senderFrame?.url.startsWith('app://game/')) return;
  if (typeof text === 'string') saveCopy.hold(text);
  persister.request(urgent === true);
});
ipcMain.on('app:save-copy', (event) => {
  event.returnValue = event.senderFrame?.url.startsWith('app://game/') ? saveCopy.read() : null;
});
// Both copies, the last first, for the game to play one with progress (HOR-7269).
ipcMain.on('app:save-copies', (event) => {
  event.returnValue = event.senderFrame?.url.startsWith('app://game/') ? saveCopy.copies() : [];
});
// The computer's regional format, which a page can't read (HOR-9160): numbers take its decimal and thousands marks.
ipcMain.on('app:system-locale', (event) => {
  try {
    event.returnValue = app.getSystemLocale() || null;
  } catch {
    event.returnValue = null;
  }
});
// The player's own font (HOR-9234, playerFont.ts): the game page reads it as it loads its fonts.
ipcMain.handle('app:font', (event) => (event.senderFrame?.url.startsWith('app://game/') ? readKeptFont(settings().font, FONTS) : null));
// A file that passed keepFont's check but that Chromium's font checks refused (AppleGothic.ttf, 7 Dec): the page drew
// D2's font; the app says why and makes D2's the choice again.
ipcMain.on('app:font-failed', (event) => {
  if (!event.senderFrame?.url.startsWith('app://game/') || !settings().font) return;
  forgetFont(FONTS);
  saveSettings({ font: undefined });
  Menu.setApplicationMenu(menu());
  const words = fontWords();
  const message = { type: 'warning' as const, message: words.refused, detail: words.why.content };
  void (win ? dialog.showMessageBox(win, message) : dialog.showMessageBox(message));
});
// Hardcore's graves and generation outside Chromium (HOR-3539, graves.ts): read as its save loads, written at once.
const graveFile = new GraveFile(join(USER, 'hc'));
ipcMain.on('app:graves', (event) => {
  event.returnValue = event.senderFrame?.url.startsWith('app://game/') ? graveFile.read() : null;
});
ipcMain.on('app:keep-graves', (event, text: unknown) => {
  event.returnValue = event.senderFrame?.url.startsWith('app://game/') && typeof text === 'string' ? graveFile.write(text) : false;
});
app.on('before-quit', () => {
  quitting = true;
  persister.now();
});
app.on('will-quit', () => persister.now());

// No window opens another unless its own handler says so (HOR-9113): the game's and the wiki's set theirs as they're
// made, after this default; a window without one (Turnstile's, online.ts) opens none.
app.on('web-contents-created', (_event, contents) => contents.setWindowOpenHandler(() => ({ action: 'deny' })));

app.whenReady().then(() => {
  // A swap stopped half way, with no DATA, is finished first (swap.ts recoverData, HOR-8526); then a stopped
  // extraction's leftovers, and every old data folder a swap set aside (swap.ts retireTo, HOR-3580), unless one that
  // could be the game files is still held where it is.
  const recovered = recoverData({ staging: STAGING, data: DATA, retired: RETIRED }, nodeRecoverIo(STAMP));
  if (recovered.restored) console.warn(`A swap had stopped half way: ${recovered.restored} put back as the game files`);
  if (recovered.clean) {
    removeQuietly(STAGING);
    for (const name of readdirQuietly(USER)) if (isRetired(name, basename(RETIRED))) removeQuietly(join(USER, name));
  }
  protocol.handle('app', serve);
  stayOffline();
  guardPermissions();
  watchProcesses();
  Menu.setApplicationMenu(menu());
  app.setAboutPanelOptions({
    applicationName: 'D2 Survivors',
    credits: 'Unofficial, non-commercial fan project. Not affiliated with or endorsed by Blizzard Entertainment. Plays with your own Diablo II files.',
  });
  if (process.platform === 'darwin' && !app.isPackaged) app.dock?.setIcon(join(WEB, 'icon-512.png'));
  createWindow();
  startUpdates({
    enabled: () => settings().checkForUpdates !== false,
    setEnabled: (on) => saveSettings({ checkForUpdates: on }),
    page: () => (win?.webContents.getURL().startsWith('app://game/') ? win.webContents : null),
    persist: () => persister.now(),
    failed: updateFailed,
    failures: updateFailures,
    attempted: (attempt) => saveSettings({ updateAttempt: attempt }),
  });
  // REPORT's way out (HOR-510): the main process posts the page's report to the website.
  startReports();
  // PLAY ONLINE's (HOR-7088): the online server's calls with the app's bearer token, and Turnstile's window.
  const online = startOnline(() => win, DATA);
  // Other players' runs checked in the background while the app is open (HOR-8447, replays.ts): the page says whether
  // GAME OPTIONS' line is on, whether a run is being played and how its frames keep up; the replay kit sits beside the
  // app (kit.ts), and other builds' kits, fetched for their runs, in the app's data (replayKits.ts), never beside d2/.
  const replays = startReplays({
    send: online.send,
    bytes: online.bytes,
    kit: app.isPackaged ? join(process.resourcesPath, 'replay-kit') : join(BUILT, 'replay-kit'),
    kits: join(USER, 'replay-kits'),
    d2: DATA,
    // Whether this is our app (HOR-9107): another app's copy is leased nothing, and the server stops it.
    app: () => integrity.latest()?.state ?? null,
  });
  ipcMain.on('app:replays', (event, state: unknown) => {
    if (!event.senderFrame?.url.startsWith('app://game/')) return;
    const s = state as Partial<ReplayState> | null;
    if (!s || typeof s !== 'object') return;
    replays.state({ on: s.on === true, free: s.free === true, server: typeof s.server === 'string' ? s.server : null, build: typeof s.build === 'string' ? s.build : '', frameP95: typeof s.frameP95 === 'number' && Number.isFinite(s.frameP95) ? s.frameP95 : null });
  });
  app.on('will-quit', () => replays.close());
  // The main menu's EXIT (HOR-526, the desktop app's alone since HOR-7714) quits, as File > Quit does: the window
  // closes, and its pagehide saves first.
  ipcMain.handle('app:quit', (event) => {
    if (!event.senderFrame?.url.startsWith('app://game/')) throw new Error('Not the game page');
    app.quit();
  });
  // RE-EXTRACT on online play's refusal of game files it has no simulation for (HOR-8373): the menu's Re-extract game
  // files, its setup screen and extraction as they are.
  ipcMain.handle('app:reextract', (event) => {
    if (!event.senderFrame?.url.startsWith('app://game/')) throw new Error('Not the game page');
    openSetup('reextract');
  });
  // VIDEO OPTIONS' FULL SCREEN (HOR-4486): the game page reads and flips the window's full screen, which
  // rememberFullScreen then saves as F11's.
  ipcMain.handle('app:full-screen', (event) => {
    if (!event.senderFrame?.url.startsWith('app://game/')) throw new Error('Not the game page');
    return win?.isFullScreen() ?? false;
  });
  ipcMain.handle('app:set-full-screen', (event, on: unknown) => {
    if (!event.senderFrame?.url.startsWith('app://game/')) throw new Error('Not the game page');
    win?.setFullScreen(on === true);
  });
  const data = dataState();
  if (data.state === 'ok') playGame();
  else if (!refreshFiles(data)) openSetup(data.state);
});

function createWindow() {
  // D2's 4:3, as big as the screen comfortably takes.
  const { height } = screen.getPrimaryDisplay().workAreaSize;
  const h = Math.max(600, Math.min(960, Math.round(height * 0.9)));
  win = new BrowserWindow({
    width: Math.round((h * 4) / 3),
    height: h,
    minWidth: 800,
    minHeight: 600,
    // The sizes are the page's, without the title bar: 4:3 exactly, so D2's 800×600 screens fill it.
    useContentSize: true,
    // As the player last left it (HOR-2294).
    fullscreen: startsFullScreen(settings()),
    title: 'D2 Survivors',
    backgroundColor: '#000000',
    // Windows wants its .ico (every size from 16 px, for the title bar and the taskbar); elsewhere our PNG.
    icon: process.platform === 'win32' ? join(BUILT, 'icon.ico') : join(WEB, 'icon-512.png'),
    show: false,
    webPreferences: {
      preload: join(BUILT, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      // The title music starts with the title screen, as in D2.
      autoplayPolicy: 'no-user-gesture-required',
      // Timers and frames at full pace whenever the window is on screen, focused or not, and when Windows wrongly
      // takes it for covered (HOR-306). Minimized or hidden, it's throttled again below.
      backgroundThrottling: false,
      // No DevTools in a packaged app (HOR-9450): its console is where a pasted script drives the game.
      devTools: devToolsAllowed(app.isPackaged),
    },
  });
  // With throttling off the page would stay "visible" when minimized, drawing every frame and playing on: throttled
  // there, it goes hidden, so the run pauses (Game.ts, visibilitychange) and the frames stop (throttling.ts).
  followThrottling(win, (on) => win?.webContents.setBackgroundThrottling(on));
  win.once('ready-to-show', () => win?.show());
  // A Mac's window closed in full screen (its red button, Cmd+W) leaves full screen on its way out, before before-quit.
  let closing = false;
  win.on('close', () => void (closing = true));
  rememberFullScreen(win, (fullScreen) => saveSettings({ fullScreen }), () => quitting || closing);
  // The page's FULL SCREEN line (HOR-4486) follows F11 and the View menu.
  win.on('enter-full-screen', () => win?.webContents.send('app:full-screen', true));
  win.on('leave-full-screen', () => win?.webContents.send('app:full-screen', false));
  // Links (WEBSITE, DISCORD, X) open in the player's browser; the window itself only ever shows app:// pages. WIKI
  // (HOR-8613) opens the app's own wiki in its window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    else if (wikiRoute(url).to === 'wiki') openWiki(url);
    return { action: 'deny' };
  });
  // By a page's load the GPU process has started on the backend asked for, or failed to (angle.ts).
  win.webContents.on('did-finish-load', () => void checkBackend(true));
  // Each page here is opened by loadURL and none has a page before it to go back to: a mouse's back button on the game
  // took it back to the setup screen it came from after an update, and the run with it (HOR-1113). The game page
  // cancels the side buttons itself too (input.ts).
  win.webContents.on('did-finish-load', () => win?.webContents.navigationHistory.clear());
  win.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith('app://')) return;
    event.preventDefault();
    if (/^https?:/.test(url)) void shell.openExternal(url);
  });
  win.on('closed', () => {
    win = null;
    // The wiki goes with the game: on its own it would keep the app open.
    wikiWin?.close();
  });
}

/**
 * The wiki's window (HOR-8613): the wiki's pages built into the app, opened at `url` by the main menu's WIKI, beside the
 * game's window and apart from it, so it can stay open on the side while the game plays. Open already, it comes to
 * the front where the player left it. It shows the wiki's pages alone; every other link goes to the browser (wiki.ts).
 */
function openWiki(url: string) {
  if (wikiWin) {
    if (wikiWin.isMinimized()) wikiWin.restore();
    wikiWin.show();
    wikiWin.focus();
    return;
  }
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  wikiWin = new BrowserWindow({
    width: Math.min(1200, Math.round(width * 0.8)),
    height: Math.min(900, Math.round(height * 0.85)),
    minWidth: 480,
    minHeight: 400,
    title: 'D2 Survivors Wiki',
    backgroundColor: '#060403',
    icon: process.platform === 'win32' ? join(BUILT, 'icon.ico') : join(WEB, 'icon-512.png'),
    show: false,
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, devTools: devToolsAllowed(app.isPackaged) },
  });
  const contents = wikiWin.webContents;
  const away = (to: string) => {
    const route = wikiRoute(to);
    if (route.to === 'browser') void shell.openExternal(route.url);
    return route.to === 'wiki';
  };
  contents.setWindowOpenHandler(({ url: to }) => {
    if (away(to)) void contents.loadURL(to);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, to) => {
    if (!away(to)) event.preventDefault();
  });
  wikiWin.once('ready-to-show', () => wikiWin?.show());
  wikiWin.on('closed', () => (wikiWin = null));
  void wikiWin.loadURL(url);
}

function playGame() {
  // The setup screen's art has done its job: the game has its own in DATA.
  // On Windows the setup page may still hold some of it open (its title music): then it goes at the next launch.
  if (!preparing) removeQuietly(SETUP_ART);
  const query = process.env.D2S_QUERY ? `?${process.env.D2S_QUERY.replace(/^\?/, '')}` : '';
  // The game's page is at play/ as on the website (HOR-730), so it finds d2/ and the fonts at ../ in both.
  void win?.loadURL(`app://game/play/index.html${query}`);
}

function openSetup(reason: SetupReason) {
  if (extracting) return; // an extraction is running: its screen is already up
  setupReason = reason;
  void win?.loadURL('app://setup/index.html');
}

/**
 * When the game files won't do as they are (launchPlan(), HOR-219, HOR-867): extracts them all again from the install
 * they came from, without asking, on the setup screen's small "Updating game files" page, then plays. Every part,
 * whichever are outdated, files missing or an extraction unfinished (HOR-8391). False, for the full setup screen, when
 * no install is remembered or it's no longer there, or no longer an install.
 */
function refreshFiles(data: DataCheck) {
  const remembered = process.env.D2S_NO_DETECT ? undefined : settings().installDir;
  const install = remembered ? checkInstall(remembered) : null;
  const plan = launchPlan(data, !!install?.ok);
  if (plan.action !== 'all' || !install || !win) return false;
  console.log(`Updating the game files from ${install.dir}: ${data.state}, ${data.outdated.join(', ')}`);
  setupReason = 'update';
  void win.loadURL('app://setup/index.html');
  void extract(install.dir, win.webContents, true);
  return true;
}

// ---- Serving ----

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff2': 'font/woff2',
  '.bin': 'application/octet-stream',
};

/**
 * Reads of a file being served: a monster's atlas page (up to a few MB) in one or a few, where Node's 64 KB default
 * took dozens, each a trip through the thread pool and Node's and the web's streams in the main process. On a Mac,
 * two acts' monster pages (552 files, 76 MB) came in 30% sooner for 23% less of the main process's CPU (HOR-466).
 */
const READ_CHUNK = 1 << 20;

/**
 * Answers an app:// request from disk. The query (the game's ?v=2 cache tag) plays no part, and nothing here caches,
 * so the fetch wrapper's cache: 'no-cache' always gets the file as it is. Byte ranges are honoured for streamed music.
 */
async function serve(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = decodeURIComponent(url.pathname);
  let file: string | null = null;
  if (url.host === 'game') {
    // A folder's page is its index.html: the wiki's links end in its folder (HOR-8613).
    file = path.startsWith('/d2/') ? inside(DATA, path.slice(4)) : inside(WEB, path.endsWith('/') ? `${path.slice(1)}index.html` : path.slice(1));
  } else if (url.host === 'setup') {
    if (path.startsWith('/d2/')) {
      const art = setupArt();
      file = art ? inside(art, path.slice(4)) : null;
    } else if (path.startsWith('/fonts-ko/') || path.startsWith('/fonts-zh/') || path.startsWith('/fonts-zh-tw/')) {
      // D2R's Korean and Chinese fonts, the game's, for the screen in Korean (HOR-820) or Chinese (HOR-8561, HOR-8586); without
      // them its Hangul is Galmuri and its Hanzi the system's.
      file = inside(WEB, path.slice(1));
    } else file = inside(SETUP, path === '/' ? 'index.html' : path.slice(1));
  }
  let size: number;
  try {
    // Asked of the disk off the main thread: it's also the thread the window's input and the protocol run on.
    const found = file ? await stat(file) : null;
    if (!found?.isFile()) return new Response('Not found', { status: 404 });
    size = found.size;
  } catch {
    return new Response('Not found', { status: 404 });
  }
  const headers: Record<string, string> = {
    'Content-Type': TYPES[extname(file!).toLowerCase()] ?? 'application/octet-stream',
    'Accept-Ranges': 'bytes',
  };
  let start = 0;
  let end = size - 1;
  let status = 200;
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('Range') ?? '');
  if (range && (range[1] || range[2])) {
    // "bytes=500-", "bytes=500-999", or the last N bytes, "bytes=-500".
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(end, Number(range[2]));
    } else start = Math.max(0, size - Number(range[2]));
    if (start > end || start >= size) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    }
    status = 206;
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length'] = String(end - start + 1);
  if (request.method === 'HEAD' || size === 0) return new Response(null, { status, headers });
  // Nothing opens in DATA while a finished extraction is swapped in (HOR-3580): on Windows an open file stops it.
  const fromData = file!.startsWith(DATA + sep);
  if (fromData && dataReads.held) return new Response('Busy', { status: 503 });
  const read = createReadStream(file!, { start, end, highWaterMark: READ_CHUNK });
  if (fromData) dataReads.track(read);
  const body = Readable.toWeb(read) as ReadableStream<Uint8Array>;
  return new Response(body, { status, headers });
}

/** `relative` under `root`, or null when it would climb out of it. */
function inside(root: string, relative: string) {
  const file = resolve(root, relative);
  return file.startsWith(root + sep) ? file : null;
}

/**
 * Nothing leaves the pages: every request that isn't the app's own is refused (and logged). The updater asks
 * d2s.smurfiez.com for new builds from the main process, in a session of its own (updates.ts).
 */
function stayOffline() {
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const own = /^(app|devtools|data|blob):/.test(details.url);
    if (!own) console.warn(`[offline] blocked ${details.url}`);
    callback({ cancel: !own });
  });
}

/**
 * Permissions for the app's own pages alone (HOR-9113, permissions.ts): Electron grants every one by default, to any
 * page. The game and the wiki keep all they had; anything else asks for nothing.
 */
function guardPermissions() {
  const own = session.defaultSession;
  own.setPermissionRequestHandler((contents, _permission, callback, details) => callback(permissionAllowed(contents?.getURL(), details.requestingUrl)));
  own.setPermissionCheckHandler((contents, _permission, origin) => permissionAllowed(contents?.getURL(), origin));
}

// ---- Diagnostics ----

/**
 * The app's check of its own app.asar (HOR-2866, asarIntegrity.ts), for COPY DIAGNOSTICS' line and a run start's
 * integrity note: begun as the app opens. First whether it's our app at all (HOR-9107, `appCheck`): `unpackaged` for
 * Electron running a folder, ours in development or another app's copy (the page tells them apart by its build), and
 * `foreign` for another packaged app. Anything but ok goes on the console too (HOR-4054).
 */
const integrity = asarIntegrity(async () => {
  const running = appCheck({ packaged: app.isPackaged, execPath: process.execPath, appPath: app.getAppPath(), name: app.getName() }, IDENTITY.productName);
  if (running) return running;
  const found = await asarCheck(process.resourcesPath, originalFs);
  if (found.state !== 'ok') console.warn(`[asar] ${describeAsar(found)}`);
  return found;
});

const launched = Date.now();
/** The app's processes that went away (the GPU's, the page's), newest last. */
const gone: DesktopFacts['gone'] = [];
/** The game page's deaths, for the reload after each (HOR-1245). */
const pageCrashes = new PageCrashes();
/** Each kind of process's most memory seen, MB. */
const peaks: Record<string, number> = {};

/**
 * Each kind of process's memory now, MB (the main process, the GPU's, the pages', the rest): Windows' private bytes,
 * what Task Manager shows, else the resident set. Keeps the peaks.
 */
function memoryNow() {
  const now: Record<string, number> = {};
  for (const p of app.getAppMetrics()) {
    const kind = p.type === 'Browser' ? 'main' : p.type === 'GPU' ? 'GPU' : p.type === 'Tab' ? 'page' : 'other';
    now[kind] = (now[kind] ?? 0) + (p.memory.privateBytes ?? p.memory.workingSetSize) / 1024;
  }
  for (const [kind, mb] of Object.entries(now)) peaks[kind] = Math.max(peaks[kind] ?? 0, mb);
  return now;
}

/**
 * What the game page's COPY DIAGNOSTICS can't see from inside the page (HOR-466: "some memory leak issues", "drops from
 * 120 fps to 5" on Windows): which process holds the memory and its peak, whether Chromium still draws WebGL on the
 * GPU or fell back to software after its GPU process crashed, and how the data folder was extracted (WAV on Windows).
 */
function watchProcesses() {
  const at = () => Math.round((Date.now() - launched) / 1000);
  app.on('child-process-gone', (_event, details) => {
    gone.push({ type: details.type, reason: details.reason, exitCode: details.exitCode, atSeconds: at() });
    if (details.type === 'GPU') void checkBackend(false);
  });
  app.on('render-process-gone', (_event, contents, details) => {
    gone.push({ type: 'page', reason: details.reason, exitCode: details.exitCode, atSeconds: at() });
    // The game's page died under the window (HOR-1245, pageGone.ts): loaded again, unless it keeps dying. A moment
    // later, once Electron is done with the dead one. Not while the app quits: an update's installer may be closing it.
    if (quitting || contents !== win?.webContents || !contents.getURL().startsWith('app://game/')) return;
    if (!pageCrashes.gone(details.reason, Date.now())) return;
    console.warn(`The game's page went (${details.reason}, ${details.exitCode}): loading it again`);
    setTimeout(() => {
      if (!quitting && win && !win.isDestroyed()) playGame();
    }, 500);
  });
  // The peaks, from a look every half minute (getAppMetrics is cheap).
  setInterval(memoryNow, 30_000);
  ipcMain.handle('app:facts', (event): DesktopFacts => {
    if (!event.senderFrame?.url.startsWith('app://game/')) throw new Error('Not the game page');
    const now = memoryNow();
    const status = app.getGPUFeatureStatus() as unknown as Record<string, string>;
    const stamp = readJson<Stamp>(join(DATA, STAMP));
    return {
      memory: Object.fromEntries(
        ['main', 'GPU', 'page', 'other'].filter((kind) => kind in now).map((kind) => [kind, { now: Math.round(now[kind]), peak: Math.round(peaks[kind] ?? now[kind]) }]),
      ),
      gpu: { ...Object.fromEntries(['webgl', 'gpu_compositing'].map((name) => [name, status[name] ?? '?'])), angle: describeAngle(ANGLE, ANGLE_SETTING, settings().angleFallback), ...blocklistFact() },
      gone: gone.slice(-5),
      // COPY DIAGNOSTICS' line, and the word a run start's integrity note sends (src/game/diagnostics.ts asarWord): a
      // signal for a moderator alone, never acted on by itself.
      asar: integrity.latest() ? describeAsar(integrity.latest()!) : '?',
      data: stamp
        ? {
            app: String(stamp.app ?? '?'),
            audio: String(stamp.audio ?? '?'),
            at: String(stamp.at ?? '?'),
            // The files the extraction left out for not decoding (HOR-2747), for COPY DIAGNOSTICS and REPORT.
            ...(Array.isArray(stamp.leftOut) && stamp.leftOut.length > 0 && { leftOut: stamp.leftOut.map(String).slice(0, 20) }),
            // What it was extracted from, without its path (HOR-5682: only the Druid and the Assassin by the bonfire).
            ...(typeof stamp.installDir === 'string' && { install: describeInstall(stamp.installDir) }),
          }
        : null,
    };
  });
}

/**
 * D3D11on12 couldn't start here (angle.ts fallBack): Chromium's default backend for the rest of this version, remembered
 * in desktop.json with why, and the app starts again on it. On a Mac, its GPU left off by Chromium's blocklist
 * (gpuBlocklist.ts, HOR-9279): the app starts again past it, keeps that where WebGL then draws on the GPU, and goes back
 * where it doesn't. Looked at when the game's page has loaded (`onLoad`) and when a GPU process goes away, each time
 * after Chromium has its GPU's facts (getGPUInfo waits for the GPU process): before that, the feature status reads
 * WebGL as off on any PC (seen on the setup screen's first load).
 */
async function checkBackend(onLoad: boolean) {
  // A GPU process gone as the app quits (an update's installer closing it) says nothing of the backend, and a relaunch
  // then would put the app back over the files the installer is replacing (HOR-957).
  if (quitting || extracting || (!ANGLE && process.platform !== 'darwin') || !win?.webContents.getURL().startsWith('app://game/')) return;
  await app.getGPUInfo('basic').catch(() => null);
  if (quitting) return;
  const status = app.getGPUFeatureStatus() as unknown as FeatureStatus;
  if (process.env.D2S_ANGLE_LOG) console.log(`ANGLE ${ANGLE ?? 'default'}, blocklist ${BLOCKLIST ? 'ignored' : 'kept'}: ${JSON.stringify(status)}`);
  const gpuGone = gone.filter((g) => g.type === 'GPU');
  const reason = ANGLE ? fallBack(ANGLE, process.env.D2S_ANGLE, ANGLE_SETTING, status, gpuGone) : null;
  if (reason) {
    console.warn(`WebGL can't draw on ANGLE's ${ANGLE} backend here (${reason}): starting again on Chromium's default`);
    saveSettings({ angle: DEFAULT_ANGLE, angleFallback: { version: app.getVersion(), reason } });
    persister.now();
    app.relaunch();
    app.exit(0);
    return;
  }
  const env = process.env.D2S_GPU_BLOCKLIST;
  const step = blocklistStep({ platform: process.platform, env, ignoring: BLOCKLIST, setting: settings().gpuBlocklist, version: app.getVersion(), status, gpuGone, onLoad });
  if (!step) return;
  saveSettings({ gpuBlocklist: step.save });
  persister.now();
  if (!step.relaunch) return;
  console.warn(
    step.save.state === 'trying'
      ? `Chromium leaves this GPU off (${step.save.reason}): starting again past its blocklist`
      : `Past the blocklist this GPU still doesn't draw (${step.save.reason}): starting again without, for this version`,
  );
  app.relaunch();
  app.exit(0);
}

/** COPY DIAGNOSTICS' word on the blocklist (gpuBlocklist.ts describeBlocklist), where the app has touched it. */
function blocklistFact(): { blocklist?: string } {
  const words = describeBlocklist(BLOCKLIST, process.env.D2S_GPU_BLOCKLIST, settings().gpuBlocklist);
  return words ? { blocklist: words } : {};
}

// ---- The data folder ----

let built: PartsFile | undefined;
/** The extraction's parts as this build fingerprinted them. */
function parts() {
  return (built ??= JSON.parse(readFileSync(PARTS, 'utf8')) as PartsFile);
}

/** Whether DATA holds a finished extraction by this app's extractors, and which parts it must extract again if not. */
function dataState(): DataCheck {
  // A manifest written from tables the install lacked counts as missing (HOR-845): the folder is extracted again.
  const has = (file: string) => {
    try {
      return wholeManifest(file, statSync(join(DATA, file)).size);
    } catch {
      return false;
    }
  };
  return checkData(readJson<Stamp>(join(DATA, STAMP)), existsSync(DATA), parts().parts, has);
}

/**
 * Where the setup screen finds D2's front-end art: its own extraction when it has a current one, else DATA when its
 * front end is this version's (a working DATA, for Re-extract from the menu; or one an update is re-extracting other
 * parts of, which leaves the front end's files alone), else nowhere yet.
 */
function setupArt() {
  const { parts: current, frontEnd } = parts();
  if (frontEndCurrent(readJson<Stamp>(join(SETUP_ART, STAMP)), current, frontEnd)) return SETUP_ART;
  const data = dataState();
  return data.state === 'ok' || (data.state === 'outdated' && !frontEnd.some((name) => data.outdated.includes(name))) ? DATA : null;
}

interface Settings {
  installDir?: string;
  /** The Options' UPDATES line (updates.ts); missing means on. */
  checkForUpdates?: boolean;
  /** The update the app last quit into, till the next launch has read it (updateAttempt.ts, HOR-1306). */
  updateAttempt?: UpdateAttempt;
  /** How many times in a row the last version tried didn't install (HOR-9412), till one goes in. */
  updateFailures?: UpdateFailures;
  /**
   * ANGLE's backend (angle.ts): missing for the app's choice (D3D11on12 on Windows), 'd3d11' for Chromium's default
   * (written when D3D11on12 couldn't start, and kept only in the version that wrote it), or any --use-angle value to force.
   */
  angle?: string;
  /** When and why the app last fell back to Chromium's default backend (angle.ts startSetting, HOR-3356). */
  angleFallback?: AngleFallback;
  /** A Mac's GPU past Chromium's blocklist (gpuBlocklist.ts, HOR-9279): trying in a version, on, or off in that version. */
  gpuBlocklist?: BlocklistSetting;
  /** The window was last left in full screen (fullScreen.ts, HOR-2294): the next launch opens it so. */
  fullScreen?: boolean;
  /** The player's own font (HOR-9234, playerFont.ts), from File > Font: missing for D2's. */
  font?: KeptFont;
}

function settings(): Settings {
  return readJson<Settings>(SETTINGS) ?? {};
}

function saveSettings(changes: Settings) {
  writeFileSync(SETTINGS, JSON.stringify({ ...settings(), ...changes }, null, 2));
}

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

// ---- Finding and checking the install ----

/**
 * Steam's libraries' steamapps/common folders on Windows (HOR-865): Steam's own, and each other library that
 * steamapps/libraryfolders.vdf lists ("path" "D:\\SteamLibrary").
 */
function steamCommons() {
  const steam = join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Steam');
  const libraries = [steam];
  try {
    const vdf = readFileSync(join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8');
    for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) libraries.push(m[1].replace(/\\\\/g, '\\'));
  } catch {
    // No Steam, or no other library.
  }
  return [...new Set(libraries)].map((library) => join(library, 'steamapps', 'common'));
}

/**
 * Where to look for Diablo II: the `pinned` folders (D2S_INSTALL, then the install the app remembers), and the `usual`
 * places, best guesses first. Which of the installs there the setup takes is chooseInstall()'s (HOR-9513).
 */
function candidates(): { pinned: string[]; usual: string[] } {
  if (process.env.D2S_NO_DETECT) return { pinned: [], usual: [] };
  const pinned = [process.env.D2S_INSTALL, settings().installDir].filter((dir): dir is string => !!dir);
  const found: string[] = [];
  if (process.platform === 'darwin') {
    found.push('/Applications/Diablo II', join(app.getPath('home'), 'Applications', 'Diablo II'));
    for (const volume of list('/Volumes')) found.push(join('/Volumes', volume, 'Diablo II'));
    // D2R, after the classic game: it's Windows-only, so on a Mac it's a copied folder.
    found.push('/Applications/Diablo II Resurrected');
    for (const volume of list('/Volumes')) found.push(join('/Volumes', volume, 'Diablo II Resurrected'));
  } else if (process.platform === 'win32') {
    // Where Diablo II's installer recorded itself, then the usual folders.
    found.push(...registryInstallPaths());
    for (const base of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, 'C:\\', 'D:\\', 'C:\\Games', 'D:\\Games']) {
      if (base) found.push(join(base, 'Diablo II'));
    }
    // D2R, after the classic game: Battle.net puts it here unless told otherwise.
    for (const base of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, 'C:\\Games', 'D:\\Games']) {
      if (base) found.push(join(base, 'Diablo II Resurrected'));
    }
    // Then Steam's (HOR-865): each library's steamapps/common, the game's own folder found below it (checkInstall).
    found.push(...steamCommons());
  } else {
    // Linux and the Steam Deck (HOR-1602): Wine's, Proton's, Lutris's and Bottles' prefixes, then Steam's libraries.
    found.push(...linuxCandidates(app.getPath('home'), process.env, { list, read: (file) => { try { return readFileSync(file, 'utf8'); } catch { return null; } } }));
  }
  return { pinned: [...new Set(pinned)], usual: [...new Set(found)] };
}

/**
 * Diablo II's InstallPath from the registry (Windows only): the player's own key, then the machine's, then the
 * machine's 32-bit view, where a 32-bit installer on 64-bit Windows writes. Asked through `reg query`, which every
 * Windows has; a key that isn't there only makes reg fail, and is skipped.
 */
function registryInstallPaths() {
  const keys = [
    'HKCU\\Software\\Blizzard Entertainment\\Diablo II',
    'HKLM\\SOFTWARE\\Blizzard Entertainment\\Diablo II',
    'HKLM\\SOFTWARE\\WOW6432Node\\Blizzard Entertainment\\Diablo II',
  ];
  const found: string[] = [];
  for (const key of keys) {
    try {
      const output = execFileSync('reg', ['query', key, '/v', 'InstallPath'], { encoding: 'utf8', windowsHide: true, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] });
      // "    InstallPath    REG_SZ    C:\Program Files (x86)\Diablo II\"
      const dir = /^\s*InstallPath\s+REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/im.exec(output)?.[1];
      if (dir) found.push(resolve(dir.replace(/%([^%]+)%/g, (all, name: string) => process.env[name] ?? all)));
    } catch {
      // No such key or value.
    }
  }
  return found;
}

function list(dir: string) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

/**
 * Whether `dir` is an install the extractor reads, and what to tell the player when it isn't: classic Diablo II + LoD
 * with the MPQs it needs, or Diablo II: Resurrected (HOR-494: its CASC storage, which the extraction reads as 1.14's
 * files, tools/install.ts).
 */
function checkInstall(dir: string): InstallCheck {
  // The install may be below the folder picked: the Steam library, or steamapps/common (HOR-865), or a Wine or Proton
  // prefix's drive_c (HOR-1602).
  const found = findInstallDir(dir) ?? prefixDrives(dir).map((drive) => (existsSync(drive) ? findInstallDir(drive) : null)).find((at) => at) ?? null;
  if (found && found !== dir) return checkInstall(found);
  return { ...installCheck(dir), files: folderFiles(dir) };
}

/** What's in `dir`, for a report: its folders with a slash, its MPQs with their sizes, at most 60 names. */
function folderFiles(dir: string) {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .map((entry) => {
        if (entry.isDirectory()) return `${entry.name}/`;
        if (!/\.mpq$/i.test(entry.name)) return entry.name;
        try {
          return `${entry.name} ${(statSync(join(dir, entry.name)).size / 1e6).toFixed(1)} MB`;
        } catch (error) {
          return `${entry.name} (${(error as { code?: string }).code ?? 'unreadable'})`;
        }
      })
      .sort()
      .slice(0, 60);
  } catch (error) {
    return [`(unreadable: ${(error as { code?: string }).code ?? 'no code'})`];
  }
}

function installCheck(dir: string): InstallCheck {
  let names: Set<string>;
  try {
    names = new Set(readdirSync(dir).map((name) => name.toLowerCase()));
  } catch {
    return { dir, ok: false, message: 'That folder can’t be read.', warning: null };
  }
  const missing = (wanted: readonly string[]) => wanted.filter((name) => !names.has(name));
  const fail = (message: string): InstallCheck => ({ dir, ok: false, message, warning: null });
  // Diablo III's or IV's folder, CASC storage taken for D2R's (HOR-2822).
  const other = otherDiablo([...names]);
  if (other) return fail(other);
  if (!names.has('d2data.mpq')) {
    let kind: ReturnType<typeof installKind>;
    try {
      kind = installKind(dir);
    } catch {
      // Its storage there but unreadable, even after a few tries (HOR-820).
      return fail('That folder can’t be read.');
    }
    if (kind === 'd2r') {
      // A drive whose files won't open (HOR-2822: EINVAL on a Windows drive mounted on Linux) says so before it starts.
      const unopened = unopenedArchive(dir);
      if (unopened && DRIVE_CODES.includes(unopened.code)) return fail(DRIVE_UNREADABLE);
      return { dir, ok: true, kind: 'd2r', message: null, warning: null };
    }
    return fail('That folder isn’t a Diablo II install, and none was found inside it: no d2data.mpq, nor Diablo II: Resurrected’s Data folder. Pick the folder that holds Diablo II’s .mpq files, or Diablo II: Resurrected’s (from Steam, in steamapps/common).');
  }
  const base = missing(BASE_MPQS);
  if (base.length) return fail(`Diablo II’s ${base.join(', ')} ${base.length > 1 ? 'are' : 'is'} missing from that folder.`);
  if (missing(LOD_MPQS).length) {
    return fail('Lord of Destruction isn’t installed there (d2exp.mpq is missing). D2 Survivors needs Diablo II and its expansion.');
  }
  if (missing(PATCH_MPQS).length) return fail('patch_d2.mpq is missing: update Diablo II to patch 1.14 first.');
  const optional = missing(OPTIONAL_MPQS);
  const warning = optional.length ? `${optional.join(', ')} ${optional.length > 1 ? 'are' : 'is'} missing: the game plays without that music or speech.` : null;
  return { dir, ok: true, kind: 'classic', message: null, warning };
}

/** The install the setup starts from, of the folders there are (installChoice.ts), or null for none. */
function detectInstall(): InstallCheck | null {
  const { pinned, usual } = candidates();
  const checks = (dirs: string[]) => dirs.filter((dir) => existsSync(dir)).map(checkInstall);
  return chooseInstall(checks(pinned), checks(usual));
}

// ---- The setup screen's calls ----

/** Only the setup page may ask for these; the game page has no business with them. */
function fromSetup(event: IpcMainInvokeEvent) {
  if (!event.senderFrame?.url.startsWith('app://setup/')) throw new Error('Not the setup page');
}

ipcMain.handle('setup:state', (event): SetupState => {
  fromSetup(event);
  return {
    reason: setupReason,
    install: detectInstall(),
    art: setupArt() !== null,
    canReturn: setupReason === 'reextract' && dataState().state === 'ok',
    platform: process.platform,
    version: app.getVersion(),
    home: app.getPath('home'),
  };
});

ipcMain.handle('setup:pick-folder', async (event): Promise<InstallCheck | null> => {
  fromSetup(event);
  if (process.env.D2S_PICK) return checkInstall(process.env.D2S_PICK);
  const picked = await dialog.showOpenDialog(win!, {
    title: 'Where is Diablo II?',
    message: 'Pick the Diablo II folder (the one with d2data.mpq and d2exp.mpq in it), or Diablo II: Resurrected’s.',
    properties: ['openDirectory'],
  });
  return picked.canceled || !picked.filePaths[0] ? null : checkInstall(picked.filePaths[0]);
});

ipcMain.handle('setup:prepare', (event, dir: string): Promise<boolean> => {
  fromSetup(event);
  if (setupArt()) return Promise.resolve(true);
  const check = checkInstall(dir);
  if (!check.ok) return Promise.resolve(false);
  return (preparing ??= prepare(check.dir).finally(() => (preparing = null)));
});

ipcMain.handle('setup:extract', async (event, dir: string) => {
  fromSetup(event);
  const check = checkInstall(dir);
  if (!check.ok) throw new Error(check.message ?? 'Not a Diablo II install');
  // Both read the same MPQs; the front end's takes seconds, so it finishes first.
  await preparing;
  await extract(check.dir, event.sender);
});

ipcMain.handle('setup:cancel', async (event) => {
  fromSetup(event);
  await cancelExtraction?.();
});

ipcMain.handle('setup:play', (event) => {
  fromSetup(event);
  if (dataState().state === 'ok') playGame();
});

/**
 * Starts the extractor in its own process (the window stays responsive) at low priority: every area (`all`), only
 * the front end's, or only the steps `names` (`parts`). `onMessage` hears what it posts, `onExit` that it ended, with
 * the last of its log. `env` adds to its environment (D2_WORKERS=0: the steps in order, HOR-1897).
 */
function runWorker(
  mode: 'all' | 'front-end' | 'parts',
  installDir: string,
  out: string,
  onMessage: (message: WorkerMessage) => void,
  onExit: (code: number, tail: string, errors: string) => void,
  names: string[] = [],
  env: Record<string, string> = {},
) {
  const child = utilityProcess.fork(WORKER, [mode, installDir, out, ...names], {
    serviceName: 'D2 Survivors extractor',
    stdio: 'pipe',
    env: {
      ...process.env,
      // Quick zlib for the sprite sheets: these files never leave the disk, so time matters more than size.
      D2_COMPRESSION: 'fast',
      NODE_ENV: 'production',
      // Windows and Linux have no afconvert: WAV, which the game plays the same way. Not a Linux system's own ffmpeg,
      // if it has one: what it encodes isn't something the app can count on (HOR-1602).
      ...(process.platform !== 'darwin' ? { D2_AUDIO: 'wav' } : {}),
      ...env,
    },
  });
  // A minute or two of half the cores (PNG workers and audio encoders): below the player's other apps all the same, so
  // the machine stays usable meanwhile.
  child.once('spawn', () => {
    try {
      if (child.pid) setPriority(child.pid, 10);
    } catch {
      // Not allowed here; it only runs at normal priority.
    }
  });
  // The extractor's own notes (art D2 itself lacks) are for developers; only a failure shows them, its last lines.
  let tail = '';
  // Its stderr on its own too: a native crash's last words go there (HOR-1897).
  let errors = '';
  const log = (chunk: Buffer) => void (tail = (tail + chunk.toString()).slice(-4000));
  child.stdout?.on('data', log);
  child.stderr?.on('data', (chunk: Buffer) => {
    log(chunk);
    errors = (errors + chunk.toString()).slice(-4000);
  });
  child.on('message', onMessage);
  workers.add(child);
  child.on('exit', (code) => {
    workers.delete(child);
    onExit(code, tail, errors);
  });
  return child;
}

/**
 * Extracts the front end alone into SETUP_ART for the setup screen to wear; resolves whether it worked. Without it
 * (no LoD front end, or any failure) the screen keeps its own look, and the full extraction goes on regardless.
 */
function prepare(installDir: string) {
  removeTree(SETUP_ART);
  return new Promise<boolean>((resolve) => {
    let ok = false;
    const child = runWorker(
      'front-end',
      installDir,
      SETUP_ART,
      (message) => {
        if (message.type === 'progress' || message.type === 'at') return;
        // extract-frontend.ts skips (rather than fails) without LoD's art: only both manifests make a front end.
        if (message.type === 'done' && ['ui.json', 'frontend.json'].every((name) => existsSync(join(SETUP_ART, name)))) {
          const { parts: current, frontEnd } = parts();
          writeFileSync(join(SETUP_ART, STAMP), JSON.stringify(stampAfter(null, fingerprintsOf(current), frontEnd, { installDir }), null, 2));
          ok = true;
        }
        stopWorker(child);
      },
      (code, tail) => {
        if (!ok) {
          console.warn(`The setup screen's front-end extraction failed (exit code ${code}).\n${tail}`);
          removeQuietly(SETUP_ART);
        }
        resolve(ok);
      },
    );
  });
}

/**
 * Runs the whole extraction, every part, into STAGING, then swaps it in for DATA, which stays as it was if it stops:
 * the first extraction, Re-extract game files and every update alike (HOR-8391).
 *
 * Where STAGING's disk hasn't the room for a second copy (HOR-2656) but there is a DATA, every part is extracted over
 * DATA instead (parts.ts extractionPlan), the game then starting on it. DATA's stamp forgets every part first: one
 * that stops, fails or crashes leaves the folder wholly outdated, never passing for current, and the next launch
 * extracts it all again.
 *
 * `play`: the game starts once it's done (the launch's own update, refreshFiles()), not the setup's PLAY.
 */
async function extract(installDir: string, page: Electron.WebContents, play = false) {
  if (extracting) return;
  // Taken before the clearing below waits, so a second press can't start another alongside it.
  extracting = true;
  const send = (progress: Progress) => {
    if (!page.isDestroyed()) page.send('setup:progress', progress);
  };
  // Cancel while the leftovers below are cleared: said at once, and the setup free at once, so Extract pressed again in
  // the pause starts a run of its own. This one stops at its next pause, starts nothing, and leaves the newer run's
  // state alone (the run token). Quitting stops it the same way.
  const run = ++extractRun;
  let cancelled = false;
  const stale = () => cancelled || quitting || run !== extractRun;
  const release = () => {
    if (run !== extractRun) return;
    extracting = false;
    cancelExtraction = null;
  };
  cancelExtraction = async () => {
    if (cancelled) return;
    cancelled = true;
    release();
    send({ type: 'cancelled' });
  };
  try {
    // A finished extraction a failed swap left with no DATA goes in first, rather than away (HOR-8526).
    recoverData({ staging: STAGING, data: DATA, retired: RETIRED }, nodeRecoverIo(STAMP));
    // A stopped extraction's leftovers, again for a while when something still holds or writes into them (HOR-8574).
    await removeTreeRetrying(STAGING, undefined, undefined, stale);
    if (stale()) {
      release();
      return;
    }
    cancelExtraction = null;
  } catch (error) {
    if (stale()) {
      release();
      return;
    }
    // Still held once the time is up (Windows): said, and Try again can follow.
    release();
    const detail = errorDetail(error);
    console.warn(`The extraction didn't start: ${detail.stack ?? detail.message}`);
    send({ type: 'error', ...detail });
    return;
  }
  const kind = installKind(installDir);
  const full = kind ? roomFor(USER, extractionBytes(kind)) : null;
  const previous = readJson<Stamp>(join(DATA, STAMP));
  const plan = extractionPlan(!full, existsSync(DATA), previous, parts().parts);
  if (!plan) {
    extracting = false;
    console.warn(`The extraction didn't start: ${full!.message}`);
    send({ type: 'error', ...full! });
    return;
  }
  // Over DATA: every part by name, an extract-worker `parts` run (fresh off), its stamp first forgetting them all.
  const only = plan.names;
  if (plan.stampBefore) {
    console.warn(`No room beside the game files (${full!.message}): extracting them again over them`);
    writeFileSync(join(DATA, STAMP), JSON.stringify(plan.stampBefore, null, 2));
  }
  const started = Date.now();
  const out = plan.into === 'data' ? DATA : STAGING;
  let finished = false;
  /** Whether the extractor said done: from then on finish() puts it in place, or says why it couldn't. */
  let said = false;
  let exited: () => void;
  const stopped = new Promise<void>((resolve) => (exited = resolve));
  // The file each step read last, and the steps running (HOR-1897): what a native crash's report says it was on.
  const reading: Record<string, string> = {};
  let running: string[] = [];
  // Every step's state as last heard, those finished with their timings; and, once the extractor has died and started
  // again on the rest (resume()), those it had finished before.
  let states: StepState[] = [];
  let before: StepState[] = [];
  let resumed = false;
  const onMessage = (message: WorkerMessage) => {
    if (message.type === 'at') reading[message.step] = message.file;
    else if (message.type === 'progress') {
      // After a resume, the steps finished before stay as they were, in their places.
      states = resumedStates(before, message.steps);
      running = states.filter((step) => step.state === 'running').map((step) => step.name);
      send({ type: 'progress', steps: states });
    } else if (message.type === 'done') {
      finished = true;
      said = true;
      void finish({ ...message, steps: resumedTimings(before, message.steps) }, (Date.now() - started) / 1000);
    } else if (message.type === 'error') {
      finished = true;
      if (worker) stopWorker(worker);
      const { type: _, ...detail } = message;
      console.warn(`The extraction stopped: ${detail.stack ?? detail.message}`);
      send({ type: 'error', ...detail });
    }
  };
  const onExit = (code: number, tail: string, errors: string) => {
    worker = null;
    if (!finished) {
      // Ended without a word (a crash in native code, or out of memory): its code, the file each running step was
      // on and its last lines (HOR-1897).
      const at = Object.fromEntries(running.filter((step) => reading[step]).map((step) => [step, reading[step]]));
      const stop = extractorStopped({ code, at, stderr: errors, log: tail });
      console.warn(`${stop.message}${stop.stack ? `\n${stop.stack}` : ''}`);
      if (!resumed) {
        resume();
        return;
      }
      send({ type: 'error', ...stop });
    }
    cancelExtraction = null;
    // A finished extraction is put in place by finish(), which waits for this.
    if (!said) {
      extracting = false;
      removeQuietly(STAGING);
    }
    exited();
  };
  /**
   * The extractor died without a word (HOR-1897: a native crash, or out of memory on an 8 GB PC): it starts again
   * once, on the steps it hadn't finished, over what it wrote, one at a time with no threads (D2_WORKERS=0), the least
   * memory. Before any step had begun, on them all.
   */
  const resume = () => {
    resumed = true;
    before = states;
    const { mode, names } = resumePlan(states, only);
    console.warn(`The extraction goes on one step at a time: ${names?.join(', ') ?? 'every step'}`);
    worker = runWorker(mode, installDir, out, onMessage, onExit, names, { D2_WORKERS: '0' });
  };
  worker = runWorker(only ? 'parts' : 'all', installDir, out, onMessage, onExit, only);
  /**
   * The extractor said done: once its process has gone, and every file it held with it, the stamp is written and a
   * whole extraction moved in place of DATA (swap.ts, HOR-3175). A failure here stops the extraction as any other
   * does, said on the setup screen, with DATA as it was.
   */
  async function finish(message: Extract<WorkerMessage, { type: 'done' }>, seconds: number) {
    if (worker) stopWorker(worker);
    await stopped;
    try {
      const current = fingerprintsOf(parts().parts);
      // The files a step left out for not decoding (HOR-2747), each with why: the game plays on without them.
      const leftOut = message.steps.flatMap((step) => step.leftOut ?? []);
      const details = { app: app.getVersion(), installDir, at: new Date().toISOString(), seconds, audio: message.audio, steps: message.steps, ...(leftOut.length > 0 && { leftOut }) };
      if (leftOut.length) console.warn(`The extraction left out ${leftOut.length} file${leftOut.length === 1 ? '' : 's'} that didn't decode: ${leftOut.join('; ')}`);
      writeFileSync(join(out, STAMP), JSON.stringify(stampAfter(previous, current, only ?? Object.keys(current), details), null, 2));
      if (!only) {
        // Nothing streams from DATA while it's renamed (HOR-3580): the setup page's music can play from it.
        dataReads.release();
        try {
          await swapIn(STAGING, DATA, RETIRED);
        } finally {
          dataReads.reopen();
        }
      }
      saveSettings({ installDir });
      console.log(`Extracted ${installDir}${only ? ' over the old files' : ''} in ${seconds.toFixed(1)} s (audio: ${message.audio})`);
      extracting = false;
      send({ type: 'done', seconds });
      if (play) playGame();
    } catch (error) {
      extracting = false;
      const detail = errorDetail(error);
      console.warn(`The extraction couldn't be put in place: ${detail.stack ?? detail.message}`);
      // With no DATA (a first install, or a swap whose old folder couldn't come back) the finished extraction stays,
      // for Try again or the next launch to put in place (swap.ts recoverData, HOR-8526).
      if (existsSync(DATA)) removeQuietly(STAGING);
      send({ type: 'error', ...detail });
    }
  }
  // Stopping leaves DATA, if there was one, as it was (or, extracted over, with every part outdated); the exit above
  // clears STAGING.
  // Resolves once it's gone.
  cancelExtraction = () => {
    if (!finished) {
      finished = true;
      if (worker) stopWorker(worker);
      send({ type: 'cancelled' });
    }
    return stopped;
  };
}

/** The names in a folder of the app's own, or none where it can't be read. */
function readdirQuietly(path: string) {
  try {
    return readdirSync(path);
  } catch {
    return [];
  }
}

/**
 * Removes a folder of the app's own, or leaves it where something still holds a file in it open (Windows: an
 * antivirus, the setup page's music): a throw from an event handler here once ended the app (HOR-3175).
 */
function removeQuietly(path: string) {
  try {
    // Never through a link or junction inside it (swap.ts removeTree, HOR-8391).
    removeTree(path);
  } catch (error) {
    console.warn(`Couldn't remove ${path} yet: ${(error as Error).message}`);
  }
}

/**
 * Stops an extractor with the audio encoders it runs, which are processes of their own and would outlive it (its
 * threads end with it): it's frozen first, so it can't start another, then they're killed, then it.
 */
function stopWorker(child: Electron.UtilityProcess) {
  const pid = child.pid;
  if (pid && process.platform !== 'win32') {
    try {
      process.kill(pid, 'SIGSTOP');
      const encoders = execFileSync('pgrep', ['-P', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      for (const encoder of encoders.split('\n').filter(Boolean)) process.kill(Number(encoder), 'SIGKILL');
    } catch {
      // None running (pgrep finds nothing), or it has just exited.
    }
    try {
      process.kill(pid, 'SIGKILL');
      return;
    } catch {
      // Gone already.
    }
  }
  child.kill();
}

/** What desktop/extract-worker.ts posts. */
type WorkerMessage =
  | { type: 'progress'; steps: StepState[] }
  | { type: 'done'; audio: string; steps: { name: string; seconds: number; leftOut?: string[] }[] }
  | { type: 'at'; step: string; file: string }
  | ({ type: 'error' } & ErrorDetail);

// ---- Menu ----

/**
 * File > Font (HOR-9234, the owner: "in the windows bar, same place as the export, the possibility to add/change font"):
 * D2's font, or the player's own from a file, beside Re-extract game files.
 */
function fontMenu(): MenuItemConstructorOptions {
  const kept = settings().font;
  const words = fontWords();
  return {
    label: words.font,
    submenu: [
      { label: words.d2, type: 'radio', checked: !kept, click: () => kept && changeFont(null) },
      ...(kept ? [{ label: kept.name, type: 'radio' as const, checked: true }] : []),
      { type: 'separator' },
      { label: words.load, click: () => void loadFontFile() },
    ],
  };
}

/** The Font menu's words, in the computer's language (playerFont.ts menuLang). */
function fontWords() {
  let languages: string[] = [];
  try {
    languages = app.getPreferredSystemLanguages();
  } catch {
    // English, then.
  }
  return FONT_WORDS[menuLang(languages)];
}

/** The menu's Load a font file…: the player's pick kept, or why it wasn't. */
async function loadFontFile() {
  const words = fontWords();
  const options = { title: words.load.replace(/…$/, ''), properties: ['openFile' as const], filters: [{ name: words.fonts, extensions: FONT_EXTENSIONS }] };
  const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
  const source = picked.filePaths[0];
  if (picked.canceled || !source) return;
  let kept: KeptFont;
  try {
    kept = keepFont(source, FONTS);
  } catch (error) {
    const detail = error instanceof FontRefused ? words.why[error.why] : String(error);
    const message = { type: 'warning' as const, message: words.refused, detail };
    void (win ? dialog.showMessageBox(win, message) : dialog.showMessageBox(message));
    // A copy that failed part way may have taken the kept font with it: then D2's, as desktop.json says too.
    if (!(error instanceof FontRefused) && !readKeptFont(settings().font, FONTS)) {
      saveSettings({ font: undefined });
      Menu.setApplicationMenu(menu());
    }
    return;
  }
  changeFont(kept);
}

/**
 * The font chosen (null for D2's) written to desktop.json and the menu, and the game page loaded again to draw in it, as
 * when the game is closed and opened (its pagehide saves first), once the player says so.
 */
function changeFont(kept: KeptFont | null) {
  if (!kept) forgetFont(FONTS);
  saveSettings({ font: kept ?? undefined });
  Menu.setApplicationMenu(menu());
  const page = win?.webContents.getURL().startsWith('app://game/') ? win : null;
  if (!page) return;
  const words = fontWords();
  void dialog
    .showMessageBox(page, { type: 'question', message: words.restart(kept ? kept.name : words.d2), detail: words.saved, buttons: [words.now, words.later], defaultId: 0, cancelId: 1 })
    .then(({ response }) => {
      if (response === 0 && win?.webContents.getURL().startsWith('app://game/')) playGame();
    });
}

function menu() {
  const reextract: MenuItemConstructorOptions = { label: 'Re-extract game files…', click: () => openSetup('reextract') };
  const font = fontMenu();
  const template: MenuItemConstructorOptions[] = [
    process.platform === 'darwin'
      ? {
          label: app.name,
          submenu: [{ role: 'about' }, { type: 'separator' }, reextract, font, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }],
        }
      : { label: 'File', submenu: [reextract, font, { type: 'separator' }, { role: 'quit' }] },
    // Copy and paste, for the Transfer Save codes.
    { role: 'editMenu' },
    // Full screen is the role's own Ctrl+Cmd+F on a Mac, and F11 elsewhere, spelled out so it holds whatever
    // Electron's default. No reload or zoom: the game scales itself. Toggle DevTools in a development build alone
    // (HOR-9450).
    {
      label: 'View',
      submenu: [
        { role: 'togglefullscreen', ...(process.platform === 'darwin' ? {} : { accelerator: 'F11' }) },
        ...(devToolsAllowed(app.isPackaged) ? [{ type: 'separator' }, { role: 'toggleDevTools' }] : []),
      ] as MenuItemConstructorOptions[],
    },
    { role: 'windowMenu' },
  ];
  return Menu.buildFromTemplate(template);
}
