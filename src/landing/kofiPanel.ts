// Legacy weekly-panel rules kept as pure helpers for existing callers and tests. The site no longer starts a weekly
// support or community panel from PLAY; the shared chrome links Reddit directly.
export const KOFI_GAP_MS = 7 * 24 * 60 * 60 * 1000;

/** Whether the legacy panel would be due: never shown, or shown 7 days ago or more; a future stamp counts as now. */
export function kofiDue(stored: string | null, now: number): boolean {
  if (stored === null) return true;
  const at = Number(stored);
  if (!Number.isFinite(at) || at <= 0) return true;
  return now - Math.min(at, now) >= KOFI_GAP_MS;
}

/** Whether a page belongs to the website rather than the desktop app or a page under play/. */
export function kofiPage(pathname: string, desktop: boolean): boolean {
  if (desktop) return false;
  return !pathname.split('/').includes('play');
}

/** Whether a click is a plain one the legacy panel could have held. */
export function plainClick(click: { button: number; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean }) {
  return click.button === 0 && !click.ctrlKey && !click.metaKey && !click.shiftKey && !click.altKey && !click.defaultPrevented;
}
