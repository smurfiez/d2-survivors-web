// The moderators' appeals list (tools/online-mod.ts appeals and appeal-filed, online/src/standing.ts, HOR-9453): the
// players' appeals of their standing, and one filed in Linear by hand.
import { describe, expect, it } from 'vitest';
import { callFor, readArgs } from '../tools/online-mod.ts';

describe('online-mod appeals', () => {
  it('lists the newest or the unfiled ones', () => {
    expect(callFor('appeals', null, {}, 'lead')).toEqual({ method: 'GET', path: '/appeals' });
    const { command, target, options } = readArgs(['appeals', '--unfiled', '--limit', '20']);
    expect(callFor(command, target, options, 'lead')).toEqual({ method: 'GET', path: '/appeals?unfiled&limit=20' });
  });

  it('notes an appeal filed by hand, with its reason', () => {
    const { command, target, value, options } = readArgs(['appeal-filed', '12', 'HOR-123', '--reason', 'filed from the list']);
    expect(callFor(command, target, options, 'lead', value)).toEqual({ method: 'POST', path: '/appeal/filed', body: { actor: 'lead', reason: 'filed from the list', id: 12, issue: 'HOR-123' } });
    expect(callFor('appeal-filed', 'twelve', {}, 'lead', 'HOR-1')).toBeNull();
    expect(callFor('appeal-filed', '12', {}, 'lead', null)).toBeNull();
  });
});
