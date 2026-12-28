// HOR-9522: DELETE ACCOUNT kept alive by the request's context, so a client that gives up (its 20 s) or a connection lost
// mid-delete can't leave the account's objects wiped and its D1 row standing, the player seeing only a sign-out.
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index.ts';
import { signIn, testServer } from './fakes.ts';

describe('DELETE /v1/me (HOR-9522)', () => {
  afterEach(() => void vi.useRealTimers());

  it('hands the delete to the request context, which runs it to its end, account and name gone', async () => {
    const server = testServer();
    // The fakes' clock (fakes.ts): the session is a minute old, not a month past its end.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.UTC(2026, 10, 7, 12, 1, 0));
    const { body } = await signIn(server, 'player@example.com', { session: 'bearer' });
    const id = body.account.id;
    const waits: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => void waits.push(p), passThroughOnException: () => {} } as unknown as ExecutionContext;
    const request = new Request('https://api-staging.d2survivors.example/v1/me', { method: 'DELETE', headers: { authorization: `Bearer ${body.session.token}`, 'x-d2s-build': 'dev' } });
    const answer = await worker.fetch!(request as never, server.env, ctx);
    expect(answer.status).toBe(200);
    // The delete's own promise, then the answers' flush.
    expect(waits.length).toBe(2);
    await Promise.all(waits);
    expect(server.db.prepare('SELECT COUNT(*) AS n FROM accounts WHERE id = ?').get(id)).toEqual({ n: 0 });
  });
});
