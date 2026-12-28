// A played long job's verdict is kept for the Worker's ask however many jobs wait (HOR-8442, tools/replay/service.ts
// sweepHeld): only played verdicts count toward the 200 it keeps. On 21-22 Nov the box held over 450 long jobs waiting,
// and its cap counted them, so every verdict went as it was played: every collect a minute on was told 404 and every long
// job played again, a locked Hardcore hero's tail 16 times in 4 hours. Against the service itself, one slot, a stand-in
// build that answers at once; a job with `:hold` in its id plays till the test lets it go. The Worker's side:
// online/test/replayCollect.test.ts.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const KEY = 'held-key-for-the-test';
const dir = mkdtempSync(join(tmpdir(), 'd2s-replay-held-'));
const release = join(dir, 'release');
const PACK = 'abc123';
const build = join(dir, 'stub');
mkdirSync(join(build, 'tools/replay'), { recursive: true });
writeFileSync(
  join(build, 'tools/replay/worker.ts'),
  `import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
process.stdout.write(JSON.stringify({ ready: true, build: 'stub' }) + '\\n');
const input = createInterface({ input: process.stdin });
input.on('close', () => process.exit(0));
for await (const line of input) {
  if (!line.trim()) continue;
  const { job } = JSON.parse(line);
  while (job.id.includes(':hold') && !existsSync(process.env.STUB_RELEASE)) await new Promise((done) => setTimeout(done, 50));
  process.stdout.write(JSON.stringify({ verdict: { v: 1, id: job.id, parted: null, agreed: [1], died: null, items: {}, gold: 0, xp: 0, ticks: 0, seconds: 0, bootSeconds: 0, maxRssMB: 1 } }) + '\\n');
}
`,
);
mkdirSync(join(dir, 'data/packs', PACK, 'd2'), { recursive: true });

let child: ChildProcess;
let base = '';
/** What the service wrote to its log. */
let said = '';
beforeAll(async () => {
  child = spawn(process.execPath, ['tools/replay/service.ts', '--port', '0', '--data', join(dir, 'data'), '--workers', '1', '--build-root', `stub=${build}`], {
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, REPLAY_KEY: KEY, STUB_RELEASE: release },
  });
  base = await new Promise<string>((done) => {
    child.stdout!.on('data', (text: Buffer) => {
      said += text.toString();
      const port = /"listening":(\d+)/.exec(said)?.[1];
      if (port) done(`http://127.0.0.1:${port}`);
    });
  });
}, 30_000);
afterAll(() => {
  writeFileSync(release, '');
  child?.kill();
  rmSync(dir, { recursive: true, force: true });
});

const auth = { authorization: `Bearer ${KEY}` };
const job = (id: string) => ({ v: 1, id, account: 'a', mode: 'softcore', run: id.split(':')[2], cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, build: 'stub', data: PACK, seed: 1, started: 0, start: '{}', acts: [], batches: [], upTo: 1, timeout: 900_000 });
const take = (id: string, headers: Record<string, string> = {}) => fetch(`${base}/replay`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json', 'x-d2s-async': '1', ...headers }, body: JSON.stringify(job(id)) });
const ask = (id: string) => fetch(`${base}/replay/${encodeURIComponent(id)}`, { headers: auth });
const health = async () => (await (await fetch(`${base}/health`)).json()) as { running: number; waiting: number };
/** Every job played and none waiting. */
async function playedOut() {
  for (let i = 0; i < 400; i++) {
    const h = await health();
    if (h.running === 0 && h.waiting === 0) return;
    await new Promise((wait) => setTimeout(wait, 25));
  }
  throw new Error('still playing');
}

describe("a played long job's verdict is kept for the Worker's ask (HOR-8442)", () => {
  it('with 200 long jobs held behind it, one playing and 199 waiting: its verdict, never 404', async () => {
    const tail = 'acc:hardcore:tail1:6:tail';
    expect((await take(tail, { 'x-d2s-first': '1' })).status).toBe(202);
    await playedOut();
    for (let i = 0; i < 200; i++) expect((await take(`acc:softcore:hold${i}:9`)).status).toBe(202);
    expect(await health()).toMatchObject({ running: 1, waiting: 199 });
    // The Worker's ask a minute on (replayer.ts collect): before, 404, and the job was played again.
    const answer = await ask(tail);
    expect(answer.status).toBe(200);
    expect(await answer.json()).toMatchObject({ id: tail, agreed: [1] });
  }, 60_000);

  it('past 200 played verdicts the longest held go first, and one never asked for is said in its log', async () => {
    writeFileSync(release, '');
    await playedOut();
    // 201 played (the tail and 200 held), one more: the tail (asked) and the first held (never asked) go.
    expect((await take('acc:softcore:last:1')).status).toBe(202);
    await playedOut();
    expect((await ask('acc:softcore:last:1')).status).toBe(200);
    expect((await ask('acc:hardcore:tail1:6:tail')).status).toBe(404);
    expect((await ask('acc:softcore:hold0:9')).status).toBe(404);
    expect((await ask('acc:softcore:hold1:9')).status).toBe(200);
    const dropped = said.split('\n').filter((l) => l.includes('"held"')).map((l) => JSON.parse(l) as { held: string; run: string; why: string });
    expect(dropped).toEqual([expect.objectContaining({ held: 'dropped unasked', run: 'hold0', why: 'past 200 played' })]);
  }, 60_000);
});
