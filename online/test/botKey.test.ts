// The candidate's bot key (HOR-7872) went with the candidate on 19 Dec 2026 (HOR-9552): its soak's
// bots signed in with no inbox through X-D2S-Bot. The header means nothing now, in any environment, even one still
// named "candidate" with a BOT_KEY left in its env file, and the smoke key is staging's alone.
import { describe, expect, it } from 'vitest';
import { testServer } from './fakes.ts';

const json = async (response: Response | Promise<Response>) => {
  const answer = await response;
  return { status: answer.status, body: (await answer.json()) as Record<string, any> };
};
/** A server with what an old env file could still hold: the bot's key and address. */
const server = (ENVIRONMENT: string) => testServer({ ENVIRONMENT, BOT_KEY: 'test-bot-key', BOT_ADDRESS: 'bot@d2survivors.example' } as unknown as Parameters<typeof testServer>[0]);

describe('the retired bot key (X-D2S-Bot)', () => {
  it('signs nobody in: a bot address asked with the key meets Turnstile as any player', async () => {
    for (const environment of ['candidate', 'staging', 'live', 'dev']) {
      const s = server(environment);
      for (const address of ['bot@d2survivors.example', 'bot+soak1a2b3c@d2survivors.example']) {
        const answer = await json(s.call('POST', '/v1/auth/email/code', { body: { address }, headers: { 'x-d2s-bot': 'test-bot-key' } }));
        expect(answer.body.error, `${environment} ${address}`).toBe('turnstile_failed');
      }
      expect(s.sent).toHaveLength(0);
    }
  });

  it('the smoke key means nothing on a server named "candidate": staging\'s alone', async () => {
    const answer = await json(server('candidate').call('POST', '/v1/auth/email/code', { body: { address: 'smoke@d2survivors.example' }, headers: { 'x-d2s-smoke': 'test-smoke-key' } }));
    expect(answer.body.error).toBe('turnstile_failed');
  });
});
