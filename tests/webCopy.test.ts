// HOR-2928: a Chrome player came back from a crash and a restart to no save at all, every hero gone, the site's
// localStorage working and empty. The website now keeps backup copies of the save in IndexedDB (webCopy.ts), and plays
// the newest back when localStorage has none (meta.ts restoreWebCopy), as the desktop app does from its own (HOR-2418).
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import '../src/game/skills.ts';
import { loadSave, restoreWebCopy, startOver, writeSave } from '../src/game/meta.ts';
import { resetSaveTrouble, takeSaveNote, WEB_COPY_BACK_NOTE } from '../src/game/saveTrouble.ts';
import { COPY_EVERY_MS, keptCopies, useCopyStore, type CopyStore, type SaveCopy } from '../src/game/webCopy.ts';

const KEY = 'd2-survivors/save/v1';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** Noon on 20 Oct 2026, local time. */
const NOON = new Date(2026, 9, 20, 12).getTime();

/** A store in memory, with what's in it. */
function memoryStore() {
  const copies = new Map<number, SaveCopy>();
  const store: CopyStore = {
    all: async () => [...copies.values()],
    put: async (copy) => void copies.set(copy.at, copy),
    drop: async (at) => void copies.delete(at),
  };
  return { store, copies };
}

/** A save with progress: `gold` banked. */
function played(gold = 500) {
  const save = loadSave('sorceress');
  save.gold = gold;
  return save;
}

const goldOf = (copy: SaveCopy | undefined) => (copy ? (JSON.parse(copy.text) as { gold: number }).gold : null);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(NOON);
  resetSaveTrouble();
});

afterEach(() => {
  useCopyStore(null);
  vi.useRealTimers();
});

describe("the website's backup copies (webCopy.ts)", () => {
  test('keeps the newest three, and the last copy of each of the newest three days', () => {
    const copy = (at: number) => ({ at, text: String(at) });
    const today = [NOON + 4 * HOUR, NOON + 3 * HOUR, NOON + 2 * HOUR, NOON + HOUR, NOON].map(copy);
    const yesterday = [NOON - DAY + HOUR, NOON - DAY].map(copy);
    const before = [NOON - 2 * DAY, NOON - 3 * DAY, NOON - 4 * DAY].map(copy);
    const kept = keptCopies([...before, ...yesterday, ...today]).map((c) => c.at);
    expect(kept).toEqual([NOON + 4 * HOUR, NOON + 3 * HOUR, NOON + 2 * HOUR, NOON - DAY + HOUR, NOON - 2 * DAY]);
  });

  test('a save with progress is copied as it is written; one without is not', async () => {
    const { store, copies } = memoryStore();
    useCopyStore(store);
    writeSave(loadSave('sorceress'));
    await vi.advanceTimersByTimeAsync(COPY_EVERY_MS * 2);
    expect(copies.size).toBe(0);
    writeSave(played(500));
    await vi.waitFor(() => expect(copies.size).toBe(1));
    expect(goldOf([...copies.values()][0])).toBe(500);
  });

  test('at most one copy a minute, the newest save once it is past; an urgent write at once', async () => {
    const { store, copies } = memoryStore();
    useCopyStore(store);
    writeSave(played(1));
    await vi.waitFor(() => expect(copies.size).toBe(1));
    vi.setSystemTime(NOON + 1000);
    writeSave(played(2));
    writeSave(played(3));
    await vi.advanceTimersByTimeAsync(0);
    expect(copies.size).toBe(1);
    await vi.advanceTimersByTimeAsync(COPY_EVERY_MS);
    await vi.waitFor(() => expect(copies.size).toBe(2));
    expect(keptCopies([...copies.values()]).map(goldOf)).toEqual([3, 1]);
    vi.setSystemTime(Date.now() + 1000);
    writeSave(played(4), true);
    await vi.waitFor(() => expect(copies.size).toBe(3));
    expect(goldOf(keptCopies([...copies.values()])[0])).toBe(4);
  });

  test('older copies are dropped as new ones come, but each of the last three days keeps one', async () => {
    const { store, copies } = memoryStore();
    useCopyStore(store);
    for (let day = 0; day < 5; day++) {
      for (let hour = 0; hour < 4; hour++) {
        const at = NOON + day * DAY + hour * HOUR;
        vi.setSystemTime(at);
        writeSave(played(day * 10 + hour + 1), true);
        await vi.waitFor(() => expect([...copies.keys()]).toContain(at));
      }
    }
    await vi.advanceTimersByTimeAsync(0);
    expect(keptCopies([...copies.values()]).map(goldOf)).toEqual([44, 43, 42, 34, 24]);
    expect(copies.size).toBe(5);
  });

  test("with no save in localStorage, the newest copy is written back and the main menu says so", async () => {
    const { store } = memoryStore();
    useCopyStore(store);
    writeSave(played(777), true);
    await vi.advanceTimersByTimeAsync(0);
    localStorage.removeItem(KEY);
    expect(await restoreWebCopy()).toBe(true);
    expect(loadSave('sorceress').gold).toBe(777);
    expect(takeSaveNote()).toEqual(WEB_COPY_BACK_NOTE);
    expect(WEB_COPY_BACK_NOTE.title).toBe('Your save is back');
  });

  test('a save in localStorage with progress is never replaced; no copy, nothing happens', async () => {
    const { store } = memoryStore();
    useCopyStore(store);
    writeSave(played(777), true);
    await vi.advanceTimersByTimeAsync(0);
    writeSave(played(1));
    expect(await restoreWebCopy()).toBe(false);
    expect(loadSave('sorceress').gold).toBe(1);
    useCopyStore(memoryStore().store);
    localStorage.removeItem(KEY);
    expect(await restoreWebCopy()).toBe(false);
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(takeSaveNote()).toBeNull();
  });

  // HOR-4131, HOR-7269: a page that opened with no save and got no copy back (IndexedDB slower than RESTORE_WAIT_MS, or
  // 20261028.1's null record, HOR-5633) wrote a fresh save at once, and every page after it found a save and never
  // looked at the copies again, though they still held the real one (a fresh save is never copied).
  test('a fresh save no START OVER wrote gives way to the newest copy', async () => {
    const { store } = memoryStore();
    useCopyStore(store);
    writeSave(played(777), true);
    await vi.advanceTimersByTimeAsync(0);
    localStorage.removeItem(KEY);
    writeSave(played(0));
    expect(await restoreWebCopy()).toBe(true);
    expect(loadSave('sorceress').gold).toBe(777);
    expect(takeSaveNote()).toEqual(WEB_COPY_BACK_NOTE);
  });

  test('a save that cannot be read is kept aside, and the newest copy comes back', async () => {
    const { store } = memoryStore();
    useCopyStore(store);
    writeSave(played(777), true);
    await vi.advanceTimersByTimeAsync(0);
    localStorage.setItem(KEY, '{"version": 18, "gold": 99');
    expect(await restoreWebCopy()).toBe(true);
    expect(loadSave('sorceress').gold).toBe(777);
    expect(localStorage.getItem('d2-survivors/save/v1/unreadable')).toBe('{"version": 18, "gold": 99');
  });

  test('a fresh save START OVER wrote stays as it is', async () => {
    const { store } = memoryStore();
    useCopyStore(store);
    writeSave(played(777), true);
    await vi.advanceTimersByTimeAsync(0);
    expect(startOver()).toBe(true);
    expect(await restoreWebCopy()).toBe(false);
    expect(loadSave('sorceress').gold).toBe(0);
  });

  // HOR-8266: on a full store (a browser's 5 MB, the beta's copy of the live keys beside them) START OVER couldn't keep
  // the old save aside, its fresh save then read as one no START OVER wrote, and the next page played the copy back.
  test('a fresh save START OVER wrote stays, though storage had no room to keep the old one aside', async () => {
    const { store } = memoryStore();
    useCopyStore(store);
    localStorage.removeItem('d2-survivors/save/before-fresh-start');
    writeSave(played(777), true);
    await vi.advanceTimersByTimeAsync(0);
    const setItem = localStorage.setItem.bind(localStorage);
    const full = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'd2-survivors/save/before-fresh-start' && value.length > 100) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      setItem(key, value);
    });
    try {
      expect(startOver()).toBe(true);
    } finally {
      full.mockRestore();
    }
    expect(await restoreWebCopy()).toBe(false);
    expect(loadSave('sorceress').gold).toBe(0);
    localStorage.removeItem('d2-survivors/save/before-fresh-start');
  });

  test('no IndexedDB (the tests, an old browser) or one that fails: the save is written all the same', async () => {
    useCopyStore(null);
    expect(writeSave(played(5), true)).toBe(true);
    const failing: CopyStore = { all: async () => [], put: async () => Promise.reject(new Error('QuotaExceededError')), drop: async () => {} };
    useCopyStore(failing);
    expect(writeSave(played(6), true)).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    localStorage.removeItem(KEY);
    expect(await restoreWebCopy()).toBe(false);
  });
  test('a record in the store that is no copy (a null) is passed over: copies are still written and played back (HOR-5633)', async () => {
    const { store, copies } = memoryStore();
    const all = store.all;
    store.all = async () => [null as unknown as SaveCopy, ...(await all())];
    useCopyStore(store);
    writeSave(played(321), true);
    await vi.advanceTimersByTimeAsync(0);
    expect(goldOf([...copies.values()][0])).toBe(321);
    vi.setSystemTime(NOON + HOUR);
    writeSave(played(654), true);
    await vi.advanceTimersByTimeAsync(0);
    expect(copies.size).toBe(2);
    localStorage.removeItem(KEY);
    expect(await restoreWebCopy()).toBe(true);
    expect(loadSave('sorceress').gold).toBe(654);
  });
});
