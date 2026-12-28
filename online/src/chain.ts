// The proven chain (HOR-7772, the owner's 12 Nov): a board place counts only when the account's whole chain since its last
// proven point is proven. A replay proves a run from its start save as given, not the history behind it: an unranked run
// nobody replayed (the sample takes about half a percent) could claim gold or an item within every batch check, and a
// later honest run would prove fine with it. So before a place counts, every run before it is proven.
//
// - **The account's, in its mode, every class and life** (the red team, 12 Nov): gold, Charsi's ranks, the Light, the
//   shared stash and the Uniques are the account's (runPatch.ts ACCOUNT) and outlive a Hardcore burial, so gold one class
//   forged buys another's ranks, an item one forged is worn by another, and a forged run before a death carries into the
//   next life. A chain of one class's life left those out.
// - **Its proven point** is where everything before it is proven: the account's first run, moved on as a place counts
//   with its chain whole, or as a moderator settles one past it on purpose (`chain_point`). A run the sample, a climb or
//   the gear's acts proved is no proven point: its own start save may rest on a forged run before it.
// - **Its chain** (`chainOf`) is the runs since then, before the place, that aren't proven: the account object replays
//   them (replays.ts `chain`), oldest first, `chain-runs` at once. A run that played no tick gained nothing (runs.ts
//   gainsMost) and isn't in it, nor one with no batch kept, nor the load test's. A run a moderator settled is proven.
// - **A run the server lost batches of** (`runs.gapped`, HOR-8536: the object evicted with batches held in memory) isn't
//   in it either: no replay plays it, and it ends at the gap, so what it holds unproven is no more than the batches lost,
//   each checked as it came. Each is in the moderation log (`gapped`) and counted by the `gapped-runs` alert.
// - **A run no replay plays** (the verdict's `unplayable`): one its page played on another build than the replays'
//   (HOR-7802's other-build, a `dev` page's alone: never a release's), or whose start re-drafts her where her logged steps
//   can't make it (HOR-7600; one they make is played, HOR-9367: tools/replay/redraft.ts). It stays in
//   the chain, its job left as `error` and never asked again, and the place waits "being checked", listed for the owner
//   (`online:mod -- other-build`) till a moderator settles that run or `replay-again` proves it. Never counted as done
//   (HOR-7772's red team, round 5): the build an act's header names is the page's word, so a modified page naming
//   another commit came back other-build, and its forged gold run let the place after it rank on staging.
// - **A gap that can't be filled** (`blocks`): a run refused, or one whose logs the 90 days swept (HOR-7469). The place
//   never counts; a moderator's `settle-run --past-refused` is the way past.
// - **A run whose logs expired** (`LOGS_EXPIRED`, HOR-9552, the owner's 19 Dec: "30 days"): an unproven run that never
//   placed, no replay waiting on it, no place waiting on its chain and no cheat sign on it, its logs deleted 30 days
//   after it ended (replays.ts sweepLogs). Settled: out of every later chain, the proven point moved past it. No replay
//   can ever prove it, and a gap that could never be filled left the account's every later place "being checked" for
//   good (HOR-7772's undoing of the old 90-day sweep). What it gained within each batch's bounds counts unchecked, the
//   price of the owner's 30 days: a run asked for a replay (flagged, sampled, a climb, a place, its chain) is proven or
//   refused before then, or keeps its logs.
// - **A refused run, hard or soft** (HOR-9072; the owner's 3 Dec, "yes do C"): a refused run holds every later place for
//   good, as above, unless its replay only parted from it. Hard: a batch the server refused (the Pit's loot, a write no
//   run makes, an item no run makes, gains past its minutes), a game clock behind real time, an item outside its rolls,
//   a modified client, its logs swept, and any claim a replay played past and refuted (an item never made, gold or
//   experience past the replay's, reach, a key, a death, a last boss's fall or a Codex it never had, a Siege best).
//   Soft: a replay that parted at a checkpoint (or an act its inputs never began), the replay's world and the page's
//   apart, most of them our own simulation's drift, nothing after judged. It passes (`chain_soft`, out of the chain)
//   only where every claim before the part is the replay's, its statistics flag no cheat (a script's timing, luck in a
//   Terror tier, items past the flood's bound), and what it claimed past the replay's is within honest play in the
//   time after the part (runLimits.ts honestAfter: gold at real players' 99th percentile an hour at the tier,
//   experience at the richest act the balance harness measured at that depth over the shortest act honest play takes,
//   each a quarter of the batches' bound; a ladder step, a shard an act, an act's quests, essences a boss gives, and no
//   key or organ the replay never had; reachMostAfter), its depth the ticket's and the replay's own bosses and Siege
//   tier, never the run's claims, and what she reached its replay's or, where it parted before playing, her start
//   save's. So a forger's desync gains no more in the minutes it hid than honest play there does, gold at real players'
//   99th percentile and experience at the harness's richest act; the Pit's pile, once, where the Pit is on and its
//   boss fell after the part. `softRefusal` decides; the account object reads the facts (replays.ts `judgeSoft`), once
//   a run its refusal is followed up, never for an account hidden or punished for it, and logs each pass for a
//   moderator (`chain-pass`). A decision is kept till a new verdict on the run or a moderator's settle of its hold. The run itself stays refused, off the boards and held for review; gear it brought counts only where
//   its replay made the piece (replays.ts `gearUnmadeFrom`).
//
// Read by the account object (replays.ts) and by the rows it writes (boardRows.ts: what the boards and the ladder show).

/** Where a run's logs are swept by the 90 days unproven (`runs.archived`, replays.ts sweepLogs): never replayed after. */
export const LOGS_SWEPT = 3;
/**
 * Where an unproven run that never placed had its logs deleted 30 days after it ended (`runs.archived`, HOR-9552,
 * replays.ts sweepLogs): never replayed after, and settled for the chain (out of `chainOf`, past by `advancePoint`).
 */
export const LOGS_EXPIRED = 4;

/** Whether a run's logs are gone unproven (`runs.archived`): swept or expired, so no replay can play it. */
export const logsGone = (archived: number) => archived === LOGS_SWEPT || archived === LOGS_EXPIRED;

/** A run in a hero's chain, as `chainOf` reads it. */
export interface ChainRun {
  id: string;
  acts: number;
  started: number;
  proof: string | null;
  archived: number;
  locked: number;
  /** Its acts proven and refused (act_proofs). */
  proven: number;
  refused: number;
}

/** The tables, made with the replays' (replays.ts ensureReplayTables). */
export function ensureChainTables(sql: SqlStorage) {
  // A placing run whose place counts only once its chain is proven (HOR-7772), with its row's priority, which the
  // chain's later rounds go at (just after it).
  sql.exec('CREATE TABLE IF NOT EXISTS replay_chains (run TEXT PRIMARY KEY, priority REAL NOT NULL, at INTEGER NOT NULL)');
  // The account's proven point in this mode: the start of its latest run whose place counted with its chain whole, or
  // that a moderator settled past it. Everything before it is proven, or vouched for.
  sql.exec('CREATE TABLE IF NOT EXISTS chain_point (one INTEGER PRIMARY KEY CHECK (one = 1), started INTEGER NOT NULL)');
  // The places and gapped rows still to settle and write again after a run was proven or settled (HOR-8839, replays.ts
  // settleChains): each cursor the start of the last one done, `places` null once they're all done, `doing` the place
  // under way (settled, its row not yet written, where it failed on the way). A call does a few; the account's next
  // calls and its alarm the rest.
  sql.exec('CREATE TABLE IF NOT EXISTS chain_settles (one INTEGER PRIMARY KEY CHECK (one = 1), places INTEGER, gapped INTEGER NOT NULL, doing TEXT, at INTEGER NOT NULL)');
  // The jobs whose held runs are still to settle and write again (HOR-8839, replays.ts release): `after` the start of the
  // last one done, `doing` the run under way.
  sql.exec('CREATE TABLE IF NOT EXISTS releases_due (job TEXT PRIMARY KEY, after INTEGER NOT NULL, doing TEXT, at INTEGER NOT NULL)');
  // A refused run's place in the chain decided (HOR-9072, `softRefusal`): `pass` 1, out of every later place's chain; 0,
  // it holds them as any refused run does. Decided once, as a place first waits on it, and never again.
  sql.exec('CREATE TABLE IF NOT EXISTS chain_soft (run TEXT PRIMARY KEY, pass INTEGER NOT NULL, why TEXT NOT NULL, at INTEGER NOT NULL)');
  // The places left waiting on refused runs not read that call (HOR-9072, replays.ts noteUnread, SOFT_READS_A_CALL): a
  // chain's, a hold's, or `gear` 1, her gear's outside the headline set (`accept`). Each settled again by the account's
  // next calls and its alarm (`unreadStep`), till read.
  sql.exec('CREATE TABLE IF NOT EXISTS chain_unread (run TEXT PRIMARY KEY, at INTEGER NOT NULL, gear INTEGER NOT NULL DEFAULT 0)');
}

/** The account's proven point's start (`chain_point`), or 0. */
export function chainStart(sql: SqlStorage): number {
  return sql.exec<{ started: number }>('SELECT started FROM chain_point WHERE one = 1').toArray()[0]?.started ?? 0;
}

/** Its proven point moved on to `started` (a place counted with its chain whole, or a moderator's settle): never back. */
export function movePoint(sql: SqlStorage, started: number) {
  sql.exec('INSERT INTO chain_point (one, started) VALUES (1, ?) ON CONFLICT (one) DO UPDATE SET started = MAX(started, excluded.started)', started);
}

/**
 * The account's runs in this mode, every class and life, after its proven point and begun before `before`, that aren't
 * proven: oldest first, `most` at most. `except` aside (the place itself), and a run whose logs expired (`LOGS_EXPIRED`,
 * settled). Empty: its chain is whole.
 */
export function chainOf(sql: SqlStorage, before: number, except = '', most = -1): ChainRun[] {
  return sql
    .exec<ChainRun & Record<string, SqlStorageValue>>(
      `SELECT * FROM (
         SELECT r.id, r.acts, r.started, r.proof, r.archived, r.locked,
           (SELECT COUNT(*) FROM act_proofs p WHERE p.run = r.id AND p.state = 'proven') AS proven,
           (SELECT COUNT(*) FROM act_proofs p WHERE p.run = r.id AND p.state = 'refused') AS refused
         FROM runs r
         WHERE r.id != ? AND r.state = 'ended' AND r.batches > 0 AND r.ticks > 0 AND r.load = 0 AND r.gapped = 0
           AND r.started > ? AND r.started < ? AND r.proof IS NOT 'proven' AND r.archived != ${LOGS_EXPIRED}
           AND NOT EXISTS (SELECT 1 FROM chain_soft s WHERE s.run = r.id AND s.pass = 1)
       ) WHERE refused > 0 OR proven < MAX(acts, 1)
       ORDER BY started LIMIT ?`,
      except, chainStart(sql), Math.min(before, Number.MAX_SAFE_INTEGER), most,
    )
    .toArray();
}

/** Whether a run in its chain can never be proven: refused, or its logs swept. Its place then never counts. */
export function blocks(run: ChainRun): boolean {
  return run.proof === 'refused' || run.refused > 0 || run.archived === LOGS_SWEPT;
}

/** What decides a refused run's place in the chain (HOR-9072): the account object's own record of it and its replays' verdicts. */
export interface RefusedFacts {
  /** `runs.archived`: LOGS_SWEPT, its logs gone. */
  archived: number;
  /** How it ended: 'refused' or 'speed' where the account object refused a batch of it (runs.ts `refuse`). */
  reason: string | null;
  /** Why it ended so, the account object's words (`runs.why`). */
  why: string | null;
  /** An item outside its rolls or a build no play makes came in a batch (runs.ts, HOR-7484). */
  faulted: number;
  /** A modified client seen in it (`modified_runs`, HOR-8389). */
  modified: boolean;
  /**
   * What each verdict that refused it refuted (replayJob.ts judge): `parted`, a checkpoint its replay parted from (or an
   * act its inputs never began), the replay's world and the page's no longer the same; `claim`, a replay that played
   * on and found a claim past it (an item never made, gold, experience or reach past the replay's, a key, a death, a
   * last boss's fall or a Codex it never had, a Siege best). None read: empty.
   */
  refuted: { kind: 'parted' | 'claim'; why: string }[];
  /** Before its replay parted, a claim past what the replay had played (judge on the batches before the part), or null. */
  before: string | null;
  /** Its statistics' cheat signals (replayRules.ts flagsOf), its gains read apart (`past`); null where it has none. */
  flags: string[] | null;
  /** What it claimed after the part past what honest play gains there (runLimits.ts honestAfter), each in words. */
  past: string[];
}

/** The flags a soft refusal passes with: a long session, an AFK player's (replayRules.ts SOFT_FLAGS), no evidence. */
export const PASSING_FLAGS: readonly string[] = ['session length'];

/**
 * Whether a refused run holds every later place of the account for good (hard) or passes (soft), and why, in a
 * moderator's words (HOR-9072). Only a replay that parted from the run may be soft: its world and the page's went apart
 * (our own simulation's drift, most of them), so nothing it claimed after was judged. A claim the replay played past and
 * refuted is a cheat's signal and holds, as do the server's own refusals and every other cheat signal, read first. A
 * parted run passes only where what it claimed after the part is within honest play there, and every claim before the
 * part is the replay's.
 */
export function softRefusal(f: RefusedFacts): { pass: boolean; why: string } {
  if (f.archived === LOGS_SWEPT) return { pass: false, why: 'its logs swept, never replayed again' };
  if (f.reason === 'speed') return { pass: false, why: `the server refused it for speed (${f.why ?? 'its game clock behind real time'})` };
  if (f.reason === 'refused') return { pass: false, why: `the server refused a batch of it (${f.why ?? 'a claim no run makes'})` };
  if (f.faulted) return { pass: false, why: 'an item outside its rolls or a build no play makes came in it' };
  if (f.modified) return { pass: false, why: 'a modified client was seen in it' };
  if (!f.refuted.length) return { pass: false, why: 'no verdict of its refusal to read' };
  const claim = f.refuted.find((r) => r.kind === 'claim');
  if (claim) return { pass: false, why: `its replay refuted a claim (${claim.why})` };
  if (f.before) return { pass: false, why: `before its replay parted, a claim past the replay's (${f.before})` };
  if (f.flags === null) return { pass: false, why: 'no statistics to read it by' };
  const signals = f.flags.filter((flag) => !PASSING_FLAGS.includes(flag));
  if (signals.length) return { pass: false, why: `its statistics flag it: ${signals.join(', ')}` };
  if (f.past.length) return { pass: false, why: `after its replay parted, past honest play: ${f.past.join('; ')}` };
  return { pass: true, why: `a replay mismatch (${f.refuted[0].why}), within honest play after it` };
}

/** Whether refused run `run` passed (HOR-9072): out of every later place's chain. */
export const softPassed = (sql: SqlStorage, run: string) => sql.exec("SELECT 1 FROM chain_soft WHERE run = ? AND pass = 1", run).toArray().length > 0;

/** The oldest run of its chain begun before `before`, or null where it's whole. */
export function firstGap(sql: SqlStorage, before: number): ChainRun | null {
  return chainOf(sql, before, '', 1)[0] ?? null;
}
