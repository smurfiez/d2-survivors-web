// AN OLD BUILD'S CLIENT, kept for the old leaderboard service's tests (HOR-7529): the game's leaderboardSend.ts as
// builds before HOR-7493 ran it. Offline play sends nothing since HOR-7493 (tests/offlineNoServer.test.ts), and the
// game no longer holds it; the builds still out there send this way until the service retires (HOR-7092's release day),
// and it goes with the service's tests then.
//
// The leaderboard's way out (HOR-2716, docs/design/2026-10-24-leaderboards.md#what-a-run-is-and-when-its-sent): a run's
// record is queued in localStorage as the boss falls, then posted; one that can't go (offline, the server down or busy)
// waits for QUEUE_DAYS: an answer that says try later (none, a 5xx, a 429) never counts a try (HOR-6010: a 30-hour
// outage with the game open spent a clear's 20). The server takes a run id once, so a retry never makes a second
// row. What waits goes SEND_BATCH at a time, oldest first, a run the service refused after every one it didn't
// (HOR-5781), on a timer while the game is open (HOR-2938): a batch every
// BATCH_GAP, within the address's 20 POSTs an hour, and after a refusal to wait a back-off (BACKOFF_MINUTES), the
// server's Retry-After when it asks longer. Also as the game opens, when the browser comes back online and after a
// run's end, but never before the wait is up. SEND MY RUNS off holds the queue (holdRuns) rather than dropping it. A
// run the service refuses (a 400 or 422) stays too and is tried again REFUSED_GAP later, at most REFUSED_TRIES times
// (HOR-4490): a rule of the service's that refused legit runs was put right hours later, and the runs it had refused
// were gone. Its reasons go in the diagnostics and the You tab, so a player's report names the rule. One it will never
// take (an older build's Terror run) it answers 410, and the game drops it at once (HOR-5781). A Hardcore clear waits while her
// check-ins, acts and check-outs before it wait for their answers (holdHcRunsWhile, HOR-4673). A
// stored run's answer confirms its climb record (HOR-3060), which the game then trims (onClimbConfirmed). A Terror tier
// run's checkpoint that got no answer is saved (saveLateCheck, HOR-5971) and goes just before its run. The
// boards are read the same way. The website asks its own /api/leaderboard; the desktop app's page can't leave app://,
// so its main process asks (desktop/leaderboard.ts), as REPORT does.
import { API_BASE } from '../../src/leaderboard/api.ts';
import { throughOf } from '../../src/leaderboard/chains.ts';
import { lateSeal, thinned } from '../../src/leaderboard/checks.ts';
import { LIFE_WHYS, type LifeBase, type LifeWhy } from '../../src/leaderboard/life.ts';
import type { ChaseRecord } from '../../src/leaderboard/chase.ts';
import type { RunRecord } from '../../src/leaderboard/record.ts';
import type { ClimbConfirmed } from '../../src/game/climb.ts';
import { diagnostics } from '../../src/game/diagnostics.ts';
import { newPlayerId } from '../../src/game/leaderboardId.ts';
import { hardcore } from '../../src/game/saveMode.ts';
import type { Save } from '../../src/game/meta.ts';
import { PLAY_PARAMS } from '../../src/game/quests.ts';
import { makeRoomForSave } from '../../src/game/saveTrouble.ts';

/** A dev build sends its runs only with this set to '1' in its page's localStorage (to the dev server's proxy). */
export const DEV_FLAG = 'd2s:leaderboard-dev';
const QUEUE_KEY = 'd2s:leaderboard-queue';
/** When the queue may next send, and how far into BACKOFF_MINUTES it is: kept across pages, so a reload doesn't hammer. */
const WAIT_KEY = 'd2s:leaderboard-wait';
/** Set while SEND MY RUNS is off (holdRuns): read before the save is, as the game opens. */
const HELD_KEY = 'd2s:leaderboard-held';
/**
 * Each Terror tier run's checkpoints (HOR-5971): how many it made (`k`), how many reached or wait to reach the service
 * (`n`), the seal the service last took, and those that got no answer, sealed in order (lateSeal), sent before its run.
 */
const CHECKS_KEY = 'd2s:leaderboard-checks';
/** The saved checkpoints' room, in characters of localStorage: about 1 MB, a few runs whole and older ones thinned. */
export const LATE_BYTES = 1_000_000;
/** Past this many saved a run, it's thinned (checks.ts thinned): a 10-minute tier sends about 20 at the 30 s mean. */
export const LATE_PER_RUN = 32;
/** A run's saved checkpoints are the first to give way this long after its newest, unless the run waits in the queue: a run that died or was left. */
export const LATE_KEPT_MS = 86_400_000;
/** A run's entry leaves once its clear is answered, or past this long untouched (the queue's 30 days and one), or past this many runs, the oldest first. */
export const LEDGER_MS = 31 * 86_400_000;
export const LEDGER_MOST = 400;
/**
 * At most this many wait, each for at most this many days. QUEUE_TRIES is read only on a run an older build counted
 * tries on: since HOR-6010 no answer counts one.
 */
export const QUEUE_MAX = 40;
export const QUEUE_DAYS = 30;
export const QUEUE_TRIES = 20;
/** Runs sent at once, and the wait before the next batch when more wait: 15 an hour, under the address's 20 (server/leaderboard.ts POST_LIMIT). */
export const SEND_BATCH = 5;
export const BATCH_GAP = 20 * 60_000;
/** The waits after each refusal in a row (no answer, the server down or busy), the last kept from then on. */
export const BACKOFF_MINUTES = [1, 2, 5, 10, 30, 60];
/**
 * A run the service refused (HOR-4490) is tried again this much later, at most this many times in all: two days, over
 * which a rule refusing legit runs gets put right, at 8 POSTs a run whatever it is.
 */
export const REFUSED_GAP = 6 * 3600_000;
export const REFUSED_TRIES = 8;

/**
 * The longest the queue waits, whatever the server's Retry-After or the stored wait says (HOR-2988): a clock set back
 * left a stored wait weeks ahead, and past setTimeout's 24.8 days its timer fired at once, over and over.
 */
export const MAX_WAIT = 24 * 3600_000;

/** The desktop app's bridge (desktop/preload.ts d2app.leaderboard): the main process asks. */
type Bridge = (method: 'GET' | 'POST', path: string, body?: string) => Promise<{ status: number | null; body: string | null }>;
const desktopBridge = () => (globalThis as { d2app?: { leaderboard?: Bridge } }).d2app?.leaderboard ?? null;

/** An answer: its status and text, or null for both when none came (offline, a timeout), and its Retry-After in seconds. */
export interface LbAnswer {
  status: number | null;
  body: string | null;
  retryAfter?: number | null;
}

/** A Retry-After header's seconds (a number of them; the service sends no dates), or null. */
export function retryAfterOf(header: string | null | undefined) {
  const seconds = header ? Number(header) : NaN;
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

/**
 * Asks the leaderboard `path` (under /api/leaderboard), with `body` for a POST; `keepalive` (a Hardcore death, HOR-3540)
 * goes on as the tab closes. No answer within 15 seconds is none.
 */
export async function lbRequest(method: 'GET' | 'POST', path: string, body?: string, keepalive = false): Promise<LbAnswer> {
  const bridge = desktopBridge();
  try {
    if (bridge) return await bridge(method, path, body);
    const response = await fetch(`${API_BASE}${path}`, {
      method,
      ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body }),
      credentials: 'omit',
      cache: method === 'GET' ? 'default' : 'no-store',
      // fetch's keepalive holds at most 64 KB a page: a life record is a few.
      ...(keepalive && body !== undefined && body.length < 60_000 && { keepalive: true }),
      signal: AbortSignal.timeout(15_000),
    });
    return { status: response.status, body: await response.text(), retryAfter: retryAfterOf(response.headers.get('Retry-After')) };
  } catch {
    return { status: null, body: null };
  }
}

/** A GET's answer as JSON, or null (no answer, a refusal, not JSON). */
export async function lbGet<T>(path: string): Promise<T | null> {
  const answer = await lbRequest('GET', path);
  if (answer.status !== 200 || !answer.body) return null;
  try {
    return JSON.parse(answer.body) as T;
  } catch {
    return null;
  }
}

/** Whether this build may send at all: a player's build, or a dev build with the local flag. */
export function buildSends(dev: boolean) {
  if (!dev) return true;
  try {
    return localStorage.getItem(DEV_FLAG) === '1';
  } catch {
    return false;
  }
}

/**
 * Whether a run ending now is sent (the design's "Never sent"): it counts for the save, the save wasn't edited outside
 * the game (HOR-2866), it began on a page where Cain's quests count (no play-changing parameter, no browser under
 * automation: quests.ts cleanPage) and isn't tainted by one, this build sends, and the player hasn't turned SEND MY
 * RUNS off. A dev build with the flag skips only the dev
 * part of the page's check (a dev build's runs are all tainted).
 */
export function runSends(run: { counts: boolean; tainted: boolean; harness: boolean }, save: Pick<Save, 'leaderboard'>, page: { search: string; dev: boolean; webdriver: boolean }) {
  // An edited save's runs never go (HOR-2866): the service refuses them too.
  if (save.leaderboard?.off || save.leaderboard?.edited) return false;
  return runClimbs(run, page);
}

/**
 * Whether a tier cleared now goes on the hero's climb record (HOR-3060, climb.ts): as a run is sent, whether or not it
 * is (SEND MY RUNS off, an edited save): a run that counts, on a page and build that would send it.
 */
export function runClimbs(run: { counts: boolean; tainted: boolean; harness: boolean }, page: { search: string; dev: boolean; webdriver: boolean }) {
  // Hardcore's runs go on its own boards (HOR-3540: version 7, POST /hc/runs), never Softcore's.
  if (!run.counts || run.harness || page.webdriver) return false;
  if (!buildSends(page.dev)) return false;
  const params = new URLSearchParams(page.search);
  if (PLAY_PARAMS.some((name) => params.has(name))) return false;
  return page.dev || !run.tainted;
}

/** The save's anonymous id, made the first time it's needed (the caller writes the save). */
export function playerId(save: Save) {
  const identity = (save.leaderboard ??= {});
  identity.id ??= newPlayerId();
  return identity.id;
}

/** A run id: 16 random bytes, base64url. */
export const newRunId = newPlayerId;

interface Queued {
  at: number;
  tries: number;
  id: string;
  body: string;
  /** A Hardcore run's (HOR-3540): to POST /hc/runs, and never held by Softcore's SEND MY RUNS. */
  hc?: true;
  /** The times the service refused it (HOR-4490), and when it's tried again. */
  refused?: number;
  next?: number;
  /** Why, the last time (HOR-5781): the service's reasons, "build" or "attack+gear", for the You tab and the diagnostics. */
  why?: string;
}

/** A queued record's board when it's a difficulty's (record.ts Board, as JSON.stringify writes it). */
const DIFFICULTY_RUN = /"board":\{"kind":"difficulty"/;

function readQueue(): Queued[] {
  try {
    const raw = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    // A Softcore difficulty's clear queued before the boards became Terror's alone (HOR-5970) leaves: no service takes it.
    return raw.filter((q): q is Queued => !!q && typeof q.at === 'number' && typeof q.tries === 'number' && typeof q.id === 'string' && typeof q.body === 'string' && (!!q.hc || !DIFFICULTY_RUN.test(q.body)));
  } catch {
    return [];
  }
}

function writeQueue(queue: Queued[]) {
  try {
    if (queue.length) localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
    else localStorage.removeItem(QUEUE_KEY);
    return true;
  } catch {
    // The saved checkpoints give way first (HOR-5971): the run itself is worth more than proof of it.
    if (!queue.length || !dropChecks()) return false;
    return writeQueue(queue);
  }
}

/** The runs waiting (for the tests and the panel's line). */
export const queuedRuns = () => readQueue().length;

/**
 * What waits, for the You tab and the diagnostics (HOR-5781): the runs not yet refused, and those the service refused
 * with their reasons, each once. Counted as one, the refused ones were "sent once the leaderboard can be reached".
 */
export function queueState() {
  const queue = readQueue();
  const refused = queue.filter((q) => q.refused);
  const why = [...new Set(refused.flatMap((q) => (q.why ? q.why.split('+') : [])))];
  return { waiting: queue.length - refused.length, refused: refused.length, why };
}

/** Past QUEUE_MAX, the runs the service refused give way first, then the oldest (the queue's order kept). */
function trimmed(queue: Queued[]) {
  const over = queue.length - QUEUE_MAX;
  if (over <= 0) return queue;
  const gone = new Set([...queue.filter((q) => q.refused), ...queue.filter((q) => !q.refused)].slice(0, over));
  return queue.filter((q) => !gone.has(q));
}

/** Keeps a run's record for sending, once (its id), past QUEUE_MAX one refused or the oldest giving way. */
export function queueRun(record: RunRecord, now = Date.now()) {
  const queue = readQueue().filter((q) => q.id !== record.runId);
  return writeQueue(trimmed([...queue, { at: now, tries: 0, id: record.runId, body: JSON.stringify(record), ...(record.mode === 'hc' && { hc: true as const }) }]));
}

/**
 * START OVER's clean slate (meta.ts startOver, HOR-6055): one mode's runs leave the queue with its save, waiting or
 * refused, so the new save's You tab starts at none. The other mode's stay, its save untouched.
 */
export function dropQueuedRuns(hc: boolean) {
  const queue = readQueue();
  const kept = queue.filter((q) => !!q.hc !== hc);
  if (kept.length < queue.length) writeQueue(kept);
}

/** The service's answer to a run it refuses: a bad record (400) or not legit (422), which a later service may take. */
const refusedRun = (status: number | null) => status === 400 || status === 422;

/** A run the service will never take (HOR-5781): an older build's Terror run, which it answers 410 rather than 422. */
const goneRun = (status: number | null) => status === 410;

/** Why the service refused a run: a 422's or 410's reasons or a 400's error, fixed words of the service's, or ''. */
function reasonsOf(answer: LbAnswer) {
  try {
    const body = JSON.parse(answer.body ?? '') as { error?: unknown; reasons?: unknown };
    const words = Array.isArray(body.reasons) ? body.reasons : [body.error];
    return words.filter((w): w is string => typeof w === 'string' && /^[a-z_]{1,24}$/i.test(w)).join('+');
  } catch {
    return '';
  }
}

/** Why the service refused a run, for the diagnostics: its status and reasons. */
const refusalOf = (answer: LbAnswer, why = reasonsOf(answer)) => (why ? `${answer.status}: ${why}` : String(answer.status));

/** Whether an answer means try again later: none came, the server busy or down. */
const retryable = (status: number | null) => status === null || status === 429 || status >= 500;
/**
 * A checkpoint's answer worth saving it for later (HOR-5971): no answer, a 429 or a 5xx, and a 404 or 405, which only a
 * service from before checkpoints gives (this one answers POST /checks 201, 400 or 429): the site live before its
 * service, or /next/ played on the live one. Saved, they go before their run once the service is updated.
 */
const checkRetryable = (status: number | null) => retryable(status) || status === 404 || status === 405;

interface Wait {
  /** No POST before this. */
  until: number;
  /** Refusals in a row: the next back-off's place in BACKOFF_MINUTES. */
  refusals: number;
}

function readWait(): Wait {
  try {
    const raw = JSON.parse(localStorage.getItem(WAIT_KEY) ?? 'null') as Partial<Wait> | null;
    if (raw && typeof raw.until === 'number' && typeof raw.refusals === 'number') return { until: raw.until, refusals: raw.refusals };
  } catch {
    // Unreadable: no wait.
  }
  return { until: 0, refusals: 0 };
}

function writeWait(wait: Wait) {
  try {
    if (wait.until || wait.refusals) localStorage.setItem(WAIT_KEY, JSON.stringify(wait));
    else localStorage.removeItem(WAIT_KEY);
  } catch {
    // Storage off: the wait lasts this page.
  }
}

/** Whether SEND MY RUNS is off: the queue keeps what waits and sends none of it. */
export function runsHeld() {
  try {
    return localStorage.getItem(HELD_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * SEND MY RUNS turned off (`held`) or on (HOR-2938): off keeps what waits, unsent, where it once dropped it; on sends it.
 * The game says it again from the save as it starts, so a save swapped meanwhile has its own way. Not from Hardcore's
 * save (HOR-3532): it sends nothing, so what waits is Softcore's, held or sent as Softcore's SEND MY RUNS says.
 */
export function holdRuns(held: boolean) {
  if (hardcore()) return;
  const was = runsHeld();
  try {
    if (held) localStorage.setItem(HELD_KEY, '1');
    else localStorage.removeItem(HELD_KEY);
  } catch {
    // Storage off: nothing waits anyway.
  }
  if (held) clearTimeout(timer);
  else if (was) void flushRuns();
}

/** Whether Hardcore's calls wait for their answers (Game.ts: hcLife.ts lifeCallsWaiting): its clears wait behind them. */
let hcCallsWait: () => boolean = () => false;

/**
 * A Hardcore clear waits in the queue while `wait` says Hardcore's calls before it wait (HOR-4673): sent first, its
 * record would show the service a check-in it never saw. The game flushes again as they're answered.
 */
export function holdHcRunsWhile(wait: () => boolean) {
  hcCallsWait = wait;
}

/** What a confirmation hears (Game.ts: the save's climb record trimmed, climb.ts climbConfirmed). */
type Confirmed = (confirmed: ClimbConfirmed) => void;
let onConfirmed: Confirmed | null = null;
/** Confirmations heard before the game listens (a flush as the page opens): given to it as it does. */
let heard: ClimbConfirmed[] = [];

/**
 * The game listens for the service's confirmations of its runs' climb records (HOR-3060): each trims the record it
 * covered. Those heard before are given to it now.
 */
export function onClimbConfirmed(listener: Confirmed) {
  onConfirmed = listener;
  const waiting = heard;
  heard = [];
  for (const c of waiting) listener(c);
}

/** What a stored run's record carried of the chase ledger (HOR-6135): it leaves the save (chase.ts chaseConfirmed). */
let onChase: ((sent: ChaseRecord) => void) | null = null;
let heardChase: ChaseRecord[] = [];

/** The game listens for the stored runs' chase entries (HOR-6135). Those heard before are given to it now. */
export function onChaseConfirmed(listener: (sent: ChaseRecord) => void) {
  onChase = listener;
  const waiting = heardChase;
  heardChase = [];
  for (const c of waiting) listener(c);
}

/** What a Hardcore run's answer confirmed (HOR-3540): her key, the place on her line, and why she doesn't rank, if so. */
export interface LifeConfirmed {
  key: string;
  head: LifeBase | null;
  why: LifeWhy | null;
}
let onLife: ((confirmed: LifeConfirmed) => void) | null = null;
let heardLives: LifeConfirmed[] = [];

/** The game listens for the service's confirmations of its Hardcore runs' life records (hcLife.ts lifeConfirmed). */
export function onLifeConfirmed(listener: (confirmed: LifeConfirmed) => void) {
  onLife = listener;
  const waiting = heardLives;
  heardLives = [];
  for (const c of waiting) listener(c);
}

/**
 * A stored run's answer: the head its climb record made, as the queued record covered it, to its listener; and a
 * Hardcore run's place on her life record's line, with why she doesn't rank (its `unverified` reasons that are hers).
 */
function confirmed(body: string, answer: string | null) {
  try {
    const said = JSON.parse(answer ?? 'null') as { climb?: { h?: unknown; t?: unknown }; life?: { h?: unknown; n?: unknown }; unverified?: unknown } | null;
    const record = JSON.parse(body) as Pick<RunRecord, 'climb' | 'life' | 'chase'>;
    // Stored, so the service logged what it carried of the chase ledger (HOR-6135).
    if (record.chase) {
      if (onChase) onChase(record.chase);
      else heardChase = [...heardChase, record.chase].slice(-QUEUE_MAX);
    }
    const life = said?.life;
    if (record.life) {
      const head = life && typeof life.h === 'string' && typeof life.n === 'number' ? { h: life.h, n: life.n } : null;
      const why = Array.isArray(said?.unverified) ? (LIFE_WHYS.find((w) => (said.unverified as unknown[]).includes(w)) ?? null) : null;
      const c: LifeConfirmed = { key: record.life.k, head, why };
      if (onLife) onLife(c);
      else heardLives = [...heardLives, c].slice(-QUEUE_MAX);
    }
    const climb = said?.climb;
    const sent = record.climb;
    if (!climb || !sent || typeof climb.h !== 'string' || typeof climb.t !== 'number') return;
    const c: ClimbConfirmed = { hero: sent.hero, through: throughOf(sent), h: climb.h, t: climb.t };
    if (onConfirmed) onConfirmed(c);
    else heard = [...heard, c].slice(-QUEUE_MAX);
  } catch {
    // An answer that isn't one: nothing trimmed, and the next run carries it all again.
  }
}

/** Where a queued run goes: a Hardcore run's (version 7, HOR-3540) to Hardcore's boards, any other to Softcore's. */
const pathOf = (q: Queued) => (q.hc ? '/hc/runs' : '/runs');

let flushing: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/** The next flush on a timer at `at` (not before a second from now, nor past MAX_WAIT), while the game is open. */
function flushAt(at: number, now: number) {
  clearTimeout(timer);
  timer = setTimeout(() => void flushRuns(), Math.min(MAX_WAIT, Math.max(1000, at - now)));
}

/**
 * Sends what waits, SEND_BATCH at a time, oldest first: each run stored leaves the queue. At the first answer that says
 * try later the batch stops, the run tried counting a try unless the server only asked it to wait (429), and the queue
 * waits its back-off (or the Retry-After, if longer) before the next. A run the service refuses rests REFUSED_GAP and
 * goes after REFUSED_TRIES refusals (HOR-4490). A run past its days or tries goes. Nothing goes while SEND MY RUNS is
 * off or before the wait is up; what's left goes on a timer.
 */
export function flushRuns(now = Date.now()): Promise<void> {
  if (flushing) return flushing;
  const flush = async () => {
    // SEND MY RUNS off holds Softcore's runs; a Hardcore run is queued only while its own save sends (HOR-3540).
    const held = runsHeld();
    if (held && !readQueue().some((q) => q.hc)) return;
    // Never further off than MAX_WAIT, however the clock has moved since it was written (HOR-2988), and kept so: read
    // again from a later now, it would slide on for good.
    const wait = readWait();
    if (wait.until > now + MAX_WAIT) {
      wait.until = now + MAX_WAIT;
      writeWait(wait);
    }
    const queued = readQueue();
    const fresh = (q: Queued) => now - q.at < QUEUE_DAYS * 86_400_000 && q.tries < QUEUE_TRIES;
    // A refused run rests till its next try (HOR-4490), kept beside what's held; a Hardcore clear behind her calls too.
    const hcWait = hcCallsWait();
    const resting = (q: Queued) => (held && !q.hc) || (!!q.hc && hcWait) || (q.next ?? 0) > now;
    // A run never refused goes first (HOR-5781): the runs a service refused, due again after their rest, were sent
    // ahead of every new clear, five a batch, and a session ended before it reached one.
    const due = queued.filter((q) => fresh(q) && !resting(q));
    const waiting = [...due.filter((q) => !q.refused), ...due.filter((q) => q.refused)];
    const parked = queued.filter((q) => fresh(q) && resting(q));
    if (waiting.length && now < wait.until) return flushAt(wait.until, now);
    const kept: Queued[] = [...parked];
    let refused: LbAnswer | null = null;
    for (const [n, q] of waiting.entries()) {
      if (refused || n >= SEND_BATCH) {
        kept.push(q);
        continue;
      }
      const sent = await sendQueued(q, now);
      if (sent.retry) refused = sent.retry;
      if (sent.keep) kept.push(sent.keep);
    }
    // Runs queued while these were going stay too; not those past their days or tries, which go for good (HOR-2988):
    // read back as new, they waited on forever, a batch's wait re-armed for nothing.
    const added = readQueue().filter((q) => !queued.some((w) => w.id === q.id));
    const left = trimmed([...kept, ...added]);
    writeQueue(left);
    // A refused run's next try, the soonest, for the timer when nothing else waits (never while held).
    const nextTry = Math.min(...left.filter((q) => (q.next ?? 0) > now && (!held || q.hc)).map((q) => q.next!));
    if (refused) {
      const backoff = BACKOFF_MINUTES[Math.min(wait.refusals, BACKOFF_MINUTES.length - 1)] * 60_000;
      const until = now + Math.min(MAX_WAIT, Math.max(backoff, (refused.retryAfter ?? 0) * 1000));
      writeWait({ until, refusals: wait.refusals + 1 });
      flushAt(until, now);
    } else if (left.some((q) => !resting(q))) {
      writeWait({ until: now + BATCH_GAP, refusals: 0 });
      flushAt(now + BATCH_GAP, now);
    } else {
      writeWait({ until: 0, refusals: 0 });
      if (Number.isFinite(nextTry)) flushAt(nextTry, now);
    }
  };
  // Cleared after it's set: a flush with nothing to send ends at once, and a cleared-then-set promise would hold every
  // later flush back for good.
  flushing = flush().finally(() => {
    flushing = null;
  });
  return flushing;
}

/**
 * One queued run sent: its saved checkpoints first (HOR-5971, on the service's bucket for them: while one can't go, the
 * run waits too), then the run. What to keep of it (none once it's answered for good) and the answer that says try
 * later, if one did. A try-later answer (none, a 5xx, a 429) keeps it as it was, its tries uncounted (HOR-6010): only
 * QUEUE_DAYS bound a run the service can't be reached for. A refusal (400, 422) rests REFUSED_GAP (HOR-4490).
 */
async function sendQueued(q: Queued, now: number): Promise<{ keep: Queued | null; retry: LbAnswer | null }> {
  const late = await sendLateChecks(q.id);
  if (late) return { keep: q, retry: late };
  const answer = await lbRequest('POST', pathOf(q), withChecks(q.body, q.id));
  // Answered for good, stored or never to be: its checkpoints' entry goes. A refusal tried again keeps it.
  if (!retryable(answer.status) && !refusedRun(answer.status)) dropLedger(q.id);
  if (retryable(answer.status)) return { keep: q, retry: answer };
  if (refusedRun(answer.status)) {
    const refusals = (q.refused ?? 0) + 1;
    const again = refusals < REFUSED_TRIES;
    const why = reasonsOf(answer);
    diagnostics.note('warn', again ? `leaderboard: a run was refused (${refusalOf(answer, why)}); tried again later` : `leaderboard: a run was refused (${refusalOf(answer, why)}); given up`);
    return { keep: again ? { ...q, refused: refusals, next: now + REFUSED_GAP, ...(why && { why }) } : null, retry: null };
  }
  if (goneRun(answer.status)) diagnostics.note('warn', `leaderboard: a run was refused (${refusalOf(answer)}); given up`);
  else if (answer.status !== 200 && answer.status !== 201) diagnostics.note('warn', `leaderboard: a run was refused (${answer.status})`);
  else confirmed(q.body, answer.body);
  return { keep: null, retry: null };
}

/**
 * A Hardcore death's own clears first (HOR-6010, hcLife.ts sendDeaths): every Hardcore run waiting in the queue sent
 * now, the back-off's wait and the batch aside, oldest first, so none arrives after her death and is stored `dead`.
 * Not one held behind her calls (they went first, and one still waiting holds it, as flushRuns does), nor one resting
 * after a refusal. The first that says try later stops it, so the death waits on no more than that (lbRequest's 15 s).
 */
export function sendHardcoreRuns(now = Date.now()): Promise<void> {
  const send = async () => {
    if (hcCallsWait()) return;
    for (const q of readQueue().filter((r) => r.hc && !r.refused && now - r.at < QUEUE_DAYS * 86_400_000)) {
      const sent = await sendQueued(q, now);
      const queue = readQueue();
      writeQueue(queue.flatMap((r) => (r.id !== q.id ? [r] : sent.keep ? [sent.keep] : [])));
      if (sent.retry) return;
    }
  };
  // After a flush under way, and holding the next till it's done: two never send one run at once.
  const before = flushing ?? Promise.resolve();
  const mine: Promise<void> = before.then(send).finally(() => {
    if (flushing === mine) flushing = null;
  });
  flushing = mine;
  return mine;
}

/**
 * A death in a Terror tier sent at once (HOR-3060, the service's POST /deaths: `body` a DeathRecord's JSON), never
 * queued: one that can't go now rides with her next run, in her climb record. Its answer trims the record.
 */
export async function sendDeath(body: string) {
  const answer = await lbRequest('POST', '/deaths', body);
  if (answer.status === 201) confirmed(body, answer.body);
  else diagnostics.note('note', `leaderboard: a death not sent (${answer.status ?? 'no answer'}); it goes with the next run`);
}

/** A checkpoint saved (HOR-5971): its number in the run, its run-clock time, the record's JSON as made, and its seal on the one before's. */
interface LateCheck {
  k: number;
  t: number;
  record: string;
  prev: string;
  h: string;
}

/**
 * One run's checkpoints (HOR-5971): last touched (`at`), the next number (`k`), how many reached or wait to reach the
 * service (`n`, what its clear says), the seal the service last took (`base`, the run id before any), whether its saved
 * ones were thinned, and those saved, in the order made.
 */
interface Ledger {
  id: string;
  at: number;
  k: number;
  n: number;
  base: string;
  thin?: true;
  checks: LateCheck[];
}

const isLate = (c: unknown): c is LateCheck => {
  const l = c as Partial<LateCheck> | null;
  return !!l && typeof l.k === 'number' && typeof l.t === 'number' && typeof l.record === 'string' && typeof l.prev === 'string' && typeof l.h === 'string';
};
const isLedger = (r: unknown): r is Ledger => {
  const l = r as Partial<Ledger> | null;
  return !!l && typeof l.id === 'string' && typeof l.at === 'number' && typeof l.k === 'number' && typeof l.n === 'number' && typeof l.base === 'string' && Array.isArray(l.checks) && l.checks.every(isLate);
};

/** The runs' checkpoints, the oldest first; an entry untouched past LEDGER_MS goes, unless its run waits in the queue. */
function readLedger(now = Date.now()): Ledger[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CHECKS_KEY) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    const queued = new Set(readQueue().map((q) => q.id));
    return raw.filter((r): r is Ledger => isLedger(r) && (queued.has(r.id) || now - r.at < LEDGER_MS)).slice(-LEDGER_MOST);
  } catch {
    return [];
  }
}

/** Writes the runs' checkpoints; while storage refuses, the oldest run's saved ones go, one run at a time. Whether it was written. */
function writeLedger(runs: Ledger[]): boolean {
  for (;;) {
    try {
      if (runs.length) localStorage.setItem(CHECKS_KEY, JSON.stringify(runs));
      else localStorage.removeItem(CHECKS_KEY);
      return true;
    } catch {
      if (!dropOldest(runs)) return false;
    }
  }
}

/** Seals `run`'s saved checkpoints again in order from its `base`: after one was thinned out, dropped or refused. */
function reseal(run: Ledger) {
  let prev = run.base;
  for (const c of run.checks) {
    c.prev = prev;
    c.h = lateSeal(prev, c.record);
    prev = c.h;
  }
}

/** Takes `gone` of `run`'s saved checkpoints out (they'll never reach the service, so its `n` drops) and seals the rest again. */
function takeOut(run: Ledger, gone: (c: LateCheck, i: number) => boolean) {
  const before = run.checks.length;
  run.checks = run.checks.filter((c, i) => !gone(c, i));
  run.n -= before - run.checks.length;
  reseal(run);
  return before > run.checks.length;
}

/** Thins `run`'s saved checkpoints to those checks.ts thinned keeps: a subsample that still covers it. */
function thin(run: Ledger) {
  const keep = thinned(run.checks.map((c) => c.t));
  run.thin = true;
  return takeOut(run, (_, i) => !keep[i]);
}

/** Drops the saved checkpoints of the oldest run holding any; whether it did. */
function dropOldest(runs: Ledger[]) {
  const run = runs.find((r) => r.checks.length);
  return !!run && takeOut(run, () => true);
}

/**
 * The saved checkpoints within LATE_BYTES, `newest`'s (the run playing) whole as long as it can be: first those of a
 * run that died or was left (not queued, LATE_KEPT_MS old), then the others thinned, the oldest first, then the oldest
 * runs' dropped whole, then the newest's thinned, then its oldest dropped one by one.
 */
function fit(runs: Ledger[], newest: string, now: number) {
  const size = () => JSON.stringify(runs).length;
  const queued = new Set(readQueue().map((q) => q.id));
  const older = () => runs.filter((r) => r.id !== newest && r.checks.length);
  while (size() > LATE_BYTES) {
    const left = older().find((r) => !queued.has(r.id) && now - r.at > LATE_KEPT_MS);
    if (left) takeOut(left, () => true);
    else if (older().find((r) => !r.thin)) thin(older().find((r) => !r.thin)!);
    else if (older().length) takeOut(older()[0], () => true);
    else {
      const run = runs.find((r) => r.id === newest);
      if (!run?.checks.length) return;
      if (!run.thin) thin(run);
      else takeOut(run, (_, i) => i === 0);
    }
  }
}

/** `id`'s entry in `runs`, made at the end when it has none. */
function entry(runs: Ledger[], id: string, now: number) {
  let run = runs.find((r) => r.id === id);
  if (!run) runs.push((run = { id, at: now, k: 0, n: 0, base: id, checks: [] }));
  run.at = now;
  return run;
}

/** Each run's checkpoints still on their way: its POST waits for them (sendLateChecks), so its count is whole. */
const inFlight = new Map<string, Set<Promise<unknown>>>();

/**
 * A Terror tier run's checkpoint sent at once (HOR-5971, the service's POST /checks, `{ v: 1, record, k }`), with
 * fetch's keepalive, so a tab closed on it still sends it. It counts in its run's `n` as it goes. One that got no
 * answer, a 5xx or a 429, or an older service's 404 or 405 (checkRetryable), is saved to go before its run
 * (saveLateCheck); any other answer, a 201 or a 400, never is,
 * so a player online can't keep clean ones for later, and one refused leaves the count. Resolves once it's answered.
 */
export async function sendCheck(record: RunRecord, now = Date.now()) {
  const id = record.runId;
  const runs = readLedger(now);
  const run = entry(runs, id, now);
  const k = run.k++;
  run.n++;
  writeLedger(runs);
  const text = JSON.stringify(record);
  const sent = lbRequest('POST', '/checks', `{"v":1,"record":${text},"k":${k}}`, true);
  const waiting = inFlight.get(id) ?? new Set<Promise<unknown>>();
  inFlight.set(id, waiting.add(sent));
  const answer = await sent;
  waiting.delete(sent);
  if (!waiting.size) inFlight.delete(id);
  if (checkRetryable(answer.status)) saveLateCheck(id, k, record.time, text, now);
  else if (answer.status !== 201) {
    const after = readLedger();
    const mine = after.find((r) => r.id === id);
    if (mine) {
      mine.n--;
      writeLedger(after);
    }
  }
}

/**
 * Checkpoint `k` of run `id` saved for later (HOR-5971), at run-clock `t`: its record's JSON (`record`) sealed onto
 * the run's last saved one (lateSeal, from the seal the service last took). Counted in the run's `n` already. A run
 * past LATE_PER_RUN is thinned, and the whole kept within LATE_BYTES (fit).
 */
export function saveLateCheck(id: string, k: number, t: number, record: string, now = Date.now()) {
  const runs = readLedger(now);
  const run = entry(runs, id, now);
  const prev = run.checks.at(-1)?.h ?? run.base;
  run.checks.push({ k, t, record, prev, h: lateSeal(prev, record) });
  if (run.checks.length > LATE_PER_RUN) thin(run);
  fit(runs, id, now);
  writeLedger(runs);
}

/** The checkpoints saved (for the tests): how many, and of how many runs. */
export function lateChecks() {
  const runs = readLedger().filter((r) => r.checks.length);
  return { runs: runs.length, checks: runs.reduce((n, r) => n + r.checks.length, 0) };
}

/** Run `id`'s count and seal as its clear says them (RunRecord.checks): none made, 0 and the run id. */
export function checksOf(id: string) {
  const run = readLedger().find((r) => r.id === id);
  return { n: run?.n ?? 0, h: run?.base ?? id };
}

/** A queued tier run's body with its checkpoints' count and seal as they stand now (HOR-5971): any other as it is. */
function withChecks(body: string, id: string) {
  try {
    const record = JSON.parse(body) as RunRecord;
    if (record.board?.kind !== 'tier') return body;
    return JSON.stringify({ ...record, checks: checksOf(id) });
  } catch {
    return body;
  }
}

/** Run `id`'s entry goes: its clear was answered for good. */
function dropLedger(id: string) {
  const runs = readLedger();
  if (runs.some((r) => r.id === id)) writeLedger(runs.filter((r) => r.id !== id));
}

/**
 * Run `id`'s live checkpoints still on their way answered, then its saved ones sent in order, as `{ v: 2, record, k,
 * late: { prev, h } }`. One taken leaves, its seal the run's `base`; one refused (a 4xx) leaves the count, and the rest
 * are sealed again onto the seal the service last took, so the chain holds. The first that says try later is returned,
 * the rest staying for the run's next try; null once none waits.
 */
async function sendLateChecks(id: string): Promise<LbAnswer | null> {
  await Promise.all([...(inFlight.get(id) ?? [])]);
  for (;;) {
    const next = readLedger().find((r) => r.id === id)?.checks[0];
    if (!next) return null;
    const answer = await lbRequest('POST', '/checks', `{"v":2,"record":${next.record},"k":${next.k},"late":${JSON.stringify({ prev: next.prev, h: next.h })}}`);
    // A service from before checkpoints (404, 405) keeps them and their run waiting, as no answer does (checkRetryable).
    if (checkRetryable(answer.status)) return answer;
    // Read again: another page may have saved one meanwhile.
    const runs = readLedger();
    const run = runs.find((r) => r.id === id);
    if (!run || run.checks[0]?.h !== next.h) continue;
    if (answer.status === 201) {
      run.base = next.h;
      run.checks.shift();
    } else takeOut(run, (_, i) => i === 0);
    if (!writeLedger(runs)) return null;
  }
}

/**
 * Drops the oldest run's saved checkpoints, to make room for the run queue or the save: they give way first, a run at a
 * time (writeSave asks again while it still needs room). Not in the diagnostics: players aren't told of the
 * checkpoints (the owner, 2 Nov).
 */
export function dropChecks() {
  const runs = readLedger();
  return dropOldest(runs) && writeLedger(runs);
}

/** Drops what waits, to make room for the save. */
export function dropRuns() {
  const waiting = readQueue().length;
  if (!waiting || !writeQueue([])) return false;
  diagnostics.note('warn', `leaderboard queue: ${waiting} run(s) dropped`);
  return true;
}

/** COPY DIAGNOSTICS' line (HOR-5781): the runs waiting, those refused and why, and whether SEND MY RUNS holds them. */
export function queueLine() {
  const { waiting, refused, why } = queueState();
  if (!waiting && !refused) return null;
  return `${waiting} waiting, ${refused} refused${why.length ? ` (${why.join(', ')})` : ''}${runsHeld() ? ', held' : ''}`;
}

/** Sends what waits now and whenever the browser comes back online; the queue gives way for the save. */
export function installLeaderboardQueue() {
  diagnostics.fact('leaderboard queue', queueLine);
  makeRoomForSave(dropChecks, dropRuns);
  void flushRuns();
  addEventListener('online', () => void flushRuns());
}
