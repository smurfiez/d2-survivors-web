// Where a replay runs (HOR-7092; the owner's decision 3, 8 Nov): REPLAY_PLACE's places in their order, the VPS first
// and Containers its overflow. A place is passed when it's down or full, and a job a place took and then failed is its
// error verdict there, never sent on at once. The replay service and the container object are stood in for here; the
// service's own limit is tests/replayOverflow.test.ts's, and the whole of it, with the real service in Docker and real
// replays, tools/replay/overflow.ts.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env.ts';
import { simulationOf, type ReplayJob, type ReplayVerdict } from '../src/replayJob.ts';
import { HEALTH_TIMEOUT_MS, buildKey, commitKey, packKey, play as playOrWait, places, servedBuild, simulationNow, type SimulationNow } from '../src/replayer.ts';
import { containerDay } from '../src/replayCost.ts';
import { fakeBucket, fakeD1 } from './bindings.ts';
import { testServer } from './fakes.ts';

/** A job played where it's taken (none of these tests spends Containers' day: the ceiling's own test does). */
const play = async (env: Env, j: ReplayJob, now?: number) => (await playOrWait(env, j, now)) as ReplayVerdict | null;

const job = { v: 1, id: 'a:softcore:r1:1', build: 'dev', data: 'abc123', acts: [{ n: 1 }] } as unknown as ReplayJob;
const verdict = (id: string, extra: Partial<ReplayVerdict> = {}): ReplayVerdict => ({ v: 1, id, parted: null, agreed: [1], died: null, items: {}, gold: 0, xp: 0, ticks: 9, seconds: 1, bootSeconds: 1, maxRssMB: 600, ...extra });

/** What the stood-in VPS does, call by call. */
type Vps = { health: 'ok' | 'full' | 'down' | 'slow' | 'stranger'; replay: 'ok' | 'full' | 'drop' | 'broken' };

function setup(place: string, vps: Vps) {
  const calls: { path: string; overflow: boolean }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = new URL(url).pathname.replace(/^\/api\/replay/, '');
    const headers = new Headers(init.headers);
    calls.push({ path, overflow: headers.get('x-d2s-overflow') === '1' });
    expect(headers.get('authorization')).toBe('Bearer the-key');
    if (path === '/health') {
      if (vps.health === 'down') throw new TypeError('connection refused');
      // A health that never comes: the call's own timeout ends it (AbortSignal.timeout(HEALTH_TIMEOUT_MS)), as it would.
      if (vps.health === 'slow') {
        expect(init.signal?.aborted).toBe(false);
        throw new DOMException(`no answer in ${HEALTH_TIMEOUT_MS} ms`, 'TimeoutError');
      }
      // Something else answering at its address: 200, but not the service's health.
      if (vps.health === 'stranger') return Response.json({ ok: true });
      return Response.json({ packs: ['abc123'], builds: ['dev'], full: vps.health === 'full' });
    }
    if (path === '/replay') {
      if (vps.replay === 'full') return Response.json({ error: 'full' }, { status: 503 });
      if (vps.replay === 'drop') throw new TypeError('the connection was reset');
      // The service's way: newlines while it plays, then the verdict; or the line cut before the verdict's end.
      if (vps.replay === 'broken') return new Response('\n\n{"v":1,"id":');
      return new Response(`\n\n${JSON.stringify(verdict(job.id))}`);
    }
    return new Response('no', { status: 404 });
  });
  const containers: { overflow: boolean; name: string }[] = [];
  const REPLAYER = {
    idFromName: (name: string) => name,
    get: (name: string) => ({
      fetch: async (_url: string, init: RequestInit) => {
        containers.push({ overflow: new Headers(init.headers).get('x-d2s-overflow') === '1', name });
        const sent = JSON.parse(String(init.body)) as ReplayJob;
        return Response.json({ verdict: verdict(sent.id, { seconds: 2 }) });
      },
    }),
  };
  const env = { REPLAY_PLACE: place, REPLAY_URL: 'https://vps.test/api/replay/', REPLAY_KEY: 'the-key', REPLAYER, DB: fakeD1().d1 } as unknown as Env;
  return { env, calls, containers };
}

afterEach(() => vi.unstubAllGlobals());

describe('where a replay runs', () => {
  it('reads REPLAY_PLACE as places in order, each only where it has what it needs', () => {
    const env = (place?: string, url = true, replayer = true) => ({ REPLAY_PLACE: place, ...(url && { REPLAY_URL: 'https://vps.test' }), ...(replayer && { REPLAYER: {} }) }) as unknown as Env;
    expect(places(env('url,containers'))).toEqual(['url', 'containers']);
    expect(places(env(' url , containers '))).toEqual(['url', 'containers']);
    expect(places(env('containers'))).toEqual(['containers']);
    expect(places(env('url,containers', false))).toEqual(['containers']);
    expect(places(env('url,containers', true, false))).toEqual(['url']);
    expect(places(env('off'))).toEqual([]);
    expect(places(env(undefined))).toEqual([]);
  });

  it('plays on the VPS while it takes the job, telling it there is somewhere else to go', async () => {
    const s = setup('url,containers', { health: 'ok', replay: 'ok' });
    const v = await play(s.env, job);
    expect(v).toMatchObject({ id: job.id, place: 'url', agreed: [1] });
    expect(v?.passed).toBeUndefined();
    expect(s.containers).toEqual([]);
    expect(s.calls.map((c) => c.path)).toEqual(['/health', '/replay']);
    expect(s.calls.find((c) => c.path === '/replay')?.overflow).toBe(true);
  });

  it('overflows to Containers when the VPS says it is full, at its health or its 503', async () => {
    for (const vps of [{ health: 'full', replay: 'ok' }, { health: 'ok', replay: 'full' }] as Vps[]) {
      const s = setup('url,containers', vps);
      const v = await play(s.env, job);
      expect(v).toMatchObject({ place: 'containers', passed: ['url full'], seconds: 2 });
      // The last place is never asked to refuse: it takes the job.
      expect(s.containers).toEqual([{ overflow: false, name: 'replayer' }]);
    }
  });

  it('overflows to Containers when the VPS is down or its health is slow', async () => {
    const down = setup('url,containers', { health: 'down', replay: 'ok' });
    expect(await play(down.env, job)).toMatchObject({ place: 'containers', passed: ['url down'] });
    expect(down.calls.map((c) => c.path)).toEqual(['/health']);
    const slow = setup('url,containers', { health: 'slow', replay: 'ok' });
    expect(await play(slow.env, job)).toMatchObject({ place: 'containers', passed: ['url down'] });
    // Anything else answering 200 at its address is the place down, never the job's error.
    const stranger = setup('url,containers', { health: 'stranger', replay: 'ok' });
    expect(await play(stranger.env, job)).toMatchObject({ place: 'containers', passed: ['url down'] });
  });

  it('a job the VPS took and then lost is its error verdict there, never sent on to Containers at once', async () => {
    for (const replay of ['drop', 'broken'] as const) {
      const s = setup('url,containers', { health: 'ok', replay });
      const v = await play(s.env, job);
      expect(v?.place).toBe('url');
      expect(v?.error).toMatch(replay === 'drop' ? /failed partway/ : /broke off partway/);
      // The place's failure, not the job's (HOR-7484): it spends none of the job's tries.
      expect(v?.infra).toBe(true);
      expect(s.containers).toEqual([]);
    }
  });

  it('the VPS alone is never asked to refuse, and down it is an error verdict, as before', async () => {
    const s = setup('url', { health: 'full', replay: 'ok' });
    expect(await play(s.env, job)).toMatchObject({ place: 'url', agreed: [1] });
    expect(s.calls.every((c) => !c.overflow)).toBe(true);
    const down = setup('url', { health: 'down', replay: 'ok' });
    expect(await play(down.env, job)).toMatchObject({ place: 'url', error: 'the replay service never answered', infra: true });
  });

  it('spreads Containers jobs over REPLAY_CONTAINERS objects, the first staging’s own', async () => {
    const s = setup('containers', { health: 'ok', replay: 'ok' });
    (s.env as unknown as Record<string, string>).REPLAY_CONTAINERS = '3';
    for (let i = 0; i < 60; i++) await play(s.env, job);
    expect(new Set(s.containers.map((c) => c.name))).toEqual(new Set(['replayer', 'replayer-1', 'replayer-2']));
  });

  it("holds a job for the VPS once Containers' day is spent, counting each call's seconds, and starts again the next day", async () => {
    const s = setup('url,containers', { health: 'full', replay: 'ok' });
    (s.env as unknown as Record<string, string>).REPLAY_CONTAINER_SECONDS_A_DAY = '5';
    const day = Date.UTC(2026, 10, 9, 23, 0);
    // Each Containers job counts its replay's 2 s and boot's 1 s (its call took less here): 3, then 6 of the day's 5.
    expect(await play(s.env, job, day)).toMatchObject({ place: 'containers' });
    expect(await play(s.env, job, day)).toMatchObject({ place: 'containers' });
    expect(await playOrWait(s.env, job, day)).toBe('wait');
    expect(s.containers).toHaveLength(2);
    expect(await containerDay(s.env, day)).toEqual({ day: '2026-11-09', seconds: 6, jobs: 2, held: 1 });
    // Midnight UTC: a new day, Containers again.
    expect(await play(s.env, job, day + 3600_000)).toMatchObject({ place: 'containers', passed: ['url full'] });
    // While a day is spent, the VPS still takes what it can.
    const vps = setup('url,containers', { health: 'ok', replay: 'ok' });
    Object.assign(vps.env, { DB: s.env.DB, REPLAY_CONTAINER_SECONDS_A_DAY: '5' });
    expect(await play(vps.env, job, day)).toMatchObject({ place: 'url' });
    // Containers alone, spent: the job waits all the same.
    const alone = setup('containers', { health: 'ok', replay: 'ok' });
    Object.assign(alone.env, { REPLAY_CONTAINER_SECONDS_A_DAY: '0' });
    expect(await playOrWait(alone.env, job, day)).toBe('wait');
    expect(alone.containers).toEqual([]);
  });

  it("hands a service staging's simulation as last put, under a name of its own for each put (HOR-7718)", async () => {
    // A service as service.ts is: it holds what it was handed under each name and keeps a name it holds (`take`), and
    // plays a job on the build it names.
    const held = new Map<string, string>([['dev', 'the simulation of 10 Nov']]);
    const played: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      const path = new URL(url).pathname;
      if (path === '/health') return Response.json({ packs: ['abc123'], builds: [...held.keys()] });
      const put = /^\/builds\/(.+)$/.exec(path);
      if (put && init.method === 'PUT') {
        if (!held.has(put[1])) held.set(put[1], new TextDecoder().decode(init.body as ArrayBuffer));
        return Response.json({ ok: true });
      }
      if (path === '/replay') {
        const sent = JSON.parse(String(init.body)) as ReplayJob;
        played.push(held.get(sent.build) ?? `no build ${sent.build}`);
        return new Response(`\n${JSON.stringify(verdict(sent.id))}`);
      }
      return new Response('no', { status: 404 });
    });
    const RUNS = fakeBucket({ [buildKey('dev')]: 'the simulation of 11 Nov, 19:20' });
    const env = { REPLAY_PLACE: 'url', REPLAY_URL: 'https://box.test', RUNS, DB: fakeD1().d1 } as unknown as Env;
    // The box already holds a "dev" from a day before: the night's beta update is what plays.
    expect(await play(env, job)).toMatchObject({ id: job.id, place: 'url', agreed: [1] });
    expect(played).toEqual(['the simulation of 11 Nov, 19:20']);
    const first = await servedBuild(env, 'dev');
    expect(first).toMatch(/^dev\.[0-9a-f]{12}$/);
    // Put again with the next update: the next job plays it, and a job of the same put is never handed it twice.
    await RUNS.put(buildKey('dev'), 'the simulation of 12 Nov');
    await play(env, job);
    await play(env, job);
    expect(played).toEqual(['the simulation of 11 Nov, 19:20', 'the simulation of 12 Nov', 'the simulation of 12 Nov']);
    expect(await servedBuild(env, 'dev')).not.toBe(first);
    // A release's own id, put once, goes as it is; and with no simulation in R2, "dev" as before.
    expect(await servedBuild(env, '20261107.2')).toBe('20261107.2');
    expect(await servedBuild({ ...env, RUNS: fakeBucket() } as unknown as Env, 'dev')).toBe('dev');
    // What a served name stands for: R2's key, and the game's build as the worker loads it (a dev build's, worker.ts).
    expect(simulationOf(first)).toBe('dev');
    expect(simulationOf('dev')).toBe('dev');
    expect(simulationOf('20261107.2')).toBe('20261107.2');
    expect(simulationOf('20261107.2-fork.1')).toBe('20261107.2');
    expect(simulationOf('dev.nothex')).toBe('dev.nothex');
  });

  it("says how a build is replayed now, read-only, for bundle.ts put's check (GET /v1/admin/simulation, HOR-7718)", async () => {
    const RUNS = fakeBucket({ [buildKey('dev')]: 'the simulation of 11 Nov, 19:20' });
    const s = testServer({ ADMIN_KEY: 'admin-key-for-the-tests-0123456789abcdef', RUNS, REPLAY_PLACE: 'url,containers', REPLAY_URL: 'https://box.test', REPLAYER: {} as DurableObjectNamespace });
    const box = { builds: ['dev'] as string[], up: true };
    const asked: string[] = [];
    s.network.push(async (url, init) => {
      if (!url.startsWith('https://box.test')) return null;
      asked.push(`${init.method ?? 'GET'} ${new URL(url).pathname}`);
      if (!box.up) throw new TypeError('connection refused');
      return Response.json({ packs: [], builds: box.builds });
    });
    const admin = { authorization: 'Bearer admin-key-for-the-tests-0123456789abcdef' };
    const look = async (build = 'dev') => (await (await s.call('GET', `/v1/admin/simulation?build=${build}`, { headers: admin })).json()) as SimulationNow;
    const etag = (await RUNS.head(buildKey('dev')))!.etag;
    const served = `dev.${etag.slice(0, 12)}`;
    // The box holds an older "dev" only: it's handed this one at its next job. Containers are never started to ask.
    expect(await look()).toEqual({ build: 'dev', etag, served, places: [{ place: 'url', answers: true, holds: false }, { place: 'containers', answers: null, holds: null }] });
    box.builds.push(served);
    expect((await look()).places[0]).toEqual({ place: 'url', answers: true, holds: true });
    box.up = false;
    expect((await look()).places[0]).toEqual({ place: 'url', answers: false, holds: null });
    // A release's id as it is; one R2 hasn't got, no etag. Nothing is ever put anywhere.
    expect(await look('20261107.2')).toMatchObject({ build: '20261107.2', etag: null, served: '20261107.2' });
    expect(asked.every((a) => a === 'GET /health')).toBe(true);
    expect((await s.call('GET', '/v1/admin/simulation?build=dev', {})).status).toBe(404);
    expect((await s.call('GET', '/v1/admin/simulation?build=..%2Fx', { headers: admin })).status).toBe(400);
  });

  it("says whether a page's game data could start a run, as runStart's check does (`?data=`, HOR-7863: the beta update's gates 1d and 6)", async () => {
    // 13 Nov: /next/ published without its own d2/ loaded live's, hash 23b7a11c6afbd9f8, whose sim pack R2 hadn't got:
    // every Terror start refused "a new build is out". The beta update now asks this of the page it publishes.
    const RUNS = fakeBucket({ [buildKey('dev')]: 'the simulation of d786aa809' });
    const TABLES = fakeBucket({ [packKey('7196fe865935ef00')]: 'the batch checkout\'s sim pack' });
    const s = testServer({ ADMIN_KEY: 'admin-key-for-the-tests-0123456789abcdef', RUNS, TABLES });
    const admin = { authorization: 'Bearer admin-key-for-the-tests-0123456789abcdef' };
    const look = async (data: string) => (await (await s.call('GET', `/v1/admin/simulation?build=dev&data=${data}`, { headers: admin })).json()) as SimulationNow;
    expect(await look('7196fe865935ef00')).toMatchObject({ build: 'dev', data: '7196fe865935ef00', pack: true, playable: true });
    expect(await look('23b7a11c6afbd9f8')).toMatchObject({ data: '23b7a11c6afbd9f8', pack: false, playable: false });
    // No simulation of the build: its pack alone doesn't make it playable.
    const none = (await (await s.call('GET', '/v1/admin/simulation?build=20261107.2&data=7196fe865935ef00', { headers: admin })).json()) as SimulationNow;
    expect(none).toMatchObject({ pack: true, playable: false });
    // Without `data`, the answer is as before; a malformed one is refused.
    expect(await (await s.call('GET', '/v1/admin/simulation?build=dev', { headers: admin })).json()).not.toHaveProperty('playable');
    expect((await s.call('GET', '/v1/admin/simulation?build=dev&data=not-hex', { headers: admin })).status).toBe(400);
  });

  it("hands a staging run its own commit's simulation where R2 keeps it, else the latest (HOR-7841)", async () => {
    const RUNS = fakeBucket({ [buildKey('dev')]: 'the simulation of B', [commitKey('2eba1a135')]: 'the simulation of B', [commitKey('646c4c326')]: 'the simulation of A' });
    const env = { RUNS } as unknown as Env;
    const name = async (key: string) => `dev.${(await RUNS.head(key))!.etag.slice(0, 12)}`;
    expect(await servedBuild(env, 'dev', '646c4c326')).toBe(await name(commitKey('646c4c326')));
    expect(await servedBuild(env, 'dev', '2eba1a135')).toBe(await name(buildKey('dev')));
    // One commit at another length (git's short hash grows with the repo): the same simulation, by its first 7 hex.
    expect(await servedBuild(env, 'dev', '646c4c3261')).toBe(await name(commitKey('646c4c326')));
    expect(await servedBuild(env, 'dev', '646c4c3')).toBe(await name(commitKey('646c4c326')));
    // A commit never put, none named, or no commit at all: the latest, as before (its replay then says it unplayable).
    expect(await servedBuild(env, 'dev', 'dfd0b9217')).toBe(await name(buildKey('dev')));
    expect(await servedBuild(env, 'dev', null)).toBe(await name(buildKey('dev')));
    expect(await servedBuild(env, 'dev', '../x')).toBe(await name(buildKey('dev')));
    // A release's own id whatever its header says.
    expect(await servedBuild(env, '20261120.1', '646c4c326')).toBe('20261120.1');
    // The admin call for a commit: that commit's own, or none where it isn't kept (never the latest in its stead).
    expect(await simulationNow(env, 'dev', '646c4c326')).toMatchObject({ build: 'dev', commit: '646c4c326', served: await name(commitKey('646c4c326')) });
    expect(await simulationNow(env, 'dev', 'dfd0b9217')).toMatchObject({ commit: 'dfd0b9217', etag: null, served: 'dev' });
  });

  it('plays nothing where replays are off', async () => {
    const s = setup('off', { health: 'ok', replay: 'ok' });
    expect(await play(s.env, job)).toBeNull();
    expect(s.calls).toEqual([]);
  });
});
