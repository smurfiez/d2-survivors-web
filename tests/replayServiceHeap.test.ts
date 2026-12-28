// HOR-8330: the replay service's processes and their heap (tools/replay/service.ts). On 20 Nov a 17-act run's replay
// (180,297 ticks) ran its process past the 3 GB heap every process had, written into the service: the process died out of
// memory, the job erred "the replay took too long, or its process died", and it was played again and again for an hour,
// each try holding one of the box's slots about 9 minutes. The heap is now REPLAY_HEAP_MB (3072 unset, Containers'),
// and a process that dies under a job says so (`crashed`), which the account object holds for a moderator at its second
// (online/test/replayCost.test.ts). Against the service itself, a stand-in build's process: it answers the heap it was
// given, and dies as an out-of-memory process does (abort) on a job whose run says to.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const dir = mkdtempSync(join(tmpdir(), 'd2s-replay-heap-'));
const PACK = 'abc123';
const build = join(dir, 'stub');
mkdirSync(join(build, 'tools/replay'), { recursive: true });
writeFileSync(
  join(build, 'tools/replay/worker.ts'),
  `import { createInterface } from 'node:readline';
process.stdout.write(JSON.stringify({ ready: true, build: 'stub' }) + '\\n');
for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  const { job } = JSON.parse(line);
  if (job.run === 'oom') process.abort();
  const heap = process.execArgv.find((a) => a.startsWith('--max-old-space-size='));
  process.stdout.write(JSON.stringify({ verdict: { v: 1, id: job.id, parted: null, agreed: [1], died: null, items: {}, gold: 0, xp: 0, ticks: 1000, seconds: 1, bootSeconds: 0, maxRssMB: 1, heap } }) + '\\n');
}
`,
);
mkdirSync(join(dir, 'data/packs', PACK, 'd2'), { recursive: true });

const services: ChildProcess[] = [];
async function service(env: Record<string, string> = {}) {
  const child = spawn(process.execPath, ['tools/replay/service.ts', '--port', '0', '--data', join(dir, 'data'), '--workers', '1', '--build-root', `stub=${build}`, '--no-key'], {
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, REPLAY_HEAP_MB: '', ...env },
  });
  services.push(child);
  return new Promise<string>((done) => {
    child.stdout!.on('data', (text: Buffer) => {
      const port = /"listening":(\d+)/.exec(text.toString())?.[1];
      if (port) done(`http://127.0.0.1:${port}`);
    });
  });
}
afterAll(() => {
  for (const child of services) child.kill();
  rmSync(dir, { recursive: true, force: true });
});

const job = (run: string) => ({ v: 1, id: `acc:softcore:${run}:1`, account: 'acc', mode: 'softcore', run, cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, build: 'stub', data: PACK, seed: 1, started: 0, start: '{}', acts: [], batches: [], upTo: 1, timeout: 60_000 });
async function played(base: string, run: string) {
  const answer = await fetch(`${base}/replay`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(job(run)) });
  return JSON.parse(await answer.text()) as { error?: string; crashed?: boolean; heap?: string; agreed: number[] };
}

describe("the replay service's processes and their heap (HOR-8330)", () => {
  it('gives each process the heap REPLAY_HEAP_MB says, said on /health', async () => {
    const base = await service({ REPLAY_HEAP_MB: '9216' });
    expect(await (await fetch(`${base}/health`)).json()).toMatchObject({ heapMB: 9216 });
    expect(await played(base, 'fine')).toMatchObject({ heap: '--max-old-space-size=9216', agreed: [1] });
  }, 30_000);

  it("3 GB unset, as ever (Cloudflare Containers' and the PC's)", async () => {
    const base = await service();
    expect(await (await fetch(`${base}/health`)).json()).toMatchObject({ heapMB: 3072 });
    expect(await played(base, 'fine')).toMatchObject({ heap: '--max-old-space-size=3072' });
  }, 30_000);

  it('a process that dies under a job says so: crashed, its signal named, never "took too long"; the next job plays', async () => {
    const base = await service();
    const dead = await played(base, 'oom');
    expect(dead).toMatchObject({ crashed: true, error: expect.stringContaining('SIGABRT') });
    expect(dead.error).not.toContain('took too long');
    expect(await played(base, 'fine')).toMatchObject({ agreed: [1] });
  }, 30_000);
});
