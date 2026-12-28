// Unique display names (HOR-7092; the online screens' decision 11, the owner, 8 Nov: "unique names, any case, from
// opening day"). Each name an account holds has its key in D1's `names` (the name in lowercase, so "Dana" and "DANA"
// are one name), claimed in one statement: of two players picking one name at once, one has it and the other is told
// it's taken (409 `name_taken`). An account holds one key; picking another frees the old.

import type { Env } from './env.ts';
import { ApiError } from './http.ts';

/** A name's key: what two names must not share. cleanName's letters are A-Z, a-z and Hangul, which has no case. */
export const nameKey = (name: string) => name.toLowerCase();

export const nameTaken = () => new ApiError(409, 'name_taken', 'That name is taken.');

/**
 * `name` claimed for `account`: true where it's the account's now (free, or its own already), false where another
 * account holds it. The account's old key goes once the new one is its.
 */
export async function claimName(env: Env, account: string, name: string): Promise<boolean> {
  const key = nameKey(name);
  const held = await env.DB.prepare('SELECT account FROM names WHERE key = ?1').bind(key).first<{ account: string }>();
  if (held) return held.account === account;
  // The account's old key out and the new one in, together: its one key can't be two, nor none if the new one is taken.
  try {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM names WHERE account = ?1').bind(account),
      env.DB.prepare('INSERT INTO names (key, account) VALUES (?1, ?2)').bind(key, account),
    ]);
  } catch (error) {
    // Taken between the look and the claim (the key's PRIMARY KEY refused it): the batch rolled back whole. Anything
    // else is the database's trouble, not a taken name.
    const now = await env.DB.prepare('SELECT account FROM names WHERE key = ?1').bind(key).first<{ account: string }>();
    if (!now) throw error;
    return now.account === account;
  }
  return true;
}

/**
 * `name` claimed for a new account, which holds none yet (accounts.ts, a sign-up): one statement (HOR-7592: a sign-up's
 * statements were D1's limit in a rush), where `claimName` takes three. False where another account holds it.
 */
export async function claimFirstName(env: Env, account: string, name: string): Promise<boolean> {
  const took = await env.DB.prepare('INSERT INTO names (key, account) VALUES (?1, ?2) ON CONFLICT (key) DO NOTHING RETURNING account').bind(nameKey(name), account).first<{ account: string }>();
  return took?.account === account;
}

/** The generic names a moderator's reset gives (HOR-7092): `Wanderer_` and five letters, a consonant and a vowel in turn. */
export const GENERIC_PREFIX = 'Wanderer_';
const CONSONANTS = 'bcdfghjklmnprstvwz';
const VOWELS = 'aeiou';

/**
 * A generic name, as D2's rule takes it (`cleanName`: letters, one `_` inside, 15 at most): "Wanderer_Kotaz". 145,800
 * of them; `random` gives a number in [0, 1).
 */
export function genericName(random: () => number = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32): string {
  const pick = (letters: string) => letters[Math.floor(random() * letters.length)];
  const tail = [CONSONANTS, VOWELS, CONSONANTS, VOWELS, CONSONANTS].map(pick).join('');
  return `${GENERIC_PREFIX}${tail[0].toUpperCase()}${tail.slice(1)}`;
}
