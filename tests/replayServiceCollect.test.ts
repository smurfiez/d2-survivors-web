// A long run by collect on the replay service (HOR-8168, tools/replay/service.ts): a job with `x-d2s-async` is taken and
// answered at once, played in its turn, and its verdict asked for at GET /replay/<id>, so no caller waits on a replay
// past the queue consumer's 15 minutes. A player's 17-act run of 172,563 ticks erred 5 times "the replay took too long"
// before it. Against the service itself, its key on, a stand-in build whose process plays a job in `upTo` × 150 ms.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const KEY = 'collect-key-for-the-test';
const dir = mkdtempSync(join(tmpdir(), 'd2s-replay-collect-'));
const log = join(dir, 'played.log');
const PACK = 'abc123';

// The stand-in build: a process as worker.ts's (its ready line, then a job a line in, its verdict a line out), noting
// each job it plays.
const build = join(dir, 'stub');
mkdirSync(join(build, 'tools/replay'), { recursive: true });
writeFileSync(
  join(build, 'tools/replay/worker.ts'),
  `import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
process.stdout.write(JSON.stringify({ ready: true, build: 'stub' }) + '\\n');
for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  const { job } = JSON.parse(line);
  appendFileSync(process.env.STUB_LOG, job.id + '\\n');
  await new Promise((done) => setTimeout(done, job.upTo * 150));
  const agreed = Array.from({ length: job.upTo }, (_, i) => i + 1);
  process.stdout.write(JSON.stringify({ verdict: { v: 1, id: job.id, parted: null, agreed, died: null, items: {}, gold: 0, xp: 0, ticks: job.upTo * 1000, seconds: 1, bootSeconds: 0, maxRssMB: 1 } }) + '\\n');
}
`,
);
mkdirSync(join(dir, 'data/packs', PACK, 'd2'), { recursive: true });

let child: ChildProcess;
let base = '';
beforeAll(async () => {
  child = spawn(process.execPath, ['tools/replay/service.ts', '--port', '0', '--data', join(dir, 'data'), '--workers', '1', '--build-root', `stub=${build}`], {
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, REPLAY_KEY: KEY, STUB_LOG: log },
  });
  base = await new Promise<string>((done) => {
    child.stdout!.on('data', (text: Buffer) => {
      const port = /"listening":(\d+)/.exec(text.toString())?.[1];
      if (port) done(`http://127.0.0.1:${port}`);
    });
  });
}, 30_000);
afterAll(() => {
  child?.kill();
  rmSync(dir, { recursive: true, force: true });
});

const auth = { authorization: `Bearer ${KEY}` };
const job = (id: string, upTo: number) => ({ v: 1, id, account: 'a', mode: 'softcore', run: id, cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, build: 'stub', data: PACK, seed: 1, started: 0, start: '{}', acts: [], batches: [], upTo, timeout: 60_000 });
const take = (body: unknown, headers: Record<string, string> = {}) => fetch(`${base}/replay`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json', 'x-d2s-async': '1', ...headers }, body: JSON.stringify(body) });
const ask = (id: string, headers: Record<string, string> = auth) => fetch(`${base}/replay/${encodeURIComponent(id)}`, { headers });
const plays = (id: string) => readFileSync(log, 'utf8').split('\n').filter((l) => l === id).length;
/** Its verdict, asked for every 100 ms as the Worker asks every minute; the states seen on the way. */
async function collected(id: string) {
  const seen: string[] = [];
  for (let i = 0; i < 300; i++) {
    const answer = await ask(id);
    if (answer.status === 200) return { verdict: (await answer.json()) as { id: string; agreed: number[] }, seen };
    expect(answer.status).toBe(202);
    const { state } = (await answer.json()) as { state: string };
    if (seen.at(-1) !== state) seen.push(state);
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(`${id} never played`);
}

describe('the replay service takes a long run by collect (HOR-8168)', () => {
  it('says so on /health', async () => {
    expect(await (await fetch(`${base}/health`)).json()).toMatchObject({ asyncJobs: true, spareJobs: true });
  });

  it('answers at once (202), plays it in its turn, and answers its verdict at GET /replay/<id>; the key guards both', async () => {
    const id = 'acc:softcore:long1:17';
    expect((await take(job(id, 17), { authorization: 'Bearer wrong' })).status).toBe(401);
    const began = Date.now();
    const answer = await take(job(id, 17));
    expect(answer.status).toBe(202);
    expect(await answer.json()).toMatchObject({ taken: id });
    // Answered long before the play's 2.5 s.
    expect(Date.now() - began).toBeLessThan(1500);
    expect((await ask(id, {})).status).toBe(401);
    const { verdict, seen } = await collected(id);
    expect(seen).toContain('playing');
    expect(verdict).toMatchObject({ id, agreed: Array.from({ length: 17 }, (_, i) => i + 1) });
    // Kept: asked again (a verdict the Worker couldn't hand on), the same.
    expect(await (await ask(id)).json()).toMatchObject({ id });
    expect(plays(id)).toBe(1);
  }, 30_000);

  it('never plays a job twice while it waits or plays; one played is played anew when it is handed over again', async () => {
    const id = 'acc:softcore:long2:5';
    expect((await take(job(id, 5))).status).toBe(202);
    expect(await (await take(job(id, 5))).json()).toMatchObject({ taken: id });
    await collected(id);
    expect(plays(id)).toBe(1);
    expect((await take(job(id, 5))).status).toBe(202);
    await collected(id);
    expect(plays(id)).toBe(2);
  }, 30_000);

  it('a job behind another waits its turn (one slot), said as waiting', async () => {
    const first = 'acc:softcore:long3:10';
    const second = 'acc:softcore:long4:2';
    await take(job(first, 10));
    expect(await (await take(job(second, 2))).json()).toMatchObject({ state: 'waiting' });
    expect(await (await ask(second)).json()).toEqual({ state: 'waiting' });
    // A background job (spare room alone) is turned away while the slot plays.
    expect((await take(job('acc:softcore:long5:1', 1), { 'x-d2s-spare': '1' })).status).toBe(503);
    expect((await collected(second)).seen).toEqual(['waiting', 'playing']);
    expect((await collected(first)).verdict.agreed).toHaveLength(10);
  }, 30_000);

  it("one it doesn't hold is 404: never taken, or taken before its service restarted", async () => {
    expect((await ask('acc:softcore:never:3')).status).toBe(404);
  });
});

// The owner's PC (HOR-8299): every job by collect, asked with `x-d2s-overflow`, so a PC with every slot and place to
// wait taken says `full` at once (503) and the Worker hands the job on, never queued past REPLAY_QUEUE.
describe("a job by collect that may go elsewhere (the owner's PC, HOR-8299)", () => {
  let pc: ChildProcess;
  let pcBase = '';
  beforeAll(async () => {
    pc = spawn(process.execPath, ['tools/replay/service.ts', '--port', '0', '--data', join(dir, 'data'), '--workers', '1', '--queue', '0', '--build-root', `stub=${build}`], {
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, REPLAY_KEY: KEY, STUB_LOG: log },
    });
    pcBase = await new Promise<string>((done) => {
      pc.stdout!.on('data', (text: Buffer) => {
        const port = /"listening":(\d+)/.exec(text.toString())?.[1];
        if (port) done(`http://127.0.0.1:${port}`);
      });
    });
  }, 30_000);
  afterAll(() => pc?.kill());
  const takeAt = (body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${pcBase}/replay`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json', 'x-d2s-async': '1', ...headers }, body: JSON.stringify(body) });

  it('says so on /health, and is full at once past its slots and queue, though a long job alone waits its turn', async () => {
    expect(await (await fetch(`${pcBase}/health`)).json()).toMatchObject({ asyncJobs: true, asyncOverflow: true, queue: 0 });
    const first = 'acc:softcore:pc1:8';
    expect((await takeAt(job(first, 8), { 'x-d2s-overflow': '1' })).status).toBe(202);
    // Its one slot plays: one more that may go elsewhere is turned away, unheld.
    const turned = await takeAt(job('acc:softcore:pc2:1', 1), { 'x-d2s-overflow': '1' });
    expect(turned.status).toBe(503);
    expect(await turned.json()).toMatchObject({ error: 'full' });
    expect((await fetch(`${pcBase}/replay/${encodeURIComponent('acc:softcore:pc2:1')}`, { headers: auth })).status).toBe(404);
    // The same one handed again while it plays is the same 202, never full and never played twice.
    expect((await takeAt(job(first, 8), { 'x-d2s-overflow': '1' })).status).toBe(202);
    // Without the header (the box's long job), it waits its turn as before.
    expect((await takeAt(job('acc:softcore:pc3:1', 1))).status).toBe(202);
  }, 30_000);
});
