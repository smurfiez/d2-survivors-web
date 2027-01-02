// The game's calls to the online server (HOR-7088, docs/reference/online.md "The API"). Every call carries the game's
// build (config.ts onlineBuild); one the server finds too old is answered 426, and the game asks for a reload. The
// website calls with the session's cookie (HTTP-only, the API's own host alone; a dev build on another site with a
// bearer token kept for the tab); the desktop app's page can't leave
// app://, so its calls go through the main process (desktop/online.ts), which keeps the bearer token encrypted on disk
// like the app's other secrets and never hands it to the page.
import type { Save } from '../meta.ts';
import { apply, type ActionEnv, type SaveAction } from '../saveActions.ts';
import { onlineBuild, onlinePage } from './config.ts';
import { clientPlatform } from './platform.ts';
import { ONLINE_BASE } from '../../leaderboard/api.ts';
import type { UnrankedCause } from './unranked.ts';
import { applyPatch, essencesIn, heroGrowth, itemsOf, itemWhats, progressOf } from './runPatch.ts';
import { readTurns, TurnWriter, type LoggedTurn } from '../inputLog.ts';

/** A call's answer: its status and JSON body; `status` null when no answer came (offline, the server unreachable). */
export interface Answer<T = Record<string, unknown>> {
  status: number | null;
  /**
   * `line`: on a shut server's answer (503 `closed` or `tables_missing`), the owner's line where one is set (HOR-7092);
   * `update` and the server's time `now` where an online update holds it, or refused a start in its last 2 minutes
   * (503 `update_soon`, HOR-7716). `why`: what a refusal's error stands for where it stands for more than one thing
   * (426 `build_old`'s `no_simulation`: no simulation for the page's game data, HOR-7941).
   */
  body: T & { error?: string; message?: string; retryAfter?: number; triesLeft?: number; line?: ShutLine; update?: UpdateNotice; now?: number; why?: string };
}

/** An online update's notice (online/src/shut.ts UpdateNotice, HOR-7716): when it starts, when online is back (epoch ms). */
export interface UpdateNotice {
  at: number;
  back: number | null;
}

/** Online play's notice (online/src/shut.ts Notice, HOR-7716): shut or open, an update coming, the line, the server's time. */
export interface OnlineNotice {
  shut: boolean;
  update: UpdateNotice | null;
  line: ShutLine | null;
  now: number;
}

/** The line the owner sets for a shut server, in both languages (online/src/shut.ts, decision 3). */
export interface ShutLine {
  en: string;
  ko: string;
}

export type Method = 'GET' | 'POST' | 'DELETE';

/** The providers the game signs in with beside email codes (HOR-7092, online/src/oauth.ts). */
export type SignInProvider = 'google' | 'discord' | 'passkey';
/** The ways in an account has (HOR-7547), as `GET /v1/me` lists them. */
export type SignInMethod = 'email' | SignInProvider;

/** How the calls reach the server. */
export interface Transport {
  call(method: Method, path: string, body?: unknown, keepalive?: boolean): Promise<Answer>;
  /** The desktop app's: a sign-in with Google or Discord in the system browser, answered as a handoff (HOR-7092). */
  signInWith?(provider: SignInProvider, lang: 'en' | 'ko'): Promise<Answer>;
  /** Ends the sign-in waiting in the system browser. */
  cancelSignIn?(): void;
  /**
   * The session token a page holds in memory alone (webTransport's `memory`: the beta's live client, HOR-8709), for the
   * beta server to check with live; absent where the page never sees it (the desktop app's main process holds it).
   */
  held?(): string | null;
  /** The build the calls carry now (liveCopy.ts liveTransport: live's, which may be raised by live's 426). */
  build?(): string;
  /** A transport that can send a sim pack for game data `data` itself (betaPack.ts); absent where it can't. */
  sendPack?(data: string): Promise<Answer>;
  /** The website's: `bytes` posted to `path` as `type` (a /next/ page's own sim pack, betaPack.ts), two minutes at most. */
  sendBytes?(path: string, bytes: Uint8Array, type: string): Promise<Answer>;
}

/** The desktop app's way (preload.ts d2app.online): the main process makes the call with its bearer token. */
interface DesktopOnline {
  online?(base: string, build: string, method: Method, path: string, body?: string): Promise<{ status: number | null; body: string | null }>;
  onlineSignIn?(base: string, build: string, provider: SignInProvider, lang: 'en' | 'ko'): Promise<{ status: number | null; body: string | null }>;
  onlineSignInCancel?(): Promise<void>;
}

/**
 * The calls a sign-in ends with, whose answer carries the session: an email code's check, a provider's handoff, and the
 * beta's one sign-in with live's session (HOR-8709).
 */
const SIGN_INS = ['/v1/auth/email/verify', '/v1/auth/handoff', '/v1/auth/live'];
/**
 * The most a keepalive call's body may hold (HOR-7484): a browser lets a page's keepalive requests in flight hold 64 KB
 * in all, and refuses one past it, so a bigger one (a closing page's batch carrying a stash sorted, a win's record) goes
 * as a plain call instead, which may yet arrive.
 */
export const KEEPALIVE_MOST = 60_000;

/**
 * How long a call waits for its whole answer before it's given up on as lost (HOR-7932), as the desktop app's main
 * process already gives one up (desktop/online.ts, 20 s). A run sends its next batch only once the one in flight is
 * answered, and with no bound a request stuck on a stalled connection held every batch after it till the browser failed
 * it, minutes on a stalled HTTP/2 connection: a player lost two runs a minute in on 14 Nov, ended by the server's silence
 * though it answered every call it heard. Given up on, it's an answer lost (status null): the run's lost-answer path
 * sends it again (run.ts unanswered) on a fresh connection, the server answering the same call from what it holds
 * (HOR-7487). Well inside a run's silence (60 s in Hardcore, 120 s in Softcore), and far past a healthy batch's time on a slow line.
 */
export const CALL_WAIT_MS = 20_000;
/** How long a sim pack's upload may take (HOR-8709: about 2.5 MB, sendBytes): a slow line's minute and more. */
export const BYTES_WAIT_MS = 120_000;

const parse = (text: string | null): Record<string, unknown> => {
  try {
    const value: unknown = text ? JSON.parse(text) : {};
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

/** Where a page from another site (a dev build on localhost calling staging) keeps its session for the tab. */
const TAB_TOKEN = 'd2s:online-session';

/** Whether a page at `page` and the server at `server` are one site (d2s.smurfiez.com and its subdomains): the cookie goes. */
export function sameSite(page: string, server: string): boolean {
  const site = (host: string) => host.split('.').slice(-2).join('.');
  return site(page) === site(server);
}

/**
 * The website's way: fetch, with the cookie (HTTP-only, the API's own host). A page from another site, whose browser
 * won't send that cookie (a dev build on localhost calling staging), asks for a bearer token instead and keeps it for
 * the tab, in sessionStorage. A beta page says its commit and the commit's time beside its build (`self`, X-D2S-Page,
 * config.ts onlinePage, HOR-8106). `memory` (the beta's client for live, HOR-8709): a bearer token held there, in this
 * page's memory alone, never stored, and no cookie sent or taken, so live's session in the live game is never touched.
 */
/** SHA-256 of the empty turn stream's base64 (replayTurnsHash([])), used for the initial offer seed. */
const EMPTY_TURNS_HASH = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
/** Transport failures where a call may be retried (and the caller sees no server answer, status null). */
const WS_TRANSPORT_ERRORS = new Set(['ws_timeout', 'ws_closed', 'ws_not_open', 'offline', 'rate_limited']);

/** The code an error carries, or its message where the transport throws a plain Error. */
export function wsErrorCode(err: unknown, fallback = 'refused'): string {
  const e = err as { code?: unknown; message?: unknown } | null | undefined;
  if (typeof e?.code === 'string' && e.code) return e.code;
  if (typeof e?.message === 'string' && e.message) return e.message;
  return fallback;
}

/** Whether an error is a transport failure worth retrying, not a server refusal. */
export function isTransientWsError(err: unknown): boolean {
  return WS_TRANSPORT_ERRORS.has(wsErrorCode(err));
}

/** The save version a server ack carries (`saveVersion`), where it has one. */
function serverVersion(value: unknown): number | undefined {
  const raw = (value as { saveVersion?: unknown } | null | undefined)?.saveVersion;
  if (raw === undefined || raw === null) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

interface WsSource {
  act: number;
  count: number;
  turnsB64: string;
  /** Decoded turns of this source batch, used to slice exact per-epoch pieces. */
  turns: LoggedTurn[];
  /** Turns of this source already emitted in earlier epochs. */
  offset: number;
  remaining: number;
  /** Unique key identifying this source across its split epoch pieces. */
  source: number;
  sum?: number;
  check?: unknown;
  log?: unknown;
  events?: unknown;
  patch?: { base?: string; ops?: unknown[] };
  hash?: string;
  builtOn?: number;
  ticks?: number;
  paused?: number;
  loading?: number;
  picking?: number;
}

interface WsRetryEpoch {
  epochIdx: number;
  tickStart: number;
  span: number;
  act: number;
  actCompleted: boolean;
  final: boolean;
}

interface WsRunState {
  mode: 'softcore' | 'hardcore';
  cls: string;
  runId: string;
  epochIdx: number;
  /** Run ticks committed in epochs so far (epoch boundaries are global across acts). */
  ticks: number;
  version: number;
  save: unknown;
  initialSave: unknown;
  pendingAct: number;
  pendingTurns: LoggedTurn[];
  sources: WsSource[];
  sourceSeq: number;
  offerSeq: number;
  nextActSeed?: number;
  /** Exact boundaries of partial epochs committed or in-flight in the current batch, so retries match server idempotency instead of epoch_conflict. */
  retryEpochs: Map<number, WsRetryEpoch>;
}

const EPOCH_TICKS = 300;
const BUILD_MISMATCH_WS_CODES = new Set(['build_old', 'build_mismatch', 'update_required', 'stale_build']);

interface BuildGateCheck {
  mismatch?: boolean;
  served?: { build?: unknown; lockId?: unknown } | null;
}

async function checkBuildGate(): Promise<BuildGateCheck | null> {
  const fn = (globalThis as { __d2sCheckBuildMatch?: () => Promise<BuildGateCheck | null> }).__d2sCheckBuildMatch;
  if (typeof fn !== 'function') return null;
  try {
    const result = await fn();
    return result && typeof result === 'object' ? result : null;
  } catch {
    return null;
  }
}

async function notifyBuildMismatch(served?: unknown): Promise<void> {
  const fn = (globalThis as {
    __d2sNotifyBuildMismatch?: (served?: unknown) => Promise<unknown> | unknown;
  }).__d2sNotifyBuildMismatch;
  if (typeof fn !== 'function') return;
  try {
    await fn(served);
  } catch {
    // Surfacing the prompt is best-effort; the gate still refuses the start.
  }
}

let wsRunState: WsRunState | null = null;

/**
 * The game's save after a move mid-run (a smith's window): an HTTP save action applies on the server outside the WS
 * epoch stream, so the mirror `wsRunCall` keeps for the end's claimed summary (and its next patch base) has to follow
 * the copy the game now holds, or a spend's gold would still read unspent in the summary and an honest run be refused.
 */
export function syncWsRunSave(save: unknown): void {
  if (!wsRunState) return;
  try {
    wsRunState.save = structuredClone(save);
  } catch {
    wsRunState.save = save;
  }
}

function wsClient(): any {
  return (globalThis as unknown as { d2app?: { wsRun?: unknown } }).d2app?.wsRun ?? null;
}

function b64ToBytes(text: string): Uint8Array {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

function encodeTurnList(turns: readonly LoggedTurn[]): string {
  const w = new TurnWriter();
  for (const t of turns) w.write(t.intent, t.commands);
  return bytesToB64(w.bytes());
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Synchronous SHA-256 for pagehide keepalive frames that cannot wait for crypto.subtle. */
function sha256HexSync(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const l = bytes.length;
  const padded = new Uint8Array((((l + 9 + 63) >> 6) << 6));
  padded.set(bytes);
  padded[l] = 0x80;
  const bits = l * 8;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 8, Math.floor(bits / 0x100000000));
  dv.setUint32(padded.length - 4, bits >>> 0);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return [...H].map((x) => x.toString(16).padStart(8, '0')).join('');
}

/** SHA-256 of a turn list's base64 TurnWriter bytes: the hash the replay validates epochs and offers against. */
export async function turnsHash(turns: readonly LoggedTurn[]): Promise<string> {
  return sha256Hex(encodeTurnList(turns));
}

/**
 * Asks the live /ws-game run for an offer seed (the run's next sequence). Null only where no ws client or run state
 * exists (offline). A transient failure is retried with the SAME sequence (the server's offer_commit is idempotent on
 * `(runId, seq)`), and the sequence is marked used only once an answer with a seed arrives; a persistent failure throws
 * so the caller never silently rolls an unseeded offer.
 */
export async function requestWsOfferSeed(opts: { runId?: string; tick: number; turnsHash: string }): Promise<number | null> {
  const ws = wsClient();
  const state = wsRunState;
  if (!ws || !state) return null;
  if (typeof ws.requestOfferSeed !== 'function') {
    throw Object.assign(new Error('no_offer_seed'), { code: 'no_offer_seed' });
  }
  if (opts.runId !== undefined && opts.runId !== state.runId) {
    throw Object.assign(new Error('run_mismatch'), { code: 'run_mismatch' });
  }
  const seq = state.offerSeq;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await ws.requestOfferSeed({ runId: state.runId, seq, tick: opts.tick, turnsHash: opts.turnsHash });
      const rawSeed = res?.seed;
      const seed = rawSeed === null || rawSeed === undefined || rawSeed === '' ? NaN : Number(rawSeed);
      if (!Number.isFinite(seed)) {
        throw Object.assign(new Error('bad_offer_seed'), { code: 'bad_offer_seed' });
      }
      state.offerSeq = Math.max(state.offerSeq, seq + 1);
      return seed;
    } catch (err) {
      lastError = err;
      if (!isTransientWsError(err) || attempt === 2) break;
    }
  }
  if (lastError instanceof Error) throw lastError;
  throw Object.assign(new Error('offer_seed_failed'), { code: 'offer_seed_failed' });
}

/** The structured claimed summary from the run's copy at its end (server ws-runs.ts onRunFinish). */
function claimedSummary(save: unknown, initial: unknown, cls: string) {
  let xp = 0;
  let startXp = 0;
  let level = 0;
  let startLevel = 0;
  try {
    const growth = heroGrowth(save, cls);
    xp = growth.xp;
    level = growth.level;
    const start = heroGrowth(initial, cls);
    startXp = start.xp;
    startLevel = start.level;
  } catch { /* empty copy */ }
  let essences: Record<string, number> = {};
  try {
    const startEssences = essencesIn(initial) ?? {};
    for (const [kind, count] of Object.entries(essencesIn(save) ?? {})) {
      const delta = Number(count) - Number(startEssences[kind] ?? 0);
      if (delta > 0) essences[kind] = delta;
    }
  } catch { /* no essences */ }
  let items: unknown[] = [];
  try {
    const startWhats = itemWhats(initial);
    const afterWhats = itemWhats(save);
    items = [...itemsOf(save).values()]
      .map((v) => v.item)
      .filter((item) => startWhats.get(item.id) !== afterWhats.get(item.id));
  } catch { /* no items */ }
  const startGold = Number((initial as { gold?: unknown } | null)?.gold) || 0;
  const gold = Math.max(0, (Number((save as { gold?: unknown } | null)?.gold) || 0) - startGold);
  let tierProgress = 0;
  try {
    const startBest = Number(progressOf(initial, cls).best) || 0;
    const endBest = Number(progressOf(save, cls).best) || 0;
    tierProgress = Math.max(0, endBest - startBest);
  } catch { /* empty copy */ }
  const startTier = Number((initial as { tier?: unknown } | null)?.tier) || 0;
  const endTier = Number((save as { tier?: unknown } | null)?.tier) || 0;
  const tierField = Math.max(0, endTier - startTier);
  const tier = Math.max(tierProgress, tierField);
  return {
    gold,
    essences,
    xp: Math.max(0, xp - startXp),
    level: Math.max(0, level - startLevel),
    tier,
    items,
  };
}

function sourceSegment(src: WsSource, slice: LoggedTurn[], last: boolean) {
  const seg: Record<string, unknown> = {
    act: src.act,
    count: slice.length,
    turnsB64: encodeTurnList(slice),
    source: src.source,
    sourceEnd: last,
  };
  if (!last) return seg;
  if (src.sum !== undefined) seg.sum = src.sum;
  if (src.check !== undefined) seg.check = src.check;
  if (src.log !== undefined) seg.log = src.log;
  if (src.events !== undefined) seg.events = src.events;
  if (src.patch !== undefined) seg.patch = src.patch;
  if (src.hash !== undefined) seg.hash = src.hash;
  if (src.builtOn !== undefined) seg.builtOn = src.builtOn;
  if (src.ticks !== undefined) seg.ticks = src.ticks;
  if (src.paused !== undefined) seg.paused = src.paused;
  if (src.loading !== undefined) seg.loading = src.loading;
  if (src.picking !== undefined) seg.picking = src.picking;
  return seg;
}

/**
 * Consumes the sources covering `chunk` into exact per-epoch segment pieces. A source split across an epoch boundary
 * emits one piece per epoch; only its final piece carries the source batch's sum/check/log/patch metadata, so the server
 * can reassemble the original batch and replay batches stay aligned with the client's checksums.
 */
function consumeSources(state: WsRunState, chunk: LoggedTurn[]): Record<string, unknown>[] {
  const segments: Record<string, unknown>[] = [];
  const emitZero = () => {
    while (state.sources.length && state.sources[0].count === 0) {
      const src = state.sources.shift()!;
      segments.push(sourceSegment(src, [], true));
    }
  };
  if (chunk.length === 0) {
    emitZero();
    return segments;
  }
  let need = chunk.length;
  while (need > 0 && state.sources.length) {
    const src = state.sources[0];
    if (src.count === 0) {
      state.sources.shift();
      segments.push(sourceSegment(src, [], true));
      continue;
    }
    const take = Math.min(need, src.remaining);
    const slice = src.turns.slice(src.offset, src.offset + take);
    src.offset += take;
    src.remaining -= take;
    need -= slice.length;
    const last = src.remaining <= 0;
    if (last) state.sources.shift();
    segments.push(sourceSegment(src, slice, last));
  }
  return segments;
}

function zeroSourcePatches(state: WsRunState): { base?: string; ops: unknown[] } | null {
  const ops: unknown[] = [];
  const seen = new Set<string>();
  let base: string | undefined;
  while (state.sources.length && state.sources[0].remaining <= 0) {
    const src = state.sources.shift()!;
    if (!Array.isArray(src.patch?.ops)) continue;
    if (base === undefined && typeof src.patch?.base === 'string') base = src.patch.base;
    for (const op of src.patch.ops) {
      const key = JSON.stringify(op);
      if (seen.has(key)) continue;
      seen.add(key);
      ops.push(op);
    }
  }
  return ops.length ? { ...(base ? { base } : {}), ops } : null;
}

async function commitEpochMessage(ws: any, msg: Record<string, unknown>): Promise<any> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await ws.commitEpoch(msg);
    } catch (err) {
      lastError = err;
      if (attempt === 0 && isTransientWsError(err) && wsErrorCode(err) !== 'rate_limited') continue;
      throw err;
    }
  }
  throw lastError;
}

async function commitEpochChunk(
  ws: any,
  state: WsRunState,
  chunk: LoggedTurn[],
  act: number,
  actCompleted: boolean,
  final: boolean,
  segments: Record<string, unknown>[],
  fire = false,
): Promise<any> {
  const turnsB64 = encodeTurnList(chunk);
  const turnsHashValue = sha256HexSync(turnsB64);
  const meta: Record<string, unknown> = { act, count: chunk.length, segmented: true };
  if (segments.length) {
    meta.segments = segments;
    const last = segments[segments.length - 1] as Record<string, unknown>;
    if ('sum' in last) meta.sum = last.sum;
    if ('check' in last) meta.check = last.check;
    if ('log' in last) meta.log = last.log;
  }
  const tickStart = state.ticks;
  const tickEnd = tickStart + chunk.length;
  const epochMsg = {
    runId: state.runId,
    epochIdx: state.epochIdx,
    act,
    tickStart,
    tickEnd,
    turnsB64,
    turnsHash: turnsHashValue,
    checkpoints: [meta],
    ...(actCompleted ? { actCompleted: true } : {}),
    ...(final ? { final: true } : {}),
  };
  const recordPartialRetry = () => {
    if (chunk.length > 0 && chunk.length < EPOCH_TICKS) {
      state.retryEpochs.set(state.epochIdx, { epochIdx: state.epochIdx, tickStart, span: chunk.length, act, actCompleted, final });
    }
  };
  let res: any;
  try {
    if (fire && typeof ws.sendNow === 'function') {
      if (!ws.sendNow('epoch_commit', epochMsg)) {
        throw Object.assign(new Error('ws_not_open'), { code: 'ws_not_open' });
      }
      res = { type: 'epoch_seed' };
    } else {
      res = await commitEpochMessage(ws, epochMsg);
    }
  } catch (err) {
    if (isTransientWsError(err)) recordPartialRetry();
    throw err;
  }
  recordPartialRetry();
  state.epochIdx += 1;
  state.ticks = tickEnd;
  const version = serverVersion(res);
  if (version !== undefined) state.version = Math.max(state.version, version);
  if (actCompleted && res?.nextActSeed !== undefined) state.nextActSeed = Number(res.nextActSeed);
  return res;
}

async function flushPending(
  ws: any,
  state: WsRunState,
  opts: { actCompleted: boolean; final: boolean; act?: number; fire?: boolean },
): Promise<void> {
  if (!state.pendingTurns.length) return;
  const chunk = state.pendingTurns.splice(0);
  const segments = consumeSources(state, chunk);
  await commitEpochChunk(ws, state, chunk, opts.act ?? state.pendingAct, opts.actCompleted, opts.final, segments, opts.fire === true);
}

async function commitBatchTurns(
  ws: any,
  state: WsRunState,
  batch: Record<string, any>,
  fire = false,
): Promise<void> {
  const act = Number(batch.act ?? 1);
  const count = Number.isInteger(Number(batch.count)) ? Math.max(0, Number(batch.count)) : 0;
  const turnsRaw = String(batch.turns ?? '');
  let decoded: LoggedTurn[] | null = null;
  if (count === 0) decoded = [];
  else {
    try {
      const read = readTurns(b64ToBytes(turnsRaw), count);
      if (read.length === count) decoded = read;
    } catch { decoded = null; }
  }
  if (decoded === null) {
    // Undecodable turns can't be split or hashed against the log: abort before mutating ordering, so the caller
    // restores its snapshot and answers 400 bad_turns instead of committing at the wrong ticks.
    throw Object.assign(new Error('bad_turns'), { code: 'bad_turns' });
  }
  if (state.pendingTurns.length && state.pendingAct !== act) {
    await flushPending(ws, state, { actCompleted: true, final: false, act: state.pendingAct, fire });
  }
  if (!state.pendingTurns.length) state.pendingAct = act;
  state.pendingTurns.push(...decoded);
  const source: WsSource = {
    act, count, turnsB64: turnsRaw, turns: decoded, offset: 0, remaining: count, source: ++state.sourceSeq,
    ...(batch.sum !== undefined ? { sum: batch.sum } : {}),
    ...(batch.check !== undefined ? { check: batch.check } : {}),
    ...(batch.log !== undefined ? { log: batch.log } : {}),
    ...(batch.events !== undefined ? { events: batch.events } : {}),
    ...(batch.patch !== undefined ? { patch: batch.patch } : {}),
    ...(batch.hash !== undefined ? { hash: batch.hash } : {}),
    ...(batch.builtOn !== undefined ? { builtOn: batch.builtOn } : {}),
    ...(batch.ticks !== undefined ? { ticks: batch.ticks } : {}),
    ...(batch.paused !== undefined ? { paused: batch.paused } : {}),
    ...(batch.loading !== undefined ? { loading: batch.loading } : {}),
    ...(batch.picking !== undefined ? { picking: batch.picking } : {}),
  };
  state.sources.push(source);
  const actEnd = batch.next === true;
  const runEnd = batch.end !== undefined && batch.end !== null;
  const hasPatch = Array.isArray(batch.patch?.ops) && batch.patch.ops.length > 0;
  let actCompletedSent = false;
  const flushRetryEpochs = async () => {
    for (;;) {
      const retry = state.retryEpochs.get(state.epochIdx);
      if (
        !retry
        || retry.tickStart !== state.ticks
        || retry.act !== state.pendingAct
        || retry.span <= 0
        || state.pendingTurns.length < retry.span
      ) break;
      const chunk = state.pendingTurns.splice(0, retry.span);
      const segments = consumeSources(state, chunk);
      const completed = retry.actCompleted;
      if (completed) actCompletedSent = true;
      await commitEpochChunk(ws, state, chunk, state.pendingAct, completed, retry.final, segments, fire);
    }
  };
  await flushRetryEpochs();
  while (state.pendingTurns.length >= EPOCH_TICKS) {
    const chunk = state.pendingTurns.splice(0, EPOCH_TICKS);
    const segments = consumeSources(state, chunk);
    const completed = actEnd && state.pendingTurns.length === 0;
    if (completed) actCompletedSent = true;
    await commitEpochChunk(ws, state, chunk, state.pendingAct, completed, false, segments, fire);
    await flushRetryEpochs();
  }
  if (actEnd) {
    if (state.pendingTurns.length > 0) {
      const chunk = state.pendingTurns.splice(0);
      const segments = consumeSources(state, chunk);
      await commitEpochChunk(ws, state, chunk, state.pendingAct, true, false, segments, fire);
    } else if (!actCompletedSent) {
      // Zero turns left for the act's completion (an act ended before another turn, or a zero-turn batch): commit an
      // empty zero-span epoch marked actCompleted so the server mints nextActSeed and the next act starts at this tick.
      const segments = consumeSources(state, []);
      await commitEpochChunk(ws, state, [], state.pendingAct, true, false, segments, fire);
    }
  } else if (runEnd) {
    if (state.pendingTurns.length > 0) {
      const chunk = state.pendingTurns.splice(0);
      const segments = consumeSources(state, chunk);
      await commitEpochChunk(ws, state, chunk, state.pendingAct, false, true, segments, fire);
    }
  } else if (state.pendingTurns.length > 0) {
    // Flush the remainder as a partial epoch so offer seeds can land at any committed tick.
    const chunk = state.pendingTurns.splice(0);
    const segments = consumeSources(state, chunk);
    await commitEpochChunk(ws, state, chunk, state.pendingAct, false, false, segments, fire);
  } else if (hasPatch) {
    // Zero-turn batch with save patch ops (e.g. picking up/dropping an item while paused): flush a zero-span epoch
    // immediately so the server holds the updated inventory before any subsequent save action runs.
    const segments = consumeSources(state, []);
    await commitEpochChunk(ws, state, [], act, false, false, segments, fire);
  }
}

function snapshotState(state: WsRunState): WsRunState {
  return {
    ...state,
    save: state.save,
    pendingTurns: [...state.pendingTurns],
    sources: state.sources.map((src) => ({
      ...src,
      ...(src.patch ? { patch: { ...src.patch, ...(Array.isArray(src.patch.ops) ? { ops: [...src.patch.ops] } : {}) } } : {}),
    })),
  };
}

function restoreState(target: WsRunState, snap: WsRunState) {
  target.epochIdx = snap.epochIdx;
  target.ticks = snap.ticks;
  target.version = snap.version;
  target.save = snap.save;
  target.pendingAct = snap.pendingAct;
  target.pendingTurns = snap.pendingTurns;
  target.sources = snap.sources;
  target.sourceSeq = snap.sourceSeq;
  target.offerSeq = snap.offerSeq;
  target.nextActSeed = snap.nextActSeed;
}

function emptyAnswer(status: number | null, body: unknown): Answer {
  return { status, body: body as Answer['body'] };
}

/**
 * The /ws-game run channel (Win2/W4B). When the shim has installed `window.d2app.wsRun`, online run mutations stream
 * over the WebSocket (/ws-game): run_start -> epoch_commit every 300 ticks -> run_finish, instead of the retired HTTP
 * /v1/run/* mutation endpoints (which answer 426 ws_required). Read-only GET /v1/run/* still goes over HTTP.
 */
function wsFailure(err: unknown, fallback = 'refused'): Answer<any> {
  const code = wsErrorCode(err, fallback);
  return emptyAnswer(WS_TRANSPORT_ERRORS.has(code) ? null : 400, { error: code });
}

let wsRunActionEnv: (() => ActionEnv) | null = null;
export function setWsRunActionEnv(fn: (() => ActionEnv) | null): void {
  wsRunActionEnv = fn;
}

function noteWsRunActions(path: string, sentBody: unknown, answer: Answer): void {
  const match = /^\/v1\/save\/(softcore|hardcore)\/actions$/.exec(path);
  if (!match) return;
  const mode = match[1] as 'softcore' | 'hardcore';
  if (!wsRunState || wsRunState.mode !== mode) return;
  const body = answer.body as Record<string, unknown> | undefined;
  if (answer.status !== 200 || typeof body?.version !== 'number' || !Number.isFinite(body.version)) return;
  wsRunState.version = Math.max(wsRunState.version, body.version);
  if (body.save && typeof body.save === 'object') {
    try {
      wsRunState.save = structuredClone(body.save);
    } catch {
      wsRunState.save = body.save;
    }
    return;
  }
  const sent = typeof sentBody === 'string' ? parse(sentBody) : (sentBody as Record<string, unknown> | null | undefined);
  const actions = sent && Array.isArray(sent.actions) ? sent.actions : null;
  const applied = Array.isArray(body.applied) ? body.applied : null;
  if (applied && applied.length > 0 && actions) {
    try {
      let current = wsRunState.save as Save;
      for (let i = 0; i < applied.length && i < actions.length; i++) {
        const at = applied[i] as { seed?: unknown; stamp?: unknown } | undefined;
        const action = actions[i] as Record<string, unknown> | undefined;
        if (!at || typeof at.seed !== 'number' || !action || typeof action !== 'object') continue;
        const step = {
          ...action,
          seed: at.seed,
          ...(typeof at.stamp === 'number' && { stamp: at.stamp }),
        } as SaveAction;
        const res = apply(current, step, wsRunActionEnv?.() ?? {});
        if (res.ok) current = res.save;
      }
      wsRunState.save = current;
    } catch {
      // Best-effort mirror update; syncWsRunSave or next batch also updates wsRunState.save.
    }
  }
}

async function wsRunCall(method: Method, path: string, body: unknown, build: string, keepalive = false): Promise<Answer<any> | null> {
  const ws = wsClient();
  if (!ws || method !== 'POST') return null;
  const match = /^\/v1\/run\/(softcore|hardcore)\/(start|batch|tail|end)$/.exec(path);
  if (!match) return null;
  const mode = match[1] as 'softcore' | 'hardcore';
  const action = match[2];
  // Hardcore tails stay on the still-live HTTP tail route (stored even when a WS is open).
  if (action === 'tail') return null;
  let payload: any = body;
  if (typeof payload === 'string') {
    try { payload = JSON.parse(payload); } catch { payload = null; }
  }
  if (action === 'start') {
    const ask = payload && typeof payload === 'object' ? payload : {};
    const gate = await checkBuildGate();
    if (gate?.mismatch) {
      const served = gate.served && typeof gate.served === 'object' ? gate.served : null;
      await notifyBuildMismatch(served);
      return emptyAnswer(426, {
        error: 'build_mismatch',
        build: typeof served?.build === 'string' ? served.build : null,
      });
    }
    try {
      const ack = await ws.startRun({
        mode, cls: ask.cls, kind: ask.kind, difficulty: ask.difficulty,
        tier: Number.isFinite(Number(ask.tier)) ? Number(ask.tier) : 0, dataHash: String(ask.data ?? ''), build,
        ...(ask.version !== undefined ? { version: ask.version } : {}),
        ...(ask.hash !== undefined ? { hash: ask.hash } : {}),
        ...(ask.key !== undefined ? { key: ask.key } : {}),
      });
      if (ack?.type === 'run_start_differs' || ack?.error === 'differs' || ack?.differs === true) {
        return emptyAnswer(409, { error: 'differs', save: ack.save, version: ack.version });
      }
      const rawVersion = ack.saveVersion ?? (ack.save as { version?: unknown } | undefined)?.version;
      const parsedVersion = Number(rawVersion);
      const version = rawVersion !== undefined && rawVersion !== null && Number.isFinite(parsedVersion) ? parsedVersion : 0;
      wsRunState = {
        mode, cls: String(ask.cls ?? ''), runId: String(ack.runId), epochIdx: 0, ticks: 0,
        version,
        save: ack.save ?? {},
        initialSave: ack.save ?? {},
        pendingAct: 1,
        pendingTurns: [],
        sources: [],
        sourceSeq: 0,
        offerSeq: 1,
        retryEpochs: new Map(),
      };
      try {
        await ws.requestOfferSeed({ runId: wsRunState.runId, seq: 0, tick: 0, turnsHash: EMPTY_TURNS_HASH });
      } catch { /* offer seeds are optional until the first offer rolls */ }
      const ticket: RunTicket = {
        run: wsRunState.runId, cls: String(ask.cls ?? ''), kind: (ask.kind ?? 'run') as RunAsk['kind'], mode,
        difficulty: String(ask.difficulty ?? 'normal'), tier: ask.tier ?? null,
        seed: Number(ack.seed0), act: { n: 1, seed: Number(ack.seed0) },
        now: typeof ack.now === 'number' && Number.isFinite(ack.now) ? ack.now : Date.now(), build,
        data: String(ask.data ?? ''), every: 10_000, silence: 60_000,
        pause: Number(ack.pauseBudgetMs ?? 600_000), chain: '',
      };
      return emptyAnswer(200, ticket);
    } catch (err) {
      const code = wsErrorCode(err, 'offline');
      if (BUILD_MISMATCH_WS_CODES.has(code)) {
        await notifyBuildMismatch();
        return emptyAnswer(426, { error: code });
      }
      return wsFailure(err, 'offline');
    }
  }
  if (action === 'end') {
    const state = wsRunState;
    if (!state || state.mode !== mode) {
      const runId = payload && typeof payload === 'object'
        ? String(payload.run ?? payload.runId ?? '')
        : '';
      if (!runId) return emptyAnswer(409, { error: 'no_run' });
      try {
        const ack = await ws.finishRun('quit', {}, { runId });
        const version = serverVersion(ack);
        return emptyAnswer(200, version !== undefined ? { version } : {});
      } catch (err) {
        return wsFailure(err);
      }
    }
    const snapshot = snapshotState(state);
    const fire = keepalive && typeof ws.sendNow === 'function';
    try {
      if (state.pendingTurns.length > 0) await flushPending(ws, state, { actCompleted: false, final: true, fire });
    } catch (err) {
      restoreState(state, snapshot);
      return wsFailure(err);
    }
    try {
      const patchOps = zeroSourcePatches(state);
      const summary = claimedSummary(state.save, state.initialSave, state.cls);
      if (fire) {
        if (!ws.sendNow('run_finish', {
          runId: state.runId, endReason: 'quit', claimedSummary: summary,
          ...(patchOps ? { patch: patchOps } : {}),
        })) {
          throw Object.assign(new Error('ws_not_open'), { code: 'ws_not_open' });
        }
        const version = state.version;
        state.retryEpochs.clear();
        wsRunState = null;
        return emptyAnswer(200, { version });
      }
      const ack = await ws.finishRun('quit', summary, {
        runId: state.runId,
        ...(patchOps ? { patch: patchOps } : {}),
      });
      const version = serverVersion(ack) ?? state.version;
      state.retryEpochs.clear();
      wsRunState = null;
      return emptyAnswer(200, { version });
    } catch (err) {
      return wsFailure(err);
    }
  }
  if (!wsRunState || wsRunState.mode !== mode) return emptyAnswer(409, { error: 'no_run' });
  const state = wsRunState;
  const batch = payload && typeof payload === 'object' ? payload : {};
  let nextSave = state.save;
  if (Array.isArray(batch.patch?.ops)) {
    try {
      const patched = applyPatch(state.save, batch.patch.ops);
      if (patched.ok) nextSave = patched.save;
    } catch { /* keep the last copy */ }
  }
  const snapshot = snapshotState(state);
  state.nextActSeed = undefined;
  const fire = keepalive && typeof ws.sendNow === 'function';
  try {
    await commitBatchTurns(ws, state, batch, fire);
    if (batch.end) {
      const patchOps = zeroSourcePatches(state);
      const summary = claimedSummary(nextSave, state.initialSave, state.cls);
      const record = batch.end === 'won' && batch.record !== undefined ? batch.record : undefined;
      if (fire) {
        if (!ws.sendNow('run_finish', {
          runId: state.runId, endReason: String(batch.end), claimedSummary: summary,
          ...(patchOps ? { patch: patchOps } : {}),
          ...(record !== undefined ? { record } : {}),
        })) {
          throw Object.assign(new Error('ws_not_open'), { code: 'ws_not_open' });
        }
        const version = state.version;
        state.retryEpochs.clear();
        wsRunState = null;
        return emptyAnswer(200, {
          n: Number(batch.n), chain: String(batch.prev ?? ''), ticks: state.ticks, version,
          hash: String(batch.hash ?? ''), ranked: true, pauseLeft: 600_000,
          ended: { reason: batch.end, ranked: true, locked: false },
        });
      }
      const ack = await ws.finishRun(String(batch.end), summary, {
        runId: state.runId,
        ...(patchOps ? { patch: patchOps } : {}),
        ...(record !== undefined ? { record } : {}),
      });
      const version = serverVersion(ack) ?? state.version;
      state.version = version;
      state.save = nextSave;
      const answer: BatchAnswer = {
        n: Number(batch.n), chain: String(batch.prev ?? ''), ticks: state.ticks,
        version, hash: String(batch.hash ?? ''), ranked: true,
        pauseLeft: 600_000, ended: { reason: batch.end, ranked: true, locked: false },
      };
      state.retryEpochs.clear();
      wsRunState = null;
      return emptyAnswer(200, answer);
    }
    state.retryEpochs.clear();
    state.save = nextSave;
    const answer: BatchAnswer = {
      n: Number(batch.n), chain: String(batch.prev ?? ''), ticks: state.ticks,
      version: state.version, hash: String(batch.hash ?? ''), ranked: true, pauseLeft: 600_000,
      ...(batch.next && state.nextActSeed !== undefined
        ? { next: { n: Number(batch.act ?? 1) + 1, seed: state.nextActSeed } }
        : {}),
    };
    return emptyAnswer(200, answer);
  } catch (err) {
    restoreState(state, snapshot);
    return wsFailure(err);
  }
}

export function webTransport(base: string, build = onlineBuild(), page = globalThis.location?.hostname ?? '', self: string | null = onlinePage(), memory: { token: string | null } | null = null): Transport {
  const bearer = !!memory || !sameSite(page, new URL(base).hostname);
  const token = memory
    ? { get: () => memory.token, set: (value: string | null) => void (memory.token = value) }
    : {
        get: () => {
          try {
            return sessionStorage.getItem(TAB_TOKEN);
          } catch {
            return null;
          }
        },
        set: (value: string | null) => {
          try {
            if (value) sessionStorage.setItem(TAB_TOKEN, value);
            else sessionStorage.removeItem(TAB_TOKEN);
          } catch {
            // No session storage: signed in for this page alone.
          }
        },
      };
  return {
    ...(memory && { held: () => memory.token }),
    async sendBytes(path, bytes, type) {
      const held = bearer ? token.get() : null;
      const giveUp = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = giveUp ? setTimeout(() => giveUp.abort(), BYTES_WAIT_MS) : null;
      try {
        const response = await fetch(`${base}${path}`, {
          ...(giveUp && { signal: giveUp.signal }),
          method: 'POST',
          credentials: memory ? 'omit' : 'include',
          headers: { 'x-d2s-build': build, 'x-d2s-client': clientPlatform(), ...(self && { 'x-d2s-page': self }), 'content-type': type, ...(held && { authorization: `Bearer ${held}` }) },
          body: bytes as Uint8Array<ArrayBuffer>,
        });
        return { status: response.status, body: parse(await response.text()) };
      } catch {
        return { status: null, body: {} };
      } finally {
        if (timer !== null) clearTimeout(timer);
      }
    },
    async call(method, path, body, keepalive) {
      const held = bearer ? token.get() : null;
      const sent = bearer && SIGN_INS.includes(path) && body && typeof body === 'object' ? { ...body, session: 'bearer' } : body;
      const text = sent === undefined ? undefined : JSON.stringify(sent);
      const wsAnswer = await wsRunCall(method, path, sent, build, keepalive === true);
      if (wsAnswer) return wsAnswer;
      // Given up on after CALL_WAIT_MS, its answer's reading too (a stall can come mid-answer).
      const giveUp = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = giveUp ? setTimeout(() => giveUp.abort(), CALL_WAIT_MS) : null;
      try {
        const response = await fetch(`${base}${path}`, {
          ...(giveUp && { signal: giveUp.signal }),
          method,
          credentials: memory ? 'omit' : 'include',
          headers: { 'x-d2s-build': build, 'x-d2s-client': clientPlatform(), ...(self && { 'x-d2s-page': self }), ...(text !== undefined && { 'content-type': 'application/json' }), ...(held && { authorization: `Bearer ${held}` }) },
          ...(text !== undefined && { body: text }),
          ...(keepalive && (text?.length ?? 0) <= KEEPALIVE_MOST && { keepalive: true }),
        });
        const answer = { status: response.status, body: parse(await response.text()) };
        if (bearer) {
          const session = answer.body.session as { token?: string } | undefined;
          if (SIGN_INS.includes(path) && response.ok && session?.token) {
            token.set(session.token);
            delete session.token;
          }
          // SIGN OUT drops the tab's token whatever the server answers (HOR-8677), as the desktop app does.
          if (path === '/v1/auth/sign-out' || (response.status === 401 && !path.startsWith('/v1/auth/email/') && path !== '/v1/auth/handoff') || (response.ok && path === '/v1/me' && method === 'DELETE')) token.set(null);
        }
        if (method === 'POST') noteWsRunActions(path, sent, answer);
        return answer;
      } catch {
        if (bearer && path === '/v1/auth/sign-out') token.set(null);
        return { status: null, body: {} };
      } finally {
        if (timer !== null) clearTimeout(timer);
      }
    },
  };
}

/** The desktop app's way, where the page runs in it; else null. */
export function desktopTransport(base: string, build = onlineBuild()): Transport | null {
  const app = (globalThis as { d2app?: DesktopOnline }).d2app;
  if (!app?.online) return null;
  const online = app.online.bind(app);
  return {
    async call(method, path, body) {
      const wsAnswer = await wsRunCall(method, path, body, build, false);
      if (wsAnswer) return wsAnswer;
      try {
        const answer = await online(base, build, method, path, body === undefined ? undefined : JSON.stringify(body));
        const parsed = { status: answer.status, body: parse(answer.body) };
        if (method === 'POST') noteWsRunActions(path, body, parsed);
        return parsed;
      } catch {
        return { status: null, body: {} };
      }
    },
    // Where the preload has no sign-in in the browser, the screen offers the email code alone.
    ...(app.onlineSignIn && {
      async signInWith(provider: SignInProvider, lang: 'en' | 'ko') {
        try {
          const answer = await app.onlineSignIn!(base, build, provider, lang);
          return { status: answer.status, body: parse(answer.body) };
        } catch {
          return { status: null, body: {} };
        }
      },
      cancelSignIn: () => void app.onlineSignInCancel?.().catch(() => {}),
    }),
  };
}

/**
 * The player an online win's record names (Game.ts runRecord, HOR-7091): a placeholder in the old record's shape, as
 * the server names her by her account (online/src/player.ts).
 */
export const ONLINE_RECORD_PLAYER = 'online-player-0000';

/** The account as the server shows it. */
export interface OnlineAccount {
  id: string;
  name: string | null;
  created: number;
  state: 'active' | 'hidden' | 'banned';
  claimed: boolean;
  /** A moderator reset the name to a generic one (HOR-7092): the game asks for a name, saying why, until one is picked. */
  nameReset?: boolean;
  /** The server wants a beta invite code before this account plays online (HOR-7814): the game asks for it at once. */
  inviteNeeded?: boolean;
}

/**
 * A hidden or junk-loot account's standing, as `GET /v1/me/standing` answers it (HOR-9453, online/src/standing.ts):
 * each since when (ms, null where the log has none) and why in one of three kinds; its last appeal and the next it may send.
 */
export interface OnlineStanding {
  hidden: boolean;
  hiddenSince: number | null;
  hiddenWhy: 'replay' | 'script' | 'moderator' | null;
  junk: boolean;
  junkSince: number | null;
  junkWhy: 'replay' | 'script' | 'moderator' | null;
  appealed: number | null;
  nextAppeal: number | null;
}

/** An appeal's text, at most (online/src/standing.ts APPEAL_MOST). */
export const APPEAL_MOST = 2000;

/** The server's calls, by what they do. */
export class OnlineClient {
  readonly transport: Transport;
  constructor(transport: Transport) {
    this.transport = transport;
  }

  health() {
    return this.transport.call('GET', '/health') as Promise<Answer<{ turnstileSiteKey?: string | null }>>;
  }
  /** A code emailed to `address`: answered with its attempt's id (HOR-7484), which `verify` sends back. */
  requestCode(address: string, turnstile: string, lang: 'en' | 'ko') {
    return this.transport.call('POST', '/v1/auth/email/code', { address, turnstile, lang }) as Promise<Answer<{ sent?: boolean; expiresIn?: number; attempt?: string }>>;
  }
  /**
   * The code checked, with every attempt the game was answered for this address (HOR-7484): a code from an earlier
   * email signs in after NEW CODE too, and a stranger's guesses, which name none of them, never reach it.
   */
  verify(address: string, code: string, attempts: readonly string[] = []) {
    return this.transport.call('POST', '/v1/auth/email/verify', { address, code, ...(attempts.length && { attempts: [...attempts] }) }) as Promise<Answer<{ account: OnlineAccount; created: boolean }>>;
  }
  /** A Google or Discord sign-in's one-time code traded for a session, with the verifier the page started it with. */
  handoff(code: string, verifier: string) {
    return this.transport.call('POST', '/v1/auth/handoff', { code, verifier }) as Promise<Answer<{ account: OnlineAccount; created: boolean }>>;
  }
  /**
   * A place online (the cap, HOR-7092, online/src/gate.ts): in, or the place in the queue and the seconds before asking
   * again.
   */
  place() {
    return this.transport.call('POST', '/v1/place') as Promise<Answer<{ in: boolean; place?: number; retryAfter?: number }>>;
  }
  /** Online play's notice (HOR-7716): asked about once a minute in the camp and the menus; a run hears it in its batches. */
  notice() {
    return this.transport.call('GET', '/v1/notice') as Promise<Answer<Partial<OnlineNotice>>>;
  }
  /** The account, and how it signs in (HOR-7547: absent from a server before it). */
  me() {
    return this.transport.call('GET', '/v1/me') as Promise<Answer<{ account: OnlineAccount; methods?: SignInMethod[] }>>;
  }
  /** The account's standing (HOR-9453): absent (404) from a server before it. */
  standing() {
    return this.transport.call('GET', '/v1/me/standing') as Promise<Answer<{ standing: OnlineStanding }>>;
  }
  /** An appeal of that standing, free text, one a week: answered with the standing and its appeal. */
  appeal(text: string, build: string) {
    return this.transport.call('POST', '/v1/me/appeal', { text, build }) as Promise<Answer<{ standing: OnlineStanding }>>;
  }
  setName(name: string) {
    return this.transport.call('POST', '/v1/me/name', { name }) as Promise<Answer<{ account: OnlineAccount }>>;
  }
  /** A beta invite code redeemed for the signed-in account (HOR-7814): admitted to online play, for good. */
  redeemInvite(code: string) {
    return this.transport.call('POST', '/v1/me/invite', { code }) as Promise<Answer<{ account: OnlineAccount }>>;
  }
  signOut() {
    return this.transport.call('POST', '/v1/auth/sign-out');
  }
  deleteAccount() {
    return this.transport.call('DELETE', '/v1/me');
  }
  /** The save, and Hardcore's heroes the tail rule locks (none in Softcore). */
  /** `copy`: COPY TO OFFLINE's read (HOR-8637), read-only, which the server answers while online play is shut too. */
  load(mode: 'softcore' | 'hardcore', copy = false, run?: string) {
    const query = copy ? '?copy=1' : run ? `?run=${encodeURIComponent(run)}` : '';
    return this.transport.call('GET', `/v1/save/${mode}${query}`) as Promise<Answer<{ version: number; save: Record<string, unknown>; hash: string; locked?: LockedHero[]; redrafts?: unknown }>>;
  }
  /**
   * The beta's one sign-in (HOR-8709): the beta server checks live's session with live and signs in to the beta account
   * keyed on the live one. `token`: live's, where the page holds it (the website's); null from the desktop app, whose main
   * process puts it in. `build`: the one live is asked with. `fresh`: the beta account holds nothing yet.
   */
  liveSignIn(token: string | null, build: string) {
    return this.transport.call('POST', '/v1/auth/live', { ...(token && { token }), build }) as Promise<Answer<{ account: OnlineAccount; created: boolean; fresh?: boolean }>>;
  }
  /**
   * COPY MY LIVE SAVE's hand-over (HOR-8709): `save`, the player's live save as live sent it, made this beta account's
   * save in `mode`. The beta server alone answers it (404 anywhere else); refused 409 `beta_held`, with what the beta save
   * holds (`held`), where that holds progress and `replace` isn't set.
   */
  betaCopy(mode: 'softcore' | 'hardcore', save: Record<string, unknown>, replace = false) {
    return this.transport.call('POST', `/v1/save/${mode}/beta-copy`, { save, ...(replace && { replace: true }) }) as Promise<Answer<{ version: number; copied?: boolean; held?: { gold: number; upgrades: number; gear: number }; replaced?: { gold: number; upgrades: number; gear: number } }>>;
  }
  /** `run`: the run this page plays, on a call made inside it (HOR-7601: the server takes no other while a run is open). */
  act(mode: 'softcore' | 'hardcore', base: number, actions: unknown[], keepalive = false, run?: string) {
    return this.transport.call('POST', `/v1/save/${mode}/actions`, { base, actions, ...(run && { run }) }, keepalive) as unknown as Promise<Answer<ActAnswer>>;
  }
  /** The run still open and the heroes Hardcore's tail rule locks (HOR-7089, run.ts). */
  runState(mode: 'softcore' | 'hardcore') {
    return this.transport.call('GET', `/v1/run/${mode}`) as unknown as Promise<Answer<RunState>>;
  }
  /** A run's ticket. */
  runStart(mode: 'softcore' | 'hardcore', ask: RunAsk) {
    return this.transport.call('POST', `/v1/run/${mode}/start`, ask) as unknown as Promise<Answer<RunTicket & RunTrouble>>;
  }
  /** A run's batch (`keepalive` as the page closes: its last). */
  runBatch(mode: 'softcore' | 'hardcore', batch: unknown, keepalive = false) {
    return this.transport.call('POST', `/v1/run/${mode}/batch`, batch, keepalive) as unknown as Promise<Answer<BatchAnswer & RunTrouble>>;
  }
  /** A Hardcore run's tail, the turns since its last batch kept on the device. */
  runTail(mode: 'softcore' | 'hardcore', tail: unknown) {
    return this.transport.call('POST', `/v1/run/${mode}/tail`, tail) as unknown as Promise<Answer<{ stored: boolean; locked: boolean } & RunTrouble>>;
  }
  /** A run found open as the page opened again: it ends. */
  runEnd(mode: 'softcore' | 'hardcore', run: string) {
    return this.transport.call('POST', `/v1/run/${mode}/end`, { run }) as unknown as Promise<Answer<Partial<BatchAnswer> & RunTrouble>>;
  }
  /** A run's proof as its player sees it: how it ended, ranked or not, and whether its replay is done. */
  runProof(mode: 'softcore' | 'hardcore', run: string) {
    return this.transport.call('GET', `/v1/run/${mode}/${encodeURIComponent(run)}`) as unknown as Promise<Answer<{ run: string; reason: string | null; ranked: boolean; proof: string | null; locked?: boolean }>>;
  }
  /**
   * LAY TO REST (HOR-7092, the owner's decision 9): a Hardcore hero locked 24 hours or more, her tail never come, buried
   * as a death; the answer carries the save after it. Refused 409 `too_soon` (with `lockedSince` and `restAt`) before
   * the 24 hours, 409 `not_locked` for a hero who isn't waiting.
   */
  layToRest(cls: string) {
    return this.transport.call('POST', '/v1/run/hardcore/lay-to-rest', { cls }) as unknown as Promise<Answer<{ cls: string; run: string; buried: boolean; version: number; hash: string; save: Record<string, unknown>; lockedSince?: number; restAt?: number }>>;
  }
  /** A GET of the online boards (HOR-7091, online/src/boards.ts): `path` as the old leaderboard's (/boards/tier-3). */
  boards(path: string) {
    return this.transport.call('GET', `${ONLINE_BASE}${path}`);
  }
  claim(saves: unknown[]) {
    return this.transport.call('POST', '/v1/claim', { saves }) as Promise<Answer<{ granted: { mode: string; wings: boolean; glow: string[] }[]; refused: { mode: string; why: string }[] }>>;
  }
}

/** What the server answers a batch of actions (online/src/account.ts ActAnswer). */
export interface ActAnswer {
  version: number;
  applied: { seed: number; stamp: number }[];
  refused?: { at: number; error: string };
  hash: string;
  save?: Record<string, unknown>;
}

/** What a run's start asks for (online/src/runs.ts start). */
export interface RunAsk {
  cls: string;
  kind: 'run' | 'continue' | 'terror' | 'replay' | 'craft' | 'siege';
  difficulty: string;
  tier: number | null;
  /** The game data's hash (dataHash.ts), and the copy's version and hash: the run starts from the server's save. */
  data: string;
  version: number;
  hash: string;
  /**
   * The ask's key (HOR-7491), the same on every try of one start: an ask whose answer was lost on the way, asked again
   * with it, is answered with the run its first try opened (online/src/runs.ts start), never that run ended as a reload.
   */
  key?: string;
  /**
   * The integrity note (diagnostics.ts integrityNote, online/src/integrity.ts): the desktop app's check of its own
   * app.asar and the page's outside scripts by short name. A signal for a moderator; the server never refuses for it,
   * but replays nothing of an account whose start says `foreign`, another app's copy of the game (HOR-9107).
   */
  integrity?: { asar: 'ok' | 'patched' | 'unknown' | 'foreign'; page: string[] };
}

/** A run's ticket (online/src/runs.ts Ticket). */
export interface RunTicket {
  run: string;
  cls: string;
  kind: RunAsk['kind'];
  mode: 'softcore' | 'hardcore';
  difficulty: string;
  tier: number | null;
  seed: number;
  act: { n: number; seed: number };
  now: number;
  build: string;
  data: string;
  every: number;
  silence: number;
  /** The pauses a ranked run may take (ms; decision 8). */
  pause?: number;
  chain: string;
}

/** How a run ended (online/src/runs.ts end). */
export interface RunEnded {
  reason: 'death' | 'won' | 'quit' | 'left' | 'silence' | 'speed' | 'refused' | 'reload';
  ranked: boolean;
  locked?: boolean;
  replay?: string;
}

/** A batch's answer (online/src/runs.ts batch). */
export interface BatchAnswer {
  n: number;
  chain: string;
  ticks: number;
  version: number;
  hash: string;
  ranked: boolean;
  /** The pause the run may still take and rank, as of this batch (ms; decision 8). */
  pauseLeft?: number;
  next?: { n: number; seed: number };
  ended?: RunEnded;
  save?: Record<string, unknown>;
  /** Online play's notice, where there's one (HOR-7716): an update coming, or online shut. */
  notice?: OnlineNotice;
  /** The rule that took the run off the board, on every answer once it's unranked (HOR-9459). */
  unranked?: UnrankedCause;
}

/** What a refused run call carries: where the server stands (behind, differs, run_over). */
export interface RunTrouble {
  ended?: RunEnded;
  act?: { n: number; seed: number };
  version?: number;
  hash?: string;
  save?: Record<string, unknown>;
  cls?: string;
}

/** The run still open and the heroes locked (online/src/runs.ts state). */
export interface RunState {
  /** The run still open, and `quiet`: ms since its last batch, on Softcore's old 30 s rhythm (runLimits.ts quietOf). */
  open: { run: string; cls: string; kind: string; started: number; batches: number; ticks: number; acts: number; chain: string; quiet: number } | null;
  locked: LockedHero[];
  /**
   * Runs settled without their tail in the last week, their heroes alive (HOR-9228; online/src/runs.ts settledWithout):
   * a tail this device still holds for one is sent all the same (run.ts recoverRuns). Absent from a server before it.
   */
  settled?: string[];
}

/**
 * A Hardcore hero the tail rule locks (online/src/runs.ts locked): since when (`lockedSince`, ms: her run's end), from
 * when her player may lay her to rest (`restAt`, 24 hours on: decision 9), and from when the server settles her run
 * from what it holds if no tail has come (`settleAt`, 2 minutes on: HOR-9228; absent from a server before it).
 */
export interface LockedHero {
  cls: string;
  run: string;
  reason: string | null;
  replay: string | null;
  lockedSince: number;
  restAt: number;
  settleAt?: number;
}
