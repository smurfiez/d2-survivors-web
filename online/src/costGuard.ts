// Work refused before it's done, for copies of the game (HOR-9409, the owner's 14 Dec approval of the proposal of
// 13 Dec): what a call from somewhere we never serve would cost is spent on nothing, and counted.
//
// - **Origins** (`originVerdict`): a call to /v1/ whose Origin header is there and isn't one of ALLOWED_ORIGINS. Only a
//   browser sends one, and no browser on another origin can read our answer anyway (http.ts withCors), so its work was
//   spent for nobody. Calls with no Origin (the desktop app, older apps, the owner's tools, internal jobs) and the
//   sign-in's own pages (/auth/, outside /v1/) never are.
// - **Foreign run starts** (`foreignStart`): a new run asked by a client that says, in this call, it's another app's
//   copy: its integrity note (`foreign`, desktop/asarIntegrity.ts) or its User-Agent (integrity.ts agentApart). Judged
//   by the call alone, never by the account's mark: the same account on the official app plays at once, and nothing is
//   written for it. A run under way, saves, recovery and moving to the official app never ask it.
//
// Each has a switch, `off`, `count` or `enforce`: `count`, its default, refuses nothing and counts what it would have
// refused (`would-origin`, `would-foreign`), so the owner judges the numbers before anything is refused (HOR-9409: a
// week counting). The counts are by route class and outcome alone (opsCheck.ts countRoute, D1 `route_minutes`): no
// account, address, User-Agent, build or token.
import type { Env } from './env.ts';
import { allowedOrigin } from './http.ts';
import { agentApart } from './integrity.ts';

export type Switch = 'off' | 'count' | 'enforce';

/** A switch's value as set, `fallback` where it's unset or unreadable. */
export function switchOf(value: string | undefined, fallback: Switch): Switch {
  const v = value?.trim().toLowerCase();
  return v === 'off' || v === 'count' || v === 'enforce' ? v : fallback;
}

/** What a call to the API is, for its counts: never more than this. */
export type RouteClass = 'run-start' | 'run-play' | 'run-end' | 'run-read' | 'save' | 'board' | 'replay-lease' | 'replay-kit' | 'auth' | 'beta' | 'notice' | 'admin' | 'other';

export function routeClass(pathname: string): RouteClass {
  if (pathname.startsWith('/auth/') || pathname.startsWith('/v1/auth/')) return 'auth';
  if (pathname.startsWith('/v1/lb/')) return 'board';
  if (pathname.startsWith('/v1/admin/')) return 'admin';
  if (pathname === '/v1/notice') return 'notice';
  if (pathname.startsWith('/v1/replays/kit/')) return 'replay-kit';
  if (pathname.startsWith('/v1/replays/')) return 'replay-lease';
  if (pathname.startsWith('/v1/beta/')) return 'beta';
  if (pathname.startsWith('/v1/save/')) return 'save';
  const run = /^\/v1\/run\/[a-z]+(\/start|\/batch|\/tail|\/end|\/lay-to-rest)?/.exec(pathname);
  if (run) return run[1] === '/start' ? 'run-start' : run[1] === '/batch' || run[1] === '/tail' ? 'run-play' : run[1] ? 'run-end' : 'run-read';
  return 'other';
}

/**
 * What the call's answer was, for its counts. Two controls answer `forbidden_origin` (HOR-9409's review): ORIGIN_EARLY
 * (`refused-origin`) and, since HOR-7092, a cookie session's write from a page we don't serve (session.ts,
 * `refused-session-origin`); counted apart, so the first says only what the switch adds.
 *
 * What a switch at `count` would have refused is counted once more, by what came of the call (HOR-9409's second
 * review), so the week's counts say which calls refusing would spare and which ended anyway:
 * - `would-origin` / `would-foreign`: answered under 400, the work done;
 * - `would-origin-rejected` / `would-foreign-rejected`: refused anyway for something else (a 4xx);
 * - `would-origin-error` / `would-foreign-error`: a server error (5xx);
 * - `would-origin-session`: refused anyway by the cookie session's own origin check;
 * - `would-both`: a call both switches would refuse, counted under each as well (their overlap, never to be added).
 * Each is a call, never a measure of CPU or bandwidth: bytes are counted only where the answer says its length.
 */
export type Outcome =
  | 'ok'
  | 'refused'
  | 'error'
  | 'refused-origin'
  | 'refused-session-origin'
  | 'refused-foreign'
  | 'kit-refused'
  | 'would-origin'
  | 'would-origin-rejected'
  | 'would-origin-error'
  | 'would-origin-session'
  | 'would-foreign'
  | 'would-foreign-rejected'
  | 'would-foreign-error'
  | 'would-both';

/** The outcome of an answer by its status and error code; `early`, whether ORIGIN_EARLY itself refused it. */
export function outcomeOf(cls: RouteClass, status: number, code: string | null, early = false): Outcome {
  if (code === ORIGIN_REFUSED) return early ? 'refused-origin' : 'refused-session-origin';
  if (code === FOREIGN_REFUSED) return 'refused-foreign';
  if (cls === 'replay-kit' && status === 404) return 'kit-refused';
  if (status >= 500) return 'error';
  return status >= 400 ? 'refused' : 'ok';
}

/** What came of a call a switch at `count` would have refused (Outcome above). */
export function wouldOutcome(kind: 'origin' | 'foreign', status: number, code: string | null): Outcome {
  if (kind === 'origin' && code === ORIGIN_REFUSED) return 'would-origin-session';
  if (status >= 500) return `would-${kind}-error`;
  return status >= 400 ? `would-${kind}-rejected` : `would-${kind}`;
}

/** The run starts FOREIGN_RUNS at `count` would have refused, marked by the run route for `handle` to count once answered. */
export const wouldForeign = new WeakSet<Request>();

export const ORIGIN_REFUSED = 'forbidden_origin';
export const FOREIGN_REFUSED = 'official_app_needed';
/** What a foreign client's player is told: plainly, once, and that nothing of theirs is lost. */
export const FOREIGN_MESSAGE = 'Online play needs the official D2 Survivors app. Download it free at https://d2survivors.example/. Your heroes and saves are kept.';

/**
 * Whether a call is one from a browser page on an origin we don't serve, to /v1/: `refuse` with ORIGIN_EARLY at
 * `enforce`, `would` at `count` (its default), null where it isn't one or the switch is `off`.
 */
export function originVerdict(request: Request, env: Env, pathname: string): 'refuse' | 'would' | null {
  const mode = switchOf(env.ORIGIN_EARLY, 'count');
  if (mode === 'off' || !pathname.startsWith('/v1/')) return null;
  if (!request.headers.get('origin') || allowedOrigin(request, env)) return null;
  return mode === 'enforce' ? 'refuse' : 'would';
}

/**
 * Whether a run start is from a client that says, in this call, it's another app's copy (`foreign`: its integrity note
 * says so, or `agent`, its User-Agent's mark, is set): `refuse` with FOREIGN_RUNS at `enforce` (its
 * default, HOR-9404), `would` at `count`, null otherwise.
 */
export function foreignStart(env: Env, foreign: boolean, agent: string | null): 'refuse' | 'would' | null {
  if (!foreign && !agent) return null;
  const mode = switchOf(env.FOREIGN_RUNS, 'enforce');
  return mode === 'off' ? null : mode === 'enforce' ? 'refuse' : 'would';
}

/**
 * Whether copies of the game are refused online play whole (HOR-9404; the owner's call: a server is paid for by
 * whoever runs it, for its own app): FOREIGN_RUNS, on unless `off` or `count`,
 * which leave the silent mark alone (account.ts `markForeign`).
 */
export const copiesRefused = (env: Env) => switchOf(env.FOREIGN_RUNS, 'enforce') === 'enforce';

/** The calls play is made of: a run's, a save's, a replay's lease or kit, the beta's pack, a place online and a claim. Never the boards the website reads, the notice or the sign-in. */
const PLAY = /^\/v1\/(?:(?:run|save|replays|beta)\/|(?:place|claim)$)/;

/**
 * Whether a call is play asked by a copy of the game that its User-Agent gives away, refused before its session is read:
 * a phone's (we ship no phone version), or an Electron app that isn't ours by its name or its Electron (`agentApart`: so
 * the Worker goes up before a release that raises Electron, or its players can't play). A copy whose calls hide it is
 * refused by its run's start or first batch, and from then on by its account's mark (account.ts `refuseCopy`).
 */
export function copyCall(request: Request, env: Env, pathname: string): boolean {
  if (!PLAY.test(pathname) || !copiesRefused(env)) return false;
  const agent = (request.headers.get('user-agent') ?? '').slice(0, 512);
  if (/\bElectron\//.test(agent)) return agentApart(agent, request.headers.get('origin')) !== null;
  return /\b(?:iPhone|iPad|iPod|Android)\b/.test(agent);
}
