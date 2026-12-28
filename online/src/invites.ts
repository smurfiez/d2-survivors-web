// Invite codes for online beta play (HOR-7814, the owner's decision of 12 Nov): with INVITES = "on" (staging's alone,
// wrangler.toml), an account plays online only once it's admitted. The owner makes single-use codes
// (tools/online-mod.ts invites new) and gives one to each tester; a new account enters its code once, at its first
// online sign-in, and is admitted for good. Every account that existed as the gate came (migration 0015) is admitted,
// and so is every account made while the gate is off (live), so turning it on never shuts out a player already playing.
// Staging's smoke accounts (the smoke, the load test, the beta update's honest clear: emailCode.ts smokeAddress, signed
// in with the smoke key) are admitted as they're made, so deploy/online.sh's smoke and deploy/beta.sh's gates play on.
//
// - **The gate** is one check, index.ts signedIn: every call that plays or names an account (the door /v1/place, /v1/me,
//   its name, a save, a run, a claim) answers 403 `invite_needed` to an account not admitted. Sign-in itself completes,
//   its answer saying `inviteNeeded`, so the game asks for the code at once; signing out and deleting the account work.
// - **A redeem** (POST /v1/me/invite `{ code }`) admits the signed-in account with an unused, unrevoked code, once: the
//   code's row is taken in the same batch that admits the account, so two accounts racing for a code get one between
//   them. Limited by the account and by the network address, as the sign-in codes' checks are; looked up by the code's
//   HMAC and compared in constant time; logged in the moderation log as `invite-used` with the code's number, never the
//   code.
// - **The owner's calls** (moderation.ts, behind the admin key): codes made (`invites-new`), listed with who used each
//   and when, and revoked (`invite-revoke`), which takes the admission of the account that used it back. The codes
//   themselves are in the owner's command output alone: the log names a code by its number.
import type { Account } from './accounts.ts';
import { networkHash } from './addresses.ts';
import { hmacHex, sameText } from './crypto.ts';
import type { Env } from './env.ts';
import { ApiError } from './http.ts';
import { HOUR, LIMITS, take } from './limits.ts';

/** A code's characters: digits and capitals with no lookalikes (no 0, O, 1, I or L). */
export const INVITE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
/** A code's length, written as three groups of four: about 8 × 10^17 codes. */
const INVITE_LENGTH = 12;
/** The most codes one call makes. */
export const INVITES_MOST = 100;

/**
 * Whether this environment gates online play behind invite codes: INVITES = "on", on staging alone. The beta's, never
 * the live release's (the owner, 12 Nov): live ignores the var even if a deploy ever carried it, as does wrangler dev.
 */
export const invitesOn = (env: Env) => env.ENVIRONMENT === 'staging' && (env.INVITES ?? '').trim().toLowerCase() === 'on';

/** Whether `account` must enter a code before it plays online here. */
export const inviteNeeded = (env: Env, account: Pick<Account, 'admitted'>) => invitesOn(env) && account.admitted == null;

/** What a call refused for want of a code says (HOR-7811's plain words: what to do, nothing of how it's checked). */
export const inviteRefusal = () => new ApiError(403, 'invite_needed', 'Online beta is invite-only. Enter your beta code.');

/** The gate (index.ts signedIn): refuses an account that isn't admitted where the gate is on. */
export function mayPlayOnline(env: Env, account: Pick<Account, 'admitted'>) {
  if (inviteNeeded(env, account)) throw inviteRefusal();
}

/**
 * The `admitted` a new account is made with at `now`: admitted at once where the gate is off, or for staging's smoke
 * accounts (`smoke`); null, waiting for a code, otherwise.
 */
export const admittedAtCreation = (env: Env, now: number, smoke = false): number | null => (!invitesOn(env) || smoke ? now : null);

/** A new code, each character drawn evenly from the alphabet (a byte past its last whole multiple drawn again). */
export function newInviteCode(): string {
  const n = INVITE_ALPHABET.length;
  const limit = Math.floor(256 / n) * n;
  let code = '';
  const byte = new Uint8Array(1);
  while (code.length < INVITE_LENGTH) {
    crypto.getRandomValues(byte);
    if (byte[0] < limit) code += INVITE_ALPHABET[byte[0] % n];
  }
  return code;
}

/** A code as the owner reads it and gives it: `ABCD-EFGH-JKMN`. */
export const shownCode = (code: string) => code.match(/.{1,4}/g)!.join('-');

/** A code as typed (any case, with spaces or dashes), cleaned to its 12 characters; null where it can't be one. */
export function cleanInviteCode(typed: unknown): string | null {
  if (typeof typed !== 'string' || typed.length > 40) return null;
  const code = typed.toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== INVITE_LENGTH) return null;
  for (const c of code) if (!INVITE_ALPHABET.includes(c)) return null;
  return code;
}

/** A code's HMAC, the key a redeem finds it by. */
const inviteHash = (env: Env, code: string) => hmacHex(env.ADDRESS_KEY, `invite:${code}`);

const wrong = () => new ApiError(400, 'invite_wrong', "That code isn't right. Check it and try again.");

/**
 * POST /v1/me/invite `{ code }`: the code redeemed for `account` at `now`, which it admits. Answers the code's number (for
 * the log) and when the account was admitted; nothing is spent where the account needs no code (the gate off, or
 * admitted already). Refuses a code that isn't one (400 `invite_wrong`), one used (409 `invite_used`) or revoked (409
 * `invite_revoked`), and past its limits (429 `rate_limited`).
 */
export async function redeemInvite(request: Request, env: Env, account: Account, body: Record<string, unknown>, now: number): Promise<{ n: number | null; admitted: number; version: number }> {
  if (!inviteNeeded(env, account)) return { n: null, admitted: account.admitted ?? now, version: account.auth_v ?? 0 };
  await take(
    env.DB,
    [
      { key: `invite:a:${account.id}`, most: LIMITS.invitesPerAccountHour, windowMs: HOUR },
      { key: `invite:n:${await networkHash(env, request)}`, most: LIMITS.invitesPerNetworkHour, windowMs: HOUR },
    ],
    now,
  );
  const code = cleanInviteCode(body.code);
  if (!code) throw wrong();
  const row = await env.DB.prepare('SELECT n, code, used_by, revoked FROM invites WHERE hash = ?1')
    .bind(await inviteHash(env, code))
    .first<{ n: number; code: string; used_by: string | null; revoked: number | null }>();
  if (!row || !sameText(row.code, code)) throw wrong();
  if (row.revoked !== null) throw new ApiError(409, 'invite_revoked', 'That code no longer works. Ask for a new one.');
  const used = () => new ApiError(409, 'invite_used', 'That code was already used. Ask for a new one.');
  if (row.used_by !== null) throw used();
  // Single use: the code taken and the account admitted in one batch, the admission only where this call took it.
  // The admission bumps the account's version (`auth_v`, HOR-7592), which its objects order it by.
  const [taken, admitted] = await env.DB.batch([
    env.DB.prepare('UPDATE invites SET used_by = ?1, used_at = ?2 WHERE n = ?3 AND used_by IS NULL AND revoked IS NULL').bind(account.id, now, row.n),
    env.DB.prepare('UPDATE accounts SET admitted = ?1, auth_v = auth_v + 1 WHERE id = ?2 AND EXISTS (SELECT 1 FROM invites WHERE n = ?3 AND used_by = ?2 AND used_at = ?1) RETURNING auth_v').bind(now, account.id, row.n),
  ]);
  if (!taken.meta.changes) throw used();
  return { n: row.n, admitted: now, version: (admitted?.results?.[0] as { auth_v?: number } | undefined)?.auth_v ?? (account.auth_v ?? 0) + 1 };
}

/** Codes one INSERT holds: two values each and three shared, 83 bound values, under D1's 100 a statement. */
const INVITES_A_STATEMENT = 40;

/**
 * `count` new codes made at `now` by `actor`, for `reason`: their numbers and the codes, as the owner gives them, in the
 * order made. One D1 batch of a few statements (100 codes: 3, each of up to 40 rows), well inside D1's and a Worker's
 * limits; a code drawn twice (one chance in 10^17) is drawn again in a batch of its own.
 */
export async function makeInvites(env: Env, now: number, count: number, actor: string, reason: string): Promise<{ n: number; code: string }[]> {
  const made: { n: number; code: string }[] = [];
  for (let tries = 0; made.length < count; tries++) {
    if (tries > 3) throw new ApiError(503, 'invites_not_made', 'The codes could not all be made: try again.');
    const codes = Array.from({ length: count - made.length }, newInviteCode);
    const hashes = await Promise.all(codes.map((code) => inviteHash(env, code)));
    const byHash = new Map(hashes.map((hash, i) => [hash, codes[i]]));
    const statements: D1PreparedStatement[] = [];
    for (let from = 0; from < codes.length; from += INVITES_A_STATEMENT) {
      const part = codes.slice(from, from + INVITES_A_STATEMENT);
      const rows = part.map((_, i) => `(?${4 + 2 * i}, ?${5 + 2 * i}, ?1, ?2, ?3)`).join(', ');
      statements.push(
        env.DB.prepare(`INSERT INTO invites (hash, code, made, made_by, reason) VALUES ${rows} ON CONFLICT (hash) DO NOTHING RETURNING n, hash`).bind(now, actor, reason, ...part.flatMap((code, i) => [hashes[from + i], code])),
      );
    }
    for (const answer of await env.DB.batch(statements)) {
      for (const row of (answer.results ?? []) as { n: number; hash: string }[]) made.push({ n: row.n, code: shownCode(byHash.get(row.hash)!) });
    }
  }
  return made.sort((a, b) => a.n - b.n);
}

/** Every code, newest first: unused, used (by which account, its name, when) or revoked. */
export async function listInvites(env: Env, limit = 500) {
  const { results } = await env.DB.prepare(
    `SELECT i.n, i.code, i.made, i.made_by, i.reason, i.used_by, i.used_at, i.revoked, a.name
     FROM invites i LEFT JOIN accounts a ON a.id = i.used_by ORDER BY i.n DESC LIMIT ?1`,
  )
    .bind(limit)
    .all<{ n: number; code: string; made: number; made_by: string; reason: string; used_by: string | null; used_at: number | null; revoked: number | null; name: string | null }>();
  const invites = results.map((r) => ({
    n: r.n,
    code: shownCode(r.code),
    state: r.revoked !== null ? ('revoked' as const) : r.used_by !== null ? ('used' as const) : ('unused' as const),
    made: r.made,
    madeBy: r.made_by,
    reason: r.reason,
    usedBy: r.used_by ? { account: r.used_by, name: r.name } : null,
    usedAt: r.used_at,
    revoked: r.revoked,
  }));
  const count = (state: string) => invites.filter((i) => i.state === state).length;
  return { unused: count('unused'), used: count('used'), revoked: count('revoked'), invites };
}

/**
 * A code revoked at `now`, named by the code or its number (`12` or `#12`): it admits no one again, and the account that used
 * it, if one did, is no longer admitted. Revoking a code revoked already changes nothing.
 */
export async function revokeInvite(env: Env, now: number, which: unknown) {
  const number = typeof which === 'number' ? which : typeof which === 'string' && /^#?\d{1,9}$/.test(which.trim()) ? Number(which.trim().replace('#', '')) : null;
  const code = number === null ? cleanInviteCode(which) : null;
  if (number === null && !code) throw new ApiError(400, 'bad_invite', 'invite is a code (ABCD-EFGH-JKMN) or its number (12).');
  const row = await (number !== null
    ? env.DB.prepare('SELECT n, used_by, revoked FROM invites WHERE n = ?1').bind(number)
    : env.DB.prepare('SELECT n, used_by, revoked FROM invites WHERE hash = ?1').bind(await inviteHash(env, code!))
  ).first<{ n: number; used_by: string | null; revoked: number | null }>();
  if (!row) throw new ApiError(404, 'no_invite', 'No such code.');
  if (row.revoked === null) {
    await env.DB.batch([
      env.DB.prepare('UPDATE invites SET revoked = ?1 WHERE n = ?2').bind(now, row.n),
      ...(row.used_by ? [env.DB.prepare('UPDATE accounts SET admitted = NULL, auth_v = auth_v + 1 WHERE id = ?1').bind(row.used_by)] : []),
    ]);
  }
  const name = row.used_by ? ((await env.DB.prepare('SELECT name FROM accounts WHERE id = ?1').bind(row.used_by).first<{ name: string | null }>())?.name ?? null) : null;
  return { n: row.n, revoked: row.revoked ?? now, was: row.revoked !== null ? ('revoked' as const) : row.used_by ? ('used' as const) : ('unused' as const), usedBy: row.used_by ? { account: row.used_by, name } : null };
}
