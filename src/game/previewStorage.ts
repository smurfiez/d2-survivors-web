// The preview build at d2survivors.example/next/ (deploy/deploy.sh --preview, HOR-512) shares the live site's origin, and
// with it localStorage: a branch's build would read and write the live game's save, and a save it wrote in a newer
// shape could leave the live build unable to read the player's heroes. So a preview keeps its own copy: each key under
// PREFIX, started from the live keys the first time a preview opens, so the playtest has the player's heroes, gold and
// settings, and nothing it does reaches the live game's. Built only into a preview (VITE_PREVIEW): main.ts imports
// this first, before any module reads storage: what it imports reads none as it loads.
import { diagnostics } from './diagnostics.ts';
import { KEPT_PREFIX, saveKeys } from './saveMode.ts';

/** REPORT's queue of reports to send (report.ts QUEUE_KEY): the live game's, never copied. */
export const REPORT_QUEUE = 'd2s:report-queue';

/** The preview's own keys: the live game's under this prefix. */
export const PREFIX = 'd2s-next:';
/**
 * Set as the live keys are copied, before the first of them: a preview that cleared its save doesn't get the live one
 * back, and nor does one whose copy ran out of room (HOR-8266: an iPhone's store, more than half full of the live
 * game's keys, refused the copy halfway, the flag was never set, and every page after, the beta's own reloads into a new
 * build too, copied the live save back over what the beta had played, START OVER and an imported save included).
 */
const COPIED = `${PREFIX}copied`;
/** The live game's own saves, copied first: what the beta plays with, should the room run out on what comes after. */
const SAVES = [saveKeys('softcore', true).save, saveKeys('hardcore', true).save];
/**
 * What the beta never copies (HOR-8266): the live game's keeping of its own saves, each as big as a save (the saves
 * START OVER and an import replaced, and what was set aside), which the beta has no use for and which doubled the room
 * the copy took; and REPORT's queue (report.ts), the live game's reports and their screenshots, never the beta's to send.
 * Nor the live server's online saves kept on the device (online/keptCopy.ts, HOR-8637): the beta plays another server.
 */
const LEFT_LIVE = (key: string) =>
  key === REPORT_QUEUE ||
  key.startsWith(KEPT_PREFIX) ||
  (['softcore', 'hardcore'] as const).some((mode) => {
    const keys = saveKeys(mode, true);
    return key === keys.beforeFreshStart || key === keys.beforeImport || key.startsWith(keys.aside);
  });

/**
 * The get, set and remove namespaceStorage put on Storage's prototype: the page's own, which diagnostics'
 * outsideScripts doesn't name as an outside script's (HOR-8284). Anything that replaces them after is still named.
 */
export const ownStorageFunctions = new WeakSet<object>();

/** Namespaces `storage` (the page's localStorage) under PREFIX: its get, set and remove, the only calls the game makes. */
export function namespaceStorage(storage: Storage) {
  const proto = Object.getPrototypeOf(storage) as Storage;
  const { getItem, setItem, removeItem } = proto;
  try {
    // A beta already playing its own save keeps it: one a build before HOR-8266 left unflagged copies nothing more.
    const own = SAVES.some((key) => getItem.call(storage, PREFIX + key) !== null);
    if (getItem.call(storage, COPIED) === null && own) setItem.call(storage, COPIED, '1');
    else if (getItem.call(storage, COPIED) === null) {
      const live: [string, string][] = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key !== null && !key.startsWith(PREFIX) && !LEFT_LIVE(key)) live.push([key, getItem.call(storage, key) ?? '']);
      }
      live.sort(([a], [b]) => Number(SAVES.includes(b)) - Number(SAVES.includes(a)));
      setItem.call(storage, COPIED, '1');
      // Each as far as there's room: one too big for what's left doesn't keep the small ones after it (the settings).
      const refused: string[] = [];
      let why: unknown;
      for (const [key, value] of live) {
        try {
          setItem.call(storage, PREFIX + key, value);
        } catch (error) {
          refused.push(key);
          why = error;
        }
      }
      if (refused.length) diagnostics.note('error', `beta: storage refused the copy of the live game's ${refused.join(', ')} (${String(why)})`);
    }
  } catch {
    // Storage that throws (a private window, full): the game already plays without it.
  }
  proto.getItem = function (this: Storage, key: string) {
    return getItem.call(this, this === storage ? PREFIX + key : key);
  };
  proto.setItem = function (this: Storage, key: string, value: string) {
    setItem.call(this, this === storage ? PREFIX + key : key, value);
  };
  proto.removeItem = function (this: Storage, key: string) {
    removeItem.call(this, this === storage ? PREFIX + key : key);
  };
  for (const fn of [proto.getItem, proto.setItem, proto.removeItem]) ownStorageFunctions.add(fn);
}

if (import.meta.env.VITE_PREVIEW) {
  try {
    namespaceStorage(localStorage);
  } catch {
    // No localStorage at all: nothing to keep apart.
  }
}
