// The online server's Worker (HOR-7087): the API's routes, and the hourly sweep. Stateless: the directory is D1's,
// each account's save its own object's (account.ts). The API: docs/reference/online.md.

import { withS3Buckets } from './s3Bucket.ts';
import { AccountObject, askAccount, callAccount, RENEWED_HEADER, type AccountCall, type ModeState } from './account.ts';
import { accountById, deleteAccount, mayPlay, publicAccount, signInMethods, type Account } from './accounts.ts';
import { claim } from './claims.ts';
import { checkCode, loadCall, pastShutCall, requestCode, smokeCall } from './emailCode.ts';
import { betaCopyEnv, MODES, type Env, type Mode } from './env.ts';
import { BATCH_BODY_MOST, TAIL_BODY_MOST } from './runLimits.ts';
import { ACTIONS_BODY_MOST, ApiError, BETA_COPY_BODY_MOST, allowedOrigin, buildOld, compareBuilds, errorResponse, json, pageOld, preflight, readBuild, readJson, readPage, withCors } from './http.ts';
import { closedError, closedExtra, noticeOf, shutState, startRefused, type Shut } from './shut.ts';
import { sweep } from './limits.ts';
import { cleanName } from '../../src/leaderboard/name.ts';
import { claimName, nameTaken } from './names.ts';
import { clearedCookie, endSession, playingSession, renewal, renewedCookie, requireSession, tellAdmitted, type PlayingSession } from './session.ts';
import { consume, noteBoot, pullReplays, Replayer, shelveLostAtBoot, sweepOldLogs, sweepChecking, sweepRefused, sweepReplays } from './replayer.ts';
import type { ReplayMessage } from './replays.ts';
import { boards } from './boards.ts';
import { refreshTop } from './topUse.ts';
import { admin, applyWaves, logged, sweepModeration } from './moderation.ts';
import { inviteNeeded, invitesOn, mayPlayOnline, redeemInvite } from './invites.ts';
import { finishSignIn, startSignIn, takeHandoff } from './oauth.ts';
import { liveSignIn } from './liveSignIn.ts';
import { betaSave, takePack } from './beta.ts';
import type { Provider } from './providers.ts';
import { askGate, Gate } from './gate.ts';
import { CHECK_CRON, checkAlerts, countAnswer, countRefusedStart, countRoute, flushAnswers } from './opsCheck.ts';
import { FOREIGN_MESSAGE, FOREIGN_REFUSED, ORIGIN_REFUSED, foreignStart, copyCall, originVerdict, outcomeOf, routeClass, wouldForeign, wouldOutcome } from './costGuard.ts';
import { withOverloadRetries } from './d1Retry.ts';
import { isShardCall, serveShard, SHARD_PATH, withShards } from './shards.ts';
import { entry } from './slowLog.ts';
import { kitAllowed, serveKit } from './playerKits.ts';
import { agentApart, foreignApp, officialApp, ourMacApp, stopForeignApp } from './integrity.ts';
import { AGAIN_OFF_S, drop as dropLease, HELD_MOST, lease as leaseJob, netOf, readVerdict, report as reportLease, shareOf, sweepPlayerReplays, VERDICT_BODY_MOST } from './playerReplays.ts';
import { replayDials } from './replayCost.ts';
import { sweepBoards } from './storeSweep.ts';
import { appeal, standingOf } from './standing.ts';

export { AccountObject, Gate, Replayer };

/** How long a caller the door's limiter refused is told to wait: its window's length (wrangler.toml's `period`). */
export const PLACE_WAIT_S = 60;

/** The first release with COPY TO OFFLINE on a shut server (HOR-8637). */
export const COPY_BUILD = '20261130.1';
/** The calls COPY TO OFFLINE takes (HOR-9749): the account, its sign-in and out, and the save's read-only read. */
function copyPath(method: string, pathname: string, search: URLSearchParams): boolean {
  if (pathname === '/v1/me') return method === 'GET' || method === 'DELETE';
  if (/^\/v1\/auth\/(email\/(code|verify)|handoff|sign-out)$/.test(pathname)) return method === 'POST';
  return method === 'GET' && /^\/v1\/save\/(softcore|hardcore)$/.test(pathname) && search.get('copy') === '1';
}

/**
 * GET /turnstile (HOR-7088): the desktop app's Turnstile check, which its page can't run (it never leaves app://): the
 * app's main process opens this page in a window of its own, unseen unless Cloudflare wants a tick, and reads the
 * token from its title (desktop/online.ts). Outside /v1/, as a page carries no build. 404 where there's no widget.
 */
function turnstilePage(env: Env): Response {
  const key = env.TURNSTILE_SITE_KEY;
  if (!key || !/^[A-Za-z0-9_-]{1,64}$/.test(key)) throw new ApiError(404, 'not_found', 'No such call.');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>D2 Survivors</title>
<style>html,body{margin:0;height:100%;background:#000;display:grid;place-items:center}</style></head><body><div id="check"></div>
<script>
function go() {
  turnstile.render('#check', {
    sitekey: '${key}',
    appearance: 'interaction-only',
    language: new URLSearchParams(location.search).get('lang') === 'ko' ? 'ko' : 'en',
    'before-interactive-callback': function () { document.title = 'interactive'; },
    callback: function (token) { document.title = 'token:' + token; },
    'error-callback': function () { document.title = 'failed'; },
    'expired-callback': function () { document.title = 'failed'; },
  });
}
</script>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=go" async defer></script>
</body></html>`;
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY' } });
}

/**
 * The account the call's session signs in, active or hidden; a 401 or 403 otherwise. The one gate of online play: a
 * banned account is refused (403 `banned`), and where beta invites are on, one not admitted (403 `invite_needed`,
 * invites.ts, HOR-7814). Every call that plays or names an account passes here; sign-in, sign-out, deleting the account
 * and redeeming a code don't. With SESSIONS_IN_OBJECTS on, a playing call's `s2` session passes the same gate in its
 * account's object instead (`player`, account.ts authorize, HOR-7592).
 */
async function signedIn(request: Request, env: Env, now: number): Promise<Account> {
  // The session and its account in one statement (HOR-7539: two a call were most of D1's load).
  const { row: account } = await requireSession(request, env, now);
  if (!account) throw new ApiError(401, 'unauthorized', 'Sign in first.');
  mayPlay(account);
  mayPlayOnline(env, account);
  return account;
}

/** Whether an account's app may be leased players' replays (HOR-8447): active (never hidden or banned), and admitted. */
const mayPlayerReplay = (env: Env, account: Account) => account.state === 'active' && !inviteNeeded(env, account);

/**
 * What every call of players' replays asks first, the lease's and the kit's alike (HOR-9409): `off` for an app that
 * may not replay (`mayPlayerReplay`) or while online is shut; `foreign` for another app's copy by its User-Agent
 * (integrity.ts agentApart, HOR-9112); null for one that may go on. The dial's share and a stopped app are each
 * route's own (a lease's verdict still counts for an app the share has since left out; playerReplays.ts leaseJob and
 * playerKits.ts kitAllowed read `stopped`).
 */
async function replayRefusal(request: Request, env: Env, account: Account, now: number): Promise<'off' | 'foreign' | null> {
  if (!mayPlayerReplay(env, account) || (await shutState(env, now)).shut) return 'off';
  return agentApart(request.headers.get('user-agent'), request.headers.get('origin')) ? 'foreign' : null;
}

/** Who a playing call is for (HOR-7592): the account, and its `s2` session where it has one, which its object checks. */
interface Player {
  id: string;
  /** The account's creation time: D1's for an `s1` session; for an `s2` one, the object's own (0 here). */
  created: number;
  session: PlayingSession | null;
  /** An `s1` session's account row, read with it from D1. */
  row?: Account;
}

/**
 * A playing call's account (a save's, a run's, the door, /v1/me), by its session: with SESSIONS_IN_OBJECTS on, an `s2`
 * one checked here as far as its signature and outer limit go, with no D1 call, its object checking the rest
 * (account.ts authorize); otherwise in D1, with its account row, as before (`signedIn`).
 */
async function player(request: Request, env: Env, now: number): Promise<Player> {
  const session = await playingSession(request, env, now);
  if (session) return { id: session.account, created: 0, session };
  const account = await signedIn(request, env, now);
  return { id: account.id, created: account.created, session: null, row: account };
}

/** A call to an account's object, as `who` (any account call, its account added). */
type PlayerCall = AccountCall extends infer C ? (C extends AccountCall ? Omit<C, 'account'> : never) : never;

/**
 * `call` asked of `who`'s object: an `s2` session's carried for the object to check (HOR-7592), and where the object
 * renewed a cookie session, its cookie goes with the call's answer (session.ts renewedCookie).
 */
async function askAs(request: Request, env: Env, who: Player, call: PlayerCall, now: number): Promise<Response> {
  // Not our own app's by its User-Agent: what a marked account is refused play by (HOR-9404, account.ts refuseCopy).
  const apart = !officialApp(request.headers.get('user-agent'), request.headers.get('origin'));
  const answer = await askAccount(env, { ...call, ...(apart && { apart }), account: { id: who.id, created: who.created }, ...(who.session && { auth: { session: who.session.id } }) } as AccountCall);
  const renewed = Number(answer.headers.get(RENEWED_HEADER));
  if (who.session && renewed > 0) renewedCookie(request, who.session, renewed, now);
  return answer;
}

/** An object's refusal as the API's error. */
async function refusal(answer: Response): Promise<ApiError> {
  const { error, message, ...extra } = (await answer.json()) as { error?: string; message?: string } & Record<string, unknown>;
  return new ApiError(answer.status, error ?? 'unauthorized', message ?? 'Sign in first.', extra);
}

/**
 * `who`'s session checked alone, where the call asks no object anything else (the door): an `s2` one by its Softcore
 * object (HOR-7592); an `s1` one has been, by `player`.
 */
async function checked(request: Request, env: Env, who: Player, now: number): Promise<void> {
  if (!who.session) return;
  const answer = await askAs(request, env, who, { op: 'authCheck', mode: 'softcore', now }, now);
  if (!answer.ok) throw await refusal(answer);
}

/** An account object's answer, as the API's: its status and body, no-store. */
async function passOn(answer: Response): Promise<Response> {
  const body = (await answer.json()) as { error?: string };
  // A copy of the game its account's object refused (HOR-9404): thrown, so it's counted as the door's refusals are.
  if (answer.status === 403 && body.error === FOREIGN_REFUSED) throw new ApiError(403, FOREIGN_REFUSED, FOREIGN_MESSAGE);
  return json(answer.status, body);
}

/** Answers one request at `now` (ms). */
export async function handle(request: Request, env: Env, now: number): Promise<Response> {
  const origin = allowedOrigin(request, env);
  if (request.method === 'OPTIONS') return preflight(origin);
  // What the call is, for its counts (HOR-9409, costGuard.ts): its route class alone.
  const cls = routeClass(new URL(request.url).pathname);
  // A browser page on another origin calling /v1/ (HOR-9409): it can't read our answer, so with ORIGIN_EARLY at
  // `enforce` nothing is done for it; at `count` (the default) it's answered as before and counted once answered, by
  // what came of it (costGuard.ts wouldOutcome), as is a run start FOREIGN_RUNS would refuse (`wouldForeign`).
  const fromElsewhere = originVerdict(request, env, new URL(request.url).pathname);
  /** The call's counts: its answer, and what a switch at `count` would have refused. `bytes` null where unknown. */
  const counted = (status: number, code: string | null, bytes: number | null = null) => {
    countRoute(env, cls, outcomeOf(cls, status, code, fromElsewhere === 'refuse'), bytes, now);
    const foreign = wouldForeign.has(request);
    if (fromElsewhere === 'would') countRoute(env, cls, wouldOutcome('origin', status, code), bytes, now);
    if (foreign) countRoute(env, cls, wouldOutcome('foreign', status, code), bytes, now);
    if (foreign && fromElsewhere === 'would') countRoute(env, cls, 'would-both', bytes, now);
  };
  try {
    if (fromElsewhere === 'refuse') throw new ApiError(403, ORIGIN_REFUSED, "This origin can't call the API from a browser.");
    let answer = await route(request, env, now);
    // A cookie session the call renewed (session.ts): its cookie goes with the answer, unless the answer sets its own.
    const renewed = renewal(request);
    if (renewed && !answer.headers.has('set-cookie')) {
      answer = new Response(answer.body, answer);
      answer.headers.append('set-cookie', renewed);
    }
    // Counted for the error rate's alert (opsCheck.ts, HOR-7538), as each answer below.
    countAnswer(env, answer.status, null, now);
    const length = answer.headers.get('content-length');
    counted(answer.status, null, length !== null && /^\d+$/.test(length) ? Number(length) : null);
    return withCors(answer, origin);
  } catch (error) {
    if (error instanceof ApiError) {
      countAnswer(env, error.status, error.code, now);
      counted(error.status, error.code);
      return withCors(errorResponse(error), origin);
    }
    console.error('unhandled', error);
    countAnswer(env, 500, 'internal', now);
    counted(500, 'internal');
    return withCors(errorResponse(new ApiError(500, 'internal', 'Something went wrong on the server.')), origin);
  }
}

async function route(request: Request, env: Env, now: number): Promise<Response> {
  const { pathname, searchParams } = new URL(request.url);
  const method = request.method;
  if (pathname === '/health' && method === 'GET') return json(200, { ok: true, service: 'd2s-online', environment: env.ENVIRONMENT, turnstileSiteKey: env.TURNSTILE_SITE_KEY || null });
  if (pathname === '/turnstile' && method === 'GET') return turnstilePage(env);
  // Google and Discord (HOR-7092, oauth.ts): the browser's way there and back, outside /v1/ as a redirect carries no build.
  const signIn = /^\/auth\/(google|discord)\/(start|callback)$/.exec(pathname);
  if (signIn) {
    if (method !== 'GET') throw new ApiError(405, 'method_not_allowed', `${pathname} takes GET.`);
    const provider = signIn[1] as Provider;
    return signIn[2] === 'start' ? startSignIn(request, env, provider, now) : finishSignIn(request, env, provider, now);
  }
  if (!pathname.startsWith('/v1/')) throw new ApiError(404, 'not_found', 'No such call.');
  const want = (allowed: string) => {
    if (method !== allowed) throw new ApiError(405, 'method_not_allowed', `${pathname} takes ${allowed}.`);
  };
  // Play asked by a copy of the game its User-Agent gives away, a phone's too (HOR-9404): refused before anything is read.
  if (copyCall(request, env, pathname)) throw new ApiError(403, FOREIGN_REFUSED, FOREIGN_MESSAGE);
  // The boards (HOR-7091): read by anyone, with or without a session, from any build (boards.ts).
  if (pathname.startsWith('/v1/lb/')) return boards(request, env, now, pathname.slice('/v1/lb'.length));
  // The moderator's calls, behind the admin key (moderation.ts).
  if (pathname.startsWith('/v1/admin/')) return admin(request, env, now, pathname.slice('/v1/admin'.length));
  // Online play's notice (HOR-7716, shut.ts): shut or open, an update coming and when, the owner's line, the server's
  // time. Asked by the game about once a minute in the camp and the menus, by anyone and from any build; never cached.
  if (pathname === '/v1/notice') {
    want('GET');
    return json(200, noticeOf(await shutState(env, now), now));
  }
  // The game's build (http.ts): one older than MIN_BUILD is refused, but for an open run's batches, tail and end, which
  // finish on the build the run started on (the owner's decision 10, 8 Nov); the account object checks it's the run's.
  // And its own moves, the save actions sent from inside it (Tools of the Trade's picks, a smith's window mid-run): the
  // run plays them as it plays its batches, so an update mid-run lost every craft under way (HOR-9153). The call must
  // name the run; the account object takes it only from the open run, on its build (account.ts `oldBuild`).
  // A beta page from a commit older than the one /next/ serves is old the same way (HOR-8106, shut.ts PageMin): the
  // beta's pages all call as `dev`, so each says its commit's time (X-D2S-Page), and the beta update raises the minimum.
  const read = readBuild(request, env);
  const { build } = read;
  const page = readPage(request);
  const pageMin = page ? (await shutState(env, now)).pageMin : null;
  const old = read.old || pageOld(page, pageMin);
  const runsOn = method === 'POST' && /^\/v1\/(run\/(softcore|hardcore)\/(batch|tail|end)|save\/(softcore|hardcore)\/actions)$/.test(pathname);
  const oldRefused = () => buildOld(env, read.old ? undefined : pageMin?.commit);
  // Online play closed for good (the owner's shut, no update under way): an old app still signs in and takes its save to
  // offline play (HOR-9749), from the first build that has COPY TO OFFLINE. One before it hears of the new build.
  const closedCopy = async () => {
    if (!read.old || !copyPath(method, pathname, searchParams) || compareBuilds(build, COPY_BUILD) < 0) return false;
    const state = await shutState(env, now);
    return state.shut && !state.update;
  };
  if (old && !runsOn && !(await closedCopy())) throw oldRefused();
  // Shut, or an update coming (shut.ts), as this call meets it: null where staging's smoke key passes, while an update
  // holds online play (HOR-7716), so the update's checks play before players are let back in.
  const held = async (): Promise<Shut | null> => {
    const state = await shutState(env, now);
    return state.update && pastShutCall(request, env) ? null : state;
  };
  // A call that starts or changes play, refused while shut: 503 closed, with the owner's line (and the update's times).
  const needOpen = async () => {
    const state = await held();
    if (state?.shut) throw closedError(state, now);
  };
  // An account's save in a mode (HOR-7088): GET it, POST its actions; staging's smoke may set its gold, open Terror's
  // tiers for a class (HOR-7091), and set the save whole (HOR-7810: the beta update's honest clear, updateClear.ts).
  // The beta server alone takes a player's live save as their beta save (HOR-8709, COPY MY LIVE SAVE: betaCopyEnv).
  const save = /^\/v1\/save\/(softcore|hardcore)(\/actions|\/smoke-gold|\/smoke-terror|\/smoke-save|\/beta-copy)?$/.exec(pathname);
  if (save) {
    const mode = save[1] as Mode;
    want(save[2] ? 'POST' : 'GET');
    // Its session: an `s1` one in D1 here, an `s2` one in its object as the call reaches it (HOR-7592).
    const who = await player(request, env, now);
    // COPY TO OFFLINE's read (HOR-8637, `?copy=1`): the save as it stands, read-only (no place taken at the door, no
    // backup, no upgrade written), and let through while shut, so a player can always take their save to offline play.
    const copy = !save[2] && searchParams.get('copy') === '1';
    // Shut (shut.ts): 503 closed, with the owner's line; but for a run's own moves (below) and COPY TO OFFLINE's read.
    const state = await held();
    const shut = state?.shut ? state : null;
    if (shut && save[2] !== '/actions' && !copy) throw closedError(shut, now);
    if (!save[2]) return passOn(await askAs(request, env, who, { op: 'load', mode, now, ...(copy && { copy: true }) }, now));
    if (save[2] === '/smoke-terror') {
      if (!smokeCall(request, env)) throw new ApiError(404, 'not_found', 'No such call.');
      const body = await readJson(request);
      const { cls, open } = body;
      if (typeof cls !== 'string' || !/^[a-z]{4,12}$/.test(cls) || !Number.isInteger(open) || (open as number) < 1 || (open as number) > 50) throw new ApiError(400, 'bad_terror', 'cls is a class, open a tier from 1 to 50.');
      return passOn(await askAs(request, env, who, { op: 'smokeTerror', cls, open: open as number, mode, now }, now));
    }
    if (save[2] === '/smoke-save') {
      if (!smokeCall(request, env)) throw new ApiError(404, 'not_found', 'No such call.');
      const body = await readJson(request, ACTIONS_BODY_MOST);
      const whole = body.save;
      if (!whole || typeof whole !== 'object' || Array.isArray(whole) || !Number.isInteger((whole as Record<string, unknown>).version)) throw new ApiError(400, 'bad_save', 'save is a whole save, with its version.');
      return passOn(await askAs(request, env, who, { op: 'smokeSave', save: whole as Record<string, unknown>, mode, now }, now));
    }
    if (save[2] === '/beta-copy') {
      // Anywhere but the beta server (live above all), no such call: before the body is read.
      if (!betaCopyEnv(env)) throw new ApiError(404, 'not_found', 'No such call.');
      const body = await readJson(request, BETA_COPY_BODY_MOST);
      // A whole save, each mode to its own (Hardcore's marked so, Softcore's not: meta.ts freshSave), no newer than ours.
      const whole = betaSave(body.save, mode);
      return passOn(await askAs(request, env, who, { op: 'betaCopy', save: whole, replace: body.replace === true, mode, now }, now));
    }
    if (save[2] === '/smoke-gold') {
      if (!smokeCall(request, env)) throw new ApiError(404, 'not_found', 'No such call.');
      const body = await readJson(request);
      const gold = body.gold;
      if (!Number.isInteger(gold) || (gold as number) < 0 || (gold as number) > 10_000_000) throw new ApiError(400, 'bad_gold', 'gold is a whole number.');
      return passOn(await askAs(request, env, who, { op: 'smokeGold', gold: gold as number, mode, now }, now));
    }
    const body = await readJson(request, ACTIONS_BODY_MOST);
    if (!Number.isInteger(body.base) || (body.base as number) < 0) throw new ApiError(400, 'bad_action', 'base is the version the game\'s copy stands at.');
    // The run the page plays, on a call from inside it (HOR-7601): any other action waits till the account's open run ends.
    const run = typeof body.run === 'string' && body.run.length <= 32 ? body.run : undefined;
    // Shut, a run's own moves (the smith's window, the character screen mid-run) still go, as its batches do: they're
    // the run's (HOR-7716). The account object takes them only from inside its open run (`shut`).
    if (shut && !run) throw closedError(shut, now);
    // An old build's (HOR-9153): only from inside its own open run, on the build it started on (the account object checks).
    if (old && !run) throw oldRefused();
    return passOn(await askAs(request, env, who, { op: 'act', base: body.base as number, actions: body.actions as unknown[], ...(run && { run }), ...(shut && { shut: closedExtra(shut, now) }), ...(old && { build, oldBuild: true }), mode, now }, now));
  }
  // An account's online runs in a mode (HOR-7089, runs.ts): what's open and locked, the ticket, the batches, a
  // Hardcore tail, a run the game found open as its page opened again, and a Hardcore hero laid to rest (HOR-7092).
  // A run's proof (HOR-7090): 'checking' until its replay is done, then 'checked' whatever it found; everything with
  // staging's smoke key.
  const proof = /^\/v1\/run\/(softcore|hardcore)\/(r[A-Za-z0-9]{16})$/.exec(pathname);
  if (proof) {
    want('GET');
    const who = await player(request, env, now);
    const whole = smokeCall(request, env);
    return passOn(await askAs(request, env, who, { op: 'runProof', run: proof[2], whole, mode: proof[1] as Mode, now }, now));
  }
  const run = /^\/v1\/run\/(softcore|hardcore)(\/start|\/batch|\/tail|\/end|\/lay-to-rest)?$/.exec(pathname);
  if (run) {
    const mode = run[1] as Mode;
    want(run[2] ? 'POST' : 'GET');
    const who = await player(request, env, now);
    if (!run[2]) return passOn(await askAs(request, env, who, { op: 'runState', mode, now }, now));
    type Path = '/start' | '/batch' | '/tail' | '/end' | '/lay-to-rest';
    const op = ({ '/start': 'runStart', '/batch': 'runBatch', '/tail': 'runTail', '/end': 'runEnd', '/lay-to-rest': 'runLayToRest' } as const)[run[2] as Path];
    // Shut, no run starts and no hero is buried; a run under way sends its batches, tail and end (shut.ts). Nor does a run
    // start in an update's last 2 minutes (HOR-7716).
    if (op === 'runStart') {
      const state = await held();
      const refused = state && startRefused(state, now);
      if (refused) throw refused;
    }
    if (op === 'runLayToRest') await needOpen();
    const body = await readJson(request, op === 'runBatch' ? BATCH_BODY_MOST : op === 'runTail' ? TAIL_BODY_MOST : undefined);
    const smoke = op === 'runStart' && smokeCall(request, env);
    // The load test's run (HOR-7539): marked, so its end asks for no replay.
    const load = smoke && loadCall(request, env);
    // A start from another app's copy of the game by its User-Agent (HOR-9112): its account marked silently, as its
    // integrity note saying foreign marks it (account.ts markForeign).
    const agent = op === 'runStart' ? agentApart(request.headers.get('user-agent'), request.headers.get('origin')) : null;
    // A batch from our own Mac app, whose page could be misread as an iPad's (HOR-9404, integrity.ts phoneCopy).
    const ourMac = op === 'runBatch' && ourMacApp(request.headers.get('user-agent'), request.headers.get('origin'));
    // A new run from a client that says, in this call, it's another app's copy (HOR-9409, costGuard.ts foreignStart):
    // with FOREIGN_RUNS at `enforce` (the default) refused, its player told to get the official app; at `count` counted,
    // and the run starts as before (marked silently, HOR-9107). The same account on the official app plays at once.
    const foreign = op === 'runStart' ? foreignStart(env, foreignApp(body.integrity), agent) : null;
    // By its note alone, its calls not our app's: its account's object marks it as it refuses (account.ts), so its save
    // is refused from then on. Under our app's own User-Agent (a player who renamed the app's file says the same note),
    // refused here with nothing marked.
    if (foreign === 'refuse' && officialApp(request.headers.get('user-agent'), request.headers.get('origin'))) throw new ApiError(403, FOREIGN_REFUSED, FOREIGN_MESSAGE);
    if (foreign === 'would') wouldForeign.add(request);
    // While an update is warned or online is shut (HOR-8536), each batch is written as it comes, not held in its object's
    // memory: the deploy that follows finds nothing held, so no run under way loses batches to it. A notice unread (D1
    // failing) counts as one.
    const writeThrough = op === 'runBatch' && (await shutState(env, now).then((state) => state.shut || state.update !== null, () => true));
    const answer = await askAs(request, env, who, { op, body, build, ...(old && { oldBuild: true }), ...(smoke && { smoke: true }), ...(load && { load: true }), ...(writeThrough && { writeThrough: true }), ...(agent && { agent }), ...(ourMac && { ourMac }), mode, now }, now);
    // A start refused for want of its simulation, which a reload can't get past (13 Nov), counted for its alert
    // (opsCheck.ts starts-refused, HOR-7874).
    if (op === 'runStart' && answer.status === 426 && ((await answer.clone().json().catch(() => null)) as { why?: unknown } | null)?.why === 'no_simulation') await countRefusedStart(env, now);
    // A batch's answer carries online play's notice where there's one (HOR-7716): an update coming, or the shut, so a run
    // hears of it within its next batch.
    // Read after the batch is kept, so a D1 that fails here leaves the notice out rather than losing the batch's answer
    // (HOR-7725): the game would send it again and be answered `behind`.
    if (op === 'runBatch' && answer.status === 200) {
      const state = await shutState(env, now).catch(() => null);
      const notice = state && noticeOf(state, now);
      const read = (await answer.json()) as Record<string, unknown>;
      return json(200, notice && (notice.shut || notice.update) ? { ...read, notice } : read);
    }
    return passOn(answer);
  }
  // The beta's players' own sim packs (HOR-8709, beta.ts): anywhere but the beta server, no such call, before the body is
  // read. Signed in; let through while shut, as it plays nothing.
  if (pathname === '/v1/beta/pack') {
    if (!betaCopyEnv(env)) throw new ApiError(404, 'not_found', 'No such call.');
    want('POST');
    const account = await signedIn(request, env, now);
    return takePack(request, env, account, searchParams.get('data'), now);
  }
  // Players' desktop apps replaying other players' runs (HOR-8447, playerReplays.ts): a lease, its verdict, or given up.
  // With the dial at 0 (its default) every ask is told to come back in an hour before any session or D1 is read.
  const replays = /^\/v1\/replays\/lease(?:\/([a-z0-9]{24})(\/drop)?)?$/.exec(pathname);
  if (replays) {
    want('POST');
    if ((await replayDials(env, now)).playerReplays <= 0) return json(200, { none: true, again: AGAIN_OFF_S });
    const { row: account } = await requireSession(request, env, now);
    if (!account) throw new ApiError(401, 'unauthorized', 'Sign in first.');
    const refused = await replayRefusal(request, env, account, now);
    if (refused === 'off') return json(200, { none: true, again: AGAIN_OFF_S });
    const [, id, dropped] = replays;
    if (!id) {
      const body = await readJson(request);
      if (typeof body.data !== 'string' || !/^[0-9a-f]{16}$/.test(body.data)) throw new ApiError(400, 'bad_data', 'data is the game data hash, 16 hex.');
      // Another app's copy of the game (HOR-9107, desktop/asarIntegrity.ts leaseWord): its app stopped for good, told only
      // to come back in an hour, as a dial at 0 tells it. One log line, the first time (integrity.ts stopForeignApp).
      // Or by its User-Agent (HOR-9112, integrity.ts agentApart), which the clone's app sends today.
      const agent = refused === 'foreign' ? agentApart(request.headers.get('user-agent'), request.headers.get('origin')) : null;
      if (body.app === 'foreign' || agent) {
        await stopForeignApp(env, account.id, null, null, `its app asked a replay lease from another app (${agent ? `its User-Agent: ${agent}` : 'the lease says foreign'})`, now, true);
        return json(200, { none: true, again: AGAIN_OFF_S });
      }
      // The cores it says it replays on (HOR-8447, the owner's 22 Nov): that many leases at once, 3 at most.
      const slots = Number.isInteger(body.slots) ? (body.slots as number) : 1;
      // Its network (its address's /24 or /48, hashed): a job's two leases go to two (HOR-8447's review). `kits`: it fetches
      // other builds' replay kits (playerKits.ts), so a job of any build with a kit served is its too.
      // The leases it's playing (HOR-9129, desktop/replays.ts): a lease out it doesn't name is one it never got. Only a
      // list of lease ids is one; anything else (an older app's ask has none) is read as no list.
      const held = Array.isArray(body.held) && body.held.length <= HELD_MOST && body.held.every((id) => typeof id === 'string' && /^[a-z0-9]{24}$/.test(id)) ? (body.held as string[]) : null;
      return json(200, await leaseJob(env, account, build, body.data, now, Math.random, slots, netOf(request.headers.get('cf-connecting-ip')), body.kits === true, Date.now, held));
    }
    if (dropped) {
      await dropLease(env, account, id, now);
      return json(200, { ok: true });
    }
    const verdict = readVerdict((await readJson(request, VERDICT_BODY_MOST)).verdict);
    if (!verdict) throw new ApiError(400, 'bad_verdict', "The verdict doesn't read.");
    const answer = await reportLease(env, account, id, verdict, now);
    return 'error' in answer ? json(410, { error: answer.error }) : json(200, answer);
  }
  // A build's replay kit (playerKits.ts): a signed-in app that may replay fetches the kit a lease named, and checks it.
  const kitAsked = /^\/v1\/replays\/kit\/([A-Za-z0-9.]{1,32})$/.exec(pathname);
  if (kitAsked) {
    want('GET');
    const share = (await replayDials(env, now)).playerReplays;
    if (share <= 0) throw new ApiError(404, 'no_kit', 'No replay kit for that build.');
    const { row: account } = await requireSession(request, env, now);
    if (!account) throw new ApiError(401, 'unauthorized', 'Sign in first.');
    // Only an app the lease would hand jobs (HOR-9409: the lease's own checks, in its order): within the dial's share,
    // active, admitted, online open, not another app's copy by its User-Agent, its replays not stopped; and an app with
    // a lease of that build out (playerKits.ts kitAllowed). All before the bucket is read.
    const none = () => new ApiError(404, 'no_kit', 'No replay kit for that build.');
    if (shareOf(account.id) >= share || (await replayRefusal(request, env, account, now))) throw none();
    if (!(await kitAllowed(env, account, kitAsked[1], now))) throw none();
    return serveKit(env, kitAsked[1], now);
  }
  switch (pathname) {
    case '/v1/me/name': {
      // The display name, picked after the first sign-in (D2's rule, name.ts cleanName); changed the same way.
      want('POST');
      const account = await signedIn(request, env, now);
      await needOpen();
      const name = cleanName((await readJson(request)).name);
      if (!name) throw new ApiError(400, 'bad_name', "That name can't be used: 2 to 15 letters, with one - or _ inside at most.");
      // Unique, any case (names.ts, the owner's decision 11): another account's is 409 name_taken.
      if (!(await claimName(env, account.id, name))) throw nameTaken();
      // A name the player picks clears a moderator's reset (moderation.ts resetName): the game stops asking.
      await env.DB.prepare('UPDATE accounts SET name = ?1, name_reset = NULL WHERE id = ?2').bind(name, account.id).run();
      return json(200, { account: publicAccount({ ...account, name, name_reset: null }, env) });
    }
    case '/v1/place': {
      // The door (gate.ts, HOR-7092): a place online, or where the account stands in the queue and when to ask again.
      want('POST');
      const account = await player(request, env, now);
      // Shut (shut.ts): the door says so, with the owner's line, before any place or queue.
      await needOpen();
      // An `s2` session checked by its Softcore object (HOR-7592); an `s1` one was, in D1.
      await checked(request, env, account, now);
      if (!env.GATE) return json(200, { in: true });
      // A limit of its own, by the account (HOR-7484): each call is the one gate's, and a loop held it up for everyone.
      if (env.PLACE_LIMIT && !(await env.PLACE_LIMIT.limit({ key: account.id })).success) {
        throw new ApiError(429, 'rate_limited', 'Too many knocks at the door. Wait a minute, then try again.', { retryAfter: PLACE_WAIT_S });
      }
      // Knocking isn't playing (HOR-7469): a place held lets in as it is, never extended; without one, one free.
      // The gate failing (overloaded, restarting; HOR-7725) lets the player in: the cap guards the bill, and one object
      // failing never shuts everyone out. The account object lets its calls in the same way.
      const answer = await askGate(env.GATE, { op: 'enter', account: account.id, now, renew: false }).catch((error: unknown) => {
        console.warn(`[gate] the door let in unasked: ${error instanceof Error ? error.message : String(error)}`);
        return { in: true as const };
      });
      return json(200, answer.in ? { in: true } : answer);
    }
    case '/v1/claim': {
      want('POST');
      const account = await signedIn(request, env, now);
      await needOpen();
      return claim(env, account, await readJson(request), now);
    }
    case '/v1/auth/email/code':
      want('POST');
      return requestCode(request, env, await readJson(request), now);
    case '/v1/auth/email/verify':
      want('POST');
      return checkCode(request, env, await readJson(request), now);
    case '/v1/auth/handoff':
      want('POST');
      return takeHandoff(request, env, await readJson(request), now);
    case '/v1/auth/live':
      // The beta's one sign-in (HOR-8709, liveSignIn.ts): live's session for the beta account keyed on it. Anywhere but
      // the beta server (live above all), no such call: before the method or the body is read.
      if (!betaCopyEnv(env)) throw new ApiError(404, 'not_found', 'No such call.');
      want('POST');
      return liveSignIn(request, env, await readJson(request), now);
    case '/v1/auth/sign-out': {
      want('POST');
      const session = await requireSession(request, env, now);
      // An `s2` session in both objects first, then D1 (session.ts endSession, HOR-7592): a failure fails the call, tried
      // again whole.
      await endSession(env, session, now);
      return json(200, { signedOut: true }, { 'set-cookie': clearedCookie() });
    }
    case '/v1/me/invite': {
      // A beta invite code redeemed (invites.ts, HOR-7814): the account admitted to online play, once, for good. Logged
      // with the code's number, never the code.
      want('POST');
      const { row: found } = await requireSession(request, env, now);
      if (!found) throw new ApiError(401, 'unauthorized', 'Sign in first.');
      mayPlay(found);
      const redeemed = await redeemInvite(request, env, found, await readJson(request), now);
      if (redeemed.n !== null) await logged(env, now, { actor: 'player', action: 'invite-used', account: found.id, reason: `invite #${redeemed.n}` });
      // Its objects told (HOR-7592): they check an `s2` session's play against it. A failure fails the call, which, tried
      // again, spends no code (the account is admitted already) and tells them again.
      if (invitesOn(env)) await tellAdmitted(env, found, redeemed.admitted, redeemed.version, now);
      return json(200, { account: publicAccount({ ...found, admitted: redeemed.admitted }, env) });
    }
    case '/v1/me/standing': {
      // The account's standing as its player sees it (HOR-9453, standing.ts): each restriction, since when and why in
      // plain words, and its last appeal. D1 alone, read as the ACCOUNT screen opens. Open or shut alike.
      want('GET');
      const account = await signedIn(request, env, now);
      return json(200, { standing: await standingOf(env, account, now) });
    }
    case '/v1/me/appeal': {
      // An appeal of that standing (HOR-9453): one a week, kept in D1 with the server's facts and filed in Linear.
      want('POST');
      const account = await signedIn(request, env, now);
      return json(200, { standing: await appeal(env, account, await readJson(request), now) });
    }
    case '/v1/me': {
      if (method !== 'GET' && method !== 'DELETE') throw new ApiError(405, 'method_not_allowed', '/v1/me takes GET or DELETE.');
      if (method === 'DELETE') {
        // Any account deletes itself, banned or waiting for a beta code. In D1, whatever the token (HOR-7592): the
        // directory is where a deletion starts, both objects deleted before it goes (accounts.ts deleteAccount).
        const { row: account } = await requireSession(request, env, now);
        if (!account) throw new ApiError(401, 'unauthorized', 'Sign in first.');
        // Finished whatever happens to the request (HOR-9522): a client that gives up (its 20 s) or a connection lost
        // mid-delete cancelled the call once its objects were wiped, before D1's rows went, and the player saw only a
        // sign-out. Kept alive by the request's context, the delete runs to its end; the answer still waits for it.
        const deleting = deleteAccount(env, account, now);
        keepAlive(request, deleting);
        await deleting;
        return json(200, { deleted: true }, { 'set-cookie': clearedCookie() });
      }
      const who = await player(request, env, now);
      const modes: Record<string, ModeState> = {};
      if (who.session) {
        // An `s2` session checked in each mode's object as it answers its state (HOR-7592); the account's row read from
        // D1 after, for what the screen shows of it (its name, how it signs in), as the page opens, not per call.
        for (const mode of MODES) {
          const answer = await askAs(request, env, who, { op: 'state', mode, now }, now);
          if (!answer.ok) throw await refusal(answer);
          modes[mode] = (await answer.json()) as ModeState;
        }
      }
      const account = who.row ?? (await accountById(env, who.id));
      if (!account) throw new ApiError(401, 'unauthorized', 'Sign in first.');
      mayPlay(account);
      mayPlayOnline(env, account);
      if (!who.session) {
        for (const mode of MODES) {
          modes[mode] = (await (await callAccount(env, { op: 'state', mode, account: { id: account.id, created: account.created } })).json()) as ModeState;
        }
      }
      // How it signs in, for the game's ACCOUNT screen (HOR-7547).
      return json(200, { account: publicAccount(account, env), modes, methods: await signInMethods(env, account) });
    }
  }
  throw new ApiError(404, 'not_found', 'No such call.');
}

/** The hourly cron's work at `now` (the tests call it with their clock). */
export async function hourly(env: Env, now: number) {
  // Each step on its own (HOR-7484): one that threw skipped every step after it, that hour. Each logged with its time
  // (HOR-8468: at :18 every hour D1 refused the players' calls, and nothing said which step held it; a Worker's clock
  // moves across its D1 calls, so it's the step's wall time, its waits on D1 and the account objects in it).
  const step = async (name: string, work: () => Promise<unknown>) => {
    const began = Date.now();
    let failed = false;
    try {
      await work();
    } catch (error) {
      failed = true;
      console.error(`[hourly] ${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
    console.log(JSON.stringify({ hourly: name, ms: Date.now() - began, ...(failed && { failed }) }));
  };
  await step('sweep', () => sweep(env.DB, now));
  // The ban waves due, where the owner has set them to run themselves (moderation.ts; else tools/online-mod.ts waves).
  if (env.BAN_WAVES === 'auto') await step('waves', () => applyWaves(env, now));
  // Replays whose queue message was lost sent again, and clears that would place now queued (replayer.ts).
  await step('replays', () => sweepReplays(env, now));
  // Places long "being checked" settled where their chain is whole, a bounded share an hour (HOR-7858, replayer.ts).
  // Off where SWEEP_CHECKING is "off" (the box, HOR-8536: 6 minutes of one thread an hour, 0 of 375 proven on 25 Nov).
  if (env.SWEEP_CHECKING !== 'off') await step('checking', () => sweepChecking(env, now));
  // Refused runs asked again by themselves where their simulation was put again, and daily the old ones holding clears
  // (HOR-7979, replayer.ts).
  await step('refused', () => sweepRefused(env, now));
  // Unproven runs' logs past 90 days, of the accounts not playing since they came due (HOR-7469, replayer.ts).
  await step('logs', () => sweepOldLogs(env, now));
  // The moderation log's lines past two years (HOR-7092, moderation.ts).
  await step('moderation', () => sweepModeration(env, now));
  // Players' leases past their time lapsed, and their settled rows of more than two days (HOR-8447, playerReplays.ts).
  await step('players', () => sweepPlayerReplays(env, now));
}

/**
 * The five-minute cron's work at `now`: the alerts' check (opsCheck.ts, HOR-7538), a pull of the replays parked in D1
 * (HOR-8473: a box or the PC with room no verdict told of, after an outage or a restart, gets its jobs within minutes),
 * the top 20's summary for the website (HOR-8750), and a share of the board rows from before packed (HOR-9281).
 */
export async function fiveMinutes(env: Env, now: number) {
  try {
    await checkAlerts(env, now);
  } finally {
    // On our box, the jobs whose messages a restart lost: parked for this pull (HOR-8536).
    await shelveLostAtBoot(env, now).catch((error: unknown) => console.error(`[cron] the replays lost in the restart unshelved: ${error instanceof Error ? error.message : String(error)}`));
    await pullReplays(env, now, true).catch((error: unknown) => console.error(`[cron] the replays' pull: ${error instanceof Error ? error.message : String(error)}`));
    // What each class's top 20 use, for the website (HOR-8750, topUse.ts): each mode at most every five minutes.
    await refreshTop(env, now).catch((error: unknown) => console.error(`[cron] the top 20's summary: ${error instanceof Error ? error.message : String(error)}`));
    // The board rows from before packed, a share a cron, with the `pack-stored` dial on (HOR-9281, storeSweep.ts).
    await sweepBoards(env, now).catch((error: unknown) => console.error(`[cron] the board rows' packing: ${error instanceof Error ? error.message : String(error)}`));
  }
}

/** Each request's context (HOR-9522), for work that must finish though its client goes: the account's delete. */
const contexts = new WeakMap<Request, ExecutionContext>();

/** `work` kept running past its request's end or cancellation, where the request has a context (tests' calls have none). */
export function keepAlive(request: Request, work: Promise<unknown>) {
  contexts.get(request)?.waitUntil(work.catch(() => {}));
}

export default {
  // D1 tried again while it says it's overloaded (d1Retry.ts, HOR-7539), everywhere the Worker reaches it.
  // On the box over several processes (shards.ts): another shard's internal call first, then the env routed to where
  // each object, D1, the gate, the queue and the limits live.
  // Shard 0's entries that take SLOW_ENTRY_MS or more logged by name (slowLog.ts, HOR-9299).
  fetch: async (request, raw, ctx) => {
    noteBoot(Date.now());
    if (isShardCall(request, raw)) {
      const name = () => `shard ${new URL(request.url).pathname.slice(SHARD_PATH.length)}${request.headers.has('x-d2s-shard-ns') ? ` ${request.headers.get('x-d2s-shard-ns')}` : ''}`;
      return entry(raw, name, () => serveShard(request, (raw.DB ? withOverloadRetries(raw) : raw) as never));
    }
    const env = withS3Buckets(withOverloadRetries(withShards(raw)));
    const now = Date.now();
    contexts.set(request, ctx);
    const answer = await entry(raw, () => `${request.method} ${new URL(request.url).pathname.slice(0, 80)}`, () => handle(request, env, now));
    // The answers this isolate counted, added to D1 about once a minute, after the answer (opsCheck.ts).
    ctx.waitUntil(flushAnswers(env, now));
    return answer;
  },
  // Two crons (wrangler.toml): the alerts' check every five minutes (opsCheck.ts, HOR-7538), the sweep hourly.
  scheduled: async (controller, raw) => {
    noteBoot(Date.now());
    const env = withS3Buckets(withOverloadRetries(withShards(raw)));
    return controller.cron === CHECK_CRON ? fiveMinutes(env, Date.now()) : hourly(env, Date.now());
  },
  // The replays waiting (replayer.ts, HOR-7090).
  queue: (batch, raw) => (noteBoot(Date.now()), entry(raw, () => `queue ${batch.messages.length} messages`, () => consume(batch as MessageBatch<ReplayMessage>, withS3Buckets(withOverloadRetries(withShards(raw)))))),
} satisfies ExportedHandler<Env>;
