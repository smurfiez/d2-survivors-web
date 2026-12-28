// The soft refusals' pass and the watch's read from the owner's terminal (tools/online-mod.ts, HOR-9072): a dry run by
// default, the pass only with --apply (a POST: live asks "live" typed), and the answers as lines to read.
import { afterEach, describe, expect, it } from 'vitest';
import { answerShown, callFor, readArgs, rechainEach } from '../tools/online-mod.ts';

const account = 'aAccountForTheTest00001';
const call = (...argv: string[]) => {
  const { command, target, options } = readArgs(argv);
  return callFor(command, target, options, 'lead');
};

describe('online-mod rechain and stuck (HOR-9072)', () => {
  it('rechain is a dry run, a read; --apply posts the pass with its reason; a mode is named', () => {
    expect(call('rechain', account, '--mode', 'hardcore')).toEqual({ method: 'GET', path: `/chain/soft?id=${account}&mode=hardcore` });
    expect(call('rechain', account, '--mode', 'softcore', '--apply', '--reason', 'HOR-9072, the owner\'s word')).toEqual({ method: 'POST', path: '/chain/release', body: { actor: 'lead', reason: "HOR-9072, the owner's word", account, mode: 'softcore' } });
    expect(call('rechain', account)).toBeNull();
    expect(call('rechain', '--mode', 'hardcore')).toBeNull();
  });

  it('stuck reads the last half-hour unless told', () => {
    expect(call('stuck')).toEqual({ method: 'GET', path: '/stuck?minutes=30' });
    expect(call('stuck', '--minutes', '120')).toEqual({ method: 'GET', path: '/stuck?minutes=120' });
  });

  it('prints the pass: what it releases, each refused run that passes or holds and why', () => {
    const body = { account, mode: 'hardcore', applied: false, places: 3, release: 2, wait: 0, stuck: 1, passes: [{ run: 'rPass', why: 'a replay mismatch, its gains within honest play (no flag)', refusal: "act 2: the world's checksum differs" }], holds: [{ run: 'rHold', why: 'its gains past honest play: luck', refusal: 'act 1: gold' }] };
    expect(answerShown('rechain', account, 200, JSON.stringify(body))).toEqual({
      stream: 'out',
      exit: 0,
      text: [
        `Dry run (nothing changed; --apply to do it): ${account} hardcore: 3 places held; 2 to release, 0 waiting on runs not judged yet, 1 held for good`,
        '  would pass (1):',
        "    rPass: a replay mismatch, its gains within honest play (no flag) (refused: act 2: the world's checksum differs)",
        '  hold (1):',
        '    rHold: its gains past honest play: luck (refused: act 1: gold)',
      ].join('\n'),
    });
    expect(answerShown('rechain', account, 200, JSON.stringify({ ...body, applied: true, holds: [] })).text.split('\n').slice(0, 2)).toEqual([`Done: ${account} hardcore: 3 places held; 2 to release (settling now), 0 waiting on runs not judged yet, 1 held for good`, '  passed, logged (1):']);
  });

  it("prints the watch's line first, then each account and mode", () => {
    const line = `stuck: 2 new refusals on 1 account-modes, 1 places behind them (largest: ${account} hardcore, 1)`;
    expect(answerShown('stuck', null, 200, JSON.stringify({ minutes: 30, refusals: 2, held: 1, accounts: [{ account, mode: 'hardcore', refusals: 2, held: 1, first: 0 }], line })).text).toBe(`${line}\n  ${account} hardcore: 2 refusals, 1 place being checked`);
  });

  describe('rechain-all goes on past an account-mode whose answer failed', () => {
    afterEach(() => void (process.exitCode = undefined));
    const one = (n: string) => ({ account: `a${n}`, mode: 'softcore', applied: false, places: 1, release: 1, wait: 0, stuck: 0, passes: [], holds: [] });
    it('skips a 500 and a call that throws, asks the rest, and exits 1 listing them', async () => {
      const asked: string[] = [];
      let waits = 0;
      const ask = async (method: 'GET' | 'POST', path: string) => {
        asked.push(`${method} ${path}`);
        if (path.includes('a2')) return { status: 500, text: 'Worker exceeded CPU', body: null };
        if (path.includes('a3')) throw new Error('fetch failed');
        const n = /id=a(\d)/.exec(path)![1];
        return { status: 200, text: '', body: one(n) };
      };
      const rows = ['1', '2', '3', '4'].map((n) => ({ account: `a${n}`, mode: 'softcore' }));
      const lines: { text: string; err?: true }[] = [];
      for await (const line of rechainEach(rows, { apply: false, actor: 'lead', reason: '' }, ask, async () => void waits++)) lines.push(line);
      expect(asked).toEqual(rows.map((r) => `GET /chain/soft?id=${r.account}&mode=softcore`));
      expect(waits).toBe(3);
      expect(lines.filter((l) => l.err).map((l) => l.text)).toEqual([
        '  2/4 a2 softcore: 500 Worker exceeded CPU. Skipped; the pass goes on.',
        '  3/4 a3 softcore: 0 fetch failed. Skipped; the pass goes on.',
        '2 account-modes answered with an error, skipped (run rechain on each again): a2 softcore, a3 softcore.',
      ]);
      expect(lines.filter((l) => !l.err).map((l) => l.text)).toEqual([
        '  1/4 a1 softcore: 1 place held; 1 to release, 0 waiting on runs not judged yet, 0 held for good',
        '  4/4 a4 softcore: 1 place held; 1 to release, 0 waiting on runs not judged yet, 0 held for good',
        'Dry run (nothing changed; --apply to do it): 2 places to release (0 refused runs would pass), 0 waiting on runs not judged yet, 0 held for good.',
      ]);
      expect(process.exitCode).toBe(1);
    });

    it('applied, each is a POST with the reason; every answer 200, the exit code untouched', async () => {
      const bodies: unknown[] = [];
      const ask = async (_: 'GET' | 'POST', __: string, body?: Record<string, unknown>) => (bodies.push(body), { status: 200, text: '', body: { ...one('1'), applied: true } });
      const lines: string[] = [];
      for await (const line of rechainEach([{ account: 'a1', mode: 'hardcore' }], { apply: true, actor: 'lead', reason: 'HOR-9072' }, ask, async () => {})) lines.push(line.text);
      expect(bodies).toEqual([{ actor: 'lead', reason: 'HOR-9072', account: 'a1', mode: 'hardcore' }]);
      expect(lines.at(-1)).toMatch(/^Done: 1 places to release \(settling now, a few a call, the alarm the rest\)/);
      expect(process.exitCode).toBeUndefined();
    });
  });
});
