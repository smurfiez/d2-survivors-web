// The build label's git calls (HOR-8580): every build made on Windows said "dev", because buildLabel ran git through a
// shell and cmd.exe passed the single-quoted ':!.claude' pathspec on with its quotes, so git failed and the catch
// answered "dev", D2_BUILD_ID and the build tag ignored. git now gets its arguments as an array, with no shell between.
import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { buildLabel, commitTime, LABEL_GIT } from '../tools/page-stamps.ts';

const root = process.cwd();
const saved = process.env.D2_BUILD_ID;
afterEach(() => {
  if (saved === undefined) delete process.env.D2_BUILD_ID;
  else process.env.D2_BUILD_ID = saved;
});

describe('the build label (HOR-8580)', () => {
  it("passes git each argument on its own, the pathspec with no quotes a shell would have to take off", () => {
    expect(LABEL_GIT.tag).toEqual(['tag', '--points-at', 'HEAD', '--list', 'build/*']);
    expect(LABEL_GIT.commit).toEqual(['rev-parse', '--short', 'HEAD']);
    expect(LABEL_GIT.changed).toEqual(['status', '--porcelain', '--untracked-files=no', '--', '.', ':!.claude']);
    expect(LABEL_GIT.time).toEqual(['show', '-s', '--format=%ct', 'HEAD']);
    for (const args of Object.values(LABEL_GIT)) for (const arg of args) expect(arg).not.toMatch(/['"]/);
  });

  it('each call is one git accepts in this checkout, on any platform', () => {
    for (const args of Object.values(LABEL_GIT)) expect(() => execFileSync('git', args, { cwd: root, stdio: 'pipe' })).not.toThrow();
  });

  it("carries D2_BUILD_ID and this checkout's commit, not dev", () => {
    process.env.D2_BUILD_ID = '20261208.9';
    const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    expect(buildLabel(root)).toMatch(new RegExp(`^20261208\\.9 ·${commit}\\+?$`));
  });

  it("stamps the commit's time", () => {
    expect(commitTime(root)).toBeGreaterThan(1_700_000_000);
  });
});
