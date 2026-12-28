// The owner's tool for the online server's alerts (HOR-7538, tools/online-mod.ts alerts): what each command calls.
import { describe, expect, it } from 'vitest';
import { callFor } from '../tools/online-mod.ts';

describe('online:mod alerts', () => {
  it("the owner's tool: alerts, a dial, the check, the test email", () => {
    expect(callFor('alerts', null, {}, 'owner')).toEqual({ method: 'GET', path: '/alerts' });
    expect(callFor('alerts', 'queue-jobs', { reason: 'launch week' }, 'owner', '5000')).toEqual({ method: 'POST', path: '/alerts', body: { actor: 'owner', reason: 'launch week', dial: 'queue-jobs', value: 5000 } });
    expect(callFor('alerts', 'error-share', { reason: 'r' }, 'owner', 'default')).toEqual({ method: 'POST', path: '/alerts', body: { actor: 'owner', reason: 'r', dial: 'error-share', value: null } });
    expect(callFor('alerts', 'check', { reason: 'drill' }, 'owner')).toEqual({ method: 'POST', path: '/alerts/check', body: { actor: 'owner', reason: 'drill' } });
    // HOR-7874: one test email through each path.
    expect(callFor('alerts', 'test-email', { reason: 'after the update' }, 'owner')).toEqual({ method: 'POST', path: '/alerts/test-email', body: { actor: 'owner', reason: 'after the update' } });
    expect(callFor('alerts', 'queue-jobs', { reason: 'r' }, 'owner', 'lots')).toBeNull();
    expect(callFor('alerts', 'queue-jobs', { reason: 'r' }, 'owner')).toBeNull();
  });

});
