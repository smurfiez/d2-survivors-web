// A page that plays online (HOR-7088, docs/reference/online.md "In the game"). As Softcore and Hardcore are (modeSwitch.ts),
// online and offline are one to a page: PLAY ONLINE's way into the camp reloads into a page that plays the server's
// save in that mode, and PLAY OFFLINE's from it reloads back, so nothing in memory crosses and no write of an online
// page can reach the device's saves. The tab's word for it is kept in sessionStorage, so a reload stays online and a
// new visit opens offline.
//
// As the page opens (main.ts, before anything reads a save) an online page asks the server for its account and save:
// the save becomes the game's copy, held in memory (meta.ts useSaveStore), its keys apart from the device's
// (saveMode.ts fixOnline), and kept with the server's by the sync (sync.ts). Where the server can't be reached or the
// session has ended, the page opens offline instead and the main menu says why.
import { stopPlayKnobs } from '../config.ts';
import { leaveOnPurpose } from '../leaveGuard.ts';
import { tellTierBoxes, useSaveStore, type Save } from '../meta.ts';
import { campAfterReload } from '../modeSwitch.ts';
import { fixOnline, type SaveMode } from '../saveMode.ts';
import { tell } from '../saveTrouble.ts';
import { desktopTransport, OnlineClient, webTransport, type OnlineAccount } from './api.ts';
import { onlineApi } from './config.ts';
import { recoverRuns, type OnlineRun } from './run.ts';
import { serverLanguage } from '../lang/index.ts';
import { campUpdating, DELETED, NOTE_BANNED, NOTE_FULL, NOTE_INVITE, NOTE_OVER, NOTE_SIGNED_OUT, NOTE_UNREACHABLE, noteClosed, ownerLine, reloadEnded, type Popup } from './lines.ts';
import { copyKeeper, keepCopy } from './keptCopy.ts';
import { copiesOver } from './closing.ts';
import { clockText, NoticeBoard, readNotice } from './notice.ts';
import { OnlineSync, type SyncHooks } from './sync.ts';
import type { OpenRedrafts } from '../redraftSteps.ts';

/** The tab's word that its pages play online, and in which mode. */
const ONLINE_KEY = 'd2s:online';

/**
 * Whether an error says online play is shut (the server's 503, HOR-7092: `closed` by the owner's switch, or
 * `tables_missing`), each with the owner's line where he set one.
 */
export const shut = (error: string | undefined) => error === 'closed' || error === 'tables_missing';

/** The game's client for this build's server, the desktop app's way or the website's; null where online is off. */
export function onlineClient(api = onlineApi()): OnlineClient | null {
  if (!api) return null;
  return new OnlineClient(desktopTransport(api) ?? webTransport(api));
}

/** This device's word that it has said the tier boxes' notes for an account's save in a mode (tierBoxesOnce). */
const BOXES_TOLD = 'd2s:tierBoxesTold';

/**
 * The tier boxes the server ran on the online save (HOR-8337, meta.ts boxTiers, as its upgrade brings the save to
 * SAVE_VERSION 22): the main menu's note for each class they moved, once on this device for the account and mode. The
 * save keeps what moved (Save.tierBoxes.moved), and no camp action may write it, so the word is the device's.
 */
export function tierBoxesOnce(account: string, mode: SaveMode, save: Pick<Save, 'tierBoxes'>) {
  const moved = save.tierBoxes?.moved;
  if (!moved || !Object.keys(moved).length) return;
  const key = `${BOXES_TOLD}:${account}:${mode}`;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
  } catch {
    return;
  }
  tellTierBoxes(moved);
}

/** The mode this tab's pages play online in, or null: offline. */
export function askedOnline(): SaveMode | null {
  try {
    const mode = sessionStorage.getItem(ONLINE_KEY);
    return mode === 'softcore' || mode === 'hardcore' ? mode : null;
  } catch {
    return null;
  }
}

/** Reloads into `mode`'s online camp (PLAY ONLINE's SOFTCORE or HARDCORE). */
export function enterOnline(mode: SaveMode) {
  try {
    sessionStorage.setItem(ONLINE_KEY, mode);
  } catch {
    return;
  }
  campAfterReload(mode);
  leaveOnPurpose(() => location.reload());
}

/**
 * Reloads into offline play (PLAY OFFLINE from an online page, or the session gone); `why`, the main menu's note on
 * the page it opens (tellLeftNote).
 */
export function leaveOnline(toCamp = false, why?: LeftWhy) {
  try {
    sessionStorage.removeItem(ONLINE_KEY);
    if (why) sessionStorage.setItem(LEFT_KEY, why);
  } catch {
    // No session storage: no online page either.
  }
  if (toCamp) campAfterReload(null);
  leaveOnPurpose(() => location.reload());
}

/** The online page as it opened: its account, its sync, and the hooks the game fills in. */
export interface OnlinePage {
  mode: SaveMode;
  account: OnlineAccount;
  client: OnlineClient;
  sync: OnlineSync;
  hooks: SyncHooks;
  /** The run under way (HOR-7089, Game.withTicket), whose last batch goes as the page closes. */
  run: OnlineRun | null;
  /** What the camp says as it next opens (HOR-7092): a run the page before left, ended as this one opened. */
  campNotes: Popup[];
}

let page: OnlinePage | null = null;

/** This page's online play, once open; null on an offline page. */
export const onlineHere = () => page;

/**
 * What a pushed admin save restore (import, rollback or lineage restore) asks this
 * online page to do: an idle camp reloads the authoritative save in place through
 * OnlineSync, while a run under way needs a page reload because the server has
 * already aborted it. Pushes for another account or mode are ignored.
 */
export function restoredSaveDecision(live: OnlinePage, msg: unknown): 'reload' | 'reload_save' | null {
  const detail = msg && typeof msg === 'object' ? (msg as Record<string, unknown>) : null;
  if (!detail || detail.type !== 'save_restored') return null;
  if (detail.accountId !== live.account.id || detail.mode !== live.mode) return null;
  return (live.run || live.sync.run) ? 'reload' : 'reload_save';
}

/** Listen for pushed save restores on this page; returns a function to stop listening. */
export function listenSaveRestored(live: OnlinePage): () => void {
  const listener = (ev: Event) => {
    const action = restoredSaveDecision(live, (ev as Event & { detail?: unknown }).detail);
    if (action === 'reload') globalThis.location?.reload?.();
    else if (action === 'reload_save') void live.sync.reload('save_restored');
  };
  globalThis.addEventListener?.('d2s:save-restored', listener);
  const queued = (globalThis as { __d2sLastPush?: unknown }).__d2sLastPush;
  if (queued && restoredSaveDecision(live, queued)) {
    const queuedEvent = new Event('d2s:save-restored') as Event & { detail?: unknown };
    queuedEvent.detail = queued;
    listener(queuedEvent);
  }
  return () => globalThis.removeEventListener?.('d2s:save-restored', listener);
}


/** Why the last page went back to offline play, kept for the tab across the reload so the main menu says it (HOR-7092). */
const LEFT_KEY = 'd2s:online-left';
export type LeftWhy = 'signedOut' | 'banned' | 'deleted';
const LEFT_NOTES: Record<LeftWhy, Popup> = { signedOut: NOTE_SIGNED_OUT, banned: NOTE_BANNED, deleted: DELETED };

/** An offline page's note from the online page before it (signed out or banned while playing, the account deleted). */
export function tellLeftNote() {
  let why: string | null = null;
  try {
    why = sessionStorage.getItem(LEFT_KEY);
    sessionStorage.removeItem(LEFT_KEY);
  } catch {
    return;
  }
  const note = why ? LEFT_NOTES[why as LeftWhy] : undefined;
  if (note) tell(`online:left:${why}`, note);
}

/**
 * Opens this page online in `mode`, before anything reads a save: the account and the save asked for, the save made
 * the game's copy and the page's keys kept apart. Null where it can't: the tab's word is dropped and the page opens
 * offline, said so on the main menu.
 */
export async function openOnlinePage(mode: SaveMode, client = onlineClient()): Promise<OnlinePage | null> {
  const fail = (note: Popup = NOTE_UNREACHABLE) => {
    try {
      sessionStorage.removeItem(ONLINE_KEY);
    } catch {
      // Nothing kept to drop.
    }
    tell(`online:closed:${note.title}`, note);
    return null;
  };
  if (!client) return fail();
  // Online play over and the server gone (HOR-9749): nothing asked.
  if (copiesOver()) return fail(NOTE_OVER);
  // A run the last page left open ends first (HOR-7089): a reload mid-run, its Hardcore tail sent if the device kept
  // one. The save read after it is the one the server ended the run on.
  const campNotes: Popup[] = [];
  await recoverRuns(client, mode, (ended) => campNotes.push(reloadEnded(ended.locked))).catch(() => null);
  const [me, loaded] = await Promise.all([client.me(), client.load(mode)]);
  // Each why its own note (the design, moments 3 and 4): signed out, banned, full, shut, or the server unreached.
  const refused = me.status !== 200 ? me : loaded;
  if (refused.status === 401) return fail(NOTE_SIGNED_OUT);
  if (refused.status === 403 && refused.body.error === 'banned') return fail(NOTE_BANNED);
  // The beta's code taken back since PLAY ONLINE let the account in (HOR-7814): PLAY ONLINE asks for another.
  if (refused.status === 403 && refused.body.error === 'invite_needed') return fail(NOTE_INVITE);
  if (refused.status === 503 && refused.body.error === 'full') return fail(NOTE_FULL);
  if (refused.status === 503 && shut(refused.body.error)) {
    // Shut for an online update (HOR-7716): when it's back, in the player's clock.
    const board = new NoticeBoard();
    board.heard(readNotice(refused.body, Date.now(), true));
    const back = board.backAt();
    const line = ownerLine(refused.body.line, serverLanguage());
    return fail(board.updating ? campUpdating(back === null ? null : clockText(back), line) : noteClosed(line));
  }
  if (me.status !== 200 || loaded.status !== 200 || !me.body.account || !loaded.body.save) return fail();
  if (!fixOnline(mode)) return fail();
  // An online page from here on: no knob of the address's changes what plays on it, in any build (HOR-8172).
  stopPlayKnobs();
  const save = loaded.body.save as unknown as Save;
  // The game holds this one object as its save: the sync changes it in place, and nothing is written to the device.
  useSaveStore({ load: () => save, write: () => {} });
  const hooks: SyncHooks = { reset: () => {}, changed: () => {}, trouble: () => {} };
  // The save kept on the device for COPY TO OFFLINE, should the server ever be gone (keptCopy.ts, HOR-8637): as it
  // loaded, then as the game's copy settles with the server.
  const account = me.body.account;
  keepCopy(mode, account.id, loaded.body.save);
  tierBoxesOnce(account.id, mode, save);
  let keeper: ReturnType<typeof copyKeeper> | null = null;
  // The hooks are the game's, filled in once it's up: these forward to whatever it put there.
  const sync = new OnlineSync(client, mode, save, loaded.body.version, {
    reset: (why) => (hooks.reset(why), keeper?.soon()),
    changed: () => (hooks.changed(), keeper?.soon()),
    trouble: (why, line) => hooks.trouble(why, line),
    settled: () => (hooks.settled?.(), keeper?.soon()),
    taken: () => keeper?.soon(),
  });
  keeper = copyKeeper(mode, account.id, sync);
  // Akara's re-drafts open on the server (HOR-7599): the game takes its hero's up again (Game.ts redraftOnline).
  sync.redrafts = (loaded.body.redrafts as OpenRedrafts | undefined) ?? {};
  // What's waiting goes as the page hides (a closed tab, the app quitting), outliving it; a run's last batch as it closes.
  globalThis.addEventListener?.('pagehide', () => {
    if (page?.run) page.run.leave();
    else void sync.flush(true);
    keeper?.now();
  });
  globalThis.addEventListener?.('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    if (page?.run) page.run.hidden();
    else void sync.flush(true);
  });
  page = { mode, account, client, sync, hooks, run: null, campNotes };
  listenSaveRestored(page);
  return page;
}
