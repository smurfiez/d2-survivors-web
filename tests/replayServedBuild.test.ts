// The replay service takes staging's "dev" simulation under the name the server hands it (HOR-7804, HOR-7718's
// SERVED_DEV: dev.<12 hex of its etag>). On 12 Nov the box and Containers refused it ("that's build dev, not build
// dev.e5fe4f643457"), so every beta replay after the update erred "the replay service didn't take the job's files".
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { encodeBundle } from '../tools/replay/format.ts';

let child: ChildProcess;
let base = '';
const dir = mkdtempSync(join(tmpdir(), 'd2s-replay-served-'));

beforeAll(async () => {
  child = spawn(process.execPath, ['tools/replay/service.ts', '--port', '0', '--data', join(dir, 'data'), '--no-key'], { stdio: ['ignore', 'pipe', 'ignore'] });
  base = await new Promise<string>((done) => {
    child.stdout!.on('data', (text: Buffer) => {
      const port = /"listening":(\d+)/.exec(text.toString())?.[1];
      if (port) done(`http://127.0.0.1:${port}`);
    });
  });
});
afterAll(() => {
  child?.kill();
  rmSync(dir, { recursive: true, force: true });
});

const devBuild = (id = 'dev') => encodeBundle({ format: 'd2s-replay-bundle/1', kind: 'build', id, files: { 'sim.mjs': Buffer.from('// the simulation').toString('base64') } } as never);
const put = (name: string, body: Uint8Array) => fetch(`${base}/builds/${name}`, { method: "PUT", body: Buffer.from(body) });

describe('a build put under the name the server hands it', () => {
  it('takes the "dev" simulation as dev.<12 hex>, and holds it under that name', async () => {
    const answer = await put('dev.e5fe4f643457', devBuild());
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ taken: 'dev.e5fe4f643457' });
    const health = (await (await fetch(`${base}/health`)).json()) as { builds: string[] };
    expect(health.builds).toContain('dev.e5fe4f643457');
  });

  it('still refuses any other mismatch: another build under a served name, or "dev" under a made-up one', async () => {
    expect((await put('dev.0123456789ab', devBuild('20261112.1'))).status).toBe(400);
    expect((await put('dev.not-an-etag', devBuild())).status).toBe(400);
    expect((await put('20261112.1', devBuild())).status).toBe(400);
  });
});
