// HOR-8873: the replay service's own process (tools/replay/service.ts) held every job waiting for a slot whole in its
// heap. On live's box the Worker hands it every job by collect and the box is the last place, so the queue has no end:
// 2,008 jobs waiting 78 minutes after a restart on 1 Dec, about 1 MB each, and every 3 hours or so the process hit its
// 4 GB heap and died ("JavaScript heap out of memory"), the 8 replays playing with it and every job waiting, all asked
// again. A job waiting now waits on the service's disk (its `waiting` folder) and is read back as its slot frees.
// Against the service itself, its heap cut to 64 MB, one slot held by a job that plays till the test says, and 160 jobs
// of 1 MB each behind it: before, the service died about the 50th; now it holds them in a few MB and plays each whole.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const KEY = 'waiting-key-for-the-test';
const dir = mkdtempSync(join(tmpdir(), 'd2s-replay-waiting-'));
const PACK = 'abc123';
const release = join(dir, 'release');
const data = join(dir, 'data');

// The stand-in build: worker.ts's lines; a job whose run is 'hold' plays till the release file is there, any other at
// once, its verdict saying how much of the job's log it was handed (that it came back whole from the disk).
const build = join(dir, 'stub');
mkdirSync(join(build, 'tools/replay'), { recursive: true });
writeFileSync(
  join(build, 'tools/replay/worker.ts'),
  `import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
process.stdout.write(JSON.stringify({ ready: true, build: 'stub' }) + '\\n');
for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  const { job } = JSON.parse(line);
  while (job.run === 'hold' && !existsSync(process.env.STUB_RELEASE)) await new Promise((done) => setTimeout(done, 50));
  const handed = job.batches.map((b) => b.length).reduce((a, b) => a + b, 0);
  process.stdout.write(JSON.stringify({ verdict: { v: 1, id: job.id, parted: null, agreed: [1], died: null, items: {}, gold: 0, xp: 0, ticks: 0, seconds: 0, bootSeconds: 0, maxRssMB: 1, handed } }) + '\\n');
}
`,
);
mkdirSync(join(data, 'packs', PACK, 'd2'), { recursive: true });
// A job left on the disk by a service before (a crash): the next one starts with none.
mkdirSync(join(data, 'waiting'), { recursive: true });
writeFileSync(join(data, 'waiting', 'left-1.json'), '{}');

let child: ChildProcess;
let base = '';
let died: string | null = null;
beforeAll(async () => {
  child = spawn(process.execPath, ['--max-old-space-size=64', 'tools/replay/service.ts', '--port', '0', '--data', data, '--workers', '1', '--build-root', `stub=${build}`], {
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, REPLAY_KEY: KEY, STUB_RELEASE: release },
  });
  child.on('exit', (code, signal) => (died = signal ?? `exit code ${code}`));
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
const MB = 1024 * 1024;
const job = (id: string, run: string, bytes: number) => ({ v: 1, id, account: 'a', mode: 'softcore', run, cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, build: 'stub', data: PACK, seed: 1, started: 0, start: '{}', acts: [], batches: bytes ? ['x'.repeat(bytes)] : [], upTo: 1, timeout: 120_000 });
const take = (body: unknown) => fetch(`${base}/replay`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json', 'x-d2s-async': '1' }, body: JSON.stringify(body) });
const health = async () => (await (await fetch(`${base}/health`)).json()) as { waiting: number; serviceHeapMB: number };

describe('the replay service keeps the jobs waiting on its disk, not in its heap (HOR-8873)', () => {
  it('starts with no job left waiting from a service before', () => {
    expect(existsSync(join(data, 'waiting', 'left-1.json'))).toBe(false);
  });

  it('holds 160 jobs of 1 MB waiting in a 64 MB heap, its own heap flat, and plays each whole', async () => {
    expect((await take(job('hold', 'hold', 0))).status).toBe(202);
    const before = (await health()).serviceHeapMB;
    const N = 160;
    for (let i = 0; i < N; i++) {
      const answer = await take(job(`w${i}`, `r${i}`, MB)).catch(() => null);
      expect(answer?.status, `job ${i}: the service died (${died})`).toBe(202);
    }
    const now = await health();
    expect(died).toBeNull();
    expect(now.waiting).toBe(N);
    // 160 MB of jobs waiting; the heap a few MB more than with none (its garbage collected at its own pace).
    expect(now.serviceHeapMB - before).toBeLessThan(24);
    console.log(`HOR-8873: ${N} jobs of 1 MB waiting, the service's heap ${before} MB -> ${now.serviceHeapMB} MB`);
    expect(readdirSync(join(data, 'waiting'))).toHaveLength(N);

    writeFileSync(release, '');
    for (const id of ['w0', `w${N / 2}`, `w${N - 1}`]) {
      let verdict: { handed?: number } | null = null;
      for (let i = 0; i < 600 && !verdict; i++) {
        const answer = await fetch(`${base}/replay/${id}`, { headers: auth });
        if (answer.status === 200) verdict = (await answer.json()) as { handed: number };
        else await new Promise((done) => setTimeout(done, 50));
      }
      expect(verdict?.handed, id).toBe(MB);
    }
    // Each read back and gone from the disk as it played.
    expect(readdirSync(join(data, 'waiting'))).toHaveLength(0);
    expect(died).toBeNull();
  }, 120_000);
});

// HOR-8946: since the fix above, live's box took every job it was handed onto its disk with no limit (8,812 waiting on
// 1 Dec at 14:46 CET, 7.5 GB, about 1 GB more an hour), where the crash every 3 hours had dropped them before. Past
// REPLAY_WAITING_MOST waiting, every job but a first one (a locked Hardcore hero's tail) is told `full` (503) at once
// and not taken, as the last place or not: it stays in the server's queue. And a job by collect no one has asked for
// in REPLAY_UNASKED_MS is dropped before it plays: the Worker no longer wants its verdict.
describe('the replay service caps the jobs waiting (HOR-8946)', () => {
  const capDir = mkdtempSync(join(tmpdir(), 'd2s-replay-cap-'));
  const capData = join(capDir, 'data');
  const capRelease = join(capDir, 'release');
  const CAP = 4;
  let capChild: ChildProcess;
  let capBase = '';
  beforeAll(async () => {
    mkdirSync(join(capData, 'packs', PACK, 'd2'), { recursive: true });
    capChild = spawn(process.execPath, ['tools/replay/service.ts', '--port', '0', '--data', capData, '--workers', '1', '--queue', '1', '--build-root', `stub=${build}`], {
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, REPLAY_KEY: KEY, STUB_RELEASE: capRelease, REPLAY_WAITING_MOST: String(CAP), REPLAY_UNASKED_MS: '1500' },
    });
    capBase = await new Promise<string>((done) => {
      capChild.stdout!.on('data', (text: Buffer) => {
        const port = /"listening":(\d+)/.exec(text.toString())?.[1];
        if (port) done(`http://127.0.0.1:${port}`);
      });
    });
  }, 30_000);
  afterAll(() => {
    capChild?.kill();
    rmSync(capDir, { recursive: true, force: true });
  });

  const post = (body: unknown, headers: Record<string, string> = {}) => fetch(`${capBase}/replay`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json', 'x-d2s-async': '1', ...headers }, body: JSON.stringify(body) });
  const capHealth = async () => (await (await fetch(`${capBase}/health`)).json()) as { waiting: number; waitingMost: number; full: boolean };
  const files = () => readdirSync(join(capData, 'waiting'));
  const ask = (id: string) => fetch(`${capBase}/replay/${id}`, { headers: auth });

  it('takes jobs up to the cap, then answers 503 full and parks nothing more, the last place or not', async () => {
    expect((await post(job('hold', 'hold', 0))).status).toBe(202);
    for (let i = 0; i < CAP; i++) expect((await post(job(`c${i}`, `r${i}`, 1024))).status, `job ${i}`).toBe(202);
    expect(await capHealth()).toMatchObject({ waiting: CAP, waitingMost: CAP, full: true });
    // The box as the Worker's last place (no x-d2s-overflow): before, taken and parked; now refused.
    const refused = await post(job('past', 'past', 1024));
    expect(refused.status).toBe(503);
    expect(await refused.json()).toMatchObject({ error: 'full', waitingMost: CAP });
    // As a caller with somewhere else to go too, and a job waited on (not by collect).
    expect((await post(job('past2', 'past2', 1024), { 'x-d2s-overflow': '1' })).status).toBe(503);
    const sync = await fetch(`${capBase}/replay`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify(job('past3', 'past3', 1024)) });
    expect(sync.status).toBe(503);
    // Never held: the Worker's collect would be told it doesn't hold it, so nothing plays it twice.
    expect((await ask('past')).status).toBe(404);
    expect(files()).toHaveLength(CAP);
    // One already waiting, handed over again, is the same job: 202, not refused, not parked twice.
    expect((await post(job('c0', 'r0', 1024))).status).toBe(202);
    expect(files()).toHaveLength(CAP);
    // Gzipped on the disk.
    expect(files().every((f) => f.endsWith('.json.gz'))).toBe(true);
  });

  it('still takes a first job past the cap, ahead of the rest', async () => {
    expect((await post(job('tail', 'tail', 1024), { 'x-d2s-first': '1' })).status).toBe(202);
    expect((await capHealth()).waiting).toBe(CAP + 1);
    expect(files()).toHaveLength(CAP + 1);
    // A job not first is still refused.
    expect((await post(job('past4', 'past4', 1024))).status).toBe(503);
  });

  it('drops a job no one asks for as it waits, and plays the ones asked for', async () => {
    // c0 and the tail asked for every 300 ms, as the Worker's collect does; c1 to c3 never.
    const asked = ['c0', 'tail'];
    const t0 = Date.now();
    while (Date.now() - t0 < 3_500) {
      for (const id of asked) expect((await ask(id)).status).toBe(202);
      await new Promise((done) => setTimeout(done, 300));
    }
    expect((await capHealth()).waiting).toBe(2);
    expect(files()).toHaveLength(2);
    for (const id of ['c1', 'c2', 'c3']) expect((await ask(id)).status, id).toBe(404);
    // Room again under the cap.
    expect((await capHealth()).waiting).toBeLessThan(CAP);
    writeFileSync(capRelease, '');
    for (const id of asked) {
      let status = 0;
      for (let i = 0; i < 200 && status !== 200; i++) {
        status = (await ask(id)).status;
        if (status !== 200) await new Promise((done) => setTimeout(done, 50));
      }
      expect(status, id).toBe(200);
    }
    expect(files()).toHaveLength(0);
  }, 30_000);
});
