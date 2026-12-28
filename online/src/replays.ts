// Proof by replay, in the account object (HOR-7090; the design, sections 6 and 7): which runs' acts are replayed, the
// job each replay plays, and what a verdict does. The replays themselves run elsewhere (replayer.ts: the queue, and the
// replay service on Cloudflare Containers or any other host); this keeps what the object knows of them.
//
// - **The logs move to R2** (`RUNS`) as a run ends: its start save, every batch's turns and the acts' headers, one
//   object a run (and its Hardcore tail beside it), gzipped (HOR-9552, logStore.ts), out of the object's own storage.
//   Kept until every act of the run is proven, or the account is deleted (accounts.ts), or 90 days after a refused run
//   ended, or 30 days after an unproven run that never placed ended (`sweepLogs`, HOR-9552, the owner's 19 Dec); a swept
//   run asks for no replay again, and an expired one is settled for the proven chain (chain.ts LOGS_EXPIRED).
// - **What's replayed** (`ended`, the design §6's list): every run that would place on a board (a Terror clear in the
//   top 100 of its class's board, as the boards rank it: boards.ts placeOf; a Hardcore run whose end would put her in
//   her class's top 100 on the ladder, HOR-7528: boardRows.ts ladderPlace; a run of The Siege whose best would be in the
//   top 100 of its class's Siege board, HOR-8155: boards.ts siegePlaceOf, as a Terror board's), the rows most seen first
//   (each board's and the ladder's top 10 at a place's priority, the rest of the top 100 in spare room since HOR-8305:
//   replayRules.ts placePriority, SPARE_PLACE), her best or newest alone (an older placing job of
//   hers it makes needless dropped, never played: `coalesce`, HOR-7528); every act behind
//   the gear her board record shows (what she wears, the weapon set put away, her charms, her mercenary's gear and the
//   jewels in them: `boardGearIds`), by the runs and acts the server saw each come in (run_items), unless proven; a sample of a
//   placing hero's other acts, 10 at first, fewer as she's proven; before a hero's first placing run ranks, her runs
//   since her last proven one, up to `backlog-runs` (`backlog`, its run held "being checked" till they're done:
//   replay_holds), or, with the proven chain on (HOR-7772, chain.ts), before every place that would improve, the
//   account's runs in this mode since its last proven point (every class and life), oldest first, `chain-runs` at once,
//   the place counting once each is proven (`chain`); a run that opened Nightmare, Hell or Terror (`climbed`); a run tier 2 flags (`runStats`); and a
//   random sample of the rest, by trust, about half a percent (replayRules.ts sampleRate). The rates are the owner's
//   dials (replayCost.ts). A Hardcore tail is replayed at once. A clear or a run of The Siege that places later (a run
//   above it gone) is found by the hourly sweep (`placeLater`, boards.ts placingUnchecked).
// - **A hidden or banned account** (its object's state, HOR-8434: `shut`) asks no replay but its Hardcore tails: its
//   jobs waiting are dropped as it's hidden, and a place of it is on its board at once, as a place outside the headline
//   set is, shown to its player alone (`acceptShut`), so the hide stays invisible to it. Shown again, those places are
//   asked for as a fresh account's are (`stateSet`, `reopen`). A moderator's own asks still play.
// - **A verdict** (`verdict`, judged by replayJob.ts judge): proven acts stay proven. A refused act hides the run from
//   everyone but its player (shadow hiding), marks the account for the next ban wave, and queues a full replay of the
//   hero. A Hardcore tail's replay buries the hero if she died in it, and unlocks her either way, refused or errored
//   too (HOR-7484); a silent end it finds her alive from is counted where it looks like a death hidden (`silentEnd`).
//   A replay that can't run is tried again, then left as `error` and the account flagged for a moderator, never
//   refused or hidden for it. A run that played no tick has nothing to replay: its job is dropped (`job`).
// - **Flags** (HOR-7464, HOR-7465, HOR-7468), each a line in D1's moderation log by the actor `replays`, which
//   `online:mod -- flagged` lists: a run tier 2 flags (`flag`), a replay that errored on every try (`replay-error`), a
//   silent Hardcore end counted (`silent-end`) and a refusal (`refused`). A run its page played on another build than
//   the replays' (`other-build`, HOR-7802), or whose start no replay plays (`unplayable`, HOR-7600's re-draft its logged
//   steps don't make), is no flag: it's held "being checked" and `online:mod -- other-build` lists it; a re-draft's that
//   gear came in is read on its own for the places wearing it (HOR-9367, `judgeUnplayable`). An account flagged on `flag-days` days, or a
//   Hardcore hero with `silent-ends` silent ends this life, is hidden (shadow hiding) for a moderator: nothing more.
import { dropPieces, readText } from './pieces.ts';
import { claimsOf, indexLog, type Claim } from './logItems.ts';
import type { Env, Mode } from './env.ts';
import { stepsIn, trailIn, type BatchCheck } from './batchCheck.ts';
import { itemHash, judge, JOB_VERSION, type ClaimedItem, type JobAct, type JobAction, type JobBatch, type ReplayJob, type Judgment, type ReplayVerdict, type RunClaims, type SiegePlace } from './replayJob.ts';
import { BACKGROUND_GAP_MS, CHAIN_LATER, CHAIN_PAST_SHARE, CHAIN_SHARE_A_DAY, flagsOf, heroSample, holdPriority, MODERATOR_MOST, nextBanWave, ON_RHYTHM, OUTAGE_MOST_MS, OUTAGE_RETRY_S, placePriority, PLAYER_AUDIT_AFTER, PLAYER_REFUSE_AUDIT, playersMay, rareAMinute, REASONS, TOP_AUDIT_AFTER, reached, REFUSED_LATER_MS, refusedLater, spareRow, replayTimeout, REPLAY_DEATHS, REPLAY_TRIES, RETRY_DELAY_S, sampleRate, silentEndWhy, SOFT_FLAG_SETS, tierRares, type PlaceBoard, type Reason, type RunStats, UNPLAYABLE_READ_BEFORE } from './replayRules.ts';
import type { AccountState } from './account.ts';
import { dayOf, forgetJob, noteBehind, noteSent, replayDials, type ReplayDials } from './replayCost.ts';
import { headlineClear, placeOf, siegePlaceOf } from './boards.ts';
import { ensureSiegeTables, siegeEndedRanked, siegeResult, type SiegeResult } from './siegeRows.ts';

/** What settling a run no replay plays accepts unchecked (HOR-7772's red team, round 5b; `settle`, `unplayableClaims`). */
/** Why a place "being checked" waits behind a run (Replays.waitsBehind, HOR-8110). */
export type WaitsWhy = 'refused' | 'swept' | 'unproven' | 'its own replay' | 'its gear';

/**
 * A place's wait as a moderator reads it: "rAa1 waits behind refused rAa2", "… waits behind its own replay", "… waits
 * behind its gear's run rAa3" (HOR-9096: the replay of a run her gear came in, an `item` hold).
 */
export function waitsLine(w: { run: string; behind: { run: string; why: WaitsWhy } | null }): string | null {
  if (!w.behind) return null;
  if (w.behind.why === 'its own replay') return `${w.run} waits behind its own replay`;
  if (w.behind.why === 'its gear') return `${w.run} waits behind its gear's run ${w.behind.run}`;
  return `${w.run} waits behind ${w.behind.why} ${w.behind.run}`;
}

export interface Unplayable {
  /** The verdict's `unplayable`: 'build' (another build's page), 'redraft'. */
  kind: string;
  gold: number;
  xp: number;
  items: number;
  /** The commit its page's header named, where that was why. */
  commit: string | null;
}
import { rules, type GameSave, type Rules, type TakenStack } from './rules.ts';
import { AHEAD_SHARE, AHEAD_SLACK_MS, BATCH_EVERY_MS, gainsMost, goldTier, honestAfter, pitGoldMost, REACH_BY_EXPERIENCE, reachedDifficulty, reachMostAfter, LATE_TAIL_MS, SETTLE_AFTER_MS, SILENCE_MS, TICKS_A_SECOND, tierCountShare } from './runLimits.ts';
import { stableJson } from './saveHash.ts';
import { actionTicks, rhythm } from './turnStats.ts';
import { ensureBoardTables, forgetSent, gappedRows, ladderPlace, markWave, publishEnded, publishHero, publishRun } from './boardRows.ts';
import { addColumn, beforePit, ensureLogViews, type GuardFails, type RunEnd } from './runs.ts';
import { blocks, chainOf, chainStart, ensureChainTables, LOGS_EXPIRED, LOGS_SWEPT, logsGone, movePoint, softRefusal, type RefusedFacts } from './chain.ts';
import { gzipJson, GZIP_TYPE, logJson } from './logStore.ts';
import { alertDials } from './alerts.ts';
import { simulationAt } from './replayer.ts';
import { itemsOf, marksOf, progressOf } from '../../src/game/online/runPatch.ts';
import { uberAct } from '../../src/leaderboard/record.ts';
import { countEngine } from './engines.ts';
import { noteCanary } from './playerReplays.ts';
import { noteworthy } from './integrity.ts';
import { integrityWithSigns, mergeKept, mergeQuick, mergeRunning, QUICK_ACTION, quickReason, readKept, readQuick, readRunning, RUNNING_ACTION, runningReason, scriptedSigns, UNPRESSED_ACTION, UNPRESSED_ACTOR, unpressedReason, WALK_ACTION, walkReason, WINDOW_ACTION, windowReason, type HandsBatch, type QuickScreens, type Unpressed } from './unpressed.ts';
import type { RunningPresses } from './turnStats.ts';
import { unpackJson } from './packed.ts';
import { readRecord } from './recordStore.ts';
import { sweepObject } from './storeSweep.ts';
import { compactRuns } from './claimCompact.ts';
import { backfillPrune, ensurePruneDue, pruneVerdicts, schedulePrune } from './verdictPrune.ts';

/** What the queue carries: which object to ask for the job (replayer.ts). */
export interface ReplayMessage {
  account: string;
  created: number;
  mode: Mode;
  job: string;
  priority: number;
  /** When it was sent (ms), as D1's replay_waiting keeps it (replayCost.ts superseded); none in one sent before. */
  sent?: number;
  /** Why the job was asked for (replayRules.ts REASONS), for the owner's view (HOR-7772); none in one sent before. */
  reason?: string;
  /** A background job's: the account's unproven runs after its proven point, its backlog (HOR-7772). */
  behind?: number;
  /**
   * A long job the replay box took to play by collect (HOR-8168, replayer.ts `collect`): this message asks the box for
   * its verdict rather than playing it. None in any other message.
   */
  collect?: Collect;
  /**
   * A long job below a place's priority the box had no spare room for (HOR-8399, replayer.ts `replayOne`): its next ask
   * reads the box's /health before the job is built.
   */
  long?: true;
  /**
   * Sent by a pull (HOR-8473, replayer.ts pullReplays): a job below a place's priority plays where there's room; its
   * first message (none of this) parks it in D1 for the pull to send in its order.
   */
  pulled?: true;
  /**
   * The run's build, game data and ticks (HOR-8447), as D1's replay_waiting keeps them: what a player's desktop app is
   * leased by (playerReplays.ts). None for a Hardcore tail, nor in a message sent before it or by the sweep.
   */
  build?: string;
  data?: string;
  ticks?: number;
  /** The run's kind ('terror', 'run'...): players take Terror's first (HOR-8447, the owner's 22 Nov). */
  kind?: string;
  /**
   * A put-off pull's message (HOR-8473, replayer.ts retryPull): no job, only the time the pull may run, which the
   * consumer runs then. Every other field is absent in it.
   */
  pull?: number;
}

/** What a collect message knows of the long job the box took (HOR-8168), or any job the owner's PC took (HOR-8299). */
export interface Collect {
  /** The place that took it: the owner's PC (HOR-8299); absent, the replay box (REPLAY_URL). */
  place?: 'pc';
  /** The simulation it's played on (replayer.ts `servedSimulation`: the name the box holds it under, its R2 key). */
  served: string;
  key: string | null;
  /** When the box took it, and when the box last answered about it (ms). */
  taken: number;
  heard: number;
  /** A background job's (the box's spare room alone): stopped for another job, it waits, as the background does. */
  spare?: true;
  /** The places it passed before the PC took it, and why (HOR-8299): said in its verdict as a played job's are. */
  passed?: string[];
  /**
   * When the Worker stopped asking for it (HOR-9102): a top 10 place's job the box held unstarted, players' first now,
   * asked once more past the box's drop of a job unasked (replayer.ts LET_GO_S): gone, it's parked for players.
   */
  letGo?: number;
}

/** What the replays need of the account object. */
export interface ReplayHost {
  /** The account's rules (HOR-4429): D2R's where it plays on D2R's Warlock, else the classic game's (`rules()`). */
  rules?(): Rules;
  sql: SqlStorage;
  env: Env;
  account: { id: string; created: number };
  mode: Mode;
  load(now: number): { version: number; save: GameSave };
  write(save: GameSave, version: number, now: number): void;
  /** The object's alarm at `at`, to send again a job's message that failed to go (HOR-7725); none in a test that has none. */
  retryAt?(at: number): Promise<void> | void;
  /**
   * The account's state as its object holds it (account.ts `auth_state`, HOR-7592): a moderator's hide, show, ban or
   * unban, a wave's ban, and with sessions in the objects a sign-in's read of D1. None held, or none here: active.
   */
  state?(): AccountState;
}

/** A job's message that failed to go is sent again this much later at the latest, by the object's alarm (HOR-7725). */
export const RESEND_AFTER_MS = 60_000;

/**
 * The most places a call settles and writes again after a run is proven or settled (HOR-8839, `followUpDue`): the
 * places of the account's chain behind it (`settleChains`), its gapped rows, and the runs a job held (`release`). On 30
 * Nov one verdict settled a whole chain in one call, 69 places proven and ~330 rows written to D1 one after another with
 * each one's logs deleted in R2: 10-30 s, the account's every call and the queue's batch waiting behind it. The rest
 * follow on the account's next calls and its alarm, FOLLOW_AGAIN_MS on.
 */
export const FOLLOW_STEPS_MOST = 5;
/** The most runs a call looks at that need nothing (a gapped row whose chain isn't whole, a held run settled already). */
export const FOLLOW_LOOKS_MOST = 100;
/** How soon the alarm comes back for what's left of them. */
export const FOLLOW_AGAIN_MS = 2_000;

/** A refused run's logs are kept this long after it ended (the owner's decision, 9 Nov), for a moderator's `replay-run`. */
export const LOGS_KEPT_MS = 90 * 24 * 60 * 60_000;
/**
 * An unproven run that never placed keeps its logs this long after it ended, then they go (the owner, 19 Dec, HOR-9552:
 * "30 days"; `sweepLogs`). 1.06 TB of them on live that day, ~45 GB more a day, nearly all of Cloudflare's bill.
 */
export const LOGS_UNPROVEN_MS = 30 * 24 * 60 * 60_000;
/** The most of those one pass deletes (HOR-9552): a backlog of thousands goes a share at a time, the object's turn short. */
export const EXPIRE_MOST = 100;
/** As many as a run's end sweeps on its way (`sweepLogs` there): the player's call waits on it. */
export const EXPIRE_AT_END = 20;
/** How soon a pass that left some due comes back: by the hourly cron's next (replayer.ts sweepOldLogs). */
export const EXPIRE_AGAIN_MS = 60_000;
/** The R2 deletes a pass sends at once. */
const DELETES_AT_ONCE = 10;
/** A refusal replays the hero's latest unproven runs whole, this many at most (HOR-7484). */
export const FULL_MOST = 20;

/** An object whose old logs it kept (a placing hero, a replay waiting, a locked hero) looks again this much later. */
export const LOGS_AGAIN_MS = 24 * 60 * 60_000;

/**
 * Where a run's logs are (`runs.archived`): 0 in the object's own storage, 1 in R2, 2 deleted with the run proven, 3
 * deleted by the sweep unproven (HOR-7469, chain.ts LOGS_SWEPT), 4 deleted 30 days on, unproven and never placed
 * (HOR-9552, chain.ts LOGS_EXPIRED: settled for the chain); 3 and 4 never replayed after.
 */
export { LOGS_EXPIRED, LOGS_SWEPT };

/** A run as runs.ts keeps it: the columns the replays read. */
/**
 * Who asked a job beside the run's own ask: a moderator, the server's re-check (HOR-8434), a moderator's `free-locked`
 * of a tail known lost (`freed`, HOR-8446), the server settling a lock whose tail never came (`settled`, HOR-9228), or a
 * tail come after that settle (`late`).
 */
export type Asked = 'moderator' | 'recheck' | 'freed' | 'settled' | 'late';

/**
 * A run's hero settled alive without her tail (HOR-9228): a `runs` row's condition, its tail job done as `settleDue` or
 * a moderator's `freeLocked` asked it. Its logs are kept for a tail come late (`keptForLate`), and its state names it
 * to the device (runs.ts settledWithout).
 */
const SETTLED_WITHOUT = "replay = 'alive' AND EXISTS (SELECT 1 FROM replay_jobs j WHERE j.run = runs.id AND j.tail = 1 AND j.state = 'done' AND j.asked IN ('settled', 'freed'))";

export interface ReplayRun {
  id: string;
  cls: string;
  kind: string;
  difficulty: string;
  tier: number | null;
  build: string;
  data: string;
  seed: number;
  started: number;
  ended: number | null;
  reason: string | null;
  ranked: number;
  ticks: number;
  batches: number;
  acts: number;
  gold: number;
  xp: number;
  items: number;
  locked: number;
  replay: string | null;
  proof: string | null;
  archived: number;
  /** An item outside its rolls or a build no play makes came in a batch (runs.ts, HOR-7484). */
  faulted?: number;
  /** The page's engine family from its first header naming one (runs.ts, HOR-8091); null till then, or for a page before it. */
  platform?: string | null;
  /** The hero's re-draft the server held open as its ticket was taken (runs.ts, HOR-9367), as JSON ('null': none); NULL before it. */
  redraft_held?: string | null;
}

/** The tables, made with runs.ts's (ensureRunTables first). */
export function ensureReplayTables(sql: SqlStorage) {
  // The items each batch brought (gainsOf's added and changed), by run and act: what a replay must have made too, and
  // where each item a hero wears came from.
  sql.exec('CREATE TABLE IF NOT EXISTS run_items (run TEXT NOT NULL, act INTEGER NOT NULL, id TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (run, id, hash))');
  sql.exec('CREATE INDEX IF NOT EXISTS run_items_id ON run_items (id)');
  // Each claim's rarity as its batch held it (HOR-8158): a Terror tier's luck counts what the run found, sold or kept.
  addColumn(sql, 'run_items', 'rarity', 'TEXT');
  // Each act's proof: 'proven' once, for good; or 'refused'.
  sql.exec('CREATE TABLE IF NOT EXISTS act_proofs (run TEXT NOT NULL, act INTEGER NOT NULL, state TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (run, act))');
  // Its latest refusal read by its state and time (HOR-8977, `refusedLately`): a seek, never a scan of every act's proof.
  // One run's proofs are read by the table's key all the same: such a query names its state as `+state` (HOR-9133: with
  // no statistics SQLite picked this index for `run = ? AND state = 'proven'`, and on 5 Dec each replay verdict read
  // every proven act there was, about 800,000 rows, to count one run's; actProofsPlan.test.ts plans each of them).
  sql.exec('CREATE INDEX IF NOT EXISTS act_proofs_state_at ON act_proofs (state, at)');
  // Each replay asked for: a run up to an act (and a Hardcore tail's), why and how soon, and what came of it.
  sql.exec(`CREATE TABLE IF NOT EXISTS replay_jobs (id TEXT PRIMARY KEY, run TEXT NOT NULL, up_to INTEGER NOT NULL, tail INTEGER NOT NULL,
    reason TEXT NOT NULL, priority INTEGER NOT NULL, state TEXT NOT NULL, tries INTEGER NOT NULL, at INTEGER NOT NULL, done INTEGER, verdict TEXT)`);
  // Tier 2: each run's statistics and the flags they raised (replayRules.ts).
  // The save actions taken while a run was open (a smith's window mid-run): each one's seed and stamp, which its
  // replay rolls with (replayJob.ts JobAction), in order.
  sql.exec('CREATE TABLE IF NOT EXISTS run_actions (run TEXT NOT NULL, n INTEGER NOT NULL, key TEXT NOT NULL, seed INTEGER NOT NULL, stamp INTEGER NOT NULL, PRIMARY KEY (run, n))');
  // The items each of them changed, by the save version it made (HOR-8125): what a batch whose copy was taken before
  // that version holds stale (runs.ts, runPatch.ts keepActed).
  sql.exec('CREATE TABLE IF NOT EXISTS run_action_items (run TEXT NOT NULL, version INTEGER NOT NULL, id TEXT NOT NULL, PRIMARY KEY (run, version, id))');
  sql.exec('CREATE TABLE IF NOT EXISTS run_stats (run TEXT PRIMARY KEY, stats TEXT NOT NULL, flags TEXT NOT NULL, at INTEGER NOT NULL)');
  // When the oldest unproven run's logs in R2 come due for the sweep (sweepLogs, HOR-7469), as D1's log_sweeps has it;
  // null with none there.
  sql.exec('CREATE TABLE IF NOT EXISTS log_sweep (one INTEGER PRIMARY KEY CHECK (one = 1), due INTEGER)');
  // When the background's next is asked for by the object's alarm (HOR-7772's red team, round 3: never at a verdict).
  sql.exec('CREATE TABLE IF NOT EXISTS background_due (one INTEGER PRIMARY KEY CHECK (one = 1), due INTEGER NOT NULL)');
  // Each chain job the account asked for today and how (HOR-7769): `kind` 1 with its place (a first round), 0 in the day's
  // share (CHAIN_LATER), 2 past it (CHAIN_PAST_SHARE). The share counts the asks, so a job asked again, or lifted by a
  // new place, counts once a day and keeps how it was asked.
  sql.exec('CREATE TABLE IF NOT EXISTS chain_asks (job TEXT PRIMARY KEY, kind INTEGER NOT NULL, at INTEGER NOT NULL)');
  // The account's standing in this mode: acts proven (trust), flags and refusals, shadow hiding, the ban wave it's marked for.
  sql.exec(`CREATE TABLE IF NOT EXISTS marks (one INTEGER PRIMARY KEY CHECK (one = 1), proven INTEGER NOT NULL, flags INTEGER NOT NULL,
    refused INTEGER NOT NULL, hidden INTEGER NOT NULL, wave TEXT, why TEXT, at INTEGER NOT NULL)`);
  // A run held "being checked" till each of these jobs is done (HOR-7467: a new placing hero's backlog).
  sql.exec('CREATE TABLE IF NOT EXISTS replay_holds (run TEXT NOT NULL, job TEXT NOT NULL, PRIMARY KEY (run, job))');
  // The furthest each class's Terror ladder stood in a run its replay proved (HOR-7484): a run raising it past this is
  // replayed (`climbed`).
  sql.exec('CREATE TABLE IF NOT EXISTS proven_reach (cls TEXT PRIMARY KEY, open INTEGER NOT NULL, best INTEGER NOT NULL, cleared INTEGER NOT NULL)');
  sql.exec('CREATE INDEX IF NOT EXISTS replay_holds_job ON replay_holds (job)');
  // A run whose page sent values no build of ours makes (HOR-8389, a modified client's; `next` where none was open, for
  // the account's next run to end): replayed whole, and every place of the account audited.
  sql.exec('CREATE TABLE IF NOT EXISTS modified_runs (run TEXT PRIMARY KEY, why TEXT NOT NULL, at INTEGER NOT NULL)');
  // Why a run is held on each job (HOR-8399): 'chain' (its proven chain, HOR-7772), 'item' (the acts behind her gear,
  // HOR-7484) or 'backlog' (HOR-7467); null for a hold from before it (`chainOnlyHold` reads it by the place's record).
  // With the chain off (`chain-runs` 0), a chain's holds no longer hold its place (`settleRun`, `releaseChains`).
  addColumn(sql, 'replay_holds', 'why', 'TEXT');
  // The proven chain's (HOR-7772): the places waiting on theirs, and each hero's proven point.
  ensureChainTables(sql);
  // A gear run whose start no replay plays (HOR-9367: a re-draft, HOR-7600), read once as a refused run is (HOR-9072,
  // `judgeUnplayable`): `pass` 1, no cheat sign and its gains within honest play, so its items count and the places
  // wearing them wait on it no longer; 0, a sign, so they wait on it for good as on a hard refusal's gear. Kept till a
  // new verdict on the run (`forgetUnplayable`).
  sql.exec('CREATE TABLE IF NOT EXISTS gear_unplayable (run TEXT PRIMARY KEY, pass INTEGER NOT NULL, why TEXT NOT NULL, at INTEGER NOT NULL)');
  // Hardcore's silent ends counted against a hero (HOR-7465), and the days tier 2 flagged the account (HOR-7468); `seen`
  // once they've hidden it for a moderator, so the count starts again after one looks.
  sql.exec('CREATE TABLE IF NOT EXISTS silent_ends (run TEXT PRIMARY KEY, cls TEXT NOT NULL, at INTEGER NOT NULL, why TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0)');
  sql.exec('CREATE TABLE IF NOT EXISTS flag_days (day TEXT PRIMARY KEY, flags INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0)');
  // Which standing a placing run's job proves (HOR-7528): 'tier', its Terror board, 'siege', The Siege's (HOR-8155), or
  // 'ladder', Hardcore's; null for
  // every other job, and for a placing job asked before it (never coalesced).
  addColumn(sql, 'replay_jobs', 'board', 'TEXT');
  // When its message went (HOR-7725): null while it hasn't, the queue or D1 failing as it was asked for, and it's sent
  // again by the account's next call or its alarm (`sendUnsent`). A job asked for before it was sent with it (1).
  addColumn(sql, 'replay_jobs', 'sent', 'INTEGER DEFAULT 1');
  // Whether a verdict's follow-up is done (HOR-7725): 0 from its judgment till then (a Hardcore tail's burial and unlock,
  // the run's proof and its row on the boards, a refusal's marks in D1), finished by the account's next call or its alarm
  // where D1, R2 or the queue failed on the way (`finishVerdicts`). A job judged before it was finished with it (1).
  addColumn(sql, 'replay_jobs', 'applied', 'INTEGER DEFAULT 1');
  // What each refusal did to the account (HOR-7725): 'punish' (hidden, marked for the wave), or 'held' for a moderator
  // while many players were refused at once or replays erred (`massRefusals`), then 'applied' or 'dropped' by one.
  sql.exec('CREATE TABLE IF NOT EXISTS refusal_holds (run TEXT PRIMARY KEY, state TEXT NOT NULL, why TEXT NOT NULL, at INTEGER NOT NULL)');
  // Which verdict decided it (HOR-8051): its job and when that job was judged. Only that verdict's own follow-up, done
  // again, takes the decision as made; a later refusal of the run (a moderator's `replay-run` or `replay-again`, the
  // server's own re-check) is decided afresh. Before, a re-check refused again took the run's first decision: on 16 Nov
  // an account's 'punish', made before the dials held every refusal, was applied at once.
  addColumn(sql, 'refusal_holds', 'job', 'TEXT');
  addColumn(sql, 'refusal_holds', 'judged', 'INTEGER');
  // Each refused run the server asked again by itself (HOR-7979, `recheckRefused`), on which simulation: once a version,
  // `unknown` for a refusal from before its verdict said which (asked once, by the daily sweep).
  sql.exec('CREATE TABLE IF NOT EXISTS system_rechecks (run TEXT NOT NULL, simulation TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (run, simulation))');
  addColumn(sql, 'marks', 'errors', 'INTEGER NOT NULL DEFAULT 0');
  addColumn(sql, 'marks', 'silent', 'INTEGER NOT NULL DEFAULT 0');
  // Junk loot (HOR-8420, junkLoot.ts): 1 while a moderator's mark holds, set and lifted by `setJunkLoot` alone, and the
  // time of the call that last set it (`junk_at`), so a call that comes late changes nothing a later one set.
  addColumn(sql, 'marks', 'junk_loot', 'INTEGER NOT NULL DEFAULT 0');
  addColumn(sql, 'marks', 'junk_at', 'INTEGER NOT NULL DEFAULT 0');
  addColumn(sql, 'runs', 'proof', 'TEXT');
  addColumn(sql, 'runs', 'hidden', 'INTEGER NOT NULL DEFAULT 0');
  addColumn(sql, 'runs', 'archived', 'INTEGER NOT NULL DEFAULT 0');
  addColumn(sql, 'run_turns', 'gold', 'INTEGER NOT NULL DEFAULT 0');
  addColumn(sql, 'run_turns', 'xp', 'INTEGER NOT NULL DEFAULT 0');
  addColumn(sql, 'run_turns', 'reach', 'TEXT');
  // What the batch claims its replay must hold (HOR-7598, runPatch.ts marksOf): JSON, a list; null for none.
  addColumn(sql, 'run_turns', 'marks', 'TEXT');
  // What the batch said of its world beside its checksum (HOR-8070, batchCheck.ts): JSON, a BatchCheck; null for none.
  addColumn(sql, 'run_turns', 'checked', 'TEXT');
  // An account shown again whose places are still to be asked for again (HOR-8434, `reopen`): kept till that's done, so
  // a failure part way is finished by the account's next call or its alarm (`finishVerdicts`).
  sql.exec('CREATE TABLE IF NOT EXISTS reopen_due (one INTEGER PRIMARY KEY CHECK (one = 1), at INTEGER NOT NULL)');
  // Who asked a job outside the replays' own choice (HOR-8434): 'moderator' (`replay-again`, `replay-run`) or 'recheck'
  // (the server's re-check of a refused run, HOR-7979); null for the replays' own. A hidden or banned account plays these
  // alone, its tails aside (`shut`, `job`).
  addColumn(sql, 'replay_jobs', 'asked', 'TEXT');
  // The runs whose rows were written while the account was hidden or banned (HOR-8434), each written again as it's shown
  // again (`reopen`); `accepted` 1 where it was put on its board then with no replay (`acceptShut`), to be asked for as a
  // fresh account's place.
  sql.exec('CREATE TABLE IF NOT EXISTS shut_runs (run TEXT PRIMARY KEY, accepted INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL)');
  // A run two players' apps proved and the box audits after (HOR-9052, the `player-audit-async` dial): its job sent again
  // as an audit, and its logs kept till the box has played it (`settleRun`), so a refusal can still take its place back.
  sql.exec('CREATE TABLE IF NOT EXISTS player_audits (run TEXT PRIMARY KEY, job TEXT NOT NULL, at INTEGER NOT NULL)');
  // A run players' apps refused (HOR-9052, the `player-refuse` dial), noted and nothing done to it: the job that refused
  // it, how many apps, and when. The box's verdict on that job, asked again as its audit, is decided as its own always
  // is, and ends the note (`endPlayersRefusal`).
  sql.exec('CREATE TABLE IF NOT EXISTS player_refusals (run TEXT PRIMARY KEY, job TEXT NOT NULL, apps INTEGER NOT NULL, at INTEGER NOT NULL)');
  // The views a run's batches are read through, the tables and run_log alike (HOR-8536): last, once every column is in.
  ensureLogViews(sql);
  // What every batch and call asks of a busy account (HOR-8536: each read the whole runs and replay_jobs tables, a few
  // thousand rows a call on an account with a history): partial indexes on the few rows each looks for, a row written
  // only as one enters or leaves them (a run starting and ending, a job asked and done).
  sql.exec("CREATE INDEX IF NOT EXISTS runs_open ON runs (state) WHERE state = 'open'");
  sql.exec('CREATE INDEX IF NOT EXISTS runs_unsettled ON runs (ended) WHERE settled = 0');
  sql.exec('CREATE INDEX IF NOT EXISTS runs_locked ON runs (cls) WHERE locked = 1');
  // A verdict's proven point (advancePoint) and a run's start read the runs after a time in order (25 Nov, the box: one
  // verdict read 331,000 rows in 102 s, the whole history of a long-played account, and held its shard that long).
  sql.exec('CREATE INDEX IF NOT EXISTS runs_started ON runs (started)');
  sql.exec('CREATE INDEX IF NOT EXISTS replay_jobs_unapplied ON replay_jobs (done) WHERE applied = 0');
  sql.exec("CREATE INDEX IF NOT EXISTS replay_jobs_unsent ON replay_jobs (priority) WHERE state = 'queued' AND sent IS NULL");
  // A run's jobs (the background's pick asked it of every unproven run, each a read of the whole table): a row more as a
  // job is asked, a few a run at most.
  sql.exec('CREATE INDEX IF NOT EXISTS replay_jobs_run ON replay_jobs (run)');
  // The jobs waiting (the background's own looked for at every run's end): a row as a job is asked, one as it's done.
  sql.exec("CREATE INDEX IF NOT EXISTS replay_jobs_queued ON replay_jobs (reason) WHERE state = 'queued'");
  // The proven runs whose verdicts' detail comes due (HOR-9281, verdictPrune.ts): a row a run proven, gone as it's pruned.
  ensurePruneDue(sql);
}

/** Where a run's logs live in R2: one object a run, and its Hardcore tail beside it. */
export const logKey = (account: string, mode: Mode, run: string) => `runs/${account}/${mode}/${run}.json`;
export const tailKey = (account: string, mode: Mode, run: string) => `runs/${account}/${mode}/${run}.tail.json`;

/** The most of each of what the batches' saves reached (run_turns.reach), or undefined where none says. */
function mostReach(rows: (string | null | undefined)[]): Record<string, number> | undefined {
  let most: Record<string, number> | undefined;
  for (const row of rows) {
    if (!row) continue;
    try {
      for (const [k, v] of Object.entries(JSON.parse(row) as Record<string, number>)) if (typeof v === 'number') (most ??= {})[k] = Math.max(most[k] ?? -Infinity, v);
    } catch {
      // Not ours.
    }
  }
  return most;
}

/**
 * The stat points the camp's "+" placed on `cls`'s hero while her run was still open (HOR-9343): a save action taken
 * after her end (Game.ts spendStatPoints, `camp`: no command in her log), which the server notes on the open run and
 * folds into the end's copy (run.ts `applied`, HOR-7725), so the end's batch says her stats are those points more, and
 * her replay, with nothing to place them, never does. Each is noted as the points it placed (account.ts), its class's.
 */
export function campPlaced(actions: readonly JobAction[] | undefined, cls: string): number {
  let placed = 0;
  for (const a of actions ?? []) {
    try {
      const x = JSON.parse(a.key) as { kind?: unknown; cls?: unknown; n?: unknown };
      if (x.kind === 'spendPoints' && x.cls === cls && typeof x.n === 'number' && Number.isInteger(x.n) && x.n > 0) placed += x.n;
    } catch {
      // Not ours.
    }
  }
  return placed;
}

/** A run's reach with the points the camp placed while it was open (`campPlaced`) taken from its stats. */
export const lessPlaced = (reach: Record<string, number> | undefined, placed: number) => (reach && placed > 0 && typeof reach.stats === 'number' ? { ...reach, stats: reach.stats - placed } : reach);

/** Every mark the batches claimed (run_turns.marks), each once. */
function marksIn(rows: (string | null | undefined)[]): string[] {
  const out = new Set<string>();
  for (const row of rows) {
    if (!row) continue;
    try {
      for (const mark of JSON.parse(row) as unknown[]) if (typeof mark === 'string') out.add(mark);
    } catch {
      // Not ours.
    }
  }
  return [...out];
}

/**
 * Whether a verdict on job `job` of run `run` may keep only the marks its run claimed (HOR-9281, `slimVerdict`; every
 * verdict so since HOR-9297, whatever the `pack-stored` dial says): the run over (no batch comes after: runs.ts `over`),
 * the job its whole run's and not a Hardcore tail's, and its logs read (`logs`, not lost or unread). Then every claim
 * any judge ever reads against this verdict is among the marks its logs' batches claimed now: the job's own judge
 * (`claims` to `up_to`) and a refused run's facts (`refusedFacts`, the whole run's batches, before its part or all of
 * them).
 */
export function slimmable(run: { ended: number | null; acts: number }, job: { up_to: number; tail: number }, logs: unknown): boolean {
  return run.ended !== null && job.tail === 0 && job.up_to >= Math.max(run.acts, 1) && logs !== null && logs !== undefined;
}

/**
 * A verdict as it's kept (HOR-9281, always since HOR-9297): its `marks` (every mark the replay's save held: on 8 Dec ~90%
 * of a verdict, ~13 KB, mostly the Pandemonium keys a hero keeps) cut to those in `claimed`, its run's claimed marks, in
 * the order the replay gave them; with `claimed` null (`slimmable` says no) or a verdict with no marks, as it is. A
 * judge asks only whether a claimed mark is among them (replayJob.ts judge, `refusedFacts`), so it answers the same;
 * the verdict's keys keep their order and every other field is kept whole. A verdict kept whole before reads as ever.
 */
export function slimVerdict<T extends { marks?: string[] }>(verdict: T, claimed: readonly string[] | null): T {
  if (!claimed || !Array.isArray(verdict.marks)) return verdict;
  const asked = new Set(claimed);
  return { ...verdict, marks: verdict.marks.filter((m) => asked.has(m)) };
}

/** A mark of a Pandemonium key or organ found (runPatch.ts marksOf): `<code>:<id>`. */
const isPandemonium = (mark: string) => /^(pk[123]|mbr|dhn|bey):/.test(mark);

/** A batch's row as run_turns keeps it. */
interface TurnRow {
  n: number;
  tail: number;
  act: number;
  from_tick: number;
  ticks: number;
  sum: number | null;
  log: string | null;
  turns: string;
  gold: number;
  xp: number;
  /** What the save after it says the hero has reached (runPatch.ts progressOf), JSON; null before HOR-7090's audit. */
  reach: string | null;
  /** What the batch claims its replay must hold (runPatch.ts marksOf), JSON; null for none, or before HOR-7598. */
  marks: string | null;
  /** What the batch said of its world beside its checksum (HOR-8070, batchCheck.ts BatchCheck), JSON; null for none. */
  checked: string | null;
  [column: string]: SqlStorageValue;
}

/** A run's logs as R2 holds them. */
interface Archive {
  run: string;
  start: string;
  acts: { act: number; seed: number }[];
  batches: TurnRow[];
  /** The save actions taken during the run, with their seeds (none in an archive made before HOR-7090's second part). */
  actions?: JobAction[];
}

const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** The rarities a "luck" reading counts (items.ts Rarity): rare and better. */
const LUCKY = new Set(['rare', 'set', 'unique', 'runeword']);
/** The unproven runs `rechain` reads a call (HOR-9072): a place past them waits for the next call. */
export const RECHAIN_RUNS_MOST = 2000;
/** The refused runs a chain's round, or a place's gear, decides afresh a call (HOR-9072, `judgeSoft`): each reads its logs from R2. */
export const SOFT_READS_A_CALL = 5;
/** A refused run decided for the proven chain (HOR-9072, `judgeSoft`). */
export interface SoftDecision {
  pass: boolean;
  why: string;
  refusal: string;
  /** Read from the object's `chain_soft` (true), or not to be kept (false: decided again later). */
  kept?: boolean;
  /** Not read this call (past its `reads`): a later call decides it. */
  unread?: true;
}
/** The refused runs `rechain` reads afresh a call (HOR-9072): each its logs once; the rest the next call's. */
export const RECHAIN_READS_MOST = 40;

/**
 * What `redraftRelease` answers (HOR-9399): an account and mode's jobs left as `error` for a start's re-draft that places
 * still hold, and those places by their proof (`checking`, `accepted`: on the board before its replay, `otherPlaces`);
 * their runs by when they started (`before` UNPLAYABLE_READ_BEFORE, read on their evidence; `after`, a moderator's) and
 * their kept read (`gear_unplayable`: `passed`, `hard`, `unread`); `laterDone`, kept reads on a run with a job done
 * since; `due`, releases already waiting. `applied` once released.
 */
export interface RedraftReleased {
  jobs: number;
  runs: number;
  checking: number;
  accepted: number;
  otherPlaces: number;
  before: number;
  after: number;
  passed: number;
  hard: number;
  unread: number;
  laterDone: number;
  due: number;
  shut: boolean;
  applied: boolean;
}

export class Replays {
  constructor(private readonly host: ReplayHost) {}

  /** The account's rules: D2R's or the classic game's (HOR-4429, RunHost.rules). */
  private rulesNow(): Rules {
    return this.host.rules?.() ?? rules();
  }

  /** This call's places settled and runs looked at by `followUpDue` (HOR-8839): a call makes one Replays. */
  private followSteps = 0;
  private followLooks = 0;
  /** `followUpDue` under way: a settle it makes notes what follows, never starts another. */
  private followingUp = false;

  private get sql() {
    return this.host.sql;
  }

  private marks() {
    this.sql.exec('INSERT OR IGNORE INTO marks (one, proven, flags, refused, hidden, at) VALUES (1, 0, 0, 0, 0, 0)');
    return this.sql
      .exec<{ proven: number; flags: number; refused: number; errors: number; silent: number; hidden: number; wave: string | null; why: string | null }>('SELECT proven, flags, refused, errors, silent, hidden, wave, why FROM marks')
      .one();
  }

  /**
   * Whether the account is hidden or banned as its object holds it (HOR-8434): its places show to itself alone (or to no
   * one), so replaying them buys nothing. It asks no replay of its own (no place, audit, item, chain, backlog, sample,
   * climb, flagged run or background): a place is on its board at once with none (`acceptShut`), shown to its player
   * alone. None of its runs is settled proven, and a refusal replays nothing more of it. A
   * Hardcore tail is still played, so no hero stays locked; a moderator's own asks (`replay-run`, `replay-again`) and the
   * server's re-check of a refused run (`recheckRefused`, bounded by the cron) still play. Shown again, its places are
   * asked for as a fresh account's are (`reopen`). Read from the object's own state, never D1's: a hide by the replays
   * themselves (a refusal punished, flag-days, silent-ends) writes D1 alone, so that account replays as before.
   */
  private shut(): boolean {
    const state = this.host.state?.() ?? 'active';
    return state === 'hidden' || state === 'banned';
  }

  /**
   * A flag in D1's moderation log, by the actor `replays` (HOR-7464, HOR-7465, HOR-7468): what `online:mod -- flagged`
   * lists for a moderator, and `look` shows with the account.
   */
  private async flag(action: 'flag' | 'replay-error' | 'silent-end' | 'refused' | 'players-refused' | 'held' | 'other-build' | 'unplayable' | 'faulted' | 'unfaulted' | 'speed' | 'modified' | 'gapped' | 'locked' | 'chain-pass', run: string | null, reason: string, now: number, actor: 'replays' | 'runs' = 'replays') {
    await this.host.env.DB.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
      .bind(now, actor, action, this.host.account.id, this.host.mode, run, reason.slice(0, 500))
      .run();
  }

  /**
   * Whether the account is marked for junk loot (HOR-8420, junkLoot.ts): its runs keep nothing better than magic and
   * its sales in the camp pay 1 gold. Never in a run's answer (`proofOf`'s marks leave it out); the player's standing
   * (standing.ts, HOR-9453) reads the moderation log's line, not this.
   */
  junkLoot(): boolean {
    // Read alone: no marks row is made for it (an account nothing ever marked has none).
    return this.sql.exec<{ junk_loot: number }>('SELECT junk_loot FROM marks').toArray()[0]?.junk_loot === 1;
  }

  /**
   * The junk-loot mark set (`on`) or lifted, as of the moderator's call at `at` (HOR-8420): the one place that writes it,
   * reached only by the admin call (moderation.ts `/account/junk-loot`, account.ts `junkLoot`). No refusal, flag, wave,
   * dial or automatic hide sets it: a person marks a proven cheater by hand (online/test/junkLoot.test.ts holds it).
   */
  setJunkLoot(on: boolean, at: number): { junkLoot: boolean; was: boolean } {
    const was = this.junkLoot();
    this.marks();
    this.sql.exec('UPDATE marks SET junk_loot = ?, junk_at = ? WHERE one = 1 AND junk_at <= ?', on ? 1 : 0, at, at);
    return { junkLoot: this.junkLoot(), was };
  }

  /**
   * A modified client seen (HOR-8389; a loot filter of its own, say): values
   * no build of ours makes in an action of run `run`'s page, or of none (the account's next run to end). The run is
   * replayed whole as it ends and every place of the account audited (`ended`, `alwaysAudit`); a line `modified` in the
   * moderation log, once a run, for the owner. Nothing hides, bans or tells the player, as for any sign.
   */
  async noteModified(run: string | null, why: string, now: number) {
    const id = run !== null && this.run(run) ? run : 'next';
    if (this.sql.exec('SELECT 1 FROM modified_runs WHERE run = ?', id).toArray().length) return;
    this.sql.exec('INSERT INTO modified_runs (run, why, at) VALUES (?, ?, ?)', id, why.slice(0, 300), now);
    await this.flag('modified', id === 'next' ? null : id, `modified client: ${why}`, now);
  }

  /** Whether run `id` is a modified client's (HOR-8389): its own mark, or the account's waiting for its next run, taken. */
  private modifiedRun(id: string): boolean {
    if (this.sql.exec('SELECT 1 FROM modified_runs WHERE run = ?', id).toArray().length) return true;
    const next = this.sql.exec<{ why: string; at: number }>("SELECT why, at FROM modified_runs WHERE run = 'next'").toArray()[0];
    if (!next) return false;
    this.sql.exec("DELETE FROM modified_runs WHERE run = 'next'");
    this.sql.exec('INSERT OR IGNORE INTO modified_runs (run, why, at) VALUES (?, ?, ?)', id, next.why, next.at);
    return true;
  }

  /**
   * A run the clock ended (runs.ts `speed`, HOR-8171): a flag in the moderation log by the actor `runs`, its game and real
   * seconds in `why`, which `online:mod -- flagged` and `look` show. A moderator's to read alone: nothing hides, marks or
   * bans the account for it, and it counts toward no `flag-days` (those are tier 2's, `runStats`) nor the refusals' hold.
   */
  async speedStopped(run: string, why: string, now: number) {
    await this.flag('speed', run, `the clock: ${why} (game time may run ahead of real time by ${AHEAD_SHARE * 100}% and ${AHEAD_SLACK_MS / 1000} s at most)`, now, 'runs');
  }

  /**
   * A run the server lost batches of that it held in memory (HOR-8536: the object evicted mid-run): in the moderation
   * log, for a moderator's eye and the `gapped-runs` alert's count. A D1 that fails here costs the line alone.
   */
  async gapped(run: string, why: string, now: number) {
    await this.flag('gapped', run, why, now, 'runs').catch((error: unknown) => console.error(`[replays] a gapped run unlogged: ${error instanceof Error ? error.message : String(error)}`));
  }

  /**
   * A Hardcore hero locked by the tail rule (HOR-9443): in the moderation log (actor `runs`, action `locked`), which the
   * lead's look at live's locked heroes reads by its actor index (moderation.ts lockedNow), each lock still being its
   * account object's. No flag: nothing counts it against the account. A D1 that fails here costs the line alone.
   */
  async locked(run: string, why: string, now: number) {
    await this.flag('locked', run, why, now, 'runs').catch((error: unknown) => console.error(`[replays] a locked hero unlogged: ${error instanceof Error ? error.message : String(error)}`));
  }

  /**
   * The account hidden for a moderator (HOR-7465, HOR-7468): shadow hiding, as a refused replay leaves it (it plays and
   * sees itself; no one else sees it), logged with why; never banned or marked for a wave. A moderator's
   * `unhide-account` gives it back. An account banned, or hidden already, is left as it is.
   */
  private async hide(why: string, now: number) {
    this.marks();
    this.sql.exec('UPDATE marks SET hidden = 1, why = ?, at = ? WHERE one = 1', why.slice(0, 500), now);
    const changed = await this.host.env.DB.prepare("UPDATE accounts SET state = 'hidden' WHERE id = ?1 AND state = 'active'").bind(this.host.account.id).run();
    if (changed.meta?.changes) {
      await this.host.env.DB.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6)')
        .bind(now, 'replays', 'hide-account', this.host.account.id, this.host.mode, `for a moderator: ${why}`.slice(0, 500))
        .run();
    }
  }

  /** When the life of `cls`'s hero began: Hardcore's, her class's last death before now (`except` aside); 0 in Softcore. */
  private lifeStart(cls: string, except = ''): number {
    if (this.host.mode !== 'hardcore') return 0;
    return this.sql.exec<{ t: number | null }>("SELECT MAX(ended) AS t FROM runs WHERE cls = ? AND (reason = 'death' OR replay = 'died') AND id != ?", cls, except).one().t ?? 0;
  }

  private run(id: string): ReplayRun | null {
    return this.sql.exec<ReplayRun & Record<string, SqlStorageValue>>('SELECT * FROM runs WHERE id = ?', id).toArray()[0] ?? null;
  }

  // ——— As batches come ———

  /** A batch's items, kept with the act they came in (what its replay must make, and where a worn item came from). */
  /**
   * A batch's guard failures (HOR-8129, runs.ts readGuardFails) into D1's `guard_fails`, by run, for the owner's look:
   * the latest count, its first failure kept as first heard. Never judged: a D1 that fails here costs the note alone.
   */
  async noteGuardFails(run: string, fails: GuardFails, now: number) {
    const f = fails.first;
    await this.host.env.DB.prepare(
      `INSERT INTO guard_fails (run, account, mode, count, first_where, first_act, first_tick, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
       ON CONFLICT (run) DO UPDATE SET count = MAX(count, excluded.count), first_where = COALESCE(first_where, excluded.first_where), first_act = COALESCE(first_act, excluded.first_act), first_tick = COALESCE(first_tick, excluded.first_tick), at = excluded.at`,
    )
      .bind(run, this.host.account.id, this.host.mode, fails.count, f?.where ?? null, f?.act ?? null, f?.tick ?? null, now)
      .run()
      .catch((error: unknown) => console.error(`[replays] a run's guard failures unnoted: ${error instanceof Error ? error.message : String(error)}`));
  }

  /**
   * A batch whose page saved from an outside script (HOR-8849, unpressed.ts): merged into the run's record
   * (`runs.unpressed`, written only where it changed), and the run's first such batch a line in D1's moderation log, by
   * the actor `server`, its kinds, counts and first frames, for `online-mod unpressed`. A note alone: nothing hides,
   * holds, refuses or junk-loots by it. A D1 that fails here costs the line alone, never the batch.
   */
  async noteUnpressed(run: string, act: number, found: Unpressed, now: number) {
    const row = this.sql.exec<{ unpressed: string | null }>('SELECT unpressed FROM runs WHERE id = ?', run).toArray()[0];
    if (!row) return;
    const kept = readKept(row.unpressed);
    const merged = JSON.stringify(mergeKept(kept, act, found, now));
    if (merged !== row.unpressed) this.sql.exec('UPDATE runs SET unpressed = ? WHERE id = ?', merged, run);
    if (kept) return;
    console.log(`[unpressed] run ${run}: saves from an outside script, noted`);
    await this.host.env.DB.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
      .bind(now, UNPRESSED_ACTOR, UNPRESSED_ACTION, this.host.account.id, this.host.mode, run, unpressedReason(act, found))
      .run()
      .catch((error: unknown) => console.error(`[replays] run ${run}'s outside script unlogged: ${error instanceof Error ? error.message : String(error)}`));
  }

  /**
   * A batch with gear presses made with the world running (HOR-8849, turnStats.ts pressesRunning): merged into the run's
   * record (`runs.running`, a batch counted once), and the run's first a `pressed-running` line in D1's moderation log by
   * the actor `server`. A note alone, as `noteUnpressed`.
   */
  async notePressedRunning(run: string, n: number, act: number, from: number, found: RunningPresses, now: number) {
    const row = this.sql.exec<{ running: string | null }>('SELECT running FROM runs WHERE id = ?', run).toArray()[0];
    if (!row) return;
    const kept = readRunning(row.running);
    const merged = JSON.stringify(mergeRunning(kept, n, act, from, found, now));
    if (merged !== row.running) this.sql.exec('UPDATE runs SET running = ? WHERE id = ?', merged, run);
    if (kept) return;
    console.log(`[unpressed] run ${run}: gear pressed with the world running, noted`);
    await this.host.env.DB.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
      .bind(now, UNPRESSED_ACTOR, RUNNING_ACTION, this.host.account.id, this.host.mode, run, runningReason(act, from, found))
      .run()
      .catch((error: unknown) => console.error(`[replays] run ${run}'s running presses unlogged: ${error instanceof Error ? error.message : String(error)}`));
  }

  /**
   * A batch whose gear screens were opened for a blink again and again (HOR-8849, unpressed.ts quickScreens): merged into
   * the run's record (`runs.quick`, a batch counted once), and the run's first a `quick-screens` line in D1's moderation
   * log by the actor `server`. A note alone, as `noteUnpressed`.
   */
  async noteQuickScreens(run: string, n: number, act: number, found: QuickScreens, now: number) {
    const row = this.sql.exec<{ quick: string | null }>('SELECT quick FROM runs WHERE id = ?', run).toArray()[0];
    if (!row) return;
    const kept = readQuick(row.quick);
    const merged = JSON.stringify(mergeQuick(kept, n, act, found, now));
    if (merged !== row.quick) this.sql.exec('UPDATE runs SET quick = ? WHERE id = ?', merged, run);
    if (kept) return;
    console.log(`[unpressed] run ${run}: gear screens opened for a blink, noted`);
    await this.host.env.DB.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
      .bind(now, UNPRESSED_ACTOR, QUICK_ACTION, this.host.account.id, this.host.mode, run, quickReason(act, found))
      .run()
      .catch((error: unknown) => console.error(`[replays] run ${run}'s blink screens unlogged: ${error instanceof Error ? error.message : String(error)}`));
  }

  /**
   * A run's signs of a script's steering (HOR-9748, unpressed.ts scriptedSigns), read once as it ends off the turns its
   * statistics were read from: a line each in D1's moderation log by the actor `server`. A note alone, as `noteUnpressed`:
   * no flag of tier 2's, and a D1 that fails costs the line, never the run's end.
   */
  private async noteScripted(run: ReplayRun, batches: readonly HandsBatch[], now: number) {
    const { walk, window } = scriptedSigns(batches, run);
    const found = [walk && ([WALK_ACTION, walkReason(walk)] as const), window && ([WINDOW_ACTION, windowReason(window)] as const)];
    for (const line of found) {
      if (!line) continue;
      const [action, reason] = line;
      console.log(`[unpressed] run ${run.id}: ${action}, noted`);
      await this.host.env.DB.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
        .bind(now, UNPRESSED_ACTOR, action, this.host.account.id, this.host.mode, run.id, reason)
        .run()
        .catch((error: unknown) => console.error(`[replays] run ${run.id}'s ${action} unlogged: ${error instanceof Error ? error.message : String(error)}`));
    }
  }

  async noteItems(run: string, act: number, items: unknown[]) {
    for (const item of items) {
      const { id, rarity } = item as { id?: unknown; rarity?: unknown };
      if (typeof id !== 'string') continue;
      this.sql.exec('INSERT OR IGNORE INTO run_items (run, act, id, hash, rarity) VALUES (?, ?, ?, ?, ?)', run, act, id, await itemHash(item), typeof rarity === 'string' ? rarity : null);
    }
  }

  /**
   * A save action applied during run `run` (account.ts act), with the seed and stamp it was applied with; and the save
   * version it made with the items it changed (HOR-8125), which a batch whose copy was taken before then holds stale.
   */
  noteAction(run: string, action: unknown, seed: number, stamp: number, made?: { version: number; changed: readonly string[] }) {
    const n = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM actions_all WHERE run = ?', run).one().n;
    this.sql.exec('INSERT INTO run_actions (run, n, key, seed, stamp) VALUES (?, ?, ?, ?, ?)', run, n, stableJson(action), seed, stamp);
    for (const id of made?.changed ?? []) this.sql.exec('INSERT OR IGNORE INTO run_action_items (run, version, id) VALUES (?, ?, ?)', run, made!.version, id);
  }

  /** The items run `run`'s save actions changed in a version after `version` (HOR-8125): stale in a copy taken at `version`. */
  actedSince(run: string, version: number): Set<string> {
    return new Set(this.sql.exec<{ id: string }>("SELECT id FROM run_action_items WHERE run = ? AND version > ? UNION SELECT json_extract(x.value, '$.id') FROM run_log l, json_each(l.data, '$.actionItems') x WHERE l.run = ? AND json_extract(x.value, '$.version') > ?", run, version, run, version).toArray().map((r) => r.id));
  }

  private actions(run: string): JobAction[] {
    return this.sql.exec<{ key: string; seed: number; stamp: number }>('SELECT key, seed, stamp FROM actions_all WHERE run = ? ORDER BY n', run).toArray().map((a) => ({ key: a.key, seed: a.seed, stamp: a.stamp }));
  }

  // ——— The boards (boardRows.ts, HOR-7091) ———

  /** The run's row on the boards written as it stands, and Hardcore's hero on the ladder; a death marks her dead. */
  async publish(id: string, reason: RunEnd | null, now: number) {
    // Written while the account is hidden or banned (HOR-8434): its row is shown to its player alone (boardRows.ts), and
    // written again once it's shown again (`reopen`).
    if (this.shut()) this.sql.exec('INSERT OR IGNORE INTO shut_runs (run, accepted, at) VALUES (?, 0, ?)', id, now);
    await publishEnded(this.host, id, reason === 'death', now);
  }

  /** A Hardcore hero about to be buried by run `id`: on the ladder as she stood in `save`, before her death takes her. */
  async beforeBurial(id: string, save: GameSave, now: number) {
    const run = this.run(id);
    if (run) await publishHero(this.host, run, save, now);
  }

  /**
   * A locked hero laid to rest by her player (runs.ts layToRest): a tail's replay waiting for her is no longer wanted,
   * and the ladder hears of her death.
   */
  async laidToRest(id: string, now: number) {
    const waiting = this.sql.exec<{ id: string }>("SELECT id FROM replay_jobs WHERE run = ? AND tail = 1 AND state = 'queued'", id).toArray();
    for (const job of waiting) {
      this.sql.exec("UPDATE replay_jobs SET state = 'dropped', done = ? WHERE id = ?", now, job.id);
      await forgetJob(this.host.env, job.id);
    }
    await this.publish(id, 'death', now);
  }

  // ——— As a run ends ———

  /** A run has ended (runs.ts end): its statistics, what of it is replayed, and its logs into R2. */
  async ended(id: string, now: number, rng: () => number = random) {
    const run = this.run(id);
    // A Hardcore hero locked for a tail that isn't here (HOR-9228): the alarm comes as her run is due to be settled
    // without it (`settleDue`), so she's freed though nobody calls.
    if (run?.locked === 1 && run.replay === 'waiting') await this.host.retryAt?.((run.ended ?? now) + SETTLE_AFTER_MS);
    // A run with no batch kept (refused at its first, or one that never played) has nothing to replay.
    if (!run || !run.batches) return;
    const dials = await replayDials(this.host.env, now);
    // Read once (HOR-7725): an end cut short and finished later read its statistics again, flagging the run twice (its
    // marks, its line for a moderator, a day of `flag-days`), and once its logs were archived wrote them again without
    // its turns.
    const read = this.sql.exec<{ flags: string }>('SELECT flags FROM run_stats WHERE run = ?', run.id).toArray()[0];
    const flags = read ? (JSON.parse(read.flags) as string[]) : await this.runStats(run, now, dials);
    // Its facts for the calibration (HOR-8414), once, while its turns are still here.
    if (!read) await this.recordFacts(run, now);
    const climbed = this.climbed(run);
    await this.archive(run, now);
    // Its run_log rows' claims indexed by id, its turns gone (HOR-9265): its gear's look-ups read them by key.
    indexLog(this.sql);
    // A share of its records and verdicts from before packed, with the `pack-stored` dial on (HOR-9281, storeSweep.ts).
    await sweepObject(this.sql, this.host.env, now).catch((error: unknown) => console.error(`[store] the object's sweep: ${error instanceof Error ? error.message : String(error)}`));
    // A share of its runs proven before the prune came scheduled for it, then a share of its proven runs' verdict detail
    // 30 days on, with the `prune-verdicts` dial on (HOR-9281, verdictPrune.ts).
    await backfillPrune(this.sql, this.host.env, this.host.mode, this.shut(), now).catch((error: unknown) => console.warn(`[prune] the backfill not run: ${error instanceof Error ? error.message : String(error)}`));
    await pruneVerdicts(this.sql, this.host.env, this.host.mode, this.shut(), now).catch((error: unknown) => console.warn(`[prune] the verdicts not pruned: ${error instanceof Error ? error.message : String(error)}`));
    // Then a share of its proven runs' claims compacted and board runs' verdict detail pruned, their logs gone, with the
    // `prune-claims` and `prune-boards` dials on (HOR-9281, claimCompact.ts).
    await compactRuns(this.sql, this.host.env, this.host.mode, this.shut(), now).catch((error: unknown) => console.warn(`[prune] the claims not compacted: ${error instanceof Error ? error.message : String(error)}`));
    // The account's old logs, swept as it plays where they're due (HOR-7469): the hourly cron sweeps the rest.
    const due = this.logsDue();
    if (due !== null && due <= now) await this.sweepLogs(now, EXPIRE_AT_END);
    // With the chain off (HOR-8399), the account's places still held on their chains let go as it plays.
    if (dials.chainRuns === 0) await this.releaseChains(now, dials);
    // A Hardcore hero locked by the tail rule waits for her tail: its job, of the whole run, comes with it (tailStored).
    if (run.locked) return;
    // The load test's run (HOR-7539, staging's smoke key): its game data is made up, so no replay is asked for it. Nor a
    // run the server lost batches of (HOR-8536, `gapped`): no replay can play it.
    const marked = this.sql.exec<{ load: number; gapped: number }>('SELECT load, gapped FROM runs WHERE id = ?', run.id).toArray()[0];
    if (marked?.load === 1 || marked?.gapped === 1) return;
    // A Terror clear placing on its board, a run of The Siege on its own (HOR-8155), or a Hardcore run placing her among
    // her class's top on the ladder (HOR-7528). A place 11 to 100 in spare room (HOR-8305) goes at least as a flagged run
    // or a climb would: its signs first.
    const modified = this.modifiedRun(run.id);
    // A hidden or banned account (HOR-8434): nothing is asked, not even the background. A run that would place is on
    // its board at once, shown to its player alone, as a place outside the headline set is (`acceptShut`): the hide
    // stays invisible to it. Shown again, it's asked for as a fresh account's place (`reopen`).
    if (this.shut()) {
      if (await this.standing(run, dials, now)) await this.acceptShut(run, now);
      return;
    }
    const least = Math.max(flags.length || run.faulted || modified ? REASONS.flagged : 0, climbed ? REASONS.climb : 0);
    const standing = this.laterIfRefused(await this.standing(run, dials, now, least), dials, now, least);
    // The headline targeting (HOR-8399): a place outside the headline set is on its board now, audited by chance.
    if (standing && dials.headline && !(await this.headlinePlace(run, dials, now))) await this.accept(run, dials, now, rng);
    else if (standing) await this.placing(run, standing, dials, now, rng);
    // Tools of the Trade's every run (HOR-8727): its crafted item proven, whatever its flags (a flag's priority is lower).
    else if (run.kind === 'craft') await this.queue(run, run.acts, false, 'craft', REASONS.craft, now);
    else if (flags.length || run.faulted || modified) await this.queue(run, run.acts, false, 'flagged', REASONS.flagged, now);
    else if (climbed) await this.queue(run, run.acts, false, 'climb', REASONS.climb, now);
    else if (this.sampled(dials, rng)) await this.queue(run, run.acts, false, 'sample', REASONS.sample, now);
    // The background's next (HOR-7772): the account's oldest unproven run, with the box's spare room alone.
    await this.background(now);
  }

  /**
   * Whether the run opened a difficulty or Terror (HOR-7467): Nightmare, Hell or Terror's first tier, by what its
   * batches' saves say she reached (run_turns.reach) against its start save. Opened by a batch's word alone (a `boss`
   * event with `last`), so every such run is replayed: three a hero. Or found a Pandemonium key or organ (HOR-7598,
   * run_turns.marks). Read before its logs leave for R2.
   */
  private climbed(run: ReplayRun): boolean {
    const rows = this.sql.exec<{ reach: string | null; marks: string | null }>('SELECT reach, marks FROM turns_all WHERE run = ? AND tail = 0', run.id).toArray();
    // Pandemonium's keys or organs found (HOR-7598): each opens an Uber level, so every run that finds one is replayed.
    if (marksIn(rows.map((r) => r.marks)).some(isPandemonium)) return true;
    const most = mostReach(rows.map((r) => r.reach));
    if (!most) return false;
    const stored = this.sql.exec<{ start_save: string }>('SELECT start_save FROM runs WHERE id = ?', run.id).toArray()[0]?.start_save;
    const kept = stored === undefined ? undefined : readText(this.sql, `start:${run.id}`, stored);
    let start: Record<string, number>;
    try {
      start = progressOf(kept ? JSON.parse(kept) : null, run.cls);
    } catch {
      start = progressOf(null, run.cls);
    }
    if ((most.unlocked ?? -Infinity) > start.unlocked || (start.open <= 0 && (most.open ?? 0) > 0)) return true;
    // Her Terror ladder raised past the furthest a proven run of her class stood (HOR-7484): every raise rests on a
    // `boss` event with `last`, the game's word, and a ladder climbed three tiers a run ended Save and Exit was replayed
    // only once, at its first opening.
    const proven = this.sql.exec<{ open: number; best: number; cleared: number }>('SELECT open, best, cleared FROM proven_reach WHERE cls = ?', run.cls).toArray()[0] ?? { open: 0, best: 0, cleared: 0 };
    const raised = (k: 'open' | 'best' | 'cleared') => (most[k] ?? 0) > start[k] && (most[k] ?? 0) > proven[k];
    return raised('open') || raised('best') || raised('cleared');
  }

  /** What a proven run's batches said her Terror ladder reached, kept as the class's proven furthest (HOR-7484). */
  private provenReach(cls: string, reach: Record<string, number> | undefined) {
    if (!reach) return;
    const n = (k: string) => (typeof reach[k] === 'number' && Number.isFinite(reach[k]) ? Math.max(0, Math.floor(reach[k])) : 0);
    this.sql.exec(
      'INSERT INTO proven_reach (cls, open, best, cleared) VALUES (?, ?, ?, ?) ON CONFLICT (cls) DO UPDATE SET open = MAX(open, excluded.open), best = MAX(best, excluded.best), cleared = MAX(cleared, excluded.cleared)',
      cls, n('open'), n('best'), n('cleared'),
    );
  }

  /**
   * Where the run would place on its class's board were it proven (the design §6.1; boards.ts placeOf), or null: a
   * Terror clear ended ranked with its record kept. A difficulty's run has no board. A run hidden from everyone else (a
   * record at fault, a moderator's hide) places as its player sees it, so she sees it checked as any other.
   */
  private async wouldPlace(run: ReplayRun): Promise<number | null> {
    if (run.tier === null || run.reason !== 'won' || !run.ranked) return null;
    // A run of The Siege places on its own board (`wouldSiege`), never a tier's.
    if (siegeResult(this.sql, run.id)) return null;
    const kept = this.sql.exec<{ record: string }>('SELECT record FROM run_records WHERE run = ?', run.id).toArray()[0];
    if (!kept) return null;
    // An uber's clear kept before HOR-7815 places nowhere (boardRows.ts publishRun).
    if (uberAct((JSON.parse(readRecord(this.sql, kept.record)) as { act?: unknown }).act)) return null;
    const time = Number((JSON.parse(readRecord(this.sql, kept.record)) as { time?: unknown }).time ?? 0);
    return placeOf(this.host.env, { id: run.id, account: this.host.account.id, mode: this.host.mode, tier: run.tier, cls: run.cls, time });
  }

  /**
   * Where a run of The Siege would place on its class's board were it proven (HOR-8155; boards.ts siegePlaceOf), or
   * null: one whose batch wrote its class's best (siegeRows.ts `siege_results`) and that ended ranked, by a death or
   * the blue portal (siegeRows.ts siegeEndedRanked), as its row is written. A run hidden from everyone else places as
   * its player sees it, as a Terror clear does. None with The Siege's board off (HOR-8821, the `siege-board` dial): it's
   * unranked, so a run of it is replayed as an unranked run is (the samples, the background, a climb).
   */
  private async wouldSiege(run: ReplayRun, dials: ReplayDials): Promise<number | null> {
    if (dials.siegeBoard <= 0) return null;
    const best = siegeResult(this.sql, run.id);
    if (!best) return null;
    const facts = this.sql.exec<{ ended: number | null; reason: string | null; ranked: number }>('SELECT ended, reason, ranked FROM runs WHERE id = ?', run.id).toArray()[0];
    if (!siegeEndedRanked(facts)) return null;
    return siegePlaceOf(this.host.env, { id: run.id, account: this.host.account.id, mode: this.host.mode, cls: run.cls, tier: best.tier, kills: best.kills, time: best.time });
  }

  /**
   * Whether the run is one of The Siege's (HOR-9071, HOR-9072): by its ticket, a CONTINUE by the saved run its start save
   * holds (this.rulesNow().siegeRun, as its batches were read, runs.ts), or, its start save archived, by a Siege best its batches
   * wrote (`siege_results`). Its luck and its tail are never read against a Terror tier's tables.
   */
  private isSiegeRun(run: ReplayRun): boolean {
    if (run.kind === 'siege') return true;
    try {
      const stored = this.sql.exec<{ start_save: string }>('SELECT start_save FROM runs WHERE id = ?', run.id).toArray()[0]?.start_save ?? '';
      const start = readJsonText(readText(this.sql, `start:${run.id}`, stored));
      const save = start && typeof start === 'object' && !Array.isArray(start) ? (start as GameSave) : null;
      if (save && this.rulesNow().siegeRun(save, run.cls, run.kind, run.tier)) return true;
    } catch {
      // A start save that doesn't read (a piece missing): what its batches wrote tells.
    }
    return siegeResult(this.sql, run.id) !== null;
  }

  /**
   * Where a Hardcore run's end would put her on her class's ladder (HOR-7528, the owner's 9 Nov: the ladder shows proven
   * levels only, and its top stays proven and current): her place among its rows, counted to the `ladder-places` dial's
   * top (100; boardRows.ts ladderPlace), or null. Replayed as a Terror clear that places is, its row "being checked" till
   * then.
   */
  private async wouldClimb(run: ReplayRun, dials: ReplayDials, now: number): Promise<number | null> {
    if (this.host.mode !== 'hardcore') return null;
    return ladderPlace(this.host, run, this.rulesNow().heroStanding(this.host.load(now).save, run.cls), dials.ladderPlaces);
  }

  /**
   * A new place's standing for an account refused in the last day (HOR-8977, the `refused-later` dial, the owner's "Yes,
   * for now"): in spare room, after ordinary players' places (replayRules.ts refusedLater), never under `least`. Still
   * checked; nothing else about it changes. Asked as a run ends (`ended`) and as the hourly sweep finds a clear that
   * places now (`placeLater`); a Hardcore hero's tail (asked with her locked run, `tailStored`), a craft, a moderator's
   * ask, a re-check of a refused run and an account shown again (`reopen`) never come here.
   */
  private laterIfRefused<T extends { priority: number }>(standing: T | null, dials: ReplayDials, now: number, least = 0): T | null {
    return standing && dials.refusedLater && this.refusedLately(now) ? { ...standing, priority: refusedLater(standing.priority, least) } : standing;
  }

  /**
   * Whether the account has an act refused in the last REFUSED_LATER_MS (HOR-8977): its own act proofs, by their index.
   * A refused run asked again (`replayRefused`: a moderator's, or the server's own re-check) has its refusals taken back
   * while it's checked, so it counts again only once it's refused again.
   */
  private refusedLately(now: number): boolean {
    return this.sql.exec("SELECT 1 FROM act_proofs WHERE state = 'refused' AND at > ? LIMIT 1", now - REFUSED_LATER_MS).toArray().length > 0;
  }

  /** Whether job `id` is the box's audit of a players' proof (HOR-9052, `player_audits`). */
  private auditAfter(id: string): boolean {
    return this.sql.exec('SELECT 1 FROM player_audits WHERE job = ?', id).toArray().length > 0;
  }

  /**
   * Whether job `id` is the box's audit of what players' apps proved or refused (HOR-9052, `player_audits`,
   * `player_refusals`): the box's alone. Queued again under a top 10 place's work, players' verdicts on it were taken
   * again (the review of 3 Dec: two settles of one job racing counted its refusal twice).
   */
  private playersAudit(id: string): boolean {
    return this.auditAfter(id) || this.sql.exec('SELECT 1 FROM player_refusals WHERE job = ?', id).toArray().length > 0;
  }

  /**
   * Job `id`, just proven by two players' apps (HOR-9052, the `player-audit-async` dial), queued again as the box's
   * audit of it at `priority`: below every place, the jobs a place waits for and a flagged run (`PLAYER_AUDIT_AFTER`), or
   * a top 10 place's three apps proved at an audit's (`TOP_AUDIT_AFTER`); never a players'
   * job (its run is proven: `playerJob`), and never what holds a place (`isWaitingPlace` passes over an audit).
   */
  private async auditLater(id: string, priority: number, now: number, keepHigher = false) {
    // A players' refusal's audit (`keepHigher`): its place still waits on it, so never lower than the job stood (the
    // second review of 3 Dec: a place 11 to 100 the sweep had lifted past 500 fell to 260). Its reason `audit` all the
    // same: as a chain's, a gear's or a backlog's nothing holding it any more would drop it (`dropLoose`), and as a
    // place's waiting it could be accepted (`waitsAsPlace`) while the box's verdict on what players refused is to come.
    // Its priority here, or parked in D1 (the hourly sweep lifts a place waiting in spare room there alone, `shelveLost`,
    // and sending it again writes over it): one row by its key.
    const here = this.sql.exec<{ priority: number }>('SELECT priority FROM replay_jobs WHERE id = ?', id).toArray()[0]?.priority ?? priority;
    const parked = keepHigher ? ((await this.host.env.DB.prepare('SELECT priority FROM replay_waiting WHERE job = ?1').bind(id).first<{ priority: number }>().catch(() => null))?.priority ?? priority) : priority;
    const at = keepHigher ? Math.max(priority, here, parked) : priority;
    this.sql.exec("UPDATE replay_jobs SET state = 'queued', reason = 'audit', priority = ?, tries = 0, done = NULL WHERE id = ?", at, id);
    await this.send(id, at, now);
  }

  /** The audit of a players' proof over (HOR-9052): its run's logs may go once it's proven. */
  private endAudit(id: string) {
    this.sql.exec('DELETE FROM player_audits WHERE job = ?', id);
  }

  /**
   * The box's verdict on job `id` where players' apps refused its run (HOR-9052, `player_refusals`): their note ends.
   * Their refusal did nothing to the run or the account (`verdict`), so the box's verdict is decided as its own always
   * is: proven, the run ranks; refused, held or punished as any.
   */
  private endPlayersRefusal(id: string) {
    this.sql.exec('DELETE FROM player_refusals WHERE job = ?', id);
  }

  /**
   * Where the run would stand were it proven, or null where nothing it shows needs it: its Terror board's place
   * (`wouldPlace`) unless a clear of hers there at least as fast waits for its replay already (`outrun`: only her best
   * there needs proving, HOR-7528); a run of The Siege's place on its board (`wouldSiege`, HOR-8155), as a Terror
   * board's by the tier it reached; and in Hardcore her ladder's (`wouldClimb`). Its priority is the more seen
   * (replayRules.ts placePriority), at least `least` (a flagged run's or a climb's, HOR-8305: a place 11 to 100 in spare
   * room never goes behind what its flags alone would ask); its board the Terror one or The Siege's where it places
   * there, whose proof proves her end too.
   */
  private async standing(run: ReplayRun, dials: ReplayDials, now: number, least = 0): Promise<{ board: PlaceBoard; priority: number } | null> {
    let tier = await this.wouldPlace(run);
    if (tier !== null && this.outrun(run, placePriority(tier, 'tier', run.tier ?? 0))) tier = null;
    const siege = tier === null ? await this.wouldSiege(run, dials) : null;
    const ladder = await this.wouldClimb(run, dials, now);
    if (tier === null && siege === null && ladder === null) return null;
    const priority = Math.max(
      least,
      tier !== null ? placePriority(tier, 'tier', run.tier ?? 0) : 0,
      siege !== null ? placePriority(siege, 'siege', siegeResult(this.sql, run.id)?.tier ?? 0) : 0,
      ladder !== null ? placePriority(ladder, 'ladder') : 0,
    );
    return { board: tier !== null ? 'tier' : siege !== null ? 'siege' : 'ladder', priority };
  }

  /** A Terror clear's time, as its record kept it; null without one. */
  private clearTime(id: string): number | null {
    const kept = this.sql.exec<{ record: string }>('SELECT record FROM run_records WHERE run = ?', id).toArray()[0];
    if (!kept) return null;
    try {
      const time = Number((JSON.parse(readRecord(this.sql, kept.record)) as { time?: unknown }).time);
      return Number.isFinite(time) ? time : null;
    } catch {
      return null;
    }
  }

  /**
   * Whether a clear of hers on the same Terror board (her class, its tier) at least as fast as this one waits for its
   * replay as a placing run (HOR-7528): her best there is that one, and the board shows her best alone (boards.ts), so
   * this one needs no proving for it. The board breaks a tie by the earlier, so the older one stands. Were the faster one
   * refused, the refusal takes her standing with it; were it to end in `error`, she shows "being checked" by it till a
   * moderator settles it, as any placing run's error. The hourly sweep leaves this one be meanwhile (boards.ts
   * placingUnchecked). Only a job waiting at `priority` or above outruns it (HOR-8305): one asked as a place 11 to 100,
   * in spare room, never holds back a clear that now places in the top 10 (the board moved since), which goes at its own.
   */
  private outrun(run: ReplayRun, priority: number): boolean {
    const time = this.clearTime(run.id);
    if (time === null || run.tier === null) return false;
    const waiting = this.sql
      .exec<{ run: string }>(
        "SELECT j.run FROM replay_jobs j JOIN runs r ON r.id = j.run WHERE j.state = 'queued' AND j.reason = 'place' AND j.board = 'tier' AND j.tail = 0 AND r.cls = ? AND r.tier = ? AND r.id != ? AND j.priority >= ?",
        run.cls, run.tier, run.id, spareRow(priority) ? 0 : REASONS.place,
      )
      .toArray();
    return waiting.some((w) => {
      const t = this.clearTime(w.run);
      return t !== null && t <= time;
    });
  }

  /**
   * A placing run: its own replay, the rows most seen first (`standing`'s priority); the acts behind her gear and her
   * chain since her last proven point (HOR-7772; with the chain off, a new placing hero's backlog), which her row waits
   * for, just after it; her older placing jobs this one makes needless,
   * dropped (`coalesce`); and a sample of her other acts.
   */
  private async placing(run: ReplayRun, standing: { board: PlaceBoard; priority: number }, dials: ReplayDials, now: number, rng: () => number) {
    const first = this.firstPlacing(run);
    await this.queue(run, run.acts, false, 'place', standing.priority, now, standing.board);
    // Her chain since her last proven point before the place counts (HOR-7772), before coalescing: an older placing run
    // of hers waiting is in it, so its job is held and kept. Off, today's backlog before her first place alone.
    if (dials.chainRuns > 0) await this.chain(run, dials.chainRuns, standing.priority, now);
    else if (first) await this.backlog(run, dials, now, rng, standing.priority);
    await this.wornItems(run, now, standing.priority);
    // After her gear's jobs (a job one of them waits for is never dropped) and before her sample (which may pick a
    // dropped run's acts, at its own priority).
    await this.coalesce(run, standing.board, now);
    await this.heroSample(run, dials, now, rng);
  }

  /**
   * Her older placing jobs still waiting that this run makes needless, dropped and never played (HOR-7528, the owner's
   * 9 Nov: per hero, only her newest climb is queued). On the ladder: every older one of this life's that proves only
   * her ladder row (`board` 'ladder'), where this run ends at least as high: her row shows her latest proven run
   * (boardRows.ts publishHero), so her newest climb proven proves the row. On a Terror board: an older clear of hers on
   * the same tier slower than this one: the board shows her best alone. On The Siege's board (HOR-8155): an older run
   * of hers this one ranks above (tier, kills, time), as its board shows her best alone. A job another run waits for (her gear's acts, a
   * backlog) is kept, and so is one from her earlier Hardcore life. What a dropped job's run waited on, this run waits on
   * too (`replay_holds`), and the dropped run is no longer "being checked": it stays unproven, its acts left to the
   * samples (`heroSample`, the random one). A dropped job the service was already playing is judged as it comes back
   * all the same (`verdict`), so a refusal is never lost to it.
   */
  private async coalesce(run: ReplayRun, board: PlaceBoard, now: number) {
    const life = this.lifeStart(run.cls, run.id);
    const older = this.sql
      .exec<{ id: string; run: string; board: string | null; up_to: number; started: number }>(
        "SELECT j.id, j.run, j.board, j.up_to, r.started FROM replay_jobs j JOIN runs r ON r.id = j.run WHERE j.state = 'queued' AND j.reason = 'place' AND j.tail = 0 AND j.board IS NOT NULL AND r.cls = ? AND r.id != ? AND r.started < ?",
        run.cls, run.id, run.started,
      )
      .toArray();
    if (!older.length) return;
    const end = this.host.mode === 'hardcore' ? this.endOf(run.id) ?? this.rulesNow().heroStanding(this.host.load(now).save, run.cls) : null;
    const time = this.clearTime(run.id);
    for (const job of older) {
      // A Hardcore hero's earlier life is another row on the ladder, whose proof this run never gives.
      if (job.started <= life) continue;
      let needless = false;
      if (job.board === 'ladder') {
        const was = this.endOf(job.run);
        needless = this.host.mode === 'hardcore' && !!end && !!was && (end.level > was.level || (end.level === was.level && end.xp >= was.xp));
      } else if (job.board === 'tier' && board === 'tier') {
        const was = this.clearTime(job.run);
        needless = this.run(job.run)?.tier === run.tier && time !== null && was !== null && time < was;
      } else if (job.board === 'siege' && board === 'siege') {
        // The Siege's board shows her best with the class alone (HOR-8155): an older run of hers it ranks above.
        needless = siegeAbove(siegeResult(this.sql, run.id), siegeResult(this.sql, job.run));
      }
      if (!needless) continue;
      if (this.sql.exec('SELECT 1 FROM replay_holds WHERE job = ? AND run != ? LIMIT 1', job.id, job.run).toArray().length) continue;
      this.sql.exec("UPDATE replay_jobs SET state = 'dropped', done = ? WHERE id = ?", now, job.id);
      await forgetJob(this.host.env, job.id);
      // Copied, not moved: a late verdict proving the dropped run still finds it waiting on them.
      this.sql.exec('INSERT OR IGNORE INTO replay_holds (run, job, why) SELECT ?, job, why FROM replay_holds WHERE run = ?', run.id, job.run);
      const still = this.sql.exec("SELECT 1 FROM replay_jobs j JOIN runs r ON r.id = j.run WHERE j.run = ? AND j.state = 'queued' AND j.tail = 0 AND j.up_to >= MAX(r.acts, 1) LIMIT 1", job.run).toArray().length;
      if (!still) this.sql.exec("UPDATE runs SET proof = NULL WHERE id = ? AND proof = 'checking'", job.run);
      await publishRun(this.host, job.run, now);
    }
  }

  /** A Hardcore run's end as kept for it (boardRows.ts hero_standings), or null. */
  private endOf(id: string): { level: number; xp: number } | null {
    ensureBoardTables(this.sql);
    return this.sql.exec<{ level: number; xp: number }>('SELECT level, xp FROM hero_standings WHERE run = ?', id).toArray()[0] ?? null;
  }

  /** Whether `run` is her first placing run (this life's, in Hardcore): no run of her class asked a `place` replay before. */
  private firstPlacing(run: ReplayRun): boolean {
    const since = this.lifeStart(run.cls, run.id);
    return !this.sql.exec("SELECT 1 FROM replay_jobs j JOIN runs r ON r.id = j.run WHERE r.cls = ? AND j.reason = 'place' AND j.run != ? AND r.started > ? LIMIT 1", run.cls, run.id, since).toArray().length;
  }

  /**
   * Before a hero's first placing run ranks (HOR-7467), her runs since her last proven run, up to `backlog-runs` at
   * random among them, each replayed whole; the placing run held "being checked" till each is done (`replay_holds`,
   * `settleRun`). A gamble or the Forge turns what unproven runs claimed into gear no replay traces back: this checks
   * the runs that paid for it before her first place counts.
   */
  private async backlog(run: ReplayRun, dials: ReplayDials, now: number, rng: () => number, row: number) {
    let left = dials.backlogRuns;
    if (left <= 0) return;
    const life = this.lifeStart(run.cls, run.id);
    const proven = this.sql.exec<{ t: number | null }>("SELECT MAX(started) AS t FROM runs WHERE cls = ? AND proof = 'proven' AND id != ? AND started > ?", run.cls, run.id, life).one().t;
    const since = Math.max(life, proven ?? 0);
    const others = this.sql
      .exec<ReplayRun & Record<string, SqlStorageValue>>(
        "SELECT * FROM runs WHERE cls = ? AND id != ? AND state = 'ended' AND batches > 0 AND locked = 0 AND started > ? AND started < ? AND (proof IS NULL OR proof = 'checking')",
        run.cls, run.id, since, run.started,
      )
      .toArray();
    while (left > 0 && others.length) {
      const [other] = others.splice(Math.floor(rng() * others.length), 1);
      const job = await this.queue(other, Math.max(other.acts, 1), false, 'backlog', holdPriority(REASONS.backlog, row), now);
      if (job) this.sql.exec("INSERT INTO replay_holds (run, job, why) VALUES (?, ?, 'backlog') ON CONFLICT (run, job) DO UPDATE SET why = CASE WHEN why = 'item' THEN why ELSE 'backlog' END", run.id, job);
      left--;
    }
  }

  /**
   * The proven chain (HOR-7772, chain.ts): a place that would improve counts only once each of the account's runs in this
   * mode since its last proven point is proven, every class and life. The place is noted as waiting on it (`replay_chains`, with its row's priority) and its
   * first round asked for (`chainRound`); `settleRun` keeps it "being checked" till the chain is whole, asking each next
   * round as the last is done.
   */
  private async chain(run: ReplayRun, bound: number, row: number, now: number) {
    this.sql.exec('INSERT INTO replay_chains (run, priority, at) VALUES (?, ?, ?) ON CONFLICT (run) DO UPDATE SET priority = MAX(priority, excluded.priority)', run.id, row, now);
    await this.chainRound(run, bound, now, true);
  }

  /**
   * A round of the place's chain: its oldest `bound` runs not yet proven, each replayed whole just after the place
   * (`holdPriority`), the place held on each (`replay_holds`). A run already waiting for a job of its whole (an older
   * placing run of hers, a sample) is held on as it is, at the higher priority; one whose job ended in `error` is held
   * on, never asked again here (a moderator's `replay-again`); a locked Hardcore hero's run waits for its tail's job.
   * Answers whether the chain is `whole`, still `waiting`, or `stuck` on a run that can never be proven (refused, or its
   * logs swept): the place then never counts, and nothing more of it is asked for. **Only its first round goes with the
   * place** (`first`, HOR-7772's red team: an account of thousands of runs a few seconds long kept ten jobs at a place's
   * priority ahead of everyone's places, and on Containers' whole day): the rounds after go at CHAIN_LATER, below a
   * flagged run and in Containers' low share, ahead of the samples, CHAIN_SHARE_A_DAY of them an account a day; past its
   * share, at the background's priority (the replay box's spare room alone; round 3). Never skipped: parked and swept
   * back as any.
   */
  private async chainRound(run: ReplayRun, bound: number, now: number, first = false): Promise<'whole' | 'waiting' | 'stuck'> {
    let gaps = chainOf(this.sql, run.started, run.id);
    if (!gaps.length) return 'whole';
    if (gaps.some(blocks)) {
      // A refused run in it decided hard or soft (HOR-9072): a soft one passes, out of the chain, and the rest read again.
      const decided = await this.judgeSoft(gaps.filter(blocks).map((g) => g.id), now, true, SOFT_READS_A_CALL);
      if ([...decided.values()].some((d) => d.pass)) gaps = chainOf(this.sql, run.started, run.id);
      if (!gaps.length) return 'whole';
      // Stuck on a refusal decided hard. One not read this call waits: the place noted to settle again (`unreadStep`, by
      // the account's next calls and its alarm), each call reading more, and the chain's other runs asked meanwhile.
      const blocking = gaps.filter(blocks);
      if (blocking.length && !blocking.every((g) => decided.get(g.id)?.unread)) return 'stuck';
      if (blocking.length) {
        await this.noteUnread(run.id, false, now);
        gaps = gaps.filter((g) => !blocks(g));
        if (!gaps.length) return 'waiting';
      }
    }
    const row = this.sql.exec<{ priority: number }>('SELECT priority FROM replay_chains WHERE run = ?', run.id).toArray()[0]?.priority ?? REASONS.place;
    // The account's asks today (HOR-7769): the first rounds' at a place's priority, `bound` a day (its first place's), and
    // the later rounds' CHAIN_SHARE_A_DAY; past them, CHAIN_PAST_SHARE.
    this.sql.exec('DELETE FROM chain_asks WHERE at <= ?', now - 86_400_000);
    const asked = (kind: number) => this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM chain_asks WHERE kind = ?', kind).one().n;
    let firsts = asked(1);
    let later = asked(0);
    // A place 11 to 100's chain (HOR-8305) goes in spare room with its row, as the account's later rounds count: never
    // one of the day's first rounds, which are a top 10 place's.
    const spare = spareRow(row);
    for (const gap of gaps.slice(0, bound)) {
      const other = this.run(gap.id);
      if (!other || other.locked) continue;
      const upTo = Math.max(other.acts, 1);
      const id = `${this.host.account.id}:${this.host.mode}:${other.id}:${upTo}`;
      const errored = this.sql.exec<{ state: string }>('SELECT state FROM replay_jobs WHERE id = ?', id).toArray()[0]?.state === 'error';
      // Asked already today: as it was asked (a place's first round asking again keeps its standing), counted once; a job
      // asked by a later round or a place 11 to 100 that a top 10 place's first round asks again goes with that place
      // (HOR-8305), within the day's first rounds.
      const before = this.sql.exec<{ kind: number }>('SELECT kind FROM chain_asks WHERE job = ?', id).toArray()[0]?.kind;
      const fresh = first && !spare && firsts < bound;
      const kind: number = before !== undefined && (before === 1 || !fresh) ? before : fresh ? 1 : later < CHAIN_SHARE_A_DAY ? 0 : 2;
      const priority = kind === 1 ? holdPriority(REASONS.chain, row) : kind === 0 ? (spare ? holdPriority(CHAIN_LATER, row) : CHAIN_LATER) : CHAIN_PAST_SHARE;
      const job = errored ? id : await this.queue(other, upTo, false, 'chain', priority, now);
      if (job && !errored && before !== kind) {
        this.sql.exec('INSERT INTO chain_asks (job, kind, at) VALUES (?, ?, ?) ON CONFLICT (job) DO UPDATE SET kind = excluded.kind', id, kind, now);
        if (kind === 1) firsts++;
        if (kind === 0) later++;
      }
      // A hold the gear's acts or a backlog asked is kept as theirs (HOR-8399): with the chain off, only its own go.
      if (job) this.sql.exec("INSERT OR IGNORE INTO replay_holds (run, job, why) VALUES (?, ?, 'chain')", run.id, job);
    }
    return 'waiting';
  }

  /**
   * Refused runs `ids` decided hard or soft for the proven chain (HOR-9072, chain.ts softRefusal), each once: what its
   * object holds of it (how it ended, a fault, a modified client, its statistics' cheat signals) and what its replays
   * refuted (`refusedFacts`). A soft one passes: out of every later place's chain, its pass logged for a moderator
   * (`chain-pass`) and then kept, the run itself still refused and off the boards. Nothing is decided, nor kept, while its
   * refusal's follow-up hasn't decided it (`refusal_holds`), nor for an account hidden or banned, or hidden for it (a
   * refusal punished: its places go on with no replay once it's shown again, `acceptShut`, and a moderator settles the
   * rest): each is read again on the next round; an account hidden or punished since a pass was kept holds as well. A
   * decision is kept till a new verdict on the run or a moderator's settle of its hold (`forgetSoft`), then decided again.
   * At most `reads` decided afresh a call (each reads its logs from R2: `chainRound`, SOFT_READS_A_CALL), the rest
   * `unread`, decided by a later call. With `write` false (the dry run, `rechain`) nothing is written or logged. A run that
   * isn't refused is left out.
   */
  async judgeSoft(ids: string[], now: number, write = true, reads = Infinity): Promise<Map<string, SoftDecision>> {
    const out = new Map<string, SoftDecision>();
    let fresh = 0;
    for (const id of new Set(ids)) {
      const run = this.run(id);
      if (!run || !this.refusedRun(id)) continue;
      const refusal = this.refusalOf(run);
      const hold = this.sql.exec<{ state: string; job: string | null }>('SELECT state, job FROM refusal_holds WHERE run = ?', id).toArray()[0];
      if (this.shut() || hold?.state === 'punish' || hold?.state === 'applied') {
        out.set(id, { pass: false, why: 'its account hidden or banned (for it, or since): a moderator settles its places', refusal, kept: false });
        continue;
      }
      const kept = this.sql.exec<{ pass: number; why: string }>('SELECT pass, why FROM chain_soft WHERE run = ?', id).toArray()[0];
      if (kept) {
        out.set(id, { pass: kept.pass === 1, why: kept.why, refusal, kept: true });
        continue;
      }
      const verdicts = this.refusingVerdicts(id);
      // Its refusal not yet followed up (`followVerdict` writes its hold first): decided once it is.
      if (verdicts.some((r) => r.applied === 0 && r.job !== hold?.job)) {
        out.set(id, { pass: false, why: 'its refusal not yet followed up', refusal, kept: false });
        continue;
      }
      if (fresh >= reads) {
        out.set(id, { pass: false, why: 'not read yet: a later call decides it', refusal, kept: false, unread: true });
        continue;
      }
      fresh++;
      const decided = softRefusal(await this.refusedFacts(run, verdicts));
      out.set(id, { ...decided, refusal });
      if (!write) continue;
      // Logged first (a D1 that fails leaves nothing kept, and the next round decides it again), then kept.
      if (decided.pass) await this.flag('chain-pass', id, `run ${id}, refused (${refusal}): ${decided.why}. The account's later places no longer wait on it; it stays refused, off the boards, held for review (HOR-9072).`, now);
      this.sql.exec('INSERT OR IGNORE INTO chain_soft (run, pass, why, at) VALUES (?, ?, ?, ?)', id, decided.pass ? 1 : 0, decided.why, now);
    }
    return out;
  }

  /**
   * Refused run `id`'s kept decision forgotten (HOR-9072), so the next round decides it again: a new verdict on it (a
   * re-check, `replay-run`, the hourly sweep's, its Hardcore tail's) or a moderator's settle of its hold. A pass never
   * outlives a later refutation or punishment, and a hard decision a re-check changed is read again.
   */
  private forgetSoft(id: string) {
    this.sql.exec('DELETE FROM chain_soft WHERE run = ?', id);
  }

  /** Gear run `id`'s kept read as one no replay plays forgotten (HOR-9367, `judgeUnplayable`): a replay played it since. */
  private forgetUnplayable(id: string) {
    this.sql.exec('DELETE FROM gear_unplayable WHERE run = ?', id);
  }

  /** The verdicts that refused run `id` (replayJob.ts judge), oldest first, each with its job and whether it's followed up. */
  private refusingVerdicts(id: string): { job: string; applied: number | null; v: ReplayVerdict & { judged?: Judgment } }[] {
    return this.sql
      .exec<{ id: string; applied: number | null; verdict: string }>("SELECT id, applied, verdict FROM replay_jobs WHERE run = ? AND state = 'done' AND verdict IS NOT NULL ORDER BY done", id)
      .toArray()
      .map((r) => ({ job: r.id, applied: r.applied, v: readJsonText(r.verdict) as (ReplayVerdict & { judged?: Judgment }) | null }))
      .filter((r): r is { job: string; applied: number | null; v: ReplayVerdict & { judged?: Judgment } } => !!r.v && (r.v.judged ? r.v.judged.kind === 'refused' : !!r.v.parted));
  }

  /**
   * What decides refused run `run` hard or soft (HOR-9072, chain.ts RefusedFacts), from its verdicts `verdicts`. A replay
   * that parted is read against what the run claimed: before the part, every claim the replay's (judge, on the batches
   * done before it and the items of the acts it agreed through); after it, what was claimed past the replay's gains
   * within honest play over the minutes left (runLimits.ts honestAfter). Its depth is never the run's word: the ticket's
   * difficulty taken on past each last boss the replay saw fall, the ticket's Terror tier, a run of The Siege's (its
   * ticket's, or a CONTINUE of one: the replay's world held The Siege) the deepest tier its replay reached, and the Pit's
   * pile only where the replay saw its boss fall (then it's in the replay's own gold). Its statistics give the rest of
   * the cheat signals: a script's timing, luck in a Terror tier (never The Siege's, HOR-9071), items past the flood's
   * bound; its gold and experience flags read the run's claimed depth, and are read here instead.
   */
  private async refusedFacts(run: ReplayRun, verdicts: { v: ReplayVerdict & { judged?: Judgment } }[]): Promise<RefusedFacts> {
    const row = this.sql.exec<{ why: string | null; essences: string | null }>('SELECT why, essences FROM runs WHERE id = ?', run.id).toArray()[0];
    const modified = this.sql.exec('SELECT 1 FROM modified_runs WHERE run = ?', run.id).toArray().length > 0;
    const refuted = verdicts.map(({ v }) => (v.parted ? { kind: 'parted' as const, why: v.parted.why } : { kind: 'claim' as const, why: v.judged?.kind === 'refused' ? v.judged.why : 'refused' }));
    const facts: RefusedFacts = { archived: run.archived, reason: run.reason, why: row?.why ?? null, faulted: run.faulted ?? 0, modified, refuted, before: null, flags: null, past: [] };
    const parted = verdicts.filter(({ v }) => v.parted);
    if (!parted.length || refuted.some((r) => r.kind === 'claim') || run.archived === LOGS_SWEPT) return facts;
    // The replay that played furthest before it parted: what it gained up to there is the replay's own.
    const { v } = parted.reduce((a, b) => (b.v.parted!.tick > a.v.parted!.tick ? b : a));
    const part = v.parted!;
    const siege = verdicts.some((r) => !!r.v.siege) || this.isSiegeRun(run);
    const read = this.sql.exec<{ flags: string }>('SELECT flags FROM run_stats WHERE run = ?', run.id).toArray()[0];
    if (read) {
      const gains = ['gold near the cap', 'experience near the cap'];
      facts.flags = ((readJsonText(read.flags) as string[] | null) ?? []).filter((f) => !gains.includes(f) && !(siege && f === 'luck'));
    }
    // Its batches, read once: none to read (R2 lost them), nothing to bound it by.
    const logs = await this.logs(run);
    if (!logs) {
      facts.before = 'its logs unread';
      return facts;
    }
    // The last moment the two worlds agreed: its trail's window, else a batch before the checkpoint it parted at. Where
    // they went apart in between, the page's honest finds there weren't the replay's.
    const agreedAt = part.window?.[0] ?? Math.max(0, part.tick - (BATCH_EVERY_MS[this.host.mode] / 1000) * TICKS_A_SECOND);
    // Before it: the batches done by then, and the items of the acts the replay agreed through, as any proof's.
    const agreed = (v.agreed ?? []).filter((a) => a < part.act);
    const before = judge({ ...v, parted: null }, await this.claims(run, Math.max(run.acts, 1), false, { tick: agreedAt + 1, acts: agreed }, logs));
    if (before.kind === 'refused') {
      facts.before = before.why;
      return facts;
    }
    // After it: what the run claimed past the replay's, against honest play over the minutes since.
    const claimed = await this.claims(run, Math.max(run.acts, 1), false, undefined, logs);
    const minutes = Math.max(0, run.ticks - agreedAt) / TICKS_A_SECOND / 60;
    const acts = Math.max(1, run.acts - part.act + 1);
    const tier = siege ? (v.siege?.tier ?? run.tier) : run.tier;
    const difficulty = reachedDifficulty(run.difficulty, v.lastBosses?.length ?? 0);
    const honest = honestAfter(difficulty, tier, minutes, acts);
    const after = `the ${minutes.toFixed(1)} minutes since its replay agreed`;
    const startSave = readJsonText(logs.start ?? null);
    const pitBuild = !beforePit(startSave);
    // The Pit's pile (HOR-8179): a Terror tier's run past the Pit's build whose replay parted before the boss fell, and
    // that says he fell after, may hold his pile, once: what he pays at its ticket's tier at the most Gold Find a sheet
    // shows, his items sold (pitGoldMost, as the batches bound it). Where the replay saw him fall, it's in its own gold.
    const pile = !siege && run.tier !== null && this.rulesNow().pitOn() && pitBuild && !(v.lastBosses?.length) && (claimed.lastBosses?.length ?? 0) > 0
      ? pitGoldMost(run.tier, this.rulesNow().pitItemsMost(run.tier) + Object.values(this.rulesNow().essencesMost(run.tier, 1, minutes, run.kind, null, false)).reduce((n, e) => n + e, 0))
      : 0;
    // A replay that parted before it played (its turns unread: play.ts actsOf) made nothing and says nothing it reached:
    // what it made is none, and what she reached is her start save's (runPatch.ts progressOf, marksOf), so all she claims
    // is read as the tail's.
    const gold = claimed.gold - (v.gold ?? 0);
    if (gold > honest.gold + pile) facts.past.push(`${gold} gold past the replay's in ${after}, honest play ${honest.gold}${pile ? ` and the Pit's pile ${pile}` : ''}`);
    const xp = claimed.xp - (v.xp ?? 0);
    if (xp > honest.xp) facts.past.push(`${Math.round(xp)} experience past the replay's in ${after}, honest play ${Math.round(honest.xp)}`);
    const had = v.reach ?? progressOf(startSave, run.cls);
    const ticket = { bosses: honest.bosses, acts, difficulty, terror: run.tier !== null };
    for (const [k, c] of Object.entries(claimed.reach ?? {})) {
      if (!(k in had) || REACH_BY_EXPERIENCE.includes(k)) continue;
      const most = reachMostAfter(k, ticket);
      if (c - had[k] > most) facts.past.push(`${k} ${c} claimed, ${had[k]} ${v.reach ? 'replayed' : 'at its start'}, ${most} more at most in ${after}`);
    }
    // A key, an organ, the Clone called or the Moo Moo Farm (runPatch.ts marksOf): each a door, never passed unproven.
    const marks = v.marks ?? marksOf(startSave, run.cls);
    for (const mark of claimed.marks ?? []) if (!marks.includes(mark)) facts.past.push(`${mark} claimed, never replayed`);
    // Its essences in all, its bosses held to those its acts before the part and the minutes after can have (the batches
    // held them to every act it claimed), a Siege run's at the tier its replay reached.
    const found = readJsonText(row?.essences ?? null) as { most?: Record<string, number> } | null;
    const bosses = Math.min(Math.max(run.acts, 1), agreed.length + honest.bosses);
    const most = this.rulesNow().essencesMost(siege ? null : run.tier, bosses, run.ticks / TICKS_A_SECOND / 60, run.kind, siege ? (tier ?? 1) : null, !pitBuild);
    for (const [base, n] of Object.entries(found?.most ?? {})) if (n > (most[base] ?? 0)) facts.past.push(`${n} ${base} found, ${most[base] ?? 0} at most`);
    return facts;
  }

  /** Whether run `id`'s replay refused it, whole or an act of it. */
  private refusedRun(id: string): boolean {
    return this.sql.exec("SELECT 1 FROM runs WHERE id = ? AND proof = 'refused' UNION ALL SELECT 1 FROM act_proofs WHERE run = ? AND +state = 'refused' LIMIT 1", id, id).toArray().length > 0;
  }

  /** A refused run's refusal in its replay's words (its latest verdict's), else how the server ended it. */
  private refusalOf(run: ReplayRun): string {
    const kept = this.sql.exec<{ verdict: string | null }>("SELECT verdict FROM replay_jobs WHERE run = ? AND state = 'done' AND verdict IS NOT NULL ORDER BY done DESC LIMIT 1", run.id).toArray()[0];
    const judged = (readJsonText(kept?.verdict ?? null) as { judged?: { kind?: string; act?: number; why?: string } } | null)?.judged;
    if (judged?.kind === 'refused' && judged.why) return `act ${judged.act ?? '?'}: ${judged.why}`;
    const row = this.sql.exec<{ why: string | null }>('SELECT why FROM runs WHERE id = ?', run.id).toArray()[0];
    return row?.why ?? 'refused';
  }

  /**
   * Whether item `item`, claimed in act `act` of refused run `run`, was made as claimed by its replay (HOR-9072): its act
   * one the latest verdict agreed through, and a version of it the replay held, as `faultRefused` reads them. Where the
   * replay parted, nothing after was judged: not made.
   */
  private madeByReplay(run: string, item: string, act: number): boolean {
    const kept = this.sql.exec<{ verdict: string | null }>("SELECT verdict FROM replay_jobs WHERE run = ? AND tail = 0 AND state = 'done' AND verdict IS NOT NULL ORDER BY done DESC LIMIT 1", run).toArray()[0];
    const v = readJsonText(kept?.verdict ?? null) as { agreed?: number[]; parted?: { act: number } | null; items?: Record<string, string[]> } | null;
    if (!v || !(v.agreed ?? []).includes(act) || (v.parted && act >= v.parted.act)) return false;
    const made = v.items?.[item] ?? [];
    return this.sql.exec<{ hash: string }>('SELECT hash FROM items_all WHERE run = ? AND id = ? AND act = ?', run, item, act).toArray().some((r) => made.includes(r.hash));
  }

  /** Whether a piece of the gear place `place`'s record shows came in refused run `of` and its replay never made it. */
  private gearUnmadeFrom(place: ReplayRun, of: string, now: number): boolean {
    const { save } = this.host.load(now);
    for (const [item, claims] of this.claimsOf(boardGearIds(save, place.cls))) {
      for (const c of claims) if (c.run === of && c.run !== place.id && !this.madeByReplay(of, item, c.act)) return true;
    }
    return false;
  }

  /**
   * Whether a hold of place `place` on refused run `of` stands for good (HOR-9072): its refusal hard, or a piece of her
   * gear came in it that its replay never made. A soft refusal's run otherwise holds her no longer.
   */
  private async holdStands(place: ReplayRun, of: string, now: number, budget: { left: number }): Promise<boolean> {
    const decided = (await this.judgeSoft([of], now, true, budget.left)).get(of);
    // Read now (a decision neither kept nor found already): one of the call's SOFT_READS_A_CALL spent.
    if (decided && decided.kept === undefined && !decided.unread) budget.left--;
    // Not read this call: it stands till it's read, the place noted to settle again (`unreadStep`).
    if (decided?.unread) {
      await this.noteUnread(place.id, false, now);
      return true;
    }
    if (!decided?.pass) return true;
    return this.gearUnmadeFrom(place, of, now);
  }

  /**
   * Whether run `id` is one no replay of its build plays because its start re-drafts her (HOR-7600's `unplayable`
   * 'redraft', HOR-9367): a job of it came back so. Another build's page ('build', HOR-7802) never is: a modified page
   * names another commit to be unplayable (HOR-7772's red team, round 5), so that one waits on a moderator still.
   */
  private unplayableRedraft(id: string): boolean {
    return this.sql
      .exec<{ verdict: string | null }>("SELECT verdict FROM replay_jobs WHERE run = ? AND state = 'error' AND verdict IS NOT NULL", id)
      .toArray()
      .some((r) => (readJsonText(r.verdict) as { unplayable?: unknown } | null)?.unplayable === 'redraft');
  }

  /** Whether a replay of run `id` saw its start's logged re-draft left open or broken (ReplayVerdict.redraftDodge, HOR-9367). */
  private unplayableDodge(id: string): boolean {
    return this.sql
      .exec<{ verdict: string | null }>("SELECT verdict FROM replay_jobs WHERE run = ? AND state = 'error' AND verdict IS NOT NULL", id)
      .toArray()
      .some((r) => (readJsonText(r.verdict) as { unplayable?: unknown; redraftDodge?: unknown } | null)?.redraftDodge === true);
  }

  /** Whether gear run `id`, no replay playing it, was read and passed (HOR-9367, `judgeUnplayable`): its items count. */
  private unplayablePassed(id: string): boolean {
    return this.sql.exec('SELECT 1 FROM gear_unplayable WHERE run = ? AND pass = 1', id).toArray().length > 0;
  }

  /**
   * Whether a gear hold of place `place` on run `of`, whose start no replay plays (`unplayableRedraft`), stands
   * (HOR-9367): it does where `judgeUnplayable` reads a cheat sign in that run, for good as a hard refusal's gear does,
   * and while it isn't read yet (the place noted to settle again, as `holdStands`). With none, its items count.
   */
  private async unplayableStands(place: ReplayRun, of: string, now: number, budget: { left: number }): Promise<boolean> {
    const decided = await this.judgeUnplayable(of, now, budget.left);
    if (decided.read) budget.left--;
    if (decided.unread) {
      await this.noteUnread(place.id, false, now);
      return true;
    }
    return !decided.pass;
  }

  /** Whether gear run `id`, no replay playing it, is read hard (HOR-9367, `judgeUnplayable`), read now if it isn't yet. */
  private async unplayableHard(id: string, now: number): Promise<boolean> {
    const decided = await this.judgeUnplayable(id, now, SOFT_READS_A_CALL);
    return decided.kept === true && !decided.pass;
  }

  /**
   * Gear run `id`, whose start no replay plays (HOR-9367: a re-draft, HOR-7600), decided once, so the places wearing its
   * items never wait on it for good, nor on a moderator (the owner, 12 Dec: "a solution that doesn't require me being
   * here 24/7"). Read as `judgeSoft` reads a refused run (HOR-9072, chain.ts softRefusal) with the replay counted as
   * having made nothing, parted at its first tick: the server's own refusal of a batch, an item outside its rolls, a
   * modified client, its statistics' cheat signals, and all it gained past what honest play gains in its minutes, each
   * hard; and here also an outside script its batches showed (HOR-8849: save actions with no press, gear screens pressed
   * with the world running or opened for a blink), which a replay that parted would have refused at. With none it
   * passes, logged for a moderator (`chain-pass`), and its items count. Only a run ticketed before its held re-draft was
   * noted (runs.ts redraft_held NULL) and before UNPLAYABLE_READ_BEFORE: the read bounds no item's roll, so none played
   * to aim at it may pass. One noted since is hard where its replay saw a dodge (ReplayVerdict.redraftDodge); any other,
   * and one not noted but ticketed since that day, waits for a moderator as before, neither passed nor kept. Kept (`gear_unplayable`); at most `reads` read afresh
   * a call (its logs from R2), the rest `unread`. Never for an account hidden or banned: its places wait to be shown.
   */
  private async judgeUnplayable(id: string, now: number, reads: number): Promise<{ pass: boolean; why: string; read?: boolean; unread?: boolean; kept?: boolean }> {
    const kept = this.sql.exec<{ pass: number; why: string }>('SELECT pass, why FROM gear_unplayable WHERE run = ?', id).toArray()[0];
    if (kept) return { pass: kept.pass === 1, why: kept.why, kept: true };
    const run = this.run(id);
    if (!run) return { pass: false, why: 'its run not found' };
    if (this.shut()) return { pass: false, why: 'its account hidden or banned' };
    if (reads <= 0) return { pass: false, why: 'not read yet: a later call decides it', unread: true };
    // Ticketed since its held re-draft is noted (runs.ts redraft_held, HOR-9367), an honest page's re-draft is always
    // played (tools/replay/redraft.ts): unplayable, its log doesn't make it (one opened and never closed, a start that
    // owed one and logged none), which a modified page can do on purpose to dodge the replay, so it's hard. Only the
    // runs from before (NULL), said unplayable before anyone could aim at this read, are read on their evidence.
    const ticketedAfter = typeof (run as { redraft_held?: unknown }).redraft_held === 'string';
    // Not noted and ticketed since the read was written (UNPLAYABLE_READ_BEFORE): neither read nor hard, it waits as before.
    if (!ticketedAfter && run.started >= UNPLAYABLE_READ_BEFORE) return { pass: false, why: 'ticketed after the read was written, before the deploy noted its held re-draft: it waits for a moderator, as before' };
    // Noted, it's hard only where its replay saw a dodge (ReplayVerdict.redraftDodge: her start's re-draft left open or
    // broken by another action, which no honest page logs); any other cause (an old replay box, a start no replay reads
    // right) waits for a moderator as before, never held for good on our own doubt (its review's point).
    if (ticketedAfter && !this.unplayableDodge(id)) return { pass: false, why: "its replay saw no dodge, and no replay played it: it waits for a moderator, as before" };
    const notes = this.sql.exec<{ unpressed: string | null; running: string | null; quick: string | null }>('SELECT unpressed, running, quick FROM runs WHERE id = ?', id).toArray()[0];
    const outside = notes && (notes.unpressed ? 'save actions with no press' : notes.running ? 'gear screens pressed with the world running' : notes.quick ? 'gear screens opened for a blink again and again' : null);
    const decided = ticketedAfter
      ? { pass: false, why: "its start's logged re-draft left open or broken by another action, which no honest page logs (HOR-9367)" }
      : outside
      ? { pass: false, why: `an outside script seen in it (HOR-8849: ${outside})` }
      : softRefusal(await this.refusedFacts(run, [{ v: { parted: { act: 1, tick: 0, why: 'its start re-drafts her, which no replay plays' }, agreed: [], gold: 0, xp: 0 } as unknown as ReplayVerdict }]));
    const why = decided.pass ? 'no replay plays its start (a re-draft): no cheat sign, and its gains within honest play' : decided.why;
    // Logged first (a D1 that fails leaves nothing kept, and the next call decides it again), then kept.
    if (decided.pass) await this.flag('chain-pass', id, `run ${id}, its start a re-draft no replay plays: ${why}. Its items count; the places wearing them no longer wait on it (HOR-9367).`, now);
    this.sql.exec('INSERT OR IGNORE INTO gear_unplayable (run, pass, why, at) VALUES (?, ?, ?, ?)', id, decided.pass ? 1 : 0, why, now);
    return { pass: decided.pass, why, read: true, kept: true };
  }

  /**
   * The one-off pass over gear runs no replay plays (HOR-9399; `online:mod -- redraft-release`): each job left as `error`
   * for its start's re-draft (`unplayable: 'redraft'`) that a place still holds, released again (`release`), so each place
   * holding it reads that run as HOR-9367 does (`releaseStep`): read hard, a row on its board before its replay comes off;
   * otherwise `settleRun` settles it, its items counting where the read passes. For two sets nothing else reaches: the
   * verdicts a server without HOR-9367 applied with no `release` after them (live, 13 Dec from 15:21 UTC, 4ce7e9767), and
   * the rows shown before HOR-9367 went live (12 Dec), whose gear run errored before and nothing read again. A kept read on
   * a run with a job done since (`laterDone`) is forgotten before the release, as a done verdict forgets it. A dry run, its
   * counts alone, or `apply`. Never a replay asked; safe to run again (`release` keeps one `releases_due` row a job, and
   * `releaseStep` reads each place as it stands). A hidden or banned account's places wait for it to be shown (`shut`).
   */
  async redraftRelease(apply: boolean, now: number): Promise<RedraftReleased> {
    const jobs = this.sql
      .exec<{ id: string; run: string; verdict: string | null }>(
        "SELECT id, run, verdict FROM replay_jobs WHERE state = 'error' AND verdict IS NOT NULL AND EXISTS (SELECT 1 FROM replay_holds h WHERE h.job = replay_jobs.id)",
      )
      .toArray()
      .filter((j) => (readJsonText(j.verdict) as { unplayable?: unknown } | null)?.unplayable === 'redraft');
    const ids = JSON.stringify(jobs.map((j) => j.id));
    const runs = [...new Set(jobs.map((j) => j.run))];
    const out: RedraftReleased = { jobs: jobs.length, runs: runs.length, checking: 0, accepted: 0, otherPlaces: 0, before: 0, after: 0, passed: 0, hard: 0, unread: 0, laterDone: 0, due: 0, shut: this.shut(), applied: false };
    for (const row of this.sql
      .exec<{ proof: string | null; n: number }>('SELECT r.proof, COUNT(DISTINCT h.run) AS n FROM replay_holds h JOIN runs r ON r.id = h.run WHERE h.job IN (SELECT value FROM json_each(?)) GROUP BY r.proof', ids)
      .toArray()) {
      if (row.proof === 'checking') out.checking += row.n;
      else if (row.proof === 'accepted') out.accepted += row.n;
      else out.otherPlaces += row.n;
    }
    for (const id of runs) {
      const run = this.run(id);
      if (run && run.started < UNPLAYABLE_READ_BEFORE) out.before++;
      else out.after++;
      const kept = this.sql.exec<{ pass: number }>('SELECT pass FROM gear_unplayable WHERE run = ?', id).toArray()[0];
      if (!kept) out.unread++;
      else if (kept.pass === 1) out.passed++;
      else out.hard++;
      // A run with a job proven or refused since (`done`) is decided by that verdict, not by its read: counted, so a kept
      // read that outlived one (a server without HOR-9367 never forgot it: `forgetUnplayable`) shows before any apply.
      if (kept && this.sql.exec("SELECT 1 FROM replay_jobs WHERE run = ? AND state = 'done' LIMIT 1", id).toArray().length) out.laterDone++;
    }
    out.due = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM releases_due WHERE job IN (SELECT value FROM json_each(?))', ids).one().n;
    if (apply && !out.shut) {
      // A kept read a job done since outlived (no `forgetUnplayable` before HOR-9367) is forgotten first, as a done
      // verdict forgets it now: the run is decided by that verdict, never by a stale read hard.
      for (const id of runs) if (this.sql.exec("SELECT 1 FROM replay_jobs WHERE run = ? AND state = 'done' LIMIT 1", id).toArray().length) this.forgetUnplayable(id);
      for (const job of jobs) await this.release(job.id, now);
      out.applied = true;
    }
    return out;
  }

  /**
   * The one-off pass over places held before the split (HOR-9072; `online:mod -- rechain`): each place waiting on its
   * chain, its refused runs decided as `judgeSoft` would, and what that frees, as `settleRun` would settle it. A place
   * `release`d: its own acts proven, no job it waits on queued or erred, every hold on a refused run let go (`holdStands`:
   * a soft one whose replay made the gear her record shows), its chain whole with every soft one out; `wait`: replays
   * still to come, or a refused run not read yet; `stuck`: a hard one still holds it. A hidden or banned account's places
   * settle once it's shown again (`shut`): none here. Bounded a call (`most`): the account's unproven runs read once,
   * RECHAIN_RUNS_MOST of them (a place past them waits for the next call), and RECHAIN_READS_MOST refused runs read
   * afresh (`unread`, the rest). With `apply`, the decisions written and logged, and her places settled again as any
   * proof settles them (`settleChains`: a few a call, the next calls and the alarm the rest). Reads the object's own
   * tables, and each refused run's logs once.
   */
  async rechain(apply: boolean, now: number, most = { runs: RECHAIN_RUNS_MOST, reads: RECHAIN_READS_MOST }): Promise<{ places: number; release: number; wait: number; stuck: number; shut: boolean; unread: number; passes: { run: string; why: string; refusal: string }[]; holds: { run: string; why: string; refusal: string }[] }> {
    const places = this.sql
      .exec<{ id: string }>("SELECT r.id FROM replay_chains c JOIN runs r ON r.id = c.run WHERE r.proof = 'checking' ORDER BY r.started")
      .toArray()
      .map((p) => this.run(p.id))
      .filter((p): p is ReplayRun => !!p);
    const shut = this.shut();
    const empty = { places: places.length, release: 0, wait: 0, stuck: 0, shut, unread: 0, passes: [], holds: [] };
    if (!places.length) return empty;
    if (shut) return { ...empty, wait: places.length };
    // Every unproven run before her last place, read once: each place's chain is those begun before it.
    const latest = places[places.length - 1];
    const runs = chainOf(this.sql, latest.started + 1, '', most.runs);
    const read = runs.length < most.runs ? Infinity : runs[runs.length - 1].started;
    const holding = new Map(places.map((p) => [p.id, this.holdsOf(p)]));
    // The refused runs in their chains or held on, oldest first, each decided once; past RECHAIN_READS_MOST read afresh, unread.
    const refused = [...new Set([...runs.filter(blocks).map((g) => g.id), ...[...holding.values()].flat().filter((h) => h.of && this.refusedRun(h.of)).map((h) => h.of!)])];
    const decided = new Map<string, { pass: boolean; why: string; refusal: string; kept?: boolean }>();
    let fresh = 0;
    let unread = 0;
    for (const id of refused) {
      if (fresh >= most.reads && !this.sql.exec('SELECT 1 FROM chain_soft WHERE run = ?', id).toArray().length) {
        unread++;
        continue;
      }
      const one = (await this.judgeSoft([id], now, apply)).get(id);
      if (!one) continue;
      if (one.kept === undefined) fresh++;
      decided.set(id, one);
    }
    // Each refused run as it stands: passed, hard, or not decided yet (unread, its refusal not followed up). A run that
    // blocks unrefused (its logs swept) is hard.
    const stand = (id: string): 'pass' | 'hard' | 'unread' => {
      const d = decided.get(id);
      if (!d) return this.refusedRun(id) ? 'unread' : 'hard';
      return d.pass ? 'pass' : d.kept === false ? 'unread' : 'hard';
    };
    let release = 0;
    let wait = 0;
    let stuck = 0;
    for (const place of places) {
      const left = runs.filter((g) => g.id !== place.id && g.started < place.started && !(blocks(g) && stand(g.id) === 'pass'));
      // A hold on a refused run stands where it's hard or not decided, or her gear has a piece its replay never made.
      const holds = (holding.get(place.id) ?? []).map((h) => (!h.of || !this.refusedRun(h.of) ? 'wait' : stand(h.of) === 'pass' ? (this.gearUnmadeFrom(place, h.of, now) ? 'hard' : 'free') : stand(h.of)));
      if (left.some((g) => blocks(g) && stand(g.id) === 'hard') || holds.includes('hard')) stuck++;
      else if (left.length || holds.some((h) => h !== 'free') || place.started > read || !this.ownProven(place)) wait++;
      else release++;
    }
    const list = (pass: boolean) => [...decided].filter(([, d]) => d.pass === pass && d.kept !== false).map(([run, d]) => ({ run, why: d.why, refusal: d.refusal }));
    if (apply) {
      const first = [...decided].filter(([, d]) => d.pass).map(([run]) => this.run(run)).filter((r): r is ReplayRun => !!r).sort((a, b) => a.started - b.started)[0];
      if (first) await this.settleChains(first, now);
    }
    return { places: places.length, release, wait, stuck, shut, unread, passes: list(true), holds: list(false) };
  }

  /** Whether every act of place `run` is proven (`settleRun`'s first wait). */
  private ownProven(run: ReplayRun): boolean {
    for (let act = 1; act <= Math.max(run.acts, 1); act++) if (!this.proven(run.id, act)) return false;
    return true;
  }

  /**
   * The jobs place `run` is held on that hold it still (`settleRun`): one queued or erred whose run isn't proven, or one
   * whose run was refused, each with that run (`of`). Never one behind the account's proven point (HOR-7858).
   */
  private holdsOf(run: ReplayRun): { job: string; why: string | null; of: string | null }[] {
    return this.sql
      .exec<{ job: string; why: string | null; of: string | null }>(
        `SELECT h.job, h.why, j.run AS of FROM replay_holds h JOIN replay_jobs j ON j.id = h.job LEFT JOIN runs r ON r.id = j.run WHERE h.run = ? AND (r.id IS NULL OR r.started > ?) AND (
           (j.state IN ('queued', 'error') AND r.proof IS NOT 'proven')
           OR r.proof = 'refused'
           OR EXISTS (SELECT 1 FROM act_proofs p WHERE p.run = j.run AND +p.state = 'refused'))`,
        run.id,
        chainStart(this.sql),
      )
      .toArray();
  }

  /**
   * The hourly sweep's (replayer.ts sweepReplays): a clear, or a run of The Siege on its own board (`wouldSiege`,
   * HOR-8155), that didn't place as it ended and that nothing replays, which would place now (a run above it hidden,
   * refused or banned since). Queued as a placing run, its row "being checked".
   * With the proven chain on (HOR-7772), also a clear proven on its own (the sample, a climb) whose chain isn't whole,
   * shown unchecked meanwhile (boardRows.ts publishRun): the account's chain asked for before it counts.
   */
  async placeLater(id: string, now: number, rng: () => number = random): Promise<boolean> {
    const run = this.run(id);
    if (!run || run.locked || run.ended === null || logsGone(run.archived)) return false;
    // A hidden or banned account's clear that places now is on its board at once with no replay, as its places are as
    // they end (HOR-8434, `acceptShut`).
    if (this.shut()) {
      if (run.proof !== null || !(await this.standing(run, await replayDials(this.host.env, now), now))) return false;
      await this.acceptShut(run, now);
      await this.publish(id, null, now);
      return true;
    }
    const dials = await replayDials(this.host.env, now);
    const unwhole = run.proof === 'proven' && dials.chainRuns > 0 && !this.chained(run.id) && chainOf(this.sql, run.started, run.id, 1).length > 0;
    // A place on its board before its replay (HOR-8399) that is a headline place now: replayed whole before it shows again.
    const promoted = run.proof === 'accepted' && !!dials.headline && (await this.headlinePlace(run, dials, now));
    if (run.proof !== null && !unwhole && !promoted) return false;
    if ((await this.wouldPlace(run)) === null && (await this.wouldSiege(run, dials)) === null) return false;
    const standing = this.laterIfRefused(await this.standing(run, dials, now), dials, now);
    if (!standing) return false;
    // An unchecked clear that places now, outside the headline set: on its board now, audited by chance.
    if (run.proof === null && dials.headline && !(await this.headlinePlace(run, dials, now))) {
      await this.accept(run, dials, now, rng);
      return true;
    }
    if (unwhole || promoted) this.sql.exec("UPDATE runs SET proof = 'checking' WHERE id = ?", run.id);
    await this.placing(run, standing, dials, now, rng);
    // Its acts proven already, nothing of its own is asked: settled now where its chain is whole, else as it's proven.
    if (unwhole) await this.settleRun(this.run(id) ?? run, now);
    await publishRun(this.host, id, now);
    return true;
  }

  /** Whether a run's place waits on its chain (HOR-7772). */
  private chained(id: string): boolean {
    return this.sql.exec('SELECT 1 FROM replay_chains WHERE run = ?', id).toArray().length > 0;
  }

  /** Whether a run nothing else picked is in the random sample (by trust; the environment can set it for a test). */
  private sampled(dials: ReplayDials, rng: () => number) {
    const forced = this.host.env.REPLAY_SAMPLE;
    if (forced === 'all') return true;
    if (forced === 'none') return false;
    const m = this.marks();
    const rate = forced && Number.isFinite(Number(forced)) ? Number(forced) : sampleRate(m.proven, m.flags + m.refused, dials);
    return rng() < rate;
  }

  /** Every claim of items `ids` (`logItems.ts`, HOR-8536, HOR-9265): each id's runs and acts, its run's proof and gap. */
  private claimsOf(ids: Iterable<string>): Map<string, Claim[]> {
    return claimsOf(this.sql, ids);
  }

  /**
   * The acts behind the gear the placing hero's board record shows (`boardGearIds`), unless proven (the design §6.2):
   * one job a run, up to the deepest of its acts her gear came in (a difficulty run's act N plays the acts before it
   * through, so it proves them).
   */
  private async wornItems(run: ReplayRun, now: number, row: number) {
    const { save } = this.host.load(now);
    const deepest = new Map<string, number>();
    const gear = boardGearIds(save, run.cls);
    const claims = this.claimsOf(gear);
    for (const id of gear) {
      // Every act an item of this id came in, not its first alone (HOR-7460): a proven item sold or dropped, and a
      // forged one brought in by a later run under its id, would otherwise pass as the proven one.
      // Never one a gap brought (HOR-8536): no replay plays it, so it stays unproven and the place waits on nothing.
      const origins = (claims.get(id) ?? []).filter((c) => c.gapped === 0);
      // Nor one a gear run no replay plays brought, read and passed (HOR-9367, `judgeUnplayable`): its items count.
      for (const origin of origins) {
        if (origin.run === run.id || this.proven(origin.run, origin.act) || this.unplayablePassed(origin.run)) continue;
        deepest.set(origin.run, Math.max(deepest.get(origin.run) ?? 0, origin.act));
      }
    }
    // The placing run waits for each (HOR-7484), as for a new placing hero's backlog: it ranks once the acts behind
    // her gear are proven too, never on its own replay alone while a forged piece's waits behind it.
    for (const [id, act] of deepest) {
      const from = this.run(id);
      const job = from ? await this.queue(from, act, false, 'item', holdPriority(REASONS.item, row), now) : null;
      // The gear's hold, whatever asked the same job first (its chain, the same run up to the same act): kept as the gear's.
      // Written only where it isn't already the gear's (HOR-8536: a row each run's end, the same).
      if (job) this.sql.exec("INSERT INTO replay_holds (run, job, why) VALUES (?, ?, 'item') ON CONFLICT (run, job) DO UPDATE SET why = 'item' WHERE why IS NOT 'item'", run.id, job);
    }
  }

  /**
   * A sample of the placing hero's other acts not yet proven (the design §6.3): `heroActs` at first, fewer as her acts
   * are proven (replayRules.ts heroSample), less those of hers already waiting. Each an act at random, its job of the
   * run up to it.
   */
  private async heroSample(run: ReplayRun, dials: ReplayDials, now: number, rng: () => number) {
    const proven = this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM act_proofs p JOIN runs r ON r.id = p.run WHERE r.cls = ? AND +p.state = 'proven'", run.cls).one().n;
    const waiting = this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM replay_jobs j JOIN runs r ON r.id = j.run WHERE r.cls = ? AND j.state = 'queued' AND j.reason = 'hero'", run.cls).one().n;
    let left = heroSample(dials.heroActs, proven, waiting);
    if (!left) return;
    const acts: { run: string; act: number }[] = [];
    // Hardcore's hero is this life's: her class's runs since its last death.
    const since = this.host.mode === 'hardcore' ? this.sql.exec<{ t: number | null }>("SELECT MAX(ended) AS t FROM runs WHERE cls = ? AND (reason = 'death' OR replay = 'died') AND id != ?", run.cls, run.id).one().t ?? 0 : 0;
    // Never a gap's (HOR-8536): no replay plays it, and none is asked for it.
    const others = this.sql.exec<{ id: string; acts: number }>("SELECT id, acts FROM runs WHERE cls = ? AND id != ? AND state = 'ended' AND batches > 0 AND locked = 0 AND gapped = 0 AND started > ?", run.cls, run.id, since).toArray();
    for (const other of others) for (let act = 1; act <= Math.max(other.acts, 1); act++) if (!this.decided(other.id, act)) acts.push({ run: other.id, act });
    while (left > 0 && acts.length) {
      const [pick] = acts.splice(Math.floor(rng() * acts.length), 1);
      const other = this.run(pick.run);
      if (!other || this.proven(pick.run, pick.act)) continue;
      // Already waiting for this act or one past it: it'll be proven with that job.
      const known = this.sql.exec("SELECT 1 FROM replay_jobs WHERE run = ? AND up_to >= ? AND tail = 0 AND state = 'queued'", pick.run, pick.act).toArray().length;
      if (known) continue;
      await this.queue(other, pick.act, false, 'hero', REASONS.hero, now);
      left--;
    }
  }

  /** Whether an act is proven or refused already. */
  private decided(run: string, act: number) {
    return this.sql.exec('SELECT 1 FROM act_proofs WHERE run = ? AND act = ?', run, act).toArray().length > 0;
  }

  private proven(run: string, act: number) {
    return this.sql.exec("SELECT 1 FROM act_proofs WHERE run = ? AND act = ? AND +state = 'proven'", run, act).toArray().length > 0;
  }

  /**
   * A run's facts as it ends (HOR-8414), for calibrating the plausibility checks on proven runs (D1's `run_facts`,
   * migration 0024): what the server measured (its world and real minutes, the gains its batches brought, its tier,
   * class, level and Magic Find, its deaths and boss's fall, tier 2's flags) and two numbers the page says alone (its
   * last check's kills, a clear's damage dealt). Nothing judges a run by them yet. Never in the run's way: a write that
   * fails is logged and the run ends as ever.
   */
  private async recordFacts(run: ReplayRun, now: number) {
    try {
      const row = this.sql.exec<{ stats: string; flags: string }>('SELECT stats, flags FROM run_stats WHERE run = ?', run.id).one();
      const stats = JSON.parse(row.stats) as Partial<RunStats>;
      const flags = row.flags;
      const { save } = this.host.load(now);
      const level = this.rulesNow().heroStanding(save, run.cls)?.level ?? null;
      const own = this.sql.exec<{ essences: string | null; integrity: string | null; unpressed: string | null; running: string | null; quick: string | null }>('SELECT essences, integrity, unpressed, running, quick FROM runs WHERE id = ?', run.id).toArray()[0];
      // The start's integrity note (integrity.ts), kept here only where it says something (a patched app.asar, a page
      // script), for `online-mod integrity`: a signal for a moderator, which nothing judges a run by. Its batches' saves
      // from an outside script, gear presses with the world running and blink screens (HOR-8849, unpressed.ts) go in as
      // page names.
      const noted = integrityWithSigns(own?.integrity, readKept(own?.unpressed), readRunning(own?.running), readQuick(own?.quick));
      const integrity = noteworthy(noted) ? noted : null;
      const essences = (() => {
        try {
          const kept = own?.essences ?? null;
          const most = (JSON.parse(kept ?? 'null') as { most?: Record<string, number> } | null)?.most ?? {};
          return Object.values(most).reduce((n, v) => n + (Number(v) || 0), 0);
        } catch {
          return null;
        }
      })();
      const deaths = this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM events_all WHERE run = ? AND kind = 'death'", run.id).one().n;
      const fall = this.sql.exec<{ tick: number | null }>("SELECT MIN(tick) AS tick FROM events_all WHERE run = ? AND kind = 'boss' AND json_extract(data, '$.last') = 1", run.id).one().tick;
      const check = this.sql.exec<{ checked: string }>('SELECT checked FROM turns_all WHERE run = ? AND tail = 0 AND checked IS NOT NULL ORDER BY n DESC LIMIT 1', run.id).toArray()[0];
      const kills = check ? ((JSON.parse(check.checked) as { seen?: { kills?: unknown } }).seen?.kills ?? null) : null;
      const kept = this.sql.exec<{ record: string }>('SELECT record FROM run_records WHERE run = ?', run.id).toArray()[0];
      const damage = kept ? ((JSON.parse(readRecord(this.sql, kept.record)) as { pace?: { damage?: unknown } }).pace?.damage ?? null) : null;
      const ended = Number(run.ended ?? now);
      await this.host.env.DB.prepare(
        `INSERT OR REPLACE INTO run_facts (run, account, mode, class, kind, difficulty, tier, ended, reason, minutes, real_minutes, level, magic_find, gold, xp, items, rares, essences, deaths, fall_seconds, kills, damage, flags, proof, integrity)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, NULL, ?24)`,
      )
        .bind(
          run.id, this.host.account.id, this.host.mode, run.cls, run.kind, run.difficulty, run.tier, ended, run.reason ?? null,
          stats.minutes ?? run.ticks / TICKS_A_SECOND / 60, (ended - run.started) / 60_000, level, this.rulesNow().magicFind(save, run.cls),
          Math.round(run.gold), run.xp, run.items, stats.rare ?? null, essences, deaths, fall === null ? null : fall / TICKS_A_SECOND,
          typeof kills === 'number' && Number.isFinite(kills) ? Math.round(kills) : null, typeof damage === 'number' && Number.isFinite(damage) ? damage : null, flags, integrity,
        )
        .run();
    } catch (error) {
      console.error(`[replays] run ${run.id}'s facts unwritten: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** A run's facts' proof once its replay judges it (HOR-8414): proven or refused. Never in the verdict's way. */
  private async factsProof(id: string) {
    const proof = this.run(id)?.proof ?? null;
    if (proof !== 'proven' && proof !== 'refused') return;
    try {
      await this.host.env.DB.prepare('UPDATE run_facts SET proof = ?1 WHERE run = ?2').bind(proof, id).run();
    } catch (error) {
      console.error(`[replays] run ${id}'s facts' proof unwritten: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Tier 2 (the design §7): the run's statistics against the server's thresholds; the flags it raised. A flagged run is
   * logged for a moderator (`flag`), and the account hidden for one once it's been flagged on `flag-days` days (UTC:
   * a day's flags count once, so a long session flagging each run past its 16th hour is one, HOR-7468). Its run still
   * ranks once its replay proves it: a flag never holds a placing run back.
   */
  async runStats(run: ReplayRun, now: number, dials: ReplayDials): Promise<string[]> {
    const rows = this.sql.exec<TurnRow>('SELECT * FROM turns_all WHERE run = ? AND tail = 0 ORDER BY n', run.id).toArray();
    const actions: number[] = [];
    const hands: HandsBatch[] = [];
    for (const row of rows) {
      if (!row.ticks) continue;
      let bytes: Uint8Array | null = null;
      try {
        bytes = fromBase64(row.turns);
        for (const t of actionTicks(bytes, row.ticks)) actions.push(row.from_tick + t);
      } catch {
        // Turns that don't read are the replay's to refuse; the statistics go without them.
      }
      hands.push({ act: row.act, from: row.from_tick, count: row.ticks, bytes });
    }
    const minutes = run.ticks / TICKS_A_SECOND / 60;
    const beat = rhythm(actions, run.ticks);
    const lucky = this.sql
      .exec<{ id: string }>('SELECT DISTINCT id FROM items_all WHERE run = ?', run.id)
      .toArray().length;
    const { save } = this.host.load(now);
    // Luck (HOR-8158): a Terror tier's finds against what a whole tier drops (its monsters are counted, so a faster hero
    // finds no more in all, only sooner), each rare one its batches claimed, sold since or kept: what her bag kept is
    // capped by its 40 cells, below a tier's drops, so a doubled drop would never show. Any other run's kept, a minute.
    const magicFind = this.rulesNow().magicFind(save, run.cls);
    // TIER_RARES was measured before a deep tier's added monsters (HOR-8136 part 3): past tier 100 its drops grow with them.
    // A run of The Siege is read as any run outside Terror, flagging nothing (HOR-9071, the owner's "ok" to option 3 on
    // 3 Dec): its ticket names a Terror tier, but it drops as a horde does, past a whole tier's table, so honest runs
    // were flagged; read so till The Siege's own odds are measured.
    const tierMean = run.tier !== null && !this.isSiegeRun(run) ? tierRares(run.tier, magicFind) * tierCountShare(run.tier) : null;
    const rare = tierMean !== null ? this.claimedRare(run.id) : this.rareItems(save, run.id);
    // The account's play in the last day: its runs' world time, back to the last hour without one.
    const day = this.sql.exec<{ started: number; ended: number | null }>('SELECT started, ended FROM runs WHERE started > ? ORDER BY started DESC', now - 86_400_000).toArray();
    let session = 0;
    let since = now;
    for (const r of day) {
      if (since - (r.ended ?? now) > 3_600_000) break;
      session += (r.ended ?? now) - r.started;
      since = r.started;
    }
    const per = (n: number) => (minutes > 0 ? n / minutes : 0);
    const stats: RunStats = {
      minutes,
      inputs: beat.perMinute,
      regularity: beat.regularity,
      fastest: beat.fastest,
      gold: per(run.gold),
      xp: per(run.xp),
      items: per(lucky),
      luck: tierMean !== null ? rare / tierMean : minutes > 0 ? per(rare) / rareAMinute(run.difficulty, magicFind) : 0,
      rare,
      tierRares: tierMean,
      session: session / 3_600_000,
    };
    const minutesCap = Math.max(minutes, 1);
    const cap = this.gainsCap(run, minutesCap, save);
    const flags = minutes >= 1 ? flagsOf(stats, { gold: cap.gold / minutesCap, xp: cap.xp / minutesCap, items: cap.items / minutesCap }) : [];
    this.sql.exec('INSERT OR REPLACE INTO run_stats (run, stats, flags, at) VALUES (?, ?, ?, ?)', run.id, JSON.stringify(stats), JSON.stringify(flags), now);
    // After the row that says its statistics were read (`ended`), so an end cut short here never notes it twice.
    await this.noteScripted(run, hands, now);
    if (flags.length) {
      this.marks();
      this.sql.exec('UPDATE marks SET flags = flags + 1, at = ? WHERE one = 1', now);
      this.sql.exec('INSERT INTO flag_days (day, flags) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET flags = flags + 1', dayOf(now));
      await this.flag('flag', run.id, flags.join(', '), now);
      // The days since it last hid the account: a moderator who gave it back has seen those.
      const days = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM flag_days WHERE seen = 0').one().n;
      if (reached(days, dials.flagDays)) {
        await this.hide(`flagged on ${days} days (flag-days ${dials.flagDays}): ${flags.join(', ')}`, now);
        this.sql.exec('UPDATE flag_days SET seen = 1');
      }
    }
    return flags;
  }

  /**
   * The most a run may gain in all over `minutes` (runLimits.ts gainsMost), its gold, experience and items, as tier 2
   * reads its statistics against them (`runStats`) and a soft refusal is bounded by them (HOR-9072, `judgeSoft`).
   */
  private gainsCap(run: ReplayRun, minutes: number, save?: GameSave | null): { gold: number; xp: number; items: number } {
    // By the deepest difficulty it reached, as its batches were (runLimits.ts reachedDifficulty, HOR-7709): held to its
    // ticket's, a run on past Baal was flagged for the experience Nightmare's and Hell's acts give.
    const bosses = this.lastBosses(run.id);
    // Its gold by the account's deepest tier where that's deeper, as its batches held it (HOR-8931, HOR-9217, HOR-9725, runLimits.ts goldTier).
    const most = gainsMost(reachedDifficulty(run.difficulty, bosses), run.tier, minutes, run.acts, goldTier(run.tier, save ? this.rulesNow().deepTier(save) : 0));
    // A Terror tier's boss pays its gold in one pile as he falls (HOR-8179, the Pit), which its batches hold to his own
    // bound (runs.ts, runLimits.ts pitGoldMost): a tier run whose boss fell is read against that, never the flood's.
    const gold = run.tier !== null && bosses > 0 ? Math.max(most.gold, pitGoldMost(run.tier, this.rulesNow().pitItemsMost(run.tier))) : most.gold;
    return { gold, xp: most.xp, items: most.items };
  }

  /** The last bosses run `id` felled (a `boss` event with `last`): each takes it on past Baal (runLimits.ts reachedDifficulty). */
  private lastBosses(id: string): number {
    return this.sql
      .exec<{ data: string | null }>("SELECT data FROM events_all WHERE run = ? AND kind = 'boss'", id)
      .toArray()
      .filter((e) => {
        try {
          return e.data !== null && (JSON.parse(e.data) as { last?: unknown }).last === true;
        } catch {
          return false;
        }
      }).length;
  }

  /** The rare and better items run `run`'s batches claimed (HOR-8158), each once, as each batch held it. */
  private claimedRare(run: string) {
    const lucky = [...LUCKY];
    return this.sql.exec<{ n: number }>(`SELECT COUNT(DISTINCT id) AS n FROM items_all WHERE run = ? AND rarity IN (${lucky.map(() => '?').join(', ')})`, run, ...lucky).one().n;
  }

  /** The rare and better items run `run` claimed that the save still holds, as it holds them. */
  private rareItems(save: GameSave, run: string) {
    const ids = new Set(this.sql.exec<{ id: string }>('SELECT DISTINCT id FROM items_all WHERE run = ?', run).toArray().map((r) => r.id));
    let n = 0;
    const walk = (v: unknown) => {
      if (Array.isArray(v)) return v.forEach(walk);
      if (!v || typeof v !== 'object') return;
      const item = v as { id?: unknown; rarity?: unknown };
      if (typeof item.id === 'string' && ids.has(item.id) && typeof item.rarity === 'string' && LUCKY.has(item.rarity)) {
        n++;
        ids.delete(item.id);
      }
      for (const x of Object.values(v)) walk(x);
    };
    walk(save);
    return n;
  }

  /**
   * The run's logs into R2, out of the object's storage, and the sweep told when they'd come due if they're the oldest
   * there (D1's log_sweeps, at most one write an account and mode while it has any). Where there's no bucket (live,
   * until it's made) they stay.
   */
  private async archive(run: ReplayRun, now: number) {
    const bucket = this.host.env.RUNS;
    if (!bucket || run.archived) return;
    const start = readText(this.sql, `start:${run.id}`, this.sql.exec<{ start_save: string }>('SELECT start_save FROM runs WHERE id = ?', run.id).one().start_save);
    const archive: Archive = {
      run: run.id,
      start,
      acts: this.sql.exec<{ act: number; seed: number }>('SELECT act, seed FROM acts_all WHERE run = ? ORDER BY act', run.id).toArray(),
      batches: this.sql.exec<TurnRow>('SELECT n, tail, act, from_tick, ticks, sum, log, turns, gold, xp, reach, marks, checked FROM turns_all WHERE run = ? AND tail = 0 ORDER BY n', run.id).toArray(),
      actions: this.actions(run.id),
    };
    // Gzipped (HOR-9552, logStore.ts): every reader takes these and the plain ones put before.
    await bucket.put(logKey(this.host.account.id, this.host.mode, run.id), await gzipJson(archive), { httpMetadata: { contentType: GZIP_TYPE } });
    this.sql.exec("UPDATE runs SET archived = 1, start_save = '' WHERE id = ?", run.id);
    dropPieces(this.sql, `start:${run.id}`);
    this.sql.exec('DELETE FROM run_turns WHERE run = ? AND tail = 0', run.id);
    // Its batches written together (HOR-8536) go too; what they brought (items, events, stacks, acts) stays, as those
    // tables' rows do.
    for (const row of this.sql.exec<{ n: number; data: string }>('SELECT n, data FROM run_log WHERE run = ?', run.id).toArray()) {
      const data = JSON.parse(row.data) as Record<string, unknown[]>;
      if (!data.batches?.length && !data.actions?.length && !data.actionItems?.length) continue;
      // Its save actions go too, as run_actions' and run_action_items' rows do (in the archive above).
      const kept: Record<string, unknown[]> = { ...data, batches: [], actions: [], actionItems: [] };
      if (['items', 'events', 'stacks', 'acts'].some((k) => (kept[k]?.length ?? 0) > 0)) this.sql.exec('UPDATE run_log SET data = ? WHERE run = ? AND n = ?', JSON.stringify(kept), run.id, row.n);
      else this.sql.exec('DELETE FROM run_log WHERE run = ? AND n = ?', run.id, row.n);
    }
    this.sql.exec('DELETE FROM run_actions WHERE run = ?', run.id);
    this.sql.exec('DELETE FROM run_action_items WHERE run = ?', run.id);
    // Its logs come due 30 days on, unproven and never placed (HOR-9552); a refused one's, 90 (`sweepLogs`).
    await this.logsDueBy((run.ended ?? now) + LOGS_UNPROVEN_MS);
  }

  // ——— The sweep of old logs (HOR-7469) ———

  /** When this object's oldest unproven logs in R2 come due, or null with none. */
  private logsDue(): number | null {
    return this.sql.exec<{ due: number | null }>('SELECT due FROM log_sweep').toArray()[0]?.due ?? null;
  }

  /** The due time here and in D1's log_sweeps, which the hourly cron reads (index.ts hourly); null takes it away. */
  private async setLogsDue(due: number | null) {
    this.sql.exec('INSERT INTO log_sweep (one, due) VALUES (1, ?) ON CONFLICT (one) DO UPDATE SET due = excluded.due', due);
    const db = this.host.env.DB;
    if (due === null) await db.prepare('DELETE FROM log_sweeps WHERE account = ?1 AND mode = ?2').bind(this.host.account.id, this.host.mode).run();
    else {
      await db.prepare('INSERT INTO log_sweeps (account, mode, due) VALUES (?1, ?2, ?3) ON CONFLICT (account, mode) DO UPDATE SET due = excluded.due')
        .bind(this.host.account.id, this.host.mode, due)
        .run();
    }
  }

  /**
   * A refused run's logs deleted from R2 LOGS_KEPT_MS after it ended: its refusal stands without them, and a moderator's
   * `replay-run` has them till then. An unproven run's logs go LOGS_UNPROVEN_MS after it ended where it never placed
   * (the owner, 19 Dec, HOR-9552: "30 days"; `expiring`), marked LOGS_EXPIRED and settled for the proven chain (chain.ts):
   * HOR-7469's 90 days for every unproven run, which HOR-7772 undid, left an honest account's later places "being checked"
   * for good behind a gap no replay could fill; an expired run is no gap. Any other unproven run's stay till it's proven
   * (the background proves them oldest first, `background`), and a proven run's logs go then (`settleRun`). Never a locked
   * Hardcore hero's run, nor a run with a replay waiting. Each swept or expired run asks for no replay again, and its
   * board row is marked (`logs_gone`), so the hourly sweep of clears that would place passes it by. At most `most`
   * expire a pass (EXPIRE_MOST; EXPIRE_AT_END as a run ends): a pass that left some comes back EXPIRE_AGAIN_MS on, by the
   * hourly cron. The next due time otherwise: the soonest of the oldest refused one's, the oldest unproven one's, a late
   * tail's, and at least LOGS_AGAIN_MS on. Answers how many runs it swept. Its cost: an R2 delete a log
   * (free), a few reads of the account's runs and a D1 write.
   */
  async sweepLogs(now: number, most = EXPIRE_MOST): Promise<number> {
    const bucket = this.host.env.RUNS;
    const old = bucket
      ? this.sql.exec<{ id: string }>(
          `SELECT id FROM runs WHERE archived = 1 AND proof = 'refused' AND state = 'ended' AND locked = 0 AND ended <= ?
           AND NOT EXISTS (SELECT 1 FROM replay_jobs j WHERE j.run = runs.id AND j.state = 'queued') ORDER BY ended`,
          now - LOGS_KEPT_MS,
        ).toArray()
      : [];
    const swept: string[] = [];
    for (const run of old) {
      await bucket!.delete(this.logKeys(run.id));
      this.sql.exec('UPDATE runs SET archived = ? WHERE id = ?', LOGS_SWEPT, run.id);
      swept.push(run.id);
    }
    // Unproven runs that never placed, 30 days on (HOR-9552), oldest first, `most` at most; one more read tells if any
    // are left.
    const expiring = bucket ? this.expiring(now, most + 1) : [];
    const left = expiring.length > most;
    const expired = expiring.slice(0, most);
    for (let i = 0; i < expired.length; i += DELETES_AT_ONCE) {
      const part = expired.slice(i, i + DELETES_AT_ONCE);
      await Promise.all(part.map((id) => bucket!.delete(this.logKeys(id))));
      for (const id of part) this.sql.exec('UPDATE runs SET archived = ? WHERE id = ? AND archived = 1', LOGS_EXPIRED, id);
    }
    // Their rows on the boards, if they have any (a Terror clear's), passed by as never to be replayed.
    const gone = [...swept, ...expired];
    for (let i = 0; i < gone.length; i += 50) {
      const part = gone.slice(i, i + 50);
      await this.host.env.DB.prepare(`UPDATE board_runs SET logs_gone = 1 WHERE id IN (${part.map((_, k) => `?${k + 1}`).join(', ')})`)
        .bind(...part)
        .run();
    }
    // The logs kept for a tail come late (HOR-9228, `keptForLate`), their week over: gone as a proven run's go.
    const late = bucket
      ? this.sql.exec<{ id: string }>(`SELECT id FROM runs WHERE archived = 1 AND proof = 'proven' AND locked = 0 AND ended <= ? AND ${SETTLED_WITHOUT}
           AND NOT EXISTS (SELECT 1 FROM replay_jobs q WHERE q.run = runs.id AND q.state = 'queued') AND NOT EXISTS (SELECT 1 FROM player_audits a WHERE a.run = runs.id)`, now - LATE_TAIL_MS).toArray()
      : [];
    for (const run of late) {
      await bucket!.delete(this.logKeys(run.id));
      this.sql.exec('UPDATE runs SET archived = 2 WHERE id = ?', run.id);
    }
    const oldest = this.sql.exec<{ ended: number | null }>("SELECT MIN(ended) AS ended FROM runs WHERE archived = 1 AND proof = 'refused'").one().ended;
    const kept = this.sql.exec<{ ended: number | null }>(`SELECT MIN(ended) AS ended FROM runs WHERE archived = 1 AND proof = 'proven' AND locked = 0 AND ${SETTLED_WITHOUT}`).one().ended;
    // The oldest unproven one still in R2: one past its 30 days that stayed (a place, a replay, a sign holding it) is
    // looked at again a day on, as a refused one with a replay waiting is.
    const young = this.sql.exec<{ ended: number | null }>("SELECT MIN(ended) AS ended FROM runs WHERE archived = 1 AND (proof IS NULL OR proof = 'checking') AND state = 'ended'").one().ended;
    const dues = [oldest === null ? null : oldest + LOGS_KEPT_MS, kept === null ? null : kept + LATE_TAIL_MS, young === null ? null : young + LOGS_UNPROVEN_MS].filter((d): d is number => d !== null);
    if (!bucket) await this.setLogsDue(null);
    else if (left) await this.setLogsDue(now + EXPIRE_AGAIN_MS);
    else await this.setLogsDue(!dues.length ? null : Math.max(Math.min(...dues), now + LOGS_AGAIN_MS));
    return swept.length + expired.length;
  }

  /** A run's keys in R2: its logs, and a Hardcore run's tail. */
  private logKeys(id: string): string[] {
    const log = logKey(this.host.account.id, this.host.mode, id);
    return this.host.mode === 'hardcore' ? [log, tailKey(this.host.account.id, this.host.mode, id)] : [log];
  }

  /**
   * The unproven runs whose logs go now (HOR-9552, the owner's 19 Dec: "30 days"), oldest first, `most` at most: each in
   * R2, ended LOGS_UNPROVEN_MS ago or more, and
   * - **never placed**: no proof at all (a place waiting is `checking`, one shown `accepted`), never a placing job (one
   *   with its board), never a place waiting on its chain (`replay_chains`) or its jobs (`replay_holds`), and no best of
   *   The Siege's (`siege_results`: the hourly sweep may find it would place now);
   * - **no replay waiting or failed** for it (`queued`, or `error`: one no replay plays waits on a moderator), nor a
   *   player audit of it;
   * - **no place waiting on it**: begun after the latest place of the account that waits on its chain;
   * - **no sign against it**: no act refused, no flags of its statistics, no batch at fault, no modified client (each
   *   is asked a replay as the run ends; kept, should none have been played);
   * - **not locked** (a Hardcore hero's tail awaited).
   */
  private expiring(now: number, most: number): string[] {
    ensureSiegeTables(this.sql);
    return this.sql
      .exec<{ id: string }>(
        `SELECT r.id FROM runs r WHERE r.archived = 1 AND r.proof IS NULL AND r.state = 'ended' AND r.locked = 0 AND r.ended <= ?
           AND COALESCE(r.faulted, 0) = 0
           AND r.started > COALESCE((SELECT MAX(p.started) FROM replay_chains c JOIN runs p ON p.id = c.run), 0)
           AND NOT EXISTS (SELECT 1 FROM replay_jobs j WHERE j.run = r.id AND (j.state IN ('queued', 'error') OR j.board IS NOT NULL))
           AND NOT EXISTS (SELECT 1 FROM replay_chains c WHERE c.run = r.id)
           AND NOT EXISTS (SELECT 1 FROM replay_holds h WHERE h.run = r.id)
           AND NOT EXISTS (SELECT 1 FROM player_audits a WHERE a.run = r.id)
           AND NOT EXISTS (SELECT 1 FROM act_proofs p WHERE p.run = r.id AND +p.state = 'refused')
           AND NOT EXISTS (SELECT 1 FROM run_stats s WHERE s.run = r.id AND s.flags != '[]')
           AND NOT EXISTS (SELECT 1 FROM modified_runs m WHERE m.run = r.id)
           AND NOT EXISTS (SELECT 1 FROM siege_results g WHERE g.run = r.id)
         ORDER BY r.ended LIMIT ?`,
        now - LOGS_UNPROVEN_MS,
        most,
      )
      .toArray()
      .map((r) => r.id);
  }

  /**
   * When run `id` ended where its logs are kept for a tail come late (HOR-9228): its hero settled alive without her
   * tail (`settleDue`, or a moderator's `freeLocked`); else null.
   */
  private keptForLate(id: string): number | null {
    if (this.host.mode !== 'hardcore') return null;
    return this.sql.exec<{ ended: number | null }>(`SELECT ended FROM runs WHERE id = ? AND locked = 0 AND ${SETTLED_WITHOUT}`, id).toArray()[0]?.ended ?? null;
  }

  /** The account's log sweep due by `at` at the latest (`sweepLogs`). */
  private async logsDueBy(at: number) {
    const due = this.logsDue();
    if (due === null || due > at) await this.setLogsDue(at);
  }

  // ——— The background (HOR-7772) ———

  /**
   * The background: the account's oldest unproven run after its proven point replayed, one at a time, at the lowest
   * priority (REASONS.background, below every place, tail, flag and sample), with the replay box's spare room alone
   * (replayer.ts spareOnly: a slot idle and nothing waiting, never Containers; a job the box can't take now is parked and
   * swept back). Asked as a run ends and by the object's alarm a little after each of its verdicts (`backgroundSoon`),
   * so an account's backlog drains while there's room, and each run proven
   * moves its proven point on where the chain before it is whole (`advancePoint`): a long-time player's chain is short
   * when she places, and her logs go as they're proven. Skipped: a run whose job erred (a moderator's), a locked
   * Hardcore hero's (her tail's job proves it), a refused one, and one whose job was retired at a release (`retireJobs`:
   * asked again only by what needs it, a chain or a place, or by a moderator).
   */
  async background(now: number) {
    // None for a hidden or banned account (HOR-8434): shown again, it goes on from its oldest unproven run.
    if (this.shut() || !(await replayDials(this.host.env, now)).background) return;
    const waiting = this.sql.exec<{ id: string }>("SELECT id FROM replay_jobs WHERE reason = 'background' AND state = 'queued' LIMIT 1").toArray()[0];
    // One waits already: its note of the backlog brought up to date for the owner's view.
    if (waiting) return noteBehind(this.host.env, waiting.id, this.behind());
    const next = this.sql
      .exec<ReplayRun & Record<string, SqlStorageValue>>(
        `SELECT r.* FROM runs r WHERE r.state = 'ended' AND r.batches > 0 AND r.ticks > 0 AND r.load = 0 AND r.locked = 0
           AND r.archived IN (0, 1) AND r.started > ? AND (r.proof IS NULL OR r.proof = 'checking')
           AND NOT EXISTS (SELECT 1 FROM replay_jobs j WHERE j.run = r.id AND j.state IN ('queued', 'error', 'retired'))
           AND (SELECT COUNT(*) FROM act_proofs p WHERE p.run = r.id AND +p.state = 'proven') < MAX(r.acts, 1)
         ORDER BY r.started LIMIT 1`,
        chainStart(this.sql),
      )
      .toArray()[0];
    if (next) await this.queue(next, Math.max(next.acts, 1), false, 'background', REASONS.background, now);
  }

  /** The background's next asked for by the object's alarm BACKGROUND_GAP_MS on (`backgroundTick`). */
  private async backgroundSoon(now: number) {
    const due = now + BACKGROUND_GAP_MS;
    this.sql.exec('INSERT INTO background_due (one, due) VALUES (1, ?) ON CONFLICT (one) DO UPDATE SET due = excluded.due', due);
    await this.host.retryAt?.(due);
  }

  /** The object's alarm (account.ts): the background's next once it's due, the alarm set again for it where it isn't yet. */
  async backgroundTick(now: number) {
    const due = this.sql.exec<{ due: number }>('SELECT due FROM background_due').toArray()[0]?.due;
    if (due === undefined) return;
    if (due > now) return void (await this.host.retryAt?.(due));
    this.sql.exec('DELETE FROM background_due');
    await this.background(now);
  }

  /** The account's unproven runs after its proven point: its backlog, for the owner's view (D1's replay_waiting.behind). */
  private behind(): number {
    return chainOf(this.sql, Number.MAX_SAFE_INTEGER).length;
  }

  /**
   * The account's proven point moved on past every run after it that's proven (or that played nothing, which a chain
   * leaves out), up to its first that isn't (HOR-7772): background proving, a sample or a climb that proves the oldest
   * unproven run shortens every later chain.
   */
  private advancePoint() {
    const runs = this.sql
      .exec<{ started: number; state: string; batches: number; ticks: number; load: number; acts: number; proof: string | null; archived: number; proven: number }>(
        `SELECT r.started, r.state, r.batches, r.ticks, r.load, r.acts, r.proof, r.archived,
           (SELECT COUNT(*) FROM act_proofs p WHERE p.run = r.id AND +p.state = 'proven') AS proven
         FROM runs r WHERE r.started > ? ORDER BY r.started LIMIT 500`,
        chainStart(this.sql),
      )
      .toArray();
    let point: number | null = null;
    for (const r of runs) {
      // A run whose logs expired unproven, never placing (HOR-9552), is settled: the point moves past it, as a chain does.
      const exempt = r.state === 'ended' && (r.batches === 0 || r.ticks === 0 || r.load === 1 || r.archived === LOGS_EXPIRED);
      const fine = r.proof === 'proven' || (r.proof !== 'refused' && r.proven >= Math.max(r.acts, 1));
      if (r.state !== 'ended' || !(exempt || fine)) break;
      point = r.started;
    }
    if (point !== null) movePoint(this.sql, point);
  }

  /** A Hardcore tail arrived (runs.ts tail): into R2 beside the run's logs, and its replay asked for at once. */
  async tailStored(id: string, now: number) {
    const run = this.run(id);
    if (!run) return;
    const bucket = this.host.env.RUNS;
    if (bucket) {
      const row = this.sql.exec<TurnRow>('SELECT n, tail, act, from_tick, ticks, sum, log, turns, gold, xp, reach, marks, checked FROM turns_all WHERE run = ? AND tail = 1', id).toArray()[0];
      if (row) {
        await bucket.put(tailKey(this.host.account.id, this.host.mode, id), await gzipJson(row), { httpMetadata: { contentType: GZIP_TYPE } }).catch(async (error: unknown) => {
          // Asked again by the account's next call or its alarm (`sendUnsent`, HOR-7725).
          await this.host.retryAt?.(now + RESEND_AFTER_MS);
          throw error;
        });
        this.sql.exec('DELETE FROM run_turns WHERE run = ? AND tail = 1', id);
      }
    }
    if (run.locked) await this.queue(run, Math.max(run.acts, 1), true, 'tail', REASONS.tail, now);
    // A tail come after her run was settled without it (HOR-9228: by `settleDue`, or a moderator's `freeLocked`), she
    // alive: replayed all the same (`late`), so a death in it stands and her device's tail takes back the count its
    // absence made (`lateTail`). The settle's own job gives way to it.
    else if (run.replay === 'alive') {
      const job = `${this.host.account.id}:${this.host.mode}:${run.id}:${Math.max(run.acts, 1)}:tail`;
      // Only within its week, its logs still here, and the settle's own follow-up finished (its row is replaced).
      const settled =
        run.archived === 1 &&
        (run.ended ?? 0) > now - LATE_TAIL_MS &&
        this.sql.exec("SELECT 1 FROM replay_jobs WHERE id = ? AND state = 'done' AND asked IN ('settled', 'freed') AND COALESCE(applied, 1) = 1", job).toArray().length > 0;
      if (settled) this.sql.exec("UPDATE replay_jobs SET state = 'dropped' WHERE id = ?", job);
      if (settled) await this.queue(run, Math.max(run.acts, 1), true, 'tail', REASONS.tail, now, null, false, 'late');
    }
  }

  // ——— The queue ———

  /**
   * A replay of `run` up to act `upTo` asked for (once: the same one waiting isn't asked for twice; asked again sooner,
   * it's sent again at the higher priority, its earlier message dropped: replayCost.ts superseded). The job's id while
   * it waits (asked now, or already), or null where there's nothing to wait for (done, or every act proven already). A
   * job dropped (coalesced, HOR-7528) or left as `error` can be asked again. `board`: the standing a placing job proves.
   *
   * A run whose page played another build than the replays' simulation (HOR-7802, `otherBuild`) is never sent again
   * unless a moderator asks (`again`, `replayAgain`): the same simulation gives the same answer. Its job's id is
   * answered all the same, left as `error` with that verdict, so a run waiting on it is held as before (`settleRun`):
   * on the beta (12 Nov) every clear one player had asked his older runs' replays again, each played to the same answer.
   */
  async queue(run: ReplayRun, upTo: number, tail: boolean, reason: Reason, priority: number, now: number, board: PlaceBoard | null = null, again = false, asked: Asked | null = null): Promise<string | null> {
    const id = `${this.host.account.id}:${this.host.mode}:${run.id}:${upTo}${tail ? ':tail' : ''}`;
    const known = this.sql.exec<{ state: string; priority: number; board: string | null; sent: number | null }>('SELECT state, priority, board, sent FROM replay_jobs WHERE id = ?', id).toArray()[0];
    // A Hardcore tail is played whatever came of the run's acts: its verdict is what unlocks her.
    const other = again || tail || known?.state === 'queued' ? null : this.otherBuild(run.id);
    if (other) {
      if (known?.state !== 'error') {
        this.sql.exec(
          `INSERT OR REPLACE INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at, done, verdict, board, sent, applied) VALUES (?, ?, ?, 0, ?, ?, 'error', 0, ?, ?, ?, ?, NULL, 1)`,
          id, run.id, upTo, reason, priority, now, now, other, board,
        );
        if (run.proof === null && upTo >= run.acts) this.sql.exec("UPDATE runs SET proof = 'checking' WHERE id = ?", run.id);
      }
      return id;
    }
    if (known?.state === 'queued') {
      // A placing job asked again by its own run keeps the standing it proves; any other leaves it as it was.
      if (board && !known.board) this.sql.exec('UPDATE replay_jobs SET board = ? WHERE id = ?', board, id);
      // Asked again by a moderator or the server's re-check (HOR-8434): played though the account is hidden.
      if (asked) this.sql.exec('UPDATE replay_jobs SET asked = ? WHERE id = ? AND asked IS NULL', asked, id);
      // Its message never went (HOR-7725: the queue failing as it was asked for): sent now.
      if (priority > known.priority || known.sent === null) {
        if (priority > known.priority) this.sql.exec('UPDATE replay_jobs SET priority = ? WHERE id = ?', priority, id);
        await this.send(id, Math.max(priority, known.priority), now);
      }
      return id;
    }
    // Retired at a release (retireJobs) and asked again (a chain, a place found later, `replay-run`, `unretireJobs`): as dropped.
    if (known && known.state !== 'error' && known.state !== 'dropped' && known.state !== 'retired') return null;
    // Its logs swept (sweepLogs, HOR-7469) or expired (HOR-9552): nothing left to replay.
    if (logsGone(run.archived)) return null;
    // Every act it would prove is proven already: nothing to do.
    if (!tail && [...Array(upTo).keys()].every((i) => this.proven(run.id, i + 1))) return null;
    this.sql.exec(
      `INSERT OR REPLACE INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at, done, verdict, board, sent, asked) VALUES (?, ?, ?, ?, ?, ?, 'queued', 0, ?, NULL, NULL, ?, NULL, ?)`,
      id, run.id, upTo, tail ? 1 : 0, reason, priority, now, board, asked,
    );
    // The run is being checked once a job would prove it whole (an item's job proves its act and those before it).
    if (!tail && run.proof === null && upTo >= run.acts) this.sql.exec("UPDATE runs SET proof = 'checking' WHERE id = ?", run.id);
    await this.send(id, priority, now);
    return id;
  }

  /**
   * The verdict of a job of run `run` left as `error` because its page played another build than the replays'
   * simulation (HOR-7802's unplayable 'build'), as kept; null where none was.
   */
  private otherBuild(run: string): string | null {
    for (const job of this.sql.exec<{ verdict: string | null }>("SELECT verdict FROM replay_jobs WHERE run = ? AND state = 'error' AND verdict IS NOT NULL", run).toArray()) {
      try {
        if ((JSON.parse(unpackJson(job.verdict!)) as { unplayable?: unknown }).unplayable === 'build') return job.verdict;
      } catch {
        // A verdict that doesn't read says nothing of its build.
      }
    }
    return null;
  }

  /**
   * The job noted as waiting in D1 (replayCost.ts), for the sweep to find if its message is lost, then its message on
   * the queue, and the job marked sent. Failing (HOR-7725: the queue or D1 down), it stays unsent, sent again by the
   * account's next call or its alarm a minute on (`sendUnsent`), and the error goes on: before, the job stayed queued
   * here with no message and no note, never played, a placing run "being checked" for good and a Hardcore hero locked
   * till she was laid to rest, dead.
   */
  private async send(job: string, priority: number, now: number) {
    const queue = this.host.env.REPLAYS;
    if (!queue) return;
    const asked = this.sql.exec<{ reason: string; run: string; tail: number }>('SELECT reason, run, tail FROM replay_jobs WHERE id = ?', job).toArray()[0];
    const reason = asked?.reason;
    // The run's build, game data and ticks (HOR-8447): a player's desktop app is leased only jobs of its own build and
    // data (playerReplays.ts). A Hardcore tail is the box's alone, so it says none.
    const played = asked && !asked.tail ? this.run(asked.run) : null;
    // A background job says the account's backlog behind it, for the owner's view (HOR-7772).
    const message: ReplayMessage = {
      account: this.host.account.id,
      created: this.host.account.created,
      mode: this.host.mode,
      job,
      priority,
      sent: now,
      ...(reason && { reason }),
      ...(reason === 'background' && { behind: this.behind() }),
      ...(played && { build: played.build, data: played.data, ticks: played.ticks, kind: played.kind }),
    };
    try {
      await noteSent(this.host.env, message, now);
      await queue.send(message, { contentType: 'json' });
    } catch (error) {
      await this.host.retryAt?.(now + RESEND_AFTER_MS);
      throw error;
    }
    this.sql.exec('UPDATE replay_jobs SET sent = ? WHERE id = ?', now, job);
  }

  /**
   * Every Hardcore hero locked SETTLE_AFTER_MS for a tail that hasn't come, settled from what the server holds (HOR-9228;
   * the owner, 15 Dec, of the lock that waited a day for a device out of reach: "current implementation is bad very
   * bad"): her run's tail job asked with no tail (`settled`), as a moderator's `freeLocked` does, its replay playing the
   * batches the server holds. Alive, she's unlocked as her last batch left her, the settle counted as a silent end where
   * the run sent a batch (replayRules.ts `NO_TAIL`); a death in them buries her. A tail come first goes with the job; one
   * come after is replayed all the same (`tailStored`, `lateTail`). By the account's calls and its alarm (`ended` sets
   * it), so her next start, from any device, finds her free or about to be.
   */
  private async settleDue(now: number) {
    if (this.host.mode !== 'hardcore') return;
    const waiting = this.sql
      .exec<{ id: string; since: number }>(
        "SELECT id, COALESCE(ended, last) AS since FROM runs WHERE locked = 1 AND replay = 'waiting' AND NOT EXISTS (SELECT 1 FROM replay_jobs j WHERE j.run = runs.id AND j.tail = 1 AND j.state IN ('queued', 'done', 'error')) ORDER BY since LIMIT 5",
      )
      .toArray();
    for (const lock of waiting) {
      // Not due yet: the alarm comes when it is (the earliest first, so none after it is due either).
      if (lock.since + SETTLE_AFTER_MS > now) return void (await this.host.retryAt?.(lock.since + SETTLE_AFTER_MS));
      const run = this.run(lock.id);
      if (!run) continue;
      try {
        await this.queue(run, Math.max(run.acts, 1), true, 'tail', REASONS.tail, now, null, false, 'settled');
      } catch (error) {
        // Its message failed (`send` sets the alarm): the job is queued unsent, and sent by the next call or the alarm.
        console.warn(`[replays] ${run.id}'s settle not sent yet: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  /**
   * Every job waiting whose message never went (`send` failing, HOR-7725), and every locked hero's stored tail whose
   * replay was never asked, sent now: by the account's calls and its alarm. Answers how many messages are still unsent.
   */
  async sendUnsent(now: number): Promise<number> {
    await this.settleDue(now);
    // A locked hero's tail stored here whose archive or replay was never asked (R2 or the queue failing as it came,
    // HOR-7725): asked now. Its page drops it once the server says it has it (run.ts recoverRuns), so nothing else would.
    const stored = this.sql
      .exec<{ id: string }>("SELECT id FROM runs WHERE locked = 1 AND replay = 'tail' AND NOT EXISTS (SELECT 1 FROM replay_jobs j WHERE j.run = runs.id AND j.tail = 1 AND j.state IN ('queued', 'done', 'error')) LIMIT 5")
      .toArray();
    // And a tail come after her run was settled without it (HOR-9228), stored here and its replay never asked.
    const late = this.sql.exec<{ id: string }>(`SELECT id FROM runs WHERE locked = 0 AND ${SETTLED_WITHOUT} AND EXISTS (SELECT 1 FROM run_turns t WHERE t.run = runs.id AND t.tail = 1) LIMIT 5`).toArray();
    for (const run of [...stored, ...late]) {
      try {
        await this.tailStored(run.id, now);
      } catch (error) {
        console.warn(`[replays] ${run.id}'s tail still unasked: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const unsent = this.sql.exec<{ id: string; priority: number }>("SELECT id, priority FROM replay_jobs WHERE state = 'queued' AND sent IS NULL ORDER BY priority DESC LIMIT 20").toArray();
    let left = 0;
    for (const job of unsent) {
      try {
        await this.send(job.id, job.priority, now);
      } catch (error) {
        left++;
        console.warn(`[replays] ${job.id}'s message still unsent: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return left;
  }

  // ——— The job ———

  /** The job the replay service plays (replayJob.ts), or null where it's no longer wanted. */
  async job(id: string): Promise<ReplayJob | null> {
    this.moved.delete(id);
    // A hidden or banned account (HOR-8434): a job the replays asked for it is dropped as it comes, never played (one
    // asked before its object knew it hidden: an account hidden before this was built). Its tail, a moderator's ask and
    // the server's re-check of a refused run play.
    if (this.shut() && (await this.dropShut(id, Date.now()))) return null;
    // The headline targeting on (HOR-8399): a place this job is asked for, or holds, outside the headline set waits no
    // more. It's on its board now, this job dropped, or sent again as its audit (`moved`: the message asking it is done).
    await this.acceptHeld(id, Date.now());
    if (this.moved.has(id)) return null;
    // The Siege's board off (HOR-8821): a place on it this job is, or holds, no longer waits; the job dropped if it was it.
    await this.dropSiegePlaces(id, Date.now());
    const row = this.sql.exec<{ run: string; up_to: number; tail: number; state: string }>('SELECT run, up_to, tail, state FROM replay_jobs WHERE id = ?', id).toArray()[0];
    if (!row || row.state !== 'queued') return null;
    const run = this.run(row.run);
    if (!run) return null;
    // Its run proven since it was asked (a moderator's settle, another job's proof): nothing to learn, dropped before
    // any replay (HOR-7856: each settled run's job asked again played a failing replay first, on 13 Nov a minute each).
    // A locked hero's tail is still hers to settle.
    // Never a run two players' apps proved whose audit this job is (HOR-9052, `player_audits`): it's what the box is for.
    if (run.proof === 'proven' && !run.locked && !row.tail && !this.auditAfter(id)) {
      this.sql.exec("UPDATE replay_jobs SET state = 'dropped', done = ? WHERE id = ?", Date.now(), id);
      return null;
    }
    return this.jobOf(id, row, run);
  }

  /**
   * Job `id` built from its run's logs (`job`'s): where its logs are gone, or it played nothing, or its first act said
   * nothing of how it began, what that means is done here (dropped, or refused for the missing header) and null
   * answered; `quiet` (a player's job, HOR-8447) answers null and changes nothing.
   */
  private async jobOf(id: string, row: { run: string; up_to: number; tail: number }, run: ReplayRun, quiet = false): Promise<ReplayJob | null> {
    const logs = await this.logs(run);
    if (!logs && quiet) return null;
    if (!logs) {
      // Its logs are gone (swept since it was queued, HOR-7469, or never kept): no replay, and no verdict on anyone.
      this.sql.exec("UPDATE replay_jobs SET state = 'dropped', done = ? WHERE id = ?", Date.now(), id);
      return null;
    }
    let batches = logs.batches;
    if (row.tail) {
      const tail = await this.tail(run);
      if (tail) batches = [...batches, tail];
    }
    // Each act's header and the commands after its last tick, from the batches' logs: a batch whose log begins an act
    // carries the act before's tail beside the new act's header (Game.ts beginActLog ends the last act's log first).
    // An act's tail is every batch's for it, in order (HOR-7764): a run's end held for moves waiting (run.ts endHeld)
    // goes after the batch that carried the tail (SAVE AND EXIT's `leave`, the floor swept), with the clock's stop since.
    // Kept as the last batch's alone, the replay never swept the floor the end's checksum had, and refused the run.
    // Only an act before that played ticks has a tail to carry (HOR-8837): a Terror tier's Act I is logged and never
    // played, and a Pit cleared inside one batch carries its header and its own end (`exitPortal`, the floor's chests
    // opened). Given to Act I, the replay checked the floor before the portal and refused the honest clear.
    const acts: JobAct[] = logs.acts.map((a) => ({ n: a.act, seed: a.seed, header: null, tail: [] }));
    const actOf = (n: number) => acts.find((a) => a.n === n);
    const played = (n: number) => batches.some((b) => b.act === n && b.ticks > 0);
    for (const b of batches) {
      if (!b.log) continue;
      let log: { header?: Record<string, unknown>; tail?: unknown[] };
      try {
        log = JSON.parse(b.log);
      } catch {
        continue;
      }
      const act = actOf(b.act);
      if (log.header && act && !act.header) act.header = log.header;
      if (Array.isArray(log.tail)) {
        const owner = log.header && played(b.act - 1) ? actOf(b.act - 1) : act;
        if (owner) owner.tail = [...owner.tail, ...log.tail];
      }
    }
    // A run whose first act never said how it began can't be replayed: refused as it stands, no service asked. The first
    // act that played: an online CONTINUE's first act here is the Act I its reset lays first, unlogged and unplayed (its
    // log begins in the act the saved run's portal takes it into), and refusing for it refused every CONTINUE
    // (HOR-7457). An act that played ticks with no header still refuses the run.
    const logged = [...acts].sort((a, b) => a.n - b.n).find((a) => a.header || played(a.n));
    // A run that played no tick at all, its tail's included (HOR-7484): a tab that died while Act I loaded, a slow
    // device's batches keeping the run alive with nothing played. Nothing to replay and nothing to hold against anyone:
    // the job is dropped, and a Hardcore hero waiting for this tail unlocked as she stood (a disconnect never kills).
    // It was refused as "no header", which hid an honest account, marked it for a ban wave and locked her for good. And
    // one whose acts' headers came but no tick (HOR-7600: left as Act I loaded, a long re-draft before it): its replay
    // waited for an act whose turns hold nothing, and errored where that act's load outlasted the wait, which counted
    // against the account once every try had. A batch of no ticks gains nothing (runs.ts gainsMost), so nothing's lost.
    if ((!logged || !logged.header || !batches.some((b) => b.ticks > 0)) && quiet) return null;
    if (!logged || !batches.some((b) => b.ticks > 0)) {
      const now = Date.now();
      this.sql.exec("UPDATE replay_jobs SET state = 'dropped', done = ? WHERE id = ?", now, id);
      // Nothing to prove, nor ever will be: its logs go (HOR-7772: an unproven run's otherwise stay till it's proven).
      const bucket = this.host.env.RUNS;
      if (bucket && !run.locked && run.archived === 1) {
        await bucket.delete([logKey(this.host.account.id, this.host.mode, run.id), tailKey(this.host.account.id, this.host.mode, run.id)]);
        this.sql.exec('UPDATE runs SET archived = 2 WHERE id = ?', run.id);
      }
      if (row.tail && run.locked) this.sql.exec("UPDATE runs SET locked = 0, replay = 'alive' WHERE id = ?", run.id);
      if (run.proof === 'checking') this.sql.exec("UPDATE runs SET proof = NULL WHERE id = ? AND proof = 'checking'", run.id);
      await this.release(id, now);
      await this.publish(run.id, null, now);
      return null;
    }
    if (!logged.header) {
      await this.verdict({ v: JOB_VERSION, id, parted: { act: 1, tick: 0, why: 'the run sent no header for its first act' }, agreed: [], died: null, items: {}, gold: 0, xp: 0, ticks: 0, seconds: 0, bootSeconds: 0, maxRssMB: 0 }, Date.now());
      return null;
    }
    const jobBatches: JobBatch[] = batches
      .filter((b) => b.act <= row.up_to)
      .map((b) => {
        // The page's checksums every TRAIL_EVERY ticks (HOR-8849): the box's replay names where it parted from them. A
        // player's app's job (`quiet`) never carries them: they'd say the checksums its blind batches hold back.
        const trail = quiet || b.tail ? null : trailIn(b.log);
        // And the act's opening steps (HOR-9268): the first part and 10-tick step apart, once a checkpoint parts.
        const steps = quiet || b.tail ? null : stepsIn(b.log);
        return { n: b.n, act: b.act, from: b.from_tick, count: b.ticks, turns: b.turns, sum: b.tail ? null : b.sum, ...(!b.tail && b.checked && { check: JSON.parse(b.checked) as BatchCheck }), ...(trail && { trail }), ...(steps && { steps }) };
      });
    return {
      v: JOB_VERSION,
      id,
      account: this.host.account.id,
      mode: this.host.mode,
      run: run.id,
      cls: run.cls,
      kind: run.kind,
      difficulty: run.difficulty,
      tier: run.tier,
      build: run.build,
      data: run.data,
      seed: run.seed,
      started: run.started,
      start: logs.start,
      acts: acts.filter((a) => a.n <= row.up_to),
      batches: jobBatches,
      actions: logs.actions ?? [],
      ...(typeof run.redraft_held === 'string' && { redraftHeld: JSON.parse(run.redraft_held) as Record<string, unknown> | null }),
      upTo: row.up_to,
      // Its time to play from its ticks (HOR-7769): an hour's run at the flat 600 s was an error on a slow box.
      timeout: replayTimeout(jobBatches.reduce((n, b) => n + b.count, 0)),
    };
  }

  /**
   * Job `id` as a player's desktop app replays it (HOR-8447, playerReplays.ts), or null: built as the box's is, but
   * nothing changes here whatever it finds. A plain job only while it waits (queued), never a Hardcore tail, a headline
   * place's (a place's priority or above: the box's alone), a proven run's, or a hidden or banned account's; a canary
   * (`canary`) only a refused run's of an account now hidden or banned, its job as it was refused.
   */
  async playerJob(id: string, canary: boolean): Promise<ReplayJob | null> {
    const row = this.sql.exec<{ run: string; up_to: number; tail: number; state: string; priority: number }>('SELECT run, up_to, tail, state, priority FROM replay_jobs WHERE id = ?', id).toArray()[0];
    if (!row || row.tail) return null;
    const run = this.run(row.run);
    if (!run) return null;
    const dials = await replayDials(this.host.env, Date.now());
    if (canary) {
      if (!this.shut() || run.proof !== 'refused') return null;
    } else if (this.shut() || row.state !== 'queued' || !playersMay(row.priority, dials.playerTopPlaces > 0, dials.playerTopApps >= 3) || run.proof === 'proven' || run.locked) return null;
    // The box's audit of what players' apps proved or refused (HOR-9052): never theirs again.
    if (!canary && this.playersAudit(id)) return null;
    // A place on The Siege's board off (HOR-8821), or a job one holds: never the players'. The box drops it as it asks (`job`).
    if ((await this.siegePlaces(id, Date.now())).length) return null;
    return this.jobOf(id, row, run, true);
  }

  /**
   * Whether this account's jobs ask three established apps and the box's audit before they count (HOR-9052, the
   * `refused-escalate` dial): refused that many times or more in the last day (its own `act_proofs`, by their index).
   */
  async strict(now: number): Promise<boolean> {
    const most = (await replayDials(this.host.env, now)).refusedEscalate;
    if (most <= 0) return false;
    const n = this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM act_proofs WHERE state = 'refused' AND at > ?", now - 24 * 3600_000).one().n;
    return n >= most;
  }

  /**
   * The runs whose place on The Siege's board job `id` is (its own `place` job) or holds (their chain, gear or backlog),
   * with that board off (HOR-8821, the `siege-board` dial): each run and its own place's job, waiting and nobody's ask.
   * None with the board on.
   */
  private async siegePlaces(id: string, now: number): Promise<{ run: string; job: string }[]> {
    const runs = new Set(this.sql.exec<{ run: string }>('SELECT run FROM replay_jobs WHERE id = ? UNION SELECT run FROM replay_holds WHERE job = ?', id, id).toArray().map((r) => r.run));
    const places: { run: string; job: string }[] = [];
    for (const run of runs) {
      const own = this.sql.exec<{ id: string }>("SELECT id FROM replay_jobs WHERE run = ? AND state = 'queued' AND reason = 'place' AND board = 'siege' AND tail = 0 AND asked IS NULL", run).toArray()[0];
      if (own) places.push({ run, job: own.id });
    }
    if (!places.length || (await replayDials(this.host.env, now)).siegeBoard > 0) return [];
    return places;
  }

  /**
   * The Siege's board off (HOR-8821): each place on it job `id` is or holds (`siegePlaces`) waits no more. Its run stands
   * as an unranked run (`standing` with the board off): where it places nowhere else, its job dropped, never played, its
   * note in D1 forgotten, its holds and chain let go (their jobs nothing else holds dropped, or put back at their own
   * priority, `dropLoose`) and its row on The Siege's board, if it had one, unchecked; where it places on Hardcore's
   * ladder too, its job kept as the ladder's place. Jobs queued before the board went off thus never cost the box nor
   * the players' apps a place's priority: they're the first pulled, and each is answered as no job.
   */
  private async dropSiegePlaces(id: string, now: number) {
    const places = await this.siegePlaces(id, now);
    if (!places.length) return;
    const dials = await replayDials(this.host.env, now);
    for (const place of places) {
      const run = this.run(place.run);
      const standing = run ? await this.standing(run, dials, now) : null;
      if (standing) {
        this.sql.exec('UPDATE replay_jobs SET board = ? WHERE id = ?', standing.board, place.job);
        continue;
      }
      this.sql.exec("UPDATE replay_jobs SET state = 'dropped', done = ? WHERE id = ?", now, place.job);
      await forgetJob(this.host.env, place.job);
      this.sql.exec('DELETE FROM replay_holds WHERE run = ?', place.run);
      this.sql.exec('DELETE FROM replay_chains WHERE run = ?', place.run);
      const still = this.sql.exec("SELECT 1 FROM replay_jobs j JOIN runs r ON r.id = j.run WHERE j.run = ? AND j.state = 'queued' AND j.tail = 0 AND j.up_to >= MAX(r.acts, 1) LIMIT 1", place.run).toArray().length;
      if (!still) this.sql.exec("UPDATE runs SET proof = NULL WHERE id = ? AND proof = 'checking'", place.run);
    }
    await this.dropLoose(now);
    for (const place of places) await this.publish(place.run, null, now);
  }

  /**
   * Job `id` of a hidden or banned account dropped where the replays asked for it (HOR-8434): queued, no tail, nobody's
   * ask (`asked`). Its run, and each place it held, put on its board where nothing else is to come for it
   * (`settleShut`), its row written again. The queue's consumer forgets its note in D1 as it's answered no job. Whether
   * it was dropped.
   */
  private async dropShut(id: string, now: number): Promise<boolean> {
    const row = this.sql.exec<{ run: string; tail: number; state: string; asked: string | null }>('SELECT run, tail, state, asked FROM replay_jobs WHERE id = ?', id).toArray()[0];
    if (!row || row.state !== 'queued' || row.tail || row.asked !== null) return false;
    this.sql.exec("UPDATE replay_jobs SET state = 'dropped', done = ? WHERE id = ?", now, id);
    // Its run, and each place it held, on its board now where nothing else is to come for it (`settleShut`).
    const holders = this.sql.exec<{ run: string }>('SELECT run FROM replay_holds WHERE job = ?', id).toArray().map((h) => h.run);
    for (const run of new Set([row.run, ...holders])) {
      try {
        await this.settleShut(run, now);
        await this.publish(run, null, now);
      } catch (error) {
        console.warn(`[replays] ${run}'s row not written hidden yet: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return true;
  }

  /** The tries a queued job has spent on errors (HOR-7769: where its next goes, replayer.ts `play`). */
  triesOf(id: string): number {
    return this.sql.exec<{ tries: number }>('SELECT tries FROM replay_jobs WHERE id = ?', id).toArray()[0]?.tries ?? 0;
  }

  /** A run's logs: R2's, or the object's own where they're still here. */
  private async logs(run: ReplayRun): Promise<Archive | null> {
    if (run.archived) {
      const object = await this.host.env.RUNS?.get(logKey(this.host.account.id, this.host.mode, run.id));
      return object ? await logJson<Archive>(object) : null;
    }
    const start = readText(this.sql, `start:${run.id}`, this.sql.exec<{ start_save: string }>('SELECT start_save FROM runs WHERE id = ?', run.id).one().start_save);
    return {
      run: run.id,
      start,
      acts: this.sql.exec<{ act: number; seed: number }>('SELECT act, seed FROM acts_all WHERE run = ? ORDER BY act', run.id).toArray(),
      batches: this.sql.exec<TurnRow>('SELECT n, tail, act, from_tick, ticks, sum, log, turns, gold, xp, reach, marks, checked FROM turns_all WHERE run = ? AND tail = 0 ORDER BY n', run.id).toArray(),
      actions: this.actions(run.id),
    };
  }

  private async tail(run: ReplayRun): Promise<TurnRow | null> {
    const here = this.sql.exec<TurnRow>('SELECT n, tail, act, from_tick, ticks, sum, log, turns, gold, xp, reach, marks, checked FROM turns_all WHERE run = ? AND tail = 1', run.id).toArray()[0];
    if (here) return here;
    const object = await this.host.env.RUNS?.get(tailKey(this.host.account.id, this.host.mode, run.id));
    return object ? await logJson<TurnRow>(object) : null;
  }

  /** What the run claimed, acts 1 to `upTo`: the replay's verdict is judged against it. */
  private async claims(run: ReplayRun, upTo: number, tail: boolean, before?: { tick: number; acts: number[] }, archive?: Archive | null): Promise<RunClaims> {
    // `before` (HOR-9072, `refusedFacts`): what a refused run claimed while its replay still agreed, its batches done before
    // `tick` and the items of the acts `acts` the replay agreed through; no end, no death but one said there, no Siege
    // best. `archive`: its logs, read already.
    const all = this.sql.exec<ClaimedItem & Record<string, SqlStorageValue>>('SELECT id, act, hash FROM items_all WHERE run = ? AND act <= ?', run.id, upTo).toArray();
    const items = before ? all.filter((i) => before.acts.includes(i.act)) : all;
    const logs = archive !== undefined ? archive : await this.logs(run);
    const batches = (logs?.batches ?? []).filter((b) => b.act <= upTo && (!before || b.from_tick + b.ticks < before.tick));
    // The last bosses' falls the batches said (HOR-7484), up to the job's last tick.
    const reaches = batches.reduce((n, b) => Math.max(n, b.from_tick + b.ticks), 0);
    // A death its batches said, within the turns the job replays: a Hardcore death in The Siege says its place in a
    // `death` event (HOR-8621, Game.ts dieForGood), which a job of the acts before it never reaches.
    const death = this.sql.exec<{ tick: number }>("SELECT tick FROM events_all WHERE run = ? AND kind = 'death' ORDER BY tick LIMIT 1", run.id).toArray()[0];
    const died = death && death.tick <= reaches ? death.tick : !before && run.reason === 'death' && upTo >= run.acts ? run.ticks : null;
    const lastBosses = this.sql
      .exec<{ tick: number; data: string | null }>("SELECT tick, data FROM events_all WHERE run = ? AND kind = 'boss' ORDER BY tick", run.id)
      .toArray()
      .filter((e) => {
        try {
          return e.tick <= reaches && e.data !== null && (JSON.parse(e.data) as { last?: unknown }).last === true;
        } catch {
          return false;
        }
      })
      .map((e) => e.tick);
    // The Codexes the batches said dropped (HOR-7684), up to the job's last tick.
    const codexes = this.sql
      .exec<{ tick: number }>("SELECT tick FROM events_all WHERE run = ? AND kind = 'codex' ORDER BY tick", run.id)
      .toArray()
      .map((e) => e.tick)
      .filter((tick) => tick <= reaches);
    // The start save's essence stacks it claims (HOR-8449), as each began: a verdict from a build before the replay noted
    // one back as it began (replayJob.ts lastHeld) is judged by them.
    const startStacks: Record<string, string> = {};
    const claimedIds = new Set(items.map((i) => i.id));
    for (const [id, { item }] of itemsOf(readJsonText(logs?.start))) {
      if (claimedIds.has(id) && (item as { type?: unknown }).type === 'essence') startStacks[id] = await itemHash(item);
    }
    return {
      upTo,
      startStacks,
      lastBosses,
      codexes,
      won: !before && run.reason === 'won' && upTo >= run.acts,
      // The Siege's best its batches wrote (HOR-8155), judged where the job replays the run to its end.
      ...(!before && upTo >= run.acts && siegeClaim(siegeResult(this.sql, run.id))),
      items: items.map((i) => ({ id: i.id, act: i.act, hash: i.hash })),
      gold: batches.reduce((n, b) => n + (b.gold ?? 0), 0),
      xp: batches.reduce((n, b) => n + (b.xp ?? 0), 0),
      // Less the points the camp placed while the run was open (HOR-9343): no play of hers placed them.
      reach: lessPlaced(mostReach(batches.map((b) => b.reach)), campPlaced(logs?.actions, run.cls)),
      marks: marksIn(batches.map((b) => b.marks)),
      died: before || upTo >= run.acts ? died : null,
      tail,
    };
  }

  // ——— The verdict ———

  /** The replay service's verdict on a job (replayer.ts): judged, and its consequences written. */
  async verdict(v: ReplayVerdict, now: number, players = false, audit: boolean | 'top' = false, refuse = 0): Promise<{ judged: string; retry?: number }> {
    const row = this.sql.exec<{ run: string; up_to: number; tail: number; state: string; tries: number; priority: number; at: number; reason: string; verdict: string | null }>('SELECT run, up_to, tail, state, tries, priority, at, reason, verdict FROM replay_jobs WHERE id = ?', v.id).toArray()[0];
    // Two players' apps agreeing (HOR-8447, playerReplays.ts): judged as the box's verdict would be, and taken only where
    // it proves the job. Anything else changes nothing here: the job still waits for the box, as it did. A player's
    // verdict never refuses anyone, nor counts as an error. With the `player-refuse` dial (HOR-9052), `refuse` apps that
    // all parted alike refuse a run as the box would at a checksum, held for review (`followVerdict`), never on its
    // claims alone, nor one proven since.
    if (players) {
      const dials = await replayDials(this.host.env, now);
      if (!row || row.state !== 'queued' || row.tail || !playersMay(row.priority, dials.playerTopPlaces > 0, dials.playerTopApps >= 3) || this.playersAudit(v.id)) return { judged: 'unknown' };
      const playedRun = this.run(row.run);
      if (!playedRun) return { judged: 'unknown' };
      // The end the replay saw, said: a player's verdict that says none is judged as an end other than a claimed win (the
      // judge reads a missing end as a build from before it: HOR-8447's review). playerJob.ts readVerdict wants the rest.
      const claimed = await this.claims(playedRun, row.up_to, false);
      // And every claim of what she reached named in it: the judge passes over a key the verdict leaves out.
      if (refuse > 0) {
        if (!v.parted || playedRun.proof === 'proven' || judge(v, claimed).kind !== 'refused') return { judged: 'players-unproven' };
        // Their refusal noted, and the job sent to the box first as its audit (the review of 3 Dec): nothing refused,
        // hidden, held or counted (the refusals alert, a ban wave's marks, `refused-escalate`, the refused-later order)
        // till the box's own verdict says so. The run stays "being checked"; a moderator's row says why.
        this.sql.exec('INSERT OR REPLACE INTO player_refusals (run, job, apps, at) VALUES (?, ?, ?, ?)', playedRun.id, v.id, refuse, now);
        await this.flag('players-refused', playedRun.id, `refused by ${refuse} players' apps that parted alike (${v.parted.why}), nothing done till the box's audit: job ${v.id}`, now);
        await this.auditLater(v.id, PLAYER_REFUSE_AUDIT, now, true);
        return { judged: 'refused' };
      } else {
        if (Object.keys(claimed.reach ?? {}).some((k) => !(k in (v.reach ?? {})))) return { judged: 'players-unproven' };
        if (judge({ ...v, end: v.end ?? 'none' }, claimed).kind !== 'proven') return { judged: 'players-unproven' };
      }
    }
    // A placing job coalesced while the service already played it (HOR-7528): its verdict is judged as it comes, so a
    // forged run can't slip its refusal by ending a newer one mid-replay. Its error is no one's: it stays dropped.
    const late = row?.state === 'dropped' && row.tail === 0 && row.reason === 'place';
    if (!row || (row.state !== 'queued' && !late)) return { judged: 'unknown' };
    const run = this.run(row.run);
    if (!run) return { judged: 'unknown' };
    // Its logs read once: the claims are judged on them, and its kept verdict's marks slimmed to theirs (HOR-9281).
    const logs = await this.logs(run);
    const claims = await this.claims(run, row.up_to, row.tail === 1, undefined, logs);
    const judged = judge(v, claims);
    // Its process's deaths in a row (HOR-8330: the verdict's `crashed`), kept with its verdict: the try before's, one more.
    const deaths = v.crashed === true ? (((readJsonText(row.verdict) as { deaths?: number } | null)?.deaths ?? 0) + 1) : 0;
    // Its marks slimmed to those its run claimed wherever nothing can claim more (HOR-9281's `slimVerdict`, always since
    // HOR-9297: before, only with the `pack-stored` dial at 2, which live keeps at 0, so every verdict kept the hero's
    // whole key hoard, ~24 bytes a key), kept as JSON: packed alone it would cost the nightly archive more than it saves
    // (each packed row shrinks no further there). Judged on the whole verdict above; every later judge asks the same.
    const whole = { ...v, judged, ...(deaths && { deaths }) };
    const kept = JSON.stringify(slimVerdict(whole, slimmable(run, row, logs) ? claims.marks ?? [] : null));
    if (late && judged.kind === 'error') return { judged: 'error' };
    if (judged.kind === 'error') {
      // An outage (HOR-7484): the places failed, not the job. It waits, tried again, and spends none of its tries.
      if (v.infra === true && now - row.at < OUTAGE_MOST_MS) {
        this.sql.exec('UPDATE replay_jobs SET verdict = ? WHERE id = ?', kept, v.id);
        return { judged: 'error', retry: OUTAGE_RETRY_S };
      }
      // A start no replay of this build can play (HOR-7600, the verdict's `unplayable`: a re-draft before the first act its
      // logged steps don't make, HOR-9367;
      // HOR-7802's 'build', a run its page played on another build than the replay's simulation):
      // left as `error` at once, the run "being checked" as for any error, but nothing held against the account: no
      // flag, no error counted. A Hardcore tail unlocks her as she stood, as an error's does.
      if (v.unplayable) {
        this.endAudit(v.id);
        this.sql.exec("UPDATE replay_jobs SET state = 'error', done = ?, verdict = ?, applied = 0 WHERE id = ?", now, kept, v.id);
        await this.followSoon(v.id, now);
        return { judged: 'error' };
      }
      const tries = row.tries + 1;
      // Its process dead under it REPLAY_DEATHS tries in a row (HOR-8330): it would only die again, each try holding a
      // slot for as long. A moderator's at once, as one past its tries is.
      if (tries >= REPLAY_TRIES || deaths >= REPLAY_DEATHS) {
        this.endAudit(v.id);
        this.sql.exec("UPDATE replay_jobs SET state = 'error', tries = ?, done = ?, verdict = ?, applied = 0 WHERE id = ?", tries, now, kept, v.id);
        // Every try failed (HOR-7464): the account flagged and listed for a moderator, never refused or hidden for it
        // (an error can be our own bug), nor sampled more. A placing run it was to prove, and one it holds, stay
        // "being checked" till it's proven or a moderator settles it (`replayAgain`, `settle`).
        this.marks();
        this.sql.exec('UPDATE marks SET errors = errors + 1, at = ? WHERE one = 1', now);
        await this.followSoon(v.id, now);
        return { judged: 'error' };
      }
      this.sql.exec('UPDATE replay_jobs SET tries = ?, verdict = ? WHERE id = ?', tries, kept, v.id);
      const delay = RETRY_DELAY_S * 2 ** (tries - 1);
      return { judged: 'error', retry: delay };
    }
    // The box's verdict on a players' proof it audits after (HOR-9052) ends the audit: proven, the run's logs may go
    // (`settleRun`); refused, its place is taken back below as any refusal's is.
    if (!players) {
      this.endAudit(v.id);
      this.endPlayersRefusal(v.id);
    }
    this.sql.exec("UPDATE replay_jobs SET state = 'done', done = ?, verdict = ?, applied = 0 WHERE id = ?", now, kept, v.id);
    if (judged.kind === 'proven') {
      // The run's first proof counts it under its page's engine family (HOR-8091, engines.ts), once.
      if (!this.sql.exec('SELECT 1 FROM act_proofs WHERE run = ? AND +state = ?', run.id, 'proven').toArray().length) await countEngine(this.host.env, run.platform ?? null, 'proven', now);
      let fresh = 0;
      for (const act of judged.acts) {
        const before = this.sql.exec('SELECT 1 FROM act_proofs WHERE run = ? AND act = ?', run.id, act).toArray().length;
        if (!before) {
          this.sql.exec("INSERT INTO act_proofs (run, act, state, at) VALUES (?, ?, 'proven', ?)", run.id, act, now);
          fresh++;
        }
      }
      this.marks();
      if (fresh) this.sql.exec('UPDATE marks SET proven = proven + ?, at = ? WHERE one = 1', fresh, now);
      this.provenReach(run.cls, claims.reach);
      // Two players' apps agreeing, audited after (HOR-9052, the `player-audit-async` dial): proven now, so its place
      // counts, its logs kept, and its job sent again as an audit in the box's spare room.
      if (players && audit) this.sql.exec('INSERT OR REPLACE INTO player_audits (run, job, at) VALUES (?, ?, ?)', run.id, v.id, now);
      await this.followSoon(v.id, now);
      if (players && audit) await this.auditLater(v.id, audit === 'top' ? TOP_AUDIT_AFTER : PLAYER_AUDIT_AFTER, now);
      return { judged: 'proven' };
    }
    // Refused: the act, the run hidden from everyone but its player, the account marked, and the hero replayed whole.
    // Its first refusal counts it under its page's engine family (HOR-8091, engines.ts), once.
    if (run.proof !== 'refused') await countEngine(this.host.env, run.platform ?? null, 'refused', now);
    this.sql.exec("INSERT OR REPLACE INTO act_proofs (run, act, state, at) VALUES (?, ?, 'refused', ?)", run.id, judged.act, now);
    this.sql.exec("UPDATE runs SET proof = 'refused', hidden = 1 WHERE id = ?", run.id);
    const why = `run ${run.id} act ${judged.act}: ${judged.why}`;
    this.marks();
    // Hidden and marked for the wave by its follow-up, unless it's held for a moderator (HOR-7725, `massRefusals`).
    this.sql.exec('UPDATE marks SET refused = refused + 1, why = ?, at = ? WHERE one = 1', why, now);
    await this.followSoon(v.id, now);
    return { judged: 'refused' };
  }

  /**
   * What a judged verdict does past the object's own storage (HOR-7725), job `id`'s as its kept verdict says: a Hardcore
   * tail's burial and unlock, the run's proof and its row on the boards, the runs it held, a refusal's marks in D1 and
   * the hero's other runs replayed whole, an error's line for a moderator. Every step may be done again: a verdict whose
   * follow-up failed on the way (D1, R2 or the queue) is finished by the account's next call or its alarm
   * (`finishVerdicts`), the job marked applied once it's whole. Before, the job was done as judged and the rest was lost:
   * a tail's hero locked till she was laid to rest, a proven run "being checked" for good.
   */
  private async followVerdict(id: string, now: number) {
    const row = this.sql.exec<{ run: string; up_to: number; tail: number; state: string; done: number | null; verdict: string | null; applied: number | null; reason: string; asked: string | null }>('SELECT run, up_to, tail, state, done, verdict, applied, reason, asked FROM replay_jobs WHERE id = ?', id).toArray()[0];
    if (!row || row.applied !== 0) return;
    const run = this.run(row.run);
    let v: (ReplayVerdict & { judged?: Judgment }) | null = null;
    try {
      v = row.verdict ? (JSON.parse(unpackJson(row.verdict)) as ReplayVerdict & { judged?: Judgment }) : null;
    } catch {
      v = null;
    }
    const judged = v?.judged;
    // A tail that buries her waits while a run is under way (HOR-7725): the burial changes the save outside that run, whose
    // next batch is made again over the server's save with her still there, and refused (another hero's records), its own
    // Hardcore hero locked. She stays locked meanwhile; the account's next call once the run is over buries her.
    const buries = !!run && (!!run.locked || (row.asked === 'late' && run.replay === 'alive')) && row.tail === 1 && row.state === 'done' && !!judged && (judged.kind === 'proven' ? judged.died !== null : judged.kind === 'refused' && v?.died !== null && v?.died !== undefined);
    if (buries && this.sql.exec("SELECT 1 FROM runs WHERE state = 'open' LIMIT 1").toArray().length) return;
    try {
      // A settle's verdict (HOR-9228) once her tail came while it played: played again with the tail, never judged on
      // the batches alone (the tail may hold her death). Its earlier message's verdict is dropped.
      if (run && row.tail === 1 && row.asked === 'settled' && run.locked && run.replay === 'tail') {
        this.sql.exec("UPDATE replay_jobs SET state = 'dropped' WHERE id = ?", id);
        await this.queue(run, row.up_to, true, 'tail', REASONS.tail, now);
        return;
      }
      if (run && v && judged) {
        // A new verdict on a refused run, its whole's or its Hardcore tail's (HOR-9072): its chain's hard or soft decision
        // is read again, so a tail that refutes it after a pass drops the pass.
        if (row.state === 'done') this.forgetSoft(run.id);
        // And a gear run no replay played, read once (HOR-9367): a replay that plays it after all (proven or refused)
        // decides it instead, so a pass never outlives a refusal.
        if (row.state === 'done') this.forgetUnplayable(run.id);
        if (row.state === 'error') {
          const what = `job ${id} (${row.tail ? 'tail' : `acts 1-${row.up_to}`})`;
          if (!v.unplayable) await this.flag('replay-error', run.id, `${what}: ${judged.kind === 'error' ? judged.why : 'error'}`, now);
          // A run its page played on another build than the replays' (HOR-7802): listed for the owner (`online:mod --
          // other-build`), to replay on its own build or settle, and never counted against the account (no flag).
          // Each with what settling it would accept unchecked (round 5b: the list showed the job and its error alone).
          else if (v.unplayable === 'build') await this.flag('other-build', run.id, `${what}: ${await this.unplayableLine(run)}: ${v.error ?? 'another build'}`, now);
          // Any other start no replay plays (HOR-7600's 'redraft'): listed with them (HOR-7772's red team, round 5). It
          // holds each later place's chain "being checked" till the owner settles it (the chain's off on live); a place
          // wearing its gear reads it on its own (HOR-9367, below).
          else await this.flag('unplayable', run.id, `${what}: unplayable ${v.unplayable}: ${await this.unplayableLine(run)}: ${v.error ?? 'no replay plays its start'}`, now);
          // A tail that can't be replayed unlocks her as she stood (HOR-7484): an error can be our own bug, and a hero left
          // locked for it waited 24 hours to be laid to rest, dead. What the tail held counts for nothing.
          if (row.tail) await this.settleTail(run, null, null, now, false, row.asked);
          // A re-draft's places that wear its gear settled again (HOR-9367): each reads it on its own now
          // (`unplayableStands`), never waiting on a moderator for it.
          if (v.unplayable === 'redraft') await this.release(id, now);
        } else if (judged.kind === 'proven') {
          // A hero a moderator freed (`freeLocked`): her tail known lost, the silence isn't counted against her.
          if (row.tail) await this.settleTail(run, judged.died, v.life ?? null, now, row.asked !== 'freed', row.asked);
          // What an earlier refusal of hers faulted that this replay made as claimed is hers again (HOR-8171): a run
          // replayed again (`replay-run`, the server's own re-check) and proven gives back what its refusal took.
          await this.liftFaults(run.id, `its replay made them (job ${id}, acts 1-${row.up_to})`, now, row.up_to);
          await this.settleRun(this.run(run.id) ?? run, now);
          // Proven for good, its stacks' claims are needed no more (HOR-8171).
          if (this.run(run.id)?.proof === 'proven') this.sql.exec('DELETE FROM claimed_stacks WHERE run = ?', run.id);
          await this.publish(run.id, row.tail && judged.died !== null && this.buried(run.id, row.asked) ? 'death' : null, now);
          await this.factsProof(run.id);
          await this.release(id, now);
        } else if (judged.kind === 'refused') {
          const why = `run ${run.id} act ${judged.act}: ${judged.why}`;
          // Decided once a verdict (HOR-7725): logged, then held for a moderator while many players are refused at once or
          // replays err (the replays wrong, not the players: tonight's stale simulation hid two honest accounts), else
          // punished. Every refusal, however its replay was asked for (HOR-8051): a re-check refused again (`replay-run`,
          // `replay-again`, `recheckRefused`) is decided afresh, never by the run's earlier decision. Only this verdict's
          // own follow-up, done again, takes its decision as made; only `settleHeld` punishes on a moderator's word.
          const decided = this.sql.exec<{ state: string; job: string | null; judged: number | null }>('SELECT state, job, judged FROM refusal_holds WHERE run = ?', run.id).toArray()[0];
          let held = decided && decided.job === id && decided.judged === row.done ? decided.state : null;
          if (held === null) {
            await this.flag('refused', run.id, why, now);
            const because = await this.massRefusals(now);
            if (because) await this.flag('held', run.id, `held for review, not hidden or marked for a ban wave: ${because}. ${why}`, now);
            held = because ? 'held' : 'punish';
            this.sql.exec('INSERT OR REPLACE INTO refusal_holds (run, state, why, at, job, judged) VALUES (?, ?, ?, ?, ?, ?)', run.id, held, because ?? why, now, id, row.done);
          }
          if (held === 'punish') await this.punish(why, run.id, now);
          // What it claimed and its replay never made as claimed is faulted, held or punished alike (HOR-8171): the
          // Forge and Charsi's refuse it, and an essence stack comes back to what the replay made. Never the account.
          // Behind the `refused-items` dial (the owner's 17 Nov: off till our own refusals are near zero).
          if ((await replayDials(this.host.env, now)).refusedItems) await this.faultRefused(run, v, row.up_to, now);
          // A crafted item Charsi handed over before its run was proven is taken back (HOR-8811, the owner's 30 Nov: "if
          // runs comes "dirty" we can reject item later"), held or punished alike, and not behind that dial: he asked for
          // it. Never the account.
          await this.takeCraftBack(run, now);
          // A refused tail settles her all the same (HOR-7484): buried where the replay saw her die before it parted,
          // unlocked as she stood otherwise. Left locked, an honest hero refused by our own bug waited 24 hours to be
          // laid to rest, dead; the refusal itself is the moderator's to look at (the account hidden, marked for the wave).
          if (row.tail) await this.settleTail(run, v.died ?? null, null, now, false, row.asked);
          await this.publish(run.id, row.tail && v.died !== null && v.died !== undefined && this.buried(run.id, row.asked) ? 'death' : null, now);
          await this.factsProof(run.id);
          await this.release(id, now);
          // A canary for the players' replays (HOR-8447): handed out only once a moderator has hidden or banned the account.
          // Refused at a checksum alone: a run refused on its claims (gold or items it never made) replays honestly to the
          // end, and an honest app would be stopped for saying so (HOR-8447's review).
          if (!row.tail && v.parted) await noteCanary(this.host.env, { job: id, account: this.host.account, mode: this.host.mode, build: run.build, data: run.data }, now);
          if (held === 'punish') await this.replayWhole(run, now);
        }
      }
    } catch (error) {
      await this.host.retryAt?.(now + RESEND_AFTER_MS);
      throw error;
    }
    this.sql.exec('UPDATE replay_jobs SET applied = 1 WHERE id = ?', id);
    // The background's next (HOR-7772): by the object's alarm a little later, never at once (the red team's round 3: asked
    // as each verdict came, it took the slot it had just freed).
    if (row.state === 'done' && row.reason === 'background') await this.backgroundSoon(now);
  }

  /**
   * A judged verdict's follow-up, as the verdict comes: one that fails on the way is finished later (`finishVerdicts`,
   * the alarm set), and the consumer is answered as judged, so it never plays the job again for it.
   */
  private async followSoon(id: string, now: number) {
    try {
      await this.followVerdict(id, now);
    } catch (error) {
      console.warn(`[replays] ${id}'s verdict judged, its follow-up left for later: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * A refusal's punishment (HOR-7484): the account hidden in the directory and marked for the next ban wave, here and in
   * D1 (boardRows.ts markWave). Each step may be done again. Both logged by `replays`, naming `run` (HOR-8051): the hide
   * where it hid an active account, as `hide` logs it, and the wave mark each time. An account was found hidden and marked on
   * 16 Nov with nothing in the log but the refusal to say when or why.
   */
  private async punish(why: string, run: string, now: number) {
    this.marks();
    const wave = this.sql.exec<{ wave: string | null }>('SELECT wave FROM marks').one().wave ?? nextBanWave(now);
    this.sql.exec('UPDATE marks SET hidden = 1, wave = ?, why = ?, at = ? WHERE one = 1', wave, why, now);
    const log = (action: 'hide-account' | 'mark-wave', reason: string) =>
      this.host.env.DB.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
        .bind(now, 'replays', action, this.host.account.id, this.host.mode, run, reason.slice(0, 500))
        .run();
    const hid = await this.host.env.DB.prepare("UPDATE accounts SET state = 'hidden' WHERE id = ?1 AND state = 'active'").bind(this.host.account.id).run();
    if (hid.meta?.changes) await log('hide-account', `for the ban wave of ${wave}: ${why}`);
    await markWave(this.host, wave, why, now);
    await log('mark-wave', `${wave}: ${why}`);
  }

  /** Her latest unproven runs, FULL_MOST at most (HOR-7484): every one was asked for, so throwaway runs and one refusal cost a replay each. */
  private async replayWhole(run: ReplayRun, now: number) {
    // None for a hidden or banned account (HOR-8434): it's hidden already, and a moderator asks what he wants replayed.
    if (this.shut()) return;
    const all = this.sql.exec<ReplayRun & Record<string, SqlStorageValue>>("SELECT * FROM runs WHERE cls = ? AND state = 'ended' AND id != ? AND (proof IS NULL OR proof = 'checking') ORDER BY started DESC LIMIT ?", run.cls, run.id, FULL_MOST).toArray();
    for (const other of all) await this.queue(other, other.acts, false, 'full', REASONS.full, now);
  }

  /**
   * Why a refusal now is held for a moderator rather than punished (HOR-7725, the lead's call after HOR-7718's stale
   * simulation), or null: the `refusals` alert's own condition (its dials: runs refused, or accounts refused or hidden,
   * by the replays in the last hour, this one counted), or a replay that erred on every try in the hour. Many players
   * refused at once, or replays failing, means the replays are likely wrong, not the players. D1 unread: held.
   */
  private async massRefusals(now: number): Promise<string | null> {
    try {
      const dials = await alertDials(this.host.env);
      const row = await this.host.env.DB.prepare(
        "SELECT COALESCE(SUM(action = 'refused'), 0) AS runs, COUNT(DISTINCT CASE WHEN action IN ('refused', 'hide-account') THEN account END) AS accounts, COALESCE(SUM(action = 'replay-error'), 0) AS errors FROM moderation WHERE actor = 'replays' AND action IN ('refused', 'hide-account', 'replay-error') AND at > ?1",
      )
        .bind(now - 3_600_000)
        .first<{ runs: number; accounts: number; errors: number }>();
      const runs = row?.runs ?? 0;
      const accounts = row?.accounts ?? 0;
      const errors = row?.errors ?? 0;
      if (runs >= dials.refusedRuns || accounts >= dials.refusedAccounts) return `${runs} runs refused and ${accounts} accounts refused or hidden by the replays in the last hour (the refusals alert's ${dials.refusedRuns} runs or ${dials.refusedAccounts} accounts)`;
      if (errors > 0) return `${errors} replays erred on every try in the last hour`;
      return null;
    } catch (error) {
      return `the refusals couldn't be counted (${error instanceof Error ? error.message : String(error)})`;
    }
  }

  /**
   * A refusal held for review (HOR-7725), settled by a moderator: `apply` punishes the account as the refusal would have
   * (hidden, marked for the ban wave, her other runs replayed whole); otherwise it's dropped, nothing done to the account
   * (the run stays refused; `replay-run` replays it again). Null where the run's refusal isn't held.
   */
  async settleHeld(id: string, apply: boolean, now: number): Promise<{ run: string; held: string } | null> {
    const run = this.run(id);
    const hold = this.sql.exec<{ state: string; why: string }>('SELECT state, why FROM refusal_holds WHERE run = ?', id).toArray()[0];
    if (!run || hold?.state !== 'held') return null;
    if (apply) {
      const why = this.sql.exec<{ why: string | null }>('SELECT why FROM marks').toArray()[0]?.why ?? `run ${id}: refused`;
      await this.punish(why, id, now);
      await this.replayWhole(run, now);
    }
    this.sql.exec('UPDATE refusal_holds SET state = ?, at = ? WHERE run = ?', apply ? 'applied' : 'dropped', now, id);
    // A moderator's word on it (HOR-9072): its chain's decision is read again, a pass gone once it's punished.
    this.forgetSoft(id);
    return { run: id, held: apply ? 'applied' : 'dropped' };
  }

  // ——— A refused run's items (HOR-8171) ———

  /**
   * What refused run `run` claimed and its replay never made as claimed, faulted (HOR-8171; 17 Nov: a run claimed a
   * Burning Essence stack of 99 where its replay made 2, and the save kept it, spent at the Forge while the verdict was
   * held). Only in the acts the replay agreed through (`agreed`): where it parted, what came after was never judged, and
   * most refusals so far were our own bugs. Each item: faulted (runs.ts refused_items: Charsi buys none, the Forge takes
   * none); an essence stack: what it was claimed at past what the replay made is taken back off the save, that stack
   * first, then the account's others of its kind (refusedItems.ts takeEssences), once no run is open. An item the replay
   * made as claimed is never touched. Logged for a moderator (`faulted`); undone by `liftFaults`. Safe to do again.
   */
  private async faultRefused(run: ReplayRun, v: ReplayVerdict, upTo: number, now: number) {
    const agreed = new Set(v.agreed ?? []);
    const never = new Map<string, number>();
    for (const c of this.sql.exec<{ id: string; act: number; hash: string }>('SELECT id, act, hash FROM items_all WHERE run = ? AND act <= ? ORDER BY act', run.id, upTo).toArray()) {
      if (agreed.has(c.act) && !(v.items?.[c.id] ?? []).includes(c.hash) && !never.has(c.id)) never.set(c.id, c.act);
    }
    if (!never.size) return;
    // The start save from its logs: a read that fails throws, and the follow-up is finished later (`finishVerdicts`). With
    // none to read, what the replay made of a stack she held before the run is unknown, and no stack is touched.
    const logs = await this.logs(run);
    const start = itemsOf(readJsonText(logs?.start));
    const held = itemsOf(this.host.load(now).save);
    const faulted: string[] = [];
    const cuts: string[] = [];
    for (const [id, act] of never) {
      // Its claims in the acts the replay agreed through alone: where it parted, a claim was never judged.
      const claimed = this.sql.exec<{ count: number; act: number; item: string }>('SELECT count, act, item FROM stacks_all WHERE run = ? AND id = ? AND act <= ? ORDER BY count DESC', run.id, id, upTo).toArray().filter((c) => agreed.has(c.act));
      const template = (readJsonText(claimed[0]?.item) ?? held.get(id)?.item ?? start.get(id)?.item) as Record<string, unknown> | undefined;
      if (template?.type === 'essence' && typeof template.base === 'string') {
        if (!logs) continue;
        const most = claimed.length ? claimed[0].count : countOf(held.get(id)?.item ?? template);
        const made = await madeOf([template, start.get(id)?.item, held.get(id)?.item], v.items?.[id] ?? [], start.get(id)?.item);
        if (most > made) {
          // Refused again once given back, it's taken again; refused again before it was given back, it stays taken.
          const was = this.sql.exec<{ state: string }>('SELECT state FROM refused_cuts WHERE run = ? AND id = ?', run.id, id).toArray()[0]?.state;
          if (was === undefined || was === 'back') {
            // Her stacks of the kind this replay made are never taken (HOR-8171): only the claim's surplus is. Each with the
            // versions the replay held, so one changed since (forged essences joined to it) is taken as any (`applyCuts`).
            const keep: Record<string, string[]> = {};
            for (const [other, hashes] of Object.entries(v.items ?? {})) if (other !== id && held.get(other)?.item.type === 'essence') keep[other] = hashes;
            this.sql.exec("INSERT OR REPLACE INTO refused_cuts (run, id, act, base, made, want, state, taken, short, keep, at) VALUES (?, ?, ?, ?, ?, ?, 'due', NULL, 0, ?, ?)", run.id, id, act, template.base, made, most - made, JSON.stringify(keep), now);
            cuts.push(`${most - made} ${template.base} (${id} claimed at ${most}, its replay made ${made})`);
          } else if (was === 'back-due') this.sql.exec("UPDATE refused_cuts SET state = 'cut' WHERE run = ? AND id = ?", run.id, id);
          continue;
        }
      }
      const why = `run ${run.id} act ${act}: never made as claimed`;
      if (this.sql.exec('SELECT 1 FROM refused_items WHERE run = ? AND id = ?', run.id, id).toArray().length) continue;
      this.sql.exec('INSERT INTO refused_items (run, id, act, why, at) VALUES (?, ?, ?, ?, ?)', run.id, id, act, why, now);
      faulted.push(id);
    }
    if (faulted.length || cuts.length) {
      const parts = [faulted.length ? `faulted, Charsi's and the Forge refuse them: ${faulted.join(', ')}` : '', cuts.length ? `to take back: ${cuts.join('; ')}` : ''].filter(Boolean);
      await this.flag('faulted', run.id, `run ${run.id}, what its replay never made as claimed: ${parts.join('; ')}`, now);
    }
    await this.applyCuts(now);
  }

  /**
   * The essences refused runs claimed past what their replays made taken back, and those of runs cleared since given
   * back (HOR-8171, refused_cuts), on the save, once no run is open: the open run's next batch would make its own copy
   * again over the server's save (run.ts `differs`), the essences back as a find, and refuse an honest run. Each taking
   * logged (`faulted`), with what was nowhere (spent or sold) and the items the Forge tempered since with the kind's
   * essences, faulted. Called as a refusal is decided, as one is lifted, and by the account's calls and its alarm
   * (`finishVerdicts`).
   */
  async applyCuts(now: number): Promise<void> {
    // A refused craft's item first (HOR-8811), on the same moments: its own write.
    await this.applyCraftTakes(now);
    // Read first, the save loaded only where there's work: this runs on every call that plays or looks.
    const waiting = this.sql
      .exec<{ run: string; id: string; act: number; base: string; made: number; want: number; state: string; taken: string | null; keep: string | null; tried: number | null }>("SELECT run, id, act, base, made, want, state, taken, keep, tried FROM refused_cuts WHERE state IN ('due', 'back-due') ORDER BY at")
      .toArray();
    if (!waiting.length || this.sql.exec("SELECT 1 FROM runs WHERE state = 'open' LIMIT 1").toArray().length) return;
    const loaded = this.host.load(now);
    // A give-back that found no room is tried again once the save has changed (`tried`), never on every call.
    const rows = waiting.filter((r) => r.state === 'due' || r.tried !== loaded.version);
    if (!rows.length) return;
    let save = loaded.save;
    let changed = false;
    const lines: [string, 'faulted' | 'unfaulted', string][] = [];
    for (const row of rows) {
      const run = this.run(row.run);
      if (!run) continue;
      if (row.state === 'due') {
        // Kept: a stack of the kind still as the replay made it (one of the versions it held), now as the cut is made.
        const held = itemsOf(save);
        const keep: string[] = [];
        for (const [other, hashes] of Object.entries((readJsonText(row.keep) ?? {}) as Record<string, string[]>)) {
          const item = held.get(other)?.item;
          if (item && Array.isArray(hashes) && hashes.includes(await itemHash(item))) keep.push(other);
        }
        const out = this.rulesNow().takeEssences(save, run.cls, { base: row.base, id: row.id, made: row.made, want: row.want, keep });
        save = out.save;
        changed ||= out.taken.length > 0;
        this.sql.exec("UPDATE refused_cuts SET state = 'cut', taken = ?, short = ? WHERE run = ? AND id = ?", JSON.stringify(out.taken), out.short, row.run, row.id);
        const tempered = out.short > 0 ? this.faultSpent(run, row, out.short, now) : [];
        const from = out.taken.map((t) => `${t.count} from ${t.id}`).join(', ') || 'none found';
        lines.push([row.run, 'faulted', `${row.want - out.short} ${row.base} taken back off the save (${from})${out.short ? `; ${out.short} nowhere (spent or sold)${tempered.length ? `, the items the Forge tempered since faulted: ${tempered.join(', ')}` : ''}` : ''}`]);
      } else {
        const taken = (readJsonText(row.taken) ?? []) as TakenStack[];
        const out = this.rulesNow().giveEssencesBack(save, run.cls, taken);
        save = out.save;
        const count = (list: TakenStack[]) => list.reduce((n, t) => n + t.count, 0);
        changed ||= count(out.left) < count(taken);
        this.sql.exec('UPDATE refused_cuts SET state = ?, taken = ?, tried = ? WHERE run = ? AND id = ?', out.left.length ? 'back-due' : 'back', JSON.stringify(out.left), out.left.length ? loaded.version + (changed ? 1 : 0) : null, row.run, row.id);
        if (count(out.left) < count(taken)) lines.push([row.run, 'unfaulted', `${count(taken) - count(out.left)} ${row.base} given back${out.left.length ? `, ${count(out.left)} still to give: no room for them yet` : ''}`]);
      }
    }
    if (changed) this.host.write(save, loaded.version + 1, now);
    for (const [run, action, line] of lines) await this.flag(action, run, line, now);
  }

  /**
   * Refused run `run`'s crafted item, if Charsi handed it over before the refusal (HOR-8811): due to be taken back off the
   * save (craft_takes), and taken now if no run is open (`applyCraftTakes`). Its claim is found by the craft that opened
   * inside the run (craft_claims: the record's stamp between the run's start and end), whatever record the save holds
   * now. Refused again once given back, it's taken again; refused again before it was given back, it stays taken. Safe
   * to do again. With the `craft-takes` dial at 0 (HOR-9100, the owner's 4 Dec: "pause take-back"), nothing new is taken:
   * the refusal is logged for a moderator with its item left where it is.
   */
  private async takeCraftBack(run: ReplayRun, now: number) {
    if (run.kind !== 'craft' || run.reason !== 'won') return;
    const claim = this.sql
      .exec<{ item: string }>('SELECT item FROM craft_claims WHERE cls = ? AND opened >= ? AND opened <= ? ORDER BY opened DESC LIMIT 1', run.cls, run.started, run.ended ?? Number.MAX_SAFE_INTEGER)
      .toArray()[0];
    if (!claim) return;
    const was = this.sql.exec<{ state: string }>('SELECT state FROM craft_takes WHERE run = ?', run.id).toArray()[0]?.state;
    if ((was === undefined || was === 'back') && !(await replayDials(this.host.env, now)).craftTakes) {
      await this.flag('unfaulted', run.id, `the crafted item ${claim.item} not taken back though its run was refused: take-backs are paused (the craft-takes dial)`, now);
      return;
    }
    if (was === undefined || was === 'back') this.sql.exec("INSERT OR REPLACE INTO craft_takes (run, cls, item, state, taken, tried, at) VALUES (?, ?, ?, 'due', NULL, NULL, ?)", run.id, run.cls, claim.item, now);
    else if (was === 'back-due') this.sql.exec("UPDATE craft_takes SET state = 'taken', tried = NULL WHERE run = ?", run.id);
    await this.applyCraftTakes(now);
  }

  /**
   * The crafted items refused runs' Collects handed over taken back (HOR-8811, craft_takes), and those of runs cleared
   * since given back, on the save, once no run is open: the open run's next batch would make its own copy again over the
   * server's save (run.ts `differs`) and refuse an honest run. Each logged for a moderator (`faulted`, `unfaulted`), with
   * where it was or that it was nowhere (salvaged, or sold off Charsi's Buy Back): nothing more is taken for it. Called
   * where `applyCuts` is: as a refusal is decided, as one is lifted, as a run ends, by the account's calls and its alarm.
   * With the `craft-takes` dial at 0 (HOR-9100), one still due is let go, run open or not, and logged; the give-backs go
   * on.
   */
  private async applyCraftTakes(now: number): Promise<void> {
    let waiting = this.sql
      .exec<{ run: string; cls: string; item: string; state: string; taken: string | null; tried: number | null; shelf: string | null }>("SELECT run, cls, item, state, taken, tried, shelf FROM craft_takes WHERE state IN ('due', 'back-due') ORDER BY at")
      .toArray();
    if (waiting.some((r) => r.state === 'due') && !(await replayDials(this.host.env, now)).craftTakes) {
      for (const row of waiting.filter((r) => r.state === 'due')) {
        this.sql.exec("DELETE FROM craft_takes WHERE run = ? AND state = 'due'", row.run);
        await this.flag('unfaulted', row.run, `the crafted item ${row.item} no longer to take back: take-backs are paused (the craft-takes dial)`, now);
      }
      waiting = waiting.filter((r) => r.state !== 'due');
    }
    if (!waiting.length || this.sql.exec("SELECT 1 FROM runs WHERE state = 'open' LIMIT 1").toArray().length) return;
    const loaded = this.host.load(now);
    // A give-back that found no room is tried again once the save has changed (`tried`), never on every call.
    const rows = waiting.filter((r) => r.state === 'due' || r.tried !== loaded.version);
    if (!rows.length) return;
    let save = loaded.save;
    let changed = false;
    const lines: [string, 'faulted' | 'unfaulted', string][] = [];
    for (const row of rows) {
      if (row.state === 'due') {
        const out = this.rulesNow().takeCraftedItem(save, row.cls, row.item);
        if (out.item) {
          save = out.save;
          changed = true;
          this.sql.exec("UPDATE craft_takes SET state = 'taken', taken = ?, shelf = ? WHERE run = ?", JSON.stringify(out.item), out.soldBy ?? '', row.run);
          const kept = Array.isArray(out.item.socketed) ? out.item.socketed.length : 0;
          const jewels = [out.jewels ? `${out.jewels} jewel${out.jewels === 1 ? '' : 's'} socketed in it given to the hero` : '', kept ? `${kept} with no room for them went with it` : ''].filter(Boolean).join(', ');
          lines.push([row.run, 'faulted', `the crafted item ${row.item} taken back off the save (${out.where.join(', ')}): its run's replay refused it after Charsi handed it over${jewels ? `; ${jewels}` : ''}`]);
        } else {
          this.sql.exec("UPDATE craft_takes SET state = 'gone' WHERE run = ?", row.run);
          lines.push([row.run, 'faulted', `the crafted item ${row.item} was nowhere to take back (salvaged, or sold off Charsi's Buy Back): its run's replay refused it after Charsi handed it over`]);
        }
      } else {
        const item = readJsonText(row.taken) as Record<string, unknown> | null;
        const there = !!item && itemsOf(save).has(row.item);
        // Off Charsi's Buy Back it goes back onto it (HOR-9278); a row made before the shelf was kept has its log line say.
        const shelf = item && !there ? await this.craftShelf(row) : '';
        if (shelf === null) continue;
        const out = item && !there ? this.rulesNow().giveCraftedItemBack(save, row.cls, item, shelf || null) : null;
        if (!item || there || out?.placed) {
          if (out) {
            save = out.save;
            changed = true;
            lines.push([row.run, 'unfaulted', `the crafted item ${row.item} given back`]);
          }
          this.sql.exec("UPDATE craft_takes SET state = 'back', tried = NULL WHERE run = ?", row.run);
        } else this.sql.exec('UPDATE craft_takes SET tried = ? WHERE run = ?', loaded.version + (changed ? 1 : 0), row.run);
      }
    }
    if (changed) this.host.write(save, loaded.version + 1, now);
    for (const [run, action, line] of lines) await this.flag(action, run, line, now);
  }

  /**
   * Where crafted item `row.item` lay when it was taken (HOR-9278): the hero who sold it where it lay on Charsi's Buy Back
   * page, '' anywhere else. A row made before the shelf was kept (NULL) is told by its `faulted` log line, whose place was
   * "(Charsi's Buy Back)" alone: the crafting hero, who sold it, is the best that's known. Null where the log can't be read:
   * the give-back waits, never going to her bags unsure.
   */
  private async craftShelf(row: { run: string; cls: string; item: string; shelf: string | null }): Promise<string | null> {
    if (row.shelf !== null) return row.shelf;
    try {
      const line = await this.host.env.DB.prepare("SELECT 1 AS one FROM moderation WHERE run = ?1 AND account = ?2 AND action = 'faulted' AND reason LIKE ?3 LIMIT 1")
        .bind(row.run, this.host.account.id, `the crafted item ${row.item} taken back off the save (Charsi's Buy Back):%`)
        .first();
      return line ? row.cls : '';
    } catch (error) {
      console.warn(`craft_takes ${row.run}: the log line of where ${row.item} was taken from didn't read: ${String(error)}`);
      return null;
    }
  }

  /** A refused run's essences taken back or given back as a run ends (runs.ts RunWatch.cutsDue, HOR-8171): `applyCuts`. */
  async cutsDue(now: number): Promise<void> {
    await this.applyCuts(now);
  }

  /**
   * The items the Forge tempered with essences of refused run `run`'s kind since it began (HOR-8171, forge_spends), the
   * earliest first, till they come to `short`, the essences it claimed that were nowhere to take back: each faulted with
   * the claim's act, lifted with it. Their tempers stay (a moderator's to judge): no more tries, no sale.
   */
  private faultSpent(run: ReplayRun, cut: { id: string; act: number; base: string }, short: number, now: number): string[] {
    if (cut.base !== TERROR_ESSENCE) return [];
    const spends = this.sql.exec<{ item: string; spent: number }>('SELECT item, spent FROM forge_spends WHERE at >= ? ORDER BY at', run.started).toArray();
    const items: string[] = [];
    let left = short;
    for (const s of spends) {
      if (left <= 0) break;
      left -= s.spent;
      if (items.includes(s.item)) continue;
      items.push(s.item);
      this.sql.exec('INSERT OR IGNORE INTO refused_items (run, id, act, why, at) VALUES (?, ?, ?, ?, ?)', run.id, s.item, cut.act, `run ${run.id} act ${cut.act}: tempered with ${TERROR_ESSENCE}s its replay never made (${cut.id})`, now);
    }
    return items;
  }

  /**
   * A refused run's faults lifted (HOR-8171), `run`'s or every run's (null), those of its acts to `upTo` alone where a
   * replay proved that far: its items no longer faulted, and its essences given back (a taking still due dropped).
   * Called where the run is cleared: its replay proves it (a moderator's `replay-run`, the server's own re-check), a
   * moderator settles it or a clear past it (`settle`), or shows the account again (`unhide-account`, account.ts
   * `liftFaults`). Logged (`unfaulted`) with why. How many faults and takings it lifted.
   */
  async liftFaults(run: string | null, why: string, now: number, upTo = Infinity): Promise<number> {
    const where = run === null ? 'act <= ?' : 'run = ? AND act <= ?';
    const args = run === null ? [Math.min(upTo, 1e9)] : [run, Math.min(upTo, 1e9)];
    const items = this.sql.exec<{ run: string; id: string }>(`SELECT run, id FROM refused_items WHERE ${where}`, ...args).toArray();
    const cuts = this.sql.exec<{ run: string; id: string; state: string }>(`SELECT run, id, state FROM refused_cuts WHERE state IN ('due', 'cut') AND ${where}`, ...args).toArray();
    // A refused craft's item (HOR-8811): given back once its run is cleared whole (its one act, or a moderator's word).
    const crafted = this.sql
      .exec<{ run: string; item: string; state: string }>(`SELECT t.run, t.item, t.state FROM craft_takes t JOIN runs r ON r.id = t.run WHERE t.state IN ('due', 'taken') AND r.acts <= ?${run === null ? '' : ' AND t.run = ?'}`, ...(run === null ? [Math.min(upTo, 1e9)] : [Math.min(upTo, 1e9), run]))
      .toArray();
    if (!items.length && !cuts.length && !crafted.length) return 0;
    for (const c of crafted) {
      if (c.state === 'due') this.sql.exec("DELETE FROM craft_takes WHERE run = ? AND state = 'due'", c.run);
      else this.sql.exec("UPDATE craft_takes SET state = 'back-due', tried = NULL WHERE run = ? AND state = 'taken'", c.run);
      await this.flag('unfaulted', c.run, `${why}: the crafted item ${c.item} ${c.state === 'due' ? 'no longer to take back' : 'to give back'}`, now);
    }
    this.sql.exec(`DELETE FROM refused_items WHERE ${where}`, ...args);
    this.sql.exec(`DELETE FROM refused_cuts WHERE state = 'due' AND ${where}`, ...args);
    this.sql.exec(`UPDATE refused_cuts SET state = 'back-due', tried = NULL WHERE state = 'cut' AND ${where}`, ...args);
    for (const id of new Set([...items, ...cuts].map((r) => r.run))) {
      const lifted = items.filter((r) => r.run === id).map((r) => r.id);
      const back = cuts.filter((r) => r.run === id && r.state === 'cut').map((r) => r.id);
      await this.flag('unfaulted', id, `${why}: ${[lifted.length ? `no longer faulted: ${lifted.join(', ')}` : '', back.length ? `essences given back: ${back.join(', ')}` : ''].filter(Boolean).join('; ') || 'a taking still due dropped'}`, now);
    }
    await this.applyCuts(now);
    return items.length + cuts.length + crafted.length;
  }

  /** Every verdict whose follow-up failed on the way (HOR-7725), finished now: by the account's calls and its alarm. */
  async finishVerdicts(now: number): Promise<void> {
    const left = this.sql.exec<{ id: string }>('SELECT id FROM replay_jobs WHERE applied = 0 ORDER BY done LIMIT 5').toArray();
    for (const job of left) {
      try {
        await this.followVerdict(job.id, now);
      } catch (error) {
        console.warn(`[replays] ${job.id}'s verdict still unfinished: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    // The places a proof or a settle left to settle and write again (HOR-8839), a few a call.
    await this.followUpDue(now).catch((error: unknown) => console.warn(`[replays] a proof's places not all settled yet: ${error instanceof Error ? error.message : String(error)}`));
    // A refused run's essences to take back or give back (HOR-8171), waiting for no run to be open.
    await this.applyCuts(now).catch((error: unknown) => console.warn(`[replays] a refused run's essences not taken or given back yet: ${error instanceof Error ? error.message : String(error)}`));
    // An account shown again whose places weren't all asked for again yet (HOR-8434).
    await this.reopenDue(now);
  }

  /**
   * A Hardcore tail replayed: buried where she died in it, and unlocked either way (the design §5.4: a disconnect never
   * kills). Alive, the silent end is counted where it looks like a death hidden (`silentEnd`), unless `counted` is false
   * (a refused or errored tail, HOR-7484: the refusal or the error is the moderator's already). Settled with no tail
   * (`asked` `settled`, HOR-9228), the silent end is counted as one with none (replayRules.ts `NO_TAIL`). A hero no
   * longer locked is a late tail's (`lateTail`).
   */
  private async settleTail(run: ReplayRun, died: number | null, life: number | null, now: number, counted = true, asked: string | null = null) {
    if (!run.locked) return this.lateTail(run, died, life, now, counted, asked);
    if (died !== null) await this.buryFor(run, now);
    this.sql.exec("UPDATE runs SET locked = 0, replay = ? WHERE id = ?", died !== null ? 'died' : 'alive', run.id);
    if (died === null && counted) await this.silentEnd(run, life, now, asked === 'settled');
  }

  /**
   * Whether a tail's death buried her (a late tail's only where it reached her, `lateTail`): the ladder's death is
   * published for it alone, never a later hero's of her class.
   */
  private buried(run: string, asked: string | null): boolean {
    return asked !== 'late' || this.run(run)?.replay === 'died';
  }

  /** Her hero buried for run `run`'s death: on the ladder as she stood, then dead (`bury`). */
  private async buryFor(run: ReplayRun, now: number) {
    const { version, save } = this.host.load(now);
    await this.beforeBurial(run.id, save, now);
    if (this.rulesNow().bury(save, run.cls)) this.host.write(save, version + 1, now);
  }

  /**
   * A tail that came after her run was settled without it (HOR-9228, `asked` `late`), replayed: a death in it stands, as
   * it would have had it come first, and she's buried then (the verdict's follow-up waits for a run under way); alive,
   * the count its absence made (replayRules.ts `NO_TAIL`) is taken back and the tail counted as any is. Never a later hero's: one of
   * her class who died since (and a new hero made) is past this tail's reach.
   */
  private async lateTail(run: ReplayRun, died: number | null, life: number | null, now: number, counted: boolean, asked: string | null) {
    if (asked !== 'late' || run.replay !== 'alive') return;
    if (this.lifeStart(run.cls, run.id) > (run.ended ?? run.started)) return;
    if (died !== null) {
      await this.buryFor(run, now);
      this.sql.exec("UPDATE runs SET replay = 'died' WHERE id = ?", run.id);
      return;
    }
    // Only a tail its replay proved: a refused or unplayable one shows nothing, and never clears a count.
    if (!counted) return;
    // The settle's count (NO_TAIL, or low life) taken back, then judged again on the tail as any is, so it's never
    // counted twice. One a hide has already seen stays: the moderator's.
    if (this.sql.exec('SELECT 1 FROM silent_ends WHERE run = ? AND seen = 0', run.id).toArray().length) {
      this.sql.exec('DELETE FROM silent_ends WHERE run = ? AND seen = 0', run.id);
      this.marks();
      this.sql.exec('UPDATE marks SET silent = MAX(0, silent - 1) WHERE one = 1');
    }
    await this.silentEnd(run, life, now);
  }

  /**
   * A silent Hardcore end her tail's replay found her alive from (HOR-7465; the design §5.4): counted where she was at
   * low life at the last checkpoint, or where, after a batch on the rhythm, the tail covers much less of the silence
   * than an honest page playing on through it keeps (replayRules.ts silentEndWhy). Logged for a moderator; a hero with
   * `silent-ends` of them this life hides the account for one. Nothing else: she's unlocked alive as before.
   */
  private async silentEnd(run: ReplayRun, life: number | null, now: number, noTail = false) {
    const facts = this.sql.exec<{ last: number; ended: number | null }>('SELECT last, ended FROM runs WHERE id = ?', run.id).one();
    const tail = await this.tail(run);
    const logs = await this.logs(run);
    const lastBatch = logs?.batches.filter((b) => !b.tail).at(-1);
    const rhythm = (BATCH_EVERY_MS[this.host.mode] / 1000) * TICKS_A_SECOND;
    const why = silentEndWhy({
      reason: run.reason ?? '',
      life,
      tailMs: ((tail?.ticks ?? 0) * 1000) / TICKS_A_SECOND,
      // The device plays on through a silence till the ticket's `silence` (run.ts lost), so no more than that is waited.
      waitMs: Math.min(Math.max(0, (facts.ended ?? now) - facts.last), SILENCE_MS[this.host.mode]),
      onRhythm: !!lastBatch && lastBatch.ticks >= rhythm * ON_RHYTHM,
      ...(noTail && !tail && { noTail: { batches: run.batches } }),
    });
    if (!why) return;
    this.sql.exec('INSERT OR IGNORE INTO silent_ends (run, cls, at, why) VALUES (?, ?, ?, ?)', run.id, run.cls, now, why);
    this.marks();
    this.sql.exec('UPDATE marks SET silent = silent + 1, at = ? WHERE one = 1', now);
    await this.flag('silent-end', run.id, `${run.cls}: ${why}`, now);
    const count = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM silent_ends WHERE cls = ? AND at > ? AND seen = 0', run.cls, this.lifeStart(run.cls)).one().n;
    const dials = await replayDials(this.host.env, now);
    if (reached(count, dials.silentEnds)) {
      await this.hide(`${run.cls}: ${count} silent Hardcore ends this life (silent-ends ${dials.silentEnds})`, now);
      this.sql.exec('UPDATE silent_ends SET seen = 1 WHERE cls = ?', run.cls);
    }
  }

  /**
   * Every act of the run proven: the run is, and its logs go from R2. A run held for other jobs (HOR-7467: a new placing
   * hero's backlog) stays "being checked" while any of them waits or ended in `error`, unless a moderator settled the
   * run that job replays (`settle`): settled, it's done, as a proven one is. Held for good where one's run was refused
   * (HOR-7772).
   */
  private async settleRun(run: ReplayRun, now: number) {
    // A hidden or banned account's run is settled once it's shown again (HOR-8434, `reopen`): its gear's and chain's jobs
    // were dropped as it was hidden, so a place whose own replay came back meanwhile would count without them.
    if (this.shut()) return;
    if (!this.ownProven(run)) return;
    // Held while a job it waits on is queued or erred and its run isn't settled (another build's too, HOR-7772's red
    // team, round 5: chain.ts), and for good where one's run was refused
    // (HOR-7772's red team: a refused job is `done`, and with the refusal held for review the account isn't even hidden,
    // so the place ranked).
    // Never on a run behind the account's proven point (HOR-7858): everything there is proven or vouched for by a
    // moderator's settle past it (`--past-refused`). On 13 Nov a player's 11 later places stayed "being checked" with their
    // chains whole, each held on its dead gaps' errored jobs, till a moderator settled each by hand.
    // With the chain switched off since (`chain-runs` 0; HOR-8399, launch day, the owner's word), a place held on its
    // chain waits only for its own acts, its gear's and its backlog: its chain's holds no longer hold it.
    const chained = run.proof === 'checking' && this.chained(run.id);
    const dials = chained ? await replayDials(this.host.env, now) : null;
    const holding = this.holdsOf(run);
    // A hold on a refused run stands only where its refusal is hard or her gear has a piece of it its replay never made
    // (HOR-9072, `holdStands`): a soft one's run holds her no longer. A gear run whose start no replay plays (HOR-9367, a
    // re-draft) is read the same way (`unplayableStands`): with no cheat sign it holds her no longer, its items counting.
    const standing: typeof holding = [];
    const budget = { left: SOFT_READS_A_CALL };
    for (const h of holding) {
      if (!h.of) standing.push(h);
      else if (this.refusedRun(h.of)) {
        if (await this.holdStands(run, h.of, now, budget)) standing.push(h);
      } else if (h.why !== 'item' || !this.unplayableRedraft(h.of) || (await this.unplayableStands(run, h.of, now, budget))) standing.push(h);
    }
    const chainOnly = this.chainOnly(run.id);
    const held = dials && dials.chainRuns === 0 ? standing.filter((h) => !chainOnly(h)) : standing;
    if (held.length) return;
    // A place waiting on its chain (HOR-7772) counts once the chain is whole: till then each round done asks the next,
    // and a run in it that can never be proven (refused, swept) keeps it "being checked" for good. Its proven point
    // moves on to it once it counts. With the chain switched off since, it settles as today's, its proven point where it
    // was: the runs before it aren't proven, and with the chain on again a later place's chain still asks them.
    let whole = false;
    if (chained && dials) {
      if (dials.chainRuns > 0) {
        if ((await this.chainRound(run, dials.chainRuns, now)) !== 'whole') return;
        whole = true;
      }
    }
    const was = run.proof;
    this.sql.exec("UPDATE runs SET proof = 'proven' WHERE id = ? AND proof IS NOT 'refused'", run.id);
    // Its verdicts' detail due 30 days on (HOR-9281, verdictPrune.ts): what keeps it whole is asked then.
    schedulePrune(this.sql, this.host.mode, run.id, now);
    if (whole) movePoint(this.sql, run.started);
    // Proven, it may close the account's oldest gap: its proven point moves on past every run proven since (HOR-7772).
    this.advancePoint();
    const bucket = this.host.env.RUNS;
    // A locked hero's tail is still the replay's: the logs stay till she's settled. So do those of a run the box audits
    // after two players' apps proved it (HOR-9052), till the box has played it; and those of a run settled without its
    // tail (HOR-9228), for a tail come late (`lateTail`), till LATE_TAIL_MS after its end (`sweepLogs`).
    const late = this.keptForLate(run.id);
    if (late !== null) await this.logsDueBy(late + LATE_TAIL_MS);
    if (bucket && late === null && !this.run(run.id)?.locked && !this.sql.exec('SELECT 1 FROM player_audits WHERE run = ?', run.id).toArray().length) {
      await bucket.delete([logKey(this.host.account.id, this.host.mode, run.id), tailKey(this.host.account.id, this.host.mode, run.id)]);
      this.sql.exec('UPDATE runs SET archived = 2 WHERE id = ?', run.id);
    }
    // A run newly proven may be the last of a later place's chain (HOR-7772: one a moderator's `replay-run` replayed
    // again under a new job no place was held on, say): each place of hers waiting on hers settled again.
    if (was !== 'proven' && was !== 'refused') await this.settleChains(run, now);
  }

  /**
   * The account's places begun after `run` that wait on their chain, settled again and their rows written (HOR-7772), and
   * those proven already whose rows waited on a gap it closed (HOR-7841).
   */
  private async settleChains(run: ReplayRun, now: number) {
    // Noted first (HOR-8839), its cursors moved back to it where they were past it: a call settles FOLLOW_STEPS_MOST of
    // them (`followUpDue`), oldest first, and the account's next calls and its alarm the rest. Before, every later place
    // was settled in the call, each settle's own proof settling the places after it again. None after it: nothing noted.
    ensureBoardTables(this.sql);
    const any = this.sql
      .exec(
        `SELECT 1 FROM replay_chains c JOIN runs r ON r.id = c.run WHERE r.proof = 'checking' AND r.started > ?1
         UNION ALL SELECT 1 FROM gapped_rows g JOIN runs r ON r.id = g.run WHERE r.started > ?1 LIMIT 1`,
        run.started,
      )
      .toArray().length;
    if (!any) return this.followUpDue(now);
    this.sql.exec(
      `INSERT INTO chain_settles (one, places, gapped, at) VALUES (1, ?1, ?1, ?2)
       ON CONFLICT (one) DO UPDATE SET places = MIN(COALESCE(places, excluded.places), excluded.places), gapped = MIN(gapped, excluded.gapped), at = excluded.at`,
      run.started,
      now,
    );
    await this.followUpDue(now);
  }

  /**
   * The next of the places noted by `settleChains`, oldest first, settled and written again; then her places proven
   * already whose rows waited on a gap. 'done' where none is left.
   */
  private async chainStep(now: number): Promise<'step' | 'look' | 'done' | null> {
    const due = this.sql.exec<{ places: number | null; gapped: number; doing: string | null }>('SELECT places, gapped, doing FROM chain_settles WHERE one = 1').toArray()[0];
    if (!due) return null;
    if (due.places !== null) {
      // The account's places begun after it that wait on their chain, settled again and their rows written (HOR-7772).
      // One settled whose row failed to go is written first (`doing`): proven, it's no longer "checking" to be found.
      const doing = due.doing ? this.run(due.doing) : null;
      const next = doing
        ? { id: doing.id, started: doing.started }
        : this.sql
            .exec<{ id: string; started: number }>("SELECT r.id, r.started FROM replay_chains c JOIN runs r ON r.id = c.run WHERE r.proof = 'checking' AND r.started > ? ORDER BY r.started LIMIT 1", due.places)
            .toArray()[0];
      if (!next) {
        this.sql.exec('UPDATE chain_settles SET places = NULL, doing = NULL WHERE one = 1 AND places = ?', due.places);
        return 'look';
      }
      this.sql.exec('UPDATE chain_settles SET doing = ? WHERE one = 1', next.id);
      const place = this.run(next.id);
      if (place && place.proof === 'checking') await this.settleRun(place, now);
      if (place && (place.proof === 'checking' || doing)) await this.publish(next.id, null, now);
      // Past it once it's done: a failure on the way leaves it next (`doing`), for the next call or the alarm. A cursor
      // a settle moved back meanwhile stays where it was put.
      this.sql.exec('UPDATE chain_settles SET doing = NULL WHERE one = 1');
      this.sql.exec('UPDATE chain_settles SET places = ? WHERE one = 1 AND places = ?', next.started, due.places);
      return 'step';
    }
    // And her places proven already whose rows waited on a gap (HOR-7841): a place proven on its own with an unproven
    // run before it is written "unchecked" (boardRows.ts publishRun) and noted (`gapped_rows`), so each is written again
    // once its chain is whole, and only those: once written proven it's no longer noted, so a later proof or settle
    // writes nothing of it again (the background proves an account's runs one by one, and every proof rewrote all of
    // her later places). Before, only places still "checking" were: on 13 Nov two players' places, proven before
    // the chain came and written again by the update, stayed "being checked" with whole chains till a republish.
    const place = gappedRows(this.sql, due.gapped, 1)[0];
    if (!place) {
      this.sql.exec('DELETE FROM chain_settles WHERE one = 1 AND places IS NULL AND gapped = ?', due.gapped);
      return 'done';
    }
    const whole = !chainOf(this.sql, place.started, place.id, 1).length;
    if (whole) await this.publish(place.id, null, now);
    this.sql.exec('UPDATE chain_settles SET gapped = ? WHERE one = 1 AND gapped = ?', place.started, due.gapped);
    return whole ? 'step' : 'look';
  }

  /**
   * The next run held by a job noted by `release`, settled and written again. 'done' where that job has none left.
   */
  private async releaseStep(now: number): Promise<'step' | 'look' | 'done' | null> {
    const due = this.sql.exec<{ job: string; after: number; doing: string | null }>('SELECT job, after, doing FROM releases_due ORDER BY at, job LIMIT 1').toArray()[0];
    if (!due) return null;
    // One settled whose row failed to go is written first (`doing`): proven, it's no longer one to settle.
    const doing = due.doing ? this.run(due.doing) : null;
    const next = doing
      ? { run: doing.id, started: doing.started }
      : this.sql
          .exec<{ run: string; started: number }>('SELECT h.run, r.started FROM replay_holds h JOIN runs r ON r.id = h.run WHERE h.job = ? AND r.started > ? ORDER BY r.started LIMIT 1', due.job, due.after)
          .toArray()[0];
    if (!next) {
      this.sql.exec('DELETE FROM releases_due WHERE job = ? AND after = ?', due.job, due.after);
      return 'done';
    }
    const run = this.run(next.run);
    const moved = () => {
      this.sql.exec('UPDATE releases_due SET doing = NULL WHERE job = ?', due.job);
      this.sql.exec('UPDATE releases_due SET after = ? WHERE job = ? AND after = ?', next.started, due.job, due.after);
    };
    if (!run || (!doing && run.proof !== 'checking' && run.proof !== 'accepted')) {
      moved();
      return 'look';
    }
    this.sql.exec('UPDATE releases_due SET doing = ? WHERE job = ?', run.id, due.job);
    // Its run refused (HOR-8413): a place on its board before its replay that wears what that run brought comes off,
    // "being checked" for good, as a place it held never ranks.
    // A soft refusal's run whose replay made what she wears of it takes it off no longer (HOR-9072, `holdStands`).
    const of = this.sql.exec<{ run: string }>('SELECT run FROM replay_jobs WHERE id = ?', due.job).toArray()[0]?.run;
    // And a gear run no replay plays read hard (HOR-9367, `judgeUnplayable`): its gear holds her for good, as a hard
    // refusal's does, so a place shown before it comes off too.
    const refused = !!of && ((this.refusedRun(of) && (await this.holdStands(run, of, now, { left: SOFT_READS_A_CALL }))) || (this.unplayableRedraft(of) && (await this.unplayableHard(of, now))));
    if (run.proof === 'accepted' && refused) this.sql.exec("UPDATE runs SET proof = 'checking' WHERE id = ? AND proof = 'accepted'", run.id);
    else if (run.proof === 'checking' || run.proof === 'accepted') await this.settleRun(run, now);
    await this.publish(run.id, null, now);
    moved();
    return 'step';
  }

  /**
   * What a proof or a settle left to follow (HOR-8839): the places of the chain behind it (`settleChains`), then the
   * runs its jobs held (`release`), FOLLOW_STEPS_MOST settled a call and FOLLOW_LOOKS_MOST looked at, the rest by the
   * account's next call (`finishVerdicts`) or its alarm, FOLLOW_AGAIN_MS on. Each step may be done again: one that fails
   * is left next, and the error goes to the caller (a verdict's follow-up is finished later, as before).
   */
  async followUpDue(now: number): Promise<void> {
    if (this.followingUp) return;
    this.followingUp = true;
    try {
      while (this.followSteps < FOLLOW_STEPS_MOST && this.followLooks < FOLLOW_LOOKS_MOST) {
        const done = (await this.chainStep(now)) ?? (await this.releaseStep(now)) ?? (await this.unreadStep(now));
        if (done === null) return;
        if (done === 'step') this.followSteps++;
        else this.followLooks++;
      }
      const left = this.sql.exec('SELECT 1 FROM chain_settles UNION ALL SELECT 1 FROM releases_due UNION ALL SELECT 1 FROM chain_unread LIMIT 1').toArray().length > 0;
      if (left) await this.host.retryAt?.(now + FOLLOW_AGAIN_MS);
    } finally {
      this.followingUp = false;
    }
  }

  /**
   * Place `id` noted to settle again (HOR-9072, `chain_unread`): a refused run it waits on (its chain's, a hold's, or
   * `gear`, her gear's as `accept` read it) wasn't read this call, its refusal still to be decided hard or soft
   * (SOFT_READS_A_CALL a call). `unreadStep` reads it, by the account's next calls and its alarm, FOLLOW_AGAIN_MS on.
   */
  private async noteUnread(id: string, gear: boolean, now: number) {
    this.sql.exec('INSERT INTO chain_unread (run, at, gear) VALUES (?, ?, ?) ON CONFLICT (run) DO UPDATE SET gear = MAX(gear, excluded.gear)', id, now, gear ? 1 : 0);
    await this.host.retryAt?.(now + FOLLOW_AGAIN_MS);
  }

  /**
   * The oldest place noted as waiting on refused runs not read (HOR-9072, `noteUnread`), settled again and its row
   * written: its reads go SOFT_READS_A_CALL further, and it's noted again if any are still unread. One noted for its gear
   * outside the headline set, as `accept` left it: its gear read again, and on its board once none of it is refused.
   * Null where none is noted. Forgotten first, so a place settled or stuck since (or gone) is never asked twice; one
   * that fails on the way (an R2 read) is noted again, behind the rest, and the error goes to the caller.
   */
  private async unreadStep(now: number): Promise<'step' | null> {
    const noted = this.sql.exec<{ run: string; gear: number }>('SELECT run, gear FROM chain_unread ORDER BY at, run LIMIT 1').toArray()[0];
    if (!noted) return null;
    this.sql.exec('DELETE FROM chain_unread WHERE run = ?', noted.run);
    const place = this.run(noted.run);
    if (!place || place.proof !== 'checking') return 'step';
    try {
      const dials = noted.gear && !this.shut() ? await replayDials(this.host.env, now) : null;
      if (dials?.headline && !(await this.headlinePlace(place, dials, now))) {
        const gear = await this.gearRefused(place, now);
        if (gear === 'waiting') await this.noteUnread(place.id, true, now);
        else if (!gear) this.sql.exec("UPDATE runs SET proof = 'accepted' WHERE id = ? AND proof = 'checking'", place.id);
      } else await this.settleRun(place, now);
    } catch (error) {
      await this.noteUnread(place.id, noted.gear === 1, now);
      throw error;
    }
    await this.publish(place.id, null, now);
    return 'step';
  }

  /**
   * What a place "being checked" waits behind (HOR-8110), for a moderator's view (moderation.ts look, opsCheck.ts
   * checking): the first run of its chain that isn't proven (refused, its logs swept, or not proven yet), else its own
   * replay still to be played, else a replay of a run her gear came in still to be played (its `item` holds, HOR-9096:
   * 4 Dec, a player's places waited on one such job and `look` named nothing), else none. 16 Nov: a player's rAa1 stood
   * "being checked" 70 min with nothing queued, behind a refused run nobody had named.
   */
  async waitsBehind(id: string, now: number): Promise<{ run: string; behind: { run: string; why: WaitsWhy } | null }> {
    const run = this.run(id);
    if (!run || run.proof !== 'checking') return { run: id, behind: null };
    // With the chain off (HOR-8399), a place waits behind no run of its chain.
    const gap = (await replayDials(this.host.env, now)).chainRuns > 0 ? chainOf(this.sql, run.started, run.id, 1)[0] : undefined;
    if (gap) return { run: id, behind: { run: gap.id, why: gap.proof === 'refused' || gap.refused > 0 ? 'refused' : gap.archived === LOGS_SWEPT ? 'swept' : 'unproven' } };
    const own = this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM replay_jobs WHERE run = ? AND state IN ('queued', 'error')", id).one().n;
    if (own > 0) return { run: id, behind: { run: id, why: 'its own replay' } };
    // A hold from before `why` (null) is its gear's where its place's record says so (`chainOnly`).
    const chainOnly = this.chainOnly(id);
    const gear = this.sql
      .exec<{ run: string; why: string | null; of: string | null }>("SELECT j.run, h.why, j.run AS of FROM replay_holds h JOIN replay_jobs j ON j.id = h.job WHERE h.run = ? AND (h.why = 'item' OR h.why IS NULL) AND j.state IN ('queued', 'error') ORDER BY j.asked", id)
      .toArray()
      .find((h) => h.why === 'item' || !chainOnly(h));
    return { run: id, behind: gear ? { run: gear.run, why: 'its gear' } : null };
  }

  /**
   * The hourly sweep's safety net (HOR-7858, replayer.ts sweepChecking): a place still "being checked" a while after it
   * ended, settled again where its chain is whole, and its row written again whatever it now says. Whatever closed its
   * last gap (a proof, a settle, a moderator's settle past it), nothing more is asked of anyone. A chain not whole yet
   * is left to its own rounds. True where it was checking and is proven now.
   */
  async recheck(id: string, now: number): Promise<boolean> {
    const run = this.run(id);
    if (!run) return false;
    // D1 shows it being checked: written again whatever the object last wrote (HOR-8536, boardRows.ts board_sent).
    forgetSent(this.sql, id);
    // A hidden or banned account's place being checked with nothing to come for it (one from before its object knew it
    // hidden): on its board now, nothing asked (HOR-8434, `settleShut`).
    if (this.shut()) {
      await this.settleShut(id, now);
      await this.publish(id, null, now);
      return false;
    }
    // With the chain off (HOR-8399), every place of the account held on its chain first, this one among them.
    const dials = await replayDials(this.host.env, now);
    // The headline targeting on (HOR-8399): a place outside the headline set waits no more, on its board now.
    if (run.proof === 'checking' && dials.headline && !(await this.headlinePlace(run, dials, now))) {
      await this.accept(run, dials, now, random);
      return false;
    }
    const off = dials.chainRuns === 0;
    if (off) await this.releaseChains(now, dials);
    if (run.proof === 'checking' && (off || !chainOf(this.sql, run.started, run.id, 1).length)) await this.settleRun(this.run(id) ?? run, now);
    await this.publish(id, null, now);
    return run.proof === 'checking' && this.run(id)?.proof === 'proven';
  }

  /**
   * Whether a hold of place `place` is its proven chain's alone (HOR-8399): asked by its chain (`why` 'chain'), or, a
   * hold from before `why`, on a run none of the gear its board record shows came from (`run_items`), as `wornItems`
   * asked them. A place with no record (Hardcore's ladder) keeps every hold from before: none is taken for its chain's.
   * Its gear's runs read once, as the first hold from before asks.
   */
  private chainOnly(place: string): (hold: { why: string | null; of: string | null }) => boolean {
    let origins: Set<string> | null | undefined;
    return (hold) => {
      if (hold.why !== null) return hold.why === 'chain';
      if (origins === undefined) origins = this.gearOrigins(place);
      return origins !== null && hold.of !== null && !origins.has(hold.of);
    };
  }

  /** The runs the gear place `place`'s board record shows came in (`run_items`), or null where it kept no record. */
  private gearOrigins(place: string): Set<string> | null {
    const kept = this.sql.exec<{ record: string }>('SELECT record FROM run_records WHERE run = ?', place).toArray()[0];
    if (!kept) return null;
    let record: Record<string, any>;
    try {
      record = JSON.parse(readRecord(this.sql, kept.record)) as Record<string, any>;
    } catch {
      return null;
    }
    // Her gear, the set put away, her charms and her mercenary's, each packed with its id (`i`) and its jewels' (`j`).
    const packed = [record.hero?.gear, record.hero?.swap, record.hero?.charms, record.merc?.gear].flatMap((list) => (Array.isArray(list) ? list.map((g: Record<string, any>) => g?.item) : []));
    const ids = new Set<string>();
    for (const item of packed) {
      if (typeof item?.i === 'string') ids.add(item.i);
      for (const jewel of Array.isArray(item?.j) ? item.j : []) if (typeof jewel?.i === 'string') ids.add(jewel.i);
    }
    // One pass over every claim (`claimsOf`, HOR-8536), never a gap's.
    return new Set([...this.claimsOf(ids).values()].flat().filter((c) => c.gapped === 0).map((c) => c.run));
  }

  /**
   * With the chain off (`chain-runs` 0; HOR-8399, launch day: places held on whole campaign runs filled the box's queue),
   * every place of the account still held on its chain: its chain's holds let go, the place settled as `settleRun`
   * settles it (counted once its own acts and its gear's are proven) and its row written; each job only a chain wanted
   * dropped, never played; and each job a chain lifted that nothing holds any more sent again at its own reason's
   * priority, out of a place's band (and, a long one, out of the box's queue). A place with its chain on again asks its
   * chain anew. The number of places looked at.
   */
  async releaseChains(now: number, read?: ReplayDials): Promise<number> {
    // A hidden or banned account's places are asked anew once it's shown again (HOR-8434, `reopen`).
    if (this.shut() || (read ?? (await replayDials(this.host.env, now))).chainRuns > 0) return 0;
    const places = this.sql.exec<{ id: string }>("SELECT r.id FROM replay_chains c JOIN runs r ON r.id = c.run WHERE r.proof = 'checking'").toArray();
    if (!places.length) return 0;
    for (const { id } of places) {
      const chainOnly = this.chainOnly(id);
      for (const hold of this.sql.exec<{ job: string; why: string | null; of: string | null }>('SELECT h.job, h.why, j.run AS of FROM replay_holds h LEFT JOIN replay_jobs j ON j.id = h.job WHERE h.run = ?', id).toArray()) {
        if (chainOnly(hold)) this.sql.exec('DELETE FROM replay_holds WHERE run = ? AND job = ?', id, hold.job);
      }
    }
    await this.dropLoose(now);
    for (const { id } of places) {
      const run = this.run(id);
      if (!run || run.proof !== 'checking') continue;
      await this.settleRun(run, now);
      await this.publish(id, null, now);
    }
    return places.length;
  }

  /**
   * The jobs nothing holds any more (HOR-8399: a chain let go, a place accepted): one only a place waited for (its chain,
   * its gear's acts, its backlog) dropped, never played, its run unchecked again where nothing else replays it whole and
   * it's no place itself; one a place lifted back at its own reason's priority, sent again.
   */
  private async dropLoose(now: number) {
    const loose = this.sql
      .exec<{ id: string; run: string; reason: string; priority: number }>(
        "SELECT j.id, j.run, j.reason, j.priority FROM replay_jobs j WHERE j.state = 'queued' AND j.tail = 0 AND j.reason NOT IN ('place', 'tail', 'audit') AND NOT EXISTS (SELECT 1 FROM replay_holds h WHERE h.job = j.id)",
      )
      .toArray();
    for (const job of loose) {
      if (job.reason === 'chain' || job.reason === 'item' || job.reason === 'backlog') {
        this.sql.exec("UPDATE replay_jobs SET state = 'dropped', done = ? WHERE id = ?", now, job.id);
        await forgetJob(this.host.env, job.id);
        const still = this.sql.exec("SELECT 1 FROM replay_jobs j JOIN runs r ON r.id = j.run WHERE j.run = ? AND j.state = 'queued' AND j.tail = 0 AND j.up_to >= MAX(r.acts, 1) LIMIT 1", job.run).toArray().length;
        const placed = this.sql.exec("SELECT 1 FROM replay_jobs WHERE run = ? AND reason IN ('place', 'audit') LIMIT 1", job.run).toArray().length;
        if (!still && !placed) this.sql.exec("UPDATE runs SET proof = NULL WHERE id = ? AND proof = 'checking'", job.run);
        continue;
      }
      const own = REASONS[job.reason as Reason];
      if (own === undefined || job.priority <= own) continue;
      this.sql.exec('UPDATE replay_jobs SET priority = ? WHERE id = ?', own, job.id);
      await this.send(job.id, own, now);
    }
  }

  /** The jobs `job` asked for that were sent again as an audit as they were asked (HOR-8399): their message is done. */
  private readonly moved = new Set<string>();
  /** Whether job `id`, asked for just now, was sent again as its audit (the Worker then doesn't forget it). */
  wasMoved(id: string): boolean {
    return this.moved.has(id);
  }

  /**
   * Whether `run` is a headline place (HOR-8399, the `headline` dial; the owner's 21 Nov): Hardcore's ladder top 10
   * (`ladder-places`, the owner's 10) where it climbs there, else, a Terror clear, the first on its class's board or
   * deeper than all but 9 of its class's other heroes (boards.ts headlineClear). One with no record to time it by is,
   * and so is every run of The Siege: its board shows proven places alone.
   */
  async headlinePlace(run: ReplayRun, dials: ReplayDials, now: number): Promise<boolean> {
    // A run of The Siege (HOR-8155): every place on its board is proven before it shows, as its board was built.
    if (siegeResult(this.sql, run.id)) return true;
    if ((await this.wouldClimb(run, dials, now)) !== null) return true;
    const time = this.clearTime(run.id);
    if (run.tier === null || time === null) return true;
    return headlineClear(this.host.env, { account: this.host.account.id, mode: this.host.mode, tier: run.tier, cls: run.cls, time }, dials.headlinePlaces);
  }

  /**
   * A place outside the headline set (HOR-8399, the `headline` dial; the owner's 21 Nov): on its board now, its replay
   * no longer waited for, and audited by chance: always where the account's evidence is hard (`alwaysAudit`), else at
   * `audit-share`.
   * Its own job kept as its audit (REASONS.audit, sent again) or dropped; what it waited on let go, the jobs only it
   * wanted dropped (`dropLoose`). Its acts proven already, it's proven; else `accepted`, which its row shows as a proven
   * one (boardRows.ts). An audit that refuses it takes its row off as any refusal does, the account's dials unchanged.
   */
  private async accept(run: ReplayRun, dials: ReplayDials, now: number, rng: () => number) {
    // It waits on nothing: its holds and its chain go (a chain on again never asks for it; promoted, it asks anew).
    this.sql.exec('DELETE FROM replay_holds WHERE run = ?', run.id);
    this.sql.exec('DELETE FROM replay_chains WHERE run = ?', run.id);
    const audit = this.alwaysAudit() || rng() < dials.auditShare;
    const own = `${this.host.account.id}:${this.host.mode}:${run.id}:${Math.max(run.acts, 1)}`;
    const queued = this.sql.exec<{ reason: string }>("SELECT reason FROM replay_jobs WHERE id = ? AND state = 'queued' AND tail = 0", own).toArray()[0];
    // Its own job its audit already (accepted before: shown again, the hourly re-check): left as it is, its message
    // standing. Sent again each time, its message came back and swept every place that held it again (23 Nov, live).
    if (queued?.reason === 'audit') {
      // Nothing to change: it waits as it was asked.
    } else if (queued && audit) {
      this.sql.exec("UPDATE replay_jobs SET reason = 'audit', priority = ? WHERE id = ?", REASONS.audit, own);
      await this.send(own, REASONS.audit, now);
      this.moved.add(own);
    } else if (queued) {
      this.sql.exec("UPDATE replay_jobs SET state = 'dropped', done = ? WHERE id = ?", now, own);
      await forgetJob(this.host.env, own);
    } else if (audit) await this.queue(run, Math.max(run.acts, 1), false, 'audit', REASONS.audit, now);
    const tainted = await this.gearBehind(run, now);
    await this.dropLoose(now);
    await this.settleRun(this.run(run.id) ?? run, now);
    // Gear from a run its replay refused (HOR-8413): never on the board, "being checked" for good as a place it held is.
    // From one whose refusal wasn't read this call (HOR-9072): "being checked" till it's read (`unreadStep`).
    if (tainted) this.sql.exec("UPDATE runs SET proof = 'checking' WHERE id = ? AND proof IS NULL", run.id);
    else this.sql.exec("UPDATE runs SET proof = 'accepted' WHERE id = ? AND (proof IS NULL OR proof = 'checking')", run.id);
    if (tainted === 'waiting') await this.noteUnread(run.id, true, now);
    await this.publish(run.id, null, now);
  }

  /**
   * Whether every place of the account is audited (HOR-8399, HOR-8412): it was ever refused, a run of it is at fault (an
   * item outside its rolls, a build no play makes: `runs.faulted`), a modified client was seen (`modified_runs`, HOR-8389),
   * or tier 2 flagged a run for anything but its soft flags (replayRules.ts SOFT_FLAGS). Luck alone, which honest players
   * pass too, never: on launch day it put 489 accounts' every place on the box. Nor a session past 16 hours, alone or with
   * luck (HOR-8434): it flagged 19 accounts on launch day, none ever refused, AFK players rather than evidence. Each flag
   * is still kept in the run's statistics and logged for a moderator, and the flagged run itself still replayed.
   */
  private alwaysAudit(): boolean {
    if (this.marks().refused > 0) return true;
    if (this.sql.exec('SELECT 1 FROM runs WHERE faulted = 1 LIMIT 1').toArray().length) return true;
    // A modified client seen (HOR-8389).
    if (this.sql.exec('SELECT 1 FROM modified_runs LIMIT 1').toArray().length) return true;
    return this.sql.exec(`SELECT 1 FROM run_stats WHERE flags NOT IN (${SOFT_FLAG_SETS.map(() => '?').join(', ')}) LIMIT 1`, ...SOFT_FLAG_SETS).toArray().length > 0;
  }

  /**
   * The acts behind the gear a place outside the headline set shows (HOR-8413; the owner's 21 Nov): replayed as any
   * place's are (`wornItems`, its `item` holds), but at REASONS.item, below every headline place and its gear, so its row
   * shows meanwhile. One already asked at a place's priority that no place being checked holds any more comes down to
   * it. A gear run its replay refuses takes the row off again (`release`), as it keeps a place from ranking today.
   * Whether a gear run's replay refused it already: the place then never shows.
   */
  private async gearBehind(run: ReplayRun, now: number): Promise<'refused' | 'waiting' | null> {
    await this.wornItems(run, now, REASONS.item);
    const tainted = await this.gearRefused(run, now);
    const lifted = this.sql
      .exec<{ id: string }>(
        `SELECT j.id FROM replay_holds h JOIN replay_jobs j ON j.id = h.job WHERE h.run = ? AND h.why = 'item' AND j.state = 'queued' AND j.priority > ?
           AND NOT EXISTS (SELECT 1 FROM replay_holds o JOIN runs p ON p.id = o.run WHERE o.job = j.id AND p.proof = 'checking')`,
        run.id,
        REASONS.item,
      )
      .toArray();
    for (const { id } of lifted) {
      this.sql.exec('UPDATE replay_jobs SET priority = ? WHERE id = ?', REASONS.item, id);
      await this.send(id, REASONS.item, now);
    }
    return tainted;
  }

  /**
   * Whether a piece of the gear `run`'s board record shows came in a run (or act) its replay refused (HOR-8413):
   * 'refused', or 'waiting' where the only such runs are ones not read this call (HOR-9072, SOFT_READS_A_CALL), whose
   * refusal is still to be decided hard or soft. Null where none.
   */
  private async gearRefused(run: ReplayRun, now: number): Promise<'refused' | 'waiting' | null> {
    const { save } = this.host.load(now);
    // Every claim of her gear in one pass (`claimsOf`), then the acts refused among their runs (HOR-8536).
    const claims = [...this.claimsOf(boardGearIds(save, run.cls))].flatMap(([item, list]) => list.filter((c) => c.run !== run.id).map((c) => ({ ...c, item })));
    const runs = [...new Set(claims.map((c) => c.run))];
    if (!runs.length) return null;
    const refused = new Set(this.sql.exec<{ run: string; act: number }>("SELECT run, act FROM act_proofs WHERE +state = 'refused' AND run IN (SELECT value FROM json_each(?))", JSON.stringify(runs)).toArray().map((p) => `${p.run}|${p.act}`));
    // A gear run no replay plays read hard (HOR-9367, `judgeUnplayable`, kept): every piece of it, as a hard refusal's.
    if (this.sql.exec("SELECT 1 FROM gear_unplayable WHERE pass = 0 AND run IN (SELECT value FROM json_each(?)) LIMIT 1", JSON.stringify(runs)).toArray().length) return 'refused';
    const tainted = claims.filter((c) => c.proof === 'refused' || refused.has(`${c.run}|${c.act}`));
    if (!tainted.length) return null;
    // A soft refusal's run (HOR-9072) taints only a piece its replay never made: a hard one's, every piece. One not read
    // this call is neither yet: the place waits on it (`unreadStep` reads it later), never refused for it.
    const decided = await this.judgeSoft([...new Set(tainted.map((c) => c.run))], now, true, SOFT_READS_A_CALL);
    let waiting = false;
    for (const c of tainted) {
      const d = decided.get(c.run);
      if (d?.unread) waiting = true;
      else if (!d?.pass || !this.madeByReplay(c.run, c.item, c.act)) return 'refused';
    }
    return waiting ? 'waiting' : null;
  }

  /**
   * The places job `id` is asked for or holds, each outside the headline set accepted (HOR-8399; `job`). Only a place
   * still waiting as one (`waitsAsPlace`), looked for on the object before any D1 read: one accepted already has nothing
   * more to do here, though one whose gear came from a refused run stays "being checked" (HOR-8413). On 23 Nov, live,
   * every job such places held swept them all again (each a D1 read and write, its holds rewritten, its audit sent
   * again, which came back and swept again): a few thousand rows a call on seven accounts, all day.
   */
  private async acceptHeld(id: string, now: number) {
    // A hidden or banned account's place waits for it to be shown again (HOR-8434, `reopen`).
    if (this.shut()) return;
    const places = new Set(this.sql.exec<{ run: string }>("SELECT run FROM replay_jobs WHERE id = ? AND reason = 'place'", id).toArray().map((r) => r.run));
    for (const { run } of this.sql.exec<{ run: string }>('SELECT run FROM replay_holds WHERE job = ?', id).toArray()) places.add(run);
    const waiting = [...places].filter((place) => this.waitsAsPlace(place));
    if (!waiting.length) return;
    const dials = await replayDials(this.host.env, now);
    if (!dials.headline) return;
    for (const place of waiting) {
      // Read again: one before it may have settled it or dropped its job (`dropLoose`).
      const run = this.run(place);
      if (!run || !this.waitsAsPlace(place) || (await this.headlinePlace(run, dials, now))) continue;
      await this.accept(run, dials, now, random);
    }
  }

  /**
   * Whether run `id` is being checked and waits as a place (HOR-8399): its own job queued and not its audit, so never
   * accepted. Its reason may be another than `place` (asked first as a backlog's or a gear's, `queue` keeps it). One
   * done or dropped is settled by its verdict, or was accepted already.
   */
  private waitsAsPlace(id: string): boolean {
    const run = this.run(id);
    if (!run || run.proof !== 'checking') return false;
    const own = `${this.host.account.id}:${this.host.mode}:${run.id}:${Math.max(run.acts, 1)}`;
    return this.sql.exec("SELECT 1 FROM replay_jobs WHERE id = ? AND state = 'queued' AND tail = 0 AND reason != 'audit'", own).toArray().length > 0;
  }

  /**
   * Job `job` is done: each run it held settled again, and its row written (HOR-7467), oldest first. Noted first
   * (HOR-8839, `releaseStep`), so a job that held dozens settles FOLLOW_STEPS_MOST of them a call (`followUpDue`).
   */
  private async release(job: string, now: number) {
    if (!this.sql.exec('SELECT 1 FROM replay_holds WHERE job = ? LIMIT 1', job).toArray().length) return;
    this.sql.exec('INSERT INTO releases_due (job, after, doing, at) VALUES (?, -1, NULL, ?) ON CONFLICT (job) DO UPDATE SET after = -1', job, now);
    await this.followUpDue(now);
  }

  // ——— Hidden, banned, shown again (HOR-8434) ———

  /**
   * The account's state as its object holds it went from active to hidden or banned (`shut`), or back (account.ts: a
   * moderator's or a wave's `setState`, a sign-in's read). Hidden or banned, every job waiting but a Hardcore tail and
   * a moderator's or the server's re-check's ask (`asked`) is dropped, never played, and its note in D1 forgotten, as
   * `dropLoose` drops one; each of its places being checked with nothing more to come is on its board now, shown to its
   * player alone (`settleShut`): "being checked" for good would tell it it's hidden. Shown again, its places are asked
   * for again (`reopen`), noted first so a failure part way is finished by the account's next call or its alarm
   * (`reopenDue`). Never fails the call that set the state: a note D1 doesn't forget is the hourly sweep's (its message
   * finds the job dropped and forgets it).
   */
  async stateSet(shut: boolean, now: number): Promise<void> {
    if (!shut) {
      this.sql.exec('INSERT INTO reopen_due (one, at) VALUES (1, ?) ON CONFLICT (one) DO UPDATE SET at = excluded.at', now);
      return this.reopenDue(now);
    }
    this.sql.exec('DELETE FROM reopen_due');
    const waiting = this.sql.exec<{ id: string }>("SELECT id FROM replay_jobs WHERE state = 'queued' AND tail = 0 AND asked IS NULL").toArray();
    this.sql.exec("UPDATE replay_jobs SET state = 'dropped', done = ? WHERE state = 'queued' AND tail = 0 AND asked IS NULL", now);
    for (const { id } of waiting) {
      await forgetJob(this.host.env, id).catch((error: unknown) => console.warn(`[replays] ${id} dropped, its note in D1 left for the sweep: ${error instanceof Error ? error.message : String(error)}`));
    }
    // Its places being checked on their boards now, shown to it alone, their rows written again (one still being checked,
    // its gear from a refused run, marked for the `checking` alert to pass by: boardRows.ts `shut`).
    const checking = this.sql.exec<{ id: string }>("SELECT id FROM runs WHERE state = 'ended' AND proof = 'checking' AND locked = 0 ORDER BY started").toArray();
    for (const { id } of checking) {
      try {
        await this.settleShut(id, now);
        await this.publish(id, null, now);
      } catch (error) {
        console.warn(`[replays] ${id}'s row not written hidden yet: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (waiting.length || checking.length) console.log(JSON.stringify({ replays: 'shut', account: this.host.account.id, mode: this.host.mode, dropped: waiting.length, checking: checking.length }));
  }

  /**
   * A place of a hidden or banned account on its board with no replay (HOR-8434), as `accept` puts a place outside the
   * headline set, but with nothing asked: no audit, no gear acts. Its row is `accepted`, ranked for its own player and
   * written hidden from everyone else (boardRows.ts), so the hide stays invisible to it; one whose gear came from a run
   * refused stays "being checked", as anyone's does. Noted (`shut_runs.accepted`), so it's asked for as a fresh account's
   * place once the account is shown again (`reopen`). Its row is the caller's to write.
   */
  private async acceptShut(run: ReplayRun, now: number) {
    this.sql.exec('DELETE FROM replay_holds WHERE run = ?', run.id);
    this.sql.exec('DELETE FROM replay_chains WHERE run = ?', run.id);
    if (await this.gearRefused(run, now)) return void this.sql.exec("UPDATE runs SET proof = 'checking' WHERE id = ? AND proof IS NULL", run.id);
    this.sql.exec("UPDATE runs SET proof = 'accepted' WHERE id = ? AND (proof IS NULL OR proof = 'checking')", run.id);
    this.sql.exec('INSERT INTO shut_runs (run, accepted, at) VALUES (?, 1, ?) ON CONFLICT (run) DO UPDATE SET accepted = 1', run.id, now);
  }

  /**
   * A hidden or banned account's run being checked (HOR-8434) with nothing more to come for it, its own replay and every
   * job it's held on dropped: a place on its board now (`acceptShut`), any other unchecked again, as `dropLoose` leaves
   * one, unless its acts are all proven (settled once the account is shown again). One still waiting for a moderator's
   * ask, or the server's re-check, is left as it is: the hourly sweep looks again (`recheck`).
   */
  private async settleShut(id: string, now: number) {
    const run = this.run(id);
    if (!run || run.proof !== 'checking' || run.locked || run.ended === null) return;
    const waits = this.sql.exec("SELECT 1 FROM replay_jobs WHERE state = 'queued' AND (run = ? OR id IN (SELECT job FROM replay_holds WHERE run = ?)) LIMIT 1", id, id).toArray().length;
    if (waits) return;
    const places = !logsGone(run.archived) && (await this.standing(run, await replayDials(this.host.env, now), now)) !== null;
    if (places) await this.acceptShut(run, now);
    // Proven whole meanwhile (a moderator's ask): settled once the account is shown again (`reopen`).
    else if (![...Array(Math.max(run.acts, 1)).keys()].every((i) => this.proven(id, i + 1))) this.sql.exec("UPDATE runs SET proof = NULL WHERE id = ? AND proof = 'checking'", id);
  }

  /** An account shown again whose places aren't all asked for again yet (`stateSet`, `finishVerdicts`): done now, or left noted, the alarm a minute on. */
  async reopenDue(now: number): Promise<void> {
    if (!this.sql.exec('SELECT 1 FROM reopen_due').toArray().length) return;
    if (this.shut()) return void this.sql.exec('DELETE FROM reopen_due');
    try {
      const looked = await this.reopen(now);
      this.sql.exec('DELETE FROM reopen_due');
      if (looked) console.log(JSON.stringify({ replays: 'shown again', account: this.host.account.id, mode: this.host.mode, places: looked }));
    } catch (error) {
      console.warn(`[replays] an account shown again: its places not all asked for again yet: ${error instanceof Error ? error.message : String(error)}`);
      await this.host.retryAt?.(now + RESEND_AFTER_MS);
    }
  }

  /**
   * Shown again (HOR-8434): each of its places put on its board with no replay while it was hidden (`acceptShut`), each
   * run still "being checked", and each clear left unchecked meanwhile that places now (a banned account's places
   * nowhere), asked for as a fresh account's is as it ends, oldest first; every other row written while it was hidden
   * written again, shown to all. A place: with the `headline` dial on, a headline place (`headlinePlace`) replayed before it shows and any other
   * on its board at once and audited at `audit-share`'s chance, always where the account's evidence is hard (`accept`,
   * `alwaysAudit`); with it off, every place replayed before it shows (`placing`, with its gear's acts, its backlog or
   * chain and its sample, at least at a flagged run's priority where its own flags say so). A place proven meanwhile (a
   * replay already playing as it was hidden) settles once nothing else holds it. A run being checked that no longer
   * places, with nothing waiting or erred for it, is settled where its acts are proven, else unchecked again, as
   * `dropLoose` leaves one: the background (asked here) proves it, and the hourly sweep finds a clear that places later.
   * And a Hardcore run its tail's replay proved while it was hidden, settled as that verdict would have. The runs it
   * looked at.
   */
  private async reopen(now: number, rng: () => number = random): Promise<number> {
    const dials = await replayDials(this.host.env, now);
    const tails = this.sql
      .exec<ReplayRun & Record<string, SqlStorageValue>>(
        `SELECT r.* FROM runs r WHERE r.state = 'ended' AND r.proof IS NULL AND r.locked = 0
           AND EXISTS (SELECT 1 FROM replay_jobs j WHERE j.run = r.id AND j.tail = 1 AND j.state = 'done')
           AND (SELECT COUNT(*) FROM act_proofs p WHERE p.run = r.id AND +p.state = 'proven') >= MAX(r.acts, 1)`,
      )
      .toArray();
    for (const run of tails) {
      await this.settleRun(run, now);
      await this.publish(run.id, run.reason === 'death' || run.replay === 'died' ? 'death' : null, now);
    }
    const checking = this.sql
      .exec<{ id: string; accepted: number | null }>(
        `SELECT r.id, s.accepted FROM runs r LEFT JOIN shut_runs s ON s.run = r.id
         WHERE r.state = 'ended' AND r.locked = 0 AND (r.proof = 'checking' OR s.run IS NOT NULL) ORDER BY r.started`,
      )
      .toArray();
    for (const { id, accepted } of checking) {
      // Put on its board with no replay while hidden: asked for now as a place is as it ends.
      if (accepted === 1) this.sql.exec("UPDATE runs SET proof = 'checking' WHERE id = ? AND proof = 'accepted'", id);
      this.sql.exec('DELETE FROM shut_runs WHERE run = ?', id);
      // Read again: one before it may have dropped its job or settled it (`coalesce`).
      const run = this.run(id);
      if (!run) continue;
      // Any other row written while hidden: written again, shown as anyone's.
      if (run.proof !== 'checking' && run.proof !== null) {
        await this.publish(id, null, now);
        continue;
      }
      const flags = this.sql.exec<{ flags: string }>('SELECT flags FROM run_stats WHERE run = ?', id).toArray()[0]?.flags ?? '[]';
      const signs = flags !== '[]' || !!run.faulted || this.sql.exec('SELECT 1 FROM modified_runs WHERE run = ?', id).toArray().length > 0;
      const standing = logsGone(run.archived) ? null : await this.standing(run, dials, now, signs ? REASONS.flagged : 0);
      // Unchecked (a banned account's clear places nowhere): a place now is asked for as one is as it ends; else as it is.
      if (run.proof === null && !standing) {
        await this.publish(id, null, now);
        continue;
      }
      if (standing && dials.headline && !(await this.headlinePlace(run, dials, now))) {
        await this.accept(run, dials, now, rng);
        continue;
      }
      if (standing) {
        await this.placing(run, standing, dials, now, rng);
        await this.settleRun(this.run(id) ?? run, now);
      } else if (!this.sql.exec("SELECT 1 FROM replay_jobs WHERE run = ? AND state IN ('queued', 'error') LIMIT 1", id).toArray().length) {
        await this.settleRun(run, now);
        this.sql.exec("UPDATE runs SET proof = NULL WHERE id = ? AND proof = 'checking'", id);
      }
      await this.publish(id, null, now);
    }
    await this.background(now);
    return tails.length + checking.length;
  }

  // ——— A moderator's (moderation.ts) ———

  /**
   * A Hardcore hero locked by the tail rule whose tail is known lost (a crash, a PC shut off: HOR-8446), freed by a
   * moderator (`online:mod -- free-locked`) without LAY TO REST's burial: her run's tail job asked for with no tail, so
   * its replay plays the batches the server holds and settles her as any tail does (`settleTail`). Alive, she's
   * unlocked as her last batch left her, her save unchanged and the silence not counted against her (`freed`); a death
   * in those batches buries her; an error or a run that played nothing unlocks her as she stood. A tail the device
   * sends meanwhile goes with the job. Null for a run not here; `notLocked` for one not locked (or in Softcore).
   */
  async freeLocked(id: string, now: number): Promise<{ run: string; cls: string; job: string | null; was: string | null } | { run: string; notLocked: true } | null> {
    const run = this.run(id);
    if (!run) return null;
    if (this.host.mode !== 'hardcore' || run.locked !== 1) return { run: id, notLocked: true };
    // A tail that came and waits for its replay is asked again as the moderator's; one that never came, as freed.
    const job = await this.queue(run, Math.max(run.acts, 1), true, 'tail', REASONS.tail, now, null, false, run.replay === 'waiting' ? 'freed' : 'moderator');
    return { run: id, cls: run.cls, job, was: run.replay };
  }

  /**
   * Every job of the account here left as `error` asked for again (`online:mod -- replay-again`, HOR-7464), once the
   * cause is fixed (a simulation put back, a bug mended): the runs they'd prove are checked as before.
   */
  async replayAgain(now: number): Promise<number> {
    const errored = this.sql.exec<{ run: string; up_to: number; tail: number; reason: string; priority: number }>("SELECT run, up_to, tail, reason, priority FROM replay_jobs WHERE state = 'error'").toArray();
    let n = 0;
    for (const job of errored) {
      const run = this.run(job.run);
      if (!run) continue;
      // Never at a place's priority (HOR-7856): a bulk ask goes behind every player's fresh clear.
      if (await this.queue(run, job.up_to, job.tail === 1, job.reason as Reason, Math.min(job.priority, MODERATOR_MOST), now, null, true, 'moderator')) n++;
    }
    return n;
  }

  /**
   * A run refused by a replay that erred, replayed again by a moderator (`online:mod -- replay-run`, HOR-7725): once the
   * cause is fixed (HOR-7718: the replay box played a stale simulation and refused honest Terror clears, and nothing
   * could replay a refused run again, so it never ranked). Its refusal is taken back while it's checked (its acts'
   * refusals, its proof, its hiding, the account's count of refusals by one) and the jobs that refused it are asked again
   * at their priority: proven, it's shown and ranks as any; refused again, it's refused as any. The account's own hiding
   * and wave are `unhide-account`'s. Answers what its proof was and how many jobs were asked; none where it wasn't refused.
   * At `most`: a moderator's at MODERATOR_MOST, the server's own ask (`recheckRefused`, HOR-7979) at REASONS.flagged.
   *
   * A run never replayed (ended, unproven, no job asked for it but one retired at a release: a death or a clear that
   * didn't place, outside the sample) is asked for whole, at REASONS.full (HOR-8136 part 3: the beta update's deep
   * tiers, gate 5c, prove a replay of a deep tier on the real box before players come back, and the background may not
   * have reached it).
   */
  async replayRefused(id: string, now: number, most: number = MODERATOR_MOST, by: 'moderator' | 'recheck' = 'moderator'): Promise<{ run: string; was: string | null; jobs: number } | null> {
    const run = this.run(id);
    if (!run) return null;
    // A job retired at a release (retireJobs) counts as none: its run is asked again whole.
    if (run.proof === null && run.ended !== null && run.batches > 0 && !logsGone(run.archived) && !this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM replay_jobs WHERE run = ? AND state != 'retired'", id).one().n) {
      const asked = await this.queue(run, Math.max(run.acts, 1), false, 'full', Math.min(REASONS.full, most), now, null, false, by);
      return { run: id, was: null, jobs: asked ? 1 : 0 };
    }
    if (run.proof !== 'refused') return { run: id, was: run.proof, jobs: 0 };
    const refusing = this.sql
      .exec<{ id: string; up_to: number; tail: number; reason: string; priority: number; verdict: string | null }>("SELECT id, up_to, tail, reason, priority, verdict FROM replay_jobs WHERE run = ? AND state = 'done'", id)
      .toArray()
      .filter((job) => {
        try {
          return (JSON.parse(unpackJson(job.verdict) ?? 'null') as { judged?: { kind?: string } } | null)?.judged?.kind === 'refused';
        } catch {
          return false;
        }
      });
    this.sql.exec("DELETE FROM act_proofs WHERE run = ? AND +state = 'refused'", id);
    this.sql.exec('UPDATE runs SET proof = NULL, hidden = 0 WHERE id = ?', id);
    this.marks();
    this.sql.exec('UPDATE marks SET refused = MAX(0, refused - 1), at = ? WHERE one = 1', now);
    let jobs = 0;
    for (const job of refusing) {
      // Done, it's asked for no more (`queue`): set by as dropped first, then asked as it was.
      this.sql.exec("UPDATE replay_jobs SET state = 'dropped' WHERE id = ?", job.id);
      if (await this.queue({ ...run, proof: null }, job.up_to, job.tail === 1, job.reason as Reason, Math.min(job.priority, most), now, null, false, by)) jobs++;
    }
    await this.publish(id, null, now);
    return { run: id, was: 'refused', jobs };
  }

  /**
   * A refused run asked again by the server itself (HOR-7979; the owner, 15 Nov: "some kind of system with self healing"),
   * as a moderator's `replay-run` asks it (`replayRefused`), but at REASONS.flagged, behind every job a player waits on: on 14-15 Nov a replay bug refused
   * honest runs, and each held its account's later clears "being checked" (HOR-7772's chain) till the fix was put on
   * staging and each run was replayed by hand. Asked where the simulation its refusal was played on (the verdict's
   * `simulationKey`) has been put again since, with a version (`dev.<etag>`) it was never refused on nor asked on; or,
   * by the daily sweep (`daily`), a refusal from before its verdict said which simulation, where a later run of the account
   * waits "being checked" behind it, once. Once a run a version, never twice: refused again, it stays refused, its chain
   * held. Answers whether it was asked, and on what.
   */
  async recheckRefused(id: string, now: number, daily = false): Promise<{ queued: false } | { queued: true; jobs: number; from: string; to: string; why: string }> {
    const run = this.run(id);
    if (!run || run.proof !== 'refused' || run.archived === LOGS_SWEPT) return { queued: false };
    const refusals = this.sql
      .exec<{ verdict: string | null }>('SELECT verdict FROM replay_jobs WHERE run = ? AND verdict IS NOT NULL ORDER BY done', id)
      .toArray()
      .map((job) => {
        try {
          return JSON.parse(unpackJson(job.verdict!)) as ReplayVerdict & { judged?: { kind?: string } };
        } catch {
          return null;
        }
      })
      .filter((v): v is ReplayVerdict & { judged?: { kind?: string } } => v?.judged?.kind === 'refused');
    if (!refusals.length) return { queued: false };
    const asked = new Set(this.sql.exec<{ simulation: string }>('SELECT simulation FROM system_rechecks WHERE run = ?', id).toArray().map((r) => r.simulation));
    const seen = new Set([...refusals.map((v) => v.simulation).filter((s): s is string => !!s), ...asked]);
    const key = refusals.map((v) => v.simulationKey).filter((k): k is string => !!k).at(-1);
    let from: string;
    let to: string;
    let why: string;
    if (key) {
      const current = await simulationAt(this.host.env, key);
      if (!current || seen.has(current)) return { queued: false };
      from = refusals.at(-1)!.simulation ?? 'unknown';
      to = current;
      why = `its simulation (${key}) was put again: refused on ${from}, asked again on ${to}`;
    } else {
      // A refusal from before the verdicts said their simulation: once, where a later run waits behind it.
      if (!daily || asked.has('unknown')) return { queued: false };
      const behind = this.sql.exec("SELECT 1 FROM runs WHERE proof = 'checking' AND started > ? LIMIT 1", run.started).toArray().length;
      if (!behind) return { queued: false };
      from = to = 'unknown';
      why = 'the daily sweep: a later run of the account waits behind it, and its refusal says no simulation';
    }
    this.sql.exec('INSERT OR IGNORE INTO system_rechecks (run, simulation, at) VALUES (?, ?, ?)', id, to, now);
    // Behind every job a player waits on (a place, a chain, a backlog, an item, a climb): the box may be the bottleneck.
    const answer = await this.replayRefused(id, now, REASONS.flagged, 'recheck');
    return { queued: true, jobs: answer?.jobs ?? 0, from, to, why };
  }

  /**
   * A run "being checked" settled by a moderator (`online:mod -- settle-run`, HOR-7464): one whose replay can't run,
   * looked at and found honest. It ranks as proven; its acts aren't marked proven, and nothing else changes. A run not
   * being checked is refused (`notChecking`: its proof, HOR-8035): a refused one stays refused, and the places waiting
   * behind it (`behind`: the account's clears being checked begun after it, oldest first) are the ones to settle
   * (`--past-refused`); a proven one is done already; one not checked yet has nothing to settle. Answered as done,
   * settling a player's refused run on 15 Nov changed nothing, and the beta update rolled back on the clear still
   * waiting behind it.
   */
  async settle(
    id: string,
    now: number,
    pastChain = false,
    unplayable = false,
  ): Promise<{ run: string; was: string | null; accepts?: Unplayable } | { run: string; chain: number; refused: number } | { run: string; unplayable: Unplayable } | { run: string; notChecking: string | null; behind: string[] } | null> {
    const run = this.run(id);
    if (!run) return null;
    if (run.proof !== 'checking') {
      const behind =
        run.proof === 'refused'
          ? this.sql
              .exec<{ id: string }>("SELECT r.id FROM replay_chains c JOIN runs r ON r.id = c.run WHERE r.proof = 'checking' AND r.started > ? AND r.id != ? ORDER BY r.started", run.started, run.id)
              .toArray()
              .map((r) => r.id)
          : [];
      return { run: id, notChecking: run.proof, behind };
    }
    // A run no replay plays (another build's, a re-draft's: HOR-7772's red team, round 5b) is settled only when the
    // moderator says so (`--unplayable`), shown first what that accepts unchecked: nothing proves its gains.
    const accepts = await this.unplayableClaims(run);
    if (accepts && !unplayable) return { run: id, unplayable: accepts };
    // Settling moves the account's proven point on to it (HOR-7772), vouching for every run before it: never past a
    // refused or unproven one unless the moderator says so (`--past-refused`), or a player whose replay erred could have
    // forged runs before it laundered (the red team, 12 Nov). Answered with what holds it.
    const gaps = chainOf(this.sql, run.started, run.id);
    if (gaps.length && !pastChain) return { run: id, chain: gaps.length, refused: gaps.filter(blocks).length };
    this.sql.exec("UPDATE runs SET proof = 'proven' WHERE id = ?", id);
    movePoint(this.sql, run.started);
    // Settled, it and every run it vouches for past its chain are cleared (HOR-8171): what their refusals faulted or took
    // back is theirs again. A cause of ours found, the lead settles the first clear behind a refused run (docs/runbooks/moderation.md).
    for (const cleared of [...gaps.map((g) => g.id), id]) await this.liftFaults(cleared, `settled by a moderator${cleared === id ? '' : ` past it (run ${id})`}`, now);
    await this.publish(id, null, now);
    // The runs its jobs held are settled again (HOR-7802's other-build, the beta's 12 Nov): a clear waiting on the acts
    // behind gear this run found ranks once it's settled, as once it's proven.
    for (const job of this.sql.exec<{ id: string }>('SELECT id FROM replay_jobs WHERE run = ?', id).toArray()) await this.release(job.id, now);
    // And the account's later places waiting on their chain (HOR-7772): the run it settled is done for each.
    await this.settleChains(run, now);
    if (accepts) return { run: id, was: run.proof, accepts };
    return { run: id, was: run.proof };
  }

  /**
   * What a run no replay plays claims (HOR-7772's red team, round 5b): its batches' gold, experience and items up to the
   * act its job left unplayable, and the commit its page's header named where that was why (another build's). Null for a
   * run with no such job. Settling it accepts these unchecked.
   */
  private async unplayableClaims(run: ReplayRun): Promise<Unplayable | null> {
    for (const job of this.sql.exec<{ up_to: number; tail: number; verdict: string | null }>("SELECT up_to, tail, verdict FROM replay_jobs WHERE run = ? AND state = 'error' ORDER BY up_to DESC", run.id).toArray()) {
      let v: { unplayable?: unknown; error?: unknown } | null = null;
      try {
        v = JSON.parse(unpackJson(job.verdict) ?? 'null') as { unplayable?: unknown; error?: unknown } | null;
      } catch {
        v = null;
      }
      if (typeof v?.unplayable !== 'string') continue;
      const claims = await this.claims(run, job.up_to, job.tail === 1);
      const commit = typeof v.error === 'string' ? (/played on build ([0-9a-f]+)/.exec(v.error)?.[1] ?? null) : null;
      return { kind: v.unplayable, gold: claims.gold, xp: claims.xp, items: claims.items.length, commit };
    }
    return null;
  }

  /** The same as words, for the owner's list (`online:mod -- other-build`). */
  private async unplayableLine(run: ReplayRun): Promise<string> {
    const c = await this.unplayableClaims(run);
    return c ? `claims ${c.gold} gold, ${c.xp} experience, ${c.items} item(s)${c.commit ? `, played on commit ${c.commit}` : ''}` : 'claims unknown';
  }

  // ——— Old builds' jobs retired at a release (retire.ts; the owner's 28 Nov: "keep what matters") ———

  /**
   * The jobs waiting on builds `builds` (their run's build), with what retire.ts reads of each beyond D1: who asked it,
   * whether a place is held on it, the standing it proves, the run's class, tier and kind. Read-only.
   */
  retireCandidates(builds: readonly string[]) {
    return this.sql
      .exec<{ job: string; run: string; reason: string; priority: number; tail: number; asked: string | null; board: string | null; held: number; cls: string; tier: number | null; kind: string; build: string }>(
        `SELECT j.id AS job, j.run, j.reason, j.priority, j.tail, j.asked, j.board, EXISTS (SELECT 1 FROM replay_holds h WHERE h.job = j.id) AS held,
           r.cls, r.tier, r.kind, r.build
         FROM replay_jobs j JOIN runs r ON r.id = j.run
         WHERE j.state = 'queued' AND r.build IN (SELECT value FROM json_each(?)) ORDER BY j.id`,
        JSON.stringify(builds),
      )
      .toArray()
      .map((j) => ({ ...j, tail: j.tail === 1, held: j.held === 1 }));
  }

  /**
   * Jobs `ids` retired (retire.ts): each looked at again first and passed by where anything keeps it (no longer waiting,
   * a tail, a Hardcore hero's, a moderator's or the server's ask, a place held on it or one it proves, a place's reason or
   * priority). A retired job leaves the queue alone: its row stays here as `retired` (its build and why kept with it),
   * its note in D1 goes (`forgetJob`), and its run, start save, batches and logs stay where they are. A run with nothing
   * else replaying it whole and no place of its own is unchecked again, as `dropLoose` leaves one (never refused, never
   * flagged), and its row written so: the background passes a retired run by (`background`), and anything that asks it
   * again (a chain, a place found later, `replay-run`, `unretireJobs`) asks it as any job (`queue`). The ids retired.
   */
  async retireJobs(ids: readonly string[], why: string, now: number): Promise<string[]> {
    const retired: string[] = [];
    const unchecked = new Set<string>();
    for (const id of ids) {
      const job = this.sql
        .exec<{ run: string; reason: string; priority: number; tail: number; asked: string | null; board: string | null }>(
          "SELECT run, reason, priority, tail, asked, board FROM replay_jobs WHERE id = ? AND state = 'queued'",
          id,
        )
        .toArray()[0];
      if (!job || job.tail || job.asked !== null || job.board !== null || this.host.mode === 'hardcore') continue;
      if (job.reason === 'tail' || job.reason === 'place' || job.reason === 'chain' || job.reason === 'backlog' || job.reason === 'item' || job.priority >= REASONS.place) continue;
      if (this.sql.exec('SELECT 1 FROM replay_holds WHERE job = ? LIMIT 1', id).toArray().length) continue;
      const run = this.run(job.run);
      this.sql.exec("UPDATE replay_jobs SET state = 'retired', done = ?, verdict = ? WHERE id = ?", now, JSON.stringify({ retired: why, build: run?.build ?? null, at: now }), id);
      retired.push(id);
      // Off the queue: a note D1 fails to drop is passed by as it's pulled (`job` answers none for a job not waiting).
      await forgetJob(this.host.env, id).catch((error: unknown) => console.warn(`[replays] ${id} retired, its note in D1 left for its pull: ${error instanceof Error ? error.message : String(error)}`));
      const still = this.sql.exec("SELECT 1 FROM replay_jobs j JOIN runs r ON r.id = j.run WHERE j.run = ? AND j.state = 'queued' AND j.tail = 0 AND j.up_to >= MAX(r.acts, 1) LIMIT 1", job.run).toArray().length;
      const placed = this.sql.exec("SELECT 1 FROM replay_jobs WHERE run = ? AND reason IN ('place', 'audit') AND state != 'retired' LIMIT 1", job.run).toArray().length;
      if (!still && !placed && run?.proof === 'checking') {
        this.sql.exec("UPDATE runs SET proof = NULL WHERE id = ? AND proof = 'checking'", job.run);
        unchecked.add(job.run);
      }
    }
    // Each run unchecked again shown so on its board (`unchecked`), as any run nothing replays.
    for (const run of unchecked) {
      try {
        await this.publish(run, null, now);
      } catch (error) {
        console.warn(`[replays] ${run} unchecked again, its row not written yet: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (retired.length) console.log(JSON.stringify({ replays: 'retired', account: this.host.account.id, mode: this.host.mode, jobs: retired.length, unchecked: unchecked.size }));
    return retired;
  }

  /**
   * The way back (`online:mod -- unretire`): every job retired (on `builds`, their run's, or every build) asked again as it
   * was, at its own reason and priority (a moderator's at most, MODERATOR_MOST), as a moderator's ask, so a later
   * retirement keeps it. A run proven meanwhile asks nothing. How many were asked.
   */
  async unretireJobs(builds: readonly string[] | null, now: number): Promise<number> {
    const retired = this.sql
      .exec<{ id: string; run: string; up_to: number; reason: string; priority: number; board: string | null }>("SELECT id, run, up_to, reason, priority, board FROM replay_jobs WHERE state = 'retired' ORDER BY at")
      .toArray();
    let n = 0;
    for (const job of retired) {
      const run = this.run(job.run);
      if (!run || (builds && !builds.includes(run.build))) continue;
      if (await this.queue(run, job.up_to, false, job.reason as Reason, Math.min(job.priority, MODERATOR_MOST), now, job.board as PlaceBoard | null, false, 'moderator')) n++;
    }
    return n;
  }

  // ——— What the player and the staging check read ———

  /**
   * A run's proof as its player sees it: 'checking' until its replay is done, then 'checked', proven or not (shadow
   * hiding: the answer never tells); null for a run nothing replays. `whole` (staging's smoke key): everything.
   */
  proofOf(id: string, whole: boolean) {
    const run = this.run(id);
    if (!run) return null;
    const shown = run.proof === null ? null : run.proof === 'checking' ? 'checking' : 'checked';
    const answer: Record<string, unknown> = { run: run.id, cls: run.cls, ended: run.ended, reason: run.reason, ranked: run.ranked === 1, proof: shown, ...(run.locked === 1 && { locked: true }) };
    if (!whole) return answer;
    return {
      ...answer,
      truth: run.proof,
      why: (run as ReplayRun & { why?: string | null }).why ?? null,
      hidden: (run as ReplayRun & { hidden?: number }).hidden === 1,
      replay: run.replay,
      archived: run.archived,
      acts: this.sql.exec('SELECT act, state, at FROM act_proofs WHERE run = ? ORDER BY act', id).toArray(),
      jobs: this.sql.exec<{ id: string; reason: string; state: string; tries: number; at: number; done: number | null; verdict: string | null }>('SELECT id, reason, state, tries, at, done, verdict FROM replay_jobs WHERE run = ? ORDER BY at', id).toArray().map((j) => ({ ...j, verdict: j.verdict ? JSON.parse(unpackJson(j.verdict)) : null })),
      // A proven run's compacted claims too (HOR-9281, claimCompact.ts): act and id, as items_all's.
      claims: this.sql.exec('SELECT act, id FROM (SELECT act, id FROM items_all WHERE run = ?1 UNION ALL SELECT act, id FROM claims_kept WHERE run = ?1) ORDER BY act, id', id).toArray(),
      gains: { gold: run.gold, xp: run.xp, items: run.items },
      // The stop time the game claimed, and what the server credited where its turns showed the run stood (HOR-7466).
      stops: stopsOf(run as ReplayRun & Record<string, SqlStorageValue>),
      stats: this.sql.exec<{ stats: string; flags: string }>('SELECT stats, flags FROM run_stats WHERE run = ?', id).toArray().map((s) => ({ stats: JSON.parse(s.stats), flags: JSON.parse(s.flags) }))[0] ?? null,
      marks: this.marks(),
    };
  }
}

/** Stored JSON read, or null where it doesn't read. */
function readJsonText(text: unknown): unknown {
  try {
    // A packed verdict or record (HOR-9281, packed.ts) read as its JSON; any other text is JSON as written.
    return typeof text === 'string' ? JSON.parse(unpackJson(text)) : null;
  } catch {
    return null;
  }
}

/** A stack's count (items.ts stackCount): one with none. */
const countOf = (item: unknown) => {
  const count = (item as { count?: unknown } | undefined)?.count;
  return typeof count === 'number' && Number.isInteger(count) && count > 1 ? count : 1;
};

/** The most a stack holds (items.ts STACK_MOST). */
const STACK_MOST = 99;
/** Charsi's essence (items.ts TERROR_ESSENCE), the one the Forge spends. */
const TERROR_ESSENCE = 'Burning Essence of Terror';

/**
 * How many of a stack its replay made (HOR-8171): the most of its counts whose version the replay held (`hashes`, the
 * verdict's for its id: replayJob.ts itemHash, a stack's count in it), each count tried on the stack as it was claimed,
 * as the start save held it and as the save holds it now; else what the start save held of it, where the replay never
 * changed it; else none.
 */
async function madeOf(templates: unknown[], hashes: readonly string[], start: unknown): Promise<number> {
  let made = start ? countOf(start) : 0;
  if (!hashes.length) return made;
  const seen = new Set(hashes);
  for (const template of templates) {
    if (!template || typeof template !== 'object') continue;
    for (let n = STACK_MOST; n > made; n--) {
      const { count: _count, ...rest } = template as Record<string, unknown>;
      if (seen.has(await itemHash(n > 1 ? { ...rest, count: n } : rest))) {
        made = n;
        break;
      }
    }
  }
  return made;
}

/**
 * The ids of everything a placing hero's board record shows of her gear (boardRecord.ts): what she wears, the weapon set
 * put away, her charms and her fighting mercenary's gear, and the jewels socketed in any of them. HOR-7460: the item
 * proof looked at what she wears alone, so a forged charm, a forged jewel or a forged switch weapon never had its act
 * replayed.
 */
export function boardGearIds(save: GameSave, cls: string): string[] {
  type Held = { id?: unknown; socketed?: unknown } | null | undefined;
  const s = save as Record<string, any>;
  const mercs = s.mercs?.[cls];
  const fighting = mercs?.active ? mercs.hired?.[mercs.active] : undefined;
  const gear: Held[] = [
    ...Object.values((s.equippedByClass?.[cls] ?? {}) as Record<string, Held>),
    s.weaponSets?.[cls]?.weapon,
    s.weaponSets?.[cls]?.shield,
    ...((Array.isArray(s.charmsByClass?.[cls]) ? s.charmsByClass[cls] : []) as Held[]),
    ...Object.values((fighting?.worn ?? {}) as Record<string, Held>),
  ];
  const ids: string[] = [];
  for (const item of gear) {
    if (!item || typeof item !== 'object') continue;
    if (typeof item.id === 'string') ids.push(item.id);
    if (Array.isArray(item.socketed)) for (const jewel of item.socketed as Held[]) if (typeof jewel?.id === 'string') ids.push(jewel.id);
  }
  return [...new Set(ids)];
}

/** A run's stop time as the game claimed it and as the server credited it (runs.ts creditStops, HOR-7466). */
function stopsOf(run: Record<string, SqlStorageValue>) {
  let stood: unknown = null;
  try {
    stood = typeof run.stood === 'string' ? JSON.parse(run.stood) : null;
  } catch {
    // Kept by runs.ts; a row that doesn't read shows none.
  }
  return { claimed: { paused: run.paused, loading: run.loading, picking: run.picking }, stood };
}

/** The Worker's own random numbers (a sample's draw). */
function random() {
  return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
}

/** Whether Siege best `a` ranks above `b` on its board (siege.ts rankRuns: the deeper tier, the more kills, the shorter time). */
export function siegeAbove(a: Pick<SiegeResult, 'tier' | 'kills' | 'time'> | null, b: Pick<SiegeResult, 'tier' | 'kills' | 'time'> | null): boolean {
  if (!a || !b) return false;
  return a.tier > b.tier || (a.tier === b.tier && (a.kills > b.kills || (a.kills === b.kills && a.time < b.time)));
}

/** A Siege best as a job's claims carry it (replayJob.ts RunClaims `siege`), or nothing for a run that wrote none. */
const siegeClaim = (best: SiegeResult | null): { siege?: SiegePlace } => (best ? { siege: { tier: best.tier, kills: best.kills, time: best.time } } : {});
