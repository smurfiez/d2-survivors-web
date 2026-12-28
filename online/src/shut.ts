// Online play shut, and the owner's line for it (HOR-7092; the online screens' decision 3, the owner, 8 Nov): a switch
// the owner throws from his terminal with no deploy (`online:mod -- shut`, `open`), and a line in English and Korean
// that a shut server says to players (`online:mod -- shut-line --en "..." --ko "..."`, `shut-line clear`), each logged
// in the moderation log. Both are D1's `notices` (0007), read by the Worker at most every NOTICE_MS an isolate, and at
// once by the isolate that set them.
//
// Shut, the Worker answers 503 `closed` to what starts or changes play: a place at the door, the save's load and
// actions, a run's start, a name, a claim, a Hardcore hero laid to rest (index.ts). COPY TO OFFLINE's read of a player's
// own save (`GET /v1/save/<mode>?copy=1`, read-only) still goes, so a player can always take their save (HOR-8637). A run under way still sends its
// batches, its Hardcore tail and its end, so shutting loses no run and locks no hero; sign-in, the account, the boards
// and the moderator's calls stay open. Every shut answer carries the owner's line where one is set (`line: { en, ko }`),
// and so does live's `tables_missing` (tables.ts), the other way online play isn't open.
//
// An online update (HOR-7716; the owner, 11 Nov: one update, one warned and announced interruption, no run lost): the
// update's notice (`update`: when it starts and when online is expected back, set by online/maintenance.ts `warn`), said
// to every player through `GET /v1/notice` and each batch's answer, so the game warns at 10, 5 and 1 minutes. In its last
// UPDATE_NO_START_MS no new run starts (503 `update_soon`). Shut for it, the shut answers carry it too, so the game says
// when online is back; and a run under way plays on through it: the silence alarm waits (runs.ts `silence`), counting a
// run's silence from the moment online opened again (`opened`) at the earliest, and the run's own moves go through
// (index.ts, account.ts `act`). While an update holds online play, staging's smoke key passes the shut and the update's
// refusal, so the update's checks play before players are let back in (the owner's shut, and the smoke's own shut
// drill, still refuse it).

import { d1Of } from './d1Retry.ts';
import type { Env } from './env.ts';
import { ApiError } from './http.ts';

/** How long an isolate trusts what it read. */
export const NOTICE_MS = 30_000;
/** The most a line may hold, in each language. */
export const LINE_MOST = 200;

export interface ShutLine {
  en: string;
  ko: string;
}

/** An online update's notice: when it starts, and when online play is expected back (epoch ms; null: not said). */
export interface UpdateNotice {
  at: number;
  back: number | null;
}

export interface Shut {
  shut: boolean;
  line: ShutLine | null;
  /** The update coming, or under way while shut; null with none. */
  update: UpdateNotice | null;
  /** When online play last opened again (epoch ms), or null. */
  opened: number | null;
  /** The beta's page minimum (HOR-8106), or null: none set. */
  pageMin?: PageMin | null;
}

/**
 * The beta's page minimum (HOR-8106): the commit /next/ serves and that commit's time (unix seconds), set by the beta
 * update as it publishes the page (online/maintenance.ts `page-min`, deploy/beta.sh gate 6) and put back to the build
 * before by its rollback (deploy/rollback-update.sh). The beta's pages all call as `dev`, which MIN_BUILD never orders,
 * so each says its commit and the commit's time beside it (X-D2S-Page, http.ts readPage): a page built from an older
 * commit is refused as an old build is (426 `build_old`), but for an open run's own batches, tail, end and save actions (HOR-9153).
 */
export interface PageMin {
  commit: string;
  at: number;
}

/** What the game hears of it (`GET /v1/notice`, a batch's `notice`, a shut answer): the server's time beside the times. */
export interface Notice {
  shut: boolean;
  update: UpdateNotice | null;
  line: ShutLine | null;
  now: number;
}

/** In an update's last 2 minutes no new run starts (HOR-7716): a run that short would only be cut by the shut. */
export const UPDATE_NO_START_MS = 120_000;
/** The furthest ahead an update may be set, and the longest it may say it lasts: a day. */
export const UPDATE_MOST_MS = 24 * 3600_000;

/** What each D1 (each environment's, each test's) last said, and when. */
const read = new WeakMap<D1Database, { at: number; state: Shut }>();

/** Online play shut or open now, and the owner's line. */
export async function shutState(env: Env, now: number): Promise<Shut> {
  const known = read.get(d1Of(env.DB));
  if (known && now - known.at < NOTICE_MS && now >= known.at) return known.state;
  const { results } = await env.DB.prepare("SELECT key, value FROM notices WHERE key IN ('shut', 'shut.line', 'update', 'opened', 'page.min')").all<{ key: string; value: string }>();
  const value = (key: string) => results.find((r) => r.key === key)?.value;
  const parsed = (key: string): unknown => {
    try {
      return JSON.parse(value(key) ?? 'null') as unknown;
    } catch {
      // What doesn't read is none.
      return null;
    }
  };
  const opened = Number(value('opened'));
  const state: Shut = { shut: value('shut') === '1', line: readLine(parsed('shut.line')), update: readUpdate(parsed('update')), opened: Number.isFinite(opened) && opened > 0 ? opened : null, pageMin: readPageMin(parsed('page.min')) };
  read.set(d1Of(env.DB), { at: now, state });
  return state;
}

/** A line as the owner sets it: both languages, each 1 to LINE_MOST characters of one line; null otherwise. */
export function readLine(raw: unknown): ShutLine | null {
  if (!raw || typeof raw !== 'object') return null;
  const { en, ko } = raw as Record<string, unknown>;
  const one = (v: unknown) => (typeof v === 'string' && v.trim().length > 0 && [...v.trim()].length <= LINE_MOST && !/[\u0000-\u001f\u007f]/.test(v) ? v.trim() : null);
  const e = one(en);
  const k = one(ko);
  return e && k ? { en: e, ko: k } : null;
}

/** An update's notice as it's kept: `at` a time, `back` one after it or null, neither past UPDATE_MOST_MS apart; null otherwise. */
export function readUpdate(raw: unknown): UpdateNotice | null {
  if (!raw || typeof raw !== 'object') return null;
  const { at, back } = raw as Record<string, unknown>;
  if (!Number.isSafeInteger(at) || (at as number) <= 0) return null;
  if (back !== null && back !== undefined && (!Number.isSafeInteger(back) || (back as number) < (at as number) || (back as number) - (at as number) > UPDATE_MOST_MS)) return null;
  return { at: at as number, back: (back as number | null | undefined) ?? null };
}

/** A page minimum as it's kept: a commit (7 to 40 hex) and its time in unix seconds; null otherwise. */
export function readPageMin(raw: unknown): PageMin | null {
  if (!raw || typeof raw !== 'object') return null;
  const { commit, at } = raw as Record<string, unknown>;
  if (typeof commit !== 'string' || !/^[0-9a-f]{7,40}$/.test(commit) || !Number.isSafeInteger(at) || (at as number) <= 0) return null;
  return { commit, at: at as number };
}

/** What the admin calls answer of it: the switch and the line, and the update where one is set. */
export function adminView(state: Shut): Record<string, unknown> {
  return { shut: state.shut, line: state.line, ...(state.update && { update: state.update }) };
}

/** What the game hears (`GET /v1/notice`, a batch's answer). */
export function noticeOf(state: Shut, now: number): Notice {
  return { shut: state.shut, update: state.update, line: state.line, now };
}

/** What a shut answer carries beside its code: the owner's line, and the update with the server's time, where set. */
export function closedExtra(state: Shut, now: number): Record<string, unknown> {
  return { ...(state.line && { line: state.line }), ...(state.update && { update: state.update, now }) };
}

/** A shut answer: 503 `closed`, with closedExtra. */
export function closedError(state: Shut, now: number): ApiError {
  return new ApiError(503, 'closed', 'Online play is closed for a while. Your online heroes are safe on the server.', closedExtra(state, now));
}

/** What a shut answer carries beside its code (live's `tables_missing`, tables.ts). */
export async function shutExtra(env: Env, now: number): Promise<Record<string, unknown>> {
  return closedExtra(await shutState(env, now), now);
}

/** A call that starts or changes play, refused while online play is shut (503 `closed`, with the owner's line). */
export async function needOpen(env: Env, now: number): Promise<void> {
  const state = await shutState(env, now);
  if (state.shut) throw closedError(state, now);
}

/**
 * A run's start (HOR-7716): refused while shut (`closed`), and in an update's last UPDATE_NO_START_MS, or past its time
 * while it hasn't shut yet (503 `update_soon`, with the update and the server's time, so the game says when).
 */
export function startRefused(state: Shut, now: number): ApiError | null {
  if (state.shut) return closedError(state, now);
  if (state.update && now >= state.update.at - UPDATE_NO_START_MS) {
    return new ApiError(503, 'update_soon', 'Online play updates in a moment. New runs can start once it is done.', { update: state.update, now });
  }
  return null;
}

/** The owner's switch or line set (the admin call, moderation.ts): kept, and this isolate's reading of them dropped. */
export async function setNotice(env: Env, key: 'shut' | 'shut.line' | 'update' | 'opened' | 'page.min', value: string | null, now: number): Promise<void> {
  if (value === null) await env.DB.prepare('DELETE FROM notices WHERE key = ?1').bind(key).run();
  else await env.DB.prepare('INSERT INTO notices (key, value, at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at').bind(key, value, now).run();
  read.delete(d1Of(env.DB));
}
