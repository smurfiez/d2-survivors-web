// A long run by collect (HOR-8168) is played once and judged once, however many jobs wait on the box (HOR-8442). On
// 21-22 Nov the box held over 450 long jobs waiting, and its cap on what it holds counted them, so each verdict went as
// it was played: every collect a minute on was told 404 ("no longer holds the job"), an outage's error, and the job was
// played again 5 minutes later, every long job from 21 Nov 14:00 UTC. A locked Hardcore hero's tail agreed 16 times in 4
// hours and she stayed locked. Here the Worker's consumer and the account object play against the replay service itself
// (tools/replay/service.ts, its build a stand-in that answers at once), its one slot held and 200 long jobs waiting
// behind it as the tail's verdict waits to be collected. The service's own side: tests/replayServiceHeld.test.ts.
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { itemHash } from '../src/replayJob.ts';
import { consume } from '../src/replayer.ts';
import { fakeBucket, fakeQueue, fakeTables, signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Run {
  ticket: Record<string, any>;
  sum: () => number;
  turn(intent: unknown, commands?: unknown[]): void;
  actHeader(header: unknown): void;
  stop(kind: 'pause' | 'load' | null): void;
  send(extra?: Record<string, unknown>): Promise<void>;
}
interface Sync {
  version: number;
  save: Save;
}
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<{ body: Record<string, any> }> } };
const { OnlineRun, recoverRuns } = (await import(paths.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>> };
  recoverRuns(client: unknown, mode: string): Promise<unknown>;
};

const CLS = 'sorceress';
const PACK = 'abc123';
const KEY = 'collect-held-key-for-the-test';
/** The name the Worker hands staging's "dev" simulation over under (replayer.ts servedBuild): its R2 etag's 12 hex. */
const SERVED = `dev.${createHash('md5').update('sim').digest('hex').slice(0, 12)}`;
const item = (id: string) => ({ id, base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 3, mods: [] });

// The service, its one slot, and a stand-in build: a process as worker.ts's that notes each job it plays and agrees
// every act, the items it's told made as claimed (STUB_ITEMS). A filler job (`:hold` in its id) plays till the test
// lets it go, so the jobs behind it wait.
const dir = mkdtempSync(join(tmpdir(), 'd2s-replay-held-'));
const log = join(dir, 'played.log');
const release = join(dir, 'release');
const build = join(dir, 'stub');
mkdirSync(join(build, 'tools/replay'), { recursive: true });
writeFileSync(
  join(build, 'tools/replay/worker.ts'),
  `import { appendFileSync, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
process.stdout.write(JSON.stringify({ ready: true, build: 'stub' }) + '\\n');
const input = createInterface({ input: process.stdin });
input.on('close', () => process.exit(0));
for await (const line of input) {
  if (!line.trim()) continue;
  const { job } = JSON.parse(line);
  appendFileSync(process.env.STUB_LOG, job.id + '\\n');
  while (job.id.includes(':hold') && !existsSync(process.env.STUB_RELEASE)) await new Promise((done) => setTimeout(done, 50));
  const ticks = (job.batches ?? []).reduce((n, b) => n + b.count, 0);
  process.stdout.write(JSON.stringify({ verdict: { v: 1, id: job.id, parted: null, agreed: (job.acts ?? []).map((a) => a.n), died: null, items: JSON.parse(process.env.STUB_ITEMS || '{}'), gold: 1e9, xp: 1e9, ticks, seconds: 1, bootSeconds: 0, maxRssMB: 1 } }) + '\\n');
}
`,
);
mkdirSync(join(dir, 'data/packs', PACK, 'd2'), { recursive: true });

let box: ChildProcess;
let base = '';
const realFetch = globalThis.fetch;
beforeAll(async () => {
  const items = { hc1aaaaaaaaaaaa: [await itemHash(item('hc1aaaaaaaaaaaa'))] };
  box = spawn(process.execPath, ['tools/replay/service.ts', '--port', '0', '--data', join(dir, 'data'), '--workers', '1', '--build-root', `${SERVED}=${build}`], {
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, REPLAY_KEY: KEY, STUB_LOG: log, STUB_RELEASE: release, STUB_ITEMS: JSON.stringify(items) },
  });
  base = await new Promise<string>((done) => {
    box.stdout!.on('data', (text: Buffer) => {
      const port = /"listening":(\d+)/.exec(text.toString())?.[1];
      if (port) done(`http://127.0.0.1:${port}`);
    });
  });
}, 30_000);
afterAll(() => {
  writeFileSync(release, '');
  box?.kill();
  rmSync(dir, { recursive: true, force: true });
});
afterEach(() => vi.unstubAllGlobals());

const auth = { authorization: `Bearer ${KEY}` };
const plays = (id: string) => (existsSync(log) ? readFileSync(log, 'utf8') : '').split('\n').filter((l) => l === id).length;
const health = async () => (await (await realFetch(`${base}/health`)).json()) as { running: number; waiting: number };
async function until(done: () => Promise<boolean>) {
  for (let i = 0; i < 200; i++) {
    if (await done()) return;
    await new Promise((wait) => setTimeout(wait, 50));
  }
  throw new Error('never came');
}

/** A Hardcore player on a server whose replays go to the service by collect, each job it's handed noted. */
async function player() {
  const queue = fakeQueue();
  const s = testServer({ RUNS: fakeBucket({ 'builds/dev.sim.gz': 'sim' }), TABLES: fakeTables([PACK]), REPLAYS: queue as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_KEY: KEY });
  const handed: string[] = [];
  s.network.push(async (url, init) => {
    if (!url.startsWith('https://replay.test/')) return null;
    const path = url.slice('https://replay.test'.length);
    if (path === '/replay' && init.method === 'POST') handed.push((JSON.parse(String(init.body)) as { id: string }).id);
    return realFetch(`${base}${path}`, init);
  });
  const { body } = await signIn(s, 'hardcore@example.com', { session: 'bearer' });
  const token = body.session.token!;
  const line = { up: true };
  const client = new OnlineClient({
    async call(method: string, path: string, b?: unknown) {
      if (!line.up) return { status: null, body: {} };
      const answer = await s.call(method, path, { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' }, ...(b !== undefined && { body: b }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const loaded = await client.load('hardcore');
  const sync = new OnlineSync(client, 'hardcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const authed = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
  const proof = async (run: string) => (await (await s.call('GET', `/v1/run/hardcore/${run}`, { headers: { ...authed, 'x-d2s-smoke': 'test-smoke-key' } })).json()) as Record<string, any>;
  const locked = async () => ((await (await s.call('GET', '/v1/run/hardcore', { headers: authed })).json()) as Save).locked;
  /** The queue's next messages delivered, as Cloudflare does: `rounds` batches at most, each a minute on. */
  const deliver = async (rounds: number) => {
    for (let i = 0; i < rounds && queue.sent.length; i++) {
      const { batch } = queue.take();
      await consume(batch as unknown as MessageBatch<never>, s.env, () => s.now);
      s.advance(60_000);
    }
  };
  return { server: s, queue, client, sync, line, proof, locked, deliver, handed };
}
type Player = Awaited<ReturnType<typeof player>>;

function play(p: Player, run: Run, seconds: number) {
  for (let i = 0; i < seconds * 30; i++) run.turn({ move: { x: 0, y: 0 } });
  p.server.advance(seconds * 1000);
}

/**
 * A Hardcore hero locked by the tail rule after 28 minutes of Act I (her line lost, the server's silence ends the run):
 * a run past the 780 s the Worker can wait on (replayRules.ts longJob), so her tail's job goes to the box by collect.
 */
async function lockedLongHero(p: Player) {
  const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: PACK });
  const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
  for (let i = 0; i < 12; i++) {
    play(p, run, 140);
    if (i === 11) {
      const save = p.sync.save;
      save.heroes ??= {};
      save.heroes[CLS] ??= {};
      save.heroes[CLS].run ??= { version: 1, cls: CLS, difficulty: 'normal', act: 1, time: 0, run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, hero: { revives: 0 }, world: { kills: 0, belt: null } };
      save.heroes[CLS].run.run.xp += 100;
      save.inventoryByClass[CLS] = [...(save.inventoryByClass[CLS] ?? []), item('hc1aaaaaaaaaaaa')];
    }
    await run.send();
  }
  p.line.up = false;
  play(p, run, 8);
  await run.send();
  play(p, run, 70);
  await p.server.fireAlarms();
  p.line.up = true;
  await recoverRuns(p.client, 'hardcore');
  return run.ticket.run as string;
}

describe('a long job by collect is played once and judged once, however many jobs wait on the box (HOR-8442)', () => {
  it("a locked Hardcore hero's tail: taken, played, collected with 200 long jobs waiting behind it, judged; she's unlocked and it's never sent again", async () => {
    const p = await player();
    const run = await lockedLongHero(p);
    expect(await p.locked()).toEqual([expect.objectContaining({ cls: CLS })]);
    const tail = (p.queue.sent[0].body as { job: string }).job;
    expect(tail).toMatch(/:tail$/);
    // Her tail's message: the box takes it by collect (its time past what the Worker waits on), and it plays.
    await p.deliver(1);
    expect(p.handed).toEqual([tail]);
    expect(p.queue.sent.map((m) => m.body)).toEqual([expect.objectContaining({ job: tail, collect: expect.objectContaining({ served: SERVED }) })]);
    await until(async () => plays(tail) === 1 && (await health()).running === 0);
    // Meanwhile the box fills, as on 22 Nov: one long job playing in its slot, 199 waiting behind it.
    for (let i = 0; i < 200; i++) {
      const filler = { v: 1, id: `f:softcore:hold${i}:9`, run: `hold${i}`, build: SERVED, data: PACK, acts: [], batches: [], upTo: 9, timeout: 900_000 };
      const taken = await realFetch(`${base}/replay`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json', 'x-d2s-async': '1' }, body: JSON.stringify(filler) });
      expect(taken.status).toBe(202);
    }
    expect(await health()).toMatchObject({ running: 1, waiting: 199 });
    // The collect a minute on: her tail's verdict, judged. She lived through it, so she's unlocked as she was.
    await p.deliver(5);
    expect(await p.proof(run)).toMatchObject({ replay: 'alive' });
    expect(await p.locked()).toEqual([]);
    // Played once, handed over once, and nothing left to send: no message, no job waiting in D1.
    expect(plays(tail)).toBe(1);
    expect(p.handed).toEqual([tail]);
    expect(p.queue.sent).toEqual([]);
    expect(p.server.db.prepare('SELECT job FROM replay_waiting').all()).toEqual([]);
  }, 60_000);
});
