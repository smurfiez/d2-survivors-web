// COPY TO OFFLINE (HOR-8632, the owner, 25 Nov): an account's online save copied into this device's offline play, each
// mode to its own, the whole save in place of the offline one. Online nothing changes: the server's save stays as it
// is, and nothing goes back the other way (offline play is never ranked).
//
// ACCOUNT's screen (frontend/onlineScreen.ts) asks the server for the mode's save, says what the offline save it
// replaces holds where it holds any, and on COPY stages the copy here and reloads into that mode. The page that opens
// writes it (takeCopy, from main.ts once its mode is settled and before anything reads the save): a page only ever
// writes its own mode's save (saveMode.ts), and the page that asked may hold the other mode's, or its own in memory.
import { rememberedClass } from '../classSelect.ts';
import { adoptOnlineCopy, warlockKept } from '../meta.ts';
import { warlockInstalled } from '../classes/warlockInstalled.ts';
import { hasWarlock } from '../warlockSave.ts';
import { hardcoreRefusal } from '../modeSwitch.ts';
import { onlinePage, saveMode, storeMode, type SaveMode } from '../saveMode.ts';
import { tell } from '../saveTrouble.ts';
import { copied, copiedClosed, COPY_FAILED, COPY_KEPT, COPY_WARLOCK } from './lines.ts';
import { leaveOnline } from './page.ts';

/**
 * The copy waiting for the next page, in sessionStorage: `{ mode, save, closed }`, the server's save as it sent it, and
 * whether online play had closed for good (HOR-8637: the main menu then says the online save stays readable a while).
 */
export const COPY_KEY = 'd2s:copy-offline';

/** Why the copy can't go to `mode` on this device: Hardcore's own refusal (modeSwitch.ts), else null. */
export function copyRefusal(mode: SaveMode): string | null {
  return mode === 'hardcore' ? hardcoreRefusal() : null;
}

/**
 * The copy staged for the next page, and the page reloaded into `mode`'s offline play (the title, where the copy is
 * said; an online page leaves online for it). False where the browser kept neither the copy nor the mode, and nothing
 * changed.
 */
export function stageCopy(mode: SaveMode, save: Record<string, unknown>, reload = () => leaveOnline(), closed = false): boolean {
  try {
    sessionStorage.setItem(COPY_KEY, JSON.stringify({ mode, save, ...(closed && { closed: true }) }));
  } catch {
    return false;
  }
  if (!storeMode(mode)) {
    dropCopy();
    return false;
  }
  reload();
  return true;
}

function dropCopy() {
  try {
    sessionStorage.removeItem(COPY_KEY);
  } catch {
    // Nothing kept to drop.
  }
}

/**
 * Once, as an offline page opens, its mode settled: the copy the page before staged, written as this mode's save, and
 * the main menu's popup saying so. A copy for the other mode (Hardcore refused here, so the page opened Softcore) is
 * dropped and said to have failed. True where a copy was written.
 */
export function takeCopy(): boolean {
  let text: string | null;
  try {
    text = sessionStorage.getItem(COPY_KEY);
  } catch {
    return false;
  }
  if (!text) return false;
  dropCopy();
  if (onlinePage()) return false;
  let staged: { mode?: unknown; save?: unknown; closed?: unknown };
  try {
    staged = JSON.parse(text) as typeof staged;
  } catch {
    return false;
  }
  const mode = staged.mode === 'hardcore' || staged.mode === 'softcore' ? staged.mode : null;
  const save = staged.save && typeof staged.save === 'object' && !Array.isArray(staged.save) ? (staged.save as Record<string, unknown>) : null;
  const written = !!mode && !!save && mode === saveMode() && adoptOnlineCopy(save, rememberedClass() ?? 'sorceress');
  if (written) tell('online:copied', staged.closed === true ? copiedClosed(mode) : copied(mode));
  else tell('online:copy-failed', save && !warlockInstalled && hasWarlock(save) ? COPY_WARLOCK : warlockKept() ? COPY_KEPT : COPY_FAILED);
  return written;
}
