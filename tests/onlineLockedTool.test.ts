// The lead's look at live's locked Hardcore heroes (tools/online-mod.ts locked, online/src/moderation.ts lockedNow,
// HOR-9443): each lock is its own account object's, so the read asks the objects the moderation log's `locked` lines
// name. Read-only.
import { describe, expect, it } from 'vitest';
import { answerShown, callFor, readArgs } from '../tools/online-mod.ts';

const NOW = Date.parse('2026-12-15T07:50:00Z');

describe('online-mod locked', () => {
  it('asks the read, with --days where given', () => {
    expect(callFor('locked', null, {}, 'lead')).toEqual({ method: 'GET', path: '/locked' });
    const { command, target, options } = readArgs(['locked', '--days', '2']);
    expect(callFor(command, target, options, 'lead')).toEqual({ method: 'GET', path: '/locked?days=2' });
  });

  it('prints each hero locked: whether her tail came and how long she has waited', () => {
    const body = {
      days: 7,
      lines: 3,
      accounts: 2,
      asked: 2,
      unread: 0,
      freed: 1,
      heroes: [
        { account: 'aPlayerOneAaaaaa', name: 'PlayerOne', mode: 'hardcore', cls: 'necromancer', run: 'rWaitingRunAaaaaa', reason: 'silence', replay: 'waiting', lockedSince: NOW - 170 * 60_000, restAt: NOW - 170 * 60_000 + 86_400_000, minutes: 170 },
        { account: 'aPlayerTwoAaaaaa', name: null, mode: 'hardcore', cls: 'assassin', run: 'rTailRunAaaaaaaaa', reason: 'reload', replay: 'tail', lockedSince: NOW - 4 * 60_000, restAt: NOW - 4 * 60_000 + 86_400_000, minutes: 4 },
      ],
    };
    const shown = answerShown('locked', null, 200, JSON.stringify(body));
    expect(shown.exit).toBe(0);
    expect(shown.text.split('\n')).toEqual([
      '2 Hardcore heroes locked now (from 3 lock lines of the last 7 days, 2 accounts; 1 freed since)',
      '  PlayerOne (aPlayerOneAaaaaa) necromancer rWaitingRunAaaaaa: ended silence, no tail yet, waiting 2 h 50 min since 2026-12-15 05:00 UTC, LAY TO REST from 2026-12-16 05:00 UTC',
      '  (no name) (aPlayerTwoAaaaaa) assassin rTailRunAaaaaaaaa: ended reload, tail replaying, waiting 4 min since 2026-12-15 07:46 UTC, LAY TO REST from 2026-12-16 07:46 UTC',
    ]);
  });
});
