// Google and Discord as the sign-in's tests meet them (HOR-7092): each provider's consent page, token endpoint and (for
// Discord) user, standing in on the test server's network (fakes.ts). The token endpoints hold OAuth's rules: a code
// once, for its client, its redirect and the PKCE verifier whose S256 challenge the start sent. Google signs its ID
// tokens with a key of its own, published at its keys URL.

import { base64Url, randomToken, sha256Url } from '../src/crypto.ts';
import { ENDPOINTS, type Provider } from '../src/providers.ts';
import type { testServer } from './fakes.ts';

type Server = ReturnType<typeof testServer>;

/** A provider's user as the test makes it. */
export interface FakeUser {
  subject: string;
  email?: string;
  verified?: boolean;
}

/** What a test may spoil in Google's ID token. */
export interface Spoil {
  nonce?: string;
  aud?: string;
  iss?: string;
  exp?: number;
  /** Signed by another key under Google's kid. */
  forged?: boolean;
}

const encoder = new TextEncoder();
const keyPair = (): Promise<CryptoKeyPair> =>
  crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']) as Promise<CryptoKeyPair>;
/** Google's key, one for the whole run: the Worker keeps the keys it read (providers.ts). */
const google = keyPair();
const forger = keyPair();
const KID = 'test-key-1';

async function idToken(claims: Record<string, unknown>, forged = false): Promise<string> {
  const part = (value: unknown) => base64Url(encoder.encode(JSON.stringify(value)));
  const head = `${part({ alg: 'RS256', kid: KID, typ: 'JWT' })}.${part(claims)}`;
  const key = (await (forged ? forger : google)).privateKey;
  return `${head}.${base64Url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(head))))}`;
}

const form = (init: RequestInit) => new URLSearchParams(String(init.body ?? ''));

/** Both providers on the server's network, and a test's way through their consent pages. */
export function fakeProviders(server: Server) {
  const codes = new Map<string, { provider: Provider; user: FakeUser; challenge: string; redirect: string; client: string; nonce: string; spoil: Spoil }>();
  const tokens = new Map<string, FakeUser>();
  const exchanged: { provider: Provider; verifier: string | null }[] = [];

  server.network.push(async (url, init) => {
    const path = url.split('?')[0];
    if (path === ENDPOINTS.google.keys) {
      const jwk = await crypto.subtle.exportKey('jwk', (await google).publicKey);
      return Response.json({ keys: [{ ...jwk, kid: KID, alg: 'RS256', use: 'sig' }] });
    }
    const provider = path === ENDPOINTS.google.token ? 'google' : path === ENDPOINTS.discord.token ? 'discord' : null;
    if (provider) {
      const body = form(init);
      const code = body.get('code') ?? '';
      const held = codes.get(code);
      codes.delete(code);
      exchanged.push({ provider, verifier: body.get('code_verifier') });
      const secret = provider === 'google' ? server.env.GOOGLE_CLIENT_SECRET : server.env.DISCORD_CLIENT_SECRET;
      const verifier = body.get('code_verifier');
      if (
        !held ||
        held.provider !== provider ||
        body.get('grant_type') !== 'authorization_code' ||
        body.get('client_id') !== held.client ||
        body.get('client_secret') !== secret ||
        body.get('redirect_uri') !== held.redirect ||
        !verifier ||
        (await sha256Url(verifier)) !== held.challenge
      ) {
        return Response.json({ error: 'invalid_grant' }, { status: 400 });
      }
      if (provider === 'discord') {
        const token = randomToken(24);
        tokens.set(token, held.user);
        return Response.json({ access_token: token, token_type: 'Bearer', scope: 'identify email' });
      }
      const seconds = Math.floor(server.now / 1000);
      const claims = {
        iss: held.spoil.iss ?? 'https://accounts.google.com',
        aud: held.spoil.aud ?? held.client,
        azp: held.client,
        sub: held.user.subject,
        iat: seconds,
        exp: held.spoil.exp ?? seconds + 3600,
        nonce: held.spoil.nonce ?? held.nonce,
        ...(held.user.email && { email: held.user.email, email_verified: held.user.verified ?? false }),
      };
      return Response.json({ id_token: await idToken(claims, held.spoil.forged), access_token: 'unused', token_type: 'Bearer' });
    }
    if (path === ENDPOINTS.discord.user) {
      const user = tokens.get((new Headers(init.headers).get('authorization') ?? '').replace(/^Bearer /, ''));
      if (!user) return Response.json({ message: '401: Unauthorized' }, { status: 401 });
      return Response.json({ id: user.subject, username: 'someone', ...(user.email && { email: user.email, verified: user.verified ?? false }) });
    }
    return null;
  });

  return {
    exchanged,
    /**
     * The provider's consent page, the user saying yes: a code for the start's redirect. Answers the callback's path
     * and query, as the browser would be sent to it.
     */
    consent(location: string, user: FakeUser, spoil: Spoil = {}): string {
      const url = new URL(location);
      const provider: Provider = url.origin === new URL(ENDPOINTS.google.authorize).origin ? 'google' : 'discord';
      const p = url.searchParams;
      if (p.get('response_type') !== 'code' || p.get('code_challenge_method') !== 'S256') throw new Error('not a PKCE code flow');
      const code = randomToken(20);
      codes.set(code, { provider, user, challenge: p.get('code_challenge')!, redirect: p.get('redirect_uri')!, client: p.get('client_id')!, nonce: p.get('nonce') ?? '', spoil });
      const back = new URL(p.get('redirect_uri')!);
      back.searchParams.set('code', code);
      back.searchParams.set('state', p.get('state')!);
      return `${back.pathname}${back.search}`;
    },
    /** The user said no. */
    refuse(location: string): string {
      const p = new URL(location).searchParams;
      const back = new URL(p.get('redirect_uri')!);
      back.searchParams.set('error', 'access_denied');
      back.searchParams.set('state', p.get('state')!);
      return `${back.pathname}${back.search}`;
    },
  };
}

/** A start, as the game sends the browser to it: the verifier the game keeps, the start's answer and its cookie. */
export async function startWith(server: Server, provider: Provider, to = 'http://localhost:5173/', options: { cookie?: string; ip?: string } = {}) {
  const verifier = randomToken(32);
  const query = new URLSearchParams({ to, app: await sha256Url(verifier) });
  const answer = await server.call('GET', `/auth/${provider}/start?${query}`, { headers: options.cookie ? { cookie: options.cookie } : {}, ip: options.ip });
  return { verifier, answer, location: answer.headers.get('location') ?? '', cookie: (answer.headers.get('set-cookie') ?? '').split(';')[0] };
}

/** The handoff's code (or why it didn't finish) in where the callback sent the browser back to. */
export function handedBack(location: string): { code?: string; error?: string } {
  const url = new URL(location);
  const hash = new URLSearchParams(url.hash.slice(1));
  return {
    ...((hash.get('d2s-signin') ?? url.searchParams.get('code')) && { code: hash.get('d2s-signin') ?? url.searchParams.get('code')! }),
    ...((hash.get('d2s-signin-error') ?? url.searchParams.get('error')) && { error: hash.get('d2s-signin-error') ?? url.searchParams.get('error')! }),
  };
}

/** A whole sign-in: start, consent, callback and handoff. */
export async function signInWith(server: Server, providers: ReturnType<typeof fakeProviders>, provider: Provider, user: FakeUser, options: { to?: string; session?: 'bearer'; spoil?: Spoil } = {}) {
  const start = await startWith(server, provider, options.to);
  const callback = await server.call('GET', providers.consent(start.location, user, options.spoil), { headers: { cookie: start.cookie } });
  const back = handedBack(callback.headers.get('location') ?? '');
  if (!back.code) return { back, status: callback.status, body: null as null | Record<string, any>, cookie: '' };
  const answer = await server.call('POST', '/v1/auth/handoff', { body: { code: back.code, verifier: start.verifier, ...(options.session && { session: options.session }) } });
  return { back, status: answer.status, body: (await answer.json()) as Record<string, any>, cookie: (answer.headers.get('set-cookie') ?? '').split(';')[0] };
}
