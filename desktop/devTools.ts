// Chromium's developer tools in the desktop app (HOR-9450): a development build keeps them; a packaged app has none.
// Outside code has driven the game's save actions (HOR-8849). Some of it ran in our
// unmodified app, their code `<anonymous>` frames: pasted into the page's console, which the release's View menu
// opened (Toggle DevTools). A packaged app offers no menu item and no DevTools in any window, and one started with
// Chromium's remote-debugging switches (a console from outside the window) quits before it opens one, unless it runs
// on a data folder of its own (D2S_USER_DATA naming another than the app's own): the perf tools drive an installed app
// so (tools/perf/electron.ts `binary`: fireKit.ts, longrun.ts), on a fresh folder. Node's inspector on the main process
// (--inspect, NODE_OPTIONS, ELECTRON_RUN_AS_NODE) is shut by Electron's fuses, flipped as the app is packed
// (electron-builder.json `electronFuses`). That's a speed bump, not a lock: nothing a player's machine runs can be. The page's own note of outside code (HOR-9108) and the replays stay what proves a cheat. Runs in the
// main process, apart from Electron for tests.

/** Whether a window may open DevTools: in a development build alone (Electron's `app.isPackaged` false). */
export const devToolsAllowed = (packaged: boolean) => !packaged;

/** Chromium's switches that open the page to a debugger from outside the window. */
export const DEBUG_SWITCHES = ['remote-debugging-port', 'remote-debugging-pipe'] as const;

/**
 * Whether the data folder D2S_USER_DATA chose (`chosen`, resolved) is one of the app's own (`own`: the live app's and
 * the beta's default folders): a folder of its own is neither. Without the variable, the app's own. `caseless` where
 * the system's paths ignore case (Windows, a Mac).
 */
export function ownDataFolder(chosen: string | undefined, own: string[], caseless: boolean): boolean {
  if (!chosen) return false;
  const key = (path: string) => {
    const trimmed = path.replace(/[\\/]+$/, '');
    return caseless ? trimmed.toLowerCase() : trimmed;
  };
  return !own.some((folder) => key(folder) === key(chosen));
}

/**
 * The remote-debugging switch a packaged app was started with, or null (`has`, Electron's `app.commandLine.hasSwitch`).
 * A development build may have any, and so may an app on a data folder of its own (`ownData`, `ownDataFolder`).
 */
export function debugSwitch(packaged: boolean, has: (name: string) => boolean, ownData: boolean): string | null {
  if (!packaged || ownData) return null;
  return DEBUG_SWITCHES.find((name) => has(name)) ?? null;
}
