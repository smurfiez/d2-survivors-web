// The moderators' integrity list (tools/online-mod.ts integrity, online/src/integrity.ts): the accounts whose runs carried
// an integrity note that says something (a patched app.asar, a page script), read from their run facts. A signal to read:
// nothing on the server acts on it by itself.
import { describe, expect, it } from 'vitest';
import { answerShown, callFor, readArgs, sinceMs } from '../tools/online-mod.ts';

const NOW = Date.parse('2026-11-24T12:00:00Z');

describe('online-mod integrity', () => {
  it('reads --since as a time back from now or a date, and asks the read with it', () => {
    expect(sinceMs('24h', NOW)).toBe(NOW - 86_400_000);
    expect(sinceMs('3d', NOW)).toBe(NOW - 3 * 86_400_000);
    expect(sinceMs('90m', NOW)).toBe(NOW - 90 * 60_000);
    expect(sinceMs('2026-11-24', NOW)).toBe(Date.parse('2026-11-24'));
    expect(sinceMs('2026-11-24T18:00Z', NOW)).toBe(Date.parse('2026-11-24T18:00Z'));
    expect(sinceMs('yesterday', NOW)).toBeNull();
    const { command, target, options } = readArgs(['integrity', '--since', '2026-11-24', '--limit', '20']);
    expect(callFor(command, target, options, 'lead')).toEqual({ method: 'GET', path: `/integrity?since=${Date.parse('2026-11-24')}&limit=20` });
    expect(callFor('integrity', null, {}, 'lead')).toEqual({ method: 'GET', path: '/integrity' });
    expect(callFor('integrity', null, { since: 'soon' }, 'lead')).toBeNull();
  });

  it('prints each noted account: its runs, its latest one and what its note said', () => {
    const body = {
      since: NOW - 7 * 86_400_000,
      accounts: [
        { account: 'a1', name: 'Bookmarked', state: 'active', runs: 3, last: NOW - 60_000, run: 'rLatestRunAaaaaaa', mode: 'softcore', note: { asar: 'ok', page: ['d2_zh:V68', 'Storage.setItem'] } },
        { account: 'a2', name: null, state: 'hidden', runs: 1, last: NOW - 3_600_000, run: 'rPatchedRunAaaaaa', mode: 'hardcore', note: { asar: 'patched', page: [] } },
      ],
    };
    const shown = answerShown('integrity', null, 200, JSON.stringify(body));
    expect(shown.exit).toBe(0);
    expect(shown.text.split('\n')).toEqual([
      '2 accounts with runs noted since 2026-11-17 12:00 UTC (a signal to read: nothing acts on it by itself)',
      '  Bookmarked (a1, active): 3 runs, latest 2026-11-24 11:59 UTC softcore rLatestRunAaaaaaa: page: d2_zh:V68, Storage.setItem',
      '  (no name) (a2, hidden): 1 run, latest 2026-11-24 11:00 UTC hardcore rPatchedRunAaaaaa: app.asar patched',
    ]);
  });
});
