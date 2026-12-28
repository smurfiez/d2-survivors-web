// The owner's PC as a place replays run (HOR-8299): 'url,pc,containers', the box first, the PC its overflow while it's
// on, Containers the PC's. The PC off or asleep is ordinary, passed as down and never an error verdict for a job it
// never took; behind a Cloudflare Tunnel, whose proxy cuts an answer at 100 s, it's handed every job by collect, its
// verdict asked for as a long job's on the box is (HOR-8168). The box, the PC and Containers are stood in for here; the
// whole of it through the account objects is replayCost.test.ts's "HOR-8299", and the service's own side
// tests/replayServiceCollect.test.ts's.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env.ts';
import type { ReplayJob, ReplayVerdict } from '../src/replayJob.ts';
import { collect, PC_COLLECT_LOST_MS, PC_HEALTH_TIMEOUT_MS, PC_WAIT_MOST_MS, pcByCollect, places, play, simulationNow } from '../src/replayer.ts';
import type { ReplayMessage } from '../src/replays.ts';
import { REPLAY_TIMEOUT_LEAST_MS, REPLAY_TIMEOUT_MOST_MS } from '../src/replayRules.ts';
import { fakeBucket, fakeD1 } from './bindings.ts';

const job = { v: 1, id: 'a:softcore:r1:1', build: '20261119.1', data: 'abc123', acts: [{ n: 1 }], timeout: REPLAY_TIMEOUT_LEAST_MS } as unknown as ReplayJob;
const verdict = (id: string, extra: Partial<ReplayVerdict> = {}): ReplayVerdict => ({ v: 1, id, parted: null, agreed: [1], died: null, items: {}, gold: 0, xp: 0, ticks: 9, seconds: 1, bootSeconds: 1, maxRssMB: 600, ...extra });

type Box = { health: 'ok' | 'full' | 'down' };
/**
 * The PC: 'off' its tunnel's error page (Cloudflare's 530 for a tunnel with no connector), 'asleep' no answer at all,
 * 'old' a service from before `asyncOverflow`. `take`: what its POST /replay answers. `held`: what GET /replay/<id> says.
 */
type Pc = { health: 'ok' | 'full' | 'off' | 'asleep' | 'old'; take: 'taken' | 'full' | 'drop'; held: 'playing' | 'done' | 'gone' | 'off' };

/** How long each call's signal waits, by the signal: AbortSignal.timeout watched. */
const waits = new WeakMap<AbortSignal, number>();
const timeout = AbortSignal.timeout.bind(AbortSignal);
/** What R2 holds: the build's simulation and the game data's sim pack (a release's, so served under its own id). */
const BUILD = '20261119.1';
const RUNS = fakeBucket({ [`builds/${BUILD}.sim.gz`]: 'the simulation' });
const TABLES = fakeBucket({ 'sim/abc123.pack.gz': 'the sim pack' });

function setup(place: string, box: Box, pc: Pc) {
  const calls: { host: string; method: string; path: string; overflow: boolean; async: boolean; wait: number | null }[] = [];
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms: number) => {
    const signal = timeout(ms);
    waits.set(signal, ms);
    return signal;
  });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    const headers = new Headers(init.headers);
    const path = u.pathname;
    const method = init.method ?? 'GET';
    calls.push({ host: u.host, method, path, overflow: headers.get('x-d2s-overflow') === '1', async: headers.get('x-d2s-async') === '1', wait: init.signal ? (waits.get(init.signal) ?? null) : null });
    if (u.host === 'box.test') {
      expect(headers.get('authorization')).toBe('Bearer box-key');
      if (path === '/health') {
        if (box.health === 'down') throw new TypeError('connection refused');
        return Response.json({ packs: ['abc123'], builds: [BUILD], full: box.health === 'full', asyncJobs: true });
      }
      if (method === 'PUT') return Response.json({ ok: true });
      if (path === '/replay') return new Response(`\n\n${JSON.stringify(verdict(job.id))}`);
      return new Response('no', { status: 404 });
    }
    // The PC is reached with its own key, never the box's.
    expect(headers.get('authorization')).toBe('Bearer pc-key');
    if (pc.health === 'off' || (path.startsWith('/replay/') && pc.held === 'off')) return new Response('error code: 1033', { status: 530 });
    if (pc.health === 'asleep') throw new DOMException(`no answer in ${PC_HEALTH_TIMEOUT_MS} ms`, 'TimeoutError');
    if (path === '/health') return Response.json({ packs: [], builds: [], full: pc.health === 'full', asyncJobs: true, ...(pc.health !== 'old' && { asyncOverflow: true }) });
    if (method === 'PUT') return Response.json({ ok: true });
    if (path === '/replay') {
      if (pc.take === 'full') return Response.json({ error: 'full' }, { status: 503 });
      if (pc.take === 'drop') throw new TypeError('the connection was reset');
      return Response.json({ taken: job.id, state: 'waiting' }, { status: 202 });
    }
    if (path.startsWith('/replay/')) {
      if (pc.held === 'gone') return Response.json({ error: 'unknown' }, { status: 404 });
      if (pc.held === 'playing') return Response.json({ state: 'playing' }, { status: 202 });
      return Response.json(verdict(job.id, { seconds: 3 }));
    }
    return new Response('no', { status: 404 });
  });
  const containers: { overflow: boolean }[] = [];
  const REPLAYER = {
    idFromName: (name: string) => name,
    get: () => ({
      fetch: async (_url: string, init: RequestInit) => {
        containers.push({ overflow: new Headers(init.headers).get('x-d2s-overflow') === '1' });
        return Response.json({ verdict: verdict(job.id, { seconds: 2 }) });
      },
    }),
  };
  const env = { REPLAY_PLACE: place, REPLAY_URL: 'https://box.test', REPLAY_KEY: 'box-key', REPLAY_URL_PC: 'https://pc.test/', REPLAY_KEY_PC: 'pc-key', REPLAYER, DB: fakeD1().d1, RUNS, TABLES } as unknown as Env;
  return { env, calls, containers, pcCalls: () => calls.filter((c) => c.host === 'pc.test') };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const up: Pc = { health: 'ok', take: 'taken', held: 'playing' };

describe("the owner's PC as a place (HOR-8299)", () => {
  it("reads 'url,pc,containers' in order, the PC only where REPLAY_URL_PC is set", () => {
    const env = (place: string, pc = true) => ({ REPLAY_PLACE: place, REPLAY_URL: 'https://box.test', ...(pc && { REPLAY_URL_PC: 'https://pc.test' }), REPLAYER: {} }) as unknown as Env;
    expect(places(env('url,pc,containers'))).toEqual(['url', 'pc', 'containers']);
    expect(places(env('url, pc'))).toEqual(['url', 'pc']);
    expect(places(env('url,pc,containers', false))).toEqual(['url', 'containers']);
  });

  it('the box takes what it can: the PC is never asked', async () => {
    const s = setup('url,pc,containers', { health: 'ok' }, up);
    expect(await play(s.env, job)).toMatchObject({ id: job.id, place: 'url' });
    expect(s.pcCalls()).toEqual([]);
    expect(s.containers).toEqual([]);
  });

  it('the box full: the PC takes the job by collect, told it may go elsewhere, its own key, never Containers', async () => {
    const s = setup('url,pc,containers', { health: 'full' }, up);
    const taken = await play(s.env, job, 1_000);
    expect(taken).toEqual({ taken: { place: 'pc', served: BUILD, key: `builds/${BUILD}.sim.gz`, taken: 1_000, heard: 1_000, passed: ['url full'] } });
    const post = s.pcCalls().find((c) => c.path === '/replay')!;
    expect(post).toMatchObject({ method: 'POST', async: true, overflow: true });
    expect(s.containers).toEqual([]);
  });

  it('the box down: the PC takes it as well', async () => {
    const s = setup('url,pc,containers', { health: 'down' }, up);
    expect(await play(s.env, job)).toMatchObject({ taken: { place: 'pc' } });
  });

  it('the PC off, asleep, full or on an old service: passed, Containers takes the job, never an error verdict', async () => {
    const cases: [Pc, string][] = [
      [{ ...up, health: 'off' }, 'pc down'],
      [{ ...up, health: 'asleep' }, 'pc down'],
      [{ ...up, health: 'old' }, 'pc down'],
      [{ ...up, take: 'drop' }, 'pc down'],
      [{ ...up, health: 'full' }, 'pc full'],
      [{ ...up, take: 'full' }, 'pc full'],
    ];
    for (const [pc, why] of cases) {
      const s = setup('url,pc,containers', { health: 'full' }, pc);
      const v = (await play(s.env, job)) as ReplayVerdict;
      expect(v).toMatchObject({ place: 'containers', passed: ['url full', why], seconds: 2 });
      expect(v.error).toBeUndefined();
      expect(s.containers).toEqual([{ overflow: false }]);
    }
  });

  it("the PC's health is waited on PC_HEALTH_TIMEOUT_MS at most", async () => {
    const s = setup('url,pc,containers', { health: 'full' }, { ...up, health: 'asleep' });
    await play(s.env, job);
    expect(s.pcCalls()).toEqual([expect.objectContaining({ path: '/health', wait: PC_HEALTH_TIMEOUT_MS })]);
  });

  it("'url,pc': the PC off or full, the box is asked again as the last place and takes the job, as with 'url' alone", async () => {
    for (const pc of [{ ...up, health: 'off' }, { ...up, health: 'full' }, { ...up, take: 'full' }] as Pc[]) {
      const s = setup('url,pc', { health: 'full' }, pc);
      const v = (await play(s.env, job)) as ReplayVerdict;
      expect(v).toMatchObject({ place: 'url', agreed: [1] });
      expect(v.error).toBeUndefined();
      const replays = s.calls.filter((c) => c.host === 'box.test' && c.path === '/replay');
      expect(replays).toEqual([expect.objectContaining({ overflow: false })]);
    }
  });

  it("'url,pc': both down is the box's outage, as with 'url' alone; the PC's place is never named in it", async () => {
    const s = setup('url,pc', { health: 'down' }, { ...up, health: 'off' });
    expect(await play(s.env, job)).toMatchObject({ place: 'url', error: 'the replay service never answered', infra: true, passed: ['url down', 'pc down'] });
  });

  it("'pc' alone, off: the job waits, never an error", async () => {
    const s = setup('pc', { health: 'ok' }, { ...up, health: 'off' });
    expect(await play(s.env, job)).toBe('wait');
  });

  it("never waits near Cloudflare's 100 s on the PC: every job goes by collect, every call cut at PC_WAIT_MOST_MS", async () => {
    // Every job's waited time is REPLAY_TIMEOUT_LEAST_MS at least, far past what a request through the tunnel may wait.
    expect(PC_WAIT_MOST_MS).toBeLessThan(100_000);
    expect(pcByCollect({})).toBe(true);
    expect(pcByCollect({ timeout: REPLAY_TIMEOUT_LEAST_MS })).toBe(true);
    expect(pcByCollect({ timeout: 4 * 3600_000 })).toBe(true);
    // Only a job that would be played in PC_WAIT_MOST_MS at most would be waited on (none is today).
    expect(pcByCollect({ timeout: 60_000 })).toBe(false);
    const s = setup('url,pc,containers', { health: 'full' }, up);
    await play(s.env, { ...job, timeout: REPLAY_TIMEOUT_MOST_MS });
    const pcCalls = s.pcCalls();
    expect(pcCalls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET /health', 'PUT /packs/abc123', `PUT /builds/${BUILD}`, 'POST /replay']);
    expect(pcCalls.every((c) => c.wait !== null && c.wait <= PC_WAIT_MOST_MS)).toBe(true);
    expect(pcCalls.filter((c) => c.path === '/replay').every((c) => c.async)).toBe(true);
  });

  it('says whether the PC answers and holds the build, for the put check, never failing for it off', async () => {
    const on = setup('url,pc,containers', { health: 'ok' }, up);
    expect((await simulationNow(on.env, BUILD)).places).toEqual([
      { place: 'url', answers: true, holds: true },
      { place: 'pc', answers: true, holds: false },
      { place: 'containers', answers: null, holds: null },
    ]);
    const off = setup('url,pc,containers', { health: 'ok' }, { ...up, health: 'off' });
    expect((await simulationNow(off.env, BUILD)).places[1]).toEqual({ place: 'pc', answers: false, holds: null });
  });
});

describe("a job the PC took, collected (HOR-8299)", () => {
  const message = (heard: number, extra: Partial<ReplayMessage['collect']> = {}): ReplayMessage =>
    ({ job: job.id, account: 'a', created: 1, mode: 'softcore', priority: 500, sent: 0, collect: { place: 'pc', served: 'dev.0123456789ab', key: 'builds/dev.sim.gz', taken: 0, heard, ...extra } }) as unknown as ReplayMessage;

  it('asks the PC, never the box: playing, then its verdict, said played on the PC', async () => {
    const pc = { ...up };
    const s = setup('url,pc,containers', { health: 'ok' }, pc);
    expect(await collect(s.env, message(0), 60_000)).toBe('playing');
    pc.held = 'done';
    expect(await collect(s.env, message(0), 120_000)).toMatchObject({ id: job.id, place: 'pc', seconds: 3, simulation: 'dev.0123456789ab', simulationKey: 'builds/dev.sim.gz' });
    expect(s.calls.every((c) => c.host === 'pc.test')).toBe(true);
    expect(s.calls.every((c) => c.wait !== null && c.wait <= PC_WAIT_MOST_MS)).toBe(true);
  });

  it('the PC turned off mid-job: unheard till PC_COLLECT_LOST_MS, then an outage’s error, tried again with no try spent', async () => {
    const s = setup('url,pc,containers', { health: 'ok' }, { ...up, held: 'off' });
    expect(await collect(s.env, message(0), PC_COLLECT_LOST_MS - 60_000)).toBe('unheard');
    expect(await collect(s.env, message(0), PC_COLLECT_LOST_MS)).toMatchObject({ id: job.id, infra: true, error: expect.stringMatching(/the owner's PC went unanswered 10 minutes/) });
  });

  it('the PC back on without the job (its service restarted): an outage’s error at once', async () => {
    const s = setup('url,pc,containers', { health: 'ok' }, { ...up, held: 'gone' });
    expect(await collect(s.env, message(0), 60_000)).toMatchObject({ infra: true, error: expect.stringMatching(/the owner's PC no longer holds the job/) });
  });

  it('the PC taken out of REPLAY_PLACE meanwhile: an outage’s error, asked of nobody', async () => {
    const s = setup('url,containers', { health: 'ok' }, up);
    expect(await collect(s.env, message(0), 60_000)).toMatchObject({ infra: true, error: "the owner's PC is no longer a place replays run" });
    expect(s.calls).toEqual([]);
  });

  it("a box's collect from before HOR-8299 (no place) is still the box's", async () => {
    const s = setup('url,pc,containers', { health: 'ok' }, up);
    const old = message(0);
    delete (old.collect as { place?: string }).place;
    await collect(s.env, old, 60_000);
    expect(s.calls.map((c) => c.host)).toEqual(['box.test']);
  });
});
