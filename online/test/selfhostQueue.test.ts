// The box's replay queue (HOR-8536, 25 Nov): Miniflare's queue ignores max_concurrency and hands the Worker one batch at
// a time, so with one message a batch the box played one replay at a time while 64 places waited. Its batches are of up
// to 20 now (online/selfhost.wrangler.toml), and where SELFHOST is "1" consume handles a batch's messages at once, as
// Cloudflare's consumers of one message each do; elsewhere a batch's messages still go in turn.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env.ts';
import type { ReplayJob } from '../src/replayJob.ts';
import { consume, play, shelveLostAtBoot } from '../src/replayer.ts';
import { REASONS, REPLAY_TIMEOUT_LEAST_MS } from '../src/replayRules.ts';
import { fakeBucket, fakeD1, fakeQueue } from './bindings.ts';

afterEach(() => vi.unstubAllGlobals());

/**
 * Two put-off pulls (`pull`, 10 s apart so neither is throttled) in one batch, each asking the box's /health. The box
 * holds each answer till a second ask is open, or 300 ms: how many asks were ever open at once.
 */
async function overlap(selfhost: boolean) {
  let open = 0;
  let most = 0;
  const waiting: (() => void)[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    if (new URL(url).pathname !== '/health') return new Response('no', { status: 404 });
    open++;
    most = Math.max(most, open);
    await new Promise<void>((resolve) => {
      waiting.push(resolve);
      if (waiting.length >= 2) for (const go of waiting.splice(0)) go();
      else setTimeout(resolve, 300);
    });
    open--;
    return Response.json({ packs: [], builds: [], running: 0, waiting: 0, workers: 8, queue: 8 });
  });
  const env = { REPLAY_PLACE: 'url', REPLAY_URL: 'https://box.test', REPLAY_KEY: 'k', REPLAYS: fakeQueue(), DB: fakeD1().d1, ...(selfhost && { SELFHOST: '1' }) } as unknown as Env;
  const now = 1_800_000_000_000;
  const batch = fakeQueue();
  await batch.send({ pull: now });
  await batch.send({ pull: now + 10_000 });
  await consume(batch.take().batch as unknown as MessageBatch<never>, env, () => now);
  return most;
}

describe("the box's replay queue (HOR-8536)", () => {
  it("handles a batch's messages at once where SELFHOST is 1", async () => {
    expect(await overlap(true)).toBe(2);
  });

  it('handles them in turn elsewhere (Cloudflare: one message a batch)', async () => {
    expect(await overlap(false)).toBe(1);
  });

  it('batches up to max_concurrency on the box, gathered a second', async () => {
    const toml = readFileSync(join(import.meta.dirname, '..', 'selfhost.wrangler.toml'), 'utf8');
    const consumer = toml.slice(toml.indexOf('[[queues.consumers]]'));
    const value = (key: string) => Number(new RegExp(`^${key} = (\\d+)`, 'm').exec(consumer)?.[1]);
    expect(value('max_batch_size')).toBe(value('max_concurrency'));
    expect(value('max_batch_size')).toBeGreaterThan(1);
    expect(value('max_batch_timeout')).toBeLessThanOrEqual(1);
    expect(toml).toMatch(/^SELFHOST = "1"$/m);
  });
});

// A batch still lasts as long as its slowest message (25 Nov, 13:30 CET, live: batches of 60 to 166 s, the box's
// replays waited on, 18 to 20 places queued behind each and counted as on their way, so the pull sent the idle PC
// none). On the box every job the replay box plays goes by collect, so a message is done in moments.
describe('the replay box on our box (HOR-8536)', () => {
  const BUILD = '20261125.1';
  const job = { v: 1, id: 'a:softcore:r1:2', build: BUILD, data: 'abc123', acts: [{ n: 1 }], timeout: REPLAY_TIMEOUT_LEAST_MS } as unknown as ReplayJob;
  function box(selfhost: boolean, state: { running: number; waiting: number } = { running: 0, waiting: 0 }) {
    const posts: { async: boolean; spare: boolean; overflow: boolean }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      const path = new URL(url).pathname;
      const headers = new Headers(init.headers);
      if (path === '/health') return Response.json({ packs: ['abc123'], builds: [BUILD], full: false, ...state, workers: 8, queue: 8, spareJobs: true, asyncJobs: true, asyncOverflow: true, firstJobs: true });
      if (path === '/replay') {
        posts.push({ async: headers.get('x-d2s-async') === '1', spare: headers.get('x-d2s-spare') === '1', overflow: headers.get('x-d2s-overflow') === '1' });
        if (headers.get('x-d2s-async') === '1') return Response.json({ taken: job.id, state: 'waiting' }, { status: 202 });
        return new Response(JSON.stringify({ v: 1, id: job.id, parted: null, agreed: [1], died: null, items: {}, gold: 0, xp: 0, ticks: 9, seconds: 1, bootSeconds: 1, maxRssMB: 600 }));
      }
      return new Response('no', { status: 404 });
    });
    const env = { REPLAY_PLACE: 'url', REPLAY_URL: 'https://box.test', REPLAY_KEY: 'k', DB: fakeD1().d1, RUNS: fakeBucket({ [`builds/${BUILD}.sim.gz`]: 'sim' }), TABLES: fakeBucket({ 'sim/abc123.pack.gz': 'pack' }), ...(selfhost && { SELFHOST: '1' }) } as unknown as Env;
    return { env, posts };
  }

  it('takes a place by collect, never waited on', async () => {
    const t = box(true);
    const played = await play(t.env, job, 1_000, REASONS.place);
    expect(played && typeof played === 'object' && 'taken' in played).toBe(true);
    expect(t.posts).toEqual([{ async: true, spare: false, overflow: false }]);
  });

  it("takes a background job into its spare room by collect, and none where it has none", async () => {
    const t = box(true);
    const played = await play(t.env, job, 1_000, REASONS.background);
    expect(played && typeof played === 'object' && 'taken' in played && played.taken.spare).toBe(true);
    expect(t.posts).toEqual([{ async: true, spare: true, overflow: false }]);
    const busy = box(true, { running: 8, waiting: 2 });
    expect(await play(busy.env, job, 1_000, REASONS.background)).toBe('wait');
    expect(busy.posts).toEqual([]);
  });

  it('plays it waited on elsewhere (Cloudflare), as before', async () => {
    const t = box(false);
    const played = await play(t.env, job, 1_000, REASONS.place);
    expect(played && typeof played === 'object' && 'agreed' in played && played.place).toBe('url');
    expect(t.posts).toEqual([{ async: false, spare: false, overflow: false }]);
  });
});

// Miniflare's queue keeps its messages in memory: a restart loses every one (25 Nov, live: 71 jobs, 63 places, lost in
// the 13:08 restart, untaken and unparked, for the hourly sweep to find 3 hours after each went).
describe("the box's restart (HOR-8536)", () => {
  function waiting(selfhost: boolean) {
    const { d1, db } = fakeD1();
    const insert = db.prepare('INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent) VALUES (?, ?, 1, ?, ?, ?, ?)');
    insert.run('lost', 'a1', 'softcore', REASONS.place + 400, 1_000, 1_000);
    insert.run('fresh', 'a2', 'softcore', REASONS.place + 400, 9_000, 9_000);
    const env = { DB: d1, REPLAYS: fakeQueue(), ...(selfhost && { SELFHOST: '1' }) } as unknown as Env;
    const ready = () => Object.fromEntries((db.prepare('SELECT job, ready FROM replay_waiting ORDER BY job').all() as { job: string; ready: number | null }[]).map((r) => [r.job, r.ready]));
    return { env, ready };
  }

  it("parks the jobs whose messages went before the process started, once, ready for the pull", async () => {
    const t = waiting(true);
    expect(await shelveLostAtBoot(t.env, 10_000, 5_000)).toBe(1);
    expect(t.ready()).toEqual({ fresh: null, lost: 10_000 });
    expect(await shelveLostAtBoot(t.env, 20_000, 5_000)).toBeNull();
  });

  it('leaves them to the hourly sweep elsewhere (Cloudflare keeps its messages)', async () => {
    const t = waiting(false);
    expect(await shelveLostAtBoot(t.env, 10_000, 5_000)).toBeNull();
    expect(t.ready()).toEqual({ fresh: null, lost: null });
  });
});
