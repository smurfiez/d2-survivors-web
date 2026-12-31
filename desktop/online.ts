// PLAY ONLINE from the desktop app (HOR-7088, docs/reference/online.md "In the game"): the game page can't leave
// app:// (main.ts stayOffline), so it hands its calls to the main process (preload.ts's d2app.online), which makes them
// in a session of its own that reaches the online server's hosts and nothing else, as the leaderboard's do
// (leaderboard.ts).
//
// - **The session is the app's bearer token,** never the page's: a sign-in is asked for one (`session: "bearer"`), the
//   token is taken out of the answer before the page sees it, and kept on disk encrypted by the system's keychain
//   (Electron's safeStorage: Keychain on macOS, DPAPI on Windows, the secret service on Linux), in userData/online.
//   Where the system can't encrypt, it's kept in memory alone, and the player signs in again next launch. Signing out,
//   deleting the account or any 401 drops it.
// - **Turnstile**, which a code's request needs, runs in a small window of its own on the server's /turnstile page,
//   unseen unless Cloudflare wants the player to tick it; its token comes back in the page's title.
// - **Google and Discord** (HOR-7092, online/src/oauth.ts) sign in in the system's own browser, where the player is
//   signed in to them already: the main process listens on 127.0.0.1 at a port of the system's choosing, opens the
//   server's /auth/<provider>/start in the browser with that port and the SHA-256 of a verifier it keeps in memory, and
//   waits for the browser to come back to the port with a one-time code. It trades the code and the verifier for a
//   bearer token (/v1/auth/handoff), kept as an email code's is. A code that reaches the port without the verifier is
//   worth nothing.
// - **The Windows beta app** (HOR-8709, identity.ts) plays the beta's server, and calls live's for its one sign-in and
//   COPY MY LIVE SAVE alone: a sign-in, the account, and the save's read-only copy (`liveCallAllowed`), nothing that
//   plays or writes. Its live session is kept in memory alone, never on disk (`keptOnDisk`), for the launch: its page
//   signs it out as it signs out of the beta. The beta's one sign-in (`/v1/auth/live` to the beta's server) carries it
//   from here, put in by `bodyToSend`, so the page never sees it. Its data folder is its own, so the live app's
//   session.bin is never read or written by it.
import { app, BrowserWindow, ipcMain, safeStorage, session, shell } from 'electron';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { packAt, packBytes } from '../tools/replay/betaPack.ts';
import { devToolsAllowed } from './devTools.ts';
import { IDENTITY, type AppIdentity } from './identity.ts';

/** Live's server. */
export const LIVE_SERVER = 'https://api.d2s.smurfiez.com';
/** The servers the page may call: staging's and live's (src/game/online/config.ts), or a local one for testing. */
const SERVERS = ['https://api-staging.d2s.smurfiez.com', LIVE_SERVER];
/**
 * The paths the page may call: the API's, and the online boards' (HOR-7091), whose run ids hold capitals and whose
 * reads carry a query (?class=, ?mode=hc, ?name=, the name percent-encoded).
 */
export const PATH = /^\/(health|v1\/[a-z0-9/_-]{1,60}|v1\/save\/(softcore|hardcore)\?copy=1|v1\/run\/[a-z]+\/r[A-Za-z0-9]{16}|v1\/lb\/[A-Za-z0-9/_-]{1,60}(\?[A-Za-z0-9=&%._-]{1,200})?)$/;
const METHODS = ['GET', 'POST', 'DELETE'];
const BUILD = /^(\d{8}\.\d{1,4}|dev)$/;
/** The largest body the page sends: a batch of save actions (online/src/http.ts ACTIONS_BODY_MOST). */
const MAX_BODY = 65_536;
/**
 * A run's batch or Hardcore tail may carry the server's own most (online/src/runLimits.ts BATCH_BODY_MOST, HOR-7484):
 * capped at 64 KB, a stash sorted under the character screen (about 170 KB of turns) or a win's record with its changes
 * was refused here, the run given up on, and a Hardcore tail past it never left the app.
 */
export const RUN_BODY_MOST = 768 * 1024;
const RUN_BODY_PATH = /^\/v1\/run\/(softcore|hardcore)\/(batch|tail)$/;

/** COPY MY LIVE SAVE's hand-over to the beta server (HOR-8709): a whole save, the server's own most (http.ts BETA_COPY_BODY_MOST). */
export const BETA_COPY_BODY_MOST = 2 * 1024 * 1024;
const BETA_COPY_PATH = /^\/v1\/save\/(softcore|hardcore)\/beta-copy$/;

/** The most a body for `path` may hold. */
export function bodyMost(path: string): number {
  if (BETA_COPY_PATH.test(path)) return BETA_COPY_BODY_MOST;
  return RUN_BODY_PATH.test(path) ? RUN_BODY_MOST : MAX_BODY;
}
/** How long Turnstile's check may take, a tick included. */
const TURNSTILE_MS = 120_000;
/** How long a Google or Discord sign-in may take in the browser: the server keeps it as long (oauth.ts START_MS). */
const BROWSER_SIGN_IN_MS = 10 * 60_000;
/** The providers the browser may sign in with. */
export const PROVIDERS = ['google', 'discord'] as const;
/** The calls a sign-in ends with, whose answer holds the session's token (the beta's one sign-in too, HOR-8709). */
const SIGN_INS = ['/v1/auth/email/verify', '/v1/auth/handoff', '/v1/auth/live'];
/** The beta's one sign-in (HOR-8709): to the beta's server, with live's session in it. */
export const LIVE_SIGN_IN = '/v1/auth/live';
/** Where the beta server takes a player's sim pack (HOR-8709, online/src/beta.ts; betaPack.ts builds it). */
export const PACK_PATH = '/v1/beta/pack';
/** How long its upload may take: about 2.5 MB on a slow line. */
const PACK_MS = 120_000;

/** A server the page may call: one of SERVERS, or with D2S_ONLINE_URL set, that local http:// one (wrangler dev). */
export function allowedServer(base: unknown, test = process.env.D2S_ONLINE_URL): string | null {
  if (typeof base !== 'string') return null;
  if (SERVERS.includes(base)) return base;
  if (test && base === test.replace(/\/$/, '')) {
    const url = new URL(test);
    if (url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname)) return base;
  }
  return null;
}

/**
 * What the beta app may ask of live (HOR-8709: COPY MY LIVE SAVE): its sign-in, the account, online play's notice and
 * the save's read-only copy (`?copy=1`, HOR-8637). Nothing that plays, writes a save, names or deletes an account.
 */
const LIVE_CALLS: readonly [string, RegExp][] = [
  ['GET', /^\/health$/],
  ['GET', /^\/v1\/notice$/],
  ['GET', /^\/v1\/me$/],
  ['GET', /^\/v1\/save\/(softcore|hardcore)\?copy=1$/],
  ['POST', /^\/v1\/auth\/(email\/code|email\/verify|handoff|sign-out)$/],
];

/** Whether this app may make the call `method` `path` to `server`: any for the live app; for the beta, live's few alone. */
export function liveCallAllowed(identity: Pick<AppIdentity, 'beta'>, server: string, method: string, path: string): boolean {
  if (!identity.beta || server !== LIVE_SERVER) return true;
  return LIVE_CALLS.some(([m, p]) => m === method && p.test(path));
}

/** Whether a server's session is kept on disk: every one, but the beta app's live session, which is held in memory alone. */
export function keptOnDisk(identity: Pick<AppIdentity, 'beta'>, server: string): boolean {
  return !(identity.beta && server === LIVE_SERVER);
}

/** The token's file, and the token as this launch holds it. */
const tokenFile = () => join(app.getPath('userData'), 'online', 'session.bin');
let held: Map<string, string> | null = null;

/** The tokens kept, one a server, read once from disk. */
function tokens(): Map<string, string> {
  if (held) return held;
  held = new Map();
  try {
    if (safeStorage.isEncryptionAvailable()) {
      const text = safeStorage.decryptString(Buffer.from(readFileSync(tokenFile())));
      for (const [server, token] of Object.entries(JSON.parse(text) as Record<string, string>)) if (keptOnDisk(IDENTITY, server)) held.set(server, token);
    }
  } catch {
    // None kept, or one that can't be read any more (another machine's keychain): signed out.
  }
  return held;
}

function keepTokens() {
  const all = new Map([...tokens()].filter(([server]) => keptOnDisk(IDENTITY, server)));
  try {
    if (!all.size) return rmSync(tokenFile(), { force: true });
    if (!safeStorage.isEncryptionAvailable()) return;
    mkdirSync(join(app.getPath('userData'), 'online'), { recursive: true });
    writeFileSync(tokenFile(), safeStorage.encryptString(JSON.stringify(Object.fromEntries(all))));
  } catch (error) {
    console.warn(`[online] the session couldn't be kept: ${String(error)}`);
  }
}

/**
 * A request's body as the main process sends it: a sign-in asks for a bearer token, and a code's request carries the
 * Turnstile token the main process got. The beta's one sign-in carries `live`, live's session as this launch holds it
 * (HOR-8709; '' where none, which the beta server refuses). Null where the body isn't JSON.
 */
export function bodyToSend(path: string, body: string | undefined, turnstile: string | null, live: string | null = null): string | undefined | null {
  if (body === undefined) return undefined;
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(body) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (SIGN_INS.includes(path)) value = { ...value, session: 'bearer' };
  if (path === '/v1/auth/email/code') value = { ...value, turnstile: turnstile ?? '' };
  if (path === LIVE_SIGN_IN) value = { ...value, token: live ?? '' };
  return JSON.stringify(value);
}

/** The answer as the page sees it: a sign-in's token taken out. With the token it held, or null. */
export function answerToPage(path: string, status: number, text: string): { text: string; token: string | null } {
  if (!SIGN_INS.includes(path) || status !== 200) return { text, token: null };
  try {
    const value = JSON.parse(text) as { session?: { token?: string } };
    const token = value.session?.token ?? null;
    if (value.session) delete value.session.token;
    return { text: JSON.stringify(value), token };
  } catch {
    return { text, token: null };
  }
}

/** Where the system browser starts a Google or Discord sign-in: the server's start, back to `port` on 127.0.0.1. */
export function browserSignInUrl(server: string, provider: string, port: number, challenge: string): string {
  return `${server}/auth/${provider}/start?${new URLSearchParams({ to: `desktop:${port}`, app: challenge })}`;
}

/** What the browser brought back to the port: the one-time code, or why the sign-in didn't finish; null for any other request. */
export function cameBack(path: string): { code: string } | { error: string } | null {
  const url = new URL(path, 'http://127.0.0.1');
  if (url.pathname !== '/d2s-signin') return null;
  const code = url.searchParams.get('code');
  if (code && /^[A-Za-z0-9_-]{43}$/.test(code)) return { code };
  const error = url.searchParams.get('error');
  return { error: error && /^[a-z_]{1,20}$/.test(error) ? error : 'failed' };
}

/** The page the browser shows once it's back: go back to the game, in the game's language. */
export function backPage(signedIn: boolean, lang: string): string {
  const ko = lang === 'ko';
  const text = signedIn
    ? ko ? '로그인했습니다. D2 Survivors로 돌아가세요. 이 탭은 닫아도 됩니다.' : "You're signed in. Go back to D2 Survivors; you can close this tab."
    : ko ? '로그인을 마치지 못했습니다. D2 Survivors로 돌아가 다시 시도하세요.' : "Sign-in didn't finish. Go back to D2 Survivors and try again.";
  return `<!doctype html><html lang="${ko ? 'ko' : 'en'}"><head><meta charset="utf-8"><title>D2 Survivors</title><style>html,body{margin:0;background:#000;color:#c7b377;font:16px/1.5 Georgia,serif}p{max-width:32em;margin:15vh auto;padding:0 16px}</style></head><body><p>${text}</p></body></html>`;
}

/** The sign-in waiting in the browser, which a new one or the page's CANCEL ends. */
let waiting: { cancel(): void } | null = null;

/**
 * A Google or Discord sign-in in the system browser: the start opened with a port on 127.0.0.1 to come back to, and
 * what came back. Null where it was cancelled, ran out, or the port couldn't be opened.
 */
function browserSignIn(server: string, provider: string, challenge: string, lang: string, window: BrowserWindow | null): Promise<{ code: string } | { error: string } | null> {
  waiting?.cancel();
  return new Promise((resolve) => {
    let settled = false;
    const listener = createServer((request, response) => {
      const back = cameBack(request.url ?? '/');
      if (!back || request.method !== 'GET') {
        response.writeHead(404).end();
        return;
      }
      // The port closes once the browser has the whole page.
      response.on('finish', () => done(back));
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', connection: 'close' }).end(backPage('code' in back, lang));
      if (window && !window.isDestroyed()) {
        if (window.isMinimized()) window.restore();
        window.focus();
      }
    });
    const done = (back: { code: string } | { error: string } | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (waiting === mine) waiting = null;
      listener.close();
      listener.closeAllConnections?.();
      resolve(back);
    };
    const mine = { cancel: () => done(null) };
    waiting = mine;
    const timer = setTimeout(() => done(null), BROWSER_SIGN_IN_MS);
    listener.on('error', () => done(null));
    listener.listen(0, '127.0.0.1', () => {
      const address = listener.address();
      if (!address || typeof address === 'string') return done(null);
      shell.openExternal(browserSignInUrl(server, provider, address.port, challenge)).catch(() => done(null));
    });
  });
}

/** A Turnstile token from the server's /turnstile page, in a window of its own; null where the check failed. */
function turnstileToken(server: string, parent: BrowserWindow | null, lang: string): Promise<string | null> {
  return new Promise((resolve) => {
    const check = new BrowserWindow({
      show: false,
      width: 340,
      height: 120,
      resizable: false,
      minimizable: false,
      maximizable: false,
      autoHideMenuBar: true,
      backgroundColor: '#000000',
      title: 'D2 Survivors',
      ...(parent && { parent, modal: true }),
      webPreferences: { partition: 'd2s-online-check', sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: devToolsAllowed(app.isPackaged) },
    });
    let settled = false;
    const done = (token: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!check.isDestroyed()) check.destroy();
      resolve(token);
    };
    const timer = setTimeout(() => done(null), TURNSTILE_MS);
    // The page stays the server's /turnstile (HOR-9113): it opens no window (main.ts's default) and goes nowhere else.
    check.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    check.webContents.on('will-navigate', (event) => event.preventDefault());
    check.on('closed', () => done(null));
    check.on('page-title-updated', (event, title) => {
      event.preventDefault();
      if (title === 'interactive') check.show();
      else if (title.startsWith('token:')) done(title.slice('token:'.length));
      else if (title === 'failed') done(null);
    });
    void check.loadURL(`${server}/turnstile?lang=${lang === 'ko' ? 'ko' : 'en'}`).catch(() => done(null));
  });
}

/** How long a call waits for its answer, unless it says (OnlineSend's `ms`). */
export const CALL_MS = 20_000;

/** The online calls' handler; `window`, the game's, which Turnstile's window stands over when it shows. */
/** A call to an online server with the app's token (`startOnline`'s): its status and text, or nulls where none came. */
export type OnlineSend = (server: string, build: string, method: string, path: string, body: string | undefined, ms?: number) => Promise<{ status: number | null; body: string | null }>;

/**
 * A file from an online server with the app's token (`startOnline`'s): its status and bytes, or nulls where none came
 * or it ran past `most` bytes. The app's own calls alone (a replay kit, replayKits.ts), never the page's.
 */
export type OnlineBytes = (server: string, build: string, path: string, most: number) => Promise<{ status: number | null; bytes: Uint8Array | null }>;

/**
 * Whether a call's answer ends the app's session (`status` null where none came): a 401 (a wrong code is a 401 too, and
 * ends none), a delete done, and SIGN OUT whatever the server answers (HOR-8677), so a session the server can't end, or
 * answers 500 for (a delete cut short, HOR-8635), never keeps a player in.
 */
export function endsSession(path: string, method: string, status: number | null): boolean {
  if (path === '/v1/auth/sign-out') return true;
  if (status === 401) return !path.startsWith('/v1/auth/email/') && path !== '/v1/auth/handoff';
  return status !== null && status >= 200 && status < 300 && path === '/v1/me' && method === 'DELETE';
}

/** Whether the app holds a session for `server`: signed in there. */
export const signedInAt = (server: string) => tokens().has(server);

/**
 * Whether the page may have the main process send its extraction's sim pack to `server` (HOR-8709): the beta app's alone,
 * to a server it may call that isn't live's.
 */
export const packAllowed = (identity: AppIdentity, server: string | null): server is string => identity.beta && !!server && server !== LIVE_SERVER;

/** `d2`: the app's extraction (userData/d2), whose sim pack the beta app sends (betaPack.ts, `app:beta-pack`). */
export function startOnline(window: () => BrowserWindow | null, d2?: string): { send: OnlineSend; bytes: OnlineBytes } {
  const calls = session.fromPartition('d2s-online', { cache: false });
  const servers = () => [...SERVERS, ...(process.env.D2S_ONLINE_URL ? [process.env.D2S_ONLINE_URL.replace(/\/$/, '')] : [])];
  calls.webRequest.onBeforeRequest((details, callback) => {
    const allowed = servers().some((server) => details.url.startsWith(`${server}/`));
    if (!allowed) console.warn(`[online] blocked ${details.url}`);
    callback({ cancel: !allowed });
  });
  // Turnstile's window reaches the server's page and Cloudflare's check, nothing else, and is granted no permission it
  // asks for (HOR-9113: the camera, the microphone, notifications... Electron's default grants them all).
  const check = session.fromPartition('d2s-online-check');
  check.webRequest.onBeforeRequest((details, callback) => {
    const allowed = servers().some((server) => details.url.startsWith(`${server}/turnstile`)) || details.url.startsWith('https://challenges.cloudflare.com/');
    callback({ cancel: !allowed });
  });
  check.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));

  /** The page's call `path` made with the app's token, the token of a sign-in's answer kept and taken out. */
  /** `ms`: how long it waits for the answer (CALL_MS; the replays' lease ask its own, HOR-9129). */
  const send = async (server: string, build: string, method: string, path: string, sent: string | undefined, ms = CALL_MS): Promise<{ status: number | null; body: string | null }> => {
    // The beta app's every call to live, the page's and its own (replays.ts), held to COPY MY LIVE SAVE's (HOR-8709).
    if (!liveCallAllowed(IDENTITY, server, method, path)) return { status: 403, body: JSON.stringify({ error: 'forbidden', message: 'The beta app only reads live.' }) };
    const token = tokens().get(server);
    try {
      const response = await calls.fetch(`${server}${path}`, {
        method,
        headers: {
          'x-d2s-build': build,
          ...(sent !== undefined && { 'content-type': 'application/json' }),
          ...(token && { authorization: `Bearer ${token}` }),
        },
        ...(sent !== undefined && { body: sent }),
        signal: AbortSignal.timeout(ms),
      });
      const answer = answerToPage(path, response.status, await response.text());
      if (answer.token) {
        tokens().set(server, answer.token);
        keepTokens();
      }
      if (endsSession(path, method, response.status) && tokens().delete(server)) keepTokens();
      return { status: response.status, body: answer.text.length <= 4_000_000 ? answer.text : null };
    } catch {
      if (endsSession(path, method, null) && tokens().delete(server)) keepTokens();
      return { status: null, body: null };
    }
  };

  // SIGN IN WITH GOOGLE or DISCORD (HOR-7092): the system browser there and back, then the handoff for a token.
  ipcMain.handle('app:online-sign-in', async (event, base: unknown, build: unknown, provider: unknown, lang: unknown): Promise<{ status: number | null; body: string | null }> => {
    const from = event.senderFrame?.url ?? '';
    if (!from.startsWith('app://game/')) throw new Error('Not the game page');
    const server = allowedServer(base);
    if (!server || typeof build !== 'string' || !BUILD.test(build) || !PROVIDERS.includes(provider as (typeof PROVIDERS)[number])) return { status: 400, body: null };
    const verifier = randomBytes(32).toString('base64url');
    const challenge = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))).toString('base64url');
    const back = await browserSignIn(server, provider as string, challenge, lang === 'ko' ? 'ko' : 'en', window());
    if (!back) return { status: 401, body: JSON.stringify({ error: 'cancelled' }) };
    if ('error' in back) return { status: 401, body: JSON.stringify({ error: back.error }) };
    return send(server, build, 'POST', '/v1/auth/handoff', JSON.stringify({ code: back.code, verifier, session: 'bearer' }));
  });
  ipcMain.handle('app:online-sign-in-cancel', () => waiting?.cancel());

  ipcMain.handle('app:online', async (event, base: unknown, build: unknown, method: unknown, path: unknown, body: unknown): Promise<{ status: number | null; body: string | null }> => {
    const from = event.senderFrame?.url ?? '';
    if (!from.startsWith('app://game/')) throw new Error('Not the game page');
    const server = allowedServer(base);
    if (!server || typeof build !== 'string' || !BUILD.test(build) || typeof method !== 'string' || !METHODS.includes(method) || typeof path !== 'string' || !PATH.test(path)) {
      return { status: 400, body: null };
    }
    if (body !== undefined && (typeof body !== 'string' || body.length > bodyMost(path))) return { status: 413, body: null };
    let turnstile: string | null = null;
    if (path === '/v1/auth/email/code') {
      const lang = (JSON.parse((body as string | undefined) ?? '{}') as { lang?: string }).lang ?? 'en';
      turnstile = await turnstileToken(server, window(), lang);
    }
    // Live's session to the beta's server alone (HOR-8709): the beta app's, never to live itself, never the live app's.
    const live = path === LIVE_SIGN_IN && IDENTITY.beta && server !== LIVE_SERVER ? (tokens().get(LIVE_SERVER) ?? null) : null;
    const sent = bodyToSend(path, body as string | undefined, turnstile, live);
    if (sent === null) return { status: 400, body: null };
    return send(server, build, method, path, sent);
  });
  // The beta app's own sim pack (HOR-8709, betaPack.ts): a start refused `no_simulation` has the page ask for it, with the
  // game data its page plays on. Built here from the app's extraction, it goes only where it's that data (the page and the
  // folder agree), with the app's token, and the page gets the server's answer.
  ipcMain.handle('app:beta-pack', async (event, base: unknown, build: unknown, data: unknown): Promise<{ status: number | null; body: string | null }> => {
    const from = event.senderFrame?.url ?? '';
    if (!from.startsWith('app://game/')) throw new Error('Not the game page');
    const server = allowedServer(base);
    if (!packAllowed(IDENTITY, server) || !d2 || typeof build !== 'string' || !BUILD.test(build) || typeof data !== 'string' || !/^[0-9a-f]{16}$/.test(data)) return { status: 400, body: null };
    let bytes: Buffer;
    try {
      const pack = await packAt(d2);
      if (pack.id !== data) return { status: 409, body: JSON.stringify({ error: 'data_differs', message: `The extraction is game data ${pack.id}, not ${data}.` }) };
      bytes = await packBytes(pack);
    } catch (error) {
      console.warn(`[online] the sim pack couldn't be built: ${error instanceof Error ? error.message : String(error)}`);
      return { status: null, body: null };
    }
    const token = tokens().get(server);
    try {
      const response = await calls.fetch(`${server}${PACK_PATH}?data=${data}`, {
        method: 'POST',
        headers: { 'x-d2s-build': build, 'content-type': 'application/gzip', ...(token && { authorization: `Bearer ${token}` }) },
        body: new Uint8Array(bytes),
        signal: AbortSignal.timeout(PACK_MS),
      });
      const text = await response.text();
      if (endsSession(PACK_PATH, 'POST', response.status) && tokens().delete(server)) keepTokens();
      return { status: response.status, body: text.slice(0, 4_000) };
    } catch {
      return { status: null, body: null };
    }
  });
  /** A file the app fetches itself (a replay kit, replayKits.ts): GET with its token, two minutes at most. */
  const bytes = async (server: string, build: string, path: string, most: number): Promise<{ status: number | null; bytes: Uint8Array | null }> => {
    if (!liveCallAllowed(IDENTITY, server, 'GET', path)) return { status: 403, bytes: null };
    const token = tokens().get(server);
    try {
      const response = await calls.fetch(`${server}${path}`, { method: 'GET', headers: { 'x-d2s-build': build, ...(token && { authorization: `Bearer ${token}` }) }, signal: AbortSignal.timeout(120_000) });
      if (!response.ok || !response.body) return { status: response.status, bytes: null };
      const said = Number(response.headers.get('content-length'));
      if (Number.isFinite(said) && said > most) return { status: response.status, bytes: null };
      const parts: Uint8Array[] = [];
      let got = 0;
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        got += value.length;
        if (got > most) {
          await reader.cancel();
          return { status: response.status, bytes: null };
        }
        parts.push(value);
      }
      return { status: response.status, bytes: Buffer.concat(parts) };
    } catch {
      return { status: null, bytes: null };
    }
  };
  // The app's own calls (HOR-8447, replays.ts): the same session and token, never the page's.
  return { send, bytes };
}
