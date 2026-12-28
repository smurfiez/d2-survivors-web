// Online runs in the account object (HOR-7089; the design, section 5): the run ticket, the batches and their checks,
// a run's end, the silence that ends one, and Hardcore's tail. The account object (account.ts) holds a mode's save and
// calls these one at a time, as it handles every call, so a batch and a camp action never race.
//
// - **The ticket** (`start`): a run id, its seed and the first act's, the server's time, the build and the game data's
//   hash it's played on, the mode, the tier. The save as the run starts is kept for its replay (replays.ts, HOR-7090).
// - **The batches** (`batch`): the game's turns since the last batch (inputLog.ts's bytes), the world's checksum, the
//   run's ticks, its events, and the save's changes (src/game/online/runPatch.ts). Each is checked: the hash chain and
//   the tick order, the clock both ways, the changes a run may make, no item made twice, the gains its minutes allow,
//   and the save after it equal to the game's copy. A batch may ask for the next act's seed, which comes only then.
// - **The end:** a death or a win the game says, Save and Exit, the page closed (the last batch), or the server's own:
//   silence past SILENCE_MS (the alarm), a speed hack, a batch the rules refuse, the page reloaded. The hero keeps what
//   the server confirmed, and Charsi's wares are rolled anew with the server's seed, as a run's end rolls them.
// - **Hardcore's tail rule:** a Hardcore run ended by silence or a reload locks its hero until the game sends the tail
//   of its inputs, kept on the device; the tail is stored and replayed at once, which decides (replays.ts). A tail not
//   come SETTLE_AFTER_MS after the run's end, the run is settled from the batches the server holds (HOR-9228, replays.ts
//   `settleDue`). A hero locked REST_AFTER_MS or more may still be laid to rest by her player: buried as a death, with
//   nothing of the tail (`layToRest`, the owner's decision 9, 8 Nov).
// - **Pauses** (runLimits.ts): the Esc menu, a hidden page and the character screen count toward a ranked run's cap; the
//   level-up's cards don't (the owner's decision 8, 8 Nov), up to PICK_A_CARD_MS a card its turns closed, past which a
//   card held counts as a pause.
// - **Junk loot** (HOR-8420, junkLoot.ts): an account a moderator marked keeps nothing better than magic from a run, nor
//   its gold, as the run ends (`end`), whatever ends it; the game takes the server's save there, so nothing differs mid-run.
import { readText, storeText } from './pieces.ts';
import { ApiError } from './http.ts';
import { rules, type GameSave, type Rules } from './rules.ts';
import {
  AHEAD_SHARE,
  AHEAD_SLACK_MS,
  base64Bytes,
  BATCH_EVERY_MS,
  BATCH_TICKS_MOST,
  EVENTS_MOST,
  gainsMost,
  goldTier,
  reachedDifficulty,
  KEEP_UP,
  KEEP_UP_SLACK_MS,
  LOAD_AN_ACT_MS,
  PAUSE_MOST_MS,
  PICK_A_CARD_MS,
  pitGoldMost,
  REST_AFTER_MS,
  SETTLE_AFTER_MS,
  LATE_TAIL_MS,
  SHORT_RUN_TICKS,
  SHORT_RUNS_AN_HOUR,
  SILENCE_GRACE_MS,
  SILENCE_MS,
  quietOf,
  TICKET_AGAIN_MS,
  TICKS_A_SECOND,
  tooManyRuns,
  turnBytesMost,
} from './runLimits.ts';
import { readCheck, type BatchCheck } from './batchCheck.ts';
import { saveHash, stableJson, textHash } from './saveHash.ts';
import { cardsClosed, gearTurns, stopOf, stopsIn, type RunningPresses, type StopKind } from './turnStats.ts';
import { applyPatch, bodyFault, clockFault, dropMoved, essencesIn, gainsOf, itemsOf, keepActed, luckFault, marksOf, numberFault, pandemoniumGained, progressOf, reachFault, runFault, SAVE_MOST, valueAt, writeFault, type PatchOp } from '../../src/game/online/runPatch.ts';
import type { Mode } from './env.ts';
import { legacyOffer, offerNamed, playedIn } from '../../tools/replay/start.ts';
import { cleanLine, uberAct } from '../../src/leaderboard/record.ts';
import { platformOf } from './engines.ts';
import { noteSiege } from './siegeRows.ts';
import { junkRun } from './junkLoot.ts';
import { integrityText } from './integrity.ts';
import type { Shapes } from './shippedChunks.ts';
import { outsideOf, quickOf, unpressedOfLog, type QuickScreens, type Unpressed } from './unpressed.ts';
import { ensureLogItems } from './logItems.ts';
import { storeRecord } from './recordStore.ts';
import type { UnrankedCause } from '../../src/game/online/unranked.ts';

/** The kinds of run a ticket starts: a difficulty's from the waypoint, CONTINUE, a Terror tier, a tier's replay, The Siege (HOR-8155). */
// `craft`: Tools of the Trade's run (HOR-8111), at Terror 100, on no board.
export const RUN_KINDS = ['run', 'continue', 'terror', 'replay', 'craft', 'siege'] as const;
/** The rule an unranked run's `why` names (HOR-9459), as the batch wrote it; null for a run unranked otherwise. */
export function unrankedOf(why: string | null): UnrankedCause | null {
  if (!why) return null;
  if (why === 'paused past the cap') return 'paused';
  if (/^game time \d+ s behind \d+ s real/.test(why)) return 'slow';
  if (why === "a win with no last boss's fall") return 'boss';
  if (why.startsWith('an item outside its rolls: ')) return 'item';
  if (why.startsWith('a hero no play makes: ')) return 'hero';
  return null;
}

export type RunKind = (typeof RUN_KINDS)[number];
const DIFFICULTIES = ['normal', 'nightmare', 'hell'];

/** Why a run ended: the game's (a death, a win, Save and Exit, the page closed) or the server's. */
export const GAME_ENDS = ['death', 'won', 'quit', 'left'] as const;
export type GameEnd = (typeof GAME_ENDS)[number];
/**
 * `gap`: the server lost batches it held in memory (HOR-8536: the object evicted, a deploy or a restart). The run ends
 * on the save as it was last written, nothing of the page's copy taken: unranked, unprovable, never refused.
 */
export type RunEnd = GameEnd | 'silence' | 'speed' | 'refused' | 'reload' | 'gap';

/**
 * The ends that lock a Hardcore hero until her tail is replayed (the design §5.4, the tail rule): a run ended with
 * nobody saying how (the silence, a reload), and one the server ended at a batch (`refused`, `speed`; HOR-7603: a
 * modded game about to die sent a forged batch, the run ended refused, and she lived on). Her last seconds, which the
 * device kept, decide whether she's buried.
 */
/**
 * The save version the Pit came with (HOR-8179): the endgame's (meta.ts SIEGE_RUN_VERSION, SAVE_VERSION 20). A build
 * before it plays no save at it (HOR-7766: its page stops at a newer save), and the account object never brings a save
 * up while a run is open (account.ts upgrade), so a run whose start save is older was played by a build whose tiers drop
 * loot all run: one under way across the update that brings the Pit plays on to its end on that build (decision 10),
 * held to the bounds every run has, never the Pit's (`pitRun`), with that build's stray essences (itemCheck.ts
 * strayEssencesMost). A new build's run never starts from such a save: a start that ends another device's run writes
 * the save as it ends it, and the ask after it is a call with no run open, which brings the save up first
 * (online/test/saveShapes.test.ts). The release of 28 Nov: about 650 tier runs under way at any moment, nearly all with
 * gold, each refused at its first batch after the update before this.
 */
export const PIT_VERSION = 20;

/** Whether a run's start save is from before the Pit (PIT_VERSION): its run a build before it played. */
export const beforePit = (startSave: unknown) => isRecord(startSave) && typeof startSave.version === 'number' && startSave.version < PIT_VERSION;
export const TAILED: readonly RunEnd[] = ['silence', 'reload', 'refused', 'speed'];
/** An end cut short is tried again this much later, by the alarm (HOR-7484). */
export const SETTLE_AGAIN_MS = 60_000;
/**
 * How far before a run another start with no batch may be its twin (HOR-8706, twinStarts): a start pressed again while
 * the first's ticket was asked, behind a slow server's two calls (Game.ts withTicket: the run's state, the ticket).
 */
export const TWIN_STARTS_MS = 60_000;
/** The events a batch may carry, beside its turns: `codex`, a Horadric Codex dropped in the run (HOR-7684). */
export const EVENT_KINDS = ['death', 'boss', 'won', 'level', 'codex'] as const;

/**
 * How long a run's batches are held in memory before they're written (HOR-8536): the batch that finds the first held
 * this old writes them all, one row for them all. Each row written is billed; every batch wrote about seven. A page
 * that crashes with batches held loses at most this much of its run, where its object is evicted before the alarm.
 */
export const HOLD_MS = 5 * 60_000;
/**
 * How often the alarm comes while a run's batches are held (HOR-8536): it writes what's held and ends a run silent by
 * then, so a silent run ends this late at most. A setAlarm is a row billed; it came each batch.
 */
export const HOLD_ALARM_MS = 10 * 60_000;
/**
 * The most bytes of turns and logs kept in a run's open run_log row before it's written whole (the run and the save: three
 * rows more). 256 KB held about six 60 s batches; 640 KB holds about three 5-minute ones (24 Nov). The row stays under
 * Cloudflare's 2 MB a value: this, plus one batch (BATCH_BODY_MOST, 768 KB) past it, plus its claims and events.
 */
export const HOLD_BYTES_MOST = 640_000;

/** A batch held in memory (HOR-8536), as its run_turns row would be. */
export interface HeldBatch {
  n: number;
  act: number;
  from_tick: number;
  ticks: number;
  sum: number;
  log: string | null;
  turns: string;
  at: number;
  gold: number;
  xp: number;
  reach: string;
  marks: string | null;
  checked: string | null;
}

/**
 * A run's batches since they were last written (HOR-8536), in the account object's memory: each as its rows in
 * run_turns, run_items, run_events, claimed_stacks and run_acts would be, the run's row as the last left it, and the
 * save. Written as one run_log row (`Runs.flush`), which the views over those tables read with them (`ensureLogViews`).
 */
export interface Held {
  run: string;
  /** When its first batch was held. */
  since: number;
  bytes: number;
  batches: HeldBatch[];
  items: { act: number; id: string; hash: string; rarity: string | null }[];
  events: { n: number; kind: string; tick: number; data: string | null; at: number }[];
  stacks: { id: string; count: number; act: number; item: string }[];
  acts: { act: number; seed: number; at: number }[];
  /** The run's row's columns as the last batch set them. */
  row: Record<string, SqlStorageValue>;
  /**
   * The save's changes since it was last written whole, each its batch's patch with the version it made, in order
   * (HOR-8536): the stored save with these applied is the save (account.ts loaded). Each applied once: only those past
   * the stored save's version.
   */
  patches: { version: number; ops: PatchOp[] }[];
  /** Its run_log row, where it's kept in one (the open chunk, `durable`). */
  n?: number;
  /**
   * The save actions taken during the run (a town visit, a smith's window) as run_actions' rows would be, and the items
   * each changed with the version it made, as run_action_items' (HOR-8536): what its replay plays and its batches' stale
   * copies are read by (replays.ts actions, actedSince). Absent in a row from before.
   */
  actions?: { n: number; key: string; seed: number; stamp: number }[];
  actionItems?: { version: number; id: string }[];
  /**
   * Every claim of the run so far (`id|hash`) and every stack claimed (`id|count`), its earlier rows' among them
   * (HOR-8536): what a batch's claims are told new by, where each batch read the whole run's (a long run's hundreds).
   * Read once a row, where absent.
   */
  claimKeys?: string[];
  stackKeys?: string[];
  /**
   * The Siege's best the held batches wrote, the latest (HOR-8155, siegeRows.ts noteSiege), with the hero's level:
   * written with them, so its board's row never stands past the batches kept.
   */
  siege?: { tier: number; time: number; kills: number; infernal?: true; level: number };
}

/** What the account object lends the runs: its storage, its save and its seeds. */
export interface RunHost {
  /** The account's rules (HOR-4429): D2R's where it plays on D2R's Warlock, else the classic game's (`rules()`). */
  rules?(): Rules;
  sql: SqlStorage;
  load(now: number): { version: number; save: GameSave };
  write(save: GameSave, version: number, now: number): void;
  nextSeed(): number;
  setAlarm(at: number): Promise<void> | void;
  /**
   * When the object's alarm is set for, or null (HOR-8536): a batch leaves one set sooner where it is, never moving it
   * later, as each setAlarm is a row Cloudflare bills. None here, a batch sets it as before.
   */
  alarmSet?(): Promise<number | null> | number | null;
  /** The storage's transactionSync: the writes kept together, all rolled back if one throws (HOR-7752). */
  transaction<T>(write: () => T): T;
  /**
   * The batches held in memory (HOR-8536), from the account object, which keeps them between calls; none of these, every
   * batch is written as it comes. `writeIn` writes the save inside the transaction already open (the flush's), and
   * `born` is when this object started: batches held before then were lost with the object before it.
   */
  held?(): Held | null;
  hold?(held: Held | null): void;
  /**
   * Whether what's held is kept in storage (HOR-8536: the run's open run_log row, written with each batch), not in
   * memory: nothing is lost with the object, so no run is ever a gap.
   */
  durable?: boolean;
  /**
   * Whether a batch is held (HOR-8536): the owner's switch (env.ts HOLD_BATCHES); what's held is written either way. Never
   * Hardcore's (`holdsHere`).
   */
  holds?: boolean;
  writeIn?(save: GameSave, version: number, now: number): void;
  /** The step under way, for the account object's meter of rows read and written (HOR-8536). */
  step?(tag: string): void;
  born?: number;
  /** The account's id, for the log's lines (HOR-8460). */
  account?: string;
}

/**
 * What the replays hear of a run (replays.ts, HOR-7090): a batch's items, a run's end, a Hardcore tail; and the boards
 * (boardRows.ts, HOR-7091): the run's row once its end is written.
 */
export interface RunWatch {
  noteItems(run: string, act: number, items: unknown[]): Promise<void>;
  /** The items the run's save actions changed in a version after `version` (HOR-8125, replays.ts). */
  actedSince?(run: string, version: number): Set<string>;
  /** The page's guard failures so far (HOR-8129): for the owner's look, never the run's judge (replays.ts). */
  noteGuardFails?(run: string, fails: GuardFails, now: number): Promise<void>;
  /**
   * A batch whose page saved from an outside script (HOR-8849, unpressed.ts outsideOf): kept on the run, and its first a
   * line in the moderation log (replays.ts). A note for a person: never the run's judge.
   */
  noteUnpressed?(run: string, act: number, found: Unpressed, now: number): Promise<void>;
  /** A batch with gear presses made with the world running (HOR-8849, turnStats.ts pressesRunning): as noteUnpressed. */
  notePressedRunning?(run: string, n: number, act: number, from: number, found: RunningPresses, now: number): Promise<void>;
  /** A batch whose gear screens were opened for a blink again and again (HOR-8849, unpressed.ts quickScreens): as noteUnpressed. */
  noteQuickScreens?(run: string, n: number, act: number, found: QuickScreens, now: number): Promise<void>;
  ended(run: string, now: number): Promise<void>;
  /** A run the server lost held batches of (HOR-8536): in the moderation log, counted by its alert (replays.ts). */
  gapped?(run: string, why: string, now: number): Promise<void>;
  /**
   * A Hardcore hero locked by the tail rule (HOR-9443): a line in the moderation log, so the lead's look at live's locked
   * heroes (moderation.ts `/locked`, `online-mod locked`) finds her, every lock being kept in its own account object.
   */
  locked?(run: string, why: string, now: number): Promise<void>;
  tailStored(run: string, now: number): Promise<void>;
  publish(run: string, reason: RunEnd, now: number): Promise<void>;
  /**
   * A run the clock ended (`speed`, HOR-8171): a line in the moderation log for a moderator (replays.ts speedStopped), its
   * game and real seconds in `why`. Nothing hides, marks or bans the account for it.
   */
  speedStopped?(run: string, why: string, now: number): Promise<void>;
  /**
   * A refused run's essences to take back or give back (HOR-8171, replays.ts applyCuts), and a refused craft's item
   * (HOR-8811, applyCraftTakes), done as a run ends: they wait
   * for no run to be open, and a page starting run after run would otherwise never leave the moment.
   */
  cutsDue?(now: number): Promise<void>;
  /** A Hardcore hero about to be buried: on the ladder as she stood (boardRows.ts publishHero). */
  beforeBurial(run: string, save: GameSave, now: number): Promise<void>;
  /** A locked hero laid to rest by her player (layToRest): her tail's replay no longer waited for. */
  laidToRest(run: string, now: number): Promise<void>;
  /** Whether a moderator marked the account for junk loot (HOR-8420, replays.ts junkLoot): read as a run ends. */
  junkLoot?(): boolean;
}

interface RunRow {
  id: string;
  cls: string;
  kind: RunKind;
  difficulty: string;
  tier: number | null;
  build: string;
  data: string;
  seed: number;
  started: number;
  state: 'open' | 'ended';
  ended: number | null;
  reason: RunEnd | null;
  ranked: number;
  why: string | null;
  batches: number;
  chain: string;
  ticks: number;
  last: number;
  acts: number;
  paused: number;
  loading: number;
  /** The level-up's cards: the ms they held the run, and how many its turns closed (decision 8). */
  picking: number;
  cards: number;
  gold: number;
  xp: number;
  xp_all: number;
  items: number;
  locked: number;
  replay: string | null;
  faulted: number;
  [column: string]: SqlStorageValue;
}

/** The tables, made with the object's first run. */
export function ensureRunTables(sql: SqlStorage) {
  sql.exec(`CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY, cls TEXT NOT NULL, kind TEXT NOT NULL, difficulty TEXT NOT NULL, tier INTEGER, build TEXT NOT NULL, data TEXT NOT NULL,
    seed INTEGER NOT NULL, started INTEGER NOT NULL, state TEXT NOT NULL, ended INTEGER, reason TEXT, ranked INTEGER NOT NULL, why TEXT,
    batches INTEGER NOT NULL, chain TEXT NOT NULL, ticks INTEGER NOT NULL, last INTEGER NOT NULL, acts INTEGER NOT NULL,
    paused INTEGER NOT NULL, loading INTEGER NOT NULL, gold INTEGER NOT NULL, xp INTEGER NOT NULL, items INTEGER NOT NULL,
    locked INTEGER NOT NULL DEFAULT 0, replay TEXT, start_save TEXT NOT NULL)`);
  // The run's input, batch by batch (and a Hardcore tail's), for its replay; each act's header with its first batch.
  sql.exec(`CREATE TABLE IF NOT EXISTS run_turns (
    run TEXT NOT NULL, n INTEGER NOT NULL, tail INTEGER NOT NULL, act INTEGER NOT NULL, from_tick INTEGER NOT NULL, ticks INTEGER NOT NULL,
    sum INTEGER, log TEXT, turns TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (run, tail, n))`);
  sql.exec('CREATE TABLE IF NOT EXISTS run_acts (run TEXT NOT NULL, act INTEGER NOT NULL, seed INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (run, act))');
  sql.exec('CREATE TABLE IF NOT EXISTS run_events (run TEXT NOT NULL, n INTEGER NOT NULL, kind TEXT NOT NULL, tick INTEGER NOT NULL, data TEXT, at INTEGER NOT NULL)');
  // The level-up's cards apart from the pauses (HOR-7092, decision 8).
  addColumn(sql, 'runs', 'picking', 'INTEGER NOT NULL DEFAULT 0');
  addColumn(sql, 'runs', 'cards', 'INTEGER NOT NULL DEFAULT 0');
  // Her experience in all (rules.heroXp), against the cap (HOR-7090): `xp` counts what the save's experience within her
  // level rose by, which a level gained takes back down, so a batch could raise her level unbounded.
  addColumn(sql, 'runs', 'xp_all', 'INTEGER NOT NULL DEFAULT 0');
  // The stop time credited where the log shows the run stood, and what waits for its log to show it (HOR-7466): JSON,
  // `Stood`; null for a run begun before it.
  addColumn(sql, 'runs', 'stood', 'TEXT');
  // The ask's key its ticket was asked with (HOR-7491): the same ask again, its answer lost, is answered with that run.
  addColumn(sql, 'runs', 'ask_key', 'TEXT');
  // An item outside its rolls or a build no play makes came in a batch (HOR-7484): its end queues it for a replay.
  addColumn(sql, 'runs', 'faulted', 'INTEGER NOT NULL DEFAULT 0');
  // Whether a run's end is written whole (HOR-7484): its replay asked for, its logs archived, its board row written.
  // 0 till then; an end cut short is finished by the alarm or the account's next call (`settleEnded`).
  addColumn(sql, 'runs', 'settled', 'INTEGER NOT NULL DEFAULT 1');
  // Each item a batch brought outside its rolls, by id (HOR-7484): Charsi buys none, and the Forge takes none.
  // The load test's run (HOR-7539, staging's smoke key alone): its end asks for no replay (replays.ts ended).
  addColumn(sql, 'runs', 'load', 'INTEGER NOT NULL DEFAULT 0');
  // The page's engine family from the run's first act header that names one (HOR-8091, engines.ts): the owner's alone.
  addColumn(sql, 'runs', 'platform', 'TEXT');
  // The page's guard failures so far, as its latest batch said them (HOR-8129, readGuardFails): the owner's alone.
  addColumn(sql, 'runs', 'guard_fails', 'TEXT');
  // The essences its batches found so far, by kind (HOR-8171): JSON, `net` (the sum of their changes) and `most` (the
  // most it stood at, what the run found); null for none yet.
  addColumn(sql, 'runs', 'essences', 'TEXT');
  // The Pit's loot its batches found so far (HOR-8179, rules.ts pitLoot): JSON, their ids; null for none yet.
  addColumn(sql, 'runs', 'pit_loot', 'TEXT');
  // Whether a run the clock ended (`speed`) is in the moderation log (HOR-8171): 0 till then, so an end cut short and
  // finished later logs it once.
  addColumn(sql, 'runs', 'speed_logged', 'INTEGER NOT NULL DEFAULT 0');
  // What junk loot took as the run ended (HOR-8420, junkLoot.ts): JSON, the items by rarity and type, the essences by kind
  // and the gold; null where it took nothing or the account isn't marked. Counts alone: the items are gone for good.
  addColumn(sql, 'runs', 'junked', 'TEXT');
  // The characters of the run's turns kept so far (HOR-8536): what the turns' bound reads each batch, where it summed
  // every batch's (a read of each, and of every row of the account's run log); null for a run begun before, summed once.
  addColumn(sql, 'runs', 'turn_bytes', 'INTEGER');
  // A run's events by run (HOR-8536): each batch reads its own run's (the Codexes, the last bosses), which read the
  // whole table of every run's before.
  sql.exec('CREATE INDEX IF NOT EXISTS run_events_run ON run_events (run)');
  // A run's batches written together (HOR-8536): one row each time the batches held in memory are written, its `data`
  // JSON: `batches` (each as its run_turns row), `items`, `events`, `stacks` and `acts` (as run_items', run_events',
  // claimed_stacks' and run_acts' rows). Without a rowid, so a row written is one row billed. Read through the views
  // (`ensureLogViews`) with the tables a run's batches were written to before it. As its logs go to R2, its batches go.
  sql.exec('CREATE TABLE IF NOT EXISTS run_log (run TEXT NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (run, n)) WITHOUT ROWID');
  // Its item claims by id (HOR-9265, logItems.ts): what a run's end reads for its hero's gear, never every row's JSON.
  ensureLogItems(sql);
  // 1 while the run's batches may be held in memory (HOR-8536): written with the run's row, 0 once a batch is written
  // as it comes (an update warned: write-through) or the run ends with all it held written. An object that starts again
  // and finds it 1 with batches after the run's last written may have lost them (`lostHeld`).
  addColumn(sql, 'runs', 'holding', 'INTEGER NOT NULL DEFAULT 0');
  // 1 where the server lost batches it held (HOR-8536, `lostHeld`): the run can't be replayed, so it never ranks, is
  // never refused, locks no Hardcore hero and is out of the proven chain (chain.ts); logged for a moderator.
  addColumn(sql, 'runs', 'gapped', 'INTEGER NOT NULL DEFAULT 0');
  // The run start's integrity note (integrity.ts): the desktop app's check of its app.asar and the page's outside scripts,
  // as JSON; null where the page sent none (an old client). A signal for a moderator alone: nothing refuses, flags or
  // changes a run by it. Written with the run's row, no row of its own.
  addColumn(sql, 'runs', 'integrity', 'TEXT');
  // The save actions its page took from an outside script (HOR-8849, unpressed.ts): each act's kinds and the first
  // outside frames, as JSON; null where none came. A note for a moderator alone, written only by a batch that says so.
  addColumn(sql, 'runs', 'unpressed', 'TEXT');
  // Its gear presses made with the world running (HOR-8849, turnStats.ts pressesRunning, unpressed.ts RunningKept), as
  // JSON; null where none came. A note for a moderator alone, as `unpressed`.
  addColumn(sql, 'runs', 'running', 'TEXT');
  // Its gear screens opened for a blink again and again (HOR-8849, unpressed.ts QuickKept), as JSON; null where none.
  addColumn(sql, 'runs', 'quick', 'TEXT');
  // The hero's re-draft the server held open as the ticket was taken (HOR-9367, account.ts redraftsOpen: one opened
  // before, its app closed on the cards), as JSON; null with none. Its replay plays her logged re-draft from it
  // (tools/replay/redraft.ts), as the server answered her redraftOpen with it, not a hand of its own. 'null' with none
  // held; NULL on a run ticketed before it, unknown, so its replay never plays her logged re-draft (it can't know the hand).
  addColumn(sql, 'runs', 'redraft_held', 'TEXT');
  sql.exec('CREATE TABLE IF NOT EXISTS faulted_items (id TEXT PRIMARY KEY, run TEXT NOT NULL, why TEXT NOT NULL, at INTEGER NOT NULL)');
  // Each item a refused run claimed and its replay never made as claimed (HOR-8171, replays.ts faultRefused), by run, with
  // the act it came in and why: Charsi buys none and the Forge takes none, as faulted_items'. Lifted once the run is
  // cleared (its replay proves it, a moderator settles past it or shows the account again: replays.ts liftFaults).
  sql.exec('CREATE TABLE IF NOT EXISTS refused_items (run TEXT NOT NULL, id TEXT NOT NULL, act INTEGER NOT NULL, why TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (run, id))');
  sql.exec('CREATE INDEX IF NOT EXISTS refused_items_id ON refused_items (id)');
  // Essences a refused run claimed past what its replay made (HOR-8171): `want` of `base` to take back, stack `id` first
  // and down to `made`; 'due' till no run is open, 'cut' once taken (`taken`: what each stack gave, JSON; `short`: how
  // many were nowhere), 'back-due' once the run is cleared, till given back (`taken` then what's still to give), 'back';
  // `keep`, the stacks of the kind the replay made, each with the versions it held (JSON: id to hashes), never taken
  // where it still is one of them as the cut is made; `tried`, the save's version a give-back last found no room in.
  sql.exec(`CREATE TABLE IF NOT EXISTS refused_cuts (run TEXT NOT NULL, id TEXT NOT NULL, act INTEGER NOT NULL, base TEXT NOT NULL, made INTEGER NOT NULL,
    want INTEGER NOT NULL, state TEXT NOT NULL, taken TEXT, short INTEGER NOT NULL DEFAULT 0, keep TEXT, tried INTEGER, at INTEGER NOT NULL, PRIMARY KEY (run, id))`);
  // Each essence stack a batch brought, each count it was claimed at (and the act it was first), as the save held it (HOR-8171): what a refusal reads
  // to tell how many of a stack its replay made (run_items keeps a claim's hash alone).
  sql.exec('CREATE TABLE IF NOT EXISTS claimed_stacks (run TEXT NOT NULL, id TEXT NOT NULL, count INTEGER NOT NULL, act INTEGER NOT NULL, item TEXT NOT NULL, PRIMARY KEY (run, id, count))');
  // Each Forge try that spent essences (HOR-8171, account.ts act): when, whose, the item it worked on and how many. What a
  // refused run's essences tempered before its verdict is found by it (replays.ts), and faulted.
  sql.exec('CREATE TABLE IF NOT EXISTS forge_spends (at INTEGER NOT NULL, cls TEXT NOT NULL, item TEXT NOT NULL, spent INTEGER NOT NULL)');
  // No index (HOR-8536): its row each spend was 12k rows written an hour on live, 24 Nov. The prune reads the oldest few
  // rows by rowid instead (account.ts act, FORGE_PRUNE): rows go in in time order, so the oldest are first.
  sql.exec('DROP INDEX IF EXISTS forge_spends_at');
  // Each crafted item Charsi handed over (HOR-8811, account.ts act): the class, when its craft opened (the record's `at`,
  // inside the run that played it), the item's id and when. Collect gives it before the run is proven, so a refusal finds
  // what to take back by it, the save's record replaced since by a new craft or not. Kept as long as a refused run's logs.
  sql.exec('CREATE TABLE IF NOT EXISTS craft_claims (cls TEXT NOT NULL, opened INTEGER NOT NULL, item TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (cls, opened))');
  // A crafted item to take back, its run refused after Collect (HOR-8811, replays.ts applyCraftTakes): 'due' till no run is
  // open, 'taken' (`taken`: the item as it was taken, JSON) or 'gone' (nowhere: salvaged or sold); once the run is cleared
  // 'back-due' till given back (`tried`: the save's version that last had no room), then 'back'.
  sql.exec('CREATE TABLE IF NOT EXISTS craft_takes (run TEXT PRIMARY KEY, cls TEXT NOT NULL, item TEXT NOT NULL, state TEXT NOT NULL, taken TEXT, tried INTEGER, at INTEGER NOT NULL)');
  // Where a taken item lay (HOR-9278): the hero who sold it where it lay on Charsi's Buy Back page, so it goes back there and
  // never into her bags (sold twice); '' where it lay anywhere else. NULL on a row made before: its log line says (replays.ts).
  addColumn(sql, 'craft_takes', 'shelf', 'TEXT');
}

/**
 * The views a run's batches are read through (HOR-8536): each table a batch was written to before (run_turns, run_items,
 * run_events, claimed_stacks, run_acts) with what run_log holds of the same, so a run begun before the deploy and one
 * after read alike. Made once the replays' tables have their columns (replays.ts ensureReplayTables). Reads alone:
 * every write goes to the tables or run_log.
 */
export function ensureLogViews(sql: SqlStorage) {
  const at = (field: string) => `json_extract(x.value, '$.${field}')`;
  sql.exec(`CREATE VIEW IF NOT EXISTS turns_all AS
    SELECT run, n, tail, act, from_tick, ticks, sum, log, turns, at, gold, xp, reach, marks, checked FROM run_turns
    UNION ALL SELECT l.run, ${at('n')}, 0, ${at('act')}, ${at('from_tick')}, ${at('ticks')}, ${at('sum')}, ${at('log')}, ${at('turns')}, ${at('at')}, ${at('gold')}, ${at('xp')}, ${at('reach')}, ${at('marks')}, ${at('checked')}
    FROM run_log l, json_each(l.data, '$.batches') x`);
  sql.exec(`CREATE VIEW IF NOT EXISTS items_all AS
    SELECT run, act, id, hash, rarity FROM run_items
    UNION ALL SELECT l.run, ${at('act')}, ${at('id')}, ${at('hash')}, ${at('rarity')} FROM run_log l, json_each(l.data, '$.items') x`);
  sql.exec(`CREATE VIEW IF NOT EXISTS events_all AS
    SELECT run, n, kind, tick, data, at FROM run_events
    UNION ALL SELECT l.run, ${at('n')}, ${at('kind')}, ${at('tick')}, ${at('data')}, ${at('at')} FROM run_log l, json_each(l.data, '$.events') x`);
  sql.exec(`CREATE VIEW IF NOT EXISTS stacks_all AS
    SELECT run, id, count, act, item FROM claimed_stacks
    UNION ALL SELECT l.run, ${at('id')}, ${at('count')}, ${at('act')}, ${at('item')} FROM run_log l, json_each(l.data, '$.stacks') x`);
  sql.exec(`CREATE VIEW IF NOT EXISTS acts_all AS
    SELECT run, act, seed, at FROM run_acts
    UNION ALL SELECT l.run, ${at('act')}, ${at('seed')}, ${at('at')} FROM run_log l, json_each(l.data, '$.acts') x`);
  sql.exec(`CREATE VIEW IF NOT EXISTS actions_all AS
    SELECT run, n, key, seed, stamp FROM run_actions
    UNION ALL SELECT l.run, ${at('n')}, ${at('key')}, ${at('seed')}, ${at('stamp')} FROM run_log l, json_each(l.data, '$.actions') x`);
  sql.exec(`CREATE VIEW IF NOT EXISTS action_items_all AS
    SELECT run, version, id FROM run_action_items
    UNION ALL SELECT l.run, ${at('version')}, ${at('id')} FROM run_log l, json_each(l.data, '$.actionItems') x`);
}

/** The run_log rows unpacked a call at most (`unpackLog`). */
export const UNPACK_MOST = 50;

/**
 * Run_log's rows written back into the tables a Worker from before HOR-8536 reads (run_turns, run_items, run_events,
 * claimed_stacks, run_acts), oldest first, UNPACK_MOST a call, each row and its unpacking in one transaction: with the
 * owner's switch off (env.ts HOLD_BATCHES '0') before a rollback past it, every call and alarm of an object unpacks it,
 * so the old Worker's replays, proofs and exports find every batch where they look (deploy/online.md, Rolling back the
 * Worker). The rows still left after.
 */
export function unpackLog(sql: SqlStorage, transaction: (write: () => void) => void, most = UNPACK_MOST): number {
  if (!tableExists(sql, 'run_log')) return 0;
  // Never a run's open row (its batches kept with the save's patches, HOR-8536): written whole first (`flush`).
  const rows = sql.exec<{ run: string; n: number; data: string }>("SELECT run, n, data FROM run_log WHERE json_extract(data, '$.open') IS NOT 1 ORDER BY run, n LIMIT ?", most).toArray();
  for (const row of rows) {
    const data = JSON.parse(row.data) as { batches?: HeldBatch[]; items?: Held['items']; events?: Held['events']; stacks?: Held['stacks']; acts?: Held['acts']; actions?: Held['actions']; actionItems?: Held['actionItems'] };
    transaction(() => {
      for (const b of data.batches ?? []) sql.exec('INSERT OR REPLACE INTO run_turns (run, n, tail, act, from_tick, ticks, sum, log, turns, at, gold, xp, reach, marks, checked) VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', row.run, b.n, b.act, b.from_tick, b.ticks, b.sum, b.log, b.turns, b.at, b.gold, b.xp, b.reach, b.marks, b.checked);
      for (const i of data.items ?? []) sql.exec('INSERT OR IGNORE INTO run_items (run, act, id, hash, rarity) VALUES (?, ?, ?, ?, ?)', row.run, i.act, i.id, i.hash, i.rarity);
      for (const e of data.events ?? []) sql.exec('INSERT INTO run_events (run, n, kind, tick, data, at) VALUES (?, ?, ?, ?, ?, ?)', row.run, e.n, e.kind, e.tick, e.data, e.at);
      for (const st of data.stacks ?? []) sql.exec('INSERT OR IGNORE INTO claimed_stacks (run, id, count, act, item) VALUES (?, ?, ?, ?, ?)', row.run, st.id, st.count, st.act, st.item);
      for (const a of data.acts ?? []) sql.exec('INSERT OR IGNORE INTO run_acts (run, act, seed, at) VALUES (?, ?, ?, ?)', row.run, a.act, a.seed, a.at);
      for (const a of data.actions ?? []) sql.exec('INSERT OR IGNORE INTO run_actions (run, n, key, seed, stamp) VALUES (?, ?, ?, ?, ?)', row.run, a.n, a.key, a.seed, a.stamp);
      for (const a of data.actionItems ?? []) sql.exec('INSERT OR IGNORE INTO run_action_items (run, version, id) VALUES (?, ?, ?)', row.run, a.version, a.id);
      sql.exec('DELETE FROM run_log WHERE run = ? AND n = ?', row.run, row.n);
    });
  }
  return Number(sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM run_log WHERE json_extract(data, '$.open') IS NOT 1").one().n);
}

/**
 * Whether a batch bringing `item` is written at once rather than held (HOR-8536): what a player would mind losing to a
 * crash, an item rare or better, a charm, a jewel or a rune. Normal and magic items wait with the gold and experience.
 */
export function keepsAtOnce(item: { rarity?: unknown; type?: unknown }): boolean {
  return (typeof item.rarity === 'string' && item.rarity !== 'normal' && item.rarity !== 'magic') || item.type === 'charm' || item.type === 'jewel' || item.type === 'rune';
}

/** An item's hash as a claim keeps it: replayJob.ts itemHash's, what it is, never where it lies. */
function claimHash(item: unknown): Promise<string> {
  const { at: _at, ...what } = (item ?? {}) as Record<string, unknown>;
  return textHash(stableJson(what));
}

/**
 * Whether the object's storage holds table `name` (HOR-8536): its columns asked, which reads no row, where a look in
 * sqlite_master read every one of the schema's (about 80) and each call of a busy object asked several times.
 */
export function tableExists(sql: SqlStorage, name: string): boolean {
  return sql.exec(`PRAGMA table_info("${name}")`).toArray().length > 0;
}

/** Stored JSON read, or null where it doesn't read. */
function readJson(text: unknown): unknown {
  try {
    return typeof text === 'string' ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/** A column added to a table made before it (the objects made by an earlier phase hold the old tables). */
export function addColumn(sql: SqlStorage, table: string, column: string, type: string) {
  const has = sql.exec<{ name: string }>(`PRAGMA table_info(${table})`).toArray().some((c) => c.name === column);
  if (!has) sql.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
}

// ——— Reading the game's calls ———

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const int = (v: unknown, least: number, most: number): v is number => Number.isInteger(v) && (v as number) >= least && (v as number) <= most;
const text = (v: unknown, most: number, pattern = /^[\x20-\x7e]*$/): v is string => typeof v === 'string' && v.length <= most && pattern.test(v);
const bad = (message: string) => new ApiError(400, 'bad_run', message);
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const RUN_ID = /^r[A-Za-z0-9]{16}$/;

/** A run's id: "r" and 16 random characters. */
function newRunId() {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `r${[...bytes].map((b) => abc[b % abc.length]).join('')}`;
}

/** A run's ticket, as the game gets it. */
export interface Ticket {
  run: string;
  cls: string;
  kind: RunKind;
  mode: Mode;
  difficulty: string;
  tier: number | null;
  /** The run's seed (the world's, Game.newWorld) and its first act's (SimRandom.actBegan). */
  seed: number;
  act: { n: number; seed: number };
  /** The server's time as it gave the ticket (ms), the build and the game data's hash the run is played on. */
  now: number;
  build: string;
  data: string;
  /** How often to send a batch, and how long the server waits for one (ms). */
  every: number;
  silence: number;
  /** The pauses a ranked run may take (ms): the Esc menu says what's left (decision 8). */
  pause: number;
  /** The hash chain's first link: the first batch's `prev`. */
  chain: string;
}

/** A batch as the game sends it, read. */
interface Batch {
  run: string;
  n: number;
  prev: string;
  /** The run's ticks after this batch, and this batch's: its turns are ticks `ticks - count` to `ticks`. */
  ticks: number;
  count: number;
  act: number;
  turns: string;
  /** What the act's log holds beside its turns, as JSON: its header (without the save) with its first batch, its tail commands with its last. */
  log: string | null;
  sum: number;
  /** What it said of its world beside `sum` (HOR-8070): kept only where its parts come to `sum` (batchCheck.ts readCheck). */
  check: BatchCheck | null;
  paused: number;
  loading: number;
  /** Ms the level-up's cards held the run (decision 8): apart from `paused`. */
  picking: number;
  events: { kind: (typeof EVENT_KINDS)[number]; tick: number; data?: Record<string, unknown> }[];
  patch: { base: string; ops: PatchOp[] };
  hash: string;
  /**
   * The save version the batch's copy was taken at (HOR-8125, run.ts post: the page's sync.version as it took it), or
   * null from a page that doesn't say: what a save action of the run changed after it is stale in the copy (keepActed).
   */
  builtOn: number | null;
  /** What failed on the page so far (HOR-8129, run.ts guardFails), or null: a page before it, or what can't be read. */
  guardFails: GuardFails | null;
  next: boolean;
  end: GameEnd | null;
  /** A Terror tier's win's record for its board (HOR-7091, boardRecord.ts): with `end: 'won'` alone. */
  record: Record<string, unknown> | null;
}

/** The most a win's record may hold, as JSON: the old leaderboard's are 6.5-10 KB. */
export const RECORD_MOST = 65_536;

/** The page's guard failures a batch carries (HOR-8129, src/game/online/run.ts): its count, and the first's system and moment. */
export interface GuardFails {
  count: number;
  first: { where: string; act: number; tick: number } | null;
}

/**
 * A batch's guard failures (HOR-8129), or null where it carries none or none that reads: a diagnosis for the owner, so
 * one malformed is dropped, never the batch refused for it (an honest run's batch never waits on it).
 */
export function readGuardFails(v: unknown): GuardFails | null {
  if (!isRecord(v) || !int(v.count, 1, 1_000_000)) return null;
  const f = v.first;
  const first = isRecord(f) && typeof f.where === 'string' && f.where.length > 0 && f.where.length <= 64 && int(f.act, 1, 1000) && int(f.tick, 0, 1e9) ? { where: f.where, act: f.act as number, tick: f.tick as number } : null;
  return { count: v.count as number, first };
}

function readBatch(body: Record<string, unknown>): Batch {
  const { run, n, prev, ticks, count, act, turns, log, sum, check, paused, loading, picking, events, patch, hash, builtOn, guardFails, next, end, record } = body;
  if (!text(run, 17, RUN_ID)) throw bad('run is the run ticket\'s id.');
  if (!int(n, 1, 1_000_000) || !text(prev, 64, /^[0-9a-f]*$/) || !text(hash, 64, /^[0-9a-f]{32}$/)) throw bad('n, prev and hash say which batch this is.');
  if (!int(ticks, 0, 1e9) || !int(count, 0, BATCH_TICKS_MOST) || count > ticks || !int(act, 1, 1000)) throw bad('ticks, count and act place the turns.');
  // A batch of no ticks carries no turns; any other no more than its ticks allow a whole run (HOR-7469).
  if (typeof turns !== 'string' || (count === 0 && turns !== '') || base64Bytes(turns.length) > turnBytesMost(count) || !BASE64.test(turns)) throw bad('turns are the input log\'s bytes, in base64.');
  if (log !== undefined && log !== null && (typeof log !== 'string' || log.length > 16_384)) throw bad("log is the act's header or tail, as JSON.");
  if (!int(sum, 0, 0xffffffff) || !int(paused ?? 0, 0, 1e9) || !int(loading ?? 0, 0, 1e9) || !int(picking ?? 0, 0, 1e9)) throw bad("sum is the world's checksum; paused, loading and picking are ms.");
  if (!Array.isArray(events) || events.length > EVENTS_MOST) throw bad(`events: ${EVENTS_MOST} at most.`);
  const read: Batch['events'] = [];
  for (const e of events) {
    if (!isRecord(e) || !(EVENT_KINDS as readonly unknown[]).includes(e.kind) || !int(e.tick, 0, 1e9)) throw bad('An event is { kind, tick }.');
    if (e.data !== undefined && (!isRecord(e.data) || JSON.stringify(e.data).length > 1024)) throw bad("An event's data is a small record.");
    read.push({ kind: e.kind as Batch['events'][number]['kind'], tick: e.tick, ...(e.data !== undefined && { data: e.data as Record<string, unknown> }) });
  }
  if (!isRecord(patch) || !text(patch.base, 64, /^[0-9a-f]{32}$/) || !Array.isArray(patch.ops) || patch.ops.length > 20_000) throw bad('patch is { base, ops }.');
  for (const op of patch.ops) if (!isRecord(op) || !Array.isArray(op.path) || op.path.length > 12) throw bad('An op is { path, value? }.');
  if (end !== undefined && end !== null && !(GAME_ENDS as readonly unknown[]).includes(end)) throw bad(`end is one of ${GAME_ENDS.join(', ')}.`);
  if (builtOn !== undefined && builtOn !== null && !int(builtOn, 0, 1e12)) throw bad('builtOn is the save version the copy was taken at.');
  if (record !== undefined && record !== null && (end !== 'won' || !isRecord(record) || JSON.stringify(record).length > RECORD_MOST)) throw bad("record is a win's, a record of at most 64 KB.");
  return {
    run,
    n,
    prev,
    ticks,
    count,
    act,
    turns,
    log: (log as string | null | undefined) ?? null,
    sum,
    check: readCheck(check, sum as number),
    paused: (paused as number | undefined) ?? 0,
    loading: (loading as number | undefined) ?? 0,
    picking: (picking as number | undefined) ?? 0,
    events: read,
    patch: { base: patch.base as string, ops: patch.ops as PatchOp[] },
    hash,
    builtOn: (builtOn as number | null | undefined) ?? null,
    guardFails: readGuardFails(guardFails),
    next: next === true,
    end: (end as GameEnd | null | undefined) ?? null,
    record: (record as Record<string, unknown> | null | undefined) ?? null,
  };
}

/** The chain's next link: every batch's place, ticks, checksum, turns and save hash, after the link before it. */
export async function chainLink(prev: string, b: Pick<Batch, 'n' | 'ticks' | 'sum' | 'turns' | 'hash'>) {
  return textHash(`${prev}|${b.n}|${b.ticks}|${b.sum}|${await textHash(b.turns)}|${b.hash}`);
}

/**
 * The time a run stood still, as the pause cap counts it (decision 8): the level-up's cards apart, up to PICK_A_CARD_MS a
 * card the turns closed and one still open (`picks`); what they held past that counts as a pause, with the Esc menu, a
 * hidden page and the character screen (`pause`).
 */
export function pauseCounted(paused: number, picking: number, cards: number) {
  const picks = Math.min(picking, (cards + 1) * PICK_A_CARD_MS);
  return { pause: paused + picking - picks, picks };
}

/** A batch's stop time by kind, as the game claims it or as the server credits it (ms). */
export interface Stops {
  paused: number;
  loading: number;
  picking: number;
}
const NO_STOPS: Stops = { paused: 0, loading: 0, picking: 0 };
/** Each claim's kind of stop, as the game's `stop` command names it (src/game/online/run.ts StopKind). */
const KIND_OF: Record<keyof Stops, StopKind> = { paused: 'pause', loading: 'load', picking: 'pick' };

/**
 * What the server credits of a run's stop time (HOR-7466): `credit`, where the turns showed the run stood; `owed`,
 * claimed where they will show it only later (a stretch under way as a batch was taken).
 */
export interface Stood {
  credit: Stops;
  owed: Stops;
  /**
   * The wall time earlier windows stood that no claim took, carried to the next (HOR-7772), SPARE_MOST_MS at most: an
   * answer late on a slow line, or batches held through a line down and sent together, move real time from one window
   * to the next, never past the silence that would end the run.
   */
  spare?: number;
}

/**
 * The most of a window's unclaimed stood time carried to the next windows: a minute, the silence that ended a run when
 * Softcore's was 60 s (HOR-8536 left it there: a late answer moves a few seconds, and more would let slow motion bank).
 */
export const SPARE_MOST_MS = 60_000;

/** What a batch shows of where the run stood: its ticks, and the `stop` commands in its turns and its act's tail. */
export interface StopsShown {
  count: number;
  /** The wall time since the batch before it came (the run's start for its first), ms: what its window can show stood. */
  window: number;
  end: boolean;
  claims: Stops;
  /** The kinds in its first turn (a stretch ending as the batch began), in any of its turns, and in its act's tail. */
  first: ReadonlySet<StopKind>;
  all: ReadonlySet<StopKind>;
  tail: ReadonlySet<StopKind>;
}

/**
 * A batch's stop time credited only where its turns show the run stood (HOR-7466, the owner's decision 9 Nov: the pause
 * a logged command at its tick, the level-up's cards and an act's load too). The game's claims (`paused`, `loading`,
 * `picking`) were its word alone, and a game playing at half speed claimed the other half as pauses: every tick was
 * played, so the replay saw nothing. The game now writes each stop of its clock into the next turn (src/game/online/
 * run.ts `stop`, the `stop` command; the commands after its last turn into its act's tail at the run's end). So:
 * - a batch whose turns show no stop has its claims credited nowhere: a batch that played every tick claims none;
 * - a kind its turns (or its act's tail) show is credited what it claims;
 * - a stretch under way as a batch is taken (a pause the timer's batch went in, a batch of no ticks, a load) shows only
 *   as it ends, in the first turn after it: its claim is owed till then, credited if that turn shows its kind, dropped
 *   if not. Till it's settled it counts as credited, so an honest long pause never unranks a run while it lasts;
 * - the run's end settles what's owed by its act's tail.
 * - a batch's claims count no further than the wall time its window didn't play (HOR-7772's red team): its `window`
 *   since the batch before it came, less its ticks' time, however many stops its turns show. A `stop` names its kind,
 *   never how long, so one Esc menu anywhere in a batch credited its whole claim, and slow motion over a short clear
 *   claimed its deficit at the end in one batch. Now the time stood is claimed in the window it was lost in, as an honest
 *   page does (its batches go on a wall-clock rhythm, a pause's too). What a window stood and no claim took carries on,
 *   SPARE_MOST_MS at most (`spare`): a slow line's late answer shortens the next window by what it lengthened this one.
 * What isn't credited counts as play time not played: the keep-up check's 5% and 20 s slack absorb an honest run's few
 * ms at a batch's edges. The caps stay the claims' (the pause cap) and the credit's (a card's minute, an act's 30 s).
 */
export function creditStops(was: Stood, b: StopsShown): Stood {
  const credit = { ...was.credit };
  const owed = { ...was.owed };
  // The claims held to the window's unplayed time and what earlier windows left, each kind its share.
  const stood = Math.max(0, b.window - (b.count * 1000) / TICKS_A_SECOND) + (was.spare ?? 0);
  const claimed = b.claims.paused + b.claims.loading + b.claims.picking;
  const share = claimed > stood ? stood / claimed : 1;
  const spare = Math.min(SPARE_MOST_MS, Math.max(0, stood - claimed));
  const settle = (shows: ReadonlySet<StopKind>) => {
    for (const k of Object.keys(owed) as (keyof Stops)[]) {
      if (shows.has(KIND_OF[k])) credit[k] += owed[k];
      owed[k] = 0;
    }
  };
  // What earlier batches left owed: settled by this one's first turn.
  if (b.count > 0) settle(b.first);
  for (const k of Object.keys(credit) as (keyof Stops)[]) {
    const claim = b.claims[k] * share;
    if (claim <= 0) continue;
    if (b.all.has(KIND_OF[k]) || b.tail.has(KIND_OF[k])) credit[k] += claim;
    else owed[k] += claim;
  }
  // The run's end: its act's tail holds the stops after its last turn.
  if (b.end) settle(b.tail);
  return { credit, owed, spare };
}

/** A run's credited stops as kept (`runs.stood`); a run begun before HOR-7466 had all its claims credited so far. */
function stoodOf(run: RunRow): Stood {
  const kept = readJson(run.stood) as Partial<Stood> | null;
  if (kept && kept.credit && kept.owed) {
    return {
      credit: { ...NO_STOPS, ...kept.credit },
      owed: { ...NO_STOPS, ...kept.owed },
      spare: typeof kept.spare === 'number' ? kept.spare : SPARE_MOST_MS,
    };
  }
  if (!run.batches) return { credit: { ...NO_STOPS }, owed: { ...NO_STOPS } };
  return { credit: { paused: run.paused, loading: run.loading, picking: run.picking }, owed: { ...NO_STOPS } };
}

/** The kinds of stop the commands after an act's last tick show (a batch's `log` tail). */
function tailStops(log: string | null): Set<StopKind> {
  const kinds = new Set<StopKind>();
  const tail = (readJson(log) as { tail?: unknown } | null)?.tail;
  if (!Array.isArray(tail)) return kinds;
  for (const c of tail) {
    const kind = stopOf(JSON.stringify(c));
    if (kind) kinds.add(kind);
  }
  return kinds;
}

/** The stops a batch's turns show (turnStats.ts stopsIn); none where they don't read. */
function stopsOfTurns(b: Pick<Batch, 'turns' | 'count'>) {
  if (!b.count || !b.turns) return { first: new Set<StopKind>(), all: new Set<StopKind>() };
  try {
    return stopsIn(Uint8Array.from(atob(b.turns), (c) => c.charCodeAt(0)), b.count);
  } catch {
    return { first: new Set<StopKind>(), all: new Set<StopKind>() };
  }
}

/**
 * A batch's gear signs (HOR-8849): its presses made with the world running (turnStats.ts pressesRunning) and its gear
 * screens opened for a blink (unpressed.ts quickScreens, against its paused time); none where its turns don't read.
 */
function gearSigns(b: Batch): { running: RunningPresses | null; quick: QuickScreens | null } {
  if (!b.turns) return { running: null, quick: null };
  try {
    const bytes = Uint8Array.from(atob(b.turns), (c) => c.charCodeAt(0));
    // Every stop of the batch against its screens (a pause, the level-up's cards, a loading screen): an honest
    // screen opened over the cards or a load only looks slower, never quicker.
    const { running, held } = gearTurns(bytes, b.count);
    return { running, quick: quickOf(held, b.paused + b.picking + b.loading) };
  } catch {
    return { running: null, quick: null };
  }
}

/** The level-up's cards a batch's turns closed (turnStats.ts cardsClosed); none where its turns don't read. */
function cardsIn(b: Pick<Batch, 'turns' | 'count'>): number {
  if (!b.count || !b.turns) return 0;
  try {
    return cardsClosed(Uint8Array.from(atob(b.turns), (c) => c.charCodeAt(0)), b.count);
  } catch {
    // Turns that don't read are the replay's to refuse; no card counts from them.
    return 0;
  }
}

// ——— The runs ———

export class Runs {
  constructor(
    private readonly host: RunHost,
    private readonly mode: Mode,
    private readonly watch: RunWatch | null = null,
  ) {}

  /** The account's rules: D2R's or the classic game's (HOR-4429, RunHost.rules). */
  private rulesNow(): Rules {
    return this.host.rules?.() ?? rules();
  }

  private get sql() {
    return this.host.sql;
  }

  /**
   * Whether this mode's batches are held (HOR-8536): Softcore's, the switch on. Hardcore's are written as they come: a
   * page killed before a death and its object evicted would end the run a gap and the hero alive past the tail rule, and
   * no replay proves a Hardcore run across one; till the page can send the lost batches again itself.
   */
  private get holdsHere(): boolean {
    return !!this.host.holds && (!!this.host.durable || this.mode !== 'hardcore');
  }

  private open(): RunRow | null {
    return this.withHeld(this.sql.exec<RunRow>("SELECT * FROM runs WHERE state = 'open'").toArray()[0] ?? null);
  }

  // ——— Batches held in memory (HOR-8536) ———

  /** The batches held for run `id`, or null. */
  /**
   * The held batches for run `id` where they're apart from what storage's views read (HOR-8536): held in memory. Kept
   * in the open run_log row (`durable`), the views read them already, so a reader adding them would count them twice.
   */
  private heldApart(id: string): Held | null {
    return this.host.durable ? null : this.heldFor(id);
  }

  private heldFor(id: string): Held | null {
    const held = this.host.held?.() ?? null;
    return held && held.run === id ? held : null;
  }

  /** `run`'s row as its batches held in memory left it. */
  private withHeld(run: RunRow | null): RunRow | null {
    const held = run && this.heldFor(run.id);
    return held ? ({ ...run, ...held.row } as RunRow) : run;
  }

  /**
   * Whether the batches run `run` held in memory may have been lost (HOR-8536): it was holding them, this object holds
   * none for it, and it started after the run's last batch written, so the one before it may have held more. Whatever the
   * switch says now (a deploy turning it off finds the runs held before it).
   */
  private lostHeld(run: RunRow): boolean {
    // Kept in storage (`durable`), nothing is lost with the object.
    return !this.host.durable && run.holding === 1 && !this.heldFor(run.id) && (this.host.born ?? 0) > run.last;
  }

  /**
   * The batches held in memory written (HOR-8536), in one transaction: one run_log row with them all, the run's row as
   * the last left it (`holding` as given: 1 while the run plays on holding more), and the save. Nothing held, nothing.
   */
  flush(now: number, holding = 1) {
    const held = this.host.held?.() ?? null;
    if (!held) return;
    // The save with every held patch applied (account.ts loaded), written whole in the same transaction as the patches
    // are dropped (the log row made a plain one): never applied twice, never lost.
    const saved = held.patches.length ? this.host.load(now) : null;
    this.host.transaction(() => {
      this.logRow(held);
      if (held.siege) noteSiege(this.sql, held.run, held.siege, held.siege.level, Number(held.row.last ?? now));
      const row: Record<string, SqlStorageValue> = { ...held.row, holding };
      const cols = Object.keys(row);
      if (cols.length) this.sql.exec(`UPDATE runs SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, ...cols.map((c) => row[c]), held.run);
      if (saved) this.host.writeIn!(saved.save, saved.version, Number(held.row.last ?? now));
    });
    this.host.hold!(null);
  }

  /** The held batches' run_log row written, the next of its run's (inside the flush's or the end's transaction). */
  private logRow(held: Held) {
    const actions = held.actions ?? [];
    const actionItems = held.actionItems ?? [];
    const data = JSON.stringify({ batches: held.batches, items: held.items, events: held.events, stacks: held.stacks, acts: held.acts, actions, actionItems });
    const empty = !held.batches.length && !held.items.length && !held.events.length && !held.stacks.length && !held.acts.length && !actions.length && !actionItems.length;
    // Kept in its own row already (the open chunk, `durable`): made a plain one in place, or gone where it holds nothing.
    if (held.n !== undefined) {
      if (empty) this.sql.exec('DELETE FROM run_log WHERE run = ? AND n = ?', held.run, held.n);
      else this.sql.exec('UPDATE run_log SET data = ? WHERE run = ? AND n = ?', data, held.run, held.n);
      return;
    }
    if (empty) return;
    const n = (this.sql.exec<{ n: number | null }>('SELECT MAX(n) AS n FROM run_log WHERE run = ?', held.run).one().n ?? -1) + 1;
    this.sql.exec('INSERT INTO run_log (run, n, data) VALUES (?, ?, ?)', held.run, n, data);
  }

  /**
   * Run `id`'s held batches with save actions taken during it appended (HOR-8536, account.ts act): each its key, seed
   * and stamp, numbered on from those kept, and the items it changed with the version it made. A copy, to keep in the
   * same transaction as the save the actions made; null where the run's batches aren't kept in its row (the switch off).
   */
  withActions(id: string, now: number, notes: { key: string; seed: number; stamp: number; version: number; changed: readonly string[] }[]): Held | null {
    if (!this.holdsHere || !this.host.durable) return null;
    const kept = this.heldFor(id);
    const held: Held = kept ? structuredClone(kept) : { run: id, since: now, bytes: 0, batches: [], items: [], events: [], stacks: [], acts: [], row: {}, patches: [] };
    let n = this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM actions_all WHERE run = ?', id).one().n;
    held.actions = [...(held.actions ?? []), ...notes.map((x) => ({ n: n++, key: x.key, seed: x.seed, stamp: x.stamp }))];
    const items = new Set((held.actionItems ?? []).map((a) => `${a.version}|${a.id}`));
    held.actionItems = [...(held.actionItems ?? [])];
    for (const x of notes) for (const item of x.changed) if (!items.has(`${x.version}|${item}`)) {
      items.add(`${x.version}|${item}`);
      held.actionItems.push({ version: x.version, id: item });
    }
    return held;
  }

  /** Act `act`'s seed for run `id`: held, or written. */
  private actSeed(id: string, act: number): number {
    const held = this.heldFor(id)?.acts.find((a) => a.act === act);
    if (held) return held.seed;
    // None where it was held and lost with the object (HOR-8536): that run is a gap, and its page never needs it.
    return this.sql.exec<{ seed: number }>('SELECT seed FROM acts_all WHERE run = ? AND act = ? LIMIT 1', id, act).toArray()[0]?.seed ?? 0;
  }

  /**
   * Run `id`'s rows of one kind, from its old table and its own run_log rows alone (HOR-8536): `field` the run_log JSON's
   * list, `cols` the columns read, `where` more of the old table's filter with its bindings. The views read every run's
   * log rows for a run's; a batch reads only its own run's here.
   */
  private runRows<T>(table: string, field: string, cols: string[], where = '', ...bound: SqlStorageValue[]): T[] {
    const json = cols.map((c) => `json_extract(x.value, '$.${c}') AS ${c}`).join(', ');
    const jsonWhere = where.replace(/\b(\w+)\s*=/g, (_m, c: string) => `json_extract(x.value, '$.${c}') =`);
    return this.sql
      .exec<T & Record<string, SqlStorageValue>>(
        `SELECT ${cols.join(', ')} FROM ${table} WHERE run = ?${where ? ` AND ${where}` : ''}
         UNION ALL SELECT ${json} FROM run_log l, json_each(l.data, '$.${field}') x WHERE l.run = ?${where ? ` AND ${jsonWhere}` : ''}`,
        bound[0], ...bound.slice(1), bound[0], ...bound.slice(1),
      )
      .toArray();
  }

  /** The characters of run `id`'s turns kept, its batches' (not a tail's), written and held. */
  private turnsOf(id: string): number {
    const held = this.heldApart(id)?.batches.reduce((n, h) => n + h.turns.length, 0) ?? 0;
    const table = this.sql.exec<{ n: number }>('SELECT COALESCE(SUM(length(turns)), 0) AS n FROM run_turns WHERE run = ? AND tail = 0', id).one().n;
    const logged = this.sql.exec<{ n: number }>("SELECT COALESCE(SUM(length(json_extract(x.value, '$.turns'))), 0) AS n FROM run_log l, json_each(l.data, '$.batches') x WHERE l.run = ?", id).one().n;
    return table + logged + held;
  }

  /** Run `id`'s events of `kind`, written and held. */
  private eventsOf(id: string, kind: string): { tick: number; data: string | null }[] {
    const written = this.runRows<{ tick: number; data: string | null }>('run_events', 'events', ['tick', 'data'], 'kind = ?', id, kind);
    return [...written, ...(this.heldApart(id)?.events.filter((e) => e.kind === kind) ?? [])];
  }

  /** Whether a run is open and its last batch came within the silence (HOR-8536): the alarm then only sets itself again. */
  playing(now: number): boolean {
    const open = this.open();
    return !!open && now - open.last < SILENCE_MS[this.mode];
  }

  /** The run open now, if one is: a save action taken during it is its (a smith's window mid-run). */
  openRun(): string | null {
    return this.open()?.id ?? null;
  }

  private find(id: string): RunRow | null {
    return this.withHeld(this.sql.exec<RunRow>('SELECT * FROM runs WHERE id = ?', id).toArray()[0] ?? null);
  }

  /**
   * The heroes locked by Hardcore's tail rule, by class: since when (`lockedSince`, ms: her run's end), and from when
   * her player may lay her to rest (`restAt`, decision 9), and from when the server settles her run from the batches it
   * holds if no tail has come (`settleAt`, HOR-9228).
   */
  locked(): { cls: string; run: string; reason: string | null; replay: string | null; lockedSince: number; restAt: number; settleAt: number }[] {
    return this.sql.exec<RunRow>('SELECT * FROM runs WHERE locked = 1 ORDER BY started').toArray().map((r) => {
      const since = r.ended ?? r.last;
      return { cls: r.cls, run: r.id, reason: r.reason, replay: r.replay, lockedSince: since, restAt: since + REST_AFTER_MS, settleAt: since + SETTLE_AFTER_MS };
    });
  }

  /** The build run `id` was started on, or null where there's no such run. */
  buildOf(id: unknown): string | null {
    if (typeof id !== 'string' || !RUN_ID.test(id)) return null;
    return this.find(id)?.build ?? null;
  }

  /** What the game asks as a page opens: the run still open, if one is, and the heroes locked. */
  state(now: number) {
    const open = this.open();
    return {
      open: open && { run: open.id, cls: open.cls, kind: open.kind, started: open.started, batches: open.batches, ticks: open.ticks, acts: open.acts, chain: open.chain, quiet: quietOf(this.mode, now - open.last) },
      locked: this.locked(),
      ...(this.mode === 'hardcore' && { settled: this.settledWithout(now) }),
    };
  }

  /**
   * The runs whose hero was settled without her tail (HOR-9228: replays.ts `settleDue`, or a moderator's `free-locked`)
   * in the last LATE_TAIL_MS, alive: a device still holding one's tail sends it (run.ts recoverRuns), and it's replayed
   * all the same, so a death in it stands (replays.ts `lateTail`).
   */
  private settledWithout(now: number): string[] {
    if (this.mode !== 'hardcore' || !tableExists(this.sql, 'replay_jobs')) return [];
    return this.sql
      .exec<{ id: string }>(
        "SELECT id FROM runs WHERE locked = 0 AND replay = 'alive' AND ended > ? AND EXISTS (SELECT 1 FROM replay_jobs j WHERE j.run = runs.id AND j.tail = 1 AND j.state = 'done' AND j.asked IN ('settled', 'freed')) ORDER BY ended DESC LIMIT 8",
        now - LATE_TAIL_MS,
      )
      .toArray()
      .map((r) => r.id);
  }

  /**
   * Whether item `id` is faulted: a batch brought it outside its rolls (HOR-7484), or a refused run claimed it and its
   * replay never made it as claimed (HOR-8171, refused_items). No sale or Forge try takes it.
   */
  /**
   * Whether a refused run's essences wait to be taken back (HOR-8171, refused_cuts 'due': a run was open as it was
   * refused): no Forge try spends any meanwhile (the Forge is the camp's, so an honest page sends none mid-run).
   */
  cutDue(): boolean {
    return this.sql.exec("SELECT 1 FROM refused_cuts WHERE state = 'due' LIMIT 1").toArray().length > 0;
  }

  isFaulted(id: string) {
    // An essence stack whose surplus waits to be taken back (refused_cuts 'due': a run was open as it was refused) too, so
    // a smith's window mid-run buys none of it meanwhile.
    // And a crafted item whose refused run's take-back waits for the open run to end (HOR-8811, craft_takes 'due').
    return (
      this.sql
        .exec(
          "SELECT 1 FROM faulted_items WHERE id = ? UNION ALL SELECT 1 FROM refused_items WHERE id = ? UNION ALL SELECT 1 FROM refused_cuts WHERE id = ? AND state = 'due' UNION ALL SELECT 1 FROM craft_takes WHERE item = ? AND state = 'due' LIMIT 1",
          id,
          id,
          id,
          id,
        )
        .toArray().length > 0
    );
  }

  /**
   * Whether `item` (an item as the save holds it) or a jewel socketed in it is faulted (HOR-8171): a forged jewel set in an
   * item before its run's verdict would leave with it at Charsi's or the Forge.
   */
  faultIn(item: unknown): boolean {
    return [...itemsOf(item).keys()].some((id) => this.isFaulted(id));
  }

  /** A save action of `cls` may not touch a hero the tail rule locks. */
  isLocked(cls: string) {
    return this.sql.exec('SELECT 1 FROM runs WHERE locked = 1 AND cls = ?', cls).toArray().length > 0;
  }

  /** The ticket (the design, section 5.1); a run still open ends on `endOn`'s rules (this one's, but for a first D2R start). */
  async start(body: Record<string, unknown>, build: string, now: number, load = false, endOn: Runs = this): Promise<Ticket | { differs: true; version: number; save: GameSave; hash: string }> {
    const { cls, kind, difficulty, tier, data, version, hash } = body;
    if (!(RUN_KINDS as readonly unknown[]).includes(kind)) throw bad(`kind is one of ${RUN_KINDS.join(', ')}.`);
    if (!this.rulesNow().classes.includes(cls as string)) throw bad('cls is a class.');
    if (!DIFFICULTIES.includes(difficulty as string)) throw bad('difficulty is normal, nightmare or hell.');
    if (tier !== undefined && tier !== null && !int(tier, 1, 10_000)) throw bad('tier is a Terror tier.');
    if (!text(data, 64, /^[0-9a-f]{1,64}$/)) throw bad("data is the game data's hash.");
    if (!int(version, 0, 1e12) || !text(hash, 64, /^[0-9a-f]{32}$/)) throw bad("version and hash are the game's copy of the save.");
    if (body.key !== undefined && !text(body.key, 32, /^[0-9a-z]{8,32}$/)) throw bad("key is the ask's key.");
    const key = (body.key as string | undefined) ?? null;
    // Its integrity note, read as kept and never refused (integrity.ts): an old client's start has none.
    const integrity = integrityText(body.integrity);
    const open = this.open();
    // The same ask again, its answer lost on the way (HOR-7491): the run its first try opened, answered again while it
    // never began (no batch, TICKET_AGAIN_MS at most), from the save it started on.
    const again = !!open && key !== null && open.ask_key === key && open.batches === 0 && now - open.started <= TICKET_AGAIN_MS && open.cls === cls && open.kind === kind && open.difficulty === difficulty && open.tier === ((tier as number | null | undefined) ?? null) && open.build === build && open.data === data;
    if (again) {
      const loaded = this.host.load(now);
      if (version !== loaded.version || hash !== (await saveHash(loaded.save))) return { differs: true, version: loaded.version, save: loaded.save, hash: await saveHash(loaded.save) };
      return this.ticketOf(open);
    }
    // Short runs at most SHORT_RUNS_AN_HOUR an hour (HOR-7772): a flood of them each asked a replay in a proven chain.
    // A run with a last boss's fall doesn't count (the red team's round 3: a fast climber's Terror clears of 50 s, one a
    // minute, were refused at the 61st); a "win" with no fall does, as it ranks nothing. Refused, the wait is till the
    // oldest one counted leaves the hour.
    const short = this.sql
      .exec<{ started: number }>(
        `SELECT started FROM runs WHERE started > ? AND ticks < ? AND NOT EXISTS (SELECT 1 FROM events_all e WHERE e.run = runs.id
           AND e.kind = 'boss' AND json_valid(e.data) AND json_extract(e.data, '$.last') = 1) ORDER BY started`,
        now - 3_600_000,
        SHORT_RUN_TICKS,
      )
      .toArray();
    if (!load && short.length >= SHORT_RUNS_AN_HOUR) {
      const retryAfter = Math.max(1, Math.ceil((short[short.length - SHORT_RUNS_AN_HOUR].started + 3_600_000 - now) / 1000));
      throw new ApiError(429, 'too_many_runs', tooManyRuns(Math.ceil(retryAfter / 60)), { retryAfter });
    }
    // A run still open is a page that went without its end (a reload, a crash): it ends now.
    // `endOn`: an account's first start on D2R data (account.ts) plays on D2R's rules, while its open run is the classic
    // game's, so it ends on the classic rules, here, past this start's own checks (Codex reviews 5 and 6).
    if (open) await endOn.end(open, 'reload', null, now);
    if (this.isLocked(cls as string)) throw new ApiError(423, 'locked', "This hero waits for her last seconds to be checked.", { cls });
    const loaded = this.host.load(now);
    // The run starts from the server's save: a copy that isn't it loads it again first.
    if (version !== loaded.version || hash !== (await saveHash(loaded.save))) return { differs: true, version: loaded.version, save: loaded.save, hash: await saveHash(loaded.save) };
    const t = (tier as number | null | undefined) ?? null;
    const refused = this.rulesNow().mayStart(loaded.save, cls as string, kind as string, difficulty as string, t);
    if (refused) throw new ApiError(409, 'run_refused', "This hero can't start that run.", { why: refused });
    const id = newRunId();
    const seed = this.host.nextSeed();
    const act = this.host.nextSeed();
    const chain = await textHash(`${id}|${seed}|${act}`);
    const held = redraftHeld(this.sql, cls as string) ?? 'null';
    // Its start save (in pieces past one value, pieces.ts) and its row together: a piece refused partway leaves none.
    this.host.transaction(() => {
      this.sql.exec(
        `INSERT INTO runs (id, cls, kind, difficulty, tier, build, data, seed, started, state, ranked, batches, chain, ticks, last, acts, paused, loading, gold, xp, items, start_save, ask_key, load, holding, integrity, redraft_held)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 1, 0, ?, 0, ?, 1, 0, 0, 0, 0, 0, ?, ?, ?, ?, ?, ?)`,
        id, cls as string, kind as string, difficulty as string, t, build, data as string, seed, now, chain, now, storeText(this.sql, `start:${id}`, JSON.stringify(loaded.save)), key, load ? 1 : 0, this.holdsHere ? 1 : 0, integrity, held,
      );
      // Its first act's seed held with its batches where they're held (HOR-8536), written with the first of them.
      if (!this.holdsHere) this.sql.exec('INSERT INTO run_acts (run, act, seed, at) VALUES (?, 1, ?, ?)', id, act, now);
    });
    if (this.holdsHere) {
      const other = this.host.held?.();
      if (other) this.flush(now);
      this.host.hold!({ run: id, since: now, bytes: 0, batches: [], items: [], events: [], stacks: [], acts: [{ act: 1, seed: act, at: now }], row: {}, patches: [] });
    }
    await this.alarm(now);
    return this.ticketOf(this.find(id)!);
  }

  /** A run's ticket, as its start gave it: its time the run's start, its first act's seed. */
  private ticketOf(run: RunRow): Ticket {
    const act = { seed: this.actSeed(run.id, 1) };
    return {
      run: run.id,
      cls: run.cls,
      kind: run.kind as RunKind,
      mode: this.mode,
      difficulty: run.difficulty,
      tier: run.tier,
      seed: run.seed,
      act: { n: 1, seed: act.seed },
      now: run.started,
      build: run.build,
      data: run.data,
      every: BATCH_EVERY_MS[this.mode],
      silence: SILENCE_MS[this.mode],
      pause: PAUSE_MOST_MS,
      chain: run.chain,
    };
  }

  /**
   * A batch (the design, section 5.2), checked; the run ended where a check says so. Held in memory with the run's
   * batches since they were last written (HOR-8536), unless `writeThrough` (an update warned or online shut: a deploy
   * then finds nothing held) or the host holds none: then written at once, as every batch was before.
   */
  /**
   * `pack`: a won run's record kept against a base (HOR-9281, the `pack-stored` dial at 2, recordStore.ts), read by the
   * caller before the batch: nothing in a batch waits on D1 for it. `shapes`: the shipped chunks its record of save
   * actions names (HOR-9710, unpressed.ts shapesOfLogs), read before it the same way.
   */
  async batch(body: Record<string, unknown>, now: number, writeThrough = false, pack = false, shapes: Shapes = new Map()) {
    const b = readBatch(body);
    let run = this.find(b.run);
    if (!run) throw new ApiError(404, 'no_run', 'No such run.');
    if (run.state !== 'open') return this.over(run, now);
    // Save actions its page took from an outside script (HOR-8849, unpressed.ts): noted as the batch arrives, before
    // anything judges it, so a batch refused below is noted too. Never the batch's judge, and nothing for a page with none.
    // And presses on a gear screen made with the world running, no screen holding the run: a script calling the
    // screen's logged wrapper leaves no `unpressed`. And gear screens opened for a blink again and again (a script
    // opening the screen for each press): the batch's stopped time set against the screens its turns held. A note that
    // fails is logged and the batch goes on: these never cost a player a batch.
    try {
      const outside = outsideOf(unpressedOfLog(b.log), shapes);
      if (outside) await this.watch?.noteUnpressed?.(run.id, b.act, outside, now);
      const { running, quick } = gearSigns(b);
      if (running) await this.watch?.notePressedRunning?.(run.id, b.n, b.act, b.ticks - b.count, running, now);
      if (quick) await this.watch?.noteQuickScreens?.(run.id, b.n, b.act, quick, now);
    } catch (error) {
      console.error(`[runs] run ${run.id}'s outside-script notes failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    const loaded = this.host.load(now);
    const serverHash = await saveHash(loaded.save);
    // The page closing (HOR-7090): a batch still on its way as it closed is sent again with keepalive as the run's end
    // (`left`, run.ts leave), and this one may have arrived first. The batch the server already holds, as its chain
    // link proves, ends the run.
    if (b.end === 'left' && b.n === run.batches && b.ticks === run.ticks && (await chainLink(b.prev, b)) === run.chain) {
      const ended = await this.end(run, 'left', null, now);
      return { n: run.batches, chain: run.chain, ticks: run.ticks, ranked: ended.ended.ranked, ...ended };
    }
    const follows = b.n === run.batches + 1 && b.prev === run.chain && b.ticks - b.count === run.ticks;
    // The batches the object before this one held, lost with it (HOR-8536: evicted, a deploy or a restart, while the run
    // was holding them): a batch that doesn't follow the server's last ends the run there (`gap`), on the save as it was
    // last written. Nothing of the page's copy is taken, so a forced gap (silent till its object is evicted, then batches
    // claiming whatever) brings nothing: an honest page loses at most the ordinary progress held (what a crash shouldn't
    // cost is written at once, `keepsAtOnce`), and takes the server's save from the answer (`run_over`, as any run ended
    // under it).
    if (!follows && this.lostHeld(run)) {
      await this.end({ ...run, ranked: 0, why: `the server lost the batches it held after batch ${run.batches}` }, 'gap', null, now);
      return this.over(this.find(run.id)!, now);
    }
    // Not the batch after the last one confirmed (an answer lost on the way, or another copy of the run playing): the
    // game is told where the server stands, and sends again from there.
    if (!follows) {
      throw new ApiError(409, 'behind', 'The server has the run elsewhere: send again from here.', { n: run.batches, chain: run.chain, ticks: run.ticks, act: { n: run.acts, seed: this.actSeed(run.id, run.acts) }, version: loaded.version, hash: serverHash, save: loaded.save });
    }
    if (b.act !== run.acts) throw bad(`These turns are act ${run.acts}'s.`);
    // The run's turns, this batch's with those kept, no more than its ticks allow (HOR-7469, runLimits.ts): padding ends it.
    // Its count kept on its row (HOR-8536), summed once for a run begun before it.
    const turnsSoFar = typeof run.turn_bytes === 'number' ? run.turn_bytes : this.turnsOf(run.id);
    const turnBytes = base64Bytes(turnsSoFar + b.turns.length);
    if (turnBytes > turnBytesMost(b.ticks)) return this.refuse(run, 'refused', `${turnBytes} bytes of turns in ${b.ticks} ticks`, now);
    // A newer build's run (HOR-8255), open as a rollback put this build's Worker back: its batches write what this build
    // can't check (The Siege's record and keys, a craft under way) and must neither take unchecked nor refuse as a fault.
    // It ends here as an update ends a run (`reload`): the hero keeps everything confirmed before this batch, whose turns
    // are kept as the run's tail, so its replay (on its own build's simulation, kept under its commit) settles a Hardcore
    // hero's lock without the device.
    if (this.newerRun(run)) {
      await this.tail({ run: run.id, act: b.act, from: run.ticks, count: b.count, turns: b.turns, log: b.log }, now);
      return this.over(this.find(run.id)!, now);
    }
    // The save's changes start from the server's save: one that doesn't is answered with it, to start again from.
    if (b.patch.base !== serverHash) throw new ApiError(409, 'differs', "The changes don't start from the server's save.", { version: loaded.version, hash: serverHash, save: loaded.save });

    // The save the run started from, and the run as one of The Siege's (HOR-8155): by its ticket, or a CONTINUE's saved run.
    const startSave = readJson(readText(this.sql, `start:${run.id}`, String(run.start_save)));
    const siege = this.rulesNow().siegeRun(isRecord(startSave) ? startSave : null, run.cls, run.kind, run.tier);
    // The clock both ways (the design, section 5.2): game time ahead of real time ends the run; a ranked run keeps up.
    const real = now - run.started;
    const game = (b.ticks * 1000) / TICKS_A_SECOND;
    // The exact ticks with it (HOR-8171): a `?speed=k` page sends ticks in multiples of k, an outside clock any count.
    if (game > real * (1 + AHEAD_SHARE) + AHEAD_SLACK_MS) return this.refuse(run, 'speed', `game time ${Math.round(game / 1000)} s against ${Math.round(real / 1000)} s real; ${b.ticks} ticks, ${b.count} in this batch, paused ${b.paused} ms, loading ${b.loading} ms`, now);
    // The stops as the game claims them: the pause cap, and the pause left the Esc menu shows (decision 8).
    const paused = run.paused + b.paused;
    const loading = run.loading + b.loading;
    const picking = run.picking + b.picking;
    const cards = run.cards + cardsIn(b);
    const stopped = pauseCounted(paused, picking, cards);
    let ranked = run.ranked === 1;
    let why = run.why;
    // What took this batch's ranked run off the board, told to its player as it happens (HOR-9459, the owner's 17 Dec).
    let unranked: UnrankedCause | null = null;
    if (ranked && stopped.pause > PAUSE_MOST_MS) [ranked, why, unranked] = [false, 'paused past the cap', 'paused'];
    // The stops as the server credits them, where the log shows the run stood (HOR-7466, creditStops): what keeps up.
    const marks = stopsOfTurns(b);
    const window = now - (run.batches ? run.last : run.started);
    const stood = creditStops(stoodOf(run), { count: b.count, window, end: b.end !== null, claims: { paused: b.paused, loading: b.loading, picking: b.picking }, ...marks, tail: tailStops(b.log) });
    const credited = { paused: stood.credit.paused + stood.owed.paused, loading: stood.credit.loading + stood.owed.loading, picking: stood.credit.picking + stood.owed.picking };
    const held = pauseCounted(credited.paused, credited.picking, cards);
    const allowed = Math.min(held.pause, PAUSE_MOST_MS) + held.picks + Math.min(credited.loading, run.acts * LOAD_AN_ACT_MS);
    if (ranked && real - game - allowed > (1 - KEEP_UP) * real + KEEP_UP_SLACK_MS) {
      const unseen = Math.round((paused + loading + picking - credited.paused - credited.loading - credited.picking) / 1000);
      const behind = `game time ${Math.round(game / 1000)} s behind ${Math.round(real / 1000)} s real${unseen > 0 ? ` (${unseen} s of stops the log doesn't show)` : ''}`;
      // The Siege ranks by time survived (HOR-8155): a page slower than real time gives its player time to react, so its
      // slow motion ends the run as running ahead does.
      if (siege) return this.refuse(run, 'speed', behind, now);
      [ranked, why, unranked] = [false, behind, 'slow'];
    }

    // The changes a run may make, on the server's save (HOR-7598): only the places a run writes, never another class's
    // records (runPatch.ts forbidden, writeFault; HOR-7484), each as play writes it (runPatch.ts ruleFault, serverRules.ts
    // runWriteFault), no more than the run can find (runFault), and in Hardcore nothing taken off her body and kept
    // (bodyFault: her gear kept past her death).
    const patched = applyPatch(loaded.save, b.patch.ops);
    if (!patched.ok) return this.refuse(run, 'refused', `changes that don't fit the save (${patched.why})`, now);
    let save = patched.save;
    // A save no bigger than its most (HOR-7598): one padded till its writes fail is refused, one already past it isn't grown.
    const bytesOf = (s: unknown) => new TextEncoder().encode(JSON.stringify(s)).length;
    const bytes = bytesOf(save);
    if (bytes > SAVE_MOST && bytes > bytesOf(loaded.save)) return this.refuse(run, 'refused', `a save of ${bytes} bytes`, now);
    // A death in Hardcore, which this batch says: what it took off her dies with her instead (below).
    const died = b.end === 'death' || b.events.some((e) => e.kind === 'death');
    // The Codexes the run found (HOR-7684): one picked up and read between two batches is in no save the server holds.
    const codexes = { start: isRecord(startSave) ? startSave : null, found: this.codexesFound(run.id) + b.events.filter((e) => e.kind === 'codex').length };
    const ownWrites = () => {
      const fault = this.rulesNow().runWriteFault(loaded.save, save, run.cls, codexes);
      // A key or organ set spent with no offer holding it may be the run's own take, its offer rolled away by the tier's
      // end in the same batch (HOR-8460), and a level done this cycle its own uber's fall (HOR-8936): its take is read
      // (its batches' headers) only then, and a CONTINUE's level from the offer under way in its start save. Read for
      // 'pandemonium' alone, 20261204.1 refused every honest uber's fall after the take's batch (4 Dec: 35 runs in 75
      // minutes, `a run can't change pandemoniumDone`), and with no CONTINUE's level every continued one's.
      return fault === 'pandemonium' || fault === 'pandemoniumDone' ? this.rulesNow().runWriteFault(loaded.save, save, run.cls, { ...codexes, take: this.runTake(run, startSave, { act: b.act, ticks: b.count, log: b.log }), continued: run.kind === 'continue' }) : fault;
    };
    const wrote =
      writeFault(loaded.save, save, b.patch.ops, run.cls) ??
      ownWrites() ??
      runFault(startSave, save, { kind: run.kind, acts: run.acts, tier: run.tier, siege: !!siege, started: run.started }) ??
      // The Siege's record (HOR-8155): The Infernal Siege opened by 25 minutes of The Siege, a best no deeper than its clock.
      // A Hardcore death's burial takes her class's record out whole (HOR-8243, meta.ts buryHero), from any run.
      this.rulesNow().siegeFault(loaded.save, save, run.cls, siege, game / 1000, run.acts, died && this.mode === 'hardcore') ??
      // And its saved run's Siege, which a CONTINUE starts from (HOR-8622): its clock held to what the server saw played,
      // its boons to what their picks and its kills can have made, within Charsi's Reroll, Skip and Banish.
      this.rulesNow().savedSiegeFault(loaded.save, save, run.cls, siege, game / 1000, run.acts) ??
      (this.mode === 'hardcore' && !died ? bodyFault(loaded.save, save, run.cls) : null);
    if (wrote) return this.refuse(run, 'refused', `a run can't change ${wrote}`, now, placeLine(loaded.save, save, wrote, run.cls));
    // Every number the checks below read is one (HOR-7484, runPatch.ts numberFault): they count anything else as none,
    // and the game reads `"500"` as 500 (a Terror tier opened, a level on Hardcore's ladder, gold spent at Charsi's). Only
    // a fault this batch brings is refused: a save already holding one isn't the run's doing.
    const numbers = numberFault(save, run.cls);
    if (numbers && numbers !== numberFault(loaded.save, run.cls)) return this.refuse(run, 'refused', `a run can't write ${numbers} that way`, now);
    if (typeof save.gold === 'number' && save.gold < 0) return this.refuse(run, 'refused', "a run can't write gold that way", now);
    const after = await saveHash(save);
    if (after !== b.hash) throw new ApiError(409, 'differs', "The changes don't make the game's copy.", { version: loaded.version, hash: serverHash, save: loaded.save });
    // The batch's stale copies (HOR-8125, runPatch.ts keepActed): what a save action of the run changed in a version after
    // the one its copy was taken at is the server's, never claimed, and the save goes back for the page to take. A page
    // that doesn't say when its copy was taken (a build before this) is taken as it was.
    const keptActed = b.builtOn === null ? [] : keepActed(loaded.save, save, this.watch?.actedSince?.(run.id, b.builtOn) ?? new Set());

    // What the batch gained: no item twice, and the run's gains within what its minutes allow at its depth.
    const gains = gainsOf(loaded.save, save, run.cls);
    if (gains.duplicates.length) return this.refuse(run, 'refused', `an item made twice (${gains.duplicates[0]})`, now);
    // A new item's stack and level within what the game holds and a drop has (HOR-7484, itemCheck.ts addedItemFault).
    for (const item of gains.added) {
      const fault = this.rulesNow().addedItemFault(item);
      if (fault) return this.refuse(run, 'refused', `an item no run makes (${item.id}: ${fault})`, now);
    }
    // An item the save held, moved or its stack grown, never changed (HOR-7090: the camp's actions change items, never a run).
    for (const [k, item] of gains.changed.entries()) {
      const changed = this.rulesNow().itemChange(gains.was[k], item);
      if (changed) return this.refuse(run, 'refused', `an item changed (${item.id}: ${changed})`, now);
    }
    // What only a win opens (HOR-7090, runPatch.ts reachFault): the difficulties past Baal's and the Terror ladder rise
    // with a last boss's fall, this batch's or an earlier one's, and only as far as it takes them.
    const lastBosses = this.lastBosses(run.id) + b.events.filter((e) => e.kind === 'boss' && e.data?.last === true).length;
    const reach = reachFault(loaded.save, save, run.cls, { kind: run.kind, tier: run.tier, difficulty: run.difficulty, lastBosses });
    if (reach) return this.refuse(run, 'refused', `a run can't raise ${reach} that way`, now);
    // A win is Baal's or a tier's boss's (Game.ts endAfterBaal, tierVictory: each after his fall's `boss` event with
    // `last`). One with no such fall in the run ranks nothing (HOR-7484: a Terror "win" ten seconds in ranked first); it
    // isn't refused, as a run continued past the fall may end so.
    // The Siege's blue portal ends a run alive with no last boss (HOR-8155): its place is its depth.
    if (b.end === 'won' && !lastBosses && ranked && !siege) [ranked, why, unranked] = [false, "a win with no last boss's fall", 'boss'];
    // The Codex's and the thief's luck, against the save the run started from (a start save no longer held reads none),
    // one more for each run left with no batch just before it (HOR-8706, twinStarts).
    const luck = luckFault(startSave, save, 1 + this.twinStarts(run));
    if (luck) return this.refuse(run, 'refused', `a run can't raise ${luck} that way`, now);
    // Her best times, which set the level of Charsi's and Akara's wares, and her saved clock, no further than the clock
    // the run started on and its ticks (HOR-7458, runPatch.ts clockFault).
    const clock = clockFault(startSave, save, run.cls, b.ticks);
    if (clock) return this.refuse(run, 'refused', `a run can't raise ${clock} that way`, now);
    const minutes = Math.min(game, real) / 60_000;
    // By the deepest difficulty the run has reached: it goes on past Baal on the same ticket (HOR-7709).
    // A run of The Siege by the deepest tier its clock can have reached (HOR-8155): its tier climbs as it plays.
    // Its gold by the account's deepest tier as the run started, where that's deeper (HOR-8931, HOR-9217, HOR-9725, runLimits.ts goldTier).
    const tier = siege ? this.rulesNow().siegeMostTier(siege, game / 1000, run.acts) : run.tier;
    const most = gainsMost(reachedDifficulty(run.difficulty, lastBosses), tier, minutes, run.acts, goldTier(tier, isRecord(startSave) ? this.rulesNow().deepTier(startSave) : 0));
    const gold = run.gold + Math.max(0, gains.gold);
    const xp = run.xp + Math.max(0, gains.xp);
    const xpAll = (run.xp_all ?? 0) + Math.max(0, this.rulesNow().heroXp(save, run.cls) - this.rulesNow().heroXp(loaded.save, run.cls));
    // Pandemonium's keys and organs found (HOR-7598) are items found, though the save holds them as ids alone.
    const found = pandemoniumGained(loaded.save, save);
    const items = run.items + gains.added.length + gains.stacked + found.length;
    // A Terror tier as the Pit (HOR-8179): one boss pays it all as he falls, and nothing before him. Its gold comes in
    // one pile, which a flood's bound by the minute would refuse at a high Gold Find: his own bound holds it (below).
    // Never a run of The Siege (HOR-8155), whose world carries a tier too: its loot drops all run.
    const pit = !siege && this.pitRun(run, startSave, { act: b.act, ticks: b.count, log: b.log });
    if (gold > most.gold && !pit) return this.refuse(run, 'refused', `${gold} gold in ${minutes.toFixed(1)} minutes`, now);
    if (xpAll > most.xp) return this.refuse(run, 'refused', `${xpAll} experience in ${minutes.toFixed(1)} minutes`, now);
    if (items > most.items) return this.refuse(run, 'refused', `${items} items in ${minutes.toFixed(1)} minutes`, now);
    // Its essences within what its bosses and drops give (HOR-8171, itemCheck.ts essencesMost), before any replay: on 17
    // Nov a run claimed a Burning Essence stack of 99 where its replay made 2, and it was spent at the Forge while the
    // replay waited. Each kind's sum over the whole save, so a stack moved, split or joined counts what it held; a rise
    // in a batch is a find, a fall (dropped, sold mid-run) gives nothing back. Generous: an honest run never meets it.
    const essences = this.essencesFound(run, loaded.save, save);
    // A Terror run's tier, its ticket's: a tier run plays that one alone, the Pit's one boss. Outside Terror only the
    // treasure thief pays any (HOR-8313). Tools of the Trade's (HOR-8111) by its own drops (`kind`). The Siege's bosses
    // drop none (HOR-8155: the Pit is their source); its thieves pay by the deepest tier its clock can have reached.
    // A build before the Pit's tier run (PIT_VERSION): its strays beside any drop too, as that build's bound had them.
    const essencesMost = this.rulesNow().essencesMost(siege ? null : run.tier, pit ? 1 : run.acts, minutes, run.kind, siege ? this.rulesNow().siegeMostTier(siege, game / 1000, run.acts) : null, beforePit(startSave));
    for (const [base, n] of Object.entries(essences.most)) {
      if (pit && !lastBosses && n > 0) return this.refuse(run, 'refused', `${n} ${base} found before the tier's boss fell`, now);
      if (n > (essencesMost[base] ?? 0)) return this.refuse(run, 'refused', `${n} ${base} found in ${minutes.toFixed(1)} minutes, past the ${essencesMost[base] ?? 0} its bosses and drops give`, now);
    }
    // The Pit's loot (rules.ts pitLoot: no quest item, key, Wirt's Leg, the Clone's Annihilus or essence), by id, never
    // one the run started with (put down and picked up again): none before the boss's fall, and after it no more than
    // he pays at the tier (pitItemsMost); its gold none before, and after no more than his pile and chest at the most
    // Gold Find a sheet shows, and his items sold (runLimits.ts pitGoldMost).
    let pitLoot: string[] | null = null;
    if (pit && run.tier !== null) {
      const had = itemsOf(startSave);
      const found = new Set<string>(readJson(run.pit_loot as string | null) as string[] | null ?? []);
      for (const item of gains.added) if (!had.has(item.id) && this.rulesNow().pitLoot(item)) found.add(item.id);
      pitLoot = [...found];
      if (!lastBosses && pitLoot.length) return this.refuse(run, 'refused', `${pitLoot.length} items found before the tier's boss fell`, now);
      if (!lastBosses && gold > 0) return this.refuse(run, 'refused', `${gold} gold found before the tier's boss fell`, now);
      const itemsMost = this.rulesNow().pitItemsMost(run.tier);
      if (pitLoot.length > itemsMost) return this.refuse(run, 'refused', `${pitLoot.length} items from a tier ${run.tier} boss, past the ${itemsMost} he pays`, now);
      const sold = itemsMost + Object.values(essencesMost).reduce((n, v) => n + v, 0);
      const goldMost = pitGoldMost(run.tier, sold);
      if (gold > goldMost) return this.refuse(run, 'refused', `${gold} gold from a tier ${run.tier} boss, past the ${goldMost} he pays`, now);
    }
    // An item outside the game's rolls is kept (a check of ours can be wrong), and the run no longer ranks.
    // Either marks the run `faulted`, which its end queues for a replay (replays.ts ended, HOR-7484): unranked alone, a
    // run ending Save and Exit was never looked at again.
    let faulted = run.faulted === 1;
    for (const item of [...gains.added, ...gains.changed]) {
      // Its words can quote the item (HOR-9113): kept and shown with no control character, as a refusal's why is.
      const said = this.rulesNow().itemFault(item);
      const fault = said && cleanLine(said);
      if (fault) faulted = true;
      // Charsi buys, and the Forge takes, none of them (account.ts act, HOR-7484): kept, unranked, it was sold for its
      // forged price or tempered.
      if (fault) this.sql.exec('INSERT OR REPLACE INTO faulted_items (id, run, why, at) VALUES (?, ?, ?, ?)', item.id, run.id, fault.slice(0, 200), now);
      if (fault && ranked) [ranked, why, unranked] = [false, `an item outside its rolls: ${fault}`, 'item'];
    }
    // Her build outside what play gives (saveCheck.ts heroProblem: a skill past its most, more stat points than her level
    // has), new with this batch: kept, as an item outside its rolls is, and the run no longer ranks (HOR-7090).
    const heroFault = this.rulesNow().heroFault(save, run.cls);
    if (heroFault && heroFault !== this.rulesNow().heroFault(loaded.save, run.cls)) {
      faulted = true;
      if (ranked) [ranked, why, unranked] = [false, `a hero no play makes: ${heroFault}`, 'hero'];
    }

    // Kept: the turns, the events, the save, the chain.
    const chain = await chainLink(run.chain, b);
    const ticks = b.ticks;
    // What its replay must hold as this batch claims it (HOR-7598, runPatch.ts marksOf): the keys and organs found, the
    // Clone called, a Terror offer that's the Moo Moo Farm; none, null.
    const had = new Set(marksOf(loaded.save, run.cls));
    const claimed = marksOf(save, run.cls).filter((m) => !had.has(m));
    // What a batch numbered as this one left (HOR-7725): its first writes kept as the object was reset (a deploy mid-batch;
    // Durable Objects commit at each wait outside storage) while the run's count wasn't moved on. Sent again, it's this
    // batch: the chain says so (n follows the run's last). Kept, its turns' row refused every try (a key taken), and the
    // run ended at its silence.
    // Held in memory with the run's batches since they were last written (HOR-8536), or written at once: an update
    // warned or online shut (`writeThrough`), Hardcore, or the switch off. Written at once, whatever was held goes first.
    // Not where the server changed the copy past the batch's patch (a save action's items kept, `keptActed`): its save
    // is written whole.
    // Kept in storage (`durable`), an update's warning changes nothing: a deploy finds every batch written already.
    // Kept in storage (`durable`), such a batch is held too, its save written whole with it (below).
    const holding = this.holdsHere && (!writeThrough || !!this.host.durable) && (!keptActed.length || !!this.host.durable);
    if (!holding) this.flush(now, 0);
    // Holding begun on a run written through till now (an update's warning over): marked at once, so an object evicted
    // with batches held is known to have held them (`lostHeld`).
    else if (run.holding !== 1 && !this.heldFor(run.id)) this.sql.exec('UPDATE runs SET holding = 1 WHERE id = ?', run.id);
    const turnRow: HeldBatch = {
      n: b.n, act: b.act, from_tick: b.ticks - b.count, ticks: b.count, sum: b.sum, log: b.log, turns: b.turns, at: now, gold: Math.max(0, gains.gold), xp: Math.max(0, gains.xp),
      reach: JSON.stringify(progressOf(save, run.cls)), marks: claimed.length ? JSON.stringify(claimed) : null, checked: b.check ? JSON.stringify(b.check) : null,
    };
    // The page's engine family, from the first header that names one (HOR-8091, engines.ts): never the user agent. And
    // what failed on the page so far (HOR-8129): the latest batch's count, for the owner; nothing judges the run by it.
    // Both written with the run's row below (HOR-8536: each its own UPDATE was a row more a batch).
    const platform = platformOf(b.log);
    if (b.guardFails) await this.watch?.noteGuardFails?.(run.id, b.guardFails, now);
    // The items it brought, with their act: what its replay must make too (replays.ts). Its essence stacks as claimed
    // (HOR-8171): what a refusal reads to tell how many of each its replay made.
    const brought = [...gains.added, ...gains.changed];
    const stacks = brought.filter((item) => item.type === 'essence').map((item) => {
      const { at: _at, ...what } = item;
      return { id: String(item.id), count: typeof item.count === 'number' ? item.count : 1, act: b.act, item: JSON.stringify(what) };
    });
    const events = b.events.map((e) => ({ n: b.n, kind: e.kind, tick: e.tick, data: e.data ? JSON.stringify(e.data) : null, at: now }));
    let version = loaded.version;
    if (b.patch.ops.length) version++;
    // The Siege's best this batch wrote, for its board (HOR-8155, siegeRows.ts): held to the run's clock above (siegeFault).
    // Held with the batch where it's held (HOR-8536), so the board's row never stands past the batches kept. A Hardcore
    // death's batch buries the record it wrote (HOR-8243), so its place comes from its `death` event, held to the same
    // clock (HOR-8621, siegeBoard.ts siegeDeathBest), the hero's level as the batch before left it.
    const buried = died && this.mode === 'hardcore';
    const siegeBest = siege ? (this.rulesNow().siegeBest(loaded.save, save, run.cls) ?? (buried ? this.rulesNow().siegeDeathBest(loaded.save, save, b.events, run.cls, siege, game / 1000, run.acts) : null)) : null;
    const siegeNote = siegeBest ? { ...siegeBest, level: (this.rulesNow().heroStanding(save, run.cls) ?? this.rulesNow().heroStanding(loaded.save, run.cls))?.level ?? 1 } : null;
    const runRow: Record<string, SqlStorageValue> = {
      batches: b.n, chain, ticks, last: now, paused, loading, picking, cards, stood: JSON.stringify(stood), gold, xp, xp_all: xpAll, items, ranked: ranked ? 1 : 0, why, faulted: faulted ? 1 : 0,
      turn_bytes: turnsSoFar + b.turns.length,
      essences: Object.keys(essences.net).length ? JSON.stringify(essences) : null,
      pit_loot: pitLoot?.length ? JSON.stringify(pitLoot) : null,
    };
    if (holding) {
      // Another run's batches still held (none should be: one run is open at a time) are written first.
      const other = this.host.held?.();
      if (other && other.run !== run.id) this.flush(now);
      // A copy, changed and then kept whole (`hold`): what's kept is never half of a batch.
      const kept = this.heldFor(run.id);
      const held: Held = kept ? structuredClone(kept) : { run: run.id, since: now, bytes: 0, batches: [], items: [], events: [], stacks: [], acts: [], row: {}, patches: [] };
      // What a batch numbered as this one left written before (HOR-7725: its first writes kept as the object was reset
      // mid-batch, before batches were held): gone, as its own rows replace them. None, nothing written.
      this.sql.exec('DELETE FROM run_events WHERE run = ? AND n = ?', run.id, b.n);
      this.sql.exec('DELETE FROM run_turns WHERE run = ? AND tail = 0 AND n = ?', run.id, b.n);
      held.batches = [...held.batches.filter((h) => h.n !== b.n), turnRow];
      held.events = [...held.events.filter((e) => e.n !== b.n), ...events];
      // The run's claims so far, read once a batch where it brings any (HOR-8536: a look a claim read every row of the
      // run's log each time), the row's own among them.
      // Kept in the row (`claimKeys`), read of the run's once a row where it isn't.
      held.claimKeys ??= this.runRows<{ id: string; hash: string }>('run_items', 'items', ['id', 'hash'], '', run.id).map((c) => `${c.id}|${c.hash}`);
      const claims = new Set(held.claimKeys);
      for (const c of held.items) claims.add(`${c.id}|${c.hash}`);
      for (const item of brought) {
        if (typeof item.id !== 'string') continue;
        const hash = await claimHash(item);
        if (claims.has(`${item.id}|${hash}`)) continue;
        claims.add(`${item.id}|${hash}`);
        held.claimKeys.push(`${item.id}|${hash}`);
        held.items.push({ act: b.act, id: item.id, hash, rarity: typeof item.rarity === 'string' ? item.rarity : null });
      }
      if (stacks.length) held.stackKeys ??= this.runRows<{ id: string; count: number }>('claimed_stacks', 'stacks', ['id', 'count'], '', run.id).map((c) => `${c.id}|${c.count}`);
      const claimed = new Set(held.stackKeys ?? []);
      for (const c of held.stacks) claimed.add(`${c.id}|${c.count}`);
      for (const stack of stacks) {
        if (claimed.has(`${stack.id}|${stack.count}`)) continue;
        claimed.add(`${stack.id}|${stack.count}`);
        held.stackKeys?.push(`${stack.id}|${stack.count}`);
        held.stacks.push(stack);
      }
      held.row = { ...held.row, ...runRow, ...(platform && held.row.platform == null && run.platform == null && { platform }), ...(b.guardFails && { guard_fails: JSON.stringify(b.guardFails) }) };
      // The batch's own patch, which made `save` from the save it was checked on (applyPatch, nothing changed after it);
      // where the server changed the copy past it (`keptActed`), none: the save is written whole with the row instead.
      if (b.patch.ops.length && !keptActed.length) held.patches.push({ version, ops: b.patch.ops });
      if (siegeNote) held.siege = siegeNote;
      // The batch's whole row as it's kept (its turns and log, and its reach, check and marks), and its patch: counted by
      // its turns and log alone, a run of batches with few ticks (a hand left up, the page held) grew the held row past
      // the 2 MB a row takes, with `bytes` still near nothing, and every batch after was refused (SQLITE_TOOBIG).
      held.bytes += JSON.stringify(turnRow).length + (b.patch.ops.length ? JSON.stringify(b.patch.ops).length : 0);
      if (keptActed.length) {
        // One transaction: the save as the server made it, at its version (no held patch past it), and the row.
        this.host.transaction(() => {
          this.host.writeIn!(save, version, now);
          this.host.hold!(held);
        });
      } else this.host.hold!(held);
    } else {
      this.sql.exec('DELETE FROM run_events WHERE run = ? AND n = ?', run.id, b.n);
      this.sql.exec(
        'INSERT OR REPLACE INTO run_turns (run, n, tail, act, from_tick, ticks, sum, log, turns, at, gold, xp, reach, marks, checked) VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        run.id, turnRow.n, turnRow.act, turnRow.from_tick, turnRow.ticks, turnRow.sum, turnRow.log, turnRow.turns, turnRow.at, turnRow.gold, turnRow.xp, turnRow.reach, turnRow.marks, turnRow.checked,
      );
      await this.watch?.noteItems(run.id, b.act, brought);
      for (const st of stacks) this.sql.exec('INSERT OR IGNORE INTO claimed_stacks (run, id, count, act, item) VALUES (?, ?, ?, ?, ?)', run.id, st.id, st.count, st.act, st.item);
      for (const e of events) this.sql.exec('INSERT INTO run_events (run, n, kind, tick, data, at) VALUES (?, ?, ?, ?, ?, ?)', run.id, e.n, e.kind, e.tick, e.data, e.at);
      if (b.patch.ops.length) this.host.write(save, version, now);
      if (siegeNote) noteSiege(this.sql, run.id, siegeNote, siegeNote.level, now);
      const row: Record<string, SqlStorageValue> = { ...runRow, holding: 0 };
      const cols = Object.keys(row);
      this.sql.exec(
        `UPDATE runs SET ${cols.map((c) => `${c} = ?`).join(', ')}, platform = COALESCE(platform, ?), guard_fails = COALESCE(?, guard_fails) WHERE id = ?`,
        ...cols.map((c) => row[c]), platform, b.guardFails ? JSON.stringify(b.guardFails) : null, run.id,
      );
    }
    // `pauseLeft`: the pause a ranked run may still take (ms), as of this batch, for the Esc menu (decision 8).
    const answer: Record<string, unknown> = { n: b.n, chain, ticks, version, hash: after, ranked, pauseLeft: Math.max(0, PAUSE_MOST_MS - stopped.pause) };
    // `unranked`: the rule that took a ranked run off the board (HOR-9459), on every batch's answer since, so a page
    // whose answer to that batch was lost (a resend answered `behind`) still hears it; the game says it once, as its
    // own `ranked` goes false. One player's deep clears fell behind real time and stopped ranking with nothing on
    // screen, and the player wrote in to say the board was stuck.
    const cause = unranked ?? (ranked ? null : unrankedOf(why));
    if (cause) answer.unranked = cause;
    if (keptActed.length) Object.assign(answer, { hash: await saveHash(save), save });
    // A death in Hardcore is written at once: buried with the batch that says it, where the game's changes didn't, and
    // her body as the save before it held it (HOR-7598: a death batch that moved her gear to the stash kept it).
    // Written before her burial (HOR-8536): the ladder reads the run's row as it stands.
    if (died && this.mode === 'hardcore') this.flush(now, 1);
    if (died && this.mode === 'hardcore') await this.watch?.beforeBurial(run.id, save, now);
    const dropped = died && this.mode === 'hardcore' ? dropMoved(loaded.save, save, run.cls).length : 0;
    if (died && this.mode === 'hardcore' && (this.rulesNow().bury(save, run.cls) || dropped)) {
      this.host.write(save, ++version, now);
      Object.assign(answer, { version, hash: await saveHash(save), save });
    }
    // A Terror tier's win: its record for the board, read against the save the server now holds (boardRecord.ts). One
    // that isn't a record keeps none, and the run places on no board; one at fault is kept, shown to its player alone.
    // An Uber level's or Uber Tristram's win keeps none, as the server tells it from the start save and the offer the run
    // took, whatever the record says (HOR-7815, the owner's 12 Nov: they go on no board); the run keeps all it gave.
    if (b.end === 'won' && b.record && run.tier !== null && !siege && !this.uberRun(run, startSave)) {
      // Timed to the tier's boss's fall (HOR-7926), as the game's tier clock and best time stop there (Game.ts bossFell):
      // the whole run's ticks put a player's clears at 641 to 4,379 s for the time he stood on beside his loot. The fall's
      // tick is held to its replay's (replayJob.ts judge, "a last boss's fall the replay never had").
      const fell = this.lastBossTick(run.id);
      const read = this.rulesNow().boardRecord(save, b.record, { cls: run.cls, tier: run.tier, seconds: Math.min(ticks, fell ?? ticks) / TICKS_A_SECOND }, now);
      if (read && !uberAct(read.record.act)) {
        // Kept against a base record of her class where the `pack-stored` dial says (HOR-9281, recordStore.ts): every
        // reader takes either.
        const json = JSON.stringify(read.record);
        const stored = pack ? storeRecord(this.sql, run.cls, run.id, json, now) : json;
        this.sql.exec('INSERT OR REPLACE INTO run_records (run, record, fault, at) VALUES (?, ?, ?, ?)', run.id, stored, read.fault, now);
      }
    }
    if (b.end) {
      const ended = await this.end({ ...run, batches: b.n, chain, ticks, last: now, paused, loading, picking, cards, gold, xp, items, ranked: ranked ? 1 : 0, why }, b.end, null, now);
      return { ...answer, ...ended };
    }
    // The next act's seed, only now (the design, section 5.1): its carried state is the save just checked against the game's.
    if (b.next) {
      const n = run.acts + 1;
      const seed = this.host.nextSeed();
      const kept = holding ? this.heldFor(run.id) : null;
      const held = kept ? structuredClone(kept) : null;
      if (held) {
        held.acts.push({ act: n, seed, at: now });
        held.row.acts = n;
        this.host.hold!(held);
      } else {
        this.sql.exec('INSERT INTO run_acts (run, act, seed, at) VALUES (?, ?, ?, ?)', run.id, n, seed, now);
        this.sql.exec('UPDATE runs SET acts = ? WHERE id = ?', n, run.id);
      }
      answer.next = { n, seed };
    }
    // Written once the first held is HOLD_MS old (HOR-8536), and at once what a crash shouldn't cost (`keepsAtOnce`): an
    // item rare or better, a charm, a jewel or a rune, a key or organ, a Codex, a last boss's fall; and the turns held
    // past HOLD_BYTES_MOST. Gold, experience and normal or magic items wait.
    const holdingNow = holding ? this.heldFor(run.id) : null;
    // Kept in storage (`durable`), only its size bounds it.
    const atOnce = !this.host.durable && (now - (holdingNow?.since ?? now) >= HOLD_MS || claimed.length > 0 || gains.added.some((i) => keepsAtOnce(i as { rarity?: unknown; type?: unknown })) || b.events.some((e) => e.kind === 'codex' || (e.kind === 'boss' && e.data?.last === true)));
    if (holdingNow && (holdingNow.bytes >= HOLD_BYTES_MOST || atOnce)) this.flush(now, 1);
    // Left where it's set sooner (HOR-8536): it fires, writes what's held, finds the run not yet silent, and sets itself
    // again (`silence`).
    await this.alarm(now, 0, true);
    return answer;
  }

  /**
   * Whether `run` plays an Uber level or Uber Tristram (HOR-7815), as its replay will take it: CONTINUE of a saved tier
   * run, the offer under way in its start save; a Terror offer, the one its act headers name (Game.ts beginActLog's
   * `online.offer`), else the start save's offer in the act its first tick played (tools/replay/start.ts waypointStart),
   * taken on its start save with its run seed as the game takes it (serverRules.ts uberRun). From the batches kept, this
   * one's among them.
   */
  /**
   * The runs started in the TWIN_STARTS_MS before `run` that never sent a batch (HOR-8706): a start pressed again while
   * its ticket was asked (Game.ts withTicket) asked a second from the same save, and the page played both, the first
   * till the second's answer came: each counted its run in the Codex's and the thief's luck (Game.ts reset, rollThief),
   * so the second's first batch stood two past its start save. As many as an honest page can have counted, no more.
   */
  private twinStarts(run: RunRow): number {
    return this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM runs WHERE id != ? AND batches = 0 AND started <= ? AND started >= ?', run.id, run.started, run.started - TWIN_STARTS_MS).one().n;
  }

  private uberRun(run: RunRow, startSave: unknown): boolean {
    if (run.tier === null || !isRecord(startSave)) return false;
    if (run.kind === 'continue') return this.rulesNow().uberRun(startSave, run.cls, null);
    const take = this.runTake(run, startSave);
    return !!take && this.rulesNow().uberRun(startSave, run.cls, take);
  }

  /**
   * Whether `run` plays a Terror tier as the Pit (HOR-8179, rules.ts pitRun): REPLAY TERROR N's tier, or the offer it
   * took (or CONTINUE's offer under way) that's neither the Cow tier, an Uber level nor Uber Tristram, told as uberRun
   * tells it. False where it can't be told: the run keeps the bounds every run has. `now`: the batch being taken, whose
   * header may be the first (runTake).
   */
  private pitRun(run: RunRow, startSave: unknown, now?: { act: number; ticks: number; log: string | null }): boolean {
    if (run.tier === null || !isRecord(startSave)) return false;
    // The Pit's switch off (HOR-8852, pit.ts PIT): no tier run is the Pit, REPLAY TERROR N's neither. Asked first: the
    // replay's branch below answered before the switch did, and 20261130.3's replays, dropping loot all run, were refused
    // at their first batch (30 Nov night, 178 runs).
    if (!this.rulesNow().pitOn()) return false;
    // A build before the Pit's played it (PIT_VERSION): loot all run, held to the bounds every run has.
    if (beforePit(startSave)) return false;
    if (run.kind === 'replay') return true;
    if (run.kind === 'continue') return this.rulesNow().pitRun(startSave, run.cls, null);
    const take = this.runTake(run, startSave, now);
    return !!take && this.rulesNow().pitRun(startSave, run.cls, take);
  }

  /**
   * The offer a Terror run took on its start save (HOR-8460; uberRun's): the one its act headers name, else the start
   * save's offer in the act its first tick played, with its run seed; null for any other run. `now`: the batch being
   * taken, whose header may be the first.
   */
  private runTake(run: RunRow, startSave: unknown, now?: { act: number; ticks: number; log: string | null }): { offer: number; seed: number; legacy: boolean } | null {
    if (run.tier === null || !isRecord(startSave) || run.kind !== 'terror') return null;
    // Written, and held apart from the views where it is (HOR-8536); and the batch being taken (`now`), not written yet.
    const held = this.heldApart(run.id);
    const batches = [...this.sql.exec<{ n: number; act: number; ticks: number; log: string | null }>('SELECT n, act, ticks, log FROM turns_all WHERE run = ? AND tail = 0 ORDER BY n', run.id).toArray(), ...(held?.batches ?? []), ...(now ? [now] : [])];
    const headers = new Map<number, unknown>();
    for (const b of batches) {
      const header = (readJson(b.log) as { header?: unknown } | null)?.header;
      if (header && !headers.has(b.act)) headers.set(b.act, header);
    }
    const job = {
      acts: [...this.sql.exec<{ act: number }>('SELECT act FROM acts_all WHERE run = ? ORDER BY act', run.id).toArray(), ...(held?.acts ?? [])].map((a) => ({ n: a.act, header: headers.get(a.act) ?? null })),
      batches: batches.map((b) => ({ act: b.act, count: b.ticks })),
    };
    let offer = offerNamed(job);
    if (offer === null) {
      const act = playedIn(job);
      const terror = startSave.terror;
      const record = isRecord(terror) ? terror[run.cls] : undefined;
      const offers = isRecord(record) && Array.isArray(record.offers) ? (record.offers as unknown[]) : [];
      offer = Math.max(0, offers.findIndex((o) => isRecord(o) && o.tier === run.tier && (act === null || o.act === act)));
    }
    // A header from a build before HOR-8160 names the offer that build turned into a set's uber (legacyOffer).
    return { offer, seed: run.seed, legacy: legacyOffer(job) };
  }

  /**
   * The essences run `run` has found with this batch, by kind (HOR-8171): `net`, the sum of every batch's change from the
   * server's save to its own (runPatch.ts essencesIn: every stack in the save, wherever it lies), and `most`, the most it
   * has stood at, what the run found. A stack dropped and picked up again finds nothing (the red team: counted as a rise
   * each batch, an honest re-pickup was refused). What a save action changed between batches (a smith's window mid-run)
   * is the server's save already, never the run's.
   */
  private essencesFound(run: RunRow, before: GameSave, after: GameSave): { net: Record<string, number>; most: Record<string, number> } {
    const kept = readJson(run.essences);
    const read = (v: unknown, least: number) => {
      const out: Record<string, number> = {};
      if (isRecord(v)) for (const [base, n] of Object.entries(v)) if (int(n, least, 1e9)) out[base] = n as number;
      return out;
    };
    const net = read(isRecord(kept) ? kept.net : null, -1e9);
    const most = read(isRecord(kept) ? kept.most : null, 0);
    const was = essencesIn(before);
    const now = essencesIn(after);
    for (const base of new Set([...Object.keys(was), ...Object.keys(now)])) {
      const change = (now[base] ?? 0) - (was[base] ?? 0);
      if (!change) continue;
      net[base] = (net[base] ?? 0) + change;
      if (net[base] > (most[base] ?? 0)) most[base] = net[base];
    }
    return { net, most };
  }

  /**
   * Whether `run` is a newer build's (HOR-8255): a kind this build doesn't start, or started from a save whose version is
   * past the one its rules write (meta.ts SAVE_VERSION). The endgame's Worker raised it to 20 (HOR-8244), so every run
   * it opened is one to the build before it.
   */
  private newerRun(run: RunRow): boolean {
    if (!(RUN_KINDS as readonly string[]).includes(run.kind)) return true;
    const start = readJson(readText(this.sql, `start:${run.id}`, String(run.start_save)));
    return isRecord(start) && typeof start.version === 'number' && start.version > this.rulesNow().version;
  }

  /** The Horadric Codexes run `id` has found in the batches kept so far (its 'codex' events, HOR-7684). */
  private codexesFound(id: string): number {
    return this.eventsOf(id, 'codex').length;
  }

  /** The tick run `id`'s last boss fell at (its latest 'boss' event with `last`), or null where none has. */
  private lastBossTick(id: string): number | null {
    let tick: number | null = null;
    for (const e of this.eventsOf(id, 'boss')) {
      try {
        if (e.data !== null && (JSON.parse(e.data) as { last?: unknown }).last === true && Number.isFinite(e.tick)) tick = Math.max(tick ?? 0, e.tick);
      } catch {
        // Not a fall the game wrote.
      }
    }
    return tick;
  }

  /** The last bosses run `id` has felled in the batches kept so far (its 'boss' events with `last`). */
  private lastBosses(id: string): number {
    return this.eventsOf(id, 'boss')
      .filter((e) => {
        try {
          return e.data !== null && (JSON.parse(e.data) as { last?: unknown }).last === true;
        } catch {
          return false;
        }
      }).length;
  }

  /** The run ends by a check's refusal: the batch isn't kept, the hero keeps what was confirmed. */
  private async refuse(run: RunRow, reason: 'speed' | 'refused', said: string, now: number, saidMore?: string) {
    // Its why can quote the batch (an item's id, a temper's key: a modified client's to write), so it's kept and logged
    // with no control character in it (HOR-9113): a line feed forged a line in the box's journal, an escape code moved
    // the owner's terminal as `online-mod rechain` printed it.
    const why = cleanLine(said);
    const detail = saidMore === undefined ? undefined : cleanLine(saidMore);
    // In the log as it's refused (HOR-8460): its `why` was the account object's alone, which live's export can't read, and
    // 92 runs on 28 accounts were refused at a batch in a day (22 Nov) with nobody able to say why.
    console.warn(`[runs] ${reason} ${this.mode} run ${run.id} of ${this.host.account ?? 'an account'} (${run.cls}, ${run.kind}${run.tier !== null ? ` T${run.tier}` : ''}, batch ${run.batches + 1}): ${why}${detail ? `; ${detail}` : ''}`);
    await this.end({ ...run, why }, reason, null, now);
    return this.over(this.find(run.id)!, now);
  }

  /** A closed run's answer: 409 run_over, how it ended, and the save as it stands. */
  private over(run: RunRow, now: number): never {
    const { version, save } = this.host.load(now);
    const ended = { reason: run.reason, ranked: run.ranked === 1, ...(run.locked === 1 && { locked: true }), ...(run.replay && { replay: run.replay }) };
    throw new ApiError(409, 'run_over', 'This run is over.', { ended, version, save });
  }

  /**
   * The run ends (`reason`), on the save as it stands: a Hardcore death buried if the game didn't, Charsi's wares rolled
   * with the server's seed, the run no longer under way; ranked only for a death or a win that kept every check.
   */
  async end(run: RunRow, reason: RunEnd, tail: null | true, now: number) {
    this.host.step?.('end');
    const { version, save } = this.host.load(now);
    const minutes = Math.min((run.ticks * 1000) / TICKS_A_SECOND, now - run.started) / 60_000;
    // Batches the object before this one held, lost with it (HOR-8536, `lostHeld`): the run can't be replayed, so it's
    // marked a gap, never ranked, never refused, and locks no one.
    const lost = run.gapped !== 1 && this.lostHeld(run);
    const gapped = run.gapped === 1 || lost;
    const ranked = run.ranked === 1 && !gapped && (reason === 'death' || reason === 'won');
    // Hardcore's tail rule: a run that ended with nobody saying how, or that the server ended at a batch (HOR-7603), locks
    // its hero until its last seconds are replayed. Not a gap's: no replay plays it.
    const locked = this.mode === 'hardcore' && TAILED.includes(reason) && !gapped;
    const replay = locked ? (tail ? 'tail' : 'waiting') : ranked ? 'queued' : null;
    const stamp = now;
    // A craft run's end says whether The Smith fell (HOR-8624): its end won, with a last boss's fall in it.
    const smith = run.kind === 'craft' && reason === 'won' && this.lastBosses(run.id) > 0;
    const restocked = this.rulesNow().endRun(save, run.cls, run.difficulty, minutes, this.host.nextSeed(), stamp, { kind: run.kind, won: smith, started: run.started });
    // Junk loot (HOR-8420): a marked account's run keeps nothing better than magic, nor its gold, whatever ended it. Here,
    // where every end writes the save the game then takes as its copy (run.ts finished), never mid-run.
    const ended = this.watch?.junkLoot?.() ? this.junked(run, restocked) : restocked;
    // One transaction (HOR-8536): the batches held in memory (one run_log row), the save, and the run's row, the held
    // row's columns in it, each written once.
    const held = this.heldFor(run.id);
    const row: Record<string, SqlStorageValue> = {
      ...(held?.row ?? {}),
      state: 'ended', ended: now, reason, ranked: ranked ? 1 : 0, why: lost ? `${run.why ? `${run.why}; ` : ''}the server lost batches it held` : run.why,
      batches: run.batches, chain: run.chain, ticks: run.ticks, last: run.last, paused: run.paused, loading: run.loading, picking: run.picking, cards: run.cards, gold: run.gold, xp: run.xp, items: run.items,
      locked: locked ? 1 : 0, replay, settled: 0, holding: 0, ...(gapped && { gapped: 1 }),
    };
    this.host.transaction(() => {
      if (held) this.logRow(held);
      if (held?.siege) noteSiege(this.sql, run.id, held.siege, held.siege.level, now);
      if (this.host.writeIn) this.host.writeIn(ended, version + 1, now);
      else this.host.write(ended, version + 1, now);
      const cols = Object.keys(row);
      this.sql.exec(`UPDATE runs SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, ...cols.map((c) => row[c]), run.id);
    });
    if (held) this.host.hold!(null);
    if (lost) await this.watch?.gapped?.(run.id, 'the server lost batches it held as the run ended', now);
    if (locked) await this.watch?.locked?.(run.id, `${run.cls} locked: ended ${reason} after ${run.batches} batches, ${tail ? 'her tail with it' : 'no tail yet'}`, now);
    this.host.step?.('settle');
    // Its statistics, what of it is replayed, and its logs out to R2 (replays.ts, HOR-7090); then its row on the boards.
    // Cut short (D1, R2 or the queue failing), the run's end stands and the rest is finished later (HOR-7484): the run
    // stays unsettled, and the alarm comes in a minute.
    await this.settle(run.id, reason, now);
    // A refused run's essences taken back (or given back) now that none is open (HOR-8171), and a refused craft's item
    // (HOR-8811): the answer carries the save after.
    if (this.watch?.cutsDue && this.sql.exec("SELECT 1 FROM refused_cuts WHERE state IN ('due', 'back-due') UNION ALL SELECT 1 FROM craft_takes WHERE state IN ('due', 'back-due') LIMIT 1").toArray().length) {
      await this.watch.cutsDue(now).catch((error: unknown) => console.warn(`[runs] a refused run's essences left for later: ${error instanceof Error ? error.message : String(error)}`));
      const after = this.host.load(now);
      return { ended: { reason, ranked, ...(locked && { locked: true }), ...(replay && { replay }) }, version: after.version, hash: await saveHash(after.save), save: after.save };
    }
    return { ended: { reason, ranked, ...(locked && { locked: true }), ...(replay && { replay }) }, version: version + 1, hash: await saveHash(ended), save: ended };
  }

  /**
   * A junk-loot account's run as it ends (HOR-8420, junkLoot.ts junkRun): what it brought that's better than magic taken
   * out of `save`, its essences and gold held to its start save's, and what was taken counted on the run (`junked`).
   * Anything that goes wrong leaves the end as it was: a run's end never fails for it.
   */
  private junked(run: RunRow, save: GameSave): GameSave {
    try {
      const start = readJson(readText(this.sql, `start:${run.id}`, String(run.start_save)));
      if (!isRecord(start)) return save;
      const taken = junkRun(start, save);
      if (!taken.items.length && !Object.keys(taken.essences).length && !taken.gold) return save;
      const kinds: Record<string, number> = {};
      for (const item of taken.items) {
        const kind = item.type === 'jewel' || item.type === 'charm' ? String(item.type) : String(item.rarity);
        kinds[kind] = (kinds[kind] ?? 0) + 1;
      }
      this.sql.exec('UPDATE runs SET junked = ? WHERE id = ?', JSON.stringify({ items: kinds, essences: taken.essences, gold: taken.gold }), run.id);
      console.log(`[junk] run ${run.id}: ${taken.items.length} item(s), ${Object.values(taken.essences).reduce((a, b) => a + b, 0)} essence(s) and ${taken.gold} gold taken`);
      return taken.save;
    } catch (error) {
      console.error(`[junk] run ${run.id} left as it ended: ${error instanceof Error ? error.message : String(error)}`);
      return save;
    }
  }

  /** The game ends a run it finds open as its page opens again (a reload): Hardcore's hero waits for her tail. */
  async endOpen(body: Record<string, unknown>, now: number) {
    if (!text(body.run, 17, RUN_ID)) throw bad("run is the run ticket's id.");
    const run = this.find(body.run as string);
    if (!run) throw new ApiError(404, 'no_run', 'No such run.');
    if (run.state !== 'open') return this.over(run, now);
    return this.end(run, 'reload', null, now);
  }

  /**
   * Hardcore's tail (the design, section 5.4): the turns since the last batch, kept on the device, for a run that ended
   * by silence or a reload, or that's still open as the page opens again (it ends now). Stored for its replay, which
   * decides whether she died; her hero stays locked till then (replays.ts). Softcore's is kept the same way, locking nothing.
   */
  async tail(body: Record<string, unknown>, now: number) {
    const { run: id, act, from, count, turns, log } = body;
    if (!text(id, 17, RUN_ID)) throw bad("run is the run ticket's id.");
    if (!int(act, 1, 1000) || !int(from, 0, 1e9) || !int(count, 0, BATCH_TICKS_MOST)) throw bad('act, from and count place the turns.');
    if (typeof turns !== 'string' || !BASE64.test(turns)) throw bad("turns are the input log's bytes, in base64.");
    if (log !== undefined && log !== null && (typeof log !== 'string' || log.length > 16_384)) throw bad("log is the act's header or tail, as JSON.");
    let run = this.find(id as string);
    if (!run) throw new ApiError(404, 'no_run', 'No such run.');
    // A tail that starts before the run's last batch (that batch kept, its answer lost on the way, so the device's tail
    // still holds its ticks) is answered where the server stands, before anything ends, and the game sends it again
    // past them (run.ts tailFrom). HOR-7484: the run was ended first, then answered `behind`, and the game threw the
    // tail away: the hero locked for good for a batch the server had.
    const kept = this.sql.exec('SELECT 1 FROM run_turns WHERE run = ? AND tail = 1', run.id).toArray().length > 0;
    if ((from as number) < run.ticks && !kept && !(run.replay === 'died' && !run.locked)) {
      throw new ApiError(409, 'behind', 'The tail starts before the run\'s last batch: send it again from there.', { ticks: run.ticks, act: run.acts, trim: true });
    }
    // Its turns held to the run's room as a batch's are (HOR-7469), once it follows the last batch (one that starts
    // before it is trimmed first, above): the run's turns so far and the tail's together, no more than the run's ticks
    // and the tail's allow. HOR-9443: held to its own ticks alone, a tail carrying the turn a held screen piled up, which
    // the run had room for, was refused for good and its hero locked a day.
    const turnsSoFar = typeof run.turn_bytes === 'number' ? run.turn_bytes : this.turnsOf(run.id);
    if (base64Bytes(turnsSoFar + turns.length) > turnBytesMost(run.ticks + (count as number))) throw bad("turns are the input log's bytes, in base64, no more than the run's ticks allow.");
    if (run.state === 'open') {
      await this.end(run, 'reload', from === run.ticks ? true : null, now);
      run = this.find(run.id)!;
    }
    // A hero laid to rest (layToRest), or whose tail's replay buried her: her last seconds come too late to count.
    if (!run.locked && run.replay === 'died' && TAILED.includes(run.reason as RunEnd)) return { stored: false, locked: false, replay: 'died' };
    // One that starts past it has a gap no replay crosses.
    if (from !== run.ticks) throw new ApiError(409, 'behind', "The tail doesn't follow the run's last batch.", { ticks: run.ticks });
    const stored = kept;
    if (!stored) {
      this.sql.exec('INSERT INTO run_turns (run, n, tail, act, from_tick, ticks, sum, log, turns, at) VALUES (?, ?, 1, ?, ?, ?, NULL, ?, ?, ?)', run.id, run.batches + 1, act as number, from as number, count as number, (log as string | null | undefined) ?? null, turns as string, now);
      if (run.locked) this.sql.exec("UPDATE runs SET replay = 'tail' WHERE id = ?", run.id);
    }
    // Its replay decides whether she died, and unlocks her (replays.ts, HOR-7090). Asked again as long as she's locked
    // (HOR-7725): a tail kept here whose archive or replay failed to be asked (R2 or the queue down) was answered stored
    // when sent again, and the page dropped it: she stayed locked till she was laid to rest. Asked twice changes nothing.
    // And one come after her run was settled without it (HOR-9228, replays.ts `tailStored`), till its replay is asked.
    if (!stored || run.locked || run.replay === 'alive') await this.watch?.tailStored(run.id, now);
    return { stored: true, locked: run.locked === 1, replay: run.locked ? 'tail' : run.replay };
  }

  /**
   * LAY TO REST (the owner's decision 9, 8 Nov): a Hardcore hero locked REST_AFTER_MS or more, the tail that would free
   * her never come (the device lost or wiped), buried by her player as a death. She keeps nothing of the tail (the server
   * never had it: her save is as her last confirmed batch left it), goes to the ladder as dead, and her class is free
   * for a new hero. Refused before the 24 hours (409 `too_soon`, with when) and for a hero not locked (409 `not_locked`).
   */
  async layToRest(body: Record<string, unknown>, now: number) {
    const cls = body.cls;
    if (typeof cls !== 'string' || !this.rulesNow().classes.includes(cls)) throw bad('cls is a class.');
    const run = this.sql.exec<RunRow>('SELECT * FROM runs WHERE locked = 1 AND cls = ? ORDER BY started DESC LIMIT 1', cls).toArray()[0];
    if (!run) throw new ApiError(409, 'not_locked', "This hero isn't waiting for her last seconds.", { cls });
    const since = run.ended ?? run.last;
    if (now - since < REST_AFTER_MS) throw new ApiError(409, 'too_soon', 'A hero can be laid to rest once she has waited 24 hours.', { cls, lockedSince: since, restAt: since + REST_AFTER_MS });
    // Not while another hero's run is under way on another device (HOR-7725): the burial changes the save outside that
    // run, whose next batch, made again over the server's save, is refused.
    if (this.open()) throw new ApiError(409, 'run_open', 'A run is under way on this account: lay her to rest once it is over.', { cls });
    let { version, save } = this.host.load(now);
    // On the ladder as she stood, then buried: the death's own way (a death's batch, a tail that shows one).
    await this.watch?.beforeBurial(run.id, save, now);
    if (this.rulesNow().bury(save, cls)) this.host.write(save, ++version, now);
    this.sql.exec("UPDATE runs SET locked = 0, replay = 'died', why = 'laid to rest' WHERE id = ?", run.id);
    await this.watch?.laidToRest(run.id, now);
    return { cls, run: run.id, buried: true, version, hash: await saveHash(save), save };
  }

  /**
   * The alarm (the design, section 5.4): every open run silent past SILENCE_MS ends, unranked; an end cut short is
   * finished. Online play shut (`online`, shut.ts: an update, the owner's switch) ends and locks no run by its silence
   * (HOR-7716): a call dropped while the Worker changes is sent again, never punished. The alarm waits, and once online
   * opens again a run's silence counts from then at the earliest.
   */
  async silence(now: number, online?: { shut: boolean; opened: number | null }) {
    const open = this.open();
    if (open && online?.shut) {
      await this.settleEnded(now);
      await this.host.setAlarm(now + SILENCE_MS[this.mode] + SILENCE_GRACE_MS);
      return;
    }
    const since = open && Math.max(open.last, online?.opened ?? 0);
    if (open && now - (since as number) >= SILENCE_MS[this.mode]) await this.end(open, 'silence', null, now);
    await this.settleEnded(now);
    await this.alarm(now, online?.opened ?? 0);
  }

  /**
   * An ended run's replay, logs and board row (HOR-7484): what `end` does after writing the end, marked `settled` once
   * done. Failing, the alarm is set a minute on, and the error goes on to the caller.
   */
  private async settle(id: string, reason: RunEnd, now: number) {
    try {
      // A speed stop in the moderation log (HOR-8171): sped-up runs were once found only by
      // reading an account's rows. Logged once (`speed_logged`); a flag for a moderator's eyes, no more.
      if (reason === 'speed') await this.speedLogged(id, now);
      await this.watch?.ended(id, now);
      await this.watch?.publish(id, reason, now);
    } catch (error) {
      await this.host.setAlarm(now + SETTLE_AGAIN_MS);
      throw error;
    }
    this.sql.exec('UPDATE runs SET settled = 1 WHERE id = ?', id);
  }

  /** Run `id`'s speed stop logged for a moderator (HOR-8171, RunWatch.speedStopped), once. */
  private async speedLogged(id: string, now: number) {
    const run = this.sql.exec<{ why: string | null; speed_logged: number }>('SELECT why, speed_logged FROM runs WHERE id = ?', id).toArray()[0];
    if (!run || run.speed_logged === 1 || !this.watch?.speedStopped) return;
    await this.watch.speedStopped(id, run.why ?? 'game time ahead of real time', now);
    this.sql.exec('UPDATE runs SET speed_logged = 1 WHERE id = ?', id);
  }

  /**
   * Every run whose end was cut short, finished now (HOR-7484): a ranked clear's replay never asked for and its board
   * row never written, by the alarm or the account's next call. Each is tried once a call; one that fails again waits
   * for the alarm a minute on.
   */
  async settleEnded(now: number) {
    const cut = this.sql.exec<{ id: string; reason: RunEnd }>("SELECT id, reason FROM runs WHERE state = 'ended' AND settled = 0 ORDER BY ended LIMIT 5").toArray();
    for (const run of cut) {
      try {
        await this.settle(run.id, run.reason, now);
      } catch (error) {
        console.warn(`[runs] ${run.id}'s end still cut short: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  /**
   * The object's alarm, set for when the open run would fall silent (counted from `opened` at the earliest, HOR-7716).
   * `sooner`: one already set no later is left as it is (HOR-8536: a batch every 30 s moved it on each time, a row
   * written each); it fires early, and `silence` sets it again for the run's silence then.
   */
  private async alarm(now: number, opened = 0, sooner = false) {
    const open = this.open();
    if (!open) return;
    // While its batches are held (HOR-8536) the alarm comes each HOLD_ALARM_MS to write them, and finds its silence then.
    const silent = Math.max(now, Math.max(open.last, opened) + SILENCE_MS[this.mode] + SILENCE_GRACE_MS);
    const at = this.holdsHere && open.holding === 1 ? Math.max(silent, now + HOLD_ALARM_MS) : silent;
    if (sooner && this.host.alarmSet) {
      const set = await this.host.alarmSet();
      if (set !== null && set <= at) return;
    }
    await this.host.setAlarm(at);
  }
}

/**
 * What a place a run can't change held before a batch and after it (HOR-8460), for the refusal's log line alone: its
 * first segment's value both ways (a few hundred characters each), and where it's Pandemonium's or the Terror offers',
 * her offers as each side holds them (tier, act, an Uber level's or Uber Tristram's set). A player's honest Uber Tristram was
 * refused "a run can't change pandemonium" four times and no one could tell which change.
 */
export function placeLine(before: unknown, after: unknown, place: string, cls: string): string {
  const shown = (v: unknown) => {
    const text = stableJson({ k: v ?? null }).slice(5, -1);
    return text.length > 300 ? `${text.slice(0, 300)}…` : text;
  };
  const top = place.split(/[.\s(]/)[0];
  const parts = [`${top}: ${shown(valueAt(before, [top]))} → ${shown(valueAt(after, [top]))}`];
  if (top === 'pandemonium' || top === 'pandemoniumDone' || place.startsWith('terror.')) {
    const offers = (save: unknown) =>
      ((valueAt(save, ['terror', cls, 'offers']) as Record<string, unknown>[] | undefined) ?? []).map((o) => `${o.tier}/${o.act}${o.finale ? `/finale:${shown(o.organs)}` : ''}${o.uber ? `/${String(o.uber)}:${shown(o.keys)}` : ''}`).join(' ');
    parts.push(`offers: ${offers(before)} → ${offers(after)}; playing ${shown(valueAt(before, ['terror', cls, 'playing']))} → ${shown(valueAt(after, ['terror', cls, 'playing']))}`);
  }
  return parts.join('; ');
}

/**
 * `cls`'s re-draft the account object holds open (account.ts redraftsOpen, its `redraft_open` row), as JSON; null with
 * none (HOR-9367): noted with a run's ticket, so its replay starts her logged re-draft from the hand the server held.
 */
export function redraftHeld(sql: SqlStorage, cls: string): string | null {
  const table = sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'redraft_open'").toArray().length > 0;
  if (!table) return null;
  const row = sql.exec<{ data: string }>('SELECT data FROM redraft_open').toArray()[0];
  if (!row) return null;
  const held = (JSON.parse(row.data) as Record<string, unknown>)[cls];
  return held === undefined ? null : JSON.stringify(held);
}
