// First: a preview build keeps its own storage before any module reads the save (previewStorage.ts, HOR-512).
import './game/previewStorage.ts';
import { Application, Assets, TextureStyle } from 'pixi.js';
import { loadD2Assets, loadFrontAssets } from './game/assets.ts';
import { BUILD } from './game/build.ts';
import { markOrigin } from './provenance.ts';
import { DEBUG, PHONE, RESOLUTION } from './game/config.ts';
import { hashedUrl, probeWebp } from './game/d2url.ts';
import { fetchD2 } from './game/d2Fetch.ts';
import { installDiagnostics } from './game/diagnostics.ts';
import { showBootFailure } from './game/bootFailure.ts';
import { displayLooped, guardDisplay } from './game/display.ts';
import { installFrameStats } from './game/frameStats.ts';
import { helpReplaysOption } from './game/frontend/helpReplays.ts';
import { startLanguage } from './game/lang/index.ts';
import { holdPlay } from './game/oneTab.ts';
import { settleMode } from './game/modeSwitch.ts';
import { askedOnline, openOnlinePage, tellLeftNote } from './game/online/page.ts';
import { takeCopy } from './game/online/copyOffline.ts';
import { fixMode } from './game/saveMode.ts';
import { openGraves } from './game/graves.ts';
import { installPortrait } from './game/portrait.ts';
import { RenderScale } from './game/renderScale.ts';
import { installReportQueue } from './game/report.ts';
import { installTextureCheck } from './game/textureCheck.ts';
import { watchFrees } from './game/freedTextures.ts';
import { installViewportFit, readViewport, viewportSize } from './game/viewportFit.ts';
import { installViewportProbe } from './game/viewportProbe.ts';
import { rememberedClass } from './game/classSelect.ts';
import { importSave, loadSave, restoreWebCopy, warlockKept } from './game/meta.ts';
import { ownFilesInUse } from './game/ownFiles/choice.ts';
import { ownFilesGate } from './game/ownFiles/gate.ts';
import { IN_APP } from './game/ownFiles/moved.ts';
import { SaveTransfer } from './game/saveTransfer.ts';
import { installSessionTrail, startsLighter } from './game/sessionTrail.ts';
import { askToKeepSave, exportDue } from './game/keepSave.ts';
import { hostedFiles, readSite, useSite } from './game/site.ts';
import './style.css';
import { installNoContextMenu } from './noContextMenu.ts';
import { installTouchClicks } from './game/touchClick.ts';

installNoContextMenu();
installTouchClicks();
// First, so whatever goes wrong from here on is in Options' COPY DIAGNOSTICS (HOR-197).
// The original's record (HOR-9404): one frozen object on globalThis, read by nothing in the game.
markOrigin();
installDiagnostics(BUILD);
// The game itself comes in on its own, fetched from now on, so a module of it that throws as it loads reaches the boot's
// catch below rather than stopping this page before it runs (HOR-1253).
const gameModule = import('./game/Game.ts');
gameModule.catch(() => {});
// A throw anywhere in the boot, a module of the game's or its constructor, shows a plain notice with RELOAD and COPY
// DIAGNOSTICS rather than a title whose buttons do nothing (bootFailure.ts, HOR-1253).
try {
  // Whether the d2/ beside the page may be played (site.ts: off on the website since HOR-497), asked at once.
  const site = readSite({ inApp: IN_APP });
  // The player's own files or nothing (HOR-491, HOR-497): once the site serves no d2/, anyone without them gets the
  // plain page that says the hosted version has ended (HOR-5702) instead of the game, before any d2/ file loads
  // (ownFiles/gate.ts).
  const entry = await ownFilesGate(site);
  installPortrait();
  // Then the save is this page's alone: another tab of the game waits till this one is closed (oneTab.ts, HOR-326).
  const held = await holdPlay();
  // Which save is in play, Softcore's or Hardcore's, fixed for this page before anything reads one (modeSwitch.ts,
  // HOR-3532): Hardcore only where storage holds and the lock above is this page's. The hosted version's end page
  // reads Softcore's alone, the one save it offers (HOR-5702), and leaves the stored mode as it was for the player's
  // own files.
  // A tab that plays online (HOR-7088, online/page.ts) asks the server for its account and save first: its mode is the
  // one it plays, its save the server's, held in memory, and nothing of the device's saves is read or written. Where
  // the server can't be reached or the session ended, the page opens offline, and the main menu says why.
  const askedMode = entry.play ? askedOnline() : null;
  const online = askedMode ? await openOnlinePage(askedMode) : null;
  if (online) {
    // Its mode fixed already; the device's graves and backup copies are offline play's.
  } else if (!entry.play && entry.plain === 'ended') fixMode('softcore');
  else settleMode(held);
  if (!online) {
    // Signed out, banned or deleted on the online page before this one (HOR-7092): the main menu says so.
    tellLeftNote();
    // Hardcore's graves beside its save, IndexedDB's waited for a moment, before anything reads the save (graves.ts,
    // HOR-3539): a hero with a grave is dead as her save loads, and a save copied back over a newer one is told.
    await openGraves();
    // A save gone from localStorage comes back from the browser's backup copy before anything reads it (webCopy.ts, HOR-2928).
    await restoreWebCopy();
    // COPY TO OFFLINE (HOR-8632): the online save the page before staged, written as this mode's before anything reads it.
    takeCopy();
  }
  // What the last page left if it never closed (a crash, a tab the system killed), into this one's diagnostics, and this
  // page's own trail from here on (HOR-1244): from the one tab that plays, so a waiting tab never writes over it.
  installSessionTrail(BUILD);
  // Reports that couldn't go last time (offline, the server down) go now, from the one tab that plays (HOR-510).
  installReportQueue();
  // The browser asked to keep the site's storage, the save with it (keepSave.ts, HOR-1255): Safari can delete it otherwise.
  askToKeepSave();
  useSite(await site);

  // Extracted D2 files keep their names while their contents and formats change with the code, so a browser must
  // never pair new code with a stale copy from its cache: a d2/ request asks the server first (a 304 when unchanged),
  // unless its URL carries its folder's content hash (d2url.ts), which the site's build gives every one.
  // On a busy server a request can stall instead of failing, which would leave a load (an act's art behind the
  // loading screen) waiting forever: a d2/ request with no answer while the line is quiet is dropped and asked again, as
  // is one that fails or meets a server error, with a growing wait between tries (d2Fetch.ts, HOR-3890).
  const fetchOriginal = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.href);
    if (!/(^|\/)d2\//.test(url.pathname)) return fetchOriginal(input, init);
    // The website serves none (site.json, HOR-497): only the service worker answers them, from the player's own files.
    // Without it, not one request for them reaches the server, whatever asks.
    if (!hostedFiles() && !ownFilesInUse()) throw new TypeError('This website serves no Diablo II files: they are the player’s own');
    const cache: RequestCache | undefined = hashedUrl(url) ? init?.cache : 'no-cache';
    return fetchD2(fetchOriginal, input, { ...init, cache });
  };

  // D2 art is low-res pixel art; keep it crisp when the camera scales it up.
  TextureStyle.defaultOptions.scaleMode = 'nearest';
  // Images load on this thread rather than Pixi's workers, which fetch one image a core at a time: on a phone's network
  // each of the hundreds of small sheets then waits a round trip in turn (HOR-196). createImageBitmap still decodes off
  // the main thread, and the fetches share one HTTP/2 connection however many there are.
  Assets.setPreferences({ preferWorkers: false });

  // A display that lost and restored its context in a loop before this reload draws at one pixel per CSS pixel (HOR-790),
  // and so does a phone whose last session ended on screen in a run (HOR-1249, sessionTrail.ts startsLighter).
  const MAX_RESOLUTION = displayLooped() || startsLighter() ? 1 : RESOLUTION;
  const app = new Application();
  // The canvas's size is viewportFit.ts's, read again on every event and frame that can change it, not Pixi's resizeTo
  // (HOR-2099: an iPhone's last resize event said 275 of its 393 px, and the canvas stayed so).
  const size = viewportSize(readViewport());
  await app.init({
    width: size.width,
    height: size.height,
    background: 0x000000,
    // Pixel art: no multisampling. And no preserveDrawingBuffer (Pixi's default, false): each frame starts clean.
    antialias: false,
    // A laptop with two GPUs draws on the faster one (HOR-306); the desktop app also asks Chromium for it (desktop/main.ts).
    // Phones keep the default: the high-performance profile can cost battery and heat without a discrete GPU to pick.
    powerPreference: (PHONE ? 'default' : 'high-performance') as 'high-performance',
    ...(DEBUG.webgl1 && { preferWebGLVersion: 1 as const }),
    // The screen's density up to RESOLUTION, capped by the backbuffer's pixel budget; RenderScale keeps it so as the
    // window changes, and steps it down while a run's frames don't keep up (HOR-218).
    resolution: RenderScale.initial(MAX_RESOLUTION, DEBUG.res, size),
    autoDensity: true,
  });
  const renderScale = new RenderScale(app, MAX_RESOLUTION, DEBUG.res);
  // The frame rate in play and the resolution, for COPY DIAGNOSTICS, and in a corner with ?perf (HOR-350).
  const frames = installFrameStats(app, renderScale, DEBUG.res !== null);
  // The desktop app told whether a run is being played and how its frames keep up, for its run checks (HOR-8447).
  helpReplaysOption.watch(frames);
  let game: import('./game/Game.ts').Game | null = null;
  // The last textures destroyed and who destroyed them, for a report of a frame drawing one (freedTextures.ts, HOR-3621).
  watchFrees(() => (game as unknown as { world?: object } | null)?.world);
  // The WebGL context lost and given back, and frames that fail to draw (display.ts, HOR-197): before the game bakes
  // its art, so its stand-ins can be drawn again after a loss.
  guardDisplay(
    app,
    () =>
      game && {
        lost: () => game?.holdForDisplay(true),
        restored: () => game?.holdForDisplay(false),
        // Its reload goes straight back into the run when the hero has it saved (HOR-314).
        resumable: () => game?.reloadResumes() ?? false,
        reloading: () => game?.reloadIntoRun(),
      },
  );
  // ?texturecheck: who freed a texture something still draws (textureCheck.ts, HOR-523).
  if (new URLSearchParams(location.search).has('texturecheck')) installTextureCheck(app, () => (game as unknown as { world?: object } | null)?.world);
  const stage = document.getElementById('stage')!;
  stage.appendChild(app.canvas);
  installViewportFit(app, stage);
  document.getElementById('build-label')!.textContent = BUILD;
  installViewportProbe();

  // ?gallery: every hero, unit, monster and missile animation on its own, to check against D2 (dev builds only).
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('gallery')) {
    const { startGallery } = await import('./game/gallery.ts');
    await startGallery(app);
  } else if (!entry.play) {
    // No game files in this browser (HOR-497, HOR-5702): the hosted version's end, the way to the player's own files or
    // the desktop app, and the save to download; or SAVES alone, from the setup. In plain DOM. D2R's Korean fonts are
    // the site's own copy (public/fonts-ko), outside d2/, so they still load.
    await startLanguage();
    const { showPlainPage } = await import('./game/ownFiles/plain.ts');
    let saves: SaveTransfer | null = null;
    showPlainPage(entry.plain, entry.reach, (closed) =>
      (saves ??= new SaveTransfer({
        current: () => loadSave(rememberedClass() ?? 'sorceress'),
        exportDue: () => exportDue(loadSave(rememberedClass() ?? 'sorceress')),
        // A save with D2R's Warlock on a game without the Warlock isn't replaced, and SAVES says why (HOR-4429).
        replace: (save) => (warlockKept() ? 'warlock' : importSave(save)),
      })).open(closed),
    );
  } else {
    // The title goes up on its own few hundred KB; the MBs a run starts with load behind it (HOR-196).
    await probeWebp();
    // In Korean, its tables and font before the first word is drawn (HOR-404).
    await startLanguage();
    const front = await loadFrontAssets();
    const { Game } = await gameModule;
    const early = await Game.openFrontend(front);
    game = new Game(app, await loadD2Assets(front), early, renderScale);
  }
} catch (error) {
  showBootFailure(error);
}
