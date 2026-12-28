// The lead's read of runs that showed an outside script (HOR-8849; tools/online-mod.ts unpressed and unpressed-scan,
// online/src/unpressed.ts): the accounts and their run ids from the moderation log's `unpressed` and `pressed-running`
// lines, and the
// read-only back-scan over the runs' R2 archives, a page a call. Notes to read: nothing acts on them by itself.
import { describe, expect, it } from 'vitest';
import { answerShown, callFor, readArgs, unpressedScanPages, unpressedScanPath } from '../tools/online-mod.ts';

const NOW = Date.parse('2026-12-09T20:00:00Z');

describe('online-mod unpressed', () => {
  it('asks the read with --since, --days and --limit', () => {
    const { command, target, options } = readArgs(['unpressed', '--since', '2026-12-09', '--limit', '20']);
    expect(callFor(command, target, options, 'lead')).toEqual({ method: 'GET', path: `/unpressed?since=${Date.parse('2026-12-09')}&limit=20` });
    expect(callFor('unpressed', null, {}, 'lead')).toEqual({ method: 'GET', path: '/unpressed' });
    expect(callFor('unpressed', null, { days: '7' }, 'lead')).toEqual({ method: 'GET', path: '/unpressed?days=7' });
    expect(callFor('unpressed', null, { since: 'soon' }, 'lead')).toBeNull();
  });

  it('prints each account with its runs, the latest first', () => {
    const body = {
      since: NOW - 86_400_000,
      accounts: [
        {
          account: 'aScriptUser1',
          name: 'Someone',
          state: 'active',
          last: NOW - 60_000,
          runs: [
            { run: 'rExampleRun000119', action: 'unpressed', mode: 'softcore', at: NOW - 60_000, reason: 'outside script (a note, nothing done): act 2 saved sell×9 with no press, from [["<anonymous>:1:36","<anonymous>:1:250"]]' },
            { run: 'rExampleRun000120', action: 'pressed-running', mode: 'softcore', at: NOW - 3_600_000, reason: 'gear screen pressed with the world running (a note, nothing done): act 2 equip×3, the first (equip) at tick 12, with no screen holding the run' },
          ],
        },
      ],
    };
    const shown = answerShown('unpressed', null, 200, JSON.stringify(body));
    expect(shown.exit).toBe(0);
    expect(shown.text.split('\n')).toEqual([
      '1 account with 2 runs showing an outside script since 2026-12-08 20:00 UTC (a note: nothing acts on it by itself)',
      '  Someone (aScriptUser1, active): 2 runs, latest 2026-12-09 19:59 UTC',
      '    2026-12-09 19:59 UTC softcore rExampleRun000119 [unpressed]: outside script (a note, nothing done): act 2 saved sell×9 with no press, from [["<anonymous>:1:36","<anonymous>:1:250"]]',
      '    2026-12-09 19:00 UTC softcore rExampleRun000120 [pressed-running]: gear screen pressed with the world running (a note, nothing done): act 2 equip×3, the first (equip) at tick 12, with no screen holding the run',
    ]);
    expect(answerShown('unpressed', null, 200, JSON.stringify({ since: NOW, accounts: [] })).text).toBe('0 accounts with 0 runs showing an outside script since 2026-12-09 20:00 UTC (a note: nothing acts on it by itself)');
  });

  it('the back-scan asks page after page with its cursor, prints the finds, and stops on an error saying where', async () => {
    expect(unpressedScanPath({}, NOW)).toBe('/unpressed/scan?days=7&limit=25');
    expect(unpressedScanPath({ since: '3d', limit: '500' }, NOW)).toBe(`/unpressed/scan?since=${NOW - 3 * 86_400_000}&limit=25`);
    expect(unpressedScanPath({ since: 'soon' }, NOW)).toBeNull();
    const found = { account: 'aAb12', mode: 'softcore', run: 'rExampleRun000043', ended: NOW - 7_200_000, note: 'unpressed moveCharm×2 from move (<anonymous>:9:30)' };
    const pages: Record<string, Record<string, unknown>> = {
      '/unpressed/scan?days=7&limit=2': { since: NOW - 7 * 86_400_000, scanned: 2, archived: 1, found: [found], next: '1765000000000:rExampleRun000043' },
      '/unpressed/scan?days=7&limit=2&after=1765000000000%3ArExampleRun000043': { since: NOW - 7 * 86_400_000, scanned: 1, archived: 1, found: [], next: null },
    };
    const asked: string[] = [];
    let waits = 0;
    const lines: string[] = [];
    for await (const line of unpressedScanPages('/unpressed/scan?days=7&limit=2', async (path) => (asked.push(path), { status: 200, text: '', body: pages[path] ?? null }), async () => waits++)) lines.push(line.text);
    expect(asked).toEqual(Object.keys(pages));
    expect(waits).toBe(1);
    expect(lines).toEqual([
      '  2026-12-09 18:00 UTC aAb12 softcore rExampleRun000043: unpressed moveCharm×2 from move (<anonymous>:9:30)',
      'Scanned 3 runs ended since 2026-12-02 20:00 UTC (2 with an archive in R2; a proven run\'s is gone): 1 run of 1 account showed an outside script. Nothing was written.',
    ]);
    const failed: { text: string; err?: boolean }[] = [];
    for await (const line of unpressedScanPages('/unpressed/scan?days=7&limit=2', async () => ({ status: 503, text: 'busy', body: null }), async () => 0)) failed.push(line);
    expect(failed).toEqual([{ text: '503 busy: stopped at /unpressed/scan?days=7&limit=2 (ask that page again to go on).', err: true }]);
  });
});
