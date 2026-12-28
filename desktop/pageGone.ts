// The game's page gone from under the window (HOR-1245). When the page's renderer process dies (out of memory, a crash
// in Chromium, killed), Electron leaves the window showing the dead page: black, its background, and deaf to every
// key. A browser at least shows "Aw, Snap!" and a reload button; the app showed nothing, and the player had to quit and
// start it again, which also lost the diagnostics' "processes gone" line kept in the main process. So the game's page
// is loaded again: the run comes back through CONTINUE from its last checkpoint (HOR-765), and the crash is in the next
// COPY DIAGNOSTICS. A page that keeps dying (RELOAD_LIMIT times within RELOAD_WINDOW_MS) is left as it is rather than
// loaded again in a loop.

/** Reloads allowed within RELOAD_WINDOW_MS before a page that keeps dying is left alone. */
export const RELOAD_LIMIT = 3;
export const RELOAD_WINDOW_MS = 120_000;

/** Counts the game page's deaths and says which to answer with a reload. */
export class PageCrashes {
  private reloads: number[] = [];

  /**
   * The game's page went (Electron's render-process-gone `reason`) at `now` (ms): whether to load it again. A clean exit
   * (the window closing, the app quitting) is no crash.
   */
  gone(reason: string, now: number): boolean {
    if (reason === 'clean-exit') return false;
    this.reloads = this.reloads.filter((at) => now - at < RELOAD_WINDOW_MS);
    if (this.reloads.length >= RELOAD_LIMIT) return false;
    this.reloads.push(now);
    return true;
  }
}
