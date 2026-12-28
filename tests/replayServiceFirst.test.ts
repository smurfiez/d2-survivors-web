// A job that goes first on the replay service (HOR-8399, tools/replay/service.ts `x-d2s-first`): a locked Hardcore
// hero's tail waits ahead of every job but the first ones before it, and is never told `full`. On 21 Nov, launch day,
// 496 long campaign runs waited on the box first come first served, each 41 to 74 minutes, and the tails of locked
// heroes, who can't start a run or a camp action till theirs is played, never got in. Against the service itself, its
// key on, one slot and one place to wait, a stand-in build whose process plays a job in `upTo` × 150 ms and notes it.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const KEY = 'first-key-for-the-test';
const dir = mkdtempSync(join(tmpdir(), 'd2s-replay-first-'));
const log = join(dir, 'played.log');
const PACK = 'abc123';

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
writeFileSync(log, '');

let child: ChildProcess;
let base = '';
beforeAll(async () => {
  // One slot and one place to wait for a caller that may go elsewhere: the box's shape, small.
  child = spawn(process.execPath, ['tools/replay/service.ts', '--port', '0', '--data', join(dir, 'data'), '--workers', '1', '--queue', '1', '--build-root', `stub=${build}`], {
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
const job = (id: string, upTo: number) => ({ v: 1, id, account: 'a', mode: 'hardcore', run: id, cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, build: 'stub', data: PACK, seed: 1, started: 0, start: '{}', acts: [], batches: [], upTo, timeout: 60_000 });
const post = (body: unknown, headers: Record<string, string> = {}) => fetch(`${base}/replay`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const take = (body: unknown, headers: Record<string, string> = {}) => post(body, { 'x-d2s-async': '1', ...headers });
const order = () => readFileSync(log, 'utf8').split('\n').filter(Boolean);
async function played(id: string) {
  for (let i = 0; i < 300; i++) {
    const answer = await fetch(`${base}/replay/${encodeURIComponent(id)}`, { headers: auth });
    if (answer.status === 200) return (await answer.json()) as { id: string };
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(`${id} never played`);
}

describe('a job that goes first on the replay service (HOR-8399: a locked Hardcore tail)', () => {
  it('says so on /health', async () => {
    expect(await (await fetch(`${base}/health`)).json()).toMatchObject({ firstJobs: true });
  });

  it('a tail waits ahead of the long jobs taken before it, and two tails keep their own order', async () => {
    const long = ['a:hardcore:long1:8', 'a:hardcore:long2:2', 'a:hardcore:long3:2'];
    const tails = ['a:hardcore:t1:1:tail', 'a:hardcore:t2:1:tail'];
    // The slot plays the first long job; two more wait their turn, first come first served.
    for (const [i, id] of long.entries()) expect((await take(job(id, i ? 2 : 8))).status).toBe(202);
    // Two tails come after them, each said to wait.
    for (const id of tails) expect(await (await take(job(id, 1), { 'x-d2s-first': '1' })).json()).toMatchObject({ taken: id, state: 'waiting' });
    for (const id of [...long, ...tails]) await played(id);
    expect(order()).toEqual([long[0], ...tails, long[1], long[2]]);
  }, 30_000);

  it('is never told full where it may go elsewhere: taken, and played as the next slot frees', async () => {
    writeFileSync(log, '');
    const playing = 'a:hardcore:long4:8';
    const queued = 'a:hardcore:long5:1';
    expect((await take(job(playing, 8))).status).toBe(202);
    expect((await take(job(queued, 1), { 'x-d2s-overflow': '1' })).status).toBe(202);
    expect(await (await fetch(`${base}/health`)).json()).toMatchObject({ running: 1, waiting: 1, full: true });
    // An ordinary job that may go elsewhere is turned away at once, by collect or not.
    expect((await take(job('a:hardcore:other:1', 1), { 'x-d2s-overflow': '1' })).status).toBe(503);
    const turned = await post(job('a:hardcore:other2:1', 1), { 'x-d2s-overflow': '1' });
    expect(turned.status).toBe(503);
    expect(await turned.json()).toMatchObject({ error: 'full' });
    // A tail that may go elsewhere, waited on (its answer the verdict): taken all the same, and played ahead of the job queued.
    const tail = 'a:hardcore:t3:1:tail';
    const answer = await post(job(tail, 1), { 'x-d2s-overflow': '1', 'x-d2s-first': '1' });
    expect(answer.status).toBe(200);
    expect(JSON.parse(await answer.text())).toMatchObject({ id: tail, agreed: [1] });
    await played(queued);
    expect(order()).toEqual([playing, tail, queued]);
  }, 30_000);

  it('a background job stays the background\'s: first or not, spare room alone', async () => {
    const playing = 'a:hardcore:long6:4';
    expect((await take(job(playing, 4))).status).toBe(202);
    expect((await take(job('a:hardcore:bg:1', 1), { 'x-d2s-spare': '1', 'x-d2s-first': '1' })).status).toBe(503);
    await played(playing);
  }, 30_000);
});
