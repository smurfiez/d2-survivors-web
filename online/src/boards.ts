// The online boards' API (HOR-7091; the design, section 8), read from D1: the same paths and answers as the old
// leaderboard's (src/leaderboard/api.ts) under /v1/lb, so the camp's book and the website draw them as they draw the old
// ones. Online runs alone, from the rows each account's object writes (boardRows.ts).
//
// - **Only proven runs rank.** A run that would place is sent on its board's `checking` list until its replay agrees;
//   the game and the website show none of it (HOR-7811): proven clears alone, its own player's on the You tab as
//   "Pending", from its player's page. The tiers' list leaves it out too, so a tier never opens on a run no one sees. A
//   ranked clear that didn't place as it ended is `unchecked` (replays.ts): nothing replays it unless a sample picks it,
//   so it never ranks and is never pending; its player's page and the stats count it as before.
// - **Shadow hiding:** a hidden run (a refused replay, a record at fault, a moderator's hide) and every run of an
//   account hidden or banned still show to their own signed-in player, as if nothing were wrong, and to no one else.
//   Every public answer is the same whether a check passed or failed: a hidden run is simply not there.
// - **No build needed:** reading the boards changes nothing, so an old page still reads them (no X-D2S-Build).
// - The statistics come later (the design, section 8): /stats answers the totals and leaves the breakdowns empty.
//   What each class's top 20 players use is /top (HOR-8750, topUse.ts), kept by the five-minute cron.
// - **Rate limited** by network address (HOR-7469): Cloudflare's limiter (LB_LIMIT, its number in wrangler.toml), 429
//   past it. Never per account: a Korean PC bang's players share one address, so the number leaves room for a roomful.
import type { BoardResponse, BoardRow, FindResponse, FoundPlayer, LadderResponse, LadderRow, PlayerResponse, SiegeResponse, SiegeRow, StoredRun, TiersResponse } from '../../src/leaderboard/api.ts';
import type { LifeDeath } from '../../src/leaderboard/life.ts';
import { FIND_MOST, findKey, findPlayers } from '../../src/leaderboard/name.ts';
import { HC_PREFIX, parseBoardKey } from '../../src/leaderboard/record.ts';
import { CLASSES, type LbClass } from '../../src/leaderboard/rules.ts';
import { networkHash } from './addresses.ts';
import { smokeCall } from './emailCode.ts';
import type { Env, Mode } from './env.ts';
import { ApiError, json } from './http.ts';
import { siegeBoardOn } from './replayCost.ts';
import { requireSession } from './session.ts';
import { topAnswer } from './topUse.ts';
import { unpackJson } from './packed.ts';
import { d1Bases } from './recordStore.ts';
import { boardStats } from './boardStats.ts';

/** A board's most rows, as the old service's (board.ts BOARD_LIMIT). */
export const BOARD_MOST = 100;

/** The account a call is signed in as (whatever its state: its own runs show to it), or '' for none. */
async function viewerOf(request: Request, env: Env, now: number): Promise<string> {
  try {
    return (await requireSession(request, env, now)).account;
  } catch {
    return '';
  }
}

/**
 * Who may see a row (`b`, its account `a`): its own player always; anyone else only while it isn't hidden and its account
 * is active. ?1 is the viewer.
 */
const SEEN = "(b.account = ?1 OR (b.hidden = 0 AND a.state = 'active'))";
/**
 * A row ranks for the viewer: proven; or refused, for its own player alone (shadow hiding: she sees it ranked).
 * HOR-7484: a refused run a moderator showed again ranked for everyone. ?1 is the viewer.
 */
const PLACED = "CASE WHEN b.proof = 'proven' OR (b.proof = 'refused' AND b.account = ?1) THEN 1 ELSE 0 END";
/** A row's standing apart from the others of its player and class: ranked (1), being checked (0), unchecked (2). */
const STANDING = "CASE WHEN b.proof = 'proven' OR (b.proof = 'refused' AND b.account = ?1) THEN 1 WHEN b.proof = 'unchecked' THEN 2 ELSE 0 END";
/**
 * A board row's columns as a board or a player's page reads them (`Row`), never its record: `b.*` read each run's 6-10 KB
 * record and carried it through the window's sort (13 Dec, live, 630 online: a deep board's 28,000 rows or a player's
 * 9,800, 0.8-1.9 s of shard 0's one thread a read).
 */
const ROW_COLUMNS = 'b.id, b.account, b.player, b.mode, b.tier, b.class, b.level, b.xp, b.time, b.ended, b.proof, b.hidden, b.row';

interface Row {
  id: string;
  account: string;
  player: string;
  mode: Mode;
  tier: number;
  class: LbClass;
  level: number;
  xp: number;
  time: number;
  ended: number;
  proof: string;
  row: string;
  name: string | null;
  placed: number;
}

const iso = (ms: number) => new Date(ms).toISOString();

function boardRow(r: Row, rank: number): BoardRow {
  const own = JSON.parse(r.row) as Pick<BoardRow, 'continued' | 'glow' | 'replay' | 'act' | 'build'>;
  return {
    rank,
    id: r.id,
    player: r.player,
    name: r.name,
    class: r.class,
    level: r.level,
    time: r.time,
    endedAt: iso(r.ended),
    flags: [],
    continued: own.continued,
    glow: own.glow,
    ...(own.replay && { replay: true }),
    ...(own.act !== undefined && { act: own.act }),
    ...(own.build && { build: own.build }),
    ...(r.proof === 'checking' && { checking: true as const }),
  };
}

const modeOf = (url: URL): Mode => (url.searchParams.get('mode') === 'hc' ? 'hardcore' : 'softcore');
const classOf = (url: URL): LbClass | null => {
  const cls = url.searchParams.get('class');
  if (cls === null || cls === '') return null;
  if (!(CLASSES as readonly string[]).includes(cls)) throw new ApiError(400, 'class', 'No such class.');
  return cls as LbClass;
};
const limitOf = (url: URL) => {
  const n = Number(url.searchParams.get('limit') ?? BOARD_MOST);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, BOARD_MOST) : BOARD_MOST;
};

/** GET /boards/<key>: each player's best run with each class, fastest first; those being checked apart. */
async function board(env: Env, viewer: string, key: string, url: URL): Promise<BoardResponse> {
  const parsed = parseBoardKey(key);
  if (!parsed) throw new ApiError(400, 'board', 'No such board.');
  const cls = classOf(url);
  const shown = `${key}${cls ? `?class=${cls}` : ''}`;
  // The online boards are Terror's alone (HOR-5970): a difficulty's is empty.
  if (parsed.kind !== 'tier') return { board: shown, total: 0, rows: [], checking: [] };
  const mode: Mode = parsed.hc ? 'hardcore' : 'softcore';
  const { results } = await env.DB.prepare(
    `WITH v AS (
       SELECT ${ROW_COLUMNS}, a.name AS name, ${PLACED} AS placed, ${STANDING} AS standing FROM board_runs b JOIN accounts a ON a.id = b.account
       WHERE b.mode = ?2 AND b.tier = ?3 AND (?4 IS NULL OR b.class = ?4) AND ${SEEN}
     ), best AS (
       SELECT *, ROW_NUMBER() OVER (PARTITION BY account, class, standing ORDER BY time, level, ended) AS n FROM v
     )
     SELECT * FROM best WHERE n = 1 ORDER BY time, level, ended`,
  )
    .bind(viewer, mode, parsed.tier, cls)
    .all<Row>();
  const placed = results.filter((r) => r.placed);
  const best = new Map(placed.map((r) => [`${r.account}:${r.class}`, r.time]));
  // A run being checked shows where it would place: faster than her ranked one with the class, or her first.
  const checking = results.filter((r) => r.proof === 'checking' && r.time < (best.get(`${r.account}:${r.class}`) ?? Infinity));
  // The board's runs as before the replays chose: each player's with each class, ranked or never checked.
  const total = new Set(results.filter((r) => r.proof !== 'checking').map((r) => `${r.account}:${r.class}`)).size;
  const limit = limitOf(url);
  return {
    board: shown,
    total,
    rows: placed.slice(0, limit).map((r, i) => boardRow(r, i + 1)),
    checking: checking.slice(0, BOARD_MOST).map((r) => boardRow(r, 0)),
  };
}

/**
 * GET /tiers: the tiers with runs, their runs, players and best, for the tier picker; a tier's best is a ranked run where
 * it has one. A run being checked doesn't count (HOR-7811): the boards don't show it, so a tier with nothing else
 * isn't opened on it.
 *
 * Read from the picker as anyone sees it, kept in D1 for every isolate (`tier_summary`) and computed again by the first
 * request that finds it TIERS_FRESH_MS old (HOR-8515), with the viewer's own runs merged in as they stand (`withOwn`). With
 * it fresh, the answer is the one the whole query gives her (`tiersOf`); others' runs show in it up to a minute late.
 */
export async function tiers(env: Env, viewer: string, mode: Mode, now: number): Promise<TiersResponse> {
  const [kept, own] = await env.DB.batch([
    env.DB.prepare('SELECT tiers, computed FROM tier_summary WHERE mode = ?1').bind(mode),
    // Her own runs, by her account's index: a player's few hundred (live, 23 Nov: 574 at most), never the mode's.
    ...(viewer ? [env.DB.prepare(OWN_TIERS).bind(viewer, mode)] : []),
  ]);
  let row = kept.results[0] as Kept | undefined;
  if (!row || !(now - row.computed < TIERS_FRESH_MS)) {
    const tiers = await refreshTiers(env, mode, now, row?.computed ? row.tiers : undefined);
    if (tiers !== null) row = { tiers, computed: now };
    // Never computed, and another request claimed it: its answer if it's done, read again; if not, read whole below (a
    // fresh database's first second alone).
    else if (!row?.computed) row = (await env.DB.prepare('SELECT tiers, computed FROM tier_summary WHERE mode = ?1').bind(mode).first<Kept>()) ?? undefined;
  }
  // Never computed and D1 refused computing it: the picker for anyone, read whole this once.
  const anyone = row?.computed ? (JSON.parse(row.tiers) as TierBest[]) : await anyoneTiers(env, mode);
  const shown = withOwn(anyone, (own?.results ?? []) as OwnTier[]);
  return {
    highest: shown.reduce((n, t) => Math.max(n, t.tier), 0),
    tiers: shown.map((t) => ({ tier: t.tier, runs: t.runs, players: t.players, best: { time: t.time, name: t.name, class: t.class }, ...classesOf(t.classes) })),
  };
}

/**
 * A tier's classes as the picker answers them (HOR-8311): each once, in CLASSES' order, from SQLite's comma list. None
 * where the kept picker was computed before it had them (a minute at most after the Worker that adds them goes live).
 */
function classesOf(list: string | undefined): { classes?: LbClass[] } {
  if (list === undefined) return {};
  const has = new Set(list.split(','));
  return { classes: CLASSES.filter((c) => has.has(c)) };
}

/**
 * How old the kept tier picker may be before a request computes it again (HOR-8515, 23 Nov): its query reads every run
 * of the mode (771,058 rows read, 1.3 s of D1 on live), and D1 answers one query at a time, so 222 of them an hour held
 * the players' run batches and save actions behind them till D1 refused 1-3% as overloaded. HOR-8458's minute in each
 * isolate saved little: live's isolates are many and mostly cold. Kept in D1, it's computed about once a minute a mode,
 * whatever the isolates and the readers.
 */
export const TIERS_FRESH_MS = 60_000;

/** The row of a mode's kept picker: its tiers as JSON (TierBest[], by tier) and when they were computed (ms, 0 never). */
interface Kept {
  tiers: string;
  computed: number;
}

/** A tier in the picker: its runs and players, and its best, ordered by placed, time, level and ended. */
interface TierBest {
  tier: number;
  runs: number;
  players: number;
  placed: number;
  time: number;
  level: number;
  ended: number;
  class: LbClass;
  name: string | null;
  /**
   * The classes with a run there, a comma list (HOR-8311: a class picked in the book opens on its own highest tier);
   * absent from a picker kept before it.
   */
  classes?: string;
}

/** A tier of the viewer's own runs: `runs` all hers there, `apart` those shown to her alone, and her best there. */
type OwnTier = Omit<TierBest, 'players'> & { apart: number };

/**
 * The tier picker as anyone sees it (?1 the mode), each tier a TierBest, for its tiers above ?2 up to ?3: one slice of
 * `anyoneTiers`. One pass over the board's tier index alone (`board_runs_tiers`, migration 0029: the rows anyone may
 * see, by mode and tier, with every column this reads), never the rows themselves, whose records make them wide; an
 * active account told by the accounts' list rather than a look into `accounts` for each run, and the best's name read
 * for each tier's alone.
 *
 * Each tier's best is the row of its least `k` (SQLite takes a GROUP BY's other columns from the row of its one min()):
 * the picker's order written as text that sorts the same, ranked first (0), then the time, the level and the end, each
 * zero-padded to a fixed width (the time to the nanosecond: a run's time is whole ticks, never closer than that). The
 * window functions it replaces read the mode's rows twice and sorted them (HOR-8515, a board of live's size in Miniflare's
 * D1: 671,873 rows read and 145 ms on this index, 114,988 rows and 43 ms now; 853,253 and 459 ms for the whole query).
 */
const ANYONE_TIERS = `SELECT t.tier, t.runs, t.players, t.placed, t.time, t.level, t.ended, t.class, t.classes, a.name FROM (
     SELECT b.tier, COUNT(*) AS runs, COUNT(DISTINCT b.account) AS players,
       MIN(printf('%d%020.9f%03d%016d', b.proof != 'proven', b.time, b.level, b.ended)) AS k,
       b.proof = 'proven' AS placed, b.time, b.level, b.ended, b.class, b.account, GROUP_CONCAT(DISTINCT b.class) AS classes
     FROM board_runs b
     WHERE b.mode = ?1 AND b.tier > ?2 AND b.tier <= ?3 AND b.proof != 'checking' AND b.hidden = 0
       AND b.account IN (SELECT id FROM accounts WHERE state = 'active')
     GROUP BY b.tier
   ) t JOIN accounts a ON a.id = t.account ORDER BY t.tier`;

/** About how many of the board's rows a slice of the picker reads in one statement (`anyoneTiers`). */
export const TIERS_SLICE = 100_000;

/** The tier `size` (?3) rows of the tier index on from tier ?2 (?1 the mode): where a slice of the picker ends. */
const TIERS_SLICE_END = `SELECT tier FROM board_runs INDEXED BY board_runs_tiers WHERE mode = ?1 AND tier > ?2 AND proof != 'checking' AND hidden = 0
   ORDER BY tier LIMIT 1 OFFSET ?3`;

/**
 * Where slices of the picker end, from a picker computed before (`kept`): a tier where its runs since the last end come
 * to `size`, in tier order. Its counts are as old as the kept picker (a minute while anyone reads it), and a slice's end
 * changes only its size, never the answer; past the last of them the tier index is walked again.
 */
function sliceEnds(kept: TierBest[], size: number): number[] {
  const ends: number[] = [];
  let rows = 0;
  for (const t of [...kept].sort((a, b) => a.tier - b.tier)) {
    rows += t.runs;
    if (rows >= size) {
      ends.push(t.tier);
      rows = 0;
    }
  }
  return ends;
}

/**
 * The tier picker as anyone sees it, read from the boards a slice of whole tiers a statement, about TIERS_SLICE rows each:
 * a tier's runs, players and best are its own rows' alone, so the slices together answer as one pass over the mode did.
 * The slices are cut by the picker computed before (`kept`), and past its tiers, or with none, by walking the tier index
 * to each one's end.
 * One statement read Softcore's every row (13 Dec, live, 630 online: ~1.2M rows and 0.6-0.9 s of shard 0's one thread
 * each minute, every player's call that reaches D1 waiting behind it); a slice is a few tens of milliseconds, and the
 * players' calls go between them.
 */
export async function anyoneTiers(env: Env, mode: Mode, kept?: TierBest[], size = TIERS_SLICE): Promise<TierBest[]> {
  const planned = kept?.length ? sliceEnds(kept, size) : [];
  const tiers: TierBest[] = [];
  for (let after = Number.MIN_SAFE_INTEGER, i = 0; ; i++) {
    const end =
      i < planned.length ? planned[i] : ((await env.DB.prepare(TIERS_SLICE_END).bind(mode, after, size).first<{ tier: number }>())?.tier ?? Number.MAX_SAFE_INTEGER);
    tiers.push(...(await env.DB.prepare(ANYONE_TIERS).bind(mode, after, end).all<TierBest>()).results);
    if (end === Number.MAX_SAFE_INTEGER) return tiers;
    after = end;
  }
}

/**
 * How long a request's computing of the kept picker holds off the others' (`refreshTiers`): it's done in about a second;
 * one that failed is tried again by the first request after it.
 */
export const TIERS_CLAIM_MS = 30_000;

/**
 * The kept picker computed again by this request, as JSON, unless another request has since or is computing it now:
 * the first request to find it TIERS_FRESH_MS old claims it (`claimed`, migration 0046; D1 runs one statement at a
 * time, so a second request's claim, queued behind the first, finds it claimed and computes nothing: null), then
 * computes it a slice at a time, cut by the picker it had (`kept`, its JSON), and keeps it. Null too where D1 refused
 * it: a request TIERS_CLAIM_MS on tries again, and this one shows what's kept.
 */
async function refreshTiers(env: Env, mode: Mode, now: number, kept?: string): Promise<string | null> {
  try {
    const { results: claimed } = await env.DB.prepare('UPDATE tier_summary SET claimed = ?2 WHERE mode = ?1 AND computed <= ?2 - ?3 AND claimed <= ?2 - ?4 RETURNING mode')
      .bind(mode, now, TIERS_FRESH_MS, TIERS_CLAIM_MS)
      .all<{ mode: string }>();
    if (!claimed.length) return null;
    const tiers = JSON.stringify(await anyoneTiers(env, mode, kept ? (JSON.parse(kept) as TierBest[]) : undefined));
    // Kept while the claim is still this request's: one that took past TIERS_CLAIM_MS and was claimed again leaves it to
    // the later request.
    await env.DB.prepare('UPDATE tier_summary SET tiers = ?2, computed = ?3 WHERE mode = ?1 AND claimed = ?3').bind(mode, tiers, now).run();
    return tiers;
  } catch (error) {
    console.error(`[tiers] the ${mode} picker not computed: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/**
 * The viewer's own runs of the mode by tier (?1 her account, ?2 the mode), being checked left out as the picker leaves
 * them: how many (`runs`), how many show to her alone (`apart`: hidden, or her account not active), and her best there in
 * the picker's order, her refused runs ranked (shadow hiding: she sees them ranked, `PLACED`). By her account's index
 * alone (`+b.mode`: never the boards' index, which would read the whole mode).
 */
const OWN_TIERS = `WITH mine AS (
     SELECT b.tier, b.time, b.level, b.ended, b.class, a.name AS name,
       CASE WHEN b.proof IN ('proven', 'refused') THEN 1 ELSE 0 END AS placed,
       CASE WHEN b.hidden != 0 OR a.state != 'active' THEN 1 ELSE 0 END AS apart
     FROM board_runs b JOIN accounts a ON a.id = b.account
     WHERE b.account = ?1 AND +b.mode = ?2 AND b.proof != 'checking'
   ), first AS (
     SELECT *, ROW_NUMBER() OVER (PARTITION BY tier ORDER BY placed DESC, time, level, ended) AS n,
       COUNT(*) OVER (PARTITION BY tier) AS runs, SUM(apart) OVER (PARTITION BY tier) AS apart_runs,
       GROUP_CONCAT(class) OVER (PARTITION BY tier) AS classes FROM mine
   )
   SELECT tier, runs, apart_runs AS apart, placed, time, level, ended, class, classes, name FROM first WHERE n = 1`;

/**
 * The picker as anyone sees it, with the viewer's own runs merged in as the whole query counts them for her (`tiersOf`):
 * those shown to her alone add to their tier's runs, and to its players where none of hers there shows to anyone (those
 * that do are counted already); her best there is the tier's where it comes first; a tier the picker hasn't is hers
 * whole (none of hers showed to anyone there as it was computed).
 */
function withOwn(anyone: TierBest[], own: OwnTier[]): TierBest[] {
  const byTier = new Map(anyone.map((t) => [t.tier, t]));
  for (const o of own) {
    const k = byTier.get(o.tier);
    if (!k) {
      byTier.set(o.tier, { ...o, players: 1 });
      continue;
    }
    const best = comesFirst(o, k) ? o : k;
    // Her classes there join anyone's (HOR-8311), unless the kept picker is from before it had them.
    const classes = k.classes === undefined ? undefined : `${k.classes},${o.classes ?? ''}`;
    byTier.set(o.tier, { ...best, tier: o.tier, runs: k.runs + o.apart, players: k.players + (o.apart === o.runs ? 1 : 0), classes });
  }
  return [...byTier.values()].sort((a, b) => a.tier - b.tier);
}

/** Whether `a` comes before `b` as a tier's best: ranked first, then the faster, the lower level, the earlier. */
function comesFirst(a: Omit<TierBest, 'tier' | 'runs' | 'players'>, b: Omit<TierBest, 'tier' | 'runs' | 'players'>): boolean {
  if (a.placed !== b.placed) return a.placed > b.placed;
  if (a.time !== b.time) return a.time < b.time;
  if (a.level !== b.level) return a.level < b.level;
  return a.ended < b.ended;
}

/**
 * The tier picker as `viewer` sees it ('' for anyone), read whole from the boards: what `tiers` answers with the kept
 * picker fresh, which its tests hold it to.
 */
export async function tiersOf(env: Env, viewer: string, mode: Mode): Promise<TiersResponse> {
  const { results } = await env.DB.prepare(
    // The columns it reads alone, never a row's record (HOR-8458), and each tier's players counted in one pass: a count
    // per tier read the whole mode again for each of its 450 tiers, 0.7 s of the query's 0.9 on a board of live's size.
    `WITH v AS (
       SELECT b.tier, b.time, b.level, b.ended, b.class, b.account, a.name AS name, ${PLACED} AS placed
       FROM board_runs b JOIN accounts a ON a.id = b.account
       WHERE b.mode = ?2 AND b.proof != 'checking' AND ${SEEN}
     ), first AS (
       SELECT *, ROW_NUMBER() OVER (PARTITION BY tier ORDER BY placed DESC, time, level, ended) AS n,
         COUNT(*) OVER (PARTITION BY tier) AS runs FROM v
     ), players AS (
       SELECT tier, COUNT(DISTINCT account) AS players, GROUP_CONCAT(DISTINCT class) AS classes FROM v GROUP BY tier
     )
     SELECT f.tier, f.runs, f.time, f.name, f.class, p.players, p.classes
     FROM first f JOIN players p ON p.tier = f.tier WHERE f.n = 1 ORDER BY f.tier`,
  )
    .bind(viewer, mode)
    .all<{ tier: number; runs: number; players: number; time: number; name: string | null; class: LbClass; classes: string }>();
  return {
    highest: results.reduce((n, t) => Math.max(n, t.tier), 0),
    tiers: results.map((t) => ({ tier: t.tier, runs: t.runs, players: t.players, best: { time: t.time, name: t.name, class: t.class }, ...classesOf(t.classes) })),
  };
}

/** GET /runs/<id>: the run's page, as stored; not there for anyone it's hidden from. */
async function run(env: Env, viewer: string, id: string): Promise<StoredRun> {
  const found = await env.DB.prepare(`SELECT b.record, b.proof, b.account, a.name AS name FROM board_runs b JOIN accounts a ON a.id = b.account WHERE b.id = ?2 AND ${SEEN}`)
    .bind(viewer, id)
    .first<{ record: string; proof: string; account: string; name: string | null }>();
  if (!found) throw new ApiError(404, 'gone', 'No such run.');
  // Kept against a base as board_runs keeps it (HOR-9281, recordStore.ts), or JSON as a row from before holds it: the
  // same page.
  const record = JSON.parse(unpackJson(found.record, (await d1Bases(env, [found]))(found.account))) as StoredRun;
  return { ...record, name: found.name, ...(found.proof === 'checking' && { checking: true as const }) };
}

/**
 * GET /players/<id>: one player's runs on a mode's boards, newest first; her runs of The Siege beside them (HOR-8155),
 * none with The Siege's board off (HOR-8821, the `siege-board` dial).
 */
async function player(env: Env, viewer: string, id: string, mode: Mode, now: number): Promise<PlayerResponse> {
  if (!/^[0-9a-f]{16}$/.test(id)) throw new ApiError(404, 'not_found', 'No such player.');
  const { results } = await env.DB.prepare(
    `SELECT ${ROW_COLUMNS}, a.name AS name, ${PLACED} AS placed FROM board_runs b JOIN accounts a ON a.id = b.account
     WHERE b.player = ?2 AND b.mode = ?3 AND ${SEEN} ORDER BY b.ended DESC LIMIT 200`,
  )
    .bind(viewer, id, mode)
    .all<Row>();
  const prefix = mode === 'hardcore' ? HC_PREFIX : '';
  // Her runs of The Siege (HOR-8155), shown as a Terror clear is: to anyone while it isn't hidden, to her always.
  if (!(await siegeBoardOn(env, now))) return { player: id, runs: results.map((r) => ({ ...boardRow(r, 0), board: `${prefix}tier-${r.tier}` })), siege: [] };
  const siege = await env.DB.prepare(
    `SELECT b.*, a.name AS name FROM siege_runs b JOIN accounts a ON a.id = b.account
     WHERE b.player = ?2 AND b.mode = ?3 AND ${SEEN} ORDER BY b.ended DESC LIMIT 200`,
  )
    .bind(viewer, id, mode)
    .all<SiegeDbRow>();
  return { player: id, runs: results.map((r) => ({ ...boardRow(r, 0), board: `${prefix}tier-${r.tier}` })), siege: siege.results.map((r) => ({ ...siegeRowOf(r, 0), ...(r.proof === 'checking' && { checking: true as const }) })) };
}

/** A row of D1's `siege_runs` with its player's name. */
interface SiegeDbRow {
  id: string;
  player: string;
  name: string | null;
  class: LbClass;
  infernal: number;
  tier: number;
  kills: number;
  time: number;
  level: number;
  ended: number;
  proof: string;
}

/** A Siege row as the API answers it (HOR-8155), at `rank`. */
const siegeRowOf = (r: SiegeDbRow, rank: number): SiegeRow => ({
  rank,
  id: r.id,
  player: r.player,
  name: r.name,
  class: r.class,
  tier: r.tier,
  kills: r.kills,
  time: r.time,
  level: r.level,
  endedAt: iso(r.ended),
  ...(r.infernal === 1 && { infernal: true as const }),
});

/**
 * The name search's accounts: those whose name holds the text (?3, findKey's), as SQLite's lower() compares it. The
 * accounts are read first, the runs after by each one's index (HOR-9299, 10 Dec, live: read the other way round, every
 * run of the boards joined to its account before the name was looked at, up to 5.5 s of shard 0's one thread a search,
 * every player's call waiting behind it).
 */
const FIND_NAMED = 'SELECT id, name, state FROM accounts WHERE name IS NOT NULL AND instr(lower(name), ?3) > 0';
/**
 * A table's runs of the search's accounts (`named`) on the mode's boards (?2), as the viewer (?1) may see them. CROSS JOIN
 * keeps the accounts outside, so the runs are read by `<table>_account`, never the whole mode by the boards' index.
 */
const FIND_RUNS = (table: 'board_runs' | 'siege_runs') =>
  `SELECT b.player, a.name, b.class, b.level, b.ended FROM named a CROSS JOIN ${table} b ON b.account = a.id WHERE b.mode = ?2 AND ${SEEN}`;

/**
 * GET /players?name=: the players whose name holds the text, any case, with runs on a mode's boards. Each player's runs
 * by class, the first 1,000 of them in (player, class) order, as SQLite grouped them when it read the runs first.
 */
async function find(env: Env, viewer: string, raw: string | null, mode: Mode, now: number): Promise<FindResponse> {
  const key = findKey(raw);
  if (!key) throw new ApiError(400, 'name', 'A name is 2 to 15 letters.');
  // Her runs of The Siege too while its board is on (HOR-8821, the `siege-board` dial).
  const siege = (await siegeBoardOn(env, now)) ? ` UNION ALL ${FIND_RUNS('siege_runs')}` : '';
  const { results } = await env.DB.prepare(
    // Her Terror clears and her runs of The Siege (HOR-8155) alike: a player with Siege runs alone is found too.
    `WITH named AS MATERIALIZED (${FIND_NAMED})
     SELECT player, name, class, MAX(level) AS level, COUNT(*) AS runs, MAX(ended) AS last
     FROM (${FIND_RUNS('board_runs')}${siege})
     GROUP BY player, class ORDER BY player, class LIMIT 1000`,
  )
    .bind(viewer, mode, key)
    .all<{ player: string; name: string; class: LbClass; level: number; runs: number; last: number }>();
  const players = new Map<string, FoundPlayer & { byClass: Map<LbClass, number> }>();
  for (const r of results) {
    const p = players.get(r.player) ?? { player: r.player, name: r.name, classes: [], level: 0, runs: 0, last: iso(0), byClass: new Map() };
    p.byClass.set(r.class, r.runs);
    p.level = Math.max(p.level, r.level);
    p.runs += r.runs;
    if (iso(r.last) > p.last) p.last = iso(r.last);
    players.set(r.player, p);
  }
  const found = findPlayers(players.values(), key, FIND_MOST).map(({ byClass, ...p }) => ({ ...p, classes: [...byClass.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c) }));
  return { name: key, players: found };
}

/**
 * GET /hc/ladder: every online Hardcore hero by level and experience, then her deepest tier; the dead with where they
 * fell; her latest clear to open, where she has one. Her level and experience are her latest proven run's (HOR-7484),
 * `checking` while a newer one waits for its replay.
 */
async function ladder(env: Env, viewer: string, url: URL): Promise<LadderResponse> {
  const cls = classOf(url);
  const living = url.searchParams.get('living') === '1';
  const { results } = await env.DB.prepare(
    `SELECT h.*, a.name AS name FROM board_heroes h JOIN accounts a ON a.id = h.account
     WHERE h.mode = 'hardcore' AND (?2 IS NULL OR h.class = ?2) AND (?3 = 0 OR h.dead IS NULL)
       AND (h.account = ?1 OR (h.hidden = 0 AND a.state = 'active'))
     ORDER BY h.level DESC, h.xp DESC, h.deep DESC, h.updated LIMIT ?4`,
  )
    .bind(viewer, cls, living ? 1 : 0, limitOf(url))
    .all<{ player: string; name: string | null; class: LbClass; level: number; xp: number; deep: number; dead: string | null; run: string | null; checking: number }>();
  const rows: LadderRow[] = results.map((h, i) => ({
    rank: i + 1,
    player: h.player,
    name: h.name,
    class: h.class,
    level: h.level,
    xp: h.xp,
    deep: h.deep,
    ...(h.dead && { dead: JSON.parse(h.dead) as LifeDeath }),
    ...(h.checking === 1 && { checking: true as const }),
    // A hero with no clear on the boards has no run to open.
    ...(h.run && { run: h.run }),
  }));
  return { total: rows.length, rows, unranked: [] };
}

/**
 * The Siege's order (HOR-8155, siege.ts rankRuns): the deeper tier, then the more kills, then the shorter time; the
 * earlier on a tie. `b` the row's alias.
 */
const SIEGE_ORDER = (b: string) => `${b}tier DESC, ${b}kills DESC, ${b}time, ${b}ended`;

/** The Siege's rows a page, as a Terror board's most. */
const SIEGE_PAGE = BOARD_MOST;

/**
 * GET /siege?mode=hc&class=&limit=&page= (HOR-8155): The Siege's board, The Siege and The Infernal Siege on one, each
 * player's best with each class ranked as rankRuns orders runs; proven runs alone (a refused one to its own player, as
 * shadow hiding shows it), `limit` a page (100 at most) and `page` from 1, `total` the heroes ranked. With the board off
 * (HOR-8821, the `siege-board` dial), the same answer with no rows, so an app that still has its tab shows it empty.
 */
async function siegeBoard(env: Env, viewer: string, url: URL, now: number): Promise<SiegeResponse> {
  const mode = modeOf(url);
  const cls = classOf(url);
  const limit = Math.min(limitOf(url), SIEGE_PAGE);
  const asked = Number(url.searchParams.get('page') ?? 1);
  const page = Number.isInteger(asked) && asked >= 1 ? asked : 1;
  const board = `${mode === 'hardcore' ? HC_PREFIX : ''}siege${cls ? `?class=${cls}` : ''}`;
  if (!(await siegeBoardOn(env, now))) return { board, total: 0, page, pages: 1, rows: [] };
  const { results } = await env.DB.prepare(
    `WITH v AS (
       SELECT b.*, a.name AS name FROM siege_runs b JOIN accounts a ON a.id = b.account
       WHERE b.mode = ?2 AND (?3 IS NULL OR b.class = ?3) AND ${SEEN} AND ${PLACED} = 1
     ), best AS (
       SELECT *, ROW_NUMBER() OVER (PARTITION BY account, class ORDER BY ${SIEGE_ORDER('')}) AS n FROM v
     )
     SELECT *, COUNT(*) OVER () AS total FROM best WHERE n = 1 ORDER BY ${SIEGE_ORDER('')} LIMIT ?4 OFFSET ?5`,
  )
    .bind(viewer, mode, cls, limit, (page - 1) * limit)
    .all<{ id: string; player: string; name: string | null; class: LbClass; infernal: number; tier: number; kills: number; time: number; level: number; ended: number; total: number }>();
  // A page past the last has no rows to count the board by: counted alone.
  const total =
    results[0]?.total ??
    (page > 1
      ? ((await env.DB.prepare(`SELECT COUNT(DISTINCT b.account || ':' || b.class) AS n FROM siege_runs b JOIN accounts a ON a.id = b.account WHERE b.mode = ?2 AND (?3 IS NULL OR b.class = ?3) AND ${SEEN} AND ${PLACED} = 1`).bind(viewer, mode, cls).first<{ n: number }>())?.n ?? 0)
      : 0);
  const rows: SiegeRow[] = results.map((r, i) => siegeRowOf({ ...r, proof: 'proven' }, (page - 1) * limit + i + 1));
  return { board, total, page, pages: Math.max(1, Math.ceil(total / limit)), rows };
}

/**
 * Where a run of The Siege (tier, kills, time) would place on its class's board were it proven (HOR-8155), as placeOf
 * counts a Terror clear: 1 to BOARD_MOST, or null where it wouldn't (no better than her own ranked run with the class,
 * past BOARD_MOST, or her account banned).
 */
export async function siegePlaceOf(env: Env, run: { id: string; account: string; mode: Mode; cls: string; tier: number; kills: number; time: number }): Promise<number | null> {
  // A row ranking above (tier, kills, time): ?5 tier, ?6 kills, ?7 time; and one at least as good (above, or the same).
  const above = '(b.tier > ?5 OR (b.tier = ?5 AND (b.kills > ?6 OR (b.kills = ?6 AND b.time < ?7))))';
  const asGood = '(b.tier > ?5 OR (b.tier = ?5 AND (b.kills > ?6 OR (b.kills = ?6 AND b.time <= ?7))))';
  const found = await env.DB.prepare(
    `SELECT (SELECT state FROM accounts WHERE id = ?1) AS state,
       (SELECT COUNT(*) FROM siege_runs b WHERE b.account = ?1 AND b.mode = ?2 AND b.class = ?3 AND b.id != ?4 AND ${OWN_RANKED}
        AND ${asGood}) AS own,
       (SELECT COUNT(*) FROM (SELECT DISTINCT b.account FROM siege_runs b JOIN accounts a ON a.id = b.account
        WHERE b.mode = ?2 AND b.class = ?3 AND b.account != ?1 AND a.state = 'active' AND ${RANKED} AND ${above}
        LIMIT ?8)) AS ahead`,
  )
    .bind(run.account, run.mode, run.cls, run.id, run.tier, run.kills, run.time, BOARD_MOST)
    .first<{ state: string | null; own: number; ahead: number }>();
  if (!found || found.state === null || found.state === 'banned') return null;
  // A ranked run of her own at least as good: her best there is that one.
  if (found.own > 0) return null;
  return found.ahead < BOARD_MOST ? found.ahead + 1 : null;
}

// ——— Where a run would place (replays.ts: the design §6.1, every run that would place is replayed) ———

/** The rows that rank on a class's board, each player's best (the WHERE of `board` above, for anyone): proven alone. */
const RANKED = "b.proof = 'proven' AND b.hidden = 0";

/** A player's own ranked rows: hidden ones too, which she sees ranked (shadow hiding). */
const OWN_RANKED = "b.proof IN ('proven', 'refused')";

/**
 * Where a ranked clear of `time` would place on its class's board (`mode`, `tier`) were it proven, as its own player
 * sees the board: 1 to BOARD_MOST, or null where it wouldn't (slower than her own ranked run with the class, or past
 * BOARD_MOST), or where her account is banned. Ranked rows alone count, as the boards rank. Her own runs count hidden
 * or not, and a hidden run or account of hers places as a clean one would (shadow hiding: she sees it "being checked",
 * then ranked, whatever caught it). Her class's board holds the overall board's runs of her class, so a run in the
 * overall top BOARD_MOST is in its class's too: the class's is the test.
 */
export async function placeOf(env: Env, run: { id: string; account: string; mode: Mode; tier: number; cls: string; time: number }): Promise<number | null> {
  const found = await env.DB.prepare(
    `SELECT (SELECT state FROM accounts WHERE id = ?1) AS state,
       (SELECT MIN(b.time) FROM board_runs b WHERE b.account = ?1 AND b.mode = ?2 AND b.tier = ?3 AND b.class = ?4 AND b.id != ?6 AND ${OWN_RANKED}) AS own,
       (SELECT COUNT(*) FROM (SELECT DISTINCT b.account FROM board_runs b JOIN accounts a ON a.id = b.account
        WHERE b.mode = ?2 AND b.tier = ?3 AND b.class = ?4 AND b.account != ?1 AND b.time < ?5 AND a.state = 'active' AND ${RANKED}
        LIMIT ?7)) AS ahead`,
  )
    // Counted to BOARD_MOST at most: a dense board's thousands of slower rows are never read.
    .bind(run.account, run.mode, run.tier, run.cls, run.time, run.id, BOARD_MOST)
    .first<{ state: string | null; own: number | null; ahead: number }>();
  if (!found || found.state === null || found.state === 'banned') return null;
  if (found.own !== null && run.time >= found.own) return null;
  return found.ahead < BOARD_MOST ? found.ahead + 1 : null;
}

/**
 * A headline place's reach unless the `headline-places` dial says another (HOR-8399; the owner, 29 Nov: "top 25", from
 * the board's first and each class's 10 deepest): a clear with fewer than this many other players faster on its board,
 * or fewer than this many of its class's heroes deeper, waits for its replay as its run ends, and a row on its board
 * before its replay that comes inside it later is found by the hourly sweep (`headlineAccepted`, at the same dial).
 */
export const HEADLINE_PLACES = 25;
/** A row that counts as another player's for the headline (HOR-8399): shown or being checked, neither hidden nor refused. */
const HEADLINE_ROW = "b.hidden = 0 AND c.state = 'active' AND b.proof IN ('proven', 'checking')";

/**
 * Whether a clear is a headline place (HOR-8399, the `headline` dial; the owner's 21 Nov, to 25 on 29 Nov): in its class's
 * board's top `places` (fewer than that many other players with a clear there faster, shown or being checked: on launch
 * day's boards nearly nothing was proven, so counting shown rows alone made every clear a first), or deeper than all but
 * `places` - 1 of its class's other heroes in its mode, by their deepest clear. Each count stops at `places`, one board's
 * rows. Hardcore's ladder top is the account object's (replays.ts, the `ladder-places` dial).
 */
export async function headlineClear(env: Env, run: { account: string; mode: Mode; tier: number; cls: string; time: number }, places = HEADLINE_PLACES): Promise<boolean> {
  const found = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM (SELECT DISTINCT b.account FROM board_runs b JOIN accounts c ON c.id = b.account WHERE b.mode = ?2 AND b.tier = ?3 AND b.class = ?4 AND b.account != ?1 AND b.time < ?5 AND ${HEADLINE_ROW} LIMIT ?6)) AS ahead,
       (SELECT COUNT(*) FROM (SELECT DISTINCT b.account FROM board_runs b JOIN accounts c ON c.id = b.account WHERE b.mode = ?2 AND b.class = ?4 AND b.tier > ?3 AND b.account != ?1 AND ${HEADLINE_ROW} LIMIT ?6)) AS deeper`,
  )
    // Each counted to `places` at most (21 Nov, 17:18 UTC: counting every deeper hero, for each row, overloaded D1).
    .bind(run.account, run.mode, run.tier, run.cls, run.time, places)
    .first<{ ahead: number; deeper: number }>();
  return !found || found.ahead < places || found.deeper < places;
}

/** A row the hourly sweep asks its account's object about (replayer.ts sweepReplays). */
export interface SweptRow {
  id: string;
  account: string;
  created: number;
  mode: Mode;
}

/**
 * How the hourly sweep's looks along the boards go, a slice a statement (HOR-8468; 23 Nov, live: the headline look read
 * every row of the boards in one statement, 6 s of D1, the unchecked look after it read them all again, and D1 refused
 * the players' calls for a minute, "too many resources consumed within a 10 second window"): `size`, each slice's most rows
 * (rows on their boards before their replay for the headline look, rows of the boards for the unchecked one), and
 * `pause`, what it waits between two slices so the players' calls go first.
 */
export interface Slices {
  size?: number;
  pause?: () => Promise<void>;
}

/** The headline look's slice: the rows on their boards before their replay it checks in one statement. */
export const HEADLINE_SLICE = 1000;

/** The tiers the headline's cut walk reads a statement (HOR-8468, `deepCuts`). */
const CUT_TIERS = 32;

/**
 * The deepest clear of each hero of the classes ?3 (a JSON list) on the tiers ?2 (a JSON list) of mode ?1, as a headline
 * row counts it: each board read from the sweep's index alone (migration 0037, HOR-8778; the boards' own index read each
 * row of the table too, ~10 KB each, up to 0.5 s a statement on a copy of live's), never another class's rows.
 */
const CUT_ROWS = `SELECT b.class, b.account, MAX(b.tier) AS tier FROM board_runs b INDEXED BY board_runs_sweep JOIN accounts c ON c.id = b.account
  WHERE b.mode = ?1 AND b.tier IN (SELECT value FROM json_each(?2)) AND b.class IN (SELECT value FROM json_each(?3)) AND ${HEADLINE_ROW}
  GROUP BY b.class, b.account`;

/**
 * Each class's cut for the headline, in each mode (HOR-8468): the deepest tier of its `places`-th deepest hero, none
 * where it has fewer (`[mode, class, tier]`). Walked down from the mode's deepest tier, CUT_TIERS tiers a statement,
 * till each class has shown that many heroes: the rows of its deepest heroes are read, never a class's whole board.
 */
async function deepCuts(env: Env, places: number): Promise<[Mode, string, number][]> {
  const cuts: [Mode, string, number][] = [];
  for (const mode of ['softcore', 'hardcore'] as const) {
    const ends = await env.DB.prepare('SELECT (SELECT MAX(tier) FROM board_runs WHERE mode = ?1) AS top, (SELECT MIN(tier) FROM board_runs WHERE mode = ?1) AS bottom')
      .bind(mode)
      .first<{ top: number | null; bottom: number | null }>();
    if (ends?.top == null || ends.bottom == null) continue;
    const seen = new Map<string, Set<string>>(CLASSES.map((cls) => [cls, new Set()]));
    for (let hi = ends.top; hi >= ends.bottom && seen.size; hi -= CUT_TIERS) {
      const tiers = Array.from({ length: Math.min(CUT_TIERS, hi - ends.bottom + 1) }, (_, i) => hi - i);
      const { results } = await env.DB.prepare(CUT_ROWS).bind(mode, JSON.stringify(tiers), JSON.stringify([...seen.keys()])).all<{ class: string; account: string; tier: number }>();
      // Each hero first met at her deepest tier: the class's `places`-th met is its cut.
      for (const row of results.sort((a, b) => b.tier - a.tier)) {
        const heroes = seen.get(row.class);
        if (!heroes) continue;
        heroes.add(row.account);
        if (heroes.size < places) continue;
        cuts.push([mode, row.class, row.tier]);
        seen.delete(row.class);
      }
    }
  }
  return cuts;
}

/**
 * One slice of the headline look (HOR-8468): the next ?4 rows on their boards before their replay after the cursor (?1
 * tier, ?2 time, ?3 id), deepest first, from their own index (migration 0031; INDEXED BY, so a database without it
 * fails the step rather than reading the boards whole); each one's board's reach (?6, `headline-places`): the best time
 * of its ?6-th fastest player, from the sweep's index alone (migration 0037, HOR-8778), each player's rows of that board
 * and no table row; the classes' cuts (?5, `deepCuts`) given. Its own runs faster are looked at only for a row inside
 * the board's reach or a cut, from the sweep's index alone. Answers the headline places, then the slice's last row
 * (`last`, how many it looked at).
 */
const ACCEPTED_SLICE = `WITH cand AS MATERIALIZED (
    SELECT u.id, u.account, u.mode, u.tier, u.class, u.time FROM board_runs u INDEXED BY board_runs_accepted
    WHERE u.proof = 'proven' AND u.hidden = 0 AND json_extract(u.row, '$.accepted') = 1
      AND u.tier <= ?1 AND (u.tier < ?1 OR u.time > ?2 OR (u.time = ?2 AND u.id > ?3))
    ORDER BY u.tier DESC, u.time, u.id LIMIT ?4
  ), cut AS (
    SELECT json_extract(value, '$[0]') AS mode, json_extract(value, '$[1]') AS class, json_extract(value, '$[2]') AS tier FROM json_each(?5)
  ), reach AS MATERIALIZED (
    SELECT x.mode, x.tier, x.class, (
      SELECT MIN(b.time) FROM board_runs b INDEXED BY board_runs_sweep JOIN accounts c ON c.id = b.account
      WHERE b.mode = x.mode AND b.tier = x.tier AND b.class = x.class AND ${HEADLINE_ROW} GROUP BY b.account ORDER BY MIN(b.time) LIMIT 1 OFFSET ?6 - 1
    ) AS time FROM (SELECT DISTINCT mode, tier, class FROM cand) x
  ), checked AS (
    SELECT p.id, p.account, a.created, p.mode, p.tier, p.time, CASE WHEN a.state = 'active' AND (f.time IS NULL OR p.time <= f.time OR k.tier IS NULL OR p.tier >= k.tier)
      THEN NOT EXISTS (SELECT 1 FROM board_runs o INDEXED BY board_runs_sweep WHERE o.account = p.account AND o.mode = p.mode AND o.tier = p.tier AND o.class = p.class AND o.time < p.time AND o.proof IN ('proven', 'checking'))
      ELSE 0 END AS headline
    FROM cand p JOIN accounts a ON a.id = p.account
    LEFT JOIN reach f ON f.mode = p.mode AND f.tier = p.tier AND f.class = p.class
    LEFT JOIN cut k ON k.mode = p.mode AND k.class = p.class
  )
  SELECT id, account, created, mode, tier, time, 0 AS last FROM checked WHERE headline
  UNION ALL
  SELECT * FROM (SELECT id, account, 0, mode, tier, time, (SELECT COUNT(*) FROM cand) AS last FROM cand ORDER BY tier, time DESC, id DESC LIMIT 1)`;

/**
 * The rows on the boards before their replay (HOR-8399: `row.accepted`) that are headline places now, a row above them
 * hidden, refused or banned since, or a deeper hero gone: for the hourly sweep to ask their objects (replayer.ts
 * sweepReplays), which check each again (replays.ts placeLater) and replay it whole before it shows again. Each her best
 * on its board; the deepest first, `most` at most. A headline place as `headlineClear` reads it at `places` (the
 * `headline-places` dial): in its board's top `places`, or among its class's `places` deepest heroes.
 *
 * Read from those rows' own index, a slice a statement, with each class's cut walked once (HOR-8468; 23 Nov, live: each
 * board's fastest and each class's 10th deepest hero read from every row of the boards, 6 s of D1 in one statement, and
 * D1 refused the players' calls for a minute; on 21 Nov, a count of every deeper hero for each of 3,831 rows had done
 * the same). A row inside its board's reach or its class's cut is a candidate; its object checks it exactly (replays.ts
 * headlinePlace).
 */
export async function headlineAccepted(env: Env, most: number, slices: Slices = {}, places = HEADLINE_PLACES): Promise<SweptRow[]> {
  const size = slices.size ?? HEADLINE_SLICE;
  const cut = JSON.stringify(await deepCuts(env, places));
  type Found = SweptRow & { tier: number; time: number; last: number };
  const found: Found[] = [];
  let after = { tier: Number.MAX_SAFE_INTEGER, time: 0, id: '' };
  for (;;) {
    const { results } = await env.DB.prepare(ACCEPTED_SLICE).bind(after.tier, after.time, after.id, size, cut, places).all<Found>();
    const last = results.find((r) => r.last > 0);
    found.push(...results.filter((r) => r.last === 0).sort((a, b) => b.tier - a.tier || a.time - b.time || (a.id < b.id ? -1 : 1)));
    if (!last || last.last < size || found.length >= most) break;
    after = last;
    await slices.pause?.();
  }
  return found.slice(0, most).map(({ id, account, created, mode }) => ({ id, account, created, mode }));
}

/** The unchecked look's slice: about how many rows of the boards it reads in one statement. */
export const PLACING_SLICE = 10_000;

/** Past every board, as the unchecked look's last slice ends (`(mode, tier, class)` order). */
const PAST_BOARDS = { mode: '~', tier: 0, class: '' };

/**
 * One slice of the unchecked look (HOR-8468): its boards those after ?3-?5 (mode, tier, class) up to ?6-?8, as the whole
 * look read every board before. Each read from the sweep's index alone (migration 0037, HOR-8778; 29 Nov, live on our own
 * box, where D1 runs in shard 0's process: each slice read its 10,000 rows of the table, ~10 KB each, 0.3 s a statement
 * and 64 of them each hour, every save, run end and login on shard 0 waiting behind each).
 */
const IN_SLICE = (b: string) => `(${b}.mode, ${b}.tier, ${b}.class) > (?3, ?4, ?5) AND (${b}.mode, ${b}.tier, ${b}.class) <= (?6, ?7, ?8)`;
const PLACING_SLICE_SQL = `WITH best AS (
    SELECT b.mode, b.tier, b.class, b.account, MIN(b.time) AS time FROM board_runs b INDEXED BY board_runs_sweep JOIN accounts a ON a.id = b.account
    WHERE ${RANKED} AND ${IN_SLICE('b')} AND a.state = 'active' GROUP BY b.mode, b.tier, b.class, b.account
  ), cut AS (
    SELECT mode, tier, class, time FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY mode, tier, class ORDER BY time) AS n FROM best) WHERE n = ?1
  ), own AS MATERIALIZED (
    SELECT b.account, b.mode, b.tier, b.class, MIN(b.time) AS time FROM board_runs b INDEXED BY board_runs_sweep
    WHERE b.proof IN ('proven', 'refused', 'checking') AND ${IN_SLICE('b')} GROUP BY b.account, b.mode, b.tier, b.class
  )
  SELECT u.id, u.account, a.created, u.mode, u.time FROM board_runs u INDEXED BY board_runs_sweep JOIN accounts a ON a.id = u.account
  LEFT JOIN cut c ON c.mode = u.mode AND c.tier = u.tier AND c.class = u.class
  LEFT JOIN own o ON o.account = u.account AND o.mode = u.mode AND o.tier = u.tier AND o.class = u.class
  WHERE u.proof = 'unchecked' AND ${IN_SLICE('u')} AND u.logs_gone = 0 AND a.state != 'banned' AND (c.time IS NULL OR u.time <= c.time)
    AND (o.time IS NULL OR o.time > u.time)
  ORDER BY u.time LIMIT ?2`;

/**
 * The unchecked runs that would place now (a run above them hidden, refused or banned since they ended, an account
 * shown again), at most `most`: for the hourly sweep to ask their objects (replayer.ts sweepReplays), which check each
 * again with `placeOf` or `siegePlaceOf`. Terror's clears (fastest first, `placingClears`, read a slice at a time) and
 * The Siege's runs (the best first, `placingSieges`, HOR-8155) taken in turn, so a full hour of either never keeps the
 * other waiting. One after the other, never side by side (HOR-8468). The Siege's is one statement over its whole
 * table, small beside Terror's boards; slice it as Terror's once it grows.
 */
export async function placingUnchecked(env: Env, most: number, slices: Slices = {}): Promise<SweptRow[]> {
  const clears = await placingClears(env, most, slices);
  // A D1 before migration 0033_siege_board.sql has no siege_runs: Terror's clears alone (as opsCheck.ts checkingRows reads it).
  // None with The Siege's board off (HOR-8821, the `siege-board` dial): it's unranked.
  const sieges = !(await siegeBoardOn(env, Date.now())) ? [] : await placingSieges(env, most).catch((e: unknown) => {
    if (/no such table/.test(String(e))) return [];
    throw e;
  });
  const found: SweptRow[] = [];
  for (let i = 0; found.length < most && (i < clears.length || i < sieges.length); i++) {
    if (i < clears.length) found.push(clears[i]);
    if (i < sieges.length && found.length < most) found.push(sieges[i]);
  }
  return found;
}

/**
 * The unchecked Terror clears that would place now, fastest first, at most `most` (placingUnchecked): their objects
 * check each again with `placeOf`.
 *
 * Her own best on each board read once (`own`), never a look along the board for each clear (23 Nov, live, HOR-8468:
 * the NOT EXISTS this was walked each of 19,700 unchecked clears' boards faster than it, about 6 million rows an hour,
 * and at :18 every hour D1 refused the players' calls for 15 seconds, "too many resources consumed within a 10 second
 * window"). The boards are read a slice of whole boards a statement, about PLACING_SLICE rows, each slice's end found
 * along the boards' index (its rows' index entries, not the rows): a board's cut and her own best are the board's
 * alone, so a slice answers as the whole look did for its boards.
 */
async function placingClears(env: Env, most: number, slices: Slices = {}): Promise<SweptRow[]> {
  const size = slices.size ?? PLACING_SLICE;
  type Board = { mode: string; tier: number; class: string };
  const found: (SweptRow & { time: number })[] = [];
  let after: Board = { mode: '', tier: 0, class: '' };
  for (;;) {
    // The slice's last board: the one `size` rows on, or past every board.
    const end =
      (await env.DB.prepare('SELECT mode, tier, class FROM board_runs INDEXED BY board_runs_board WHERE (mode, tier, class) > (?1, ?2, ?3) ORDER BY mode, tier, class LIMIT 1 OFFSET ?4')
        .bind(after.mode, after.tier, after.class, size)
        .first<Board>()) ?? PAST_BOARDS;
    // Her own ranked runs are all slower than it (`own`), so the board's 100th best (hers or not) is the cut. A clear of
    // hers at least as fast being checked is her best there till it's done (HOR-7528: replays.ts outrun).
    const { results } = await env.DB.prepare(PLACING_SLICE_SQL)
      .bind(BOARD_MOST, most, after.mode, after.tier, after.class, end.mode, end.tier, end.class)
      .all<SweptRow & { time: number }>();
    found.push(...results);
    if (end === PAST_BOARDS) break;
    after = end;
    await slices.pause?.();
  }
  // Each slice's fastest `most`, so the fastest `most` of all.
  return found
    .sort((a, b) => a.time - b.time)
    .slice(0, most)
    .map(({ id, account, created, mode }) => ({ id, account, created, mode }));
}

/**
 * The unchecked runs of The Siege that would place now on their class's board (HOR-8155), the best first (the deeper
 * tier, the more kills, the shorter time), at most `most` (placingUnchecked): no ranked or checked run of hers with the
 * class at least as good (as siegePlaceOf counts her own), and at least as good as the board's BOARD_MOST-th best, each
 * player's best alone as the board shows it. A run that didn't place as it ended, and that nothing replays, waits for
 * the background or a sample otherwise.
 */
async function placingSieges(env: Env, most: number): Promise<SweptRow[]> {
  // `u` at least as good as `o`: deeper, or as deep with more kills, or as many in no more time (SIEGE_ORDER).
  const asGood = (o: string) => `(u.tier > ${o}.tier OR (u.tier = ${o}.tier AND (u.kills > ${o}.kills OR (u.kills = ${o}.kills AND u.time <= ${o}.time))))`;
  // A run `b` of hers at least as good as `u`.
  const ownAsGood = '(b.tier > u.tier OR (b.tier = u.tier AND (b.kills > u.kills OR (b.kills = u.kills AND b.time <= u.time))))';
  const { results } = await env.DB.prepare(
    `WITH best AS (
       SELECT b.mode, b.class, b.tier, b.kills, b.time, b.ended, ROW_NUMBER() OVER (PARTITION BY b.mode, b.class, b.account ORDER BY ${SIEGE_ORDER('b.')}) AS k
       FROM siege_runs b JOIN accounts a ON a.id = b.account WHERE ${RANKED} AND a.state = 'active'
     ), cut AS (
       SELECT mode, class, tier, kills, time FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY mode, class ORDER BY ${SIEGE_ORDER('')}) AS n FROM best WHERE k = 1) WHERE n = ?1
     )
     SELECT u.id, u.account, a.created, u.mode FROM siege_runs u JOIN accounts a ON a.id = u.account
     LEFT JOIN cut c ON c.mode = u.mode AND c.class = u.class
     WHERE u.proof = 'unchecked' AND a.state != 'banned' AND (c.tier IS NULL OR ${asGood('c')})
       AND NOT EXISTS (SELECT 1 FROM siege_runs b WHERE b.account = u.account AND b.mode = u.mode AND b.class = u.class AND b.id != u.id AND (${OWN_RANKED} OR b.proof = 'checking') AND ${ownAsGood})
     ORDER BY u.tier DESC, u.kills DESC, u.time LIMIT ?2`,
  )
    // Her own ranked runs all rank under it (NOT EXISTS), so the board's BOARD_MOST-th best (hers or not) is the cut.
    .bind(BOARD_MOST, most)
    .all<SweptRow>();
  return results;
}

/** How long a caller the boards' limiter refused is told to wait: its window's length (wrangler.toml's `period`). */
export const LB_WAIT_S = 60;

/**
 * Whether a hero (an account's class in a mode) places on a board now (HOR-7469): any run of hers, ranked, being
 * checked or unchecked, would be in the top BOARD_MOST of its class's board for its tier, counted as `placeOf` counts
 * (ranked rows of active accounts faster than her best there). A placing hero's unproven runs keep their logs past 90
 * days, as her gear's acts and a sample of her others may be replayed (replays.ts sweepLogs). A banned account's never
 * place.
 */
export async function heroPlaces(env: Env, hero: { account: string; mode: Mode; cls: string }): Promise<boolean> {
  const found = await env.DB.prepare(
    `WITH mine AS (SELECT tier, MIN(time) AS time FROM board_runs WHERE account = ?1 AND mode = ?2 AND class = ?3 GROUP BY tier)
     SELECT 1 FROM mine m WHERE (SELECT state FROM accounts WHERE id = ?1) != 'banned' AND (
       SELECT COUNT(*) FROM (SELECT DISTINCT b.account FROM board_runs b JOIN accounts a ON a.id = b.account
       WHERE b.mode = ?2 AND b.tier = m.tier AND b.class = ?3 AND b.account != ?1 AND b.time < m.time AND a.state = 'active' AND ${RANKED}
       LIMIT ?4)) < ?4
     LIMIT 1`,
  )
    .bind(hero.account, hero.mode, hero.cls, BOARD_MOST)
    .first();
  return found !== null;
}

/** A GET under /v1/lb (`rest` the old leaderboard's path), for whoever asks: the website, the camp's book, curl. */
export async function boards(request: Request, env: Env, now: number, rest: string): Promise<Response> {
  if (request.method !== 'GET') throw new ApiError(405, 'method_not_allowed', 'The boards take GET.');
  // Staging's smoke key passes it (HOR-7539): the load test reads the boards as thousands of players, from one address.
  if (env.LB_LIMIT && !smokeCall(request, env) && !(await env.LB_LIMIT.limit({ key: await networkHash(env, request) })).success) {
    throw new ApiError(429, 'rate_limited', 'Too many reads of the boards. Wait a minute, then try again.', { retryAfter: LB_WAIT_S });
  }
  const url = new URL(request.url);
  const viewer = await viewerOf(request, env, now);
  const mode = modeOf(url);
  const boardKey = /^\/boards\/((?:hc-)?[a-z0-9-]{1,16})$/.exec(rest);
  if (boardKey) return json(200, await board(env, viewer, boardKey[1], url));
  if (rest === '/tiers') return json(200, await tiers(env, viewer, mode, now));
  const runId = /^\/runs\/(r[A-Za-z0-9]{16})$/.exec(rest);
  if (runId) return json(200, await run(env, viewer, runId[1]));
  if (/^\/runs\/[^/]+$/.test(rest)) throw new ApiError(404, 'gone', 'No such run.');
  if (rest === '/players') return json(200, await find(env, viewer, url.searchParams.get('name'), mode, now));
  const playerId = /^\/players\/([^/]+)$/.exec(rest);
  if (playerId) return json(200, await player(env, viewer, decodeURIComponent(playerId[1]), mode, now));
  if (rest === '/hc/ladder') return json(200, await ladder(env, viewer, url));
  if (rest === '/siege') return json(200, await siegeBoard(env, viewer, url, now));
  if (rest === '/stats') return json(200, await boardStats(env, viewer, mode, now));
  // What each class's top 20 use (HOR-8750): the kept summary, the same for every reader, whoever is signed in.
  if (rest === '/top') return json(200, await topAnswer(env, mode));
  throw new ApiError(404, 'not_found', 'No such call.');
}
