// The boards' rows, from the account object (HOR-7091; the design, section 8): the object stays the truth, and writes
// what everyone reads into D1 (migrations/0003_boards.sql) as it changes: a run's end, its proof, a moderator's hide.
//
// - **A row** is a Terror tier's clear the run ended ranked ('won', every check kept), with the record the game sent
//   with its win (runs.ts, read by boardRecord.ts against the save). Its proof: 'checking' until its replay agrees,
//   'proven' then, 'refused' where it parted; 'unchecked' where it didn't place as it ended and nothing replays it. A refused run, a record at fault and a moderator's hide are `hidden`:
//   shown to its own player alone (boards.ts), so the answer never tells; so is every row of an account its object
//   holds hidden or banned (HOR-8434), whose places go on its board with no replay.
// - **Hardcore's ladder** (board_heroes): every online Hardcore hero (the owner, 8 Nov, as the old ladder lists every
//   hero), written as each run of hers ends, before a death buries her and as a replay proves a run: her level and
//   experience as her latest proven run left them (the owner, 9 Nov, HOR-7484: proven levels only; each run's end kept
//   in hero_standings), `checking` while a newer run of hers stood elsewhere; her deepest tier cleared (0 with none) and
//   her latest clear on the boards to open (none with none); marked dead with where she fell. A class's next hero is
//   its next life. A run whose end would put her among her class's top 100 is replayed for it (HOR-7528:
//   `ladderPlace`, replays.ts), so the top stays proven and current.
// - **The proven chain** (HOR-7772, chain.ts): with it on, a run counts only once every run of hers before it is proven
//   too. A clear proven on its own (the sample, a climb) with a gap before it shows `unchecked`, and the ladder shows her
//   latest proven run with no gap before it.
// - **The Siege's board** (HOR-8155, siegeRows.ts): a run of The Siege that wrote its class's best, sent there by
//   `publishRun`, so every path that writes a row again writes it too.
// - **A ban wave's mark** (ban_waves): the account a refused replay marked for the next wave (replays.ts), each mode's.
import type { Env, Mode } from './env.ts';
import type { AccountState } from './account.ts';
import { rules, type GameSave, type Rules } from './rules.ts';
import { playerOf } from './player.ts';
import { BOARD_MOST } from './boards.ts';
import { chainOf, firstGap } from './chain.ts';
import { packStoredOn, replayDials } from './replayCost.ts';
import { resetDrops, resetsOf } from './boardReset.ts';
import { publishSiege, siegeResult } from './siegeRows.ts';
import { buildAtAGlance } from '../../src/leaderboard/board.ts';
import { uberAct } from '../../src/leaderboard/record.ts';
import { sha256Hex } from './crypto.ts';
import { d1BaseWrite, d1Page, ensureRecordBases, readRecord } from './recordStore.ts';

/** What the rows need of the account object. */
export interface BoardHost {
  /** The account's rules (HOR-4429): D2R's where it plays on D2R's Warlock, else the classic game's (`rules()`). */
  rules?(): Rules;
  sql: SqlStorage;
  env: Env;
  account: { id: string; created: number };
  mode: Mode;
  /** The mode's save as the object holds it now: a Hardcore hero's level and experience. */
  load(now: number): { save: GameSave };
  /** The account's state as the object holds it (account.ts `auth_state`); none here: active. */
  state?(): AccountState;
}

/**
 * The record each clear sent with its win, and why it doesn't hold (null where it does); and each Hardcore run's end,
 * her level and experience as the server's save held them as it ended (HOR-7484), which the ladder shows once the run
 * is proven.
 */
export function ensureBoardTables(sql: SqlStorage) {
  sql.exec('CREATE TABLE IF NOT EXISTS run_records (run TEXT PRIMARY KEY, record TEXT NOT NULL, fault TEXT, at INTEGER NOT NULL)');
  // The records its records are kept against (HOR-9281, recordStore.ts).
  ensureRecordBases(sql);
  sql.exec('CREATE TABLE IF NOT EXISTS hero_standings (run TEXT PRIMARY KEY, level INTEGER NOT NULL, xp INTEGER NOT NULL)');
  // The rows written `unchecked` for a gap before them (HOR-7841, `publishRun`): each written again once as its last gap
  // closes (replays.ts settleChains), and only those.
  sql.exec('CREATE TABLE IF NOT EXISTS gapped_rows (run TEXT PRIMARY KEY)');
  // The hash of each run's row as last written to D1 (HOR-8536, `publishRun`): a write that would change nothing is
  // skipped. Kept only while D1 holds that row: dropped as the row is taken off and where two writes of it crossed.
  sql.exec('CREATE TABLE IF NOT EXISTS board_sent (run TEXT PRIMARY KEY, hash TEXT NOT NULL) WITHOUT ROWID');
}

/**
 * The run's row as last written forgotten (HOR-8536): its next write goes to D1 whatever it holds. The hourly safety net's
 * (replays.ts recheck), asked of a row D1 shows "being checked", whose row is written again whatever it now says.
 */
export function forgetSent(sql: SqlStorage, id: string) {
  ensureBoardTables(sql);
  sql.exec('DELETE FROM board_sent WHERE run = ?', id);
}

/** Each run's D1 writes in flight in this isolate (HOR-8536): `n` going, `gen` the last begun. */
const sending = new Map<string, { n: number; gen: number }>();

/** `board_sent`'s hash for a row D1 took off (HOR-8839): a run that still doesn't place isn't deleted again. */
export const NO_ROW = 'none';

/**
 * The runs whose rows were written `unchecked` for a gap before them and not written since (HOR-7841), begun after
 * `after`, oldest first, `most` at most (-1: all).
 */
export function gappedRows(sql: SqlStorage, after: number, most = -1): { id: string; started: number }[] {
  ensureBoardTables(sql);
  return sql.exec<{ id: string; started: number }>('SELECT r.id, r.started FROM gapped_rows g JOIN runs r ON r.id = g.run WHERE r.started > ? ORDER BY r.started LIMIT ?', after, most).toArray();
}

/** The run's columns a row reads. */
export interface RunFacts {
  id: string;
  cls: string;
  kind: string;
  difficulty: string;
  tier: number | null;
  ended: number | null;
  reason: string | null;
  ranked: number;
  proof: string | null;
  hidden: number;
  ticks: number;
  started: number;
  acts: number;
  [column: string]: SqlStorageValue;
}

interface Kept {
  v: number;
  hero: { class: string; level: number; xp: number; glow: boolean; skills: { id: string; name: string; level: number }[] };
  continued: boolean;
  act?: number | string;
  replay?: boolean;
  board: { kind: string; tier?: number };
  [key: string]: unknown;
}

/**
 * Its proof as a row shows it: 'checking' until its replay is done; 'unchecked' where nothing replays it (a clear that
 * didn't place as it ended, replays.ts `ended`), which never ranks; 'proven' for a place outside the headline set on its
 * board before its replay (HOR-8399: the run's `accepted`, its row's `accepted`), as a proven one ranks.
 */
export const proofOf = (run: Pick<RunFacts, 'proof'>) => (run.proof === 'proven' || run.proof === 'refused' ? run.proof : run.proof === 'accepted' ? 'proven' : run.proof === null ? 'unchecked' : 'checking');

/** Whether the proven chain is on (HOR-7772: the `chain-runs` dial above 0). */
async function chainOn(host: BoardHost, now: number) {
  return (await replayDials(host.env, now)).chainRuns > 0;
}

/**
 * Whether a run proven on its own has a gap before it with the proven chain on (HOR-7772): it counts once the chain is
 * whole, unchecked meanwhile.
 */
export async function chainGapped(host: BoardHost, run: Pick<RunFacts, 'proof' | 'started' | 'id'>, now: number): Promise<boolean> {
  return run.proof === 'proven' && (await chainOn(host, now)) && chainOf(host.sql, run.started, run.id, 1).length > 0;
}

/** The life of a class's hero a run was played by: her class's deaths before it began, in this mode. */
function lifeOf(sql: SqlStorage, run: Pick<RunFacts, 'cls' | 'started'>) {
  return sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM runs WHERE cls = ? AND ended IS NOT NULL AND ended <= ? AND (reason = 'death' OR replay = 'died')", run.cls, run.started).one().n;
}

/**
 * The run's row written (or taken away, where it no longer places), and Hardcore's hero with it. A row exactly as last
 * written is not written again (HOR-8536: about six writes a run, each ~4.6 D1 rows for board_runs' indexes), unless
 * `force` (a moderator's repair, `publishAll`, where D1 may have drifted from the object).
 */
export async function publishRun(host: BoardHost, id: string, now: number, force = false): Promise<void> {
  const db = host.env.DB;
  ensureBoardTables(host.sql);
  // A run of The Siege that wrote its class's best has its row on The Siege's board instead (HOR-8155, siegeRows.ts).
  if (siegeResult(host.sql, id)) return publishSiege(host, id, now);
  const run = host.sql.exec<RunFacts>('SELECT * FROM runs WHERE id = ?', id).toArray()[0];
  const kept = host.sql.exec<{ record: string; fault: string | null }>('SELECT record, fault FROM run_records WHERE run = ?', id).toArray()[0];
  // An Uber level's or Uber Tristram's clear places nowhere (HOR-7815, the owner's 12 Nov): one kept before is taken off.
  // A clear past a reset's tier whose run began before it (the boards started over there, boardReset.ts) never comes back.
  const places = run && kept && run.tier !== null && run.reason === 'won' && run.ranked === 1 && !uberAct((JSON.parse(readRecord(host.sql, kept.record)) as Kept).act) && !resetDrops(await resetsOf(db), run.tier, run.started);
  if (!places) {
    // Taken off already, and nothing of it written since (HOR-8839, NO_ROW): D1 isn't asked again. On 30 Nov one verdict
    // deleted 249 rows, one D1 round trip each. A run that never had a row (no hash kept) is asked as before, and costs
    // the object no row for it.
    const key = `${host.account.id}/${host.mode}/${id}`;
    const going = sending.get(key);
    const prior = host.sql.exec<{ hash: string }>('SELECT hash FROM board_sent WHERE run = ?', id).toArray()[0]?.hash;
    if (!force && !going && prior === NO_ROW) {
      host.sql.exec('DELETE FROM gapped_rows WHERE run = ?', id);
      return;
    }
    // In flight as a write is (below): crossed with another write of the row, or failed, it's forgotten, so a later
    // write of the row is never skipped against a hash of what may be gone; else the hash it had says it's gone.
    const mine = { n: (going?.n ?? 0) + 1, gen: (going?.gen ?? 0) + 1 };
    sending.set(key, mine);
    let crossed = !!going;
    try {
      await db.prepare('DELETE FROM board_runs WHERE id = ?1').bind(id).run();
    } catch (e) {
      crossed = true;
      throw e;
    } finally {
      const cur = sending.get(key)!;
      crossed ||= cur.gen !== mine.gen || cur.n > 1;
      if (cur.n > 1) sending.set(key, { n: cur.n - 1, gen: cur.gen });
      else sending.delete(key);
      if (crossed) host.sql.exec('DELETE FROM board_sent WHERE run = ?', id);
      else if (prior !== undefined) host.sql.exec('UPDATE board_sent SET hash = ? WHERE run = ?', NO_ROW, id);
    }
    host.sql.exec('DELETE FROM gapped_rows WHERE run = ?', id);
    return;
  }
  const player = await playerOf(host.account.id);
  const record = JSON.parse(readRecord(host.sql, kept.record)) as Kept;
  const ended = run.ended ?? now;
  // Its account hidden or banned as the object holds it (HOR-8434): shown to its player alone whatever D1's state says,
  // so a place put on its board with no replay meanwhile (replays.ts acceptShut) never reaches anyone else's, not even
  // in the moment between D1 showing the account again and its object hearing of it.
  const shut = (host.state?.() ?? 'active') !== 'active';
  const hidden = run.hidden === 1 || kept.fault !== null || shut ? 1 : 0;
  // Proven on its own with a gap before it (HOR-7772): it counts once the chain is whole. Unchecked meanwhile, as a clear
  // nothing replays, so the hourly sweep asks the chain for it where it would place (replays.ts placeLater).
  const gapped = await chainGapped(host, run, now);
  const proof = gapped ? 'unchecked' : proofOf(run);
  // Noted where it waits on a gap, so the gap's closing writes it again (HOR-7841), and forgotten once written otherwise.
  // Noted before D1's write: a write that fails leaves it noted, and the next closing tries again.
  if (gapped) host.sql.exec('INSERT OR IGNORE INTO gapped_rows (run) VALUES (?)', id);
  const row = {
    continued: record.continued,
    glow: record.hero.glow,
    ...(record.act !== undefined && { act: record.act }),
    ...(record.replay && { replay: true }),
    build: buildAtAGlance(record.hero.skills),
    // On its board before its replay (HOR-8399): for the hourly sweep's look for one that is a headline place now. Never
    // in a board's answer (boards.ts boardRow reads its own fields).
    ...(run.proof === 'accepted' && { accepted: true }),
    // Being checked while its account is hidden or banned as the object holds it (HOR-8434): it waits for no replay till
    // the account is shown again, so the `checking` alert passes it by (opsCheck.ts). Never in an answer either.
    ...(run.proof === 'checking' && shut && { shut: true }),
  };
  const page = { ...record, player, receivedAt: new Date(ended).toISOString(), ...(host.mode === 'hardcore' && { mode: 'hc' }) };
  const pageJson = JSON.stringify(page);
  // Kept against its record's base where the `pack-stored` dial says (HOR-9281, recordStore.ts), the base sent with it:
  // boards.ts and topUse.ts read either. Its record from before, kept as JSON.
  const kept1 = (await packStoredOn(host.env, now)) ? d1Page(host.sql, kept.record, pageJson) : null;
  const values = [id, host.account.id, player, host.mode, run.tier, run.cls, record.hero.level, Math.round(record.hero.xp), (record as { time?: number }).time ?? 0, ended, proof, hidden, JSON.stringify(row), pageJson];
  // Every value the write binds, proof, hidden, its row and record, its place's time among them: any change writes it.
  // Hashed as JSON, its record unpacked (HOR-9281): a row written before its record was packed isn't written again for it.
  const hash = await sha256Hex(JSON.stringify(values));
  const key = `${host.account.id}/${host.mode}/${id}`;
  const going = sending.get(key);
  const sent = host.sql.exec<{ hash: string }>('SELECT hash FROM board_sent WHERE run = ?', id).toArray()[0]?.hash;
  if (!force && !going && sent === hash) {
    if (!gapped) host.sql.exec('DELETE FROM gapped_rows WHERE run = ?', id);
    return;
  }
  const mine = { n: (going?.n ?? 0) + 1, gen: (going?.gen ?? 0) + 1 };
  sending.set(key, mine);
  const gen = mine.gen;
  // Crossed with another write of the same row: which D1 applied last isn't known here, so neither is remembered.
  let crossed = !!going;
  try {
    const write = db
      .prepare(
        `INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
         ON CONFLICT (id) DO UPDATE SET proof = excluded.proof, hidden = excluded.hidden, row = excluded.row, record = excluded.record, level = excluded.level, xp = excluded.xp, time = excluded.time`,
      )
      .bind(...values.slice(0, -1), kept1?.page ?? pageJson);
    // Its base and its row in one batch, every time (no row written where D1 has the base): D1 never holds a row without
    // the base it reads by.
    if (kept1) await db.batch([d1BaseWrite(host.env, host.account.id, `${host.mode}:${run.cls}`, kept1.base), write]);
    else await write.run();
  } catch (e) {
    crossed = true;
    throw e;
  } finally {
    const cur = sending.get(key)!;
    crossed ||= cur.gen !== gen || cur.n > 1;
    if (cur.n > 1) sending.set(key, { n: cur.n - 1, gen: cur.gen });
    else sending.delete(key);
    if (crossed) host.sql.exec('DELETE FROM board_sent WHERE run = ?', id);
    else if (sent !== hash) host.sql.exec('INSERT INTO board_sent (run, hash) VALUES (?, ?) ON CONFLICT (run) DO UPDATE SET hash = excluded.hash', id, hash);
  }
  if (!gapped) host.sql.exec('DELETE FROM gapped_rows WHERE run = ?', id);
}

/**
 * Hardcore's hero of the life `run` was played in, on the ladder (HOR-7091): her level and experience as her latest
 * proven run of this life ended (HOR-7484, the owner's 9 Nov: proven levels only; level 1 and none before her first),
 * `checking` where a newer run of hers ended elsewhere, so a level written into a batch shows only once a replay agrees
 * with the run that wrote it; her deepest tier and her latest clear among this life's clears on the boards that anyone
 * may open (not hidden, its record at no fault). `save` is the server's as the run ended or just before a death buries
 * her: the run's end kept from it once (`note`; a moderator's repair keeps none, its save being today's).
 */
export async function publishHero(host: BoardHost, run: Pick<RunFacts, 'id' | 'cls' | 'started'>, save: GameSave | null, now: number, note = true): Promise<void> {
  if (host.mode !== 'hardcore') return;
  ensureBoardTables(host.sql);
  const standing = note && save ? (host.rules?.() ?? rules()).heroStanding(save, run.cls) : null;
  if (standing) host.sql.exec('INSERT OR IGNORE INTO hero_standings (run, level, xp) VALUES (?, ?, ?)', run.id, standing.level, standing.xp);
  const life = lifeOf(host.sql, run);
  // This life's span: from her class's last death at or before the run's start (or the start), to her next death (or now),
  // as `lifeOf` counts them: a run begun the moment she died is her next hero's.
  const deaths = host.sql
    .exec<{ ended: number }>("SELECT ended FROM runs WHERE cls = ? AND ended IS NOT NULL AND (reason = 'death' OR replay = 'died') ORDER BY ended", run.cls)
    .toArray()
    .map((r) => r.ended);
  const from = deaths.filter((t) => t <= run.started).at(-1) ?? 0;
  const resets = await resetsOf(host.env.DB);
  const to = deaths.find((t) => t > run.started) ?? Infinity;
  const clears = host.sql
    .exec<{ id: string; tier: number; started: number; ended: number; record: string }>(
      `SELECT r.id, r.tier, r.started, r.ended, k.record FROM runs r JOIN run_records k ON k.run = r.id
       WHERE r.cls = ? AND r.reason = 'won' AND r.ranked = 1 AND r.tier IS NOT NULL AND r.hidden = 0 AND k.fault IS NULL AND r.started >= ?
       ORDER BY r.ended`,
      run.cls,
      from,
    )
    .toArray()
    // An uber's clear kept before HOR-7815 isn't one of her board's, nor one a reset took off the boards (boardReset.ts).
    .filter((c) => c.ended <= to && !uberAct((JSON.parse(readRecord(host.sql, c.record)) as Kept).act) && !resetDrops(resets, c.tier, c.started));
  const deep = clears.reduce((n, c) => Math.max(n, c.tier), 0);
  const latest = clears.at(-1)?.id ?? null;
  // Her runs of this life as each ended, and the latest proven among them (a refused one never is); with the proven
  // chain on (HOR-7772), the latest with no run of the account's before it unproven (every class and life: gold and the
  // shared stash are the account's): a level counts once the chain to it is whole.
  const gap = (await chainOn(host, now)) ? firstGap(host.sql, to) : null;
  const ends = host.sql
    .exec<{ ended: number; started: number; proof: string | null; level: number; xp: number }>(
      `SELECT r.ended, r.started, r.proof, s.level, s.xp FROM runs r JOIN hero_standings s ON s.run = r.id
       WHERE r.cls = ? AND r.ended IS NOT NULL AND r.started >= ? ORDER BY r.ended, r.started`,
      run.cls,
      from,
    )
    .toArray()
    .filter((e) => e.ended <= to);
  const proven = ends.filter((e) => e.proof === 'proven' && (!gap || e.started < gap.started)).at(-1) ?? { level: 1, xp: 0 };
  const last = ends.at(-1);
  const checking = !!last && (last.level !== proven.level || last.xp !== proven.xp);
  await host.env.DB.prepare(
    `INSERT INTO board_heroes (account, player, mode, class, life, level, xp, deep, run, dead, hidden, updated, checking)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, NULL, 0, ?10, ?11)
     ON CONFLICT (account, mode, class, life) DO UPDATE SET
       level = excluded.level, xp = excluded.xp, checking = excluded.checking, deep = excluded.deep, run = excluded.run, updated = excluded.updated`,
  )
    .bind(host.account.id, await playerOf(host.account.id), host.mode, run.cls, life, proven.level, proven.xp, deep, latest, now, checking ? 1 : 0)
    .run();
}

/**
 * Where Hardcore run `run`'s end would put her on her class's ladder were it proven (HOR-7528, the owner's 9 Nov), or
 * null: her place among the ladder's rows as they stand (each hero at her latest proven run's level and experience,
 * `publishHero`), counted to `most` (the `ladder-places` dial, at most BOARD_MOST), where its end stands above the row
 * she shows now. Its end is the one kept for
 * it (`hero_standings`: a death's, noted before her burial) or `standing`, the save's as it ends. A run that raised
 * nothing past her proven row has nothing new to show, and no place here. A hero tied with her by level and experience
 * isn't counted ahead, so a tie at the cut is replayed. A banned account places nowhere.
 */
export async function ladderPlace(host: BoardHost, run: Pick<RunFacts, 'id' | 'cls' | 'started'>, standing: { level: number; xp: number } | null, most = BOARD_MOST): Promise<number | null> {
  if (host.mode !== 'hardcore' || most <= 0) return null;
  ensureBoardTables(host.sql);
  const end = host.sql.exec<{ level: number; xp: number }>('SELECT level, xp FROM hero_standings WHERE run = ?', run.id).toArray()[0] ?? standing;
  if (!end) return null;
  const life = lifeOf(host.sql, run);
  const found = await host.env.DB.prepare(
    `SELECT (SELECT state FROM accounts WHERE id = ?1) AS state,
       (SELECT level FROM board_heroes WHERE account = ?1 AND mode = 'hardcore' AND class = ?2 AND life = ?3) AS level,
       (SELECT xp FROM board_heroes WHERE account = ?1 AND mode = 'hardcore' AND class = ?2 AND life = ?3) AS xp,
       (SELECT COUNT(*) FROM (SELECT 1 FROM board_heroes h JOIN accounts a ON a.id = h.account
        WHERE h.mode = 'hardcore' AND h.class = ?2 AND NOT (h.account = ?1 AND h.life = ?3) AND h.hidden = 0 AND a.state = 'active'
          AND (h.level > ?4 OR (h.level = ?4 AND h.xp > ?5))
        LIMIT ?6)) AS ahead`,
  )
    // Counted to `most` at most: a full ladder's thousands of lower heroes are never read.
    .bind(host.account.id, run.cls, life, end.level, end.xp, Math.min(most, BOARD_MOST))
    .first<{ state: string | null; level: number | null; xp: number | null; ahead: number }>();
  if (!found || found.state === null || found.state === 'banned') return null;
  const shown = { level: found.level ?? 1, xp: found.xp ?? 0 };
  if (end.level < shown.level || (end.level === shown.level && end.xp <= shown.xp)) return null;
  return found.ahead < Math.min(most, BOARD_MOST) ? found.ahead + 1 : null;
}

/** A Hardcore death (a run ended by it, or a tail whose replay found it): her hero on the ladder marked dead, where she fell. */
export async function publishDeath(host: BoardHost, id: string, now: number): Promise<void> {
  if (host.mode !== 'hardcore') return;
  const run = host.sql.exec<RunFacts>('SELECT * FROM runs WHERE id = ?', id).toArray()[0];
  if (!run) return;
  const life = lifeOf(host.sql, run);
  const where = {
    difficulty: run.difficulty,
    ...(run.tier !== null && { tier: run.tier }),
    act: run.tier !== null ? 5 : Math.max(1, run.acts),
    at: Math.floor((run.ended ?? now) / 1000),
  };
  await host.env.DB.prepare('UPDATE board_heroes SET dead = ?1, updated = ?2 WHERE account = ?3 AND mode = ?4 AND class = ?5 AND life = ?6 AND dead IS NULL')
    .bind(JSON.stringify(where), run.ended ?? now, host.account.id, host.mode, run.cls, life)
    .run();
}

/**
 * An ended run on the boards: its row, and in Hardcore her hero on the ladder (the run's end kept from the save as it
 * stands, the first time: `note`), marked dead where the run ended her (`died`: a death, or a tail whose replay found one).
 */
export async function publishEnded(host: BoardHost, id: string, died: boolean, now: number, note = true, force = false): Promise<void> {
  await publishRun(host, id, now, force);
  if (host.mode !== 'hardcore') return;
  const run = host.sql.exec<RunFacts>('SELECT * FROM runs WHERE id = ?', id).toArray()[0];
  if (!run) return;
  await publishHero(host, run, note ? host.load(now).save : null, now, note);
  if (died) await publishDeath(host, id, now);
}

/** Every ended run of the object written again (a moderator's repair, boards.ts): the object is the truth. */
export async function publishAll(host: BoardHost, now: number): Promise<number> {
  ensureBoardTables(host.sql);
  const runs = host.sql.exec<{ id: string; dead: number }>("SELECT id, (reason = 'death' OR replay = 'died') AS dead FROM runs WHERE state = 'ended' ORDER BY ended").toArray();
  // Today's save is no run's end: the ends kept as each run ended stand.
  for (const r of runs) await publishEnded(host, r.id, r.dead === 1, now, false, true);
  return host.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM run_records').one().n;
}

/** The account marked for a ban wave (replays.ts verdict): the owner's tool or the cron applies it once it's due. */
export async function markWave(host: BoardHost, wave: string, why: string, now: number): Promise<void> {
  await host.env.DB.prepare(
    `INSERT INTO ban_waves (account, mode, wave, why, marked, applied) VALUES (?1, ?2, ?3, ?4, ?5, NULL)
     ON CONFLICT (account, mode) DO UPDATE SET wave = CASE WHEN ban_waves.applied IS NULL THEN ban_waves.wave ELSE excluded.wave END, why = excluded.why, marked = excluded.marked, applied = NULL`,
  )
    .bind(host.account.id, host.mode, wave, why.slice(0, 500), now)
    .run();
}
