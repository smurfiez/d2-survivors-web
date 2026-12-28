// The replay service's guards (HOR-7484, tools/replay/service.ts): it refuses to start without REPLAY_KEY unless told
// to run open (Cloudflare Containers, the local checks), and it takes its worker's ready line for nothing else.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isReady } from '../tools/replay/format.ts';

/** The service started with `env` and `args`: its exit code, or 'listening' once it says its port. */
function started(env: Record<string, string>, args: string[] = []): Promise<number | 'listening'> {
  const dir = mkdtempSync(join(tmpdir(), 'd2s-replay-key-'));
  const { REPLAY_KEY: _key, REPLAY_NO_KEY: _open, ...inherited } = process.env;
  const child = spawn(process.execPath, ['tools/replay/service.ts', '--port', '0', '--data', join(dir, 'data'), ...args], { env: { ...inherited, ...env }, stdio: ['ignore', 'pipe', 'ignore'] });
  return new Promise((done) => {
    child.stdout!.on('data', (text: Buffer) => {
      if (text.toString().includes('"listening"')) {
        child.kill();
        done('listening');
      }
    });
    child.on('exit', (code) => done(code ?? -1));
  }).finally(() => rmSync(dir, { recursive: true, force: true })) as Promise<number | 'listening'>;
}

describe('the replay service without a key', () => {
  it('refuses to start: a VPS whose env file went missing took anyone\'s build to run', async () => {
    expect(await started({})).toBe(1);
  });

  it('runs open only where told: --no-key, or REPLAY_NO_KEY (Cloudflare Containers)', async () => {
    expect(await started({}, ['--no-key'])).toBe('listening');
    expect(await started({ REPLAY_NO_KEY: '1' })).toBe('listening');
    expect(await started({ REPLAY_KEY: 'a-key-of-the-tests' })).toBe('listening');
  });
});

describe("the worker's ready line", () => {
  it('is its { ready: true } alone, never a verdict that holds the text "ready"', () => {
    expect(isReady(JSON.stringify({ ready: true, build: 'dev' }))).toBe(true);
    expect(isReady(JSON.stringify({ verdict: { id: 'j', items: { ready: ['h'] }, parted: { why: 'a "ready" item' } } }))).toBe(false);
    expect(isReady(JSON.stringify({ verdict: { ready: true } }))).toBe(false);
    expect(isReady('not json "ready"')).toBe(false);
    expect(isReady('null')).toBe(false);
  });
});
