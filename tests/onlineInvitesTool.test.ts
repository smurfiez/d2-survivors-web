// The owner's tool for the beta's invite codes (HOR-7814, tools/online-mod.ts invites): what each command calls, and how
// its answer reads.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { callFor, inviteFileText, inviteOut, invitesText, readArgs } from '../tools/online-mod.ts';

const call = (line: string) => {
  const { command, target, value, options } = readArgs(line.split(' '));
  return callFor(command, target, options, 'owner', value);
};

describe('online-mod invites', () => {
  it('lists, makes and revokes', () => {
    expect(call('invites')).toEqual({ method: 'GET', path: '/invites' });
    expect(call('invites new --reason testers')).toEqual({ method: 'POST', path: '/invites/new', body: { actor: 'owner', reason: 'testers', count: 1 } });
    expect(call('invites new --count 5 --reason testers')).toEqual({ method: 'POST', path: '/invites/new', body: { actor: 'owner', reason: 'testers', count: 5 } });
    expect(call('invites revoke ABCD-EFGH-JKMN --reason gone')).toEqual({ method: 'POST', path: '/invites/revoke', body: { actor: 'owner', reason: 'gone', invite: 'ABCD-EFGH-JKMN' } });
    expect(call('invites revoke 12 --reason gone')).toEqual({ method: 'POST', path: '/invites/revoke', body: { actor: 'owner', reason: 'gone', invite: '12' } });
    expect(call('invites new --count 100 --out codes.txt --reason r')).toEqual({ method: 'POST', path: '/invites/new', body: { actor: 'owner', reason: 'r', count: 100 } });
    expect(call('invites new --count lots --reason r')).toBeNull();
    expect(call('invites revoke')).toBeNull();
    expect(call('invites what')).toBeNull();
  });

  it('prints the codes made one a line, and the list with who used each', () => {
    expect(invitesText('invites', 'new', { on: true, made: [{ n: 1, code: 'ABCD-EFGH-JKMN' }, { n: 2, code: 'PQRS-TUVW-XYZ2' }] })).toBe('2 new codes, one per tester:\n  #1  ABCD-EFGH-JKMN\n  #2  PQRS-TUVW-XYZ2');
    expect(invitesText('invites', 'new', { on: false, made: [{ n: 1, code: 'ABCD-EFGH-JKMN' }] })).toContain('the gate is off');
    const at = Date.UTC(2026, 10, 12, 22, 40);
    const listed = invitesText('invites', null, {
      on: true,
      unused: 1,
      used: 1,
      revoked: 0,
      invites: [
        { n: 2, code: 'PQRS-TUVW-XYZ2', state: 'used', made: at, reason: 'testers', usedBy: { account: 'aXYZ', name: 'Dana' }, usedAt: at, revoked: null },
        { n: 1, code: 'ABCD-EFGH-JKMN', state: 'unused', made: at, reason: 'testers', usedBy: null, usedAt: null, revoked: null },
      ],
    });
    expect(listed).toBe(
      [
        '1 unused, 1 used, 0 revoked',
        '  #2  PQRS-TUVW-XYZ2  used by Dana (aXYZ), 2026-11-12 22:40 UTC   (made 2026-11-12 22:40 UTC: testers)',
        '  #1  ABCD-EFGH-JKMN  unused   (made 2026-11-12 22:40 UTC: testers)',
      ].join('\n'),
    );
    expect(invitesText('invites', 'revoke', { n: 2, was: 'used', usedBy: { account: 'aXYZ', name: 'Dana' } })).toBe('#2 revoked. Dana (aXYZ) can no longer play online until it enters another code.');
    expect(invitesText('log', null, {})).toBeNull();
  });

  it('--out writes the codes one a line, to a new file only', () => {
    // Its folder removed after it (HOR-8073: left in $TMPDIR).
    const dir = mkdtempSync(join(tmpdir(), 'd2s-invites-'));
    try {
      const fresh = join(dir, 'codes.txt');
      expect(inviteOut('invites', 'new', { out: fresh })).toEqual({ path: fresh });
      expect(inviteOut('invites', 'new', {})).toBeNull();
      expect(inviteOut('invites', null, { out: fresh })).toBeNull();
      expect(inviteOut('invites', 'new', { out: true })).toEqual({ error: expect.stringContaining('--out') });
      expect(inviteOut('invites', 'new', { out: join(dir, 'nowhere', 'codes.txt') })).toEqual({ error: expect.stringContaining('No folder') });
      writeFileSync(fresh, 'an earlier list\n');
      expect(inviteOut('invites', 'new', { out: fresh })).toEqual({ error: expect.stringContaining('there already') });
      expect(inviteFileText([{ code: 'ABCD-EFGH-JKMN' }, { code: 'PQRS-TUVW-XYZ2' }])).toBe('ABCD-EFGH-JKMN\nPQRS-TUVW-XYZ2\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
