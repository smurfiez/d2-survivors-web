// SIGN IN WITH GOOGLE or DISCORD on the game's side (HOR-7092): the website's page goes to the server's start with the
// SHA-256 of a verifier kept for the tab, comes back with a one-time code in its hash, wiped from the address bar, and
// trades both for its session (a bearer token for a page of another site); the desktop app's main process waits for
// the system browser on 127.0.0.1 and keeps the token from the page.
import { afterEach, describe, expect, test, vi } from 'vitest';

vi.mock('electron', () => ({ app: {}, BrowserWindow: class {}, ipcMain: {}, safeStorage: {}, session: {}, shell: {} }));
const { signInUrl, takeSignInReturn } = await import('../src/game/online/providerSignIn.ts');
const { webTransport } = await import('../src/game/online/api.ts');
const { answerToPage, backPage, bodyToSend, browserSignInUrl, cameBack } = await import('../desktop/online.ts');

const tab = new Map<string, string>();
const storage = { getItem: (k: string) => tab.get(k) ?? null, setItem: (k: string, v: string) => void tab.set(k, v), removeItem: (k: string) => void tab.delete(k) };
afterEach(() => {
  tab.clear();
  delete (globalThis as Record<string, unknown>).sessionStorage;
});

const sha256Url = async (text: string) =>
  btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

describe("the website's way there and back", () => {
  test("the start carries the page to come back to and the SHA-256 of the tab's verifier, never the verifier", async () => {
    Object.assign(globalThis, { sessionStorage: storage });
    const url = new URL((await signInUrl('https://api-staging.d2survivors.example', 'discord', { origin: 'http://localhost:5173', pathname: '/' }))!);
    expect(`${url.origin}${url.pathname}`).toBe('https://api-staging.d2survivors.example/auth/discord/start');
    expect(url.searchParams.get('to')).toBe('http://localhost:5173/');
    const verifier = [...tab.values()][0];
    expect(verifier).toMatch(/^[\w-]{43}$/);
    expect(url.searchParams.get('app')).toBe(await sha256Url(verifier));
    expect(url.href).not.toContain(verifier);
  });

  test('a tab that keeps nothing goes nowhere', async () => {
    Object.assign(globalThis, { sessionStorage: { setItem: () => { throw new Error('denied'); } } });
    expect(await signInUrl('https://api.d2survivors.example', 'google', { origin: 'https://d2survivors.example', pathname: '/' })).toBeNull();
  });

  test('the page back takes its code and the verifier once, and wipes the hash', () => {
    Object.assign(globalThis, { sessionStorage: storage });
    tab.set('d2s:online-signin', 'v'.repeat(43));
    const code = 'c'.repeat(43);
    const replaced: string[] = [];
    const past = { state: null, replaceState: (_: unknown, __: string, url: string) => void replaced.push(url) };
    const page = { hash: `#d2s-signin=${code}`, pathname: '/next/', search: '?x=1' };
    expect(takeSignInReturn(page, past)).toEqual({ code, verifier: 'v'.repeat(43), provider: 'google' });
    expect(replaced).toEqual(['/next/?x=1']);
    // The verifier's gone with it: the same hash again is no sign-in.
    expect(takeSignInReturn(page, past)).toEqual({ error: 'failed', provider: 'google' });
    expect(takeSignInReturn({ hash: '#d2s-signin-error=cancelled', pathname: '/', search: '' }, past)).toEqual({ error: 'cancelled', provider: 'google' });
    expect(takeSignInReturn({ hash: '#d2s-signin-error=<b>', pathname: '/', search: '' }, past)).toEqual({ error: 'failed', provider: 'google' });
    // The provider the tab went to, kept with its verifier, so its refusal names it (HOR-7092).
    tab.set('d2s:online-signin-provider', 'discord');
    expect(takeSignInReturn({ hash: '#d2s-signin-error=cancelled', pathname: '/', search: '' }, past)).toEqual({ error: 'cancelled', provider: 'discord' });
    expect(takeSignInReturn({ hash: '', pathname: '/', search: '' }, past)).toBeNull();
    expect(takeSignInReturn({ hash: '#other', pathname: '/', search: '' }, past)).toBeNull();
  });

  test("a page of another site trades the code for a bearer token, kept for the tab and never shown", async () => {
    Object.assign(globalThis, { sessionStorage: storage });
    const sent: { body?: string; headers: Record<string, string> }[] = [];
    const answers = [{ status: 200, body: { account: { id: 'a1' }, created: true, session: { expires: 1, token: 's1.tab.sig' } } }, { status: 200, body: {} }];
    const before = globalThis.fetch;
    globalThis.fetch = (async (_url: string, init: { headers: Record<string, string>; body?: string }) => {
      sent.push(init);
      const answer = answers.shift()!;
      return { status: answer.status, ok: true, text: async () => JSON.stringify(answer.body) };
    }) as unknown as typeof fetch;
    try {
      const transport = webTransport('https://api-staging.d2survivors.example', 'dev', 'localhost');
      const signed = await transport.call('POST', '/v1/auth/handoff', { code: 'c'.repeat(43), verifier: 'v'.repeat(43) });
      expect(JSON.parse(sent[0].body!)).toMatchObject({ session: 'bearer' });
      expect(JSON.stringify(signed.body)).not.toContain('s1.tab');
      await transport.call('GET', '/v1/me');
      expect(sent[1].headers.authorization).toBe('Bearer s1.tab.sig');
    } finally {
      globalThis.fetch = before;
    }
  });
});

describe("the desktop app's way", () => {
  test('the system browser starts with the loopback port and the challenge, and comes back to /d2s-signin alone', () => {
    const url = new URL(browserSignInUrl('https://api.d2survivors.example', 'google', 53682, 'x'.repeat(43)));
    expect(url.pathname).toBe('/auth/google/start');
    expect(Object.fromEntries(url.searchParams)).toEqual({ to: 'desktop:53682', app: 'x'.repeat(43) });
    expect(cameBack(`/d2s-signin?code=${'c'.repeat(43)}`)).toEqual({ code: 'c'.repeat(43) });
    expect(cameBack('/d2s-signin?error=cancelled')).toEqual({ error: 'cancelled' });
    expect(cameBack('/d2s-signin?code=short')).toEqual({ error: 'failed' });
    expect(cameBack('/favicon.ico')).toBeNull();
  });

  test("the handoff asks for a bearer token, which the page never sees; the browser's page is in the game's language", () => {
    expect(JSON.parse(bodyToSend('/v1/auth/handoff', JSON.stringify({ code: 'c', verifier: 'v' }), null)!)).toEqual({ code: 'c', verifier: 'v', session: 'bearer' });
    const answer = answerToPage('/v1/auth/handoff', 200, JSON.stringify({ account: { id: 'a1' }, created: false, session: { expires: 5, token: 's1.secret.sig' } }));
    expect(answer.token).toBe('s1.secret.sig');
    expect(answer.text).not.toContain('s1.secret');
    expect(backPage(true, 'ko')).toContain('로그인했습니다');
    expect(backPage(false, 'en')).toContain("didn't finish");
  });
});
