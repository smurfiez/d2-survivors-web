// The re-draft pass from the owner's terminal (tools/online-mod.ts, HOR-9399): a dry run by default, the pass only with
// --apply (a POST: live asks "live" typed), its answer as a line to read, and the pass over every flagged account-mode
// going on past one that failed.
import { afterEach, describe, expect, it } from 'vitest';
import { answerShown, callFor, readArgs, redraftEach, type RedraftAnswer } from '../tools/online-mod.ts';

const account = 'aAccountForTheTest00001';
const call = (...argv: string[]) => {
  const { command, target, options } = readArgs(argv);
  return callFor(command, target, options, 'lead');
};
const answer = (over: Partial<RedraftAnswer> = {}): RedraftAnswer => ({ account, mode: 'softcore', applied: false, jobs: 2, runs: 1, checking: 1, accepted: 3, otherPlaces: 0, before: 1, after: 0, passed: 0, hard: 0, unread: 1, laterDone: 0, due: 0, shut: false, ...over });

describe('online-mod redraft-release (HOR-9399)', () => {
  it('is a dry run, a read; --apply posts the pass with its reason; a mode is named', () => {
    expect(call('redraft-release', account, '--mode', 'softcore')).toEqual({ method: 'GET', path: `/redraft?id=${account}&mode=softcore` });
    expect(call('redraft-release', account, '--mode', 'hardcore', '--apply', '--reason', 'HOR-9399, the owner\'s word')).toEqual({ method: 'POST', path: '/redraft/release', body: { actor: 'lead', reason: "HOR-9399, the owner's word", account, mode: 'hardcore' } });
    expect(call('redraft-release', account)).toBeNull();
    expect(call('redraft-release', '--mode', 'softcore')).toBeNull();
  });

  it('prints the pass as one line: its jobs, the places holding them, the reads kept', () => {
    expect(answerShown('redraft-release', account, 200, JSON.stringify(answer())).text).toBe(
      `Dry run (nothing changed; --apply to do it): ${account} softcore: 2 re-draft jobs on 1 run (1 started before 12 Dec, 0 after); places holding them: 1 being checked, 3 on the board before their replay; reads kept: 0 passed, 0 hard, 1 not read yet`,
    );
    expect(answerShown('redraft-release', account, 200, JSON.stringify(answer({ applied: true, laterDone: 1 }))).text).toMatch(/^Done: .*; 1 kept read\(s\) on a run with a job done since \(forgotten on --apply\); released \(settling now/);
    expect(answerShown('redraft-release', account, 200, JSON.stringify(answer({ applied: true, shut: true }))).text).toMatch(/hidden or banned: nothing released \(run redraft-release again once it is shown\)$/);
  });

  describe('redraft-release-all goes on past an account-mode whose answer failed', () => {
    afterEach(() => void (process.exitCode = undefined));
    it('skips a 500 and a call that throws, asks the rest, waits between calls, and exits 1 listing them', async () => {
      const asked: string[] = [];
      let waits = 0;
      const ask = async (method: 'GET' | 'POST', path: string) => {
        asked.push(`${method} ${path}`);
        if (path.includes('a2')) return { status: 500, text: 'Worker exceeded CPU', body: null };
        if (path.includes('a3')) throw new Error('fetch failed');
        return { status: 200, text: '', body: answer({ account: /id=(a\d)/.exec(path)![1] }) as unknown as Record<string, unknown> };
      };
      const rows = ['1', '2', '3', '4'].map((n) => ({ account: `a${n}`, mode: 'softcore' }));
      const lines: { text: string; err?: true }[] = [];
      for await (const line of redraftEach(rows, { apply: false, actor: 'lead', reason: '' }, ask, async () => void waits++)) lines.push(line);
      expect(asked).toEqual(rows.map((r) => `GET /redraft?id=${r.account}&mode=softcore`));
      expect(waits).toBe(3);
      expect(lines.filter((l) => l.err).map((l) => l.text)).toEqual([
        expect.stringContaining('2/4 a2 softcore: 500 Worker exceeded CPU. Skipped'),
        expect.stringContaining('3/4 a3 softcore: 0 fetch failed. Skipped'),
        '2 account-modes answered with an error, skipped (run redraft-release on each again): a2 softcore, a3 softcore.',
      ]);
      expect(lines.find((l) => l.text.startsWith('Dry run'))?.text).toBe('Dry run (nothing changed; --apply to do it): 4 re-draft jobs; places holding them: 2 being checked, 6 on the board before their replay; 0 runs kept as read hard.');
      expect(process.exitCode).toBe(1);
    });

    it('with --apply posts each pass with its actor and reason', async () => {
      const asked: { path: string; body?: Record<string, unknown> }[] = [];
      const ask = async (_method: 'GET' | 'POST', path: string, body?: Record<string, unknown>) => {
        asked.push({ path, body });
        return { status: 200, text: '', body: answer({ applied: true }) as unknown as Record<string, unknown> };
      };
      for await (const _ of redraftEach([{ account, mode: 'hardcore' }], { apply: true, actor: 'lead', reason: 'HOR-9399' }, ask, async () => {}));
      expect(asked).toEqual([{ path: '/redraft/release', body: { actor: 'lead', reason: 'HOR-9399', account, mode: 'hardcore' } }]);
    });
  });
});
