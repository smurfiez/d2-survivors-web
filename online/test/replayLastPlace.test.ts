// HOR-8977: on our box (SELFHOST) the replay box takes every job by collect (202, `{ taken }`), the last place too. `play`
// asks the box again as the last place once the owner's PC passed a job (REPLAY_PLACE "url,pc"), and it handled only a
// verdict there: the box's `{ taken }` was logged as "waits" and the job parked, while the box kept a copy nobody asked
// for (20,804 such copies dropped in 24 h on 2 Dec, "unasked 30.1 min", each "wait" an account object rebuilding the job).
// Here the last place's `{ taken }` is the job taken, its verdict collected with the places it passed, as the loop's is.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env.ts';
import type { ReplayJob, ReplayVerdict } from '../src/replayJob.ts';
import { collect, play } from '../src/replayer.ts';
import type { ReplayMessage } from '../src/replays.ts';
import { REASONS, REPLAY_TIMEOUT_LEAST_MS } from '../src/replayRules.ts';
import { fakeBucket, fakeD1 } from './bindings.ts';

afterEach(() => vi.unstubAllGlobals());

const BUILD = '20261202.1';
const job = { v: 1, id: 'a:softcore:r1:2', build: BUILD, data: 'abc123', acts: [{ n: 1 }], timeout: REPLAY_TIMEOUT_LEAST_MS } as unknown as ReplayJob;
const verdict: ReplayVerdict = { v: 1, id: job.id, parted: null, agreed: [1], died: null, items: {}, gold: 0, xp: 0, ticks: 9, seconds: 40, bootSeconds: 1, maxRssMB: 600 };

/**
 * Live's places on 2 Dec: the box full (its 8 slots busy, under its waiting cap), so a job with somewhere else to go is
 * answered 503 and one without is taken (202); the owner's PC full too.
 */
function setup() {
  const posts: { host: string; overflow: boolean }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    const headers = new Headers(init.headers);
    const method = init.method ?? 'GET';
    if (u.pathname === '/health') {
      return u.host === 'box.test'
        ? Response.json({ packs: ['abc123'], builds: [BUILD], full: true, running: 8, waiting: 100, workers: 8, queue: 8, waitingMost: 20_000, spareJobs: true, asyncJobs: true, asyncOverflow: true, firstJobs: true })
        : Response.json({ packs: ['abc123'], builds: [BUILD], full: true, running: 4, waiting: 4, workers: 4, asyncJobs: true, asyncOverflow: true });
    }
    if (method === 'POST' && u.pathname === '/replay') {
      const overflow = headers.get('x-d2s-overflow') === '1';
      posts.push({ host: u.host, overflow });
      if (overflow) return Response.json({ error: 'full' }, { status: 503 });
      return Response.json({ taken: job.id, state: 'waiting' }, { status: 202 });
    }
    if (u.host === 'box.test' && u.pathname === `/replay/${encodeURIComponent(job.id)}`) return Response.json(verdict);
    return new Response('no', { status: 404 });
  });
  const env = {
    REPLAY_PLACE: 'url,pc',
    REPLAY_URL: 'https://box.test',
    REPLAY_KEY: 'k',
    REPLAY_URL_PC: 'https://pc.test',
    REPLAY_KEY_PC: 'pc',
    SELFHOST: '1',
    DB: fakeD1().d1,
    RUNS: fakeBucket({ [`builds/${BUILD}.sim.gz`]: 'sim' }),
    TABLES: fakeBucket({ 'sim/abc123.pack.gz': 'pack' }),
  } as unknown as Env;
  return { env, posts };
}

describe('the box taking a job as the last place, on our box (HOR-8977)', () => {
  it("is the job taken by collect, with the places it passed, never 'wait'", async () => {
    const t = setup();
    const played = await play(t.env, job, 1_000, REASONS.place);
    expect(played).toEqual({ taken: { served: BUILD, key: `builds/${BUILD}.sim.gz`, taken: 1_000, heard: 1_000, passed: ['url full', 'pc full'] } });
    // The box and the PC passed it by their health; the box as the last place took one copy, told it had nowhere else.
    expect(t.posts).toEqual([{ host: 'box.test', overflow: false }]);
  });

  it("its verdict is collected from the box, saying where it played and what it passed", async () => {
    const t = setup();
    const played = (await play(t.env, job, 1_000, REASONS.place)) as { taken: NonNullable<ReplayMessage['collect']> };
    const message = { job: job.id, account: 'a', created: 0, mode: 'softcore', priority: REASONS.place, collect: played.taken } as unknown as ReplayMessage;
    expect(await collect(t.env, message, 61_000)).toMatchObject({ id: job.id, place: 'url', passed: ['url full', 'pc full'], agreed: [1], simulation: BUILD });
  });
});
