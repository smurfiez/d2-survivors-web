// Sign-in by a code sent by email (HOR-7087; the design, section 2): the player sends an address and gets a 6-digit
// code that works for 10 minutes, then sends it back and gets a session. No password anywhere. Guarded by Turnstile on
// the request, limits per address and per network address, a code that dies after 5 wrong tries, and an address
// locked for the hour after 10 from one network address: that network's alone, so a stranger's wrong codes never lock
// out the player signing in from theirs (HOR-7469). Each code is its request's attempt's (HOR-7484): the check names the
// attempts the game was answered, so a stranger's guesses never reach a code it was sent.

import { cleanName } from '../../src/leaderboard/name.ts';
import { accountForAddress, mayPlay, publicAccount } from './accounts.ts';
import { addressHash, cleanAddress, foldAddress, network48Hash, networkHash } from './addresses.ts';
import { hmacHex, randomToken, sameText, sixDigits } from './crypto.ts';
import { smokeEnv, type Env } from './env.ts';
import { ApiError, json } from './http.ts';
import { HOUR, DAY, LIMITS, bump, secondsLeft, take, type Limit } from './limits.ts';
import { sendCode, type Lang } from './mail.ts';
import { sessionKind, signedInAnswer } from './session.ts';
import { passesTurnstile } from './turnstile.ts';

/**
 * Whether the call carries staging's smoke key (X-D2S-Smoke). Only on staging (smokeEnv), and only
 * with SMOKE_KEY set: it skips Turnstile and the network address's limits, and for SMOKE_ADDRESS alone, sends nothing
 * and answers the code.
 */
export function smokeCall(request: Request, env: Env) {
  const key = request.headers.get('x-d2s-smoke');
  return smokeEnv(env) && !!env.SMOKE_KEY && !!key && sameText(key, env.SMOKE_KEY);
}

/**
 * Whether the call is staging's smoke playing past an online update's shut (HOR-7716): the smoke key in
 * X-D2S-Past-Shut, which the smoke sends on every call (online/smoke.ts), or in X-D2S-Smoke. index.ts lets it past the
 * shut and the refused start only while an update holds online play, so the update's checks run before players are let
 * back in. Staging's alone.
 */
export function pastShutCall(request: Request, env: Env) {
  const key = request.headers.get('x-d2s-past-shut');
  return smokeCall(request, env) || (smokeEnv(env) && !!env.SMOKE_KEY && !!key && sameText(key, env.SMOKE_KEY));
}

/** The load test's accounts (HOR-7539): SMOKE_ADDRESS with a `+load<n>` tag, `smoke+load17@d2survivors.example`. */
const LOAD_TAG = /^\+load\d{1,6}$/;

/**
 * Whether `address` is one the smoke key is answered the code for, rather than sent it: SMOKE_ADDRESS, or one of the
 * load test's (HOR-7539: many accounts, each its own save and runs, from one machine). Staging's alone: smokeCall.
 */
export function smokeAddress(env: Env, address: string): boolean {
  const smoke = cleanAddress(env.SMOKE_ADDRESS);
  if (!smoke || !smokeEnv(env)) return false;
  if (address === smoke) return true;
  const at = smoke.lastIndexOf('@');
  const local = smoke.slice(0, at);
  return address.endsWith(smoke.slice(at)) && address.startsWith(local) && LOAD_TAG.test(address.slice(local.length, address.length - (smoke.length - at)));
}

/**
 * Whether the call is the load test's (HOR-7539): the smoke key with `X-D2S-Load: 1`. Its runs are marked so no replay
 * is asked for them (runs.ts `load`): their game data is made up, and thousands of runs would only fill the queue.
 */
export function loadCall(request: Request, env: Env) {
  return smokeCall(request, env) && request.headers.get('x-d2s-load') === '1';
}

function addressOf(body: Record<string, unknown>) {
  const address = cleanAddress(body.address);
  if (!address) throw new ApiError(400, 'bad_address', "That isn't an email address.");
  return address;
}

const codeHash = (env: Env, address: string, code: string) => hmacHex(env.ADDRESS_KEY, `code:${address}:${code}`);

/** POST /v1/auth/email/code `{ address, turnstile, lang? }`: a new code for the address, sent by email. */
export async function requestCode(request: Request, env: Env, body: Record<string, unknown>, now: number): Promise<Response> {
  const address = addressOf(body);
  const lang: Lang = body.lang === 'ko' ? 'ko' : 'en';
  const smoke = smokeCall(request, env);
  if (!smoke && !(await passesTurnstile(env.TURNSTILE_SECRET, body.turnstile, request.headers.get('cf-connecting-ip')))) {
    throw new ApiError(403, 'turnstile_failed', "The check that you're not a script didn't pass. Try again.");
  }
  const hash = await addressHash(env, address);
  // Staging's smoke addresses asked for with the smoke key are answered their code, never emailed: no inbox to spare, and
  // a check must name an attempt only the key's holder was answered. So no address limit holds them (13 Nov: the beta
  // update run again within the hour got 429 at its smoke's sign-in, the smoke and the clears asking 2 or 3 codes a run).
  // Without the key, or for any address that is emailed, every limit holds as for a player.
  const answered = smoke && smokeAddress(env, address);
  // The hour's and the day's counters under keys of their own: under one key, the day's first hour (00:00 UTC) shares
  // its window's start with the day, both counts land on one row, and an address got 3 codes in that hour (HOR-7484).
  const limits: Limit[] = answered
    ? []
    : [
        { key: `send:a:h:${hash}`, most: LIMITS.codesPerAddressHour, windowMs: HOUR },
        { key: `send:a:d:${hash}`, most: LIMITS.codesPerAddressDay, windowMs: DAY },
      ];
  if (!smoke) limits.push({ key: `send:n:${await networkHash(env, request)}`, most: LIMITS.codesPerNetworkHour, windowMs: HOUR });
  const wide = smoke ? null : network48Hash(env, request);
  if (wide) limits.push({ key: `send:n48:${await wide}`, most: LIMITS.codesPerNetwork48Hour, windowMs: HOUR });
  await take(env.DB, limits, now);

  // A code of its own attempt (HOR-7484): the answer's `attempt`, which the check sends back. Another request, the
  // player's or a stranger's, leaves it waiting: the limits above bound how many.
  const code = sixDigits();
  const attempt = randomToken(16);
  await env.DB.prepare('INSERT INTO codes (address, attempt, code, expires, tries) VALUES (?1, ?2, ?3, ?4, 0)')
    .bind(hash, attempt, await codeHash(env, hash, code), now + LIMITS.codeMs)
    .run();
  const expiresIn = LIMITS.codeMs / 1000;
  if (answered) return json(202, { sent: false, expiresIn, attempt, code });
  try {
    await sendCode(env, address, code, lang);
  } catch (error) {
    await env.DB.prepare('DELETE FROM codes WHERE address = ?1 AND attempt = ?2').bind(hash, attempt).run();
    throw error;
  }
  return json(202, { sent: true, expiresIn, attempt });
}

/** An attempt's id as `requestCode` answers it. */
const ATTEMPT = /^[A-Za-z0-9_-]{22}$/;
/** The most attempts a check may name: the codes an address is sent in an hour. */
const ATTEMPTS_MOST = LIMITS.codesPerAddressHour;

/**
 * The attempts a check names (`attempt`, or `attempts`: every code the game asked for to this address, so a code from
 * an earlier email still signs in after NEW CODE), or the attempt '' of a game from before them (HOR-7484), which only
 * a code waiting from before them has.
 */
function attemptsOf(body: Record<string, unknown>): string[] {
  const named = Array.isArray(body.attempts) ? body.attempts : body.attempt !== undefined ? [body.attempt] : [];
  if (named.length > ATTEMPTS_MOST || !named.every((a) => typeof a === 'string' && ATTEMPT.test(a))) throw new ApiError(400, 'bad_code', 'attempt is what the code request answered.');
  return named.length ? [...new Set(named as string[])] : [''];
}

/**
 * POST /v1/auth/email/verify `{ address, code, name?, session? }`: the code checked, and a session started. The
 * account is made on the address's first sign-in, with `name` if given. The session comes as an HTTP-only cookie,
 * and as a bearer token in the answer too when `session` is "bearer" (the desktop app).
 */
export async function checkCode(request: Request, env: Env, body: Record<string, unknown>, now: number): Promise<Response> {
  const address = addressOf(body);
  const code = typeof body.code === 'string' ? body.code.replace(/[\s-]/g, '') : '';
  if (!/^\d{6}$/.test(code)) throw new ApiError(400, 'bad_code', 'The code is six digits.');
  const name = body.name === undefined || body.name === null || body.name === '' ? null : cleanName(body.name);
  if (body.name && !name) throw new ApiError(400, 'bad_name', "That name can't be used: 2 to 15 letters, with one - or _ inside at most.");
  const kind = sessionKind(body.session);
  const network = await networkHash(env, request);
  const hash = await addressHash(env, address);
  // The lock is the address's from this network address alone (HOR-7469). A code still dies after its 5 wrong tries
  // whoever makes them, and an address is sent 5 codes an hour and 10 a day, so however many networks guess, an address
  // takes 25 wrong codes an hour and 50 a day at most: one chance in 20,000 a day.
  const wrongKey = `wrong:a:${hash}:n:${network}`;
  const locked = () => new ApiError(429, 'locked', 'Too many wrong codes. This address is locked for a while.', { retryAfter: secondsLeft(HOUR, now) });
  // The checks' limits taken and the lock read in one statement (HOR-7592: a sign-in rush's statements were D1's limit).
  const checks: Limit[] = [];
  if (!smokeCall(request, env)) {
    const wide = network48Hash(env, request);
    checks.push({ key: `check:n:${network}`, most: LIMITS.checksPerNetworkHour, windowMs: HOUR }, ...(wide ? [{ key: `check:n48:${await wide}`, most: LIMITS.checksPerNetwork48Hour, windowMs: HOUR }] : []));
  }
  const [wrong] = await take(env.DB, checks, now, [{ key: wrongKey, windowMs: HOUR }]);
  if (wrong >= LIMITS.wrongPerAddressHour) throw locked();

  // The try is spent as the codes are read, in one statement (HOR-7484): a check read before another's last wrong try
  // took it was still compared, so guesses sent at once got past the five a code allows.
  const attempts = attemptsOf(body);
  const marks = attempts.map((_, i) => `?${i + 3}`).join(', ');
  const { results: tried } = await env.DB.prepare(`UPDATE codes SET tries = tries + 1 WHERE address = ?1 AND expires > ?2 AND tries < ${LIMITS.triesPerCode} AND attempt IN (${marks}) RETURNING attempt, code, tries`)
    .bind(hash, now, ...attempts)
    .all<{ attempt: string; code: string; tries: number }>();
  if (!tried.length) throw new ApiError(401, 'no_code', 'No code is waiting for this address, or it ran out. Ask for a new one.');
  const sent = await codeHash(env, hash, code);
  const right = tried.find((row) => sameText(sent, row.code));
  if (!right) {
    await env.DB.prepare(`DELETE FROM codes WHERE address = ?1 AND tries >= ${LIMITS.triesPerCode}`).bind(hash).run();
    if ((await bump(env.DB, wrongKey, HOUR, now)) >= LIMITS.wrongPerAddressHour) throw locked();
    const triesLeft = Math.max(0, ...tried.map((row) => LIMITS.triesPerCode - row.tries));
    throw new ApiError(401, 'wrong_code', triesLeft ? 'Wrong code.' : 'Wrong code, and that was its last try. Ask for a new one.', { triesLeft });
  }
  // Used once: of two checks at once with the right code, only the one that deletes it signs in; the address's other
  // codes go with it. One statement (HOR-7592; two in a batch since HOR-7539): every code of the address deleted, and
  // only the check whose delete took the right one signs in.
  const { results: gone } = await env.DB.prepare('DELETE FROM codes WHERE address = ?1 RETURNING attempt, code').bind(hash).all<{ attempt: string; code: string }>();
  if (!gone.some((row) => row.attempt === right.attempt && row.code === right.code)) throw new ApiError(401, 'no_code', 'No code is waiting for this address, or it ran out. Ask for a new one.');

  // Staging's smoke accounts, signed in with the smoke key (in X-D2S-Smoke, or X-D2S-Past-Shut as online/smoke.ts sends
  // it on every call), are admitted to online play with no invite code (HOR-7814): the smoke and the beta update's gates
  // play with the invite gate on.
  const smoke = pastShutCall(request, env) && smokeAddress(env, address);
  const { account, created } = await accountForAddress(env, hash, name, now, await addressHash(env, foldAddress(address)), smoke);
  mayPlay(account);
  return signedInAnswer(env, account, publicAccount(account, env), created, kind, now);
}
