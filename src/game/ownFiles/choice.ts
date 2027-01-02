// Which game files this browser plays with (HOR-491): the player's own, extracted here from their Diablo II and served
// by the service worker (tools/web/sw.ts), or the site's hosted d2/. Kept in localStorage, as the language is: the
// setup screen (setup.ts) sets it, the game's page reads it before it loads a file (d2url.ts, gate.ts).

const KEY = 'd2s:files';

export type FilesChoice = 'own' | 'hosted';

export function filesChoice(): FilesChoice | null {
  try {
    const kept = localStorage.getItem(KEY);
    return kept === 'own' || kept === 'hosted' ? kept : null;
  } catch {
    return null;
  }
}

export function setFilesChoice(choice: FilesChoice | null) {
  try {
    if (choice) localStorage.setItem(KEY, choice);
    else localStorage.removeItem(KEY);
  } catch {
    // No storage: the setup screen comes back next time.
  }
}

/** Whether this is the setup page, which wears the front end from the stored files while the rest extracts. */
export function onSetupPage() {
  return typeof location !== 'undefined' && /^\/setup(?:\/|\.html)?$/.test(location.pathname);
}

/**
 * Whether this page's d2/ files are the player's own: the setup page's always; the game's when the player chose them
 * and the service worker is there to serve them (a hard reload bypasses it, and the hosted files answer then).
 */
export function ownFilesInUse() {
  if (typeof navigator === 'undefined' || typeof location === 'undefined') return false;
  if (onSetupPage()) return true;
  return filesChoice() === 'own' && !!navigator.serviceWorker?.controller;
}
