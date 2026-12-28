// HOR-8946: since HOR-8873 the replay box keeps each job waiting for a slot on its disk, and it took every job the
// Worker handed it as the last place (REPLAY_PLACE "url,pc", Containers off since 21 Nov): 8,812 places waiting on 1 Dec
// at 14:46 CET, 7.5 GB, about 1 GB more an hour. The box now answers 503 `full` past its cap (REPLAY_WAITING_MOST, its
// /health's `waitingMost`) to every job but a first one. Here the Worker's side: a cap's `full` is a job never taken,
// parked in D1 for room ('wait'), never an outage's error (its object's retry in 5 minutes, and a pull of 20 more at once,
// each built and refused in turn); and the pull sends the box no more places than fit under its cap.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env.ts';
import type { ReplayJob } from '../src/replayJob.ts';
import { play, pullReplays } from '../src/replayer.ts';
import { REASONS, REPLAY_TIMEOUT_LEAST_MS } from '../src/replayRules.ts';
import { fakeBucket, fakeD1, fakeQueue } from './bindings.ts';

afterEach(() => vi.unstubAllGlobals());

const BUILD = '20261201.1';
const job = { v: 1, id: 'a:softcore:r1:2', build: BUILD, data: 'abc123', acts: [{ n: 1 }], timeout: REPLAY_TIMEOUT_LEAST_MS } as unknown as ReplayJob;
const long = { ...job, id: 'a:softcore:r2:9', timeout: 10 * 3600_000 } as unknown as ReplayJob;

/** Live's box at its cap: 8 slots busy, `waiting` of `most` waiting; past it, any job but a first one is 503 full. */
function box(waiting: number, most: number | null = 4) {
  const posts: { first: boolean; overflow: boolean }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = new URL(url).pathname;
    const headers = new Headers(init.headers);
    const capped = most !== null && waiting >= most;
    if (path === '/health') return Response.json({ packs: ['abc123'], builds: [BUILD], full: true, running: 8, waiting, workers: 8, queue: 8, ...(most !== null && { waitingMost: most }), spareJobs: true, asyncJobs: true, asyncOverflow: true, firstJobs: true });
    if (path === '/replay') {
      const first = headers.get('x-d2s-first') === '1';
      posts.push({ first, overflow: headers.get('x-d2s-overflow') === '1' });
      if (headers.get('x-d2s-overflow') === '1' && !first) return Response.json({ error: 'full', running: 8, waiting, workers: 8, queue: 8 }, { status: 503 });
      if (capped && !first) return Response.json({ error: 'full', running: 8, waiting, workers: 8, queue: 8, waitingMost: most }, { status: 503 });
      return Response.json({ taken: (JSON.parse(String(init.body)) as ReplayJob).id, state: 'waiting' }, { status: 202 });
    }
    return new Response('no', { status: 404 });
  });
  const { d1, db } = fakeD1();
  const env = { REPLAY_PLACE: 'url', REPLAY_URL: 'https://box.test', REPLAY_KEY: 'k', SELFHOST: '1', DB: d1, REPLAYS: fakeQueue(), RUNS: fakeBucket({ [`builds/${BUILD}.sim.gz`]: 'sim' }), TABLES: fakeBucket({ 'sim/abc123.pack.gz': 'pack' }) } as unknown as Env;
  return { env, db, posts };
}

describe("a box at its cap on the jobs waiting (HOR-8946)", () => {
  it("parks a place it refused, as the last place, rather than err it (no try spent, no pull at once)", async () => {
    const t = box(4);
    expect(await play(t.env, job, 1_000, REASONS.place)).toBe('wait');
    // Asked once as the last place: not asked again behind itself.
    expect(t.posts).toEqual([{ first: false, overflow: false }]);
  });

  it('parks a long place it refused too', async () => {
    const t = box(4);
    expect(await play(t.env, long, 1_000, REASONS.place)).toBe('wait');
  });

  it("still hands it a locked Hardcore hero's tail, first", async () => {
    const t = box(4);
    const played = await play(t.env, job, 1_000, REASONS.tail);
    expect(played && typeof played === 'object' && 'taken' in played).toBe(true);
    expect(t.posts).toEqual([{ first: true, overflow: false }]);
  });

  it("still errs a 503 that isn't its cap's (a proxy's, an old box's), an outage's as before", async () => {
    const t = box(4);
    vi.stubGlobal('fetch', async (url: string) =>
      new URL(url).pathname === '/health' ? Response.json({ packs: ['abc123'], builds: [BUILD], full: false, running: 0, waiting: 0, workers: 8, asyncJobs: true, asyncOverflow: true }) : new Response('Service Unavailable', { status: 503 }),
    );
    const played = await play(t.env, job, 1_000, REASONS.place);
    expect(played && typeof played === 'object' && 'error' in played && played.infra).toBe(true);
  });
});

describe("the pull and a box's cap (HOR-8946)", () => {
  function parked(t: ReturnType<typeof box>, n: number) {
    const insert = t.db.prepare("INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent, reason, ready) VALUES (?, ?, 0, 'softcore', ?, 1, 1, 'place', 1)");
    for (let i = 0; i < n; i++) insert.run(`a${i}:softcore:r${i}:2`, `a${i}`, REASONS.place + 10);
  }
  const sent = (t: ReturnType<typeof box>) => (t.env.REPLAYS as unknown as { sent: unknown[] }).sent.length;

  it('sends the box no place at its cap', async () => {
    const t = box(4);
    parked(t, 10);
    await pullReplays(t.env, 10_000, true);
    expect(sent(t)).toBe(0);
  });

  it('sends it only what fits under its cap', async () => {
    const t = box(1);
    parked(t, 10);
    await pullReplays(t.env, 10_000, true);
    expect(sent(t)).toBe(3);
  });

  it('sends a box with no cap as many as a pull sends, as before', async () => {
    const t = box(9, null);
    parked(t, 30);
    await pullReplays(t.env, 10_000, true);
    expect(sent(t)).toBe(20);
  });
});
