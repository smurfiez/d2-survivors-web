// The sign-in code's email (HOR-7610): through Resend first where its key is set, Email Service taking what Resend
// can't send, Email Service alone where no key is set, and the API's errors as before.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FROM, RESEND_FROM, RESEND_URL, sendCode, type MailEnv } from '../src/mail.ts';

type Sent = { to: string; from: { email: string; name: string }; subject: string; text: string; html: string };

/** Email Service's binding, sending or refusing with `code`. */
function binding(refuse?: string) {
  const sent: Sent[] = [];
  const EMAIL = {
    send: async (message: Sent) => {
      if (refuse) throw Object.assign(new Error(refuse), { code: refuse });
      sent.push(message);
      return { messageId: 'cf-1' };
    },
  } as unknown as SendEmail;
  return { EMAIL, sent };
}

/** Resend's API answering `status` with `body`, or throwing (`'down'`); its calls kept. */
function resend(answer: { status: number; body: unknown } | 'down') {
  const calls: { url: string; auth: string | null; body: { from: string; to: string[]; subject: string; text: string } }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, auth: new Headers(init.headers).get('authorization'), body: JSON.parse(String(init.body)) });
    if (answer === 'down') throw new TypeError('connection refused');
    return Response.json(answer.body, { status: answer.status });
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('the sign-in code by email', () => {
  it('goes through Resend where its key is set, from its own address, and Email Service is never asked', async () => {
    const calls = resend({ status: 200, body: { id: 'rs-1' } });
    const cf = binding();
    const env: MailEnv = { EMAIL: cf.EMAIL, RESEND_API_KEY: 'k' };
    expect(await sendCode(env, 'p@example.com', '123456', 'ko')).toBe('rs-1');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: RESEND_URL, auth: 'Bearer k', body: { from: `D2 Survivors <${RESEND_FROM}>`, to: ['p@example.com'] } });
    expect(calls[0].body.subject).toContain('123456');
    expect(calls[0].body.text).toContain('로그인 코드');
    expect(cf.sent).toEqual([]);
  });

  it('takes RESEND_FROM where it is set', async () => {
    const calls = resend({ status: 200, body: { id: 'rs-2' } });
    await sendCode({ EMAIL: binding().EMAIL, RESEND_API_KEY: 'k', RESEND_FROM: 'codes@d2survivors.example' }, 'p@example.com', '654321', 'en');
    expect(calls[0].body.from).toBe('D2 Survivors <codes@d2survivors.example>');
  });

  it('falls back to Email Service when Resend is down, over quota, unverified or slow to answer', async () => {
    for (const answer of ['down', { status: 429, body: { name: 'rate_limit_exceeded', message: 'Too many requests' } }, { status: 403, body: { name: 'validation_error', message: 'The mail.d2survivors.example domain is not verified' } }, { status: 500, body: {} }] as const) {
      resend(answer);
      const cf = binding();
      expect(await sendCode({ EMAIL: cf.EMAIL, RESEND_API_KEY: 'k' }, 'p@example.com', '111111', 'en')).toBe('cf-1');
      expect(cf.sent).toHaveLength(1);
      expect(cf.sent[0].from.email).toBe(FROM);
      vi.unstubAllGlobals();
    }
  });

  it("refuses an address Resend says is invalid, and doesn't spend Email Service's quota on it", async () => {
    resend({ status: 422, body: { name: 'validation_error', message: 'Invalid `to` field.' } });
    const cf = binding();
    await expect(sendCode({ EMAIL: cf.EMAIL, RESEND_API_KEY: 'k' }, 'not-an-address', '222222', 'en')).rejects.toMatchObject({ status: 400, code: 'address_refused' });
    expect(cf.sent).toEqual([]);
  });

  it('goes through Email Service alone where no key is set, as before', async () => {
    const calls = resend({ status: 200, body: { id: 'never' } });
    const cf = binding();
    expect(await sendCode({ EMAIL: cf.EMAIL }, 'p@example.com', '333333', 'en')).toBe('cf-1');
    expect(calls).toEqual([]);
  });

  it("answers email_busy when Resend fails and Email Service's quota is spent", async () => {
    resend({ status: 500, body: {} });
    await expect(sendCode({ EMAIL: binding('E_DAILY_LIMIT_EXCEEDED').EMAIL, RESEND_API_KEY: 'k' }, 'p@example.com', '444444', 'en')).rejects.toMatchObject({ status: 503, code: 'email_busy' });
  });
});
