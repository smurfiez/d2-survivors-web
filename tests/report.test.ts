// REPORT's client side (HOR-510, src/game/report.ts and reportContext.ts): the payload the form sends passes the
// server's own checks, a send that can't go waits in localStorage for the next launch (and only one that might go
// later), and the context says what triage asks back for: the run, the build, which worn items are red and their share.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LIMITS, validateReport } from '../server/report.ts';
// The skills before the kits, as the game loads them (the kits read SKILLS as they're made).
import '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import type { Item } from '../src/game/items.ts';
import { flushReports, queueReport, reportPayload, sendReport } from '../src/game/report.ts';
import { buildContext, charsiContext, gearContext, runContext } from '../src/game/reportContext.ts';
import { newBuild } from '../src/game/upgrades.ts';
import { ITEM_STATS } from './fixtures.ts';

const QUEUE = 'd2s:report-queue';
const fields = { kind: 'balance' as const, text: '  Hell Act IV is too easy with Fist of the Heavens  ', contact: 'u/someone' };
const payload = (screenshot: string | null = 'UklGRgAAAABXRUJQVlA4IA==') => reportPayload(fields, { run: 'paladin, Hell', diagnostics: 'log' }, screenshot);
const queue = () => JSON.parse(localStorage.getItem(QUEUE) ?? '[]') as { at: number; tries: number; body: string }[];
const answer = (status: number) => vi.fn(async () => new Response('{}', { status }));

describe('the payload', () => {
  test('passes the server checks, trimmed, with the build and language', () => {
    const report = validateReport(payload());
    expect(report).toMatchObject({ kind: 'balance', text: 'Hell Act IV is too easy with Fist of the Heavens', contact: 'u/someone', lang: 'en', platform: 'web' });
    expect(report).toHaveProperty('screenshot.type', 'image/webp');
  });

  test('a contact typed as the hint shows it, with its network in brackets, goes as the handle alone (HOR-5511)', () => {
    for (const [typed, handle] of [['@example_name (X)', '@example_name'], [' u/someone (Reddit) ', 'u/someone'], ['@name(twitter)', '@name']]) {
      const report = validateReport(reportPayload({ ...fields, contact: typed }, {}, null));
      expect(report).toHaveProperty('contact', handle);
    }
    expect(validateReport(reportPayload({ ...fields, contact: '@name (Discord)' }, {}, null))).toEqual({ error: 'contact' });
  });

  test('long context blocks are cut to the caps: the log keeps its newest lines', () => {
    const p = reportPayload({ ...fields, contact: '' }, { gear: 'g'.repeat(LIMITS.context + 50), diagnostics: `old${'x'.repeat(LIMITS.diagnostics)}newest` }, null);
    expect(p.context.gear).toHaveLength(LIMITS.context);
    expect(p.context.diagnostics!.length).toBeLessThanOrEqual(LIMITS.diagnostics);
    expect(p.context.diagnostics!.startsWith('(cut to fit the report)\n')).toBe(true);
    expect(p.context.diagnostics!.endsWith('newest')).toBe(true);
    expect(p).not.toHaveProperty('contact');
    expect(p).not.toHaveProperty('screenshot');
    expect(validateReport(p)).not.toHaveProperty('error');
  });
});

describe('sending', () => {
  test('a report the server takes is sent, and nothing waits', async () => {
    const fetch = answer(202);
    vi.stubGlobal('fetch', fetch);
    expect((await sendReport(payload())).result).toBe('sent');
    expect(fetch).toHaveBeenCalledWith('/api/report', expect.objectContaining({ method: 'POST', credentials: 'omit' }));
    expect(localStorage.getItem(QUEUE)).toBeNull();
  });

  test('offline, or the server down or busy: it waits for the next launch', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    expect((await sendReport(payload())).result).toBe('queued');
    vi.stubGlobal('fetch', answer(503));
    expect((await sendReport(payload())).result).toBe('queued');
    vi.stubGlobal('fetch', answer(429));
    expect((await sendReport(payload())).result).toBe('queued');
    expect(queue()).toHaveLength(3);
    expect(JSON.parse(queue()[0].body)).toMatchObject({ kind: 'balance', screenshot: expect.any(String) });
  });

  test('refused (malformed, too large): it does not wait, as it would be refused again', async () => {
    vi.stubGlobal('fetch', answer(400));
    expect((await sendReport(payload())).result).toBe('refused');
    vi.stubGlobal('fetch', answer(413));
    expect((await sendReport(payload())).result).toBe('refused');
    expect(localStorage.getItem(QUEUE)).toBeNull();
  });

  test('the desktop app sends through its main process', async () => {
    const report = vi.fn(async () => ({ status: 202 }));
    vi.stubGlobal('d2app', { report });
    vi.stubGlobal('fetch', vi.fn());
    expect((await sendReport(payload())).result).toBe('sent');
    expect(report).toHaveBeenCalledWith(JSON.stringify(payload()));
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('the queue', () => {
  beforeEach(() => vi.useFakeTimers({ now: 1_700_000_000_000 }));
  afterEach(() => vi.useRealTimers());

  test('keeps the last three', () => {
    for (let i = 0; i < 5; i++) queueReport({ ...payload(), text: `report ${i}` });
    expect(queue().map((q) => JSON.parse(q.body).text)).toEqual(['report 2', 'report 3', 'report 4']);
  });

  test('a full storage keeps it without its screenshot', () => {
    const setItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
      if (value.includes('screenshot')) throw new DOMException('full', 'QuotaExceededError');
      setItem(key, value);
    });
    expect(queueReport(payload())).toBe(true);
    expect(JSON.parse(queue()[0].body)).not.toHaveProperty('screenshot');
  });

  test('at the next launch: sent or refused ones go, the rest wait again', async () => {
    queueReport({ ...payload(), text: 'goes' });
    queueReport({ ...payload(), text: 'refused' });
    queueReport({ ...payload(), text: 'still offline' });
    const statuses: Record<string, number> = { goes: 202, refused: 400, 'still offline': 503 };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => new Response('{}', { status: statuses[JSON.parse(String(init.body)).text] })),
    );
    await flushReports();
    expect(queue().map((q) => [JSON.parse(q.body).text, q.tries])).toEqual([['still offline', 1]]);
  });

  test('gives up after a week, or five launches', async () => {
    queueReport(payload(), Date.now() - 8 * 86_400_000);
    vi.stubGlobal('fetch', answer(503));
    await flushReports();
    expect(localStorage.getItem(QUEUE)).toBeNull();
    queueReport(payload());
    for (let i = 0; i < 5; i++) await flushReports();
    expect(queue()[0].tries).toBe(5);
    await flushReports();
    expect(localStorage.getItem(QUEUE)).toBeNull();
  });

  test('a broken queue in storage is read as empty', async () => {
    localStorage.setItem(QUEUE, '{not json');
    vi.stubGlobal('fetch', answer(202));
    await flushReports();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('the context', () => {
  beforeEach(() => useItemStats(ITEM_STATS));
  afterEach(() => useItemStats(null));
  const item = (base: string, type: Item['type'], name: string): Item => ({ id: name, base, type, rarity: 'normal', name, level: 1, mods: [] });

  test('the run: class, difficulty and how it began, where, when and the level', () => {
    expect(runContext({ cls: 'Sorceress', difficulty: 'nightmare', start: 'saved hero', where: 'Act II Far Oasis', time: 750, level: 34, state: 'paused' })).toBe(
      'Sorceress, Nightmare (saved hero), Act II Far Oasis, 12:30, level 34, paused',
    );
    expect(runContext(null)).toBe('No run (from the menus)');
    // A tier's run names its tier, CONTINUE's too, where it read "Hell (continued)" (HOR-3311).
    expect(runContext({ cls: 'Paladin', difficulty: 'hell', start: 'resumed', where: 'Act V Throne of Destruction', time: 12610, level: 99, state: 'paused', tier: 12 })).toBe(
      'Paladin, Terror 12 (resumed), Act V Throne of Destruction, 210:10, level 99, paused',
    );
    expect(runContext({ cls: 'Paladin', difficulty: 'hell', start: 'terror', where: 'Act I Blood Moor', time: 30, level: 99, state: 'playing', tier: 12 })).toBe(
      'Paladin, Terror 12, Act I Blood Moor, 0:30, level 99, playing',
    );
  });

  test('worn gear: each item with its Required Level, the red ones marked, and their share', () => {
    const text = gearContext({ shield: item('Targe', 'shield', 'Targe'), weapon: item('Short Staff', 'weapon', 'Short Staff') }, 2, 'sorceress');
    expect(text.split('\n')).toEqual(['weapon: Short Staff (normal Short Staff, req 1)', 'shield: Targe (normal Targe, req 3) RED', 'red: 1 of 2 worn (50%) at level 2']);
    expect(gearContext({}, 5, 'sorceress')).toBe('nothing worn');
  });

  test("the Charms window's charms, and how many lie in the inventory counting for nothing (HOR-3454)", () => {
    const weapon = item('Short Staff', 'weapon', 'Short Staff');
    const charm = { ...item('Small Charm', 'charm', 'Shimmering Small Charm'), rarity: 'magic' } as Item;
    const text = gearContext({ weapon }, 2, 'sorceress', { window: [charm], inventory: 2 });
    expect(text.split('\n').slice(-2)).toEqual(['charms window: Shimmering Small Charm (magic Small Charm)', 'charms in the inventory (counting for nothing): 2']);
    expect(gearContext({}, 5, 'sorceress', { window: [], inventory: 0 }).split('\n')).toEqual(['nothing worn', 'charms window: empty', 'charms in the inventory (counting for nothing): 0']);
  });

  test('the build: skills and passives with their levels and slots', () => {
    const build = newBuild(kitFor('sorceress')!, 'nightmare');
    // A new run holds no skill until its first card (HOR-420).
    expect(buildContext(build)).toContain('skills (0/8): none');
    build.skills.push({ id: 'fireBolt', level: 1, cooldown: 0 });
    const text = buildContext(build);
    expect(text).toMatch(/^skills \(1\/8\): \S.* 1$/m);
    expect(text).toContain('passives (0/8): none');
    expect(text).toContain('evolutions: none');
  });

  test("Charsi's ranks, the endless ones past the maximum too", () => {
    expect(charsiContext({ ranks: { strength: 3, goldFind: 5 }, extraRanks: { goldFind: 2 }, imbues: 1 })).toMatch(/^ranks: .*Strength.* 3, Gold Find 5 \+ 2\nimbues: 1$/);
    expect(charsiContext({ ranks: {} })).toBe('ranks: none\nimbues: 0');
  });
});
