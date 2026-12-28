// Google and Discord as the sign-in sees them (HOR-7092, oauth.ts): where a sign-in goes, and what comes back. OAuth 2's
// authorization code with PKCE (S256) at both. Google's answer is an OpenID ID token, checked here against Google's own
// keys (its signature, issuer, audience, time and our nonce); Discord's is its user, read with the access token. Of
// either we take the provider's subject id, and the email address only where the provider says it's verified, for
// linking to an email account (accounts.ts accountForIdentity). Nothing else.

import type { Env } from './env.ts';

export const PROVIDERS = ['google', 'discord'] as const;
export type Provider = (typeof PROVIDERS)[number];

/** Each provider's endpoints, and the scopes asked for: the least that gives an id and a verified email. */
export const ENDPOINTS = {
  google: {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    keys: 'https://www.googleapis.com/oauth2/v3/certs',
    scope: 'openid email',
  },
  discord: {
    authorize: 'https://discord.com/oauth2/authorize',
    token: 'https://discord.com/api/oauth2/token',
    user: 'https://discord.com/api/users/@me',
    scope: 'identify email',
  },
} as const;

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
/** How far the clocks may disagree on an ID token's times. */
const SKEW_MS = 5 * 60_000;
/** How long Google's keys are kept before they're read again (Google rotates them over weeks). */
const KEYS_MS = 60 * 60_000;
const CALL_MS = 10_000;

/** A provider's user: its subject id, and its email address only where the provider says it's verified. */
export interface ProviderUser {
  subject: string;
  email: string | null;
}

/** The provider's app as the environment's secrets give it, or null where it isn't set up. */
export function clientOf(env: Env, provider: Provider): { id: string; secret: string } | null {
  const id = provider === 'google' ? env.GOOGLE_CLIENT_ID : env.DISCORD_CLIENT_ID;
  const secret = provider === 'google' ? env.GOOGLE_CLIENT_SECRET : env.DISCORD_CLIENT_SECRET;
  return id && secret ? { id, secret } : null;
}

/** Where the browser goes to sign in: the provider's page, with our state, PKCE challenge and (Google) nonce. */
export function authorizeUrl(provider: Provider, clientId: string, redirect: string, state: string, challenge: string, nonce: string): string {
  const url = new URL(ENDPOINTS[provider].authorize);
  const params: Record<string, string> = {
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirect,
    scope: ENDPOINTS[provider].scope,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  };
  if (provider === 'google') Object.assign(params, { nonce, prompt: 'select_account' });
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  return url.href;
}

/** A provider that answered with something other than what OAuth says. */
export class ProviderError extends Error {}

async function exchange(provider: Provider, client: { id: string; secret: string }, code: string, verifier: string, redirect: string): Promise<Record<string, unknown>> {
  const response = await fetch(ENDPOINTS[provider].token, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect, client_id: client.id, client_secret: client.secret }),
    signal: AbortSignal.timeout(CALL_MS),
  });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new ProviderError(`${provider}'s token endpoint answered ${response.status} ${String(body.error ?? '')}`);
  return body;
}

/** The user a sign-in's code signs in: the code exchanged with its PKCE verifier, then Google's ID token or Discord's user. */
export async function providerUser(provider: Provider, client: { id: string; secret: string }, code: string, verifier: string, redirect: string, nonce: string, now: number): Promise<ProviderUser> {
  const tokens = await exchange(provider, client, code, verifier, redirect);
  if (provider === 'google') {
    if (typeof tokens.id_token !== 'string') throw new ProviderError('Google gave no ID token');
    return googleUser(tokens.id_token, client.id, nonce, now);
  }
  if (typeof tokens.access_token !== 'string') throw new ProviderError('Discord gave no access token');
  const response = await fetch(ENDPOINTS.discord.user, { headers: { authorization: `Bearer ${tokens.access_token}` }, signal: AbortSignal.timeout(CALL_MS) });
  if (!response.ok) throw new ProviderError(`Discord's user answered ${response.status}`);
  const user = (await response.json()) as { id?: unknown; email?: unknown; verified?: unknown };
  if (typeof user.id !== 'string' || !/^\d{1,30}$/.test(user.id)) throw new ProviderError("Discord's user has no id");
  return { subject: user.id, email: user.verified === true && typeof user.email === 'string' ? user.email : null };
}

// Google's ID token (OpenID Connect Core 3.1.3.7): an RS256 JWT, signed by one of the keys Google publishes.

const decoder = new TextDecoder();
const fromBase64Url = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

let googleKeys: { read: number; keys: Map<string, CryptoKey> } | null = null;

async function readGoogleKeys(): Promise<Map<string, CryptoKey>> {
  const response = await fetch(ENDPOINTS.google.keys, { signal: AbortSignal.timeout(CALL_MS) });
  if (!response.ok) throw new ProviderError(`Google's keys answered ${response.status}`);
  const { keys } = (await response.json()) as { keys?: (JsonWebKey & { kid?: string })[] };
  const found = new Map<string, CryptoKey>();
  for (const jwk of keys ?? []) {
    if (jwk.kty !== 'RSA' || !jwk.kid) continue;
    found.set(jwk.kid, await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
  }
  googleKeys = { read: Date.now(), keys: found };
  return found;
}

/** Google's key `kid`: the ones kept, read again when they're old or don't have it. */
async function googleKey(kid: string): Promise<CryptoKey | null> {
  if (googleKeys && Date.now() - googleKeys.read < KEYS_MS && googleKeys.keys.has(kid)) return googleKeys.keys.get(kid)!;
  return (await readGoogleKeys()).get(kid) ?? null;
}

/** An ID token's user, once its signature, issuer, audience, times and nonce all check; a ProviderError otherwise. */
export async function googleUser(token: string, clientId: string, nonce: string, now: number): Promise<ProviderUser> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new ProviderError('The ID token is not a JWT');
  let header: { alg?: unknown; kid?: unknown };
  let claims: Record<string, unknown>;
  try {
    header = JSON.parse(decoder.decode(fromBase64Url(parts[0])));
    claims = JSON.parse(decoder.decode(fromBase64Url(parts[1])));
  } catch {
    throw new ProviderError('The ID token is garbled');
  }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new ProviderError('The ID token is not RS256');
  const key = await googleKey(header.kid);
  if (!key) throw new ProviderError("The ID token's key is not Google's");
  const signed = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, fromBase64Url(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!signed) throw new ProviderError("The ID token's signature is wrong");
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!GOOGLE_ISSUERS.includes(claims.iss as string)) throw new ProviderError("The ID token's issuer is not Google");
  if (!audience.includes(clientId) || (audience.length > 1 && claims.azp !== clientId)) throw new ProviderError('The ID token is for another app');
  if (typeof claims.exp !== 'number' || claims.exp * 1000 + SKEW_MS <= now) throw new ProviderError('The ID token ran out');
  if (typeof claims.iat === 'number' && claims.iat * 1000 - SKEW_MS > now) throw new ProviderError('The ID token is from the future');
  if (claims.nonce !== nonce) throw new ProviderError("The ID token's nonce is not this sign-in's");
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255) throw new ProviderError('The ID token has no subject');
  return { subject: claims.sub, email: claims.email_verified === true && typeof claims.email === 'string' ? claims.email : null };
}

/** For a test: Google's keys read again at the next sign-in. */
export const forgetGoogleKeys = () => void (googleKeys = null);
