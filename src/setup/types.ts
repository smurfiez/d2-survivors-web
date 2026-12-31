// What the setup screen and the main process say to each other (through preload.ts's window.d2desktop).
import type { ErrorDetail } from '../../tools/read-retry.ts';
import type { StepState } from '../../tools/schedule.ts';

export type { ErrorDetail, StepState };

/**
 * Why the setup screen is up. `update`: only to show the app re-extracting the game files on its own, from the install
 * they came from: the parts an update changed, or all of them (main.ts refreshFiles()); the game starts when it's done.
 */
export type SetupReason = 'first' | 'missing' | 'outdated' | 'reextract' | 'update';

/** A folder checked for Diablo II's MPQs. */
export interface InstallCheck {
  dir: string;
  ok: boolean;
  /** What the folder holds once it's good: classic Diablo II + LoD (the 1.14 MPQs) or Diablo II: Resurrected. */
  kind?: 'classic' | 'd2r';
  /** Why it can't be used, when it can't. */
  message: string | null;
  /** What's missing that the game can do without (music, speech). */
  warning: string | null;
  /** What's in the folder, its MPQs with their sizes, for a report of a failed extraction (HOR-1569). */
  files?: string[];
}

export interface SetupState {
  reason: SetupReason;
  /** The install found on its own, or null. */
  install: InstallCheck | null;
  /**
   * Whether D2's front-end art (fonts, title, buttons) is on this machine, read from the player's install: the
   * setup screen then wears it, served under app://setup/d2/ like the game's d2/.
   */
  art: boolean;
  /** Whether a working extraction is there to go back to (Re-extract from the menu). */
  canReturn: boolean;
  platform: string;
  /** The app's version, for COPY DETAILS. */
  version: string;
  /** The player's home folder, which SEND REPORT takes out of every path it sends (HOR-1569). */
  home: string;
}

/** The extraction's progress, as it happens: every step's state, each time one starts or finishes. */
export type Progress =
  | { type: 'progress'; steps: StepState[] }
  | { type: 'done'; seconds: number }
  | { type: 'cancelled' }
  /**
   * The extraction stopped: the error's words, and its system code (EIO, EACCES…), file (relative to the install,
   * for a read of it) and call where it had them (HOR-820), which the screen says what to do by.
   */
  | ({ type: 'error' } & ErrorDetail);

export interface DesktopApi {
  state(): Promise<SetupState>;
  /** A folder dialog; null when cancelled. */
  pickFolder(): Promise<InstallCheck | null>;
  /**
   * Extracts the front end alone from a checked install (a few seconds), for the setup screen to wear; whether its
   * art is there now. Done already, it answers at once.
   */
  prepare(dir: string): Promise<boolean>;
  extract(dir: string): Promise<void>;
  /** Stops the extraction under way; the old files, if any, stay as they were. */
  cancel(): Promise<void>;
  play(): Promise<void>;
  onProgress(listener: (progress: Progress) => void): void;
  /** SEND REPORT (HOR-1569): posts a report through the main process, as the game's REPORT does (report.ts). */
  report(body: string): Promise<{ status: number | null; error?: string | null }>;
}

/**
 * What the updater is doing (desktop/updates.ts), for the status line in the screen's corner
 * (src/game/frontend/updateStatus.ts). `at` is when it began, by Date.now() (one clock for both processes), so a
 * page that loads later knows how long ago the check said it's up to date.
 */
export type UpdateStatus =
  | { kind: 'idle' }
  | { kind: 'checking'; at: number }
  | { kind: 'downloading'; percent: number; at: number }
  /**
   * Downloaded and waiting for a restart: the build (20261015.1). `retry`: the installer gave up on it last time
   * (HOR-1306), and this is the old build again. `stale`: a balance release replaced the build this app runs
   * (the site's build.json, HOR-4054), so its Terror runs stop counting on the leaderboard till it restarts.
   * `unranked`: a release Terror runs need to rank replaced it (build.json's `checks`, HOR-5971): its runs are kept
   * and never ranked till it restarts. `manual`: it didn't install MANUAL_AFTER times in a row (HOR-9412), and the line
   * offers the download page, to run the installer by hand, instead of the same silent retry.
   */
  | { kind: 'ready'; build: string; at: number; retry?: boolean; manual?: boolean; stale?: boolean; unranked?: boolean }
  /** RESTART TO UPDATE pressed: the app is on its way out to the installer, which opens the new build (HOR-1305). */
  | { kind: 'installing'; at: number }
  /** The check found nothing newer. */
  | { kind: 'current'; at: number }
  /** The check or the download failed (offline, the server down): nothing shows, and the next check tries again. */
  /** manual: the download stalled again and again (HOR-9412): the line offers the installer by hand. */
  | { kind: 'error'; at: number; manual?: boolean };

/** The updater as the game page sees it (desktop/updates.ts). */
export interface UpdateState {
  /** Whether this app updates at all: a packaged one does, a dev run doesn't. */
  active: boolean;
  /** The Options' UPDATES line: whether it looks for new builds (desktop.json's checkForUpdates, on by default). */
  check: boolean;
  /** The build downloaded and waiting for a restart (20261015.1), or null. */
  ready: string | null;
  /** What it's doing now. */
  status: UpdateStatus;
}

/**
 * What only the main process knows, for the game page's COPY DIAGNOSTICS (HOR-466): the app's processes' memory now and
 * at their peak (Task Manager's private bytes on Windows, the resident set elsewhere), MB by kind; Chromium's GPU
 * features (WebGL on the GPU, or fallen back to software after its GPU process crashed); how often the GPU and the
 * page's processes went away and why; and how the data folder was extracted.
 */
export interface DesktopFacts {
  memory: Record<string, { now: number; peak: number }>;
  gpu: Record<string, string>;
  gone: { type: string; reason: string; exitCode: number; atSeconds: number }[];
  /** The app's check of its own app.asar (desktop/asarIntegrity.ts describeAsar, HOR-4054): "ok", "unreadable (app.asar: EBUSY)". */
  asar?: string;
  /**
   * `leftOut`: the files the extraction left out for not decoding (HOR-2747), the first 20. `install`: what it was
   * extracted from, D2R or classic with its MPQs' sizes (tools/install.ts describeInstall, HOR-5682).
   */
  data: { app?: string; audio?: string; at?: string; leftOut?: string[]; install?: string } | null;
}

/** What preload.ts gives the game page beside the updates, as window.d2app; the website has none. */
export interface AppApi {
  facts(): Promise<DesktopFacts>;
  /**
   * Posts a report (src/game/report.ts, HOR-510) to the website's /api/report from the main process (desktop/report.ts):
   * the answer's status, or null when none came, and a refusal's code (HOR-7661), null when its answer had none.
   */
  report(body: string): Promise<{ status: number | null; error?: string | null }>;
  /**
   * PLAY ONLINE's calls (HOR-7088, src/game/online/api.ts) from the main process (desktop/online.ts), which adds the
   * app's bearer token and Turnstile's: the answer's status and text, or nulls when none came.
   */
  online(base: string, build: string, method: 'GET' | 'POST' | 'DELETE', path: string, body?: string): Promise<{ status: number | null; body: string | null }>;
  /**
   * SIGN IN WITH GOOGLE or DISCORD (HOR-7092, desktop/online.ts): in the system browser, then the handoff's answer as
   * `online`'s (its token kept by the main process), or a 401 `cancelled` where the player gave up.
   */
  onlineSignIn(base: string, build: string, provider: 'google' | 'discord', lang: 'en' | 'ko'): Promise<{ status: number | null; body: string | null }>;
  /** Ends the sign-in waiting in the browser: its onlineSignIn answers `cancelled`. */
  onlineSignInCancel(): Promise<void>;
  /**
   * The beta app's alone (HOR-8709, desktop/betaPack.ts, online.ts `app:beta-pack`): the sim pack of the app's extraction
   * built and sent to the beta server as game data `data`, answered as `online` answers.
   */
  betaPack?(base: string, build: string, data: string): Promise<{ status: number | null; body: string | null }>;
  /** The main menu's EXIT (HOR-526, HOR-7714): the app quits, its window's pagehide saving first, as its Quit does. */
  quit(): Promise<void>;
  /**
   * RE-EXTRACT on online play's refusal of game data it has no simulation for (HOR-8373): the setup screen's
   * re-extraction, as the menu's Re-extract game files opens it, the page leaving (its pagehide saves first).
   */
  reextract(): Promise<void>;
  /**
   * The save just written to localStorage goes to disk (HOR-529, main.ts persist): within a few seconds, or at once
   * with `urgent`. Chromium alone gets it there a minute or more behind, and an app ended uncleanly lost that much.
   * `text`, the save as written, goes to its copy outside Chromium too.
   */
  persist(urgent: boolean, text?: string): void;
  /**
   * HELP CHECK RUNS (HOR-8447, desktop/replays.ts, src/game/frontend/helpReplays.ts): GAME OPTIONS' line, whether no
   * run is being played (the menus, the camp, minimized), the online server and build, and the 95th percentile of its
   * frames' gaps over the last seconds of play: the app sizes and holds its replays of other players' runs by them.
   */
  replays(state: { on: boolean; free: boolean; server: string | null; build: string; frameP95?: number | null }): void;
  /**
   * The save's copy outside Chromium (HOR-2418, desktop/saveCopy.ts), which `persist` keeps with the save it's given:
   * the last one written, or the launch before's; null with none. The game reads it when localStorage has no save.
   */
  saveCopy(): string | null;
  /**
   * Both copies that read as saves, the last first, then the launch before's (HOR-7269): the game plays one with
   * progress when localStorage has no save, one it can't read, or a fresh one no START OVER wrote.
   */
  saveCopies(): string[];
  /**
   * The player's own font (HOR-9234, desktop/playerFont.ts, src/game/playerFont.ts): the file chosen in File > Font, its
   * name and bytes, which the game draws in where it draws D2's font; null with D2's font. Missing in an older app.
   */
  font?(): Promise<{ name: string; bytes: Uint8Array } | null>;
  /** The page couldn't draw that font (Chromium's checks refused the file): the app says so and goes back to D2's. */
  fontFailed?(): void;
  /** The computer's regional format, Electron's app.getSystemLocale ("es-ES"), for a number's marks (HOR-9160); null if none. */
  systemLocale(): string | null;
  /**
   * Hardcore's graves and the save's generation outside Chromium (HOR-3539, desktop/graves.ts, src/game/graves.ts): the
   * record as last written, or null with none.
   */
  graves(): string | null;
  /** The record written whole, at once: whether it's on disk. */
  keepGraves(text: string): boolean;
  /** VIDEO OPTIONS' FULL SCREEN (HOR-4486, src/game/frontend/fullScreenOption.ts): whether the window is full screen. */
  fullScreen(): Promise<boolean>;
  /** The window to full screen, or back to a window; desktop/fullScreen.ts remembers it for the next launch. */
  setFullScreen(on: boolean): Promise<void>;
  /** Each time the window enters or leaves full screen, the line's way included, and F11's and the View menu's. */
  onFullScreen(listener: (on: boolean) => void): void;
}

/** What preload.ts gives the game page, as window.d2update; the website has none. */
export interface UpdateApi {
  state(): Promise<UpdateState>;
  setCheck(on: boolean): Promise<void>;
  /** Quits, puts the downloaded build in place and opens it. */
  restart(): Promise<void>;
  /** Each change in what the updater is doing: checking, downloading, ready, up to date. */
  onStatus(listener: (status: UpdateStatus) => void): void;
}
