// Sign-in with Google or Discord (HOR-7092; the design, section 2), outside /v1/ since a browser's redirect carries no
// build. OAuth 2's authorization code with PKCE, three steps:
//
// 1. **GET /auth/<provider>/start?to=<where>&app=<challenge>**: the game sends the browser here. `to` is where the game
//    waits: a page of an allowed origin (the website, a dev server), or `desktop:<port>`, the desktop app's loopback
//    server on 127.0.0.1. `app` is the base64url SHA-256 of a verifier the game keeps (the page in sessionStorage, the
//    app in memory). The server keeps the sign-in (its state's hash, the browser's cookie's hash, PKCE's verifier and
//    Google's nonce) for 10 minutes, sets the browser's cookie and sends it on to the provider.
// 2. **GET /auth/<provider>/callback?state=&code=**: the provider sends the browser back. The state is used once and
//    must come back to the browser that started it (its cookie); the code is exchanged with PKCE's verifier, and
//    Google's ID token checked or Discord's user read (providers.ts). The account is found by the identity, or by a
//    verified email's HMAC, or made (accounts.ts accountForIdentity). The browser goes back to the game with a one-time
//    code: the page's URL with `#d2s-signin=<code>`, or the app's `http://127.0.0.1:<port>/d2s-signin?code=<code>`.
//    Anything wrong sends it back with `d2s-signin-error=<why>` (`?error=` to the app) instead, or, before the state is
//    known, shows a short page.
// 3. **POST /v1/auth/handoff `{ code, verifier, session? }`**: the game trades the code, with the verifier whose hash it
//    started with, for a session, as an email code's check does (session.ts signedInAnswer). Once, within 2 minutes.
//
// The limits per network address are the email codes' own (limits.ts): a callback and a handoff count as a code
// checked; a start counts against none (HOR-7484), the provider being its gate.

import { accountById, accountForIdentity, mayPlay, publicAccount } from './accounts.ts';
import { addressHash, cleanAddress, foldAddress, network48Hash, networkHash } from './addresses.ts';
import { randomToken, sameText, sha256Hex, sha256Url } from './crypto.ts';
import { smokeCall } from './emailCode.ts';
import type { Env } from './env.ts';
import { ApiError } from './http.ts';
import { HOUR, LIMITS, MINUTE, take, type Limit } from './limits.ts';
import { authorizeUrl, clientOf, providerUser, type Provider } from './providers.ts';
import { sessionKind, signedInAnswer } from './session.ts';

/** How long a sign-in may take at the provider, and a finished one may wait for the game. */
export const START_MS = 10 * MINUTE;
export const HANDOFF_MS = 2 * MINUTE;
/** The browser's mark: binds a sign-in's callback to the browser that started it. `__Host-`: this host alone. */
export const BROWSER_COOKIE = '__Host-d2s-signin';

/** Why a sign-in went back to the game unfinished, as the game says it (frontend/onlineScreen.ts). */
export type SignInError = 'cancelled' | 'failed' | 'banned' | 'unavailable';

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER = /^[A-Za-z0-9_-]{43,128}$/;

/** Where the game waits, as kept: `web:<origin and path>` of an allowed origin, or `desktop:<port>`; null otherwise. */
export function targetOf(raw: unknown, env: Env): string | null {
  if (typeof raw !== 'string' || raw.length > 512) return null;
  const desktop = /^desktop:(\d{4,5})$/.exec(raw);
  if (desktop) {
    const port = Number(desktop[1]);
    return port >= 1024 && port <= 65535 ? `desktop:${port}` : null;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.username || url.password || !env.ALLOWED_ORIGINS.split(',').some((allowed) => allowed.trim() === url.origin)) return null;
  return `web:${url.origin}${url.pathname}`;
}

/** The URL the browser goes back to the game by, with the code or why it didn't finish. */
export function backTo(target: string, answer: { code: string } | { error: SignInError }): string {
  if (target.startsWith('desktop:')) {
    const url = new URL(`http://127.0.0.1:${target.slice('desktop:'.length)}/d2s-signin`);
    if ('code' in answer) url.searchParams.set('code', answer.code);
    else url.searchParams.set('error', answer.error);
    return url.href;
  }
  return `${target.slice('web:'.length)}#${'code' in answer ? `d2s-signin=${answer.code}` : `d2s-signin-error=${answer.error}`}`;
}

const redirect = (location: string, headers: Record<string, string> = {}) =>
  new Response(null, { status: 302, headers: { location, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', ...headers } });

/** A short page in both languages, where the browser can't be sent back to the game. */
export function signInPage(status: number, english: string, korean: string): Response {
  const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>D2 Survivors</title>
<style>html,body{margin:0;min-height:100%;background:#000;color:#c7b377;font:16px/1.5 Georgia,serif}main{max-width:32em;margin:15vh auto;padding:0 16px}p{margin:0 0 1em}</style></head>
<body><main><p>${escape(english)}</p><p lang="ko">${escape(korean)}</p></main></body></html>`;
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' } });
}

const STALE = () =>
  signInPage(
    400,
    "This sign-in isn't one the server started, or it took longer than 10 minutes. Go back to the game and try again.",
    '서버가 시작한 로그인이 아니거나 10분이 지났습니다. 게임으로 돌아가 다시 시도하세요.',
  );

function browserMark(request: Request): string | null {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [name, value] = part.trim().split('=');
    if (name === BROWSER_COOKIE && value && TOKEN.test(value)) return value;
  }
  return null;
}

/**
 * The limits a callback or a handoff counts against: the email codes' checks per network address (and IPv6 /48); none
 * with staging's smoke key. A start counts against none (HOR-7484): the provider is its gate, and the codes' sends it
 * shared refused a roomful of players behind one address.
 */
async function count(request: Request, env: Env, now: number): Promise<void> {
  if (smokeCall(request, env)) return;
  const wide = network48Hash(env, request);
  const limits: Limit[] = [{ key: `check:n:${await networkHash(env, request)}`, most: LIMITS.checksPerNetworkHour, windowMs: HOUR }];
  if (wide) limits.push({ key: `check:n48:${await wide}`, most: LIMITS.checksPerNetwork48Hour, windowMs: HOUR });
  await take(env.DB, limits, now);
}

/** The callback the provider sends the browser back to: this host's own, as each app has it registered. */
const callbackUrl = (request: Request, provider: Provider) => `${new URL(request.url).origin}/auth/${provider}/callback`;

/** GET /auth/<provider>/start: the sign-in kept, the browser marked and sent on to the provider. */
export async function startSignIn(request: Request, env: Env, provider: Provider, now: number): Promise<Response> {
  const client = clientOf(env, provider);
  if (!client) throw new ApiError(404, 'not_found', 'No such call.');
  const params = new URL(request.url).searchParams;
  const target = targetOf(params.get('to'), env);
  const app = params.get('app') ?? '';
  if (!target || !TOKEN.test(app)) {
    return signInPage(400, "This sign-in didn't come from the game. Go back to the game and try again.", '게임에서 시작한 로그인이 아닙니다. 게임으로 돌아가 다시 시도하세요.');
  }
  const state = randomToken(32);
  const verifier = randomToken(48);
  const nonce = randomToken(16);
  const mark = browserMark(request) ?? randomToken(32);
  await env.DB.prepare('INSERT INTO oauth_starts (id, provider, browser, verifier, nonce, target, app, expires) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)')
    .bind(await sha256Hex(state), provider, await sha256Hex(mark), verifier, nonce, target, app, now + START_MS)
    .run();
  return redirect(authorizeUrl(provider, client.id, callbackUrl(request, provider), state, await sha256Url(verifier), nonce), {
    'set-cookie': `${BROWSER_COOKIE}=${mark}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${START_MS / 1000}`,
  });
}

interface Started {
  provider: string;
  browser: string;
  verifier: string;
  nonce: string;
  target: string;
  app: string;
  expires: number;
}

/** GET /auth/<provider>/callback: the provider's answer checked, the account found or made, a code back to the game. */
export async function finishSignIn(request: Request, env: Env, provider: Provider, now: number): Promise<Response> {
  const client = clientOf(env, provider);
  if (!client) throw new ApiError(404, 'not_found', 'No such call.');
  try {
    await count(request, env, now);
  } catch (error) {
    if (error instanceof ApiError && error.code === 'rate_limited') return signInPage(429, 'Too many tries. Wait a while, then try again.', '시도가 너무 많습니다. 잠시 후 다시 시도하세요.');
    throw error;
  }
  const params = new URL(request.url).searchParams;
  const state = params.get('state') ?? '';
  if (!TOKEN.test(state)) return STALE();
  // Used once, whatever comes of it.
  const started = await env.DB.prepare('DELETE FROM oauth_starts WHERE id = ?1 AND provider = ?2 RETURNING *').bind(await sha256Hex(state), provider).first<Started>();
  if (!started || started.expires <= now) return STALE();
  const mark = browserMark(request);
  if (!mark || !sameText(await sha256Hex(mark), started.browser)) {
    return signInPage(403, 'This sign-in was started in another browser. Go back to the game and try again.', '다른 브라우저에서 시작한 로그인입니다. 게임으로 돌아가 다시 시도하세요.');
  }
  const back = (answer: { code: string } | { error: SignInError }) => redirect(backTo(started.target, answer));
  if (params.get('error')) return back({ error: params.get('error') === 'access_denied' ? 'cancelled' : 'failed' });
  const code = params.get('code');
  if (!code || code.length > 2048) return back({ error: 'failed' });

  let user;
  try {
    user = await providerUser(provider, client, code, started.verifier, callbackUrl(request, provider), started.nonce, now);
  } catch (error) {
    console.warn(`[signin] ${provider}: ${error instanceof Error ? error.message : String(error)}`);
    return back({ error: 'failed' });
  }
  const email = user.email ? cleanAddress(user.email) : null;
  let found;
  try {
    found = await accountForIdentity(env, provider, user.subject, email ? await addressHash(env, email) : null, now, email ? await addressHash(env, foldAddress(email)) : null);
  } catch (error) {
    // A new account from sign-in ids a banned account left on the deny list (HOR-7469): as a banned account's.
    if (error instanceof ApiError && error.code === 'banned') return back({ error: 'banned' });
    throw error;
  }
  const { account, created } = found;
  if (account.state === 'banned') return back({ error: 'banned' });
  const handoff = randomToken(32);
  await env.DB.prepare('INSERT INTO oauth_handoffs (id, account, created, app, expires) VALUES (?1, ?2, ?3, ?4, ?5)')
    .bind(await sha256Hex(handoff), account.id, created ? 1 : 0, started.app, now + HANDOFF_MS)
    .run();
  return back({ code: handoff });
}

/** POST /v1/auth/handoff `{ code, verifier, session? }`: a finished sign-in's code traded for a session, once. */
export async function takeHandoff(request: Request, env: Env, body: Record<string, unknown>, now: number): Promise<Response> {
  const kind = sessionKind(body.session);
  const { code, verifier } = body;
  if (typeof code !== 'string' || !TOKEN.test(code) || typeof verifier !== 'string' || !VERIFIER.test(verifier)) {
    throw new ApiError(400, 'bad_handoff', 'code and verifier are what the sign-in gave and kept.');
  }
  await count(request, env, now);
  const gone = new ApiError(401, 'no_handoff', 'This sign-in ran out or was used. Sign in again.');
  // Used once, the right verifier or not.
  const row = await env.DB.prepare('DELETE FROM oauth_handoffs WHERE id = ?1 RETURNING account, created, app, expires')
    .bind(await sha256Hex(code))
    .first<{ account: string; created: number; app: string; expires: number }>();
  if (!row || row.expires <= now || !sameText(await sha256Url(verifier), row.app)) throw gone;
  const account = await accountById(env, row.account);
  if (!account) throw gone;
  mayPlay(account);
  return signedInAnswer(env, account, publicAccount(account, env), row.created === 1, kind, now);
}
