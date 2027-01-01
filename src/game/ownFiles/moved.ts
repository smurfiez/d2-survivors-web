// The move to the player's own files (HOR-718, HOR-497), in two stages, by the site's hosted-files switch (site.ts):
//   - The transition, the switch on: the hosted files still play, and the setup's HOSTED FILES carries a warning
//     (setup.ts). The one-time notice over the main menu that said so too is gone with the first visit's notes
//     (HOR-1053).
//   - The cut-off, the switch off: a player who played with the hosted files before is told once, on the setup
//     screen (MOVED), that the game runs on their own files now and their heroes are safe.
// The desktop app plays from the player's install already and says none of it. The words are here alone; Korean is
// ko.json's.

import { SITE_HOME } from '../site.ts';

/** Running inside the desktop app (desktop/main.ts serves the game from app://), which plays the player's own files. */
export const IN_APP = globalThis.location?.protocol === 'app:';

interface ShellScope {
  __d2sElectrobunShell?: unknown;
  __d2sElectrobunSignIn?: unknown;
  __d2sElectrobunReplay?: unknown;
}

/**
 * The Electrobun desktop shell: its preload sets `__d2sElectrobunShell` and its bridges (tools/electrobun/src/bun/preload.js).
 * It loads the deployed site over https, so IN_APP is false there; the bridges stand in for older installed shells.
 */
export function inElectrobun(scope: ShellScope = globalThis as ShellScope): boolean {
  return scope.__d2sElectrobunShell === true || typeof scope.__d2sElectrobunSignIn === 'function' || Boolean(scope.__d2sElectrobunReplay);
}

/** Running inside the Electrobun desktop shell (not a browser, not the old app:// shell). */
export const IN_ELECTROBUN = inElectrobun();

/** The desktop app's download, on the website (its download section, HOR-497), in place of a page of the game's. */
export const DOWNLOAD_PAGE = `${SITE_HOME}#download`;

/**
 * The setup screen's words for a player who played with the hosted files: short, and the stones under them say the
 * rest (USE MY OWN FILES…, DESKTOP APP, SAVES).
 */
export const MOVED = {
  heading: 'The game now uses your own files',
  lines: [
    'D2 Survivors now plays from your own Diablo II or Diablo II: Resurrected files.',
    'Your heroes are safe in this browser, and SAVES works without game files.',
  ],
} as const;

/** Kept once the words have shown: a flag of this browser's, not the save's, since it's about this website. */
const TOLD = 'd2s:own-files-told';

/**
 * Whether the setup screen opens on MOVED: a player whose choice was the hosted files (`choice`, choice.ts) who hasn't
 * been told. No storage: never, since it would show every visit (the setup's own first page says the same, shorter).
 */
export function movedNoticeDue(choice: string | null) {
  if (choice !== 'hosted') return false;
  try {
    return localStorage.getItem(TOLD) !== '1';
  } catch {
    return false;
  }
}

/** MOVED has shown: never again in this browser. */
export function movedNoticeShown() {
  try {
    localStorage.setItem(TOLD, '1');
  } catch {
    // As above.
  }
}
