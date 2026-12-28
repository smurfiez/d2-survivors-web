// The box's own queue (HOR-8399; 21 Nov, launch day): 496 long campaign runs waited on the replay box first come first
// served, each 41 to 74 minutes, so no place and no locked Hardcore hero's tail got in, Containers spent. A tail now goes
// first on a box that says `firstJobs` (never passed as full, `x-d2s-first`), and a long job below a place's priority
// takes the box's spare room alone (`x-d2s-spare`), so the box's queue holds a top 10 place's work and the tails. The box
// and Containers are stood in for; the service's own side is tests/replayServiceFirst.test.ts's.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env.ts';
import type { ReplayJob, ReplayVerdict } from '../src/replayJob.ts';
import { play } from '../src/replayer.ts';
import { REASONS, REPLAY_TIMEOUT_LEAST_MS, REPLAY_TIMEOUT_MOST_MS, SPARE_PLACE } from '../src/replayRules.ts';
import { fakeBucket, fakeD1 } from './bindings.ts';

const BUILD = '20261120.1';
const short = { v: 1, id: 'a:hardcore:r1:2:tail', build: BUILD, data: 'abc123', acts: [{ n: 1 }], timeout: REPLAY_TIMEOUT_LEAST_MS } as unknown as ReplayJob;
const long = { ...short, id: 'a:hardcore:r2:12', timeout: REPLAY_TIMEOUT_MOST_MS + 60_000 } as ReplayJob;
const verdict = (id: string): ReplayVerdict => ({ v: 1, id, parted: null, agreed: [1], died: null, items: {}, gold: 0, xp: 0, ticks: 9, seconds: 1, bootSeconds: 1, maxRssMB: 600 });

/** The box: `busy`, its slot playing and 8 jobs waiting (full); else idle. `first`: its /health says `firstJobs`. */
function setup(box: { busy: boolean; first: boolean }) {
  const posts: { first: boolean; overflow: boolean; spare: boolean; async: boolean }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = new URL(url).pathname;
    const headers = new Headers(init.headers);
    if (path === '/health') return Response.json({ packs: ['abc123'], builds: [BUILD], full: box.busy, running: box.busy ? 8 : 0, waiting: box.busy ? 8 : 0, workers: 8, spareJobs: true, asyncJobs: true, asyncOverflow: true, ...(box.first && { firstJobs: true }) });
    if (path === '/replay') {
      const post = { first: headers.get('x-d2s-first') === '1', overflow: headers.get('x-d2s-overflow') === '1', spare: headers.get('x-d2s-spare') === '1', async: headers.get('x-d2s-async') === '1' };
      posts.push(post);
      const job = JSON.parse(String(init.body)) as ReplayJob;
      if (post.spare && box.busy) return Response.json({ error: 'busy' }, { status: 503 });
      if (post.async) return Response.json({ taken: job.id, state: 'waiting' }, { status: 202 });
      if (post.overflow && box.busy && !(post.first && box.first)) return Response.json({ error: 'full' }, { status: 503 });
      return new Response(`\n${JSON.stringify(verdict(job.id))}`);
    }
    return new Response('no', { status: 404 });
  });
  const containers: string[] = [];
  const REPLAYER = { idFromName: (n: string) => n, get: () => ({ fetch: async () => (containers.push('asked'), Response.json({ verdict: verdict('x') })) }) };
  // Containers' day spent: every job past the box waits for it, as on launch day from 13:50 UTC.
  const env = { REPLAY_PLACE: 'url,containers', REPLAY_URL: 'https://box.test', REPLAY_KEY: 'k', REPLAY_CONTAINER_SECONDS_A_DAY: '0', REPLAYER, DB: fakeD1().d1, RUNS: fakeBucket({ [`builds/${BUILD}.sim.gz`]: 'sim' }), TABLES: fakeBucket({ 'sim/abc123.pack.gz': 'pack' }) } as unknown as Env;
  return { env, posts, containers };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a locked Hardcore hero's tail goes first on the box (HOR-8399)", () => {
  it('the box full and Containers spent: the tail is played there at once, sent first, never as one that may go elsewhere', async () => {
    const s = setup({ busy: true, first: true });
    expect(await play(s.env, short, 1_000, REASONS.tail)).toMatchObject({ id: short.id, place: 'url' });
    expect(s.posts).toEqual([{ first: true, overflow: false, spare: false, async: false }]);
    expect(s.containers).toEqual([]);
  });

  it('a place on the same box waits, as before: only a tail goes first', async () => {
    const s = setup({ busy: true, first: true });
    expect(await play(s.env, { ...short, id: 'a:softcore:r3:1' } as ReplayJob, 1_000, REASONS.place + 300)).toBe('wait');
    expect(s.posts).toEqual([]);
  });

  it("a box from before firstJobs: the tail is passed as full and waits, as before (its next ask goes on)", async () => {
    const s = setup({ busy: true, first: false });
    expect(await play(s.env, short, 1_000, REASONS.tail)).toBe('wait');
    expect(s.posts).toEqual([]);
  });

  it('a long tail goes to the box by collect, first', async () => {
    const s = setup({ busy: true, first: true });
    expect(await play(s.env, { ...long, id: 'a:hardcore:r2:12:tail' } as ReplayJob, 1_000, REASONS.tail)).toMatchObject({ taken: { taken: 1_000 } });
    expect(s.posts).toEqual([{ first: true, overflow: false, spare: false, async: true }]);
  });
});

describe("a long job below a place's priority takes the box's spare room alone (HOR-8399)", () => {
  it('a climb, a flagged run, a place 11 to 100: the box busy, it waits, never handed to the box to queue', async () => {
    for (const priority of [REASONS.climb, REASONS.flagged, SPARE_PLACE + 5, REASONS.sample]) {
      const s = setup({ busy: true, first: true });
      expect(await play(s.env, long, 1_000, priority)).toBe('wait');
      expect(s.posts).toEqual([]);
      vi.unstubAllGlobals();
    }
  });

  it('the box idle: taken into its spare room, by collect, stopped there for any job that would wait', async () => {
    const s = setup({ busy: false, first: true });
    expect(await play(s.env, long, 1_000, REASONS.climb)).toMatchObject({ taken: { spare: true } });
    expect(s.posts).toEqual([{ first: false, overflow: false, spare: true, async: true }]);
  });

  it("a top 10 place's long job (its gear's act) still waits its turn in the box's queue", async () => {
    const s = setup({ busy: true, first: true });
    const taken = await play(s.env, long, 1_000, REASONS.place + 300);
    expect(taken).toMatchObject({ taken: { taken: 1_000 } });
    expect(taken).not.toMatchObject({ taken: { spare: true } });
    expect(s.posts).toEqual([{ first: false, overflow: false, spare: false, async: true }]);
  });
});
