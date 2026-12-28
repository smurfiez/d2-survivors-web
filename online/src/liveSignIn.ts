// The beta's one sign-in (HOR-8709, the owner, 27 Nov: two sign-ins were "very confusing"): on the beta server alone
// (env.ts betaCopyEnv: staging or dev with BETA_COPY on; 404 anywhere else, before the body is read), `POST /v1/auth/live`
// takes the player's live session token, asks live itself whether it accepts it (`GET /v1/me`, server to server: one
// light read with a short timeout, the token never stored or logged), then finds or makes the beta account keyed on the
// live account's id, with live's name, and answers as every sign-in does (session.ts signedInAnswer): a beta session, as
// a cookie, and a bearer token too where asked. `fresh`: the beta account holds nothing yet in either mode (neither save
// was ever written), so the game copies the live saves over at once (src/game/online/liveCopy.ts).
//
// Light security, by the owner's word ("i don't want crazy security and anti cheat"): what guards it is that it exists
// on the beta server alone and that live must accept the token. The key: the account's `address` column, which holds an
// email address's HMAC (hex) for every other account, holds `live:<live id>` for these (`liveKey`), so accounts.ts
// accountForAddress finds or makes it as it does an email account (one account per key, a delete cut short finished,
// the deny list's word) with no table changed. The ACCOUNT screen lists no email for it (accounts.ts signInMethods).
import { accountForAddress, mayPlay, publicAccount, type Account } from './accounts.ts';
import { callAccount, type ModeState } from './account.ts';
import { networkHash } from './addresses.ts';
import { MODES, type Env } from './env.ts';
import { ApiError } from './http.ts';
import { HOUR, LIMITS, take } from './limits.ts';
import { logged } from './moderation.ts';
import { claimName, genericName, nameKey } from './names.ts';
import { sessionKind, signedInAnswer } from './session.ts';
import { cleanName } from '../../src/leaderboard/name.ts';

/** Live's server, where the beta server's env names none (LIVE_API). */
export const LIVE_API = 'https://api.d2survivors.example';
/** How long live's answer is waited for (ms): one light read, and a sign-in mustn't hang on it. */
export const LIVE_ME_MS = 5_000;
/** What a session token looks like (session.ts: `s1.<random>.<sig>`, `s2.<account>.<until>.<random>.<sig>`). */
const TOKEN = /^s[12]\.[A-Za-z0-9._-]{20,400}$/;
/** A release's build id, as live's MIN_BUILD names one. */
const RELEASE = /^\d{8}\.\d{1,4}$/;
/** The build live is asked with where the game named none: a release live served when this was made. */
export const LIVE_BUILD_FALLBACK = '20261125.1';
/** An account id as accounts.ts makes it. */
const ACCOUNT_ID = /^a[A-Za-z0-9_-]{16,40}$/;
/** The prefix of a live-keyed beta account's `address` (never an HMAC's hex). */
export const LIVE_PREFIX = 'live:';

/** The key a live account's beta account is found by. */
export const liveKey = (liveId: string) => `${LIVE_PREFIX}${liveId}`;

/** Whether `account` is one this sign-in made (keyed on a live account). */
export const liveKeyed = (account: Pick<Account, 'address'>) => !!account.address?.startsWith(LIVE_PREFIX);

/** Live's server as this server's env names it. */
export const liveApi = (env: Pick<Env, 'LIVE_API'>) => (env.LIVE_API || LIVE_API).replace(/\/$/, '');

const refused = () => new ApiError(401, 'live_refused', "Live didn't accept this sign-in. Sign in again.");
const unreachable = () => new ApiError(502, 'live_unreachable', "Live's server didn't answer. Try again in a minute.");

/**
 * Live's account for `token`, as live's own `GET /v1/me` says: its id and name. Refused (401 `live_refused`) where live
 * doesn't accept the token (any 4xx: signed out, banned, deleted); 502 `live_unreachable` where live doesn't answer in
 * LIVE_ME_MS or answers otherwise. A 426 naming the oldest build live serves is asked once more with that build.
 */
export async function liveAccount(env: Pick<Env, 'LIVE_API'>, token: string, build: string): Promise<{ id: string; name: string | null }> {
  const ask = async (asBuild: string) => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), LIVE_ME_MS);
    try {
      const answer = await fetch(`${liveApi(env)}/v1/me`, { method: 'GET', headers: { authorization: `Bearer ${token}`, 'x-d2s-build': asBuild }, signal: stop.signal });
      const body = (await answer.json().catch(() => ({}))) as { account?: { id?: unknown; name?: unknown }; minBuild?: unknown };
      return { status: answer.status, body };
    } catch {
      throw unreachable();
    } finally {
      clearTimeout(timer);
    }
  };
  let answer = await ask(build);
  const min = answer.body.minBuild;
  if (answer.status === 426 && typeof min === 'string' && RELEASE.test(min) && min !== build) answer = await ask(min);
  if (answer.status >= 400 && answer.status < 500) throw refused();
  const id = answer.body.account?.id;
  if (answer.status !== 200 || typeof id !== 'string' || !ACCOUNT_ID.test(id)) throw unreachable();
  const name = typeof answer.body.account?.name === 'string' ? cleanName(answer.body.account.name) : null;
  return { id, name: name || null };
}

/**
 * Live's name on the beta account where it has none yet. Held by an account this sign-in didn't make (one made by the
 * beta's own sign-in before it, left unreachable: deploy/beta-app.md), it's taken from it, a generic name given there as
 * a moderator's reset gives one; held by another live-keyed account, it stays theirs and the game asks for a name.
 */
async function liveName(env: Env, account: Account, name: string | null, now: number): Promise<Account> {
  if (!name || account.name) return account;
  const holder = await env.DB.prepare('SELECT n.account, a.address FROM names n LEFT JOIN accounts a ON a.id = n.account WHERE n.key = ?1')
    .bind(nameKey(name))
    .first<{ account: string; address: string | null }>();
  if (holder && holder.account !== account.id) {
    if (liveKeyed(holder)) return account;
    for (let i = 0; i < 5; i++) {
      const generic = genericName();
      if (!(await claimName(env, holder.account, generic))) continue;
      await env.DB.prepare('UPDATE accounts SET name = ?1, name_reset = ?2 WHERE id = ?3').bind(generic, now, holder.account).run();
      await logged(env, now, { actor: 'live-sign-in', action: 'reset-name', account: holder.account, reason: `"${name}" to "${generic}": the name went to its live owner's beta account ${account.id}` });
      break;
    }
  }
  if (!(await claimName(env, account.id, name))) return account;
  await env.DB.prepare('UPDATE accounts SET name = ?1, name_reset = NULL WHERE id = ?2').bind(name, account.id).run();
  return { ...account, name, name_reset: null };
}

/** POST /v1/auth/live (the module's header): `{ token?, build?, session? }`. index.ts has checked it's the beta server. */
export async function liveSignIn(request: Request, env: Env, body: Record<string, unknown>, now: number): Promise<Response> {
  const kind = sessionKind(body.session);
  const { token } = body;
  if (typeof token !== 'string' || !TOKEN.test(token)) throw refused();
  // Counted as a code's check is, by the network: each call costs live a read.
  await take(env.DB, [{ key: `check:n:${await networkHash(env, request)}`, most: LIMITS.checksPerNetworkHour, windowMs: HOUR }], now);
  const build = typeof body.build === 'string' && RELEASE.test(body.build) ? body.build : LIVE_BUILD_FALLBACK;
  const live = await liveAccount(env, token, build);
  const made = await accountForAddress(env, liveKey(live.id), null, now);
  mayPlay(made.account);
  const account = await liveName(env, made.account, live.name, now);
  // Fresh: neither mode's save was ever written (account.ts state's `empty`), so the game copies live's over.
  let fresh = true;
  for (const mode of MODES) {
    const state = (await (await callAccount(env, { op: 'state', mode, account: { id: account.id, created: account.created } })).json()) as ModeState;
    fresh &&= state.save.empty;
  }
  return signedInAnswer(env, account, publicAccount(account, env), made.created, kind, now, { fresh });
}
