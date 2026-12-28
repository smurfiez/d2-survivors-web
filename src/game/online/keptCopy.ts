// The online save kept on this device (HOR-8637; the owner, 25 Nov: online play may shut for good, and players must
// always be able to take their save first). COPY TO OFFLINE (copyOffline.ts) reads the save from the server; a server
// gone entirely can't be read, so each mode's last online save is also kept here as the online page plays it: the
// server's JSON as it loaded, then the game's copy each time it settles with the server, with the time. PLAY ONLINE's
// CAN'T CONNECT panel offers COPY TO OFFLINE from it, dated ("Your online Softcore save as of ...").
//
// - **Never the offline save.** A key of its own, outside saveKeys (saveMode.ts): loadSave, the backups, SAVES' export
//   and the desktop app's save copy never read it. Its one reader is COPY TO OFFLINE, which writes it through
//   meta.ts adoptOnlineCopy, marked fromOnline, as a copy read from the server is.
// - **Small, or not at all.** One per mode, the newest written over the last, at most KEPT_MOST_CHARS. Storage that
//   refuses it (full, a private window) keeps the one before, said nowhere: it's a spare. And it gives way when the
//   offline save needs the room (saveTrouble.ts makeRoomForSave): a copy of what the server holds is worth less
//   than the save the device holds alone.
// - **Never mid-run.** During an online run the game's copy holds what the run did since its last batch, which the
//   server may never take, so the copy waits for the run's end (the save the server ended it on).
import { makeRoomForSave } from '../saveTrouble.ts';
import { KEPT_PREFIX, type SaveMode } from '../saveMode.ts';

/** Where each mode's copy is kept. A preview (/next/) keeps its own under its prefix and never copies the live one's. */
export const keptKey = (mode: SaveMode) => `${KEPT_PREFIX}${mode}`;
/**
 * The largest copy kept (characters of its JSON); a save past it isn't kept. Saves run to a few hundred thousand. Doubled
 * for online play's end (HOR-9749): after it this copy is the only one left, and storage without the room refuses it.
 */
export const KEPT_MOST_CHARS = 3_000_000;
/** How long the game's copy rests, settled, before it's kept: the camp's moves come in bursts. */
export const KEEP_AFTER_MS = 5_000;

/** A kept copy: the account it's of, when it was kept (epoch ms), and the save as the server sends it. */
export interface KeptCopy {
  mode: SaveMode;
  account: string;
  at: number;
  save: Record<string, unknown>;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** `save`, `account`'s in `mode`, kept as of `at`. False where it's too big or storage refused it (the last one stays). */
export function keepCopy(mode: SaveMode, account: string, save: unknown, at = Date.now()): boolean {
  if (!isRecord(save) || !account) return false;
  let text: string;
  try {
    text = JSON.stringify({ mode, account, at, save });
  } catch {
    return false;
  }
  if (text.length > KEPT_MOST_CHARS) return false;
  try {
    localStorage.setItem(keptKey(mode), text);
    return true;
  } catch {
    // Full or blocked: the copy before stays, dated as it was.
    return false;
  }
}

/** `mode`'s kept copy, `account`'s where one is named; null where there's none, or it doesn't read. */
export function keptCopy(mode: SaveMode, account?: string): KeptCopy | null {
  let text: string | null;
  try {
    text = localStorage.getItem(keptKey(mode));
  } catch {
    return null;
  }
  if (!text) return null;
  try {
    const kept = JSON.parse(text) as Partial<KeptCopy>;
    if (kept.mode !== mode || typeof kept.account !== 'string' || !Number.isSafeInteger(kept.at) || !isRecord(kept.save)) return null;
    if (account !== undefined && kept.account !== account) return null;
    return kept as KeptCopy;
  } catch {
    return null;
  }
}

/** Both modes' copies dropped, for the offline save's room: whether one was there. */
export function dropKept(): boolean {
  let dropped = false;
  for (const mode of ['softcore', 'hardcore'] as const) {
    try {
      if (localStorage.getItem(keptKey(mode)) === null) continue;
      localStorage.removeItem(keptKey(mode));
      dropped = true;
    } catch {
      // Storage that throws holds nothing to drop.
    }
  }
  return dropped;
}
makeRoomForSave(dropKept);

/** What the keeper needs of the online page's sync (sync.ts OnlineSync). */
export interface KeptSync {
  readonly save: object;
  readonly busy: boolean;
  run: unknown;
}

/**
 * The online page's keeper: `soon` after each change the sync makes or hears, the game's copy kept once it has rested
 * KEEP_AFTER_MS with nothing waiting and no run open; `now` as the page hides.
 */
export function copyKeeper(mode: SaveMode, account: string, sync: KeptSync, clock = () => Date.now()) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const now = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (sync.busy || sync.run) return false;
    return keepCopy(mode, account, sync.save, clock());
  };
  // Still waiting on the server, or in a run: asked again after another rest, till it's settled.
  const rested = () => {
    timer = null;
    if (sync.busy || sync.run) soon();
    else now();
  };
  const soon = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(rested, KEEP_AFTER_MS);
  };
  return { soon, now };
}

/** A kept copy's time as the panel says it: this device's clock, `2026-11-25 14:02`, in every language. */
export function keptWhen(at: number): string {
  const d = new Date(at);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
