// The desktop app's online calls (HOR-7088, desktop/online.ts): the page never sees the bearer token, a sign-in asks
// for one, a code's request carries the main process's Turnstile token, and only the online servers are called.
import { describe, expect, test, vi } from 'vitest';

vi.mock('electron', () => ({ app: {}, BrowserWindow: class {}, ipcMain: {}, safeStorage: {}, session: {} }));
const { allowedServer, answerToPage, bodyMost, bodyToSend, endsSession, PATH, RUN_BODY_MOST } = await import('../desktop/online.ts');
const { BATCH_BODY_MOST } = await import('../online/src/runLimits.ts');

describe("the desktop app's online calls", () => {
  test('a sign-in asks for a bearer token, and its token never reaches the page', () => {
    expect(JSON.parse(bodyToSend('/v1/auth/email/verify', JSON.stringify({ address: 'a@b.c', code: '123456' }), null)!)).toEqual({ address: 'a@b.c', code: '123456', session: 'bearer' });
    const answer = answerToPage('/v1/auth/email/verify', 200, JSON.stringify({ account: { id: 'a1' }, session: { expires: 5, token: 's1.secret.sig' } }));
    expect(answer.token).toBe('s1.secret.sig');
    expect(answer.text).not.toContain('s1.secret');
    expect(JSON.parse(answer.text)).toEqual({ account: { id: 'a1' }, session: { expires: 5 } });
    // Any other answer is passed as it is.
    expect(answerToPage('/v1/me', 200, '{"session":{"token":"x"}}')).toEqual({ text: '{"session":{"token":"x"}}', token: null });
  });

  test('SIGN OUT forgets the token whatever the server answers, none at all too (HOR-8677); a wrong code ends nothing', () => {
    for (const status of [200, 401, 500, 503, null]) expect(endsSession('/v1/auth/sign-out', 'POST', status), String(status)).toBe(true);
    expect(endsSession('/v1/me', 'GET', 401)).toBe(true);
    expect(endsSession('/v1/me', 'DELETE', 200)).toBe(true);
    // A delete cut short keeps the token, so DELETE ACCOUNT can be tried again with it.
    expect(endsSession('/v1/me', 'DELETE', 500)).toBe(false);
    expect(endsSession('/v1/me', 'GET', 500)).toBe(false);
    expect(endsSession('/v1/me', 'GET', null)).toBe(false);
    expect(endsSession('/v1/auth/email/verify', 'POST', 401)).toBe(false);
    expect(endsSession('/v1/auth/handoff', 'POST', 401)).toBe(false);
  });

  test("a code's request carries the main process's Turnstile token, whatever the page put", () => {
    const sent = JSON.parse(bodyToSend('/v1/auth/email/code', JSON.stringify({ address: 'a@b.c', turnstile: 'page', lang: 'ko' }), 'cf-token')!);
    expect(sent).toEqual({ address: 'a@b.c', turnstile: 'cf-token', lang: 'ko' });
    expect(bodyToSend('/v1/auth/email/code', 'not json', 'x')).toBeNull();
  });

  test("lets a run's batch and tail carry the server's most, and every other call 64 KB (HOR-7484)", () => {
    expect(RUN_BODY_MOST).toBe(BATCH_BODY_MOST);
    for (const path of ['/v1/run/softcore/batch', '/v1/run/hardcore/batch', '/v1/run/hardcore/tail']) expect(bodyMost(path), path).toBe(BATCH_BODY_MOST);
    for (const path of ['/v1/save/softcore/actions', '/v1/run/hardcore/start', '/v1/run/softcore/end', '/v1/me']) expect(bodyMost(path), path).toBe(65_536);
  });

  test('only the online servers, or a local one named for testing', () => {
    expect(allowedServer('https://api-staging.d2survivors.example')).toBe('https://api-staging.d2survivors.example');
    expect(allowedServer('https://api.d2survivors.example')).toBe('https://api.d2survivors.example');
    expect(allowedServer('https://evil.example')).toBeNull();
    expect(allowedServer('http://127.0.0.1:8787', 'http://127.0.0.1:8787')).toBe('http://127.0.0.1:8787');
    expect(allowedServer('http://10.0.0.1:8787', 'http://10.0.0.1:8787')).toBeNull();
  });

  test("lets the page read the online boards' paths and queries, and nothing past them (HOR-7091)", () => {
    for (const ok of ['/health', '/v1/me', '/v1/lb/boards/hc-tier-12?class=sorceress', '/v1/lb/runs/rAbCdEfGh01234567', '/v1/lb/players?name=%EC%95%84&mode=hc', '/v1/lb/players/0123456789abcdef?mode=hc', '/v1/lb/tiers', '/v1/run/softcore/rAbCdEfGh01234567']) {
      expect(PATH.test(ok), ok).toBe(true);
    }
    for (const no of ['/v1/lb/../admin', '/v1/lb/boards/x?a=<b>', '/v1/me?x=1', 'https://evil.example/v1/lb/tiers', '/v1/lb/boards/x#y']) {
      expect(PATH.test(no), no).toBe(false);
    }
  });
});
