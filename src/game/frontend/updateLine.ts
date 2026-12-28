// What the corner's update line says (HOR-396), from what the desktop app's updater is doing (desktop/updates.ts,
// through frontend/updates.ts). Pure, so tests can read it; updateStatus.ts draws it.

/** desktop/api.ts's UpdateStatus: `at` is when it began, by Date.now(). */
export type UpdateStatus =
  | { kind: 'idle' }
  | { kind: 'checking'; at: number }
  | { kind: 'downloading'; percent: number; at: number }
  | { kind: 'ready'; build: string; at: number; retry?: boolean; manual?: boolean; stale?: boolean; unranked?: boolean }
  | { kind: 'installing'; at: number }
  | { kind: 'current'; at: number }
  | { kind: 'error'; at: number; manual?: boolean }
  /** The website's: the site serves another build than the page's (webBuild.ts, HOR-2079). */
  | { kind: 'reload'; build: string; at: number; stale?: boolean; unranked?: boolean };

export interface UpdateLine {
  text: string;
  /** One of D2's text colours: tan while it works, gold once a build waits. */
  color: 'tan' | 'gold';
  /** Clicked, it restarts into the new build (the website's reloads). */
  restart: boolean;
  /** 0 to 1: "Up to date" fades out. */
  alpha: number;
}

/** "Up to date" stays this long, then fades over FADE_MS. */
export const UP_TO_DATE_MS = 2500;
export const FADE_MS = 1000;

/**
 * The line for `status`, or null when there's nothing to say. On the menus every state shows; in a run only a build
 * waiting for its restart and the restart itself, so nothing else draws the eye from the fight. The website's new build
 * shows only `atRest` (webBuild.ts: the menus and the camp, never a run), as a reload there loses nothing, and says "tap"
 * on a touch screen (HOR-2443).
 */
export function updateLine(status: UpdateStatus, inRun: boolean, now: number, atRest = !inRun, touch = false): UpdateLine | null {
  if (status.kind === 'reload') {
    if (!atRest) return null;
    // A balance release replaced this page's build: its Terror runs stop counting on the leaderboard (HOR-3851).
    if (status.stale) return { text: touch ? 'Balance changed: tap to reload, or your Terror runs stop counting' : 'Balance changed: click to reload, or your Terror runs stop counting', color: 'gold', restart: true, alpha: 1 };
    // A release Terror runs need to rank replaced it (HOR-5971, build.json's `checks`).
    if (status.unranked) return { text: touch ? "A new build is ready: tap to reload, or your Terror runs won't rank" : "A new build is ready: click to reload, or your Terror runs won't rank", color: 'gold', restart: true, alpha: 1 };
    return { text: touch ? 'A new build is ready: tap to reload' : 'A new build is ready: click to reload', color: 'gold', restart: true, alpha: 1 };
  }
  if (status.kind === 'ready') {
    // The installer gave up on this build last time (HOR-1306): the old one opened again. Or a balance release replaced
    // the app's build, and its Terror runs stop counting on the leaderboard (HOR-3851, the desktop's since HOR-4054).
    // It gave up again and again (HOR-9412): the installer, from the download page, to run by hand.
    const text = status.manual
      ? "Update didn't install: click to get the installer"
      : status.retry
        ? "Update didn't install: click to retry"
        : status.stale
          ? 'Balance changed: click to restart, or your Terror runs stop counting'
          : status.unranked
            ? "Update ready: click to restart, or your Terror runs won't rank"
            : 'Update ready: click to restart';
    return { text, color: 'gold', restart: true, alpha: 1 };
  }
  // RESTART TO UPDATE pressed, wherever: the window goes in a moment and the installer runs (HOR-1305).
  if (status.kind === 'installing') return { text: 'Updating: the game opens again by itself', color: 'tan', restart: false, alpha: 1 };
  if (inRun) return null;
  switch (status.kind) {
    case 'checking':
      return { text: 'Checking for updates...', color: 'tan', restart: false, alpha: 1 };
    case 'downloading':
      // At 100% the download is in, and the app checks and unpacks it (Squirrel's copy on a Mac): a few seconds more.
      return { text: status.percent >= 100 ? 'Preparing update...' : `Downloading update ${status.percent}%`, color: 'tan', restart: false, alpha: 1 };
    case 'error':
      // The download stalled again and again this launch (HOR-9412): no more looks, the installer by hand. Else nothing:
      // the next look tries again.
      return status.manual ? { text: "Update didn't download: click to get the installer", color: 'gold', restart: true, alpha: 1 } : null;
    case 'current': {
      const age = now - status.at;
      if (age < 0 || age >= UP_TO_DATE_MS + FADE_MS) return null;
      const alpha = age < UP_TO_DATE_MS ? 1 : 1 - (age - UP_TO_DATE_MS) / FADE_MS;
      return { text: 'Up to date', color: 'tan', restart: false, alpha };
    }
    default:
      return null;
  }
}
