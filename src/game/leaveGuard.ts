// Asking before the page leaves a run (HOR-1251). On the website, Back by keyboard or trackpad, Ctrl+W and F5 left a run
// in one stroke: the run is saved as the page goes (runSave.ts), but CONTINUE starts the act over, so the act's progress
// was lost. While a run is up the browser now asks first ("Leave site?"), as it does for a form left unsent.
//
// - Never in the desktop app: there a cancelled beforeunload keeps the window from closing, and its Quit, Re-extract and
//   update restart would stall on it. Nor in a browser a tool drives (navigator.webdriver: the harness, the smoke gate,
//   the video tools), whose navigations mid-run would stall on the prompt.
// - The game's own ways off the page (the display-lost notice's reload, a language change, the fresh start, the own-files
//   setup, a page back from the back/forward cache) go through leaveOnPurpose, which never asks.
// - iOS's browsers ignore beforeunload: nothing changes there.

/** True once the game itself is taking the page away: nothing asks. */
let onPurpose = false;

/**
 * Asks before `target` (the window) unloads while `runUp()`, on the website: not in the desktop app, nor in a browser a
 * tool drives (`automated`). Returns the listener, or null where none was added.
 */
export function guardLeaving(target: EventTarget, runUp: () => boolean, { desktop, automated }: { desktop: boolean; automated: boolean }): ((e: Event) => void) | null {
  if (desktop || automated) return null;
  const listener = (e: Event) => {
    if (onPurpose || !runUp()) return;
    e.preventDefault();
    // Older browsers ask only for a returnValue set (Chrome before 119, Safari).
    (e as BeforeUnloadEvent).returnValue = '';
  };
  target.addEventListener('beforeunload', listener);
  return listener;
}

/** The game's own way off the page (`go`: a reload, the setup page): taken without asking. */
export function leaveOnPurpose(go: () => void) {
  onPurpose = true;
  go();
}

/** For tests: the page as it opened. */
export function resetLeaveGuard() {
  onPurpose = false;
}
