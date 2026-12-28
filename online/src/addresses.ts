// Email and network addresses as the server keeps them (HOR-7087): checked, folded, and only ever stored as an HMAC
// under ADDRESS_KEY. A Google or Discord user too, on the deny list (HOR-7469).

import { hmacHex } from './crypto.ts';
import type { Env } from './env.ts';

/** What an address's parts may not hold: whitespace, the separators, controls, zero-width and bidirectional marks. */
const NOT = '\\s@<>()",;:\\p{Cc}\\u200b-\\u200f\\u2028-\\u202e\\u2060-\\u2069\\ufeff';
const ADDRESS = new RegExp(`^[^${NOT}]+@[^${NOT}]+\\.[^${NOT}.]{2,}$`, 'u');

/**
 * An email address folded for lookup (trimmed, NFC, lowercase), or null when it doesn't look like one. No whitespace (so
 * no header or second recipient), and no control character, zero-width character or bidirectional mark (HOR-9113: ESC,
 * NUL and U+202E passed, into the mail providers' answers and the server's log).
 */
export function cleanAddress(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 254) return null;
  const address = raw.normalize('NFC').trim().toLowerCase();
  const at = address.lastIndexOf('@');
  if (at < 1 || at > 64 || address.length > 254) return null;
  return ADDRESS.test(address) ? address : null;
}


/**
 * An address as the deny list folds it (HOR-7484): a mailbox's other spellings into one. Its `+tag` dropped, and at
 * Gmail its dots too (`a.b+x@gmail.com` and `ab@gmail.com` are one mailbox), so a banned player's alias makes no new
 * account. Only the deny list folds: an account's own address is the one it signed in with.
 */
export function foldAddress(address: string): string {
  const at = address.lastIndexOf('@');
  let local = address.slice(0, at);
  let domain = address.slice(at + 1);
  const plus = local.indexOf('+');
  if (plus > 0) local = local.slice(0, plus);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  return `${local}@${domain}`;
}

/** The address's HMAC: the account's lookup key and the code's row. */
export const addressHash = (env: Env, address: string) => hmacHex(env.ADDRESS_KEY, `email:${address}`);

/** A Google or Discord user's HMAC, as the deny list keeps it (accounts.ts deleteAccount): never its subject id. */
export const identityHash = (env: Env, provider: string, subject: string) => hmacHex(env.ADDRESS_KEY, `id:${provider}:${subject}`);

/** An IPv6 address's first 64 bits, written out in full (`2001:0db8:0000:0000`); null when it isn't one. */
export function ipv6Prefix(ip: string): string | null {
  const [head, tail, extra] = ip.split('::');
  if (extra !== undefined) return null;
  const left = head ? head.split(':') : [];
  const right = tail === undefined ? [] : tail ? tail.split(':') : [];
  const missing = 8 - left.length - right.length;
  if (tail === undefined ? missing !== 0 : missing < 1) return null;
  const groups = [...left, ...Array<string>(missing).fill('0'), ...right];
  if (!groups.every((group) => /^[0-9a-f]{1,4}$/i.test(group))) return null;
  return groups.slice(0, 4).map((group) => group.toLowerCase().padStart(4, '0')).join(':');
}

/**
 * The caller's network address as the limits count it: an IPv4 address, or an IPv6 address's /64 (one home or phone
 * holds a whole /64), from Cloudflare's CF-Connecting-IP. HMACed: never stored as it is.
 */
export function networkHash(env: Env, request: Request): Promise<string> {
  const ip = (request.headers.get('cf-connecting-ip') ?? 'unknown').trim();
  const network = ip.includes(':') ? (ipv6Prefix(ip) ?? ip) : ip;
  return hmacHex(env.ADDRESS_KEY, `net:${network}`);
}

/**
 * The caller's IPv6 /48 as the limits count it (HOR-7484), HMACed; null for IPv4. A /64 is one home or phone, and a /48
 * holds 65,536 of them: guesses spread over them were counted by none.
 */
export function network48Hash(env: Env, request: Request): Promise<string> | null {
  const ip = (request.headers.get('cf-connecting-ip') ?? '').trim();
  const prefix = ip.includes(':') ? ipv6Prefix(ip) : null;
  return prefix ? hmacHex(env.ADDRESS_KEY, `net48:${prefix.split(':').slice(0, 3).join(':')}`) : null;
}
