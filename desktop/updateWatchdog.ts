// The updater's stall watchdog (HOR-9412). electron-updater's only timeout (builder-util-runtime's httpExecutor) waits
// for a `socket` event that Electron's `net` never emits, so a check or download whose connection stalls stays stalled
// till the app restarts, and updates.ts looks again only once it's over: a player's corner said "Downloading update"
// for good. Here a look that hears nothing for STALL_MS (no new state, no progress) is cancelled, the download by its
// CancellationToken, and the caller looks again. A check has no token: it's dropped, as electron-updater hands back the
// one it has cached (checkForUpdatesPromise) to every later call while it's set. A stalled look starts the whole download
// again (electron-updater keeps no partial file), so the next look waits longer each time (retryDelay), and after
// STALLS_PER_LAUNCH stalls this launch stops: updates.ts offers the download page instead. Pure but for the updater it's
// lent, so tests can drive it.

/** A look that hears nothing this long is taken as stalled. A download's progress comes several times a second. */
export const STALL_MS = 3 * 60 * 1000;
/** How often updates.ts asks whether the look has stalled. */
export const WATCH_MS = 30 * 1000;
/** The wait before looking again after the first stall; it doubles with each stall after, up to RETRY_MAX_MS. */
export const RETRY_FIRST_MS = 5 * 60 * 1000;
export const RETRY_MAX_MS = 60 * 60 * 1000;
/** From this many stalls a launch looks no more: each stalled look may have cost a whole download from the server. */
export const STALLS_PER_LAUNCH = 5;

/** The wait before the next look after `stalls` stalls (1, 2...): 5, 10, 20, 40 minutes, never over an hour. */
export function retryDelay(stalls: number) {
  return Math.min(RETRY_FIRST_MS * 2 ** Math.max(0, stalls - 1), RETRY_MAX_MS);
}

/** What the watchdog needs of electron-updater's autoUpdater. */
export interface WatchedUpdater {
  checkForUpdates(): Promise<{ cancellationToken?: { cancel(): void } } | null>;
  /** electron-updater's cached check (AppUpdater.checkForUpdatesPromise), private: set while one runs. */
  checkForUpdatesPromise?: Promise<unknown> | null;
}

export class UpdateWatchdog {
  /** Whether a check or its download is under way. */
  busy = false;
  /** When the updater was last heard from, by the caller's clock. */
  private last = 0;
  /** The running download's token, once the check has handed it over. */
  private token: { cancel(): void } | null = null;
  /** Which look the token belongs to: a stalled look's late result is cancelled. */
  private look = 0;
  /** How many looks stalled this launch. */
  stalls = 0;
  /** No look starts before this, by the caller's clock: the backoff after a stall. */
  private nextAt = 0;

  private readonly updater: WatchedUpdater;
  /** Called once a look has stalled and been cancelled: the caller says so, and looks again after `wait` (gaveUp: never). */
  private readonly stalled: (wait: number) => void;
  private readonly stallMs: number;

  constructor(updater: WatchedUpdater, stalled: (wait: number) => void, stallMs = STALL_MS) {
    this.updater = updater;
    this.stalled = stalled;
    this.stallMs = stallMs;
  }

  /** Starts a check (and, with autoDownload, its download). Its failure is the updater's 'error' event's to tell. */
  async check(now: number) {
    this.busy = true;
    this.last = now;
    this.token = null;
    const look = ++this.look;
    try {
      const result = await this.updater.checkForUpdates();
      if (look === this.look) {
        if (this.busy) this.token = result?.cancellationToken ?? null;
      } else {
        // A check dropped as stalled came back after all, and started its download: the look that replaced it has its own.
        result?.cancellationToken?.cancel();
      }
    } catch {
      // Offline, or the server's down: the error handler has said so; the next check tries again.
    }
  }

  /**
   * Something heard from the updater: a new state, the download's progress. A look is under way, even after an idle():
   * a dropped check that fails late says 'error' while the look that replaced it still downloads.
   */
  heard(now: number) {
    this.busy = true;
    this.last = now;
  }

  /** The look is over: nothing newer, a build downloaded, or a failure. Its token stays: cancelling it later does nothing. */
  idle() {
    this.busy = false;
  }

  /** Whether this launch stopped looking: STALLS_PER_LAUNCH looks stalled. */
  get gaveUp() {
    return this.stalls >= STALLS_PER_LAUNCH;
  }

  /** Whether a look may start at `now`: not during a stall's backoff, never once it gave up. */
  mayLook(now: number) {
    return !this.gaveUp && now >= this.nextAt;
  }

  /** Whether the look has stalled by `now`: then it's cancelled, and `stalled` is called with the wait before the next. */
  tick(now: number) {
    if (!this.busy || now - this.last < this.stallMs) return false;
    this.token?.cancel();
    this.token = null;
    this.updater.checkForUpdatesPromise = null;
    this.idle();
    this.look++;
    this.stalls++;
    const wait = retryDelay(this.stalls);
    this.nextAt = now + wait;
    this.stalled(wait);
    return true;
  }
}
