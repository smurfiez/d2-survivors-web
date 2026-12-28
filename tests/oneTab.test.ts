// One tab plays at a time (HOR-326): the page that plays holds a Web Lock while it's open, and another tab of the game
// waits for it, saying so past a moment, then starts once the first is closed, reading the save as that one left it.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { holdPlay, NOTICE_DELAY, PLAY_LOCK } from '../src/game/oneTab.ts';

/** navigator.locks as one browser has it: one holder of each lock at a time, the rest waiting in turn. */
function fakeLocks() {
  const held = new Set<string>();
  const waiting = new Map<string, (() => void)[]>();
  const names: string[] = [];
  const request = (name: string, granted: (lock: { name: string }) => unknown) =>
    new Promise((resolve, reject) => {
      names.push(name);
      const run = () => {
        held.add(name);
        Promise.resolve(granted({ name }))
          .then(resolve, reject)
          .finally(() => {
            held.delete(name);
            waiting.get(name)?.shift()?.();
          });
      };
      if (held.has(name)) waiting.set(name, [...(waiting.get(name) ?? []), run]);
      else run();
    });
  return { locks: { request } as unknown as Pick<LockManager, 'request'>, held, names };
}

/** The page's window events and its DOM, as much of them as the notice and the lock's release use. */
let listeners: Map<string, ((e: { persisted: boolean }) => void)[]>;
let shown: { id: string; textContent: string; removed: boolean }[];
let reloads: number;
const fire = (type: string, persisted: boolean) => listeners.get(type)?.forEach((listener) => listener({ persisted }));

beforeEach(() => {
  vi.useFakeTimers();
  listeners = new Map();
  shown = [];
  reloads = 0;
  vi.stubGlobal('addEventListener', (type: string, listener: (e: { persisted: boolean }) => void) => listeners.set(type, [...(listeners.get(type) ?? []), listener]));
  vi.stubGlobal('location', { reload: () => reloads++ });
  vi.stubGlobal('document', {
    createElement: () => {
      const element = { id: '', textContent: '', style: {}, removed: false, remove: () => void (element.removed = true) };
      return element;
    },
    body: { append: (element: (typeof shown)[number]) => shown.push(element) },
  });
});
afterEach(() => vi.useRealTimers());

/** Whether `promise` has settled once pending work has run. */
async function settled(promise: Promise<unknown>) {
  let done = false;
  void promise.then(() => (done = true));
  await vi.advanceTimersByTimeAsync(0);
  return done;
}

describe('one tab plays at a time (HOR-326)', () => {
  test('alone, the page plays at once, holding the lock, with nothing to say', async () => {
    const { locks, held, names } = fakeLocks();
    expect(await settled(holdPlay(locks))).toBe(true);
    expect(names).toEqual([PLAY_LOCK]);
    expect(held.has(PLAY_LOCK)).toBe(true);
    await vi.advanceTimersByTimeAsync(NOTICE_DELAY * 2000);
    expect(shown).toEqual([]);
  });

  test("a second tab waits, says so past a moment, and plays once the first is closed, the notice gone", async () => {
    const { locks } = fakeLocks();
    // The first tab holds the lock until it's closed.
    let close!: () => void;
    void locks.request(PLAY_LOCK, () => new Promise<void>((resolve) => (close = resolve)));
    const second = holdPlay(locks);
    expect(await settled(second)).toBe(false);
    // A reload's old page lets go within the moment: nothing is said before it.
    await vi.advanceTimersByTimeAsync(NOTICE_DELAY * 1000 - 10);
    expect(shown).toEqual([]);
    await vi.advanceTimersByTimeAsync(20);
    expect(shown).toHaveLength(1);
    expect(shown[0].id).toBe('other-tab');
    expect(shown[0].textContent).toBe('D2 Survivors is open in another tab');
    // Still waiting, however long.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await settled(second)).toBe(false);
    close();
    expect(await settled(second)).toBe(true);
    expect(shown[0].removed).toBe(true);
  });

  test("a reload's page, its old one letting go within the moment, plays without a word", async () => {
    const { locks } = fakeLocks();
    let close!: () => void;
    void locks.request(PLAY_LOCK, () => new Promise<void>((resolve) => (close = resolve)));
    const reloaded = holdPlay(locks);
    await vi.advanceTimersByTimeAsync(100);
    close();
    expect(await settled(reloaded)).toBe(true);
    await vi.advanceTimersByTimeAsync(NOTICE_DELAY * 2000);
    expect(shown).toEqual([]);
  });

  test('the lock is kept as the page hides or closes; a page kept for Back lets go, and reloads when shown again', async () => {
    const { locks, held } = fakeLocks();
    await holdPlay(locks);
    // Alt-tab, or a close (whose lock goes with the page).
    fire('pagehide', false);
    await vi.advanceTimersByTimeAsync(0);
    expect(held.has(PLAY_LOCK)).toBe(true);
    fire('pageshow', false);
    expect(reloads).toBe(0);
    // Into the back/forward cache: another tab can play meanwhile.
    fire('pagehide', true);
    await vi.advanceTimersByTimeAsync(0);
    expect(held.has(PLAY_LOCK)).toBe(false);
    const other = holdPlay(locks);
    expect(await settled(other)).toBe(true);
    // Back: its save may be stale, so it starts again (and waits its turn).
    fire('pageshow', true);
    expect(reloads).toBeGreaterThan(0);
  });

  test('without Web Locks, or with a lock that is refused, the page plays as before', async () => {
    expect(await settled(holdPlay(undefined))).toBe(true);
    const refused = { request: () => Promise.reject(new DOMException('no', 'SecurityError')) } as unknown as Pick<LockManager, 'request'>;
    expect(await settled(holdPlay(refused))).toBe(true);
    await vi.advanceTimersByTimeAsync(NOTICE_DELAY * 2000);
    expect(shown).toEqual([]);
  });
});
