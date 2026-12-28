// Sessions (HOR-7087), whatever signed the player in: an email code, Google or Discord (HOR-7092). A session is a
// signed token: in an HTTP-only cookie on the website, or as a bearer token for the desktop app, which asks for one.
// D1 keeps the SHA-256 of its token, never the token.
//
// - **`s2` tokens** (HOR-7592: D1's per-call session read was 84% of its work at 5,000 players): `s2.<account>.<until>.
//   <random>.<sig>`, signed with SESSION_KEY. `until` is an outer limit, a year from the sign-in (OUTER_MS); the Worker
//   checks the signature and it with no D1 call (`playingSession`), and the account's two objects (account.ts, one a
//   mode) each hold the session and its sliding 30 days (SESSION_MS, renewed as D1's was), the account's state and,
//   once it's deleted, a mark: a playing call (a save's, a run's, the door, /v1/me) is checked in the object it reaches.
//   D1 keeps `sessions` as the directory: deletion, the hourly sweep, and the calls that read the account's row anyway
//   (sign-out, DELETE ACCOUNT, the name, the claim), which check it there as before (`requireSession`).
// - **Sign-in** writes the session to D1 and to both objects (`startSession`), tried again, and fails rather than hand
//   out a token an object would refuse. **Revoking** (sign-out, deletion, a ban, unban or wave) goes to one object,
//   which gives it to its sibling (`revoke`), and keeps it for its alarm where that fails, till the sibling has it; the
//   call still fails then, and can be tried again.
// - **`s1` tokens** (before HOR-7592), `s1.<random>.<sig>`, keep the D1 path everywhere until they run out.
// - **The setting** (`SESSIONS_IN_OBJECTS`, `sessionsInObjects`): "on" signs in with `s2` and checks an `s2` session in
//   its object. Off (the default), sign-in hands out `s1` as before HOR-7592 and writes no object, and an `s2` token from
//   a time it was on is checked in D1 (`requireSession`), its directory, so turning it off undoes it at once. Every
//   revocation still reaches the objects whatever the setting, so a session they hold never outlives one, on again.

import { hmacHex, randomToken, sameText, sha256Hex } from './crypto.ts';
import { askAccount, type AccountCall } from './account.ts';
import type { Account } from './accounts.ts';
import { MODES, type Env } from './env.ts';
import { ApiError, allowedOrigin, json } from './http.ts';
import { DAY } from './limits.ts';

export const SESSION_MS = 30 * DAY;
/**
 * A session used is renewed to SESSION_MS from now once a day at most (HOR-7484): with a fixed 30 days from the sign-in,
 * one ran out mid-run, its batches answered 401, and a Hardcore hero was locked by the server's silence.
 */
export const RENEW_AFTER_MS = DAY;
/** `__Host-`: Secure, Path=/ and no Domain, so only the API's own host ever gets it. */
export const COOKIE = '__Host-d2s-session';

/** The tokens' kinds, and a signature's length in hex. */
const S1 = 's1.';
const S2 = 's2.';
const SIG = 32;
/** An `s2` token's outer limit: a year from its sign-in (HOR-7592, option C), the sliding 30 days held inside it. */
export const OUTER_MS = 365 * DAY;
/** An account id as accounts.ts makes it (`a` and 16 random bytes in base64url), as an `s2` token names it. */
const ACCOUNT_ID = /^a[A-Za-z0-9_-]{8,40}$/;
/** How many times a sign-in tries each object before it fails (HOR-7592: never a token an object doesn't hold). */
export const OBJECT_TRIES = 3;

/**
 * Whether sessions are checked in the account's objects (HOR-7592): SESSIONS_IN_OBJECTS "on". Off by default, so the lead
 * turns it on with a staging load test (deploy/online.md, "The load test").
 */
export const sessionsInObjects = (env: Pick<Env, 'SESSIONS_IN_OBJECTS'>) => (env.SESSIONS_IN_OBJECTS ?? '').trim().toLowerCase() === 'on';

const sign = async (env: Env, token: string) => (await hmacHex(env.SESSION_KEY, `session:${token}`)).slice(0, SIG);

/** An account call for either mode: `mode` is added for each. */
type BothModes = AccountCall extends infer C ? (C extends AccountCall ? Omit<C, 'mode'> : never) : never;

/**
 * `call` to both of the account's objects (Softcore's and Hardcore's), each tried `tries` times: an error unless both
 * answered 2xx. Sign-in's write and every revocation's (HOR-7592), so none lands in one object alone and stays so.
 */
export async function tellObjects(env: Env, call: BothModes, tries = 1): Promise<void> {
  for (const mode of MODES) {
    for (let left = tries; ; left--) {
      const answer = await askAccount(env, { ...call, mode } as AccountCall).catch((error: unknown) => ({ ok: false, status: String(error) }));
      if (answer.ok) break;
      if (left <= 1) throw new Error(`account object ${mode} answered ${answer.status} to ${call.op}`);
    }
  }
}

/**
 * A revocation told to the account's objects (HOR-7592): to the Softcore object, which takes it and gives it to the
 * Hardcore one, or where the Softcore one can't be reached, the other way round (account.ts passOn). Where the first
 * took it and its sibling didn't, the first keeps it and gives it again on its alarm till the sibling has it; the call
 * still fails, so it can be tried again. Neither taking it (each tried OBJECT_TRIES times) fails it too.
 */
export async function revoke(env: Env, call: BothModes): Promise<void> {
  for (const mode of MODES) {
    const passOn = MODES.find((m) => m !== mode)!;
    for (let left = OBJECT_TRIES; left > 0; left--) {
      const answer = await askAccount(env, { ...call, mode, passOn } as AccountCall).catch(() => null);
      if (answer?.ok) return;
      if (answer?.status === 502) throw new Error(`account object ${passOn} didn't take ${call.op}: ${mode}'s alarm gives it again`);
    }
  }
  throw new Error(`neither account object took ${call.op}`);
}

/**
 * The account's state told to both of its objects (HOR-7592): a moderator's ban, unban, hide or show, or a wave's ban,
 * with `version`, D1's `auth_v` as the UPDATE that set it left it, so a sign-in that read the state before that write
 * never undoes it, whichever started first (account.ts keepState). Either object still refusing after OBJECT_TRIES fails
 * the call, which can be tried again: D1 says it already, and this tells them again.
 */
export async function tellState(env: Env, account: Pick<Account, 'id' | 'created'>, state: Account['state'], version: number, now: number): Promise<void> {
  await revoke(env, { op: 'setState', state, at: version, now, account: { id: account.id, created: account.created } });
}

/**
 * The account's admission to online beta play (invites.ts, HOR-7814) told to both of its objects, as `tellState`: a code
 * redeemed (`admitted`, when) or revoked (null), with D1's version after it. Where the invite gate is on (staging's),
 * the objects refuse an account not admitted, as `signedIn` does in D1.
 */
export async function tellAdmitted(env: Env, account: Pick<Account, 'id' | 'created'>, admitted: number | null, version: number, now: number): Promise<void> {
  await revoke(env, { op: 'setAdmitted', admitted, at: version, now, account: { id: account.id, created: account.created } });
}

/**
 * Starts a session for `account`: its token and when its sliding 30 days end. With the setting off, `s1.<random>.
 * <signature>`, written to D1 alone, as before HOR-7592. On, `s2.<account>.<until>.<random>.<signature>`: written to D1's
 * directory, then to both objects with the account's state and admission and the version they were read at (`auth_v`); an object that still refuses
 * after OBJECT_TRIES takes the directory's row back with it and fails the sign-in.
 */
export async function startSession(env: Env, account: Pick<Account, 'id' | 'created' | 'state'> & Partial<Pick<Account, 'admitted' | 'auth_v'>>, now: number): Promise<{ token: string; expires: number }> {
  const objects = sessionsInObjects(env);
  const token = objects ? `${S2}${account.id}.${now + OUTER_MS}.${randomToken(32)}` : `${S1}${randomToken(32)}`;
  const expires = now + SESSION_MS;
  const id = await sha256Hex(token);
  await env.DB.prepare('INSERT INTO sessions (id, account, created, expires) VALUES (?1, ?2, ?3, ?4)').bind(id, account.id, now, expires).run();
  if (!objects) return { token: `${token}.${await sign(env, token)}`, expires };
  const who = { id: account.id, created: account.created };
  try {
    // With the version the state and admission were read at (`auth_v`): a ban written after that read wins (keepState).
    await tellObjects(env, { op: 'sessionAdd', session: { id, expires }, state: account.state, admitted: account.admitted ?? null, at: account.auth_v ?? 0, now, account: who }, OBJECT_TRIES);
  } catch (error) {
    // No token goes out: the directory's row back, and the object that took it told to forget it (best effort: with no
    // token it can never be used, and its 30 days end it).
    await env.DB.prepare('DELETE FROM sessions WHERE id = ?1').bind(id).run();
    await tellObjects(env, { op: 'sessionEnd', session: id, account: who }).catch(() => undefined);
    throw error;
  }
  return { token: `${token}.${await sign(env, token)}`, expires };
}

/** Checks a sign-in's `session` field: "cookie" (or none) or "bearer". */
export function sessionKind(value: unknown): 'cookie' | 'bearer' {
  if (value !== undefined && value !== 'cookie' && value !== 'bearer') throw new ApiError(400, 'bad_session', 'session is "cookie" or "bearer".');
  return value === 'bearer' ? 'bearer' : 'cookie';
}

/**
 * The answer every sign-in ends with, whatever its kind: a new session for the account, as an HTTP-only cookie, and as
 * a bearer token in the body too when `kind` is "bearer" (the desktop app, or a page of another site). `extra`: what a
 * sign-in says beside (the beta's live sign-in's `fresh`, liveSignIn.ts).
 */
export async function signedInAnswer(env: Env, account: Pick<Account, 'id' | 'created' | 'state'> & Partial<Pick<Account, 'admitted' | 'auth_v'>>, shown: unknown, created: boolean, kind: 'cookie' | 'bearer', now: number, extra: Record<string, unknown> = {}): Promise<Response> {
  const session = await startSession(env, account, now);
  return json(
    200,
    { account: shown, created, ...extra, session: { expires: session.expires, ...(kind === 'bearer' ? { token: session.token } : {}) } },
    { 'set-cookie': sessionCookie(session.token, session.expires, now) },
  );
}

export function sessionCookie(token: string, expires: number, now: number) {
  return `${COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${Math.floor((expires - now) / 1000)}`;
}

export const clearedCookie = () => `${COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`;

/** The token a call carries, and how: a bearer token first, else the cookie. */
function carried(request: Request): { token: string; via: 'bearer' | 'cookie' } | null {
  const bearer = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '');
  if (bearer) return { token: bearer[1], via: 'bearer' };
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name === COOKIE && value.length) return { token: value.join('='), via: 'cookie' };
  }
  return null;
}

export interface Session {
  id: string;
  account: string;
  via: 'bearer' | 'cookie';
  /** The token's kind: an `s2` one may be held by the account's objects (HOR-7592). */
  kind: 's1' | 's2';
  /** The account's row, read with the session (HOR-7539); null where it's gone. */
  row: Account | null;
}

const unauthorized = () => new ApiError(401, 'unauthorized', 'Sign in first.');

/**
 * The call's token checked as far as it can be without a lookup: carried, its signature right, an `s2` token's account
 * well formed and its outer limit not reached, and with the cookie, a call that changes anything from an allowed origin
 * (the website), so another site can't make a signed-in browser sign out or delete its account. A 401 or 403 otherwise.
 */
async function checkedToken(request: Request, env: Env, now: number) {
  const found = carried(request);
  if (!found) throw unauthorized();
  const dot = found.token.lastIndexOf('.');
  const token = found.token.slice(0, dot);
  if (dot < 0 || !(token.startsWith(S1) || token.startsWith(S2)) || !sameText(found.token.slice(dot + 1), await sign(env, token))) throw unauthorized();
  let account: string | null = null;
  if (token.startsWith(S2)) {
    const [, named, until, random, extra] = token.split('.');
    if (!ACCOUNT_ID.test(named ?? '') || !/^\d{1,16}$/.test(until ?? '') || !random || extra !== undefined || Number(until) <= now) throw unauthorized();
    account = named;
  }
  if (found.via === 'cookie' && request.method !== 'GET' && !allowedOrigin(request, env)) {
    throw new ApiError(403, 'forbidden_origin', 'This call comes from a page the API does not serve.');
  }
  return { ...found, body: token, account };
}

/** A playing call's `s2` session (HOR-7592), checked with no D1 call: its object checks the rest. */
export interface PlayingSession {
  /** The session's id, the SHA-256 of its token less the signature, as D1 and the objects keep it. */
  id: string;
  account: string;
  via: 'bearer' | 'cookie';
  /** The token as carried, for a cookie renewed by its object. */
  token: string;
}

/**
 * A playing call's session where it's an `s2` one and the setting is on (HOR-7592): its signature, account and outer
 * limit checked, no D1 call; its object checks it holds the session, its sliding 30 days, a ban, the invite gate and a
 * deletion. Null for an `s1` token, or any with the setting off, which take `requireSession`. A 401 for a forged,
 * tampered or run-out token, as `requireSession` answers it.
 */
export async function playingSession(request: Request, env: Env, now: number): Promise<PlayingSession | null> {
  if (!sessionsInObjects(env)) return null;
  const found = await checkedToken(request, env, now);
  if (!found.account) return null;
  return { id: await sha256Hex(found.body), account: found.account, via: found.via, token: found.token };
}

/** An `s2` cookie session its object renewed (account.ts): its new cookie goes with the call's answer (index.ts). */
export function renewedCookie(request: Request, session: PlayingSession, expires: number, now: number) {
  if (session.via === 'cookie') renewals.set(request, sessionCookie(session.token, expires, now));
}

/**
 * The call's session in D1, or a 401: an `s1` token's on every call, an `s2` token's for the calls that read the
 * account's row anyway (sign-out, DELETE ACCOUNT, the name, the claim). A forged or garbled token is refused on its
 * signature, before any lookup (`checkedToken`).
 */
export async function requireSession(request: Request, env: Env, now: number): Promise<Session> {
  const found = await checkedToken(request, env, now);
  const token = found.body;
  const id = await sha256Hex(token);
  // With its account in the same statement (HOR-7539): a session read and an account read on every call were most of
  // D1's statements, and one database takes so many a second.
  const row = await env.DB.prepare('SELECT s.account AS session_account, s.expires AS session_expires, a.* FROM sessions s LEFT JOIN accounts a ON a.id = s.account WHERE s.id = ?1 AND s.expires > ?2')
    .bind(id, now)
    .first<Partial<Account> & { session_account: string; session_expires: number }>();
  // An `s2` token names its account: a directory row of another's is no session of it.
  if (!row || (found.account && row.session_account !== found.account)) throw unauthorized();
  const { session_account: account, session_expires: expires, ...rest } = row;
  // Renewed as it's used: its end SESSION_MS from now, the cookie with it (`renewal`).
  // A renewal that can't be written (D1 refusing writes, HOR-7725) leaves the call answered and the session as it was,
  // a later call renewing it: the session read is what the call needs, and a run's batches failed on it.
  if (expires - now < SESSION_MS - RENEW_AFTER_MS) {
    const renewed = now + SESSION_MS;
    let written = true;
    try {
      await env.DB.prepare('UPDATE sessions SET expires = ?1 WHERE id = ?2').bind(renewed, id).run();
    } catch (error) {
      written = false;
      console.warn(`[session] not renewed: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (written && found.via === 'cookie') renewals.set(request, sessionCookie(found.token, renewed, now));
  }
  return { id, account, via: found.via, kind: found.account ? 's2' : 's1', row: rest.id ? (rest as Account) : null };
}

/** A cookie session renewed by a call, its new cookie by the call's request: the answer carries it (index.ts handle). */
const renewals = new WeakMap<Request, string>();

/** The renewed session's cookie for `request`'s answer, if its session was renewed. */
export function renewal(request: Request): string | undefined {
  return renewals.get(request);
}

/**
 * Ends one session: an `s2` one in both of the account's objects first (HOR-7592), whatever the setting, then in D1.
 * Either object failing fails it before D1's row goes, so the sign-out can be tried again with the same session, and
 * none is left working in one object. An `s1` one no object holds: D1 alone, as before.
 */
export async function endSession(env: Env, session: Pick<Session, 'id' | 'account' | 'kind'>, now = Date.now()): Promise<void> {
  if (session.kind === 's2') await revoke(env, { op: 'sessionEnd', session: session.id, now, account: { id: session.account, created: 0 } });
  await env.DB.prepare('DELETE FROM sessions WHERE id = ?1').bind(session.id).run();
}
