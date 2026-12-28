// The account directory in D1 (HOR-7087): what the design keeps of an account (its id, a hashed address for lookup,
// the display name, the creation date and the state) and deleting one whole. Each sign-in kind finds or makes its
// account here, then starts a session (session.ts): email codes by `address`, Google and Discord by their identity
// (HOR-7092). A banned account that deletes itself leaves its sign-in ids on the deny list, so they make no new account
// (HOR-7469, the owner's decision of 9 Nov).

import { askAccountWithin, callAccount } from './account.ts';
import { addressHash, cleanAddress, foldAddress, identityHash } from './addresses.ts';
import { randomToken } from './crypto.ts';
import { MODES, smokeEnv, type Env } from './env.ts';
import { ApiError } from './http.ts';
import { admittedAtCreation, inviteNeeded } from './invites.ts';
import { claimFirstName } from './names.ts';
import { revoke } from './session.ts';

export interface Account {
  id: string;
  address: string | null;
  name: string | null;
  created: number;
  state: 'active' | 'hidden' | 'banned';
  /** When its wings and glow were carried over (claims.ts); null until then. */
  claimed: number | null;
  /** Its address folded as the deny list reads it, as an HMAC (addresses.ts foldAddress, HOR-7484); null for none. */
  folded?: string | null;
  /** When a moderator reset its name to a generic one (moderation.ts resetName), until the player picks one; null for none. */
  name_reset?: number | null;
  /** When it was admitted to online play (invites.ts, HOR-7814); null while it waits for a beta invite code. */
  admitted?: number | null;
  /**
   * The version of its state and admission (migration 0023, HOR-7592): bumped by every UPDATE that changes either, and
   * what its objects order those changes by (session.ts tellState, tellAdmitted, startSession).
   */
  auth_v?: number;
}

/**
 * What the API shows of an account: never its address's hash. With `env`, whether it must enter a beta invite code
 * before it plays online (invites.ts, HOR-7814): a sign-in's answer, so the game asks for the code at once.
 */
export const publicAccount = (account: Account, env?: Env) => ({
  id: account.id,
  name: account.name,
  created: account.created,
  state: account.state,
  claimed: !!account.claimed,
  nameReset: !!account.name_reset,
  ...(env && inviteNeeded(env, account) && { inviteNeeded: true }),
});

/** The ways in an account has, as its ACCOUNT screen lists them (HOR-7547). */
export type SignInMethod = 'email' | 'google' | 'discord';

/**
 * How `account` signs in (HOR-7547): by email where it keeps an address (a code reaches it), then each provider an
 * identity of it is linked with, Google before Discord. Never the address or the identity's id themselves.
 */
export async function signInMethods(env: Env, account: Account): Promise<SignInMethod[]> {
  const { results } = await env.DB.prepare('SELECT DISTINCT provider FROM identities WHERE account = ?1').bind(account.id).all<{ provider: string }>();
  const linked = new Set(results.map((row) => row.provider));
  // A beta account keyed on a live one (HOR-8709, liveSignIn.ts) keeps `live:<id>` there, no address: no email way in.
  const email = !!account.address && !account.address.startsWith('live:');
  return [...(email ? ['email' as const] : []), ...(['google', 'discord'] as const).filter((provider) => linked.has(provider))];
}

export async function accountById(env: Env, id: string): Promise<Account | null> {
  return env.DB.prepare('SELECT * FROM accounts WHERE id = ?1').bind(id).first<Account>();
}

/** What a sign-up from a denied sign-in id is told: what `mayPlay` tells a banned account. */
const closed = () => new ApiError(403, 'banned', 'This account is closed.');

/** Whether any of these HMACs (an address's, an identity's) is on the deny list. */
async function denied(env: Env, hashes: (string | null)[]): Promise<boolean> {
  const kept = hashes.filter((h): h is string => !!h);
  if (!kept.length) return false;
  const row = await env.DB.prepare(`SELECT 1 FROM denied WHERE hash IN (${kept.map((_, i) => `?${i + 1}`).join(', ')}) LIMIT 1`)
    .bind(...kept)
    .first();
  return row !== null;
}

/**
 * The account an email address signs in to, made on its first sign-in with `name` (D2's rule, or null; none where
 * another account holds it) and its two objects. Two sign-ins at once make one account: the address is unique. An
 * address on the deny list makes none (403 `banned`). A new account is admitted to online play as invites.ts says;
 * staging's smoke accounts (`smoke`) always, made or found (HOR-7814).
 */
export async function accountForAddress(env: Env, address: string, name: string | null, now: number, folded: string | null = null, smoke = false): Promise<{ account: Account; created: boolean }> {
  // The account and, where there's none, the deny list's word on the address and its folded spelling (addresses.ts
  // foldAddress, HOR-7484), in one statement (HOR-7592: a sign-up's statements were D1's limit in a rush).
  const looked = await env.DB.prepare('SELECT a.*, EXISTS (SELECT 1 FROM denied WHERE hash IN (?1, ?2)) AS denied_now FROM (SELECT 1) LEFT JOIN accounts a ON a.address = ?1')
    .bind(address, folded ?? address)
    .first<Partial<Account> & { denied_now: number }>();
  const { denied_now: deniedNow, ...row } = looked ?? { denied_now: 0 };
  const found = row.id ? (row as Account) : null;
  // A delete cut short (HOR-8635): finished, and the address signs up again as a new account.
  if (found && (await finishedDelete(env, found, now))) return accountForAddress(env, address, name, now, folded, smoke);
  if (found) {
    if (smoke && found.admitted == null) {
      const admitted = await env.DB.prepare('UPDATE accounts SET admitted = ?1, auth_v = auth_v + 1 WHERE id = ?2 RETURNING *').bind(now, found.id).first<Account>();
      return { account: admitted ?? { ...found, admitted: now }, created: false };
    }
    return { account: found, created: false };
  }
  // The address, and its folded spelling (`folded`: its HMAC, addresses.ts foldAddress, HOR-7484), off the deny list.
  if (deniedNow) throw closed();
  const id = `a${randomToken(16)}`;
  // Made and read back in one statement (HOR-7592); two sign-ups at once, the one that lost reads the winner's.
  const made = await env.DB.prepare("INSERT INTO accounts (id, address, name, created, state, folded, admitted) VALUES (?1, ?2, ?3, ?4, 'active', ?5, ?6) ON CONFLICT (address) DO NOTHING RETURNING *")
    .bind(id, address, name, now, folded, admittedAtCreation(env, now, smoke))
    .first<Account>();
  let account = made ?? (await env.DB.prepare('SELECT * FROM accounts WHERE address = ?1').bind(address).first<Account>());
  if (!account) throw new Error('the account was not made');
  if (account.id === id) {
    // A name another account holds (names.ts): the account is made without it, and the game asks for one.
    if (name && !(await claimFirstName(env, id, name))) {
      await env.DB.prepare('UPDATE accounts SET name = NULL WHERE id = ?1').bind(id).run();
      account = { ...account, name: null };
    }
    for (const mode of MODES) await callAccount(env, { op: 'state', mode, account: { id, created: account.created } });
  }
  return { account, created: account.id === id };
}

/**
 * The account a Google or Discord user signs in to (HOR-7092), by its identity (the provider and its subject id). A
 * first sign-in with an `address` (the HMAC of an email address the provider says is verified) signs in to the email
 * account of that address, made if there's none, so its codes reach the same account; without one, a new account with
 * no address. Two first sign-ins at once end in one account: the identity is unique, and the loser's new account goes.
 * A new account is refused (403 `banned`) where the identity or the address is on the deny list; an identity linked to
 * an account its address already has is not a new account.
 */
export async function accountForIdentity(env: Env, provider: string, subject: string, address: string | null, now: number, folded: string | null = null): Promise<{ account: Account; created: boolean }> {
  const byIdentity = () =>
    env.DB.prepare('SELECT accounts.* FROM identities JOIN accounts ON accounts.id = identities.account WHERE identities.provider = ?1 AND identities.subject = ?2')
      .bind(provider, subject)
      .first<Account>();
  const found = await byIdentity();
  if (found && (await finishedDelete(env, found, now))) return accountForIdentity(env, provider, subject, address, now, folded);
  if (found) return { account: found, created: false };
  const linked = address ? await env.DB.prepare('SELECT 1 FROM accounts WHERE address = ?1').bind(address).first() : null;
  if (!linked && (await denied(env, [address, folded, await identityHash(env, provider, subject)]))) throw closed();
  let made: { account: Account; created: boolean };
  if (address) made = await accountForAddress(env, address, null, now, folded);
  else {
    const id = `a${randomToken(16)}`;
    await env.DB.prepare("INSERT INTO accounts (id, address, name, created, state, admitted) VALUES (?1, NULL, NULL, ?2, 'active', ?3)").bind(id, now, admittedAtCreation(env, now)).run();
    const account = await accountById(env, id);
    if (!account) throw new Error('the account was not made');
    for (const mode of MODES) await callAccount(env, { op: 'state', mode, account: { id, created: account.created } });
    made = { account, created: true };
  }
  await env.DB.prepare('INSERT INTO identities (provider, subject, account, created) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (provider, subject) DO NOTHING')
    .bind(provider, subject, made.account.id, now)
    .run();
  const settled = await byIdentity();
  if (!settled) throw new Error('the identity was not kept');
  if (settled.id !== made.account.id) {
    if (made.created) await deleteAccount(env, made.account);
    return { account: settled, created: false };
  }
  return made;
}

/**
 * Staging's smoke account (smoke.ts; the candidate's too, env.ts smokeEnv), which signs in again on every run: its fake
 * runs' replays refuse them and mark it for a wave, and it deletes itself at the end. It never goes on the deny list, or
 * the next smoke couldn't sign in.
 */
async function smokeAccount(env: Env, account: Account, folded: string | null | undefined): Promise<boolean> {
  const smoke = smokeEnv(env) ? cleanAddress(env.SMOKE_ADDRESS) : null;
  if (!smoke) return false;
  // The load test's accounts too (HOR-7539, `smoke+load<n>@`): their address folds to the smoke's, which the deny list
  // would then refuse.
  return account.address === (await addressHash(env, smoke)) || (!!folded && folded === (await addressHash(env, foldAddress(smoke))));
}

/** How long a sign-in waits for an object's word on its deletion (HOR-8635) before going on as before. */
const DELETED_ASK_MS = 10_000;

/**
 * Finishes a delete cut short (HOR-8635): `deleteAccount` deletes both objects, then the directory in one D1 batch, so a
 * failure between them left the account in D1 with objects that refuse every call (401). The game drops its session, so
 * it could never send the delete again, and each new sign-in found that account: the player was locked out for good.
 * Asked at sign-in of an account the directory has: where either object holds the deleted mark, the delete is sent again
 * (the objects deleted again, then D1's rows, and the deny list where it's banned or marked), and true. An object that
 * doesn't answer in time is taken as not deleted: the sign-in goes on as it did.
 */
async function finishedDelete(env: Env, account: Account, now: number): Promise<boolean> {
  for (const mode of MODES) {
    const answer = await askAccountWithin(env, { op: 'deleted', mode, account: { id: account.id, created: account.created } }, DELETED_ASK_MS).catch(() => null);
    if (!answer?.ok || !((await answer.json()) as { deleted?: boolean }).deleted) continue;
    console.warn(`[accounts] ${account.id}: a delete cut short, finished at sign-in (HOR-8635)`);
    await deleteAccount(env, account, now);
    return true;
  }
  return false;
}

/** Refuses a banned account. */
export function mayPlay(account: Account) {
  if (account.state === 'banned') throw closed();
}

/**
 * Deletes an account whole: both modes' objects first, then its sessions, its saves' claims (so another account may
 * claim them), any code waiting for its address, its Google and Discord identities, its name and the account itself.
 * The directory goes last, so a delete cut short can be tried again with the same session. An account banned, or
 * marked for a ban wave not yet applied (a moderator's ban waiting: deleting must not dodge it), leaves its address's
 * HMAC and each identity's on the deny list in the same batch (HOR-7469).
 */
export async function deleteAccount(env: Env, account: Account, now = Date.now()): Promise<void> {
  // Both objects first, each tried again (HOR-7592): a failure fails the call with D1's account and sessions still
  // there, so DELETE ACCOUNT can be tried again; an object already deleted answers it as done.
  await revoke(env, { op: 'delete', now, account: { id: account.id, created: account.created } });
  // Its runs' logs in R2 (replays.ts): kept till proven or the hero's gone, and she is.
  if (env.RUNS) {
    for (let cursor: string | undefined, more = true; more; ) {
      const listed = await env.RUNS.list({ prefix: `runs/${account.id}/`, ...(cursor && { cursor }) });
      if (listed.objects.length) await env.RUNS.delete(listed.objects.map((o) => o.key));
      more = listed.truncated;
      cursor = listed.truncated ? listed.cursor : undefined;
    }
  }
  const deny: D1PreparedStatement[] = [];
  // Read again now (HOR-7484), after the objects and logs above: a wave applied meanwhile banned it and marked its mark
  // applied, and the state read before missed it.
  const latest = await env.DB.prepare('SELECT state, folded FROM accounts WHERE id = ?1').bind(account.id).first<{ state: Account['state']; folded: string | null }>();
  const marked = await env.DB.prepare('SELECT 1 FROM ban_waves WHERE account = ?1 AND applied IS NULL').bind(account.id).first();
  if (((latest?.state ?? account.state) === 'banned' || marked) && !(await smokeAccount(env, account, latest?.folded))) {
    const put = (hash: string, kind: string) => env.DB.prepare('INSERT OR IGNORE INTO denied (hash, kind, at) VALUES (?1, ?2, ?3)').bind(hash, kind, Date.now());
    if (account.address) deny.push(put(account.address, 'email'));
    if (latest?.folded && latest.folded !== account.address) deny.push(put(latest.folded, 'email'));
    const { results } = await env.DB.prepare('SELECT provider, subject FROM identities WHERE account = ?1').bind(account.id).all<{ provider: string; subject: string }>();
    for (const id of results) deny.push(put(await identityHash(env, id.provider, id.subject), id.provider));
  }
  // Its records' bases (HOR-9281, recordStore.ts, migration 0044): asked where D1 has the table, so a D1 a migration behind
  // still deletes the rest.
  const bases = await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'record_bases'").first();
  // Its appeals (HOR-9453, standing.ts, migration 0053): asked the same way.
  const appeals = await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'appeals'").first();
  await env.DB.batch([
    ...deny,
    ...(bases ? [env.DB.prepare('DELETE FROM record_bases WHERE account = ?1').bind(account.id)] : []),
    ...(appeals ? [env.DB.prepare('DELETE FROM appeals WHERE account = ?1').bind(account.id)] : []),
    // Its unproven runs' logs swept no more (replays.ts sweepLogs): they're gone above.
    env.DB.prepare('DELETE FROM log_sweeps WHERE account = ?1').bind(account.id),
    // Its runs off every board, its heroes off the ladder, its wave's mark (HOR-7091). The moderation log keeps its lines.
    env.DB.prepare('DELETE FROM board_runs WHERE account = ?1').bind(account.id),
    env.DB.prepare('DELETE FROM board_heroes WHERE account = ?1').bind(account.id),
    // Its clears a reset took off the boards (boardReset.ts): kept for its cases, never past the account.
    env.DB.prepare('DELETE FROM board_runs_reset WHERE account = ?1').bind(account.id),
    // Its runs on The Siege's board and its archive (HOR-8155).
    env.DB.prepare('DELETE FROM siege_runs WHERE account = ?1').bind(account.id),
    env.DB.prepare('DELETE FROM siege_runs_reset WHERE account = ?1').bind(account.id),
    env.DB.prepare('DELETE FROM ban_waves WHERE account = ?1').bind(account.id),
    // Its runs' facts (HOR-8414): the calibration's, never past the account.
    env.DB.prepare('DELETE FROM run_facts WHERE account = ?1').bind(account.id),
    env.DB.prepare('DELETE FROM sessions WHERE account = ?1').bind(account.id),
    env.DB.prepare('DELETE FROM claims WHERE account = ?1').bind(account.id),
    env.DB.prepare('DELETE FROM codes WHERE address = ?1').bind(account.address),
    env.DB.prepare('DELETE FROM identities WHERE account = ?1').bind(account.id),
    env.DB.prepare('DELETE FROM oauth_handoffs WHERE account = ?1').bind(account.id),
    // Its name, free for another (names.ts).
    env.DB.prepare('DELETE FROM names WHERE account = ?1').bind(account.id),
    env.DB.prepare('DELETE FROM accounts WHERE id = ?1').bind(account.id),
  ]);
}
