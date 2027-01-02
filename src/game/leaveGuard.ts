// Asking before the page leaves a run (HOR-1251). On the website, Back by keyboard or trackpad, Ctrl+W and F5 left a run
// in one stroke: the run is saved as the page goes (runSave.ts), but CONTINUE starts the act over, so the act's progress
// was lost. While a run is up a desktop browser now asks first ("Leave site?"), as it does for a form left unsent.
//
// - Never in the desktop app shells (app:// or Electrobun): there a cancelled beforeunload keeps the window from closing,
//   and its Quit, Re-extract and update restart would stall on it. Nor in a browser a tool drives (navigator.webdriver:
//   the harness, the smoke gate, the video tools), whose navigations mid-run would stall on the prompt.
// - Never on mobile/handheld browsers or inside the Android APK shell: Android WebView and mobile browsers surface a
//   disruptive "Leave this page?" prompt on reloads/navigations, while pagehide/visibilitychange already saves the run.
// - The game's own ways off the page (the display-lost notice's reload, a language change, the fresh start, the own-files
//   setup, a page back from the back/forward cache) go through leaveOnPurpose, which never asks.

import { isHandheld } from './device.ts';
import { inElectrobun } from './ownFiles/moved.ts';

/** True once the game itself is taking the page away: nothing asks. */
let onPurpose = false;

export interface LeaveGuardEnv {
  desktop: boolean;
  automated: boolean;
  mobile?: boolean;
}

/**
 * Classifies `scope` (normally `window`) for `guardLeaving`: desktop app shells (legacy `app:` and Electrobun),
 * automated browsers (`navigator.webdriver`), and mobile/handheld browsers or the Android APK shell (`isHandheld`).
 */
export function leaveGuardEnv(scope: any = globalThis): LeaveGuardEnv {
  const loc = scope?.location;
  const nav = scope?.navigator;
  return {
    desktop: loc?.protocol === 'app:' || Boolean(scope && inElectrobun(scope)),
    automated: nav?.webdriver === true,
    mobile: isHandheld(scope),
  };
}

/**
 * Asks before `target` (the window) unloads while `runUp()`, on desktop web browsers: not in the desktop app shells,
 * not on mobile/handheld browsers or the Android APK shell, nor in a browser a tool drives (`automated`).
 * Returns the listener, or null where none was added.
 */
export function guardLeaving(
  target: EventTarget,
  runUp: () => boolean,
  { desktop, automated, mobile = false }: LeaveGuardEnv,
): ((e: Event) => void) | null {
  if (desktop || automated || mobile) return null;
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
