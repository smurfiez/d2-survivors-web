// The replay service's limit (HOR-7092, tools/replay/service.ts): a caller with somewhere else to go
// (`x-d2s-overflow`) is told 503 `full` at once past its slots and the jobs it lets wait, and one without it waits its
// turn, as the last place a job can go must. A job taken is answered at once and kept open with newlines till its
// verdict, and a build's process idle a while ends, its memory given back. The service runs as it does on the VPS, its build's process stood in for by a worker that answers each job
// after a set time, so this needs neither the game nor Docker; the real thing is tools/replay/overflow.ts.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const KEY = 'test-replay-key';
const PLAY_MS = 600;
let dir = '';
let service: ChildProcess;
let base = '';

/** A build's process as the service drives it: ready, then a job a line in and its verdict a line out, PLAY_MS each. */
const STUB = `import { createInterface } from 'node:readline';
const say = (line) => process.stdout.write(JSON.stringify(line) + '\\n');
say({ ready: true });
for await (const line of createInterface({ input: process.stdin })) {
  const { job } = JSON.parse(line);
  await new Promise((done) => setTimeout(done, ${PLAY_MS}));
  say({ verdict: { v: 1, id: job.id, parted: null, agreed: [1], died: null, items: {}, gold: 0, xp: 0, ticks: 1, seconds: ${PLAY_MS / 1000}, bootSeconds: 0, maxRssMB: 1 } });
}
`;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'd2s-replay-limit-'));
  mkdirSync(join(dir, 'build/tools/replay'), { recursive: true });
  writeFileSync(join(dir, 'build/tools/replay/worker.ts'), STUB);
  mkdirSync(join(dir, 'data/packs/abc123/d2'), { recursive: true });
  // One slot and one job waiting, as the VPS's two and two, smaller.
  service = spawn(process.execPath, ['tools/replay/service.ts', '--port', '0', '--data', join(dir, 'data'), '--workers', '1', '--queue', '1', '--build-root', `dev=${join(dir, 'build')}`], {
    env: { ...process.env, REPLAY_KEY: KEY, REPLAY_BEAT_MS: '100', REPLAY_IDLE_MS: '1500' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const port = await new Promise<number>((done) => createInterface({ input: service.stdout! }).on('line', (line) => done(JSON.parse(line).listening)));
  base = `http://127.0.0.1:${port}`;
});
afterAll(() => {
  service?.kill('SIGKILL');
  rmSync(dir, { recursive: true, force: true });
});

const job = (n: number) => ({ v: 1, id: `a:softcore:r${n}:1`, build: 'dev', data: 'abc123' });
const auth = { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' };
async function replay(n: number, overflow: boolean, spare = false) {
  const since = Date.now();
  const answer = await fetch(`${base}/replay`, { method: 'POST', headers: { ...auth, ...(overflow && { 'x-d2s-overflow': '1' }), ...(spare && { 'x-d2s-spare': '1' }) }, body: JSON.stringify(job(n)) });
  const text = await answer.text();
  return { status: answer.status, text, body: JSON.parse(text), ms: Date.now() - since };
}
const health = async () => (await (await fetch(`${base}/health`)).json()) as Record<string, unknown>;

describe('the replay service full', () => {
  it('asks the key of everything but its health', async () => {
    expect((await fetch(`${base}/replay`, { method: 'POST', body: JSON.stringify(job(0)) })).status).toBe(401);
    expect((await fetch(`${base}/replay`, { method: 'POST', headers: { authorization: 'Bearer nope-nope-nope-nope' }, body: '{}' })).status).toBe(401);
    expect(await health()).toMatchObject({ ok: true, workers: 1, queue: 1, running: 0, waiting: 0, full: false });
  });

  it('takes a slot and a place to wait, tells the next caller with somewhere else to go it is full at once, and makes one without it wait', async () => {
    const first = replay(1, true);
    const second = replay(2, true);
    // Both taken before the third is asked.
    for (let i = 0; i < 50 && !(await health()).full; i++) await new Promise((done) => setTimeout(done, 20));
    expect(await health()).toMatchObject({ running: 1, waiting: 1, full: true });
    const third = await replay(3, true);
    expect(third.status).toBe(503);
    expect(third.body).toMatchObject({ error: 'full', running: 1, waiting: 1 });
    expect(third.ms).toBeLessThan(PLAY_MS / 2);
    // The last place a job can go: it waits its turn behind the two.
    const fourth = replay(4, false);
    const [a, b, d] = await Promise.all([first, second, fourth]);
    for (const [n, r] of [[1, a], [2, b], [4, d]] as const) {
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ id: `a:softcore:r${n}:1`, agreed: [1] });
    }
    // Each in its turn: one slot.
    expect(b.ms).toBeGreaterThanOrEqual(2 * PLAY_MS - 50);
    expect(d.ms).toBeGreaterThanOrEqual(3 * PLAY_MS - 150);
    // A replay taken is answered with newlines while it waits and plays, then its verdict.
    expect(d.text).toMatch(/^\n+\{/);
    expect(await health()).toMatchObject({ running: 0, waiting: 0, full: false, processes: 1 });
  }, 20_000);

  it("takes a background job only into spare room, and stops it for any job that would wait (HOR-7772's red team, round 3)", async () => {
    // It says it takes them: a Worker sends none to a box that doesn't.
    expect(await health()).toMatchObject({ spareJobs: true, running: 0, waiting: 0 });
    const spare = replay(10, true, true);
    for (let i = 0; i < 50 && (await health()).running !== 1; i++) await new Promise((done) => setTimeout(done, 20));
    // Its slot taken, another background job is turned away at once: it never waits in the box.
    const turned = await replay(11, true, true);
    expect(turned.status).toBe(503);
    expect(turned.body).toMatchObject({ error: 'busy' });
    expect(turned.ms).toBeLessThan(PLAY_MS / 2);
    // Two jobs with somewhere else to go: neither is told `full` for the background's slot. The first stops it and
    // takes its slot; the second waits in its place.
    const [a, b] = await Promise.all([replay(12, true), replay(13, true)]);
    const stopped = await spare;
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.body).toMatchObject({ id: 'a:softcore:r12:1', agreed: [1] });
    expect(b.body).toMatchObject({ id: 'a:softcore:r13:1', agreed: [1] });
    // The background's own answer: stopped, an outage's (no try spent), never a verdict on the run.
    expect(stopped.status).toBe(200);
    expect(stopped.body).toMatchObject({ id: 'a:softcore:r10:1', infra: true, preempted: true });
    expect(stopped.body.error).toBeTruthy();
    expect(await health()).toMatchObject({ running: 0, waiting: 0, full: false });
    // A job waiting turns the background away too, though a slot frees as it's asked.
    const busy = replay(14, true);
    const behind = replay(15, true);
    for (let i = 0; i < 50 && (await health()).waiting !== 1; i++) await new Promise((done) => setTimeout(done, 20));
    expect((await replay(16, true, true)).status).toBe(503);
    await Promise.all([busy, behind]);
  }, 20_000);

  it("ends a build's process once it's sat idle", async () => {
    for (let i = 0; i < 40 && (await health()).processes; i++) await new Promise((done) => setTimeout(done, 100));
    expect(await health()).toMatchObject({ processes: 0 });
    // The next job starts another.
    expect((await replay(5, true)).body).toMatchObject({ id: 'a:softcore:r5:1', agreed: [1] });
  }, 20_000);
});
