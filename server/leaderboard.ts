// The old leaderboard service's handler (HOR-2716, docs/design/2026-10-24-leaderboards.md#the-api), retired on the VPS on
// 19 Dec 2026 (docs/reference/leaderboard.md): nothing serves it now. It stays because the game's rules are still
// played through it by the tests (the Forge's caps, legit lives, verified climbs, the waves' rules, Hardcore's life)
// and the smoke gate's in-memory API. What it did: POST a run, GET the boards, the
// tiers, a run, a player's runs, the players found by name (HOR-4132) and the statistics. Open to the internet, so it
// holds the report service's rules (server/report.ts):
//
// - The body is capped as it streams (LIMITS.body), JSON, and the record is held to its shape whole
//   (src/leaderboard/record.ts validateRecord); a name the rule refuses is dropped, not the run.
// - POSTs only from the website's origin or none (the desktop app's main process), Sec-Fetch-Site same-origin or none,
//   and application/json. No CORS is answered, so no other site's page can read or send.
// - Each address may POST POST_LIMIT runs an hour and everyone together POST_GLOBAL; GET_LIMIT reads a minute. Counted
//   in memory under a salted hash of the address, never kept or logged. A player id may store PLAYER_DAY runs a day.
// - Every GET leaves flagged runs out (HOR-2866), whatever `flagged=` asks.
// - Answers are fixed codes or the stored data: nothing sent is echoed back in an error.
// - The save's player id is never stored: its SHA-256 (cut to 16 hex) is the public id rows show.
// - The integrity checks run again here from the record alone (src/leaderboard/integrity.ts), joined to the game's.
// - A run that isn't legit (src/leaderboard/legit.ts, HOR-2866: a build that isn't a release, an edited save, a patched
//   app, a skill, item or number no play gives) is refused with its reasons, logged, and never stored.
// - Dev and seed builds are refused unless the service runs with LB_ACCEPT_DEV=1 (the local setup).
// - A tier run counts on the main board only if its hero's chain earned it (HOR-3060, src/leaderboard/chains.ts): the
//   record's climb is walked from the head the service keeps for her, and a run it doesn't earn is stored unverified,
//   with its reasons, on its board's unverified list. The answer carries the head the record made, which trims it in
//   the game. The record's climb itself isn't kept. A death in a tier comes at once (POST /deaths): its record is
//   walked onto the hero's chain, so a save restored from before it is told by its next run (`restored`).
// - Hardcore's calls (HOR-3540, server/leaderboardHc.ts) are POSTs under /hc/, on a bucket of their own (HC_LIMIT): each
//   run's check-in, its acts, its end, a death and a clear walk the hero's life record, and her runs go on Hardcore's own
//   boards (`hc-normal`... `hc-tier-N`), which no Softcore run reaches. GET /hc/ladder is Hardcore's ladder, and
//   `mode=hc` reads its tiers, a player's runs and the statistics on its boards (HOR-3541).
// - A Terror tier run's checkpoints (HOR-5971, server/leaderboardChecks.ts) are POST /checks, on a bucket of their own
//   (CHECK_LIMIT): the hero as she stood part way, held to the legit rules and answered the same whatever they found. A
//   tier clear, Softcore's or Hardcore's, is refused (410) when one failed, and stored unverified (`unseen`) when too
//   few were seen.
import type { FlaggedFilter, PostResponse, StoredRun } from '../src/leaderboard/api.ts';
import { confirmation, confirmationOf, verdict, walkHead, whyList } from '../src/leaderboard/chains.ts';
import { heroKey, walk, type Why } from '../src/leaderboard/climb.ts';
import { recordFlags, sentFlags, unionFlags } from '../src/leaderboard/integrity.ts';
import { findPastRanks, goneForGood, refusalLine, refusals, type LegitContext, type Release } from '../src/leaderboard/legit.ts';
import { findKey } from '../src/leaderboard/name.ts';
import type { ItemTables } from '../src/leaderboard/rolls.ts';
import { DEATH_WAVES, hcBoard, LIMITS, parseBoardKey, publicId, validateDeath, validateRecord } from '../src/leaderboard/record.ts';

export { publicId };
import { CLASSES, type LbClass } from '../src/leaderboard/rules.ts';
import { CHECK_GLOBAL, CHECK_LIMIT, Checks, checkpoint, HourCount, runChecks } from './leaderboardChecks.ts';
import { FORGE_LIMIT, forgeCall, forgeFaults, forgeKey } from './leaderboardForge.ts';
import { chaseLine, judgeChase, noteChase } from './leaderboardChase.ts';
import { observeWealth } from './leaderboardWealth.ts';
import { HC_LIMIT, hardcoreRoute, type Answer } from './leaderboardHc.ts';
import type { RunStore } from './leaderboardStore.ts';
import { readBody } from './report.ts';

export const PREFIX = '/api/leaderboard';
export const POST_LIMIT = 20;
export const POST_GLOBAL = 20_000;
export const GET_LIMIT = 240;
export const PLAYER_DAY = 200;
export { CHECK_LIMIT, HC_LIMIT };
const HOUR = 3600_000;
const MINUTE = 60_000;
/** How long a GET's answer is cached in memory (and by the browser); a new run clears the cache. */
export const CACHE_SECONDS = 30;
/**
 * How long the statistics are kept: a new run doesn't clear them. Walking every run they took 25-30 s on 261k runs
 * (HOR-4106). Past this, the old answer still goes out and a new one is worked out behind it.
 */
export const STATS_SECONDS = 600;

export interface LeaderboardConfig {
  /** Origins a browser may POST from: the website's. */
  origins: string[];
  /** Dev and seed builds' runs too, and any localhost origin: the local setup only. */
  acceptDev: boolean;
}

/** Sliding-window counts under a salted SHA-256 of a key (report.ts RateLimit's, with the window as a parameter). */
export class WindowLimit {
  private hits = new Map<string, number[]>();
  private salt = crypto.getRandomValues(new Uint8Array(16));
  private readonly per: number;
  private readonly window: number;
  constructor(per: number, window: number) {
    this.per = per;
    this.window = window;
  }

  private async key(address: string) {
    const bytes = new Uint8Array([...this.salt, ...new TextEncoder().encode(address)]);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return Array.from(digest.subarray(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  /** Counts one for `address`; false once it has had the window's share. */
  async take(address: string, now: number) {
    const key = await this.key(address);
    const recent = (this.hits.get(key) ?? []).filter((at) => now - at < this.window);
    if (recent.length >= this.per) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 5000) for (const [k, times] of this.hits) if (times.every((at) => now - at >= this.window)) this.hits.delete(k);
    return true;
  }
}

/** A whole-service count (no key): everyone's POSTs together. */
class Overall {
  private all: number[] = [];
  private readonly per: number;
  private readonly window: number;
  constructor(per: number, window: number) {
    this.per = per;
    this.window = window;
  }
  take(now: number) {
    this.all = this.all.filter((at) => now - at < this.window);
    if (this.all.length >= this.per) return false;
    this.all.push(now);
    return true;
  }
}

export interface LbRequest {
  method: string;
  /** The path and query. */
  url: string;
  address: string;
  headers: { contentType?: string; contentLength?: string; origin?: string; fetchSite?: string };
  body: AsyncIterable<Uint8Array>;
}

export interface LbResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export interface LbDeps {
  store: RunStore;
  now(): number;
  /** The Forge's draws in [0, 1) (HOR-6256): the service's own random numbers, unless a test passes its own. */
  forgeDraw?(): number;
  /** One line to the log: never the player id, the name or the address. */
  log(line: string): void;
  /**
   * The released builds and itemstats.json's tables the legit rules check against (the retired service read them from the site's folder);
   * without it, or with either null, that rule goes unchecked.
   */
  site?(fresh?: boolean): { releases: Release[] | null; tables: ItemTables | null };
  /** Whether a step dated `at` (Unix seconds) was made while the service was down (HOR-3906). */
  down?(at: number): boolean;
  /** The tier runs' checkpoints (HOR-5971, leaderboardChecks.ts); without it, on the store's rows. */
  checks?: Checks;
}

const BASE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

function json(status: number, body: unknown, extra: Record<string, string> = {}): LbResponse {
  return { status, headers: { ...BASE_HEADERS, 'Cache-Control': 'no-store', ...extra }, body: JSON.stringify(body) };
}

const refuse = (status: number, code: string, extra: Record<string, string> = {}) => json(status, { error: code }, extra);

const RUN_ID = /^[A-Za-z0-9_-]{16,32}$/;
const PUBLIC_ID = /^[0-9a-f]{16}$/;
const DEV_BUILD = /^(dev|seed)\b/i;
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/;

function flaggedOf(query: URLSearchParams): FlaggedFilter | null {
  const value = query.get('flagged') ?? 'show';
  return value === 'show' || value === 'hide' || value === 'only' ? value : null;
}

/** A kept run as GET /runs/<id> shows it: without the save's gold (HOR-6054), the service's own reading, never shown. */
function shownRun(run: StoredRun): StoredRun {
  if (run.hero.gold === undefined) return run;
  const { gold: _gold, ...hero } = run.hero;
  return { ...run, hero };
}

/** The service: every request in, one answer out. */
export function leaderboardHandler(config: LeaderboardConfig, deps: LbDeps) {
  const posts = new WindowLimit(POST_LIMIT, HOUR);
  // Hardcore's calls (HOR-3540, leaderboardHc.ts): a bucket of their own, so a climber's check-ins never starve her runs.
  const hcPosts = new WindowLimit(HC_LIMIT, HOUR);
  // A tier run's checkpoints (HOR-5971): their own bucket too, so they never use up the runs' or Hardcore's.
  const checkPosts = new WindowLimit(CHECK_LIMIT, HOUR);
  // Charsi's Forge's tries (HOR-6256), on a bucket of their own.
  const forgePosts = new WindowLimit(FORGE_LIMIT, HOUR);
  const checks = deps.checks ?? new Checks(deps.store.checks);
  const allChecks = new HourCount(CHECK_GLOBAL);
  const reads = new WindowLimit(GET_LIMIT, MINUTE);
  const overall = new Overall(POST_GLOBAL, HOUR);
  const cache = new Map<string, { at: number; response: LbResponse }>();
  const statsCache = new Map<string, { at: number; response: LbResponse; refreshing?: true }>();

  const originAllowed = (origin: string | undefined) => origin === undefined || config.origins.includes(origin) || (config.acceptDev && LOCAL_ORIGIN.test(origin));

  /** A POST's body as JSON, held to the rules every POST is (origin, type, the address's count, size), or its refusal. */
  async function postBody(request: LbRequest, now: number, bucket = posts): Promise<{ raw: unknown } | LbResponse> {
    const { origin, fetchSite, contentType, contentLength } = request.headers;
    if (!originAllowed(origin)) return refuse(403, 'origin');
    if (fetchSite !== undefined && fetchSite !== 'same-origin' && fetchSite !== 'none') return refuse(403, 'origin');
    if (!/^application\/json(\s*;\s*charset=utf-8)?$/i.test(contentType?.trim() ?? '')) return refuse(415, 'content_type');
    if (!(await bucket.take(request.address, now))) return refuse(429, 'rate_limited', { 'Retry-After': '3600' });
    if (contentLength !== undefined && !(/^\d{1,9}$/.test(contentLength) && Number(contentLength) <= LIMITS.body)) return refuse(413, 'too_large');
    const bytes = await readBody(request.body, LIMITS.body);
    if (!bytes) return refuse(413, 'too_large');
    try {
      return { raw: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown };
    } catch {
      return refuse(400, 'malformed');
    }
  }

  /**
   * A death in a Terror tier (HOR-3060): her climb record walked onto her chain, which now holds the death, and its head
   * given back to trim the record in the game. Nothing else of it is kept or shown.
   */
  async function death(request: LbRequest): Promise<LbResponse> {
    const now = deps.now();
    const body = await postBody(request, now);
    if (!('raw' in body)) return body;
    const record = validateDeath(body.raw);
    if ('error' in record) return refuse(400, record.error);
    if (!config.acceptDev && DEV_BUILD.test(record.build)) return refuse(400, 'build');
    // A death from a build before the Terror waves (its record version 1) was in the old tiers: no chain takes it
    // after the wipe (HOR-3096, HOR-3098). The game keeps it on her record, where no run of that build is walked.
    if (record.v < DEATH_WAVES) return refuse(400, 'build');
    const player = await publicId(record.player);
    const key = heroKey(record.climb.hero);
    const { chains } = deps.store.index;
    const walked = walk(chains.from(key, player, record.class, record.climb.base), record.climb);
    const head = walkHead(walked, record.climb);
    chains.set(key, player, record.class, head, walked.passed, walked.end.a);
    deps.store.chain(key);
    deps.log(`leaderboard: a death in tier ${record.climb.steps.at(-1)!.t} (${record.class})`);
    // A held head isn't confirmed (HOR-5485): the game keeps the clears its chain didn't count.
    const climb = confirmation(head);
    return json(201, { ok: true, ...(climb && { climb }) });
  }

  /** A Hardcore call's handler (HOR-3540, leaderboardHc.ts), on its own bucket, or null for a path it doesn't know. */
  function hardcore(name: string, request: LbRequest): (() => Promise<LbResponse>) | null {
    const route = hardcoreRoute(name, {
      store: deps.store,
      now: deps.now,
      log: deps.log,
      acceptDev: config.acceptDev,
      ...(deps.site && { site: deps.site }),
      ...(deps.down && { down: deps.down }),
      checks,
      body: async () => {
        const body = await postBody(request, deps.now(), hcPosts);
        return 'raw' in body ? body : { status: body.status, body: JSON.parse(body.body) as unknown, headers: body.headers };
      },
      runLimits: (player, now) => {
        if (deps.store.index.playerRunsOn(player, now) >= PLAYER_DAY) return { status: 429, body: { error: 'player_day' }, headers: { 'Retry-After': '86400' } };
        if (!overall.take(now)) return { status: 429, body: { error: 'busy' }, headers: { 'Retry-After': '3600' } };
        return null;
      },
      stored: () => cache.clear(),
    });
    if (!route) return null;
    return async () => {
      const answer: Answer = await route();
      return json(answer.status, answer.body, answer.headers);
    };
  }

  /** A tier run's checkpoint (HOR-5971, leaderboardChecks.ts), on its own bucket. */
  async function check(request: LbRequest): Promise<LbResponse> {
    const answer = await checkpoint({
      checks,
      store: deps.store,
      now: deps.now,
      log: deps.log,
      acceptDev: config.acceptDev,
      ...(deps.site && { site: deps.site }),
      body: async () => {
        const body = await postBody(request, deps.now(), checkPosts);
        return 'raw' in body ? body : { status: body.status, body: JSON.parse(body.body) as unknown, headers: body.headers };
      },
      overall: (now) => allChecks.take(now),
    });
    return json(answer.status, answer.body, answer.headers);
  }

  /** A try at Charsi's Forge (HOR-6256, leaderboardForge.ts): rolled and recorded here, on its own bucket. */
  async function forge(request: LbRequest): Promise<LbResponse> {
    const body = await postBody(request, deps.now(), forgePosts);
    if (!('raw' in body)) return body;
    const answer = await forgeCall({ rows: deps.store.forge, now: deps.now, log: deps.log, ...(deps.forgeDraw && { draw: deps.forgeDraw }) }, body.raw);
    return json(answer.status, answer.body);
  }

  async function post(request: LbRequest): Promise<LbResponse> {
    const now = deps.now();
    const body = await postBody(request, now);
    if (!('raw' in body)) return body;
    const raw = body.raw;
    const record = validateRecord(raw);
    if ('error' in record) return refuse(400, record.error);
    // A Hardcore run goes to Hardcore's boards alone (HOR-3540: POST /hc/runs), never a Softcore one.
    if (record.mode === 'hc') return refuse(400, 'mode');
    // The boards are Terror's alone (HOR-5970, the owner, 2 Nov): a difficulty's clear is never taken, and 410 has an
    // older build drop it at once.
    if (record.board.kind !== 'tier') return json(410, { error: 'gone', reasons: ['board'] });
    if (!config.acceptDev && DEV_BUILD.test(record.build)) return refuse(400, 'build');
    const flags = unionFlags(sentFlags(record), recordFlags(record));
    // The version it was sent as: an older build's has no climb to walk (validateRecord gives it back as this version's).
    const sent = { ...record, v: (raw as { v: number }).v } as typeof record;
    const key = record.climb ? heroKey(record.climb.hero) : null;
    const { index } = deps.store;
    if (index.has(record.runId)) {
      // Sent again (its answer lost): the head it made, if the hero still has it, so the game can trim its record.
      const climb = confirmationOf(sent, key, index.chains);
      const s = index.get(record.runId);
      return json(200, { ok: true, id: record.runId, flags: index.flagsOf(record.runId), ...(climb && { climb }), ...(s?.uv && { unverified: whyList(s.uv) }) } satisfies PostResponse);
    }
    const board = `tier ${record.board.tier}`;
    let legit: LegitContext = { ...(deps.site?.() ?? { releases: null, tables: null }), now, acceptDev: config.acceptDev, sent: sent.v };
    let reasons = refusals(record, legit);
    // A build it doesn't know may be a release minutes old: the site's files read again at once.
    if (reasons.includes('build') && deps.site) reasons = refusals(record, (legit = { ...deps.site(true), now, acceptDev: config.acceptDev, sent: sent.v }));
    // A sheet past its own ranks and gear (HOR-4797): logged, never refused.
    const past = findPastRanks(record, legit.tables);
    if (past) deps.log(`leaderboard: find past ranks and gear (${record.hero.class}, level ${record.hero.level}): ${past}`);
    if (reasons.length) {
      deps.log(`leaderboard: refused a ${board} run (${record.hero.class}, level ${record.hero.level}): ${refusalLine(record, legit, reasons)}`);
      // An older build's Terror run no service will take (HOR-5781): 410, which the game drops instead of trying again.
      if (goneForGood(record, legit, reasons)) return json(410, { error: 'gone', reasons });
      return json(422, { error: 'not_legit', reasons });
    }
    const player = await publicId(record.player);
    // Its worn items' Forge states (HOR-6256): each the service's record of it, so no temper a try didn't make ranks.
    // A state replaced since counts for a run whose last checkpoint the service saw before it was (Held.seen).
    const forged = forgeFaults(deps.store.forge, forgeKey(player, false), record, checks.get(record.runId, player, now)?.seen, now, deps.log);
    if (forged.length) {
      deps.log(`leaderboard: refused a ${board} run (${record.hero.class}, level ${record.hero.level}): forge: ${forged.join(', ')}`);
      return json(422, { error: 'not_legit', reasons: ['forge'] });
    }
    // Its checkpoints (HOR-5971): one that fails the rules as they stand refuses it, 422, so the game sends it again
    // and a rule put right meanwhile takes it (HOR-4490). They stay through any refusal, as the game sends the run again.
    const seen = runChecks(checks, record, player, legit, now);
    if ('refused' in seen) {
      deps.log(`leaderboard: refused a ${board} run (${record.hero.class}, level ${record.hero.level}): checks`);
      return json(422, { error: 'not_legit', reasons: ['checks'] });
    }
    if (index.playerRunsOn(player, now) >= PLAYER_DAY) return refuse(429, 'player_day', { 'Retry-After': '86400' });
    if (!overall.take(now)) return refuse(429, 'busy', { 'Retry-After': '3600' });
    // Its chain (HOR-3060): the hero's new head, and whether its tier counts; too few checkpoints seen leave her chain as
    // it is, as the band does.
    const band = record.board.kind === 'tier' && sent.v >= 4 ? index.band(record.hero.class, record.board.tier) : null;
    const walked = verdict(sent, key, player, index.chains, band, now);
    const head = walked.head;
    // The chase ledger (HOR-6135): what it wears, its checkpoints saw worn and it spent, against what the service logged.
    const chase = judgeChase(deps.store.chase, player, record, seen.worn);
    const why: Why[] = [...walked.why, ...(seen.unseen ? (['unseen'] as const) : []), ...(chase.faulty ? (['chase'] as const) : [])];
    if (chase.faulty) deps.log(`leaderboard: a ${board} run's chase doesn't hold (${record.hero.class}, level ${record.hero.level}): ${chaseLine(chase.faults)}`);
    // What it carried, logged before the run is stored: a store that fails after it leaves them for the run sent again.
    noteChase(deps.store.chase, player, record, chase, why, now);
    const { climb: _climb, checks: _checks, chase: _chase, ...kept } = record;
    const stored: StoredRun = { ...kept, player, flags, receivedAt: new Date(now).toISOString(), ...(why.length && { unverified: why }) };
    if (head) {
      index.chains.set(head.key, player, record.hero.class, head.head, head.passed, head.seen);
      deps.store.chain(head.key);
    }
    deps.store.add(stored);
    // Its save's wealth over time (HOR-6054): read for numbers, never judged; it can't fail the run.
    observeWealth(deps.store.wealth, player, record, now, deps.log);
    checks.drop(record.runId);
    if (seen.late) deps.log(`leaderboard: ${seen.late} checkpoint(s) of a ${board} run came late`);
    if (seen.cleared) deps.log(`leaderboard: a ${board} run's failed checkpoints pass the rules now`);
    cache.clear();
    deps.log(`leaderboard: stored a ${board} run (${record.hero.class}, level ${record.hero.level}${flags.length ? `, flagged ${flags.join('+')}` : ''}${why.length ? `, unverified ${why.join('+')}` : ''})`);
    const climb = head && confirmation(head.head);
    return json(201, { ok: true, id: record.runId, flags, ...(climb && { climb }), ...(why.length && { unverified: why }) } satisfies PostResponse);
  }

  function get(path: string, query: URLSearchParams): LbResponse {
    // Every view leaves flagged runs out, whatever `flagged=` asks (HOR-2866: the owner, 24 Oct, no flagged run shows;
    // the service refuses new ones). The parameter is still read, as the game and the page already shipped send it.
    if (!flaggedOf(query)) return refuse(400, 'flagged');
    const flagged: FlaggedFilter = 'hide';
    const { index } = deps.store;
    const ok = (body: unknown) => json(200, body, { 'Cache-Control': `public, max-age=${CACHE_SECONDS}` });
    const parts = path.slice(PREFIX.length).split('/').filter(Boolean);
    if (parts[0] === 'boards' && parts.length === 2) {
      if (!parseBoardKey(parts[1])) return refuse(404, 'board');
      const cls = query.get('class');
      if (cls !== null && !(CLASSES as readonly string[]).includes(cls)) return refuse(400, 'class');
      const limit = query.has('limit') ? Number(query.get('limit')) : 100;
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) return refuse(400, 'limit');
      return ok(index.board(parts[1], { flagged, cls: cls as LbClass | null, limit }));
    }
    // Hardcore's (HOR-3540, HOR-3541): `mode=hc` reads its tiers, a player's runs and the statistics on its boards;
    // Softcore's by default.
    const mode = query.get('mode');
    if (mode !== null && mode !== 'hc') return refuse(400, 'mode');
    const hc = mode === 'hc';
    if (parts[0] === 'hc' && parts[1] === 'ladder' && parts.length === 2) {
      const cls = query.get('class');
      if (cls !== null && !(CLASSES as readonly string[]).includes(cls)) return refuse(400, 'class');
      const living = query.get('living');
      if (living !== null && living !== '1') return refuse(400, 'living');
      const limit = query.has('limit') ? Number(query.get('limit')) : 100;
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) return refuse(400, 'limit');
      return ok(index.ladder({ cls: cls as LbClass | null, living: living === '1', limit }));
    }
    if (parts[0] === 'tiers' && parts.length === 1) return ok(index.tiers(flagged, hc));
    if (parts[0] === 'runs' && parts.length === 2) {
      if (!RUN_ID.test(parts[1])) return refuse(404, 'run');
      const run = deps.store.read(parts[1]);
      // A run that left every board's first 100: its summary stays (a player's page lists it), its hero is gone.
      if (run === 'gone') return refuse(410, 'gone', { 'Cache-Control': `public, max-age=${CACHE_SECONDS}` });
      return run && !run.flags.length ? ok(shownRun(run)) : refuse(404, 'run');
    }
    // A name search (HOR-4132): the players with a name that holds the text.
    if (parts[0] === 'players' && parts.length === 1) {
      const key = findKey(query.get('name'));
      if (!key) return refuse(400, 'name');
      return ok(index.find(key, hc));
    }
    if (parts[0] === 'players' && parts.length === 2) {
      if (!PUBLIC_ID.test(parts[1])) return refuse(404, 'player');
      const player = index.player(parts[1], hc);
      return ok({ ...player, runs: player.runs.filter((r) => !r.flags.length) });
    }
    if (parts[0] === 'stats' && parts.length === 1) {
      const board = query.get('board');
      // One mode's (HOR-3541): Softcore's, or with  Hardcore's, its board one of its own.
      if (board !== null && (!parseBoardKey(board) || hcBoard(board) !== hc)) return refuse(400, 'board');
      return ok(index.stats({ board, flagged, now: deps.now(), hc }));
    }
    return refuse(404, 'not_found');
  }

  return async (request: LbRequest): Promise<LbResponse> => {
    let url: URL;
    try {
      url = new URL(request.url, 'http://leaderboard.local');
    } catch {
      return refuse(400, 'malformed');
    }
    const path = url.pathname.replace(/\/+$/, '');
    if (path !== PREFIX && !path.startsWith(`${PREFIX}/`)) return refuse(404, 'not_found');
    if (path === `${PREFIX}/runs` && request.method === 'POST') return post(request);
    if (path === `${PREFIX}/deaths` && request.method === 'POST') return death(request);
    if (path === `${PREFIX}/checks` && request.method === 'POST') return check(request);
    if (path === `${PREFIX}/forge` && request.method === 'POST') return forge(request);
    // Hardcore's calls (HOR-3540): every one a POST.
    const hc = path.startsWith(`${PREFIX}/hc/`) ? hardcore(path.slice(PREFIX.length + 4), request) : null;
    if (hc && request.method === 'POST') return hc();
    if (hc) return refuse(405, 'method', { Allow: 'POST' });
    if (request.method !== 'GET' && request.method !== 'HEAD') return refuse(405, 'method', { Allow: path === `${PREFIX}/runs` ? 'GET, POST' : path === `${PREFIX}/deaths` || path === `${PREFIX}/checks` || path === `${PREFIX}/forge` ? 'POST' : 'GET' });
    if (!(await reads.take(request.address, deps.now()))) return refuse(429, 'rate_limited', { 'Retry-After': '60' });
    const key = `${path}?${[...url.searchParams].sort().map(([k, v]) => `${k}=${v}`).join('&')}`;
    if (path === `${PREFIX}/stats`) return stats(key, url.searchParams);
    const hit = cache.get(key);
    if (hit && deps.now() - hit.at < CACHE_SECONDS * 1000) return hit.response;
    const response = get(path, url.searchParams);
    if (response.status === 200) {
      if (cache.size > 2000) cache.clear();
      cache.set(key, { at: deps.now(), response });
    }
    return response;
  };

  /** The statistics for `key`: kept STATS_SECONDS, then still served while the next is worked out (statsCache). */
  function stats(key: string, query: URLSearchParams): LbResponse {
    const hit = statsCache.get(key);
    if (hit) {
      if (deps.now() - hit.at >= STATS_SECONDS * 1000 && !hit.refreshing) {
        hit.refreshing = true;
        setTimeout(() => {
          const response = get(`${PREFIX}/stats`, query);
          if (response.status === 200) statsCache.set(key, { at: deps.now(), response });
          else statsCache.delete(key);
        }, 0);
      }
      return hit.response;
    }
    const response = get(`${PREFIX}/stats`, query);
    if (response.status === 200) {
      if (statsCache.size > 50) statsCache.clear();
      statsCache.set(key, { at: deps.now(), response });
    }
    return response;
  }
}
