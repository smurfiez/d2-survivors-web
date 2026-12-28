// The leaderboard's queue past its limits (HOR-2988, after HOR-2938): a run past its 30 days or 20 tries leaves it for
// good, where a flush read it back as just queued and kept it forever, re-arming a batch's wait with nothing to send;
// and a wait stored ahead of a clock set back never lies further off than MAX_WAIT, where past setTimeout's 24.8 days
// its timer fired at once, over and over.
import { describe, expect, test, vi } from 'vitest';
import { diagnostics } from '../src/game/diagnostics.ts';
import { flushRuns, MAX_WAIT, QUEUE_DAYS, QUEUE_MAX, QUEUE_TRIES, queuedRuns, queueLine, queueRun, queueState, REFUSED_GAP, REFUSED_TRIES, SEND_BATCH } from './oldBuild/leaderboardSend.ts';
import type { RunRecord } from '../src/leaderboard/record.ts';
import { amazonRun, tierRun } from './leaderboardFixture.ts';

/** A run the game queues (HOR-5970: a tier's; a Softcore difficulty's leaves the queue as it's read). */
const queued = (extra: Partial<RunRecord> = {}) => tierRun(1, 420, { runId: 'r_amazon_000000000001', ...extra });

const QUEUE_KEY = 'd2s:leaderboard-queue';
const WAIT_KEY = 'd2s:leaderboard-wait';

describe('the queue lets go of what has had its days and tries', () => {
  test('a run past its days or tries goes, and no wait is armed for nothing', async () => {
    const fetch = vi.fn(async () => new Response('{"ok":true}', { status: 201 }));
    vi.stubGlobal('fetch', fetch);
    const now = Date.now();
    queueRun(queued(), now - QUEUE_DAYS * 86_400_000 - 1);
    queueRun(tierRun(2, 400), now);
    const queue = JSON.parse(localStorage.getItem(QUEUE_KEY)!) as { tries: number }[];
    queue[1].tries = QUEUE_TRIES;
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
    expect(queuedRuns()).toBe(2);
    await flushRuns(now);
    expect(fetch).not.toHaveBeenCalled();
    expect(queuedRuns()).toBe(0);
    expect(localStorage.getItem(WAIT_KEY)).toBeNull();
  });

  test("a Softcore difficulty's run queued before the boards were Terror's alone leaves as the queue is read (HOR-5970); a Hardcore one stays", async () => {
    const now = Date.now();
    queueRun(amazonRun(), now);
    queueRun({ ...amazonRun({ runId: 'r_hardcore_000000001' }), mode: 'hc' }, now);
    queueRun(tierRun(2, 400), now);
    expect(queuedRuns()).toBe(2);
    expect(queueState()).toEqual({ waiting: 2, refused: 0, why: [] });
    localStorage.removeItem(QUEUE_KEY);
  });

  test('beside a live run, the expired one goes and the live one is sent', async () => {
    const fetch = vi.fn(async () => new Response('{"ok":true}', { status: 201 }));
    vi.stubGlobal('fetch', fetch);
    const now = Date.now();
    queueRun(queued(), now - QUEUE_DAYS * 86_400_000 - 1);
    queueRun(tierRun(2, 400), now);
    await flushRuns(now);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(queuedRuns()).toBe(0);
  });
});

describe('a stored wait never lies past MAX_WAIT', () => {
  test('a clock set back a month: the queue waits a day at most, and its timer never overflows', async () => {
    vi.useFakeTimers();
    try {
      const fetch = vi.fn(async () => new Response('{"ok":true}', { status: 201 }));
      vi.stubGlobal('fetch', fetch);
      const now = Date.now();
      queueRun(queued(), now);
      // Written when the clock read a month ahead.
      localStorage.setItem(WAIT_KEY, JSON.stringify({ until: now + 30 * 86_400_000, refusals: 0 }));
      await flushRuns(now);
      expect(fetch).not.toHaveBeenCalled();
      // Before, the timer overflowed and fired every few milliseconds: no flush within the minute now.
      await vi.advanceTimersByTimeAsync(60_000);
      expect(fetch).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(MAX_WAIT);
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(queuedRuns()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  test("a server asking a week's wait is waited a day", async () => {
    vi.useFakeTimers();
    try {
      let answer = () => new Response('{"error":"busy"}', { status: 429, headers: { 'Retry-After': String(7 * 86_400) } });
      const fetch = vi.fn(async () => answer());
      vi.stubGlobal('fetch', fetch);
      queueRun(queued());
      await flushRuns();
      expect(fetch).toHaveBeenCalledTimes(1);
      answer = () => new Response('{"ok":true}', { status: 201 });
      await vi.advanceTimersByTimeAsync(MAX_WAIT);
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(queuedRuns()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

// HOR-4054's review: the desktop app holds a run while its own files couldn't be checked (desktop/asarIntegrity.ts
// runToSend), its bridge answering as when offline. The queue keeps it, with a try counted and its back-off, and sends
// it once the bridge takes it.
describe('a run the desktop app holds stays queued and goes later', () => {
  test("the bridge's null answer keeps it; its next answer sends it", async () => {
    const answers = [{ status: null, body: null }, { status: 201, body: '{"ok":true}' }];
    const bridge = vi.fn(async () => answers.shift()!);
    vi.stubGlobal('d2app', { leaderboard: bridge });
    try {
      const now = Date.now();
      queueRun(tierRun(2, 400), now);
      await flushRuns(now);
      expect(bridge).toHaveBeenCalledTimes(1);
      expect(queuedRuns()).toBe(1);
      // No answer counts no try (HOR-6010): only its 30 days bound it.
      expect((JSON.parse(localStorage.getItem(QUEUE_KEY)!) as { tries: number }[])[0].tries).toBe(0);
      // After its back-off.
      await flushRuns(now + MAX_WAIT);
      expect(bridge).toHaveBeenCalledTimes(2);
      expect(queuedRuns()).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

// HOR-4490: 20261029.1's service refused legit runs as not legit (422) for five hours, and each one left the queue for
// good. A refused run now rests REFUSED_GAP and is tried again, REFUSED_TRIES times in all, and its reasons are noted.
describe('a run the service refuses is tried again later', () => {
  const notLegit = () => new Response('{"error":"not_legit","reasons":["attack","gear"]}', { status: 422 });

  test('a refused run stays, rests, names its reasons, and goes once a later service takes it', async () => {
    let answer = notLegit;
    const fetch = vi.fn(async () => answer());
    vi.stubGlobal('fetch', fetch);
    const note = vi.spyOn(diagnostics, 'note');
    try {
      const now = Date.now();
      queueRun(tierRun(2, 400), now);
      await flushRuns(now);
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(queuedRuns()).toBe(1);
      expect(note).toHaveBeenCalledWith('warn', 'leaderboard: a run was refused (422: attack+gear); tried again later');
      // Resting: no try, and no batch's wait armed for it.
      await flushRuns(now + REFUSED_GAP - 1);
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem(WAIT_KEY)).toBeNull();
      answer = () => new Response('{"ok":true}', { status: 201 });
      await flushRuns(now + REFUSED_GAP);
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(queuedRuns()).toBe(0);
    } finally {
      note.mockRestore();
    }
  });

  test('beside a resting refused run, a new run goes at once', async () => {
    const answers = [notLegit(), new Response('{"ok":true}', { status: 201 })];
    const fetch = vi.fn(async () => answers.shift()!);
    vi.stubGlobal('fetch', fetch);
    const now = Date.now();
    queueRun(tierRun(2, 400), now);
    await flushRuns(now);
    queueRun(tierRun(3, 400), now + 1000);
    await flushRuns(now + 1000);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(queuedRuns()).toBe(1);
  });

  test('after REFUSED_TRIES refusals it is given up', async () => {
    const fetch = vi.fn(async () => notLegit());
    vi.stubGlobal('fetch', fetch);
    const now = Date.now();
    queueRun(tierRun(2, 400), now);
    for (let i = 0; i < REFUSED_TRIES; i++) await flushRuns(now + i * REFUSED_GAP);
    expect(fetch).toHaveBeenCalledTimes(REFUSED_TRIES);
    expect(queuedRuns()).toBe(0);
  });

  test('a full queue lets a refused run go before an older unrefused one', async () => {
    const fetch = vi.fn(async () => notLegit());
    vi.stubGlobal('fetch', fetch);
    const now = Date.now();
    queueRun(tierRun(2, 400), now);
    await flushRuns(now);
    // Queued, not sent: the 41st makes room.
    for (let i = 0; i < QUEUE_MAX; i++) queueRun(tierRun(3, 400 + i), now + 1 + i);
    expect(queuedRuns()).toBe(QUEUE_MAX);
    const queue = JSON.parse(localStorage.getItem(QUEUE_KEY)!) as { refused?: number }[];
    expect(queue.some((q) => q.refused)).toBe(false);
  });

  test("a 400's error is named too", async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"version"}', { status: 400 })));
    const note = vi.spyOn(diagnostics, 'note');
    try {
      queueRun(tierRun(2, 400));
      await flushRuns();
      expect(note).toHaveBeenCalledWith('warn', 'leaderboard: a run was refused (400: version); tried again later');
      expect(queuedRuns()).toBe(1);
    } finally {
      note.mockRestore();
    }
  });
});

// HOR-5781: a player's 40 runs "waiting to be sent". Runs queued before 1 Nov's wipe, refused as `build`, were due again
// after every rest and went first, five a batch, so his sessions ended before a new clear of his was sent; the You tab
// counted them as waiting for the leaderboard to be reached.
describe('a refused run never holds a new one back', () => {
  const build = () => new Response('{"error":"not_legit","reasons":["build"]}', { status: 422 });
  const stored = () => new Response('{"ok":true}', { status: 201 });

  test('due again, the refused runs go after a run never refused', async () => {
    const sent: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      const id = (JSON.parse(init.body as string) as { runId: string }).runId;
      sent.push(id);
      return id === 'r_new_clear_000000001' ? stored() : build();
    }));
    const now = Date.now();
    for (let i = 0; i < SEND_BATCH; i++) queueRun(tierRun(100 + i, 400), now);
    await flushRuns(now);
    expect(queueState()).toEqual({ waiting: 0, refused: SEND_BATCH, why: ['build'] });
    queueRun(tierRun(150, 300, { runId: 'r_new_clear_000000001' }), now + 1000);
    sent.length = 0;
    // A night later, every refused run is due again: the new clear goes first.
    await flushRuns(now + REFUSED_GAP);
    expect(sent[0]).toBe('r_new_clear_000000001');
    expect(queueState()).toEqual({ waiting: 0, refused: SEND_BATCH, why: ['build'] });
  });

  test('a run the service will never take (410) leaves at once, its reasons noted', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"gone","reasons":["build"]}', { status: 410 })));
    const note = vi.spyOn(diagnostics, 'note');
    try {
      queueRun(tierRun(2, 400));
      await flushRuns();
      expect(queuedRuns()).toBe(0);
      expect(note).toHaveBeenCalledWith('warn', 'leaderboard: a run was refused (410: build); given up');
    } finally {
      note.mockRestore();
    }
  });

  test("the diagnostics' line counts what waits and what was refused, and why", async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"not_legit","reasons":["attack","gear"]}', { status: 422 })));
    expect(queueLine()).toBeNull();
    const now = Date.now();
    queueRun(tierRun(2, 400), now);
    await flushRuns(now);
    queueRun(tierRun(3, 400), now + 1000);
    expect(queueLine()).toBe('1 waiting, 1 refused (attack, gear)');
  });
});
