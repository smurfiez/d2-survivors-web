// Online play's end by the calendar (HOR-9749): one build right while online is open, once it's closed and saves can be
// copied, and with the server gone.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CLOSED_FROM, CLOSING_DAY, closingNow, closingSoon, COPIES_OVER, copiesOver, onlineClosed, onlineOffered } from '../src/game/online/closing.ts';
import { keepCopy, KEPT_MOST_CHARS } from '../src/game/online/keptCopy.ts';
import { campClosed, CLOSED, NOTE_OVER, noteClosed } from '../src/game/online/lines.ts';
import { helpReplays, type ReplayState } from '../src/game/frontend/helpReplays.ts';
import { kofiAskDue, KOFI_ASK_ENDS, KOFI_ASK_KEY } from '../src/game/frontend/kofiAsk.ts';
import { openOnlinePage } from '../src/game/online/page.ts';
import type { OnlineClient } from '../src/game/online/api.ts';

// From the dates themselves, so moving them (docs/runbooks/shut-down.md) moves the tests.
const DAY = 86_400_000;
const OPEN = CLOSING_DAY - DAY;
const COPYING = CLOSED_FROM + 14 * DAY;
const GONE = COPIES_OVER + DAY;
const items = new Map<string, string>();

beforeEach(() => {
  items.clear();
  vi.useFakeTimers({ toFake: ['Date'], now: OPEN });
  const store = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v), removeItem: (k: string) => void items.delete(k) };
  vi.stubGlobal('localStorage', store);
  vi.stubGlobal('sessionStorage', store);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('each day is over in every time zone before the game acts on it', () => {
  // The last day ends at noon UTC of the next one, midnight at UTC-12; the closing day begins at 10:00 UTC, at UTC+14.
  expect([CLOSED_FROM % DAY, COPIES_OVER % DAY, CLOSING_DAY % DAY]).toEqual([DAY / 2, DAY / 2, (10 / 24) * DAY]);
  expect(CLOSING_DAY < CLOSED_FROM && CLOSED_FROM < COPIES_OVER).toBe(true);
  expect(onlineClosed(CLOSED_FROM - 60_000)).toBe(false);
  expect(onlineClosed(CLOSED_FROM)).toBe(true);
  expect(copiesOver(COPIES_OVER - 60_000)).toBe(false);
  expect(copiesOver(COPIES_OVER)).toBe(true);
  expect(closingNow(OPEN)).toBe(false);
  expect(closingNow(CLOSING_DAY)).toBe(true);
});

test("the account's panel says the close in its last 30 days alone", () => {
  expect(closingSoon(CLOSING_DAY - 31 * DAY)).toBe(false);
  expect(closingSoon(OPEN)).toBe(true);
  expect(closingSoon(CLOSING_DAY)).toBe(false);
});

test('PLAY ONLINE is offered until copying ends, then only where this device kept a copy', () => {
  expect(onlineOffered(OPEN)).toBe(true);
  expect(onlineOffered(COPYING)).toBe(true);
  expect(onlineOffered(GONE)).toBe(false);
  expect(keepCopy('hardcore', 'a1', { version: 1 })).toBe(true);
  expect(onlineOffered(GONE)).toBe(true);
});

test('a save past the old 1.5 million characters is kept too', () => {
  expect(KEPT_MOST_CHARS).toBeGreaterThan(2_000_000);
  expect(keepCopy('softcore', 'a1', { version: 1, big: 'x'.repeat(2_000_000) })).toBe(true);
});

test('a shut is "for a while" until the closing day, then the close', () => {
  expect(noteClosed([]).text).toBe(CLOSED.line);
  expect(campClosed([]).text).toBe(CLOSED.camp);
  vi.setSystemTime(COPYING);
  expect(noteClosed([]).text).toBe(CLOSED.over);
  expect(campClosed([]).text).toBe(CLOSED.over);
});

test("the app checks no other players' runs once online play has closed", () => {
  const told: ReplayState[] = [];
  const line = () => helpReplays({ replays: (s) => void told.push(s) }, null, () => null, () => false);
  expect(line().available).toBe(true);
  line().setOn(true);
  expect(told.at(-1)!.server).not.toBeNull();
  vi.setSystemTime(COPYING);
  expect(line().available).toBe(false);
  line().setOn(true);
  expect(told.at(-1)!.server).toBeNull();
});

test('no donations asked: the fork disables the Ko-fi prompt at every moment', () => {
  items.set(KOFI_ASK_KEY, '0');
  expect(kofiAskDue(true, KOFI_ASK_ENDS - DAY)).toBe(false);
  items.set(KOFI_ASK_KEY, '0');
  expect(kofiAskDue(true, KOFI_ASK_ENDS)).toBe(false);
});

test('the server gone, a page that meant to open online opens offline and asks nothing', async () => {
  vi.setSystemTime(GONE);
  const never = vi.fn(() => Promise.reject(new Error('asked')));
  const client = new Proxy({}, { get: () => never }) as OnlineClient;
  expect(await openOnlinePage('softcore', client)).toBeNull();
  expect(never).not.toHaveBeenCalled();
  expect(NOTE_OVER.title).toBe('ONLINE PLAY HAS ENDED');
});
