// One Durable Object per account and mode (HOR-7087, HOR-7088; the design, sections 3 and 4): the single authority for
// that account's save in Softcore or in Hardcore. It holds the save and changes it only through the game's own save
// actions (rules.ts, the same code offline play runs), each with a seed it picks (seeds.ts), and answers with what the
// game's copy needs to follow. Its calls are handled one at a time, each in turn, so two tabs, two devices or a reload
// can never race: every action is checked against the one save as it stands. Its own SQLite storage holds the state.
//
// Since HOR-7592 it also holds its account's `s2` sessions (session.ts), each with its sliding 30 days, the account's
// state with the time it was set, and once the account is deleted, a mark that answers every call 401 and makes
// nothing again: a playing call's session is checked here (`authorize`), with no D1 read. Both of an account's objects
// (one a mode) hold the same, written at sign-in and at every revocation.

import { withS3Buckets } from './s3Bucket.ts';
import { dumpObject, importObject, type ObjectDump } from './selfhostMove.ts';
import { objectRows, objectTables } from './accountExport.ts';
import type { Env, Mode } from './env.ts';
import { MODES } from './env.ts';
import { ApiError, buildOld, json } from './http.ts';
import { hasSimulation, isD2rData } from './replayer.ts';
import { hasD2rRules, rules, type GameAction, type GameSave, type Grant, type Rules } from './rules.ts';
import { saveHash, stableJson } from './saveHash.ts';
import { newSeedKey, seedFor } from './seeds.ts';
import { addColumn, ensureRunTables, Runs, tableExists, unpackLog, type Held } from './runs.ts';
import { applyPatchOn } from '../../src/game/online/runPatch.ts';
import { changedItems, essencesIn, itemsOf, itemWhats, mendSave } from '../../src/game/online/runPatch.ts';
import { ensureReplayTables, LOGS_KEPT_MS, Replays } from './replays.ts';
import type { ReplayVerdict } from './replayJob.ts';
import { needTables } from './tables.ts';
import { ensureBoardTables, publishAll, type BoardHost } from './boardRows.ts';
import { applyRestore, planAnswer, restoredRuns, restorePlan, undoRestore } from './restoreRecords.ts';
import { askGate, PLACE_MS, RENEW_MS, type GateAnswer } from './gate.ts';
import { withOverloadRetries } from './d1Retry.ts';
import { withShards } from './shards.ts';
import { shutState } from './shut.ts';
import { dropPieces, PIECES_MARK, readText, storeText } from './pieces.ts';
import { RENEW_AFTER_MS, SESSION_MS } from './session.ts';
import { inviteRefusal, invitesOn } from './invites.ts';
import { junkRun, junkSale } from './junkLoot.ts';
import { copiesRefused, FOREIGN_MESSAGE, FOREIGN_REFUSED } from './costGuard.ts';
import { foreignApp, phoneCopy, stopForeignApp } from './integrity.ts';
import { heroParts, planRepair, restoreHeroPlan, runStateOf, unkept, type RepairRun } from './repair.ts';
import { tailKey } from './replays.ts';
import { packStoredOn } from './replayCost.ts';
import { shapesOfLogs } from './unpressed.ts';

/** How long the object keeps a full gate's answer for a call without a place (HOR-7484). */
export const FULL_KEPT_MS = 5_000;

/**
 * The save backups kept (HOR-7725): the last this many days the account played, each the save as it stood at that day's
 * first call (UTC), in R2 beside its runs' logs, so a bug that damages saves can be undone by a moderator
 * (`restore-save`). A day whose save hadn't changed since the last backup takes none.
 */
export const BACKUP_DAYS = 7;
/** Where a backup lies: with the account's runs (accounts.ts deletes `runs/<account>/` with the account). */
export const backupKey = (account: string, mode: Mode, day: string) => `${backupsOf(account, mode)}${day}.json`;
/** The folder of a mode's backups: one there is the proof this mode's save once existed (HOR-9413, `lookForLostSave`). */
export const backupsOf = (account: string, mode: Mode) => `runs/${account}/${mode}/backups/`;
/** The moderation log's line for a save found missing (HOR-9413), which the `save-missing` alert counts (opsCheck.ts). */
export const SAVE_MISSING_ACTION = 'save-missing';
/**
 * The calls that never read the save, so no look for a lost save before them (HOR-9413): the sessions' and the account
 * state's, `state` (every page's open and /v1/me, each mode, and an account's creation: R2 down never refuses a sign-in),
 * and the reads of runs, backups and storage that answer without one. Any of them reaching the save where none is held
 * is refused all the same (`loaded`): leaving one out never makes a fresh save unlooked.
 */
const NO_SAVE = new Set(['delete', 'sessionAdd', 'sessionEnd', 'setState', 'setAdmitted', 'sessionRenew', 'authCheck', 'state', 'runState', 'waits', 'backups', 'runRepairState', 'export']);
/** The calls a marked account is refused from another app (`refuseCopy`): its play, whole. */
const COPY_REFUSED: ReadonlySet<string> = new Set(['load', 'act', 'betaCopy', 'runState', 'runStart', 'runBatch', 'runTail', 'runEnd', 'runLayToRest', 'runProof', 'playerJob']);
/** A save found missing (HOR-9413): the server unavailable to its player, never a fresh save in its place. */
const lostSaveRefusal = () => new ApiError(503, 'unavailable', 'The server is busy. Try again in a moment.');
const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);

/**
 * The saves kept from before a migration (HOR-7765, `upgrade`): the save as it stood each time the object brought it up
 * to its rules' version, one per version it came from, the newest this many, in the object's own storage beside the
 * save. A moderator puts one back as any backup (`restore-save --from before-v<version>`).
 */
export const MIGRATION_BACKUPS = 3;
/** A backup from before a migration, by the save version it came from, as `backups` lists it and `restore-save` names it. */
const beforeName = (version: number) => `before-v${version}`;
/** Whose pieces a save kept from before a migration is in, past one storage value (pieces.ts, HOR-7752). */
const beforeOwner = (version: number) => `before:${version}`;

/** The most actions one call may carry: a few seconds of a player's moves (the game sends sooner, at 20). */
export const ACTIONS_MOST = 64;

/**
 * How many seeds the stored mark runs ahead of those handed out (HOR-8536): one row written for every so many seeds (256 since HOR-8536's live look: 32 wrote ~10,000 rows an hour),
 * where every action and run wrote one; a restart skips at most this many numbers, never reusing one.
 */
export const SEEDS_AHEAD = 256;

/** The oldest Forge spends a try reads to prune those past the time kept (HOR-8536): more than the one it writes. */
export const FORGE_PRUNE = 8;

/** The last call of actions that changed the save (HOR-7487), as kept: its base, its actions' JSON, what it answered. */
interface LastAct {
  base: number;
  actions: string;
  version: number;
  applied: string;
  refused: string | null;
}

/**
 * What the Worker tells the object of its account on every call, and what it asks. A playing call made with an `s2`
 * session (HOR-7592) carries `auth`: the object checks it holds the session (`authorize`), and takes the account's
 * creation time from what it holds. Online play's shut stays the Worker's, checked before it asks.
 */
export type AccountCall = { account: { id: string; created: number }; mode: Mode; now?: number; auth?: { session: string }; passOn?: Mode; apart?: boolean } & (
  | { op: 'state' | 'delete' }
  // HOR-8635: whether this object was deleted (its mark), asked at sign-in; it makes and writes nothing.
  | { op: 'deleted' }
  // `copy`: COPY TO OFFLINE's read (HOR-8637), read-only: no place at the door, no backup, no upgrade, nothing written.
  | { op: 'load'; copy?: true }
  // HOR-7592: a session written at sign-in, with the account's state and admission as read then; one ended (sign-out);
  // the account's state set (a moderator's ban, unban, hide or show, a wave); its admission to the beta set (an invite
  // code redeemed or revoked, invites.ts); a session's 30 days renewed by the other object; and a playing call that asks
  // nothing else (the door, /v1/place), its session checked alone.
  | { op: 'sessionAdd'; session: { id: string; expires: number }; state: AccountState; admitted?: number | null; at: number }
  | { op: 'sessionEnd'; session: string }
  | { op: 'setState'; state: AccountState; at: number }
  | { op: 'setAdmitted'; admitted: number | null; at: number }
  | { op: 'sessionRenew'; session: string; expires: number }
  | { op: 'authCheck' }
  // `run`: the run the calling page plays (HOR-7601), on a call from inside it (a smith's window mid-run). `shut`: online
  // play is shut, what its refusal carries (HOR-7716): only the open run's own moves are taken. `oldBuild`: the call's
  // build (`build`) is older than MIN_BUILD, taken only from the open run on that build (HOR-9153, decision 10).
  | { op: 'act'; base: number; actions: unknown[]; run?: string; shut?: Record<string, unknown>; build?: string; oldBuild?: boolean }
  | { op: 'grant'; grant: Grant }
  | { op: 'smokeGold'; gold: number }
  | { op: 'smokeTerror'; cls: string; open: number }
  | { op: 'smokeSave'; save: Record<string, unknown> }
  // The beta's COPY MY LIVE SAVE (HOR-8709): the player's live save made this beta save; `replace` once warned.
  | { op: 'betaCopy'; save: Record<string, unknown>; replace: boolean }
  | { op: 'runState' }
  // `oldBuild`: the call's build is older than MIN_BUILD, let through for its own run alone (the owner's decision 10).
  // `smoke`: staging's smoke key, whose made-up game data has no sim pack (a run start's check, HOR-7464).
  // `load`: the load test's run (HOR-7539, the smoke key with X-D2S-Load), marked so its end asks for no replay.
  // `agent`: what sets a start's call apart as another app's by its User-Agent (HOR-9112, integrity.ts agentApart).
  // `ourMac`: a batch from our own Mac app (HOR-9404, integrity.ts phoneCopy).
  | { op: 'runStart' | 'runBatch' | 'runTail' | 'runEnd'; body: Record<string, unknown>; build?: string; oldBuild?: boolean; smoke?: boolean; load?: boolean; writeThrough?: boolean; agent?: string; ourMac?: boolean }
  // A Hardcore hero locked 24 hours or more, buried by her player (runs.ts layToRest, HOR-7092).
  | { op: 'runLayToRest'; body: Record<string, unknown>; build?: string }
  // A run's proof as its player sees it, or whole (`whole`: staging's smoke key); the replay service's job and verdict
  // (replayer.ts, HOR-7090), which only the Worker's own queue consumer asks for.
  | { op: 'runProof'; run: string; whole?: boolean }
  | { op: 'replayJob'; job: string }
  | { op: 'replayVerdict'; verdict: ReplayVerdict; players?: true; audit?: true | 'top'; refuse?: number }
  // A player's desktop app replaying job `job` (HOR-8447, playerReplays.ts): built as the box's, nothing changed; a
  // refused run's of an account now hidden or banned where `canary`. `until`: the wall's time its lease stops waiting
  // for it (HOR-9299), from which on it's answered 503 and reads nothing.
  | { op: 'playerJob'; job: string; canary?: true; until?: number }
  // The hourly sweep's (replayer.ts sweepReplays): a clear left unchecked that would place now, queued as placing.
  | { op: 'placeLater'; run: string }
  // The hourly cron's (replayer.ts sweepOldLogs, HOR-7469): refused runs' logs past 90 days deleted, and unproven ones
  // that never placed past 30 (HOR-9552).
  | { op: 'sweepLogs' }
  // The hourly cron's (replayer.ts sweepChecking, HOR-7858): a place long "being checked" settled where its chain is whole.
  | { op: 'recheck'; run: string }
  // A moderator's view of a place "being checked" (moderation.ts look, opsCheck.ts checking): what it waits behind.
  | { op: 'waits'; run: string }
  // The hourly cron's (replayer.ts sweepRefused, HOR-7979): a refused run asked again by itself where its simulation was
  // put again since, or (`daily`) once where a later run waits behind a refusal that says no simulation.
  | { op: 'recheckRefused'; run: string; daily?: boolean }
  // A moderator's (boards.ts, HOR-7091): a run hidden from everyone but its player, or shown again; every row written
  // again from the object, the truth.
  | { op: 'moderateRun'; run: string; hidden: boolean }
  | { op: 'republish' }
  // A moderator's (moderation.ts, HOR-7464): every job left as an error asked for again; a run "being checked" settled.
  | { op: 'replayAgain' }
  // The one-off pass over places held behind a refusal before HOR-9072's split: a dry run, or `apply` (replays.ts rechain).
  | { op: 'rechain'; apply: boolean }
  // The one-off pass over gear runs no replay plays (HOR-9399): a dry run, or `apply` (replays.ts redraftRelease).
  | { op: 'redraftRelease'; apply: boolean }
  | { op: 'settleRun'; run: string; pastChain?: boolean; unplayable?: boolean }
  // A moderator's (moderation.ts, HOR-7725): a run refused by a replay that erred, replayed again.
  | { op: 'replayRun'; run: string }
  // A moderator's at a release (retire.ts, the owner's 28 Nov): the jobs waiting on old builds, read-only; those named
  // retired (each looked at again); every retired one asked again as it was (on `builds`, or every build).
  | { op: 'retireCandidates'; builds: string[] }
  | { op: 'retireJobs'; jobs: string[]; why: string }
  | { op: 'unretireJobs'; builds: string[] | null }
  // A moderator's (moderation.ts, HOR-8446): a Hardcore hero locked for a tail known lost, freed by its replay without it.
  | { op: 'freeLocked'; run: string }
  // A moderator's (moderation.ts, HOR-7725): a refusal held for review applied to the account, or dropped.
  | { op: 'settleHeld'; run: string; apply: boolean }
  // A moderator's (moderation.ts unhide-account, HOR-8171): every refused run's faulted items and essences taken back
  // given back, the account shown again.
  | { op: 'liftFaults'; why: string }
  // A moderator's alone (moderation.ts /account/junk-loot, HOR-8420): the junk-loot mark set or lifted, as of the call's
  // time `at`, in both of the account's objects.
  | { op: 'junkLoot'; on: boolean; at: number }
  // A moderator's (moderation.ts, HOR-7725): the save's backups, and one put back (a dry run unless `apply`).
  | { op: 'backups' }
  | { op: 'restoreSave'; from: string; apply: boolean }
  // A moderator's repairs with no deploy (moderation.ts, repair.ts): a run's state whole, read-only; a run's fields set
  // from repair.ts's whitelist; one hero put back from a backup (`cls`, the rest of the save as it stands). Each a dry
  // run unless `apply`; `leaveElsewhere`: her items found elsewhere in the save left there, not put back on her.
  | { op: 'runRepairState'; run: string }
  | { op: 'repairRun'; run: string; set: Record<string, unknown>; apply: boolean }
  | { op: 'restoreHero'; cls: string; from: string; apply: boolean; leaveElsewhere?: boolean }
  // The board places HOR-8921 lost given back (restoreRecords.ts, HOR-8934): a dry run unless `apply`; `undo` takes away
  // what it gave.
  | { op: 'restoreRecords'; apply: boolean; undo?: boolean }
  // The stage's (accountExport.ts, HOR-7871): the object's tables as they are, or a page of one's rows. Read-only.
  | { op: 'export'; table?: string; after?: number }
  // The self-host move's (selfhostMove.ts, HOR-8536 spike): the storage whole, or a dump put into a fresh object.
  | { op: 'selfhostDump' }
  | { op: 'selfhostImport'; dump: ObjectDump; replace?: boolean }
);

/** An account's state as D1 keeps it (accounts.ts Account.state). */
export type AccountState = 'active' | 'hidden' | 'banned';

/** The header an object's answer carries when it renewed the call's session (HOR-7592): its new end, in ms. */
export const RENEWED_HEADER = 'x-d2s-session-expires';

/**
 * The calls a deleted account's object refuses 401 (HOR-7592), as a deleted account's session was: a player's, and
 * whatever would make its save or its sessions again. What revokes is answered as done; the hourly cron's and the
 * moderator's other calls find an empty object, as they did before.
 */
const REFUSED_AFTER_DELETE = new Set(['state', 'load', 'act', 'grant', 'smokeGold', 'smokeTerror', 'smokeSave', 'betaCopy', 'runState', 'runStart', 'runBatch', 'runTail', 'runEnd', 'runLayToRest', 'runProof', 'sessionAdd', 'authCheck', 'restoreSave', 'restoreHero', 'restoreRecords', 'junkLoot']);
/** The revocations' and renewals' writes, answered as done by a deleted account's object. */
const DONE_AFTER_DELETE = new Set(['sessionEnd', 'setState', 'setAdmitted', 'sessionRenew']);
/**
 * The calls that leave a run's open run_log row as it is (HOR-8536): a batch, a save action (it reads the save with the
 * row's patches applied, writes it whole, and keeps its own notes in the row), and the session's own.
 */
/** The meter's share of turns logged, and the reads and writes past which a turn is logged always (HOR-8536). */
export const METER_SHARE = 1 / 50;
export const METER_READ_MOST = 50_000;
export const METER_WRITE_MOST = 100;

const KEEPS_HELD = new Set(['runBatch', 'act', 'authCheck', 'sessionAdd', 'sessionEnd', 'sessionRenew', 'setAdmitted']);

/**
 * A revocation (HOR-7592): what a sign-out, a deletion and a moderator's or a wave's state set send. Sent with `passOn`,
 * the object takes it, then gives it to its sibling (the account's other mode), and where that fails keeps it and
 * gives it again on its alarm until the sibling has it (`pending`).
 */
const REVOCATIONS = new Set(['sessionEnd', 'setState', 'setAdmitted', 'delete']);

/** How often an object gives its sibling a revocation before keeping it for its alarm. */
const SIBLING_TRIES = 2;

/** A kept revocation's first retry, and the most between two (HOR-7592): 5 s on, doubling, 5 minutes at most. */
export const PENDING_FIRST_MS = 5_000;
export const PENDING_MOST_MS = 5 * 60_000;
/**
 * A turn still running this long is logged (`slowTurn`: its call, how long, how many wait behind it), and again each
 * time as long again (6 Dec: accounts stuck for hours, with nothing logged to say on what). Its calls out are given
 * up on past their own limits (deadline.ts), which name the one that hung.
 */
export const TURN_SLOW_MS = 20_000;

/**
 * A call's turn (HOR-7592): its answer, and what's done after the turn, outside it, before the answer goes: a call to
 * the sibling object, which a turn must never wait on.
 */
interface Turn {
  answer: Response;
  after?: (answer: Response) => Promise<Response>;
}

/** What `state` answers. */
export interface ModeState {
  mode: Mode;
  account: { id: string; created: number };
  save: { version: number; updated: number | null; empty: boolean };
}

/** What `act` answers: each action's seed and stamp as applied, the refusal that stopped it, the save's hash. */
export interface ActAnswer {
  version: number;
  applied: { seed: number; stamp: number }[];
  refused?: { at: number; error: string };
  hash: string;
  /** The save whole, where the game's copy must start again from it: a refusal, or a copy that had fallen behind. */
  save?: GameSave;
  /** The same call again, its first answer lost on the way (HOR-7487): answered as it was then, nothing applied twice. */
  again?: true;
}

/**
 * Why settle-run refuses a run not being checked, and what to do instead (HOR-8035): a refused run stays refused, and the
 * place waiting behind it is the one to settle; a proven run is done; one not checked yet has nothing to settle.
 */
export function notCheckingText(settled: { run: string; notChecking: string | null; behind: string[] }): string {
  const { run, notChecking: was, behind } = settled;
  if (was === 'refused') {
    if (!behind.length) return `refused: run ${run} was refused by its replay and stays refused; settling it changes nothing, and no clear of the account waits behind it. Once its cause is fixed, replay-run it.`;
    const more = behind.length > 1 ? ` (${behind.length - 1} more of the account's clears wait behind it and settle with it where nothing else holds them)` : '';
    return `refused: run ${run} was refused by its replay and stays refused; settling it changes nothing. Settle the place behind it with --past-refused: settle-run ${behind[0]} --past-refused${more}.`;
  }
  if (was === 'proven') return `already proven: run ${run} ranks; nothing to settle.`;
  return `not checked yet: run ${run} has no replay verdict (under way, or its replay not asked yet); nothing to settle: wait for its replay.`;
}

/** Whether `save` holds the item of id `id` in an item's socket (Item.socketed). */
function socketedIn(save: unknown, id: string): boolean {
  if (Array.isArray(save)) return save.some((v) => socketedIn(v, id));
  if (!save || typeof save !== 'object') return false;
  const socketed = (save as { socketed?: unknown }).socketed;
  if (Array.isArray(socketed) && socketed.some((j) => (j as { id?: unknown } | null)?.id === id)) return true;
  return Object.values(save).some((v) => socketedIn(v, id));
}

export class AccountObject implements DurableObject {
  private readonly sql: SqlStorage;
  private ready = false;
  private queue: Promise<unknown> = Promise.resolve();
  /** The calls and alarms queued or in their turn (`watched`). */
  private queued = 0;
  /** The turn running: its call, account and mode (`watched` logs it while it runs long). */
  private turnOf = '';
  /**
   * The account's place online (gate.ts): when it lapses, as the gate last said or as a renewal the gate always grants
   * set it. Play renews it once it's RENEW_MS old. Kept, with no write of its own, in the rows a call writes anyway
   * (HOR-8536): the save's row (`place_until`) and the open run's run_log row (`place`), and read from them by an object
   * that starts again (`loadPlace`): Cloudflare hibernates an object 10 s after its last call, so held in memory alone
   * every batch (30 s apart) met an object that knew no place and asked the gate, ~53k calls an hour on 23 Nov against
   * the one every five minutes a player it was built for.
   */
  private placeUntil = 0;
  /** Whether this object read its place from storage (`loadPlace`). */
  private placeLoaded = false;
  /**
   * A full gate's answer, kept FULL_KEPT_MS (HOR-7484): a load or an action without a place asked the one gate each
   * time, so a loop of them held it up for everyone. Short, as the waiting page asks the gate itself (/v1/place), and a
   * player it lets in loads at once.
   */
  private full: { until: number; place: number; retryAfter: number } | null = null;
  /**
   * The open run's batches since the run's row and the save were last written whole (HOR-8536, runs.ts `Held`): kept
   * in the run's open run_log row, written with each batch (`keepHeld`), so nothing is lost with the object, which
   * Cloudflare hibernates 10 s after its last request. This is that row as last read or written by this object, its
   * one writer: undefined till read; null with none.
   */
  private heldCache: Held | null | undefined = undefined;
  /**
   * When this object started (HOR-8536): the earliest time a call or alarm of its own carried, so batches held before
   * it were the one before's. The earliest, never later: a call's clock a little behind another's makes a run look
   * less lost, never more.
   */
  private born = 0;
  private started(now: number) {
    this.born = this.born ? Math.min(this.born, now) : now;
  }

  private readonly env: Env;

  /**
   * Whether this account plays on D2R's Warlock (HOR-4429): set by its first run started on a D2R extraction that has
   * him (`runStart`, replayer.ts isD2rData), and never unset, as its save may hold his heroes and items from then on.
   * Undefined till read from storage (`d2r` table).
   */
  private d2rHeld: boolean | undefined = undefined;
  private d2r(): boolean {
    if (this.d2rHeld === undefined) {
      this.sql.exec('CREATE TABLE IF NOT EXISTS d2r (one INTEGER PRIMARY KEY CHECK (one = 1), since INTEGER NOT NULL)');
      this.d2rHeld = this.sql.exec('SELECT one FROM d2r').toArray().length > 0;
    }
    return this.d2rHeld;
  }
  private becomeD2r(now: number) {
    this.d2r();
    this.sql.exec('INSERT OR IGNORE INTO d2r (one, since) VALUES (1, ?)', now);
    this.d2rHeld = true;
  }
  /** The account's rules: D2R's with the Warlock once it plays on the Warlock (`d2r`), else the classic game's, as every account's before. */
  private rulesNow(): Rules {
    return rules(this.d2r() && hasD2rRules());
  }

  constructor(
    private readonly ctx: DurableObjectState,
    env: Env,
  ) {
    this.sql = this.metered(ctx.storage.sql);
    // Its board rows go to D1, tried again while D1 says it's overloaded (d1Retry.ts, HOR-7539); on the box over several
    // processes, D1, the gate and the other objects reached where they live (shards.ts).
    this.env = withS3Buckets(withOverloadRetries(withShards(env)));
  }

  /**
   * Each call waits for the one before it to finish. What a call asks of the sibling object (the account's other mode,
   * HOR-7592: a revocation passed on, a renewal) is asked after its turn, never in it: two objects each waiting on the
   * other in their turn would wait for good.
   */
  fetch(request: Request): Promise<Response> {
    this.queued++;
    const turn = this.queue.then(() => this.watched(() => this.handle(request)));
    this.queue = turn.catch(() => undefined);
    return turn.then(({ answer, after }) => (after ? after(answer) : answer));
  }

  /** A turn's work, logged while it runs past TURN_SLOW_MS (6 Dec), and counted out of `queued` once it's done. */
  private async watched<T>(work: () => Promise<T>): Promise<T> {
    const began = Date.now();
    this.turnOf = '';
    const slow = setInterval(() => {
      console.warn(JSON.stringify({ slowTurn: this.turnOf || 'unread', s: Math.round((Date.now() - began) / 1000), waiting: this.queued - 1, object: String(this.ctx.id ?? '') }));
    }, TURN_SLOW_MS);
    try {
      return await work();
    } finally {
      clearInterval(slow);
      this.queued--;
    }
  }

  private async handle(request: Request): Promise<Turn> {
    const call = (await request.json()) as AccountCall;
    if (!call?.account?.id || !MODES.includes(call.mode)) return { answer: json(400, { error: 'bad_call', message: 'Not an account call.' }) };
    this.turnOf = `${call.op} ${call.account.id} ${call.mode}`;
    const now = call.now ?? Date.now();
    // The self-host move (HOR-8536 spike): raw storage, before any of a call's own steps (schema, flush, the gate).
    if (call.op === 'selfhostDump') return { answer: json(200, dumpObject(this.ctx.storage.sql, await this.ctx.storage.getAlarm())) };
    if (call.op === 'selfhostImport') {
      const done = importObject(this.ctx.storage, call.dump, call.replace === true);
      if (call.dump.alarm !== null) await this.ctx.storage.setAlarm(call.dump.alarm);
      return { answer: json(200, done) };
    }
    this.started(now);
    this.meter = { op: call.op, tag: '', cursors: [], at: Date.now() };
    let turn: Turn;
    try {
      turn = await this.handleCall(call, now);
    } finally {
      this.meterDone();
    }
    // A revocation taken here goes on to the sibling (HOR-7592), or is kept for the alarm.
    if (call.passOn && call.passOn !== call.mode && MODES.includes(call.passOn) && turn.answer.ok && REVOCATIONS.has(call.op)) return this.passOn(call, now);
    return turn;
  }

  private async handleCall(call: AccountCall, now: number): Promise<Turn> {
    // Read alone (HOR-8635): a sign-in asks it of an account the directory still has, before anything here is made.
    if (call.op === 'deleted') return { answer: json(200, { deleted: this.deleted() }) };
    // A deleted account (HOR-7592): nothing is made again, every call it was played by answers as a session gone.
    if (this.deleted()) {
      if (call.auth || REFUSED_AFTER_DELETE.has(call.op)) return { answer: json(401, { error: 'unauthorized', message: 'Sign in first.' }) };
      if (DONE_AFTER_DELETE.has(call.op)) return { answer: json(200, { done: true }) };
    }
    let renewed: number | null = null;
    try {
      if (call.auth) renewed = await this.authorize(call, now);
    } catch (error) {
      if (error instanceof ApiError) return { answer: json(error.status, { error: error.code, message: error.message, ...error.extra }) };
      throw error;
    }
    const answer = await this.answer(call, now);
    if (renewed === null) return { answer };
    const headers = new Headers(answer.headers);
    headers.set(RENEWED_HEADER, String(renewed));
    // The other object told of the renewal after this turn (`fetch`); a failure there leaves it to its next day, or to
    // the directory, which an object asks once a session is past its time there (`authorize`).
    const id = call.auth!.session;
    const other = MODES.find((m) => m !== call.mode)!;
    const account = call.account;
    return {
      answer: new Response(answer.body, { status: answer.status, headers }),
      after: async (renewedAnswer) => {
        await askAccount(this.env, { op: 'sessionRenew', session: id, expires: renewed!, mode: other, account })
          .then((told) => (told.ok ? undefined : console.warn(`[session] renewal: the ${other} object answered ${told.status}`)))
          .catch((error: unknown) => console.warn(`[session] renewal: ${error instanceof Error ? error.message : String(error)}`));
        return renewedAnswer;
      },
    };
  }

  /**
   * A revocation taken here given to the sibling object (HOR-7592). Kept first, in this turn (`auth_pending`, the alarm
   * set for it), then given after the turn (`fetch`), tried SIBLING_TRIES times: taken, it's no longer kept; not taken,
   * the alarm gives it again till the sibling has it, so none is left half done. Answered 200 once both have it, else 502
   * `sibling_pending`: the call that sent it fails, to be tried again, and the alarm finishes it meanwhile.
   */
  private async passOn(call: AccountCall, now: number): Promise<Turn> {
    const { passOn, auth: _auth, ...rest } = call;
    const sibling = { ...rest, mode: passOn! } as AccountCall;
    const kept = await this.keepPending(sibling, now);
    return {
      answer: json(200, { done: true }),
      after: async (done) => {
        for (let left = SIBLING_TRIES; left > 0; left--) {
          const answer = await askAccount(this.env, sibling).catch(() => null);
          if (answer?.ok) {
            this.forgetPending(kept);
            return done;
          }
        }
        return json(502, { error: 'sibling_pending', message: `The ${passOn} object didn't take it yet: it's given again on this one's alarm.` });
      },
    };
  }

  /** A revocation for the sibling kept, due PENDING_FIRST_MS on, and the alarm set for it where that's sooner. Its key. */
  private async keepPending(call: AccountCall, now: number): Promise<string> {
    const key = JSON.stringify(call);
    this.sql.exec('CREATE TABLE IF NOT EXISTS auth_pending (call TEXT PRIMARY KEY, due INTEGER NOT NULL, tries INTEGER NOT NULL)');
    this.sql.exec('INSERT OR IGNORE INTO auth_pending (call, due, tries) VALUES (?, ?, 0)', key, now + PENDING_FIRST_MS);
    const due = this.pendingDue();
    if (due !== null) await this.alarmBy(due);
    return key;
  }

  /** When the next kept revocation is due, or null with none. */
  private pendingDue(): number | null {
    if (!tableExists(this.sql, 'auth_pending')) return null;
    return this.sql.exec<{ due: number | null }>('SELECT MIN(due) AS due FROM auth_pending').toArray()[0]?.due ?? null;
  }

  /** The object's one alarm (HOR-7592) set for `at` unless it's set sooner already: a run's silence and the kept revocations share it. */
  private async alarmBy(at: number) {
    const set = await this.ctx.storage.getAlarm();
    if (set === null || at < set) await this.ctx.storage.setAlarm(at);
  }

  /**
   * The kept revocations due by `now` given to the sibling again (HOR-7592), by the alarm before its turn (`alarmAt`),
   * never in one: each it takes goes, each it doesn't waits twice as long (PENDING_MOST_MS at most), and the alarm is set for the
   * next. A row a call's own giving took meanwhile is gone already; its update finds nothing.
   */
  private async retryPending(due: { call: string; tries: number }[], now: number) {
    for (const { call, tries } of due) {
      const answer = await askAccount(this.env, JSON.parse(call) as AccountCall).catch(() => null);
      if (answer?.ok) this.forgetPending(call);
      else this.sql.exec('UPDATE auth_pending SET due = ?, tries = ? WHERE call = ?', now + Math.min(PENDING_FIRST_MS * 2 ** (tries + 1), PENDING_MOST_MS), tries + 1, call);
    }
    const next = this.pendingDue();
    if (next !== null) await this.alarmBy(next);
  }

  /**
   * A kept revocation the sibling took, no longer kept; the table goes with the last, so a deleted account's object
   * holds its mark alone.
   */
  private forgetPending(key: string) {
    if (!tableExists(this.sql, 'auth_pending')) return;
    this.sql.exec('DELETE FROM auth_pending WHERE call = ?', key);
    if (this.pendingDue() === null) this.sql.exec('DROP TABLE auth_pending');
  }

  /** The kept revocations due by `now`. */
  private duePending(now: number): { call: string; tries: number }[] {
    if (this.pendingDue() === null) return [];
    return this.sql.exec<{ call: string; tries: number }>('SELECT call, tries FROM auth_pending WHERE due <= ?', now).toArray();
  }

  /** Whether this is a deleted account's object (HOR-7592): its mark, which nothing but a deletion writes. */
  private deleted(): boolean {
    return tableExists(this.sql, 'auth_deleted');
  }

  /** The sessions' and the account's state's tables (HOR-7592), made by a sign-in's or a revocation's write. */
  private ensureAuth() {
    this.sql.exec('CREATE TABLE IF NOT EXISTS auth_sessions (id TEXT PRIMARY KEY, expires INTEGER NOT NULL)');
    // `at` and `admitted_at`: D1's version (`accounts.auth_v`) each was set at. `admitted`: when the account was admitted
    // to the beta (invites.ts), null while it waits for a code; versioned apart from the state, so a ban and an
    // admission told out of order each keep its own latest.
    this.sql.exec('CREATE TABLE IF NOT EXISTS auth_state (one INTEGER PRIMARY KEY CHECK (one = 1), state TEXT NOT NULL, at INTEGER NOT NULL, created INTEGER NOT NULL, admitted INTEGER, admitted_at INTEGER NOT NULL DEFAULT -1)');
  }

  /**
   * An `s2` session checked here (HOR-7592), as D1 checked it: held and within its 30 days, or 401 `unauthorized`; a
   * banned account 403 `banned` (accounts.ts mayPlay's); where the beta's invite gate is on, one not admitted 403
   * `invite_needed` (invites.ts). The call's account takes the creation time held. Used past a day since its last
   * renewal, it's renewed to SESSION_MS from now, as D1's were (HOR-7484): D1's directory row first (so the hourly sweep
   * never takes a session still in use, and sign-out finds it), then here, then the other object after this turn
   * (`handleCall`), which a failure there leaves to its next day. The new end, where it renewed; else null. Past its 30
   * days here, D1's directory is asked once; D1 failing is answered 503 `unavailable`, the session kept.
   */
  private async authorize(call: AccountCall, now: number): Promise<number | null> {
    const unauthorized = new ApiError(401, 'unauthorized', 'Sign in first.');
    if (!tableExists(this.sql, 'auth_sessions')) throw unauthorized;
    const id = call.auth!.session;
    const session = this.sql.exec<{ expires: number }>('SELECT expires FROM auth_sessions WHERE id = ?', id).toArray()[0];
    if (!session) throw unauthorized;
    if (session.expires <= now) {
      // Past its 30 days here, D1's directory asked once (HOR-7592): a renewal this object missed (the sibling's write
      // failed, or the setting was off while D1 alone renewed it) is taken from there. Run out there too, it goes here,
      // so a session past its time costs D1 one read at most.
      // D1 failing is no answer (the lead's review): the session is kept, and the call refused 503 to be tried again.
      let directory: { expires: number } | null;
      try {
        directory = await this.env.DB.prepare('SELECT expires FROM sessions WHERE id = ?1 AND account = ?2').bind(id, call.account.id).first<{ expires: number }>();
      } catch (error) {
        console.warn(`[session] the directory unread: ${error instanceof Error ? error.message : String(error)}`);
        throw new ApiError(503, 'unavailable', 'The server is busy. Try again in a moment.');
      }
      if (!directory || directory.expires <= now) {
        this.sql.exec('DELETE FROM auth_sessions WHERE id = ?', id);
        throw unauthorized;
      }
      this.sql.exec('UPDATE auth_sessions SET expires = ? WHERE id = ?', directory.expires, id);
      session.expires = directory.expires;
    }
    const held = this.sql.exec<{ state: AccountState; created: number; admitted: number | null }>('SELECT state, created, admitted FROM auth_state').toArray()[0];
    if (held?.state === 'banned') throw new ApiError(403, 'banned', 'This account is closed.');
    if (invitesOn(this.env) && held?.admitted == null) throw inviteRefusal();
    if (held) call.account = { id: call.account.id, created: held.created };
    if (session.expires - now >= SESSION_MS - RENEW_AFTER_MS) return null;
    const expires = now + SESSION_MS;
    try {
      await this.env.DB.prepare('UPDATE sessions SET expires = ?1 WHERE id = ?2').bind(expires, id).run();
    } catch (error) {
      console.warn(`[session] renewal: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
    this.sql.exec('UPDATE auth_sessions SET expires = ? WHERE id = ?', expires, id);
    return expires;
  }

  /**
   * The account's state kept where it's the latest set (HOR-7592). `at` is D1's version of it (`accounts.auth_v`, bumped
   * by the UPDATE that changes it, migration 0023), never a clock: a sign-in sends the version it read the state at, so
   * one that read "active" before a ban's write never undoes the ban, whichever request started first. A tie is the same
   * D1 state, either way.
   */
  private keepState(state: AccountState, at: number, created: number) {
    this.ensureAuth();
    const held = this.sql.exec<{ at: number }>('SELECT at FROM auth_state').toArray()[0];
    // Made by a state alone (a ban before any sign-in here), it holds no admission yet (-1): a sign-in's read brings it.
    if (!held) this.sql.exec('INSERT INTO auth_state (one, state, at, created, admitted, admitted_at) VALUES (1, ?, ?, ?, NULL, -1)', state, at, created);
    else if (at >= held.at) this.sql.exec('UPDATE auth_state SET state = ?, at = ? WHERE one = 1', state, at);
    // The account's creation time, where a call knows it (a wave's retry doesn't: 0).
    if (held && created > 0) this.sql.exec('UPDATE auth_state SET created = ? WHERE one = 1', created);
  }

  /**
   * The account's admission kept where it's the latest set, by D1's version as `keepState` keeps its state (an invite
   * code redeemed or revoked bumps it too). Where no state is held yet (an admission before any sign-in here), it's kept
   * beside an `active` state at version -1, which any state set or read overrides.
   */
  private keepAdmitted(admitted: number | null, at: number, created: number) {
    this.ensureAuth();
    const held = this.sql.exec<{ admitted_at: number }>('SELECT admitted_at FROM auth_state').toArray()[0];
    if (!held) this.sql.exec("INSERT INTO auth_state (one, state, at, created, admitted, admitted_at) VALUES (1, 'active', -1, ?, ?, ?)", created, admitted, at);
    else if (at >= held.admitted_at) this.sql.exec('UPDATE auth_state SET admitted = ?, admitted_at = ? WHERE one = 1', admitted, at);
  }

  /** The account's state as this object holds it (`keepState`); active where none is held (no state ever told here). */
  private heldState(): AccountState {
    if (!tableExists(this.sql, 'auth_state')) return 'active';
    return this.sql.exec<{ state: AccountState }>('SELECT state FROM auth_state').toArray()[0]?.state ?? 'active';
  }

  /** Whether a run start here said another app's copy of the game (HOR-9107, `markForeign`). */
  private foreign(): boolean {
    return tableExists(this.sql, 'foreign_app') && this.sql.exec('SELECT 1 FROM foreign_app').toArray().length > 0;
  }

  /**
   * Play refused on an account marked `foreign`, from anything but our own app (HOR-9404, costGuard.ts `copiesRefused`):
   * its save, its runs, nothing read or written. `apart`: the call isn't our app's by its User-Agent (index.ts askAs), so
   * the same account on the official app plays on, and the admin's calls, which never say it, still reach it.
   */
  private refuseCopy(call: AccountCall) {
    if (!call.apart || !COPY_REFUSED.has(call.op) || !copiesRefused(this.env) || !this.foreign()) return;
    throw new ApiError(403, FOREIGN_REFUSED, FOREIGN_MESSAGE);
  }

  /**
   * The state the replays and the boards read (HOR-9107): the one held, but an active account marked `foreign` reads as
   * hidden, so it's replayed as a hidden account is (replays.ts `shut`: nothing asked but its Hardcore tails, its places
   * on its board for its own player alone). Never the state its player is told (`heldState`, the account's answer): the
   * mark is silent. A moderator's ban still reads banned.
   */
  private replayState(): AccountState {
    const held = this.heldState();
    return held === 'active' && this.foreign() ? 'hidden' : held;
  }

  /**
   * A run start that said another app's copy of the game (HOR-9107, integrity.ts `foreignApp`), or a batch whose act
   * header names a phone's page (HOR-9404, `phoneCopy`): this mode's object
   * marked for good, its app leased nothing more and a line in the moderation log (integrity.ts `stopForeignApp`), and
   * the replays told as a hide tells them (`stateChanged`): its jobs waiting dropped, nothing more asked. Once: an object
   * marked already changes nothing. D1 failing leaves the mark, and the next foreign start writes the log again.
   */
  private async markForeign(call: AccountCall, run: string | null, now: number, by: string) {
    if (this.foreign()) return;
    const was = this.replayState();
    this.sql.exec('CREATE TABLE IF NOT EXISTS foreign_app (one INTEGER PRIMARY KEY CHECK (one = 1), at INTEGER NOT NULL, run TEXT NOT NULL)');
    this.sql.exec('INSERT OR IGNORE INTO foreign_app (one, at, run) VALUES (1, ?, ?)', now, run ?? '');
    try {
      await stopForeignApp(this.env, call.account.id, call.mode, run, `a run started in another app (${by}): replayed no more`, now);
    } catch (error) {
      console.warn(`[foreign] ${call.account.id}'s log line left: ${error instanceof Error ? error.message : String(error)}`);
    }
    await this.stateChanged(was, now);
  }

  /**
   * The state held here gone from active to hidden or banned, or back (HOR-8434), told to the replays: hidden or banned,
   * its jobs waiting are dropped and it asks no replay but its Hardcore tails; shown again, its places are asked for again
   * (replays.ts `stateSet`). Hidden to banned, or banned back to hidden, changes nothing. An object with no runs has
   * nothing to tell. Never fails the call that set the state.
   */
  private async stateChanged(was: AccountState, now: number) {
    const shut = (state: AccountState) => state !== 'active';
    if (shut(was) === shut(this.replayState()) || !this.held()) return;
    this.ensure();
    const account = this.sql.exec<{ id: string; mode: Mode; created: number }>('SELECT id, mode, created FROM account').toArray()[0];
    if (!account) return;
    const own: AccountCall = { op: 'runState', mode: account.mode, account: { id: account.id, created: account.created } };
    this.runs(own);
    await this.replays(own).stateSet(shut(this.replayState()), now);
  }

  private async answer(call: AccountCall, now: number): Promise<Response> {
    try {
      // A marked account's play from a copy of the game (HOR-9404): refused before anything is read.
      this.refuseCopy(call);
      // A save lost to the object's storage (HOR-9413) looked for before anything reads it: refused, never made afresh.
      await this.lookForLostSave(call, now);
      // The run's batches held in memory written before any call but a batch (HOR-8536), so the rest read storage as it
      // stands; the session's own calls touch neither run nor save.
      if (!KEEPS_HELD.has(call.op) && this.heldLog()) this.runs(call).flush(now);
      // The switch off (HOR-8536, before a rollback past it): run_log written back into the old tables, a bounded share a
      // call, so a Worker from before reads every batch (deploy/online.md, Rolling back the Worker).
      if (this.env.HOLD_BATCHES === '0' && this.held()) {
        if (this.heldLog()) this.runs(call).flush(now);
        this.unpack();
      }
      // The cap (gate.ts, HOR-7092). Only play renews a place (HOR-7469, the owner's decision of 9 Nov): a camp action,
      // a run's start and LAY TO REST take or renew one, or are refused as full; a camp action in an open run (the
      // character screen, a smith's window) is the run's, let in whatever the count. A load passes on a place held, not
      // renewing it, or takes one where one is free; in an open run it never asks, as a run is never cut off. A run's
      // batch that played ticks, its tail and its end renew it once taken (`played`, below), whatever the count; a batch
      // of no ticks (a pause, the Esc menu) never asks, so a paused run, a bot's too, holds no place.
      const copyRead = call.op === 'load' && call.copy === true;
      // An old build's save actions (HOR-9153): its own open run's moves alone (Tools of the Trade's picks), on the build
      // that run started on, as its batches are (decision 10). Nothing else of that build's, and no place taken for it.
      if (call.op === 'act' && call.oldBuild) {
        this.runTables();
        const runs = this.runs(call);
        if (!call.run || runs.openRun() !== call.run || runs.buildOf(call.run) !== call.build) throw buildOld(this.env);
      }
      if (call.op === 'load' && !copyRead && !this.openRun()) await this.place(call.account.id, now, 'look');
      if (call.op === 'act') await this.place(call.account.id, now, this.openRun() ? 'run' : 'play');
      if (call.op === 'runStart' || call.op === 'runLayToRest') await this.place(call.account.id, now, 'play');
      // An old build's batch, tail or end: its own run's alone, which finishes on the build it started on (decision 10).
      if ((call.op === 'runBatch' || call.op === 'runTail' || call.op === 'runEnd') && call.oldBuild && this.runs(call).buildOf(call.body.run) !== call.build) throw buildOld(this.env);
      // A run's end cut short before (HOR-7484): finished first, on the account's next call that plays or looks.
      // And a replay's message that failed to go (HOR-7725), sent now: a Hardcore tail's too, as its page sends it again.
      if ((call.op === 'load' || call.op === 'act' || call.op === 'runState' || call.op === 'runStart' || call.op === 'runBatch' || call.op === 'runTail' || call.op === 'runEnd') && this.held()) {
        this.step('settleEnded');
        await this.runs(call).settleEnded(now);
        this.step('finishVerdicts');
        await this.replays(call).finishVerdicts(now);
        this.step('sendUnsent');
        await this.replays(call).sendUnsent(now);
      }
      // The day's backup of the save as it stands before this call (HOR-7725): its first call of the day that plays.
      if ((call.op === 'load' && !copyRead) || call.op === 'act' || call.op === 'runStart' || call.op === 'runBatch' || call.op === 'runEnd' || call.op === 'runTail' || call.op === 'runLayToRest' || call.op === 'grant' || call.op === 'betaCopy') {
        this.step('backUp');
        await this.backUp(call, now);
      }
      // The save brought up to this server's rules (HOR-7765), on a call that plays or loads, after its backup: never
      // while a run is open, so an old build's run plays to its end on the save as it started (decision 10).
      // Staging's smoke tier too (HOR-7769): written on a save from before, the next load's migration read it again.
      if ((call.op === 'load' && !copyRead) || call.op === 'act' || call.op === 'runStart' || call.op === 'runLayToRest' || call.op === 'grant' || call.op === 'smokeTerror') {
        this.step('upgrade');
        await this.upgrade(call, now);
      }
      this.step('');
      // A run's batch that played ticks, its tail and its end renew its place (HOR-7469): its new end set before the run
      // writes, so the run's own write keeps it (HOR-8536), and the gate told once the run kept what came, not waited on.
      // A refused or malformed call renews nothing: the end taken back.
      const played = async <T>(renews: boolean, work: () => Promise<T>): Promise<T> => {
        const renewal = renews ? this.renewAhead(now) : null;
        let answer: T;
        try {
          answer = await work();
        } catch (error) {
          renewal?.undo();
          throw error;
        }
        renewal?.send(call.account.id);
        return answer;
      };
      switch (call.op) {
        case 'delete':
          await this.ctx.storage.deleteAll();
          this.ready = false;
          this.seedsHeld = null;
          this.heldCache = undefined;
          this.runTablesMade = false;
          this.placeUntil = 0;
          this.placeLoaded = false;
          this.lostSave = null;
          // Its mark (HOR-7592): every later call answers 401, and nothing is made here again.
          this.sql.exec('CREATE TABLE IF NOT EXISTS auth_deleted (at INTEGER NOT NULL)');
          this.sql.exec('INSERT INTO auth_deleted (at) VALUES (?)', now);
          return json(200, { deleted: true });
        case 'sessionAdd': {
          const was = this.replayState();
          this.keepState(call.state, call.at, call.account.created);
          await this.stateChanged(was, now);
          this.keepAdmitted(call.admitted ?? null, call.at, call.account.created);
          // Its sessions run out (their 30 days) and are checked lazily: those past it go as another comes.
          this.sql.exec('DELETE FROM auth_sessions WHERE expires <= ?', now);
          this.sql.exec('INSERT OR REPLACE INTO auth_sessions (id, expires) VALUES (?, ?)', call.session.id, call.session.expires);
          return json(200, { added: true });
        }
        case 'sessionEnd':
          if (tableExists(this.sql, 'auth_sessions')) this.sql.exec('DELETE FROM auth_sessions WHERE id = ?', call.session);
          return json(200, { ended: true });
        case 'setState': {
          const was = this.replayState();
          this.keepState(call.state, call.at, call.account.created);
          await this.stateChanged(was, now);
          return json(200, { state: call.state });
        }
        case 'setAdmitted':
          this.keepAdmitted(call.admitted, call.at, call.account.created);
          return json(200, { admitted: call.admitted });
        case 'sessionRenew':
          if (tableExists(this.sql, 'auth_sessions')) {
            this.sql.exec('UPDATE auth_sessions SET expires = MAX(expires, ?) WHERE id = ?', call.expires, call.session);
          }
          return json(200, { renewed: true });
        case 'authCheck':
          return json(200, { ok: true });
        case 'state':
          return json(200, this.state(call));
        case 'load': {
          const { version, save } = this.loaded(call, now, !call.copy);
          // Hardcore's heroes the tail rule locks, each with `lockedSince` and `restAt` (runs.ts locked, decision 9).
          const locked = call.mode === 'hardcore' ? this.runs(call).locked() : [];
          // The re-drafts open (HOR-7599): the game takes a hero's up again where it stood, a reload mid re-draft resumed.
          const redrafts = this.redraftsOpen();
          return json(200, { mode: call.mode, version, save, hash: await saveHash(save), locked, ...(Object.keys(redrafts).length > 0 && { redrafts }) });
        }
        case 'act':
          await needTables(this.env, now);
          return json(200, await this.act(call, now));
        case 'grant':
          return json(200, this.grant(call, now));
        case 'smokeGold':
          return json(200, this.smokeGold(call, now));
        case 'smokeTerror':
          return json(200, this.smokeTerror(call, now));
        case 'smokeSave':
          return json(200, this.smokeSave(call, now));
        case 'betaCopy':
          return json(200, await this.betaCopy(call, now));
        case 'runState':
          return json(200, this.runs(call).state(now));
        case 'runStart': {
          await needTables(this.env, now);
          // A copy of the game by its note, from anything but our own app (HOR-9404): marked, and its start refused.
          if (call.apart && foreignApp(call.body.integrity) && copiesRefused(this.env)) {
            await this.markForeign(call, null, now, 'the integrity note says foreign').catch((error: unknown) => console.warn(`[foreign] ${call.account.id} left unmarked: ${error instanceof Error ? error.message : String(error)}`));
            throw new ApiError(403, FOREIGN_REFUSED, FOREIGN_MESSAGE);
          }
          // A build or game data the server can't replay (HOR-7464): its every replay would be an error, never held
          // against it, so it's refused as an old build is, and the game asks for a reload. The release puts each
          // build's simulation and each data's sim pack in R2 before players get it (docs/release.md).
          const data = call.body.data;
          if (!call.smoke && typeof data === 'string' && /^[0-9a-f]{1,64}$/.test(data) && !(await hasSimulation(this.env, call.build ?? 'dev', data, now))) {
            // The data hash refused, in the Worker's log (wrangler tail): which extraction a player's game data came from
            // when it isn't one the release put (21 Nov: Windows desktop apps hashed otherwise than the Mac's).
            console.warn(`[no_simulation] build ${call.build ?? 'dev'} data ${data}`);
            // Counted in D1 too (`refused_data`, migration 0025), so which data players send is seen without the log.
            try {
              await this.env.DB.prepare('INSERT INTO refused_data (data, build, count, first, last) VALUES (?1, ?2, 1, ?3, ?3) ON CONFLICT (data, build) DO UPDATE SET count = count + 1, last = ?3')
                .bind(data, call.build ?? 'dev', now)
                .run();
            } catch (error) {
              console.error(`[no_simulation] uncounted: ${error instanceof Error ? error.message : String(error)}`);
            }
            throw new ApiError(426, 'build_old', "This build can't play online yet. Reload the game.", { minBuild: this.env.MIN_BUILD || null, why: 'no_simulation' });
          }
          // D2R's Warlock (HOR-4429): a run on a D2R extraction that has him puts the account on D2R's rules for good; an
          // account on them plays only from such an extraction, whose game reads his heroes and items, never stripped.
          let trying = false;
          if (!call.smoke && typeof data === 'string' && /^[0-9a-f]{1,64}$/.test(data) && hasD2rRules()) {
            const his = await isD2rData(this.env, data, now);
            // A first start on D2R data: D2R's rules for that start's room alone, the account on them for good only once
            // its ticket is granted (Codex review 4: a refused or stale start never moves it).
            if (his && !this.d2r()) trying = true;
            if (!his && this.d2r())
              throw new ApiError(409, 'd2r_account', "This account plays Diablo II: Resurrected's Warlock and its items. Play it online from the game you extracted from D2R.");
          }
          // Its open classic run ends on the classic rules, not the D2R ones this start plays on (runs.ts start's endOn).
          const runs = this.runs(call, trying);
          const ticket = await runs.start(call.body, call.build ?? 'dev', now, call.load === true, trying ? this.runs(call) : runs);
          // Granted on D2R data: the account is on D2R's rules from now on. Refused (thrown), or its copy stale: as it was.
          if (trying && !('differs' in ticket)) this.becomeD2r(now);
          if ('differs' in ticket) return json(409, { error: 'differs', message: "The game's copy isn't the server's save.", ...ticket });
          // Another app's copy of the game (HOR-9107), by its note or its User-Agent (HOR-9112, index.ts `agent`): the account
          // marked, its run playing on as any, its player told nothing.
          const by = foreignApp(call.body.integrity) ? 'the integrity note says foreign' : call.agent ? `its User-Agent: ${call.agent}` : null;
          if (by && typeof ticket.run === 'string') await this.markForeign(call, ticket.run, now, by);
          return json(200, ticket);
        }
        case 'runBatch': {
          await needTables(this.env, now);
          // A phone's page (HOR-9404): we ship none, so another app's copy, its account marked as a foreign start marks it,
          // and the batch refused unkept (costGuard.ts copiesRefused), which ends the run on its page. A run's first batch
          // carries the header, before any play. A mark that fails never changes the answer.
          const phone = phoneCopy(call.body.log, call.ourMac === true);
          if (phone) {
            const run = typeof call.body.run === 'string' ? call.body.run.slice(0, 17) : '';
            await this.markForeign(call, run, now, `its page: ${phone}`).catch((error: unknown) => console.warn(`[foreign] ${call.account.id} left unmarked: ${error instanceof Error ? error.message : String(error)}`));
            if (copiesRefused(this.env)) throw new ApiError(403, FOREIGN_REFUSED, FOREIGN_MESSAGE);
          }
          // The `pack-stored` dial read before the batch, never inside it (HOR-9281, the review's F1): a won batch writes
          // its save, turns, run and record in one go, with no D1 read between them to stall or let another call in. A
          // dial D1 can't read is off: the record written as JSON, as before.
          const pack = await packStoredOn(this.env, now).catch(() => false);
          // Read before it the same way (HOR-9710): only for a batch whose page recorded save actions with no press.
          const shapes = await shapesOfLogs(this.env, [call.body.log], now);
          // Kept, and ticks played: play (HOR-7469). A refused or malformed batch renews nothing.
          const answer = await played(Number(call.body.count) > 0, () => this.runs(call).batch(call.body, now, call.writeThrough === true, pack, shapes));
          return json(200, answer);
        }
        case 'runTail': {
          await needTables(this.env, now);
          const answer = await played(true, () => this.runs(call).tail(call.body, now));
          return json(200, answer);
        }
        case 'runEnd': {
          await needTables(this.env, now);
          const answer = await played(true, () => this.runs(call).endOpen(call.body, now));
          return json(200, answer);
        }
        case 'runLayToRest':
          return json(200, await this.runs(call).layToRest(call.body, now));
        case 'runProof': {
          this.runs(call);
          const proof = this.replays(call).proofOf(call.run, call.whole === true);
          return proof ? json(200, proof) : json(404, { error: 'no_run', message: 'No such run.' });
        }
        case 'replayJob': {
          // An account deleted since its job was queued has nothing to replay (and its object isn't made again).
          if (!this.held()) return json(200, { job: null });
          this.runs(call);
          const replays = this.replays(call);
          const job = await replays.job(call.job);
          // The tries it has spent on errors (HOR-7769): the Worker sends the later ones to Containers first. `moved`: sent
          // again as an audit as it was asked (HOR-8399), so the Worker keeps its note in D1.
          return json(200, { job, tries: job ? replays.triesOf(call.job) : 0, ...(!job && replays.wasMoved(call.job) && { moved: true }) });
        }
        case 'replayVerdict': {
          if (!this.held()) return json(200, { judged: 'unknown' });
          await needTables(this.env, now);
          this.runs(call);
          return json(200, await this.replays(call).verdict(call.verdict, now, call.players === true, call.audit === true || call.audit === 'top' ? call.audit : false, call.players === true && typeof call.refuse === 'number' ? call.refuse : 0));
        }
        case 'playerJob': {
          // Its lease gone on without it (HOR-9299; 9 Dec, live: R2 GETs of a few logs hung 30 s on the box, each ask
          // again queued one more playerJob in the object, and each ran its own GET after its asker had left, so one
          // account's own run batches waited behind them for about 8 minutes). 503 is "busy" to a lease that reads it.
          if (call.until !== undefined && Date.now() >= call.until) return json(503, { error: 'late', message: 'Its lease stopped waiting for it.' });
          if (!this.held()) return json(200, { job: null });
          this.runs(call);
          const replays = this.replays(call);
          const job = await replays.playerJob(call.job, call.canary === true);
          // An account refused often lately (HOR-9052, `refused-escalate`): three established apps and the box's audit.
          return json(200, { job, ...(job && !call.canary && (await replays.strict(now)) && { strict: true }) });
        }
        case 'placeLater': {
          if (!this.held()) return json(200, { queued: false });
          this.runs(call);
          return json(200, { queued: await this.replays(call).placeLater(call.run, now) });
        }
        case 'waits': {
          if (!this.held()) return json(200, { run: call.run, behind: null });
          this.runs(call);
          return json(200, await this.replays(call).waitsBehind(call.run, now));
        }
        case 'recheck': {
          if (!this.held()) return json(200, { proven: false });
          this.runs(call);
          return json(200, { proven: await this.replays(call).recheck(call.run, now) });
        }
        case 'recheckRefused': {
          if (!this.held()) return json(200, { queued: false });
          this.runs(call);
          return json(200, await this.replays(call).recheckRefused(call.run, now, call.daily === true));
        }
        case 'sweepLogs': {
          if (!this.held()) return json(200, { swept: 0, held: false });
          this.runs(call);
          return json(200, { swept: await this.replays(call).sweepLogs(now) });
        }
        case 'moderateRun': {
          if (!this.held()) return json(404, { error: 'no_run', message: 'No such run.' });
          this.runs(call);
          const found = this.sql.exec<{ hidden: number }>('SELECT hidden FROM runs WHERE id = ?', call.run).toArray()[0];
          if (!found) return json(404, { error: 'no_run', message: 'No such run.' });
          this.sql.exec('UPDATE runs SET hidden = ? WHERE id = ?', call.hidden ? 1 : 0, call.run);
          await this.replays(call).publish(call.run, null, now);
          return json(200, { run: call.run, hidden: call.hidden, was: found.hidden === 1 });
        }
        case 'replayAgain': {
          if (!this.held()) return json(200, { jobs: 0 });
          this.runs(call);
          return json(200, { jobs: await this.replays(call).replayAgain(now) });
        }
        case 'rechain': {
          if (!this.held()) return json(200, { places: 0, release: 0, wait: 0, stuck: 0, passes: [], holds: [] });
          this.runs(call);
          return json(200, await this.replays(call).rechain(call.apply === true, now));
        }
        case 'redraftRelease': {
          if (!this.held()) return json(200, { jobs: 0, runs: 0, checking: 0, accepted: 0, otherPlaces: 0, before: 0, after: 0, passed: 0, hard: 0, unread: 0, laterDone: 0, due: 0, shut: false, applied: false });
          this.runs(call);
          return json(200, await this.replays(call).redraftRelease(call.apply === true, now));
        }
        case 'retireCandidates': {
          if (!this.held()) return json(200, { jobs: [] });
          this.runs(call);
          return json(200, { jobs: this.replays(call).retireCandidates(call.builds) });
        }
        case 'retireJobs': {
          if (!this.held()) return json(200, { retired: [] });
          this.runs(call);
          return json(200, { retired: await this.replays(call).retireJobs(call.jobs, call.why, now) });
        }
        case 'unretireJobs': {
          if (!this.held()) return json(200, { jobs: 0 });
          this.runs(call);
          return json(200, { jobs: await this.replays(call).unretireJobs(call.builds, now) });
        }
        case 'settleRun': {
          if (!this.held()) return json(404, { error: 'no_run', message: `not found: no run ${call.run} in this account's ${call.mode}: check the id, or name its --account and --mode.` });
          this.runs(call);
          const settled = await this.replays(call).settle(call.run, now, call.pastChain === true, call.unplayable === true);
          // Not being checked (HOR-8035): refused, saying why and what to do, and nothing changed.
          if (settled && 'notChecking' in settled) return json(409, { error: 'not_checking', message: notCheckingText(settled), run: settled.run, was: settled.notChecking, behind: settled.behind });
          if (settled && 'chain' in settled) return json(409, { error: 'chain', message: `${settled.chain} run(s) before it unproven, ${settled.refused} of them refused or gone: settle past them with --past-refused.`, ...settled });
          if (settled && 'unplayable' in settled) {
            const c = settled.unplayable;
            const what = `${c.gold} gold, ${c.xp} experience and ${c.items} item(s)${c.commit ? `, its page on commit ${c.commit}` : ''}`;
            return json(409, { error: 'unplayable', message: `No replay plays this run (${c.kind}): settling it accepts ${what} unchecked. Settle with --unplayable once you've looked.`, ...settled });
          }
          return settled ? json(200, settled) : json(404, { error: 'no_run', message: `not found: no run ${call.run} in this account's ${call.mode}: check the id, or name its --account and --mode.` });
        }
        case 'replayRun': {
          if (!this.held()) return json(404, { error: 'no_run', message: 'No such run.' });
          this.runs(call);
          const asked = await this.replays(call).replayRefused(call.run, now);
          return asked ? json(200, asked) : json(404, { error: 'no_run', message: 'No such run.' });
        }
        case 'freeLocked': {
          if (!this.held()) return json(404, { error: 'no_run', message: 'No such run.' });
          this.runs(call);
          const freed = await this.replays(call).freeLocked(call.run, now);
          if (freed && 'notLocked' in freed) return json(409, { error: 'not_locked', message: `Run ${call.run} locks no hero (not locked, or not Hardcore): nothing to free.`, run: call.run });
          return freed ? json(200, freed) : json(404, { error: 'no_run', message: 'No such run.' });
        }
        case 'settleHeld': {
          if (!this.held()) return json(404, { error: 'no_hold', message: 'No refusal held for that run.' });
          this.runs(call);
          const settled = await this.replays(call).settleHeld(call.run, call.apply === true, now);
          return settled ? json(200, settled) : json(404, { error: 'no_hold', message: 'No refusal held for that run.' });
        }
        case 'liftFaults': {
          if (!this.held()) return json(200, { lifted: 0 });
          this.runs(call);
          return json(200, { lifted: await this.replays(call).liftFaults(null, String(call.why).slice(0, 300), now) });
        }
        case 'junkLoot':
          // Made where the account never played this mode yet, so the mark holds once it does.
          this.runs(call);
          return json(200, this.replays(call).setJunkLoot(call.on === true, Number(call.at) || now));
        case 'backups':
          // The days' and those from before a migration (HOR-7765), newest first.
          return json(200, { backups: [...this.backupDays(), ...this.migrationBackups().map((b) => ({ day: beforeName(b.from), version: b.version, at: b.at }))].sort((a, b) => b.at - a.at) });
        case 'restoreSave':
          return json(200, await this.restoreSave(call, now));
        case 'runRepairState': {
          if (!this.held()) return json(404, { error: 'no_run', message: 'No such run.' });
          this.runs(call);
          const state = await runStateOf(this.sql, this.env, call.account.id, call.mode, call.run, this.heldLog(), now);
          return state ? json(200, state) : json(404, { error: 'no_run', message: `No run ${call.run} in this account's ${call.mode}.` });
        }
        case 'repairRun':
          if (!this.held()) return json(404, { error: 'no_run', message: 'No such run.' });
          this.runs(call);
          return json(200, await this.repairRun(call, now));
        case 'restoreHero':
          return json(200, await this.restoreHero(call, now));
        case 'restoreRecords':
          if (!this.held()) return json(200, { restore: [], best: {}, skipped: {}, left: [], applied: false });
          this.runs(call);
          return json(200, await this.restoreRecords(call, now));
        case 'export':
          return json(200, call.table ? objectRows(this.sql, call.table, call.after ?? 0) : { tables: objectTables(this.sql), alarm: await this.ctx.storage.getAlarm() });
        case 'republish': {
          if (!this.held()) return json(200, { runs: 0 });
          this.runs(call);
          return json(200, { runs: await publishAll({ sql: this.sql, env: this.env, account: call.account, mode: call.mode, load: (at) => this.loaded(call, at), state: () => this.replayState() }, now) });
        }
      }
    } catch (error) {
      // A run's batch, tail or end the server itself failed to take (D2's tables unread, R2 or D1 failing, a fault of
      // ours): its device is there and sending, so its run's silence counts from now (`serverFault`, HOR-7725).
      if ((call.op === 'runBatch' || call.op === 'runTail' || call.op === 'runEnd') && (!(error instanceof ApiError) || error.status >= 500)) this.noteServerFault(now);
      if (error instanceof ApiError) return json(error.status, { error: error.code, message: error.message, ...error.extra });
      throw error;
    }
    return json(400, { error: 'bad_call', message: `No call "${String((call as { op?: unknown }).op)}".` });
  }

  /**
   * The last time the server failed this account's run (HOR-7725): a batch, tail or end it answered with its own error,
   * or the silence alarm finding D1 down. A run's silence counts from it at the earliest, as from online opening again
   * after a shut (runs.ts silence): an outage of ours ends no run and locks no hero, while the game holds on to its
   * turns (run.ts HELD_SILENCE_MS). Kept in storage, as an outage may restart the object. 0 with none.
   */
  private serverFault(): number {
    this.ensure();
    this.sql.exec('CREATE TABLE IF NOT EXISTS server_fault (one INTEGER PRIMARY KEY CHECK (one = 1), at INTEGER NOT NULL)');
    return this.sql.exec<{ at: number }>('SELECT at FROM server_fault').toArray()[0]?.at ?? 0;
  }

  private noteServerFault(now: number) {
    try {
      this.serverFault();
      this.sql.exec('INSERT INTO server_fault (one, at) VALUES (1, ?) ON CONFLICT (one) DO UPDATE SET at = MAX(at, excluded.at)', now);
    } catch (error) {
      console.warn(`[account] a server fault unnoted: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** The backups taken, newest first (day, the save's version, when). */
  private backupDays(): { day: string; version: number; at: number }[] {
    this.ensure();
    this.sql.exec('CREATE TABLE IF NOT EXISTS backups (day TEXT PRIMARY KEY, version INTEGER NOT NULL, at INTEGER NOT NULL)');
    return this.sql.exec<{ day: string; version: number; at: number }>('SELECT day, version, at FROM backups ORDER BY day DESC').toArray();
  }

  /** The day this object last looked at its backup (memory only: a restart looks again once). */
  private backedUp: string | null = null;

  /**
   * Whether this mode's save is lost (HOR-9413): the object holds none, but R2 holds a backup of it, so it once existed.
   * Null until a call that reads the save looks (`lookForLostSave`), once a wake; false once a save is held.
   */
  private lostSave: boolean | null = null;

  /**
   * The look for a lost save (HOR-9413), before a call that may read it: where the object holds no save, R2 is listed
   * for this mode's backups (`backupsOf`), as its storage may have come back missing or partly restored after an
   * outage while R2's backups did not (deploy/selfhost.md). One found: the save is lost, every call that would read it
   * refused 503 `unavailable` (`loaded`), and a line in D1's moderation log raises the `save-missing` alert (opsCheck.ts).
   * None: a mode never played (a brand-new account, or a long-standing one's first Hardcore load), given a fresh save
   * as before. Nothing is listed where a save is held, so a normal call pays one storage read. R2 failing is no answer:
   * the call refused 503 to be tried again, never a fresh save. Where no bucket is bound, nothing is looked at.
   */
  private async lookForLostSave(call: AccountCall, now: number) {
    if (this.lostSave === false || NO_SAVE.has(call.op)) return;
    const held = tableExists(this.sql, 'save') && this.sql.exec('SELECT 1 FROM save WHERE data IS NOT NULL').toArray().length > 0;
    if (held) {
      this.lostSave = false;
      return;
    }
    if (this.lostSave) return;
    const bucket = this.env.RUNS;
    if (!bucket) return;
    let found: boolean;
    try {
      found = (await bucket.list({ prefix: backupsOf(call.account.id, call.mode), limit: 1 })).objects.length > 0;
    } catch (error) {
      console.warn(`[account] ${call.account.id}:${call.mode}'s backups unlisted: ${error instanceof Error ? error.message : String(error)}`);
      throw lostSaveRefusal();
    }
    this.lostSave = found;
    if (!found) return;
    const why = 'the object holds no save, R2 holds its backups: refused, never given a fresh save (restore-save puts one back)';
    console.error(`[account] ${call.account.id}:${call.mode}: save missing: ${why}`);
    try {
      await this.env.DB.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6)')
        .bind(now, 'server', SAVE_MISSING_ACTION, call.account.id, call.mode, why)
        .run();
    } catch (error) {
      console.error(`[account] ${call.account.id}:${call.mode}'s missing save unlogged: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * The save backed up to R2 once a day (HOR-7725), as it stands before the day's first call that plays: none where it
   * hasn't changed since the last backup, and the oldest past BACKUP_DAYS deleted. A backup that fails is logged and
   * tried again next call; the call goes on.
   */
  private async backUp(call: AccountCall, now: number) {
    const bucket = this.env.RUNS;
    const day = dayOf(now);
    if (!bucket || this.backedUp === day) return;
    try {
      const days = this.backupDays();
      if (days[0]?.day === day) {
        this.backedUp = day;
        return;
      }
      const stored = this.sql.exec<{ version: number; data: string | null }>('SELECT version, data FROM save').toArray()[0];
      // The save as it stands (HOR-8536): the stored one with an open run's held patches applied.
      const row = stored && stored.data !== null ? this.loaded(call, now) : null;
      if (!row || days[0]?.version === row.version) {
        this.backedUp = day;
        return;
      }
      await bucket.put(backupKey(call.account.id, call.mode, day), JSON.stringify({ account: call.account.id, mode: call.mode, day, version: row.version, at: now, save: row.save }), {
        httpMetadata: { contentType: 'application/json' },
      });
      this.sql.exec('INSERT OR REPLACE INTO backups (day, version, at) VALUES (?, ?, ?)', day, row.version, now);
      const old = this.backupDays().slice(BACKUP_DAYS);
      if (old.length) {
        await bucket.delete(old.map((b) => backupKey(call.account.id, call.mode, b.day)));
        for (const b of old) this.sql.exec('DELETE FROM backups WHERE day = ?', b.day);
      }
      this.backedUp = day;
    } catch (error) {
      console.warn(`[backup] ${call.account.id}:${call.mode} not backed up: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * A backup put back (HOR-7725, a moderator's `restore-save`): what it would change, and with `apply` the save made it,
   * its version one on so every page's copy loads it again, the last call's answer and any re-draft open dropped. Not
   * while a run is open (its batches go on from the save as it stands).
   */
  private async restoreSave(call: Extract<AccountCall, { op: 'restoreSave' }>, now: number) {
    const kept = await this.backupOf(call, call.from);
    // A lost save (HOR-9413) is what this call puts back: read as a fresh one, written only by the backup applied.
    const lost = this.lostSave === true;
    const { version, save } = this.loaded(call, now, !lost, lost);
    const items = (v: unknown): number => (Array.isArray(v) ? v.reduce((n: number, x) => n + items(x), 0) : v && typeof v === 'object' ? (typeof (v as { id?: unknown }).id === 'string' && typeof (v as { base?: unknown }).base === 'string' ? 1 : 0) + Object.values(v).reduce((n: number, x) => n + items(x), 0) : 0);
    const keys = [...new Set([...Object.keys(save), ...Object.keys(kept.save)])].sort();
    const changed = keys.filter((k) => stableJson(save[k] ?? null) !== stableJson(kept.save[k] ?? null));
    const heroes = (v: GameSave) => Object.keys((v.heroes as Record<string, unknown> | undefined) ?? {}).sort();
    const diff = {
      from: { day: call.from, version: kept.version, at: kept.at },
      now: { version },
      gold: { now: save.gold ?? 0, backup: kept.save.gold ?? 0 },
      items: { now: items(save), backup: items(kept.save) },
      heroes: { now: heroes(save), backup: heroes(kept.save) },
      changed,
    };
    if (!call.apply) return { ...diff, applied: false };
    if (this.openRun()) throw new ApiError(409, 'run_open', 'A run is under way on this account: put the save back once it is over.');
    this.write(mendSave(kept.save), version + 1, now);
    this.lostSave = false;
    this.sql.exec('DELETE FROM last_act');
    this.sql.exec('UPDATE save SET last_act = NULL WHERE one = 1');
    this.keepRedrafts({});
    return { ...diff, applied: true, version: version + 1 };
  }

  /**
   * The backup `from` names (HOR-7725): a day's in R2 (YYYY-MM-DD), one kept from before a migration in the object's
   * own storage (`before-v<version>`, HOR-7765), or the save a restore-hero replaced (`before-restore-<ms>`, in R2 beside
   * the days'). 400 `bad_day` for none of them; 404 `no_backup` with the days there are.
   */
  private async backupOf(call: AccountCall, from: unknown): Promise<{ version: number; at: number; save: GameSave }> {
    const before = typeof from === 'string' ? /^before-v(\d{1,4})$/.exec(from) : null;
    if (typeof from !== 'string' || (!before && !/^\d{4}-\d{2}-\d{2}$/.test(from) && !/^before-restore-\d{13}$/.test(from))) throw new ApiError(400, 'bad_day', 'from is a day, YYYY-MM-DD, before-v<version>, or before-restore-<ms> (the save a restore-hero replaced).');
    const none = () => new ApiError(404, 'no_backup', `No backup of ${from} for this account and mode.`, { backups: [...this.backupDays().map((b) => b.day), ...this.migrationBackups().map((b) => beforeName(b.from))] });
    if (before) {
      // From before a migration (HOR-7765): in the object's own storage. Put back, it's brought up again on the next load.
      const found = this.migrationBackups().find((b) => b.from === Number(before[1]));
      if (!found) throw none();
      return { version: found.version, at: found.at, save: JSON.parse(readText(this.sql, beforeOwner(found.from), found.data)) as GameSave };
    }
    const object = await this.env.RUNS?.get(backupKey(call.account.id, call.mode, from));
    if (!object) throw none();
    return (await object.json()) as { version: number; at: number; save: GameSave };
  }

  /**
   * A run's fields set by a moderator (`repair-run`, repair.ts planRepair): only the whitelist's, in the combinations the
   * code writes itself; a dry run unless `apply`, answering what each field is and would be. Applied, in this object's
   * own storage, one call in turn with the players' (never its SQLite from outside), and the run's rows written again.
   */
  private async repairRun(call: Extract<AccountCall, { op: 'repairRun' }>, now: number) {
    const run = this.sql.exec<RepairRun & Record<string, SqlStorageValue>>('SELECT * FROM runs WHERE id = ?', call.run).toArray()[0];
    if (!run) throw new ApiError(404, 'no_run', `No run ${call.run} in this account's ${call.mode}.`);
    const set = call.set && typeof call.set === 'object' && !Array.isArray(call.set) ? call.set : {};
    const here = this.sql.exec('SELECT 1 FROM turns_all WHERE run = ? AND tail = 1', run.id).toArray().length > 0;
    const tail = here || (!!this.env.RUNS && (await this.env.RUNS.head(tailKey(call.account.id, call.mode, run.id)).catch(() => null)) !== null);
    const { from, to } = planRepair(this.sql, call.mode, run, set, tail);
    if (!call.apply) return { run: run.id, cls: run.cls, applied: false, from, to };
    const cols = Object.keys(to);
    this.sql.exec(`UPDATE runs SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, ...cols.map((c) => to[c]), run.id);
    // Its board row and Hardcore's hero written again, as a verdict that settles her writes them; a failure (D1) leaves the
    // repair done, the rows written by the next that writes them.
    await this.replays(call)
      .publish(run.id, null, now)
      .catch((error: unknown) => console.warn(`[repair] ${run.id}'s rows not written again yet: ${error instanceof Error ? error.message : String(error)}`));
    return { run: run.id, cls: run.cls, applied: true, from, to };
  }

  /**
   * The board places HOR-8921 lost, given back by a moderator (`restore-records`, restoreRecords.ts): each lost win's
   * record made of what the object kept of it and her class's nearest kept sheet, and its row written as any run's.
   */
  private async restoreRecords(call: Extract<AccountCall, { op: 'restoreRecords' }>, now: number) {
    const host: BoardHost = { sql: this.sql, env: this.env, account: call.account, mode: call.mode, load: (at) => this.loaded(call, at), state: () => this.replayState() };
    if (call.undo) {
      if (!call.apply) return { undo: restoredRuns(this.sql), applied: false };
      return { undo: await undoRestore(host, now), applied: true };
    }
    const plan = restorePlan(this.sql);
    if (!call.apply) return { ...planAnswer(plan), applied: false };
    return { ...planAnswer(plan), applied: true, written: await applyRestore(host, plan, now) };
  }

  /**
   * One hero put back from a backup by a moderator (`restore-hero`, repair.ts restoreHeroPlan): her fields of the
   * backup's save, the rest of the save as it stands, the backup brought up to the rules' version first. What it would
   * change, and with `apply` the save made it, its version one on (every page's copy loads it again), the last call's
   * answer and her re-draft left open dropped. Refused (`blockers`, each also listed by a dry run): a run open, her class
   * locked by the tail rule, a Hardcore death of her class since the backup (no moderator undoes a death), an item of
   * the backup's hero now elsewhere in the save unless `leaveElsewhere` (it stays there), or a save the game's own reader
   * wouldn't keep as put together. The save's format is never changed: the game's reader reads it back as written.
   */
  private async restoreHero(call: Extract<AccountCall, { op: 'restoreHero' }>, now: number) {
    const cls = typeof call.cls === 'string' ? call.cls.trim().toLowerCase() : '';
    if (!this.rulesNow().classes.includes(cls)) throw new ApiError(400, 'hero', `hero is a class, one of ${this.rulesNow().classes.join(', ')}: a class has one hero.`);
    const kept = await this.backupOf(call, call.from);
    // The game's own reader, with D2's item tables as an action's (as `upgrade` reads them).
    await needTables(this.env, now);
    const to = this.rulesNow().version;
    const versionOf = (s: GameSave) => (typeof s.version === 'number' ? s.version : 0);
    const { version, save } = this.loaded(call, now);
    if (versionOf(save) !== to) throw new ApiError(409, 'save_old', `The save is at version ${versionOf(save)}, the rules' ${to}: its next load brings it up. Ask again after.`);
    let backup = kept.save;
    if (versionOf(backup) > to) throw new ApiError(409, 'backup_newer', `The backup's save is at version ${versionOf(backup)}, past this server's ${to}.`);
    if (versionOf(backup) < to) {
      try {
        backup = this.rulesNow().upgrade(backup, new Map());
      } catch (error) {
        throw new ApiError(409, 'backup_unread', `The backup's save (version ${versionOf(backup)}) doesn't come up to ${to}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (!heroParts(backup, cls).heroes) throw new ApiError(404, 'no_hero', `The backup of ${String(call.from)} holds no ${cls}: nothing to put back (restore-hero never takes a hero away).`);
    const plan = restoreHeroPlan(save, backup, cls, this.rulesNow().classes);
    const composed = mendSave(plan.save);
    const blockers: { error: string; message: string }[] = [];
    const block = (error: string, message: string) => blockers.push({ error, message });
    if (this.openRun()) block('run_open', 'A run is under way on this account: put her back once it is over.');
    if (this.held()) {
      this.runs(call);
      const locked = this.sql.exec<{ id: string }>('SELECT id FROM runs WHERE locked = 1 AND cls = ?', cls).toArray()[0];
      if (locked) block('locked', `Her class is locked by run ${locked.id}'s tail rule: free her first (free-locked, repair-run).`);
      if (call.mode === 'hardcore') {
        const died = this.sql.exec<{ id: string }>("SELECT id FROM runs WHERE cls = ? AND ended >= ? AND (reason = 'death' OR replay = 'died') ORDER BY ended LIMIT 1", cls, kept.at).toArray()[0];
        if (died) block('died_since', `Her class died in run ${died.id} after the backup: a Hardcore death is never undone by a moderator.`);
      }
    }
    if (plan.diff.items.elsewhere.length && !call.leaveElsewhere) block('items_elsewhere', `${plan.diff.items.elsewhere.length} of the backup's items are elsewhere in the save now (items.elsewhere): put her back with --leave-elsewhere to leave them there, never twice.`);
    try {
      const off = unkept(composed, save, backup, cls, (s) => this.rulesNow().upgrade(s, new Map()));
      if (off.length) block('not_kept', `The game's reader wouldn't keep the save as put together: ${off.join(', ')}.`);
    } catch (error) {
      block('unreadable', `The game's reader refuses the save as put together: ${error instanceof Error ? error.message : String(error)}`);
    }
    const answer = { ...plan.diff, from: { day: call.from, version: kept.version, at: kept.at }, now: { version }, blockers };
    if (!call.apply) return { ...answer, applied: false };
    if (blockers.length) throw new ApiError(409, blockers[0].error, blockers[0].message, { blockers });
    // The save as it stood kept first, beside the day's backups, so the restore is undone by putting it back (restore-hero
    // or restore-save --from before-restore-<ms>). No bucket to keep it in, no restore.
    const undo = `before-restore-${now}`;
    if (!this.env.RUNS) throw new ApiError(503, 'no_undo', "No bucket to keep the save as it stands in: it couldn't be undone, so it isn't done.");
    await this.env.RUNS.put(backupKey(call.account.id, call.mode, undo), JSON.stringify({ account: call.account.id, mode: call.mode, day: undo, version, at: now, save }), { httpMetadata: { contentType: 'application/json' } });
    this.write(composed, version + 1, now);
    this.sql.exec('DELETE FROM last_act');
    this.sql.exec('UPDATE save SET last_act = NULL WHERE one = 1');
    const open = this.redraftsOpen();
    if (cls in open) {
      delete open[cls];
      this.keepRedrafts(open);
    }
    return { ...answer, applied: true, version: version + 1, undo };
  }

  /**
   * The saves kept from before a migration (HOR-7765), newest first: the save version each came from, the save's
   * version count then, when, and the save as it stood (its column: the text, or past one value its pieces' marker,
   * read through readText by `beforeOwner`, HOR-7752).
   */
  private migrationBackups(): { from: number; version: number; at: number; data: string }[] {
    this.ensure();
    this.sql.exec('CREATE TABLE IF NOT EXISTS save_before (from_version INTEGER PRIMARY KEY, version INTEGER NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL)');
    return this.sql.exec<{ from: number; version: number; at: number; data: string }>('SELECT from_version AS "from", version, at, data FROM save_before ORDER BY at DESC, from_version DESC').toArray();
  }

  /**
   * What a version of the game couldn't read in the save and kept aside (HOR-7765, saveTrouble.ts setAside), by name: the
   * device keeps its own in its storage, and the account its own here, read by the migration (meta.ts recoverAside) once
   * a version reads them.
   */
  private asides(): Map<string, string> {
    this.ensure();
    this.sql.exec('CREATE TABLE IF NOT EXISTS asides (name TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL)');
    return new Map(this.sql.exec<{ name: string; data: string }>('SELECT name, data FROM asides').toArray().map((row) => [row.name, row.data]));
  }

  /** The save version a migration failed on, by the save's version count (memory only: a restart, a deploy's, tries it again). */
  private upgradeFailed: number | null = null;

  /**
   * The save brought up to the rules' version (HOR-7765): a save stored at an older SAVE_VERSION is read by the game's
   * own migration (rules.ts upgrade, meta.ts upgradeSave: offline's loadSave's), as a device's save is when a new
   * build first loads it. Never while a run is open: an old build's run plays to its end on its own save's shape (the
   * owner's decision 10), and the call after its end brings the save up. First the save as it stood is kept
   * (save_before, MIGRATION_BACKUPS), in the same writes as the new one, then the new save is written, its version count
   * one on so every page's copy loads it again.
   *
   * A migration that throws changes nothing: the save stays as it was and plays on in its old shape, as every online
   * save did before this, and the failure is logged (`[migrate]`, an error) for a fix. It's tried again once the save
   * changes or the object restarts (a deploy's), not on every call. Never a lockout: a player's save is never refused
   * for a fault of the server's migration.
   */
  private async upgrade(call: AccountCall, now: number) {
    this.row(call);
    // The save's own version read in SQLite, not the whole save parsed on every call. A save in pieces (HOR-7752) has
    // its marker in the column, which json_extract can't read: its version from its first piece (piecedVersion).
    const head = this.sql
      .exec<{ version: number; saved: number | string | null; made: number; pieced: number }>(
        `SELECT version, CASE WHEN data LIKE '${PIECES_MARK}%' THEN NULL ELSE json_extract(data, '$.version') END AS saved, data IS NOT NULL AS made, data LIKE '${PIECES_MARK}%' AS pieced FROM save`,
      )
      .one();
    const to = this.rulesNow().version;
    const saved = head.pieced ? this.piecedVersion() : head.saved;
    const from = typeof saved === 'number' && Number.isSafeInteger(saved) ? saved : 0;
    if (!head.made || from >= to || this.upgradeFailed === head.version || this.openRun()) return;
    const who = `${call.account.id}:${call.mode}`;
    // The item tables the migration reads its items by (as an action does); without them, next call.
    try {
      await needTables(this.env, now);
    } catch (error) {
      console.warn(`[migrate] ${who} not brought up from version ${from}: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    const row = this.sql.exec<{ version: number; data: string }>('SELECT version, data FROM save').one();
    const asides = this.asides();
    const asidesBefore = new Map(asides);
    let text: string;
    let save: GameSave;
    try {
      // Its text whole (pieces.ts: its pieces joined, HOR-7752), read inside the try: a save that won't read is a failed migration.
      text = readText(this.sql, 'save', row.data);
      save = this.rulesNow().upgrade(JSON.parse(text) as GameSave, asides);
      if (save.version !== to) throw new Error(`it came out at version ${String(save.version)}`);
    } catch (error) {
      this.upgradeFailed = row.version;
      console.error(`[migrate] ${who} failed from version ${from} to ${to}, the save left as it was: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
      return;
    }
    // One transaction: the old save kept (in pieces past one value, HOR-7752), the asides, the new save. A write
    // refused partway (a full storage) rolls them all back: the save stays as it was and plays on, as a migration
    // that throws leaves it, tried again once the save changes.
    this.migrationBackups();
    try {
      this.ctx.storage.transactionSync(() => {
        this.sql.exec('INSERT OR REPLACE INTO save_before (from_version, version, data, at) VALUES (?, ?, ?, ?)', from, row.version, storeText(this.sql, beforeOwner(from), text), now);
        for (const old of this.migrationBackups().slice(MIGRATION_BACKUPS)) {
          this.sql.exec('DELETE FROM save_before WHERE from_version = ?', old.from);
          dropPieces(this.sql, beforeOwner(old.from));
        }
        for (const name of asidesBefore.keys()) if (!asides.has(name)) this.sql.exec('DELETE FROM asides WHERE name = ?', name);
        for (const [name, data] of asides) if (asidesBefore.get(name) !== data) this.sql.exec('INSERT OR REPLACE INTO asides (name, data, at) VALUES (?, ?, ?)', name, data, now);
        this.writeSave(save, row.version + 1, now);
      });
    } catch (error) {
      this.upgradeFailed = row.version;
      console.error(`[migrate] ${who} from version ${from} to ${to} not written, the save left as it was: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
      return;
    }
    this.upgradeFailed = null;
    const set = [...asides.keys()].filter((name) => !asidesBefore.has(name));
    const back = [...asidesBefore.keys()].filter((name) => !asides.has(name));
    console.log(`[migrate] ${who} from version ${from} to ${to}, the save before kept as ${beforeName(from)}${set.length ? `; kept aside: ${set.join(', ')}` : ''}${back.length ? `; back from aside: ${back.join(', ')}` : ''}`);
  }

  /** The mode's replays (replays.ts, HOR-7090), on this object's storage and save. */
  private replays(call: AccountCall): Replays {
    return new Replays({
      sql: this.sql,
      env: this.env,
      account: call.account,
      mode: call.mode,
      load: (now) => this.loaded(call, now),
      write: (save, version, now) => this.write(save, version, now),
      // Only ever sooner (HOR-7772's red team, round 3): the background's tick, two minutes on, set over a run's silence a
      // minute on put that silence off.
      retryAt: async (at) => {
        const set = await this.ctx.storage.getAlarm();
        if (set === null || at < set) await this.ctx.storage.setAlarm(at);
      },
      // Hidden or banned, its replays stop but its Hardcore tails' (HOR-8434); and marked another app's (HOR-9107).
      state: () => this.replayState(),
      rules: () => this.rulesNow(),
    });
  }

  /** The mode's online runs (runs.ts), on this object's storage, save and seeds, and what the replays hear of them. */
  private runs(call: AccountCall, d2r = false): Runs {
    this.row(call);
    this.runTables();
    return new Runs(
      {
        sql: this.sql,
        load: (now) => this.loaded(call, now),
        write: (save, version, now) => this.write(save, version, now),
        nextSeed: () => {
          const seeds = this.seeds();
          this.seedsTaken(seeds.next + 1);
          return seedFor(seeds.key, seeds.next);
        },
        // The one alarm, a kept revocation's time where it's sooner (HOR-7592): a run's silence asked for early is
        // asked for again as it fires (runs.ts silence sets it anew).
        setAlarm: (at) => {
          const due = this.pendingDue();
          return this.ctx.storage.setAlarm(due !== null ? Math.min(at, due) : at);
        },
        alarmSet: () => this.ctx.storage.getAlarm(),
        transaction: (write) => this.ctx.storage.transactionSync(write),
        account: call.account.id,
        // Held in the run's open run_log row unless the owner's switch says not (HOR-8536); what's held is written either way.
        held: () => this.heldLog(),
        hold: (held) => this.keepHeld(held),
        holds: this.env.HOLD_BATCHES !== '0',
        step: (tag) => this.step(tag),
        durable: true,
        writeIn: (save, version, at) => this.writeSave(save, version, at),
        born: this.born,
        // `d2r`: a first start on D2R data, on D2R's rules before the account is (runStart).
        rules: () => (d2r ? rules(true) : this.rulesNow()),
      },
      call.mode,
      this.replays(call),
    );
  }

  /**
   * The object's one alarm: the revocations kept for the sibling given again (HOR-7592), then a run's silence (runs.ts):
   * an open run with no batch for SILENCE_MS ends, unranked. The object's account and mode are its own row's, the
   * alarm carrying no call.
   */
  async alarm() {
    await this.alarmAt(Date.now());
  }

  /**
   * The run's batches held in memory written now (HOR-8536), as any call but a batch writes them: the tests' reads of
   * the object's storage, which then read what the server holds.
   */
  writeHeld() {
    const held = this.held() ? this.heldLog() : null;
    if (!held) return;
    const account = this.sql.exec<{ id: string; mode: Mode; created: number }>('SELECT id, mode, created FROM account').toArray()[0];
    if (account) this.runs({ op: 'runState', mode: account.mode, account: { id: account.id, created: account.created } }).flush(Number(held.row.last ?? held.since));
  }

  /**
   * The open run's held batches (HOR-8536): its last run_log row where that's still open (`open` in its JSON), with its
   * row number; else null. Read once an object, then kept as this object writes it.
   */
  private heldLog(): Held | null {
    if (this.heldCache !== undefined) return this.heldCache;
    this.heldCache = null;
    if (!tableExists(this.sql, 'run_log')) return null;
    const open = this.sql.exec<{ id: string }>("SELECT id FROM runs WHERE state = 'open' LIMIT 1").toArray()[0];
    if (!open) return null;
    const last = this.sql.exec<{ n: number; data: string }>('SELECT n, data FROM run_log WHERE run = ? ORDER BY n DESC LIMIT 1', open.id).toArray()[0];
    if (!last) return null;
    const data = JSON.parse(last.data) as Held & { open?: number; place?: number };
    if (data.open !== 1) return null;
    const { open: _open, place, ...held } = data;
    // The place it kept (HOR-8536, `placeUntil`).
    if (typeof place === 'number') this.placeUntil = Math.max(this.placeUntil, place);
    this.heldCache = { ...held, run: open.id, n: last.n };
    return this.heldCache;
  }

  /**
   * The open run's held batches written (HOR-8536): its open run_log row, made the run's next where it has none, one row
   * written a batch; null once they're written whole (runs.ts flush, end), which made that row a plain one already.
   */
  private keepHeld(held: Held | null) {
    if (!held) {
      this.heldCache = null;
      return;
    }
    if (held.n === undefined) held.n = (this.sql.exec<{ n: number | null }>('SELECT MAX(n) AS n FROM run_log WHERE run = ?', held.run).one().n ?? -1) + 1;
    const { n, run, ...rest } = held;
    // The account's place online kept with it (HOR-8536, `placeUntil`): no write of its own.
    const data = JSON.stringify({ ...rest, open: 1, ...(this.placeUntil > 0 && { place: this.placeUntil }) });
    this.sql.exec('INSERT INTO run_log (run, n, data) VALUES (?, ?, ?) ON CONFLICT (run, n) DO UPDATE SET data = excluded.data', run, n, data);
    this.heldCache = held;
  }

  /** Whether this object made sure of its runs' tables, views and indexes (HOR-8536): once an object, not each call. */
  private runTablesMade = false;

  /** The runs' tables, columns, views and indexes made where they aren't: once an object (`runTablesMade`). */
  private runTables() {
    if (this.runTablesMade) return;
    ensureRunTables(this.sql);
    ensureReplayTables(this.sql);
    ensureBoardTables(this.sql);
    this.runTablesMade = true;
  }

  /**
   * The rows a turn reads and writes (HOR-8536), each statement's cursor kept while a turn is metered: what Cloudflare
   * bills, by call. `tag` names the step of the call under way (its preamble's or the call's own); `at` when the turn
   * began, so its line says the wall time it took, its waits on D1 and R2 in it (`ms`: what Durable Objects bill as duration).
   */
  private meter: { op: string; tag: string; cursors: { q: string; tag: string; c: unknown }[]; at: number } | null = null;

  /** The object's storage with each statement's cursor kept for the meter. */
  private metered(raw: SqlStorage): SqlStorage {
    return new Proxy(raw, {
      get: (target, key) => {
        if (key === 'exec') {
          return (query: string, ...bindings: SqlStorageValue[]) => {
            const cursor = target.exec(query, ...bindings);
            this.meter?.cursors.push({ q: query, tag: this.meter.tag, c: cursor });
            return cursor;
          };
        }
        const value = Reflect.get(target, key) as unknown;
        return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
      },
    });
  }

  /** The step under way, for the meter's lines. */
  private step(tag: string) {
    if (this.meter) this.meter.tag = tag;
  }

  /**
   * A metered turn's rows said in the log (HOR-8536): one turn in METER_SHARE, and every one reading past METER_READ_MOST
   * or writing past METER_WRITE_MOST, with its three costliest statements.
   */
  private meterDone() {
    const meter = this.meter;
    this.meter = null;
    if (!meter) return;
    const count = (c: unknown, k: 'rowsRead' | 'rowsWritten') => {
      try {
        const v = (c as Record<string, unknown>)[k];
        return typeof v === 'number' ? v : 0;
      } catch {
        return 0;
      }
    };
    let r = 0;
    let w = 0;
    const by = new Map<string, { r: number; w: number; n: number }>();
    for (const { q, tag, c } of meter.cursors) {
      const read = count(c, 'rowsRead');
      const written = count(c, 'rowsWritten');
      r += read;
      w += written;
      const key = `${tag ? `${tag}: ` : ''}${q.replace(/\s+/g, ' ').slice(0, 120)}`;
      const t = by.get(key) ?? { r: 0, w: 0, n: 0 };
      by.set(key, t);
      t.r += read;
      t.w += written;
      t.n++;
    }
    if (r <= METER_READ_MOST && w <= METER_WRITE_MOST && Math.random() >= METER_SHARE) return;
    const top = [...by.entries()].sort((a, b) => b[1].r + b[1].w * 1000 - (a[1].r + a[1].w * 1000)).slice(0, 3).map(([q, t]) => ({ q, ...t }));
    console.log(JSON.stringify({ rows: meter.op, r, w, ms: Date.now() - meter.at, top }));
  }

  /** Run_log written back into the tables a Worker from before HOR-8536 reads (runs.ts unpackLog): the rows left. */
  private unpack(): number {
    this.runTables();
    return unpackLog(this.sql, (write) => this.ctx.storage.transactionSync(write));
  }

  /** The alarm's work at `now` (the tests call it with their clock), in turn with the object's calls. */
  alarmAt(now: number): Promise<void> {
    this.started(now);
    // The kept revocations given to the sibling first, outside any turn (HOR-7592: never waiting on the sibling in one,
    // `fetch`), then the alarm's own work in its turn, which sets the alarm again for a run's silence, or the next kept
    // revocation where that's sooner.
    return this.retryPending(this.duePending(now), now).then(() => {
      this.queued++;
      const turn = this.queue.then(() =>
        this.watched(async () => {
          this.turnOf = 'alarm';
          this.meter = { op: 'alarm', tag: '', cursors: [], at: Date.now() };
          try {
            await this.silenceWork(now);
          } finally {
            this.meterDone();
          }
        }),
      );
      this.queue = turn.catch(() => undefined);
      return turn;
    });
  }

  /**
   * The alarm's work in its turn, after the kept revocations are given again: a run's silence (runs.ts), and the
   * replays' follow-ups. A deleted account's object (HOR-7592) has no run, and makes nothing again.
   */
  private async silenceWork(now: number) {
    // An object with no runs has none of this (an alarm set for a revocation given at once, HOR-7592): nothing made.
    if (this.deleted() || !this.held()) return;
    this.ensure();
    const account = this.sql.exec<{ id: string; mode: Mode; created: number }>('SELECT id, mode, created FROM account').toArray()[0];
    if (!account) return;
    const runs = this.runs({ op: 'runState', mode: account.mode, account: { id: account.id, created: account.created } });
    // The run's held batches are kept in storage (HOR-8536), so the alarm writes none. The switch off, what's held is
    // written whole and run_log unpacked a share more, the alarm set again while any is left.
    if (this.env.HOLD_BATCHES === '0') {
      runs.flush(now);
      if (this.unpack() > 0) await this.ctx.storage.setAlarm(now + 60_000);
    }
    // A run open and not silent (HOR-8536: a batch leaves an alarm set sooner where it is, so it fires mid-run): set again
    // for its silence, D1 not asked, as whether online is shut matters only to a run silent now.
    if (runs.playing(now)) {
      await runs.silence(now, { shut: false, opened: this.serverFault() || null });
      return this.followUps(account, now);
    }
    // Online play shut, or opened again moments ago (HOR-7716): a run's silence waits for it (runs.ts silence). D1
    // down (HOR-7725): an `s1` call's session is read there, so no such batch can have got through (an `s2` one's can,
    // HOR-7592, and only waits longer), and it's our outage, not the player's line: held as a shut holds it, its silence counted from this alarm at the earliest once D1 is back.
    // Asked of D1 itself, not the isolate's reading of the notices, which may be from before the outage.
    const shut = await d1Answers(this.env).then(
      () => shutState(this.env, now),
      () => null,
    ).catch(() => null);
    if (!shut) {
      this.noteServerFault(now);
      await runs.silence(now, { shut: true, opened: null });
    } else {
      const opened = Math.max(shut.opened ?? 0, this.serverFault());
      await runs.silence(now, { shut: shut.shut, opened: opened > 0 ? opened : null });
    }
    await this.followUps(account, now);
  }

  /**
   * The alarm's replay follow-ups: a verdict's follow-up or a replay's message that failed on the way (HOR-7725), finished
   * now, the alarm a minute on while any still fails (D1 down too, so the alarm comes again); and the background's next,
   * once it's due (HOR-7772's red team, round 3: a tick, never a verdict).
   */
  private async followUps(account: { id: string; mode: Mode; created: number }, now: number) {
    const replays = this.replays({ op: 'runState', mode: account.mode, account: { id: account.id, created: account.created } });
    await replays.finishVerdicts(now);
    await replays.sendUnsent(now);
    await replays.backgroundTick(now);
  }

  /**
   * The account's place online (gate.ts). `play` and `run` renew it with the gate once it's RENEW_MS old; `look` (a
   * load) passes while it lasts and asks the gate only once it has lapsed, which lets it in on a place free without
   * renewing one held (HOR-7469). One held or a run's is kept past the cap; without one, a full gate refuses the call
   * (503 `full`, with the place in the queue and when to ask).
   */
  private async place(account: string, now: number, how: 'play' | 'run' | 'look') {
    if (!this.env.GATE) return;
    this.loadPlace();
    if (how === 'look' ? now < this.placeUntil : now < this.placeUntil - PLACE_MS + RENEW_MS) return;
    const keep = how === 'run' || (how === 'play' && now < this.placeUntil);
    // A place held or a run's is let in whatever the count (gate.ts `keep`), its new end PLACE_MS on: set now, so the call's
    // own write keeps it, and the gate told without waiting on it (HOR-8536).
    if (keep) {
      this.renewAhead(now)?.send(account);
      return;
    }
    const refuse = (place: number, retryAfter: number) => new ApiError(503, 'full', 'Too many players are online. Wait for a place under PLAY ONLINE.', { place, retryAfter });
    if (!keep && this.full && now < this.full.until) throw refuse(this.full.place, this.full.retryAfter);
    // The gate failing (overloaded, restarting; HOR-7725) lets the call in, asked again next call: the cap guards the
    // bill, and the one gate object failing shut out every camp move and run start of everyone online.
    let answer: GateAnswer;
    try {
      answer = await askGate(this.env.GATE, { op: 'enter', account, now, keep, renew: how !== 'look' });
    } catch (error) {
      console.warn(`[gate] let in unasked: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    if (!answer.in) {
      this.full = { until: now + FULL_KEPT_MS, place: answer.place, retryAfter: answer.retryAfter };
      throw refuse(answer.place, answer.retryAfter);
    }
    this.full = null;
    this.placeUntil = answer.until ?? now + PLACE_MS;
  }

  /**
   * The account's place read from the rows that keep it (HOR-8536): the save's `place_until` and the open run's run_log
   * row (`heldLog`), once an object.
   */
  private loadPlace() {
    if (this.placeLoaded) return;
    this.placeLoaded = true;
    this.ensure();
    const kept = this.sql.exec<{ place_until: number | null }>('SELECT place_until FROM save').toArray()[0]?.place_until;
    if (typeof kept === 'number') this.placeUntil = Math.max(this.placeUntil, kept);
    this.heldLog();
  }

  /**
   * A renewal a run's batch, tail or end (or a call holding its place) is due (HOR-8536): its new end set before the call
   * writes, so its own write keeps it, and the gate told after (`send`, not waited on: `keep` is always let in) or the
   * end taken back where the call was refused (`undo`). Null where it isn't due yet, or there's no gate.
   */
  private renewAhead(now: number): { send(account: string): void; undo(): void } | null {
    if (!this.env.GATE) return null;
    this.loadPlace();
    if (now < this.placeUntil - PLACE_MS + RENEW_MS) return null;
    const was = this.placeUntil;
    const until = now + PLACE_MS;
    this.placeUntil = until;
    this.full = null;
    const undo = () => {
      if (this.placeUntil === until) this.placeUntil = was;
    };
    return {
      undo,
      send: (account) => {
        // The gate failing (HOR-7725) lets the call in as before; the end taken back, so a call of this object's next
        // asks again.
        const told = askGate(this.env.GATE!, { op: 'enter', account, now, keep: true, renew: true })
          .then((answer) => {
            if (answer.in) this.placeUntil = Math.max(this.placeUntil, answer.until);
          })
          .catch((error: unknown) => {
            undo();
            console.warn(`[gate] let in unasked: ${error instanceof Error ? error.message : String(error)}`);
          });
        this.ctx.waitUntil?.(told);
      },
    };
  }

  /** Whether the mode has a run open now: the camp's calls during it are the run's. */
  private openRun(): boolean {
    this.ensure();
    this.runTables();
    return this.sql.exec("SELECT 1 FROM runs WHERE state = 'open' LIMIT 1").toArray().length > 0;
  }

  /** Whether this object holds an account's runs: never made by asking (a deleted account's object stays empty). */
  private held(): boolean {
    return tableExists(this.sql, 'runs');
  }

  /** The tables, made on the first call that needs them (never by a delete, which leaves nothing behind). */
  private ensure() {
    if (this.ready) return;
    this.sql.exec('CREATE TABLE IF NOT EXISTS account (id TEXT PRIMARY KEY, mode TEXT NOT NULL, created INTEGER NOT NULL)');
    // `version` counts the save's changes (0: none yet); `data` is the save's JSON, null until its first load makes it.
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS save (one INTEGER PRIMARY KEY CHECK (one = 1), version INTEGER NOT NULL, data TEXT, updated INTEGER)',
    );
    // The seeds' secret key and the next action's number (seeds.ts); the wings and glow carried over (claims.ts).
    this.sql.exec('CREATE TABLE IF NOT EXISTS seeds (one INTEGER PRIMARY KEY CHECK (one = 1), key TEXT NOT NULL, next INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS grants (one INTEGER PRIMARY KEY CHECK (one = 1), wings INTEGER NOT NULL, glow TEXT NOT NULL, at INTEGER NOT NULL)');
    // The last call of actions that changed the save (act, HOR-7487): its base, its actions and what it answered.
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS last_act (one INTEGER PRIMARY KEY CHECK (one = 1), base INTEGER NOT NULL, actions TEXT NOT NULL, version INTEGER NOT NULL, applied TEXT NOT NULL, refused TEXT)',
    );
    // That last call kept in the save's own row since HOR-8536 (JSON, `LastAct`): one row written for an action, not two.
    // The table above holds the last one an older Worker kept, read where the row holds none.
    addColumn(this.sql, 'save', 'last_act', 'TEXT');
    // The account's place online (gate.ts), kept in the save's row as it's written anyway (HOR-8536, `placeUntil`).
    addColumn(this.sql, 'save', 'place_until', 'INTEGER');
    // The seeds' mark kept in the save's row as an action writes it anyway (HOR-8536, `seedsHeld`): the seeds table's
    // own mark is written only where no save is (a refused action's seed), so a woken object's first action writes one
    // row, not two. The mark is the larger of the two.
    addColumn(this.sql, 'save', 'seed_mark', 'INTEGER');
    this.ready = true;
  }

  private row(call: AccountCall) {
    this.ensure();
    this.sql.exec('INSERT OR IGNORE INTO account (id, mode, created) VALUES (?, ?, ?)', call.account.id, call.mode, call.account.created);
    this.sql.exec('INSERT OR IGNORE INTO save (one, version, data, updated) VALUES (1, 0, NULL, NULL)');
    return this.sql.exec<{ version: number; data: string | null; updated: number | null }>('SELECT version, data, updated FROM save').one();
  }

  private state(call: AccountCall): ModeState {
    const save = this.row(call);
    const account = this.sql.exec<{ id: string; created: number }>('SELECT id, created FROM account').one();
    return { mode: call.mode, account, save: { version: save.version, updated: save.updated, empty: save.data === null } };
  }

  /**
   * The save, made on its first load: empty, as a new player's offline save is (meta.ts freshSave). Mended as it's read
   * (runPatch.ts mendSave). A lost one (HOR-9413, `lookForLostSave`) is never made again: refused 503 `unavailable`,
   * but to `restoring`, a moderator's restore-save.
   */
  private loaded(call: AccountCall, now: number, write = true, restoring = false): { version: number; save: GameSave } {
    const row = this.row(call);
    // A save from before HOR-7458 holds lists a run's batch never sent: mended as it's read (nothing of meaning changes).
    if (row.data !== null) {
      let version = row.version;
      let save = mendSave(JSON.parse(readText(this.sql, 'save', row.data)) as GameSave);
      // The open run's batches' patches since it was written whole (HOR-8536), each applied once, in order: those past
      // its version alone.
      for (const patch of this.heldLog()?.patches ?? []) {
        if (patch.version <= version) continue;
        // On the freshly read save itself, one patch after another: no copy of it for each (applyPatchOn).
        const applied = applyPatchOn(save, patch.ops);
        if (!applied.ok) throw new Error(`${call.account.id}:${call.mode}: a held patch to version ${patch.version} doesn't apply (${applied.why})`);
        save = applied.save as GameSave;
        version = patch.version;
      }
      return { version, save };
    }
    // Lost, or never looked for where a bucket could say (a call in NO_SAVE that reached the save after all): refused.
    if (!restoring && (this.lostSave || (this.lostSave === null && this.env.RUNS))) {
      if (!this.lostSave) console.error(`[account] ${call.account.id}:${call.mode}: a ${call.op} reached a save never looked for (HOR-9413): refused`);
      throw lostSaveRefusal();
    }
    const save = this.rulesNow().freshSave(call.mode === 'hardcore', Math.floor(now / 1000));
    // COPY TO OFFLINE's read (HOR-8637) writes nothing: the fresh save it sees holds nothing to copy.
    if (write) this.write(save, row.version, now);
    return { version: row.version, save };
  }

  /** `lastAct`: the call of actions that made it (act), kept in the same row (HOR-8536). */
  private write(save: GameSave, version: number, now: number, lastAct?: LastAct) {
    // One transaction, the old pieces' drop, the new ones and the row's marker together: a piece refused partway (a
    // full storage) leaves the save before it whole, never a marker naming pieces gone (HOR-7752).
    this.ctx.storage.transactionSync(() => this.writeSave(save, version, now, lastAct));
  }

  /**
   * The save's row, in pieces past what one value holds (pieces.ts, HOR-7752): only inside a transaction (write, upgrade).
   * A call of actions kept with it where one made it (HOR-8536); any other write leaves the one held, which its version,
   * moved on by this write, no longer matches.
   */
  private writeSave(save: GameSave, version: number, now: number, lastAct?: LastAct) {
    const data = storeText(this.sql, 'save', JSON.stringify(save));
    // The account's place online with it (HOR-8536, `placeUntil`): never moved back by an object that hasn't read it.
    const place = this.placeUntil;
    // The seeds handed out so far with it (HOR-8536, `seedsHeld`): never moved back either.
    const mark = this.seedsHeld?.next ?? 0;
    if (lastAct) this.sql.exec('UPDATE save SET version = ?, data = ?, updated = ?, last_act = ?, place_until = MAX(COALESCE(place_until, 0), ?), seed_mark = MAX(COALESCE(seed_mark, 0), ?) WHERE one = 1', version, data, now, JSON.stringify(lastAct), place, mark);
    else this.sql.exec('UPDATE save SET version = ?, data = ?, updated = ?, place_until = MAX(COALESCE(place_until, 0), ?), seed_mark = MAX(COALESCE(seed_mark, 0), ?) WHERE one = 1', version, data, now, place, mark);
  }

  /** The last call of actions that changed the save (HOR-7487): the save's row's (HOR-8536), else the table an older Worker kept it in. */
  private lastAct(): LastAct | undefined {
    const kept = this.sql.exec<{ last_act: string | null }>('SELECT last_act FROM save').toArray()[0]?.last_act;
    if (kept) return JSON.parse(kept) as LastAct;
    return this.sql.exec<LastAct & Record<string, SqlStorageValue>>('SELECT base, actions, version, applied, refused FROM last_act').toArray()[0];
  }

  /**
   * A save in pieces' own version (HOR-7752), for the migration's check on every call: from the start of its first
   * piece where the save's text opens with it, as the game's saves do (meta.ts freshSave: `version` first); else, or
   * where it can't be read, the whole save parsed.
   */
  private piecedVersion(): unknown {
    const start = this.sql.exec<{ head: string }>("SELECT substr(data, 1, 32) AS head FROM pieces WHERE owner = 'save' AND n = 0").toArray()[0]?.head;
    const opening = start === undefined ? null : /^\{"version":(\d{1,9})[,}]/.exec(start);
    if (opening) return Number(opening[1]);
    try {
      const row = this.sql.exec<{ data: string }>('SELECT data FROM save').one();
      return (JSON.parse(readText(this.sql, 'save', row.data)) as { version?: unknown }).version;
    } catch {
      return null;
    }
  }

  /**
   * The seeds handed out from memory (HOR-8536): `next` the next one's number, `mark` the number stored, which no seed
   * handed out reaches: the seeds table's, or the save's row's `seed_mark` where that's larger (written with every save,
   * `writeSave`). A restart (a deploy, an eviction) starts from the mark: the numbers between are never used, and none is
   * ever used twice. Null till the first seed.
   */
  private seedsHeld: { key: number[]; next: number; mark: number } | null = null;

  /** The seeds' key and next number, made with the object's first action. */
  private seeds(): { key: number[]; next: number } {
    this.ensure();
    if (this.seedsHeld) return { key: this.seedsHeld.key, next: this.seedsHeld.next };
    const found = this.sql.exec<{ key: string; next: number }>('SELECT key, next FROM seeds').toArray()[0];
    if (found) {
      const saved = this.sql.exec<{ seed_mark: number | null }>('SELECT seed_mark FROM save').toArray()[0]?.seed_mark ?? 0;
      const next = Math.max(found.next, saved);
      this.seedsHeld = { key: JSON.parse(found.key) as number[], next, mark: next };
      return { key: this.seedsHeld.key, next };
    }
    const key = newSeedKey();
    this.sql.exec('INSERT INTO seeds (one, key, next) VALUES (1, ?, 0)', JSON.stringify(key));
    this.seedsHeld = { key, next: 0, mark: 0 };
    return { key, next: 0 };
  }

  /**
   * The seeds below `next` handed out (HOR-8536): the stored mark raised SEEDS_AHEAD past them when they reach it, in
   * the same turn as the call that hands them out (its answer waits for the write), else nothing written. Each row
   * written is billed, and every action and run wrote one here.
   */
  private seedsTaken(next: number, saved = false) {
    const held = this.seedsHeld!;
    // Kept in the save's row this turn (`saved`: an action's save written with them, `writeSave`), no row of their own.
    if (saved) {
      held.next = Math.max(held.next, next);
      return;
    }
    if (next > held.mark) {
      held.mark = next + SEEDS_AHEAD;
      this.sql.exec('UPDATE seeds SET next = ? WHERE one = 1', held.mark);
    }
    held.next = Math.max(held.next, next);
  }

  /**
   * The game's actions, in order, on the save as it stands (the design, section 4): each read strictly, then applied
   * with the next seed and this call's time. The first refused stops the rest and is answered with the save whole, so
   * the game's copy starts again from the server's. A copy that has fallen behind (`base` isn't this version: another
   * tab or device moved on) is answered with the save whole and nothing applied.
   */
  private async act(call: Extract<AccountCall, { op: 'act' }>, now: number): Promise<ActAnswer> {
    if (!Array.isArray(call.actions) || call.actions.length === 0 || call.actions.length > ACTIONS_MOST) {
      throw new ApiError(400, 'bad_action', `A call carries 1 to ${ACTIONS_MOST} actions.`);
    }
    // D2R's Warlock (HOR-4429): an action only D2R's rules read (one naming the Warlock: Charsi's shop shown to the
    // Warlock before any run) comes from a game with the Warlock. Applied on D2R's rules, never the classic ones, whose
    // tables have no Warlock; once applied, the account is on D2R's rules for good, as a first D2R run's grant puts it.
    const d2rFirst = !this.d2r() && hasD2rRules() && call.actions.some((raw) => !this.rulesNow().readAction(raw) && !!rules(true).readAction(raw));
    const actRules = d2rFirst ? rules(true) : this.rulesNow();
    const actions: GameAction[] = [];
    const odd: string[] = [];
    for (const raw of call.actions) {
      const action = actRules.readAction(raw);
      if (!action) throw new ApiError(400, 'bad_action', `Action ${actions.length + 1} isn't one the game sends.`);
      actions.push(action);
      odd.push(...actRules.oddValues(raw));
    }
    const loaded = this.loaded(call, now);
    let { save } = loaded;
    // A hero Hardcore's tail rule locks is touched by no action till her last seconds are replayed (runs.ts).
    this.runTables();
    const runs = this.runs(call, d2rFirst);
    // A modified client's values (HOR-8389), read as nothing as ever: the run it's in (or the account's next) marked for
    // a whole replay and noted for the owner. Nothing hides, bans or tells the player.
    if (odd.length) await this.replays(call).noteModified(typeof call.run === 'string' ? call.run : null, odd.join(', '), now);
    const locked = actions.findIndex((a) => typeof a.cls === 'string' && runs.isLocked(a.cls));
    if (locked >= 0) return { version: loaded.version, applied: [], refused: { at: locked, error: 'locked' }, hash: await saveHash(save), save };
    // A run open on another page or device (HOR-7601): no action but its own page's, which names it (a smith's window
    // mid-run). The run's next batch would find the save changed under it and make its changes again over the server's
    // save (run.ts `differs`), undoing the action: the gold of a buy back, a potion gone, a move put back; and where the
    // action touched what a run may not write (another hero's bag, a shared stash tab), refusing the run. Any action,
    // her class's or another's, a class-less one on the item in hand too: the gold and the shared tabs are every hero's.
    const open = runs.openRun();
    // Shut (HOR-7716): the run's own moves go, as its batches do; nothing else does.
    if (call.shut && (!open || call.run !== open)) throw new ApiError(503, 'closed', 'Online play is closed for a while. Your online heroes are safe on the server.', call.shut);
    if (open && call.run !== open) return { version: loaded.version, applied: [], refused: { at: 0, error: 'run_open' }, hash: await saveHash(save), save };
    // Nor while a run is open at all: a classic run's save isn't turned to D2R's rules under it.
    if (d2rFirst && open) return { version: loaded.version, applied: [], refused: { at: 0, error: 'run_open' }, hash: await saveHash(save), save };
    const sent = stableJson(actions);
    if (call.base !== loaded.version) {
      // The same call as the last that changed the save, nothing changed since: its answer was lost on the way (a dropped
      // line, HOR-7487), and the game sends it again as it was. Answered as then, nothing applied twice. Answered
      // `stale` instead, its copy was loaded over mid-run, dropping what the run had found since its last batch.
      const last = this.lastAct();
      if (last && last.base === call.base && last.version === loaded.version && last.actions === sent) {
        const refused = last.refused ? (JSON.parse(last.refused) as ActAnswer['refused']) : undefined;
        return { version: loaded.version, applied: JSON.parse(last.applied) as ActAnswer['applied'], ...(refused && { refused, save }), hash: await saveHash(save), again: true };
      }
      return { version: loaded.version, applied: [], refused: { at: 0, error: 'stale' }, hash: await saveHash(save), save };
    }
    const seeds = this.seeds();
    const applied: ActAnswer['applied'] = [];
    let refused: ActAnswer['refused'];
    // Akara's re-drafts held open here, a hero's each (HOR-7599): each step checked against its hero's, her other
    // actions refused while it's open (saveActions.ts), and those open after them kept.
    let redrafts = this.redraftsOpen();
    const redraftsBefore = stableJson(redrafts);
    // Taken during an open run (a smith's window mid-run, HOR-7090): each action's seed and stamp kept with the run, so
    // its replay rolls what the server rolled.
    const run = runs.openRun();
    // Junk loot (HOR-8420, junkLoot.ts): a marked account's sale in the camp pays 1 gold, and its Collect at Charsi's
    // keeps nothing better than magic of the crafted item (HOR-8926: made after its run's end took the run's finds, it
    // was kept every time The Smith fell). The game's copy paid Charsi's price, or made the item, so its hash differs and
    // it loads the server's save (sync.ts check). Not in a run: the run's end drops all the gold it brought and what's
    // past magic it didn't start with, and a change the copy doesn't share there would make its next batch differ.
    const junk = !run && actions.some((a) => a.kind === 'sell' || a.kind === 'sellHeld' || a.kind === 'craftClaim') && this.replays(call).junkLoot();
    // The actions applied during the run, noted for its replay once the save they made is written.
    const notes: { action: GameAction; key: string; seed: number; stamp: number; version: number; changed: string[] }[] = [];
    // The crafted items Charsi hands over (HOR-8811): noted with the save that holds them (craft_claims), so a refusal of
    // the run that played the craft takes the item back (replays.ts takeCraftBack).
    const claims: { cls: string; opened: number; item: string }[] = [];
    for (const [at, action] of actions.entries()) {
      // Charsi buys, and the Forge takes, no item a batch brought outside its rolls (runs.ts faulted_items, HOR-7484), nor
      // one a refused run claimed and its replay never made (refused_items, HOR-8171), nor one with such a jewel socketed
      // in it: set before the verdict, it would leave with it. Nor does the Forge spend while a refused run's essences wait
      // to be taken back (`cutDue`).
      const held = (save.cursor as { item?: { id?: unknown } } | undefined)?.item;
      const named = action.kind === 'sellHeld' ? (held?.id ?? null) : action.kind === 'sell' || action.kind === 'forge' ? action.item : null;
      if ((typeof named === 'string' && (runs.isFaulted(named) || runs.faultIn(action.kind === 'sellHeld' ? held : itemsOf(save).get(named)?.item))) || (action.kind === 'forge' && runs.cutDue())) {
        refused = { at, error: 'not_legit' };
        break;
      }
      const seed = seedFor(seeds.key, seeds.next++);
      // What the run's items are before it (HOR-8125): those it changes are noted with the version it makes.
      const was = run ? itemWhats(save) : null;
      // An old build's own run's move (HOR-9205): its page's rules, a Stone spent on the Clone bought back as it offers it.
      const result = actRules.apply(save, action, seed, now, redrafts, this.craftProven, this.craftRefused, call.oldBuild === true);
      if (!result.ok) {
        refused = { at, error: result.error };
        break;
      }
      if (junk && (action.kind === 'sell' || action.kind === 'sellHeld')) junkSale(save, result.save);
      // The crafted item held to a run's end's rule (junkRun: what's new and past magic taken), the claim still made.
      const junked = junk && action.kind === 'craftClaim' ? junkRun(save, result.save) : null;
      if (junked?.items.length) console.log(`[junk] ${call.mode} craft claim of ${call.account.id}: ${junked.items.length} item(s) taken`);
      // Nor does a socket take one (HOR-7601): a jewel set in another item would leave with it at Charsi's or the Forge.
      const inHand = (save.cursor as { item?: { id?: unknown } } | undefined)?.item?.id;
      if (typeof inHand === 'string' && socketedIn(result.save, inHand) && runs.isFaulted(inHand)) {
        refused = { at, error: 'not_legit' };
        break;
      }
      // A Forge try's essences, noted with the item it worked on (HOR-8171): what a refused run's essences tempered before
      // its verdict is faulted with them (replays.ts faultSpent).
      if (action.kind === 'forge' && typeof action.cls === 'string' && typeof action.item === 'string') {
        const after = essencesIn(result.save);
        const spent = Object.entries(essencesIn(save)).reduce((n, [base, count]) => n + Math.max(0, count - (after[base] ?? 0)), 0);
        if (spent > 0) {
          // Kept as long as a refused run's logs are (replays.ts LOGS_KEPT_MS): past it no replay judges a run.
          // The oldest few past it, by rowid (rows go in in time order): FORGE_PRUNE rows read, never the table, and more
          // pruned a try than one written, so it never outgrows the time kept (HOR-8536: no index on `at` to write).
          this.sql.exec('DELETE FROM forge_spends WHERE rowid IN (SELECT rowid FROM forge_spends ORDER BY rowid LIMIT ?) AND at < ?', FORGE_PRUNE, now - LOGS_KEPT_MS);
          this.sql.exec('INSERT INTO forge_spends (at, cls, item, spent) VALUES (?, ?, ?, ?)', now, action.cls, action.item, spent);
        }
      }
      save = junked ? junked.save : result.save;
      // Taken by junk loot, nothing was handed over: no claim for a refusal of its run to take back or give back.
      if (action.kind === 'craftClaim' && typeof action.cls === 'string' && !junked?.items.length) {
        const record = (save.crafts as Record<string, { at?: unknown; claimed?: unknown } | undefined> | undefined)?.[action.cls];
        if (typeof record?.claimed === 'string') claims.push({ cls: action.cls, opened: typeof record.at === 'number' ? record.at : 0, item: record.claimed });
      }
      if (result.redrafts !== undefined) redrafts = result.redrafts as Record<string, unknown>;
      applied.push({ seed, stamp: now });
      if (run) {
        // The camp's "+" (HOR-9343) noted as the points it placed (meta.ts placePoints: the most she had unspent), not the
        // count asked: what its run's claim allows (replays.ts campPlaced). The game asks for those it placed (Game.ts
        // spendStatPoints), so an honest page's is the same.
        const noted = action.kind === 'spendPoints' ? { ...action, n: result.placed ?? 0 } : action;
        notes.push({ action: noted, key: stableJson(noted), seed, stamp: now, version: loaded.version + applied.length, changed: changedItems(was!, itemWhats(save)) });
      }
    }
    const version = loaded.version + applied.length;
    // An action applied writes the save, the seeds' mark in its row (writeSave); one refused before any was, the seeds row.
    this.seedsTaken(seeds.next, applied.length > 0);
    if (stableJson(redrafts) !== redraftsBefore) this.keepRedrafts(redrafts);
    // Taken during an open run (HOR-8536): kept with its batches in its open run_log row, written in the same transaction
    // as the save they made, one row; where they aren't kept there (the switch off), in run_actions as before.
    const keptWith = run && notes.length ? runs.withActions(run, now, notes) : null;
    if (run && !keptWith) for (const x of notes) this.replays(call).noteAction(run, x.action, x.seed, x.stamp, { version: x.version, changed: x.changed });
    if (applied.length) {
      const last = { base: loaded.version, actions: sent, version, applied: JSON.stringify(applied), refused: refused ? JSON.stringify(refused) : null };
      this.ctx.storage.transactionSync(() => {
        this.writeSave(save, version, now, last);
        if (d2rFirst) this.becomeD2r(now);
        if (keptWith) this.keepHeld(keptWith);
        if (claims.length) this.sql.exec('DELETE FROM craft_claims WHERE at < ?', now - LOGS_KEPT_MS);
        for (const c of claims) this.sql.exec('INSERT OR REPLACE INTO craft_claims (cls, opened, item, at) VALUES (?, ?, ?, ?)', c.cls, c.opened, c.item, now);
      });
      // The save's row holds the mark now: what's stored no seed handed out reaches.
      this.seedsHeld!.mark = Math.max(this.seedsHeld!.mark, seeds.next);
    }
    return { version, applied, ...(refused && { refused, save }), hash: await saveHash(save) };
  }

  /**
   * Whether a run of `cls` that ended at `since` or after played Tools of the Trade to The Smith's fall and its replay
   * hasn't refused it (HOR-8111, saveActions.ts craftClaim): a craft run (`kind` craft) that ended won, its proof proven
   * or still to come. Charsi hands the item over at once (HOR-8811, the owner's 30 Nov: "can we just hand the item and
   * validate it later?"); a refusal later takes it back off the save (replays.ts takeCraftBack). The craft opens as its
   * run starts, after its ticket (Game.ts startCraft), so its run is the one that ended after it.
   */
  private craftProven = (cls: string, since: number): boolean =>
    this.sql.exec("SELECT 1 FROM runs WHERE cls = ? AND kind = 'craft' AND reason = 'won' AND (proof IS NULL OR proof != 'refused') AND ended >= ? LIMIT 1", cls, since).toArray().length > 0;

  /**
   * Whether a craft run of `cls` that won at `since` or after was refused by its replay, and none that won since is
   * proven or still being checked (HOR-8618's follow-up, saveActions.ts craftRefused): its item, never handed over, waits
   * no more, so the class may craft again (a false refusal, HOR-8421, locked the class out of Tools of the Trade for
   * good). One re-asked and proven later reads proven again (craftProven), and its item can still be claimed if no craft
   * replaced it. Never true where craftProven is: an item claimed before its refusal is taken back instead (HOR-8811).
   */
  private craftRefused = (cls: string, since: number): boolean =>
    this.sql
      .exec(
        "SELECT 1 FROM runs r WHERE r.cls = ? AND r.kind = 'craft' AND r.reason = 'won' AND r.proof = 'refused' AND r.ended >= ? AND NOT EXISTS (SELECT 1 FROM runs o WHERE o.cls = r.cls AND o.kind = 'craft' AND o.reason = 'won' AND o.ended >= ? AND (o.proof IS NULL OR o.proof != 'refused')) LIMIT 1",
        cls,
        since,
        since,
      )
      .toArray().length > 0;

  /**
   * Akara's re-drafts held open (HOR-7599), by hero: what of each the save doesn't hold (redraftSteps.ts OpenRedrafts),
   * in the object's own storage, never the save. Empty with none open.
   */
  private redraftsOpen(): Record<string, unknown> {
    this.ensure();
    this.sql.exec('CREATE TABLE IF NOT EXISTS redraft_open (one INTEGER PRIMARY KEY CHECK (one = 1), data TEXT NOT NULL)');
    const row = this.sql.exec<{ data: string }>('SELECT data FROM redraft_open').toArray()[0];
    return row ? (JSON.parse(row.data) as Record<string, unknown>) : {};
  }

  private keepRedrafts(open: Record<string, unknown>) {
    // Made here too: a save put back on storage that came back without it (HOR-9413's restore-save) has none yet.
    this.sql.exec('CREATE TABLE IF NOT EXISTS redraft_open (one INTEGER PRIMARY KEY CHECK (one = 1), data TEXT NOT NULL)');
    if (Object.keys(open).length) this.sql.exec('INSERT OR REPLACE INTO redraft_open (one, data) VALUES (1, ?)', JSON.stringify(open));
    else this.sql.exec('DELETE FROM redraft_open');
  }

  /**
   * Tyrael's wings and the golden glow into the save (claims.ts has checked the claim), kept beside it too. Not while a
   * run is open (HOR-7725): another device's claim mid-run changed what the run may never write (the shards, her
   * glow), and the run's next batch, made again over the server's save, was refused, a Hardcore hero locked. Refused
   * 409 `run_open`; the claim is given back, and the camp sends it again as it next opens.
   */
  private grant(call: Extract<AccountCall, { op: 'grant' }>, now: number) {
    if (this.openRun()) throw new ApiError(409, 'run_open', 'A run is under way on this account: the carry-over waits for its end.');
    const { version, save } = this.loaded(call, now);
    this.rulesNow().grant(save, call.grant);
    this.write(save, version + 1, now);
    this.sql.exec('INSERT OR REPLACE INTO grants (one, wings, glow, at) VALUES (1, ?, ?, ?)', call.grant.wings ? 1 : 0, JSON.stringify(call.grant.glow), now);
    return { version: version + 1 };
  }

  /**
   * Staging's smoke alone (index.ts checks its key): Hell and Terror's tiers to `open` opened for `cls`, so it plays a
   * tier's run to the boards (HOR-7091) without climbing to it.
   */
  private smokeTerror(call: Extract<AccountCall, { op: 'smokeTerror' }>, now: number) {
    const { version, save } = this.loaded(call, now);
    save.unlocked = { ...(save.unlocked as Record<string, string>), [call.cls]: 'hell' };
    this.rulesNow().smokeTerror(save, call.cls, call.open);
    this.write(save, version + 1, now);
    return { version: version + 1 };
  }

  /**
   * Staging's smoke alone (index.ts checks its key and the environment): the save made `save`, whole, one version on.
   * The beta update's honest Terror clear (HOR-7810, tools/replay/updateClear.ts) gives its own account a hero who beat
   * Hell's Baal (the harness's fixed heroes) so it can play a tier to the board. Nothing else changes: the run that
   * follows is judged from this save by its replay as any player's is.
   */
  private smokeSave(call: Extract<AccountCall, { op: 'smokeSave' }>, now: number) {
    const { version } = this.loaded(call, now);
    this.write(call.save as GameSave, version + 1, now);
    return { version: version + 1 };
  }

  /**
   * The beta's COPY MY LIVE SAVE alone (HOR-8709; index.ts checks it's the beta server, env.ts betaCopyEnv): `save`, the
   * player's live save as live sent it, brought up to this server's rules as any save from before is, made this beta
   * save, one version on. Taken at once on a beta save that holds nothing; one that holds progress is
   * replaced only with `replace` (the game asks first, saying what each holds), else refused 409 `beta_held` with what it
   * holds. Never while a run is open (409 `run_open`). The save it replaces is in the day's backup (backUp, before the
   * call). Unproven, the owner's call (27 Nov: "i don't want crazy security and anti cheat"): it feeds the beta's own
   * boards alone, and every run from it is judged by its replay as any run is. An Akara re-draft left open belonged to
   * the save before, and goes.
   */
  private async betaCopy(call: Extract<AccountCall, { op: 'betaCopy' }>, now: number) {
    if (this.openRun()) throw new ApiError(409, 'run_open', 'A run is under way on this account: copy your live save once it ends.');
    const { version, save } = this.loaded(call, now, false);
    const held = this.rulesNow().held(save);
    if (held && !call.replace) throw new ApiError(409, 'beta_held', 'This beta account already has a save in this mode.', { held });
    // Read as this server's rules read a save from before (the game's own migration, HOR-7765) before anything is
    // written: one that won't read is refused, the beta save left as it was. What a version can't read goes aside
    // here, unkept: the copy is the live save, which stays whole on live.
    await needTables(this.env, now);
    let copy: GameSave;
    try {
      copy = this.rulesNow().upgrade(call.save as GameSave, new Map());
      if (copy.version !== this.rulesNow().version) throw new Error(`it came out at version ${String(copy.version)}`);
    } catch (error) {
      console.warn(`[beta-copy] ${call.account.id}:${call.mode} refused: ${error instanceof Error ? error.message : String(error)}`);
      throw new ApiError(400, 'bad_save', "This save can't be read by the beta.");
    }
    this.write(copy, version + 1, now);
    if (Object.keys(this.redraftsOpen()).length) this.keepRedrafts({});
    return { version: version + 1, copied: true, ...(held && { replaced: held }) };
  }

  /** Staging's smoke alone (index.ts checks its key and the environment): the save's gold set, to buy at Charsi's. */
  private smokeGold(call: Extract<AccountCall, { op: 'smokeGold' }>, now: number) {
    const { version, save } = this.loaded(call, now);
    save.gold = call.gold;
    this.write(save, version + 1, now);
    return { version: version + 1 };
  }
}

/** Whether D1 answers a statement now (the silence alarm's question, HOR-7725): rejects where it doesn't. */
async function d1Answers(env: Env): Promise<void> {
  await env.DB.prepare('SELECT 1 AS one').first();
}

/** Calls an account's object for `mode`, named `<account id>:<mode>`: its answer, whatever its status. */
export async function askAccount(env: Env, call: AccountCall): Promise<Response> {
  const stub = env.ACCOUNTS.get(env.ACCOUNTS.idFromName(`${call.account.id}:${call.mode}`));
  return stub.fetch('https://account.internal/', { method: 'POST', body: JSON.stringify(call) });
}

/**
 * As askAccount, given up on after `ms`: null where the object hasn't answered by then (the call itself goes on there).
 * An object runs its calls one at a time (`fetch`), so one busy for minutes holds every caller in its line: on 23 Nov,
 * live, a few objects busy with hides, shows and junk-loot held all 40 of the replay queue's consumers in their lines
 * (`replayOne`'s job, `tell`'s verdict), the players' leases and the hourly sweeps, and the box sat idle with 370 places
 * waiting. Those callers ask with this, and pass the object by for now.
 */
export async function askAccountWithin(env: Env, call: AccountCall, ms: number): Promise<Response | null> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const late = new Promise<null>((done) => {
    timer = setTimeout(() => done(null), ms);
  });
  try {
    return await Promise.race([askAccount(env, call), late]);
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

/**
 * As askAccount, and an error unless it answered 2xx. A 401 is the object's own answer for a deleted account (its
 * mark, HOR-7592) or a session it no longer holds: passed on as the API's 401 `unauthorized`, as the object meant it,
 * never a server error (25 Nov, the box: ~2 a minute of them answered 500 and counted in the error rate).
 */
export async function callAccount(env: Env, call: AccountCall): Promise<Response> {
  const answer = await askAccount(env, call);
  if (answer.status === 401) {
    const { error, message } = (await answer.json().catch(() => ({}))) as { error?: string; message?: string };
    throw new ApiError(401, error ?? 'unauthorized', message ?? 'Sign in first.');
  }
  if (!answer.ok) throw new Error(`account object ${call.mode} answered ${answer.status}`);
  return answer;
}
