// SIGN IN WITH GOOGLE or DISCORD on the website (HOR-7092, docs/reference/online.md "Google and Discord"): the page
// goes to the server's /auth/<provider>/start, which sends it on to the provider and back to this page with a one-time
// code in its hash (#d2s-signin=<code>). The page keeps a verifier for the tab (sessionStorage) and sends the SHA-256 of
// it with the start, so the code is worth nothing to anyone but this tab: the page trades both for its session
// (OnlineClient.handoff). The desktop app's way is its main process's (desktop/online.ts).
import type { SignInProvider } from './api.ts';

/** The verifier the tab keeps while it's away at the provider, and which provider (its refusal names it, HOR-7092). */
const VERIFIER = 'd2s:online-signin';
const PROVIDER = 'd2s:online-signin-provider';

/** Electrobun's CEF preload bridge (tools/electrobun/src/bun/preload.js): system-browser sign-in with loopback result. */
interface ElectrobunSignInRequest {
  base: string;
  provider: SignInProvider;
  challenge: string;
}
interface ElectrobunSignInResult {
  code?: unknown;
  error?: unknown;
}
interface ElectrobunAuthBridge {
  __d2sElectrobunSignIn?: (request: ElectrobunSignInRequest) => Promise<ElectrobunSignInResult | null | undefined> | ElectrobunSignInResult | null | undefined;
  __d2sElectrobunSignInCancel?: () => void;
  __d2sNativeSignIn?: (request: ElectrobunSignInRequest) => Promise<ElectrobunSignInResult | null | undefined> | ElectrobunSignInResult | null | undefined;
  __d2sNativeSignInCancel?: () => void;
}
const electrobunBridge = () => globalThis as typeof globalThis & ElectrobunAuthBridge;

/** The browser sign-in's CANCEL where Electrobun or the Android shell exposes its system-browser bridge; null otherwise. */
export function electrobunSignInCancel(): (() => void) | null {
  const bridge = electrobunBridge();
  const cancel = bridge.__d2sNativeSignInCancel ?? bridge.__d2sElectrobunSignInCancel;
  return typeof cancel === 'function' ? () => void cancel() : null;
}

const base64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Where the page goes to sign in with `provider`, a new verifier kept for the tab; null where the tab can't keep one. */
export async function signInUrl(api: string, provider: SignInProvider, page: { origin: string; pathname: string } = location): Promise<string | null> {
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  try {
    sessionStorage.setItem(VERIFIER, verifier);
    sessionStorage.setItem(PROVIDER, provider);
  } catch {
    return null;
  }
  const app = base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const bridge = electrobunBridge();
  const signIn = bridge.__d2sNativeSignIn ?? bridge.__d2sElectrobunSignIn;
  if (typeof signIn === 'function') {
    const nativeResult = await signIn({ base: api, provider, challenge: app });
    const nativeCode = nativeResult && typeof nativeResult.code === 'string' ? nativeResult.code : '';
    const nativeError = nativeResult && typeof nativeResult.error === 'string' ? nativeResult.error : 'failed';
    return `${page.origin}${page.pathname}?d2s_signin=1#` + (nativeCode ? `d2s-signin=${encodeURIComponent(nativeCode)}` : `d2s-signin-error=${encodeURIComponent(nativeError)}`);
  }
  return `${api}/auth/${provider}/start?${new URLSearchParams({ to: `${page.origin}${page.pathname}`, app })}`;
}

/** What a page that came back from a provider brought: the code with the tab's verifier, or why it didn't finish, and which provider. */
export type SignInReturn = ({ code: string; verifier: string } | { error: string }) & { provider: SignInProvider };

/**
 * The sign-in this page came back with, once: its hash read and wiped from the address bar, and the tab's verifier
 * taken. Null where the page didn't come back from one.
 */
export function takeSignInReturn(page: { hash: string; pathname: string; search: string } = location, past: Pick<History, 'replaceState' | 'state'> = history): SignInReturn | null {
  const hash = new URLSearchParams(page.hash.replace(/^#/, ''));
  const code = hash.get('d2s-signin');
  const error = hash.get('d2s-signin-error');
  if (!code && !error) return null;
  try {
    past.replaceState(past.state, '', `${page.pathname}${page.search}`);
  } catch {
    // The hash stays: it's used once anyway.
  }
  let verifier: string | null = null;
  let provider: SignInProvider = 'google';
  try {
    verifier = sessionStorage.getItem(VERIFIER);
    const stored = sessionStorage.getItem(PROVIDER);
    if (stored === 'google' || stored === 'discord' || stored === 'passkey') provider = stored;
    sessionStorage.removeItem(VERIFIER);
    sessionStorage.removeItem(PROVIDER);
  } catch {
    // No tab storage: no verifier.
  }
  if (error) return { error: /^[a-z_]{1,20}$/.test(error) ? error : 'failed', provider };
  if (!code || !/^[A-Za-z0-9_-]{43}$/.test(code) || !verifier) return { error: 'failed', provider };
  return { code, verifier, provider };
}
