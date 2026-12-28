// The temp folders the tools and tests make (HOR-8073): on 16 Nov $TMPDIR held 339 d2s-replay-check folders, 11 GB, and
// 117 d2s-replay-bench ones by midday; the Mac's disk filled and a replay batch died. Each folder goes as its process
// ends, killed or not (tools/tempDir.ts tempDir), and any left (a crash, a power cut) is swept once it's a few hours old
// (sweepTemp: check.ts's start, and vitest's globalSetup).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { SWEEP_AGE_MS, sweepTemp } from '../tools/tempDir.ts';

const sandbox = mkdtempSync(join(tmpdir(), 'tempdir-test-'));
afterAll(() => rmSync(sandbox, { recursive: true, force: true }));

/** A folder in the sandbox, last changed `ago` ms before now. */
function folder(name: string, ago: number, now: number) {
  const path = join(sandbox, name);
  mkdirSync(path, { recursive: true });
  writeFileSync(join(path, 'f'), 'x');
  const at = new Date(now - ago);
  utimesSync(path, at, at);
  return path;
}

/** A node process that makes a temp folder with tempDir and says where, then does `then`; its folder once it's gone. */
async function child(then: 'exit' | 'throw' | 'wait', kill?: NodeJS.Signals): Promise<string> {
  const code = `
    const { tempDir } = await import(${JSON.stringify(join(process.cwd(), 'tools/tempDir.ts'))});
    const dir = tempDir('test-child');
    console.log(dir);
    // Held until the test has seen its folder: a child that ended at once took it with it before the test looked,
    // under a full suite's load (HOR-8183).
    process.stdin.once('data', () => {
      process.stdin.destroy();
      if (${JSON.stringify(then)} === 'throw') throw new Error('a crash');
      if (${JSON.stringify(then)} === 'wait') setInterval(() => {}, 1000);
    });
  `;
  const proc = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['pipe', 'pipe', 'ignore'] });
  const dir = await new Promise<string>((resolve) => proc.stdout!.once('data', (d) => resolve(String(d).trim())));
  expect(existsSync(dir)).toBe(true);
  proc.stdin!.end('go\n');
  if (kill) proc.kill(kill);
  const status = await new Promise<number | null>((resolve) => proc.once('exit', (code, signal) => resolve(code ?? (signal ? -1 : null))));
  if (kill) expect(status).not.toBe(0);
  return dir;
}

describe('temp folders (HOR-8073)', () => {
  it("sweeps the d2s- folders older than its age, and nothing newer or anyone else's", () => {
    const now = Date.now();
    const old = folder('d2s-replay-check-old', SWEEP_AGE_MS + 60_000, now);
    const fresh = folder('d2s-replay-check-new', SWEEP_AGE_MS - 60_000, now);
    const other = folder('vidya-guide-old', SWEEP_AGE_MS * 10, now);
    expect(sweepTemp(SWEEP_AGE_MS, now, sandbox)).toEqual([old]);
    expect([existsSync(old), existsSync(fresh), existsSync(other)]).toEqual([false, true, true]);
  });

  it('removes its folder as its process ends: done, crashed, or killed', { timeout: 30_000 }, async () => {
    for (const [then, kill] of [['exit'], ['throw'], ['wait', 'SIGTERM'], ['wait', 'SIGINT']] as const) {
      const dir = await child(then, kill);
      expect(existsSync(dir), `${then} ${kill ?? ''}`).toBe(false);
    }
  });
});
